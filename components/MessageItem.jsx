"use client";

import React, { memo, useRef, useEffect, useState, createContext, useContext, useMemo, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import { Clipboard, Check, ThumbsUp, ThumbsDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypingAnimation } from "@/components/typing-animation";
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { Search as SearchIcon } from 'lucide-react';
import CitationTreePopup from "@/components/citationTree/citationTreePopup";
import { CircularProgress } from "@/components/ui/circular-progress";
import { PulsingDot } from "@/components/ui/pulsing-dot";
import { InlineMath, BlockMath } from 'react-katex';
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

// Citation Marker Component with hover popup
const CitationMarker = ({ number, className = "", paperData = null }) => {
  const [isHovered, setIsHovered] = useState(false);
  const paperContext = useContext(PaperContext);
  
  // Get paper data from context or props
  const papers = paperContext?.papers || [];
  const paper = paperData || papers[parseInt(number) - 1];
  
  return (
    <span 
      className={`relative inline-flex items-center justify-center w-5 h-5 text-xs font-medium text-[#67FFAA] bg-transparent border border-[#67FFAA] rounded-sm mx-0.5 cursor-pointer ${className}`}
      style={{ 
        minWidth: '20px',
        minHeight: '20px',
        fontSize: '11px',
        lineHeight: '1',
        verticalAlign: 'super'
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {number}
      
      {/* Hover popup */}
      {isHovered && paper && (
        <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 z-50">
          <div className="bg-[#1B1B1B] border border-[#67FFAA]/40 rounded-lg px-3 py-2 shadow-lg max-w-xs">
            <div className="text-[#67FFAA] text-xs font-semibold mb-1">
              Paper #{number}
            </div>
            <div className="text-white text-xs leading-tight">
              {paper.title || 'Untitled'}
            </div>
            {/* Arrow pointing down */}
            <div className="absolute top-full left-1/2 transform -translate-x-1/2">
              <div className="w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-[#67FFAA]/40"></div>
            </div>
          </div>
        </div>
      )}
    </span>
  );
};

// Function to process text and replace citation markers
const processCitationMarkers = (text) => {
  if (!text || typeof text !== 'string') return text;
  
  // Replace superscript citation patterns (¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ¹⁰) with CitationMarker components
  const superscriptPattern = /([¹²³⁴⁵⁶⁷⁸⁹¹⁰]+)/g;
  
  return text.replace(superscriptPattern, (match) => {
    // Convert superscript numbers to regular numbers
    const superscriptToNumber = {
      '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5',
      '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '¹⁰': '10'
    };
    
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
  processed = processed.replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-white">$1</strong>');
  
  // Split by CitationMarker, InlineMath/BlockMath components, and bold tags
  const parts = processed.split(/(<CitationMarker[^>]*\/>|<InlineMath[^>]*\/>|<BlockMath[^>]*\/>|<strong[^>]*>.*?<\/strong>)/g);
    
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
        // Extract the text content from the strong tag
        const textMatch = part.match(/<strong[^>]*>(.*?)<\/strong>/);
        const text = textMatch ? textMatch[1] : part;
        return <strong key={index} className="font-semibold text-white">{text}</strong>;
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
});

// Search Evolution Dropdown Component


// Memoized component for paginated papers list with virtual scrolling
const PapersListWithPagination = React.memo(({ papers, userQuery }) => {
  const [visibleCount, setVisibleCount] = useState(5);
  const papersPerPage = 5;
  const [containerHeight, setContainerHeight] = useState(400);
  const containerRef = useRef(null);
  
  // Memoize visible papers to prevent unnecessary recalculations
  const visiblePapers = useMemo(() => {
    return papers.slice(0, visibleCount);
  }, [papers, visibleCount]);
  
  const hasMore = useMemo(() => {
    return visibleCount < papers.length;
  }, [visibleCount, papers.length]);
  
  const handleShowMore = useCallback(() => {
    setVisibleCount(prev => Math.min(prev + papersPerPage, papers.length));
  }, [papers.length, papersPerPage]);
  
  // Memoize processed papers to avoid recreating objects on every render
  const processedPapers = useMemo(() => {
    return visiblePapers.map((paper, index) => ({
      ...paper,
      title: paper.title || "Untitled",
      author: paper.author || paper.authors?.join(', ') || "Unknown Author",
      year: paper.year || "N/A",
      abstract: paper.abstract || "No abstract available",
      citations: paper.citations || paper.citationCount,
      link: paper.url || paper.link,
      paperNumber: index + 1
    }));
  }, [visiblePapers]);

  // Virtual scrolling for large lists (50+ papers)
  const shouldUseVirtualScrolling = papers.length > 50;
  const itemHeight = 120; // Estimated height per paper item
  
  const virtualItems = useMemo(() => {
    if (!shouldUseVirtualScrolling) return processedPapers;
    
    const visibleStart = Math.floor(containerHeight / itemHeight);
    const visibleEnd = Math.min(visibleStart + 10, processedPapers.length); // Show 10 items at a time
    
    return processedPapers.slice(0, visibleEnd);
  }, [processedPapers, shouldUseVirtualScrolling, containerHeight]);

  // Update container height on resize
  useEffect(() => {
    const updateHeight = () => {
      if (containerRef.current) {
        setContainerHeight(containerRef.current.clientHeight);
      }
    };
    
    updateHeight();
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, []);
  
  return (
    <div className="border-l-2 font-poppins border-[#B7FF77]/30 pl-4 py-2">
      {/* Papers list */}
      <div 
        ref={containerRef}
        className="space-y-2"
        style={shouldUseVirtualScrolling ? { height: '400px', overflowY: 'auto' } : {}}
      >
        {shouldUseVirtualScrolling ? (
          // Virtual scrolling for large lists
          <div style={{ height: `${processedPapers.length * itemHeight}px`, position: 'relative' }}>
            {virtualItems.map((paper, index) => (
              <div
                key={`${paper.doi || paper.paperId || paper.title}-${index}`}
                style={{
                  position: 'absolute',
                  top: `${index * itemHeight}px`,
                  width: '100%',
                  height: `${itemHeight}px`
                }}
              >
                <PaperAccordion 
                  paper={paper}
                  userQuery={userQuery}
                  paperNumber={paper.paperNumber}
                />
              </div>
            ))}
          </div>
        ) : (
          // Regular rendering for smaller lists
          processedPapers.map((paper, index) => (
            <PaperAccordion 
              key={`${paper.doi || paper.paperId || paper.title}-${index}`}
              paper={paper}
              userQuery={userQuery}
              paperNumber={paper.paperNumber}
            />
          ))
        )}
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
});

const PaperAccordion = React.memo(({ paper, userQuery, paperNumber }) => {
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
  const [isInViewport, setIsInViewport] = useState(false);
  const accordionRef = useRef(null);

  // Memoize paper data processing to prevent recalculation on every render
  const processedPaperData = useMemo(() => {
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
    
    return {
      safeTitle,
      safeAuthors,
      safeYear,
      safeAbstract,
      safeLink
    };
  }, [paper.title, paper.author, paper.year, paper.abstract, paper.link, paper.url]);

  const { safeTitle, safeAuthors, safeYear, safeAbstract, safeLink } = processedPaperData;

  // Intersection Observer for lazy loading
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsInViewport(true);
          observer.disconnect(); // Stop observing once in viewport
        }
      },
      { threshold: 0.1, rootMargin: '50px' }
    );

    if (accordionRef.current) {
      observer.observe(accordionRef.current);
    }

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (contentRef.current) {
      setContentHeight(contentRef.current.scrollHeight);
    }
  }, [isOpen, showAnalysis, analysis]);

  const fetchAnalysis = useCallback(async () => {
    if (!showAnalysis || analysis || !isInViewport) return;
    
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
  }, [showAnalysis, analysis, isInViewport, userQuery, safeTitle, safeAuthors, safeYear, safeAbstract]);

  const handleBuildTree = useCallback(async () => {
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

    if (!isInViewport) return; // Don't build tree if not in viewport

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
  }, [citationTreeData, citationId, isInViewport, safeTitle]);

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
      <div 
        ref={accordionRef}
        className={`border rounded-lg mb-2  font-poppins overflow-hidden transition-all duration-300 ${
          isOpen ? 'border-[#B7FF77]' : 'border-[#333]'
        }`}
      >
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
                  <span className="font-medium">{safeAuthors}</span>
                  <span className="mx-2">•</span>
                  <span>{safeYear}</span>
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
              <button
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
              </button>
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

      {/* Citation Tree Popup */}
      <CitationTreePopup
        open={treePopupOpen}
        onOpenChange={(isOpen) => {
          setTreePopupOpen(isOpen);
          if (!isOpen) {
            // Clear citation data when closing popup
            setSelectedCitationId(null);
            setSelectedCitationData(null);
          }
        }}
        citationId={selectedCitationId}
        citationData={selectedCitationData}
      />
    </>
  );
});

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
    isNewResponse = false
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
      
      // Debug logging for progress tracking
      console.log(`🎯 MessageItem thinking: queryType=${queryType}, dbProgress=${message.progress}% (type: ${typeof message.progress}), finalProgress=${progress}%, phase=${phase}`);
      console.log(`🔍 Message object:`, {
        id: message.id,
        progress: message.progress,
        jobStatus: message.jobStatus,
        progressMessage: message.progressMessage,
        isThinking: message.isThinking
      });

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
              
              {/* Sleek generating UI content */}
              <div className="text-left space-y-2.5 relative z-10">
                {/* Sleek title */}
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-medium text-white/95 transition-all duration-500 ease-out">
                    Researching
                  </h3>
                  <div className="text-xs text-[#E3FFA3]/70 font-mono">
                    {progress}%
                  </div>
                </div>
                
                {/* Sleek progress bar */}
                <div className="w-full bg-[#1a1a1a]/60 rounded-full h-1.5 transition-all duration-500 ease-out overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-[#C3FF38] via-[#67FFAA] to-[#4ade80] h-1.5 rounded-full transition-all duration-300 ease-out relative"
                    style={{
                      width: `${Math.max(0, Math.min(100, progress))}%`,
                      minWidth: '0px',
                      maxWidth: '100%'
                    }}
                  >
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-pulse" />
                  </div>
                </div>
                
                {/* Sleek description */}
                <p className="text-xs text-white/50 transition-all duration-500 ease-out font-light">
                  {getEstimatedTimeRemaining() || 'This may take a few minutes'}
                </p>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Handle error states
    if (message.error) {
      return (
        <div className="flex justify-start mb-6">
          <div className="flex items-start space-x-3 max-w-4xl">
            <div className="w-8 h-8 bg-red-100 rounded-full flex items-center justify-center flex-shrink-0">
              <svg className="w-4 h-4 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 shadow-sm">
              <div className="text-red-800">
                <p className="text-sm font-medium mb-1">Something went wrong</p>
                <p className="text-sm">{message.content}</p>
                {message.fallbackAvailable && (
                  <p className="text-xs mt-2 text-red-600">
                    Try rephrasing your question or asking for general information about the topic.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Handle timeout states
    if (message.timeout) {
      return (
        <div className="flex justify-start mb-6">
          <div className="flex items-start space-x-3 max-w-4xl">
            <div className="w-8 h-8 bg-yellow-100 rounded-full flex items-center justify-center flex-shrink-0">
              <svg className="w-4 h-4 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 shadow-sm">
              <div className="text-yellow-800">
                <p className="text-sm font-medium mb-1">Request Timed Out</p>
                <p className="text-sm">{message.content}</p>
                <p className="text-xs mt-2 text-yellow-600">
                  The server is busy. Please try again in a moment or try a simpler query.
                </p>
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

    // Helper function to detect JSON strings
    const isJsonString = (str) => {
      try {
        const result = JSON.parse(str);
        return typeof result === 'object' && result !== null;
      } catch (e) {
        return false;
      }
    };

    const renderMessageContent = useMemo(() => {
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
          const papers = Array.isArray(data.papers) ? data.papers : [];
          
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
                        
                        {/* Key findings with enhanced formatting */}
                        {data.enhancedSummary.keyFindings && (
                          <div className="mb-6">
                            <h3 className="text-xl font-semibold text-[#B7FF77] mb-4">Key Findings:</h3>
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
                                {processText(data.enhancedSummary.keyFindings, papers)}
                              </div>
                            </div>
                          </div>
                        )}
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
        // Citation tree completion message
        return (
          <div className="space-y-4">
            <AnimatedMarkdown 
              content={message.content}
              markdownComponents={markdownComponents}
              isVisible={isVisible}
              isNewResponse={isNewResponse}
            />
            
            {/* Show tree button if tree data is available */}
            {message.tree && (
              <div className="mt-4 flex justify-center">
                <button
                  onClick={() => {
                    // Dispatch event to show citation tree
                    window.dispatchEvent(new CustomEvent('showCitationTree', {
                      detail: {
                        id: message.tree.id,
                        tree: message.tree,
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
        // Regular chat message with markdown
        return (
          <AnimatedMarkdown 
            content={message.content}
            markdownComponents={markdownComponents}
            isVisible={isVisible}
            isNewResponse={isNewResponse}
          />
        );
      }
    }, [message, userMarkdownComponents, markdownComponents, isVisible, isNewResponse]);

    return (
        <div 
            className={`flex ${message.role === "user" ? "justify-end" : "justify-start"} py-1.5 message relative`}
            data-role={message.role}
            data-message-id={message.id}
        >
            <div className={`${
                message.role === "user" 
                    ? "inline-block bg-[#282928] text-white rounded-3xl rounded-tr-sm px-4 py-4 max-w-[60%] break-words whitespace-pre-wrap overflow-wrap break-word scroll-mt-[30vh] mt-16"
                    : `bg-[#1B1B1B] rounded-xl p-1 pt-8 pb-8 mr-2 max-w-[85%] break-words whitespace-pre-wrap overflow-wrap break-word
                       ${message.role === "assistant" ? `transition-all duration-500 ease-in-out 
                       ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}` : ''}`
            }`}>
                {isCurrentTyping ? (
                    <div className="prose prose-invert max-w-none">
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
                    <div className={message.role === "assistant" 
                        ? `transition-all duration-700 ease-in-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`
                        : ''
                    }>
                        {renderMessageContent}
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