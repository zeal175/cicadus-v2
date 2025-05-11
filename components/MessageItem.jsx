"use client";

import React, { memo } from "react";
import ReactMarkdown from "react-markdown";
import { Clipboard, Check, ThumbsUp, ThumbsDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypingAnimation } from "@/components/typing-animation";

const MessageItem = memo(({ 
    message, 
    markdownComponents, 
    userMarkdownComponents, 
    isCurrentTyping, 
    onCopy, 
    onFeedback, 
    copiedMessageId,
    isGenerating,
    queryType
}) => {
    if (!message) return null;

    // Enhanced thinking animation with custom message based on query type
    if (message.isThinking) {
        const loadingMessage = queryType === "research" 
            ? "Processing research papers tailored for you. This may take a few seconds..."
            : "Thinking...";
            
        return (
            <div className="flex justify-start w-full py-2">
                <div className="bg-[#1A1A1A] rounded-xl p-3.5 ml-0 max-w-[85%] text-sm shadow-sm min-h-[40px]">
                    <div className="flex flex-col space-y-2">
                        <div className="flex items-center space-x-2">
                            <div className="animate-pulse bg-lime-500 h-3 w-3 rounded-full" />
                            <div className="animate-pulse bg-lime-500 h-3 w-3 rounded-full animation-delay-200" />
                            <div className="animate-pulse bg-lime-500 h-3 w-3 rounded-full animation-delay-400" />
                        </div>
                        <div className="text-[#7AB627]/80 text-xs pl-1">{loadingMessage}</div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div 
            className={`flex ${message.role === "user" ? "justify-end" : "justify-start"} py-1.5 message`}
            data-role={message.role}
            data-message-id={message.id}
        >
            <div className={`${
  message.role === "user"
    ? "inline-block bg-gradient-to-r from-[#2D2D2D] to-[#3D3D3D] text-white rounded-2xl rounded-tr-sm px-4 py-2 max-w-[80%] break-words whitespace-pre-wrap overflow-wrap break-word scroll-mt-[30vh]"
    : "bg-[#1A1A1A] rounded-xl p-4 ml-1 max-w-[85%] break-words whitespace-pre-wrap overflow-wrap break-word"
}`}>

                {isCurrentTyping ? (
                    <div className="prose prose-invert max-w-none">
                        <TypingAnimation
                            text={message.content}
                            isLatest={true}
                            speed={30} // Faster typing for smoother appearance
                            markdownComponents={markdownComponents}
                            isLoading={isGenerating}
                            queryType={queryType}
                        />
                    </div>
                ) : (
                    <ReactMarkdown components={message.role === "user" ? userMarkdownComponents : markdownComponents}>
                        {message.content}
                    </ReactMarkdown>
                )}

                {message.role === "assistant" && (
                    <div className="flex space-x-2 mt-2 text-gray-300 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                        {/* Your copy / thumbs buttons */}
                    </div>
                )}
            </div>
        </div>
    );
});

export default MessageItem;
