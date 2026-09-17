import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { extractAndStorePaperContent } from "@/lib/paperContentService";
import { buildCitationContexts, ingestPaperPages, parseAndStoreReferences } from "@/lib/pageIndexingService";
import { uploadPDFToStorage } from "@/lib/storage";
import { handleApiError } from "@/lib/apiErrorHandler";
import { parseZoteroRdfToImportItems } from "@/lib/parseZoteroRdf";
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
  try {
    await supabase
      .from("saved_papers")
      .update({
        ingestion_status: status,
        ingestion_error: error,
        updated_at: new Date().toISOString(),
      })
      .eq("id", savedPaperId);
  } catch (e) {
    console.warn("Could not update Zotero ingestion status:", e?.message || e);
  }
}

async function resolveImportItems(request) {
  const contentType = request.headers.get("content-type") || "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    if (file && typeof file === "object" && "arrayBuffer" in file && typeof file.text === "function") {
      const text = await file.text();
      const items = parseZoteroRdfToImportItems(text);
      return { items, parseKind: "rdf_file" };
    }
    return { items: [], parseKind: null };
  }

  const body = await request.json().catch(() => ({}));

  if (typeof body.rdf === "string" && body.rdf.trim()) {
    const items = parseZoteroRdfToImportItems(body.rdf);
    return { items, parseKind: "rdf_json" };
  }

  if (Array.isArray(body.items)) {
    return { items: body.items, parseKind: "items" };
  }

  return { items: [], parseKind: null };
}

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const { items, parseKind } = await resolveImportItems(request);

    if (items.length === 0) {
      return NextResponse.json(
        {
          error:
            parseKind?.startsWith("rdf")
              ? "No items found in RDF export. Export from Zotero as “Zotero RDF” (.rdf)."
              : "Provide a Zotero RDF file (.rdf), JSON body { rdf: \"...\" }, or { items: [...] } from the Zotero API.",
        },
        { status: 400 }
      );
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
          root_paper_id: item.doi || null,
          upload_source: "zotero",
          external_source: "zotero",
          external_id: item.externalId || null,
          pdf_storage_url: pdfStorageUrl,
          ingestion_status: pdfBuffer || item.fullText ? "processing" : "pending",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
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
                console.warn("[zotero] background paper enrichment failed:", err?.message || err)
              );
            })
            .catch(async (err) => {
              console.error("Error indexing library Zotero PDF:", err);
              await tryUpdateIngestionStatus(supabase, savedPaper.id, "failed", err?.message || "Indexing failed");
            });
        } else if (item.fullText) {
          extractAndStorePaperContent(savedPaper.id, null, user.id, item.fullText)
            .then(async () => {
              summarizeAndDetectPaperConflicts({
                savedPaperId: savedPaper.id,
                citationTree,
                userId: user.id,
              }).catch((err) =>
                console.warn("[zotero] background paper enrichment failed:", err?.message || err)
              );
            })
            .catch(async (err) => {
              console.error("Error storing library Zotero text:", err);
              await tryUpdateIngestionStatus(supabase, savedPaper.id, "failed", err?.message || "Content import failed");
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
    return handleApiError(error, "saved-papers-zotero-import");
  }
}
