import { createClient } from "@supabase/supabase-js";
import { generatePaperSummary } from "@/lib/paperSummarizationService";
import { runConflictDetectionForPaper } from "@/lib/paperConflictWorkflow.js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseAdmin =
  supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null;

async function updateIngestionStatus(savedPaperId, userId, status) {
  if (!supabaseAdmin || !savedPaperId || !userId) return;

  let query = supabaseAdmin
    .from("saved_papers")
    .update({
      ingestion_status: status,
      ingestion_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", savedPaperId)
    .eq("user_id", userId);

  // Never revive a paper that page indexing already marked failed.
  if (status === "extracting_claims" || status === "indexed") {
    query = query.neq("ingestion_status", "failed");
  }

  const { error } = await query;

  if (error) {
    console.warn(
      `[logos-conflicts] Could not set ingestion status to ${status}:`,
      error.message
    );
  }
}

/**
 * Runs after usable paper content has been stored. Callers intentionally start
 * this without awaiting it so uploads remain responsive.
 */
export async function summarizeAndDetectPaperConflicts({
  savedPaperId,
  citationTree,
  userId,
}) {
  const workflowId = `paper-${String(savedPaperId).slice(0, 8)}`;
  await updateIngestionStatus(savedPaperId, userId, "extracting_claims");
  try {
    console.log(`[logos-conflicts] [${workflowId}] summarization started`);
    const summary = await generatePaperSummary(savedPaperId, citationTree, userId);
    console.log(`[logos-conflicts] [${workflowId}] summarization complete; starting conflict detection`);

    try {
      const result = await runConflictDetectionForPaper({ savedPaperId, userId });
      console.log(`[logos-conflicts] [${workflowId}] enrichment complete`, result);
    } catch (error) {
      // Conflict analysis is enrichment; it must never turn a successful ingest
      // into a failed paper upload.
      console.warn(
        `[logos-conflicts] [${workflowId}] background workflow failed:`,
        error?.message || error
      );
    }

    return summary;
  } finally {
    // Summarization/claim enrichment is soft-fail work. Page indexing failures
    // are marked by their caller before this workflow is started.
    await updateIngestionStatus(savedPaperId, userId, "indexed");
  }
}
