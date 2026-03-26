import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";

/**
 * Cancel a citation job
 * PUT /api/citation-jobs/[jobId]/cancel
 */
export async function PUT(request, { params }) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;

    const { jobId } = await params;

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

