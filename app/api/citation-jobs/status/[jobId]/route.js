import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Use service role client for job status checks
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function GET(request, { params }) {
  try {
    const { jobId } = params;

    if (!jobId) {
      return NextResponse.json({ 
        error: "Job ID is required" 
      }, { status: 400 });
    }

    console.log(`📊 Checking status for job ${jobId}`);

    // Get job status from database
    const { data: jobData, error: jobError } = await supabaseAdmin
      .from('citation_jobs')
      .select('*')
      .eq('id', jobId)
      .single();

    if (jobError) {
      console.error(`❌ Error fetching job ${jobId}:`, jobError);
      return NextResponse.json({ 
        error: "Job not found" 
      }, { status: 404 });
    }

    if (!jobData) {
      return NextResponse.json({ 
        error: "Job not found" 
      }, { status: 404 });
    }

    console.log(`📊 Job ${jobId} status: ${jobData.status}`);

    // Return job status and result if available
    const response = {
      jobId: jobData.id,
      status: jobData.status,
      jobType: jobData.job_type,
      title: jobData.title,
      createdAt: jobData.created_at,
      updatedAt: jobData.updated_at
    };

    // Include result if job is complete
    if (jobData.status === 'complete' && jobData.result_json) {
      response.result = jobData.result_json;
    }

    // Include error message if job failed
    if (jobData.status === 'error' && jobData.error_message) {
      response.error_message = jobData.error_message;
    }

    return NextResponse.json(response);

  } catch (error) {
    console.error("Error checking job status:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}