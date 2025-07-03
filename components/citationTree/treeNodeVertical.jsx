"use client"

import { useState, useEffect } from "react"
import { ChevronDown, ChevronRight, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export default function TreeNodeVertical({
  node,
  showOptimalPath,
  expandAll,
  onSelectPaper,
  isRoot = true,
  isLastChild = true,
}) {
  const [expanded, setExpanded] = useState(expandAll)
  const hasChildren = node.children && node.children.length > 0

  useEffect(() => {
    setExpanded(expandAll)
  }, [expandAll])

  const isHighlighted = showOptimalPath && node.isOptimalPath

  const getRelationshipColor = (type) => {
    if (!type || typeof type !== 'string') return "bg-gray-800/60 text-gray-300 border-gray-700";
    
    const colors = {
      background: "bg-blue-900/60 text-blue-300 border-blue-800",
      methodology: "bg-purple-900/60 text-purple-300 border-purple-800",
      comparison: "bg-amber-900/60 text-amber-300 border-amber-800",
      builds_upon: "bg-emerald-900/60 text-emerald-300 border-emerald-800",
      critique: "bg-red-900/60 text-red-300 border-red-800",
      application: "bg-green-900/60 text-green-300 border-green-800",
      unknown: "bg-gray-800/60 text-gray-300 border-gray-700"
    };

    return colors[type.toLowerCase()] || colors.unknown;
  };

  return (
    <div className="relative">
      {/* Vertical connector line from parent */}
      {!isRoot && (
        <div
          className={cn(
            "absolute w-[2px] h-8 -top-8 left-6",
            isHighlighted 
              ? "bg-gradient-to-b from-emerald-500/30 to-emerald-500/70"
              : "bg-gradient-to-b from-gray-800/30 to-gray-800/70"
          )}
        />
      )}

      {/* Horizontal connector line to node */}
      {!isRoot && (
        <div
          className={cn(
            "absolute w-6 h-[2px] top-6 left-0",
            isHighlighted 
              ? "bg-gradient-to-r from-emerald-500/30 to-emerald-500/70"
              : "bg-gradient-to-r from-gray-800/30 to-gray-800/70"
          )}
        />
      )}

      {/* Vertical line down to last child */}
      {!isLastChild && (
        <div
          className={cn(
            "absolute w-[2px] top-14 bottom-0 left-6",
            isHighlighted 
              ? "bg-gradient-to-b from-emerald-500/70 to-emerald-500/30"
              : "bg-gradient-to-b from-gray-800/70 to-gray-800/30"
          )}
        />
      )}

      {/* Node Content */}
      <div className="relative ml-6">
        <div
          className={cn(
            "flex items-start gap-3 p-4 rounded-md transition-all duration-300 cursor-pointer max-w-[600px] backdrop-blur-sm",
            isHighlighted
              ? "bg-[#121213]/90 border-l-4 border-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.15)]"
              : "bg-[#141414]/90 border-l-4 border-transparent hover:bg-[#121213]/90"
          )}
          onClick={() => onSelectPaper(node)}
        >
          <div className="flex items-start gap-3 w-full min-w-0">
            {/* Icon Container */}
            <div
              className={cn(
                "h-8 w-8 flex-shrink-0 rounded-full flex items-center justify-center transition-all duration-300 mt-0.5",
                isHighlighted ? "bg-emerald-500 text-black" : "bg-gray-800 text-gray-300"
              )}
            >
              <FileText className="h-4 w-4" />
            </div>

            {/* Title, Authors, and Citations */}
            <div className="flex flex-col flex-grow min-w-0">
              <div className="flex flex-col">
                <h3
                  className={cn(
                    "font-semibold text-base leading-tight truncate",
                    isHighlighted ? "text-white" : "text-gray-200"
                  )}
                  title={node.title || "Untitled Paper"}
                >
                  {node.title || "Untitled Paper"}
                </h3>
                <span className="text-sm text-gray-400 mt-1 leading-tight truncate" title={node.authors || "Unknown Authors"}>
                  {node.authors || "Unknown Authors"}
                </span>
              </div>

              <div className="flex justify-between items-center mt-2">
                <div className="flex items-center gap-2 flex-wrap">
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
                        ? "bg-[#121213] text-emerald-300 border-gray-800"
                        : "bg-[#141414] text-gray-400 border-gray-800"
                    )}
                  >
                    {node.year || "Unknown Year"}
                  </Badge>
                  
                  {/* Semantic relationship badge */}
                  {node.relationship && (
                    <Badge
                      className={cn(
                        "text-xs px-1.5 py-0 h-5",
                        getRelationshipColor(node.relationship.type)
                      )}
                    >
                      {node.relationship.type ? node.relationship.type.charAt(0).toUpperCase() + node.relationship.type.slice(1) : "Unknown"}
                    </Badge>
                  )}
                </div>

                {/* Expand/Collapse Button */}
                {hasChildren && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                      "h-6 w-6 p-0 transition-colors flex-shrink-0",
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
              "ml-6 mt-4 space-y-4 transition-all duration-500 ease-in-out",
              expanded ? "max-h-[5000px] opacity-100" : "max-h-0 opacity-0"
            )}
          >
            {node.children.map((child, index) => (
              <TreeNodeVertical
                key={child.id}
                node={child}
                showOptimalPath={showOptimalPath}
                expandAll={expandAll}
                onSelectPaper={onSelectPaper}
                isRoot={false}
                isLastChild={index === node.children.length - 1}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
