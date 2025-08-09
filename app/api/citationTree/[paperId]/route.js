import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";

export async function POST(request, { params }) {
  try {
    const { paperId } = params;
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { depth = 2, includeAbstracts = false } = await request.json();

    if (!paperId) {
      return NextResponse.json({ error: "Paper ID is required" }, { status: 400 });
    }

    // Check if this is a complex citation tree request
    const isComplexRequest = depth > 2 || includeAbstracts || paperId.includes('arxiv') || paperId.includes('doi');

    // For complex requests, create a background job
    if (isComplexRequest) {
      try {
        // Create background job
        const jobResponse = await fetch(`${process.env.NEXT_PUBLIC_SITE_URL}/api/jobs/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobType: 'citation_tree',
            payload: { paperId, depth, includeAbstracts },
            priority: 1 // Medium priority for citation trees
          })
        });

        if (jobResponse.ok) {
          const { jobId } = await jobResponse.json();
          return NextResponse.json({
            role: "assistant",
            content: "I'm building a comprehensive citation tree for this paper. This might take a moment to gather all the references.",
            jobId: jobId,
            status: "processing",
            intent: "citation_tree",
            id: crypto.randomUUID()
          });
        }
      } catch (error) {
        console.error("Failed to create background job:", error);
        // Fall back to immediate processing
      }
    }

    // For simple requests, process immediately (existing logic)
    // ... your existing citation tree logic here
    
    return NextResponse.json({
      role: "assistant",
      content: "Simple citation tree processed immediately",
      intent: "citation_tree",
      id: crypto.randomUUID()
    });

  } catch (error) {
    console.error("Error in citation tree API:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
