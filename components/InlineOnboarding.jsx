"use client";

import { useState, useMemo } from "react";
import { Search, GitBranch, FileText, BookOpen, Sparkles, X, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CITATION_TREE_HIDDEN } from "@/lib/featureFlags";

const EXAMPLE_QUERIES_ALL = [
  {
    id: 1,
    category: "Research",
    query: "How do transformer architectures improve natural language understanding compared to RNNs?",
    description: "Search for papers comparing transformer and RNN architectures",
    icon: Search,
    color: "text-[#C3FF38]",
    bgColor: "bg-[#C3FF38]/10",
    borderColor: "border-[#C3FF38]/30",
  },
  {
    id: 2,
    category: "Citation Tree",
    query: "Show citation tree for arXiv:2301.02493",
    description: "Visualize how papers connect through citations",
    icon: GitBranch,
    color: "text-[#67FFAA]",
    bgColor: "bg-[#67FFAA]/10",
    borderColor: "border-[#67FFAA]/30",
  },
  {
    id: 3,
    category: "PDF Analysis",
    query: "What are the main contributions of this paper?",
    description: "Upload a PDF and ask questions about it",
    icon: FileText,
    color: "text-[#C3FF38]",
    bgColor: "bg-[#C3FF38]/10",
    borderColor: "border-[#C3FF38]/30",
  },
  {
    id: 4,
    category: "Research",
    query: "What are recent advances in quantum machine learning algorithms?",
    description: "Find papers on quantum ML from multiple sources",
    icon: Search,
    color: "text-[#C3FF38]",
    bgColor: "bg-[#C3FF38]/10",
    borderColor: "border-[#C3FF38]/30",
  },
];

export default function InlineOnboarding({ onQuerySelect, onDismiss, showPointers = true }) {
  const [dismissed, setDismissed] = useState(false);
  const EXAMPLE_QUERIES = useMemo(
    () => (CITATION_TREE_HIDDEN ? EXAMPLE_QUERIES_ALL.filter((q) => q.id !== 2 && q.id !== 3) : EXAMPLE_QUERIES_ALL),
    []
  );

  const handleDismiss = async () => {
    setDismissed(true);
    try {
      await fetch("/api/user/complete-onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
    } catch (error) {
      console.error("Error completing onboarding:", error);
    }
    if (onDismiss) onDismiss();
  };

  if (dismissed) return null;

  return (
    <div className="w-full max-w-3xl mx-auto space-y-6 animate-in fade-in-0 slide-in-from-bottom-4 duration-500">
      {/* Welcome Header */}
      <div className="text-center space-y-3 relative">
        <button
          onClick={handleDismiss}
          className="absolute top-0 right-0 p-2 hover:bg-white/5 rounded-full transition-colors"
          aria-label="Dismiss onboarding"
        >
          <X className="h-4 w-4 text-white/40 hover:text-white/60" />
        </button>
        
        <div className="flex items-center justify-center gap-2 mb-2">
          <Sparkles className="h-6 w-6 text-[#67FFAA]" />
          <h2 className="text-2xl font-semibold text-white">Welcome to Cicadus</h2>
        </div>
        <p className="text-white/60 text-sm max-w-md mx-auto">
          Your AI-powered research assistant. Get started by trying one of these examples:
        </p>
      </div>

      {/* Example Queries */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {EXAMPLE_QUERIES.map((example) => {
          const Icon = example.icon;
          return (
            <button
              key={example.id}
              onClick={() => onQuerySelect(example.query)}
              className={cn(
                "group relative p-4 rounded-lg border transition-all duration-200 text-left",
                "hover:scale-[1.02] hover:shadow-lg",
                example.bgColor,
                example.borderColor,
                "hover:border-opacity-60"
              )}
            >
              <div className="flex items-start gap-3">
                <div className={cn("p-2 rounded-lg", example.bgColor)}>
                  <Icon className={cn("h-5 w-5", example.color)} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={cn("text-xs font-semibold uppercase tracking-wide", example.color)}>
                      {example.category}
                    </span>
                  </div>
                  <p className="text-sm text-white/90 font-medium mb-1 line-clamp-2">
                    {example.query}
                  </p>
                  <p className="text-xs text-white/50 line-clamp-1">
                    {example.description}
                  </p>
                </div>
                <ArrowRight className={cn("h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity", example.color)} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Feature Pointers */}
      {showPointers && (
        <div className="pt-4 border-t border-white/10">
          <p className="text-xs text-white/40 text-center mb-3">Quick tips:</p>
          <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-white/50">
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-[#C3FF38]" />
              <span><strong className="text-white/70">Chat:</strong> General questions</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-[#C3FF38]" />
              <span><strong className="text-white/70">Research:</strong> Find papers</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-[#67FFAA]" />
              <span><strong className="text-white/70">Zen:</strong> Deep Q&A with your papers</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

