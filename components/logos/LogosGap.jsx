"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Check, ChevronDown, ChevronUp, Zap, Search, FlaskConical, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { displayText } from "@/lib/utils/displayText";

// ── Shared ──────────────────────────────────────────────────────────────────

function CopyButton({ text, className }) {
  const [copied, setCopied] = useState(false);
  const handle = async () => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      type="button"
      onClick={handle}
      className={cn(
        "flex items-center gap-1 rounded-md px-2 py-1 text-[10px] text-white/40 hover:bg-white/[0.06] hover:text-white/70 transition-colors",
        className
      )}
    >
      {copied ? <Check className="h-3 w-3 text-[#B7FF77]" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : "Copy question"}
    </button>
  );
}

function PaperChip({ paper, onClick }) {
  return (
    <button
      type="button"
      onClick={() => onClick?.(paper.savedPaperId)}
      title={displayText(paper.title, "Untitled")}
      className="max-w-[160px] truncate rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-white/50 hover:border-white/[0.15] hover:text-white/70 transition-colors text-left"
    >
      {displayText(paper.title, "Untitled")}
    </button>
  );
}

function SectionHeader({ icon: Icon, label, count, color }) {
  return (
    <div className="flex items-center gap-2 mb-2.5">
      <Icon className={cn("h-3.5 w-3.5", color)} />
      <span className="text-[11px] font-semibold text-white/70">{label}</span>
      {count > 0 && (
        <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-white/40">
          {count}
        </span>
      )}
    </div>
  );
}

// ── Gap card types ───────────────────────────────────────────────────────────

function UnstudiedCard({ gap, onPaperClick }) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-[#1a1a1a] p-3 space-y-2">
      <p className="text-[12.5px] text-white/80 leading-snug">{gap.gap}</p>
      {gap.papers?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {gap.papers.map((p) => (
            <PaperChip key={p.savedPaperId} paper={p} onClick={onPaperClick} />
          ))}
        </div>
      )}
      <div className="rounded-md border border-[#B7FF77]/[0.12] bg-[#B7FF77]/[0.04] p-2">
        <p className="mb-1 text-[9px] uppercase tracking-wider text-[#B7FF77]/50 font-medium">Research question</p>
        <p className="text-[11.5px] text-[#B7FF77]/80 leading-relaxed italic">"{gap.research_question}"</p>
      </div>
      <CopyButton text={gap.research_question} />
    </div>
  );
}

function ContradictionCard({ gap, onPaperClick }) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-[#1a1a1a] p-3 space-y-2">
      <p className="text-[12.5px] text-white/80 leading-snug">{gap.gap}</p>
      <div className="grid grid-cols-2 gap-2">
        {gap.paper_a && (
          <div className="rounded-md bg-white/[0.03] p-2">
            <button
              type="button"
              onClick={() => onPaperClick?.(gap.paper_a.savedPaperId)}
              className="mb-1 line-clamp-1 text-[10px] font-medium text-white/50 hover:text-white/70 text-left"
            >
              {displayText(gap.paper_a.title, "Untitled")}
            </button>
            <p className="text-[11px] text-white/60 leading-relaxed">{gap.paper_a_claim}</p>
          </div>
        )}
        {gap.paper_b && (
          <div className="rounded-md bg-white/[0.03] p-2">
            <button
              type="button"
              onClick={() => onPaperClick?.(gap.paper_b.savedPaperId)}
              className="mb-1 line-clamp-1 text-[10px] font-medium text-white/50 hover:text-white/70 text-left"
            >
              {displayText(gap.paper_b.title, "Untitled")}
            </button>
            <p className="text-[11px] text-white/60 leading-relaxed">{gap.paper_b_claim}</p>
          </div>
        )}
      </div>
      <div className="rounded-md border border-[#B7FF77]/[0.12] bg-[#B7FF77]/[0.04] p-2">
        <p className="mb-1 text-[9px] uppercase tracking-wider text-[#B7FF77]/50 font-medium">Research question</p>
        <p className="text-[11.5px] text-[#B7FF77]/80 leading-relaxed italic">"{gap.research_question}"</p>
      </div>
      <CopyButton text={gap.research_question} />
    </div>
  );
}

