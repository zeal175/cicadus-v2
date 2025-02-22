"use client"

import * as React from "react"
import TextareaAutosize from 'react-textarea-autosize'
import { cn } from "@/lib/utils"

export function AutoResizeTextarea({ onChange, value, ...props }) {
  const handleChange = (e) => {
    if (onChange) {
      onChange(e.target.value)
    }
  }

  return (
    <TextareaAutosize
      value={value || ''}
      onChange={handleChange}
      {...props}
    />
  )
}

