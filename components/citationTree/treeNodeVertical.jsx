"use client"

import { useState, useEffect } from "react"
import { ChevronDown, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export default function TreeNodeVertical({ node, showOptimalPath, expandAll, onSelectPaper }) {
  const [expanded, setExpanded] = useState(expandAll)
  const hasChildren = node.children && node.children.length > 0
  const childCount = hasChildren ? node.children.length : 0

  useEffect(() => {
    setExpanded(expandAll)
  }, [expandAll])

  const isHighlighted = showOptimalPath && node.isOptimalPath

  // Calculate the width needed for the children container
  const childrenWidth = childCount > 0 ? childCount * 280 : 280

  return (
    <div className="flex flex-col items-center mb-6">
      {/* Paper Node */}
      <div
        className={cn(
          "w-64 p-3 rounded-md transition-all duration-300 cursor-pointer",
          isHighlighted
            ? "bg-emerald-950/40 border-t-4 border-emerald-500 hover:bg-emerald-950/60 shadow-[0_0_10px_rgba(16,185,129,0.1)]"
            : "hover:bg-gray-800/50 border-t border-gray-700",
        )}
        onClick={() => onSelectPaper(node)}
      >
        <div className="flex justify-between items-start mb-2">
          <div
            className={cn(
              "h-7 w-7 rounded-full flex items-center justify-center transition-transform duration-300 hover:scale-110",
              isHighlighted ? "bg-emerald-500 text-emerald-950" : "bg-gray-600 text-gray-200",
            )}
          >
            <FileText className="h-3.5 w-3.5" />
          </div>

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
                <ChevronDown className="h-4 w-4 transform rotate-180 transition-transform duration-300" />
              )}
            </Button>
          )}
        </div>

        <div className="flex flex-col">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={cn("font-medium", isHighlighted ? "text-emerald-300" : "text-gray-200")}>
              {node.title}
            </span>
          </div>
          <div className="flex justify-between items-center mt-1">
            <span className="text-xs text-gray-400">{node.authors}</span>
            <Badge variant="outline" className="text-xs px-1.5 py-0 h-4 bg-gray-800 border-gray-700">
              {node.year}
            </Badge>
          </div>
          <div className="text-xs text-gray-500 mt-1 text-right">{node.citations} citations</div>
        </div>
      </div>

      {/* Children Container with Connection Lines */}
      {hasChildren && (
        <div
          className={cn(
            "flex flex-col items-center transition-all duration-500 ease-in-out",
            expanded ? "opacity-100" : "opacity-0 h-0 overflow-hidden",
          )}
          style={{
            maxHeight: expanded ? "5000px" : "0px",
            transition: expanded
              ? "max-height 0.5s ease-in-out, opacity 0.5s ease-in-out"
              : "max-height 0.5s ease-in-out, opacity 0.3s ease-in-out",
          }}
        >
          {/* Vertical line from parent */}
          <div className={cn("w-0.5 h-8", isHighlighted ? "bg-emerald-500" : "bg-gray-700")} />

          {/* Connection structure for multiple children */}
          {childCount > 1 && (
            <div className="relative w-full" style={{ width: `${childrenWidth}px` }}>
              {/* Horizontal line connecting all children */}
              <div
                className={cn(
                  "absolute h-0.5 top-0 left-0 right-0 w-full",
                  isHighlighted ? "bg-emerald-500" : "bg-gray-700",
                )}
              />

              {/* Vertical lines to each child */}
              <div className="flex justify-between h-8 relative">
                {node.children.map((child, index) => {
                  const childIsHighlighted = showOptimalPath && child.isOptimalPath
                  return (
                    <div
                      key={`vline-${child.id}`}
                      className={cn("w-0.5 h-8 absolute", childIsHighlighted ? "bg-emerald-500" : "bg-gray-700")}
                      style={{
                        left: `${index * 280 + 140}px`,
                      }}
                    />
                  )
                })}
              </div>
            </div>
          )}

          {/* Single vertical line for single child */}
          {childCount === 1 && (
            <div
              className={cn(
                "w-0.5 h-8",
                showOptimalPath && node.children[0].isOptimalPath ? "bg-emerald-500" : "bg-gray-700",
              )}
            />
          )}

          {/* Children nodes */}
          <div className="flex justify-center gap-6" style={{ width: `${childrenWidth}px` }}>
            {node.children.map((child) => (
              <TreeNodeVertical
                key={child.id}
                node={child}
                showOptimalPath={showOptimalPath}
                expandAll={expandAll}
                onSelectPaper={onSelectPaper}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

