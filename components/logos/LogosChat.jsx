"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Bot, FileText, Trash2, X } from "lucide-react";
import MessageItem from "@/components/MessageItem";
import { Button } from "@/components/ui/button";
import { CircularProgress } from "@/components/ui/circular-progress";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { resolveDisplayTitle } from "@/lib/pdfTitleUtils.js";

function paperTitle(paper) {
  return resolveDisplayTitle({
    name: paper.name,
    citationTree: paper.citation_tree,
    rootPaperId: paper.root_paper_id,
  });
}

const TAB_PLACEHOLDERS = {
  understand: "Ask what these papers are collectively saying…",
  gap: "Ask about conflicts and research gaps…",
  write: "Ask for help with your literature review…",
};

export default function LogosChat({
  savedPapers = [],
  selectedPaperIds = [],
  onSelectionChange,
  activeTab = "understand",
  pendingSynthesisQuery = null,
  onSynthesisConsumed,
}) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState(null);
  const inputRef = useRef(null);
  const messagesEndRef = useRef(null);

  const placeholder = TAB_PLACEHOLDERS[activeTab] || "Ask about your papers…";

  const selectedPapers = useMemo(() => {
    const selected = new Set(selectedPaperIds);
    return savedPapers.filter((paper) => selected.has(paper.id));
  }, [savedPapers, selectedPaperIds]);

  const scopeLabel = selectedPapers.length > 0
    ? `${selectedPapers.length} selected paper${selectedPapers.length === 1 ? "" : "s"}`
    : `Full library (${savedPapers.length} paper${savedPapers.length === 1 ? "" : "s"})`;

  useEffect(() => {
    let cancelled = false;

    const loadConversation = async () => {
      setLoadingHistory(true);

      try {
        const response = await fetch("/api/saved-papers/logos-conversation");
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || "Failed to load Logos history");
        }

        const result = await response.json();
        if (cancelled) return;

        setMessages((result.messages || []).map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          createdAt: message.created_at,
          mode: "logos",
        })));

        const scopedPaperIds = result.conversation?.logos_scope?.selectedPaperIds;
        if (selectedPaperIds.length === 0 && Array.isArray(scopedPaperIds) && scopedPaperIds.length > 0) {
          const availablePaperIds = new Set(savedPapers.map((paper) => paper.id));
          onSelectionChange?.(scopedPaperIds.filter((id) => availablePaperIds.has(id)));
        }
      } catch (error) {
        if (!cancelled) {
          toast({
            title: "Could not load Logos chat",
            description: error.message || "History will start empty for this session.",
            variant: "destructive",
          });
        }
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    };

    loadConversation();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loadingHistory) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading, loadingHistory]);

  useEffect(() => {
    if (!pendingSynthesisQuery || loadingHistory || loading) return;
    handleSubmit(null, { overrideQuery: pendingSynthesisQuery, synthesisMode: true });
    onSynthesisConsumed?.();
  }, [pendingSynthesisQuery, loadingHistory]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCopy = async (content, messageId) => {
    try {
      await navigator.clipboard.writeText(content || "");
      setCopiedMessageId(messageId);
      setTimeout(() => setCopiedMessageId(null), 1200);
    } catch (error) {
      toast({
        title: "Copy failed",
        description: error.message || "Could not copy message",
        variant: "destructive",
      });
    }
  };

  const handleSubmit = async (event, { overrideQuery, synthesisMode } = {}) => {
    event?.preventDefault();
    const query = overrideQuery || input.trim();
    if (!query || loading) return;

    const userMessage = {
      id: `logos_user_${Date.now()}`,
      role: "user",
      content: query,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!overrideQuery) setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/saved-papers/logos-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          selectedPaperIds,
          conversationHistory: messages.slice(-8),
          ...(synthesisMode && { synthesisMode: true }),
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Logos chat failed");
      }

      const result = await response.json();
      setMessages((prev) => [
        ...prev.map((message) =>
          message.id === userMessage.id && result.persistedMessages?.user
            ? {
                ...message,
                id: result.persistedMessages.user.id,
                createdAt: result.persistedMessages.user.created_at,
              }
            : message
        ),
        {
          id: result.persistedMessages?.assistant?.id || `logos_assistant_${Date.now()}`,
          role: "assistant",
          content: result.answer || result.content || "",
          papersUsed: result.papersUsed || [],
          citations: result.citations || [],
          mode: "logos",
          createdAt: result.persistedMessages?.assistant?.created_at || new Date().toISOString(),
        },
      ]);
    } catch (error) {
      toast({
        title: "Logos chat failed",
        description: error.message || "Could not answer from your papers",
        variant: "destructive",
      });
      setMessages((prev) => prev.filter((message) => message.id !== userMessage.id));
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  };

  const handleClearHistory = async () => {
    if (clearingHistory) return;
    setClearingHistory(true);

    try {
      const response = await fetch("/api/saved-papers/logos-conversation", {
        method: "DELETE",
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to clear Logos history");
      }

      setMessages([]);
      toast({
        title: "History cleared",
        description: "Your Logos chat history was cleared.",
      });
    } catch (error) {
      toast({
        title: "Clear failed",
        description: error.message || "Could not clear Logos history",
        variant: "destructive",
      });
    } finally {
      setClearingHistory(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#1B1B1B]">
      <div className="flex-shrink-0 border-b border-white/[0.06] bg-[#1B1B1B] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <Bot className="h-3.5 w-3.5 flex-shrink-0 text-[#B7FF77]" />
            <h2 className="truncate text-[13px] font-medium text-[#ececec]">Chat</h2>
          </div>
          <div className="flex items-center gap-1">
            {selectedPapers.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onSelectionChange?.([])}
                className="h-6 rounded-md px-1.5 text-[11px] text-white/40 hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-3 w-3" />
              </Button>
            )}
            {messages.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleClearHistory}
                disabled={clearingHistory}
                className="h-6 rounded-md px-1.5 text-[11px] text-white/40 hover:bg-white/[0.08] hover:text-white"
                title="Clear history"
              >
                {clearingHistory ? <CircularProgress className="h-3 w-3" /> : <Trash2 className="h-3 w-3" />}
              </Button>
            )}
          </div>
        </div>

        {selectedPapers.length > 0 && (
          <div className="mt-2 rounded-md border border-white/[0.08] bg-[#121212] px-2 py-1.5">
            <div className="text-[10px] text-white/40 mb-1">Scoped to {selectedPapers.length} paper{selectedPapers.length > 1 ? "s" : ""}</div>
            <div className="flex flex-wrap gap-1">
              {selectedPapers.slice(0, 3).map((paper) => (
                <span
                  key={paper.id}
                  className="inline-flex max-w-[140px] items-center gap-1 rounded border border-[#B7FF77]/20 bg-[#B7FF77]/[0.08] px-1.5 py-0.5 text-[10px] text-[#B7FF77]"
                >
                  <span className="truncate">{paperTitle(paper)}</span>
                </span>
              ))}
              {selectedPapers.length > 3 && (
                <span className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-white/40">
                  +{selectedPapers.length - 3}
                </span>
              )}
            </div>
          </div>
        )}

        {selectedPapers.length === 0 && (
          <div className="mt-1.5 text-[11px] text-white/30">
            {scopeLabel}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 py-3">
        {loadingHistory ? (
          <div className="flex h-full items-center justify-center text-[12px] text-white/40">
            <CircularProgress className="mr-2 h-4 w-4" />
            Loading...
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-3 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121212]">
              <Bot className="h-5 w-5 text-[#B7FF77]" />
            </div>
            <h3 className="text-[13px] font-medium text-white">Query your library</h3>
            <p className="mt-1.5 max-w-[240px] text-[11px] leading-relaxed text-white/40">
              Ask questions about your papers. Select specific papers from the left to narrow scope.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                copiedMessageId={copiedMessageId}
                onCopy={handleCopy}
                isGenerating={loading}
                isZenMode
              />
            ))}
            {loading && (
              <div className="flex items-center gap-2 rounded-md border border-white/[0.08] bg-[#121212] px-3 py-2 text-[11px] text-white/40">
                <CircularProgress className="h-3.5 w-3.5" />
                Reading papers...
              </div>
            )}
            <div ref={messagesEndRef} className="h-px w-full flex-shrink-0" aria-hidden />
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex-shrink-0 border-t border-white/[0.06] bg-[#1B1B1B] p-2.5">
        <div className="flex items-end gap-2 rounded-md border border-white/[0.08] bg-[#121212] p-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                handleSubmit(event);
              }
            }}
            rows={2}
            placeholder={placeholder}
            className="min-h-[40px] flex-1 resize-none bg-transparent px-1 py-1.5 text-[13px] text-[#ececec] outline-none placeholder:text-white/30"
          />
          <Button
            type="submit"
            size="icon"
            disabled={!input.trim() || loading}
            className={cn(
              "h-8 w-8 flex-shrink-0 rounded-md transition-colors",
              input.trim() && !loading
                ? "bg-[#B7FF77] text-black hover:bg-[#9BE62A]"
                : "bg-white/[0.08] text-white/30 cursor-not-allowed"
            )}
          >
            {loading ? <CircularProgress className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </form>
    </div>
  );
}
