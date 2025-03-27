"use client"

import { useState, useEffect } from "react"
import { ChevronDown, ChevronRight, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export default function TreeNodeHorizontal({
  node,
  level,
  showOptimalPath,
  expandAll,
  onSelectPaper,
}) {
  const [expanded, setExpanded] = useState(expandAll)
  const hasChildren = node.children && node.children.length > 0

  useEffect(() => {
    setExpanded(expandAll)
  }, [expandAll])

  const isHighlighted = showOptimalPath && node.isOptimalPath

  return (
    <div className="my-2" style={{ marginLeft: level * 20 }}>
      <div
        className={cn(
          "flex items-start gap-3 p-4 rounded-md transition-all duration-300 cursor-pointer",
          isHighlighted
            ? "bg-[#1A1A1A] border-l-4 border-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.15)]"
            : "bg-[#141414] border-l-4 border-transparent hover:bg-[#1A1A1A]"
        )}
        onClick={() => onSelectPaper(node)}
      >
        <div className="flex items-start gap-3 w-full">
          {/* Icon Container */}
          <div
            className={cn(
              "h-8 w-8 rounded-full flex items-center justify-center transition-all duration-300 mt-0.5",
              isHighlighted ? "bg-emerald-500 text-black" : "bg-gray-800 text-gray-300"
            )}
          >
            <FileText className="h-4 w-4" />
          </div>

          {/* Title, Authors, and Citations */}
          <div className="flex flex-col flex-grow">
            <div className="flex flex-col">
              <h3
                className={cn(
                  "font-semibold text-base leading-tight",
                  isHighlighted ? "text-white" : "text-gray-200"
                )}
              >
                {node.title || "Untitled Paper"}
              </h3>
              <span className="text-sm text-gray-400 mt-1 leading-tight">
                {node.authors || "Unknown Authors"}
              </span>
            </div>

            <div className="flex justify-between items-center mt-2">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "text-xs font-medium",
                    isHighlighted ? "text-emerald-400" : "text-gray-500"
                  )}
                >
                  {node.citations || 0} citations
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-xs px-1.5 py-0 h-5",
                    isHighlighted
                      ? "bg-[#1A1A1A] text-emerald-300 border-gray-800"
                      : "bg-[#141414] text-gray-400 border-gray-800"
                  )}
                >
                  {node.year || "Unknown Year"}
                </Badge>
              </div>

              {/* Expand/Collapse Button */}
              {hasChildren && (
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "h-6 w-6 p-0 transition-colors",
                    isHighlighted
                      ? "text-emerald-400 hover:text-emerald-300 hover:bg-black/40"
                      : "text-gray-500 hover:text-gray-300 hover:bg-black/40"
                  )}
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
            </div>
          </div>
        </div>
      </div>

      {/* Child Nodes */}
      {hasChildren && (
        <div
          className={cn(
            "border-l-2 pl-3 ml-1 mt-1 overflow-hidden transition-all duration-500 ease-in-out",
            expanded ? "max-h-[5000px] opacity-100" : "max-h-0 opacity-0",
            isHighlighted ? "border-emerald-500/50" : "border-gray-800/50"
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
