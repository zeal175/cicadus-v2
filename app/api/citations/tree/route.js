import { NextResponse } from 'next/server'
import { buildCitationTree } from '@/lib/paper_search/citationGraph'
import { fetchWithBackoff, extractProperPaperId } from '@/lib/paper_search/semanticCitations'

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    let cleanId = searchParams.get("id")
    const title = searchParams.get("title")?.trim()
    const depth = parseInt(searchParams.get("depth") || "2")

    if (!cleanId) {
      console.error("💥 No paper ID could be resolved.")
      return NextResponse.json({ error: "Missing paper ID" }, { status: 400 })
    }

    // 🧼 Clean arXiv IDs but preserve version numbers
    if (cleanId.startsWith("arXiv:")) {
      cleanId = cleanId.substring(6);
    }

    // Validate the cleaned ID format
    const isValidArxiv = /^\d{4}\.\d{4,5}(?:v\d+)?$/.test(cleanId);
    if (!isValidArxiv) {
      console.error("💥 Invalid arXiv ID format:", cleanId);
      return NextResponse.json({ error: "Invalid arXiv ID format" }, { status: 400 });
    }
    
    console.log("🔑 Building citation tree for:", cleanId);
    const citationTree = await buildCitationTree(cleanId, depth);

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
