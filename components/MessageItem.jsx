"use client";

import React, { memo, useRef, useEffect, useState, createContext, useContext, isValidElement, cloneElement } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import { Clipboard, Check, ThumbsUp, ThumbsDown, Bookmark, X, ExternalLink, RefreshCw, XCircle, Clock, Download, FileText, FileSpreadsheet } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypingAnimation } from "@/components/typing-animation";
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { Search as SearchIcon } from 'lucide-react';
import { toast } from "@/hooks/use-toast";
import { formatErrorForDisplay } from "@/lib/errorMessages";
import { Button } from "@/components/ui/button";
import CitationTreePopup from "@/components/citationTree/citationTreePopup";
import { CircularProgress } from "@/components/ui/circular-progress";
import { PulsingDot } from "@/components/ui/pulsing-dot";
import { InlineMath, BlockMath } from 'react-katex';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import 'katex/dist/katex.min.css';
import "@/styles/animations.css";
import { CITATION_TREE_HIDDEN } from "@/lib/featureFlags";
import { mergeCitationTreeWithJobResult } from "@/lib/citationTreePayload.js";
import { useDemoMode } from "@/contexts/DemoModeContext";
import { getPaperJournalName, getPaperQuartile, isScopusIndexedPaper } from "@/lib/paper_search/publisherUtils";
import { getVisualizationIdentifiers, titlesLikelySamePaper } from "@/lib/paperIdResolver";
import { displayAuthors, displayCount, displayText } from "@/lib/utils/displayText";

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
    // Clear any existing timeouts
    timeoutRefs.current.forEach(timeout => clearTimeout(timeout));
    timeoutRefs.current = [];
    
    if (!content) return;
    
    // Normalize reading-plan style content into paragraph breaks (e.g. " - Next," → new paragraph)
    const normalizedContent = normalizeParagraphBreaks(content);
    // Split content into individual lines
    const lines = normalizedContent.split('\n');
    
    // If this is NOT a new response OR we've already animated, show all content immediately
    if (!isNewResponse || hasAnimated.current) {
      setAnimatedLines(lines.map((line, index) => ({ content: line, index })));
      return;
    }
    
    // If this IS a new response and we haven't animated yet, do the line-by-line animation
    if (isNewResponse && isVisible && !hasAnimated.current) {
      hasAnimated.current = true;
      setAnimatedLines([]); // Clear existing lines
      
      // Add lines progressively with delays
      lines.forEach((line, index) => {
        const timeout = setTimeout(() => {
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

// Normalize XML-parser / API text objects before they reach React.
// Inline markup can arrive as { _: "title" }, { "#text": "title" }, or nested arrays.
const normalizeStructuredText = (value) => {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) {
    return value.map(normalizeStructuredText).filter(Boolean).join(' ');
  }
  if (typeof value === 'object') {
    if (value._ != null) return normalizeStructuredText(value._);
    if (value['#text'] != null) return normalizeStructuredText(value['#text']);
    if (value.text != null) return normalizeStructuredText(value.text);
    if (value.value != null) return normalizeStructuredText(value.value);
    if (value.title != null) return normalizeStructuredText(value.title);
    if (value.name != null) return normalizeStructuredText(value.name);

    return Object.entries(value)
      .filter(([key]) => key !== '$' && key !== 'attributes')
      .map(([, nestedValue]) => normalizeStructuredText(nestedValue))
      .filter(Boolean)
      .join(' ');
  }
  return '';
};

// Function to clean text content from XML/HTML tags and decode HTML entities
const cleanText = (text) => {
  const normalizedText = normalizeStructuredText(text);
  if (!normalizedText) return '';
  
  // First decode HTML entities (must be done before removing tags)
  let cleaned = normalizedText
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&apos;/g, "'");
  
  // Decode numeric HTML entities (e.g., &#8217;)
  cleaned = cleaned.replace(/&#(\d+);/g, (match, dec) => {
    return String.fromCharCode(dec);
  });
  
  // Decode hex HTML entities (e.g., &#x2019;)
  cleaned = cleaned.replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => {
    return String.fromCharCode(parseInt(hex, 16));
  });
  
  // Remove all XML/HTML tags (including jats tags)
  cleaned = cleaned
    .replace(/<jats:[^>]*>/gi, '') // Remove all jats tags (case insensitive)
    .replace(/<\/jats:[^>]*>/gi, '') // Remove closing jats tags
    .replace(/<div[^>]*>/gi, '') // Remove div tags
    .replace(/<\/div>/gi, '') // Remove closing div tags
    .replace(/<[^>]*>/g, '') // Remove any remaining HTML/XML tags
    .replace(/\s+/g, ' ') // Normalize whitespace
    .trim();
  
  return cleaned;
};

const normalizePaperForDisplay = (paper = {}) => {
  const authorLine = displayAuthors(paper.author || paper.authors, "");
  const normalizedAuthors = authorLine
    ? authorLine.split(", ").filter(Boolean)
    : [];

  return {
    ...paper,
    title: displayText(paper.title, "Untitled"),
    author: authorLine,
    authors: normalizedAuthors,
    publisher: cleanText(paper.publisher),
    venue: cleanText(paper.venue),
    journal: cleanText(paper.journal),
    source: cleanText(paper.source),
  };
};

/**
 * Replace em dashes, en dashes, or hyphen " - " used as section separators with line breaks
 * so the UI renders separate paragraphs instead of one block.
 */
const normalizeParagraphBreaks = (text) => {
  if (!text || typeof text !== 'string') return text;
  return text
    // Any dash (hyphen, en-dash, em-dash) with spaces when followed by transition phrase or bold → line break
    .replace(/\s+[-\u2013\u2014]\s+(?=Next,?|Then,?|Finally,?|Proceed to|Delve into|After that,?|Read\s|Start with|Start\s|Analyze|Review\s|\*\*)/gi, '\n\n')
    // Hyphen/dash list-style: " - Next," etc. → line break then transition word (so we get paragraph + "Next, ...")
    .replace(/\s+[-\u2013\u2014]\s+(Next,?|Then,?|Finally,?|Proceed to|After that,?|Delve into|Start with|Start)\s+/gi, '\n\n$1 ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

// Alias for backward compatibility
const cleanAbstract = cleanText;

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
        title={paper ? `Click to view source: ${displayText(paper.title, 'Untitled')}` : 'Citation marker'}
      >
        {number}
        
        {/* Hover popup — spans only so this stays valid inside markdown <p> (no div inside p) */}
        {isHovered && paper && (
          <span className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 block -translate-x-1/2 transform">
            <span className="relative block max-w-xs rounded-lg border border-[#67FFAA]/40 bg-[#1B1B1B] px-3 py-2 shadow-lg">
              <span className="mb-1 block text-xs font-semibold text-[#67FFAA]">
                Paper #{number}
              </span>
              <span className="block text-xs leading-tight text-white">
                {displayText(paper.title, "Untitled")}
              </span>
              <span className="mt-1 block text-[10px] text-[#67FFAA]/70">
                Click to view source
              </span>
              <span className="absolute left-1/2 top-full block -translate-x-1/2 transform" aria-hidden>
                <span className="block h-0 w-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-[#67FFAA]/40" />
              </span>
            </span>
          </span>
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
                  {displayText(paper.title, "Untitled Paper")}
                </h3>
              </div>
              
              {/* Authors */}
              {paper.author || paper.authors ? (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium">Authors: </span>
                  <span className="text-gray-300 text-sm">
                    {Array.isArray(paper.authors) ? displayAuthors(paper.authors) : displayAuthors(paper.author || paper.authors, "Unknown")}
                  </span>
                </div>
              ) : null}
              
              {/* Year */}
              {paper.year && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium">Year: </span>
                  <span className="text-gray-300 text-sm">{displayText(paper.year)}</span>
                </div>
              )}
              
              {/* Actual Excerpt from Paper - Show this prominently */}
              {paper.excerpt && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium block mb-2">Relevant Excerpt from Paper:</span>
                  <div className="bg-[#0A0A0A] p-4 rounded border border-[#67FFAA]/30">
                    <p className="text-gray-200 text-sm leading-relaxed italic">
                      "{cleanText(paper.excerpt)}"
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
                    {cleanAbstract(displayText(paper.abstract, ""))}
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
              
              {/* Relevance Score - Ensure normalized (0-1 range) */}
              {paper.relevanceScore !== undefined && (
                <div>
                  <span className="text-[#67FFAA] text-sm font-medium">Relevance Score: </span>
                  <span className="text-gray-300 text-sm">{Math.round(Math.max(0, Math.min(1, paper.relevanceScore)) * 100)}%</span>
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
    // Process children to handle citation markers and paragraph breaks within list items
    const processChildren = (child, index) => {
      if (typeof child === 'string') {
        // If list item has section separators (em dash, en dash, or " - " before transition phrase), split into paragraphs
        const hasSegmentMarkers = /(\s+[-\u2013\u2014]\s+(Next,?|Then,?|Finally,?|Proceed to|After that,?|Delve into|Start with|Start\s)|\s+[\u2013\u2014]\s+(?=Next,?|Then,?|Finally,?|Proceed to|Read\s|Start|Analyze|Review|\*\*))/i.test(child);
        if (hasSegmentMarkers) {
          const normalized = normalizeParagraphBreaks(child);
          const paras = normalized.split(/\n\n+/).filter((p) => p.trim());
          if (paras.length > 1) {
            return paras.map((para, i) => (
              <p key={`${index}-${i}`} className="text-white text-base leading-relaxed mb-3 last:mb-0">
                {processText(para.trim(), papers)}
              </p>
            ));
          }
        }
        return <span key={index}>{processText(child, papers)}</span>;
      }
      return child;
    };
    
    const processedChildren = Array.isArray(children) 
      ? children.map((child, index) => processChildren(child, index))
      : processChildren(children, 0);
    
    return (
      <li className="text-white text-base leading-relaxed pl-1 mb-3 list-item">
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


// Export Section Component - Minimal, Single Row
const ExportSection = ({ jobId, allPapers, summaryData, essentialPapers, onCopySuccess }) => {
  const [copied, setCopied] = useState(false);
  
  const handleCopy = async () => {
    try {
      // Build summary content to copy
      let summaryText = '';
      
      if (summaryData?.title) {
        summaryText += `${summaryData.title}\n\n`;
      }
      
      if (summaryData?.declaration) {
        summaryText += `${summaryData.declaration}\n\n`;
      }
      
      // Add essential papers info (use essentialPapers prop if available, otherwise check summaryData)
      const papersToInclude = essentialPapers || summaryData?.essentialPapers || [];
      if (papersToInclude.length > 0) {
        summaryText += `Start with These ${papersToInclude.length} Papers:\n\n`;
        papersToInclude.forEach((paper, index) => {
          summaryText += `${index + 1}. ${paper.title || 'Untitled'}\n`;
          if (paper.author) {
            summaryText += `   ${paper.author}`;
            if (paper.year) {
              summaryText += ` (${paper.year})`;
            }
            summaryText += `\n`;
          }
          if (paper.readingReasons && paper.readingReasons.length > 0) {
            summaryText += `   Why: ${paper.readingReasons[0]}\n`;
          }
          if (paper.actionItems && paper.actionItems.length > 0) {
            // Remove markdown formatting for plain text
            const actionText = paper.actionItems[0].instruction
              .replace(/\*\*/g, '')
              .replace(/\*/g, '')
              .replace(/\n{3,}/g, '\n\n');
            summaryText += `   What to do: ${actionText}\n`;
          }
          if (paper.link) {
            summaryText += `   Link: ${paper.link}\n`;
          }
          summaryText += `\n`;
        });
      }
      
      if (summaryData?.howToProceed) {
        // Remove markdown formatting for plain text
        const howToText = summaryData.howToProceed
          .replace(/\*\*/g, '')
          .replace(/\*/g, '')
          .replace(/^[-*]\s+/gm, '• ')
          .replace(/\n{3,}/g, '\n\n');
        summaryText += `How to Proceed:\n${howToText}\n\n`;
      }
      
      if (summaryData?.authority) {
        summaryText += `${summaryData.authority}\n\n`;
      }
      
      if (summaryData?.exclusionNote) {
        summaryText += `Not Included:\n${summaryData.exclusionNote}\n\n`;
      }
      
      // Add shareable link at the end
      if (jobId && typeof window !== 'undefined') {
        summaryText += `\nShareable link: ${window.location.origin}?jobId=${jobId}`;
      }
      
      await navigator.clipboard.writeText(summaryText.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      if (onCopySuccess) {
        onCopySuccess("Summary copied to clipboard");
      }
    } catch (error) {
      console.error("Copy error:", error);
      if (onCopySuccess) {
        onCopySuccess("Copy failed", "destructive");
      }
    }
  };
  
  if (!jobId || !allPapers || allPapers.length === 0) return null;
  
  return (
    <div className="mt-4 mb-10 flex items-center gap-2 flex-wrap">
      <span className="text-sm text-gray-400 mr-1">Export:</span>
      <button
        onClick={async () => {
          try {
            const response = await fetch(`/api/research/export/zotero?jobId=${jobId}`);
            if (response.ok) {
              const blob = await response.blob();
              const url = window.URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `cicadus-papers-${jobId}.ris`;
              document.body.appendChild(a);
              a.click();
              window.URL.revokeObjectURL(url);
              document.body.removeChild(a);
            }
          } catch (error) {
            console.error("Export error:", error);
          }
        }}
        className="px-2 py-1 bg-[#1B1B1B] border border-[#B7FF77]/30 text-white rounded hover:bg-[#B7FF77]/10 transition-all text-xs"
        title="Export to Zotero (RIS)"
      >
        RIS
      </button>
      
      <button
        onClick={async () => {
          try {
            const response = await fetch(`/api/research/export/csv?jobId=${jobId}`);
            if (response.ok) {
              const blob = await response.blob();
              const url = window.URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `cicadus-papers-${jobId}.csv`;
              document.body.appendChild(a);
              a.click();
              window.URL.revokeObjectURL(url);
              document.body.removeChild(a);
            }
          } catch (error) {
            console.error("Export error:", error);
          }
        }}
        className="px-2 py-1 bg-[#1B1B1B] border border-[#B7FF77]/30 text-white rounded hover:bg-[#B7FF77]/10 transition-all text-xs"
        title="Export Papers (CSV)"
      >
        CSV
      </button>
      
      <button
        onClick={async () => {
          try {
            const response = await fetch(`/api/research/export/excel?jobId=${jobId}`);
            if (response.ok) {
              const blob = await response.blob();
              const url = window.URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `cicadus-analysis-${jobId}.xlsx`;
              document.body.appendChild(a);
              a.click();
              window.URL.revokeObjectURL(url);
              document.body.removeChild(a);
            }
          } catch (error) {
            console.error("Export error:", error);
          }
        }}
        className="px-2 py-1 bg-[#1B1B1B] border border-[#B7FF77]/30 text-white rounded hover:bg-[#B7FF77]/10 transition-all text-xs"
        title="Export Analysis (Excel)"
      >
        Excel
      </button>
      
      <button
        onClick={async () => {
          try {
            const response = await fetch(`/api/research/export/docx?jobId=${jobId}`);
            if (response.ok) {
              const blob = await response.blob();
              const url = window.URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `cicadus-report-${jobId}.docx`;
              document.body.appendChild(a);
              a.click();
              window.URL.revokeObjectURL(url);
              document.body.removeChild(a);
            }
          } catch (error) {
            console.error("Export error:", error);
          }
        }}
        className="px-2 py-1 bg-[#1B1B1B] border border-[#B7FF77]/30 text-white rounded hover:bg-[#B7FF77]/10 transition-all text-xs"
        title="Export Report (DOCX)"
      >
        DOCX
      </button>
      
      <button
        onClick={handleCopy}
        className="px-2 py-1 bg-[#1B1B1B] border border-[#B7FF77]/30 text-white rounded hover:bg-[#B7FF77]/10 transition-all text-xs flex items-center gap-1"
        title="Copy shareable link"
      >
        {copied ? (
          <>
            <Check className="w-3 h-3" />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Clipboard className="w-3 h-3" />
            <span>Copy</span>
          </>
        )}
      </button>
    </div>
  );
};

// Compact Other papers button with Right-Side Overlay (matching Perplexity style)
// Uses createPortal to render outside component hierarchy, similar to PDFUpload
const AdditionalPapersAccordion = ({ additionalPapers, essentialPapersCount, userQuery, isOpen, onToggle }) => {
  const [expandedPapers, setExpandedPapers] = useState({});
  const [mounted, setMounted] = useState(false);
  
  // Ensure we're in the browser before using portal
  useEffect(() => {
    setMounted(true);
  }, []);
  
  // Prevent body scroll when overlay is open
  useEffect(() => {
    if (isOpen && mounted) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    
    // Cleanup on unmount
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, mounted]);
  
  // Toggle individual paper accordion
  const togglePaper = (index, e) => {
    e.preventDefault();
    e.stopPropagation();
    setExpandedPapers(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };
  
  // Overlay content to be portaled - Centered Perplexity-style modal
  const overlayContent = isOpen && mounted ? (
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        onClick={onToggle}
      >
        {/* Centered Modal - Perplexity Style */}
        <div 
          className="relative w-full max-w-2xl max-h-[85vh] bg-[#0f0f0f] rounded-2xl border border-[#2a2a2a] shadow-2xl flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#2a2a2a] flex-shrink-0">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold text-white">Other papers</h2>
              <span className="text-xs text-gray-500 bg-[#1a1a1a] px-2 py-0.5 rounded-full">
                {additionalPapers.length}
              </span>
            </div>
            <button
              onClick={onToggle}
              className="p-2 rounded-lg hover:bg-[#1a1a1a] transition-colors"
            >
              <svg className="w-5 h-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          
          {/* Scrollable List */}
          <div className="flex-1 overflow-y-auto">
            <div className="p-4 space-y-3">
              {additionalPapers.map((paper, index) => {
                const rawScore = paper.relevanceScore || 0;
                const relevancePercent = Math.min(100, Math.round(rawScore > 1 ? rawScore : rawScore * 100));
                const isExpanded = expandedPapers[index];
                
                return (
                  <div
                    key={`source-${paper.doi || paper.paperId || index}`}
                    className="rounded-xl bg-[#1a1a1a] border border-[#2a2a2a] overflow-hidden hover:border-[#3a3a3a] transition-all duration-200"
                  >
                    {/* Paper Item - Always visible */}
                    <button
                      onClick={(e) => togglePaper(index, e)}
                      className="w-full text-left p-4 hover:bg-[#222]/50 transition-colors"
                    >
                      <div className="flex items-start gap-4">
                        {/* Number Badge */}
                        <span className="flex-shrink-0 w-7 h-7 rounded-lg bg-[#2a2a2a] flex items-center justify-center text-sm text-gray-300 font-medium">
                          {essentialPapersCount + index + 1}
                        </span>
                        
                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          {/* Title */}
                          <h4 className="text-sm text-gray-100 font-medium leading-snug mb-2">
                            {cleanText(paper.title) || "Untitled"}
                          </h4>
                          
                          {/* Why not this paper - shown instead of abstract */}
                          {paper.exclusionReason ? (
                            <p className="text-xs text-gray-400 leading-relaxed mb-2.5 line-clamp-2">
                              {cleanText(paper.exclusionReason)}
                            </p>
                          ) : (
                            <p className="text-xs text-gray-400 leading-relaxed mb-2.5 line-clamp-2 italic">
                              Lower priority compared to selected essential papers.
                            </p>
                          )}
                          
                          {/* Quality badges only — no discovery-source labels */}
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isScopusIndexedPaper(paper) && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded border border-[#B7FF77]/30 bg-[#B7FF77]/10 text-[#B7FF77]">
                                Scopus indexed
                              </span>
                            )}
                            {getPaperQuartile(paper) && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded border border-[#B7FF77]/30 bg-[#B7FF77]/10 text-[#B7FF77]">
                                {getPaperQuartile(paper)}
                              </span>
                            )}
                            {relevancePercent > 0 && (
                              <span className={`text-[10px] font-medium ${relevancePercent >= 90 ? 'text-[#B7FF77]' : relevancePercent >= 70 ? 'text-yellow-500' : 'text-gray-500'}`}>
                                {relevancePercent}%
                              </span>
                            )}
                          </div>
                        </div>
                        
                        {/* Chevron */}
                        <svg 
                          className={`w-5 h-5 text-gray-500 flex-shrink-0 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} 
                          fill="none" 
                          viewBox="0 0 24 24" 
                          stroke="currentColor"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </button>
                    
                    {/* Expanded Content - "Why not this paper" */}
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-0 border-t border-[#2a2a2a] bg-[#151515]">
                        <div className="pl-11 pt-3">
                          {/* Why not this paper section */}
                          {paper.exclusionReason ? (
                            <div className="p-3 rounded-lg bg-[#0a0a0a] border border-[#222]">
                              <p className="text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wide">Why not essential?</p>
                              <p className="text-sm text-gray-300 leading-relaxed">
                                {cleanText(paper.exclusionReason)}
                              </p>
                            </div>
                          ) : (
                            <div className="p-3 rounded-lg bg-[#0a0a0a] border border-[#222]">
                              <p className="text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wide">Why not essential?</p>
                              <p className="text-sm text-gray-400 italic">
                                Lower priority compared to selected essential papers.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  ) : null;
  
  return (
    <div className="mt-6 font-poppins">
      {/* Compact Other papers button - Only count badge */}
      <button
        onClick={onToggle}
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full transition-all duration-200 text-sm ${
          isOpen 
            ? 'bg-[#B7FF77]/20 border border-[#B7FF77]/50 text-[#B7FF77]' 
            : 'bg-[#1B1B1B]/80 border border-[#333] hover:border-[#B7FF77]/40 hover:bg-[#1B1B1B] text-gray-300'
        }`}
      >
        <span className="font-medium">Other papers</span>
        <span className={`px-1.5 py-0.5 rounded text-xs font-semibold ${isOpen ? 'bg-[#B7FF77]/30' : 'bg-[#B7FF77]/20 text-[#B7FF77]'}`}>
          {additionalPapers.length}
        </span>
      </button>
      
      {/* Render overlay via portal to document.body - escapes component hierarchy */}
      {mounted && typeof document !== 'undefined' && createPortal(overlayContent, document.body)}
    </div>
  );
};

// Research Results Component - Handles state for showing/hiding additional papers
const ResearchResults = ({ data, message, jobId }) => {
  const [showAdditionalPapers, setShowAdditionalPapers] = useState(false);
  
  // REVAMPED: Support both old and new structure
  const essentialPapers = Array.isArray(data.essentialPapers)
    ? data.essentialPapers.map(normalizePaperForDisplay)
    : [];
  const additionalPapers = Array.isArray(data.additionalPapers)
    ? data.additionalPapers.map(normalizePaperForDisplay)
    : [];
  const allPapers = [...essentialPapers, ...additionalPapers];
  
  return (
    <PaperContext.Provider value={{ papers: allPapers }}>
      <div className="space-y-4">
        {/* Summary Section with Essential Papers */}
        <div className="p-6 mb-6">
          {/* Title */}
          {data.summary?.title && (
            <h2 className="text-2xl font-medium text-[#B7FF77] mb-4">
              {cleanText(data.summary?.title)}
            </h2>
          )}
          
          {/* Declaration */}
          {data.summary?.declaration && (
            <div className="mb-6 text-md text-gray-300 font-poppins">
              {cleanText(data.summary.declaration)}
            </div>
          )}
          
          {/* Selection Criteria */}
          {data.summary?.selectionCriteria && (
            <div className="mb-6 p-4 bg-[#1B1B1B]/50 border border-[#B7FF77]/20 rounded-lg">
              <h3 className="text-sm font-semibold text-[#B7FF77] mb-2">Selection Criteria</h3>
              <p className="text-sm text-gray-300 leading-relaxed">
                {cleanText(data.summary.selectionCriteria)}
              </p>
            </div>
          )}
          
          {/* Essential Papers - Using PaperAccordion UI */}
          {essentialPapers.length > 0 && (
            <div className="mb-6">
              <h3 className="text-xl font-semibold text-[#B7FF77] mb-4">
                Start with These {essentialPapers.length} Papers
              </h3>
              
              <div className="border-l-2 font-poppins border-[#B7FF77]/30 pl-4 py-2">
                <div className="space-y-2">
                  {essentialPapers.map((paper, index) => (
                    <PaperAccordion 
                      key={`essential-${paper.doi || paper.paperId || paper.title}-${index}`}
                      paper={{
                        title: displayText(paper.title, "Untitled"),
                        author: displayAuthors(paper.author || paper.authors, "Unknown Author"),
                        year: paper.year || "N/A",
                        abstract: "", // Don't show abstract for essential papers
                        citations: paper.citations || paper.citationCount,
                        link: paper.url || paper.link,
                        doi: paper.doi,
                        source: paper.source,
                        publisher: paper.publisher,
                        publisherFamily: paper.publisherFamily,
                        quartile: paper.quartile,
                        scopusIndexed: paper.scopusIndexed,
                        issn: paper.issn,
                        venue: paper.venue || paper.journal,
                        journal: paper.journal || paper.venue,
                        searchStrategy: paper.searchStrategy,
                        // relevanceScore removed for essential papers
                        relevanceReason: paper.relevanceReason,
                        qualityMetrics: paper.qualityMetrics,
                        readingReasons: paper.readingReasons,
                        actionItems: paper.actionItems,
                        accessibility: paper.accessibility,
                        connectionType: paper.connectionType,
                        extractionStatus: paper.extractionStatus,
                        citation_tree: paper.citation_tree || paper.citationTree,
                        citationJobUuid: paper.citationJobUuid,
                      }}
                      userQuery={data.query || message?.userQuery || ""}
                      paperNumber={index + 1}
                      isEssential={true}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
          
          {/* How to Proceed Section - Dynamically Generated with Bullet Points */}
          {data.summary?.howToProceed && (() => {
            // Normalize: replace em dashes and " - " section separators with line breaks, then clean
            let normalizedContent = normalizeParagraphBreaks(cleanText(data.summary.howToProceed));
            
            // Step 1: Handle single-paragraph content - split on any remaining em-dash patterns
            // If content has no line breaks but contains em-dashes, split it
            if (!normalizedContent.includes('\n') && (normalizedContent.includes('–') || normalizedContent.includes('—'))) {
              // Split on em-dashes with spaces around them
              normalizedContent = normalizedContent
                .replace(/\s+[–—]\s+/g, '\n\n- ')
                // Ensure first segment also becomes a bullet if it starts with action words
                .replace(/^(Start|Next|Then|Focus|Finally|Explore|Delve|Contextualize)/i, '- $&');
            }
            
            // Step 2: Convert em-dashes and en-dashes to proper markdown bullets
            normalizedContent = normalizedContent
              // Convert em-dashes at start of line to bullets
              .replace(/^[\u2013\u2014\u2015]\s+/gm, '- ')
              // Convert em-dashes after newlines to bullets
              .replace(/\n[\u2013\u2014\u2015]\s+/g, '\n- ')
              // Convert em-dashes in middle of text (with spaces) to new bullet points
              .replace(/\s+[\u2013\u2014\u2015]\s+/g, '\n\n- ');
            
            // Step 3: Ensure proper markdown bullet format
            normalizedContent = normalizedContent
              // Normalize bullet spacing
              .replace(/^-\s+/gm, '- ')
              .replace(/^\*\s+/gm, '- ') // Convert asterisks to dashes for consistency
              // Ensure consistent bullet format
              .replace(/\n-\s+/g, '\n- ');
            
            // Step 4: Split long paragraphs that contain multiple logical segments
            // Look for patterns like "Start with... – Next... – Focus..." and split them
            const lines = normalizedContent.split('\n');
            const processedLines = [];
            
            for (let i = 0; i < lines.length; i++) {
              const line = lines[i].trim();
              if (!line) {
                processedLines.push('');
                continue;
              }
              
              // If line doesn't start with a bullet but contains em-dash patterns, split it
              if (!line.match(/^[-*]\s/) && (line.includes('–') || line.includes('—'))) {
                // Split on em-dashes that are preceded by text
                const segments = line.split(/\s+[–—]\s+/);
                segments.forEach((segment, idx) => {
                  if (idx === 0) {
                    // First segment - check if it should be a bullet
                    if (segment.trim().match(/^(Start|Next|Then|Focus|Finally|Explore|Delve)/i)) {
                      processedLines.push(`- ${segment.trim()}`);
                    } else {
                      processedLines.push(segment.trim());
                    }
                  } else {
                    // Subsequent segments become new bullets
                    processedLines.push('');
                    processedLines.push(`- ${segment.trim()}`);
                  }
                });
              } else {
                processedLines.push(line);
              }
            }
            
            normalizedContent = processedLines.join('\n');
            
            // Step 5: Ensure proper spacing between bullet points
            normalizedContent = normalizedContent
              // Add blank line before bullet if previous line wasn't blank and wasn't a bullet
              .replace(/([^\n-])\n(-)/g, '$1\n\n$2')
              // Ensure bullets are separated by at least one blank line
              .replace(/(-\s+[^\n]+)\n(-)/g, '$1\n\n$2')
              // Normalize multiple consecutive newlines (max 2)
              .replace(/\n{3,}/g, '\n\n')
              // Clean up any trailing whitespace
              .trim();
            
            return (
              <div className="mb-6">
                <h3 className="text-xl font-semibold text-[#B7FF77] mb-4">How to Proceed</h3>
                <div className="text-gray-300 text-md leading-relaxed">
                  <ReactMarkdown 
                    components={{
                      ...createMarkdownComponents(),
                      ul: ({ children }) => (
                        <div className="text-gray-300 space-y-4 mb-4">
                          {children}
                        </div>
                      ),
                      li: ({ children }) => (
                        <div className="text-gray-300 leading-relaxed mb-4">
                          {children}
                        </div>
                      ),
                      p: ({ children }) => (
                        <p className="text-gray-300 leading-relaxed mb-4">
                          {children}
                        </p>
                      ),
                      strong: ({ children }) => (
                        <strong className="font-semibold text-white">{children}</strong>
                      ),
                      // Handle line breaks within content
                      br: () => <br className="mb-2" />
                    }}
                  >
                    {normalizedContent}
                  </ReactMarkdown>
                </div>
              </div>
            );
          })()}
          
          {/* Authority statement */}
          {data.summary?.authority && (
            <div className="text-white mt-6 font-poppins leading-relaxed">
              {cleanText(data.summary.authority)}
            </div>
          )}
          
          {/* Additional Papers - Perplexity-style Sources UI */}
          {additionalPapers.length > 0 && (
            <AdditionalPapersAccordion
              additionalPapers={additionalPapers}
              essentialPapersCount={essentialPapers.length}
              userQuery={data.query || message?.userQuery || ""}
              isOpen={showAdditionalPapers}
              onToggle={() => setShowAdditionalPapers(!showAdditionalPapers)}
            />
          )}
          
          {/* Export Section - Minimal, Single Row */}
          <ExportSection 
            jobId={jobId} 
            allPapers={allPapers}
            summaryData={data.summary}
            essentialPapers={essentialPapers}
            onCopySuccess={(message, variant) => {
              toast({ title: message, variant: variant || "default" });
            }}
          />
        </div>
      </div>
    </PaperContext.Provider>
  );
};

// Component for paginated papers list
const PapersListWithPagination = ({ papers, userQuery, startNumber = 1, isAdditional = false }) => {
  const [visibleCount, setVisibleCount] = useState(10); // Show 10 initially (more than 6)
  const papersPerPage = 10; // Show 10 more each time
  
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
                title: displayText(paper.title, "Untitled"),
                author: displayAuthors(paper.author || paper.authors, "Unknown Author"),
                year: paper.year || "N/A",
                abstract: paper.abstract || "No abstract available",
                citations: paper.citations || paper.citationCount,
                link: paper.url || paper.link,
                doi: paper.doi,
                source: paper.source,
                publisher: paper.publisher,
                publisherFamily: paper.publisherFamily,
                quartile: paper.quartile,
                scopusIndexed: paper.scopusIndexed,
                issn: paper.issn,
                venue: paper.venue || paper.journal,
                journal: paper.journal || paper.venue,
                searchStrategy: paper.searchStrategy,
                relevanceScore: paper.relevanceScore,
                relevanceReason: paper.relevanceReason,
                qualityMetrics: paper.qualityMetrics,
                readingReasons: paper.readingReasons,
                actionItems: paper.actionItems,
                accessibility: paper.accessibility,
                connectionType: paper.connectionType,
                extractionStatus: paper.extractionStatus,
                exclusionReason: paper.exclusionReason, // Why this paper wasn't chosen as essential
                citation_tree: paper.citation_tree || paper.citationTree,
                citationJobUuid: paper.citationJobUuid,
              }}
              userQuery={userQuery}
              paperNumber={startNumber + index}
              isAdditional={isAdditional}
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

const PaperAccordion = ({ paper, userQuery, paperNumber, isEssential = false, isAdditional = false }) => {
  const { isReadOnlyDemo } = useDemoMode();
  const TREE_PROGRESS_PHASES = {
    STARTING: 'Starting...',
    SUBMITTING: 'Creating job...',
    PROCESSING: 'Building citation tree...',
    FINALIZING: 'Finalizing...',
    COMPLETE: 'Citation tree complete!',
  };
  const [isOpen, setIsOpen] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [analysis, setAnalysis] = useState('');
  const [isLoadingAnalysis, setIsLoadingAnalysis] = useState(false);
  const [isLoadingTree, setIsLoadingTree] = useState(false);
  const [treeProgress, setTreeProgress] = useState(0);
  const [treePhase, setTreePhase] = useState(TREE_PROGRESS_PHASES.STARTING);
  const [citationId, setCitationId] = useState(null);
  const [citationTreeData, setCitationTreeData] = useState(null);
  const contentRef = useRef(null);
  const pollingTimeoutRef = useRef(null);
  const [contentHeight, setContentHeight] = useState(0);
  const [treePopupOpen, setTreePopupOpen] = useState(false);
  const [selectedCitationId, setSelectedCitationId] = useState(null);
  const [selectedCitationData, setSelectedCitationData] = useState(null);
  /** citation_jobs.id (UUID) — for semantic KB + PDF URL; not the tree's `pdf_…` id */
  const [citationJobUuid, setCitationJobUuid] = useState(null);
  const [savedPapers, setSavedPapers] = useState(new Set());
  const [savingPaper, setSavingPaper] = useState(false);

  // Pre-seeded citation tree (e.g. public demo snapshots) — no job polling required
  useEffect(() => {
    const embedded = paper.citation_tree || paper.citationTree;
    if (!embedded || typeof embedded !== "object") return;
    const rootId = embedded.id || embedded.arxivId;
    if (!rootId) return;
    const withJob =
      paper.citationJobUuid && typeof paper.citationJobUuid === "string"
        ? { ...embedded, citationJobUuid: paper.citationJobUuid }
        : { ...embedded };
    setCitationTreeData(withJob);
    setCitationId(withJob.id || withJob.arxivId);
    if (paper.citationJobUuid) setCitationJobUuid(paper.citationJobUuid);
  }, [paper.citation_tree, paper.citationTree, paper.citationJobUuid]);

  // Ensure paper data is properly formatted with type checking
  const safeTitle = displayText(paper.title, "Untitled");
  const safeAuthors = displayAuthors(paper.author || paper.authors, "Unknown Author");
  const safeYear = displayText(paper.year, "N/A");
  const safeAbstract = cleanAbstract(displayText(paper.abstract, "")) || "No abstract available";
  const safeLink = typeof paper.link === 'string' ? paper.link :
                  typeof paper.url === 'string' ? paper.url : "#";
  const safePublisher = displayText(paper.publisher, "");
  const citationCountLabel = displayCount(paper.citations || paper.citationCount);
  const safeJournal = getPaperJournalName(paper);
  const paperQuartile = getPaperQuartile(paper);
  const showScopusIndexed = isScopusIndexedPaper(paper);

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
    const identifiers = getVisualizationIdentifiers({
      ...paper,
      title: safeTitle,
      url: safeLink,
      link: safeLink,
    });

    // If we already have tree data for THIS paper, show it
    if (citationTreeData && titlesLikelySamePaper(citationTreeData.title, safeTitle)) {
      window.dispatchEvent(new CustomEvent('showCitationTree', {
        detail: {
          id: citationId || citationTreeData.id,
          tree: citationTreeData,
          jobId: citationJobUuid || undefined,
          type: 'tree'
        }
      }));
      return;
    }

    if (isReadOnlyDemo) {
      toast({
        title: "Sign in to run Cicadus",
        description: "This demo includes pre-built graphs for the featured papers. Sign in to generate trees for any paper.",
        duration: 5000,
      });
      return;
    }

    setIsLoadingTree(true);
    setTreeProgress(5);
    setTreePhase(TREE_PROGRESS_PHASES.SUBMITTING);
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
          ],
          paperTitle: safeTitle,
          doi: identifiers.doi,
          arxivId: identifiers.arxivId,
          semanticScholarId: identifiers.semanticScholarId,
          paperId: identifiers.paperId,
        })
      });

      if (!response.ok) throw new Error('Failed to submit citation tree job');
      const data = await response.json();
      
      // If we have a direct tree result (legacy path), use it immediately
      if (data.tree) {
        const withJob = data.jobId
          ? { ...data.tree, citationJobUuid: data.jobId }
          : data.tree;
        console.log("📊 Direct tree result received:", {
          id: withJob.id,
          treeData: withJob,
          jobId: data.jobId,
        });
        if (data.jobId) setCitationJobUuid(data.jobId);
        setCitationId(withJob.id);
        setCitationTreeData(withJob);
        
        setTreeProgress(100);
        setTreePhase(TREE_PROGRESS_PHASES.COMPLETE);
        setIsLoadingTree(false);
        window.dispatchEvent(new CustomEvent('showCitationTree', {
          detail: {
            id: withJob.id,
            tree: withJob,
            jobId: data.jobId,
            paperKnowledgeBase: withJob.paperKnowledgeBase,
            type: 'tree'
          }
        }));
        return;
      }

      // If we have a job ID, start polling
      if (data.jobId) {
        console.log("📊 Citation tree job submitted, starting polling:", data.jobId);
        setTreeProgress(15);
        setTreePhase(TREE_PROGRESS_PHASES.PROCESSING);
        await pollCitationJob(data.jobId);
      } else {
        throw new Error('No tree data or job ID received');
      }
    } catch (error) {
      console.error('Error generating tree:', error);
      setIsLoadingTree(false);
      setTreeProgress(0);
      setTreePhase(TREE_PROGRESS_PHASES.STARTING);
    }
  };

  const pollCitationJob = async (jobId) => {
    const pollInterval = 5000; // faster UI updates, still gentle on backend
    const maxPollingMs = 30 * 60 * 1000; // 30 minutes hard cap for long citation jobs
    const maxStallMs = 12 * 60 * 1000; // allow long flat-progress phases (Gemini batches, Crossref)
    const startedAt = Date.now();
    let lastProgressAt = Date.now();
    let lastProgressValue = -1;
    let pollCount = 0;

    const poll = async () => {
      try {
        pollCount++;
        console.log(`📊 Polling citation job ${jobId}, attempt ${pollCount}`);

        const statusResponse = await fetch(`/api/citation-jobs/status/${jobId}`);
        if (!statusResponse.ok) {
          throw new Error(`Failed to check job status: ${statusResponse.status}`);
        }

        const jobStatus = await statusResponse.json();
        console.log(`📊 Job status:`, jobStatus);
        console.log(`📊 Job status type:`, typeof jobStatus.status);
        console.log(`📊 Job result structure:`, jobStatus.result);
        const hasServerProgress = Number.isFinite(Number(jobStatus.progress));
        let normalizedProgress = hasServerProgress
          ? Math.max(0, Math.min(100, Number(jobStatus.progress)))
          : Math.max(0, lastProgressValue);

        // If backend doesn't provide progress in some statuses, keep UI moving gently.
        if (!hasServerProgress && (jobStatus.status === 'pending' || jobStatus.status === 'processing')) {
          normalizedProgress = Math.min(95, Math.max(10, normalizedProgress + 1));
        }

        if (normalizedProgress > lastProgressValue) {
          lastProgressValue = normalizedProgress;
          lastProgressAt = Date.now();
        }
        setTreeProgress(normalizedProgress);
        if (jobStatus.progressMessage && typeof jobStatus.progressMessage === 'string') {
          setTreePhase(jobStatus.progressMessage);
        } else if (jobStatus.status === 'processing') {
          setTreePhase(TREE_PROGRESS_PHASES.PROCESSING);
        } else if (jobStatus.status === 'pending') {
          setTreePhase(TREE_PROGRESS_PHASES.SUBMITTING);
        }

        switch (jobStatus.status) {
          case 'complete':
            // Job completed successfully
            console.log("📊 Job completed, checking result structure:", jobStatus);
            
            if (jobStatus.result?.citationTree) {
              const merged =
                mergeCitationTreeWithJobResult(jobStatus.result) ||
                jobStatus.result.citationTree;
              const withJob = {
                ...merged,
                citationJobUuid: jobId,
              };
              console.log("✅ Citation tree job completed:", withJob.id, {
                hasPaperKb: !!withJob.paperKnowledgeBase,
              });
              setCitationJobUuid(jobId);
              setCitationTreeData(withJob);
              setCitationId(withJob.id || withJob.arxivId);
              
              // Show the citation tree (include paperKnowledgeBase from result_json)
              window.dispatchEvent(new CustomEvent('showCitationTree', {
                detail: {
                  id: withJob.id || withJob.arxivId,
                  tree: withJob,
                  jobId,
                  paperKnowledgeBase: jobStatus.result.paperKnowledgeBase,
                  type: 'tree'
                }
              }));
            } else {
              console.error("❌ Job completed but no citation tree data found");
              console.error("❌ Result structure:", jobStatus.result);
            }
            setTreeProgress(100);
            setTreePhase(TREE_PROGRESS_PHASES.COMPLETE);
            setIsLoadingTree(false);
            return; // Stop polling

          case 'error':
            // Job failed
            console.error("❌ Citation tree job failed:", jobStatus.error || jobStatus.message);
            setIsLoadingTree(false);
            setTreeProgress(0);
            setTreePhase(TREE_PROGRESS_PHASES.STARTING);
            return; // Stop polling

          case 'pending':
          case 'processing':
            // Keep polling while backend is progressing; stop only on real stall or hard cap.
            if (Date.now() - startedAt > maxPollingMs) {
              console.error(`❌ Citation tree polling exceeded ${Math.round(maxPollingMs / 60000)} minutes`);
              setIsLoadingTree(false);
              setTreeProgress(0);
              setTreePhase(TREE_PROGRESS_PHASES.STARTING);
              return;
            }
            if (Date.now() - lastProgressAt > maxStallMs) {
              console.error(`❌ Citation tree polling stalled for ${Math.round(maxStallMs / 60000)} minutes with no progress`);
              setIsLoadingTree(false);
              setTreeProgress(0);
              setTreePhase(TREE_PROGRESS_PHASES.STARTING);
              return;
            }
            // Schedule next poll
            pollingTimeoutRef.current = setTimeout(poll, pollInterval);
            break;

          default:
            console.warn(`⚠️ Unknown job status: ${jobStatus.status}`);
            if (Date.now() - startedAt > maxPollingMs) {
              setIsLoadingTree(false);
              setTreeProgress(0);
              setTreePhase(TREE_PROGRESS_PHASES.STARTING);
              return;
            }
            pollingTimeoutRef.current = setTimeout(poll, pollInterval);
        }
      } catch (error) {
        console.error(`❌ Error polling citation job ${jobId}:`, error);
        if (Date.now() - startedAt > maxPollingMs) {
          console.error(`❌ Citation tree polling exceeded ${Math.round(maxPollingMs / 60000)} minutes after errors`);
          setIsLoadingTree(false);
          setTreeProgress(0);
          setTreePhase(TREE_PROGRESS_PHASES.STARTING);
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
    if (isReadOnlyDemo) return;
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
  }, [isOpen, hasLoadedSavedPapers, isReadOnlyDemo]);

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
        const incomingTitle = treeTitle || tree?.title;
        if (tree && incomingTitle && titlesLikelySamePaper(safeTitle, incomingTitle)) {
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
                {(showScopusIndexed || paperQuartile) && (
                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    {showScopusIndexed && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded border border-[#B7FF77]/30 bg-[#B7FF77]/10 text-[#B7FF77]">
                        Scopus indexed
                      </span>
                    )}
                    {paperQuartile && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded border border-[#B7FF77]/30 bg-[#B7FF77]/10 text-[#B7FF77]">
                        {paperQuartile}
                      </span>
                    )}
                  </div>
                )}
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
            
            {/* Relevance score with tooltip - Hide for essential papers */}
            {paper.relevanceScore !== undefined && !isEssential && (
              <div className="flex items-center gap-1">
                <span className="text-gray-400 text-xs">Relevance:</span>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="px-2 py-1 bg-[#B7FF77]/20 text-[#B7FF77] rounded text-xs font-medium cursor-help">
                      {Math.round(Math.max(0, Math.min(1, paper.relevanceScore)) * 100)}%
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs">
                    <div className="text-sm">
                      <div className="font-semibold text-[#B7FF77] mb-1">Relevance Score: {Math.round(Math.max(0, Math.min(1, paper.relevanceScore)) * 100)}%</div>
                      <div className="text-gray-300 text-xs">
                        {displayText(paper.relevanceReason, "No reasoning provided")}
                      </div>
                    </div>
                  </TooltipContent>
                </Tooltip>
              </div>
            )}
            
            {/* Accessibility indicator - Shows if paper has free access */}
            {(() => {
              const url = paper.link || paper.url || '';
              const isArxiv = url.includes('arxiv.org') || paper.arxivId;
              const hasPdf = paper.pdfUrl || paper.hasFullText;
              const isPmc = url.includes('ncbi.nlm.nih.gov/pmc');
              const isOpenAccess = paper.openAccess || paper.isOpenAccess || paper.accessibilityType === 'full-free' || paper.accessibilityType === 'pdf-available';
              
              if (hasPdf || isArxiv || isOpenAccess) {
                return (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="px-2 py-1 bg-green-500/20 text-green-400 rounded text-xs font-medium cursor-help flex items-center gap-1">
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
                        </svg>
                        Free
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="max-w-xs">
                      <div className="text-sm">
                        <div className="font-semibold text-green-400 mb-1">Free Full Access</div>
                        <div className="text-gray-300 text-xs">
                          {isArxiv ? 'ArXiv preprint - freely available' :
                           hasPdf ? 'Full text PDF available' :
                           isPmc ? 'PubMed Central - open access' :
                           'Open access publication'}
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                );
              } else if (isPmc) {
                return (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded text-xs font-medium cursor-help">
                        PMC
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="top">
                      <div className="text-sm text-gray-300">PubMed Central - likely free access</div>
                    </TooltipContent>
                  </Tooltip>
                );
              }
              return null;
            })()}
            
            {isOpen && (
              <>
                {/* Save Paper Button */}
                {!isReadOnlyDemo && (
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
                )}

                {/* Visualize Paper Button (hidden when citation tree disabled) */}
                {!CITATION_TREE_HIDDEN && (
                <button
                  onClick={() => {
                    if (citationTreeData && titlesLikelySamePaper(citationTreeData.title, safeTitle)) {
                      handleShowTree();
                    } else {
                      handleBuildTree();
                    }
                  }}
                  disabled={isLoadingTree}
                  className={`px-3 py-1 text-sm bg-[#B7FF77] font-poppins text-black rounded hover:bg-[#9BE62A] transition-all duration-200 flex items-center gap-2 ${
                    isLoadingTree ? 'min-w-[220px]' : ''
                  } ${
                    isLoadingTree ? 'opacity-75 cursor-not-allowed' : ''
                  }`}
                >
                  {isLoadingTree ? (
                    <>
                      <div className="animate-spin h-4 w-4 border-2 border-black border-t-transparent rounded-full" />
                      <span className="truncate max-w-[132px]">
                        {Math.max(0, Math.min(100, treeProgress))}% {treePhase || TREE_PROGRESS_PHASES.PROCESSING}
                      </span>
                    </>
                  ) : citationTreeData ? (
                    <>
                      <SearchIcon className="h-4 w-4" />
                      <span>Visualize paper</span>
                    </>
                  ) : (
                    'Visualize paper'
                  )}
                </button>
                )}
              </>
            )}
            {citationCountLabel && (
              <span className="text-gray-400 text-sm">
                {citationCountLabel} citations
              </span>
            )}
            {displayText(paper.searchStrategy) && (
              <span className="text-[#B7FF77] text-xs px-2 py-1 bg-[#B7FF77]/20 rounded">
                {displayText(paper.searchStrategy)}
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
              {safeJournal && (
                <div>
                  <span className="text-gray-400">Published in: </span>
                  <span className="text-gray-200">{safeJournal}</span>
                </div>
              )}
              {safePublisher && (
                <div>
                  <span className="text-gray-400">Publisher: </span>
                  <span className="text-gray-200">{safePublisher}</span>
                </div>
              )}
              {safeAbstract && !isEssential && (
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
              {citationCountLabel && (
                <div>
                  <span className="text-gray-400">Citations: </span>
                  <span className="text-gray-200">{citationCountLabel}</span>
                </div>
              )}
              
              {/* Relevance reasoning - Hide for essential papers */}
              {paper.relevanceScore !== undefined && paper.relevanceReason && !isEssential && (
                <div>
                  <span className="text-gray-400">Relevance: </span>
                  <div className="mt-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[#B7FF77] font-medium">
                        {Math.round(Math.max(0, Math.min(1, paper.relevanceScore)) * 100)}%
                      </span>
                      <span className="text-gray-500 text-xs">AI Score</span>
                    </div>
                    <p className="text-gray-300 text-sm leading-relaxed">
                      {displayText(paper.relevanceReason, "No reasoning provided")}
                    </p>
                  </div>
                </div>
              )}

              {paper.readingReasons && paper.readingReasons.length > 0 && (
                <div className="mt-4 pt-4 border-t border-gray-700">
                  <p className="text-sm font-semibold text-[#B7FF77] mb-2">Why this paper:</p>
                  <p className="text-sm text-gray-300 leading-relaxed">
                    {cleanText(paper.readingReasons[0])}
                  </p>
                </div>
              )}
              
              {/* Action items - Format with semibold subtopics and proper line breaks */}
              {paper.actionItems && paper.actionItems.length > 0 && (
                <div className="mt-4 pt-4 border-t border-gray-700">
                  <p className="text-sm font-semibold text-[#B7FF77] mb-2">What to do:</p>
                  <div className="text-sm text-gray-300 leading-relaxed">
                    <ReactMarkdown 
                      components={{
                        p: ({ children }) => <p className="text-sm text-gray-300 leading-relaxed mb-3 last:mb-0">{children}</p>,
                        strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
                        em: ({ children }) => <em className="italic">{children}</em>,
                        ul: ({ children }) => <ul className="list-disc list-inside space-y-1 ml-2 mb-3">{children}</ul>,
                        ol: ({ children }) => <ol className="list-decimal list-inside space-y-1 ml-2 mb-3">{children}</ol>,
                        li: ({ children }) => <li className="text-sm text-gray-300 mb-1">{children}</li>,
                        br: () => <br className="mb-2" />,
                        hr: () => <hr className="my-4 border-gray-600" />
                      }}
                    >
                      {/* Normalize line breaks: ensure double newlines create paragraph breaks */}
                      {cleanText(paper.actionItems[0].instruction)
                        .replace(/\n{3,}/g, '\n\n') // Normalize triple+ newlines to double
                        .replace(/\r\n/g, '\n') // Normalize Windows line breaks
                      }
                    </ReactMarkdown>
                  </div>
                </div>
              )}

              {/* Exclusion Reason - Only for additional papers */}
              {isAdditional && paper.exclusionReason && (
                <div className="mt-4 pt-4 border-t border-gray-700">
                  <p className="text-sm font-semibold text-[#B7FF77] mb-2">What worked here and why you didn't choose these:</p>
                  <p className="text-sm text-gray-300 leading-relaxed">
                    {cleanText(paper.exclusionReason)}
                  </p>
                </div>
              )}

              {/* Accessibility and Connection Type badges */}
              <div className="mt-4 pt-4 border-t border-gray-700 flex items-center gap-2 flex-wrap">
                {paper.accessibility && (
                  <span className={`text-xs px-2 py-1 rounded ${
                    paper.accessibility === 'full-text' 
                      ? 'bg-[#B7FF77]/20 text-[#B7FF77]' 
                      : 'bg-gray-600/20 text-gray-300'
                  }`}>
                    {paper.accessibility === 'full-text' ? 'Full Text' : 
                     paper.accessibility === 'pdf-available' ? 'PDF Available' : 'Abstract'}
                  </span>
                )}
                
                {paper.connectionType && (
                  <span className={`text-xs px-2 py-1 rounded ${
                    paper.connectionType === 'direct' 
                      ? 'bg-[#B7FF77]/20 text-[#B7FF77]'
                      : 'bg-yellow-500/20 text-yellow-400'
                  }`}>
                    {paper.connectionType === 'direct' ? 'Direct' : 'Foundational'}
                  </span>
                )}
              </div>
      
            </div>
          </div>
        </div>
      </div>

      {/* Citation Tree Popup (hidden when citation tree disabled) */}
      {!CITATION_TREE_HIDDEN && (
      <CitationTreePopup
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
        jobId={citationJobUuid}
      />
      )}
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
    onCancel,
    researchQuery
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
    const loadingMessageRef = useRef(null);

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

    // Effect to ensure loading message doesn't clip through input box and has proper spacing
    useEffect(() => {
        if (!message.isThinking || !loadingMessageRef.current) return;
        
        const loadingElement = loadingMessageRef.current;
        const container = document.querySelector('.chat-container');
        if (!container) return;
        
        // Function to check and scroll loading message into view with proper spacing
        const checkAndScroll = () => {
            // Get the fixed input box container (it's fixed at bottom)
            const inputContainer = document.querySelector('textarea')?.closest('form')?.parentElement;
            if (!inputContainer) return;
            
            // Calculate positions relative to viewport
            const containerRect = container.getBoundingClientRect();
            const loadingRect = loadingElement.getBoundingClientRect();
            const inputRect = inputContainer.getBoundingClientRect();
            
            // Calculate if loading message is visible and has enough space
            // We want at least 250px of space between loading message bottom and input box top
            // This matches the spacing seen in the second image for better readability
            const minSpacing = 250; // Extra space for readability (like in second image)
            const loadingBottom = loadingRect.bottom;
            const inputTop = inputRect.top;
            const currentSpacing = inputTop - loadingBottom;
            
            // Check if loading message needs to be scrolled into view
            const isClipped = loadingBottom > inputTop - 80; // 80px buffer before clipping
            const needsMoreSpace = currentSpacing < minSpacing;
            const isBelowViewport = loadingRect.top > containerRect.bottom;
            
            // Scroll if clipped, needs more space, or is below viewport
            if (isClipped || needsMoreSpace || isBelowViewport) {
                // Calculate positions relative to scroll container
                const containerScrollTop = container.scrollTop;
                const loadingOffsetTop = loadingElement.offsetTop;
                const loadingHeight = loadingElement.offsetHeight;
                
                // Calculate input box position relative to scroll container
                const inputOffsetTop = inputRect.top - containerRect.top + containerScrollTop;
                
                // Target: position loading message with minSpacing above input box
                // Account for loading message height
                const targetScroll = inputOffsetTop - minSpacing - loadingHeight;
                
                // Use scrollIntoView for smooth positioning
                requestAnimationFrame(() => {
                    // Scroll to position loading message with proper spacing
                    container.scrollTo({
                        top: Math.max(0, targetScroll - 20), // 20px extra buffer
                        behavior: 'smooth'
                    });
                });
            }
        };
        
        // Multiple checks: initial, after delay, and on resize
        const timer1 = setTimeout(checkAndScroll, 150);
        const timer2 = setTimeout(checkAndScroll, 400); // Second check after animations
        
        // Also check on window resize
        window.addEventListener('resize', checkAndScroll);
        
        return () => {
            clearTimeout(timer1);
            clearTimeout(timer2);
            window.removeEventListener('resize', checkAndScroll);
        };
    }, [message.isThinking, message.progress, message.progressMessage, message.id]);

    // Chain of thoughts for research loading: max 2, queue (new thought pushes out oldest), generated from API
    const [thoughtQueue, setThoughtQueue] = useState([]);
    const lastProgressMessageRef = useRef(null);
    useEffect(() => {
      if (!message.isThinking || queryType !== 'research' || !message.progressMessage) {
        if (!message.isThinking) lastProgressMessageRef.current = null;
        return;
      }
      if (message.progressMessage === lastProgressMessageRef.current) return;
      lastProgressMessageRef.current = message.progressMessage;
      const phase = message.progressMessage;
      fetch('/api/research/thought', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: researchQuery || '', phase })
      })
        .then((res) => res.json())
        .then((data) => {
          const thought = (data.thought || phase).trim();
          setThoughtQueue((prev) => {
            const completed = prev.map((t) => ({ ...t, completed: true }));
            const next = completed.length >= 2 ? completed.slice(1) : completed;
            next.push({ id: Date.now(), text: thought, completed: false });
            return next;
          });
        })
        .catch(() => {
          setThoughtQueue((prev) => {
            const completed = prev.map((t) => ({ ...t, completed: true }));
            const next = completed.length >= 2 ? completed.slice(1) : completed;
            next.push({ id: Date.now(), text: phase, completed: false });
            return next;
          });
        });
    }, [message.isThinking, message.progressMessage, queryType, researchQuery]);

    if (!message) return null;

    // Enhanced thinking animation: no border/background, progress bar + chain of thoughts (max 2, queue, generated)
    if (message.isThinking) {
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

      const progress = message.progress !== undefined && message.progress !== null ? Math.max(0, Math.min(100, message.progress)) : 0;
      const phase = message.progressMessage || RESEARCH_PROGRESS_PHASES.JOB_CREATED;
        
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
        <div 
          ref={loadingMessageRef}
          className="flex justify-start w-full py-1 mb-12 animate-fadeIn relative"
          id={`loading-message-${message.id}`}
          style={{ 
            scrollMarginTop: '200px',
            scrollMarginBottom: '250px',
            minHeight: '120px' // Ensure minimum height for visibility
          }}
        >
          <div className="w-full max-w-2xl mx-auto">
            {/* No border/background: minimal loading UI + chain of thoughts */}
            <div className="text-left space-y-4 relative">
              {/* Progress row: "% + stage" (explicit progress text) */}
              <div className="flex items-center justify-between">
                <span className="text-sm text-white/70 font-medium transition-all duration-500 ease-out">
                  {progress}%{" "}
                  {message.progressMessage ||
                    (queryType === 'research'
                      ? 'Researching'
                      : queryType === 'citation_tree' && !CITATION_TREE_HIDDEN
                        ? 'Building Citation Tree'
                        : 'Processing')}
                </span>
              </div>
              {/* Progress bar - minimal */}
              <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#C3FF38] to-[#67FFAA] rounded-full transition-all duration-500 ease-out"
                  style={{
                    width: `${Math.max(0, Math.min(100, progress))}%`,
                    minWidth: progress > 0 ? '4px' : '0'
                  }}
                />
              </div>
              {/* Chain of thoughts: max 2, queue (new pushes out oldest), generated from API */}
              {queryType === 'research' && thoughtQueue.length > 0 && (
                <ul className="space-y-2 list-none p-0 m-0">
                  {thoughtQueue.map((item, i) => (
                    <li
                      key={item.id}
                      className="flex items-start gap-3 text-sm animate-slide-up-fade"
                      style={{ animationDelay: `${i * 80}ms` }}
                    >
                      <span className="flex-shrink-0 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center">
                        {item.completed ? (
                          <span className="text-white/50">✓</span>
                        ) : (
                          <span className="w-4 h-4 border-2 border-[#67FFAA]/60 border-t-transparent rounded-full animate-spin" />
                        )}
                      </span>
                      <span className={item.completed ? 'text-white/50' : 'text-white/90'}>
                        {item.text}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {/* Time estimate */}
              <p className="text-xs text-white/40 font-light">
                {getEstimatedTimeRemaining() || (queryType === 'research' ? 'This may take 3-5 minutes' : queryType === 'citation_tree' && !CITATION_TREE_HIDDEN ? 'This may take 2-4 minutes' : 'This may take a few minutes')}
              </p>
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
          const jobId = message.jobId || data.jobId || null;
          
          // Use ResearchResults component which handles state
          return <ResearchResults data={data} message={message} jobId={jobId} />;
        } catch (e) {
          console.error("Failed to parse research response", e);
          return (
            <div className="space-y-4">
              <div className="bg-red-500/10 border border-red-500 text-red-400 rounded-lg p-4">
                Error displaying research results. Please try again.
              </div>
            </div>
          );
        }
      } else if (contentType === "citationTree") {
        // Citation tree completion message (tree button hidden when citation tree disabled)
        return (
          <div className="space-y-4">
            <AnimatedMarkdown 
              content={message.content}
              markdownComponents={createMarkdownComponents()}
              isVisible={isVisible}
              isNewResponse={isNewResponse}
            />
            {!CITATION_TREE_HIDDEN && message.tree && (
              <div className="mt-4 flex justify-center">
                <button
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('showCitationTree', {
                      detail: {
                        id: message.tree.id,
                        tree: message.tree,
                        jobId: message.tree.citationJobUuid,
                        paperKnowledgeBase: message.tree.paperKnowledgeBase,
                        type: 'tree'
                      }
                    }));
                  }}
                  className="px-6 py-3 bg-[#B7FF77] text-black rounded-lg hover:bg-[#9BE62A] transition-colors flex items-center gap-2 font-medium"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                  </svg>
                  View Citation Tree ({message.tree.children?.length || 0} citations)
                </button>
              </div>
            )}
          </div>
        );
      } else {
        // Regular chat message with markdown (including Zen mode)
        // Check if message has papersUsed data (from Zen mode)
        const papers = message.papersUsed || [];
        const conflictItems = Array.isArray(message.conflicts) ? message.conflicts : [];

        return (
          <PaperContext.Provider value={{ papers }}>
            <AnimatedMarkdown 
              content={message.content}
              markdownComponents={createMarkdownComponents(papers)}
              isVisible={isVisible}
              isNewResponse={isNewResponse}
            />
            {conflictItems.length > 0 && (
              <div className="mt-6 space-y-4 border-t border-white/10 pt-6">
                <p className="text-sm font-medium text-white/70">Structured comparison</p>
                {conflictItems.map((c, idx) => (
                  <div
                    key={`${c.paperA}-${c.paperB}-${idx}`}
                    className="rounded-lg border border-red-500/25 bg-red-500/5 px-4 py-3 text-left"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-red-300/90">
                      Conflict {idx + 1}
                    </p>
                    <p className="mt-2 text-sm text-white/95">
                      <span className="text-white/60">A — </span>
                      {c.paperA || "Paper A"}
                    </p>
                    <p className="mt-1 text-sm text-white/95">
                      <span className="text-white/60">B — </span>
                      {c.paperB || "Paper B"}
                    </p>
                    {c.intent && c.intent !== "NONE" && (
                      <p className="mt-2 text-xs text-white/50">Relationship intent: {c.intent}</p>
                    )}
                    <p className="mt-3 text-sm leading-relaxed text-white/85 whitespace-pre-wrap">
                      {c.evidence || "No quoted evidence stored."}
                    </p>
                  </div>
                ))}
              </div>
            )}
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