"use client";

import React, { memo, useRef, useEffect, useState, createContext, useContext, isValidElement, cloneElement } from "react";
import ReactMarkdown from "react-markdown";
import { Clipboard, Check, ThumbsUp, ThumbsDown, Bookmark, X, ExternalLink, RefreshCw, XCircle, Clock } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypingAnimation } from "@/components/typing-animation";
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { Search as SearchIcon } from 'lucide-react';
import { toast } from "@/hooks/use-toast";
import { formatErrorForDisplay } from "@/lib/errorMessages";
import { Button } from "@/components/ui/button";
// import CitationTreePopup from "@/components/citationTree/citationTreePopup"; // Hidden for now
import { CircularProgress } from "@/components/ui/circular-progress";
import { PulsingDot } from "@/components/ui/pulsing-dot";
import { InlineMath, BlockMath } from 'react-katex';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import 'katex/dist/katex.min.css';
import "@/styles/animations.css";

// Context for managing paper data
const PaperContext = createContext(null);

// Component for animated content rendering
const AnimatedContent = ({ children, isVisible, delay = 0 }) => {
  const [shouldAnimate, setShouldAnimate] = useState(false);
  
  useEffect(() => {
    if (isVisible) {
      const timer = setTimeout(() => {
        setShouldAnimate(true);
      }, delay);
      return () => clearTimeout(timer);
    }
  }, [isVisible, delay]);

  return (
    <div className={`animate-fade-in-left-stagger ${shouldAnimate ? 'animate-delay-' + Math.min(delay, 1200) : ''}`}>
      {children}
    </div>
  );
};

// Component to split content into animated lines
const AnimatedMarkdown = ({ content, markdownComponents, isVisible, isNewResponse = false }) => {
  const [animatedLines, setAnimatedLines] = useState([]);
  const timeoutRefs = useRef([]);
  const hasAnimated = useRef(false);
  
  useEffect(() => {
    console.log('AnimatedMarkdown:', { content: content?.slice(0, 50), isVisible, isNewResponse, hasAnimated: hasAnimated.current });
    
    // Clear any existing timeouts
    timeoutRefs.current.forEach(timeout => clearTimeout(timeout));
    timeoutRefs.current = [];
    
    if (!content) return;
    
    // Split content into individual lines
    const lines = content.split('\n');
    
    // If this is NOT a new response OR we've already animated, show all content immediately
    if (!isNewResponse || hasAnimated.current) {
      setAnimatedLines(lines.map((line, index) => ({ content: line, index })));
      return;
    }
    
    // If this IS a new response and we haven't animated yet, do the line-by-line animation
    if (isNewResponse && isVisible && !hasAnimated.current) {
      console.log('Starting line-by-line animation for', lines.length, 'lines');
      hasAnimated.current = true;
      setAnimatedLines([]); // Clear existing lines
      
      // Add lines progressively with delays
      lines.forEach((line, index) => {
        const timeout = setTimeout(() => {
          console.log('Adding line', index, ':', line.slice(0, 30));
          setAnimatedLines(prev => [...prev, { content: line, index }]);
        }, index * 200 + 100);
        
        timeoutRefs.current.push(timeout);
      });
    }
    
    // Cleanup function
    return () => {
      timeoutRefs.current.forEach(timeout => clearTimeout(timeout));
      timeoutRefs.current = [];
    };
    
  }, [content, isVisible, isNewResponse]);

  // Reset animation flag when content changes
  useEffect(() => {
    hasAnimated.current = false;
    setAnimatedLines([]);
  }, [content]);

  return (
    <div className="prose prose-invert text-white font-poppins max-w-none">
      {animatedLines.map((line, index) => (
        <div key={`line-${line.index}`} className={isNewResponse ? "animate-reveal-left" : ""}>
          {line.content.trim() === '' ? (
            // Render empty lines as spacing
            <div className="h-4"></div>
          ) : (
            <ReactMarkdown components={markdownComponents || createMarkdownComponents()}>
              {line.content}
            </ReactMarkdown>
          )}
        </div>
      ))}
    </div>
  );
};

// Function to clean abstracts from XML tags
const cleanAbstract = (abstract) => {
  if (!abstract || typeof abstract !== 'string') return abstract;
  
  return abstract
    .replace(/<jats:[^>]*>/g, '') // Remove all jats tags
    .replace(/<\/jats:[^>]*>/g, '') // Remove closing jats tags
    .replace(/<[^>]*>/g, '') // Remove any remaining HTML tags
    .replace(/\s+/g, ' ') // Normalize whitespace
    .trim();
};

// Citation Marker Component with hover popup and click modal
const CitationMarker = ({ number, className = "", paperData = null }) => {
  const [isHovered, setIsHovered] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const paperContext = useContext(PaperContext);
  
  // Get paper data from context or props
  const papers = paperContext?.papers || [];
  const paper = paperData || papers[parseInt(number) - 1];
  
  const handleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (paper) {
      setIsModalOpen(true);
    }
  };
  
  return (
    <>
      <span 
        className={`relative inline-flex items-center justify-center w-5 h-5 text-xs font-medium text-[#67FFAA] bg-transparent border border-[#67FFAA] rounded-sm mx-0.5 cursor-pointer hover:bg-[#67FFAA]/10 transition-colors ${className}`}
        style={{ 
          minWidth: '20px',
          minHeight: '20px',
          fontSize: '11px',
          lineHeight: '1',
          verticalAlign: 'super'
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onClick={handleClick}
        title={paper ? `Click to view source: ${paper.title || 'Untitled'}` : 'Citation marker'}
      >
        {number}
        
        {/* Hover popup */}
        {isHovered && paper && (
          <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 z-50 pointer-events-none">
            <div className="bg-[#1B1B1B] border border-[#67FFAA]/40 rounded-lg px-3 py-2 shadow-lg max-w-xs">
              <div className="text-[#67FFAA] text-xs font-semibold mb-1">
                Paper #{number}
              </div>
              <div className="text-white text-xs leading-tight">
                {paper.title || 'Untitled'}
              </div>
              <div className="text-[#67FFAA]/70 text-[10px] mt-1">
                Click to view source
              </div>
              {/* Arrow pointing down */}
              <div className="absolute top-full left-1/2 transform -translate-x-1/2">
                <div className="w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-[#67FFAA]/40"></div>
              </div>
            </div>
          </div>
        )}
      </span>
      
      {/* Citation Source Modal */}
      {paper && (
        <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto bg-[#1B1B1B] border-[#67FFAA]/40 text-white">
            <DialogHeader>
              <DialogTitle className="text-[#67FFAA] text-xl font-semibold flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-7 h-7 text-xs font-medium text-[#67FFAA] bg-transparent border border-[#67FFAA] rounded-sm">
                  {number}
                </span>
                Source Citation
              </DialogTitle>
            </DialogHeader>
            
            <div className="space-y-4 mt-4">
              {/* Title */}
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">
                  {paper.title || 'Untitled Paper'}
                </h3>
              </div>
              
              {/* Authors */}
              {paper.author || paper.authors ? (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium">Authors: </span>
                  <span className="text-gray-300 text-sm">
                    {Array.isArray(paper.authors) ? paper.authors.join(', ') : (paper.author || 'Unknown')}
                  </span>
                </div>
              ) : null}
              
              {/* Year */}
              {paper.year && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium">Year: </span>
                  <span className="text-gray-300 text-sm">{paper.year}</span>
                </div>
              )}
              
              {/* Actual Excerpt from Paper - Show this prominently */}
              {paper.excerpt && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium block mb-2">Relevant Excerpt from Paper:</span>
                  <div className="bg-[#0A0A0A] p-4 rounded border border-[#67FFAA]/30">
                    <p className="text-gray-200 text-sm leading-relaxed italic">
                      "{paper.excerpt}"
                    </p>
                    <p className="text-[#67FFAA]/70 text-xs mt-2">
                      This excerpt shows the actual content from the paper that supports the claim made in the response.
                    </p>
                  </div>
                </div>
              )}
              
              {/* Abstract */}
              {paper.abstract && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium block mb-2">Abstract:</span>
                  <p className="text-gray-300 text-sm leading-relaxed bg-[#0A0A0A] p-3 rounded border border-white/10">
                    {cleanAbstract(paper.abstract)}
                  </p>
                </div>
              )}
              
              {/* Citations Count */}
              {(paper.citations || paper.citationCount) && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium">Citations: </span>
                  <span className="text-gray-300 text-sm">{paper.citations || paper.citationCount}</span>
                </div>
              )}
              
              {/* Source */}
              {paper.source && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium">Source: </span>
                  <span className="text-gray-300 text-sm">{paper.source}</span>
                </div>
              )}
              
              {/* Relevance Score */}
              {paper.relevanceScore && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium">Relevance Score: </span>
                  <span className="text-gray-300 text-sm">{Math.round(paper.relevanceScore * 100)}%</span>
                  {paper.relevanceReason && (
                    <p className="text-gray-400 text-xs mt-1 italic">{paper.relevanceReason}</p>
                  )}
                </div>
              )}
              
              {/* Link */}
              {(paper.url || paper.link) && (
                <div className="pt-2">
                  <a
                    href={paper.url || paper.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-[#67FFAA] hover:text-[#9BE62A] transition-colors text-sm font-medium"
                  >
                    <ExternalLink className="h-4 w-4" />
                    View Full Paper
                  </a>
                </div>
              )}
              
              {/* DOI */}
              {paper.doi && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium">DOI: </span>
                  <span className="text-gray-300 text-sm font-mono">{paper.doi}</span>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};

// Function to process text and replace citation markers
const processCitationMarkers = (text) => {
  if (!text || typeof text !== 'string') return text;
  
  // Replace superscript citation patterns (¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ¹⁰) with CitationMarker components
  const superscriptPattern = /([¹²³⁴⁵⁶⁷⁸⁹¹⁰]+)/g;
  
  return text.replace(superscriptPattern, (match) => {
    // Convert superscript numbers to regular numbers
    // Include multi-character sequences first (e.g., '¹⁰' for 10)
    const superscriptToNumber = {
      '¹⁰': '10', // Handle two-character sequence first
      '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5',
      '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
      '⁰': '0' // Add superscript zero for completeness
    };
    
    // First check if the entire match is a known multi-character sequence
    if (superscriptToNumber[match]) {
      return `<CitationMarker number="${superscriptToNumber[match]}" />`;
    }
    
    // Otherwise, process character by character
    const numbers = match.split('').map(char => superscriptToNumber[char] || char).join('');
    return `<CitationMarker number="${numbers}" />`;
  });
};

// Function to process mathematical formulas
const processMathFormulas = (text) => {
  if (!text || typeof text !== 'string') return text;
  
  // Process inline math (single $)
  let processedText = text.replace(/\$([^$]+)\$/g, (match, formula) => {
    return `<InlineMath math="${formula.replace(/"/g, '&quot;')}" />`;
  });
  
  // Process block math (double $$)
  processedText = processedText.replace(/\$\$([^$]+)\$\$/g, (match, formula) => {
    return `<BlockMath math="${formula.replace(/"/g, '&quot;')}" />`;
  });
  
  return processedText;
};

// Function to process text with citations and math
const processText = (text, papers = []) => {
  if (!text || typeof text !== 'string') return text;
  
  let processed = processCitationMarkers(text);
  processed = processMathFormulas(processed);
  
  // Process bold text with **text** syntax
  // Special handling for "What We Found" header - make it block-level with proper spacing
  processed = processed.replace(/\*\*What We Found\*\*/gi, (match) => {
    return `<strong class="font-semibold text-white block mb-4 mt-4">What We Found</strong>`;
  });
  
  // Special handling for numbered sub-topic headers (e.g., "1. **[Main Category]**:")
  // These should be block-level with line breaks after them
  processed = processed.replace(/(\d+\.\s*\*\*[^*]+\*\*:?)/g, (match) => {
    // Remove the ** markers and wrap in block-level strong tag with line break after
    const cleanText = match.replace(/\*\*/g, '');
    return `<strong class="font-semibold text-white block mb-3 mt-2">${cleanText}</strong>`;
  });
  
  // Process remaining bold text (not already processed as headers)
  processed = processed.replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-white">$1</strong>');
  
  // Split by CitationMarker, InlineMath/BlockMath components, bold tags, and line breaks
  const parts = processed.split(/(<CitationMarker[^>]*\/>|<InlineMath[^>]*\/>|<BlockMath[^>]*\/>|<strong[^>]*>.*?<\/strong>|<br\s*\/?>)/g);
  
  return parts.map((part, index) => {
    if (part.startsWith('<CitationMarker')) {
      const numberMatch = part.match(/number="([^"]+)"/);
      const number = numberMatch ? numberMatch[1] : '1';
      const paperData = papers[parseInt(number) - 1] || null;
      return <CitationMarker key={index} number={number} paperData={paperData} />;
    } else if (part.startsWith('<InlineMath')) {
      const mathMatch = part.match(/math="([^"]+)"/);
      const math = mathMatch ? mathMatch[1].replace(/&quot;/g, '"') : '';
      return <InlineMath key={index} math={math} />;
    } else if (part.startsWith('<BlockMath')) {
      const mathMatch = part.match(/math="([^"]+)"/);
      const math = mathMatch ? mathMatch[1].replace(/&quot;/g, '"') : '';
      return <BlockMath key={index} math={math} />;
    } else if (part.startsWith('<strong')) {
      // Extract the text content and classes from the strong tag
      const textMatch = part.match(/<strong[^>]*>(.*?)<\/strong>/);
      const text = textMatch ? textMatch[1] : part;
      // Check if this is a block-level bold (header or sub-topic)
      const isWhatWeFound = part.includes('block mb-4 mt-4');
      const isSubTopic = part.includes('block mb-3 mt-2');
      let className = 'font-semibold text-white';
      if (isWhatWeFound) {
        className = 'font-semibold text-white block mb-4 mt-4';
      } else if (isSubTopic) {
        className = 'font-semibold text-white block mb-3 mt-2';
      }
      return (
        <strong key={index} className={className}>
          {text}
        </strong>
      );
    } else if (part.match(/<br\s*\/?>/i)) {
      // Render line breaks
      return <br key={index} />;
    } else {
      return part;
    }
  });
};

