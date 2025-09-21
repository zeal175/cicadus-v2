import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";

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
      .select('id, job_type, title, paper_id, research_job_id, status, error_message, created_at, updated_at, result_json, progress, progress_message')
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
      progressMessage: job.progress_message || 'Starting...'
    };

    console.log(`🔍 Status API returning job:`, {
      jobId: job.id,
      jobType: job.job_type,
      status: job.status,
      progress: job.progress
    });
    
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
