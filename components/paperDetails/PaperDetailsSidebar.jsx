import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { CircularProgress } from "@/components/ui/circular-progress"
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

export default function PaperDetailsSidebar({ paper, onClose, paperRecommendation, recommendationLoading }) {
  const [selectedFormat, setSelectedFormat] = useState('APA')
  const [copied, setCopied] = useState(false)
  const [bookmarkExpanded, setBookmarkExpanded] = useState(false)
  const [showContext, setShowContext] = useState(false) // Toggle between reason and context
  const [selectedCallout, setSelectedCallout] = useState(null) // Track selected callout
  const [showCallouts, setShowCallouts] = useState(false) // Toggle callouts view

  if (!paper) return null

  // Paper recommendation will be displayed if available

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
    relationship: paper.relationship,
    callouts: paper.callouts, // Log the callouts
    calloutsCount: paper.callouts?.length || 0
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
  const authorsString = authorsArray.length > 0 ? authorsArray.join(', ') : "Unknown Authors";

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
    <div className="absolute top-4 right-4 z-30 w-[480px] max-h-[calc(100%-2rem)] bg-[#2a2a2a]/90 backdrop-blur-md text-white flex flex-col shadow-2xl rounded-xl border border-gray-700/30">
      <div className="p-6 border-b border-gray-700/30 relative">
        {/* Side Bookmark-style Open Button */}
        <Button
          onClick={handleBookmarkClick}
          className={`absolute -left-2 top-6 bg-lime-400 text-black hover:bg-lime-300 font-bold text-sm rounded-r-lg rounded-l-none shadow-lg z-10 transition-all ease-in-out duration-300 ${
            bookmarkExpanded 
              ? 'px-4 py-2 w-auto' 
              : 'px-1 py-3'
          }`}
          disabled={!paper.url || paper.url === "#"}
        >
          <ExternalLink className={`w-4 h-4 transition-all ease-in-out duration-300 ${bookmarkExpanded ? 'mr-1' : ''}`} />
          <span className={`transition-all ease-out duration-300 font-poppins ${bookmarkExpanded ? 'opacity-100' : 'opacity-0 w-0 overflow-hidden'}`}>
            {bookmarkExpanded ? "Visit Paper" : ""}
          </span>
        </Button>
        
        <h2 className="text-xl font-light leading-tight pr-8 text-white font-poppins">{paper.title}</h2>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors duration-200"
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-6 space-y-6">
          <div>
            <h3 className="font-light text-white/80 mb-3 text-sm font-poppins">Authors</h3>
            <p className="text-sm text-white/90 font-light font-poppins">
              {authorsString} {paper.year ? `(${paper.year})` : "(No year)"}
            </p>
          </div>
          
          <div>
            <h3 className="font-light text-white/80 mb-3 text-sm font-poppins">Abstract</h3>
            <div className="bg-[#DDD]/5 p-4 rounded-lg text-sm text-white/90 font-light font-poppins max-h-60 overflow-y-auto border border-white/10">
              {paper.abstract && paper.abstract.trim() ? paper.abstract : "No abstract available."}
            </div>
          </div>

          {/* Paper Recommendation Section - Show for all papers if available */}
          {paperRecommendation && (
            <div>
              <h3 className="font-light text-white/80 mb-3 text-sm font-poppins">Paper Recommendation</h3>
              <div className="bg-[#DDD]/5 p-4 rounded-lg border border-white/10">
                <div className="text-sm text-white/90 font-light font-poppins leading-relaxed">
                  <div 
                    dangerouslySetInnerHTML={{ __html: paperRecommendation }}
                    className="prose prose-invert prose-sm max-w-none"
                  />
                </div>
              </div>
            </div>
          )}

          {paper.relationship && (
            <div>
              <h3 className="font-light text-white/80 mb-3 text-sm font-poppins">Relationship</h3>
              <div className="flex flex-col items-start gap-3">
                <Badge className={`${getRelationshipColor(paper.relationship.type)} text-white text-xs font-light font-poppins px-3 py-1 rounded-full`}>
                  {paper.relationship.type?.toUpperCase()}
                </Badge>
                
                {/* Toggle between Reason and Context */}
                <div className="w-full">
                  <div className="flex gap-1 mb-3">
                    <Button
                      onClick={() => setShowContext(false)}
                      variant="outline"
                      size="sm"
                      className={`text-xs px-4 py-2 h-8 font-light font-poppins rounded-full transition-all duration-200 ${
                        !showContext 
                          ? 'bg-lime-400 text-black border-lime-400 hover:bg-lime-300' 
                          : 'bg-transparent border-white/20 text-white/80 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      Reason
                    </Button>
                    <Button
                      onClick={() => setShowContext(true)}
                      variant="outline"
                      size="sm"
                      className={`text-xs px-4 py-2 h-8 font-light font-poppins rounded-full transition-all duration-200 ${
                        showContext 
                          ? 'bg-lime-400 text-black border-lime-400 hover:bg-lime-300' 
                          : 'bg-transparent border-white/20 text-white/80 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      Context
                    </Button>
                  </div>
                  
                  {/* Content area */}
                  <div className="bg-[#DDD]/5 p-4 rounded-lg border border-white/10">
                    {!showContext ? (
                      // Show reason/description (usual flow)
                      <div>
                        <p className="text-xs text-white/60 mb-2 font-light font-poppins">Reasoning:</p>
                        <p className="text-sm text-white/90 leading-relaxed font-light font-poppins">
                          {paper.relationship.description || paper.relationship.reasoning || 'No reasoning available.'}
                        </p>
                      </div>
                    ) : (
                      // Show context text from JSON
                      <div>
                        <p className="text-xs text-white/60 mb-2 font-light font-poppins">Context:</p>
                        <div className="text-sm text-white/90 leading-relaxed font-light font-poppins">
                          {paper.context && paper.context.text ? (
                            <div>
                              <p className="mb-3">{paper.context.text}</p>
                              {paper.context.callout && (
                                <div className="bg-lime-400/10 border-l-2 border-lime-400 pl-3 py-2 rounded">
                                  <p className="text-lime-300 font-light text-xs mb-1 font-poppins">Citation:</p>
                                  <p className="text-lime-200 font-light font-poppins">{paper.context.callout}</p>
                                </div>
                              )}
                            </div>
                          ) : (
                            <p className="text-white/50 italic font-light font-poppins">No context available.</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Callouts Section - Only show for reference nodes (not parent) */}
          {!paper.isParent && paper.callouts && paper.callouts.length > 0 && (
            <div>
              <h3 className="font-light text-white/80 mb-3 text-sm font-poppins">Callouts</h3>
              <div className="space-y-3">
                {/* Callouts Toggle Button */}
                <Button
                  onClick={() => setShowCallouts(!showCallouts)}
                  variant="outline"
                  className="w-full bg-transparent border-white/20 text-white/90 hover:bg-white/10 hover:text-white justify-between font-light font-poppins rounded-lg transition-all duration-200"
                >
                  <span>View Callouts ({paper.callouts.length})</span>
                  <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${showCallouts ? 'rotate-180' : ''}`} />
                </Button>
                
                {/* Callouts List */}
                {showCallouts && (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {paper.callouts.map((callout, index) => (
                      <div
                        key={index}
                        className={`p-3 rounded-lg border cursor-pointer transition-all duration-200 ${
                          selectedCallout === index
                            ? 'bg-lime-400/20 border-lime-400 text-lime-200'
                            : 'bg-[#DDD]/5 border-white/10 text-white/90 hover:bg-white/10 hover:border-white/20'
                        }`}
                        onClick={() => setSelectedCallout(selectedCallout === index ? null : index)}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="text-xs text-white/60 mb-1 font-light font-poppins">
                              Callout {index + 1}
                            </div>
                            <div className="text-sm font-light font-poppins leading-relaxed">
                              {callout.rawText || callout.text || callout.context || callout.description || 'No callout text available'}
                            </div>
                            {callout.citationMarker && (
                              <div className="text-xs text-lime-400 mt-1 font-light font-poppins">
                                Marker: {callout.citationMarker}
                              </div>
                            )}
                          </div>
                          <div className="ml-2 text-xs text-white/40">
                            {selectedCallout === index ? '−' : '+'}
                          </div>
                        </div>
                        
                        {/* Expanded callout details */}
                        {selectedCallout === index && (
                          <div className="mt-3 pt-3 border-t border-white/10 space-y-3">
                            {/* Context Section - Show if available, prioritize rawText */}
                            {callout.rawText || (callout.context && callout.context.text) ? (
                              <div className="bg-lime-400/10 border-l-2 border-lime-400 pl-3 py-2 rounded">
                                <p className="text-lime-300 font-light text-xs mb-2 font-poppins">Context:</p>
                                <p className="text-lime-200 font-light font-poppins text-sm leading-relaxed">
                                  {callout.rawText || callout.context?.text}
                                </p>
                                {callout.context?.confidence && (
                                  <p className="text-lime-400/70 font-light text-xs mt-1 font-poppins">
                                    Confidence: {Math.round(callout.context.confidence * 100)}%
                                  </p>
                                )}
                                {callout.context?.text && callout.rawText && callout.rawText !== callout.context.text && (
                                  <div className="mt-2 pt-2 border-t border-lime-400/20">
                                    <p className="text-lime-300/80 font-light text-xs mb-1 font-poppins">Additional Context:</p>
                                    <p className="text-lime-200/80 font-light font-poppins text-xs leading-relaxed italic">
                                      {callout.context.text}
                                    </p>
                                  </div>
                                )}
                              </div>
                            ) : null}
                            
                            {/* Metadata Section */}
                            <div className="space-y-2">
                              {callout.authors && callout.authors.length > 0 && (
                                <div className="text-xs">
                                  <span className="text-white/60 font-light font-poppins">Authors: </span>
                                  <span className="text-white/90 font-light font-poppins">
                                    {Array.isArray(callout.authors) ? callout.authors.join(', ') : callout.authors}
                                  </span>
                                </div>
                              )}
                              {callout.year && (
                                <div className="text-xs">
                                  <span className="text-white/60 font-light font-poppins">Year: </span>
                                  <span className="text-white/90 font-light font-poppins">{callout.year}</span>
                                </div>
                              )}
                              {callout.confidence && (
                                <div className="text-xs">
                                  <span className="text-white/60 font-light font-poppins">Confidence: </span>
                                  <span className="text-white/90 font-light font-poppins">
                                    {Math.round(callout.confidence * 100)}%
                                  </span>
                                </div>
                              )}
                              {callout.type && (
                                <div className="text-xs">
                                  <span className="text-white/60 font-light font-poppins">Type: </span>
                                  <span className="text-white/90 font-light font-poppins capitalize">
                                    {callout.type.replace('_', ' ')}
                                  </span>
                                </div>
                              )}
                              {callout.citationMarker && (
                                <div className="text-xs">
                                  <span className="text-white/60 font-light font-poppins">Citation Marker: </span>
                                  <span className="text-white/90 font-light font-poppins">{callout.citationMarker}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bibliography Export Section */}
          <div>
            <h3 className="font-light text-white/80 mb-3 text-sm font-poppins">Bibliography Export</h3>
            <div className="space-y-4">
              {/* Format Selection and Copy Button */}
              <div className="flex gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button 
                      variant="outline" 
                      className="flex-1 bg-transparent border-white/20 text-white/90 hover:bg-white/10 hover:text-white justify-between font-light font-poppins rounded-full transition-all duration-200"
                    >
                      {selectedFormat}
                      <ChevronDown className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="bg-[#2a2a2a]/95 backdrop-blur-md border-white/20">
                    {citationFormats.map((format) => (
                      <DropdownMenuItem
                        key={format}
                        onClick={() => setSelectedFormat(format)}
                        className="text-white/90 hover:bg-white/10 cursor-pointer font-light font-poppins transition-colors duration-200"
                      >
                        {format}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                
                <Button
                  onClick={handleCopy}
                  variant="outline"
                  className="bg-transparent border-white/20 text-white/90 hover:bg-white/10 hover:text-white px-4 rounded-full transition-all duration-200"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>

              {/* Citation Preview */}
              <div className="bg-[#DDD]/5 p-4 rounded-lg border border-white/10">
                <p className="text-xs text-white/60 mb-3 font-light font-poppins">Preview:</p>
                <p 
                  className="text-sm text-white/90 font-mono leading-relaxed break-words font-light"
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