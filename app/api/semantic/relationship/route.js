// app/api/semantic/relationship/route.js
import { NextResponse } from "next/server";
import { analyzeRelationships, formatRelationshipsForTree } from "@/lib/paper_search/geminiRelationshipAnalyzer";

export async function POST(req) {
  try {
    const body = await req.json();
    const { parent, children } = body;

    if (!parent || !children || !Array.isArray(children)) {
      return NextResponse.json({ error: "Invalid input: parent or children missing/invalid" }, { status: 400 });
    }

    const enriched = await analyzeRelationships(parent, children);
    return NextResponse.json({ enriched });
  } catch (err) {
    console.error("Semantic relationship enrichment failed:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
