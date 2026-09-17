"use client";

import { AlertTriangle, ArrowRight, ScanSearch } from "lucide-react";
import { CircularProgress } from "@/components/ui/circular-progress";
import { cn } from "@/lib/utils";

const TYPE_LABELS = {
  direct_contradiction: "Direct contradiction",
  method_disagreement: "Method disagreement",
  scope_difference: "Scope difference",
  citation_critique: "Citation critique",
};

function ConflictRow({ conflict, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(conflict.id)}
      className={cn(
        "group grid w-full grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-white/[0.06] px-4 py-3.5 text-left transition-colors",
        selected ? "bg-white/[0.055]" : "hover:bg-white/[0.025]"
      )}
    >
      <div className="min-w-0">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-[9px] font-semibold uppercase tracking-[0.13em] text-red-300/80">
            {TYPE_LABELS[conflict.conflictType] || "Conflict"}
          </span>
        </div>
        <div className="text-[11.5px] leading-relaxed text-[#ececec]/80">
          <p className="truncate">{conflict.paperA}</p>
          <div className="flex items-center gap-1.5 text-white/25">
            <span className="text-red-300/55">↕</span>
            <span className="truncate">{conflict.paperB}</span>
          </div>
        </div>
      </div>
      <ArrowRight
        className={cn(
          "mt-4 h-3.5 w-3.5 transition-transform",
          selected
            ? "translate-x-0 text-[#B7FF77]"
            : "text-white/20 group-hover:translate-x-0.5 group-hover:text-white/50"
        )}
      />
    </button>
  );
}

export default function LogosConflicts({
  conflictHook,
  selectedPaperCount = 0,
  onSelectConflict,
}) {
  const {
    conflicts,
    loading,
    error,
    metadata,
    selectedConflictId,
    setSelectedConflictId,
  } = conflictHook;

  const scopeLabel = selectedPaperCount > 0
    ? `${selectedPaperCount} selected papers`
    : `${metadata.paperCount} library papers`;

  return (
    <div className="flex h-full min-h-0 flex-col bg-transparent">
      <header className="flex flex-shrink-0 items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 text-red-300/80" />
            <h2 className="text-[12px] font-medium text-white/80">Conflict inbox</h2>
            <span className="text-[10px] text-white/25">{conflicts.length}</span>
          </div>
          <p className="mt-1 text-[10px] text-white/30">{scopeLabel}</p>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && conflicts.length === 0 ? (
          <div className="flex h-full items-center justify-center text-[12px] text-white/40">
            <CircularProgress className="mr-2.5 h-4 w-4" />
            Loading supported conflicts…
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="text-[12px] text-red-300/80">Conflict inbox could not load</p>
            <p className="mt-1 max-w-xs text-[11px] text-white/30">{error}</p>
          </div>
        ) : metadata.paperCount < 2 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <ScanSearch className="h-5 w-5 text-white/20" />
            <p className="mt-3 text-[13px] text-white/55">Add at least two papers</p>
            <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-white/30">
              Logos compares evidence only after two papers can be aligned on the same claim.
            </p>
          </div>
        ) : conflicts.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            {metadata.processingCount > 0 ? (
              <>
                <CircularProgress className="h-5 w-5" />
                <p className="mt-3 text-[13px] text-white/55">Preparing papers</p>
                <p className="mt-1 text-[11px] text-white/30">
                  {metadata.processingCount} paper{metadata.processingCount === 1 ? " is" : "s are"} still indexing or extracting claims.
                </p>
              </>
            ) : (
              <>
                <ScanSearch className="h-5 w-5 text-white/20" />
                <p className="mt-3 text-[13px] text-white/55">No supported conflicts found</p>
                <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-white/30">
                  The current paper set has no cached contradiction with evidence on both sides.
                </p>
              </>
            )}
          </div>
        ) : (
          <div>
            {conflicts.map((conflict) => (
              <ConflictRow
                key={conflict.id}
                conflict={conflict}
                selected={selectedConflictId === conflict.id}
                onSelect={(conflictId) => {
                  setSelectedConflictId(conflictId);
                  onSelectConflict?.(conflictId);
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
