"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { displayText } from "@/lib/utils/displayText";

const FIELDS = [
  { key: "research_question", label: "Research Question" },
  { key: "methodology", label: "Methodology" },
  { key: "key_finding", label: "Key Finding" },
  { key: "limitation", label: "Limitation" },
];

export default function LogosSynthesisCard({ paper, synthesisCard, onGenerate }) {
  const [generating, setGenerating] = useState(false);

  const handleGenerate = async () => {
    if (generating || !onGenerate) return;
    setGenerating(true);
    try {
      await onGenerate(paper.savedPaperId);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="rounded-lg border border-white/[0.06] bg-[#1a1a1a] p-3">
      <p className="mb-2.5 line-clamp-2 text-[12px] font-medium text-[#ececec] leading-snug">
        {displayText(paper?.title, "Untitled")}
      </p>

      {synthesisCard ? (
        <div className="space-y-2">
          {FIELDS.map(({ key, label }) => (
            <div key={key}>
              <span className="text-[10px] uppercase tracking-wide text-white/40 font-medium">
                {label}
              </span>
              <p className="mt-0.5 text-[11.5px] text-white/75 leading-relaxed">
                {synthesisCard[key] || "—"}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {FIELDS.map(({ key, label }) => (
            <div key={key}>
              <span className="text-[10px] uppercase tracking-wide text-white/40 font-medium">
                {label}
              </span>
              <div className="mt-0.5 h-3 w-full rounded bg-white/[0.05]" />
            </div>
          ))}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className={cn(
              "mt-2 flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-opacity",
              "bg-[#B7FF77]/10 text-[#B7FF77] hover:bg-[#B7FF77]/20",
              generating && "opacity-50 cursor-not-allowed"
            )}
          >
            <Sparkles className="h-3 w-3" />
            {generating ? "Generating…" : "Generate card"}
          </button>
        </div>
      )}
    </div>
  );
}
