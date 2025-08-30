import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";

export async function POST(request) {
  try {
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { jobType, title, paperId, researchJobId, messagePayload } = await request.json();

    // Validate required fields
    if (!jobType || !['research', 'citation_tree', 'chat'].includes(jobType)) {
      return NextResponse.json({ 
        error: "jobType must be one of: 'research', 'citation_tree', 'chat'" 
      }, { status: 400 });
    }

    if (!title || typeof title !== 'string' || title.trim().length === 0) {
      return NextResponse.json({ 
        error: "title is required and must be a non-empty string" 
      }, { status: 400 });
    }

    // For citation_tree jobs, require paperId
    if (jobType === 'citation_tree' && (!paperId || paperId.trim().length === 0)) {
      return NextResponse.json({ 
        error: "paperId is required for citation_tree jobs" 
      }, { status: 400 });
    }

    // For chat jobs, require messagePayload
    if (jobType === 'chat' && (!messagePayload || typeof messagePayload !== 'object')) {
      return NextResponse.json({ 
        error: "messagePayload is required for chat jobs and must be an object" 
      }, { status: 400 });
    }

    // For chat jobs, store messagePayload in title as JSON string
    let cleanTitle = title.trim();
    if (jobType === 'chat') {
      cleanTitle = JSON.stringify({
        title: title.trim(),
        messagePayload: messagePayload
      });
    }
    const cleanPaperId = paperId ? paperId.trim() : null;

    // Check for existing pending/processing job with same parameters
    let existingJobQuery = supabase
      .from('citation_jobs')
      .select('id, status, created_at, job_type')
      .eq('user_id', user.id)
      .eq('job_type', jobType)
      .eq('title', cleanTitle)
      .in('status', ['pending', 'processing']);

    // For citation_tree jobs, also check paperId
    if (jobType === 'citation_tree') {
      existingJobQuery = existingJobQuery.eq('paper_id', cleanPaperId);
    }

    const { data: existingJob, error: existingError } = await existingJobQuery
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (existingError && existingError.code !== 'PGRST116') { // PGRST116 = no rows returned
      console.error("Error checking for existing job:", existingError);
      return NextResponse.json({ error: "Database error" }, { status: 500 });
    }

    if (existingJob) {
      return NextResponse.json({
        jobId: existingJob.id,
        status: existingJob.status,
        message: `Job already exists with status: ${existingJob.status}`,
        isExisting: true
      });
    }

    // Create new job
    const jobData = {
      user_id: user.id,
      job_type: jobType,
      title: cleanTitle,
      status: 'pending'
    };

    // Add job-type specific fields
    if (jobType === 'citation_tree') {
      jobData.paper_id = cleanPaperId;
      if (researchJobId) {
        jobData.research_job_id = researchJobId;
      }
    }
    // For chat jobs, we'll pass messagePayload through the processing trigger
    // No need to store in database since it's passed directly to processor

    const { data: job, error: insertError } = await supabase
      .from('citation_jobs')
      .insert(jobData)
      .select()
      .single();

    if (insertError) {
      console.error("Error creating citation job:", insertError);
      return NextResponse.json({ error: "Failed to create job" }, { status: 500 });
    }

    console.log(`✅ Created ${jobType} job ${job.id} for user ${user.id}: "${cleanTitle}"`);

    // Trigger background processing (fire and forget)
    triggerBackgroundProcessing(job.id, jobType, cleanTitle, cleanPaperId, messagePayload).catch(error => {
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
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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
async function triggerBackgroundProcessing(jobId, jobType, title, paperId = null, messagePayload = null) {
  try {
    // Proper environment detection: check if we're actually running in production
    const isProductionBuild = process.env.NODE_ENV === 'production';
    const isProductionRuntime = process.env.NEXT_PUBLIC_SITE_URL && 
                               !process.env.NEXT_PUBLIC_SITE_URL.includes('localhost') && 
                               !process.env.NEXT_PUBLIC_SITE_URL.includes('127.0.0.1');
    
    const useLocalProcessing = !isProductionBuild || !isProductionRuntime;
    
    console.log(`🔍 Environment: NODE_ENV=${process.env.NODE_ENV}, URL=${process.env.NEXT_PUBLIC_SITE_URL || 'not set'}`);
    console.log(`🔍 Detection: isProductionBuild=${isProductionBuild}, isProductionRuntime=${isProductionRuntime}`);
    console.log(`🔍 Using local processing: ${useLocalProcessing}`);
    
    if (!useLocalProcessing) {
      // True production: try Supabase Edge Function first, then fall back to standard processing
      console.log(`🚀 Triggering production background processing for job ${jobId}`);
      
      try {
        // Option 1: Try Supabase Edge Function for longer processing
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://dxslgzjsshnudffipukj.supabase.co';
        const edgeUrl = `${supabaseUrl}/functions/v1/citation-processor`;
        
        const response = await fetch(edgeUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
            'X-Internal-Request': 'true'
          },
          body: JSON.stringify({ jobId, jobType, title, paperId, messagePayload })
        });

        if (response.ok) {
          console.log(`✅ Supabase Edge Function processing started successfully for job ${jobId}`);
          return response.json();
        } else {
          console.warn(`⚠️ Supabase Edge Function failed (${response.status}), falling back to standard processing`);
          throw new Error(`Supabase Edge Function failed: ${response.status}`);
        }
      } catch (edgeError) {
        console.log(`🔄 Supabase Edge Function failed, falling back to standard processing:`, edgeError.message);
        
        // Fallback to standard processing endpoint
        const standardUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/api/citation-jobs/process`;
        
        const fallbackResponse = await fetch(standardUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
            'X-Internal-Request': 'true'
          },
          body: JSON.stringify({ jobId, jobType, title, paperId, messagePayload })
        });

        if (!fallbackResponse.ok) {
          const errorText = await fallbackResponse.text();
          throw new Error(`Fallback processing failed: ${fallbackResponse.status} ${fallbackResponse.statusText} - ${errorText}`);
        }

        console.log(`✅ Standard processing started successfully for job ${jobId}`);
        return fallbackResponse.json();
      }
    } else {
      // Local development or production build running locally
      console.log(`🚀 Triggering local background processing for job ${jobId} (NODE_ENV: ${process.env.NODE_ENV}, URL: ${process.env.NEXT_PUBLIC_SITE_URL || 'not set'})`);
      
      // Use IPv4 localhost for internal calls to avoid connection issues
      let baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://127.0.0.1:3000';
      
      // Ensure we use IPv4 localhost in development
      if (baseUrl.includes('localhost')) {
        baseUrl = baseUrl.replace('localhost', '127.0.0.1');
      }
      
      // Call the background processor endpoint
      const response = await fetch(`${baseUrl}/api/citation-jobs/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          'X-Internal-Request': 'true'
        },
        body: JSON.stringify({ jobId, jobType, title, paperId, messagePayload })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to trigger processing: ${response.status} ${response.statusText} - ${errorText}`);
      }

      return response.json();
    }
  } catch (error) {
    console.error(`❌ Failed to trigger background processing for job ${jobId}:`, error);
    throw error;
  }
}
