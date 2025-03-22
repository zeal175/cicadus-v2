"use client"

import { LayoutTemplate, LayoutGrid } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export default function LayoutToggle({ layoutMode, setLayoutMode }) {
  return (
    <div className="flex items-center">
      <Button
        variant="ghost"
        size="sm"
        className={cn(
          "h-8 px-2 rounded-l-md rounded-r-none border border-r-0 border-gray-700",
          layoutMode === "horizontal"
            ? "bg-gray-700 text-white"
            : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white",
        )}
        onClick={() => setLayoutMode("horizontal")}
      >
        <LayoutTemplate className="h-3.5 w-3.5 mr-1" />
        <span className="text-xs">Horizontal</span>
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className={cn(
          "h-8 px-2 rounded-r-md rounded-l-none border border-gray-700",
          layoutMode === "vertical"
            ? "bg-gray-700 text-white"
            : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white",
        )}
        onClick={() => setLayoutMode("vertical")}
      >
        <LayoutGrid className="h-3.5 w-3.5 mr-1" />
        <span className="text-xs">Vertical</span>
      </Button>
    </div>
  )
}

