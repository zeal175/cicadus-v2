import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiErrorHandler";
import { requireAuth } from "@/lib/authGuard";

// Edge function configuration
export const runtime = 'edge';
export const preferredRegion = 'auto';

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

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
    return handleApiError(error, 'research-edge')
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
