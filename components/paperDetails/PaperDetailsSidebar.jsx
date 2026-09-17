import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { ExternalLink, X, Copy, ChevronDown, Check } from "lucide-react"
import { useState, useEffect } from "react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { extractAuthorsFromReference, extractCleanTitle, formatAuthorsForDisplay } from "@/lib/utils/authorExtractor"
import { normalizePaperContext, getRelationshipDisplayFields } from "@/lib/utils/paperContextShape"
import { ROOT_SNAPSHOT_APPENDIX_SEP } from "@/lib/utils/rootPaperInsights"
import { truncateWords } from "@/lib/utils/truncateWords"
import { formatUsefulForYouForDisplay } from "@/lib/utils/usefulForYouProse"
import { displayAuthors, displayRelationshipLabel, displayText } from "@/lib/utils/displayText"

const getRelationshipColor = (relationshipType) => {
  const colors = {
    background: "bg-indigo-500",
    methodology: "bg-purple-500",
    comparison: "bg-amber-500",
    builds_upon: "bg-emerald-500",
    critique: "bg-red-500",
    application: "bg-lime-500",
    unknown: "bg-gray-500",
  }
  const key = displayText(relationshipType, "unknown").toLowerCase()
  return colors[key] || colors.unknown
}

/** Renders job-stored "Useful for you" as foresighter-style prose (sentences), not bullet lists. */
function SnapshotUsefulContent({ text }) {
  const raw = displayText(text, "", { collapse: false })
  if (!raw) return null
  const sep = ROOT_SNAPSHOT_APPENDIX_SEP
  const idx = raw.indexOf(sep)
  const mainRaw = idx >= 0 ? raw.slice(0, idx).trim() : raw.trim()
  const prose = truncateWords(formatUsefulForYouForDisplay(mainRaw))
  const paragraphs = prose.split(/\n\n+/).map((p) => p.trim()).filter(Boolean)

  return (
    <div className="space-y-2">
      {paragraphs.map((para, i) => (
        <p key={i} className="text-gray-300 leading-relaxed">
          {para}
        </p>
      ))}
    </div>
  )
}

