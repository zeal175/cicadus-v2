import { NextResponse } from 'next/server'
import { buildCitationTree } from '@/lib/paper_search/citationGraph'
import { getCitationTreeFromCache, normalizePaperId } from '@/lib/paper_search/paperMetadataCache'

export async function GET(request) {
  try {
    // Parse URL parameters
    const { searchParams } = new URL(request.url);
    const paperId = searchParams.get("id");
    const forceRefresh = searchParams.get("refresh") === "true";
    const searchQuery = searchParams.get("search");
    
    // Validate input
    if (!paperId && !searchQuery) {
      return NextResponse.json({ 
        error: "Either paper ID or search query is required" 
      }, { 
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    // If we have a search query, use it to find the paper
    if (searchQuery) {
      console.log("🔍 Searching for paper:", searchQuery);
      try {
        const tree = await buildCitationTree(searchQuery);
        return NextResponse.json({ tree }, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=3600'
          }
        });
      } catch (searchError) {
        return NextResponse.json({ 
          error: searchError.message,
          searchQuery: searchQuery
        }, { 
          status: 404,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache'
          }
        });
      }
    }

    // Clean and normalize the arXiv ID
    let cleanId;
    try {
      cleanId = normalizePaperId(paperId);
    } catch (error) {
      // If normalization fails, try to find the paper using the ID as a search query
      try {
        console.log("🔍 ID normalization failed, trying as search query:", paperId);
        const tree = await buildCitationTree(paperId);
        return NextResponse.json({ tree }, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=3600'
          }
        });
      } catch (searchError) {
        return NextResponse.json({ 
          error: "Invalid arXiv ID format and search returned no results",
          details: error.message,
          searchError: searchError.message
        }, { 
          status: 400,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache'
          }
        });
      }
    }

    console.log(`🔍 Processing request for arXiv ID: ${cleanId}`);

    // Check cache unless force refresh is requested
    if (!forceRefresh) {
      const cachedTree = await getCitationTreeFromCache(cleanId);
      if (cachedTree) {
        console.log("✅ Found cached citation tree, returning immediately");
        return NextResponse.json({ tree: cachedTree }, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=3600'
          }
        });
      }
    }

    // Build citation tree
    console.log("🌳 Building citation tree...");
    const tree = await buildCitationTree(cleanId);

    if (!tree) {
      return NextResponse.json({ 
        error: "Failed to generate citation tree",
        paperId: cleanId
      }, { 
        status: 404,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    // Validate tree structure
    if (!tree.id || !tree.title || !Array.isArray(tree.children)) {
      console.error("❌ Invalid tree structure:", tree);
      return NextResponse.json({ 
        error: "Generated tree has invalid structure",
        paperId: cleanId
      }, { 
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    // Return the tree
    return NextResponse.json({ tree }, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=3600'
      }
    });

  } catch (err) {
    console.error("❌ Error in citation tree API:", err);
    return NextResponse.json({ 
      error: err.message || "Internal server error",
      details: process.env.NODE_ENV === 'development' ? err.stack : undefined
    }, { 
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store, no-cache'
      }
    });
  }
}
