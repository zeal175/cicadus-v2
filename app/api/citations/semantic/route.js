// /app/api/citations/semantic/route.js
import { NextResponse } from "next/server";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";
import {
  normalizePaperId,
  getPaperMetadataFromCache,
  savePaperMetadataToCache,
} from "@/lib/paper_search/paperMetadataCache";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawId = searchParams.get("id");
    const forceRefresh = searchParams.get("refresh") === "true";

    if (!rawId) {
      return NextResponse.json({ error: "Paper ID is required" }, { status: 400 });
    }

    const cleanId = normalizePaperId(rawId);
    const depth = parseInt(searchParams.get("depth") || "1");
    
    // Force refresh - no cache checks
    console.log("🔄 Force refresh requested - bypassing cache for:", cleanId);

    console.log(`🔍 Building citation tree with relationship analysis for ${cleanId} (depth: ${depth})`);
    const relationshipEnrichedTree = await buildCitationTree(cleanId, depth);
    
    if (!relationshipEnrichedTree?.children || relationshipEnrichedTree.children.length === 0) {
      return NextResponse.json({ error: "No citation tree found" }, { status: 404 });
    }

    console.log(`✅ Tree built with ${relationshipEnrichedTree.children.length} citations and analyzed relationships`);
    
    // No cache saving - force refresh always

    return NextResponse.json(relationshipEnrichedTree);

  } catch (err) {
    console.error("Semantic citation analysis failed:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const { paperId } = await req.json();
    const cleanId = normalizePaperId(paperId);

    // ... rest of the code ...
  } catch (error) {
    // ... error handling ...
  }
}
