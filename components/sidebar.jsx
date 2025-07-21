"use client"

import {
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Bookmark,
  FileText,
  Settings,
  Search,
  Plus,
  Library,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { useSidebar } from "@/contexts/SidebarContext"
import { useEffect, useState, useCallback } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { chatService } from "@/lib/chatService"

export function Sidebar({ className }) {
  const { state, toggle } = useSidebar()
  const { user } = useAuth()
  const [conversations, setConversations] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [loadingRetryCount, setLoadingRetryCount] = useState(0)

  const loadConversations = useCallback(async () => {
    if (!user) return;
    
    try {
      setLoading(true);
      setError(null);
      const data = await chatService.getConversations();
      if (!data || !Array.isArray(data)) {
        throw new Error("Invalid conversations data");
      }
      setConversations(data);
      setLoadingRetryCount(0); // Reset retry count on success
    } catch (error) {
      console.error("Error loading conversations:", error);
      setError("Failed to load conversations");
      
      // Retry loading up to 3 times with exponential backoff
      if (loadingRetryCount < 3) {
        const timeout = Math.pow(2, loadingRetryCount) * 1000;
        setTimeout(() => {
          setLoadingRetryCount(prev => prev + 1);
          loadConversations();
        }, timeout);
      }
    } finally {
      setLoading(false);
    }
  }, [user, loadingRetryCount]);

  // Load conversations when user changes
  useEffect(() => {
    if (user) {
      loadConversations();
    } else {
      setConversations([]);
      setLoading(false);
      setError(null);
    }
  }, [user, loadConversations]);

  // Subscribe to real-time conversation updates
  useEffect(() => {
    if (!user) return;

    const channel = chatService.subscribeToConversations(user.id, {
      onConversationCreated: (conversation) => {
        setConversations(prev => [conversation, ...prev]);
      },
      onConversationUpdated: (conversation) => {
        setConversations(prev => 
          prev.map(conv => conv.id === conversation.id ? conversation : conv)
        );
      },
      onConversationDeleted: (conversationId) => {
        setConversations(prev => 
          prev.filter(conv => conv.id !== conversationId)
        );
      }
    });

    return () => {
      channel.unsubscribe();
    };
  }, [user]);

  return (
    <div
      className={cn(
        "relative h-screen bg-[#111111] text-white transition-all duration-300 ease-in-out flex flex-col border-r border-gray-800",
        state === "expanded" ? "w-72" : "w-20",
        className
      )}
    >
      {/* Fixed Header */}
      <div className="p-4 flex items-center justify-between shrink-0">
        <h1 className={cn("text-lg font-bold", state === 'collapsed' && 'hidden')}>
          Cicadus
        </h1>
        <Button
          variant="ghost"
          size="icon"
          className="hover:bg-gray-800"
          onClick={toggle}
        >
          {state === "expanded" ? <ChevronLeft /> : <ChevronRight />}
        </Button>
      </div>

      {/* Fixed Top Navigation */}
      <div className="px-2 space-y-1 shrink-0">
        <SidebarLink href="/new-chat" icon={<Plus />} text="New chat" isExpanded={state === 'expanded'} />
        <SidebarLink href="/search" icon={<Search />} text="Search chats" isExpanded={state === 'expanded'} />
        <SidebarLink href="/library" icon={<Library />} text="Library" isExpanded={state === 'expanded'} />
      </div>

      {/* Projects Section */}
      <div className="mt-2 px-2 space-y-1 shrink-0">
        <div className={cn("px-4 py-2 text-sm text-gray-400", state === 'collapsed' && 'hidden')}>Projects</div>
        <SidebarLink href="/cicadus" icon={<FileText />} text="Cicadus" isExpanded={state === 'expanded'} />
        <SidebarLink href="/eva" icon={<FileText />} text="E.V.A" isExpanded={state === 'expanded'} />
      </div>

      {/* Scrollable Conversation List */}
      <div className="mt-4 flex-1 overflow-y-auto min-h-0">
        <div className={cn("px-4 py-2 text-sm font-medium text-[#4CAF50]", state === 'collapsed' && 'hidden')}>Recent</div>
        <div className="px-2 space-y-1">
          {loading ? (
            <div className="flex items-center justify-center py-4">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-lime-500"></div>
            </div>
          ) : error ? (
            <div className="px-4 py-2 text-sm text-red-500">
              {error}
              <button 
                onClick={loadConversations}
                className="ml-2 text-lime-500 hover:text-lime-400"
              >
                Retry
              </button>
            </div>
          ) : conversations.length === 0 ? (
            <div className="px-4 py-2 text-sm text-gray-400">
              No conversations yet
            </div>
          ) : (
            conversations.map((conv) => (
              <ChatLink
                key={conv.id}
                text={conv.title || "New Chat"}
                href={`/chat/${conv.id}`}
                isExpanded={state === 'expanded'}
              />
            ))
          )}
        </div>
      </div>

      {/* Fixed Settings Section */}
      <div className="mt-auto px-2 pb-4 shrink-0">
        <SidebarLink href="/settings" icon={<Settings />} text="Settings" isExpanded={state === 'expanded'} />
      </div>
    </div>
  );
}

function SidebarLink({ href, icon, text, isExpanded }) {
  return (
    <Link href={href}>
      <Button
        variant="ghost"
        className="w-full justify-start items-center gap-3 hover:bg-gray-800 h-9 px-3"
      >
        {icon}
        <span className={cn(
          "text-sm truncate",
          isExpanded ? "opacity-100" : "opacity-0",
          "transition-opacity duration-200"
        )}>
          {text}
        </span>
      </Button>
    </Link>
  )
}

function ChatLink({ text, isActive, isExpanded }) {
  return (
    <Button
      variant="ghost"
      className={cn(
        "w-full justify-start items-center gap-3 h-9 px-3",
        isActive ? "bg-[#4CAF50] bg-opacity-20 hover:bg-opacity-30" : "hover:bg-gray-800"
      )}
    >
      <span className={cn(
        "text-sm truncate",
        isExpanded ? "opacity-100" : "opacity-0",
        "transition-opacity duration-200",
        isActive && "text-[#4CAF50]"
      )}>
        {text}
      </span>
    </Button>
  )
} 