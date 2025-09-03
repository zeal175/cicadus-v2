import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { ExternalLink, X, Copy, ChevronDown, Check } from "lucide-react"
import { useState, useEffect } from "react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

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

// Bibliography formatting functions
const formatCitation = (paper, format) => {
  const authors = paper.authors && paper.authors.length > 0 ? paper.authors : ["Unknown Author"]
  const title = paper.title || "Untitled"
  const year = paper.year || "n.d."
  
  // Function to extract arXiv ID from paper object
  const extractArxivId = (paper) => {
    // Check if paper.id is already an arXiv ID
    if (paper.id && /^\d{4}\.\d{4,5}(?:v\d+)?$/.test(paper.id)) {
      return paper.id
    }
    
    // Check for arXiv ID in URL
    if (paper.url) {
      const arxivMatch = paper.url.match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/)
      if (arxivMatch) {
        return arxivMatch[1]
      }
    }
    
    // Check if paper.id contains arXiv ID
    if (paper.id) {
      const idMatch = paper.id.match(/(\d{4}\.\d{4,5}(?:v\d+)?)/)
      if (idMatch) {
        return idMatch[1]
      }
    }
    
    return null
  }

  // Function to determine if this is a PDF upload
  const isPDFUpload = (paper) => {
    return paper.uploadType === 'pdf_upload' || paper.filename || paper.id?.startsWith('pdf_')
  }
  
  const arxivId = extractArxivId(paper)
  
  // Helper function to format authors for different styles
  const formatAuthors = (authors, format) => {
    if (authors.length === 0) return "Unknown Author"
    
    switch (format) {
      case 'MLA':
        if (authors.length === 1) return authors[0]
        if (authors.length === 2) {
          // Split first author into Last, First format
          const firstAuthor = authors[0].includes(',') ? authors[0] : authors[0]
          return `${firstAuthor}, and ${authors[1]}`
        }
        // For 3+ authors, use "Last, First, et al."
        const firstAuthorMLA = authors[0].includes(',') ? authors[0] : authors[0]
        return `${firstAuthorMLA}, et al`
        
      case 'APA':
        // List all authors up to 20 in "Last, F. M." format
        if (authors.length === 1) {
          // Convert "First Last" to "Last, F."
          const parts = authors[0].trim().split(' ')
          if (parts.length >= 2) {
            const lastName = parts[parts.length - 1]
            const firstInitial = parts[0].charAt(0).toUpperCase()
            const middleInitials = parts.slice(1, -1).map(name => name.charAt(0).toUpperCase()).join('. ')
            return middleInitials ? `${lastName}, ${firstInitial}. ${middleInitials}.` : `${lastName}, ${firstInitial}.`
          }
          return authors[0]
        }
        if (authors.length === 2) {
          // Format both authors as "Last, F. M."
          const formatAuthor = (author) => {
            const parts = author.trim().split(' ')
            if (parts.length >= 2) {
              const lastName = parts[parts.length - 1]
              const firstInitial = parts[0].charAt(0).toUpperCase()
              const middleInitials = parts.slice(1, -1).map(name => name.charAt(0).toUpperCase()).join('. ')
              return middleInitials ? `${lastName}, ${firstInitial}. ${middleInitials}.` : `${lastName}, ${firstInitial}.`
            }
            return author
          }
          return `${formatAuthor(authors[0])}, & ${formatAuthor(authors[1])}`
        }
        // For 3+ authors, format all as "Last, F. M."
        const formatAuthor = (author) => {
          const parts = author.trim().split(' ')
          if (parts.length >= 2) {
            const lastName = parts[parts.length - 1]
            const firstInitial = parts[0].charAt(0).toUpperCase()
            const middleInitials = parts.slice(1, -1).map(name => name.charAt(0).toUpperCase()).join('. ')
            return middleInitials ? `${lastName}, ${firstInitial}. ${middleInitials}.` : `${lastName}, ${firstInitial}.`
          }
          return author
        }
        const formattedAuthors = authors.map(formatAuthor)
        const lastAuthor = formattedAuthors.pop()
        return formattedAuthors.join(', ') + ', & ' + lastAuthor
        
      case 'Chicago':
        // First Last format, all authors listed
        if (authors.length === 1) return authors[0]
        if (authors.length === 2) return `${authors[0]} and ${authors[1]}`
        // For 3+ authors, add "and" before the last author
        const finalAuthor = authors[authors.length - 1]
        const remainingAuthors = authors.slice(0, -1)
        return `${remainingAuthors.join(', ')}, and ${finalAuthor}`
        
      case 'BibTeX':
        return authors.join(' and ')
        
      default:
        return authors.join(', ')
    }
  }

  const formattedAuthors = formatAuthors(authors, format)
  const currentDate = new Date().toLocaleDateString('en-US', { 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  })

  // Determine source and URL based on paper type
  const isPDF = isPDFUpload(paper)
  const source = isPDF ? (paper.venue || 'Unpublished manuscript') : 'arXiv'
  const sourceUrl = isPDF ? (paper.url || '#') : (arxivId ? `https://arxiv.org/abs/${arxivId}` : `https://arxiv.org/abs/${year}.xxxxx`)
  const referenceId = isPDF ? (paper.doi || paper.filename || paper.id) : (arxivId || `${year}.xxxxx`)

  switch (format) {
    case 'MLA':
      // MLA 9th edition: Author. Title. Container, Date, Access date. URL.
      if (isPDF) {
        return `${formattedAuthors}. <i>${title}</i>. ${source}, ${year}, Accessed ${currentDate}. ${sourceUrl}.`
      } else {
        return `${formattedAuthors}. <i>${title}</i>. arXiv, ${year}, Accessed ${currentDate}. ${sourceUrl}.`
      }
    
    case 'APA':
      // APA 7th edition: Author, A. A. (Year). Title in sentence case. Source. URL
      const sentenceCaseTitle = title.charAt(0).toUpperCase() + title.slice(1).toLowerCase()
      if (isPDF) {
        const pdfReference = paper.doi ? `DOI: ${paper.doi}` : (paper.filename || 'Unpublished manuscript')
        return `${formattedAuthors} (${year}). ${sentenceCaseTitle}. <i>${source}</i> ${pdfReference}. ${sourceUrl}`
      } else {
        const arxivReference = arxivId ? `arXiv:${arxivId}` : `${year}.xxxxx`
        return `${formattedAuthors} (${year}). ${sentenceCaseTitle}. <i>arXiv preprint</i> ${arxivReference}. ${sourceUrl}`
      }
    
    case 'Chicago':
      // Chicago 17th edition: First Last. "Title." Source. Accessed Date. URL.
      const chicagoDate = new Date().toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
      })
      if (isPDF) {
        return `${formattedAuthors}. "${title}." <i>${source}</i>. Accessed ${chicagoDate}. ${sourceUrl}.`
      } else {
        return `${formattedAuthors}. "${title}." <i>arXiv</i>. Accessed ${chicagoDate}. ${sourceUrl}.`
      }
    
    case 'BibTeX':
      // Standard BibTeX format
      const key = (authors[0] ? authors[0].split(' ').pop().toLowerCase() : 'unknown') + year + 'hash'
      if (isPDF) {
        return `@misc{${key},
  title={${title}},
  author={${formattedAuthors}},
  year={${year}},
  note={${source}},
  url={${sourceUrl}}${paper.doi ? `,\n  doi={${paper.doi}}` : ''}
}`
      } else {
        const eprintValue = arxivId || `${year}.xxxxx`
        return `@misc{${key},
  title={${title}},
  author={${formattedAuthors}},
  year={${year}},
  note={arXiv preprint},
  eprint={${eprintValue}},
  archivePrefix={arXiv},
  primaryClass={cs.CL}
}`
      }
    
    default:
      return `${formattedAuthors} (${year}). ${title}.`
  }
}

