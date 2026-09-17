"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Library,
  PanelLeft,
  ScanSearch,
  Upload,
  X,
} from "lucide-react";
import CitationGraphView from "@/components/citationGraph/citationGraphView";
import LogosConflictDetail from "@/components/logos/LogosConflictDetail";
import LogosConflicts from "@/components/logos/LogosConflicts";
import LogosGap from "@/components/logos/LogosGap";
import LogosLeftRail from "@/components/logos/LogosLeftRail";
import LogosMark, { LogosBetaTag } from "@/components/logos/LogosMark";
import { Button } from "@/components/ui/button";
import { CircularProgress } from "@/components/ui/circular-progress";
import { cn } from "@/lib/utils";
import { displayAuthors, displayText } from "@/lib/utils/displayText";
import { useLogosConflicts } from "@/lib/hooks/useLogosConflicts";
import { useLogosGraph } from "@/lib/hooks/useLogosGraph";
import {
  getPaperIngestionStatus,
  isPaperPreparing,
} from "@/lib/logosIngestionStatus";

export default function LogosShell({
  savedPapers = [],
  loading = false,
  error = null,
  onRefresh,
  onDeletePaper,
}) {
  const router = useRouter();
  const [selectedPaperIds, setSelectedPaperIds] = useState([]);
  const [paperDrawerOpen, setPaperDrawerOpen] = useState(false);
  const [conflictPanelOpen, setConflictPanelOpen] = useState(false);
  const [conflictPanelView, setConflictPanelView] = useState("list");
  const [gapSheetOpen, setGapSheetOpen] = useState(false);
  const [scanInProgress, setScanInProgress] = useState(false);

  const stableSelectedPaperIds = useMemo(() => {
    const availablePaperIds = new Set(savedPapers.map((paper) => paper.id));
    return selectedPaperIds.filter((id) => availablePaperIds.has(id));
  }, [savedPapers, selectedPaperIds]);

  const handleSelectionChange = useCallback((nextPaperIds) => {
    const availablePaperIds = new Set(savedPapers.map((paper) => paper.id));
    const filtered = Array.isArray(nextPaperIds)
      ? nextPaperIds.filter((id) => availablePaperIds.has(id))
      : [];
    setSelectedPaperIds(filtered);
  }, [savedPapers]);

  const workspaceEnabled = !loading && !error;
  const conflictHook = useLogosConflicts({
    savedPapers,
    selectedPaperIds: stableSelectedPaperIds,
    enabled: workspaceEnabled,
  });

  const graphHook = useLogosGraph({
    savedPapers,
    selectedPaperIds: stableSelectedPaperIds,
    onSelectionChange: handleSelectionChange,
    onConflictSelect: (conflictId) => {
      conflictHook.setSelectedConflictId(conflictId);
      setConflictPanelView("detail");
      setConflictPanelOpen(true);
      setGapSheetOpen(false);
    },
    enabled: workspaceEnabled,
  });

  const conflictPaperIds = useMemo(() => {
    const ids = new Set();
    for (const conflict of conflictHook.conflicts) {
      if (conflict.paperAId) ids.add(conflict.paperAId);
      if (conflict.paperBId) ids.add(conflict.paperBId);
    }
    return Array.from(ids);
  }, [conflictHook.conflicts]);

  const preparingPapers = useMemo(
    () => savedPapers.filter(isPaperPreparing),
    [savedPapers]
  );
  const papersInScanScope = useMemo(() => {
    if (stableSelectedPaperIds.length === 0) return savedPapers;
    const selectedIds = new Set(stableSelectedPaperIds);
    return savedPapers.filter((paper) => selectedIds.has(paper.id));
  }, [savedPapers, stableSelectedPaperIds]);
  const scanBlockedByPreparation = papersInScanScope.some(isPaperPreparing);
  const preparationMessage = useMemo(() => {
    const indexingCount = preparingPapers.filter(
      (paper) => getPaperIngestionStatus(paper) === "processing"
    ).length;
    const claimCount = preparingPapers.filter(
      (paper) => getPaperIngestionStatus(paper) === "extracting_claims"
    ).length;
    const countLabel = `${preparingPapers.length} of ${savedPapers.length} paper${
      savedPapers.length === 1 ? "" : "s"
    }`;

    if (indexingCount > 0 && claimCount > 0) return `Preparing ${countLabel}`;
    if (indexingCount > 0) return `Indexing PDFs · ${countLabel}`;
    return `Extracting claims · ${countLabel}`;
  }, [preparingPapers, savedPapers.length]);

  const handlePapersChanged = useCallback(async () => {
    await onRefresh?.();
    await Promise.all([
      graphHook.loadGraph({ silent: true }),
      conflictHook.loadConflicts({ silent: true }),
    ]);
  }, [onRefresh, graphHook.loadGraph, conflictHook.loadConflicts]);

  const handleDeletePaper = useCallback(
    async (paperId, { skipRefresh = false } = {}) => {
      if (!paperId || !onDeletePaper) return;
      await onDeletePaper(paperId);
      setSelectedPaperIds((prev) => prev.filter((id) => id !== paperId));
      if (!skipRefresh) {
        await Promise.all([
          graphHook.loadGraph({ silent: true }),
          conflictHook.loadConflicts({ silent: true }),
        ]);
      }
    },
    [onDeletePaper, graphHook.loadGraph, conflictHook.loadConflicts]
  );

  const handleScanConflicts = useCallback(async () => {
    if (scanBlockedByPreparation) return;
    setConflictPanelView("list");
    setConflictPanelOpen(true);
    setScanInProgress(true);
    try {
      await graphHook.loadGraph({ mode: "scan_conflicts" });
      await conflictHook.loadConflicts({ silent: true });
    } finally {
      setScanInProgress(false);
    }
  }, [scanBlockedByPreparation, graphHook.loadGraph, conflictHook.loadConflicts]);

  const openConflictInbox = useCallback(() => {
    conflictHook.setSelectedConflictId(null);
    setConflictPanelView("list");
    setConflictPanelOpen(true);
    setGapSheetOpen(false);
  }, [conflictHook.setSelectedConflictId]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setPaperDrawerOpen((current) => !current);
      }
      if (event.key === "Escape") {
        if (gapSheetOpen) setGapSheetOpen(false);
        else if (conflictPanelOpen) setConflictPanelOpen(false);
        else if (paperDrawerOpen) setPaperDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [conflictPanelOpen, gapSheetOpen, paperDrawerOpen]);

  useEffect(() => {
    if (!onRefresh) return;
    if (!savedPapers.some(isPaperPreparing)) return;
    const timer = window.setInterval(() => onRefresh(), 5000);
    return () => window.clearInterval(timer);
  }, [onRefresh, savedPapers]);

  return (
    <div className="relative h-[100dvh] max-h-[100dvh] min-h-0 overflow-hidden bg-[#050505] text-[#ECECEC]">
      <main className="absolute inset-0">
        {loading ? (
          <div className="flex h-full items-center justify-center text-[13px] text-white/45">
            <CircularProgress className="mr-2.5 h-5 w-5" />
            Loading Logos…
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <p className="text-[13px] text-red-300/80">{error}</p>
            <Button
              type="button"
              onClick={() => onRefresh?.()}
              className="mt-4 h-8 border border-white/10 bg-white/[0.04] px-3 text-[12px] text-white/70 hover:bg-white/[0.08]"
            >
              Try again
            </Button>
          </div>
        ) : graphHook.graph ? (
          <CitationGraphView
            citationId={graphHook.graph.id}
            citationData={graphHook.graph}
            jobId={graphHook.resolvedGraphJobId || undefined}
            uiMode="logos"
            onGraphNodeFocus={graphHook.handleGraphNodeFocus}
            onGraphLinkFocus={graphHook.handleGraphLinkFocus}
            focusPaperIds={stableSelectedPaperIds}
            focusClusterNodeId={graphHook.focusClusterNodeId}
            selectedNodeId={graphHook.focusClusterNodeId}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <LogosMark className="h-8 w-8 opacity-35" />
            <p className="mt-4 text-[13px] text-white/50">Your conflict map starts with two papers</p>
            <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-white/25">
              Add PDFs and Logos will extract claims, compare related evidence, and draw supported conflicts.
            </p>
            <button
              type="button"
              onClick={() => document.getElementById("logos-pdf-input")?.click()}
              className="mt-5 flex h-8 items-center gap-2 rounded-md bg-[#B7FF77] px-3 text-[11px] font-medium text-black hover:bg-[#9BE62A]"
            >
              <Upload className="h-3.5 w-3.5" />
              Add papers
            </button>
          </div>
        )}
      </main>

      <header className="absolute inset-x-0 top-0 z-40 flex h-12 items-center border-b border-white/[0.06] bg-[#050505]/75 px-2.5 backdrop-blur-sm sm:px-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="flex h-7 w-7 items-center justify-center rounded-md text-white/35 hover:bg-white/[0.06] hover:text-white/70"
            title="Back"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <LogosMark className="h-4 w-4 flex-shrink-0" />
          <h1 className="truncate text-[12px] font-medium tracking-wide text-white/80">Logos</h1>
          <LogosBetaTag />
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={openConflictInbox}
            className={cn(
              "flex h-7 items-center gap-1.5 rounded-md border px-2 text-[10.5px] transition-colors",
              conflictPanelOpen
                ? "border-red-400/25 bg-red-400/[0.09] text-red-200/80"
                : "border-white/[0.08] bg-black/20 text-white/45 hover:border-red-400/20 hover:text-red-200/70"
            )}
          >
            {conflictHook.loading ? (
              <CircularProgress className="h-3 w-3 text-red-200/70" />
            ) : (
              <AlertTriangle className="h-3 w-3 text-red-300/70" />
            )}
            <span>{conflictHook.conflicts.length}</span>
            <span className="hidden sm:inline">conflicts</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById("logos-pdf-input")?.click()}
            className="hidden h-7 items-center gap-1.5 rounded-md px-2 text-[10.5px] text-white/45 hover:bg-white/[0.06] hover:text-white/75 sm:flex"
          >
            <Upload className="h-3 w-3" />
            Add PDF
          </button>
          <Button
            type="button"
            size="sm"
            onClick={handleScanConflicts}
            disabled={
              graphHook.loading ||
              scanInProgress ||
              savedPapers.length < 2 ||
              scanBlockedByPreparation
            }
            title={
              scanBlockedByPreparation
                ? "Wait for claim extraction to finish"
                : "Scan this paper set for supported conflicts"
            }
            className="h-7 rounded-md bg-[#B7FF77] px-2.5 text-[10.5px] font-medium text-black hover:bg-[#9BE62A] disabled:opacity-40"
          >
            {scanInProgress ? (
              <CircularProgress className="mr-1.5 h-3 w-3" />
            ) : (
              <ScanSearch className="mr-1.5 h-3 w-3" />
            )}
            <span className="hidden sm:inline">
              {scanInProgress ? "Scanning…" : "Scan conflicts"}
            </span>
            <span className="sm:hidden">{scanInProgress ? "Scanning…" : "Scan"}</span>
          </Button>
          <button
            type="button"
            onClick={() => setPaperDrawerOpen((current) => !current)}
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
              paperDrawerOpen
                ? "bg-white/[0.08] text-white/75"
                : "text-white/40 hover:bg-white/[0.06] hover:text-white/70"
            )}
            title="Toggle paper library (⌘B)"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <aside
        className={cn(
          "absolute bottom-0 left-0 top-12 z-30 w-[min(280px,88vw)] border-r border-white/[0.06] shadow-[18px_0_45px_rgba(0,0,0,0.35)] transition-transform duration-200",
          paperDrawerOpen ? "translate-x-0" : "-translate-x-full"
        )}
        aria-hidden={!paperDrawerOpen}
      >
        <LogosLeftRail
          savedPapers={savedPapers}
          selectedPaperIds={stableSelectedPaperIds}
          conflictPaperIds={conflictPaperIds}
          onSelectionChange={handleSelectionChange}
          onPapersChanged={handlePapersChanged}
          onDeletePaper={handleDeletePaper}
        />
      </aside>

      <aside
        className={cn(
          "absolute bottom-0 right-0 top-12 z-30 w-[min(390px,94vw)] border-l border-white/[0.06] bg-[#191919]/95 shadow-[-18px_0_45px_rgba(0,0,0,0.35)] backdrop-blur-md transition-transform duration-200",
          conflictPanelOpen ? "translate-x-0" : "translate-x-full"
        )}
        aria-hidden={!conflictPanelOpen}
      >
        <button
          type="button"
          onClick={() => setConflictPanelOpen(false)}
          className="absolute right-3 top-3 z-10 rounded p-1 text-white/25 hover:bg-white/[0.06] hover:text-white/70"
          title="Close conflict panel"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        {conflictPanelView === "detail" && conflictHook.selectedConflict ? (
          <LogosConflictDetail
            conflict={conflictHook.selectedConflict}
            onBack={() => {
              conflictHook.setSelectedConflictId(null);
              setConflictPanelView("list");
              setGapSheetOpen(false);
            }}
            onPaperClick={(paperId) => {
              handleSelectionChange([paperId]);
              setPaperDrawerOpen(true);
            }}
            onResolve={(conflict) => {
              handleSelectionChange([conflict.paperAId, conflict.paperBId]);
              setGapSheetOpen(true);
            }}
          />
        ) : (
          <LogosConflicts
            conflictHook={conflictHook}
            selectedPaperCount={stableSelectedPaperIds.length}
            onSelectConflict={() => {
              setConflictPanelView("detail");
              setGapSheetOpen(false);
            }}
          />
        )}
      </aside>

      {graphHook.lastNode && !paperDrawerOpen && (
        <section className="absolute left-4 top-16 z-20 w-[min(320px,calc(100vw-2rem))] overflow-hidden rounded-lg border border-white/[0.08] bg-[#191919]/92 shadow-[0_18px_45px_rgba(0,0,0,0.4)] backdrop-blur-md">
          <div
            className={cn(
              "h-0.5 w-full",
              graphHook.lastNode.nodeType === "paper"
                ? "bg-[#B7FF77]"
                : graphHook.lastNode.nodeType === "discovery"
                  ? "bg-[#f472b6]"
                  : "bg-[#3b82f6]"
            )}
          />
          <div className="flex items-start gap-3 p-3.5">
            <span
              className={cn(
                "mt-1 h-3 w-3 flex-shrink-0 rounded-full border-2",
                graphHook.lastNode.nodeType === "paper"
                  ? "border-[#84cc16] bg-[#a3e635]"
                  : graphHook.lastNode.nodeType === "discovery"
                    ? "rotate-45 rounded-sm border-[#fda4cf] bg-[#f472b6]/25"
                    : "border-[#3b82f6] bg-[#172033]"
              )}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/30">
                {graphHook.lastNode.nodeType === "paper"
                  ? "Library paper"
                  : graphHook.lastNode.nodeType === "discovery"
                    ? "Citing paper"
                    : (graphHook.lastNode.citedByPaperIds?.length || 0) > 1
                      ? "Shared reference"
                      : "Reference"}
              </p>
              <h2 className="mt-1.5 line-clamp-3 text-[12.5px] font-medium leading-snug text-white/85">
                {displayText(graphHook.lastNode.title, "Untitled paper")}
              </h2>
              {graphHook.lastNode.authors && (
                <p className="mt-2 line-clamp-2 text-[10.5px] leading-relaxed text-white/35">
                  {displayAuthors(graphHook.lastNode.authors, "")}
                </p>
              )}
              {(graphHook.lastNode.abstract || graphHook.lastNode.description) && (
                <p className="mt-2 line-clamp-3 text-[10.5px] leading-relaxed text-white/45">
                  {displayText(graphHook.lastNode.abstract || graphHook.lastNode.description, "")}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={graphHook.clearGraphFocus}
              className="rounded p-1 text-white/25 hover:bg-white/[0.06] hover:text-white/65"
              title="Clear focus"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      )}

      {gapSheetOpen && conflictHook.selectedConflict && (
        <>
          <button
            type="button"
            aria-label="Close research question"
            onClick={() => setGapSheetOpen(false)}
            className="absolute inset-0 z-40 bg-black/35"
          />
          <section className="absolute inset-x-0 bottom-0 z-50 max-h-[55vh] min-h-[300px] overflow-hidden rounded-t-xl border-t border-white/[0.08] bg-[#191919]/98 shadow-[0_-18px_45px_rgba(0,0,0,0.45)] backdrop-blur-md">
            <LogosGap
              savedPapers={savedPapers}
              selectedPaperIds={[conflictHook.selectedConflict.paperAId, conflictHook.selectedConflict.paperBId]}
              focusedConflict={conflictHook.selectedConflict}
              sheetMode
              autoRun
              onClose={() => setGapSheetOpen(false)}
              onPaperClick={(paperId) => {
                handleSelectionChange([paperId]);
                setGapSheetOpen(false);
                setPaperDrawerOpen(true);
              }}
            />
          </section>
        </>
      )}

      {scanInProgress && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full border border-[#B7FF77]/15 bg-[#191919]/90 px-3 py-2 text-[10.5px] text-white/65 shadow-2xl backdrop-blur-md">
            <CircularProgress className="h-3.5 w-3.5 text-[#B7FF77]" />
            Scanning related papers · you can keep exploring
          </div>
        </div>
      )}

      {!scanInProgress && preparingPapers.length > 0 && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full border border-[#B7FF77]/15 bg-[#191919]/90 px-3 py-2 text-[10.5px] text-white/65 shadow-2xl backdrop-blur-md">
            <CircularProgress className="h-3.5 w-3.5 text-[#B7FF77]" />
            {preparationMessage}
          </div>
        </div>
      )}

      {graphHook.graph && savedPapers.length > 0 && !paperDrawerOpen && (
        <button
          type="button"
          onClick={() => setPaperDrawerOpen(true)}
          className="absolute bottom-4 left-4 z-20 flex h-8 items-center gap-2 rounded-md border border-white/[0.08] bg-[#191919]/75 px-2.5 text-[10.5px] text-white/40 shadow-lg backdrop-blur-sm hover:bg-[#222]/90 hover:text-white/70"
        >
          <Library className="h-3.5 w-3.5" />
          {stableSelectedPaperIds.length > 0
            ? `${stableSelectedPaperIds.length} scoped`
            : `${savedPapers.length} papers`}
        </button>
      )}
    </div>
  );
}
