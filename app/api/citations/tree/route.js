import { NextResponse } from 'next/server'
import { buildCitationTree } from '@/lib/paper_search/citationGraph'
import { extractCitationsFromPdf } from '@/lib/paper_search/pdfCitationExtractor'
import { analyzeCitationRelationshipBatch } from '@/lib/paper_search/geminiRelationshipAnalyzer'

export async function GET(request) {
  const startTime = Date.now();
  const MAX_EXECUTION_TIME = 45000; // 45 seconds max
  
  try {
    // Parse URL parameters
    const { searchParams } = new URL(request.url);
    const paperId = searchParams.get("id");
    const title = searchParams.get("title")?.trim();
    const depth = parseInt(searchParams.get("depth") || "1");

    // Validate input
    if (!paperId && !title) {
      return NextResponse.json({ 
        error: "Either paper ID or title is required" 
      }, { 
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    // Use title if provided, otherwise use ID
    const searchQuery = title || paperId;
    console.log(`🔍 Processing request for: ${searchQuery}`);

    // Build citation tree
    console.log("🌳 Building citation tree...");
    const tree = await buildCitationTree(searchQuery, depth);

    if (!tree || !tree.children) {
      return NextResponse.json({ 
        error: "Failed to generate citation tree" 
      }, { 
        status: 404,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    // Return the tree
    return NextResponse.json(tree, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=3600' // Cache for 1 hour
      }
    });

  } catch (error) {
    console.error("💥 Error processing request:", error);
    return NextResponse.json({ 
      error: error.message || "Internal server error" 
    }, { 
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store, no-cache'
      }
    });
  }
}
