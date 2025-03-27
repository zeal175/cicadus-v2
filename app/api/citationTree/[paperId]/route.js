import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET(request, context) {
  try {
    // Await the params before using them.
    const params = await context.params;
    const { paperId } = params;
    const decodedPaperId = decodeURIComponent(paperId);
    console.log("Fetching stored citation tree for:", decodedPaperId);
    
    const { data, error } = await supabase
      .from("citation_trees")
      .select("*")
      .eq("paper_id", decodedPaperId)
      .single();

    if (error || !data) {
      console.warn(`Citation tree for "${decodedPaperId}" not found in the database.`);
      return NextResponse.json({ error: "Citation tree not found" }, { status: 404 });
    }
    
    console.log("Retrieved citation tree:", data.tree);
    return NextResponse.json({ tree: data.tree });
  } catch (err) {
    console.error("Error in GET /api/citationTree:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
