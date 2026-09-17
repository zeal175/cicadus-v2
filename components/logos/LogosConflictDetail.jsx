"use client";

import { ArrowLeft, ArrowUpRight, FlaskConical, Quote } from "lucide-react";

const TYPE_LABELS = {
  direct_contradiction: "Direct contradiction",
  method_disagreement: "Method disagreement",
  scope_difference: "Scope difference",
  citation_critique: "Citation critique",
};

function EvidenceSide({ title, evidence, onOpenPaper }) {
  return (
    <section className="border-b border-white/[0.06] px-4 py-4">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="line-clamp-2 text-[12px] font-medium leading-snug text-white/75">
            {title}
          </h3>
        </div>
        <button
          type="button"
          onClick={onOpenPaper}
          className="flex-shrink-0 rounded p-1 text-white/25 transition-colors hover:bg-white/[0.05] hover:text-[#B7FF77]"
          title="Focus this paper"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="relative mt-3 border-l border-white/[0.10] pl-3">
        <Quote className="absolute -left-[7px] top-0 h-3 w-3 bg-[#191919] text-white/25" />
        <p className="text-[11.5px] leading-relaxed text-white/55">
          {evidence || "Evidence unavailable for this side."}
        </p>
      </div>
    </section>
  );
}

export default function LogosConflictDetail({
  conflict,
  onBack,
  onClose,
  onPaperClick,
  onResolve,
}) {
  if (!conflict) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#191919] px-6 text-center">
        <div className="h-8 w-px bg-gradient-to-b from-transparent via-red-300/35 to-transparent" />
        <p className="mt-3 text-[12px] text-white/45">Select a conflict</p>
        <p className="mt-1 max-w-[230px] text-[10.5px] leading-relaxed text-white/25">
          Open a red graph edge or choose an item from the inbox to inspect both evidence positions.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-transparent">
      <header className="flex flex-shrink-0 items-start gap-3 border-b border-white/[0.06] px-4 py-3">
        <button
          type="button"
          onClick={onBack || onClose}
          className="mt-0.5 rounded p-1 text-white/30 hover:bg-white/[0.05] hover:text-white/70"
          title="Back to conflict inbox"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        <div className="min-w-0">
          <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-red-300/75">
            {TYPE_LABELS[conflict.conflictType] || "Conflict"}
          </p>
          {conflict.confidence != null && (
            <p className="mt-1 text-[10px] text-white/25">
              {Math.round(conflict.confidence * 100)}% classification confidence
            </p>
          )}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <EvidenceSide
          title={conflict.paperA}
          evidence={conflict.evidenceA}
          onOpenPaper={() => onPaperClick?.(conflict.paperAId)}
        />
        <EvidenceSide
          title={conflict.paperB}
          evidence={conflict.evidenceB}
          onOpenPaper={() => onPaperClick?.(conflict.paperBId)}
        />
        <section className="px-4 py-4">
          <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/30">
            Why this is a conflict
          </p>
          <p className="mt-2 text-[11.5px] leading-relaxed text-white/55">
            {conflict.explanation || "No neutral explanation was stored."}
          </p>
        </section>
      </div>

      <div className="flex-shrink-0 border-t border-white/[0.06] p-3">
        <button
          type="button"
          onClick={() => onResolve?.(conflict)}
          className="flex h-8 w-full items-center justify-center gap-2 rounded-md bg-[#B7FF77] px-3 text-[11px] font-medium text-black transition-colors hover:bg-[#9BE62A]"
        >
          <FlaskConical className="h-3.5 w-3.5" />
          Build research question
        </button>
      </div>
    </div>
  );
}
