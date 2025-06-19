import { NextResponse } from 'next/server'
import { buildCitationTree } from '@/lib/paper_search/citationGraph'
import { extractCitationsFromPdf } from '@/lib/paper_search/pdfCitationExtractor'

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    let cleanId = searchParams.get("id")
    const title = searchParams.get("title")?.trim()
    const depth = parseInt(searchParams.get("depth") || "1") // Default to 1 for direct citations

    if (!cleanId) {
      console.error("💥 No paper ID could be resolved.")
      return NextResponse.json({ error: "Missing paper ID" }, { status: 400 })
    }

    // 🧼 Clean arXiv IDs
    if (cleanId.startsWith("arXiv:")) {
      cleanId = cleanId.substring(6);
    }
    cleanId = cleanId.replace(/v\d+$/, ""); // Remove version

    const isValidArxiv = /^\d{4}\.\d{4,5}$/.test(cleanId);
    if (!isValidArxiv) {
      console.error("💥 Invalid arXiv ID format:", cleanId);
      return NextResponse.json({ error: "Invalid arXiv ID format" }, { status: 400 });
    }
    
    console.log("🔑 Processing citations for:", cleanId);
    
    // Step 1: Extract citations with relationship analysis
    const citations = await extractCitationsFromPdf(cleanId);

    if (!citations || citations.length === 0) {
      console.warn("⚠️ No citations found or extracted for:", cleanId);
      // Return a tree with only the root node
      const emptyTree = await buildCitationTree(cleanId, 0); // Depth 0
      return NextResponse.json({ tree: emptyTree, message: "No citations found for this paper." });
    }
    
    // Step 2: Build the tree using the enriched citation data
    console.log("🌳 Building citation tree with enriched data...");
    const citationTree = await buildCitationTree(cleanId, depth, citations);

    if (!citationTree) {
      console.error("💥 Citation tree build failed for:", cleanId)
      return NextResponse.json({ error: "Could not build citation tree" }, { status: 404 })
    }

    console.log("✅ Citation tree generated with", citationTree.children?.length || 0, "citations");

    const response = NextResponse.json({
      tree: citationTree,
      message: "Citation tree generated successfully"
    });

    // Prevent caching
    response.headers.set('Cache-Control', 'no-store, no-cache');
    response.headers.set('Pragma', 'no-cache');

    return response;

  } catch (error) {
    console.error("💥 Error in citation tree API:", error)
    return NextResponse.json(
      { error: "Failed to generate citation tree", details: error.message },
      { status: 500 }
    )
  }
}
