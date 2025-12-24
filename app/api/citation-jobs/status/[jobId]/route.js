import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { getOrFixPDFStorageUrl } from "@/lib/storage";

export async function GET(request, { params }) {
  try {
    const { jobId } = await params;
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!jobId) {
      return NextResponse.json({ error: "Job ID is required" }, { status: 400 });
    }

    // Get job status and relevant data
    const { data: job, error } = await supabase
      .from('citation_jobs')
      .select('id, job_type, title, paper_id, research_job_id, status, error_message, created_at, updated_at, result_json, progress, progress_message, pdf_storage_url')
      .eq('id', jobId)
      .eq('user_id', user.id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json({ error: "Job not found" }, { status: 404 });
      }
      console.error("Error fetching job status:", error);
      return NextResponse.json({ error: "Database error" }, { status: 500 });
    }

    // Try to fix incomplete PDF storage URL if needed (only for citation_tree jobs)
    let pdfStorageUrl = job.pdf_storage_url;
    if (job.job_type === 'citation_tree' && job.pdf_storage_url && !job.pdf_storage_url.includes('/storage/v1/object/public/')) {
      console.log(`🔧 [STATUS API] Detected incomplete PDF storage URL for citation_tree job, attempting to fix...`);
      const fixedUrlData = await getOrFixPDFStorageUrl(jobId);
      if (fixedUrlData) {
        pdfStorageUrl = fixedUrlData.url;
        console.log(`✅ [STATUS API] Successfully fixed PDF storage URL: ${pdfStorageUrl}`);
      } else {
        console.warn(`⚠️ [STATUS API] Could not fix incomplete PDF storage URL`);
      }
    } else if (job.job_type === 'research') {
      // Research jobs don't have PDF storage URLs
      pdfStorageUrl = null;
      console.log(`📊 [STATUS API] Research job - no PDF storage URL needed`);
    }

    // Structure response based on job status
    const response = {
      jobId: job.id,
      jobType: job.job_type,
      title: job.title,
      paperId: job.paper_id,
      researchJobId: job.research_job_id,
      status: job.status,
      createdAt: job.created_at,
      updatedAt: job.updated_at,
      progress: job.progress !== null && job.progress !== undefined ? job.progress : 0,
      progressMessage: job.progress_message || 'Starting...',
      pdfStorageUrl: pdfStorageUrl
    };

    console.log(`🔍 [STEP 8 - URL RETRIEVAL] Status API returning job:`, {
      jobId: job.id,
      jobType: job.job_type,
      status: job.status,
      progress: job.progress,
      pdfStorageUrl: job.pdf_storage_url,
      pdfStorageUrlType: typeof job.pdf_storage_url,
      pdfStorageUrlLength: job.pdf_storage_url?.length || 0
    });
    
    // Detailed PDF storage URL debugging for Step 8
    console.log(`📄 [STEP 8 - URL RETRIEVAL] PDF Storage URL Analysis:`, {
      jobId: job.id,
      rawPdfStorageUrl: job.pdf_storage_url,
      isNull: job.pdf_storage_url === null,
      isUndefined: job.pdf_storage_url === undefined,
      isEmpty: job.pdf_storage_url === '',
      hasValue: !!job.pdf_storage_url,
      responsePdfStorageUrl: response.pdfStorageUrl,
      timestamp: new Date().toISOString()
    });
    
    if (job.pdf_storage_url) {
      console.log(`✅ [STEP 8 - URL RETRIEVAL] PDF storage URL found in database:`, {
        jobId: job.id,
        pdfStorageUrl: job.pdf_storage_url,
        urlLength: job.pdf_storage_url.length,
        urlPreview: job.pdf_storage_url.substring(0, 100) + '...'
      });
    } else {
      console.log(`❌ [STEP 8 - URL RETRIEVAL] No PDF storage URL found in database:`, {
        jobId: job.id,
        pdfStorageUrl: job.pdf_storage_url,
        reason: job.pdf_storage_url === null ? 'NULL' : job.pdf_storage_url === undefined ? 'UNDEFINED' : 'EMPTY_STRING'
      });
    }
    
    // Debug logging for progress tracking
    console.log(`📊 Status API: jobId=${job.id}, status=${job.status}, dbProgress=${job.progress} (type: ${typeof job.progress}), finalProgress=${response.progress}`);

    // Add status-specific data
    switch (job.status) {
      case 'pending':
        response.message = 'Job is queued for processing';
        break;
        
      case 'processing':
        response.message = 'Job is currently being processed';
        // Calculate estimated progress if possible
        const processingTime = new Date() - new Date(job.updated_at);
        response.processingTimeMs = processingTime;
        
        // If no progress field exists, start at 0 and let the backend update it
        if (response.progress === null || response.progress === undefined) {
          response.progress = 0;
          response.progressMessage = 'Starting research...';
        }
        break;
        
      case 'complete':
        response.message = 'Job completed successfully';
        response.result = job.result_json;
        
        
        // Include summary stats based on job type
        if (job.result_json) {
          if (job.job_type === 'research') {
            response.summary = {
              paperCount: job.result_json.papers?.length || 0,
              processingTime: job.result_json.processingTime || null
            };
          } else if (job.job_type === 'citation_tree') {
            response.summary = {
              totalCitations: job.result_json.metadata?.totalCitations || 0,
              paperSource: job.result_json.metadata?.paperSource || 'unknown',
              processingTime: job.result_json.processingTime || null
            };
          }
        }
        break;
        
      case 'error':
        response.message = 'Job failed to complete';
        response.error = job.error_message;
        if (job.result_json && job.result_json.error) {
          response.errorDetails = {
            failedAt: job.result_json.failedAt,
            processingTime: job.result_json.processingTime
          };
        }
        break;
        
      default:
        response.message = 'Unknown job status';
    }

    return NextResponse.json(response);

  } catch (error) {
    console.error("Error in citation job status check:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
