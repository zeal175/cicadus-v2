"use client";

import React, { useRef, useEffect, useState } from "react";
import MessageItem from "@/components/MessageItem";
import ReactMarkdown from "react-markdown";

// Removed simulation component

const MessageList = ({ 
  messages, 
  markdownComponents, 
  userMarkdownComponents, 
  currentTypingMessageId, 
  onCopy, 
  onFeedback, 
  copiedMessageId,
  isGenerating,
  queryType,
  isZenMode = false,
  onRetry,
  onCancel
}) => {
  // Removed simulation mode state
  const messagesEndRef = useRef(null);
  const containerRef = useRef(null);
  const [prevMessageCount, setPrevMessageCount] = useState(0);
  const [newMessageIds, setNewMessageIds] = useState(new Set());
  const [hasInitialized, setHasInitialized] = useState(false);
  const [userIsScrolling, setUserIsScrolling] = useState(false);
  const scrollTimeoutRef = useRef(null);

  // Initialize with current messages on first load (don't animate these)
  useEffect(() => {
    if (!hasInitialized && messages.length > 0) {
      setPrevMessageCount(messages.length);
      setHasInitialized(true);
      console.log('Initialized with', messages.length, 'existing messages - no animation for these');
    }
  }, [messages.length, hasInitialized]);

  // Track new messages (only after initialization)
  useEffect(() => {
    if (!hasInitialized) return; // Don't track until after initialization
    
    if (messages.length > prevMessageCount) {
      // New messages have been added after initialization
      const newIds = new Set();
      for (let i = prevMessageCount; i < messages.length; i++) {
        if (messages[i] && messages[i].role === 'assistant') {
          console.log('Marking as new response:', messages[i].id, messages[i].content?.slice(0, 50));
          newIds.add(messages[i].id);
        }
      }
      setNewMessageIds(prev => new Set([...prev, ...newIds]));
    }
    setPrevMessageCount(messages.length);
  }, [messages.length, prevMessageCount, hasInitialized]);

  // Detect user scrolling
  useEffect(() => {
    const container = document.querySelector('.chat-container');
    if (!container) return;

    const handleScroll = () => {
      setUserIsScrolling(true);
      
      // Clear existing timeout
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      
      // Reset user scrolling flag after 2 seconds of no scrolling
      scrollTimeoutRef.current = setTimeout(() => {
        setUserIsScrolling(false);
      }, 2000);
    };

    container.addEventListener('scroll', handleScroll);
    
    return () => {
      container.removeEventListener('scroll', handleScroll);
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
    };
  }, []);

  // Windows wheel/trackpad compatibility: force wheel deltas onto chat container.
  // Some nested generated content can capture wheel input, so we handle at capture phase.
  useEffect(() => {
    const container = document.querySelector('.chat-container');
    if (!container) return;

    const handleWheel = (event) => {
      if (container.scrollHeight <= container.clientHeight + 1) return;

      // Normalize wheel deltas across devices/browsers:
      // deltaMode 0 = pixels, 1 = lines, 2 = pages.
      let deltaY = event.deltaY;
      if (event.deltaMode === 1) deltaY *= 16;
      if (event.deltaMode === 2) deltaY *= container.clientHeight;

      if (Math.abs(deltaY) < 0.01) return;
      if (container.scrollHeight <= container.clientHeight + 1) return;

      const prevTop = container.scrollTop;
      container.scrollTop += deltaY;

      if (container.scrollTop !== prevTop) {
        event.preventDefault();
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    container.addEventListener('mousewheel', handleWheel, { passive: false, capture: true });
    return () => {
      container.removeEventListener('wheel', handleWheel, { capture: true });
      container.removeEventListener('mousewheel', handleWheel, { capture: true });
    };
  }, []);

  // Scroll handling - only auto-scroll if user isn't manually scrolling
  useEffect(() => {
    if (!containerRef.current || !messagesEndRef.current) return;
    
    const hasNewMessages = messages.length > prevMessageCount;
    const container = document.querySelector('.chat-container');
    
    if (container && !userIsScrolling) {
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
  }, [messages, isGenerating, prevMessageCount, userIsScrolling]);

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
    return <div className="flex-1 flex items-center justify-center text-white">No messages yet</div>;
  }

  return (
    <div className={`w-full pt-6 h-full transition-all duration-500 ${isZenMode ? 'bg-gradient-to-b from-transparent via-transparent to-transparent' : ''}`} ref={containerRef}>
      <div className={`max-w-[800px] mx-auto space-y-3 px-6 relative transition-all duration-500 ${isZenMode ? 'space-y-4' : ''}`}>
        {/* Removed simulation controls */}

        {messages.map((message, index) => {
          const isNew = newMessageIds.has(message.id);
          const messageIsZenMode = message.mode === 'zen';
          const researchQuery = message.isThinking && index > 0 && messages[index - 1]?.role === 'user'
            ? (messages[index - 1].content || '').trim().slice(0, 500)
            : undefined;
          return (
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
              isNewResponse={isNew}
              isZenMode={messageIsZenMode}
              onRetry={onRetry}
              onCancel={onCancel}
              researchQuery={researchQuery}
            />
          );
        })}
        <div ref={messagesEndRef} id="messages-end" className="h-24" />
      </div>
    </div>
  );
};

export default MessageList;
