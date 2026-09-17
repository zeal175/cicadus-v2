"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isPaperPreparing } from "@/lib/logosIngestionStatus";

export function useLogosConflicts({
  savedPapers = [],
  selectedPaperIds = [],
  enabled = true,
}) {
  const [conflicts, setConflicts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedConflictId, setSelectedConflictId] = useState(null);
  const [metadata, setMetadata] = useState({
    paperCount: 0,
    processingCount: 0,
    failedCount: 0,
  });
  const requestRef = useRef(0);
  const softRefreshUntilRef = useRef(0);
  const previousPaperCountRef = useRef(savedPapers.length);
  const selectionKey = selectedPaperIds.join(",");

  const loadConflicts = useCallback(async ({ silent = false } = {}) => {
    if (!enabled) return;
    const requestId = ++requestRef.current;
    if (!silent) setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/saved-papers/conflicts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedPaperIds }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Failed to load conflicts");
      }
      const result = await response.json();
      if (requestId !== requestRef.current) return;
      const nextConflicts = Array.isArray(result.conflicts) ? result.conflicts : [];
      setConflicts(nextConflicts);
      setMetadata({
        paperCount: result.paperCount || 0,
        processingCount: result.processingCount || 0,
        failedCount: result.failedCount || 0,
      });
      setSelectedConflictId((current) => {
        if (current && nextConflicts.some((conflict) => conflict.id === current)) return current;
        return null;
      });
    } catch (loadError) {
      if (requestId === requestRef.current) {
        setError(loadError.message || "Could not load conflicts");
      }
    } finally {
      if (requestId === requestRef.current && !silent) setLoading(false);
    }
  }, [enabled, selectionKey]);

  useEffect(() => {
    if (!enabled) return;
    loadConflicts();
  }, [enabled, loadConflicts, savedPapers.length]);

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
      loadConflicts({ silent: true });
    }, hasPreparingPapers ? 5000 : 10000);
    return () => window.clearInterval(timer);
  }, [enabled, savedPapers, loadConflicts]);

  const selectedConflict =
    conflicts.find((conflict) => conflict.id === selectedConflictId) || null;

  return {
    conflicts,
    loading,
    error,
    metadata,
    selectedConflict,
    selectedConflictId,
    setSelectedConflictId,
    loadConflicts,
  };
}
