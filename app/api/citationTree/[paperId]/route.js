import { NextResponse } from "next/server";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";

export async function GET(request, { params }) {
  try {
    const { paperId } = params;
    if (!paperId) {
      return NextResponse.json({ error: "paperId is required" }, { status: 400 });
    }

    // Build the citation tree (e.g., up to 3 levels deep)
    const tree = await buildCitationTree(paperId, 3);
    if (!tree) {
      return NextResponse.json({ error: "Citation tree not found" }, { status: 404 });
    }

    return NextResponse.json({ tree });
  } catch (err) {
    console.error("Error building citation tree:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
