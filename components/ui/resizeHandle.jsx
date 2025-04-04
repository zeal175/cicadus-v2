"use client"

import { PanelResizeHandle } from "react-resizable-panels"
import { cn } from "@/lib/utils"

export default function ResizeHandle({
  className = "",
  id,
  withHandle = true,
}) {
  return (
    <PanelResizeHandle
      id={id}
      className={cn(
        "group relative flex w-1.5 items-center justify-center bg-[#1E1E1E] border-r border-l border-gray-800 transition duration-150",
        "hover:bg-gray-800 focus:outline-none data-[resize-handle-active]:bg-gray-700",
        className
      )}
    >
      {withHandle && (
        <div className="absolute top-1/2 left-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-700 group-hover:bg-gray-300 group-data-[resize-handle-active]:bg-emerald-500" />
      )}
    </PanelResizeHandle>
  )
}
