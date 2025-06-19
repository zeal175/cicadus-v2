import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { ExternalLink, X } from "lucide-react"

const getRelationshipColor = (relationshipType) => {
  const colors = {
    background: "bg-indigo-500",
    methodology: "bg-purple-500",
    comparison: "bg-amber-500",
    builds_upon: "bg-emerald-500",
    critique: "bg-red-500",
    unknown: "bg-gray-500",
  }
  return colors[relationshipType] || colors.unknown
}

export default function PaperDetailsSidebar({ paper, onClose }) {
  if (!paper) return null

  return (
    <div className="absolute top-4 right-4 z-30 w-[400px] max-h-[calc(100%-2rem)] bg-[#2a2a2a]/80 backdrop-blur-sm text-white flex flex-col shadow-2xl rounded-xl border border-gray-700/50">
      <div className="p-6 border-b border-gray-700/50 relative">
        <h2 className="text-xl font-bold leading-tight pr-8">{paper.title}</h2>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors"
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-6 space-y-6">
          <div>
            <h3 className="font-semibold text-gray-400 mb-2 text-sm">Authors</h3>
            <p className="text-sm text-gray-300">{paper.authors.join(", ")} ({paper.year})</p>
          </div>
          
          <div>
            <h3 className="font-semibold text-gray-400 mb-2 text-sm">Abstract</h3>
            <div className="bg-black/20 p-4 rounded-lg text-sm text-gray-300 max-h-60 overflow-y-auto">
              {paper.abstract || "No abstract available."}
            </div>
          </div>

          {paper.relationship && (
            <div>
              <h3 className="font-semibold text-gray-400 mb-2 text-sm">Relationship</h3>
              <div className="flex flex-col items-start gap-2">
                <Badge className={`${getRelationshipColor(paper.relationship.type)} text-white text-xs font-semibold px-3 py-1`}>
                  {paper.relationship.type?.toUpperCase()}
                </Badge>
                <p className="text-sm text-gray-300">{paper.relationship.description}</p>
              </div>
            </div>
          )}
        </div>
      </ScrollArea>

      <div className="p-4 border-t border-gray-700/50 mt-auto">
        <Button
          onClick={() => window.open(paper.url, "_blank")}
          className="w-full bg-lime-400 text-black hover:bg-lime-300 font-bold py-3 text-base"
          disabled={!paper.url || paper.url === "#"}
        >
          <ExternalLink className="w-5 h-5 mr-2" /> Open
        </Button>
      </div>
    </div>
  )
} 