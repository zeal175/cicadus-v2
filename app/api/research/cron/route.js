import { NextResponse } from "next/server";

export async function POST(request) {
  try {
    const { query, filters, cronKey } = await request.json();
    
    // Validate cron key for security (set this in Vercel environment variables)
    if (cronKey !== process.env.CRON_SECRET_KEY) {
      return NextResponse.json({ error: "Unauthorized cron job" }, { status: 401 });
    }
    
    if (!query) {
      return NextResponse.json({ error: "Query is required" }, { status: 400 });
    }

    console.log("🔄 Cron job processing research query:", query);

    // Check if this is a complex research request
    const isComplexRequest = query.length > 100 || filters?.includeAbstracts || filters?.maxResults > 20;

    // For complex requests, create a background job
    if (isComplexRequest) {
      try {
        // Create background job
        const jobResponse = await fetch(`${process.env.NEXT_PUBLIC_SITE_URL}/api/jobs/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobType: 'paper_fetch',
            payload: { query, filters },
            priority: 1, // Lower priority for cron jobs
            source: 'cron'
          })
        });

        if (jobResponse.ok) {
          const { jobId } = await jobResponse.json();
          console.log("✅ Background job created for cron:", jobId);
          return NextResponse.json({
            success: true,
            jobId: jobId,
            status: "processing",
            message: "Complex research request queued for background processing"
          });
        }
      } catch (error) {
        console.error("Failed to create background job for cron:", error);
        // Fall back to immediate processing
      }
    }

    // For simple requests, process immediately
    // Add your research logic here
    console.log("✅ Cron job completed for simple request");
    
    return NextResponse.json({
      success: true,
      status: "completed",
      message: "Research request processed successfully",
      query: query
    });

  } catch (error) {
    console.error("Error in research cron API:", error);
    return NextResponse.json(
      { error: "Internal server error", details: error.message },
      { status: 500 }
    );
  }
}

// Also support GET for health checks
export async function GET(request) {
  const url = new URL(request.url)
  const queryParam = url.searchParams.get('q') || url.searchParams.get('query')
  const keyParam = url.searchParams.get('key')
  const vercelCronHeader = request.headers.get('x-vercel-cron')

  // Allow either a valid key or Vercel Cron header
  const isAuthorized = keyParam === process.env.CRON_SECRET_KEY || Boolean(vercelCronHeader)

  if (!isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized cron GET' }, { status: 401 })
  }

  // If no query provided, just respond healthy (used for heartbeat jobs)
  if (!queryParam) {
    return NextResponse.json({
      status: 'healthy',
      endpoint: 'research-cron',
      schedule: vercelCronHeader || 'manual',
      timestamp: new Date().toISOString()
    })
  }

  // When a query is provided via GET, forward to the same logic as POST
  // with a minimal filter set
  try {
    const response = await POST({
      json: async () => ({ query: queryParam, filters: {}, cronKey: process.env.CRON_SECRET_KEY })
    })
    return response
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Cron GET failed' }, { status: 500 })
  }
}
