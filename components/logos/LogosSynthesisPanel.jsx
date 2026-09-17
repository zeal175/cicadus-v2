"use client";

import { useState } from "react";
import { Sparkles, RefreshCw, Copy, Check } from "lucide-react";
import { cn } from "@/lib/utils";

// Renders inline [1][2] citation markers as clickable chips
function CitedText({ text, citations, onCitationClick }) {
  if (!text) return null;

  const citationMap = new Map((citations || []).map((c) => [c.index, c]));
  const parts = text.split(/(\[\d+\])/g);

  return (
    <span>
      {parts.map((part, i) => {
        const match = part.match(/^\[(\d+)\]$/);
        if (match) {
          const idx = Number(match[1]);
          const paper = citationMap.get(idx);
          return (
            <button
              key={i}
              type="button"
              onClick={() => paper && onCitationClick?.(paper.savedPaperId)}
              title={paper?.title || `Paper ${idx}`}
              className="mx-0.5 inline-flex items-center rounded bg-[#B7FF77]/15 px-1 py-0.5 text-[10px] font-medium text-[#B7FF77] hover:bg-[#B7FF77]/30 transition-colors"
            >
              {idx}
            </button>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </span>
  );
}

function SectionLabel({ children }) {
  return (
    <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-white/35">
      {children}
    </p>
  );
}

function BulletList({ items, citations, onCitationClick, accent = false }) {
  if (!items?.length) return null;
  return (
    <ul className="space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2 text-[12px] leading-relaxed text-white/75">
          <span className={cn("mt-1 h-1.5 w-1.5 flex-shrink-0 rounded-full", accent ? "bg-yellow-400/60" : "bg-white/20")} />
          <CitedText text={item} citations={citations} onCitationClick={onCitationClick} />
        </li>
      ))}
    </ul>
  );
}

export default function LogosSynthesisPanel({ savedPapers = [], selectedPaperIds = [], onCitationClick }) {
  const [synthesis, setSynthesis] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  const handleSynthesize = async () => {
    setLoading(true);
    setError(null);
    try {
      const paperIds = selectedPaperIds.length > 0
        ? selectedPaperIds
        : savedPapers.map((p) => p.id);

      const res = await fetch("/api/saved-papers/logos-understand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedPaperIds: paperIds }),
      });

      if (!res.ok) {
        const { error: msg } = await res.json().catch(() => ({}));
        throw new Error(msg || "Synthesis failed");
      }

      setSynthesis(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!synthesis) return;
    const lines = [
      synthesis.dominant_argument && `Dominant argument:\n${synthesis.dominant_argument}`,
      synthesis.secondary_tension && `Secondary tension:\n${synthesis.secondary_tension}`,
      synthesis.methodological_pattern && `Methodological pattern:\n${synthesis.methodological_pattern}`,
      synthesis.agreements?.length && `Papers agree on:\n${synthesis.agreements.map((a) => `• ${a}`).join("\n")}`,
      synthesis.disagreements?.length && `Papers disagree on:\n${synthesis.disagreements.map((d) => `• ${d}`).join("\n")}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    await navigator.clipboard.writeText(lines).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // Empty / idle state
  if (!synthesis && !loading && !error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="max-w-[220px] text-[12px] leading-relaxed text-white/35">
          Understand what your papers are collectively arguing — themes, agreements, and tensions.
        </p>
        <button
          type="button"
          onClick={handleSynthesize}
          disabled={!savedPapers.length}
          className="flex items-center gap-1.5 rounded-md bg-[#B7FF77]/10 px-3 py-2 text-[12px] font-medium text-[#B7FF77] hover:bg-[#B7FF77]/20 transition-colors disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5" />
          What is my literature telling me?
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-1.5 w-1.5 rounded-full bg-[#B7FF77]/60 animate-bounce"
              style={{ animationDelay: `${i * 150}ms` }}
            />
          ))}
        </div>
        <p className="text-[11px] text-white/35">Reading {savedPapers.length} papers…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-[12px] text-red-400">{error}</p>
        <button
          type="button"
          onClick={handleSynthesize}
          className="text-[11px] text-white/40 hover:text-white/70 underline"
        >
          Try again
        </button>
      </div>
    );
  }

  const { dominant_argument, secondary_tension, methodological_pattern, agreements, disagreements, citations } = synthesis;

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex flex-shrink-0 items-center justify-between border-b border-white/[0.06] px-4 py-2">
        <span className="text-[11px] text-white/35">
          Synthesis · {synthesis.paperCount} papers
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-white/40 hover:bg-white/[0.06] hover:text-white/70 transition-colors"
          >
            {copied ? <Check className="h-3 w-3 text-[#B7FF77]" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleSynthesize}
            disabled={loading}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-white/40 hover:bg-white/[0.06] hover:text-white/70 transition-colors"
          >
            <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
            Regenerate
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {dominant_argument && (
          <section>
            <SectionLabel>Dominant argument</SectionLabel>
            <p className="text-[12.5px] leading-relaxed text-white/80">
              <CitedText text={dominant_argument} citations={citations} onCitationClick={onCitationClick} />
            </p>
          </section>
        )}

        {secondary_tension && (
          <section>
            <SectionLabel>Secondary tension</SectionLabel>
            <p className="text-[12.5px] leading-relaxed text-white/70">
              <CitedText text={secondary_tension} citations={citations} onCitationClick={onCitationClick} />
            </p>
          </section>
        )}

        {methodological_pattern && (
          <section>
            <SectionLabel>Methodological pattern</SectionLabel>
            <p className="text-[12.5px] leading-relaxed text-white/70">
              <CitedText text={methodological_pattern} citations={citations} onCitationClick={onCitationClick} />
            </p>
          </section>
        )}

        {agreements?.length > 0 && (
          <section>
            <SectionLabel>What papers agree on</SectionLabel>
            <BulletList items={agreements} citations={citations} onCitationClick={onCitationClick} />
          </section>
        )}

        {disagreements?.length > 0 && (
          <section>
            <SectionLabel>What papers disagree on</SectionLabel>
            <BulletList items={disagreements} citations={citations} onCitationClick={onCitationClick} accent />
          </section>
        )}

        {/* Citation legend */}
        {citations?.length > 0 && (
          <section className="border-t border-white/[0.05] pt-3">
            <SectionLabel>Papers cited</SectionLabel>
            <div className="space-y-1">
              {citations.map((c) => (
                <button
                  key={c.savedPaperId}
                  type="button"
                  onClick={() => onCitationClick?.(c.savedPaperId)}
                  className="flex items-baseline gap-2 text-left hover:text-white/80 transition-colors w-full"
                >
                  <span className="flex-shrink-0 rounded bg-[#B7FF77]/15 px-1 py-0.5 text-[10px] font-medium text-[#B7FF77]">
                    {c.index}
                  </span>
                  <span className="text-[11px] text-white/45 line-clamp-1">
                    {c.title}{c.year ? ` (${c.year})` : ""}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
