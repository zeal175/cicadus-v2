"use client"

import { useState, useEffect, useRef, useCallback, useMemo, memo } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Button } from "@/components/ui/button"
import { RefreshCw, Maximize2, Minimize2, ZoomIn, ZoomOut, Home, X, ChevronDown, FileText, List, Bookmark, StickyNote } from "lucide-react"
import CitationForceGraph from "./citationForceGraph"
import PaperDetailsSidebar from "../paperDetails/PaperDetailsSidebar"
import NoteTakingPanel from "../notes/NoteTakingPanel"
import { Dock, DockIcon } from "src/components/magicui/dock"
import { useToast } from "@/components/ui/use-toast"

const GRID_CONFIG = {
  baseSize: 40,  // Base grid size in pixels
  dotSize: 1.5,  // Size of each dot
  opacity: 0.15  // Dot opacity
};

// Minimal Reference Item Component
const ReferenceItem = memo(({ 
  ref, 
  isExpanded, 
  onToggle, 
  onReferenceClick, 
  onCalloutClick, 
  expandedCallouts, 
  onToggleCallout,
  getRelationshipColor 
}) => {
  const calloutId = `${ref.id}-callout-`
  
  return (
    <div className="reference-item bg-[#1e1e1e] rounded-lg border border-[#404040]/50 overflow-hidden mb-2">
      {/* Minimal Reference Header */}
      <div className="p-3 hover:bg-[#404040]/20 transition-colors">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-medium text-[#7AB627]">
                #{ref.displayIndex}
              </span>
              {ref.relationship && (
                <span className={`text-xs px-2 py-0.5 text-white rounded ${getRelationshipColor(ref.relationship.type)}`}>
                  {ref.relationship.type?.toUpperCase()}
                </span>
              )}
              {ref.totalCallouts > 0 && (
                <span className="bg-[#7AB627] text-black text-xs px-2 py-0.5 rounded font-medium">
                  +{ref.totalCallouts}
                </span>
              )}
              {ref.isGrouped && (
                <span className="bg-blue-500/20 text-blue-300 text-xs px-2 py-0.5 rounded">
                  {ref.groupSize} refs
                </span>
              )}
            </div>
            <h3 
              className="text-sm font-medium text-white mb-1 line-clamp-2 hover:text-lime-300 transition-colors cursor-pointer"
              onClick={(e) => {
                e.stopPropagation()
                onReferenceClick(ref)
              }}
              title="Click to view details"
            >
              {ref.title}
            </h3>
            <p 
              className="text-xs text-white/60 hover:text-lime-300 transition-colors cursor-pointer"
              onClick={(e) => {
                e.stopPropagation()
                onReferenceClick(ref)
              }}
              title="Click to view details"
            >
              {ref.authors} {ref.year ? `(${ref.year})` : ''}
            </p>
          </div>
          {(ref.totalCallouts > 0 || ref.isGrouped) && (
            <button 
              className="ml-2 p-1 hover:bg-[#404040]/50 rounded transition-colors"
              onClick={() => onToggle(ref.id)}
              title="Toggle details"
            >
              <ChevronDown 
                className={`w-4 h-4 text-white/60 transition-transform duration-200 ${
                  isExpanded ? 'rotate-180' : ''
                }`} 
              />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Content */}
      {(ref.totalCallouts > 0 || ref.isGrouped) && (
        <div className={`overflow-hidden transition-all duration-200 ease-in-out ${
          isExpanded ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0'
        }`}>
          <div className="px-3 pb-3 border-t border-[#404040]/30">
            <div className="pt-2">
              {/* Grouped References */}
              {ref.isGrouped && (
                <div className="mb-3">
                  <div className="text-xs text-white/60 mb-2">
                    References ({ref.groupSize}):
                  </div>
                  <div className="space-y-1 max-h-32 overflow-y-auto invisible-scrollbar">
                    {ref.references.map((subRef, subIndex) => (
                      <div 
                        key={subRef.id} 
                        className="bg-[#2a2a2a] rounded p-2 cursor-pointer hover:bg-[#404040]/30 transition-colors"
                        onClick={() => onReferenceClick(subRef)}
                      >
                        <div className="text-xs text-white/80">
                          {subIndex + 1}. {subRef.authors} {subRef.year ? `(${subRef.year})` : ''}
                        </div>
                        {subRef.calloutCount > 0 && (
                          <div className="text-xs text-[#7AB627] mt-1">
                            {subRef.calloutCount} callout{subRef.calloutCount !== 1 ? 's' : ''}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              {/* Callouts */}
              {ref.callouts && ref.callouts.length > 0 && (
                <div className="space-y-2">
                  {ref.callouts.slice(0, 2).map((callout, calloutIndex) => {
                    const currentCalloutId = `${calloutId}${calloutIndex}`
                    const isCalloutExpanded = expandedCallouts.has(currentCalloutId)
                    const calloutText = callout.text || callout.context || callout.description || 'No callout text available'
                    
                    return (
                      <div key={calloutIndex} className="bg-[#2a2a2a] rounded border border-[#404040]/30 overflow-hidden">
                        <div 
                          className="p-2 cursor-pointer hover:bg-[#404040]/20 transition-colors"
                          onClick={() => {
                            onToggleCallout(currentCalloutId)
                            onCalloutClick(callout, ref)
                          }}
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="text-xs text-white/60 mb-1">
                                Callout {calloutIndex + 1}
                              </div>
                              <div className="text-xs text-white/90 line-clamp-1">
                                {calloutText}
                              </div>
                            </div>
                            <ChevronDown 
                              className={`w-3 h-3 text-white/60 transition-transform duration-200 ${
                                isCalloutExpanded ? 'rotate-180' : ''
                              }`} 
                            />
                          </div>
                        </div>
                        
                        {isCalloutExpanded && (
                          <div className="px-2 pb-2 border-t border-[#404040]/20">
                            <div className="pt-2">
                              <div className="text-xs text-white/90 leading-relaxed">
                                {calloutText}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                  {ref.callouts.length > 2 && (
                    <div className="text-xs text-white/60 text-center py-1">
                      +{ref.callouts.length - 2} more callouts
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
})

ReferenceItem.displayName = 'ReferenceItem'

export default function CitationGraphView({ citationId, citationData, zoomLevel = 100, onSelectNode, onClose, backButton }) {
  const [data, setData] = useState(null)
  const [rawTreeData, setRawTreeData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [graphWidth, setGraphWidth] = useState(800)
  const [graphHeight, setGraphHeight] = useState(600)
  const [refreshKey, setRefreshKey] = useState(0)
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const [isFullScreen, setIsFullScreen] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  const [showReferenceList, setShowReferenceList] = useState(false)
  const [expandedReferences, setExpandedReferences] = useState(new Set())
  const [expandedCallouts, setExpandedCallouts] = useState(new Set())
  const [paperReview, setPaperReview] = useState(null)
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewExpanded, setReviewExpanded] = useState(false)
  const [savedPapers, setSavedPapers] = useState(new Set())
  const [showResearchNotes, setShowResearchNotes] = useState(false)
  const [savingPaper, setSavingPaper] = useState(false)
  const referenceListRef = useRef(null)
  const [visibleReferencesCount, setVisibleReferencesCount] = useState(20)
  const { toast } = useToast()

  const drawDotPattern = () => {
    if (!canvasRef.current || !containerRef.current) return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    container.getBoundingClientRect();
    const displayWidth = container.clientWidth;
    const displayHeight = container.clientHeight;
    canvas.width = displayWidth * dpr;
    canvas.height = displayHeight * dpr;
    canvas.style.width = `${displayWidth}px`;
    canvas.style.height = `${displayHeight}px`;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dpr, dpr);
    const gridSize = GRID_CONFIG.baseSize;
    const numDotsX = Math.ceil(displayWidth / gridSize) + 2;
    const numDotsY = Math.ceil(displayHeight / gridSize) + 2;
    const offsetX = (displayWidth % gridSize) / 2;
    const offsetY = (displayHeight % gridSize) / 2;
    ctx.beginPath();
    for (let x = 0; x < numDotsX; x++) {
      for (let y = 0; y < numDotsY; y++) {
        const xPos = Math.round(x * gridSize + offsetX);
        const yPos = Math.round(y * gridSize + offsetY);
        ctx.moveTo(xPos, yPos);
        ctx.arc(xPos, yPos, GRID_CONFIG.dotSize, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = `rgba(255, 255, 255, ${GRID_CONFIG.opacity})`;
    ctx.fill();
  };

  // Generate AI-powered paper review with specific topic analysis
  const generatePaperReview = useCallback(async (data) => {
    if (!data) return

    setReviewLoading(true)
    try {
      // Prepare comprehensive paper content for AI analysis
      const paperContent = {
        title: data.title || '',
        abstract: data.abstract || '',
        authors: data.authors || [],
        year: data.year || '',
        citations: data.citations || 0,
        // Include citation relationships for context
        citationTypes: data.children?.map(child => child.relationship?.type).filter(Boolean) || [],
        citationDescriptions: data.children?.map(child => child.relationship?.description).filter(Boolean) || [],
        // Include any additional metadata
        url: data.url || '',
        doi: data.doi || '',
        // Include PDF content if available
        pdfContent: rawTreeData?.pdfContent || null,
        filename: rawTreeData?.filename || null
      }

      console.log('🔍 Paper review debug info:', {
        hasRawTreeData: !!rawTreeData,
        hasPdfContent: !!rawTreeData?.pdfContent,
        pdfContentLength: rawTreeData?.pdfContent?.length || 0,
        rawTreeDataKeys: rawTreeData ? Object.keys(rawTreeData) : [],
        filename: rawTreeData?.filename,
        pdfContentPreview: rawTreeData?.pdfContent?.substring(0, 100) || 'No content'
      })

      console.log("🔍 Generating paper review for:", paperContent.title)
      console.log("🔍 Paper content being sent to API:", {
        title: paperContent.title,
        hasPdfContent: !!paperContent.pdfContent,
        pdfContentLength: paperContent.pdfContent?.length || 0,
        filename: paperContent.filename
      })

      // Call AI API for comprehensive paper analysis
      const response = await fetch('/api/generate-paper-recommendation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...paperContent,
          analysisType: 'paper_review', // Specify this is for paper review
          requestType: 'comprehensive_analysis'
        })
      })

      if (!response.ok) {
        throw new Error('Failed to generate paper review')
      }

      const result = await response.json()
      setPaperReview(result.recommendation || result.review)
      // Auto-expand the review when first loaded
      setReviewExpanded(true)
    } catch (error) {
      console.error('Error generating paper review:', error)
      // Fallback to basic analysis
      const fallbackReview = generateFallbackReview(data)
      setPaperReview(fallbackReview)
    } finally {
      setReviewLoading(false)
    }
  }, [rawTreeData])

  // Fallback review generation when AI fails
  const generateFallbackReview = useCallback((data) => {
    if (!data) return "Unable to generate paper review."

    const citationTypes = data.children?.map(child => child.relationship?.type).filter(Boolean) || []
    const typeCounts = citationTypes.reduce((acc, type) => {
      acc[type] = (acc[type] || 0) + 1
      return acc
    }, {})

    const mainTypes = Object.entries(typeCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 3)
      .map(([type]) => type)

    return `**Key Claims:** <span class="text-[#7AB627] font-medium">Research findings in ${data.title?.split(' ').slice(0, 3).join(' ') || 'this field'}</span> | **Topics:** <span class="text-[#7AB627] font-medium">${mainTypes.slice(0, 2).join(', ')}</span> | **Research Headstart:** <span class="text-[#7AB627] font-medium">Review ${data.children?.length || 0} citations for context</span>`
  }, [])


  useEffect(() => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setGraphWidth(rect.width);
      setGraphHeight(rect.height);
    }
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setGraphWidth(width);
        setGraphHeight(height);
        requestAnimationFrame(() => drawDotPattern());
      }
    });
    resizeObserver.observe(containerRef.current);
    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => drawDotPattern(), 50);
    return () => clearTimeout(timer);
  }, [graphWidth, graphHeight, isFullScreen]);

  useEffect(() => {
    if (!citationId) return
    setData(null)
    setRawTreeData(null)
    setError(null)
    setSelectedPaper(null)
    // setPaperRecommendation(null) // Commented out - function not defined
    setRefreshKey((prev) => prev + 1)
  }, [citationId])

  useEffect(() => {
    if (citationData) {
      setRawTreeData(citationData)
      processData(citationData)
    }
  }, [citationData, refreshKey])

  useEffect(() => {
    if (!citationId || citationData) return
    fetchData()
  }, [citationId, refreshKey])

  useEffect(() => {
    if (citationData?.tree) {
      setData(citationData.tree)
    }
  }, [citationData])

  // Load saved papers on component mount
  useEffect(() => {
    const loadSavedPapers = async () => {
      try {
        const response = await fetch('/api/saved-papers');
        if (response.ok) {
          const result = await response.json();
          const savedPaperIds = new Set(result.papers?.map(paper => paper.root_paper_id).filter(Boolean) || []);
          setSavedPapers(savedPaperIds);
          console.log('📚 Loaded saved papers:', savedPaperIds.size);
        }
      } catch (error) {
        console.error('❌ Error loading saved papers:', error);
      }
    };

    loadSavedPapers();
  }, [])

  const processNode = (node, isParent = false, index = 0) => {
    if (!node || typeof node !== "object") return null
    const meta = node.metadata || {}
    const actual = { ...meta, ...node }
    const relationshipData = actual.relationship?.relationship || actual.relationship;
    const id = actual.id || `node-${String(index).padStart(2, "0")}`
    const title = actual.title || id || "Untitled Paper"
    
    // Process authors data
    
    // Extract authors with fallback logic
    let authors = actual.authors || [];
    
    // If authors is not an array or is empty, try to extract from title
    if (!Array.isArray(authors) || authors.length === 0) {
      // Try to extract authors from title (common patterns)
      const titleMatch = title.match(/^([^,]+(?:,\s*[^,]+)*?)\s*[\(\[]/);
      if (titleMatch) {
        const extractedAuthors = titleMatch[1].split(',').map(author => author.trim());
        if (extractedAuthors.length > 0 && extractedAuthors[0] !== title) {
          authors = extractedAuthors;
        }
      }
    }
    
    // If still no authors, try to extract from metadata or other fields
    if (!Array.isArray(authors) || authors.length === 0) {
      // Check if there are authors in metadata
      if (meta.authors && Array.isArray(meta.authors)) {
        authors = meta.authors;
      } else if (meta.author && typeof meta.author === 'string') {
        authors = [meta.author];
      } else if (actual.author && typeof actual.author === 'string') {
        authors = [actual.author];
      }
    }
    
    return {
      id,
      title,
      authors: authors,
      abstract: actual.abstract || "No abstract available",
      citations: actual.citations ?? 0,
      year: actual.year || "",
      url: actual.url || "#",
      relationship: isParent ? null : relationshipData || { type: "unknown", description: "Relationship type not specified." },
      context: actual.context || null,
      isParent,
      index,
    }
  }

  const processData = (rawInput) => {
    try {
      const tree = rawInput?.tree || rawInput
      const relationships = rawInput?.relationships || {};
      const parentNode = processNode(tree, true)
      const children = Array.isArray(tree.children) ? tree.children : []
      const childNodes = children.map((c, i) => {
        const nodeWithRelationship = { ...c };
        if (relationships[c.id]) {
          nodeWithRelationship.relationship = relationships[c.id];
        }
        return processNode(nodeWithRelationship, false, i)
      }).filter(Boolean)
      const uniqueNodes = [parentNode, ...childNodes.filter((n) => n.id !== parentNode.id)]
      const links = childNodes.map((child) => ({
        source: parentNode.id,
        target: child.id,
        type: child.relationship?.type,
        description: child.relationship?.description,
      }))
      
      
      const processedData = {
        id: parentNode.id,
        title: parentNode.title,
        year: parentNode.year,
        abstract: parentNode.abstract,
        authors: parentNode.authors,
        citations: parentNode.citations,
        url: parentNode.url,
        nodes: uniqueNodes,
        links,
        children: childNodes,
      }
      
      setData(processedData)
      setSelectedPaper(parentNode)
      setLoading(false)
      
      // Generate AI paper review
      // generatePaperReview(processedData) // Commented out for now
    } catch (err) {
      console.error("❌ Error processing citation data:", err)
      setError(`Error processing citation data: ${err.message}`)
      setLoading(false)
    }
  }

  const fetchData = async (forceRefresh = false) => {
    if (!citationId) return
    setLoading(true)
    setError(null)
    try {
      const url = forceRefresh
        ? `/api/citations/semantic?id=${citationId}&refresh=true`
        : `/api/citations/semantic?id=${citationId}`
      const res = await fetch(url)
      if (!res.ok) throw new Error(await res.text())
      const raw = await res.json()
      if (!raw.tree && !raw.title && !raw.id) throw new Error("Invalid response from API")
      setRawTreeData(raw)
      processData(raw)
    } catch (err) {
      setError(`Failed to load citation data: ${err.message}`)
      setLoading(false)
    }
  }

  const handleNodeClick = (node) => {
    if (!node || !node.id) {
      console.error("Invalid node data received in handleNodeClick:", node)
      return
    }
    const nodeData = data.nodes.find((n) => n.id === node.id);
    if (nodeData) {
      setSelectedPaper(nodeData);
      if (onSelectNode) onSelectNode(nodeData);
      
    } else {
      setSelectedPaper(node);
      if (onSelectNode) onSelectNode(node);
      
    }
  }

  const handleRefresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/citations/semantic?id=${citationId}&refresh=true`);
      if (!response.ok) throw new Error(`API Error: ${response.status} ${await response.text()}`);
      const newData = await response.json();
      if (newData) {
        setRawTreeData(newData);
        processData(newData);
        setRefreshKey((prev) => prev + 1);
        setTimeout(() => drawDotPattern(), 100);
      } else {
        setError("No citation data available after refresh.");
      }
    } catch (err) {
      console.error("Failed to refresh citation data:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const closeSidebar = () => {
    setSelectedPaper(null)
  }

  // Toggle reference list visibility
  const toggleReferenceList = useCallback(() => {
    setShowReferenceList(prev => !prev)
  }, [])

  // Toggle individual reference accordion
  const toggleReference = useCallback((referenceId) => {
    setExpandedReferences(prev => {
      const newSet = new Set(prev)
      if (newSet.has(referenceId)) {
        newSet.delete(referenceId)
      } else {
        newSet.add(referenceId)
      }
      return newSet
    })
  }, [])

  // Toggle callout expansion
  const toggleCallout = useCallback((calloutId) => {
    setExpandedCallouts(prev => {
      const newSet = new Set(prev)
      if (newSet.has(calloutId)) {
        newSet.delete(calloutId)
      } else {
        newSet.add(calloutId)
      }
      return newSet
    })
  }, [])

  // Handle clicking on a reference to open PaperDetailsSidebar
  const handleReferenceClick = useCallback((reference) => {
    console.log("🔍 Reference clicked:", reference)
    console.log("🔍 Reference callouts:", reference.callouts)
    
    // Ensure callouts have proper context data mapped
    const referenceWithContext = {
      ...reference,
      callouts: reference.callouts?.map(callout => {
        console.log("🔍 Processing callout:", callout)
        console.log("🔍 Callout rawText:", callout.rawText)
        console.log("🔍 Callout context:", callout.context)
        
        return {
          ...callout,
          // Ensure context is properly structured for the sidebar - prioritize rawText
          context: callout.context ? {
            text: callout.rawText || callout.context.text || callout.context,
            callout: callout.text || callout.citationMarker || 'No callout text',
            confidence: callout.contextConfidence || callout.confidence || 0,
            type: callout.contextType || 'extracted',
            position: callout.position || null,
            rawText: callout.rawText || null
          } : {
            // If no context object, create one with rawText
            text: callout.rawText || callout.text || callout.description || 'No context available',
            callout: callout.text || callout.citationMarker || 'No callout text',
            confidence: callout.confidence || 0,
            type: 'extracted',
            position: callout.position || null,
            rawText: callout.rawText || null
          }
        }
      }) || []
    }
    
    console.log("🔍 Reference with context:", referenceWithContext)
    setSelectedPaper(referenceWithContext)
  }, [])

  // Handle clicking on a callout to open PaperDetailsSidebar
  const handleCalloutClick = useCallback((callout, parentReference) => {
    console.log("🔍 Callout clicked:", callout, "from reference:", parentReference)
    console.log("🔍 Callout rawText:", callout.rawText)
    console.log("🔍 Callout context:", callout.context)
    
    // Create a paper object from the callout data with proper context mapping
    const calloutPaper = {
      id: callout.id || `${parentReference.id}-callout-${callout.citationMarker || 'unknown'}`,
      title: callout.title || parentReference.title,
      authors: callout.authors || parentReference.authors,
      year: callout.year || parentReference.year,
      abstract: callout.abstract || callout.text || callout.context || callout.description,
      url: callout.url || parentReference.url,
      doi: callout.doi || parentReference.doi,
      relationship: callout.relationship || parentReference.relationship,
      callouts: [callout], // Show this specific callout
      isCallout: true,
      parentReference: parentReference,
      // Map context data for the context section - prioritize rawText
      context: {
        text: callout.rawText || callout.context?.text || callout.text || callout.description || 'No context available',
        callout: callout.text || callout.citationMarker || 'No callout text',
        confidence: callout.contextConfidence || callout.confidence || 0,
        type: callout.contextType || 'extracted',
        position: callout.position || null,
        rawText: callout.rawText || null
      }
    }
    
    console.log("🔍 Callout paper with context:", calloutPaper)
    setSelectedPaper(calloutPaper)
  }, [])

  // Get relationship color
  const getRelationshipColor = (relationshipType) => {
    const colors = {
      background: "bg-blue-500",
      methodology: "bg-purple-500", 
      comparison: "bg-amber-500",
      builds_upon: "bg-emerald-500",
      critique: "bg-red-500",
      application: "bg-lime-500",
      unknown: "bg-gray-500",
    }
    return colors[relationshipType?.toLowerCase()] || colors.unknown
  }

  // Process references for the accordion list with title grouping
  const processedReferences = useMemo(() => {
    if (!data || !data.children) return []
    
    // Filter to only show actual references (papers), not individual callouts
    const references = data.children
      .filter(child => {
        // Only include if it's a proper reference with title and not just a callout
        // Also exclude the parent paper (isParent = true)
        return child.title && 
               child.title !== 'Untitled' && 
               !child.isParent && 
               !child.isCallout &&
               child.relationship // Must have a relationship to be a valid reference
      })
      .map((child, index) => {
        const callouts = child.callouts || []
        const authors = Array.isArray(child.authors) ? child.authors : (child.authors ? [child.authors] : [])
        const authorsString = authors.length > 0 ? authors.join(', ') : 'Unknown Authors'
        
        return {
          id: child.id || `ref-${index}`,
          title: child.title || 'Untitled',
          authors: authorsString,
          year: child.year || '',
          relationship: child.relationship,
          callouts: callouts,
          calloutCount: callouts.length
        }
      })
    
    // Group references by title (case-insensitive, trimmed) - optimized
    const groupedReferences = references.reduce((groups, ref) => {
      const normalizedTitle = ref.title.toLowerCase().trim()
      
      if (!groups[normalizedTitle]) {
        groups[normalizedTitle] = {
          id: ref.id,
          title: ref.title,
          authors: ref.authors,
          year: ref.year,
          relationship: ref.relationship,
          references: [],
          totalCallouts: 0,
          callouts: []
        }
      }
      
      // Add this reference to the group
      groups[normalizedTitle].references.push(ref)
      groups[normalizedTitle].totalCallouts += ref.calloutCount
      groups[normalizedTitle].callouts.push(...ref.callouts)
      
      return groups
    }, {})
    
    // Convert grouped object to array and sort by total callouts (descending)
    return Object.values(groupedReferences)
      .sort((a, b) => b.totalCallouts - a.totalCallouts)
      .map((group, index) => ({
        ...group,
        displayIndex: index + 1,
        isGrouped: group.references.length > 1,
        groupSize: group.references.length
      }))
  }, [data])

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      if (containerRef.current.requestFullscreen) {
        containerRef.current.requestFullscreen().catch(err => {
          console.error(`Error attempting to enable fullscreen: ${err.message}`)
        })
      }
    } else {
      if (document.exitFullscreen) document.exitFullscreen()
    }
  }

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFullScreenNow = !!document.fullscreenElement;
      setIsFullScreen(isFullScreenNow);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (containerRef.current) {
            const rect = containerRef.current.getBoundingClientRect();
            setGraphWidth(rect.width);
            setGraphHeight(rect.height);
            drawDotPattern();
          }
        });
      });
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const handleZoom = (delta) => {
    setZoom(prev => {
      const newZoom = prev + delta;
      return Math.min(Math.max(0.5, newZoom), 2);
    });
  };

  const handleReset = () => {
    setZoom(1);
    setPosition({ x: 0, y: 0 });
    drawDotPattern();
  };

  // Handle saving paper
  const handleSavePaper = useCallback(async () => {
    if (!data || savingPaper) return;
    
    try {
      // Check if paper is already saved
      if (savedPapers.has(data.id)) {
        console.log('📄 Paper already saved');
        toast({
          title: "Already Saved",
          description: `"${data.title}" is already in your collection.`,
          duration: 2000,
        });
        return;
      }

      setSavingPaper(true);

      const paperData = {
        name: data.title || 'Untitled Paper',
        description: data.abstract || 'No description available',
        citation_tree: rawTreeData || data, // Send the full citation tree data
        root_paper_id: data.id
      };

      console.log('💾 Saving paper:', {
        name: paperData.name,
        hasCitationTree: !!paperData.citation_tree,
        rootPaperId: paperData.root_paper_id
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
        setSavedPapers(prev => new Set([...prev, data.id]));
        console.log('✅ Paper saved successfully:', result.message);
        toast({
          title: "Paper Saved",
          description: `"${data.title}" has been saved to your collection.`,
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
    } finally {
      setSavingPaper(false);
    }
  }, [data, rawTreeData, savedPapers, savingPaper]);

  // Handle research notes toggle
  const handleResearchNotes = useCallback(() => {
    setShowResearchNotes(prev => !prev);
  }, []);

  // Handle note creation from research notes panel
  const handleNoteCreated = useCallback((savedNote) => {
    console.log('Research note created:', savedNote);
    // The NoteTakingPanel handles its own state management
    // This callback can be used for additional actions if needed
  }, []);

  // Disable virtual scrolling for now due to overlap issues
  const shouldUseVirtualScrolling = false;

  // Pagination for large lists
  const paginatedReferences = useMemo(() => {
    return processedReferences.slice(0, visibleReferencesCount)
  }, [processedReferences, visibleReferencesCount])

  const hasMoreReferences = processedReferences.length > visibleReferencesCount

  const loadMoreReferences = useCallback(() => {
    setVisibleReferencesCount(prev => Math.min(prev + 20, processedReferences.length))
  }, [processedReferences.length])

  // React Virtual setup for reference list (only for very large lists)
  const virtualizer = useVirtualizer({
    count: processedReferences.length,
    getScrollElement: () => referenceListRef.current,
    estimateSize: () => 100, // Fixed height estimation for stability
    overscan: 5,
  })

  // Memoize virtual items for better performance
  const virtualItems = useMemo(() => {
    if (!shouldUseVirtualScrolling) return []
    return virtualizer.getVirtualItems()
  }, [virtualizer, shouldUseVirtualScrolling])

  return (
    <>
      <style jsx>{`
        .invisible-scrollbar {
          scrollbar-width: none; /* Firefox */
          -ms-overflow-style: none; /* Internet Explorer 10+ */
        }
        .invisible-scrollbar::-webkit-scrollbar {
          display: none; /* WebKit */
        }
        .reference-item {
          position: relative;
          z-index: 1;
          margin-bottom: 8px;
        }
        .reference-item:last-child {
          margin-bottom: 0;
        }
      `}</style>
    <div 
      className={`flex relative ${
        isFullScreen 
          ? 'fixed inset-0 w-screen h-screen z-50' 
          : 'h-full w-full'
      } bg-[#1e1e1e]`}
    >
      <div className="flex-1 h-full relative" ref={containerRef}>
        <canvas 
          ref={canvasRef} 
          className="absolute inset-0 w-full h-full"
          style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none', zIndex: 1 }}
        />
        <div className="absolute top-4 left-4 z-20">
          <div className="bg-[#2a2a2a] rounded-lg px-4 py-2 text-white font-medium shadow-lg">
            {data?.title || "Untitled"}
          </div>
          
          {/* Paper Review Section - Commented out for now */}
          {false && (paperReview || reviewLoading) && (
            <div className="mt-3 max-w-2xl">
              <div className="bg-[#2a2a2a] rounded-lg text-white shadow-lg border border-[#404040]">
                {/* Review Header */}
                <div 
                  className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-[#404040]/30 transition-colors"
                  onClick={() => setReviewExpanded(!reviewExpanded)}
                >
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-[#7AB627] rounded-full"></div>
                    <span className="text-sm font-medium text-[#7AB627]">Paper Review</span>
                    {reviewLoading && (
                      <CircularProgress className="w-4 h-4 text-[#7AB627]" />
                    )}
                  </div>
                  <ChevronDown 
                    className={`w-4 h-4 text-white/60 transition-transform duration-200 ${
                      reviewExpanded ? 'rotate-180' : ''
                    }`} 
                  />
                </div>
                
                {/* Review Content */}
                <div className={`overflow-hidden transition-all duration-300 ease-in-out ${
                  reviewExpanded ? 'max-h-32 opacity-100' : 'max-h-0 opacity-0'
                }`}>
                  <div className="px-4 pb-3">
                    <div className="text-sm text-white/90 font-light leading-relaxed">
                      {reviewLoading ? (
                        <div className="flex items-center gap-2">
                          <span>Skimming paper for key claims and research headstart...</span>
                        </div>
                      ) : (
                        <div 
                          dangerouslySetInnerHTML={{ __html: paperReview }}
                          className="prose prose-invert prose-sm max-w-none"
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
          <div className="bg-[#2a2a2a] rounded-lg flex items-center shadow-lg">
            <button 
              onClick={() => handleZoom(-0.1)}
              className="p-2 text-white hover:bg-[#404040] rounded-l-lg transition-colors"
            >
              <ZoomOut className="h-5 w-5" />
            </button>
            <span className="text-sm text-white px-2">{Math.round(zoom * 100)}%</span>
            <button 
              onClick={() => handleZoom(0.1)}
              className="p-2 text-white hover:bg-[#404040] transition-colors"
            >
              <ZoomIn className="h-5 w-5" />
            </button>
            <button onClick={handleRefresh} className="p-2 text-white hover:bg-[#404040] transition-colors">
              <RefreshCw className="h-5 w-5" />
            </button>
            <button onClick={toggleFullScreen} className="p-2 text-white hover:bg-[#404040] transition-colors">
              {isFullScreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
            </button>
            <button 
              onClick={onClose || (backButton?.onClick)} 
              className="p-2 text-white hover:bg-[#404040] rounded-r-lg transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          
          {/* Reference List Toggle Button */}
          {data && data.children && data.children.length > 0 && (
            <div className="bg-[#2a2a2a] rounded-lg flex items-center shadow-lg">
              <button 
                onClick={toggleReferenceList}
                className={`p-2 text-white hover:bg-[#404040] rounded-lg transition-colors ${
                  showReferenceList ? 'bg-[#7AB627] hover:bg-[#6BA622]' : ''
                }`}
                title="Toggle Reference List"
              >
                <List className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
        <div className="relative flex-1 z-10 w-full h-full">
          {loading ? (
            <div className="flex w-full h-full items-center justify-center">
              <CircularProgress className="w-8 h-8 text-white" />
              <span className="ml-2 text-white/70">Loading citation data...</span>
            </div>
          ) : error ? (
            <div className="flex w-full h-full items-center justify-center flex-col">
              <div className="text-red-500 mb-4">{error}</div>
              <Button
                onClick={() => fetchData(true)}
                variant="outline"
                size="sm"
                className="border-white text-white hover:bg-white/10"
              >
                <RefreshCw className="mr-2 h-4 w-4" /> Retry
              </Button>
            </div>
          ) : data ? (
            <CitationForceGraph
              key={`graph-view-${refreshKey}`}
              data={data}
              width={graphWidth}
              height={graphHeight}
              onNodeClick={handleNodeClick}
              zoomLevel={zoomLevel}
              selectedNodeId={selectedPaper?.id}
            />
          ) : (
            <div className="flex w-full h-full items-center justify-center text-white/70">No citation data available</div>
          )}
        </div>
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-30">
          <Dock>
            <DockIcon onClick={() => handleZoom(-0.1)}><ZoomOut className="w-5 h-5 text-white/80" /></DockIcon>
            <DockIcon onClick={() => handleZoom(0.1)}><ZoomIn className="w-5 h-5 text-white/80" /></DockIcon>
            <DockIcon onClick={handleReset}><Home className="w-5 h-5 text-white/80" /></DockIcon>
            <DockIcon onClick={handleRefresh}><RefreshCw className="w-5 h-5 text-white/80" /></DockIcon>
            {data && data.children && data.children.length > 0 && (
              <DockIcon 
                onClick={toggleReferenceList}
                className={showReferenceList ? 'bg-[#7AB627]/20' : ''}
              >
                <List className="w-5 h-5 text-white/80" />
              </DockIcon>
            )}
            <DockIcon 
              onClick={handleSavePaper}
              className={savedPapers.has(data?.id) ? 'bg-[#7AB627]/20' : ''}
              title={savingPaper ? 'Saving...' : savedPapers.has(data?.id) ? 'Paper Saved' : 'Save Paper'}
              disabled={savingPaper}
            >
              {savingPaper ? (
                <CircularProgress className="w-5 h-5 text-white/80" />
              ) : (
                <Bookmark className={`w-5 h-5 ${savedPapers.has(data?.id) ? 'text-[#7AB627]' : 'text-white/80'}`} />
              )}
            </DockIcon>
            <DockIcon 
              onClick={handleResearchNotes}
              className={showResearchNotes ? 'bg-[#7AB627]/20' : ''}
              title="Research Notes"
            >
              <StickyNote className="w-5 h-5 text-white/80" />
            </DockIcon>
            <DockIcon onClick={toggleFullScreen}>{isFullScreen ? <Minimize2 className="w-5 h-5 text-white/80" /> : <Maximize2 className="w-5 h-5 text-white/80" />}</DockIcon>
            <DockIcon onClick={onClose || (backButton?.onClick)}><X className="w-5 h-5 text-white/80" /></DockIcon>
          </Dock>
        </div>
      </div>
      {/* Reference List Sidebar */}
      {showReferenceList && (
        <div className="absolute top-4 left-4 z-30 w-[420px] max-h-[calc(100%-2rem)] bg-[#2a2a2a]/90 backdrop-blur-md text-white flex flex-col shadow-2xl rounded-xl border border-gray-700/30">
          <div className="p-4 border-b border-gray-700/30 relative">
            <h2 className="text-lg font-medium pr-8 text-white">References</h2>
            <p className="text-xs text-white/60 mt-1">
              {processedReferences.length} citations
              {hasMoreReferences && (
                <span className="ml-2 text-[#7AB627]">(showing {visibleReferencesCount})</span>
              )}
            </p>
            <button
              onClick={() => setShowReferenceList(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors duration-200"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div 
            ref={referenceListRef}
            className="flex-1 overflow-y-auto"
            style={{ height: shouldUseVirtualScrolling ? '600px' : 'auto' }}
          >
            {processedReferences.length === 0 ? (
              <div className="text-center py-8 text-white/70">
                <div className="text-sm">No references found</div>
                <div className="text-xs text-white/50 mt-1">References will appear here when citation data is loaded</div>
              </div>
            ) : shouldUseVirtualScrolling ? (
              <div
                style={{
                  height: `${virtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {virtualItems.map((virtualItem) => {
                  const ref = processedReferences[virtualItem.index]
                  return (
                    <div
                      key={ref.id}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: `${virtualItem.size}px`,
                        transform: `translateY(${virtualItem.start}px)`,
                        zIndex: 1,
                        padding: '12px',
                        boxSizing: 'border-box',
                      }}
                    >
                      <ReferenceItem
                        ref={ref}
                        isExpanded={expandedReferences.has(ref.id)}
                        onToggle={toggleReference}
                        onReferenceClick={handleReferenceClick}
                        onCalloutClick={handleCalloutClick}
                        expandedCallouts={expandedCallouts}
                        onToggleCallout={toggleCallout}
                        getRelationshipColor={getRelationshipColor}
                      />
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="p-3 space-y-2">
                {paginatedReferences.map((ref) => (
                  <ReferenceItem
                    key={ref.id}
                    ref={ref}
                    isExpanded={expandedReferences.has(ref.id)}
                    onToggle={toggleReference}
                    onReferenceClick={handleReferenceClick}
                    onCalloutClick={handleCalloutClick}
                    expandedCallouts={expandedCallouts}
                    onToggleCallout={toggleCallout}
                    getRelationshipColor={getRelationshipColor}
                  />
                ))}
                {hasMoreReferences && (
                  <div className="flex justify-center py-4">
                    <Button
                      onClick={loadMoreReferences}
                      variant="outline"
                      size="sm"
                      className="border-white/20 text-white hover:bg-white/10"
                    >
                      Load More ({processedReferences.length - visibleReferencesCount} remaining)
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Research Notes Panel */}
      {showResearchNotes && (
        <div className="absolute top-4 right-4 z-30 w-[600px] max-h-[calc(100%-2rem)] bg-[#2a2a2a]/90 backdrop-blur-md text-white flex flex-col shadow-2xl rounded-xl border border-gray-700/30 overflow-hidden">
          <NoteTakingPanel
            paperId={data?.id}
            savedPaperId={savedPapers.has(data?.id) ? data?.id : null}
            isResearchNote={true}
            onNoteCreated={handleNoteCreated}
            onClose={() => setShowResearchNotes(false)}
            className="h-full"
          />
        </div>
      )}

      {selectedPaper && (
        <PaperDetailsSidebar 
          paper={selectedPaper}
          onClose={closeSidebar}
        />
      )}
    </div>
    </>
  )
}
