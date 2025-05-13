"use client"
import { useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { ExternalLink, Download, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"

export default function PaperDetailsPopover({ paper, position, onClose }) {
  const popoverRef = useRef(null)

  // Add click outside handler
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        onClose()
      }
    }

    document.addEventListener("mousedown", handleClickOutside)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [onClose])

  if (!paper) {
    return null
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

  // Calculate position to ensure popover stays within viewport
  const popoverWidth = 320
  const popoverHeight = 400
  const padding = 20

  // Adjust position to ensure popover is visible
  const adjustedX = Math.min(
    position.x + popoverWidth / 2 > window.innerWidth
      ? window.innerWidth - popoverWidth - padding
      : position.x - popoverWidth / 2,
    window.innerWidth - popoverWidth - padding,
  )
  const adjustedY = Math.min(
    position.y + popoverHeight > window.innerHeight ? window.innerHeight - popoverHeight - padding : position.y - 50,
    window.innerHeight - popoverHeight - padding,
  )

  const finalX = Math.max(padding, adjustedX)
  const finalY = Math.max(padding, adjustedY)

  return (
    <div
      ref={popoverRef}
      className="fixed z-50 bg-[#1e1e1e] border border-[#333333] rounded-lg shadow-lg p-4 w-80 max-h-[80vh] overflow-y-auto"
      style={{
        left: `${finalX}px`,
        top: `${finalY}px`,
      }}
    >
      <div className="flex justify-between items-start mb-3">
        <h2 className="text-lg font-semibold text-white pr-6">{displayTitle}</h2>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-gray-400 hover:text-white hover:bg-transparent -mt-1 -mr-1"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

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
        <h3 className="text-md font-medium mb-1 text-white">Abstract</h3>
        <div className="text-sm text-gray-300 bg-[#252525] p-3 rounded-md max-h-40 overflow-y-auto border border-white/10">
          {displayAbstract}
        </div>
      </div>

      <div className="pt-4 flex flex-col space-y-3">
        {!!paper.url && (
          <Button
            className="w-full bg-[#84ff00] hover:bg-[#84ff00]/90 text-black border-0"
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

        {/* Relationship display with lime-green highlight */}
        {(!!paper.relationship?.type || !!paper.relationship?.relationshipType) && (
          <div className="pt-2 border-t border-white/20 mt-3">
            <h3 className="text-sm font-medium text-gray-400 mb-1">Relationship</h3>
            <div className="text-sm p-2 rounded-md bg-[#84ff00]/10 border-l-2 border-[#84ff00]">
              <span className="capitalize font-semibold text-[#84ff00]">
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
