import React, { useEffect, useRef } from 'react'

export function CircularProgress({ size = 'default', className = '' }) {
  const sizeClasses = {
    'default': 'h-8 w-8',
    'sm': 'h-5 w-5',
    'lg': 'h-10 w-10'
  }
  
  const sizeClass = sizeClasses[size] || sizeClasses.default
  const rotationRef = useRef(0)
  const animationRef = useRef(null)
  const elementRef = useRef(null)

  useEffect(() => {
    const element = elementRef.current
    if (!element) return

    let startTime = null
    let isPaused = false
    let pauseStartTime = null
    let totalPauseTime = 0

    const animate = (timestamp) => {
      if (!startTime) startTime = timestamp
      
      if (isPaused) {
        if (!pauseStartTime) pauseStartTime = timestamp
        animationRef.current = requestAnimationFrame(animate)
        return
      }

      // Resume from pause
      if (pauseStartTime) {
        totalPauseTime += timestamp - pauseStartTime
        pauseStartTime = null
      }

      const elapsed = timestamp - startTime - totalPauseTime
      const rotation = (elapsed * 0.1) % 360 // 0.1 degrees per millisecond for smooth rotation
      
      element.style.transform = `rotate(${rotation}deg)`
      animationRef.current = requestAnimationFrame(animate)
    }

    // Handle page visibility changes to prevent animation pausing
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Tab became hidden - pause animation timing but keep it running
        isPaused = true
      } else {
        // Tab became visible - resume animation
        isPaused = false
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    animationRef.current = requestAnimationFrame(animate)

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current)
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  return (
    <div 
      ref={elementRef}
      className={`inline-block rounded-full border-4 border-solid border-current border-t-transparent ${sizeClass} ${className}`} 
      role="status" 
      aria-label="loading"
      style={{ transform: 'rotate(0deg)' }}
    >
      <span className="sr-only">Loading...</span>
    </div>
  )
}
