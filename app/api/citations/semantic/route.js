// /app/api/citations/semantic/route.js
import { NextResponse } from "next/server";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";
import {
  analyzeRelationships,
  formatRelationshipsForTree,
} from "@/lib/paper_search/geminiRelationshipAnalyzer";
import { supabase } from "@/lib/supabase";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawId = searchParams.get("id");

    if (!rawId) {
      return NextResponse.json({ error: "Paper ID is required" }, { status: 400 });
    }

    const cleanId = rawId.replace(/(arXiv:)?(.*?)(v\d+)?$/, "$2");
    const depth = parseInt(searchParams.get("depth") || "1");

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

    await supabase.from("citation_trees").upsert({
      paper_id: cleanId,
      tree: formattedTree,
      updated_at: new Date(),
    });

    return NextResponse.json(formattedTree); // ✅ Return directly, not wrapped in { tree: ... }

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