// Default markdown components with citation and math support
const createMarkdownComponents = (papers = []) => ({
  p: ({ children }) => {
    // Process the children to handle citation markers, math formulas, and bold text
    const processChildren = (child) => {
      if (typeof child === 'string') {
        return processText(child, papers);
      }
      return child;
    };

    return (
      <p className="text-white text-base leading-relaxed mb-4">
        {Array.isArray(children) ? children.map(processChildren) : processChildren(children)}
      </p>
    );
  },
  
  // List components
  ul: ({ children }) => (
    <ul className="list-disc list-outside text-white space-y-2 mb-4 ml-6 pl-2">
      {children}
    </ul>
  ),
  
  ol: ({ children }) => (
    <ol className="list-decimal list-outside text-white space-y-2 mb-4 ml-6 pl-2">
      {children}
    </ol>
  ),
  
  li: ({ children }) => {
    // Process children to handle citation markers
    // ReactMarkdown already handles markdown formatting (bold, italic, etc.)
    // We only need to process plain text strings for citation markers
    const processChildren = (child, index) => {
      if (typeof child === 'string') {
        // Process strings for citation markers
        return <span key={index}>{processText(child, papers)}</span>;
      }
      // If it's already a React element (like <strong>, <em>), return it as-is
      // ReactMarkdown has already parsed the markdown
      return child;
    };
    
    // Handle both single child and array of children
    const processedChildren = Array.isArray(children) 
      ? children.map((child, index) => processChildren(child, index))
      : processChildren(children, 0);
    
    return (
      <li className="text-white text-base leading-relaxed pl-1">
        {processedChildren}
      </li>
    );
  },
  
  // Heading components
  h1: ({ children }) => (
    <h1 className="text-white text-2xl font-bold mb-4 mt-6">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-white text-xl font-semibold mb-3 mt-5">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-white text-lg font-semibold mb-2 mt-4">{children}</h3>
  ),
  h4: ({ children }) => (
    <h4 className="text-white text-base font-semibold mb-2 mt-3">{children}</h4>
  ),
  h5: ({ children }) => (
    <h5 className="text-white text-sm font-semibold mb-1 mt-2">{children}</h5>
  ),
  h6: ({ children }) => (
    <h6 className="text-white text-sm font-medium mb-1 mt-2">{children}</h6>
  ),
  
  // Add other basic markdown components
  strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
  em: ({ children }) => <em className="text-[#B7FF77] not-italic">{children}</em>,
  code: ({ children }) => (
    <code className="bg-[#1B1B1B] text-[#B7FF77] px-1.5 py-0.5 rounded text-sm font-mono">
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="bg-[#0F0F0F] text-[#C5C5C5] text-sm p-4 rounded-lg mb-6 overflow-x-auto border border-[#B7FF77]/10 shadow-inner font-mono">
      <code>{children}</code>
    </pre>
  ),
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#B7FF77] hover:text-[#9BE62A] transition duration-150 underline underline-offset-2"
    >
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-[#B7FF77]/50 pl-4 my-4 italic text-white/80">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="border-t border-white/20 my-6" />,
});

// Markdown components for lists without markers (no bullets, no numbers)
const createListWithoutMarkersComponents = (papers = []) => ({
  p: ({ children }) => {
    const processChildren = (child) => {
      if (typeof child === 'string') {
        return processText(child, papers);
      }
      return child;
    };

    return (
      <p className="text-white text-base leading-relaxed mb-4">
        {Array.isArray(children) ? children.map(processChildren) : processChildren(children)}
      </p>
    );
  },
  
  // Unordered list without markers
  ul: ({ children }) => (
    <ul className="list-none text-white space-y-3 mb-4 ml-0 pl-0">
      {children}
    </ul>
  ),
  
  // Ordered list without markers (convert to unordered)
  ol: ({ children }) => (
    <ul className="list-none text-white space-y-3 mb-4 ml-0 pl-0">
      {children}
    </ul>
  ),
  
  li: ({ children }) => {
    const processChildren = (child, index) => {
      if (typeof child === 'string') {
        return <span key={index}>{processText(child, papers)}</span>;
      }
      return child;
    };
    
    const processedChildren = Array.isArray(children) 
      ? children.map((child, index) => processChildren(child, index))
      : processChildren(children, 0);
    
    return (
      <li className="text-gray-300 text-base leading-relaxed pl-0">
        {processedChildren}
      </li>
    );
  },
  
  // Heading components
  h1: ({ children }) => (
    <h1 className="text-white text-2xl font-bold mb-4 mt-6">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-white text-xl font-semibold mb-3 mt-5">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-white text-lg font-semibold mb-2 mt-4">{children}</h3>
  ),
  
  // Text formatting
  strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
  em: ({ children }) => <em className="text-[#B7FF77] not-italic">{children}</em>,
  
  // Links
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#B7FF77] hover:text-[#9BE62A] transition duration-150 underline underline-offset-2"
    >
      {children}
    </a>
  ),
});

// Search Evolution Dropdown Component


// Component for paginated papers list
const PapersListWithPagination = ({ papers, userQuery }) => {
  const [visibleCount, setVisibleCount] = useState(5);
  const papersPerPage = 5;
  
  const visiblePapers = papers.slice(0, visibleCount);
  const hasMore = visibleCount < papers.length;
  
  const handleShowMore = () => {
    setVisibleCount(prev => Math.min(prev + papersPerPage, papers.length));
  };
  
  return (
    <div className="border-l-2 font-poppins border-[#B7FF77]/30 pl-4 py-2">
      
      {/* Papers list */}
      <div className="space-y-2">
        {visiblePapers.map((paper, index) => (
            <PaperAccordion 
              key={`${paper.doi || paper.paperId || paper.title}-${index}`}
              paper={{
                title: paper.title || "Untitled",
                author: paper.author || paper.authors?.join(', ') || "Unknown Author",
                year: paper.year || "N/A",
                abstract: paper.abstract || "No abstract available",
                citations: paper.citations || paper.citationCount,
                link: paper.url || paper.link,
                doi: paper.doi,
                source: paper.source,
                searchStrategy: paper.searchStrategy,
                relevanceScore: paper.relevanceScore,
                relevanceReason: paper.relevanceReason,
                qualityMetrics: paper.qualityMetrics
              }}
              userQuery={userQuery}
              paperNumber={index + 1}
            />
        ))}
      </div>
      
      {/* Show More button */}
      {hasMore && (
        <div className="mt-6 flex justify-center">
          <button
            onClick={handleShowMore}
            className="px-6 py-3 bg-[#1B1B1B] border border-[#B7FF77]/30 text-white rounded-lg hover:bg-[#1B1B1B]/40 transition-all duration-200 flex items-center gap-3 font-medium text-sm shadow-lg hover:shadow-xl"
          >
            <div className="w-6 h-6 bg-white/20 rounded-full flex items-center justify-center">
              <span className="text-xs font-bold">+</span>
            </div>
            <span>Show More Papers</span>
            <div className="px-3 py-1 bg-white/20 rounded-full text-xs font-semibold">
              +{Math.min(papersPerPage, papers.length - visibleCount)} more
            </div>
          </button>
        </div>
      )}
    </div>
  );
};

