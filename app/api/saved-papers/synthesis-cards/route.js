import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireAuth } from "@/lib/authGuard";
import { generatePaperSummary } from "@/lib/paperSummarizationService";
import { handleApiError } from "@/lib/apiErrorHandler";

export const maxDuration = 120;

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function GET(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user } = authResult;

    const { searchParams } = new URL(request.url);
    const paperIdsParam = searchParams.get("paperIds");
    const generate = searchParams.get("generate") === "true";

    const paperIds = paperIdsParam
      ? paperIdsParam.split(",").filter((id) => id.trim().length > 0)
      : null;

    // Fetch saved_papers for this user (optionally filtered)
    let papersQuery = supabaseAdmin
      .from("saved_papers")
      .select("id, name, citation_tree, user_id")
      .eq("user_id", user.id);

    if (paperIds?.length) {
      papersQuery = papersQuery.in("id", paperIds);
    }

    const { data: papers, error: papersError } = await papersQuery;
    if (papersError) throw papersError;

    if (!papers?.length) {
      return NextResponse.json({ cards: [] });
    }

    const savedPaperIds = papers.map((p) => p.id);

    // Fetch existing summaries
    const { data: summaries, error: summariesError } = await supabaseAdmin
      .from("paper_summaries")
      .select("saved_paper_id, synthesis_card, generated_at, updated_at")
      .in("saved_paper_id", savedPaperIds);

    if (summariesError) throw summariesError;

    const summaryMap = new Map(
      (summaries || []).map((s) => [s.saved_paper_id, s])
    );

    // On-demand generation for papers missing a synthesis_card (max 5 at a time)
    if (generate) {
      const missing = papers.filter((p) => {
        const s = summaryMap.get(p.id);
        return !s || !s.synthesis_card;
      });

      const batch = missing.slice(0, 5);
      await Promise.allSettled(
        batch.map(async (paper) => {
          try {
            const result = await generatePaperSummary(
              paper.id,
              paper.citation_tree,
              user.id
            );
            summaryMap.set(paper.id, {
              saved_paper_id: paper.id,
              synthesis_card: result.synthesisCard || null,
              generated_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
          } catch (err) {
            console.error(`Failed to generate synthesis card for ${paper.id}:`, err);
          }
        })
      );
    }

    const cards = papers.map((paper) => {
      const summary = summaryMap.get(paper.id);
      return {
        savedPaperId: paper.id,
        title: paper.citation_tree?.title || paper.name || "Untitled",
        synthesis_card: summary?.synthesis_card || null,
        generated_at: summary?.updated_at || summary?.generated_at || null,
      };
    });

    return NextResponse.json({ cards });
  } catch (error) {
    return handleApiError(error, "synthesis-cards GET");
  }
}
