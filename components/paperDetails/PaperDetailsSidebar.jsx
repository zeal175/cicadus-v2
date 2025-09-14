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

  // Determine source and URL based on paper type and extracted links
  const isPDF = isPDFUpload(paper)
  
  // Enhanced URL extraction - prioritize extracted links
  const getBestUrl = (paper) => {
    console.log("🔍 DEBUG: getBestUrl called with paper:", {
      id: paper.id,
      title: paper.title,
      url: paper.url,
      doi: paper.doi,
      links: paper.links
    });

    // First, check if paper has extracted links
    if (paper.links) {
      console.log("🔍 Found paper.links:", paper.links);
      
      // Prioritize arXiv URLs
      if (paper.links.arxivIds && paper.links.arxivIds.length > 0) {
        const arxivUrl = `https://arxiv.org/abs/${paper.links.arxivIds[0]}`;
        console.log("🔍 Using arXiv URL:", arxivUrl);
        return arxivUrl;
      }
      // Then DOI URLs
      if (paper.links.dois && paper.links.dois.length > 0) {
        const doiUrl = `https://doi.org/${paper.links.dois[0]}`;
        console.log("🔍 Using DOI URL:", doiUrl);
        return doiUrl;
      }
      // Then other URLs (prioritize PDF URLs and academic URLs)
      if (paper.links.urls && paper.links.urls.length > 0) {
        // Look for PDF URLs first
        const pdfUrl = paper.links.urls.find(url => url.includes('.pdf'));
        if (pdfUrl) {
          console.log("🔍 Using PDF URL:", pdfUrl);
          return pdfUrl;
        }
        // Then use the first available URL
        console.log("🔍 Using first available URL:", paper.links.urls[0]);
        return paper.links.urls[0];
      }
    }
    
    // Fallback to existing URL logic
    if (paper.url && paper.url !== '#') {
      console.log("🔍 Using fallback paper.url:", paper.url);
      return paper.url;
    }
    
    // For arXiv papers, construct URL
    if (arxivId) {
      const constructedArxivUrl = `https://arxiv.org/abs/${arxivId}`;
      console.log("🔍 Using constructed arXiv URL:", constructedArxivUrl);
      return constructedArxivUrl;
    }
    
    // For PDF uploads, try to construct URL from DOI
    if (paper.doi) {
      const constructedDoiUrl = `https://doi.org/${paper.doi}`;
      console.log("🔍 Using constructed DOI URL:", constructedDoiUrl);
      return constructedDoiUrl;
    }
    
    console.log("🔍 No URL found, returning #");
    return '#'
  }
  
  const sourceUrl = getBestUrl(paper)
  
  // Enhanced source determination based on extracted links
  const getSource = (paper, isPDF) => {
    if (isPDF) {
      // For PDF uploads, try to determine source from URL or venue
      if (paper.links && paper.links.urls && paper.links.urls.length > 0) {
        const url = paper.links.urls[0];
        // Extract domain from URL for source
        try {
          const domain = new URL(url).hostname;
          if (domain.includes('trai.gov.in')) return 'TRAI';
          if (domain.includes('arxiv.org')) return 'arXiv';
          if (domain.includes('ieee.org')) return 'IEEE';
          if (domain.includes('acm.org')) return 'ACM';
          if (domain.includes('springer.com')) return 'Springer';
          if (domain.includes('elsevier.com')) return 'Elsevier';
          if (domain.includes('wiley.com')) return 'Wiley';
          if (domain.includes('nature.com')) return 'Nature';
          if (domain.includes('science.org')) return 'Science';
          if (domain.includes('pnas.org')) return 'PNAS';
          if (domain.includes('jstor.org')) return 'JSTOR';
          return domain;
        } catch (e) {
          // If URL parsing fails, use venue or fallback
        }
      }
      return paper.venue || 'Unpublished manuscript';
    } else {
      return 'arXiv';
    }
  };
  
  const source = getSource(paper, isPDF);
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
        // Enhanced DOI/URL handling for PDF uploads
        let pdfReference = 'Unpublished manuscript'
        if (paper.doi) {
          pdfReference = `DOI: ${paper.doi}`
        } else if (paper.links && paper.links.dois && paper.links.dois.length > 0) {
          pdfReference = `DOI: ${paper.links.dois[0]}`
        } else if (paper.filename) {
          pdfReference = paper.filename
        } else if (paper.links && paper.links.urls && paper.links.urls.length > 0) {
          // Use the actual URL as reference if no DOI or filename
          pdfReference = paper.links.urls[0]
        }
        return `${formattedAuthors} (${year}). ${sentenceCaseTitle}. <i>${source}</i> ${pdfReference}. ${sourceUrl}`
      } else {
        // Enhanced arXiv reference handling
        let arxivReference = `${year}.xxxxx`
        if (arxivId) {
          arxivReference = `arXiv:${arxivId}`
        } else if (paper.links && paper.links.arxivIds && paper.links.arxivIds.length > 0) {
          arxivReference = `arXiv:${paper.links.arxivIds[0]}`
        }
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
      // Standard BibTeX format with enhanced URL/DOI handling
      const key = (authors[0] ? authors[0].split(' ').pop().toLowerCase() : 'unknown') + year + 'hash'
      if (isPDF) {
        // Enhanced DOI handling for PDF uploads
        let doiField = ''
        if (paper.doi) {
          doiField = `,\n  doi={${paper.doi}}`
        } else if (paper.links && paper.links.dois && paper.links.dois.length > 0) {
          doiField = `,\n  doi={${paper.links.dois[0]}}`
        }
        
        return `@misc{${key},
  title={${title}},
  author={${formattedAuthors}},
  year={${year}},
  note={${source}},
  url={${sourceUrl}}${doiField}
}`
      } else {
        // Enhanced arXiv handling
        let eprintValue = `${year}.xxxxx`
        if (arxivId) {
          eprintValue = arxivId
        } else if (paper.links && paper.links.arxivIds && paper.links.arxivIds.length > 0) {
          eprintValue = paper.links.arxivIds[0]
        }
        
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
  const [showContext, setShowContext] = useState(false) // Toggle between reason and context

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
    doi: paper.doi,
    links: paper.links, // Log the extracted links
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
      // Second click: open the paper using extracted links
      const getVisitUrl = (paper) => {
        console.log("🔍 DEBUG: handleBookmarkClick - getting visit URL for paper:", {
          id: paper.id,
          title: paper.title,
          url: paper.url,
          links: paper.links
        });

        // First, check if paper has extracted links
        if (paper.links) {
          // Prioritize PDF URLs for direct access
          if (paper.links.urls && paper.links.urls.length > 0) {
            const pdfUrl = paper.links.urls.find(url => url.includes('.pdf'));
            if (pdfUrl) {
              console.log("🔍 Using extracted PDF URL for visit:", pdfUrl);
              return pdfUrl;
            }
            // Use first available URL
            console.log("🔍 Using first extracted URL for visit:", paper.links.urls[0]);
            return paper.links.urls[0];
          }
          // Then arXiv URLs
          if (paper.links.arxivIds && paper.links.arxivIds.length > 0) {
            const arxivUrl = `https://arxiv.org/pdf/${paper.links.arxivIds[0]}.pdf`;
            console.log("🔍 Using extracted arXiv URL for visit:", arxivUrl);
            return arxivUrl;
          }
          // Then DOI URLs
          if (paper.links.dois && paper.links.dois.length > 0) {
            const doiUrl = `https://doi.org/${paper.links.dois[0]}`;
            console.log("🔍 Using extracted DOI URL for visit:", doiUrl);
            return doiUrl;
          }
        }
        
        // Fallback to existing logic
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
          const pdfUrl = arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : paper.url
          console.log("🔍 Using fallback URL for visit:", pdfUrl);
          return pdfUrl;
        }
        
        console.log("🔍 No URL found for visit");
        return null;
      };
      
      const visitUrl = getVisitUrl(paper);
      if (visitUrl) {
        window.open(visitUrl, "_blank");
      } else {
        console.warn("No URL available to visit paper");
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
            <p className="text-sm text-gray-300">
              {authorsString || "No authors found"} {paper.year ? `(${paper.year})` : "(No year)"}
            </p>
          </div>
          
          <div>
            <h3 className="font-semibold text-gray-400 mb-2 text-sm">Abstract</h3>
            <div className="bg-black/20 p-4 rounded-lg text-sm text-gray-300 max-h-60 overflow-y-auto">
              {paper.abstract && paper.abstract.trim() ? paper.abstract : "No abstract available."}
            </div>
          </div>

          {paper.relationship && (
            <div>
              <h3 className="font-semibold text-gray-400 mb-2 text-sm">Relationship</h3>
              <div className="flex flex-col items-start gap-2">
                <Badge className={`${getRelationshipColor(paper.relationship.type)} text-white text-xs font-semibold px-3 py-1`}>
                  {paper.relationship.type?.toUpperCase()}
                </Badge>
                
                {/* Toggle between Reason and Context */}
                <div className="w-full">
                  <div className="flex gap-1 mb-2">
                    <Button
                      onClick={() => setShowContext(false)}
                      variant="outline"
                      size="sm"
                      className={`text-xs px-3 py-1 h-7 ${
                        !showContext 
                          ? 'bg-lime-400 text-black border-lime-400 hover:bg-lime-300' 
                          : 'bg-[#1e1e1e] border-gray-600 text-gray-300 hover:bg-[#333333]'
                      }`}
                    >
                      Reason
                    </Button>
                    <Button
                      onClick={() => setShowContext(true)}
                      variant="outline"
                      size="sm"
                      className={`text-xs px-3 py-1 h-7 ${
                        showContext 
                          ? 'bg-lime-400 text-black border-lime-400 hover:bg-lime-300' 
                          : 'bg-[#1e1e1e] border-gray-600 text-gray-300 hover:bg-[#333333]'
                      }`}
                    >
                      Context
                    </Button>
                  </div>
                  
                  {/* Content area */}
                  <div className="bg-black/20 p-3 rounded-lg border border-gray-700/30">
                    {!showContext ? (
                      // Show reason/description (usual flow)
                      <div>
                        <p className="text-xs text-gray-400 mb-1">Reasoning:</p>
                        <p className="text-sm text-gray-300 leading-relaxed">
                          {paper.relationship.description || paper.relationship.reasoning || 'No reasoning available.'}
                        </p>
                      </div>
                    ) : (
                      // Show context text from JSON
                      <div>
                        <p className="text-xs text-gray-400 mb-1">Context:</p>
                        <div className="text-sm text-gray-300 leading-relaxed">
                          {paper.context && paper.context.text ? (
                            <div>
                              <p className="mb-2">{paper.context.text}</p>
                              {paper.context.callout && (
                                <div className="bg-lime-400/10 border-l-2 border-lime-400 pl-3 py-2 rounded">
                                  <p className="text-lime-300 font-medium text-xs mb-1">Citation:</p>
                                  <p className="text-lime-200">{paper.context.callout}</p>
                                </div>
                              )}
                            </div>
                          ) : (
                            <p className="text-gray-500 italic">No context available.</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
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