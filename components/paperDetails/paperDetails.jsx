"use client"
import { Button } from "@/components/ui/button"
import { ExternalLink, Download } from "lucide-react"
import { Badge } from "@/components/ui/badge"

export default function PaperDetails({ paper }) {
  // Add debugging to help diagnose issues
  console.log("PaperDetails received paper:", paper)

  if (!paper) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-gray-400">Select a paper to view details</p>
      </div>
    )
  }

  // Log relationship data specifically
  if (paper.relationship) {
    console.log("Paper relationship data:", paper.relationship)
  } else {
    console.warn("No relationship data found in paper object")
  }

  const formatAuthors = (authors) => {
    if (!authors) return "Unknown"
    if (typeof authors === "string") return authors
    if (Array.isArray(authors)) {
      return authors
        .map((author) => (typeof author === "string" ? author : author.name || author.author || ""))
        .filter(Boolean)
        .join(", ")
    }
    return "Unknown"
  }

  const displayTitle = (paper.title && paper.title.trim()) || paper.id || "Untitled"
  const displayAbstract = paper.abstract?.trim() || "No abstract available"
  const displayAuthors = formatAuthors(paper.authors)
  const displayYear = paper.year || "Unknown year"

  // FigJam-style color based on relationship type
  let relationshipColor = "#FF7262" // Default red for background

  if (paper.relationship?.type) {
    switch (paper.relationship.type) {
      case "methodology":
        relationshipColor = "#00A3FF"
        break // Blue
      case "improvement":
        relationshipColor = "#00CF9D"
        break // Green
      case "application":
        relationshipColor = "#FFB800"
        break // Yellow
      case "validation":
        relationshipColor = "#9747FF"
        break // Purple
      case "comparison":
        relationshipColor = "#FF66C4"
        break // Pink
      case "critique":
        relationshipColor = "#7C5CFF"
        break // Violet
    }
  }

  return (
    <div className="text-gray-200 flex flex-col h-full">
      <h2 className="text-xl font-semibold text-white mb-2">{displayTitle}</h2>

      <div className="mb-4">
        <div className="text-sm text-gray-400 mb-1">{displayAuthors}</div>
        <div className="flex items-center space-x-2">
          <span className="text-sm text-gray-500">{displayYear}</span>
          {!!paper.citations && (
            <Badge variant="outline" className="text-xs bg-[#2a2a2a] border-white/20 text-white">
              {paper.citations} citations
            </Badge>
          )}
        </div>
      </div>

      <div className="mb-4">
        <h3 className="text-lg font-medium mb-1">Abstract</h3>
        <div className="text-sm text-gray-300 bg-[#252525] p-3 rounded-md max-h-60 overflow-y-auto border border-white/10">
          {displayAbstract}
        </div>
      </div>

      <div className="mt-auto pt-4 flex flex-col space-y-3">
        {!!paper.url && (
          <Button
            className="w-full bg-white hover:bg-white/90 text-[#1e1e1e] border-0"
            onClick={() => window.open(paper.url, "_blank")}
          >
            <ExternalLink className="mr-1 h-4 w-4" /> Open
          </Button>
        )}

        {!!paper.pdfUrl && (
          <Button
            className="w-full border-white/40 text-white hover:bg-white/10"
            variant="outline"
            onClick={() => window.open(paper.pdfUrl, "_blank")}
          >
            <Download className="mr-1 h-4 w-4" /> PDF
          </Button>
        )}

        {/* Enhanced relationship display with FigJam styling */}
        {(!!paper.relationship?.type || !!paper.relationship?.relationshipType) && (
          <div className="pt-2 border-t border-white/20 mt-3">
            <h3 className="text-sm font-medium text-gray-400 mb-1">Semantic Relationship</h3>
            <div
              className="text-sm p-2 rounded-md"
              style={{
                backgroundColor: `${relationshipColor}20`,
                borderLeft: `3px solid ${relationshipColor}`,
              }}
            >
              <span className="capitalize font-semibold" style={{ color: relationshipColor }}>
                {paper.relationship.type || paper.relationship.relationshipType}
              </span>
              {paper.relationship.reason ? (
                <span className="text-white/80">{`: ${paper.relationship.reason}`}</span>
              ) : paper.relationship.explanation ? (
                <span className="text-white/80">{`: ${paper.relationship.explanation}`}</span>
              ) : (
                ""
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
