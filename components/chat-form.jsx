"use client";

import { cn } from "@/lib/utils";
import { useState, useRef, useEffect } from "react";
import { ArrowUpIcon, Square, PlusIcon, SearchIcon, MoreHorizontalIcon, Trash2Icon, LogOutIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import ReactMarkdown from "react-markdown";
import { TypingAnimation } from "./typing-animation";
import { chatService } from "@/lib/chatService";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";

export function ChatForm({ onSubmit = () => {} }) {
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [currentConversationId, setCurrentConversationId] = useState(null);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentMessageId, setCurrentMessageId] = useState(null);
  const [error, setError] = useState(null);
  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const { user, loading: authLoading, signOut } = useAuth();
  const router = useRouter();
  const SCROLL_OFFSET = "80vh"; // This controls the empty space when starting new message

  useEffect(() => {
    if (!user && !authLoading) {
      router.push('/login');
      return;
    }

    if (user && !authLoading) {
      loadConversations();
    }
  }, [user, authLoading]);

  useEffect(() => {
    if (currentConversationId && user) {
      loadMessages(currentConversationId);
    }
  }, [currentConversationId, user]);

  const loadConversations = async () => {
    try {
      setError(null);
      const data = await chatService.getConversations();
      setConversations(data);
    } catch (error) {
      console.error('Error loading conversations:', error);
      setError('Failed to load conversations. Please try again.');
    }
  };

  const loadMessages = async (conversationId) => {
    try {
      setError(null);
      const data = await chatService.getConversation(conversationId);
      setMessages(data);
    } catch (error) {
      console.error('Error loading messages:', error);
      setError('Failed to load messages. Please try again.');
    }
  };

  const createNewChat = async () => {
    try {
      const conversation = await chatService.createConversation();
      setConversations(prev => [conversation, ...prev]);
      setCurrentConversationId(conversation.id);
      setMessages([]);
    } catch (error) {
      console.error('Error creating conversation:', error);
    }
  };

  const deleteConversation = async (conversationId) => {
    try {
      await chatService.deleteConversation(conversationId);
      setConversations(prev => prev.filter(conv => conv.id !== conversationId));
      if (currentConversationId === conversationId) {
        setCurrentConversationId(null);
        setMessages([]);
      }
    } catch (error) {
      console.error('Error deleting conversation:', error);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      router.push('/login');
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };

  const scrollToBottom = (smooth = false) => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto'
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || isLoading || !user) return;

    try {
      // Create new conversation if none exists
      if (!currentConversationId) {
        const conversation = await chatService.createConversation();
        setCurrentConversationId(conversation.id);
        setConversations(prev => [conversation, ...prev]);
      }

      const userMessage = {
        id: Date.now().toString(),
        role: 'user',
        content: input.trim(),
        conversation_id: currentConversationId
      };

      // Add user message to UI immediately
      setMessages(prev => [...prev, userMessage]);
      setInput('');
      setIsLoading(true);

      // Save user message to Supabase
      await chatService.saveMessage(
        currentConversationId,
        userMessage.content,
        userMessage.role
      );

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [...messages, userMessage]
        })
      });

      if (!response.ok) throw new Error('API request failed');

      const data = await response.json();
      
      const assistantMessage = {
        id: data.id || Date.now().toString(),
        role: 'assistant',
        content: data.content,
        conversation_id: currentConversationId
      };

      setIsGenerating(true);
      setCurrentMessageId(assistantMessage.id);
      setMessages(prev => [...prev, assistantMessage]);

      // Save assistant message to Supabase
      await chatService.saveMessage(
        currentConversationId,
        assistantMessage.content,
        assistantMessage.role
      );

      if (onSubmit) {
        onSubmit(data);
      }
    } catch (error) {
      console.error('Error:', error);
      setError('Failed to send message. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const markdownComponents = {
    p: ({ children }) => (
      <p className="text-[#C5C5C5] mb-6 leading-relaxed text-base">{children}</p>
    ),
    ul: ({ children }) => (
      <ul className="list-none space-y-4 mb-8">{children}</ul>
    ),
    ol: ({ children }) => (
      <ol className="list-none space-y-4 mb-8">{children}</ol>
    ),
    li: ({ children }) => (
      <li className="flex gap-3 text-[#C5C5C5] mb-2">
        <span className="text-[#7AB627] mt-[2px]">•</span>
        <span className="text-base">{children}</span>
      </li>
    ),
    h2: ({ children }) => (
      <h2 className="text-[#7AB627] text-2xl font-semibold mt-8 mb-4">{children}</h2>
    ),
    strong: ({ children }) => (
      <strong className="font-semibold text-[#FFF] text-base">{children}</strong>
    ),
    em: ({ children }) => (
      <em className="text-[#7AB627] not-italic text-base">{children}</em>
    ),
    code: ({ children, className }) => {
      const isInline = !className;
      return isInline ? (
        <code className="bg-gray-800 rounded px-1 py-0.5 text-[#C5C5C5]">{children}</code>
      ) : (
        <code className="block bg-gray-800 rounded p-3 mb-4 text-[#C5C5C5] overflow-x-auto">
          {children}
        </code>
      );
    },
    a: ({ children, href }) => (
      <a href={href} className="text-[#7AB627] hover:underline">
        {children}
      </a>
    ),
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1E1E1E]">
        <div className="text-white">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <TooltipProvider>
      <div className="flex h-screen">
        {/* Sidebar */}
        <div className="w-[256px] fixed left-0 top-0 h-full bg-[#191919] overflow-y-auto">
          <div className="p-4">
            <Button
              onClick={createNewChat}
              className="w-full mb-4 bg-[#404040] text-white hover:bg-[#505050]"
            >
              <PlusIcon className="mr-2 h-4 w-4" />
              New Chat
            </Button>
            
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white">Recent Chats</h2>
              <Button
                onClick={handleSignOut}
                variant="ghost"
                size="sm"
                className="text-gray-400 hover:text-white"
              >
                <LogOutIcon className="h-4 w-4" />
              </Button>
            </div>

            {error && (
              <div className="bg-red-500/10 border border-red-500 text-red-500 text-sm p-3 rounded mb-4">
                {error}
              </div>
            )}

            <div className="space-y-2">
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={cn(
                    "flex items-center justify-between p-2 rounded cursor-pointer",
                    currentConversationId === conv.id
                      ? "bg-[#404040]"
                      : "hover:bg-[#303030]"
                  )}
                  onClick={() => setCurrentConversationId(conv.id)}
                >
                  <span className="text-gray-300 truncate">{conv.title}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConversation(conv.id);
                    }}
                    className="p-1 hover:bg-[#505050] rounded"
                  >
                    <Trash2Icon className="h-4 w-4 text-gray-400" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Main Chat Container */}
        <div className="flex-1 ml-[256px]">
          <div className="h-full flex flex-col">
            <div className="container mx-auto max-w-4xl px-4">
              {/* Messages Container */}
              <div 
                ref={scrollContainerRef}
                className="flex-1 overflow-y-auto scrollbar-none pb-32"
              >
                <div className="min-h-full py-4 space-y-6">
                  {messages.map((message) => (
                    <div
                      key={message.id}
                      data-message
                      className={cn(
                        "w-full",
                        message.role === "user" ? "flex justify-end pr-20" : ""
                      )}
                    >
                      <div
                        className={cn(
                          "relative max-w-[85%]",
                          message.role === "user" 
                            ? "bg-[#393939] text-white ml-auto py-3 px-4 rounded-3xl mr-8"
                            : "bg-transparent text-[#C5C5C5] py-3 px-4"
                        )}
                      >
                        {message.role === "assistant" && message.id === currentMessageId ? (
                          <TypingAnimation 
                            text={message.content}
                            speed={30}
                            scrollRef={scrollContainerRef}
                            isGenerating={isGenerating}
                            onComplete={() => {
                              setIsGenerating(false);
                              setCurrentMessageId(null);
                            }}
                          />
                        ) : (
                          <div className={message.role === "assistant" ? "prose prose-invert max-w-none" : ""}>
                            {message.role === "assistant" ? (
                              <ReactMarkdown components={markdownComponents}>
                                {message.content}
                              </ReactMarkdown>
                            ) : (
                              message.content
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} style={{ height: '100px' }} />
                </div>
              </div>

              {/* Input Container */}
              <div className="fixed bottom-0 left-[256px] right-0 bg-[#1E1E1E] py-6">
                <div className="max-w-[800px] mx-auto px-8">
                  <form
                    onSubmit={handleSubmit}
                    className="relative flex flex-col bg-[#353535] rounded-2xl shadow-lg"
                  >
                    <AutoResizeTextarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder="Ask anything"
                      className="min-h-[24px] max-h-[200px] w-full resize-none bg-transparent px-4 py-4 pb-14 focus:outline-none text-white text-base"
                      rows={1}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSubmit(e);
                        }
                      }}
                    />
                    
                    {/* Bottom Bar */}
                    <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-3 py-2 bg-transparent">
                      <div className="flex items-center gap-1">
                        <button type="button" className="p-1 hover:bg-gray-800 rounded-md">
                          <PlusIcon className="h-5 w-5 text-gray-400" />
                        </button>
                        <button type="button" className="flex items-center gap-1 p-1 hover:bg-gray-800 rounded-md">
                          <SearchIcon className="h-5 w-5 text-gray-400" />
                          <span className="text-sm text-gray-400">Search</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button type="button" className="p-1 hover:bg-gray-800 rounded-md">
                          <MoreHorizontalIcon className="h-5 w-5 text-gray-400" />
                        </button>
                        <button 
                          type="submit"
                          disabled={!input.trim() || isLoading}
                          className="p-1 hover:bg-gray-800 rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <ArrowUpIcon className="h-5 w-5 text-gray-400" />
                        </button>
                      </div>
                    </div>
                  </form>

                  <div className="text-center mt-2 text-xs text-gray-300">
                    Cicadus can make mistakes. Check important info.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
