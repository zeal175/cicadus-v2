"use client";

import React, { memo, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import { Clipboard, Check, ThumbsUp, ThumbsDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypingAnimation } from "@/components/typing-animation";
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';

const PaperAccordion = ({ paper }) => {
  const [isOpen, setIsOpen] = useState(false);
  const contentRef = useRef(null);
  const [contentHeight, setContentHeight] = useState(0);

  useEffect(() => {
    if (contentRef.current) {
      setContentHeight(contentRef.current.scrollHeight);
    }
  }, [isOpen]);

  return (
    <div className={`border rounded-lg mb-2 overflow-hidden transition-all duration-300 ${
      isOpen ? 'border-[#84CC16]' : 'border-[#333]'
    }`}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-3 hover:bg-[#282928] transition-colors text-left"
      >
        <div className="flex items-center gap-2">
          {isOpen ? (
            <ChevronDown className="h-4 w-4 text-[#84CC16] transform rotate-0 transition-transform duration-300" />
          ) : (
            <ChevronRight className="h-4 w-4 text-gray-400 transform -rotate-90 transition-transform duration-300" />
          )}
          <span className="text-gray-200">{paper.title}</span>
        </div>
        {paper.citations && (
          <span className="text-gray-400 text-sm">
            {paper.citations} citations
          </span>
        )}
      </button>
      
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
          </div>
        </div>
      </div>
    </div>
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
                            <div className="animate-pulse bg-lime-500 h-3 w-3 rounded-full" />
                            <div className="animate-pulse bg-lime-500 h-3 w-3 rounded-full animation-delay-200" />
                            <div className="animate-pulse bg-lime-500 h-3 w-3 rounded-full animation-delay-400" />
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
                }
              });
              
              if (currentPaper.title) {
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
                <PaperAccordion key={index} paper={paper} />
              ))}
            </div>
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
    : "bg-[#121213] rounded-xl p-4 ml-1 max-w-[85%] break-words whitespace-pre-wrap overflow-wrap break-word"
}`}>

                {isCurrentTyping ? (
                    <div className="prose prose-invert max-w-none">
                        <TypingAnimation
                            text={message.content}
                            isLatest={true}
                            speed={30} // Faster typing for smoother appearance
                            markdownComponents={markdownComponents}
                            isLoading={isGenerating}
                            queryType={queryType}
                        />
                    </div>
                ) : (
                    renderResearchResults(message.content)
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