export default function PaperDetailsSidebar({ paper, onClose }) {
  const [selectedFormat, setSelectedFormat] = useState('APA')
  const [copied, setCopied] = useState(false)
  const [bookmarkExpanded, setBookmarkExpanded] = useState(false)

  if (!paper) return null

  // Debug logging to see what paper data we're receiving
  console.log("🔍 DEBUG: PaperDetailsSidebar received paper data:", {
    id: paper.id,
    title: paper.title,
    authors: paper.authors,
    authorsType: typeof paper.authors,
    authorsIsArray: Array.isArray(paper.authors),
    abstract: paper.abstract ? paper.abstract.substring(0, 50) + "..." : "No abstract",
    year: paper.year,
    url: paper.url,
    isParent: paper.isParent,
    relationship: paper.relationship
  });

  // Handle authors format - support both array and string
  const formatAuthors = (authors) => {
    if (Array.isArray(authors)) {
      return authors.filter(Boolean); // Filter out any null/undefined values
    } else if (typeof authors === 'string') {
      return authors.split(', ').filter(Boolean);
    }
    return [];
  };

  const authorsArray = formatAuthors(paper.authors);
  const authorsString = authorsArray.join(', ');

  const citationFormats = ['MLA', 'APA', 'Chicago', 'BibTeX']
  const currentCitation = formatCitation({ ...paper, authors: authorsArray }, selectedFormat)
  
  // Function to strip HTML tags for copying
  const stripHtmlTags = (html) => {
    return html.replace(/<[^>]*>/g, '')
  }

  const handleBookmarkClick = () => {
    if (!bookmarkExpanded) {
      // First click: expand the bookmark
      setBookmarkExpanded(true)
    } else {
      // Second click: open the paper
      if (paper.url && paper.url !== "#") {
        // Extract arXiv ID and construct PDF URL
        const extractArxivId = (paper) => {
          // Check if paper.id is already an arXiv ID
          if (paper.id && /^\d{4}\.\d{4,5}(?:v\d+)?$/.test(paper.id)) {
            return paper.id
          }
          
          // Check for arXiv ID in URL
          if (paper.url) {
            const arxivMatch = paper.url.match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/)
            if (arxivMatch) {
              return arxivMatch[1]
            }
          }
          
          // Check if paper.id contains arXiv ID
          if (paper.id) {
            const idMatch = paper.id.match(/(\d{4}\.\d{4,5}(?:v\d+)?)/)
            if (idMatch) {
              return idMatch[1]
            }
          }
          
          return null
        }
        
        const arxivId = extractArxivId(paper)
        const pdfUrl = arxivId ? `https://arxiv.org/pdf/${arxivId}` : paper.url
        
        window.open(pdfUrl, "_blank")
      }
    }
  }

  // Auto-collapse bookmark after 3 seconds of expansion
  useEffect(() => {
    if (bookmarkExpanded) {
      const timer = setTimeout(() => {
        setBookmarkExpanded(false)
      }, 3000)
      return () => clearTimeout(timer)
    }
  }, [bookmarkExpanded])

  const handleCopy = async () => {
    try {
      // Create both HTML and plain text versions
      const htmlCitation = currentCitation
      const plainTextCitation = stripHtmlTags(currentCitation)
      
      // Check if the browser supports the modern clipboard API with multiple formats
      if (navigator.clipboard && window.ClipboardItem) {
        // Use the modern Clipboard API for rich text support
        const clipboardItem = new ClipboardItem({
          'text/html': new Blob([htmlCitation], { type: 'text/html' }),
          'text/plain': new Blob([plainTextCitation], { type: 'text/plain' })
        })
        
        await navigator.clipboard.write([clipboardItem])
      } else {
        // Fallback to plain text only for older browsers
        await navigator.clipboard.writeText(plainTextCitation)
      }
      
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy citation:', err)
      // Final fallback: try to copy just plain text
      try {
        const plainTextCitation = stripHtmlTags(currentCitation)
        await navigator.clipboard.writeText(plainTextCitation)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      } catch (fallbackErr) {
        console.error('All copy methods failed:', fallbackErr)
      }
    }
  }

  return (
    <div className="absolute top-4 right-4 z-30 w-[480px] max-h-[calc(100%-2rem)] bg-[#2a2a2a]/80 backdrop-blur-sm text-white flex flex-col shadow-2xl rounded-xl border border-gray-700/50">
      <div className="p-6 border-b border-gray-700/50 relative">
        {/* Side Bookmark-style Open Button */}
        <Button
          onClick={handleBookmarkClick}
          className={`absolute -left-2 top-6 bg-lime-400 text-black hover:bg-lime-300 font-bold text-sm rounded-r-lg rounded-l-none shadow-lg z-10 transition-all ease-in-out duration-500 ${
            bookmarkExpanded 
              ? 'px-4 py-2 w-auto' 
              : 'px-1 py-3'
          }`}
          disabled={!paper.url || paper.url === "#"}
        >
          <ExternalLink className={`w-4 h-4 transition-all ease-in-out duration-400 ${bookmarkExpanded ? 'mr-1' : ''}`} />
          <span className={`transition-all ease-out duration-500 ${bookmarkExpanded ? 'opacity-100' : 'opacity-0 w-0 overflow-hidden'}`}>
            {bookmarkExpanded ? "Visit Paper" : ""}
          </span>
        </Button>
        
        <h2 className="text-xl font-bold leading-tight pr-8">{paper.title}</h2>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors"
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-6 space-y-4">
          <div>
            <h3 className="font-semibold text-gray-400 mb-2 text-sm">Authors</h3>
            <p className="text-sm text-gray-300">{authorsString} ({paper.year})</p>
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

          {/* Bibliography Export Section */}
          <div>
            <h3 className="font-semibold text-gray-400 mb-2 text-sm">Bibliography Export</h3>
            <div className="space-y-3">
              {/* Format Selection and Copy Button */}
              <div className="flex gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button 
                      variant="outline" 
                      className="flex-1 bg-[#1e1e1e] border-gray-600 text-white hover:bg-[#333333] justify-between"
                    >
                      {selectedFormat}
                      <ChevronDown className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="bg-[#2a2a2a] border-gray-600">
                    {citationFormats.map((format) => (
                      <DropdownMenuItem
                        key={format}
                        onClick={() => setSelectedFormat(format)}
                        className="text-white hover:bg-[#404040] cursor-pointer"
                      >
                        {format}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                
                <Button
                  onClick={handleCopy}
                  variant="outline"
                  className="bg-[#1e1e1e] border-gray-600 text-white hover:bg-[#333333] px-3"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>

              {/* Citation Preview */}
              <div className="bg-black/20 p-4 rounded-lg border border-gray-700/30">
                <p className="text-xs text-gray-400 mb-2">Preview:</p>
                <p 
                  className="text-sm text-gray-300 font-mono leading-relaxed break-words"
                  dangerouslySetInnerHTML={{ __html: currentCitation }}
                />
              </div>
            </div>
          </div>
        </div>
      </ScrollArea>
    </div>
  )
} 