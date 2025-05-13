"use client";

import React, { useRef, useEffect, useState } from "react";
import MessageItem from "@/components/MessageItem";
import ReactMarkdown from "react-markdown";

const MessageList = ({ 
  messages, 
  markdownComponents, 
  userMarkdownComponents, 
  currentTypingMessageId, 
  onCopy, 
  onFeedback, 
  copiedMessageId,
  isGenerating,
  queryType
}) => {
  const messagesEndRef = useRef(null);
  const containerRef = useRef(null);
  const [prevMessageCount, setPrevMessageCount] = useState(0);

  // Scroll handling
  useEffect(() => {
    if (!containerRef.current || !messagesEndRef.current) return;
    
    const hasNewMessages = messages.length > prevMessageCount;
    const container = document.querySelector('.chat-container');
    
    if (container) {
      const { scrollTop, scrollHeight, clientHeight } = container;
      const isNearBottom = scrollHeight - scrollTop - clientHeight < 100;

      if ((hasNewMessages || isGenerating) && isNearBottom) {
        const lastMessage = container.querySelector('.message:last-of-type');
        if (lastMessage) {
          const viewportHeight = container.clientHeight;
          const topOffset = viewportHeight * 0.3;
          const targetScroll = lastMessage.offsetTop - topOffset;
          
          container.scrollTo({
            top: targetScroll,
            behavior: 'smooth'
          });
        }
      }
    }
    
    setPrevMessageCount(messages.length);
  }, [messages, isGenerating, prevMessageCount]);

  // Add a helper function to determine if content is JSON or plain text
  const isJsonString = (str) => {
    try {
      const result = JSON.parse(str);
      return typeof result === 'object' && result !== null;
    } catch (e) {
      return false;
    }
  };

  // Modify the message display logic
  const renderMessageContent = (message) => {
    // If the message has a content property and is a string
    if (message.content && typeof message.content === 'string') {
      // Try to parse it as JSON first
      if (isJsonString(message.content)) {
        // This is JSON content, render as before with accordion UI
        // (your existing accordion UI rendering code)
        return (
          <AccordionComponent data={JSON.parse(message.content)} />
        );
      } else {
        // This is plain text/markdown from a chat message, render with markdown
        return (
          <div className="prose prose-invert max-w-none">
            <ReactMarkdown>{message.content}</ReactMarkdown>
          </div>
        );
      }
    }
    
    // Fallback for other content types
    return <div>{String(message.content)}</div>;
  };

  if (!messages || messages.length === 0) {
    return <div className="flex-1 flex items-center justify-center text-gray-500">No messages yet</div>;
  }

  return (
    <div className="w-full pt-4 h-full" ref={containerRef}>
      <div className="max-w-[800px] mx-auto space-y-2 px-4">
        {messages.map((message) => (
          <MessageItem
            key={message.id}
            message={message}
            markdownComponents={markdownComponents}
            userMarkdownComponents={userMarkdownComponents}
            isCurrentTyping={currentTypingMessageId === message.id}
            onCopy={onCopy}
            onFeedback={onFeedback}
            copiedMessageId={copiedMessageId}
            isGenerating={isGenerating && currentTypingMessageId === message.id}
            queryType={queryType}
          />
        ))}
        <div ref={messagesEndRef} id="messages-end" className="h-24" />
      </div>
    </div>
  );
};

export default MessageList;
