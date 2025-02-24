"use client";

import { cn } from "@/lib/utils";
import { useState, useRef, useEffect } from "react";
import { ArrowUpIcon, Square, PlusIcon, SearchIcon, MoreHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import ReactMarkdown from "react-markdown";
import { HackathonInfo } from "@/components/HackathonInfo";
import { TypingAnimation } from "./typing-animation";

export function ChatForm({ className, ...props }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentMessageId, setCurrentMessageId] = useState(null);
  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const SCROLL_OFFSET = "80vh"; // This controls the empty space when starting new message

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
    if (!input.trim() || isLoading) return;

    const userMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: input.trim()
    };

    const newMessageId = (Date.now() + 1).toString();
    setCurrentMessageId(newMessageId);
    
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);
    setIsGenerating(true);
    
    setTimeout(() => scrollToBottom(true), 100);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messages: [...messages, userMessage] }),
      });

      if (!response.ok) throw new Error('API request failed');

      const data = await response.json();
      
      setMessages(prev => [...prev, {
        id: newMessageId,
        role: 'assistant',
        content: data.message || data.content
      }]);

    } catch (error) {
      console.error('Error:', error);
      setMessages(prev => [...prev, {
        id: newMessageId,
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.'
      }]);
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

  return (
    <TooltipProvider>
      <div className="flex h-screen">
        {/* Fixed Sidebar */}
        <div className="w-64 fixed left-0 top-0 h-full bg-[#1E1E1E] border-r border-gray-800">
          <div className="p-4">
            <h2 className="text-white mb-4">Recent</h2>
            <p className="text-gray-400">Previous Chat 1</p>
          </div>
        </div>

        {/* Main Chat Container */}
        <div className="flex-1 ml-[10vh]">
          <div className="h-full flex flex-col">
            <div className="container mx-auto max-w-4xl px-4 text-">
              {/* Scrollable Messages Container */}
              <div 
                ref={scrollContainerRef}
                className="flex-1 overflow-y-auto scrollbar-none"
              >
                <div className="min-h-full py-4">
                  {messages.map((message) => (
                    <div
                      key={message.id}
                      className={cn(
                        "w-full py-6",
                        message.role === "user" ? "flex justify-end pr-20" : ""
                      )}
                    >
                      <div
                        className={cn(
                          "relative max-w-[85%]",
                          message.role === "user" 
                            ? "bg-[#393939] text-white ml-auto py-3 px-4 rounded-3xl  mr-8"
                            : "bg-transparent text-[#C5C5C5] py-3 px-4"
                        )}
                      >
                        {message.role === "assistant" ? (
                          message.id === currentMessageId ? (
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
                            <div className="prose prose-invert max-w-none">
                              <ReactMarkdown components={markdownComponents}>
                                {message.content}
                              </ReactMarkdown>
                            </div>
                          )
                        ) : (
                          <div>{message.content}</div>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} style={{ height: '0px' }} />
                </div>
              </div>

              {/* Fixed Input Container */}
              <div className="fixed bottom-0 left-64 right-0 bg-[#1E1E1E] py-8">
                <div className="max-w-[800px] mx-auto px-8">
                  <form
                    onSubmit={handleSubmit}
                    className="relative flex flex-col bg-[#353535] rounded-2xl shadow-lg"
                  >
                    {/* Message Input */}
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
                    <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-4 py-3 bg-transparent">
                      {/* Left Actions */}
                      <div className="flex items-center gap-1">
                        <button type="button" className="p-1 hover:bg-gray-800 rounded-md">
                          <PlusIcon className="h-5 w-5 text-gray-400" />
                        </button>
                        <button type="button" className="flex items-center gap-1 p-1 hover:bg-gray-800 rounded-md">
                          <SearchIcon className="h-5 w-5 text-gray-400" />
                          <span className="text-sm text-gray-400">Search</span>
                        </button>
                      </div>

                      {/* Right Actions */}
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

                  {/* Info Text */}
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
