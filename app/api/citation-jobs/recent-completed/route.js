import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";

export async function GET(request) {
  try {
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    console.log(`🔍 [RECENT COMPLETED] Getting most recent completed citation tree job for user: ${user.id}`);

    // Get the most recent completed citation tree job with PDF storage URL
    const { data: job, error } = await supabase
      .from('citation_jobs')
      .select('id, title, paper_id, status, pdf_storage_url, created_at')
      .eq('user_id', user.id)
      .eq('job_type', 'citation_tree')
      .eq('status', 'complete')
      .not('pdf_storage_url', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        console.log(`⚠️ [RECENT COMPLETED] No completed citation tree jobs found`);
        return NextResponse.json({ 
          jobId: null,
          message: "No completed citation tree jobs found" 
        });
      }
      console.error("Error fetching recent completed job:", error);
      return NextResponse.json({ error: "Database error" }, { status: 500 });
    }

    console.log(`✅ [RECENT COMPLETED] Found recent completed job:`, {
      jobId: job.id,
      title: job.title,
      paperId: job.paper_id,
      hasPdfUrl: !!job.pdf_storage_url,
      createdAt: job.created_at
    });

    return NextResponse.json({
      jobId: job.id,
      title: job.title,
      paperId: job.paper_id,
      pdfStorageUrl: job.pdf_storage_url,
      createdAt: job.created_at
    });

  } catch (error) {
    console.error("Error in recent completed job fetch:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
