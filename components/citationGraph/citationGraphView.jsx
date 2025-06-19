"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Button } from "@/components/ui/button"
import { RefreshCw, Maximize2, Minimize2, ZoomIn, ZoomOut, Home } from "lucide-react"
import CitationForceGraph from "./citationForceGraph"
import PaperDetailsSidebar from "../paperDetails/PaperDetailsSidebar"
import { Dock, DockIcon } from "src/components/magicui/dock"

const GRID_CONFIG = {
  baseSize: 40,  // Base grid size in pixels
  dotSize: 1.5,  // Size of each dot
  opacity: 0.15  // Dot opacity
};

export default function CitationGraphView({ citationId, citationData, zoomLevel = 100, onSelectNode }) {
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

  // Update the drawDotPattern function
  const drawDotPattern = () => {
    if (!canvasRef.current || !containerRef.current) return;

    const container = containerRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;

    // Force a reflow to get accurate dimensions
    container.getBoundingClientRect();

    // Get dimensions from the container element
    const displayWidth = container.clientWidth;
    const displayHeight = container.clientHeight;

    // Set canvas size accounting for DPR
    canvas.width = displayWidth * dpr;
    canvas.height = displayHeight * dpr;
    
    // Update canvas display size
    canvas.style.width = `${displayWidth}px`;
    canvas.style.height = `${displayHeight}px`;

    // Reset transform and clear
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Apply DPR scaling
    ctx.scale(dpr, dpr);

    // Calculate grid parameters
    const gridSize = GRID_CONFIG.baseSize;
    const numDotsX = Math.ceil(displayWidth / gridSize) + 2;
    const numDotsY = Math.ceil(displayHeight / gridSize) + 2;

    // Center the pattern
    const offsetX = (displayWidth % gridSize) / 2;
    const offsetY = (displayHeight % gridSize) / 2;

    // Draw the dots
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

  // Add an initial size setup effect
  useEffect(() => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setGraphWidth(rect.width);
      setGraphHeight(rect.height);
    }
  }, []);

  // Update the resize observer
  useEffect(() => {
    if (!containerRef.current) return;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setGraphWidth(width);
        setGraphHeight(height);
        requestAnimationFrame(() => {
          drawDotPattern();
        });
      }
    });
    
    resizeObserver.observe(containerRef.current);
    return () => resizeObserver.disconnect();
  }, []);

  // Add a separate effect for drawing that includes dependencies
  useEffect(() => {
    const timer = setTimeout(() => {
      drawDotPattern();
    }, 50);
    return () => clearTimeout(timer);
  }, [graphWidth, graphHeight, isFullScreen]);

  useEffect(() => {
    if (!citationId) return
    console.log("🔁 Citation ID changed:", citationId)
    setData(null)
    setRawTreeData(null)
    setError(null)
    setSelectedPaper(null)
    setRefreshKey((prev) => prev + 1)
  }, [citationId])

  useEffect(() => {
    if (citationData) {
      console.log("📥 Processing injected citationData...", citationData)
      setRawTreeData(citationData)
      processData(citationData)
    }
  }, [citationData, refreshKey])

  useEffect(() => {
    if (!citationId || citationData) return
    fetchData()
  }, [citationId, refreshKey])

  useEffect(() => {
    // Update data when citationData prop changes
    if (citationData?.tree) {
      // Check for tree property specifically
      setData(citationData.tree)
    }
  }, [citationData])

  const processNode = (node, isParent = false, index = 0) => {
    if (!node || typeof node !== "object") return null

    const meta = node.metadata || {}
    const actual = { ...meta, ...node } // node last = takes priority

    // Handle potentially nested relationship object
    const relationshipData = actual.relationship?.relationship || actual.relationship;

    const id = actual.id || `node-${String(index).padStart(2, "0")}`
    const title = actual.title || id || "Untitled Paper"

    if (!actual.title) {
      console.warn("⚠️ Missing title for node:", actual)
    }

    return {
      id,
      title,
      authors: actual.authors || [],
      abstract: actual.abstract || "No abstract available",
      citations: actual.citations ?? 0,
      year: actual.year || "",
      url: actual.url || "#",
      // Assign null to parent, and handle default for children
      relationship: isParent ? null : relationshipData || { type: "unknown", description: "Relationship type not specified." },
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
        // Check for external relationship and assign it if it exists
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

      setData({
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
      })

      setSelectedPaper(parentNode)
      setLoading(false)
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

  const handleNodeClick = useCallback((node) => {
    if (!node || !node.id) {
      console.error("Invalid node data received in handleNodeClick:", node)
      return
    }
    const nodeData = data?.nodes.find((n) => n.id === node.id);
    if (nodeData) {
      setSelectedPaper(nodeData);
      if (onSelectNode) onSelectNode(nodeData);
    } else {
      setSelectedPaper(node);
      if (onSelectNode) onSelectNode(node);
    }
  }, [data, onSelectNode])

  const handleRefresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/citations/semantic?id=${citationId}&refresh=true`);
      if (!response.ok) {
        throw new Error(`API Error: ${response.status} ${await response.text()}`);
      }
      const newData = await response.json();

      if (newData) {
        setRawTreeData(newData); // Update cache
        processData(newData); // Process and render new data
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

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      // Enter fullscreen
      if (containerRef.current.requestFullscreen) {
        containerRef.current.requestFullscreen().catch(err => {
          console.error(`Error attempting to enable fullscreen: ${err.message}`)
        })
      }
    } else {
      // Exit fullscreen
      if (document.exitFullscreen) {
        document.exitFullscreen()
      }
    }
  }

  // Monitor fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFullScreenNow = !!document.fullscreenElement;
      setIsFullScreen(isFullScreenNow);
      
      // Wait for the browser to finish transitioning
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
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const handleZoom = (delta) => {
    setZoom(prev => {
      const newZoom = prev + delta;
      return Math.min(Math.max(0.5, newZoom), 2); // Limit zoom between 0.5x and 2x
    });
  };

  const handleReset = () => {
    setZoom(1);
    setPosition({ x: 0, y: 0 });
    drawDotPattern();
  };

  return (
    <div 
      className={`relative ${
        isFullScreen 
          ? 'fixed inset-0 w-screen h-screen z-50' 
          : 'h-full w-full'
      } bg-[#1e1e1e]`}
      ref={containerRef}
    >
      <canvas 
        ref={canvasRef} 
        className="absolute inset-0 w-full h-full"
        style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none', zIndex: 1 }}
      />
      <div className="absolute top-4 left-4 z-20">
        <div className="bg-[#2a2a2a] rounded-lg px-4 py-2 text-white font-medium shadow-lg">
          {data?.title || "Untitled"}
        </div>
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
          <button onClick={toggleFullScreen} className="p-2 text-white hover:bg-[#404040] rounded-r-lg transition-colors">
            {isFullScreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
          </button>
        </div>
      </div>
      <div className="relative w-full h-full z-10">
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
          <DockIcon onClick={toggleFullScreen}>{isFullScreen ? <Minimize2 className="w-5 h-5 text-white/80" /> : <Maximize2 className="w-5 h-5 text-white/80" />}</DockIcon>
        </Dock>
      </div>

      {/* Paper details popover */}
      {selectedPaper && (
        <PaperDetailsSidebar 
          paper={selectedPaper}
          onClose={closeSidebar} 
        />
      )}
    </div>
  )
}
