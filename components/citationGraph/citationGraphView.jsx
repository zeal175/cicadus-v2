"use client"

import { useState, useEffect, useRef, useCallback, useMemo, memo } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Button } from "@/components/ui/button"
import { RefreshCw, Maximize2, Minimize2, ZoomIn, ZoomOut, Home, X, ChevronDown, FileText, List, Bookmark, BookOpen } from "lucide-react"
import CitationForceGraph from "./citationForceGraph"
import PdfViewerWrapper from '@/components/pdfViewer/PdfViewerWrapper'
import PaperDetailsSidebar from "../paperDetails/PaperDetailsSidebar"
import { normalizePaperContext } from "@/lib/utils/paperContextShape"
import { buildRootPaperInsights } from "@/lib/utils/rootPaperInsights"
import {
  isCitationJobUuid,
  hasValidPaperKnowledgeBase,
} from "@/lib/citationTreePayload.js"
import { Dock, DockIcon } from "src/components/magicui/dock"
import { useToast } from "@/components/ui/use-toast"

const GRID_CONFIG = {
  baseSize: 40,  // Base grid size in pixels
  dotSize: 1.5,  // Size of each dot
  opacity: 0.15  // Dot opacity
};

/** When citation_jobs row is missing, we may still resolve arXiv from tree / filename for semantic GET. */
function extractArxivFromTreePayload(input) {
  if (!input || typeof input !== "object") return null
  const tree = input.tree || input
  const id = tree?.id
  if (typeof id === "string") {
    const m = id.match(/^(\d{4}\.\d{4,5})/)
    if (m) return m[1]
  }
  const fn = tree?.filename || input.filename
  if (typeof fn === "string") {
    const m = fn.match(/(\d{4}\.\d{4,5})/)
    if (m) return m[1]
  }
  const ax = tree?.arxivId ?? tree?.arXivId ?? input.arxivId
  if (typeof ax === "string") {
    const m = ax.match(/(\d{4}\.\d{4,5})/)
    if (m) return m[1]
  }
  return null
}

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

