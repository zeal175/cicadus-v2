// /app/api/citations/semantic/route.js
import { NextResponse } from "next/server";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";
import {
  analyzeRelationships,
  formatRelationshipsForTree,
} from "@/lib/paper_search/geminiRelationshipAnalyzer";
import { 
  normalizePaperId,
  getCitationTreeFromCache,
  saveCitationTreeToCache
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
    
    // Check cache first (unless force refresh is requested)
    if (!forceRefresh) {
      const cachedTree = await getCitationTreeFromCache(cleanId);
      if (cachedTree) {
        console.log("🔄 Using cached citation tree for:", cleanId);
        return NextResponse.json(cachedTree);
      }
    }

    console.log(`🔍 Building citation tree for ${cleanId} (depth: ${depth})`);
    const baseTree = await buildCitationTree(cleanId, depth);
    if (!baseTree?.children || baseTree.children.length === 0) {
      return NextResponse.json({ error: "No citation tree found" }, { status: 404 });
    }

    const root = extractRootMetadata(baseTree);
    const children = baseTree.children.slice(0, 20).map((c, i) => ({
      ...c,
      id: c.id || `child-${i}`
    }));

    const enrichedChildren = await analyzeRelationships(root, children);
    const formattedTree = formatRelationshipsForTree(root, enrichedChildren);

    // Save to cache
    await saveCitationTreeToCache(cleanId, formattedTree);

    return NextResponse.json(formattedTree);

  } catch (err) {
    console.error("Semantic citation analysis failed:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

function extractRootMetadata(tree) {
  const meta = tree.metadata || {};
  const rawTitle = tree.title || meta.title || '';
  const cleanTitle = typeof rawTitle === 'string' ? rawTitle.trim() : '';

  return {
    id: tree.id || meta.id || '',
    title: cleanTitle || tree.id || 'Untitled',
    abstract: tree.abstract || meta.abstract || 'No abstract available',
    authors: tree.authors || meta.authors || [],
    year: tree.year || meta.year || '',
    citations: tree.citations ?? meta.citations ?? 0,
    url: tree.url || meta.url || '#'
  };
}
