import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const title = searchParams.get('title');
    const paperId = searchParams.get('paperId');
    
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!title && !paperId) {
      return NextResponse.json({ error: "Title or paperId is required" }, { status: 400 });
    }

    console.log(`🔍 [JOB SEARCH] Searching for job with title: "${title}", paperId: "${paperId}"`);

    // Build search query
    let query = supabase
      .from('citation_jobs')
      .select('id, title, paper_id, status, pdf_storage_url')
      .eq('user_id', user.id)
      .eq('job_type', 'citation_tree')
      .eq('status', 'complete');

    // Add search conditions
    if (title) {
      query = query.ilike('title', `%${title}%`);
    }
    if (paperId) {
      query = query.eq('paper_id', paperId);
    }

    // Order by most recent first
    query = query.order('created_at', { ascending: false });

    const { data: jobs, error } = await query;

    if (error) {
      console.error("Error searching citation jobs:", error);
      return NextResponse.json({ error: "Database error" }, { status: 500 });
    }

    console.log(`🔍 [JOB SEARCH] Found ${jobs?.length || 0} matching jobs`);

    // Return the most recent job with a PDF storage URL
    const jobWithPdf = jobs?.find(job => job.pdf_storage_url);
    
    if (jobWithPdf) {
      console.log(`✅ [JOB SEARCH] Found job with PDF storage URL:`, {
        jobId: jobWithPdf.id,
        title: jobWithPdf.title,
        paperId: jobWithPdf.paper_id,
        hasPdfUrl: !!jobWithPdf.pdf_storage_url
      });
      
      return NextResponse.json({
        jobId: jobWithPdf.id,
        title: jobWithPdf.title,
        paperId: jobWithPdf.paper_id,
        pdfStorageUrl: jobWithPdf.pdf_storage_url
      });
    }

    console.log(`⚠️ [JOB SEARCH] No job found with PDF storage URL`);
    return NextResponse.json({ 
      jobId: null,
      message: "No matching job found with PDF storage URL" 
    });

  } catch (error) {
    console.error("Error in citation job search:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
