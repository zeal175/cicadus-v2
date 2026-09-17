"use client";

import { useRef, useState } from "react";
import { RefreshCw, Copy, Check, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

const SECTION_META = [
  { key: "introduction",    label: "Introduction" },
  { key: "thematic_main",   label: "Main Argument" },
  { key: "thematic_tension",label: "Tensions & Contradictions" },
  { key: "gap_paragraph",   label: "Research Gap" },
  { key: "closing",         label: "Closing" },
];

// ── Section editor ───────────────────────────────────────────────────────────

function SectionEditor({ sectionKey, label, text, citations, regenerating, onTextChange, onRegenerate }) {
  const [instructionOpen, setInstructionOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef(null);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text || "").catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleRegenerate = () => {
    onRegenerate(sectionKey, instruction || undefined);
    setInstructionOpen(false);
    setInstruction("");
  };

  return (
    <div className="rounded-lg border border-white/[0.06] bg-[#1a1a1a] overflow-hidden">
      {/* Section header */}
      <div className="flex items-center justify-between border-b border-white/[0.04] px-3 py-2">
        <span className="text-[11px] font-semibold text-white/60">{label}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            className="rounded p-1 text-white/30 hover:bg-white/[0.06] hover:text-white/60 transition-colors"
          >
            {copied ? <Check className="h-3 w-3 text-[#B7FF77]" /> : <Copy className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={() => setInstructionOpen((v) => !v)}
            disabled={regenerating}
            className={cn(
              "flex items-center gap-1 rounded px-1.5 py-1 text-[10px] transition-colors",
              instructionOpen
                ? "bg-white/[0.08] text-white/60"
                : "text-white/30 hover:bg-white/[0.06] hover:text-white/60"
            )}
          >
            <RefreshCw className={cn("h-3 w-3", regenerating && "animate-spin")} />
            {regenerating ? "Rewriting…" : "Rewrite"}
            {instructionOpen
              ? <ChevronUp className="h-2.5 w-2.5" />
              : <ChevronDown className="h-2.5 w-2.5" />}
          </button>
        </div>
      </div>

      {/* Instruction input */}
      {instructionOpen && (
        <div className="border-b border-white/[0.04] px-3 py-2 flex gap-2">
          <input
            type="text"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleRegenerate()}
            placeholder="Optional: make this more formal / shorten / add more citations…"
            className="flex-1 rounded bg-white/[0.05] px-2 py-1 text-[11px] text-white/70 placeholder:text-white/25 outline-none border border-white/[0.06] focus:border-[#B7FF77]/30"
            autoFocus
          />
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={regenerating}
            className="rounded-md bg-[#B7FF77]/10 px-2.5 py-1 text-[11px] font-medium text-[#B7FF77] hover:bg-[#B7FF77]/20 transition-colors disabled:opacity-40"
          >
            Go
          </button>
        </div>
      )}

      {/* Editable text */}
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => onTextChange(sectionKey, e.target.value)}
        rows={5}
        className="w-full resize-none bg-transparent px-3 py-2.5 text-[12.5px] leading-relaxed text-white/75 outline-none placeholder:text-white/20"
        placeholder={`${label} will appear here…`}
        spellCheck={false}
      />
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export default function LogosWrite({ savedPapers = [], selectedPaperIds = [] }) {
  const [loading, setLoading] = useState(false);
  const [sections, setSections] = useState(null);
  const [citations, setCitations] = useState([]);
  const [regeneratingKey, setRegeneratingKey] = useState(null);
  const [showCitations, setShowCitations] = useState(false);
  const [allCopied, setAllCopied] = useState(false);

  const handleGenerate = async () => {
    setLoading(true);
    setSections(null);
    setCitations([]);
    try {
      const paperIds = selectedPaperIds.length > 0
        ? selectedPaperIds
        : savedPapers.map((p) => p.id);

      const res = await fetch("/api/saved-papers/logos-write", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedPaperIds: paperIds }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Draft generation failed");
      }

      const data = await res.json();
      setSections(data.sections);
      setCitations(data.citations || []);
    } catch (err) {
      toast({ title: "Draft generation failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerate = async (sectionKey, instruction) => {
    if (regeneratingKey) return;
    setRegeneratingKey(sectionKey);
    try {
      const res = await fetch("/api/saved-papers/logos-write/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sectionKey, instruction, currentSections: sections, citations }),
      });

      if (!res.ok) throw new Error("Rewrite failed");
      const data = await res.json();
      setSections((prev) => ({ ...prev, ...data }));
    } catch (err) {
      toast({ title: "Rewrite failed", description: err.message, variant: "destructive" });
    } finally {
      setRegeneratingKey(null);
    }
  };

  const handleTextChange = (sectionKey, value) => {
    setSections((prev) => ({ ...prev, [sectionKey]: value }));
  };

  const handleCopyAll = async () => {
    if (!sections) return;
    const fullText = SECTION_META
      .map(({ key, label }) => `${label}\n${sections[key] || ""}`)
      .join("\n\n");
    await navigator.clipboard.writeText(fullText).catch(() => {});
    setAllCopied(true);
    setTimeout(() => setAllCopied(false), 1500);
  };

  const paperCount = selectedPaperIds.length || savedPapers.length;

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex flex-shrink-0 items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
        <span className="text-[11px] text-white/40">
          {sections ? `Draft · ${paperCount} papers` : `${paperCount} papers scoped`}
        </span>
        <div className="flex items-center gap-2">
          {sections && (
            <button
              type="button"
              onClick={handleCopyAll}
              className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] text-white/50 hover:bg-white/[0.06] hover:text-white/70 transition-colors"
            >
              {allCopied ? <Check className="h-3 w-3 text-[#B7FF77]" /> : <Copy className="h-3 w-3" />}
              {allCopied ? "Copied" : "Copy all"}
            </button>
          )}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading || !savedPapers.length}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors",
              "bg-[#B7FF77]/10 text-[#B7FF77] hover:bg-[#B7FF77]/20 disabled:opacity-40 disabled:cursor-not-allowed"
            )}
          >
            {loading ? (
              <>
                <span className="flex gap-0.5">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1 w-1 rounded-full bg-[#B7FF77]/60 animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />
                  ))}
                </span>
                Writing…
              </>
            ) : sections ? "Regenerate all" : "Generate Draft"}
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {!sections && !loading && (
          <div className="flex h-full min-h-[200px] items-center justify-center">
            <p className="max-w-[240px] text-center text-[12px] leading-relaxed text-white/30">
              Generate a structured literature review introduction with inline citations from your papers.
            </p>
          </div>
        )}

        {sections && SECTION_META.map(({ key, label }) => (
          <SectionEditor
            key={key}
            sectionKey={key}
            label={label}
            text={sections[key] || ""}
            citations={citations}
            regenerating={regeneratingKey === key}
            onTextChange={handleTextChange}
            onRegenerate={handleRegenerate}
          />
        ))}

        {/* Citations */}
        {citations?.length > 0 && (
          <div className="rounded-lg border border-white/[0.06] bg-[#1a1a1a] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowCitations((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2.5 text-[11px] text-white/50 hover:text-white/70 transition-colors"
            >
              <span className="font-medium">Citations ({citations.length})</span>
              {showCitations ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {showCitations && (
              <div className="border-t border-white/[0.04] divide-y divide-white/[0.03]">
                {citations.map((c) => (
                  <div key={c.savedPaperId} className="flex items-baseline gap-2 px-3 py-2">
                    <span className="flex-shrink-0 font-mono text-[10px] text-[#B7FF77]/60">{c.inlineRef}</span>
                    <span className="text-[11px] text-white/50 line-clamp-1">{c.title}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
