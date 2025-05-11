"use client";

import React, { useRef, useEffect, useState } from "react";
import MessageItem from "@/components/MessageItem";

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
