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
  progress = undefined,
}) => {
  const [displayedText, setDisplayedText] = useState("");
  const [isComplete, setIsComplete] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const animationRef = useRef(null);
  const pauseStartTimeRef = useRef(null);
  const totalPauseTimeRef = useRef(0);
  
  // Removed complex animation state - using direct progress values

  // Generate appropriate loading message based on query type
  const getLoadingMessage = () => {
    if (loadingMessage) return loadingMessage;
    
    if (queryType === "research") {
      return "Processing research papers tailored for you. This may take a few seconds...";
    } 
  };

  // Calculate estimated time remaining for research with countdown
  const [timeRemaining, setTimeRemaining] = useState(null);
  const [startTime, setStartTime] = useState(null);
  
  useEffect(() => {
    if (isLoading && queryType === "research" && !startTime) {
      const baseTime = 240; // 4 minutes base
      const randomVariation = Math.floor(Math.random() * 60); // 0-60 seconds variation
      const totalSeconds = baseTime + randomVariation;
      setStartTime(Date.now());
      setTimeRemaining(totalSeconds);
    }
  }, [isLoading, queryType, startTime]);

  // Countdown timer effect
  useEffect(() => {
    if (timeRemaining && timeRemaining > 0) {
      const timer = setTimeout(() => {
        setTimeRemaining(prev => Math.max(0, prev - 1));
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [timeRemaining]);

  const getEstimatedTimeRemaining = () => {
    if (queryType !== "research") return null;
    
    // Use progress-based calculation if available, otherwise use countdown
    if (progress !== undefined && progress !== null) {
      const baseTimeMinutes = 4;
      const progressRatio = progress / 100;
      
      // More accurate time calculation based on progress
      let estimatedMinutes;
      
      if (progress === 0) {
        estimatedMinutes = baseTimeMinutes;
      } else if (progress < 20) {
        // Early stage - more time remaining
        const remainingRatio = 1 - progressRatio;
        estimatedMinutes = Math.max(2, Math.ceil(baseTimeMinutes * remainingRatio * 1.2));
      } else if (progress < 60) {
        // Middle stage - linear calculation
        const remainingRatio = 1 - progressRatio;
        estimatedMinutes = Math.max(1, Math.ceil(baseTimeMinutes * remainingRatio));
      } else if (progress < 90) {
        // Late stage - less time remaining
        const remainingRatio = 1 - progressRatio;
        estimatedMinutes = Math.max(1, Math.ceil(baseTimeMinutes * remainingRatio * 0.8));
      } else {
        // Very late stage - almost done
        estimatedMinutes = 1;
      }
      
      // Format time display
      if (estimatedMinutes >= 60) {
        const hours = Math.floor(estimatedMinutes / 60);
        const minutes = estimatedMinutes % 60;
        if (minutes === 0) {
          return `About ${hours} hour${hours > 1 ? 's' : ''} remaining`;
        } else {
          return `About ${hours}h ${minutes}m remaining`;
        }
      } else if (estimatedMinutes > 1) {
        return `About ${estimatedMinutes} minutes remaining`;
      } else {
        return `Less than 1 minute remaining`;
      }
    }
    
    // Fallback to countdown timer
    if (!timeRemaining) return null;
    
    const minutes = Math.floor(timeRemaining / 60);
    const seconds = timeRemaining % 60;
    
    if (minutes > 0) {
      return `About ${minutes} minute${minutes > 1 ? 's' : ''} remaining`;
    } else {
      return `About ${seconds} second${seconds > 1 ? 's' : ''} remaining`;
    }
  };

  // Removed simulation functions

  // Removed animation function - using direct progress values

  // Handle Page Visibility API to pause/resume animation when tab switches
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Tab became hidden - pause animation
        if (animationRef.current && !isPaused) {
          setIsPaused(true);
          pauseStartTimeRef.current = Date.now();
          clearTimeout(animationRef.current);
        }
      } else {
        // Tab became visible - resume animation
        if (isPaused && !isComplete && isLatest && text) {
          setIsPaused(false);
          if (pauseStartTimeRef.current) {
            totalPauseTimeRef.current += Date.now() - pauseStartTimeRef.current;
            pauseStartTimeRef.current = null;
          }
          // Resume typing animation
          resumeTypingAnimation();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isPaused, isComplete, isLatest, text]);

  const resumeTypingAnimation = () => {
    if (!text || isComplete) return;
    
    const characters = text.split("");
    const currentIndex = displayedText.length;
    
    if (currentIndex >= characters.length) {
      setIsComplete(true);
      onComplete?.();
      return;
    }

    function typeNextCharacter() {
      if (isPaused) return; // Don't continue if paused
      
      const currentIndex = displayedText.length;
      if (currentIndex < characters.length) {
        setDisplayedText(prev => prev + characters[currentIndex]);
        
        // Vary the speed slightly for more natural typing
        const variableSpeed = speed * (0.8 + Math.random() * 0.4);
        
        // Only scroll very occasionally and only if user isn't manually scrolling
        if (currentIndex % 30 === 0) {
          requestAnimationFrame(() => {
            // Check if user is currently scrolling
            const container = document.querySelector('.chat-container');
            if (!container) return;
            
            const { scrollTop, scrollHeight, clientHeight } = container;
            const isNearBottom = scrollHeight - scrollTop - clientHeight < 150;
            
            // Only auto-scroll if user is near bottom (indicating they want to follow along)
            if (isNearBottom) {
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
    setIsPaused(false);
    totalPauseTimeRef.current = 0;
    pauseStartTimeRef.current = null;
    
    // Clear any existing animation
    if (animationRef.current) {
      clearTimeout(animationRef.current);
    }

    // Start typing with a small initial delay
    animationRef.current = setTimeout(() => {
      resumeTypingAnimation();
    }, 100);

    return () => {
      // Clean up the animation if component unmounts
      if (animationRef.current) {
        clearTimeout(animationRef.current);
      }
    };
  }, [text, isLatest, speed, onComplete, isLoading, loadingMessage, queryType]);

  // Removed simulation event listeners

  // Removed animation effects - using direct progress values

  // Removed simulation cleanup

  // Add a blinking cursor at the end if still typing or paused
  const cursor = !isComplete ? (
    <span className={`typing-cursor ${isPaused ? 'opacity-50' : ''}`}>
      {isPaused ? '⏸' : '|'}
    </span>
  ) : null;

  // Render Perplexity-style UI for research loading with glassy effect
  if (isLoading && queryType === "research") {
    // Direct progress calculation from citation_jobs.progress
    const progressPercentage = progress !== undefined && progress !== null ? Math.max(0, Math.min(100, progress)) : 0;
    
    // Get the current phase message
    const currentPhaseMessage = getEstimatedTimeRemaining() || 'This may take a few minutes';
    
    // Debug logging to see what progress value we're getting
    console.log(`🎯 TypingAnimation progress: raw: ${progress}%, final: ${progressPercentage}%`);
    
    return (
      <div className="w-full max-w-2xl mx-auto">
        {/* Sleek morphing container */}
        <div
          className="bg-[#0a0a0a]/90 backdrop-blur-md border border-[#E3FFA3]/60 rounded-2xl py-4 px-6 transition-all duration-700 ease-out transform hover:border-[#E3FFA3]/80"
          style={{ 
            boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 1px 3px rgba(0, 0, 0, 0.3), inset 0 0 20px rgba(92, 142, 45, 0.3)" 
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-br from-[#1a1a1a]/20 to-[#0a0a0a]/40 rounded-2xl pointer-events-none" />
          
          {/* Sleek generating UI content */}
          <div className="text-left space-y-2.5 relative z-10">
            {/* Sleek title */}
            <div className="flex items-center justify-between">
              <h3 className="text-base font-medium text-white/95 transition-all duration-500 ease-out">
                Researching
              </h3>
              <div className="text-xs text-[#E3FFA3]/70 font-mono">
                {progressPercentage}%
              </div>
            </div>
            
            {/* Sleek progress bar */}
            <div className="w-full bg-[#1a1a1a]/60 rounded-full h-1.5 transition-all duration-500 ease-out overflow-hidden">
              <div
                className="bg-gradient-to-r from-[#C3FF38] via-[#67FFAA] to-[#4ade80] h-1.5 rounded-full transition-all duration-300 ease-out relative"
                style={{
                  width: `${Math.max(0, Math.min(100, progressPercentage))}%`,
                  minWidth: '0px',
                  maxWidth: '100%'
                }}
              >
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-pulse" />
              </div>
            </div>
            
            {/* Sleek description */}
            <p className="text-xs text-white/50 transition-all duration-500 ease-out font-light">
              {currentPhaseMessage}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <ReactMarkdown components={markdownComponents}>
        {displayedText}
      </ReactMarkdown>
      {cursor}
    </>
  );
};
