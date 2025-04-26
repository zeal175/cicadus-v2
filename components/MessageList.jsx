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
  const [shouldScrollToBottom, setShouldScrollToBottom] = useState(true);
  const [lastUserMessageId, setLastUserMessageId] = useState(null);
  const [shouldScrollToUserMessage, setShouldScrollToUserMessage] = useState(false);

  // Find and track the last user message
  useEffect(() => {
    if (!messages || messages.length === 0) return;
    
    // Find the last user message
    const userMessages = messages.filter(msg => msg.role === 'user');
    if (userMessages.length > 0) {
      const lastMsg = userMessages[userMessages.length - 1];
      
      // Only update if it's a new message
      if (lastMsg.id !== lastUserMessageId) {
        setLastUserMessageId(lastMsg.id);
        
        // If this is a new user message (just added), we should scroll to it
        if (messages[messages.length - 1]?.role === 'user') {
          setShouldScrollToUserMessage(true);
        }
      }
    }
  }, [messages, lastUserMessageId]);

  // Handle scrolling behavior
  useEffect(() => {
    if (!containerRef.current) return;
    
    const container = containerRef.current;
    
    // Check if user was already at the bottom before new messages
    const isAtBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 100;
    
    // If new messages were added and user was at bottom, or if it's a new user message, or if assistant is typing
    const hasNewMessages = messages.length > prevMessageCount;
    const hasNewUserMessage = hasNewMessages && messages[messages.length - 1]?.role === 'user';
    const isAssistantTyping = messages.some(msg => msg.isThinking) || Boolean(currentTypingMessageId);
    
    // Set scroll flag based on conditions
    setShouldScrollToBottom(isAtBottom || isAssistantTyping || isGenerating);
    setPrevMessageCount(messages.length);
  }, [messages, prevMessageCount, isGenerating]);

  // Handle typing state separately
  useEffect(() => {
    if (currentTypingMessageId || isGenerating) {
      setShouldScrollToBottom(true);
    }
  }, [currentTypingMessageId, isGenerating]);

  // Smart scroll anchoring - scroll to last user message
  useEffect(() => {
    if (shouldScrollToUserMessage && lastUserMessageId) {
      // Find the DOM element for the last user message
      requestAnimationFrame(() => {
        const userMessageElement = document.querySelector(`[data-role="user"][data-message-id="${lastUserMessageId}"]`);
        
        if (userMessageElement) {
          // Scroll the user message to the top third of the viewport
          userMessageElement.scrollIntoView({ 
            behavior: "smooth", 
            block: "start" 
          });
          
          // Reset the flag
          setShouldScrollToUserMessage(false);
        }
      });
    }
  }, [shouldScrollToUserMessage, lastUserMessageId]);

  // Apply scrolling when needed - more aggressive scrolling during generation
  useEffect(() => {
    if (shouldScrollToBottom && messagesEndRef.current && !shouldScrollToUserMessage) {
      // Use requestAnimationFrame for smoother scrolling
      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ 
          behavior: isGenerating ? 'auto' : 'smooth' 
        });
      });
    }
  }, [messages, shouldScrollToBottom, isGenerating, shouldScrollToUserMessage]);

  // Additional effect to ensure continuous scrolling during generation
  useEffect(() => {
    let scrollInterval;
    
    if (isGenerating && shouldScrollToBottom && !shouldScrollToUserMessage) {
      scrollInterval = setInterval(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }, 500); // Check and scroll every 500ms during generation
    }
    
    return () => {
      if (scrollInterval) clearInterval(scrollInterval);
    };
  }, [isGenerating, shouldScrollToBottom, shouldScrollToUserMessage]);

  if (!messages || messages.length === 0) {
    return <div className="flex-1 flex items-center justify-center text-gray-500">No messages yet</div>;
  }

  return (
    <div className="w-full pt-4 h-full chat-container" ref={containerRef}>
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
        <div ref={messagesEndRef} id="messages-end" className="h-4" /> {/* Add height to ensure proper scrolling */}
      </div>
    </div>
  );
};

export default MessageList;