export default function CitationGraphView({ citationId, citationData, zoomLevel = 100, onSelectNode, onClose, backButton, jobId }) {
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
  const [savingPaper, setSavingPaper] = useState(false)
  const [showPDFViewer, setShowPDFViewer] = useState(false)
  const [pdfStorageUrl, setPdfStorageUrl] = useState(null)
  const referenceListRef = useRef(null)
  const [visibleReferencesCount, setVisibleReferencesCount] = useState(20)
  const { toast } = useToast()
  const CITATION_TREE_CACHE_TTL_MS = 24 * 60 * 60 * 1000

  /** Prefer real citation_jobs UUID (prop or embedded on tree) over tree id (`pdf_…`). */
  const resolvedKbFetchId = useMemo(() => {
    if (jobId && isCitationJobUuid(jobId)) return jobId
    const fromData = citationData?.citationJobUuid
    if (fromData && isCitationJobUuid(fromData)) return fromData
    if (citationId && isCitationJobUuid(citationId)) return citationId
    return null
  }, [jobId, citationId, citationData?.citationJobUuid])

  /** `/api/citations/semantic` only accepts job UUID or arXiv id — never `pdf_…` tree ids. */
  const semanticQueryId = useMemo(() => {
    if (resolvedKbFetchId) return resolvedKbFetchId
    if (!citationId || typeof citationId !== "string") return null
    const cleaned = citationId.replace(/v\d+$/i, "").trim()
    if (/^\d{4}\.\d{4,5}$/.test(cleaned)) return cleaned
    return null
  }, [resolvedKbFetchId, citationId])

  const citationDataRef = useRef(null)
  useEffect(() => {
    citationDataRef.current = citationData ?? null
  }, [citationData])

  /** Avoid duplicate supplement fetches for the same tree + job. */
  const kbSupplementAttemptedKeyRef = useRef("")

  const getCacheKey = useCallback(() => {
    const baseId =
      citationId ||
      citationData?.id ||
      citationData?.tree?.id ||
      rawTreeData?.id ||
      rawTreeData?.tree?.id ||
      null
    if (!baseId) return null
    return `citation-tree-cache:${baseId}`
  }, [citationId, citationData, rawTreeData])

  const sanitizeTreeForCache = useCallback((rawInput) => {
    if (!rawInput || typeof rawInput !== "object") return null
    // Avoid localStorage quota issues: keep tree structure, drop large PDF body text.
    const cloned = JSON.parse(JSON.stringify(rawInput))
    if (cloned?.pdfContent) cloned.pdfContent = null
    if (cloned?.tree?.pdfContent) cloned.tree.pdfContent = null
    delete cloned._rootCitationInsightsFromCache
    return cloned
  }, [])

  const saveTreeToCache = useCallback(
    (rawInput, rootCitationInsights) => {
      const cacheKey = getCacheKey()
      if (!cacheKey) return
      try {
        const payload = {
          savedAt: Date.now(),
          data: sanitizeTreeForCache(rawInput),
          /** Persist Paper snapshot sidebar copy (buildRootPaperInsights) with the tree. */
          rootCitationInsights:
            rootCitationInsights &&
            typeof rootCitationInsights === "object" &&
            typeof rootCitationInsights.overview === "string"
              ? {
                  overview: rootCitationInsights.overview,
                  values: rootCitationInsights.values ?? "",
                }
              : null,
        }
        localStorage.setItem(cacheKey, JSON.stringify(payload))
      } catch (err) {
        console.warn("Failed to cache citation tree:", err?.message || err)
      }
    },
    [getCacheKey, sanitizeTreeForCache]
  )

  const loadTreeFromCache = useCallback(() => {
    const cacheKey = getCacheKey()
    if (!cacheKey) return null
    try {
      const raw = localStorage.getItem(cacheKey)
      if (!raw) return null
      const parsed = JSON.parse(raw)
      if (!parsed?.savedAt || !parsed?.data) return null
      if (Date.now() - parsed.savedAt > CITATION_TREE_CACHE_TTL_MS) {
        localStorage.removeItem(cacheKey)
        return null
      }
      const data = parsed.data
      if (
        data &&
        typeof data === "object" &&
        parsed.rootCitationInsights &&
        typeof parsed.rootCitationInsights.overview === "string"
      ) {
        data._rootCitationInsightsFromCache = parsed.rootCitationInsights
      }
      return data
    } catch (err) {
      console.warn("Failed to read cached citation tree:", err?.message || err)
      return null
    }
  }, [CITATION_TREE_CACHE_TTL_MS, getCacheKey])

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
    console.log('🔄 [PDF VIEWER] Citation graph view mounted/updated with citationId:', citationId);
    setData(null)
    setRawTreeData(null)
    setError(null)
    setSelectedPaper(null)
    // setPaperRecommendation(null) // Commented out - function not defined
    setRefreshKey((prev) => prev + 1)
  }, [citationId])

  useEffect(() => {
    kbSupplementAttemptedKeyRef.current = ""
  }, [citationId, jobId])

  useEffect(() => {
    if (citationData) {
      setRawTreeData(citationData)
      processData(citationData)
    }
  }, [citationData])

  /**
   * Embedded `citation_tree` (e.g. saved papers) omits `paperKnowledgeBase` — it lives on the job row.
   * Merge snapshot KB from GET /api/citations/semantic?id=<job UUID>.
   */
  useEffect(() => {
    if (!citationData || !resolvedKbFetchId) return
    if (hasValidPaperKnowledgeBase(citationData)) return
    const attemptKey = `${resolvedKbFetchId}::${citationData.id ?? ""}`
    if (kbSupplementAttemptedKeyRef.current === attemptKey) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(
          `/api/citations/semantic?id=${encodeURIComponent(resolvedKbFetchId)}`
        )
        if (cancelled) return
        if (!res.ok) {
          kbSupplementAttemptedKeyRef.current = attemptKey
          return
        }
        const fresh = await res.json()
        if (cancelled) return
        kbSupplementAttemptedKeyRef.current = attemptKey
        if (!fresh?.paperKnowledgeBase) return
        const base = citationDataRef.current || citationData
        const merged = { ...base, paperKnowledgeBase: fresh.paperKnowledgeBase }
        delete merged._rootCitationInsightsFromCache
        setRawTreeData(merged)
        processData(merged)
      } catch (e) {
        console.warn("paper KB supplement failed:", e?.message || e)
        kbSupplementAttemptedKeyRef.current = attemptKey
      }
    })()
    return () => {
      cancelled = true
    }
  }, [citationData, resolvedKbFetchId])

  useEffect(() => {
    if (!citationId || citationData) return
    fetchData()
  }, [citationId, refreshKey, semanticQueryId])

  useEffect(() => {
    if (citationData?.tree) {
      setData(citationData.tree)
      console.log('📊 [PDF VIEWER] Citation tree data loaded, jobId:', citationData.tree.jobId || 'Not available');
    }
  }, [citationData])

  // Load saved papers only when needed (lazy loading)
  const [hasLoadedSavedPapers, setHasLoadedSavedPapers] = useState(false);
  
  // Load saved papers only when user interacts with save functionality
  const loadSavedPapersIfNeeded = useCallback(async () => {
    if (hasLoadedSavedPapers) return; // Already loaded
    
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
        const savedPaperIds = new Set(result.papers?.map(paper => paper.root_paper_id).filter(Boolean) || []);
        setSavedPapers(savedPaperIds);
        setHasLoadedSavedPapers(true);
        console.log('📚 Loaded saved papers:', savedPaperIds.size);
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        console.warn('⚠️ Saved papers request timed out');
      } else {
        console.error('❌ Error loading saved papers:', error);
      }
    }
  }, [hasLoadedSavedPapers]);
  
  // Load saved papers when component becomes visible or when save button might be shown
  useEffect(() => {
    // Only load if citation data is available (component is actually being used)
    if (citationData && !hasLoadedSavedPapers) {
      // Use Intersection Observer or delay to avoid blocking initial render
      const timer = setTimeout(() => {
        loadSavedPapersIfNeeded();
      }, 1000); // Delay by 1 second to avoid blocking
      
      return () => clearTimeout(timer);
    }
  }, [citationData, hasLoadedSavedPapers, loadSavedPapersIfNeeded]);

  // Helper function to log to server terminal
  const logToTerminal = async (step, message, data = null, level = 'info') => {
    try {
      await fetch('/api/debug/terminal-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step, message, data, level })
      });
    } catch (error) {
      // Fallback to browser console if server logging fails
      console.error('Failed to log to terminal:', error);
    }
  };

  // Load PDF storage URL from database field pdf_storage_url using jobId
  useEffect(() => {
    const loadPDFStorageUrl = async () => {
      // Use jobId from props, data, or fall back to citationId
      // Also check citationData for jobId in various possible locations
      /** Real citation_jobs.id is a UUID — never use tree id `pdf_…` for /status/:id. */
      const uuidForStatus = [
        jobId,
        citationData?.citationJobUuid,
        citationData?.jobId,
        citationId,
      ].find((id) => id && isCitationJobUuid(id));

      const currentJobId =
        uuidForStatus ||
        data?.jobId ||
        citationData?.tree?.jobId ||
        citationData?.metadata?.jobId ||
        citationData?.storagePath ||
        citationId;
      if (!currentJobId) {
        await logToTerminal('STEP 7 - FRONTEND LOAD', 'No jobId available, skipping PDF storage URL load', {
          propJobId: jobId,
          dataJobId: data?.jobId,
          citationDataJobId: citationData?.jobId,
          citationDataTreeJobId: citationData?.tree?.jobId,
          citationDataMetadataJobId: citationData?.metadata?.jobId,
          citationId: citationId,
          hasCitationData: !!citationData,
          hasData: !!data
        }, 'warn');
        
        // Try to find jobId by searching citation jobs table
        if (data?.title || citationId) {
          await logToTerminal('STEP 7 - FRONTEND LOAD', 'Attempting to find jobId by searching citation jobs', {
            title: data?.title,
            citationId: citationId
          });
          
          try {
            const searchResponse = await fetch(`/api/citation-jobs/search?title=${encodeURIComponent(data?.title || '')}&paperId=${encodeURIComponent(citationId || '')}`);
            if (searchResponse.ok) {
              const searchResult = await searchResponse.json();
              if (searchResult.jobId) {
                await logToTerminal('STEP 7 - FRONTEND LOAD', 'Found jobId via search, retrying PDF storage URL load', {
                  foundJobId: searchResult.jobId
                });
                // Retry with found jobId
                const retryResponse = await fetch(`/api/citation-jobs/status/${searchResult.jobId}`);
                if (retryResponse.ok) {
                  const retryResult = await retryResponse.json();
                  if (retryResult.pdfStorageUrl) {
                    setPdfStorageUrl(retryResult.pdfStorageUrl);
                    await logToTerminal('STEP 7 - FRONTEND LOAD', 'Successfully loaded PDF storage URL via jobId search', {
                      pdfStorageUrl: retryResult.pdfStorageUrl
                    });
                    return;
                  }
                }
              }
            }
          } catch (searchError) {
            await logToTerminal('STEP 7 - FRONTEND LOAD', 'JobId search failed', {
              error: searchError.message
            }, 'warn');
          }
        }
        
        // Fallback: Try to get the most recent completed citation tree job
        try {
          await logToTerminal('STEP 7 - FRONTEND LOAD', 'Trying fallback: get most recent completed citation tree job');
          const fallbackResponse = await fetch('/api/citation-jobs/recent-completed');
          if (fallbackResponse.ok) {
            const fallbackResult = await fallbackResponse.json();
            if (fallbackResult.jobId && fallbackResult.pdfStorageUrl) {
              setPdfStorageUrl(fallbackResult.pdfStorageUrl);
              await logToTerminal('STEP 7 - FRONTEND LOAD', 'Successfully loaded PDF storage URL via fallback', {
                pdfStorageUrl: fallbackResult.pdfStorageUrl,
                jobId: fallbackResult.jobId
              });
              return;
            }
          }
        } catch (fallbackError) {
          await logToTerminal('STEP 7 - FRONTEND LOAD', 'Fallback failed', {
            error: fallbackError.message
          }, 'warn');
        }
        
        return;
      }
      
      try {
        await logToTerminal('STEP 7 - FRONTEND LOAD', 'Starting PDF storage URL load for jobId', {
          jobId: currentJobId,
          jobIdType: typeof currentJobId,
          url: `/api/citation-jobs/status/${currentJobId}`,
          dataJobId: data?.jobId,
          citationId: citationId,
          propJobId: jobId
        });
        
        // Get PDF storage URL from the citation job database field
        const response = await fetch(`/api/citation-jobs/status/${currentJobId}`);
        
        await logToTerminal('STEP 7 - FRONTEND LOAD', 'Response received from status API', {
          status: response.status,
          statusText: response.statusText,
          ok: response.ok
        });
        
        if (response.ok) {
          const result = await response.json();
          await logToTerminal('STEP 7 - FRONTEND LOAD', 'Citation job status response received', {
            jobId: result.jobId,
            jobType: result.jobType,
            status: result.status,
            hasPdfStorageUrl: !!result.pdfStorageUrl,
            pdfStorageUrlType: typeof result.pdfStorageUrl,
            pdfStorageUrlLength: result.pdfStorageUrl?.length || 0
          });
          
          // Only process PDF storage URLs for citation_tree jobs
          if (result.jobType !== 'citation_tree') {
            await logToTerminal('STEP 7 - FRONTEND LOAD', 'Skipping PDF storage URL load - not a citation_tree job', {
              jobType: result.jobType,
              jobId: result.jobId
            });
            return;
          }
          
          // Detailed PDF storage URL analysis
          await logToTerminal('STEP 7 - FRONTEND LOAD', 'PDF Storage URL Analysis', {
            jobId: result.jobId,
            jobType: result.jobType,
            rawPdfStorageUrl: result.pdfStorageUrl,
            isNull: result.pdfStorageUrl === null,
            isUndefined: result.pdfStorageUrl === undefined,
            isEmpty: result.pdfStorageUrl === '',
            isWhitespace: result.pdfStorageUrl?.trim() === '',
            hasValue: !!result.pdfStorageUrl,
            truthyCheck: result.pdfStorageUrl && result.pdfStorageUrl !== null && result.pdfStorageUrl !== ''
          });
          
          // Check if pdf_storage_url field exists and is not null
          if (result.pdfStorageUrl && result.pdfStorageUrl !== null && result.pdfStorageUrl !== '') {
            await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'PDF storage URL found, setting state', {
              jobId: jobId,
              pdfStorageUrl: result.pdfStorageUrl,
              urlLength: result.pdfStorageUrl.length,
              urlPreview: result.pdfStorageUrl.substring(0, 100) + '...'
            }, 'success');
            
            setPdfStorageUrl(result.pdfStorageUrl);
            
            await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'PDF STORAGE URL IDENTIFIED - PDF viewer toggle should now be visible', {
              jobId: jobId,
              pdfStorageUrl: result.pdfStorageUrl
            }, 'success');
            
            // Log success to server terminal
            try {
              await fetch('/api/debug/pdf-viewer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'AUTO_PDF_STORAGE_URL_FOUND',
                  jobId: jobId,
                  pdfStorageUrl: result.pdfStorageUrl,
                  message: 'PDF storage URL automatically found - PDF viewer toggle should be visible'
                })
              });
            } catch (logError) {
              await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Failed to log debug info', { error: logError.message }, 'error');
            }
          } else {
            await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'pdf_storage_url is NULL or empty in database', {
              jobId: jobId,
              pdfStorageUrl: result.pdfStorageUrl,
              reason: result.pdfStorageUrl === null ? 'NULL' : result.pdfStorageUrl === undefined ? 'UNDEFINED' : 'EMPTY_STRING'
            }, 'warn');
            
            await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'NO PDF STORAGE URL FOUND - PDF viewer toggle will NOT be visible', {
              jobId: jobId
            }, 'error');
            
            setPdfStorageUrl(null);
            
            // Log failure to server terminal
            try {
              await fetch('/api/debug/pdf-viewer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'AUTO_PDF_STORAGE_URL_NOT_FOUND',
                  jobId: jobId,
                  message: 'No PDF storage URL found in database - PDF viewer toggle will NOT be visible'
                })
              });
            } catch (logError) {
              await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Failed to log debug info', { error: logError.message }, 'error');
            }
            
            // Trigger detailed flow check for debugging
            try {
              await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Triggering detailed flow check for debugging');
              const flowCheckResponse = await fetch('/api/debug/pdf-storage-flow', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  jobId: jobId,
                  action: 'flow_check'
                })
              });
              
              if (flowCheckResponse.ok) {
                const flowCheckResult = await flowCheckResponse.json();
                await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Detailed flow check completed', {
                  summary: flowCheckResult.summary,
                  flowStatus: flowCheckResult.summary?.flow_status
                });
              } else {
                await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Flow check failed', {
                  status: flowCheckResponse.status,
                  statusText: flowCheckResponse.statusText
                }, 'error');
              }
            } catch (flowCheckError) {
              await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Error running flow check', {
                error: flowCheckError.message
              }, 'error');
            }
          }
        } else {
          await logToTerminal('STEP 7 - FRONTEND LOAD', 'Failed to fetch citation job status', {
            status: response.status,
            statusText: response.statusText
          }, 'error');
        }
      } catch (error) {
        await logToTerminal('STEP 7 - FRONTEND LOAD', 'Error loading PDF storage URL', {
          error: error.message,
          stack: error.stack
        }, 'error');
      }
    };

    loadPDFStorageUrl();
  }, [data?.jobId, citationId, jobId])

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
      doi: actual.doi ?? meta.doi ?? null,
      venue: actual.venue ?? meta.venue ?? null,
      links: actual.links ?? meta.links ?? null,
      filename: actual.filename ?? null,
      uploadType: actual.uploadType ?? meta.uploadType ?? null,
      relationship: isParent ? null : relationshipData || { type: "unknown", description: "Relationship type not specified." },
      context: normalizePaperContext(actual.context),
      isParent,
      index,
    }
  }

  const processData = (rawInput) => {
    try {
      const paperKb = rawInput?.paperKnowledgeBase ?? null
      const tree = rawInput?.tree || rawInput
      const relationships = rawInput?.relationships || {};
      const parentSource =
        tree && typeof tree === 'object'
          ? Object.fromEntries(
              Object.entries(tree).filter(([k]) => k !== 'paperKnowledgeBase')
            )
          : tree
      const parentNode = processNode(parentSource, true)
      const children = Array.isArray(tree.children) ? tree.children : []
      const childNodes = children.map((c, i) => {
        const nodeWithRelationship = { ...c };
        if (relationships[c.id]) {
          nodeWithRelationship.relationship = relationships[c.id];
        }
        return processNode(nodeWithRelationship, false, i)
      }).filter(Boolean)
      const computedInsights = buildRootPaperInsights(childNodes, {
        title: parentNode.title,
        abstract: parentNode.abstract,
        paperKnowledgeBase: paperKb,
      })
      /** Prefer fresh KB-based snapshot; otherwise keep cached Paper snapshot from localStorage. */
      const citationInsights = hasValidPaperKnowledgeBase({
        paperKnowledgeBase: paperKb,
      })
        ? computedInsights
        : rawInput._rootCitationInsightsFromCache || computedInsights
      const parentEnriched =
        citationInsights != null
          ? { ...parentNode, citationInsights }
          : parentNode
      const uniqueNodes = [parentEnriched, ...childNodes.filter((n) => n.id !== parentEnriched.id)]
      const links = childNodes.map((child) => ({
        source: parentEnriched.id,
        target: child.id,
        type: child.relationship?.type,
        description: child.relationship?.description,
      }))
      
      
      const processedData = {
        id: parentEnriched.id,
        title: parentEnriched.title,
        year: parentEnriched.year,
        abstract: parentEnriched.abstract,
        authors: parentEnriched.authors,
        citations: parentEnriched.citations,
        url: parentEnriched.url,
        nodes: uniqueNodes,
        links,
        children: childNodes,
      }
      
      setData(processedData)
      setSelectedPaper(parentEnriched)
      saveTreeToCache(rawInput, citationInsights)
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
      if (!forceRefresh) {
        const cached = loadTreeFromCache()
        if (cached) {
          const cacheStaleForKb =
            Boolean(resolvedKbFetchId) &&
            !hasValidPaperKnowledgeBase(cached)
          if (!cacheStaleForKb) {
            setRawTreeData(cached)
            processData(cached)
            setLoading(false)
            return
          }
        }
      }
      /** Tree-only ids (`pdf_…`) are not valid for semantic GET — use cache, props, or reprocess local tree. */
      if (!semanticQueryId) {
        if (forceRefresh && rawTreeData) {
          processData(rawTreeData)
          setLoading(false)
          return
        }
        const cached = loadTreeFromCache()
        if (cached) {
          setRawTreeData(cached)
          processData(cached)
          setLoading(false)
          return
        }
        if (citationData) {
          setRawTreeData(citationData)
          processData(citationData)
          setLoading(false)
          return
        }
        setError(
          "This view needs a citation job id (UUID) or arXiv id to load from the server. Open the tree from a completed job, or use cached data."
        )
        setLoading(false)
        return
      }
      const url = forceRefresh
        ? `/api/citations/semantic?id=${encodeURIComponent(semanticQueryId)}&refresh=true`
        : `/api/citations/semantic?id=${encodeURIComponent(semanticQueryId)}`
      const res = await fetch(url)
      const errText = !res.ok ? await res.text() : ""
      if (!res.ok) {
        /** Job row missing (deleted), wrong env, or RLS — still show tree if we have it locally. */
        const isNotFoundish =
          res.status === 404 ||
          res.status === 403 ||
          /job not found|not found|no citation tree/i.test(errText || "")
        if (isNotFoundish) {
          const cachedOnce = loadTreeFromCache()
          if (rawTreeData) {
            processData(rawTreeData)
            setLoading(false)
            setError(null)
            console.warn(
              "[CitationGraph] Semantic GET failed (",
              res.status,
              "), using in-memory tree."
            )
            return
          }
          if (cachedOnce) {
            setRawTreeData(cachedOnce)
            processData(cachedOnce)
            setLoading(false)
            setError(null)
            console.warn("[CitationGraph] Semantic GET failed, using localStorage cache.")
            return
          }
          if (citationData) {
            setRawTreeData(citationData)
            processData(citationData)
            setLoading(false)
            setError(null)
            console.warn("[CitationGraph] Semantic GET failed, using citationData prop.")
            return
          }
          /** Job UUID stale but arXiv may still work (rebuilds tree from SS — different from upload job). */
          const arxivFallback =
            extractArxivFromTreePayload(citationData) ||
            extractArxivFromTreePayload(rawTreeData) ||
            extractArxivFromTreePayload(cachedOnce)
          if (arxivFallback && arxivFallback !== semanticQueryId) {
            const urlArxiv = forceRefresh
              ? `/api/citations/semantic?id=${encodeURIComponent(arxivFallback)}&refresh=true`
              : `/api/citations/semantic?id=${encodeURIComponent(arxivFallback)}`
            const resArxiv = await fetch(urlArxiv)
            if (resArxiv.ok) {
              const rawArxiv = await resArxiv.json()
              if (rawArxiv.tree || rawArxiv.title || rawArxiv.id) {
                setRawTreeData(rawArxiv)
                processData(rawArxiv)
                setLoading(false)
                setError(null)
                console.warn(
                  "[CitationGraph] Job id not in DB; loaded citation tree by arXiv:",
                  arxivFallback
                )
                return
              }
            }
          }
        }
        throw new Error(errText || `HTTP ${res.status}`)
      }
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

  // Always refetch from API (skip local cache) so citation-tree children, refs, and
  // callouts stay in sync with the server job / extractor output — not a stale snapshot.
  const handleRefresh = async () => {
    await fetchData(true)
    setRefreshKey((prev) => prev + 1)
    setTimeout(() => drawDotPattern(), 100)
  }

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
      authors: reference.authorsList?.length ? reference.authorsList : reference.authors,
      context: normalizePaperContext(reference.context),
      callouts: reference.callouts?.map(callout => {
        console.log("🔍 Processing callout:", callout)
        console.log("🔍 Callout rawText:", callout.rawText)
        console.log("🔍 Callout context:", callout.context)
        
        return {
          ...callout,
          context: normalizePaperContext({
            text:
              callout.rawText ||
              (typeof callout.context === 'string' ? callout.context : callout.context?.text) ||
              callout.text ||
              callout.description,
            callout: callout.text || callout.citationMarker || '',
            confidence: callout.contextConfidence || callout.confidence || 0,
            type: callout.contextType || 'extracted',
            position: callout.position || null,
            rawText: callout.rawText || null
          })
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
      abstract: callout.abstract || parentReference.abstract,
      url: callout.url || parentReference.url,
      doi: callout.doi || parentReference.doi,
      relationship: callout.relationship || parentReference.relationship,
      callouts: [callout], // Show this specific callout
      isCallout: true,
      parentReference: parentReference,
      context: normalizePaperContext({
        text: callout.rawText || callout.context?.text || callout.text || callout.description,
        callout: callout.text || callout.citationMarker || '',
        confidence: callout.contextConfidence || callout.confidence || 0,
        type: callout.contextType || 'extracted',
        position: callout.position || null,
        rawText: callout.rawText || null
      })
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
          authorsList: Array.isArray(child.authors) ? child.authors : (child.authors ? [child.authors] : []),
          year: child.year || '',
          abstract: child.abstract,
          url: child.url,
          doi: child.doi,
          rawText: child.rawText,
          relationship: child.relationship,
          context: child.context,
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
          authorsList: ref.authorsList,
          year: ref.year,
          abstract: ref.abstract,
          url: ref.url,
          doi: ref.doi,
          rawText: ref.rawText,
          relationship: ref.relationship,
          context: ref.context,
          references: [],
          totalCallouts: 0,
          callouts: []
        }
      } else {
        const prevLen = groups[normalizedTitle].context?.text?.length || 0
        const nextLen = ref.context?.text?.length || 0
        if (nextLen > prevLen) {
          groups[normalizedTitle].context = ref.context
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
    
    // Load saved papers if not already loaded
    if (!hasLoadedSavedPapers) {
      await loadSavedPapersIfNeeded();
    }
    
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
        root_paper_id: data.id,
        job_id: jobId || data?.jobId // Include the jobId for PDF storage URL access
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
  }, [data, rawTreeData, savedPapers, savingPaper, hasLoadedSavedPapers, loadSavedPapersIfNeeded, jobId]);

  // Handle PDF viewer toggle
  const handlePDFViewerToggle = useCallback(async () => {
    await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'PDF viewer toggle clicked', {
      showPDFViewer: showPDFViewer,
      pdfStorageUrl: pdfStorageUrl,
      pdfStorageUrlExists: !!pdfStorageUrl
    });
    
    const newState = !showPDFViewer;
    setShowPDFViewer(newState);
    
    await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'PDF viewer state changed', {
      previousState: showPDFViewer,
      newState: newState,
      pdfStorageUrl: pdfStorageUrl,
      willShowPDF: newState && !!pdfStorageUrl
    });
    
    if (newState && pdfStorageUrl) {
      await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'PDF viewer activated - iframe should load PDF', {
        pdfUrl: pdfStorageUrl
      }, 'success');
    } else if (newState && !pdfStorageUrl) {
      await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'PDF viewer activated but no PDF URL available', null, 'warn');
    } else {
      await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'PDF viewer deactivated - returning to citation graph');
    }
  }, [showPDFViewer, pdfStorageUrl, logToTerminal]);

  // Test function to set a PDF URL for testing
  const setTestPDFUrl = useCallback(async () => {
    // Check if pdfStorageUrl is empty or not
    if (!pdfStorageUrl || pdfStorageUrl.trim() === '') {
      console.log('❌ [PDF VIEWER] PDF storage URL is empty, cannot set test URL');
      setPdfStorageUrl(null);
      
      // Log to server terminal
      try {
        await fetch('/api/debug/pdf-viewer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'PDF_URL_EMPTY',
            pdfStorageUrl: null,
            message: 'PDF storage URL is empty - cannot set test URL'
          })
        });
      } catch (error) {
        console.error('Failed to log debug info:', error);
      }
      return;
    }
    
    // PDF storage URL is not empty, use it
    setPdfStorageUrl(pdfStorageUrl);
    console.log('🧪 [PDF VIEWER] PDF URL set for testing:', pdfStorageUrl);
    console.log('✅ [PDF VIEWER] PDF viewer toggle should now be visible!');
    
    // Log to server terminal
    try {
      await fetch('/api/debug/pdf-viewer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'PDF_URL_SET',
          pdfStorageUrl: pdfStorageUrl,
          message: 'PDF URL set - PDF viewer toggle should be visible',
          isActualUrl: true
        })
      });
    } catch (error) {
      console.error('Failed to log debug info:', error);
    }
  }, [pdfStorageUrl]);

  // Function to manually check PDF storage URL for a specific jobId
  const checkPDFStorageUrl = useCallback(async (jobId) => {
    if (!jobId) {
      console.log('❌ [PDF VIEWER] No jobId provided for manual check');
      return;
    }
    
    try {
      console.log('🔍 [PDF VIEWER] Manually checking PDF storage URL for jobId:', jobId);
      
      // Log to server terminal
      try {
        await fetch('/api/debug/pdf-viewer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'MANUAL_PDF_CHECK_START',
            jobId: jobId,
            message: 'Starting manual PDF storage URL check'
          })
        });
      } catch (logError) {
        console.error('Failed to log debug info:', logError);
      }
      
      const response = await fetch(`/api/citation-jobs/status/${jobId}`);
      if (response.ok) {
        const result = await response.json();
        console.log('🔍 [PDF VIEWER] Manual check response:', {
          jobId: result.jobId,
          jobType: result.jobType,
          status: result.status,
          hasPdfStorageUrl: !!result.pdfStorageUrl,
          pdfStorageUrl: result.pdfStorageUrl
        });
        
        // Only process PDF storage URLs for citation_tree jobs
        if (result.jobType !== 'citation_tree') {
          console.log('❌ [PDF VIEWER] Manual check skipped - not a citation_tree job:', result.jobType);
          return;
        }
        
        if (result.pdfStorageUrl && result.pdfStorageUrl !== null && result.pdfStorageUrl !== '') {
          setPdfStorageUrl(result.pdfStorageUrl);
          console.log('🎯 [PDF VIEWER] PDF STORAGE URL FOUND - Job UUID:', jobId, '| URL:', result.pdfStorageUrl);
          console.log('✅ [PDF VIEWER] PDF viewer toggle should now be visible!');
          
          // Log success to server terminal
          try {
            await fetch('/api/debug/pdf-viewer', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'PDF_STORAGE_URL_FOUND',
                jobId: jobId,
                pdfStorageUrl: result.pdfStorageUrl,
                message: 'PDF storage URL found - PDF viewer toggle should be visible'
              })
            });
          } catch (logError) {
            console.error('Failed to log debug info:', logError);
          }
        } else {
          console.log('❌ [PDF VIEWER] NO PDF STORAGE URL FOUND - Job UUID:', jobId);
          console.log('❌ [PDF VIEWER] PDF viewer toggle will NOT be visible');
          setPdfStorageUrl(null);
          
          // Log failure to server terminal
          try {
            await fetch('/api/debug/pdf-viewer', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'PDF_STORAGE_URL_NOT_FOUND',
                jobId: jobId,
                message: 'No PDF storage URL found - PDF viewer toggle will NOT be visible'
              })
            });
          } catch (logError) {
            console.error('Failed to log debug info:', logError);
          }
        }
      } else {
        console.error('❌ [PDF VIEWER] Manual check failed:', response.status, response.statusText);
      }
    } catch (error) {
      console.error('❌ [PDF VIEWER] Error checking PDF storage URL:', error);
    }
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
          
          {/* Debug info for PDF storage URL */}
          {process.env.NODE_ENV === 'development' && (
            <div className="mt-2 bg-[#2a2a2a] rounded-lg px-4 py-2 text-white text-xs shadow-lg">
              <div>PDF Storage URL: {pdfStorageUrl ? '✅ Found' : '❌ Not found'}</div>
              <div>Job ID: {data?.jobId || citationId || 'None'}</div>
              {pdfStorageUrl && <div className="text-green-400">URL: {pdfStorageUrl.substring(0, 50)}...</div>}
              <div className="mt-2 flex gap-2">
                <button 
                  onClick={setTestPDFUrl}
                  className="px-2 py-1 bg-blue-500 text-white rounded text-xs hover:bg-blue-600"
                >
                  Test PDF URL
                </button>
                <button 
                  onClick={() => checkPDFStorageUrl(data?.jobId || citationId)}
                  className="px-2 py-1 bg-green-500 text-white rounded text-xs hover:bg-green-600"
                >
                  Check Job PDF
                </button>
              </div>
            </div>
          )}
          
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
          {/* PDF Viewer Toggle Button - Temporarily hidden while feature is in development */}
          {/* {pdfStorageUrl && (
            <div className="bg-[#2a2a2a] rounded-lg flex items-center shadow-lg">
              <button 
                onClick={handlePDFViewerToggle}
                className={`p-2 text-white hover:bg-[#404040] rounded-lg transition-colors relative ${
                  showPDFViewer ? 'bg-[#7AB627] hover:bg-[#6BA622]' : ''
                }`}
                title="Toggle PDF Viewer"
              >
                <BookOpen className="h-5 w-5" />
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full border-2 border-[#2a2a2a]"></div>
              </button>
            </div>
          )} */}
          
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
          {showPDFViewer && pdfStorageUrl ? (
            // PDF Viewer Mode
            (() => {
              // Log PDF viewer rendering to server terminal
              logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Rendering PDF viewer iframe', {
                showPDFViewer: showPDFViewer,
                pdfStorageUrl: pdfStorageUrl,
                pdfStorageUrlLength: pdfStorageUrl?.length || 0
              });
              
              return (
                <PdfViewerWrapper
                  pdfUrl={pdfStorageUrl}
                  className="w-full h-full"
                  useCustomViewer={true} // Set to false to use original iframe
                  enableAnnotations={false} // Set to true to enable annotation features
                  showControls={true}
                  showSidebar={true}
                  initialZoom={100}
                  onLoad={async (pdfDoc) => {
                    await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Enhanced PDF viewer loaded successfully', {
                      pdfUrl: pdfStorageUrl,
                      totalPages: pdfDoc.numPages,
                      viewerType: 'enhanced',
                      features: ['continuous-scroll', 'hidpi', 'smooth-rendering', 'keyboard-shortcuts']
                    }, 'success');
                  }}
                  onError={async (error) => {
                    await logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Enhanced PDF viewer failed to load', {
                      error: error.toString(),
                      pdfUrl: pdfStorageUrl
                    }, 'error');
                  }}
                />
              );
            })()
          ) : (
            // Citation Graph Mode (default)
            (() => {
              // Log citation graph rendering to server terminal
              logToTerminal('STEP 9 - TOGGLE DISPLAY', 'Rendering citation graph mode', {
                showPDFViewer: showPDFViewer,
                pdfStorageUrl: pdfStorageUrl,
                loading: loading,
                error: error,
                hasData: !!data
              });
              
              return (
                <>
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
                </>
              );
            })()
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
            {/* PDF Viewer Toggle - Temporarily hidden while feature is in development */}
            {/* {pdfStorageUrl && (
              <DockIcon 
                onClick={handlePDFViewerToggle}
                className={showPDFViewer ? 'bg-[#7AB627]/20' : ''}
                title="PDF Viewer"
              >
                <BookOpen className="w-5 h-5 text-white/80" />
              </DockIcon>
            )} */}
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

