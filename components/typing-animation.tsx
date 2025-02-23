"use client"

import React, { useState, useEffect } from 'react';
import { cn } from "@/lib/utils";
import ReactMarkdown from 'react-markdown';

interface TypingAnimationProps {
  text: string;
  className?: string;
  speed?: number;
  scrollRef?: React.RefObject<HTMLDivElement>;
  onComplete?: () => void;
  isGenerating?: boolean;
  onStopGeneration?: () => void;
}

export function TypingAnimation({ 
  text, 
  className, 
  speed = 30,
  scrollRef,
  onComplete,
  isGenerating,
  onStopGeneration 
}: TypingAnimationProps) {
  const [displayedText, setDisplayedText] = useState('');
  
  useEffect(() => {
    if (isGenerating) {
      setDisplayedText('');
    }
  }, [text, isGenerating]);

  useEffect(() => {
    if (!isGenerating) {
      setDisplayedText(text);
      if (onComplete) onComplete();
      return;
    }

    const words = text.split(/(\s+|\*\*|\*|`|#|\n)/g).filter(Boolean);
    let currentIndex = 0;

    const animateText = () => {
      if (currentIndex < words.length) {
        setDisplayedText(prev => prev + words[currentIndex]);
        currentIndex++;

        if (scrollRef?.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }

        setTimeout(animateText, speed);
      } else if (onComplete) {
        onComplete();
      }
    };

    const timeoutId = setTimeout(animateText, speed);

    return () => clearTimeout(timeoutId);
  }, [text, speed, scrollRef, isGenerating, onComplete]);

  return (
    <div className={cn("whitespace-pre-wrap", className)}>
      <ReactMarkdown
        components={{
          p: ({ children }) => <p className="mb-4 last:mb-0">{children}</p>,
          ul: ({ children }) => <ul className="list-disc ml-4 mb-4">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal ml-4 mb-4">{children}</ol>,
          li: ({ children }) => <li className="mb-2">{children}</li>,
          h1: ({ children }) => <h1 className="text-2xl font-bold mb-4">{children}</h1>,
          h2: ({ children }) => <h2 className="text-xl font-bold mb-3">{children}</h2>,
          h3: ({ children }) => <h3 className="text-lg font-bold mb-2">{children}</h3>,
          strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
          em: ({ children }) => <em className="italic">{children}</em>,
          code: ({ children, className }) => {
            const isInline = !className;
            return isInline ? (
              <code className="bg-gray-800 rounded px-1">{children}</code>
            ) : (
              <code className="block bg-gray-800 rounded p-2 mb-4 overflow-x-auto">
                {children}
              </code>
            );
          },
          sup: ({ children }) => <sup className="text-xs">{children}</sup>,
          pre: ({ children }) => <pre className="bg-gray-800 rounded p-4 mb-4 overflow-x-auto">{children}</pre>,
        }}
      >
        {displayedText}
      </ReactMarkdown>
    </div>
  );
} 