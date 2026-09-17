"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import LogosSynthesisCard from "@/components/logos/LogosSynthesisCard";
import LogosSynthesisPanel from "@/components/logos/LogosSynthesisPanel";

export default function LogosUnderstand({
  savedPapers = [],
  selectedPaperIds = [],
  onCitationClick,
}) {
  const [cards, setCards] = useState([]);
  const [loadingCards, setLoadingCards] = useState(false);
  // "idle" | "checking" | "generating" | "ready"
  const [cardStatus, setCardStatus] = useState("idle");
  const [missingCount, setMissingCount] = useState(0);

  const visiblePaperIds = selectedPaperIds.length > 0
    ? selectedPaperIds
    : savedPapers.map((p) => p.id);

  const fetchCardsOnly = useCallback(async () => {
    if (!visiblePaperIds.length) { setCards([]); return []; }
    const params = new URLSearchParams({ paperIds: visiblePaperIds.join(",") });
    const res = await fetch(`/api/saved-papers/synthesis-cards?${params}`);
    if (!res.ok) throw new Error("Failed to load synthesis cards");
    const { cards: fetched } = await res.json();
    return fetched || [];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visiblePaperIds.join(",")]);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      if (!visiblePaperIds.length) { setCards([]); setCardStatus("idle"); return; }
      setCardStatus("checking");
      setLoadingCards(true);
      try {
        const fetched = await fetchCardsOnly();
        if (cancelled) return;
        setCards(fetched);

        const missing = fetched.filter(c => !c.synthesis_card);
        if (!missing.length) {
          setCardStatus("ready");
          return;
        }

        // Kick off batch generation for papers without cards
        setMissingCount(missing.length);
        setCardStatus("generating");
        await fetch("/api/saved-papers/batch-generate-cards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paperIds: missing.map(c => c.savedPaperId) }),
        });
        if (cancelled) return;

        // Re-fetch after generation
        const refreshed = await fetchCardsOnly();
        if (!cancelled) {
          setCards(refreshed);
          setCardStatus("ready");
        }
      } catch (err) {
        console.error("[LogosUnderstand] card init failed:", err);
        if (!cancelled) setCardStatus("ready");
      } finally {
        if (!cancelled) setLoadingCards(false);
      }
    }
    init();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visiblePaperIds.join(",")]);

  const handleGenerate = async (savedPaperId) => {
    const params = new URLSearchParams({ paperIds: savedPaperId, generate: "true" });
    const res = await fetch(`/api/saved-papers/synthesis-cards?${params}`);
    if (!res.ok) return;
    const { cards: updated } = await res.json();
    if (updated?.length) {
      setCards((prev) => prev.map((c) => c.savedPaperId === savedPaperId ? updated[0] : c));
    }
  };

  if (!savedPapers.length) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <p className="text-[12px] text-white/35">Upload papers to your library to get started.</p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      {/* Left column — per-paper synthesis cards */}
      <div className="flex w-[42%] min-w-[200px] flex-shrink-0 flex-col border-r border-white/[0.06]">
        <div className="flex flex-shrink-0 items-center justify-between border-b border-white/[0.06] px-3 py-2">
          <span className="text-[10px] uppercase tracking-wide font-medium text-white/35">
            Papers · {visiblePaperIds.length}
          </span>
          {cardStatus === "generating" && (
            <span className="flex items-center gap-1.5 text-[10px] text-[#B7FF77]/70">
              <span className="flex gap-0.5">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-1 w-1 rounded-full bg-[#B7FF77]/60 animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />
                ))}
              </span>
              Analyzing {missingCount} paper{missingCount !== 1 ? "s" : ""}…
            </span>
          )}
        </div>
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {loadingCards && !cards.length
            ? visiblePaperIds.slice(0, 5).map((id) => (
                <div key={id} className="h-28 animate-pulse rounded-lg bg-white/[0.04]" />
              ))
            : cards.map((card) => (
                <LogosSynthesisCard
                  key={card.savedPaperId}
                  paper={card}
                  synthesisCard={card.synthesis_card}
                  onGenerate={handleGenerate}
                />
              ))
          }
        </div>
      </div>

      {/* Right column — collective synthesis */}
      <div className="min-w-0 flex-1">
        <LogosSynthesisPanel
          savedPapers={savedPapers}
          selectedPaperIds={selectedPaperIds}
          onCitationClick={onCitationClick}
        />
      </div>
    </div>
  );
}
