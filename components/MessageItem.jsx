"use client";

import React, { memo, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import { Clipboard, Check, ThumbsUp, ThumbsDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypingAnimation } from "@/components/typing-animation";
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import CitationTreePopup from "@/components/citationTree/citationTreePopup";

const PaperAccordion = ({ paper, userQuery }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [analysis, setAnalysis] = useState('');
  const [isLoadingAnalysis, setIsLoadingAnalysis] = useState(false);
  const [isLoadingTree, setIsLoadingTree] = useState(false);
  const [citationId, setCitationId] = useState(null);
  const [citationTreeData, setCitationTreeData] = useState(null);
  const contentRef = useRef(null);
  const [contentHeight, setContentHeight] = useState(0);
  const [treePopupOpen, setTreePopupOpen] = useState(false);
  const [selectedCitationId, setSelectedCitationId] = useState(null);
  const [selectedCitationData, setSelectedCitationData] = useState(null);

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
          
          Paper Title: ${paper.title}
          Authors: ${paper.author}
          Year: ${paper.year}
          Abstract: ${paper.abstract}
          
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
      const response = await fetch('/api/router', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: `generate a citation tree for "${paper.title}"`
            }
          ]
        })
      });

      if (!response.ok) throw new Error('Failed to generate tree');
      const data = await response.json();
      
      if (data.tree) {
        console.log("📊 Setting citation data:", {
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
      }
    } catch (error) {
      console.error('Error generating tree:', error);
    } finally {
      setIsLoadingTree(false);
    }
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

  return (
    <>
      <div className={`border rounded-lg mb-2 overflow-hidden transition-all duration-300 ${
        isOpen ? 'border-[#84CC16]' : 'border-[#333]'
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
              <span className="text-gray-200">{paper.title}</span>
            </div>
          </button>
          <div className="flex items-center gap-3">
            {isOpen && (
              <button
                onClick={citationTreeData ? handleShowTree : handleBuildTree}
                disabled={isLoadingTree}
                className={`px-3 py-1 text-sm bg-[#84CC16] text-black rounded hover:bg-[#9BE62A] transition-colors flex items-center gap-2 ${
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
                <span className="text-gray-200">{paper.author}</span>
              </div>
              <div>
                <span className="text-gray-400">Year: </span>
                <span className="text-gray-200">{paper.year}</span>
              </div>
              {paper.abstract && (
                <div>
                  <span className="text-gray-400">Abstract: </span>
                  <p className="text-gray-300 mt-1">{paper.abstract}</p>
                </div>
              )}
              {paper.link && paper.link !== 'N/A' && (
                <div>
                  <span className="text-gray-400">Link: </span>
                  <a href={paper.link} className="text-blue-400 hover:underline" target="_blank" rel="noopener noreferrer">
                    {paper.link}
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
                  className="flex items-center gap-2 text-[#84CC16] hover:text-[#9BE62A] transition-colors"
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
    queryType
}) => {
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
        <div className="flex justify-start w-full py-2">
          <div className="bg-[#121213] rounded-xl p-3.5 ml-0 max-w-[85%] text-sm shadow-sm min-h-[40px]">
            <div className="flex flex-col space-y-2">
              <div className="flex items-center space-x-2">
                <div className="animate-pulse bg-lime-500 h-2 w-2 rounded-full" />
                <div className="animate-pulse bg-lime-500 h-2 w-2 rounded-full animation-delay-200" />
                <div className="animate-pulse bg-lime-500 h-2 w-2 rounded-full animation-delay-400" />
              </div>
              <div className="text-[#7AB627]/80 text-xs pl-1">{loadingMessage}</div>
            </div>
          </div>
        </div>
      );
    }

    const renderResearchResults = (content) => {
      try {
        // Check if content has "Research Summary" and papers
        if (typeof content === 'string' && content.includes('Research Summary')) {
          const sections = content.split('\n\n');
          let summary = '';
          const papers = [];
          let currentPaper = null;

          sections.forEach(section => {
            if (section.includes('Research Summary')) {
              // Extract summary
              summary = section.replace('Research Summary', '').trim();
            } else if (section.includes('Paper')) {
              // Start a new paper
              currentPaper = {};
              const lines = section.split('\n');
              
              lines.forEach(line => {
                line = line.trim();
                if (line.startsWith('Title:')) {
                  currentPaper.title = line.replace('Title:', '').trim();
                } else if (line.startsWith('Authors:')) {
                  currentPaper.author = line.replace('Authors:', '').trim();
                } else if (line.startsWith('Year:')) {
                  currentPaper.year = line.replace('Year:', '').trim();
                } else if (line.startsWith('Link:')) {
                  currentPaper.link = line.replace('Link:', '').trim();
                } else if (line.startsWith('Summary:')) {
                  currentPaper.abstract = line.replace('Summary:', '').trim();
                } else if (line.includes('citations')) {
                  // Extract citation count from text
                  const citationMatch = line.match(/(\d+)\s+citations?/i);
                  if (citationMatch) {
                    currentPaper.citations = parseInt(citationMatch[1]);
                  }
                }
              });
              
              if (currentPaper.title) {
                // Set default citation count if not found
                if (!currentPaper.citations) {
                  currentPaper.citations = 0;
                }
                papers.push(currentPaper);
              }
            }
          });

          if (papers.length > 0) {
            return renderPapers({
              summary: summary,
              papers: papers
            });
          }
        }

        // Handle existing formats
        if (typeof content === 'object' && content.papers) {
          return renderPapers(content);
        }

        if (typeof content === 'string' && content.trim().startsWith('{')) {
          const data = JSON.parse(content);
          if (data.papers && Array.isArray(data.papers)) {
            return renderPapers(data);
          }
        }

        // Default to markdown rendering
        return (
          <ReactMarkdown 
            components={message.role === "user" ? userMarkdownComponents : markdownComponents}
          >
            {content}
          </ReactMarkdown>
        );
      } catch (e) {
        console.error('Error rendering research results:', e);
        return (
          <ReactMarkdown 
            components={message.role === "user" ? userMarkdownComponents : markdownComponents}
          >
            {content}
          </ReactMarkdown>
        );
      }
    };

    // Update renderPapers to handle empty papers array
    const renderPapers = (data) => {
      return (
        <div className="space-y-4">
          {data.summary && (
            <div className="mb-6">
              <h3 className="text-[#84CC16] text-sm font-medium mb-2">Research Summary</h3>
              <p className="text-gray-200 whitespace-pre-wrap">{data.summary}</p>
            </div>
          )}
          
          <div>
            <h3 className="text-[#84CC16] text-sm font-medium mb-3">
              {data.papers.length > 0 
                ? `Here's ${data.papers.length} papers that are best suited for your case:`
                : "No papers found matching your criteria."}
            </h3>
            <div className="space-y-2">
              {data.papers.map((paper, index) => (
                <PaperAccordion 
                  key={index} 
                  paper={paper}
                  userQuery={message.userQuery || message.content} // Pass user query from message
                />
              ))}
            </div>
          </div>

          {/* Add narrative conclusion */}
          <div className="mt-6 pt-4 border-t border-[#333]">
            <p className="text-gray-300 text-sm italic">
              {data.conclusion || "Based on these papers, you'll find valuable insights into your research area. Each paper offers unique perspectives and methodologies that could enhance your understanding."}
            </p>
          </div>
        </div>
      );
    };

    return (
        <div 
            className={`flex ${message.role === "user" ? "justify-end" : "justify-start"} py-1.5 message`}
            data-role={message.role}
            data-message-id={message.id}
        >
            <div className={`${
                message.role === "user" 
                    ? "inline-block bg-gradient-to-r from-[#2D2D2D] to-[#3D3D3D] text-white rounded-2xl rounded-tr-sm px-4 py-2 max-w-[80%] break-words whitespace-pre-wrap overflow-wrap break-word scroll-mt-[30vh]"
                    : `bg-[#121213] rounded-xl p-4 ml-1 max-w-[85%] break-words whitespace-pre-wrap overflow-wrap break-word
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
                        {renderResearchResults(message.content)}
                    </div>
                )}

                {message.role === "assistant" && (
                    <div className="flex space-x-2 mt-2 text-gray-300 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                        {/* Your copy / thumbs buttons */}
                    </div>
                )}
            </div>
        </div>
    );
});

export default MessageItem;