function MethodologicalCard({ gap, onPaperClick }) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-[#1a1a1a] p-3 space-y-2">
      <p className="text-[12.5px] text-white/80 leading-snug">{gap.gap}</p>
      {gap.dominant_method && (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-white/40">
            Dominant: {gap.dominant_method}
          </span>
          {gap.missing_method && (
            <span className="rounded bg-yellow-500/[0.10] px-1.5 py-0.5 text-yellow-400/70">
              Missing: {gap.missing_method}
            </span>
          )}
        </div>
      )}
      {gap.papers?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {gap.papers.slice(0, 4).map((p) => (
            <PaperChip key={p.savedPaperId} paper={p} onClick={onPaperClick} />
          ))}
          {gap.papers.length > 4 && (
            <span className="text-[10px] text-white/30">+{gap.papers.length - 4} more</span>
          )}
        </div>
      )}
      <div className="rounded-md border border-[#B7FF77]/[0.12] bg-[#B7FF77]/[0.04] p-2">
        <p className="mb-1 text-[9px] uppercase tracking-wider text-[#B7FF77]/50 font-medium">Research question</p>
        <p className="text-[11.5px] text-[#B7FF77]/80 leading-relaxed italic">"{gap.research_question}"</p>
      </div>
      <CopyButton text={gap.research_question} />
    </div>
  );
}

// ── Empty section placeholder ────────────────────────────────────────────────

