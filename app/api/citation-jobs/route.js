import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { consumeGenerationCredit } from "@/lib/billing/billingCore.js";
import {
  nextRequestToBillingReq,
  attachBearerFromCookieSession,
  createBillingRes,
  applyBillingCookiesToNextResponse,
} from "@/lib/billing/requestAdapter.js";

export const runtime = "nodejs";

/** Research / citation tree / PDF jobs consume one generation credit (see billingCore.consumeGenerationCredit). */
const BILLABLE_JOB_TYPES = new Set(["research", "citation_tree", "pdfUpload"]);

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;

    const {
      jobType,
      title,
      paperId,
      researchJobId,
      messagePayload,
      pdfContent,
      filename,
      savedPaperId: savedPaperIdRaw,
      doi: doiRaw,
      arxivId: arxivIdRaw,
      semanticScholarId: semanticScholarIdRaw,
    } = await request.json();

    let savedPaperId = null;
    if (typeof savedPaperIdRaw === "string" && savedPaperIdRaw.trim()) {
      savedPaperId = savedPaperIdRaw.trim();
    }

    // Validate required fields
    if (!jobType || !['research', 'citation_tree', 'chat', 'pdfUpload'].includes(jobType)) {
      return NextResponse.json({ 
        error: "jobType must be one of: 'research', 'citation_tree', 'chat', 'pdfUpload'" 
      }, { status: 400 });
    }

    if (!title || typeof title !== 'string' || title.trim().length === 0) {
      return NextResponse.json({ 
        error: "title is required and must be a non-empty string" 
      }, { status: 400 });
    }

    // For citation_tree jobs, require paperId (unless it's a PDF upload)
    if (jobType === 'citation_tree' && (!paperId || paperId.trim().length === 0)) {
      return NextResponse.json({ 
        error: "paperId is required for citation_tree jobs" 
      }, { status: 400 });
    }
    
    // For PDF upload jobs, require pdfContent
    if (jobType === 'pdfUpload' || (jobType === 'citation_tree' && paperId === 'pdf_upload')) {
      if (!pdfContent) {
        return NextResponse.json({ 
          error: "pdfContent is required for PDF upload jobs" 
        }, { status: 400 });
      }
    }

    // For chat jobs, require messagePayload
    if (jobType === 'chat' && (!messagePayload || typeof messagePayload !== 'object')) {
      return NextResponse.json({ 
        error: "messagePayload is required for chat jobs and must be an object" 
      }, { status: 400 });
    }

    // Keep title as readable string (don't embed messagePayload in it)
    const cleanTitle = title.trim();
    const cleanPaperId = paperId ? paperId.trim() : null;

    /** DB title for citation_tree + library upload — suffix keeps pdf_upload jobs distinct per saved paper */
    let jobTitle = cleanTitle;
    if (jobType === "citation_tree" && savedPaperId) {
      jobTitle = `${cleanTitle} · ${savedPaperId.slice(0, 8)}`;
    }

    // Logos library: one active citation job per saved_papers row
    if (jobType === "citation_tree" && savedPaperId) {
      const { data: logoDup, error: logoDupErr } = await supabase
        .from("citation_jobs")
        .select("id, status")
        .eq("user_id", user.id)
        .eq("job_type", "citation_tree")
        .contains("message_payload", { logosSavedPaperId: savedPaperId })
        .in("status", ["pending", "processing"])
        .maybeSingle();

      if (logoDupErr && logoDupErr.code !== "PGRST116") {
        console.error("Error checking for Logos duplicate job:", logoDupErr);
        return NextResponse.json({ error: "Database error" }, { status: 500 });
      }

      if (logoDup?.id) {
        return NextResponse.json({
          jobId: logoDup.id,
          status: logoDup.status,
          message: `Job already exists with status: ${logoDup.status}`,
          isExisting: true,
        });
      }
    }

    // Check for existing pending/processing job with same parameters
    // For chat jobs, skip duplicate checking since each conversation is unique
    // (checking would require comparing entire messagePayload which is too large)
    let existingJob = null;
    if (jobType !== 'chat') {
      const duplicateTitle = jobType === 'citation_tree' ? jobTitle : cleanTitle;
      let existingJobQuery = supabase
        .from('citation_jobs')
        .select('id, status, created_at, job_type')
        .eq('user_id', user.id)
        .eq('job_type', jobType)
        .eq('title', duplicateTitle)
        .in('status', ['pending', 'processing']);

      // For citation_tree jobs, also check paperId
      if (jobType === 'citation_tree') {
        existingJobQuery = existingJobQuery.eq('paper_id', cleanPaperId);
      }

      const { data: job, error: existingError } = await existingJobQuery
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (existingError && existingError.code !== 'PGRST116') { // PGRST116 = no rows returned
        console.error("Error checking for existing job:", existingError);
        return NextResponse.json({ error: "Database error" }, { status: 500 });
      }

      existingJob = job;
    }

    if (existingJob) {
      return NextResponse.json({
        jobId: existingJob.id,
        status: existingJob.status,
        message: `Job already exists with status: ${existingJob.status}`,
        isExisting: true
      });
    }

    if (BILLABLE_JOB_TYPES.has(jobType)) {
      const billingRes = createBillingRes();
      const billingReq = await attachBearerFromCookieSession(nextRequestToBillingReq(request));
      const usageKind =
        jobType === "research"
          ? "research"
          : jobType === "citation_tree" || jobType === "pdfUpload"
            ? "citation_tree"
            : null;
      try {
        const { decision } = await consumeGenerationCredit(billingReq, billingRes, 1, usageKind);
        if (!decision.allowed) {
          const res = NextResponse.json(
            {
              error: "Generation limit reached. Upgrade or try again after reset.",
              resetAt: decision.resetAt ?? null,
              resetAtLocal: decision.resetAtLocal ?? null,
            },
            { status: 403 }
          );
          applyBillingCookiesToNextResponse(res, billingRes);
          return res;
        }
      } catch (billErr) {
        console.error("citation-jobs billing check:", billErr);
        return NextResponse.json(
          { error: billErr?.message || "Billing check failed" },
          { status: 503 }
        );
      }
    }

    // Create new job
    const jobData = {
      user_id: user.id,
      job_type: jobType,
      title: jobType === 'citation_tree' ? jobTitle : cleanTitle,
      status: 'pending',
      progress: 0,
      progress_message: 'Starting...'
    };

    // Add job-type specific fields
    if (jobType === 'citation_tree') {
      jobData.paper_id = cleanPaperId;
      if (researchJobId) {
        jobData.research_job_id = researchJobId;
      }
      const visualizePayload = {
        visualizeDoi: typeof doiRaw === "string" ? doiRaw.trim() : null,
        visualizeArxivId: typeof arxivIdRaw === "string" ? arxivIdRaw.trim() : null,
        visualizeSemanticScholarId: typeof semanticScholarIdRaw === "string" ? semanticScholarIdRaw.trim() : null,
      };
      if (savedPaperId) {
        jobData.message_payload = { logosSavedPaperId: savedPaperId, ...visualizePayload };
      } else if (visualizePayload.visualizeDoi || visualizePayload.visualizeArxivId || visualizePayload.visualizeSemanticScholarId) {
        jobData.message_payload = visualizePayload;
      }
      // PDF content is passed in memory, not stored in database
    }
    
    // For chat jobs, try to store messagePayload in the message_payload column
    // Fall back to title embedding if column doesn't exist (for backward compatibility)
    let useTitleFallback = false;
    if (jobType === 'chat') {
      try {
        jobData.message_payload = messagePayload;
      } catch (e) {
        useTitleFallback = true;
      }
    }

    const { data: job, error: insertError } = await supabase
      .from('citation_jobs')
      .insert(jobData)
      .select()
      .single();

    // If insert failed due to missing message_payload column, fall back to title embedding
    if (insertError && jobType === 'chat' && 
        (insertError.code === 'PGRST204' || insertError.message?.includes('message_payload'))) {
      console.log('⚠️ message_payload column not found, falling back to title embedding');
      // Remove message_payload and embed in title instead
      delete jobData.message_payload;
      jobData.title = JSON.stringify({
        title: cleanTitle,
        messagePayload: messagePayload
      });
      
      const { data: fallbackJob, error: fallbackError } = await supabase
        .from('citation_jobs')
        .insert(jobData)
        .select()
        .single();
      
      if (fallbackError) {
        console.error("Error creating citation job (fallback):", fallbackError);
        return NextResponse.json({ error: "Failed to create job" }, { status: 500 });
      }
      
      console.log(`✅ Created ${jobType} job ${fallbackJob.id} (using title fallback)`);
      // Continue with fallbackJob instead of job
      const job = fallbackJob;
      
      // Trigger background processing with fallback title
      triggerBackgroundProcessing(job.id, jobType, jobData.title, cleanPaperId, messagePayload, pdfContent, filename).catch(error => {
        console.error(`Failed to trigger background processing for job ${job.id}:`, error);
        supabase
          .from('citation_jobs')
          .update({ 
            status: 'error', 
            error_message: 'Failed to start background processing' 
          })
          .eq('id', job.id)
          .then(({ error }) => {
            if (error) console.error("Failed to update job status to error:", error);
          });
      });

      return NextResponse.json({
        jobId: job.id,
        status: 'pending',
        message: 'Citation job created successfully',
        isExisting: false
      });
    }

    if (insertError) {
      console.error("Error creating citation job:", insertError);
      return NextResponse.json({ error: "Failed to create job" }, { status: 500 });
    }

    console.log(`✅ Created ${jobType} job ${job.id} for user ${user.id}: "${jobData.title}"`);
    console.log(`🔍 Job data:`, jobData);

    // Trigger background processing (fire and forget). Always pass readable title to processors (not suffixed DB title).
    triggerBackgroundProcessing(job.id, jobType, cleanTitle, cleanPaperId, messagePayload, pdfContent, filename).catch(error => {
      console.error(`Failed to trigger background processing for job ${job.id}:`, error);
      // Update job status to error if triggering fails
      supabase
        .from('citation_jobs')
        .update({ 
          status: 'error', 
          error_message: 'Failed to start background processing' 
        })
        .eq('id', job.id)
        .then(({ error }) => {
          if (error) console.error("Failed to update job status to error:", error);
        });
    });

    return NextResponse.json({
      jobId: job.id,
      status: 'pending',
      message: 'Citation job created successfully',
      isExisting: false
    });

  } catch (error) {
    console.error("Error in citation job creation:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;

    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get('id');

    if (jobId) {
      // Get specific job
      const { data: job, error } = await supabase
        .from('citation_jobs')
        .select('*')
        .eq('id', jobId)
        .eq('user_id', user.id)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return NextResponse.json({ error: "Job not found" }, { status: 404 });
        }
        console.error("Error fetching job:", error);
        return NextResponse.json({ error: "Database error" }, { status: 500 });
      }

      return NextResponse.json({ job });
    } else {
      // Get all jobs for user
      const { data: jobs, error } = await supabase
        .from('citation_jobs')
              .select('id, job_type, title, paper_id, research_job_id, status, created_at, updated_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);

      if (error) {
        console.error("Error fetching jobs:", error);
        return NextResponse.json({ error: "Database error" }, { status: 500 });
      }

      return NextResponse.json({ jobs });
    }

  } catch (error) {
    console.error("Error in citation job fetch:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * Trigger background processing for a job
 * This will be enhanced to use your preferred queue system
 */
async function triggerBackgroundProcessing(jobId, jobType, title, paperId = null, messagePayload = null, pdfContent = null, filename = null) {
  try {
    console.log(`🚀 Starting direct background processing for job ${jobId}`);
    
    // IMPORTANT: Process directly instead of making internal API calls
    // This avoids the circular dependency and timeout issues
    
    if (jobType === 'research') {
      // Use setImmediate to ensure it runs after the response is sent
      setImmediate(() => {
        import('./process/route.js').then(({ processResearchJobInBackground }) => {
          processResearchJobInBackground(jobId, title).catch(error => {
            console.error(`Research job processing failed for job ${jobId}:`, error);
          });
        }).catch(error => {
          console.error(`Failed to import research processing module for job ${jobId}:`, error);
        });
      });
      
    } else if (jobType === 'citation_tree') {
      // Handle both ArXiv papers and PDF uploads in the same workflow
      setImmediate(() => {
        import('./process/route.js').then(({ processCitationTreeJobInBackground }) => {
          // Pass PDF content as additional parameter if it's a PDF upload
          const pdfData = paperId === 'pdf_upload' ? {
            content: pdfContent,
            filename: filename || 'uploaded.pdf'
          } : null;
          
          processCitationTreeJobInBackground(jobId, title, paperId, pdfData).catch(error => {
            console.error(`Citation tree job processing failed for job ${jobId}:`, error);
          });
        }).catch(error => {
          console.error(`Failed to import citation tree processing module for job ${jobId}:`, error);
        });
      });
      
    } else if (jobType === 'chat') {
      setImmediate(() => {
        import('./process/route.js').then(({ processChatJobInBackground }) => {
          processChatJobInBackground(jobId, title, messagePayload).catch(error => {
            console.error(`Chat job processing failed for job ${jobId}:`, error);
          });
        }).catch(error => {
          console.error(`Failed to import chat processing module for job ${jobId}:`, error);
        });
      });
      
    } else if (jobType === 'pdfUpload') {
      // Handle PDF upload jobs - treat them as citation_tree jobs with PDF data
      setImmediate(() => {
        import('./process/route.js').then(({ processCitationTreeJobInBackground }) => {
          const pdfData = {
            content: pdfContent,
            filename: filename || 'uploaded.pdf'
          };
          
          processCitationTreeJobInBackground(jobId, title, 'pdf_upload', pdfData).catch(error => {
            console.error(`PDF upload job processing failed for job ${jobId}:`, error);
          });
        }).catch(error => {
          console.error(`Failed to import PDF upload processing module for job ${jobId}:`, error);
        });
      });
    }
    
    console.log(`✅ Direct background processing started for job ${jobId}`);
    return { message: "Direct processing started", jobId };
    
  } catch (error) {
    console.error(`❌ Failed to start background processing for job ${jobId}:`, error);
    throw error;
  }
}