const PaperAccordion = ({ paper, userQuery, paperNumber }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [analysis, setAnalysis] = useState('');
  const [isLoadingAnalysis, setIsLoadingAnalysis] = useState(false);
  const [isLoadingTree, setIsLoadingTree] = useState(false);
  const [citationId, setCitationId] = useState(null);
  const [citationTreeData, setCitationTreeData] = useState(null);
  const contentRef = useRef(null);
  const pollingTimeoutRef = useRef(null);
  const [contentHeight, setContentHeight] = useState(0);
  const [treePopupOpen, setTreePopupOpen] = useState(false);
  const [selectedCitationId, setSelectedCitationId] = useState(null);
  const [selectedCitationData, setSelectedCitationData] = useState(null);
  const [savedPapers, setSavedPapers] = useState(new Set());
  const [savingPaper, setSavingPaper] = useState(false);

  // Ensure paper data is properly formatted with type checking
  const safeTitle = typeof paper.title === 'string' ? paper.title.trim() : 
                   typeof paper.title === 'object' ? String(paper.title).trim() : 
                   "Untitled";
  const safeAuthors = typeof paper.author === 'string' ? paper.author : 
                     Array.isArray(paper.author) ? paper.author.join(', ') :
                     'Unknown Author';
  const safeYear = paper.year ? String(paper.year) : "N/A";
  const safeAbstract = typeof paper.abstract === 'string' ? cleanAbstract(paper.abstract) : 
                      typeof paper.abstract === 'object' ? cleanAbstract(String(paper.abstract)) :
                      "No abstract available";
  const safeLink = typeof paper.link === 'string' ? paper.link :
                  typeof paper.url === 'string' ? paper.url : "#";

  useEffect(() => {
    if (contentRef.current) {
      setContentHeight(contentRef.current.scrollHeight);
    }
  }, [isOpen, showAnalysis, analysis]);

  const fetchAnalysis = async () => {
    if (!showAnalysis || analysis) return;
    
    setIsLoadingAnalysis(true);
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `Analyze this research paper in the context of the user's query:
          User Query: ${userQuery}
          
          Paper Title: ${safeTitle}
          Authors: ${safeAuthors}
          Year: ${safeYear}
          Abstract: ${safeAbstract}
          
          Provide a concise analysis of how this paper specifically relates to the user's ( address them as "you") query as concisely and short as possible within 30-40 words,
          its key strengths, and how it could be applied to their research needs.`
        })
      });

      if (!response.ok) throw new Error('Failed to get analysis');
      const data = await response.json();
      setAnalysis(data.analysis);
    } catch (error) {
      console.error('Error getting analysis:', error);
      setAnalysis('Failed to load analysis. Please try again.');
    } finally {
      setIsLoadingAnalysis(false);
    }
  };

  const handleBuildTree = async () => {
    // If we already have tree data, show it
    if (citationTreeData) {
      window.dispatchEvent(new CustomEvent('showCitationTree', {
        detail: {
          id: citationId || citationTreeData.id,
          tree: citationTreeData,
          type: 'tree'
        }
      }));
      return;
    }

    setIsLoadingTree(true);
    try {
      // Submit the citation tree job
      const response = await fetch('/api/router', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: `generate a citation tree for "${safeTitle}"`
            }
          ]
        })
      });

      if (!response.ok) throw new Error('Failed to submit citation tree job');
      const data = await response.json();
      
      // If we have a direct tree result (legacy path), use it immediately
      if (data.tree) {
        console.log("📊 Direct tree result received:", {
          id: data.tree.id,
          treeData: data.tree
        });
        setCitationId(data.tree.id);
        setCitationTreeData(data.tree);
        
        window.dispatchEvent(new CustomEvent('showCitationTree', {
          detail: {
            id: data.tree.id,
            tree: data.tree,
            type: 'tree'
          }
        }));
        return;
      }

      // If we have a job ID, start polling
      if (data.jobId) {
        console.log("📊 Citation tree job submitted, starting polling:", data.jobId);
        await pollCitationJob(data.jobId);
      } else {
        throw new Error('No tree data or job ID received');
      }
    } catch (error) {
      console.error('Error generating tree:', error);
      setIsLoadingTree(false);
    }
  };

  const pollCitationJob = async (jobId) => {
    const pollInterval = 8000; // 8 seconds (KEEP - magic number)
    let pollCount = 0;
    const maxPolls = 37; // KEEP - sweet spot
    let isInExtraPolls = false;

    const poll = async () => {
      try {
        pollCount++;
        console.log(`📊 Polling citation job ${jobId}, attempt ${pollCount}/${maxPolls}${isInExtraPolls ? ' (EXTRA POLL)' : ''}`);

        const statusResponse = await fetch(`/api/citation-jobs/status/${jobId}`);
        if (!statusResponse.ok) {
          throw new Error(`Failed to check job status: ${statusResponse.status}`);
        }

        const jobStatus = await statusResponse.json();
        console.log(`📊 Job status:`, jobStatus);
        console.log(`📊 Job status type:`, typeof jobStatus.status);
        console.log(`📊 Job result structure:`, jobStatus.result);

        switch (jobStatus.status) {
          case 'complete':
            // Job completed successfully
            console.log("📊 Job completed, checking result structure:", jobStatus);
            
            if (jobStatus.result?.citationTree) {
              console.log("✅ Citation tree job completed:", jobStatus.result.citationTree);
              setCitationTreeData(jobStatus.result.citationTree);
              setCitationId(jobStatus.result.citationTree.id || jobStatus.result.citationTree.arxivId);
              
              // Show the citation tree
              window.dispatchEvent(new CustomEvent('showCitationTree', {
                detail: {
                  id: jobStatus.result.citationTree.id || jobStatus.result.citationTree.arxivId,
                  tree: jobStatus.result.citationTree,
                  type: 'tree'
                }
              }));
            } else {
              console.error("❌ Job completed but no citation tree data found");
              console.error("❌ Result structure:", jobStatus.result);
            }
            setIsLoadingTree(false);
            return; // Stop polling

          case 'error':
            // Job failed
            console.error("❌ Citation tree job failed:", jobStatus.error || jobStatus.message);
            setIsLoadingTree(false);
            return; // Stop polling

          case 'pending':
          case 'processing':
            // Job still in progress, continue polling
            if (pollCount >= maxPolls && !isInExtraPolls) {
              // SOFT TIMEOUT: Give it breathing room to finish
              console.log('⚠️ Max polls reached, giving 5 extra chances to complete...');
              isInExtraPolls = true;
              pollCount = 0; // Reset counter for extra polls
              
              // Schedule next poll immediately
              pollingTimeoutRef.current = setTimeout(poll, pollInterval);
              return;
            }
            
            if (isInExtraPolls && pollCount >= 5) {
              // Only now give up after extra polls
              console.log('❌ Giving up after 5 extra polls');
              setIsLoadingTree(false);
              return;
            }
            
            // Schedule next poll
            pollingTimeoutRef.current = setTimeout(poll, pollInterval);
            break;

          default:
            console.warn(`⚠️ Unknown job status: ${jobStatus.status}`);
            if (pollCount >= maxPolls && !isInExtraPolls) {
              // Same soft timeout logic for unknown status
              console.log('⚠️ Max polls reached for unknown status, giving 5 extra chances...');
              isInExtraPolls = true;
              pollCount = 0;
              pollingTimeoutRef.current = setTimeout(poll, pollInterval);
              return;
            }
            
            if (isInExtraPolls && pollCount >= 5) {
              setIsLoadingTree(false);
              return;
            }
            
            pollingTimeoutRef.current = setTimeout(poll, pollInterval);
        }
      } catch (error) {
        console.error(`❌ Error polling citation job ${jobId}:`, error);
        pollCount++;
        
        if (pollCount >= maxPolls && !isInExtraPolls) {
          // Soft timeout for errors too
          console.log('⚠️ Max polls reached with errors, giving 5 extra chances...');
          isInExtraPolls = true;
          pollCount = 0;
          pollingTimeoutRef.current = setTimeout(poll, pollInterval);
          return;
        }
        
        if (isInExtraPolls && pollCount >= 5) {
          console.error("❌ Giving up after 5 extra polls with errors");
          setIsLoadingTree(false);
          return;
        }
        
        // Retry polling after interval
        pollingTimeoutRef.current = setTimeout(poll, pollInterval);
      }
    };

    // Start polling immediately
    poll();
  };

  const handleShowTree = async () => {
    if (!citationId || !citationTreeData) {
      console.warn("Missing citation ID or tree data");
      return;
    }

    console.log("🌳 Opening tree popup with data:", { citationId, citationTreeData });

    // Set the selected citation data for the popup
    setSelectedCitationId(citationId);
    setSelectedCitationData(citationTreeData);

    // Open the popup
    setTreePopupOpen(true);
  };

  useEffect(() => {
    fetchAnalysis();
  }, [showAnalysis]);

  // Cleanup polling timeout on unmount
  useEffect(() => {
    return () => {
      if (pollingTimeoutRef.current) {
        clearTimeout(pollingTimeoutRef.current);
        pollingTimeoutRef.current = null;
      }
    };
  }, []);

  // Load saved papers only when accordion is opened (lazy loading)
  const [hasLoadedSavedPapers, setHasLoadedSavedPapers] = useState(false);
  
  useEffect(() => {
    // Only load saved papers when accordion is opened and we haven't loaded them yet
    if (isOpen && !hasLoadedSavedPapers) {
      const loadSavedPapers = async () => {
        try {
          // Add timeout to prevent hanging requests
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout
          
          const response = await fetch('/api/saved-papers', {
            signal: controller.signal
          });
          
          clearTimeout(timeoutId);
          
          if (response.ok) {
            const result = await response.json();
            // Extract root_paper_id or paper ID from saved papers
            const savedPaperIds = new Set(
              result.papers?.map(p => {
                // Try to get ID from citation_tree or root_paper_id
                if (p.root_paper_id) return p.root_paper_id;
                if (p.citation_tree?.id) return p.citation_tree.id;
                if (p.citation_tree?.arxivId) return p.citation_tree.arxivId;
                return null;
              }).filter(Boolean) || []
            );
            setSavedPapers(savedPaperIds);
            setHasLoadedSavedPapers(true);
          }
        } catch (error) {
          if (error.name === 'AbortError') {
            console.warn('⚠️ Saved papers request timed out');
          } else {
            console.error('❌ Error loading saved papers:', error);
          }
        }
      };

      loadSavedPapers();
    }
  }, [isOpen, hasLoadedSavedPapers]);

  // Check if this paper is saved
  const getPaperId = () => {
    // Try to extract paper ID from various sources
    if (paper.doi) return paper.doi;
    if (paper.paperId) return paper.paperId;
    if (paper.link && paper.link.includes('arxiv.org')) {
      const match = paper.link.match(/arxiv\.org\/(?:abs|pdf)\/(\d+\.\d+)/);
      if (match) return match[1];
    }
    if (paper.url && paper.url.includes('arxiv.org')) {
      const match = paper.url.match(/arxiv\.org\/(?:abs|pdf)\/(\d+\.\d+)/);
      if (match) return match[1];
    }
    // Fallback to title as identifier
    return safeTitle;
  };

  const paperId = getPaperId();
  const isPaperSaved = savedPapers.has(paperId);

  // Handle saving paper
  const handleSavePaper = async () => {
    if (savingPaper || isPaperSaved) return;

    try {
      setSavingPaper(true);

      // Create citation tree structure from paper data
      const citationTree = {
        id: paperId,
        title: safeTitle,
        authors: safeAuthors,
        year: safeYear,
        abstract: safeAbstract,
        url: safeLink,
        arxivId: paperId.match(/^\d+\.\d+$/) ? paperId : null,
        pdfUrl: safeLink && safeLink.includes('arxiv.org') 
          ? safeLink.replace('/abs/', '/pdf/') + '.pdf' 
          : null
      };

      const paperData = {
        name: safeTitle,
        description: safeAbstract || 'No description available',
        citation_tree: citationTree,
        root_paper_id: paperId
      };

      console.log('💾 Saving paper from PaperAccordion:', {
        name: paperData.name,
        paperId: paperId
      });

      const response = await fetch('/api/saved-papers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(paperData)
      });

      if (response.ok) {
        const result = await response.json();
        setSavedPapers(prev => new Set([...prev, paperId]));
        console.log('✅ Paper saved successfully:', result.message);
        toast({
          title: "Paper Saved",
          description: `"${safeTitle}" has been saved to your collection.`,
          duration: 3000,
        });
      } else {
        const errorData = await response.json();
        console.error('❌ Failed to save paper:', errorData.error);
        toast({
          title: "Save Failed",
          description: errorData.error || "Failed to save paper. Please try again.",
          variant: "destructive",
          duration: 5000,
        });
      }
    } catch (error) {
      console.error('❌ Error saving paper:', error);
      toast({
        title: "Save Failed",
        description: "An error occurred while saving the paper. Please try again.",
        variant: "destructive",
        duration: 5000,
      });
    } finally {
      setSavingPaper(false);
    }
  };

  // Listen for global citation tree events for this paper title
  // This handles the case where a research paper gets a citation tree completed
  useEffect(() => {
    if (!citationTreeData && safeTitle) {
      // Listen for global citation tree updates
      const handleGlobalTreeUpdate = (event) => {
        const { tree, title: treeTitle } = event.detail;
        if (tree && treeTitle && safeTitle.includes(treeTitle.substring(0, 20))) {
          console.log('📊 PaperAccordion: Found matching tree for paper:', safeTitle);
          setCitationTreeData(tree);
          setCitationId(tree.id || tree.arxivId);
        }
      };
      
      window.addEventListener('citationTreeCompleted', handleGlobalTreeUpdate);
      return () => window.removeEventListener('citationTreeCompleted', handleGlobalTreeUpdate);
    }
  }, [citationTreeData, safeTitle]);

  return (
    <>
      <div className={`border rounded-lg mb-2  font-poppins overflow-hidden transition-all duration-300 ${
        isOpen ? 'border-[#B7FF77]' : 'border-[#333]'
      }`}>
        <div className="flex items-center justify-between p-3 hover:bg-[#282928] transition-colors">
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="flex-1 flex items-center text-left"
          >
            <div className="flex items-center gap-2 flex-1">
              {isOpen ? (
                <ChevronDown className="h-4 w-4 text-[#84CC16] transform rotate-0 transition-transform duration-300" />
              ) : (
                <ChevronRight className="h-4 w-4 text-gray-400 transform -rotate-90 transition-transform duration-300" />
              )}
              
              {/* Paper number indicator */}
              <div className="flex-shrink-0 w-6 h-6  border border-[#67FFAA]/40 rounded-lg flex items-center justify-center">
                <span className="text-[#67FFAA] text-xs font-semibold">{paperNumber}</span>
              </div>
              
              <div className="flex-1 min-w-0">
                <div className="text-gray-200 font-medium text-sm leading-tight line-clamp-2">
                  {safeTitle}
                </div>
                <div className="text-gray-400 text-xs mt-1">
                  {/* Show authors only when accordion is open to reduce clutter */}
                  {isOpen && (
                    <>
                      <span className="font-medium">{safeAuthors}</span>
                      <span className="mx-2">•</span>
                    </>
                  )}
                  <span>{safeYear}</span>
                  {paper.extractionStatus && (
                    <>
                      <span className="mx-2">•</span>
                      <span className={`text-xs ${
                        paper.extractionStatus === 'full-text' ? 'text-green-400' :
                        paper.extractionStatus === 'partial' ? 'text-yellow-400' :
                        'text-gray-500'
                      }`}>
                        {paper.extractionStatus === 'full-text' ? 'Full text' :
                         paper.extractionStatus === 'partial' ? 'Partial' :
                         'Abstract-only'}
                      </span>
                    </>
                  )}
                  {paper.source && (
                    <>
                      <span className="mx-2">•</span>
                      <span className="text-[#B7FF77]">{paper.source}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </button>
          <div className="flex items-center gap-3">
            {/* Quality and Relevance indicators */}
            {paper.qualityMetrics && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className={`px-2 py-1 rounded text-xs font-medium cursor-help ${
                    paper.qualityMetrics.qualityScore >= 0.7 
                      ? 'bg-green-500/20 text-green-400'
                      : paper.qualityMetrics.qualityScore >= 0.5
                      ? 'bg-yellow-500/20 text-yellow-400'
                      : 'bg-gray-500/20 text-gray-400'
                  }`}>
                    {paper.qualityMetrics.tier === 'excellent' ? '⭐' : 
                     paper.qualityMetrics.tier === 'high' ? '✓' : 
                     paper.qualityMetrics.tier === 'good' ? '○' : '•'}
                  </div>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs">
                  <div className="text-sm">
                    <div className="font-semibold text-[#B7FF77] mb-1">Quality Signal: {Math.round(paper.qualityMetrics.qualityScore * 100)}%</div>
                    <p className="text-gray-400 text-[10px] mb-2 italic">Heuristic score based on citations, recency, venue, and source reliability</p>
                    {paper.qualityMetrics.confidenceLabel && (
                      <div className="mb-2">
                        <span className={`text-xs px-2 py-0.5 rounded ${
                          paper.qualityMetrics.confidence === 'low' ? 'bg-red-500/20 text-red-400' :
                          paper.qualityMetrics.confidence === 'medium' ? 'bg-yellow-500/20 text-yellow-400' :
                          'bg-green-500/20 text-green-400'
                        }`}>
                          {paper.qualityMetrics.confidenceLabel}
                        </span>
                      </div>
                    )}
                    <div className="text-gray-300 text-xs space-y-1">
                      <div>Tier: <span className="text-[#B7FF77]">{paper.qualityMetrics.tier}</span></div>
                      {paper.qualityMetrics.indicators?.venueTier && (
                        <div>Venue: <span className="text-[#B7FF77]">{paper.qualityMetrics.indicators.venueTier}</span></div>
                      )}
                      {paper.qualityMetrics.indicators?.peerReviewStatus && (
                        <div>Status: <span className="text-[#B7FF77]">{paper.qualityMetrics.indicators.peerReviewStatus}</span></div>
                      )}
                    </div>
                  </div>
                </TooltipContent>
              </Tooltip>
            )}
            
            {/* Relevance score with tooltip */}
            {paper.relevanceScore && (
              <div className="flex items-center gap-1">
                <span className="text-gray-400 text-xs">Relevance:</span>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="px-2 py-1 bg-[#B7FF77]/20 text-[#B7FF77] rounded text-xs font-medium cursor-help">
                      {Math.round(paper.relevanceScore * 100)}%
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs">
                    <div className="text-sm">
                      <div className="font-semibold text-[#B7FF77] mb-1">Relevance Score: {Math.round(paper.relevanceScore * 100)}%</div>
                      <div className="text-gray-300 text-xs">
                        {paper.relevanceReason || "No reasoning provided"}
                      </div>
                    </div>
                  </TooltipContent>
                </Tooltip>
              </div>
            )}
            
            {isOpen && (
              <>
                {/* Save Paper Button */}
                <button
                  onClick={handleSavePaper}
                  disabled={savingPaper || isPaperSaved}
                  className={`px-3 py-1 text-sm font-poppins rounded transition-colors flex items-center gap-2 ${
                    isPaperSaved
                      ? 'bg-[#7AB627]/20 text-[#7AB627] border border-[#7AB627]/30 cursor-default'
                      : 'bg-[#1B1B1B] border border-[#DDD]/20 text-white/80 hover:bg-[#DDD]/10 hover:border-lime-500/30'
                  } ${savingPaper ? 'opacity-75 cursor-not-allowed' : ''}`}
                  title={isPaperSaved ? 'Paper Saved' : 'Save Paper'}
                >
                  {savingPaper ? (
                    <>
                      <div className="animate-spin h-4 w-4 border-2 border-white/50 border-t-transparent rounded-full" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className={`h-4 w-4 ${isPaperSaved ? 'text-[#7AB627]' : ''}`} />
                      <span>{isPaperSaved ? 'Saved' : 'Save'}</span>
                    </>
                  )}
                </button>

                {/* Build Tree Button - Hidden for now */}
                {/* <button
                  onClick={citationTreeData ? handleShowTree : handleBuildTree}
                  disabled={isLoadingTree}
                  className={`px-3 py-1 text-sm bg-[#B7FF77] font-poppins text-black rounded hover:bg-[#9BE62A] transition-colors flex items-center gap-2 ${
                    isLoadingTree ? 'opacity-75 cursor-not-allowed' : ''
                  }`}
                >
                  {isLoadingTree ? (
                    <>
                      <div className="animate-spin h-4 w-4 border-2 border-black border-t-transparent rounded-full" />
                      Building...
                    </>
                  ) : citationTreeData ? (
                    <>
                      <SearchIcon className="h-4 w-4" />
                      <span>Show Tree</span>
                    </>
                  ) : (
                    'Build Tree'
                  )}
                </button> */}
              </>
            )}
            {(paper.citations || paper.citationCount) && (
              <span className="text-gray-400 text-sm">
                {paper.citations || paper.citationCount} citations
              </span>
            )}
            {paper.searchStrategy && (
              <span className="text-[#B7FF77] text-xs px-2 py-1 bg-[#B7FF77]/20 rounded">
                {paper.searchStrategy}
              </span>
            )}
          </div>
        </div>
        
        <div 
          className="transition-all duration-300 ease-in-out overflow-hidden"
          style={{ 
            maxHeight: isOpen ? `${contentHeight}px` : '0',
            opacity: isOpen ? 1 : 0
          }}
        >
          <div ref={contentRef} className="p-4 bg-[#1A1A1A] border-t border-[#333]">
            <div className="space-y-2 text-sm">
              <div>
                <span className="text-gray-400">Authors: </span>
                <span className="text-gray-200">{safeAuthors}</span>
              </div>
              <div>
                <span className="text-gray-400">Year: </span>
                <span className="text-gray-200">{safeYear}</span>
              </div>
              {safeAbstract && (
                <div>
                  <span className="text-gray-400">Abstract: </span>
                  <p className="text-gray-300 mt-1">{safeAbstract}</p>
                </div>
              )}
              {safeLink && safeLink !== '#' && (
                <div>
                  <span className="text-gray-400">Link: </span>
                  <a href={safeLink} className="text-blue-400 hover:underline" target="_blank" rel="noopener noreferrer">
                    {safeLink}
                  </a>
                </div>
              )}
              {paper.citations && (
                <div>
                  <span className="text-gray-400">Citations: </span>
                  <span className="text-gray-200">{paper.citations}</span>
                </div>
              )}
              
              {/* Relevance reasoning */}
              {paper.relevanceScore && paper.relevanceReason && (
                <div>
                  <span className="text-gray-400">Relevance: </span>
                  <div className="mt-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[#B7FF77] font-medium">
                        {Math.round(paper.relevanceScore * 100)}%
                      </span>
                      <span className="text-gray-500 text-xs">AI Score</span>
                    </div>
                    <p className="text-gray-300 text-sm leading-relaxed">
                      {paper.relevanceReason}
                    </p>
                  </div>
                </div>
              )}

      
            </div>
          </div>
        </div>
      </div>

      {/* Citation Tree Popup - Hidden for now */}
      {/* <CitationTreePopup
        open={treePopupOpen}
        onOpenChange={(isOpen) => {
          setTreePopupOpen(isOpen);
          if (!isOpen) {
            setSelectedCitationId(null);
            setSelectedCitationData(null);
          }
        }}
        citationId={selectedCitationId}
        citationData={selectedCitationData}
      /> */}
    </>
  );
};

