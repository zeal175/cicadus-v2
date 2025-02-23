"use client"

import { useEffect, useRef } from "react"
import TextareaAutosize from 'react-textarea-autosize'
import { cn } from "@/lib/utils"

export function AutoResizeTextarea({ value, onChange, onKeyDown, ...props }) {
  const textareaRef = useRef(null)

  useEffect(() => {
    if (textareaRef.current) {
      // Ensure the textarea resizes when value changes
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px'
    }
  }, [value])

  return (
    <TextareaAutosize
      ref={textareaRef}
      value={value || ''}
      onChange={onChange}
      onKeyDown={onKeyDown}
      minRows={1}
      maxRows={4}
      {...props}
    />
  )
}

