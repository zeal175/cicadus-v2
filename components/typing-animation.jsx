"use client";

import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';

export function TypingAnimation({ text, speed = 30, scrollRef, isGenerating, onComplete }) {
  const [displayedText, setDisplayedText] = useState('');
  const [isComplete, setIsComplete] = useState(false);
  const [userScrolled, setUserScrolled] = useState(false);
  const animationRef = useRef(null);
  const textRef = useRef(text);
  const indexRef = useRef(0);
  const lastScrollRef = useRef(Date.now());
  const SCROLL_THROTTLE = 100; // Throttle scroll to every 100ms

  useEffect(() => {
    // Only reset if the text content actually changes
    if (text !== textRef.current) {
      textRef.current = text;
      indexRef.current = 0;
      setDisplayedText('');
      setIsComplete(false);
      setUserScrolled(false);
    }
  }, [text]);

  useEffect(() => {
    if (!scrollRef?.current) return;

    const handleScroll = () => {
      if (!userScrolled) {
        const isManualScroll = scrollRef.current.scrollTop + scrollRef.current.clientHeight < scrollRef.current.scrollHeight;
        if (isManualScroll) {
          setUserScrolled(true);
        }
      }
    };

    scrollRef.current.addEventListener('scroll', handleScroll);
    return () => scrollRef.current?.removeEventListener('scroll', handleScroll);
  }, [scrollRef]);

  const scrollToNewMessage = () => {
    if (userScrolled || !scrollRef?.current) return;

    const now = Date.now();
    if (now - lastScrollRef.current >= SCROLL_THROTTLE) {
      // Get the last message element
      const messages = scrollRef.current.querySelectorAll('[data-message]');
      const lastMessage = messages[messages.length - 1];
      
      if (lastMessage) {
        // If animation is complete and this is the last message, scroll to show just enough space
        if (isComplete && messages.length > 0 && lastMessage === messages[messages.length - 1]) {
          const messageBottom = lastMessage.offsetTop + lastMessage.offsetHeight;
          scrollRef.current.scrollTo({
            top: messageBottom + 100, // Add just 100px padding at the bottom
            behavior: 'smooth'
          });
        } else {
          // During typing, position message higher up
          const containerHeight = scrollRef.current.clientHeight;
          const messageTop = lastMessage.offsetTop - containerHeight * 0.4;
          
          scrollRef.current.scrollTo({
            top: messageTop,
            behavior: 'smooth'
          });
        }
      }
      lastScrollRef.current = now;
    }
  };

  useEffect(() => {
    if (!isGenerating && !isComplete) {
      // Animation is done
      setDisplayedText(text);
      setIsComplete(true);
      if (onComplete) onComplete();
      // Final scroll
      scrollToNewMessage();
      return;
    }

    if (!isGenerating || isComplete) {
      return;
    }

    const animate = () => {
      if (indexRef.current < text.length) {
        setDisplayedText(text.slice(0, indexRef.current + 1));
        indexRef.current += 1;

        // Throttled scroll
        scrollToNewMessage();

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
  }, [text, speed, scrollRef, isGenerating, isComplete, onComplete]);

  return (
    <div className="prose prose-invert max-w-none">
      <ReactMarkdown>{displayedText}</ReactMarkdown>
    </div>
  );
} 