import React from 'react'
import { Button } from '@/components/ui/button'
import { ExternalLink, Download } from 'lucide-react'
import { Badge } from '@/components/ui/badge'

export default function PaperDetails({ paper, relationship }) {
  if (!paper) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-gray-500">Select a paper to view details</p>
      </div>
    )
  }

  // Format authors for display
  const formatAuthors = (authors) => {
    if (!authors) return 'Unknown'

    if (typeof authors === 'string') return authors

    if (Array.isArray(authors)) {
      return authors
        .map(author => typeof author === 'string' ? author : author.name || author.author || '')
        .filter(Boolean)
        .join(', ')
    }

    return 'Unknown'
  }

  return (
    <div className="text-gray-200 flex flex-col h-full">
      <h2 className="text-xl font-semibold text-white mb-2">
        {paper.title || 'Untitled Paper'}
      </h2>

      {/* Authors and year */}
      <div className="mb-4">
        <div className="text-sm text-gray-400 mb-1">
          {formatAuthors(paper.authors)}
        </div>
        <div className="flex items-center space-x-2">
          <span className="text-sm text-gray-500">
            {paper.year || 'Unknown year'}
          </span>
          {paper.citations && (
            <Badge variant="outline" className="text-xs bg-green-600 text-white">
              {paper.citations} citations
            </Badge>
          )}
        </div>
      </div>

      {/* Abstract */}
      <div className="mb-4">
        <h3 className="text-lg font-medium mb-1">Abstract</h3>
        <div className="text-sm text-gray-300 bg-gray-800 p-3 rounded-md max-h-60 overflow-y-auto">
          {paper.abstract || 'No abstract available'}
        </div>
      </div>

      {/* Action buttons */}
      <div className="mt-auto pt-4 flex flex-col space-y-3">
        {paper.url && (
          <Button
            className="w-full bg-green-600 hover:bg-green-700 text-white border-0"
            onClick={() => window.open(paper.url, '_blank')}
          >
            <ExternalLink className="mr-1 h-4 w-4" /> Open
          </Button>
        )}
        {paper.pdfUrl && (
          <Button
            className="w-full"
            variant="outline"
            onClick={() => window.open(paper.pdfUrl, '_blank')}
          >
            <Download className="mr-1 h-4 w-4" /> PDF
          </Button>
        )}

        {/* Semantic Relationship — Moved Below the Buttons */}
        {paper.relationship?.type && (
          <div className="pt-2 border-t border-gray-800 mt-3">
            <h3 className="text-sm font-medium text-gray-400 mb-1">Semantic Relationship</h3>
            <div className="text-sm text-green-400">
              <span className="capitalize font-semibold">{paper.relationship.type}</span>
              {paper.relationship.reason ? `: ${paper.relationship.reason}` : ""}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
