import { NextResponse } from "next/server";

// Edge function configuration
export const runtime = 'edge';
export const preferredRegion = 'auto';

export async function POST(request) {
  try {
    const { query, filters, priority = 'normal' } = await request.json();
    
    if (!query) {
      return NextResponse.json({ error: "Query is required" }, { status: 400 });
    }

    console.log("⚡ Edge function processing research query:", query);

    // Edge functions are great for:
    // - Quick data processing
    // - Real-time responses
    // - Geographic distribution
    
    // Process the research query
    const result = await processResearchQuery(query, filters, priority);
    
    return NextResponse.json({
      success: true,
      result: result,
      processedAt: new Date().toISOString(),
      runtime: 'edge',
      region: process.env.VERCEL_REGION || 'unknown'
    });

  } catch (error) {
    console.error("Error in research edge function:", error);
    return NextResponse.json(
      { error: "Edge function error", details: error.message },
      { status: 500 }
    );
  }
}

async function processResearchQuery(query, filters, priority) {
  // This is where you'd implement your research logic
  // Edge functions are perfect for:
  // - API calls to external services
  // - Data transformation
  // - Quick calculations
  
  const startTime = Date.now();
  
  // Simulate research processing
  const results = {
    query: query,
    filters: filters || {},
    priority: priority,
    processingTime: Date.now() - startTime,
    papers: [], // Your paper search results would go here
    metadata: {
      totalResults: 0,
      processedAt: new Date().toISOString()
    }
  };
  
  return results;
}

// Health check for edge function
export async function GET() {
  return NextResponse.json({ 
    status: "healthy", 
    runtime: "edge",
    endpoint: "research-edge",
    timestamp: new Date().toISOString(),
    region: process.env.VERCEL_REGION || 'unknown'
  });
}
