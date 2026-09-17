"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/hooks/use-toast";
import { isCitationJobUuid } from "@/lib/citationTreePayload.js";
import { isPaperPreparing } from "@/lib/logosIngestionStatus";

function markConflictPaperNodes(graph) {
  if (!graph?.nodes || !graph?.links) return graph;

  const conflictNodeIds = new Set();
  for (const link of graph.links) {
    if (!link?.conflict) continue;
    const sourceId = typeof link.source === "object" ? link.source?.id : link.source;
    const targetId = typeof link.target === "object" ? link.target?.id : link.target;
    if (sourceId) conflictNodeIds.add(sourceId);
    if (targetId) conflictNodeIds.add(targetId);
    if (link.paperAId) {
      conflictNodeIds.add(link.paperAId);
      conflictNodeIds.add(`paper:${link.paperAId}`);
    }
    if (link.paperBId) {
      conflictNodeIds.add(link.paperBId);
      conflictNodeIds.add(`paper:${link.paperBId}`);
    }
  }

  return {
    ...graph,
    nodes: graph.nodes.map((node) => ({
      ...node,
      hasConflict:
        node.nodeType === "paper" &&
        (conflictNodeIds.has(node.id) || conflictNodeIds.has(node.savedPaperId)),
    })),
  };
}

