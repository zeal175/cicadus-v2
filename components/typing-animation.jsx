"use client";

import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';

export function TypingAnimation({ text, speed = 30, isGenerating, onComplete }) {
  const [displayedText, setDisplayedText] = useState('');
  const [isComplete, setIsComplete] = useState(false);
  const animationRef = useRef(null);
  const indexRef = useRef(0);

  useEffect(() => {
    // Reset if text changes
    indexRef.current = 0;
    setDisplayedText('');
    setIsComplete(false);
  }, [text]);

  useEffect(() => {
    if (!isGenerating && !isComplete) {
      setDisplayedText(text);
      setIsComplete(true);
      if (onComplete) onComplete();
      return;
    }

    if (!isGenerating || isComplete) {
      return;
    }

    const animate = () => {
      if (indexRef.current < text.length) {
        setDisplayedText(text.slice(0, indexRef.current + 1));
        indexRef.current += 1;
        animationRef.current = requestAnimationFrame(animate);
      } else {
        setIsComplete(true);
        if (onComplete) onComplete();
      }
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [text, speed, isGenerating, isComplete, onComplete]);

  return (
    <div className="prose prose-invert max-w-none">
      <ReactMarkdown>{displayedText}</ReactMarkdown>
    </div>
  );
}
