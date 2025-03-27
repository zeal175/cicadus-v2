"use client"

import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import CitationTree from "./citationTree"
import { Badge } from "@/components/ui/badge"

export default function CitationTreePopup({
  citationTree,
  citationId,
  onClose,
  showOptimalPath = false,
  expandAll = false,
  onSelectPaper = () => {},
}) {
  // Debug: Log the entire citation tree object to inspect its properties
  console.log("CitationTreePopup: citationTree", citationTree);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end">
      {/* Overlay */}
      <div className="absolute inset-0 bg-black/70" onClick={onClose}></div>

      {/* Side Panel */}
      <div className="relative bg-[#0E0E0E] text-white w-2/3 h-full overflow-y-auto shadow-2xl border-l border-gray-800">
        <div className="p-4 flex justify-between items-center border-b border-gray-800">
          <div>
            <h2 className="text-2xl font-semibold flex items-center gap-2">
              Citation Tree Visualization
              <Badge variant="outline" className="ml-1 bg-gray-800 text-emerald-400 border-gray-700 text-xs">
                Beta
              </Badge>
            </h2>
            <p className="text-sm text-gray-400 mt-1">
              Explore the relationships between academic papers and their citations
            </p>
            {/* Display parent's citation count */}
            {citationTree && (
              <div className="mt-2">
                <p className="text-sm text-gray-300">
                  Parent Paper Citations: {citationTree.citations ?? 0}
                </p>
              </div>
            )}
          </div>
          <Button
            onClick={onClose}
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="border-b border-gray-800 px-4 py-2">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
              <span className="text-sm text-gray-300">Optimal Citation Path</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-gray-600"></div>
              <span className="text-sm text-gray-300">Regular Citation</span>
            </div>
          </div>
        </div>

        <div className="p-4">
          {citationTree ? (
            <CitationTree
              data={citationTree}
              citationId={citationId}
              defaultShowOptimalPath={showOptimalPath}
              defaultExpandAll={expandAll}
              onSelectPaper={onSelectPaper}
            />
          ) : (
            <div className="flex flex-col items-center justify-center h-64 text-center">
              <div className="w-16 h-16 rounded-full bg-gray-800 flex items-center justify-center mb-4">
                <X className="h-8 w-8 text-gray-500" />
              </div>
              <p className="text-gray-400 text-lg">No citation data available</p>
              <p className="text-gray-500 text-sm mt-2">
                This paper doesn't have any citation information to display
              </p>
            </div>
          )}
        </div>

        <div className="absolute bottom-0 left-0 right-0 p-3 border-t border-gray-800 bg-[#0E0E0E]/90 backdrop-blur-sm">
          <p className="text-xs text-gray-500 text-center">
            Click on a paper to view its details
          </p>
        </div>
      </div>
    </div>
  );
}
