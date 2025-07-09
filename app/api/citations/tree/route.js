import { NextResponse } from 'next/server'
import { buildCitationTree } from '@/lib/paper_search/citationGraph'
import { getCitationTreeFromCache } from '@/lib/paper_search/paperMetadataCache'

export async function GET(request) {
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

    // Check if tree is already cached in database
    const cachedTree = await getCitationTreeFromCache(searchQuery);
    if (cachedTree) {
      console.log("✅ Found cached citation tree, returning immediately");
      return NextResponse.json({ tree: cachedTree }, {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=3600'
        }
      });
    }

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

    // Return the tree wrapped in tree property
    return NextResponse.json({ tree }, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=3600'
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
