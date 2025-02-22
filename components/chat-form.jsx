"use client";

import { cn } from "@/lib/utils";
import { useChat } from "@ai-sdk/react"; // Updated import from the new package scope
import { ArrowUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import { HackathonInfo } from "@/components/HackathonInfo";

export function ChatForm({ className, ...props }) {
  const { messages, input, setInput, append } = useChat({
    api: "/api/chat",
    maxSteps: 3, // Use maxSteps if needed
    // Remove streamProtocol option
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    void append({ content: input, role: "user" });
    setInput("");
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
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
      {messages.map((message, index) => {
        const content = message?.content; // Extract only the content
        return (
          <div key={index} className={cn("flex flex-col", message.role === "user" ? "items-end" : "items-start")}>
            {content && (
              <div
                data-role={message.role}
                className="max-w-[80%] rounded-2xl px-4 py-2.5 text-base 
                  data-[role=assistant]:bg-gray-50 data-[role=user]:bg-[#7AB627] 
                  data-[role=assistant]:text-black data-[role=user]:text-white"
              >
                {content}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <TooltipProvider>
      <main
        className={cn(
          "ring-none mx-auto flex h-svh max-h-svh w-full max-w-[35rem] flex-col items-stretch border-none",
          className
        )}
        {...props}
      >
        <div className="flex-1 overflow-y-auto">
          <div className="px-6 py-4 w-full max-w-[35rem] mx-auto">{messages.length ? messageList : header}</div>
        </div>
        <div className="px-6 py-4">
          <form
            onSubmit={handleSubmit}
            className="border-input bg-background focus-within:ring-ring/10 
              relative flex items-center rounded-[16px] border px-3 py-1.5 pr-8 text-sm 
              focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-0"
          >
            <AutoResizeTextarea
              onKeyDown={handleKeyDown}
              onChange={(v) => setInput(v)}
              value={input}
              placeholder="Enter a message"
              className="placeholder:text-muted-foreground flex-1 bg-transparent focus:outline-none"
            />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="sm" className="absolute bottom-1 right-1 size-6 rounded-full">
                  <ArrowUpIcon size={16} />
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={12}>Submit</TooltipContent>
            </Tooltip>
          </form>
        </div>
      </main>
    </TooltipProvider>
  );
}
