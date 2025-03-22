"use client"

import { useState, useEffect } from "react"
import { ChevronDown, ChevronRight, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export default function TreeNodeHorizontal({ node, level, showOptimalPath, expandAll, onSelectPaper }) {
  const [expanded, setExpanded] = useState(expandAll)
  const hasChildren = node.children && node.children.length > 0

  useEffect(() => {
    setExpanded(expandAll)
  }, [expandAll])

  const isHighlighted = showOptimalPath && node.isOptimalPath

  return (
    <div className="ml-4 my-2">
      <div
        className={cn(
          "flex items-start gap-2 p-3 rounded-md transition-all duration-300 cursor-pointer",
          isHighlighted
            ? "bg-emerald-950/40 border-l-4 border-emerald-500 hover:bg-emerald-950/60 shadow-[0_0_10px_rgba(16,185,129,0.1)]"
            : "hover:bg-gray-800/50",
        )}
        onClick={() => onSelectPaper(node)}
      >
        {hasChildren && (
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 p-0 text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
            onClick={(e) => {
              e.stopPropagation()
              setExpanded(!expanded)
            }}
            aria-label={expanded ? "Collapse" : "Expand"}
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4 transition-transform duration-300" />
            ) : (
              <ChevronRight className="h-4 w-4 transition-transform duration-300" />
            )}
          </Button>
        )}
        {!hasChildren && <div className="w-6" />}

        <div className="flex items-center gap-3">
          <div
            className={cn(
              "h-7 w-7 rounded-full flex items-center justify-center transition-transform duration-300 hover:scale-110",
              isHighlighted ? "bg-emerald-500 text-emerald-950" : "bg-gray-600 text-gray-200",
            )}
          >
            <FileText className="h-3.5 w-3.5" />
          </div>

          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className={cn("font-medium", isHighlighted ? "text-emerald-300" : "text-gray-200")}>
                {node.title}
              </span>
              <Badge variant="outline" className="text-xs px-1.5 py-0 h-4 bg-gray-800 border-gray-700">
                {node.year}
              </Badge>
            </div>
            <span className="text-xs text-gray-400 mt-0.5">{node.authors}</span>
            <span className="text-xs text-gray-500 mt-0.5">{node.citations} citations</span>
          </div>
        </div>
      </div>

      {hasChildren && (
        <div
          className={cn(
            "border-l-2 pl-4 mt-1 overflow-hidden transition-all duration-500 ease-in-out",
            expanded ? "max-h-[5000px] opacity-100" : "max-h-0 opacity-0",
            isHighlighted ? "border-emerald-500/70" : "border-gray-700",
          )}
        >
          {node.children.map((child) => (
            <TreeNodeHorizontal
              key={child.id}
              node={child}
              level={level + 1}
              showOptimalPath={showOptimalPath}
              expandAll={expandAll}
              onSelectPaper={onSelectPaper}
            />
          ))}
        </div>
      )}
    </div>
  )
}

