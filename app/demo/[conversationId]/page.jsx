"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import MessageList from "@/components/MessageList";
import CitationTreePopup from "@/components/citationTree/citationTreePopup";
import DemoChatChrome from "@/components/DemoChatChrome";
import { DemoModeContext } from "@/contexts/DemoModeContext";
import { CircularProgress } from "@/components/ui/circular-progress";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function PublicDemoConversationPage() {
  const params = useParams();
  const router = useRouter();
  const conversationId = params?.conversationId;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [title, setTitle] = useState("");
  const [messages, setMessages] = useState([]);

  const [treePopupOpen, setTreePopupOpen] = useState(false);
  const [selectedCitationId, setSelectedCitationId] = useState(null);
  const [selectedCitationData, setSelectedCitationData] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(null);

  const goToLogin = useCallback(() => {
    const next = "/";
    router.push(`/login?redirect=${encodeURIComponent(next)}`);
  }, [router]);

  useEffect(() => {
    if (!conversationId) return;

    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/demo/${encodeURIComponent(conversationId)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to load demo");
        }
        if (cancelled) return;
        setTitle(data.title || "Cicadus demo");
        setMessages(Array.isArray(data.messages) ? data.messages : []);
      } catch (e) {
        if (!cancelled) {
          setError(e.message || "Failed to load demo");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  useEffect(() => {
    const handleShowCitationTree = (event) => {
      const { id, tree, jobId, paperKnowledgeBase } = event.detail || {};
      if (!tree) return;

      let merged = tree;
      if (paperKnowledgeBase && typeof paperKnowledgeBase === "object") {
        merged = { ...merged, paperKnowledgeBase };
      }
      if (jobId && typeof jobId === "string" && !merged.citationJobUuid) {
        merged = { ...merged, citationJobUuid: jobId };
      }

      setSelectedCitationId(id);
      setSelectedCitationData(merged);
      setSelectedJobId(jobId || merged.citationJobUuid || null);
      setTreePopupOpen(true);
    };

    window.addEventListener("showCitationTree", handleShowCitationTree);
    return () => window.removeEventListener("showCitationTree", handleShowCitationTree);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] flex items-center justify-center">
        <CircularProgress className="w-8 h-8 text-white" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-white flex items-center justify-center">
        <div className="text-center max-w-md px-4">
          <div className="text-red-400 mb-4">{error}</div>
          <Button
            onClick={() => router.push("/")}
            className="bg-[#B7FF77] text-black hover:bg-[#9BE62A]"
          >
            Go home
          </Button>
        </div>
      </div>
    );
  }

  return (
    <DemoModeContext.Provider value={{ isReadOnlyDemo: true }}>
      <DemoChatChrome conversationTitle={title} onSignIn={goToLogin}>
        <div
          className={cn(
            "flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-smooth chat-container relative custom-scrollbar transition-all duration-500",
            "pb-44 sm:pb-40"
          )}
          style={{
            overscrollBehavior: "contain",
            WebkitOverflowScrolling: "touch",
          }}
        >
          <MessageList messages={messages} isGenerating={false} queryType="research" />
        </div>
      </DemoChatChrome>

      <CitationTreePopup
        open={treePopupOpen}
        onOpenChange={(open) => {
          setTreePopupOpen(open);
          if (!open) {
            setSelectedCitationId(null);
            setSelectedCitationData(null);
            setSelectedJobId(null);
          }
        }}
        citationId={selectedCitationId}
        citationData={selectedCitationData}
        jobId={selectedJobId}
      />
    </DemoModeContext.Provider>
  );
}
