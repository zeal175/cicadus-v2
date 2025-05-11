import React, { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";

export const TypingAnimation = ({
  text = "",
  speed = 30, // ms per character (faster for smoother appearance)
  isLatest = false,
  markdownComponents = {},
  onComplete,
  isLoading = false,
  loadingMessage = null,
  queryType = null,
}) => {
  const [displayedText, setDisplayedText] = useState("");
  const [isComplete, setIsComplete] = useState(false);
  const animationRef = useRef(null);

  // Generate appropriate loading message based on query type
  const getLoadingMessage = () => {
    if (loadingMessage) return loadingMessage;
    
    if (queryType === "research") {
      return "Processing research papers tailored for you. This may take a few seconds...";
    } 
  };

  useEffect(() => {
    // If we're in loading state, show the loading message
    if (isLoading) {
      setDisplayedText(getLoadingMessage());
      setIsComplete(false);
      return;
    }

    // If not the latest message or no text, just display it
    if (!isLatest || !text) {
      setDisplayedText(text);
      setIsComplete(true);
      onComplete?.();
      return;
    }

    // Reset state for typing animation
    setDisplayedText("");
    setIsComplete(false);
    
    let index = 0;
    const characters = text.split("");
    
    // Clear any existing animation
    if (animationRef.current) {
      clearTimeout(animationRef.current);
    }

    function typeNextCharacter() {
      if (index < characters.length) {
        setDisplayedText(prev => prev + characters[index]);
        index++;
        
        // Vary the speed slightly for more natural typing
        const variableSpeed = speed * (0.8 + Math.random() * 0.4);
        
        // Only scroll occasionally to avoid disrupting the smart scroll anchoring
        if (index % 15 === 0) {
          requestAnimationFrame(() => {
            const lastMessage = document.querySelector('.message:last-of-type');
            if (lastMessage) {
              const viewportHeight = window.innerHeight;
              const topOffset = viewportHeight * 0.3;
              const targetScroll = lastMessage.offsetTop - topOffset;
              
              window.scrollTo({
                top: targetScroll,
                behavior: 'smooth'
              });
            }
          });
        }
        
        // Store the timeout ID for cleanup
        animationRef.current = setTimeout(typeNextCharacter, variableSpeed);
      } else {
        setIsComplete(true);
        onComplete?.();
      }
    }

    // Start typing with a small initial delay
    animationRef.current = setTimeout(typeNextCharacter, 100);

    return () => {
      // Clean up the animation if component unmounts
      if (animationRef.current) {
        clearTimeout(animationRef.current);
      }
    };
  }, [text, isLatest, speed, onComplete, isLoading, loadingMessage, queryType]);

  // Add a blinking cursor at the end if still typing
  const cursor = !isComplete ? <span className="typing-cursor">|</span> : null;

  return (
    <>
      <ReactMarkdown components={markdownComponents}>
        {displayedText}
      </ReactMarkdown>
      {cursor}
    </>
  );
};
