// /app/api/citations/semantic/route.js
import { NextResponse } from "next/server";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";
import { analyzeRelationships, formatRelationshipsForTree } from "@/lib/paper_search/geminiRelationshipAnalyzer";
import { supabase } from "@/lib/supabase";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Paper ID is required" }, { status: 400 });
    }

    const cleanId = id.replace(/(arXiv:)?(.*?)(v\d+)?$/, "$2");

    const rawTree = await buildCitationTree(cleanId, 1);
    if (!rawTree || !rawTree.children) {
      return NextResponse.json({ error: "No citation tree found" }, { status: 404 });
    }

    const root = {
      id: rawTree.id,
      title: rawTree.title,
      abstract: rawTree.abstract,
      authors: rawTree.authors,
      year: rawTree.year,
      citations: rawTree.citations,
      url: rawTree.url,
    };

    const children = rawTree.children.slice(0, 20); // limit for safety

    const enriched = await analyzeRelationships(root, children);
    const formattedTree = formatRelationshipsForTree(root, enriched);

    // Optionally store enriched tree
    await supabase.from("citation_trees").upsert({
      paper_id: cleanId,
      tree: formattedTree,
      updated_at: new Date(),
    });

    return NextResponse.json(formattedTree);
  } catch (err) {
    console.error("Semantic citation analysis failed:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
