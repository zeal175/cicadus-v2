import React, { useRef, useEffect } from 'react';

export const PulsingDot = ({ 
  className = "w-2 h-2", 
  color = "bg-blue-500",
  title = null 
}) => {
  const dotRef = useRef(null);
  const animationRef = useRef(null);

  useEffect(() => {
    const dot = dotRef.current;
    if (!dot) return;

    let startTime = null;
    let isPaused = false;
    let pauseStartTime = null;
    let totalPauseTime = 0;

    const animate = (timestamp) => {
      if (!startTime) startTime = timestamp;
      
      if (isPaused) {
        if (!pauseStartTime) pauseStartTime = timestamp;
        animationRef.current = requestAnimationFrame(animate);
        return;
      }

      // Resume from pause
      if (pauseStartTime) {
        totalPauseTime += timestamp - pauseStartTime;
        pauseStartTime = null;
      }

      const elapsed = timestamp - startTime - totalPauseTime;
      // Create a smooth pulsing effect (0.5 to 1.0 opacity)
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 0.003); // 0.003 for smooth pulsing
      
      dot.style.opacity = pulse.toString();
      animationRef.current = requestAnimationFrame(animate);
    }

    // Handle page visibility changes
    const handleVisibilityChange = () => {
      if (document.hidden) {
        isPaused = true;
      } else {
        isPaused = false;
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  }, []);

  return (
    <div 
      ref={dotRef}
      className={`${className} ${color} rounded-full`}
      style={{ opacity: 0.5 }}
      title={title}
    />
  );
};
