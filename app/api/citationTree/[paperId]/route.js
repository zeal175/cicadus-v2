import { NextResponse } from "next/server";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";

export async function GET(request, context) {
  try {
    const { paperId } = await context.params; // ✅ Await context.params
    const citationId = decodeURIComponent(paperId); // Handle encoded URLs like arxiv.org/abs/...

    const tree = await buildCitationTree(citationId, 3);

    if (!tree) {
      return NextResponse.json({ error: "Citation tree not found" }, { status: 404 });
    }

    return NextResponse.json({ tree });
  } catch (err) {
   
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
