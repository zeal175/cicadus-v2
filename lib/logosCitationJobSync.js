import { createClient } from "@supabase/supabase-js";
import { mergeCitationTreeWithJobResult } from "@/lib/citationTreePayload.js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabaseAdmin =
  supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null;

/**
 * After a citation_tree job completes, persist merged tree + metadata onto the library row
 * when the job was started with message_payload.logosSavedPaperId.
 */
export async function syncLogosSavedPaperAfterCitationJob(jobId, resultJson) {
  if (!supabaseAdmin || !jobId || !resultJson) return;

  try {
    const { data: jobRow, error: jobErr } = await supabaseAdmin
      .from("citation_jobs")
      .select("user_id, message_payload")
      .eq("id", jobId)
      .single();

    if (jobErr || !jobRow) return;

    const savedPaperId = jobRow.message_payload?.logosSavedPaperId;
    if (!savedPaperId || typeof savedPaperId !== "string") return;

    const merged = mergeCitationTreeWithJobResult(resultJson);
    const tree = merged || resultJson.citationTree;
    if (!tree || typeof tree !== "object") return;

    /** Mirror chat-form / MessageItem: embed job UUID on tree for CitationGraphView + PDF URL fetch */
    const citationTreePayload = {
      ...(merged || tree),
      citationJobUuid: jobId,
    };

    const pdfUrl =
      resultJson.pdfStorageUrl ||
      resultJson.storageUrl ||
      tree.pdfUrl ||
      tree.pdf_storage_url ||
      null;

    const baseUpdates = {
      citation_tree: citationTreePayload,
      updated_at: new Date().toISOString(),
    };

    if (pdfUrl && typeof pdfUrl === "string") {
      baseUpdates.pdf_storage_url = pdfUrl;
    }

    if (tree.title && typeof tree.title === "string" && tree.title.trim()) {
      baseUpdates.name = tree.title.trim().slice(0, 500);
    }

    const abstract = tree.abstract ?? tree.summary;
    if (abstract && typeof abstract === "string" && abstract.trim()) {
      baseUpdates.description = abstract.trim().slice(0, 4000);
    }

    const rootId = tree.arxivId || tree.paperId || tree.openAlexId || tree.doi;
    if (rootId && typeof rootId === "string") {
      baseUpdates.root_paper_id = rootId.slice(0, 512);
    }

    const baseSansPdf = { ...baseUpdates };
    delete baseSansPdf.pdf_storage_url;

    /**
     * Prefer optional columns when present in DB (migrations may lag).
     * Citation-tree completion must not mark the paper indexed: page indexing
     * and claim extraction have their own lifecycle and may still be running.
     */
    const attempts = [
      { ...baseUpdates, job_id: jobId },
      baseUpdates,
      { ...baseSansPdf, job_id: jobId },
      baseSansPdf,
    ];

    let lastErr = null;
    for (const updates of attempts) {
      const { error: upErr } = await supabaseAdmin
        .from("saved_papers")
        .update(updates)
        .eq("id", savedPaperId)
        .eq("user_id", jobRow.user_id);

      if (!upErr) return;
      lastErr = upErr;
      const msg = upErr.message || "";
      if (
        !/column|schema cache|42703|PGRST204|pdf_storage_url/i.test(msg)
      ) {
        break;
      }
    }
    if (lastErr) {
      console.warn("[logosCitationJobSync] saved_papers update failed:", lastErr.message);
    }
  } catch (e) {
    console.warn("[logosCitationJobSync] sync success handler:", e?.message || e);
  }
}

/**
 * Mark library paper ingestion failed when a Logos-linked citation job errors.
 */
export async function syncLogosSavedPaperJobFailure(jobId) {
  if (!supabaseAdmin || !jobId) return;

  try {
    const { data: jobRow, error: jobErr } = await supabaseAdmin
      .from("citation_jobs")
      .select("user_id, message_payload, job_type")
      .eq("id", jobId)
      .single();

    if (jobErr || !jobRow || jobRow.job_type !== "citation_tree") return;

    const savedPaperId = jobRow.message_payload?.logosSavedPaperId;
    if (!savedPaperId || typeof savedPaperId !== "string") return;

    const failAttempts = [
      {
        ingestion_status: "failed",
        ingestion_error: "Citation tree generation failed",
        updated_at: new Date().toISOString(),
      },
      {
        ingestion_status: "failed",
        updated_at: new Date().toISOString(),
      },
    ];
    for (const patch of failAttempts) {
      const { error } = await supabaseAdmin
        .from("saved_papers")
        .update(patch)
        .eq("id", savedPaperId)
        .eq("user_id", jobRow.user_id)
        .not("ingestion_status", "in", "(processing,extracting_claims)");
      if (!error) break;
    }
  } catch (e) {
    console.warn("[logosCitationJobSync] sync failure handler:", e?.message || e);
  }
}
