"use client";

import React, { memo, useRef, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Clipboard, Check, ThumbsUp, ThumbsDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypingAnimation } from "@/components/typing-animation";
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Search as SearchIcon } from 'lucide-react';
import CitationTreePopup from "@/components/citationTree/citationTreePopup";
import { CircularProgress } from "@/components/ui/circular-progress";
import "@/styles/animations.css";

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
            <ReactMarkdown components={markdownComponents}>
              {line.content}
            </ReactMarkdown>
          )}
        </div>
      ))}
    </div>
  );
};

const PaperAccordion = ({ paper, userQuery }) => {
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

  // Ensure paper data is properly formatted with type checking
  const safeTitle = typeof paper.title === 'string' ? paper.title.trim() : 
                   typeof paper.title === 'object' ? String(paper.title).trim() : 
                   "Untitled";
  const safeAuthors = typeof paper.author === 'string' ? paper.author : 
                     Array.isArray(paper.author) ? paper.author.join(', ') :
                     'Unknown Author';
  const safeYear = paper.year ? String(paper.year) : "N/A";
  const safeAbstract = typeof paper.abstract === 'string' ? paper.abstract.trim() : 
                      typeof paper.abstract === 'object' ? String(paper.abstract).trim() :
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
            <div className="flex items-center gap-2">
              {isOpen ? (
                <ChevronDown className="h-4 w-4 text-[#84CC16] transform rotate-0 transition-transform duration-300" />
              ) : (
                <ChevronRight className="h-4 w-4 text-gray-400 transform -rotate-90 transition-transform duration-300" />
              )}
              <span className="text-gray-200">{safeTitle}</span>
            </div>
          </button>
          <div className="flex items-center gap-3">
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
            {paper.citations && (
              <span className="text-gray-400 text-sm">
                {paper.citations} citations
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

              <div className="pt-4 mt-4 border-t border-[#333]">
                <button
                  onClick={() => setShowAnalysis(!showAnalysis)}
                  className="flex items-center gap-2 text-[#B7FF77] hover:text-[#9BE62A] transition-colors"
                >
                  <span className="text-sm font-medium">
                    {showAnalysis ? 'Hide' : 'Show'} Cicadus's Analysis
                  </span>
                  {showAnalysis ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
                
                <div className={`mt-2 transition-all duration-300 ${
                  showAnalysis ? 'opacity-100 max-h-[500px]' : 'opacity-0 max-h-0'
                }`}>
                  <div className="bg-[#282928] rounded-lg p-3 text-sm">
                    <div className="flex items-center gap-2 mb-2">
                    </div>
                    {isLoadingAnalysis ? (
                      <div className="flex flex-col space-y-2">
                        <div className="flex items-center space-x-2">
                          <div className="animate-pulse bg-lime-500 h-2 w-2 rounded-full" />
                          <div className="animate-pulse bg-lime-500 h-2 w-2 rounded-full animation-delay-200" />
                          <div className="animate-pulse bg-lime-500 h-2 w-2 rounded-full animation-delay-400" />
                        </div>
                        <div className="text-[#7AB627]/80 text-xs pl-1">
                          Analyzing paper...
                        </div>
                      </div>
                    ) : (
                      <p className="text-gray-300 mt-2">{analysis}</p>
                    )}
                  </div>
                </div>
              </div>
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

    if (!message) return null;

    // Enhanced thinking animation with custom message based on query type
    if (message.isThinking) {
      const loadingMessage = queryType === "research" 
        ? "Processing research papers tailored for you. This may take a few seconds..."
        : "Thinking...";
        
      return (
        <div className="flex justify-start w-full py-2 animate-fadeIn">
          <div className="bg-[#1B1B1B] rounded-xl p-3.5 ml-0 max-w-[85%] text-sm shadow-sm min-h-[40px] flex items-center">
            <div className="flex items-center space-x-3">
               <CircularProgress size="sm" className="text-[#B7FF77]" />
               <div className="text-white text-sm">{loadingMessage}</div>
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

    const renderMessageContent = () => {
      // Safety check for message
      if (!message) {
        return <div className="text-red-400">Error: Message data not available</div>;
      }
      
      // For user messages, always render as markdown
      if (message.role === "user") {
        return (
          <div className="text-white/90 leading-relaxed">
            <ReactMarkdown components={userMarkdownComponents}>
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
          return (
            <div className="space-y-4">
              {/* Gemini's introduction */}
              {data.prelude && (
                <div className="text-white font-poppins mb-6 leading-relaxed">
                  {data.prelude}
                </div>
              )}

              {/* Papers list */}
              <div className="border-l-2 font-poppins border-[#B7FF77]/30 pl-4 py-2">
                {Array.isArray(data.papers) && data.papers.map((paper, index) => (
                  <PaperAccordion 
                    key={`${paper.title}-${index}`}
                    paper={{
                      title: paper.title || "Untitled",
                      author: paper.author || paper.authors?.join(', ') || "Unknown Author",
                      year: paper.year || "N/A",
                      abstract: paper.abstract || "No abstract available",
                      citations: paper.citations,
                      link: paper.url || paper.link,
                      doi: paper.doi
                    }}
                    userQuery={message?.userQuery || ""}
                  />
                ))}
              </div>

              {/* Gemini's conclusion */}
              {data.conclusion && (
                <div className="text-white mt-6 font-poppins leading-relaxed">
                  {data.conclusion}
                </div>
              )}
            </div>
          );
        } catch (e) {
          console.error("Failed to parse research response", e);
          // Fallback to markdown if JSON parsing fails
          return (
            <div className="prose prose-invert max-w-none">
              <ReactMarkdown components={markdownComponents}>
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
            className={`flex ${message.role === "user" ? "justify-end" : "justify-start"} py-1.5 message`}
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
                        />
                    </div>
                ) : (
                    <div className={message.role === "assistant" 
                        ? `transition-opacity duration-500 ease-in-out ${isVisible ? 'opacity-100' : 'opacity-0'}`
                        : ''
                    }>
                        {renderMessageContent()}
                    </div>
                )}

                {/* Research Match Action Cards */}
                {message.role === "assistant" && message.type?.startsWith('researchMatch') && message.actions && (
                    <div className="mt-4 space-y-2">
                        {message.actions.map((action, index) => (
                            <div key={index} className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => {
                                        if (action.action === 'navigate') {
                                            window.location.href = action.url;
                                        } else if (action.action === 'apply') {
                                            // Handle apply action - could trigger a command
                                            const command = `/apply ${action.taskId}`;
                                            // Dispatch a custom event or call a callback
                                            window.dispatchEvent(new CustomEvent('researchMatchAction', {
                                                detail: { action, command }
                                            }));
                                        } else if (action.action === 'sync-orcid') {
                                            const command = `/sync-orcid ${action.orcid} ${action.labId || ''}`;
                                            window.dispatchEvent(new CustomEvent('researchMatchAction', {
                                                detail: { action, command }
                                            }));
                                        }
                                    }}
                                    className="px-3 py-1.5 bg-lime-500/20 hover:bg-lime-500/30 text-lime-300 hover:text-lime-200 border border-lime-500/30 rounded-md text-xs font-medium transition-colors"
                                >
                                    {action.label}
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                {/* Research Match Cards */}
                {message.role === "assistant" && message.type?.startsWith('researchMatch') && message.cards && (
                    <div className="mt-4 space-y-3">
                        {message.cards.map((card, index) => (
                            <div key={index} className="bg-[#1a1a1a] border border-[#3A3A3A] rounded-lg p-3">
                                <div className="flex items-start justify-between">
                                    <div className="flex-1">
                                        <h4 className="text-sm font-medium text-white mb-1">{card.title}</h4>
                                        <p className="text-xs text-gray-400 mb-2">{card.description}</p>
                                        <div className="flex items-center gap-4 text-xs text-gray-500">
                                            {card.lab && <span>Lab: {card.lab}</span>}
                                            {card.duration && <span>Duration: {card.duration}</span>}
                                            {card.score && <span>Match: {card.score}</span>}
                                            {card.isPaid !== undefined && (
                                                <span className={card.isPaid ? 'text-green-400' : 'text-gray-400'}>
                                                    {card.isPaid ? 'Paid' : 'Volunteer'}
                                                </span>
                                            )}
                                        </div>
                                        {card.reasons && (
                                            <div className="mt-2">
                                                <div className="text-xs text-gray-500 mb-1">Why this matches:</div>
                                                <ul className="text-xs text-gray-400 space-y-1">
                                                    {card.reasons.map((reason, reasonIndex) => (
                                                        <li key={reasonIndex} className="flex items-center gap-1">
                                                            <span className="w-1 h-1 bg-lime-400 rounded-full"></span>
                                                            {reason}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                {card.actions && (
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {card.actions.map((action, actionIndex) => (
                                            <button
                                                key={actionIndex}
                                                onClick={() => {
                                                    if (action.action === 'navigate') {
                                                        window.location.href = action.url;
                                                    } else if (action.action === 'apply') {
                                                        const command = `/apply ${action.taskId}`;
                                                        window.dispatchEvent(new CustomEvent('researchMatchAction', {
                                                            detail: { action, command }
                                                        }));
                                                    } else if (action.action === 'sync-orcid') {
                                                        const command = `/sync-orcid ${action.orcid} ${action.labId || ''}`;
                                                        window.dispatchEvent(new CustomEvent('researchMatchAction', {
                                                            detail: { action, command }
                                                        }));
                                                    }
                                                }}
                                                className="px-2 py-1 bg-lime-500/20 hover:bg-lime-500/30 text-lime-300 hover:text-lime-200 border border-lime-500/30 rounded text-xs font-medium transition-colors"
                                            >
                                                {action.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))}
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