const MessageItem = memo(({ 
    message, 
    markdownComponents, 
    userMarkdownComponents, 
    isCurrentTyping, 
    onCopy, 
    onFeedback, 
    copiedMessageId,
    isGenerating,
    queryType,
    isNewResponse = false,
    isZenMode = false,
    onRetry,
    onCancel
}) => {
    // Safety check for message prop
    if (!message) {
        return (
            <div className="flex justify-start py-1.5">
                <div className="bg-red-500/10 border border-red-500 text-red-400 rounded-lg p-4">
                    Error: Message data not provided
                </div>
            </div>
        );
    }

    const [isVisible, setIsVisible] = useState(false);

    // Add effect to trigger fade-in animation
    useEffect(() => {
        if (!isCurrentTyping && message.role === "assistant") {
            const timer = setTimeout(() => {
                setIsVisible(true);
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [isCurrentTyping, message.role]);

    // Handle Page Visibility API for thinking animations
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (!document.hidden && message.isThinking) {
                // Tab became visible and we have a thinking message
                // Ensure the thinking animation continues properly
                console.log('🔄 Tab became visible, ensuring thinking animation continues for message:', message.id);
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [message.isThinking, message.id]);

    if (!message) return null;

    // Removed simulation mode

    // Enhanced thinking animation with progress bar for research jobs
    if (message.isThinking) {
      // Research progress phases based on logs
      const RESEARCH_PROGRESS_PHASES = {
        JOB_CREATED: 'Creating research job...',
        SEARCH_STARTING: 'Starting paper search...',
        ITERATION_1: 'Searching papers (Iteration 1/4)...',
        ITERATION_2: 'Refining search (Iteration 2/4)...',
        ITERATION_3: 'Expanding results (Iteration 3/4)...',
        ITERATION_4: 'Finalizing search (Iteration 4/4)...',
        AI_SCORING: 'Calculating relevance scores...',
        COMPLETE: 'Research complete!'
      };

      // Direct progress calculation from database - no complex logic
      const progress = message.progress !== undefined && message.progress !== null ? Math.max(0, Math.min(100, message.progress)) : 0;
      
      const phase = message.progressMessage || RESEARCH_PROGRESS_PHASES.JOB_CREATED;

      const loadingMessage = phase;
        
      // Calculate estimated time remaining with proper logic
      const getEstimatedTimeRemaining = () => {
        // Base time estimation (3-5 minutes for research)
        const baseTimeMinutes = 4;
        const progressRatio = progress / 100;
        
        // More accurate time calculation based on progress
        let estimatedMinutes;
        
        if (progress === 0) {
          estimatedMinutes = baseTimeMinutes;
        } else if (progress < 20) {
          // Early stage - more time remaining
          const remainingRatio = 1 - progressRatio;
          estimatedMinutes = Math.max(2, Math.ceil(baseTimeMinutes * remainingRatio * 1.2));
        } else if (progress < 60) {
          // Middle stage - linear calculation
          const remainingRatio = 1 - progressRatio;
          estimatedMinutes = Math.max(1, Math.ceil(baseTimeMinutes * remainingRatio));
        } else if (progress < 90) {
          // Late stage - less time remaining
          const remainingRatio = 1 - progressRatio;
          estimatedMinutes = Math.max(1, Math.ceil(baseTimeMinutes * remainingRatio * 0.8));
        } else {
          // Very late stage - almost done
          estimatedMinutes = 1;
        }
        
        // Format time display
        if (estimatedMinutes >= 60) {
          const hours = Math.floor(estimatedMinutes / 60);
          const minutes = estimatedMinutes % 60;
          if (minutes === 0) {
            return `About ${hours} hour${hours > 1 ? 's' : ''} remaining`;
          } else {
            return `About ${hours}h ${minutes}m remaining`;
          }
        } else if (estimatedMinutes > 1) {
          return `About ${estimatedMinutes} minutes remaining`;
        } else {
          return `Less than 1 minute remaining`;
        }
      };

      return (
        <div className="flex justify-start w-full py-1 animate-fadeIn relative z-20">
          <div className="w-full max-w-2xl mx-auto">
            {/* Sleek morphing container */}
            <div
              className="bg-[#0a0a0a]/90 backdrop-blur-md border border-[#E3FFA3]/60 rounded-2xl py-4 px-6 transition-all duration-700 ease-out transform hover:border-[#E3FFA3]/80"
              style={{ 
                boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 1px 3px rgba(0, 0, 0, 0.3), inset 0 0 20px rgba(92, 142, 45, 0.3)" 
              }}
            >
              <div className="absolute inset-0 bg-gradient-to-br from-[#1a1a1a]/20 to-[#0a0a0a]/40 rounded-2xl pointer-events-none" />
              
              {/* Standardized job state UI */}
              <div className="text-left space-y-3 relative z-10">
                {/* Phase label and percentage */}
                <div className="flex items-center justify-between">
                  <div className="flex flex-col gap-1">
                    <h3 className="text-base font-medium text-white/95 transition-all duration-500 ease-out">
                      {phase || (queryType === 'research' ? 'Researching' : queryType === 'citation_tree' ? 'Building Citation Tree' : 'Processing')}
                    </h3>
                  </div>
                  <div className="text-sm text-[#E3FFA3]/90 font-mono font-medium">
                    {progress}%
                  </div>
                </div>
                
                {/* Progress bar */}
                <div className="w-full bg-[#1a1a1a]/60 rounded-full h-2 transition-all duration-500 ease-out overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-[#C3FF38] via-[#67FFAA] to-[#4ade80] h-2 rounded-full transition-all duration-300 ease-out relative"
                    style={{
                      width: `${Math.max(0, Math.min(100, progress))}%`,
                      minWidth: progress > 0 ? '2px' : '0px',
                      maxWidth: '100%'
                    }}
                  >
                    {progress > 0 && (
                      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-pulse" />
                    )}
                  </div>
                </div>
                
                {/* Time estimate */}
                <div className="flex flex-col gap-1">
                  <p className="text-xs text-white/50 transition-all duration-500 ease-out font-light">
                    {getEstimatedTimeRemaining() || (queryType === 'research' ? 'This may take 3-5 minutes' : queryType === 'citation_tree' ? 'This may take 2-4 minutes' : 'This may take a few minutes')}
                  </p>
                </div>

                {/* Cancel button - hidden in loadingMessage section */}
                {/* {onCancel && message.isThinking && (
                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (onCancel) {
                          onCancel(message.id);
                        }
                      }}
                      className="text-xs text-white/60 hover:text-white hover:bg-white/10 border-white/20"
                      disabled={!message.isThinking}
                    >
                      <XCircle className="h-3 w-3 mr-1" />
                      Cancel
                    </Button>
                    <p className="text-xs text-white/30 ml-auto">
                      {message.isThinking ? 'Job can be cancelled' : 'Job cannot be cancelled once started'}
                    </p>
                  </div>
                )} */}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Handle error states with user-friendly messages
    if (message.error) {
      const [errorDetailsVisible, setErrorDetailsVisible] = useState(false);
      const [errorCopied, setErrorCopied] = useState(false);
      
      const friendlyError = formatErrorForDisplay(
        message.error || { message: message.content },
        { type: queryType }
      );

      const handleCopyError = async () => {
        const errorText = `Error: ${friendlyError.title}\nMessage: ${friendlyError.message}\nTechnical Details: ${friendlyError.technicalDetails || 'N/A'}`;
        try {
          await navigator.clipboard.writeText(errorText);
          setErrorCopied(true);
          toast({
            title: "Copied",
            description: "Error details copied to clipboard",
          });
          setTimeout(() => setErrorCopied(false), 2000);
        } catch (err) {
          console.error('Failed to copy error:', err);
        }
      };

      return (
        <div className="flex justify-start w-full py-1 animate-fadeIn">
          <div className="w-full max-w-2xl mx-auto">
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 shadow-lg">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-red-500/20 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                  <XCircle className="w-4 h-4 text-red-400" />
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-medium text-red-300 mb-1">
                    {friendlyError.title}
                  </h3>
                  <p className="text-sm text-white/80 mb-3">
                    {friendlyError.message}
                  </p>
                  
                  {/* Next steps */}
                  {friendlyError.nextSteps && friendlyError.nextSteps.length > 0 && (
                    <div className="mb-3">
                      <p className="text-xs text-white/60 mb-1.5 font-medium">Next steps:</p>
                      <ul className="list-disc list-inside space-y-0.5">
                        {friendlyError.nextSteps.map((step, idx) => (
                          <li key={idx} className="text-xs text-white/50">
                            {step}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Action buttons */}
                  <div className="flex items-center gap-2 mt-4">
                    {friendlyError.canRetry && onRetry && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          if (onRetry) {
                            onRetry(message.id);
                          }
                        }}
                        className="text-xs bg-red-500/20 border-red-500/30 text-red-300 hover:bg-red-500/30"
                      >
                        <RefreshCw className="h-3 w-3 mr-1" />
                        Retry
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setErrorDetailsVisible(!errorDetailsVisible)}
                      className="text-xs text-white/50 hover:text-white/80"
                    >
                      {errorDetailsVisible ? 'Hide' : 'Show'} Details
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleCopyError}
                      className="text-xs text-white/50 hover:text-white/80"
                    >
                      {errorCopied ? (
                        <>
                          <Check className="h-3 w-3 mr-1" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Clipboard className="h-3 w-3 mr-1" />
                          Copy Details
                        </>
                      )}
                    </Button>
                  </div>

                  {/* Technical details (hidden by default) */}
                  {errorDetailsVisible && friendlyError.technicalDetails && (
                    <div className="mt-3 pt-3 border-t border-white/10">
                      <p className="text-xs text-white/40 font-mono break-all">
                        {friendlyError.technicalDetails}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Handle timeout states with user-friendly messages
    if (message.timeout) {
      const friendlyError = formatErrorForDisplay(
        { message: message.content || 'Request timed out' },
        { type: queryType }
      );

      return (
        <div className="flex justify-start w-full py-1 animate-fadeIn">
          <div className="w-full max-w-2xl mx-auto">
            <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4 shadow-lg">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-yellow-500/20 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Clock className="w-4 h-4 text-yellow-400" />
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-medium text-yellow-300 mb-1">
                    {friendlyError.title}
                  </h3>
                  <p className="text-sm text-white/80 mb-3">
                    {friendlyError.message}
                  </p>
                  
                  {/* Next steps */}
                  {friendlyError.nextSteps && friendlyError.nextSteps.length > 0 && (
                    <div className="mb-3">
                      <p className="text-xs text-white/60 mb-1.5 font-medium">Next steps:</p>
                      <ul className="list-disc list-inside space-y-0.5">
                        {friendlyError.nextSteps.map((step, idx) => (
                          <li key={idx} className="text-xs text-white/50">
                            {step}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Retry button */}
                  {friendlyError.canRetry && onRetry && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (onRetry) {
                          onRetry(message.id);
                        }
                      }}
                      className="text-xs bg-yellow-500/20 border-yellow-500/30 text-yellow-300 hover:bg-yellow-500/30 mt-2"
                    >
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Retry
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Handle fallback states  
    if (message.fallback) {
      return (
        <div className="flex justify-start mb-6">
          <div className="flex items-start space-x-3 max-w-4xl">
            <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
              <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 shadow-sm">
              <div className="text-blue-800">
                <p className="text-sm font-medium mb-1">Simplified Response</p>
                <p className="text-sm">{message.content}</p>
                <p className="text-xs mt-2 text-blue-600">
                  Some features were simplified due to system load.
                </p>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const renderMessageContent = () => {
      // Safety check for message
      if (!message) {
        return <div className="text-red-400">Error: Message data not available</div>;
      }
      
      // For user messages, always render as markdown
      if (message.role === "user") {
        return (
          <div className="text-white/90 leading-relaxed">
            <ReactMarkdown components={userMarkdownComponents || createMarkdownComponents()}>
              {message.content}
            </ReactMarkdown>
          </div>
        );
      }
      
      // For assistant messages, check content type or try to detect it
      const contentType = message.contentType || (isJsonString(message.content) ? "research" : "chat");
      
      if (contentType === "research") {
        try {
          const data = JSON.parse(message.content);
          let papers = Array.isArray(data.papers) ? data.papers : [];
          
          // Sort papers by relevance score (primary) and recent year (secondary) for display
          papers = [...papers].sort((a, b) => {
            // Primary: Relevance score (most relevant first)
            const relevanceA = a.relevanceScore || 0;
            const relevanceB = b.relevanceScore || 0;
            if (Math.abs(relevanceB - relevanceA) > 0.05) { // 5% threshold for relevance
              return relevanceB - relevanceA;
            }
            
            // Secondary: Year (most recent first)
            const yearA = a.year || 0;
            const yearB = b.year || 0;
            return yearB - yearA; // Most recent first
          });
          
          // Get jobId from message metadata or from content JSON
          const jobId = message.jobId || data.jobId || null;
          
          return (
            <PaperContext.Provider value={{ papers }}>
            <div className="space-y-4">
                {/* Enhanced summary with search metadata */}
                {data.enhancedSummary && (
                  <div className="p-6 mb-6">
                    {/* Search type indicator */}
                    {data.searchMetadata?.searchType && (
                      <div className="flex items-center gap-2 mb-4">
                        
                </div>
              )}


                    {/* Enhanced summary with proper formatting */}
                    {data.enhancedSummary && (
                      <div className="text-white  font-poppins leading-relaxed">
                        {/* Title */}
                        {data.enhancedSummary.title && (
                          <h2 className="text-2xl font-medium text-[#B7FF77] mb-4">
                            {data.enhancedSummary.title}
                          </h2>
                        )}
                        
                        {/* Prelude */}
                        {data.enhancedSummary.prelude && (
                          <div className="mb-6 text-md text-gray-300 font-poppins">
                            {processText(data.enhancedSummary.prelude, papers)}
                          </div>
                        )}
                        
                        {/* Universal section component - follows keyFindings formatting */}
                        {(() => {
                          const renderSection = (title, content) => {
                            if (!content) return null;
                            return (
                              <div className="mb-6">
                                <h3 className="text-xl font-semibold text-[#B7FF77] mb-4">{title}</h3>
                                <div 
                                  className="text-gray-300 text-md leading-relaxed prose prose-invert max-w-none"
                                  style={{
                                    '--tw-prose-headings': '#B7FF77',
                                    '--tw-prose-links': '#B7FF77',
                                    '--tw-prose-bold': '#ffffff',
                                    '--tw-prose-counters': '#B7FF77'
                                  }}
                                >
                                  <div className="text-gray-300 text-md leading-relaxed">
                                    {processText(content, papers)}
                                  </div>
                                </div>
                              </div>
                            );
                          };

                          return (
                            <>
                              {renderSection("What We Found", data.enhancedSummary.keyFindings)}
                              {renderSection("Challenges & Limitations", data.enhancedSummary.challengesAndLimitations)}
                              {renderSection("Future Directions", data.enhancedSummary.futureDirections)}
                              {renderSection("Why This Matters", data.enhancedSummary.whyThisMatters)}
                              
                              {/* Research Gap Analysis - Fact-Based Information */}
                              {data.enhancedSummary.gapAnalysis && (
                                <div className="mb-6">
                                  <h3 className="text-xl font-semibold text-[#B7FF77] mb-4">Research Landscape Analysis</h3>
                                  <p className="text-gray-400 text-sm mb-4 italic">
                                    Organized information extracted from papers. You decide what matters.
                                  </p>
                                  
                                  <div className="text-gray-300 text-md leading-relaxed space-y-6">
                                    {/* Explicit Future Research Statements */}
                                    {data.enhancedSummary.gapAnalysis.explicitFutureResearch?.length > 0 && (
                                      <div>
                                        <h4 className="text-lg font-medium text-white mb-3">Future Research Statements from Papers</h4>
                                        <p className="text-gray-400 text-sm mb-2">What authors explicitly say about future research needs:</p>
                                        <div className="space-y-3">
                                          {data.enhancedSummary.gapAnalysis.explicitFutureResearch.map((statement, idx) => (
                                            <div key={idx} className="bg-[#1B1B1B] border border-[#333] rounded-lg p-3">
                                              <p className="text-gray-300 mb-1">"{statement.statement}"</p>
                                              <p className="text-gray-400 text-xs">
                                                — {statement.paperTitle} ({statement.paperYear})
                                                {statement.context && ` • ${statement.context}`}
                                              </p>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                    
                                    {/* Comparison Tables */}
                                    {data.enhancedSummary.gapAnalysis.comparisonTables && (
                                      <div>
                                        <h4 className="text-lg font-medium text-white mb-3">What Has Been Studied</h4>
                                        
                                        {/* Methodologies */}
                                        {data.enhancedSummary.gapAnalysis.comparisonTables.methodologies?.length > 0 && (
                                          <div className="mb-4">
                                            <h5 className="text-md font-medium text-[#B7FF77] mb-2">Methodologies Used</h5>
                                            <div className="bg-[#1B1B1B] border border-[#333] rounded-lg p-4 overflow-x-auto">
                                              <table className="w-full text-sm">
                                                <thead>
                                                  <tr className="border-b border-[#333]">
                                                    <th className="text-left py-3 px-4 text-gray-400 font-medium">Method</th>
                                                    <th className="text-left py-3 px-4 text-gray-400 font-medium">Papers</th>
                                                    <th className="text-left py-3 px-4 text-gray-400 font-medium">Description</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {data.enhancedSummary.gapAnalysis.comparisonTables.methodologies.map((item, idx) => (
                                                    <tr key={idx} className="border-b border-[#333]/50">
                                                      <td className="py-3 px-4 text-gray-300 font-medium align-top w-1/5">{item.method}</td>
                                                      <td className="py-3 px-4 text-gray-400 text-xs align-top w-2/5 leading-relaxed">
                                                        {Array.isArray(item.papers) ? (
                                                          <div className="space-y-1.5">
                                                            {item.papers.map((paper, pIdx) => (
                                                              <div key={pIdx} className="text-gray-400">
                                                                {paper}
                                                                {pIdx < item.papers.length - 1 && (
                                                                  <div className="mt-1.5 mb-1.5 border-t border-[#333]/90"></div>
                                                                )}
                                                              </div>
                                                            ))}
                                                          </div>
                                                        ) : (
                                                          <span>{item.papers || 'N/A'}</span>
                                                        )}
                                                      </td>
                                                      <td className="py-3 px-4 text-gray-400 text-sm align-top w-2/5 leading-relaxed">{item.description || '—'}</td>
                                                    </tr>
                                                  ))}
                                                </tbody>
                                              </table>
                                            </div>
                                          </div>
                                        )}
                                        
                                        {/* Demographics/Populations */}
                                        {data.enhancedSummary.gapAnalysis.comparisonTables.demographics?.length > 0 && (
                                          <div className="mb-4">
                                            <h5 className="text-md font-medium text-[#B7FF77] mb-2">Populations Studied</h5>
                                            <p className="text-gray-400 text-xs mb-2 italic">Only human populations with at least 2 qualifiers (e.g., age + condition, location + cohort type)</p>
                                            <div className="bg-[#1B1B1B] border border-[#333] rounded-lg p-4 overflow-x-auto">
                                              <table className="w-full text-sm">
                                                <thead>
                                                  <tr className="border-b border-[#333]">
                                                    <th className="text-left py-3 px-4 text-gray-400 font-medium">Population</th>
                                                    <th className="text-left py-3 px-4 text-gray-400 font-medium">Papers</th>
                                                    <th className="text-left py-3 px-4 text-gray-400 font-medium">Sample Size</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {data.enhancedSummary.gapAnalysis.comparisonTables.demographics.map((item, idx) => (
                                                    <tr key={idx} className="border-b border-[#333]/50">
                                                      <td className="py-3 px-4 text-gray-300 align-top leading-relaxed">
                                                        {item.population}
                                                        {item.confidence === 'low' && (
                                                          <span className="ml-2 text-xs text-yellow-400 italic">(low confidence)</span>
                                                        )}
                                                      </td>
                                                      <td className="py-3 px-4 text-gray-400 text-xs align-top leading-relaxed">
                                                        {Array.isArray(item.papers) ? (
                                                          <div className="space-y-1.5">
                                                            {item.papers.map((paper, pIdx) => (
                                                              <div key={pIdx} className="text-gray-400">
                                                                {paper}
                                                                {pIdx < item.papers.length - 1 && (
                                                                  <div className="mt-1.5 mb-1.5 border-t border-[#333]/90"></div>
                                                                )}
                                                              </div>
                                                            ))}
                                                          </div>
                                                        ) : (
                                                          <span>{item.papers || 'N/A'}</span>
                                                        )}
                                                      </td>
                                                      <td className="py-3 px-4 text-gray-400 align-top">{item.sampleSize || '—'}</td>
                                                    </tr>
                                                  ))}
                                                </tbody>
                                              </table>
                                            </div>
                                          </div>
                                        )}
                                        
                                        {/* Findings */}
                                        {data.enhancedSummary.gapAnalysis.comparisonTables.findings?.length > 0 && (
                                          <div className="mb-4">
                                            <h5 className="text-md font-medium text-[#B7FF77] mb-2">Key Findings</h5>
                                            <div className="space-y-3">
                                              {data.enhancedSummary.gapAnalysis.comparisonTables.findings.map((item, idx) => (
                                                <div key={idx} className="bg-[#1B1B1B] border border-[#333] rounded-lg p-4">
                                                  <p className="text-gray-300 mb-2 leading-relaxed">{item.finding}</p>
                                                  <div className="text-gray-400 text-xs space-y-1">
                                                    <div>
                                                      <span className="font-medium">Papers:</span>
                                                      {Array.isArray(item.papers) ? (
                                                        <div className="mt-1 space-y-1 ml-4">
                                                          {item.papers.map((paper, pIdx) => (
                                                            <div key={pIdx} className="text-gray-400">
                                                              {paper}
                                                              {pIdx < item.papers.length - 1 && (
                                                                <div className="mt-1.5 mb-1.5 border-t border-[#333]/90"></div>
                                                              )}
                                                            </div>
                                                          ))}
                                                        </div>
                                                      ) : (
                                                        <span className="ml-1">{item.papers || 'N/A'}</span>
                                                      )}
                                                    </div>
                                                    {/* Agreement field commented out for now
                                                    {item.agreement && (
                                                      <div className="mt-1">
                                                        <span className="font-medium">Agreement:</span> <span className="ml-1">{item.agreement}</span>
                                                      </div>
                                                    )}
                                                    */}
                                                  </div>
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                        
                                        {/* Contexts */}
                                        {data.enhancedSummary.gapAnalysis.comparisonTables.contexts?.length > 0 && (
                                          <div>
                                            <h5 className="text-md font-medium text-[#B7FF77] mb-2">Geographic/Context Coverage</h5>
                                            <div className="space-y-3">
                                              {data.enhancedSummary.gapAnalysis.comparisonTables.contexts.map((item, idx) => (
                                                <div key={idx} className="bg-[#1B1B1B] border border-[#333] rounded-lg p-4">
                                                  <p className="text-gray-300 mb-2 leading-relaxed">{item.context}</p>
                                                  <div className="text-gray-400 text-xs space-y-1">
                                                    <div>
                                                      <span className="font-medium">Papers:</span>
                                                      {Array.isArray(item.papers) ? (
                                                        <div className="mt-1 space-y-1 ml-4">
                                                          {item.papers.map((paper, pIdx) => (
                                                            <div key={pIdx} className="text-gray-400">
                                                              {paper}
                                                              {pIdx < item.papers.length - 1 && (
                                                                <div className="mt-1.5 mb-1.5 border-t border-[#333]/90"></div>
                                                              )}
                                                            </div>
                                                          ))}
                                                        </div>
                                                      ) : (
                                                        <span className="ml-1">{item.papers || 'N/A'}</span>
                                                      )}
                                                    </div>
                                                    {item.notes && (
                                                      <div className="mt-1">
                                                        <span className="font-medium">Notes:</span> <span className="ml-1">{item.notes}</span>
                                                      </div>
                                                    )}
                                                  </div>
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                    
                                    {/* Contradictions - Disagreements between different papers */}
                                    {data.enhancedSummary.gapAnalysis.contradictions?.length > 0 && (
                                      <div>
                                        <h4 className="text-lg font-medium text-white mb-2">Areas of Disagreement</h4>
                                        <p className="text-gray-400 text-sm mb-4">Where different papers present different findings or positions:</p>
                                        <div className="space-y-4">
                                          {data.enhancedSummary.gapAnalysis.contradictions.map((contradiction, idx) => (
                                            <div key={idx} className="bg-[#1B1B1B] border border-[#333] rounded-lg p-4">
                                              <p className="text-gray-300 font-medium mb-4 text-base leading-relaxed">{contradiction.topic}</p>
                                              {contradiction.stanceType && (
                                                <div className="mb-3">
                                                  <span className="inline-block px-2 py-1 bg-[#333]/50 text-[#B7FF77] text-xs rounded border border-[#B7FF77]/30">
                                                    {contradiction.stanceType === 'epistemic' ? 'Epistemic Stance' : 
                                                     contradiction.stanceType === 'methodological' ? 'Methodological Stance' : 
                                                     'Conclusion Stance'}
                                                  </span>
                                                </div>
                                              )}
                                              <div className="space-y-3 text-sm">
                                                <div>
                                                  <p className="text-[#B7FF77] font-medium mb-1.5">{contradiction.paperA?.title || 'Paper 1'}:</p>
                                                  <p className="text-gray-400 leading-relaxed ml-0">{contradiction.paperA?.position}</p>
                                                </div>
                                                {contradiction.paperB && (
                                                  <div>
                                                    <p className="text-[#B7FF77] font-medium mb-1.5">{contradiction.paperB?.title || 'Paper 2'}:</p>
                                                    <p className="text-gray-400 leading-relaxed ml-0">{contradiction.paperB?.position}</p>
                                                  </div>
                                                )}
                                                {contradiction.disagreementReason && (
                                                  <div className="mt-4 pt-3 border-t border-[#333]/50">
                                                    <p className="text-gray-400 text-xs font-medium mb-1.5">Why this is a disagreement:</p>
                                                    <p className="text-gray-500 text-xs leading-relaxed">{contradiction.disagreementReason}</p>
                                                  </div>
                                                )}
                                                {contradiction.context && !contradiction.disagreementReason && (
                                                  <div className="mt-4 pt-3 border-t border-[#333]/50">
                                                    <p className="text-gray-500 text-xs italic leading-relaxed">Context: {contradiction.context}</p>
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    {/* Internal Tensions - Conditional reasoning within papers */}
                                    {data.enhancedSummary.gapAnalysis.internalTensions?.length > 0 && (
                                      <div>
                                        <h4 className="text-lg font-medium text-[#FFD700] mb-2">Internal Tension / Conditional Reasoning</h4>
                                        <p className="text-gray-400 text-sm mb-4">Where papers acknowledge limitations or uncertainty while still making claims:</p>
                                        <div className="space-y-4">
                                          {data.enhancedSummary.gapAnalysis.internalTensions.map((tension, idx) => (
                                            <div key={idx} className="bg-[#1B1B1B] border border-[#FFD700]/30 rounded-lg p-4">
                                              <p className="text-gray-300 font-medium mb-4 text-base leading-relaxed">{tension.topic}</p>
                                              {tension.stanceType && (
                                                <div className="mb-3">
                                                  <span className="inline-block px-2 py-1 bg-[#333]/50 text-[#FFD700] text-xs rounded border border-[#FFD700]/30">
                                                    {tension.stanceType === 'epistemic' ? 'Epistemic Stance' : 
                                                     tension.stanceType === 'methodological' ? 'Methodological Stance' : 
                                                     'Conclusion Stance'}
                                                  </span>
                                                </div>
                                              )}
                                              <div className="space-y-3 text-sm">
                                                <div>
                                                  <p className="text-[#FFD700] font-medium mb-1.5">{tension.paperA?.title || 'Paper'}:</p>
                                                    <div className="space-y-2 ml-0">
                                                    <div>
                                                      <p className="text-gray-300 text-xs font-medium mb-1">Claim:</p>
                                                      <p className="text-gray-400 leading-relaxed">{tension.paperA?.position || 'No claim specified'}</p>
                                                    </div>
                                                    {tension.paperB?.position && (
                                                      <div className="mt-2 pt-2 border-t border-[#333]/50">
                                                        <p className="text-gray-300 text-xs font-medium mb-1">Acknowledged Limitation:</p>
                                                        <p className="text-gray-400 leading-relaxed italic">{tension.paperB.position}</p>
                                                      </div>
                                                    )}
                                                  </div>
                                                </div>
                                                {tension.disagreementReason && (
                                                  <div className="mt-4 pt-3 border-t border-[#333]/50">
                                                    <p className="text-gray-400 text-xs font-medium mb-1.5">Why this represents internal tension:</p>
                                                    <p className="text-gray-500 text-xs leading-relaxed">{tension.disagreementReason}</p>
                                                  </div>
                                                )}
                                                {tension.context && !tension.disagreementReason && (
                                                  <div className="mt-4 pt-3 border-t border-[#333]/50">
                                                    <p className="text-gray-500 text-xs italic leading-relaxed">Context: {tension.context}</p>
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                    
                                    {/* Summary */}
                                    {data.enhancedSummary.gapAnalysisSummary && (
                                      <div className="text-gray-400 text-sm italic border-t border-[#333] pt-4">
                                        {data.enhancedSummary.gapAnalysisSummary}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                              
                              {/* Follow-up Questions - Exploratory, Not Recommendations */}
                              {data.enhancedSummary.followUpQuestions?.length > 0 && (
                                <div className="mb-6">
                                  <h3 className="text-xl font-semibold text-[#B7FF77] mb-4">Exploratory Questions</h3>
                                  <div className="text-gray-300 text-md leading-relaxed">
                                    <p className="mb-3 text-gray-400 italic text-sm">
                                      Questions to help you explore the research landscape. You decide which directions matter.
                                    </p>
                                    <ul className="list-disc list-inside space-y-2 ml-4">
                                      {data.enhancedSummary.followUpQuestions.map((question, idx) => (
                                        <li key={idx} className="text-gray-300">{question}</li>
                                      ))}
                                    </ul>
                                  </div>
                                </div>
                              )}

                              {/* Export Buttons - After Exploratory Questions */}
                              <div className="mb-6">
                                <div className="flex flex-nowrap gap-2 p-3 bg-[#1B1B1B] border border-[#333] rounded-lg">
                                  <button
                                    onClick={() => {
                                      if (jobId) {
                                        window.open(`/api/research/export/zotero?jobId=${jobId}`, '_blank');
                                      } else {
                                        alert('Unable to find research job. Please refresh the page and try again.');
                                      }
                                    }}
                                    className="px-3 py-1.5 bg-[#B7FF77] text-black rounded-lg hover:bg-[#9BE62A] transition-colors flex items-center gap-1.5 text-xs font-medium flex-shrink-0 relative group"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                    </svg>
                                    Zotero
                                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block z-50">
                                      <div className="bg-[#2A2A2A] text-white text-xs rounded-lg p-2 shadow-lg border border-[#333] w-48">
                                        <p className="font-medium mb-1">Zotero (RIS)</p>
                                        <p className="text-gray-400">All papers with metadata: title, authors, year, DOI, abstract, PDF URL, quality score</p>
                                      </div>
                                    </div>
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (jobId) {
                                        window.open(`/api/research/export/csv?jobId=${jobId}`, '_blank');
                                      } else {
                                        alert('Unable to find research job. Please refresh the page and try again.');
                                      }
                                    }}
                                    className="px-3 py-1.5 bg-[#1B1B1B] border border-[#B7FF77]/30 text-[#B7FF77] rounded-lg hover:bg-[#B7FF77]/10 transition-colors flex items-center gap-1.5 text-xs font-medium flex-shrink-0 relative group"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                    </svg>
                                    CSV
                                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block z-50">
                                      <div className="bg-[#2A2A2A] text-white text-xs rounded-lg p-2 shadow-lg border border-[#333] w-48">
                                        <p className="font-medium mb-1">CSV</p>
                                        <p className="text-gray-400">Papers list: Title, Authors, Year, Venue, Citations, Quality Score, Relevance, DOI, PDF URL</p>
                                      </div>
                                    </div>
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (jobId) {
                                        window.open(`/api/research/export/excel?jobId=${jobId}`, '_blank');
                                      } else {
                                        alert('Unable to find research job. Please refresh the page and try again.');
                                      }
                                    }}
                                    className="px-3 py-1.5 bg-[#1B1B1B] border border-[#B7FF77]/30 text-[#B7FF77] rounded-lg hover:bg-[#B7FF77]/10 transition-colors flex items-center gap-1.5 text-xs font-medium flex-shrink-0 relative group"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                    </svg>
                                    Excel
                                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block z-50">
                                      <div className="bg-[#2A2A2A] text-white text-xs rounded-lg p-2 shadow-lg border border-[#333] w-56">
                                        <p className="font-medium mb-1">Excel (.xlsx)</p>
                                        <p className="text-gray-400 text-[10px] leading-relaxed">Multi-sheet workbook: Future Research Statements, Methodologies, Populations, Findings, Contradictions, Internal Tensions</p>
                                      </div>
                                    </div>
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (jobId) {
                                        window.open(`/api/research/export/docx?jobId=${jobId}`, '_blank');
                                      } else {
                                        alert('Unable to find research job. Please refresh the page and try again.');
                                      }
                                    }}
                                    className="px-3 py-1.5 bg-[#1B1B1B] border border-[#B7FF77]/30 text-[#B7FF77] rounded-lg hover:bg-[#B7FF77]/10 transition-colors flex items-center gap-1.5 text-xs font-medium flex-shrink-0 relative group"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                                    </svg>
                                    DOCX
                                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block z-50">
                                      <div className="bg-[#2A2A2A] text-white text-xs rounded-lg p-2 shadow-lg border border-[#333] w-48">
                                        <p className="font-medium mb-1">DOCX</p>
                                        <p className="text-gray-400">Comprehensive report: Summary, Research Landscape, Tables, Papers list</p>
                                      </div>
                                    </div>
                                  </button>
                                </div>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}
                    
                    
                    {/* Search insights */}
                    {data.searchMetadata?.insights && (
                      <div className="text-gray-400 text-xs space-y-1">
                        <div>Sources: {data.searchMetadata.insights.sources?.join(', ')}</div>
                        {data.searchMetadata.insights.yearRange && (
                          <div>Year Range: {data.searchMetadata.insights.yearRange.min} - {data.searchMetadata.insights.yearRange.max}</div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Legacy prelude (fallback) */}
                {!data.enhancedSummary && data.prelude && (
                  <div className="text-white font-poppins mb-6 leading-relaxed">
                    {processText(data.prelude, papers)}
                  </div>
                )}

                {/* Papers list with pagination */}
                {Array.isArray(data.papers) && data.papers.length > 0 && (
                  <PapersListWithPagination 
                    papers={data.papers}
                    userQuery={message?.userQuery || ""}
                  />
                )}

                {/* Enhanced conclusion */}
                {data.enhancedSummary?.conclusion && (
                  <div className="text-white mt-6 font-poppins leading-relaxed">
                    {processText(data.enhancedSummary.conclusion, papers)}
              </div>
                )}

                {/* Legacy conclusion (fallback) */}
                {!data.enhancedSummary && data.conclusion && (
                <div className="text-white mt-6 font-poppins leading-relaxed">
                    {processText(data.conclusion, papers)}
                </div>
              )}

                {/* Search evolution for successive search - Dropdown */}
                
            </div>
            </PaperContext.Provider>
          );
        } catch (e) {
          console.error("Failed to parse research response", e);
          // Fallback to markdown if JSON parsing fails
          return (
            <div className="prose prose-invert max-w-none">
              <ReactMarkdown components={markdownComponents || createMarkdownComponents()}>
                {message.content}
              </ReactMarkdown>
            </div>
          );
        }
      } else if (contentType === "citationTree") {
        // Citation tree completion message - Hidden for now
        return null;
      } else {
        // Regular chat message with markdown (including Zen mode)
        // Check if message has papersUsed data (from Zen mode)
        const papers = message.papersUsed || [];
        
        return (
          <PaperContext.Provider value={{ papers }}>
            <AnimatedMarkdown 
              content={message.content}
              markdownComponents={createMarkdownComponents(papers)}
              isVisible={isVisible}
              isNewResponse={isNewResponse}
            />
          </PaperContext.Provider>
        );
      }
    };

    // Helper function to detect JSON strings
    const isJsonString = (str) => {
      try {
        const result = JSON.parse(str);
        return typeof result === 'object' && result !== null;
      } catch (e) {
        return false;
      }
    };

    return (
        <div 
            className={`flex ${message.role === "user" ? "justify-end" : "justify-start"} ${isZenMode ? 'py-2' : 'py-1.5'} message relative transition-all duration-500`}
            data-role={message.role}
            data-message-id={message.id}
        >
            <div className={`${
                message.role === "user" 
                    ? `inline-block text-white rounded-2xl rounded-tr-sm px-5 py-3.5 max-w-[60%] break-words whitespace-pre-wrap overflow-wrap break-word scroll-mt-[30vh] mt-16 transition-all duration-500 ${
                        isZenMode 
                          ? 'bg-white/[0.03] border border-white/10 backdrop-blur-sm' 
                          : 'bg-[#282928]'
                      }`
                    : `rounded-xl p-1 pt-8 pb-8 mr-2 max-w-[85%] break-words whitespace-pre-wrap overflow-wrap break-word transition-all duration-500 ${
                        isZenMode 
                          ? 'bg-transparent relative pl-6 before:absolute before:left-0 before:top-0 before:bottom-0 before:w-px before:bg-gradient-to-b before:from-lime-500/40 before:via-lime-500/20 before:to-transparent' 
                          : 'bg-transparent'
                      } ${
                        message.role === "assistant" ? `ease-in-out 
                       ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}` : ''
                      }`
            }`}>
                {isCurrentTyping ? (
                    <div className={`prose prose-invert max-w-none ${isZenMode ? 'prose-headings:text-white/95 prose-p:text-white/85 prose-strong:text-white prose-code:text-lime-400/80 prose-code:bg-white/5 prose-code:px-1 prose-code:py-0.5 prose-code:rounded' : ''}`}>
                        <TypingAnimation
                            text={message.content}
                            isLatest={true}
                            speed={30}
                            markdownComponents={markdownComponents}
                            isLoading={isGenerating}
                            queryType={queryType}
                            progress={message.progress}
                        />
                    </div>
                ) : (
                    <div className={`${message.role === "assistant" 
                        ? `transition-all duration-700 ease-in-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`
                        : ''
                    } ${isZenMode && message.role === "assistant" ? 'prose prose-invert max-w-none prose-headings:text-white/95 prose-p:text-white/85 prose-strong:text-white prose-code:text-lime-400/80 prose-code:bg-white/5 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-pre:bg-white/5 prose-pre:border prose-pre:border-white/10' : ''}`}>
                        {renderMessageContent()}
                    </div>
                )}

                {message.role === "assistant" && (
                    <div className="flex space-x-2 mt-4 text-white opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                        {/* Your copy / thumbs buttons */}
                    </div>
                )}
            </div>
        </div>
    );
});

export default MessageItem;