"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { chatService } from "@/lib/chatService";
import MessageList from "@/components/MessageList";
import { CircularProgress } from "@/components/ui/circular-progress";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Camera, Lock, MessageSquare } from "lucide-react";

export default function SharedConversationPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const token = params?.token;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sharedData, setSharedData] = useState(null);
  const [messages, setMessages] = useState([]);

  useEffect(() => {
    if (token) {
      loadSharedConversation();
    }
  }, [token]);

  const loadSharedConversation = async () => {
    if (!token) return;

    setLoading(true);
    setError(null);

    try {
      const data = await chatService.getSharedConversation(token);
      setSharedData(data);

      // Snapshot: use messages from snapshot
      setMessages(data.messages || []);
    } catch (err) {
      console.error('Error loading shared conversation:', err);
      setError(err.message || "Failed to load shared conversation");
    } finally {
      setLoading(false);
    }
  };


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
            onClick={() => router.push('/')}
            className="bg-[#B7FF77] text-black hover:bg-[#9BE62A]"
          >
            Go Home
          </Button>
        </div>
      </div>
    );
  }

  if (!sharedData) {
    return null;
  }

  return (
    <div className="min-h-screen bg-[#1E1E1E] text-white flex flex-col">
      {/* Header */}
      <div className="border-b border-[#DDD]/10 bg-[#050505]/30 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push('/')}
                className="text-white/60 hover:text-white hover:bg-[#DDD]/5"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back
              </Button>
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#B7FF77]" />
                <div>
                  <h1 className="text-sm font-medium text-white">
                    {sharedData.conversation?.title || "Shared Conversation"}
                  </h1>
                  <p className="text-xs text-white/50">
                    Snapshot • Shared by {sharedData.sharedBy?.name || sharedData.sharedBy?.email || "Unknown"}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-white/50">
              <Lock className="w-3 h-3" />
              <span>Read-only</span>
            </div>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <MessageSquare className="w-12 h-12 text-white/20 mb-4" />
              <p className="text-white/60">No messages yet</p>
            </div>
          ) : (
            <MessageList messages={messages} />
          )}
        </div>
      </div>
    </div>
  );
}

