"use client";

import CitationGraphView from "@/components/citationGraph/citationGraphView";
import { CircularProgress } from "@/components/ui/circular-progress";

/**
 * Compatibility wrapper for callers outside LogosShell.
 * /saved-papers renders CitationGraphView directly as its full-screen canvas.
 */
export default function LogosGraph({ graphHook, selectedPaperIds = [] }) {
  const {
    graph,
    loading,
    focusClusterNodeId,
    resolvedGraphJobId,
    handleGraphNodeFocus,
    handleGraphLinkFocus,
  } = graphHook;

  if (loading && !graph) {
    return (
      <div className="flex h-full items-center justify-center bg-[#050505] text-[12px] text-white/40">
        <CircularProgress className="mr-2 h-4 w-4" />
        Building conflict map
      </div>
    );
  }

  if (!graph) {
    return (
      <div className="flex h-full items-center justify-center bg-[#050505] text-[12px] text-white/35">
        Add papers to build the conflict map
      </div>
    );
  }

  return (
    <CitationGraphView
      citationId={graph.id}
      citationData={graph}
      jobId={resolvedGraphJobId || undefined}
      uiMode="logos"
      onGraphNodeFocus={handleGraphNodeFocus}
      onGraphLinkFocus={handleGraphLinkFocus}
      focusPaperIds={selectedPaperIds}
      focusClusterNodeId={focusClusterNodeId}
      selectedNodeId={focusClusterNodeId}
    />
  );
}
