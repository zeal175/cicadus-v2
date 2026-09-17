import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireAuth } from "@/lib/authGuard";
import { generatePaperSummary } from "@/lib/paperSummarizationService";
import { handleApiError } from "@/lib/apiErrorHandler";

export const maxDuration = 300;

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user } = authResult;

    const body = await request.json().catch(() => ({}));
    const paperIds = Array.isArray(body.paperIds)
      ? body.paperIds.filter(Boolean)
      : [];

    if (!paperIds.length) {
      return NextResponse.json({ generated: 0, skipped: 0, failed: [] });
    }

    // Fetch saved_papers for this user
    const { data: papers, error: papersError } = await supabaseAdmin
      .from("saved_papers")
      .select("id, name, citation_tree")
      .eq("user_id", user.id)
      .in("id", paperIds);

    if (papersError) throw papersError;
    if (!papers?.length) return NextResponse.json({ generated: 0, skipped: 0, failed: [] });

    // Check which already have synthesis cards
    const { data: existing } = await supabaseAdmin
      .from("paper_summaries")
      .select("saved_paper_id, synthesis_card")
      .in("saved_paper_id", papers.map(p => p.id));

    const hasCard = new Set(
      (existing || [])
        .filter(s => s.synthesis_card != null)
        .map(s => s.saved_paper_id)
    );

    const missing = papers.filter(p => !hasCard.has(p.id));

    if (!missing.length) {
      return NextResponse.json({ generated: 0, skipped: papers.length, failed: [] });
    }

    // Process in batches of 3 to stay within Gemini rate limits
    const BATCH_SIZE = 3;
    let generated = 0;
    const failed = [];

    for (let i = 0; i < missing.length; i += BATCH_SIZE) {
      const batch = missing.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(p => generatePaperSummary(p.id, p.citation_tree, user.id))
      );
      for (let j = 0; j < results.length; j++) {
        if (results[j].status === "fulfilled") {
          generated++;
        } else {
          failed.push({ id: batch[j].id, reason: results[j].reason?.message || "generation failed" });
        }
      }
    }

    return NextResponse.json({
      generated,
      skipped: papers.length - missing.length,
      failed,
      total: papers.length,
    });
  } catch (error) {
    return handleApiError(error, "batch-generate-cards POST");
  }
}
