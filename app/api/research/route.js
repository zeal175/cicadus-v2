import { NextResponse } from "next/server";
import { requireAuth } from '@/lib/authGuard';

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    // Accept both the new 'query' and legacy 'message' field from router
    const { query: rawQuery, message, filters } = await request.json();
    const query = typeof rawQuery === 'string' && rawQuery.trim().length > 0
      ? rawQuery.trim()
      : (typeof message === 'string' ? message.trim() : undefined);

    if (!query || query.length === 0) {
      return NextResponse.json({ error: "Query is required" }, { status: 400 });
    }

    // Check if this is a complex research request
    const isComplexRequest = query.length > 100 || filters?.includeAbstracts || filters?.maxResults > 20;

    // For complex requests, create a background job
    if (isComplexRequest) {
      try {
        // Use the citation jobs system for async research processing
        const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
        const cookieHeader = request.headers.get('cookie') || '';
        const tz =
          request.headers.get('x-timezone') ||
          request.headers.get('cf-timezone') ||
          request.headers.get('CF-Timezone') ||
          '';
        
        const jobResponse = await fetch(`${baseUrl}/api/citation-jobs`, {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'X-Internal-Request': 'true',
            'Cookie': cookieHeader,
            ...(tz ? { 'x-timezone': tz } : {}),
          },
          body: JSON.stringify({
            jobType: 'research',
            title: query
          })
        });

        if (jobResponse.ok) {
          const { jobId } = await jobResponse.json();
          return NextResponse.json({
            role: "assistant",
            content: "",  // Remove hardcoded content
            jobId: jobId,
            status: "processing",
            intent: "research",
            id: crypto.randomUUID()
          });
        }
      } catch (error) {
        console.error("Failed to create background job:", error);
        // Fall back to immediate processing
      }
    }

    // For simple requests, process immediately (existing logic)
    // ... your existing paper fetching logic here
    
    return NextResponse.json({
      role: "assistant",
      content: "Simple research request processed immediately",
      intent: "research",
      id: crypto.randomUUID()
    });

  } catch (error) {
    console.error("Error in research API:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