function EmptySection({ label }) {
  return (
    <p className="text-[11px] text-white/25 italic">No {label.toLowerCase()} found in this paper set.</p>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export default function LogosGap({
  savedPapers = [],
  selectedPaperIds = [],
  onPaperClick,
  focusedConflict = null,
  sheetMode = false,
  autoRun = false,
  onClose,
}) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const autoRunConflictRef = useRef(null);

  const handleRunAnalysis = useCallback(async () => {
    setLoading(true);
    setResult(null);
    setError(null);
    try {
      const paperIds = focusedConflict
        ? [focusedConflict.paperAId, focusedConflict.paperBId].filter(Boolean)
        : selectedPaperIds.length > 0
          ? selectedPaperIds
          : savedPapers.map((p) => p.id);

      const res = await fetch("/api/saved-papers/logos-gap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedPaperIds: paperIds }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Gap analysis failed");
      }

      setResult(await res.json());
    } catch (err) {
      setError(err.message);
      toast({ title: "Gap analysis failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [focusedConflict, savedPapers, selectedPaperIds]);

  useEffect(() => {
    if (!autoRun || !focusedConflict?.id) return;
    if (autoRunConflictRef.current === focusedConflict.id) return;
    autoRunConflictRef.current = focusedConflict.id;
    handleRunAnalysis();
  }, [autoRun, focusedConflict?.id, handleRunAnalysis]);

  const totalGaps = result
    ? (result.unstudied?.length || 0) + (result.contradictions?.length || 0) + (result.methodological?.length || 0)
    : 0;
  const focusedGap = result?.contradictions?.[0]
    ? { type: "contradiction", value: result.contradictions[0] }
    : result?.unstudied?.[0]
      ? { type: "unstudied", value: result.unstudied[0] }
      : result?.methodological?.[0]
        ? { type: "methodological", value: result.methodological[0] }
        : null;

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex flex-shrink-0 items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
        <div className="min-w-0">
          {sheetMode && (
            <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#B7FF77]/60">
              Research question
            </p>
          )}
          <span className="text-[11px] text-white/40">
            {result
              ? `${totalGaps} gap${totalGaps !== 1 ? "s" : ""} · ${result.paperCount} papers`
              : focusedConflict
                ? "Resolving selected conflict"
                : `${selectedPaperIds.length || savedPapers.length} papers scoped`}
          </span>
          {focusedConflict && (
            <p className="mt-0.5 max-w-md truncate text-[10px] text-red-300/45">
              {focusedConflict.paperA} ↔ {focusedConflict.paperB}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleRunAnalysis}
            disabled={loading || savedPapers.length < 2}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors",
              "bg-white/[0.06] text-white/80 hover:bg-white/[0.10] disabled:cursor-not-allowed disabled:opacity-40"
            )}
          >
            {loading ? (
              <>
                <span className="flex gap-0.5">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1 w-1 animate-bounce rounded-full bg-white/50" style={{ animationDelay: `${i * 120}ms` }} />
                  ))}
                </span>
                Analyzing…
              </>
            ) : (
              result ? "Re-analyze" : focusedConflict ? "Build research question" : "Run Analysis"
            )}
          </button>
          {sheetMode && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-white/30 hover:bg-white/[0.06] hover:text-white/70"
              title="Close research question"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {!result && !loading && !error && (
          <div className="flex h-full min-h-[200px] items-center justify-center">
            <p className="max-w-[240px] text-center text-[12px] leading-relaxed text-white/30">
              {focusedConflict
                ? "Use both evidence positions to frame a focused research question that could resolve this disagreement."
                : "Find unstudied areas, contradictions, and methodological blind spots across your papers."}
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-4">
            <p className="text-[12px] text-red-400">{error}</p>
          </div>
        )}

        {result && sheetMode && (
          <section className="mx-auto w-full max-w-2xl">
            {focusedGap?.type === "contradiction" && (
              <ContradictionCard gap={focusedGap.value} onPaperClick={onPaperClick} />
            )}
            {focusedGap?.type === "unstudied" && (
              <UnstudiedCard gap={focusedGap.value} onPaperClick={onPaperClick} />
            )}
            {focusedGap?.type === "methodological" && (
              <MethodologicalCard gap={focusedGap.value} onPaperClick={onPaperClick} />
            )}
            {!focusedGap && (
              <p className="py-8 text-center text-[12px] text-white/35">
                No evidence-grounded research question could be generated for this conflict.
              </p>
            )}
          </section>
        )}

        {result && !sheetMode && (
          <>
            {/* Unstudied */}
            <section>
              <SectionHeader icon={Search} label="Unstudied Gaps" count={result.unstudied?.length} color="text-blue-400" />
              {result.unstudied?.length > 0
                ? <div className="space-y-2.5">
                    {result.unstudied.map((g, i) => (
                      <UnstudiedCard key={i} gap={g} onPaperClick={onPaperClick} />
                    ))}
                  </div>
                : <EmptySection label="Unstudied Gaps" />
              }
            </section>

            {/* Contradictions */}
            <section>
              <SectionHeader icon={Zap} label="Contradictions" count={result.contradictions?.length} color="text-red-400" />
              {result.contradictions?.length > 0
                ? <div className="space-y-2.5">
                    {result.contradictions.map((g, i) => (
                      <ContradictionCard key={i} gap={g} onPaperClick={onPaperClick} />
                    ))}
                  </div>
                : <EmptySection label="Contradictions" />
              }
            </section>

            {/* Methodological */}
            <section>
              <SectionHeader icon={FlaskConical} label="Methodological Gaps" count={result.methodological?.length} color="text-yellow-400" />
              {result.methodological?.length > 0
                ? <div className="space-y-2.5">
                    {result.methodological.map((g, i) => (
                      <MethodologicalCard key={i} gap={g} onPaperClick={onPaperClick} />
                    ))}
                  </div>
                : <EmptySection label="Methodological Gaps" />
              }
            </section>
          </>
        )}
      </div>
    </div>
  );
}
