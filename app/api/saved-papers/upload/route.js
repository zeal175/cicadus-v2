import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { handleApiError } from "@/lib/apiErrorHandler";
import { extractAndStorePaperContent } from "@/lib/paperContentService";
import { buildCitationContexts, ingestPaperPages, parseAndStoreReferences } from "@/lib/pageIndexingService";
import { syncParsedReferencesToCitationTree } from "@/lib/logosReferenceTreeSync";
import { summarizeAndDetectPaperConflicts } from "@/lib/paperIngestionWorkflow";
import { uploadPDFToStorage } from "@/lib/storage";
import { extractMetadataFromPDFText, fetchArxivApiMetadata } from "@/app/api/citations/tree/route.js";
import { extractArxivIdFromFilename } from "@/lib/pdfTitleUtils";
import pdf from "pdf-parse/lib/pdf-parse.js";

export const maxDuration = 300;

async function tryInsertSavedPaper(supabase, insertData) {
  let { data, error } = await supabase
    .from("saved_papers")
    .insert(insertData)
    .select()
    .single();

  if (error) {
    const missingOptionalColumn =
      error.message?.includes("upload_source") ||
      error.message?.includes("pdf_storage_url") ||
      error.message?.includes("ingestion_status") ||
      error.message?.includes("ingestion_error") ||
      error.message?.includes("external_source") ||
      error.message?.includes("external_id");

    if (missingOptionalColumn) {
      const {
        upload_source,
        pdf_storage_url,
        ingestion_status,
        ingestion_error,
        external_source,
        external_id,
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
    console.warn("Could not update library upload ingestion status:", e?.message || e);
  }
}

async function processLibraryPdf({ file, title, user, supabase }) {
  if (!file || file.type !== "application/pdf") {
    throw new Error(`${file?.name || "File"} is not a PDF`);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let pdfText = "";
  let extractedMetadata = {
    title: title || file.name.replace(/\.pdf$/i, ""),
    description: null,
    authors: [],
  };

  try {
    const pdfData = await pdf(buffer);
    pdfText = pdfData.text || "";
    if (!title) {
      const extracted = extractMetadataFromPDFText(pdfText, file.name, {
        pdfInfo: pdfData.info && typeof pdfData.info === "object" ? pdfData.info : {},
      });
      extractedMetadata = {
        title: extracted.title || file.name.replace(/\.pdf$/i, ""),
        description: extracted.abstract || null,
        authors: extracted.authors || [],
      };
    }
  } catch (parseError) {
    console.error("Error parsing library PDF:", parseError);
  }

  // If title looks like an arXiv ID or is missing, try arXiv API enrichment
  const arxivId = extractArxivIdFromFilename(file.name)
    || (pdfText.match(/arXiv:(\d{4}\.\d{4,5}(?:v\d+)?)/i) || [])[1];

  if (arxivId && (!extractedMetadata.title || /^arXiv:/i.test(extractedMetadata.title || ""))) {
    try {
      const arxivMeta = await fetchArxivApiMetadata(arxivId);
      if (arxivMeta?.title) {
        console.log(`📚 arXiv enrichment successful for ${arxivId}: "${arxivMeta.title}"`);
        extractedMetadata.title = arxivMeta.title;
        if (arxivMeta.authors?.length) extractedMetadata.authors = arxivMeta.authors;
        if (arxivMeta.abstract && !extractedMetadata.description) extractedMetadata.description = arxivMeta.abstract;
      }
    } catch (err) {
      console.warn("[upload] arXiv lookup failed:", err?.message);
    }
  }

  const pdfStorageUrl = await uploadPDFToStorage(buffer, file.name, user.id);
  const citationTree = {
    title: extractedMetadata.title,
    authors: extractedMetadata.authors,
    abstract: extractedMetadata.description || "",
    year: new Date().getFullYear(),
    pdfUrl: pdfStorageUrl,
    pdfContent: pdfText.substring(0, 10000),
  };

  const savedPaper = await tryInsertSavedPaper(supabase, {
    user_id: user.id,
    name: extractedMetadata.title,
    description: extractedMetadata.description || null,
    citation_tree: citationTree,
    root_paper_id: null,
    upload_source: "pdf_upload",
    external_source: "manual",
    external_id: null,
    pdf_storage_url: pdfStorageUrl,
    ingestion_status: "processing",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  const indexingTasks = [
    ingestPaperPages(savedPaper.id, buffer, user.id)
      .then(async (pages) => {
        const referencePages = (pages || []).filter((page) => page.section_type === "references");
        const references = await parseAndStoreReferences(savedPaper.id, referencePages);
        await syncParsedReferencesToCitationTree(supabase, savedPaper.id, references);
        await buildCitationContexts(savedPaper.id, pages || [], references || []);
        // Fire-and-forget enrichment after structured paper pages exist. The
        // workflow owns extracting_claims -> indexed status transitions.
        summarizeAndDetectPaperConflicts({
          savedPaperId: savedPaper.id,
          citationTree,
          userId: user.id,
        }).catch((err) =>
          console.warn("[upload] background paper enrichment failed:", err?.message || err)
        );
      })
      .catch(async (err) => {
        console.error("Error indexing library PDF:", err);
        await tryUpdateIngestionStatus(supabase, savedPaper.id, "failed", err?.message || "Indexing failed");
      }),
  ];

  if (pdfStorageUrl && pdfText) {
    indexingTasks.push(
      extractAndStorePaperContent(savedPaper.id, pdfStorageUrl, user.id, pdfText).catch((err) =>
        console.error("Error extracting library paper content:", err)
      )
    );
  }

  Promise.allSettled(indexingTasks).catch(() => {});

  return savedPaper;
}

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const formData = await request.formData();
    const singleFile = formData.get("file");
    const multipleFiles = formData.getAll("files").filter(Boolean);
    const files = multipleFiles.length > 0 ? multipleFiles : singleFile ? [singleFile] : [];
    const title = formData.get("title") || null;

    if (files.length === 0) {
      return NextResponse.json({ error: "Please upload at least one PDF file" }, { status: 400 });
    }

    const papers = [];
    const errors = [];

    for (const file of files) {
      try {
        const paper = await processLibraryPdf({
          file,
          title: files.length === 1 ? title : null,
          user,
          supabase,
        });
        papers.push(paper);
      } catch (err) {
        console.error(`Error processing library PDF ${file?.name || "Unknown PDF"}:`, err);
        errors.push({ fileName: file?.name || "Unknown PDF", error: err.message || "Upload failed" });
      }
    }

    if (papers.length === 0) {
      return NextResponse.json({ error: "Failed to upload PDFs", errors }, { status: 500 });
    }

    return NextResponse.json({
      paper: papers[0],
      papers,
      errors,
      message: `${papers.length} PDF${papers.length === 1 ? "" : "s"} added to Cicadus Logos${errors.length ? ` (${errors.length} failed)` : ""}`,
    }, { status: errors.length ? 207 : 200 });
  } catch (error) {
    return handleApiError(error, "saved-papers-upload");
  }
}
