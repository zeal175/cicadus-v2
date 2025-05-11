"use client"

import React, { useRef, useEffect } from "react"

export const AutoResizeTextarea = React.forwardRef(({ value, onChange, className, rows = 1, ...props }, ref) => {
  const textareaRef = useRef(null)
  const combinedRef = (node) => {
    textareaRef.current = node
    if (typeof ref === "function") {
      ref(node)
    } else if (ref) {
      ref.current = node
    }
  }

  // Auto-resize logic
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return

    // Reset height to auto to get the correct scrollHeight
    textarea.style.height = "auto"

    // Calculate new height (with a small buffer to prevent scrollbar flicker)
    const newHeight = Math.min(textarea.scrollHeight + 2, Number.parseInt(getComputedStyle(textarea).maxHeight))

    // Apply new height with smooth transition
    textarea.style.height = `${newHeight}px`
  }, [value])

  return (
    <textarea
      ref={combinedRef}
      value={value}
      onChange={onChange}
      rows={rows}
      className={`transition-height duration-200 ${className}`}
      {...props}
    />
  )
})

AutoResizeTextarea.displayName = "AutoResizeTextarea"