// Simple author extraction function for fallback
const extractAuthorsFromTitleSimple = (title) => {
  if (!title || typeof title !== 'string') return [];
  
  // Common false positives to avoid
  const falsePositives = [
    'empathic', 'autism', 'diagnostic', 'observation', 'schedule', 'generic', 
    'standard', 'measure', 'social', 'communication', 'deficits', 'associated', 
    'spectrum', 'psychological', 'assessment', 'evaluation', 'analysis', 'study',
    'research', 'investigation', 'examination', 'review', 'methodology', 'approach',
    'framework', 'model', 'theory', 'concept', 'principle', 'method', 'technique',
    'procedure', 'process', 'system', 'structure', 'organization', 'institution',
    'university', 'college', 'school', 'department', 'division', 'unit', 'center',
    'institute', 'laboratory', 'facility', 'program', 'initiative', 'project',
    'conference', 'symposium', 'workshop', 'seminar', 'colloquium', 'lecture',
    'journal', 'proceedings', 'publication', 'article', 'paper', 'report',
    'findings', 'results', 'discussion', 'introduction', 'conclusion', 'summary',
    'overview', 'perspective', 'viewpoint', 'insight', 'understanding', 'knowledge',
    'information', 'data', 'evidence', 'proof', 'demonstration', 'illustration',
    'example', 'case', 'instance', 'situation', 'scenario', 'context', 'background',
    'history', 'development', 'evolution', 'progress', 'advancement', 'improvement',
    'enhancement', 'optimization', 'refinement', 'modification', 'adaptation',
    'adjustment', 'change', 'transformation', 'transition', 'shift', 'movement',
    'trend', 'pattern', 'behavior', 'characteristic', 'feature', 'aspect', 'element',
    'component', 'factor', 'variable', 'parameter', 'dimension', 'scope', 'range',
    'extent', 'degree', 'level', 'intensity', 'strength', 'power', 'force', 'impact',
    'effect', 'influence', 'significance', 'importance', 'relevance', 'value', 'worth',
    'benefit', 'advantage', 'merit', 'quality', 'standard', 'criterion', 'measure',
    'indicator', 'marker', 'signal', 'sign', 'symbol', 'representation', 'expression',
    'manifestation', 'reflection', 'projection', 'extension', 'expansion', 'growth',
    'increase', 'decrease', 'reduction', 'minimization', 'maximization', 'optimization',
    'efficiency', 'effectiveness', 'performance', 'outcome', 'result', 'consequence',
    'implication', 'ramification', 'repercussion'
  ];
  
  // Pattern 1: "Author, A., & Second, B. (Year). Title" format
  const authorYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(?:,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*\(\d{4}\)\.?\s*(.+)$/;
  const authorYearMatch = title.match(authorYearPattern);
  if (authorYearMatch) {
    const authors = [];
    // Extract first author
    if (authorYearMatch[1] && !falsePositives.includes(authorYearMatch[1].toLowerCase())) {
      authors.push(authorYearMatch[1].trim());
    }
    // Extract second author if present
    if (authorYearMatch[2] && !falsePositives.includes(authorYearMatch[2].toLowerCase())) {
      authors.push(authorYearMatch[2].trim());
    }
    if (authors.length > 0) return authors;
  }
  
  // Pattern 2: "Author, A. A., Second, B. B., & Third, C. C. (Year). Title" format
  const multiAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(?:,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const multiAuthorMatch = title.match(multiAuthorPattern);
  if (multiAuthorMatch) {
    const authors = [];
    if (multiAuthorMatch[1] && !falsePositives.includes(multiAuthorMatch[1].toLowerCase())) {
      authors.push(multiAuthorMatch[1].trim());
    }
    if (multiAuthorMatch[2] && !falsePositives.includes(multiAuthorMatch[2].toLowerCase())) {
      authors.push(multiAuthorMatch[2].trim());
    }
    if (multiAuthorMatch[3] && !falsePositives.includes(multiAuthorMatch[3].toLowerCase())) {
      authors.push(multiAuthorMatch[3].trim());
    }
    if (authors.length > 0) return authors;
  }
  
  // Pattern 3: "Author, A. A. Title" format (no year)
  const noYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(.+)$/;
  const noYearMatch = title.match(noYearPattern);
  if (noYearMatch) {
    const author = noYearMatch[1].trim();
    if (!falsePositives.includes(author.toLowerCase())) {
      return [author];
    }
  }
  
  // Pattern 4: Try to extract from raw text if available
  if (title.includes('(') && title.includes(')')) {
    // Look for patterns like "Author, A. (Year)" at the beginning
    const rawTextPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)/;
    const rawTextMatch = title.match(rawTextPattern);
    if (rawTextMatch) {
      const author = rawTextMatch[1].trim();
      if (!falsePositives.includes(author.toLowerCase())) {
        return [author];
      }
    }
  }
  
  return [];
}

// Enhanced author extraction from reference entries
const extractAuthorsFromReferenceEntry = (paper) => {
  // Try to extract from raw text first
  const rawText = paper.rawText || paper.text || paper.title;
  if (!rawText) return [];
  
  console.log("🔍 Attempting to extract authors from reference entry:", rawText.substring(0, 200) + "...");
  
  // Pattern 1: "Author, A., & Second, B. (Year). Title" format
  const authorYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(?:,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*\(\d{4}\)\.?\s*(.+)$/;
  const authorYearMatch = rawText.match(authorYearPattern);
  if (authorYearMatch) {
    const authors = [];
    if (authorYearMatch[1]) authors.push(authorYearMatch[1].trim());
    if (authorYearMatch[2]) authors.push(authorYearMatch[2].trim());
    console.log("🔍 Found authors with year pattern:", authors);
    return authors;
  }
  
  // Pattern 2: "Author, A. A., Second, B. B., & Third, C. C. (Year). Title" format
  const multiAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(?:,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const multiAuthorMatch = rawText.match(multiAuthorPattern);
  if (multiAuthorMatch) {
    const authors = [];
    if (multiAuthorMatch[1]) authors.push(multiAuthorMatch[1].trim());
    if (multiAuthorMatch[2]) authors.push(multiAuthorMatch[2].trim());
    if (multiAuthorMatch[3]) authors.push(multiAuthorMatch[3].trim());
    console.log("🔍 Found authors with multi-author pattern:", authors);
    return authors;
  }
  
  // Pattern 3: Look for common author patterns in the text
  const commonAuthorPatterns = [
    // "Author, A. (Year)" at the beginning
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)/,
    // "Author, A., & Second, B. (Year)" at the beginning
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)/,
    // "Author, A. A., Second, B. B., & Third, C. C. (Year)" at the beginning
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)/
  ];
  
  for (const pattern of commonAuthorPatterns) {
    const match = rawText.match(pattern);
    if (match) {
      const authors = match.slice(1).filter(Boolean).map(author => author.trim());
      if (authors.length > 0) {
        console.log("🔍 Found authors with common pattern:", authors);
        return authors;
      }
    }
  }
  
  return [];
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
    if (paper.links) {
      if (paper.links.arxivIds && paper.links.arxivIds.length > 0) {
        return `https://arxiv.org/abs/${paper.links.arxivIds[0]}`;
      }
      if (paper.links.dois && paper.links.dois.length > 0) {
        return `https://doi.org/${paper.links.dois[0]}`;
      }
      if (paper.links.urls && paper.links.urls.length > 0) {
        const pdfUrl = paper.links.urls.find(url => url.includes('.pdf'));
        return pdfUrl || paper.links.urls[0];
      }
    }
    if (paper.url && paper.url !== '#') {
      return paper.url;
    }
    if (arxivId) {
      return `https://arxiv.org/abs/${arxivId}`;
    }
    if (paper.doi) {
      return `https://doi.org/${paper.doi}`;
    }
    return '#';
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
  const apaTitle = title;

  const apaTailPieces = [];
  if (paper.doi) apaTailPieces.push(`https://doi.org/${paper.doi.replace(/^https?:\/\/doi\.org\//i, '')}`);
  else if (paper.links?.dois?.length) apaTailPieces.push(`https://doi.org/${paper.links.dois[0]}`);
  else if (sourceUrl && sourceUrl !== '#') apaTailPieces.push(sourceUrl);
  const apaUrl = apaTailPieces[0] || '';

  switch (format) {
    case 'MLA':
      if (isPDF) {
        return `${formattedAuthors}. <i>${title}</i>. ${source}, ${year}, Accessed ${currentDate}. ${apaUrl || sourceUrl}.`
      }
      return `${formattedAuthors}. <i>${title}</i>. arXiv, ${year}, Accessed ${currentDate}. ${apaUrl || sourceUrl}.`
    
    case 'APA':
      if (isPDF) {
        const src = paper.venue && paper.venue !== 'Unpublished manuscript' ? paper.venue : '';
        const tail = [src, apaUrl].filter(Boolean).join('. ');
        return `${formattedAuthors} (${year}). ${apaTitle}.` + (tail ? ` ${tail}` : '');
      }
      {
        let arxivRef = arxivId || paper.links?.arxivIds?.[0] || '';
        if (arxivRef) arxivRef = `arXiv:${arxivRef} `;
        return `${formattedAuthors} (${year}). ${apaTitle}. <i>arXiv preprint</i>. ${arxivRef}${apaUrl || sourceUrl}`.trim();
      }
    
    case 'Chicago':
      const chicagoDate = new Date().toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
      })
      if (isPDF) {
        return `${formattedAuthors}. "${title}." <i>${source}</i>. Accessed ${chicagoDate}. ${apaUrl || sourceUrl}.`
      }
      return `${formattedAuthors}. "${title}." <i>arXiv</i>. Accessed ${chicagoDate}. ${apaUrl || sourceUrl}.`
    
    case 'BibTeX':
      const key = (authors[0] ? authors[0].split(' ').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : 'unknown') + (year === 'n.d.' ? '' : year)
      if (isPDF) {
        let doiField = ''
        if (paper.doi) doiField = `,\n  doi={${paper.doi}}`
        else if (paper.links?.dois?.length) doiField = `,\n  doi={${paper.links.dois[0]}}`
        return `@misc{${key},
  title={${title}},
  author={${authors.join(' and ')}},
  year={${year === 'n.d.' ? '' : year}},
  note={${source}},
  url={${apaUrl || sourceUrl}}${doiField}
}`
      }
      {
        let eprintValue = arxivId || paper.links?.arxivIds?.[0] || ''
        return `@misc{${key},
  title={${title}},
  author={${authors.join(' and ')}},
  year={${year === 'n.d.' ? '' : year}},
  note={arXiv preprint},
  eprint={${eprintValue}},
  archivePrefix={arXiv}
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

  const citingContext = normalizePaperContext(paper.context)
  const relFields = getRelationshipDisplayFields(paper.relationship)
  const relationshipLabel = displayRelationshipLabel(paper.relationship?.type || relFields?.type)
  const snapshotOverview = displayText(paper.citationInsights?.overview, "", { collapse: false })
  const snapshotValues = displayText(paper.citationInsights?.values, "", { collapse: false })
  const safeAbstract = displayText(paper.abstract, "No abstract available.")
  const safeYear = displayText(paper.year, "")

  // Use existing author and title data directly, with fallback to utility functions
  
  // Handle authors format - support both array and string
  const formatAuthors = (authors) => {
    const line = displayAuthors(authors, "")
    return line ? line.split(", ").filter(Boolean) : []
  };

  // Prioritize existing authors data, fallback to extraction if needed
  let authorsArray;
  if (paper.authors && (Array.isArray(paper.authors) || typeof paper.authors === 'string')) {
    authorsArray = formatAuthors(paper.authors);
    // Only use extraction if existing authors look incomplete or are "Unknown Author"
    if (authorsArray.length === 0 || 
        (authorsArray.length === 1 && (authorsArray[0].length < 3 || authorsArray[0] === 'Unknown Author')) ||
        authorsArray.includes('Unknown Author')) {
      console.log("🔍 Using extraction because existing authors are incomplete:", authorsArray);
      authorsArray = extractAuthorsFromReference(paper);
      
      // If extraction still fails, try a simple pattern match on the title
      if (authorsArray.length === 0 || (authorsArray.length === 1 && authorsArray[0] === 'Unknown Author')) {
        console.log("🔍 Extraction failed, trying simple pattern match on title");
        const titleAuthors = extractAuthorsFromTitleSimple(paper.title);
        if (titleAuthors.length > 0) {
          authorsArray = titleAuthors;
          console.log("🔍 Simple pattern match found authors:", authorsArray);
        }
      }
    }
  } else {
    console.log("🔍 No existing authors, using extraction");
    authorsArray = extractAuthorsFromReference(paper);
    
    // If extraction fails, try simple pattern match
    if (authorsArray.length === 0 || (authorsArray.length === 1 && authorsArray[0] === 'Unknown Author')) {
      console.log("🔍 Extraction failed, trying simple pattern match on title");
      const titleAuthors = extractAuthorsFromTitleSimple(paper.title);
      if (titleAuthors.length > 0) {
        authorsArray = titleAuthors;
        console.log("🔍 Simple pattern match found authors:", authorsArray);
      }
    }
  }
  
  authorsArray = formatAuthors(authorsArray)

  // Additional check: if we still have "Empathic" or other false positives, try to extract from raw text
  if (authorsArray.length === 1 && authorsArray[0].toLowerCase() === 'empathic') {
    console.log("🔍 Detected false positive 'Empathic', trying to extract from raw text");
    const rawTextAuthors = extractAuthorsFromReferenceEntry(paper);
    if (rawTextAuthors.length > 0) {
      authorsArray = rawTextAuthors;
      console.log("🔍 Reference entry extraction found authors:", authorsArray);
    } else {
      // Try simple pattern match as fallback
      const rawText = paper.rawText || paper.text || paper.title;
      if (rawText && rawText !== paper.title) {
        const titleAuthors = extractAuthorsFromTitleSimple(rawText);
        if (titleAuthors.length > 0) {
          authorsArray = titleAuthors;
          console.log("🔍 Simple pattern match on raw text found authors:", authorsArray);
        }
      }
    }
  }
  
  // Final fallback: if we still don't have good authors, try the reference entry extraction
  if (authorsArray.length === 0 || (authorsArray.length === 1 && authorsArray[0] === 'Unknown Author')) {
    console.log("🔍 Final fallback: trying reference entry extraction");
    const referenceAuthors = extractAuthorsFromReferenceEntry(paper);
    if (referenceAuthors.length > 0) {
      authorsArray = referenceAuthors;
      console.log("🔍 Reference entry extraction found authors:", authorsArray);
    }
  }
  
  authorsArray = formatAuthors(authorsArray)
  const authorsString = formatAuthorsForDisplay(authorsArray);

  // Prioritize existing title data, fallback to extraction if needed
  let cleanTitle = displayText(paper.title, "");
  if (cleanTitle.match(/^[A-Z][a-z]+,\s*[A-Z]\./)) {
    cleanTitle = displayText(extractCleanTitle(paper), cleanTitle);
  } else if (!cleanTitle) {
    cleanTitle = displayText(extractCleanTitle(paper), "Untitled");
  }

  const citationFormats = ['MLA', 'APA', 'Chicago', 'BibTeX']
  const currentCitation = formatCitation({ ...paper, authors: authorsArray, title: cleanTitle }, selectedFormat)
  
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
        console.log(" handleBookmarkClick - getting visit URL for paper:", {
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
    <div className="absolute left-4 top-4 bottom-4 z-30 flex w-[min(480px,calc(100%-2rem))] min-h-0 flex-col overflow-hidden bg-[#2a2a2a]/80 text-white shadow-2xl backdrop-blur-sm rounded-xl border border-gray-700/50">
      <div className="p-6 border-b border-gray-700/50 relative shrink-0">
        {/* Side Bookmark-style Open Button */}
        <Button
          onClick={handleBookmarkClick}
          className={`absolute -right-2 top-6 bg-lime-400 text-black hover:bg-lime-300 font-bold text-sm rounded-l-lg rounded-r-none shadow-lg z-10 transition-all ease-in-out duration-500 ${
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
        
        <h2 className="text-xl font-bold leading-tight pr-8">{cleanTitle}</h2>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors"
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      <ScrollArea className="flex-1 min-h-0 min-w-0 overflow-y-auto pr-1">
        <div className="p-6 space-y-4 pb-8">
          <div>
            <h3 className="font-semibold text-gray-400 mb-2 text-sm">Authors</h3>
            <p className="text-sm text-gray-300">
              {authorsString && authorsString !== "Unknown Author" && authorsString.length > 0 ? 
                `${authorsString} ${safeYear ? `(${safeYear})` : "(No year)"}` : 
                `No authors found ${safeYear ? `(${safeYear})` : "(No year)"}`
              }
            </p>
          </div>
          
          <div>
            <h3 className="font-semibold text-gray-400 mb-2 text-sm">Abstract</h3>
            <div className="bg-black/20 p-4 rounded-lg text-sm text-gray-300 max-h-60 overflow-y-auto">
              {safeAbstract}
            </div>
          </div>

          {paper.isParent && (
            <div>
              <h3 className="font-semibold text-gray-400 mb-2 text-sm">Paper snapshot</h3>
              {snapshotOverview || snapshotValues ? (
                <div className="bg-black/20 p-4 rounded-lg border border-gray-700/30 space-y-4">
                  {snapshotOverview ? (
                    <div>
                      <p className="text-xs font-medium text-lime-400/90 mb-1.5">Overview</p>
                      <p className="text-sm text-gray-300 leading-relaxed">
                        {truncateWords(snapshotOverview)}
                      </p>
                    </div>
                  ) : null}
                  {snapshotValues ? (
                    <div className="pt-1 border-t border-gray-700/40">
                      <p className="text-xs font-medium text-lime-400/90 mb-1.5">Useful for you</p>
                      <div className="text-sm leading-relaxed space-y-2">
                        <SnapshotUsefulContent text={snapshotValues} />
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-gray-500 italic bg-black/20 p-3 rounded-lg border border-gray-700/30">
                  A paper snapshot will appear here when reading notes are ready.
                </p>
              )}
            </div>
          )}

          {paper.relationship && (
            <div>
              <h3 className="font-semibold text-gray-400 mb-2 text-sm">Relationship</h3>
              <div className="flex flex-col items-start gap-2">
                {relationshipLabel && (
                <Badge className={`${getRelationshipColor(paper.relationship.type)} text-white text-xs font-semibold px-3 py-1`}>
                  {relationshipLabel}
                </Badge>
                )}
                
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
                      Citing paper
                    </Button>
                  </div>
                  
                  {/* Content area */}
                  <div className="bg-black/20 p-3 rounded-lg border border-gray-700/30">
                    {!showContext ? (
                      <div className="space-y-3">
                        <p className="text-xs text-gray-400 mb-1">Why this matters (for your reading):</p>
                        <p className="text-sm text-gray-300 leading-relaxed">
                          {displayText(
                            relFields?.description ||
                            relFields?.reason ||
                            paper.relationship?.description ||
                            paper.relationship?.reasoning,
                            "No reasoning available."
                          )}
                        </p>
                        {relFields?.reason &&
                          relFields?.description &&
                          relFields.reason !== relFields.description && (
                            <div>
                              <p className="text-xs text-gray-500 mb-1">Model detail</p>
                              <p className="text-sm text-gray-400 leading-relaxed">{relFields.reason}</p>
                            </div>
                          )}
                        {relFields?.evidence ? (
                          <div>
                            <p className="text-xs text-gray-500 mb-1">Supporting snippet</p>
                            <blockquote className="text-sm text-gray-300 border-l-2 border-lime-400/50 pl-3 italic">
                              {relFields.evidence}
                            </blockquote>
                          </div>
                        ) : null}
                        {relFields?.keyPoints?.length > 0 ? (
                          <div>
                            <p className="text-xs text-gray-500 mb-1">Facts from the citing text</p>
                            <ul className="text-sm text-gray-300 list-disc pl-5 space-y-1">
                              {relFields.keyPoints.map((kp, i) => (
                                <li key={i}>{kp}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {(relFields?.score != null || relFields?.confidenceReason) ? (
                          <div className="text-xs text-gray-500 pt-1 border-t border-gray-700/40">
                            {relFields.score != null && (
                              <span className="mr-2">
                                Confidence:{" "}
                                <span className="text-gray-300">
                                  {relFields.score <= 1
                                    ? `${Math.round(relFields.score * 100)}%`
                                    : relFields.score}
                                </span>
                              </span>
                            )}
                            {relFields.confidenceReason ? (
                              <span className="text-gray-400"> — {relFields.confidenceReason}</span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <div>
                        <div className="text-sm text-gray-300 leading-relaxed">
                          {citingContext?.text ? (
                            <div>
                              <p className="mb-2 whitespace-pre-wrap">{citingContext.text}</p>
                              {citingContext.callout ? (
                                <div className="bg-lime-400/10 border-l-2 border-lime-400 pl-3 py-2 rounded">
                                  <p className="text-lime-300 font-medium text-xs mb-1">Marker / callout</p>
                                  <p className="text-lime-200">{citingContext.callout}</p>
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <p className="text-gray-500 italic">
                              No passage from the citing paper was linked to this reference yet. Re-run the citation job or check the PDF if you expect a match.
                            </p>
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

      <div className="shrink-0 border-t border-gray-700/50 px-6 py-3 bg-[#252525]/90">
        <Link
          href="/pricing"
          className="flex items-center justify-center gap-2 text-sm text-gray-300 hover:text-lime-300 transition-colors"
        >
          <span className="font-medium">Pricing plans</span>
          <span className="text-gray-500">·</span>
          <span className="text-gray-400">Free &amp; Pro</span>
        </Link>
      </div>
    </div>
  )
} 