export function useLogosGraph({
  savedPapers = [],
  selectedPaperIds = [],
  onSelectionChange,
  onConflictSelect,
  enabled = true,
}) {
  const [graph, setGraph] = useState(null);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [viewAllLibrary, setViewAllLibrary] = useState(true);
  const [lastNode, setLastNode] = useState(null);
  const [focusClusterNodeId, setFocusClusterNodeId] = useState(null);
  const [focusedPaperJobId, setFocusedPaperJobId] = useState(null);
  const skipNextAutoLoadRef = useRef(false);
  const softRefreshUntilRef = useRef(0);
  const previousPaperCountRef = useRef(savedPapers.length);
  const previousScopeKeyRef = useRef(null);

  const selectionKey = selectedPaperIds.join(",");

  useEffect(() => {
    if (selectedPaperIds.length > 0) setViewAllLibrary(false);
  }, [selectionKey, selectedPaperIds.length]);

  const graphPaperIds = useMemo(
    () => (viewAllLibrary || selectedPaperIds.length === 0 ? [] : selectedPaperIds),
    [viewAllLibrary, selectionKey, selectedPaperIds]
  );

  const loadGraph = useCallback(async ({ mode, silent = false } = {}) => {
    if (!enabled) return;
    if (savedPapers.length === 0) {
      setGraph(null);
      return;
    }

    const isDiscover = mode === "discover_citing";
    const isConflictScan = mode === "scan_conflicts";
    if (isDiscover || isConflictScan) setAnalyzing(true);
    else if (!silent) setLoading(true);

    try {
      const response = await fetch("/api/saved-papers/logos-graph", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedPaperIds: isDiscover ? [] : graphPaperIds,
          ...(isDiscover ? { mode: "discover_citing" } : {}),
          ...(isConflictScan ? { triggerAI: true } : {}),
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to build Logos graph");
      }

      const result = await response.json();
      setGraph(markConflictPaperNodes(result.graph));

      if (isDiscover) {
        skipNextAutoLoadRef.current = true;
        setViewAllLibrary(true);
        const stats = result.citingDiscovery || result.graph?.metadata?.citingDiscovery;
        const hits = stats?.hits ?? stats?.discoveredCount ?? 0;
        const skipped = stats?.skippedNoId ?? 0;
        const apiErrors = stats?.apiErrors ?? 0;

        if (hits > 0) {
          const firstDiscovery = result.graph?.nodes?.find((n) => n.nodeType === "discovery");
          if (firstDiscovery?.id) setFocusClusterNodeId(firstDiscovery.id);
          toast({
            title: "Citing papers found",
            description: `Found ${hits} external paper${hits === 1 ? "" : "s"} that cite your library.`,
          });
        } else if (apiErrors > 0) {
          toast({
            title: "Citation lookup failed",
            description: `Could not fetch citing papers for ${apiErrors} seed${apiErrors === 1 ? "" : "s"}. Check API keys or try again later.`,
            variant: "destructive",
          });
        } else if (skipped > 0) {
          toast({
            title: "No citing papers found",
            description: `${skipped} paper${skipped === 1 ? "" : "s"} lack DOI/arXiv IDs needed for discovery.`,
          });
        } else {
          toast({
            title: "No citing papers found",
            description: "No external papers citing your library were returned.",
          });
        }
      } else if (isConflictScan) {
        const conflictCount = result.graph?.metadata?.conflictCount || 0;
        toast({
          title: "Conflict scan complete",
          description: conflictCount > 0
            ? `${conflictCount} supported conflict${conflictCount === 1 ? "" : "s"} in this network.`
            : "No supported conflicts were found in this paper set.",
        });
      }
    } catch (error) {
      toast({
        title: "Logos graph failed",
        description: error.message || "Could not build your research graph",
        variant: "destructive",
      });
    } finally {
      if (!silent) setLoading(false);
      setAnalyzing(false);
    }
  }, [graphPaperIds, savedPapers.length, enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (skipNextAutoLoadRef.current) {
      skipNextAutoLoadRef.current = false;
      return;
    }
    loadGraph();
  }, [loadGraph, enabled]);

  useEffect(() => {
    if (savedPapers.length !== previousPaperCountRef.current) {
      previousPaperCountRef.current = savedPapers.length;
      softRefreshUntilRef.current = Date.now() + 120000;
    }
  }, [savedPapers.length]);

  useEffect(() => {
    if (!enabled || savedPapers.length === 0) return;
    const hasPreparingPapers = savedPapers.some(isPaperPreparing);
    if (!hasPreparingPapers && Date.now() >= softRefreshUntilRef.current) return;

    const timer = window.setInterval(() => {
      if (
        !hasPreparingPapers &&
        softRefreshUntilRef.current > 0 &&
        Date.now() >= softRefreshUntilRef.current
      ) {
        window.clearInterval(timer);
        return;
      }
      loadGraph({ silent: true });
    }, hasPreparingPapers ? 5000 : 10000);
    return () => window.clearInterval(timer);
  }, [enabled, savedPapers, loadGraph]);

  const graphScopeKey = `${viewAllLibrary ? "all" : "sel"}:${graphPaperIds.join(",")}`;

  useEffect(() => {
    if (previousScopeKeyRef.current === graphScopeKey) return;
    previousScopeKeyRef.current = graphScopeKey;
    setFocusedPaperJobId(null);
    setFocusClusterNodeId(null);
    setLastNode(null);
  }, [graphScopeKey]);

  const resolvedGraphJobId = useMemo(() => {
    if (focusedPaperJobId && isCitationJobUuid(focusedPaperJobId)) return focusedPaperJobId;
    const nodes = graph?.nodes;
    if (!Array.isArray(nodes)) return null;
    const paperNodes = nodes.filter((n) => n?.nodeType === "paper");
    if (paperNodes.length !== 1) return null;
    const jid = paperNodes[0].citationJobUuid || paperNodes[0].jobId;
    return isCitationJobUuid(jid) ? jid : null;
  }, [focusedPaperJobId, graph?.nodes]);

  const handleGraphNodeFocus = useCallback(
    (node) => {
      if (!node) return;
      setLastNode(node);
      setFocusClusterNodeId(node.id);

      if (node.nodeType === "citation") {
        setFocusedPaperJobId(null);
        return;
      }

      if (node.nodeType === "paper" && node.savedPaperId) {
        const jid = node.citationJobUuid || node.jobId;
        if (isCitationJobUuid(jid)) setFocusedPaperJobId(jid);
        else setFocusedPaperJobId(null);
      }
    },
    []
  );

  const handleGraphLinkFocus = useCallback((link) => {
    if (!link?.conflict) return;
    onConflictSelect?.(link.conflictId || `${link.paperAId}:${link.paperBId}`);
  }, [onConflictSelect]);

  const clearGraphFocus = useCallback(() => {
    setLastNode(null);
    setFocusClusterNodeId(null);
    setFocusedPaperJobId(null);
  }, []);

  const metadata = graph?.metadata || {};
  const incompleteCount = Array.isArray(metadata.incompletePaperIds)
    ? metadata.incompletePaperIds.length
    : 0;
  const discoveryCount =
    metadata.citingDiscovery?.hits ?? metadata.citingDiscovery?.discoveredCount ?? 0;
  const totalPapers = metadata.totalPapers ?? savedPapers.length;
  const totalLinks = metadata.totalLinks ?? 0;
  const conflictCount = metadata.conflictCount ?? 0;

  return {
    graph,
    loading,
    analyzing,
    loadGraph,
    viewAllLibrary,
    setViewAllLibrary,
    lastNode,
    focusClusterNodeId,
    resolvedGraphJobId,
    handleGraphNodeFocus,
    handleGraphLinkFocus,
    clearGraphFocus,
    totalPapers,
    totalLinks,
    conflictCount,
    discoveryCount,
    incompleteCount,
  };
}
