import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";

/**
 * Cancel a citation job
 * PUT /api/citation-jobs/[jobId]/cancel
 */
export async function PUT(request, { params }) {
  try {
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { jobId } = params;

    if (!jobId) {
      return NextResponse.json({ error: "Job ID is required" }, { status: 400 });
    }

    // Check if job exists and belongs to user
    const { data: job, error: fetchError } = await supabase
      .from('citation_jobs')
      .select('id, status, user_id')
      .eq('id', jobId)
      .single();

    if (fetchError || !job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    if (job.user_id !== user.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // Only allow cancellation of pending or processing jobs
    if (job.status === 'complete' || job.status === 'error' || job.status === 'cancelled') {
      return NextResponse.json({ 
        error: `Cannot cancel job with status: ${job.status}` 
      }, { status: 400 });
    }

    // Update job status to cancelled
    const { error: updateError } = await supabase
      .from('citation_jobs')
      .update({ 
        status: 'cancelled',
        progress_message: 'Cancelled by user',
        updated_at: new Date().toISOString()
      })
      .eq('id', jobId);

    if (updateError) {
      console.error("Error cancelling job:", updateError);
      return NextResponse.json({ error: "Failed to cancel job" }, { status: 500 });
    }

    return NextResponse.json({ 
      message: "Job cancelled successfully",
      jobId 
    });

  } catch (error) {
    console.error("Error in cancel job endpoint:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

