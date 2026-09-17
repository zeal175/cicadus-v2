import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { extractAndStorePaperContent } from "@/lib/paperContentService";
import { buildCitationContexts, ingestPaperPages, parseAndStoreReferences } from "@/lib/pageIndexingService";
import { uploadPDFToStorage } from "@/lib/storage";
import { handleApiError } from "@/lib/apiErrorHandler";
import { summarizeAndDetectPaperConflicts } from "@/lib/paperIngestionWorkflow";

export const maxDuration = 300;

function normalizeZoteroItem(item = {}) {
  const data = item.data || item;
  const creators = Array.isArray(data.creators) ? data.creators : [];
  const authors = creators
    .map((creator) => {
      if (creator.name) return creator.name;
      return [creator.firstName, creator.lastName].filter(Boolean).join(" ").trim();
    })
    .filter(Boolean);

  return {
    externalId: data.key || item.key || data.itemKey || item.itemKey,
    title: data.title || "Untitled Zotero Item",
    abstract: data.abstractNote || data.abstract || "",
    year: data.date ? String(data.date).match(/\d{4}/)?.[0] : null,
    doi: data.DOI || data.doi || null,
    url: data.url || item.url || null,
    authors,
    pdfUrl: data.pdfUrl || item.pdfUrl || data.attachmentUrl || item.attachmentUrl || null,
    fullText: data.fullText || item.fullText || null,
  };
}

async function tryInsertSavedPaper(supabase, insertData) {
  let { data, error } = await supabase
    .from("saved_papers")
    .insert(insertData)
    .select()
    .single();

  if (error?.message?.includes("external_source") || error?.message?.includes("ingestion_status")) {
    const {
      upload_source,
      pdf_storage_url,
      external_source,
      external_id,
      ingestion_status,
      ingestion_error,
      ...legacyInsertData
    } = insertData;
    const retry = await supabase
      .from("saved_papers")
      .insert(legacyInsertData)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) throw error;
  return data;
}

async function tryUpdateIngestionStatus(supabase, savedPaperId, status, error = null) {
  const { error: updateError } = await supabase
    .from("saved_papers")
    .update({
      ingestion_status: status,
      ingestion_error: error,
      updated_at: new Date().toISOString(),
    })
    .eq("id", savedPaperId);
  if (updateError && !/ingestion_status|ingestion_error|schema cache|42703|PGRST204/i.test(updateError.message || "")) {
    console.warn("[project-zotero] ingestion status update failed:", updateError.message);
  }
}

export async function POST(request, { params }) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const { projectId } = await params;
    const body = await request.json().catch(() => ({}));
    const items = Array.isArray(body.items) ? body.items : [];

    if (items.length === 0) {
      return NextResponse.json({ error: "items array is required" }, { status: 400 });
    }

    const { data: project, error: projectError } = await supabase
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .single();

    if (projectError || !project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const imported = [];
    const errors = [];

    for (const rawItem of items) {
      const item = normalizeZoteroItem(rawItem);
      try {
        let pdfStorageUrl = null;
        let pdfBuffer = null;
        if (item.pdfUrl) {
          try {
            const pdfResponse = await fetch(item.pdfUrl);
            if (pdfResponse.ok) {
              pdfBuffer = Buffer.from(await pdfResponse.arrayBuffer());
              pdfStorageUrl = await uploadPDFToStorage(
                pdfBuffer,
                `${item.externalId || Date.now()}.pdf`,
                user.id
              );
            }
          } catch (pdfErr) {
            console.warn("Zotero attachment import failed:", pdfErr?.message || pdfErr);
          }
        }

        const citationTree = {
          title: item.title,
          authors: item.authors,
          abstract: item.abstract,
          year: item.year,
          doi: item.doi,
          url: item.url,
          pdfUrl: pdfStorageUrl || item.pdfUrl,
          pdfContent: item.fullText?.slice(0, 10000) || "",
        };

        const savedPaper = await tryInsertSavedPaper(supabase, {
          user_id: user.id,
          name: item.title,
          description: item.abstract || null,
          citation_tree: citationTree,
          root_paper_id: null,
          upload_source: "zotero",
          external_source: "zotero",
          external_id: item.externalId || null,
          pdf_storage_url: pdfStorageUrl,
          ingestion_status: pdfBuffer || item.fullText ? "processing" : "pending",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

        await supabase
          .from("project_papers")
          .insert({
            project_id: projectId,
            saved_paper_id: savedPaper.id,
            user_id: user.id,
            relevance_score: 3,
            added_at: new Date().toISOString(),
          });

        if (pdfBuffer) {
          ingestPaperPages(savedPaper.id, pdfBuffer, user.id)
            .then(async (pages) => {
              const referencePages = (pages || []).filter((page) => page.section_type === "references");
              const references = await parseAndStoreReferences(savedPaper.id, referencePages);
              await buildCitationContexts(savedPaper.id, pages || [], references || []);
              summarizeAndDetectPaperConflicts({
                savedPaperId: savedPaper.id,
                citationTree,
                userId: user.id,
              }).catch((err) =>
                console.warn("[project-zotero] background paper enrichment failed:", err?.message || err)
              );
            })
            .catch(async (err) => {
              console.error("Error indexing Zotero PDF:", err);
              await tryUpdateIngestionStatus(
                supabase,
                savedPaper.id,
                "failed",
                err?.message || "Indexing failed"
              );
            });
        } else if (item.fullText) {
          extractAndStorePaperContent(savedPaper.id, null, user.id, item.fullText)
            .then(async () => {
              summarizeAndDetectPaperConflicts({
                savedPaperId: savedPaper.id,
                citationTree,
                userId: user.id,
              }).catch((err) =>
                console.warn("[project-zotero] background paper enrichment failed:", err?.message || err)
              );
            })
            .catch(async (err) => {
              console.error("Error enriching Zotero paper:", err);
              await tryUpdateIngestionStatus(
                supabase,
                savedPaper.id,
                "failed",
                err?.message || "Content import failed"
              );
            });
        }

        imported.push(savedPaper);
      } catch (err) {
        errors.push({ title: item.title, error: err?.message || "Import failed" });
      }
    }

    return NextResponse.json({
      imported,
      errors,
      message: `${imported.length} Zotero item${imported.length === 1 ? "" : "s"} imported${errors.length ? ` (${errors.length} failed)` : ""}`,
    }, { status: errors.length ? 207 : 200 });
  } catch (error) {
    return handleApiError(error, "zotero-import");
  }
}
