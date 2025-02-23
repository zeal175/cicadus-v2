"use client";

import { cn } from "@/lib/utils";
import { useState, useRef, useEffect } from "react";
import { ArrowUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import ReactMarkdown from "react-markdown";
import { HackathonInfo } from "@/components/HackathonInfo";
import { TypingAnimation } from "@/components/typing-animation"
import { StopIcon } from "@radix-ui/react-icons"

export function ChatForm({ className, ...props }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  
  // Add ref for the messages container
  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const abortControllerRef = useRef(null);

  // Scroll to bottom function
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Scroll to bottom when messages change
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsGenerating(false);
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    setInput("");
    setIsLoading(true);
    setIsGenerating(true);

    // Create new AbortController for this request
    abortControllerRef.current = new AbortController();

    try {
      // Add user message
      const userMessage = { role: "user", content: input, id: crypto.randomUUID() };
      setMessages(prev => [...prev, userMessage]);

      // Send to API
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          messages: [...messages, userMessage]
        }),
        signal: abortControllerRef.current.signal
      });

      if (!response.ok) throw new Error('Failed to get response');

      const data = await response.json();
      
      // Add AI response
      setMessages(prev => [...prev, data]);

    } catch (error) {
      if (error.name === 'AbortError') {
        console.log('Generation stopped by user');
      } else {
        console.error('Error:', error);
      }
    } finally {
      setIsLoading(false);
      setIsGenerating(false);
      abortControllerRef.current = null;
    }
  };

  const header = (
    <header className="m-auto flex max-w-96 flex-col gap-5 text-center">
      <h1 className="text-2xl font-semibold leading-none tracking-tight text-white">
        AI Chatbot with Generative UI
      </h1>
      <p className="text-muted-foreground text-sm text-white">
        This is an AI chatbot app template built with{" "}
        <span className="text-foreground text-white">Next.js</span>, the{" "}
        <span className="text-white">Vercel AI SDK</span>, and{" "}
        <span className="text-white">Vercel KV</span>.
      </p>
      <p className="text-white text-sm">
        Connect an API Key from your provider and send a message to get started. Ask how many people attended the world's shortest hackathon to test it out!
      </p>
    </header>
  );

  const messageList = (
    <div className="flex h-fit min-h-full flex-col gap-4">
      {messages.map((message) => (
        <div
          key={message.id}
          className={cn(
            "flex w-full",
            message.role === "user" ? "justify-end" : "justify-start"
          )}
        >
          <div
            className={cn(
              "rounded-lg px-4 py-2",
              "prose prose-sm dark:prose-invert break-words whitespace-pre-wrap",
              "inline-block",
              message.role === "user"
                ? "bg-[#7AB627] text-white prose-headings:text-white prose-strong:text-white prose-code:text-white"
                : "bg-transparent text-white",
              "max-w-[85%]"
            )}
          >
            <ReactMarkdown
              components={{
                p: ({ node, ...props }) => <p className="mb-2 last:mb-0" {...props} />,
                ul: ({ node, ...props }) => <ul className="mb-2 list-disc list-inside" {...props} />,
                ol: ({ node, ...props }) => <ol className="mb-2 list-decimal list-inside" {...props} />,
                li: ({ node, ...props }) => <li className="mb-1" {...props} />,
                h1: ({ node, ...props }) => <h1 className="text-lg font-bold mb-2" {...props} />,
                h2: ({ node, ...props }) => <h2 className="text-md font-bold mb-2" {...props} />,
                h3: ({ node, ...props }) => <h3 className="text-sm font-bold mb-2" {...props} />,
                code: ({ node, inline, ...props }) => (
                  <code className="bg-black/10 dark:bg-white/10 rounded px-1 py-0.5" {...props} />
                ),
                pre: ({ node, ...props }) => (
                  <pre className="bg-black/10 dark:bg-white/10 rounded p-2 overflow-x-auto" {...props} />
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        </div>
      ))}

      {isLoading && (
        <div className="flex justify-start w-full">
          <div className="rounded-lg px-4 py-2 inline-block bg-gray-100">
            Thinking...
          </div>
        </div>
      )}
    </div>
  );

  return (
    <TooltipProvider>
      <div className={cn(
        "relative flex h-svh flex-col w-full max-w-4xl mx-auto",
        className
      )} {...props}>
        <div 
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto overflow-x-hidden pb-20 scroll-smooth scrollbar-none"
          style={{ 
            msOverflowStyle: 'none',
            scrollbarWidth: 'none',
          }}
        >
          <div className="flex flex-col space-y-6 w-full pt-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  "w-full px-4 md:px-8 lg:px-12",
                  message.role === "user" ? "flex justify-end" : ""
                )}
              >
                <div
                  className={cn(
                    "relative max-w-2xl py-3 px-4 rounded-lg",
                    message.role === "user" 
                      ? "bg-[#7AB627] text-white ml-auto" 
                      : "bg-transparent text-gray-100"
                  )}
                >
                  {message.role === "assistant" ? (
                    <TypingAnimation 
                      text={message.content}
                      className="prose prose-invert max-w-none"
                    />
                  ) : (
                    <ReactMarkdown
                      components={{
                        p: ({ children }) => <p className="mb-4 last:mb-0">{children}</p>,
                        ul: ({ children }) => <ul className="list-disc list-inside mb-4">{children}</ul>,
                        ol: ({ children }) => <ol className="list-decimal list-inside mb-4">{children}</ol>,
                        li: ({ children }) => <li className="mb-2">{children}</li>,
                        h1: ({ children }) => <h1 className="text-2xl font-bold mb-4">{children}</h1>,
                        h2: ({ children }) => <h2 className="text-xl font-bold mb-3">{children}</h2>,
                        h3: ({ children }) => <h3 className="text-lg font-bold mb-2">{children}</h3>,
                        strong: ({ children }) => <strong className="font-bold">{children}</strong>,
                        em: ({ children }) => <em className="italic">{children}</em>,
                        code: ({ children }) => <code className="bg-gray-800 rounded px-1">{children}</code>,
                        pre: ({ children }) => <pre className="bg-gray-800 rounded p-4 mb-4 overflow-x-auto">{children}</pre>,
                      }}
                    >
                      {message.content}
                    </ReactMarkdown>
                  )}
                </div>
              </div>
            ))}
            
            {isLoading && (
              <div className="w-full px-4 md:px-8 lg:px-12">
                <div className="relative max-w-2xl py-3 px-4 rounded-lg bg-transparent">
                  <div className="text-gray-100">
                    Thinking...
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        <div className="fixed bottom-0 left-[256px] right-0 bg-[#1E1E1E] py-4 md:left-64">
          <div className="mx-auto max-w-3xl px-4">
            <form
              onSubmit={handleSubmit}
              className="relative flex items-center rounded-xl border border-gray-700 bg-[#2d2d2d] shadow-lg"
            >
              <AutoResizeTextarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type a message..."
                className="min-h-[44px] w-full resize-none bg-transparent px-4 py-[10px] focus:outline-none text-white"
                rows={1}
              />
              
              {isGenerating ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button 
                      type="button"
                      size="icon"
                      onClick={handleStopGeneration}
                      className="absolute right-2 h-8 w-8 bg-transparent hover:bg-gray-700"
                    >
                      <StopIcon className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Stop generating</TooltipContent>
                </Tooltip>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button 
                      type="submit" 
                      size="icon"
                      className="absolute right-2 h-8 w-8 bg-transparent hover:bg-gray-700"
                      disabled={isLoading}
                    >
                      <ArrowUpIcon className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Send message</TooltipContent>
                </Tooltip>
              )}
            </form>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
