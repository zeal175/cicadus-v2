"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, FileText, Search, ScrollText, Trash2, Upload, X } from "lucide-react";
import { CircularProgress } from "@/components/ui/circular-progress";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { getBrowserTimeZoneHeader } from "@/lib/billing/clientTimezone";
import { pollCitationJobUntilComplete } from "@/lib/logosCitationPoll.js";
import {
  getPaperIngestionStatus,
  isPaperPreparing,
  paperPreparationLabel,
} from "@/lib/logosIngestionStatus";
import { resolveDisplayTitle } from "@/lib/pdfTitleUtils.js";

function paperTitle(paper) {
  return resolveDisplayTitle({
    name: paper.name,
    citationTree: paper.citation_tree,
    rootPaperId: paper.root_paper_id,
  });
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function LogosLeftRail({
  savedPapers = [],
  selectedPaperIds = [],
  conflictPaperIds = [],
  onSelectionChange,
  onPapersChanged,
  onDeletePaper,
}) {
  const [query, setQuery] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [citationPhase, setCitationPhase] = useState("");
  const [importingZotero, setImportingZotero] = useState(false);
  const [deletingPaperId, setDeletingPaperId] = useState(null);
  const pdfInputRef = useRef(null);
  const zoteroInputRef = useRef(null);

  const selectedSet = useMemo(() => new Set(selectedPaperIds), [selectedPaperIds]);
  const conflictSet = useMemo(() => new Set(conflictPaperIds), [conflictPaperIds]);
  const filteredPapers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return savedPapers;
    return savedPapers.filter((paper) => {
      const haystack = `${paperTitle(paper)} ${paper.description || ""} ${paper.root_paper_id || ""}`;
      return haystack.toLowerCase().includes(normalizedQuery);
    });
  }, [query, savedPapers]);

  const handleTogglePaper = (paperId) => {
    const next = new Set(selectedSet);
    if (next.has(paperId)) next.delete(paperId);
    else next.add(paperId);
    onSelectionChange?.(Array.from(next));
  };

  const handleDeletePaper = async (event, paper) => {
    event.preventDefault();
    event.stopPropagation();
    if (!onDeletePaper || deletingPaperId) return;

    const title = paperTitle(paper);
    const confirmed = window.confirm(
      `Remove “${title}” from your library?\n\nThis cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingPaperId(paper.id);
    try {
      await onDeletePaper(paper.id);
      toast({
        title: "Paper removed",
        description: title,
      });
    } catch (error) {
      toast({
        title: "Could not delete paper",
        description: error?.message || "Try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setDeletingPaperId(null);
    }
  };

  const handleDeleteSelected = async () => {
    if (!onDeletePaper || selectedPaperIds.length === 0 || deletingPaperId) return;

    const count = selectedPaperIds.length;
    const confirmed = window.confirm(
      `Remove ${count} selected paper${count === 1 ? "" : "s"} from your library?\n\nThis cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingPaperId("bulk");
    try {
      for (const paperId of selectedPaperIds) {
        await onDeletePaper(paperId, { skipRefresh: true });
      }
      onSelectionChange?.([]);
      await onPapersChanged?.();
      toast({
        title: count === 1 ? "Paper removed" : `${count} papers removed`,
      });
    } catch (error) {
      toast({
        title: "Could not delete papers",
        description: error?.message || "Try again in a moment.",
        variant: "destructive",
      });
      await onPapersChanged?.();
    } finally {
      setDeletingPaperId(null);
    }
  };

  const uploadPdfFiles = async (files) => {
    const pdfFiles = Array.from(files || []).filter((file) => file.type === "application/pdf");
    if (pdfFiles.length === 0) {
      toast({
        title: "PDF required",
        description: "Drop or select one or more PDF files.",
        variant: "destructive",
      });
      return;
    }

    setUploading(true);
    setCitationPhase("");
    try {
      for (let index = 0; index < pdfFiles.length; index += 1) {
        const file = pdfFiles[index];
        const formData = new FormData();
        formData.append("files", file);
        setCitationPhase(`Uploading ${index + 1} of ${pdfFiles.length}`);

        const response = await fetch("/api/saved-papers/upload", {
          method: "POST",
          body: formData,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok && response.status !== 207) {
          throw new Error(result.error || "PDF upload failed");
        }

        const paper = result.paper || result.papers?.[0];
        if (!paper?.id) {
          throw new Error(result.errors?.[0]?.error || "Could not save PDF to Logos");
        }

        setCitationPhase(`Indexing ${index + 1} of ${pdfFiles.length}`);
        const jobResponse = await fetch("/api/citation-jobs", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getBrowserTimeZoneHeader(),
          },
          body: JSON.stringify({
            jobType: "citation_tree",
            title: paper.name || file.name.replace(/\.pdf$/i, ""),
            paperId: "pdf_upload",
            pdfContent: await readFileAsBase64(file),
            filename: file.name,
            savedPaperId: paper.id,
          }),
        });
        const jobPayload = await jobResponse.json().catch(() => ({}));
        if (!jobResponse.ok || !jobPayload.jobId) {
          throw new Error(jobPayload.error || "Failed to start paper indexing");
        }
        await pollCitationJobUntilComplete(jobPayload.jobId);
      }

      toast({
        title: "Papers added",
        description:
          pdfFiles.length === 1
            ? "Paper indexed. Logos is extracting claims in the background."
            : `${pdfFiles.length} papers indexed. Logos is extracting claims in the background.`,
      });
      await onPapersChanged?.();
    } catch (error) {
      toast({
        title: "Paper import failed",
        description: error.message || "Could not add papers to Logos",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
      setCitationPhase("");
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  };

  const importZoteroRdf = async (file) => {
    if (!file) return;
    setImportingZotero(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/saved-papers/zotero/import", {
        method: "POST",
        body: formData,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok && response.status !== 207) {
        throw new Error(result.error || "Zotero RDF import failed");
      }
      toast({
        title: "Zotero imported",
        description: result.message || "Papers were added to Logos.",
      });
      await onPapersChanged?.();
    } catch (error) {
      toast({
        title: "Zotero import failed",
        description: error.message || "Could not import the Zotero RDF file.",
        variant: "destructive",
      });
    } finally {
      setImportingZotero(false);
      if (zoteroInputRef.current) zoteroInputRef.current.value = "";
    }
  };

  return (
    <aside className="flex h-full min-h-0 flex-col bg-[#191919]/95 text-[#ECECEC] backdrop-blur-md">
      <input
        id="logos-pdf-input"
        ref={pdfInputRef}
        type="file"
        accept="application/pdf"
        multiple
        className="hidden"
        onChange={(event) => uploadPdfFiles(event.target.files)}
      />
      <input
        ref={zoteroInputRef}
        type="file"
        accept=".rdf,application/rdf+xml,text/xml,application/xml,.xml"
        className="hidden"
        onChange={(event) => importZoteroRdf(event.target.files?.[0])}
      />

      <div className="border-b border-white/[0.06] p-3">
        <div className="flex h-8 items-center gap-2 rounded-md border border-white/[0.08] bg-black/20 px-2.5 focus-within:border-[#B7FF77]/25">
          <Search className="h-3.5 w-3.5 flex-shrink-0 text-white/30" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a paper"
            className="min-w-0 flex-1 bg-transparent text-[12px] text-white outline-none placeholder:text-white/25"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} className="text-white/25 hover:text-white/60">
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between text-[10px] text-white/35">
          <span>{savedPapers.length} papers</span>
          {selectedPaperIds.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={Boolean(deletingPaperId)}
                className="text-red-300/70 hover:text-red-300 disabled:opacity-40"
              >
                {deletingPaperId === "bulk" ? "Deleting…" : `Delete ${selectedPaperIds.length}`}
              </button>
              <button
                type="button"
                onClick={() => onSelectionChange?.([])}
                className="text-[#B7FF77]/70 hover:text-[#B7FF77]"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {filteredPapers.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <FileText className="h-6 w-6 text-white/10" />
            <p className="mt-3 text-[12px] text-white/40">
              {savedPapers.length === 0 ? "Add papers to map conflicts" : "No matching papers"}
            </p>
          </div>
        ) : (
          filteredPapers.map((paper) => {
            const selected = selectedSet.has(paper.id);
            const hasConflict = conflictSet.has(paper.id);
            const isPreparing = isPaperPreparing(paper);
            const isFailed = getPaperIngestionStatus(paper) === "failed";
            const isDeleting = deletingPaperId === paper.id;
            return (
              <div
                key={paper.id}
                className={cn(
                  "group flex w-full items-center gap-1 border-b border-white/[0.035] transition-colors",
                  selected ? "bg-[#264f78]/80" : "hover:bg-white/[0.035]"
                )}
              >
                <button
                  type="button"
                  onClick={() => handleTogglePaper(paper.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-left"
                >
                  <span
                    className={cn(
                      "flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center rounded-sm border",
                      selected
                        ? "border-[#B7FF77]/60 bg-[#B7FF77]/15 text-[#B7FF77]"
                        : "border-white/15 text-transparent"
                    )}
                  >
                    <Check className="h-2.5 w-2.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[11.5px] leading-snug text-white/75">
                      {paperTitle(paper)}
                    </span>
                    {isPreparing && (
                      <span className="mt-1 flex items-center gap-1.5 text-[9.5px] text-[#B7FF77]/65">
                        <CircularProgress className="h-2.5 w-2.5 flex-shrink-0" />
                        {paperPreparationLabel(paper)}
                      </span>
                    )}
                    {isFailed && (
                      <span
                        className="mt-1 block truncate text-[9.5px] text-red-300/65"
                        title={paper.ingestion_error || paper.ingestionError || "Paper preparation failed"}
                      >
                        {paperPreparationLabel(paper)}
                      </span>
                    )}
                  </span>
                  {hasConflict && (
                    <span
                      className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-red-400 shadow-[0_0_7px_rgba(239,68,68,0.6)]"
                      title="Involved in a supported conflict"
                    />
                  )}
                </button>
                {onDeletePaper && (
                  <button
                    type="button"
                    onClick={(event) => handleDeletePaper(event, paper)}
                    disabled={Boolean(deletingPaperId)}
                    className={cn(
                      "mr-2 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-white/20 transition-colors",
                      "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                      "hover:bg-red-500/15 hover:text-red-300 disabled:opacity-40"
                    )}
                    title={`Remove ${paperTitle(paper)}`}
                    aria-label={`Remove ${paperTitle(paper)}`}
                  >
                    {isDeleting ? (
                      <CircularProgress className="h-3 w-3" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-white/[0.06] p-3">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => pdfInputRef.current?.click()}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              uploadPdfFiles(event.dataTransfer.files);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            disabled={uploading}
            className={cn(
              "flex h-9 min-w-0 flex-1 items-center justify-center gap-2 rounded-md border border-dashed text-[11px] transition-colors",
              dragActive
                ? "border-[#B7FF77]/40 bg-[#B7FF77]/[0.06] text-[#B7FF77]"
                : "border-white/10 text-white/45 hover:border-white/20 hover:text-white/70"
            )}
          >
            {uploading ? <CircularProgress className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
            <span className="truncate">{uploading ? citationPhase || "Processing" : "Add PDFs"}</span>
          </button>
          <details className="group relative">
            <summary className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-md border border-white/10 text-white/40 hover:bg-white/[0.05] hover:text-white/70">
              <ChevronDown className="h-3.5 w-3.5" />
            </summary>
            <div className="absolute bottom-11 right-0 z-50 w-40 rounded-md border border-white/10 bg-[#222] p-1 shadow-2xl">
              <button
                type="button"
                onClick={() => zoteroInputRef.current?.click()}
                disabled={importingZotero}
                className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-[11px] text-white/55 hover:bg-white/[0.06] hover:text-white/80"
              >
                {importingZotero ? (
                  <CircularProgress className="h-3 w-3" />
                ) : (
                  <ScrollText className="h-3 w-3" />
                )}
                Import Zotero RDF
              </button>
            </div>
          </details>
        </div>
      </div>
    </aside>
  );
}
