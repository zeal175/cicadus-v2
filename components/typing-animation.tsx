"use client"

import React, { useState, useEffect, useRef } from 'react';
import { cn } from "@/lib/utils";
import ReactMarkdown, { Components } from 'react-markdown';

interface TypingAnimationProps {
  text: string;
  className?: string;
  speed?: number;
  scrollRef?: React.RefObject<HTMLDivElement>;
  onComplete?: () => void;
  isGenerating?: boolean;
  messageId: string;
}

// Move markdownComponents outside the component
const markdownComponents: Partial<Components> = {
  h1: ({ children }) => (
    <h1 className="text-2xl font-semibold text-gray-100 mt-5 mb-3">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-xl font-semibold text-[#C5C5C5] mt-5 mb-2">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-lg font-semibold text-[#C5C5C5] mt-3 mb-2">{children}</h3>
  ),
  p: ({ children }) => (
    <p className="text-base text-[#C5C5C5] mb-2 leading-relaxed">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="list-none space-y-1.5 mb-3">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-none space-y-1.5 mb-3">{children}</ol>
  ),
  li: ({ children }) => (
    <li className="flex gap-3 text-[#C5C5C5]">
      <span className="text-[#7AB627]">•</span>
      <span>{children}</span>
    </li>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-[#C5C5C5]">{children}</strong>
  ),
  em: ({ children }) => (
    <em className="text-[#7AB627] not-italic">{children}</em>
  ),
  code: ({ children, className }) => {
    const isInline = !className;
    return isInline ? (
      <code className="bg-gray-800/50 rounded-md px-1.5 py-0.5 text-[#C5C5C5] font-mono text-sm">
        {children}
      </code>
    ) : (
      <code className="block bg-gray-800/50 rounded-md p-3 mb-4 text-[#C5C5C5] font-mono text-sm overflow-x-auto">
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

export function TypingAnimation({ 
  text, 
  className, 
  speed = 1,
  scrollRef,
  onComplete,
  isGenerating,
  messageId
}: TypingAnimationProps) {
  const [displayedText, setDisplayedText] = useState('');
  const [hasAnimated, setHasAnimated] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    if (messageId) {
      setHasAnimated(false);
      setDisplayedText('');
    }
  }, [messageId]);

  useEffect(() => {
    if (hasAnimated || !text) {
      return;
    }

    let timer: NodeJS.Timeout;
    let currentIndex = 0;
    const chunkSize = 5;

    const animate = () => {
      if (currentIndex < text.length) {
        const nextIndex = Math.min(currentIndex + chunkSize, text.length);
        setDisplayedText(text.slice(0, nextIndex));
        currentIndex = nextIndex;
        
        // Scroll to the bottom with extra padding
        if (containerRef.current) {
          const scrollHeight = containerRef.current.scrollHeight;
          containerRef.current.scrollTop = scrollHeight + 100; // Add extra padding
        }
      } else {
        clearInterval(timer);
        setHasAnimated(true);
        onComplete?.();
      }
    };

    timer = setInterval(animate, speed);
    return () => clearInterval(timer);
  }, [text, speed, isGenerating, onComplete, hasAnimated]);

  return (
    <div 
      ref={containerRef}
      className={cn(
        "prose prose-invert max-w-none rounded-xl overflow-y-auto",
        "prose-headings:text-[#C5C5C5]",
        "prose-p:text-[#C5C5C5]",
        "prose-li:text-[#C5C5C5]",
        "scrollbar-none",
        "max-h-[calc(100vh-200px)]",
        "pb-20", // Add bottom padding for better scroll experience
        className
      )}
    >
      <div className="px-4 py-2">
        <ReactMarkdown components={markdownComponents}>
          {hasAnimated ? text : displayedText}
        </ReactMarkdown>
      </div>
    </div>
  );
}