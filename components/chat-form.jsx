"use client";

import { cn } from "@/lib/utils";
import { useState, useRef, useEffect } from "react";
import { ArrowUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import ReactMarkdown from "react-markdown";
import { HackathonInfo } from "@/components/HackathonInfo";

export function ChatForm({ className, ...props }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  
  // Add ref for the messages container
  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);

  // Scroll to bottom function
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Scroll to bottom when messages change
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    try {
      setIsLoading(true);
      // Add user message
      const userMessage = { role: "user", content: input, id: crypto.randomUUID() };
      setMessages(prev => [...prev, userMessage]);
      setInput("");

      // Send to API
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          messages: [...messages, userMessage]
        })
      });

      if (!response.ok) throw new Error('Failed to get response');

      const data = await response.json();
      
      // Add AI response
      setMessages(prev => [...prev, data]);

    } catch (error) {
      console.error("Error:", error);
    } finally {
      setIsLoading(false);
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
            "flex",
            message.role === "user" ? "justify-end" : "justify-start"
          )}
        >
          <div
            className={cn(
              "rounded-lg px-4 py-2 max-w-[80%] prose prose-sm dark:prose-invert",
              message.role === "user"
                ? "bg-[#7AB627] text-white prose-headings:text-white prose-strong:text-white prose-code:text-white"
                : "bg-transparent text-white"
            )}
          >
            <ReactMarkdown
              components={{
                // Override default elements with custom styling
                p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                ul: ({ children }) => <ul className="mb-2 list-disc list-inside">{children}</ul>,
                ol: ({ children }) => <ol className="mb-2 list-decimal list-inside">{children}</ol>,
                li: ({ children }) => <li className="mb-1">{children}</li>,
                h1: ({ children }) => <h1 className="text-lg font-bold mb-2">{children}</h1>,
                h2: ({ children }) => <h2 className="text-md font-bold mb-2">{children}</h2>,
                h3: ({ children }) => <h3 className="text-sm font-bold mb-2">{children}</h3>,
                code: ({ children }) => (
                  <code className="bg-black/10 dark:bg-white/10 rounded px-1 py-0.5">{children}</code>
                ),
                pre: ({ children }) => (
                  <pre className="bg-black/10 dark:bg-white/10 rounded p-2 overflow-x-auto">
                    {children}
                  </pre>
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        </div>
      ))}

      {isLoading && (
        <div className="flex justify-start">
          <div className="rounded-lg px-4 py-2 max-w-[80%] bg-gray-100">
            Thinking...
          </div>
        </div>
      )}
    </div>
  );

  return (
    <TooltipProvider>
      <main className={cn("mx-auto flex h-svh max-h-svh w-full max-w-[35rem] flex-col", className)} {...props}>
        <div 
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto p-4 scroll-smooth"
        >
          <div className="px-6 py-4 w-full max-w-[35rem] mx-auto">
            {messages.length ? messageList : header}
          </div>
          {/* Invisible element to scroll to */}
          <div ref={messagesEndRef} />
        </div>
        <div className="p-4">
          <form
            onSubmit={handleSubmit}
            className="relative flex items-center rounded-lg border bg-background p-2"
          >
            <AutoResizeTextarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type a message..."
              className="flex-1 bg-transparent focus:outline-none resize-none"
              rows={1}
            />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button 
                  type="submit" 
                  size="icon" 
                  variant="ghost"
                  disabled={isLoading}
                >
                  <ArrowUpIcon className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Send message</TooltipContent>
            </Tooltip>
          </form>
        </div>
      </main>
    </TooltipProvider>
  );
}
