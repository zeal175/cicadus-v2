"use client"

import { useState, useEffect, useRef } from "react"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Button } from "@/components/ui/button"
import { RefreshCw } from "lucide-react"
import CitationForceGraph from "./citationForceGraph"
import PaperDetails from "../paperDetails/paperDetails"

export default function CitationGraphView({ citationId, citationData, zoomLevel = 100, onSelectNode }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [graphWidth, setGraphWidth] = useState(800)
  const [graphHeight, setGraphHeight] = useState(600)
  const [refreshKey, setRefreshKey] = useState(0)
  const containerRef = useRef(null)
  const canvasRef = useRef(null)

  // Draw the infinite grid with + symbols
  useEffect(() => {
    if (canvasRef.current && graphWidth && graphHeight) {
      const canvas = canvasRef.current
      const ctx = canvas.getContext("2d")

      // Set canvas dimensions
      canvas.width = graphWidth
      canvas.height = graphHeight

      // Clear canvas
      ctx.clearRect(0, 0, graphWidth, graphHeight)

      // Set grid properties
      const gridSize = 40
      const plusSize = 4
      ctx.strokeStyle = "rgba(132, 255, 0, 0.15)" // Lime green with low opacity
      ctx.lineWidth = 1

      // Draw the grid of + symbols
      for (let x = gridSize; x < graphWidth; x += gridSize) {
        for (let y = gridSize; y < graphHeight; y += gridSize) {
          // Draw horizontal line of the +
          ctx.beginPath()
          ctx.moveTo(x - plusSize, y)
          ctx.lineTo(x + plusSize, y)
          ctx.stroke()

          // Draw vertical line of the +
          ctx.beginPath()
          ctx.moveTo(x, y - plusSize)
          ctx.lineTo(x, y + plusSize)
          ctx.stroke()
        }
      }
    }
  }, [graphWidth, graphHeight])

  useEffect(() => {
    if (containerRef.current) {
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          setGraphWidth(entry.contentRect.width)
          setGraphHeight(entry.contentRect.height)
        }
      })
      resizeObserver.observe(containerRef.current)
      return () => resizeObserver.disconnect()
    }
  }, [])

  useEffect(() => {
    if (!citationId) return
    console.log("🔁 Citation ID changed:", citationId)
    setData(null)
    setError(null)
    setSelectedPaper(null)
    setRefreshKey((prev) => prev + 1)
  }, [citationId])

  useEffect(() => {
    if (citationData) {
      const treeData = citationData.tree || citationData
      console.log("📥 Processing injected citationData...", treeData)
      processData(treeData)
    }
  }, [citationData, refreshKey])

  useEffect(() => {
    if (!citationId || citationData) return
    fetchData()
  }, [citationId, refreshKey])

  useEffect(() => {
    // Update data when citationData prop changes
    if (citationData?.tree) {  // Check for tree property specifically
      setData(citationData.tree)
    }
  }, [citationData])

  const processNode = (node, isParent = false, index = 0) => {
    console.log("🔍 Raw node:", node)
    console.log("🔍 node.title:", node.title)
    console.log("🔍 node.metadata?.title:", node.metadata?.title)

    if (!node || typeof node !== "object") return null

    const meta = node.metadata || {}
    const actual = { ...meta, ...node } // node last = takes priority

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
      relationship: node.relationship || null,
      isParent,
      index,
    }
  }

  const processData = (rawInput) => {
    try {
      const tree = rawInput?.tree || rawInput;
      console.log("📦 Raw tree data received:", tree);
  
      const parentNode = processNode(tree, true);
      const children = Array.isArray(tree.children) ? tree.children : [];
  
      console.log(`🧵 Found ${children.length} child nodes in tree`);
      const childNodes = children.map((c, i) => processNode(c, false, i)).filter(Boolean);
  
      const uniqueNodes = [parentNode, ...childNodes.filter(n => n.id !== parentNode.id)];
  
      // Arrange nodes in circle + randomize slightly
      const centerX = graphWidth / 2;
      const centerY = graphHeight / 2;
      const radius = Math.min(graphWidth, graphHeight) / 2.5;
  
      uniqueNodes.forEach((node, i) => {
        const angle = (2 * Math.PI * i) / uniqueNodes.length;
        node.x = centerX + radius * Math.cos(angle);
        node.y = centerY + radius * Math.sin(angle);
        node.x += (Math.random() - 0.5) * 20;
        node.y += (Math.random() - 0.5) * 20;
      });
  
      const links = childNodes.map(child => ({
        source: parentNode.id,
        target: child.id,
        relationship: child.relationship,
        type: child.relationship?.type || "background",
      }));
  
      console.log("✅ Nodes prepared for graph:", uniqueNodes);
      console.log("🔗 Links prepared:", links);
  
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
      });
  
      setSelectedPaper(parentNode);
      setLoading(false);
    } catch (err) {
      console.error("❌ Error processing citation data:", err);
      setError(`Error processing citation data: ${err.message}`);
      setLoading(false);
    }
  };
  
  const fetchData = async (forceRefresh = false) => {
    if (!citationId) return
    setLoading(true)
    setError(null)
    try {
      console.log(`🌐 Fetching citation tree for: ${citationId}${forceRefresh ? ' (force refresh)' : ''}`)
      const url = forceRefresh 
        ? `/api/citations/semantic?id=${citationId}&refresh=true` 
        : `/api/citations/semantic?id=${citationId}`
      
      const res = await fetch(url)
      if (!res.ok) throw new Error(await res.text())
      const raw = await res.json()
      console.log("📬 API response:", raw)
      if (!raw.tree && (!raw.title && !raw.id)) throw new Error("Invalid response from API")
      processData(raw.tree || raw)
    } catch (err) {
      setError(`Failed to load citation data: ${err.message}`)
      setLoading(false)
    }
  }

  const handleNodeSelect = (node) => {
    console.log("🧠 Node selected:", node)
    
    if (!node || !node.id) {
      console.error("Invalid node data received in handleNodeSelect:", node)
      return
    }
    
    // Find the node data from either nodes or children arrays
    let nodeData = null
    
    // First try to find in nodes array
    if (data?.nodes && Array.isArray(data.nodes)) {
      nodeData = data.nodes.find((n) => n.id === node.id)
    }
    
    // If not found, try to find in children array
    if (!nodeData && data?.children && Array.isArray(data.children)) {
      nodeData = data.children.find((n) => n.id === node.id)
    }
    
    // If still not found, use the node itself as fallback
    if (!nodeData) {
      console.warn("Node data not found in nodes or children arrays:", node.id)
      nodeData = node
    }
    
    console.log("Found node data:", nodeData)
    
    // Create a complete paper object with all necessary properties
    const paperData = {
      ...nodeData,
      id: node.id,
      title: nodeData.title || node.title || "Unknown Title",
      abstract: nodeData.abstract || node.abstract || "No abstract available",
      authors: nodeData.authors || node.authors || [],
      year: nodeData.year || node.year || "",
      citations: nodeData.citations || node.citations || 0,
      url: nodeData.url || node.url || "#",
      x: node.x,
      y: node.y,
      vx: node.vx,
      vy: node.vy,
      index: node.index,
      // Ensure relationship data is preserved
      relationship: nodeData.relationship || node.relationship || null,
      metadata: nodeData.metadata || node.metadata || {},
    }
    
    console.log("Setting selected paper:", paperData)
    setSelectedPaper(paperData)
    
    // Pass the selected node to the onSelectNode callback
    if (onSelectNode) {
      onSelectNode(paperData)
    }
  }

  const handleNodeClick = (node) => {
    setSelectedPaper(node)
    if (onSelectNode) onSelectNode(node)
  }

  const handleRefresh = async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/citations/tree?id=${citationId}&refresh=true`)
      const newData = await response.json()
      if (newData.tree) {
        setData(newData.tree)
        setRefreshKey(prev => prev + 1)
      } else {
        setError("No citation data available")
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col h-full w-full bg-[#141414]" ref={containerRef}>
      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <CircularProgress className="w-8 h-8 text-[#84ff00]" />
          <span className="ml-2 text-[#84ff00]/70">Loading citation data...</span>
        </div>
      ) : error ? (
        <div className="flex flex-1 items-center justify-center flex-col">
          <div className="text-red-500 mb-4">{error}</div>
          <Button
            onClick={() => {
              setRefreshKey((prev) => prev + 1);
              fetchData(true); // Force refresh from API
            }}
            variant="outline"
            size="sm"
            className="border-[#84ff00] text-[#84ff00] hover:bg-[#84ff00]/10"
          >
            <RefreshCw className="mr-2 h-4 w-4" /> Retry
          </Button>
        </div>
      ) : data ? (
        <div className="flex flex-1 flex-col lg:flex-row w-full h-full">
          <div className="flex-1 border-r border-[#84ff00]/20 relative">
            {/* Canvas grid with + symbols */}
            <canvas ref={canvasRef} className="absolute top-0 left-0 w-full h-full pointer-events-none z-0" />

            {/* Graph visualization */}
            <div className="relative z-10 w-full h-full">
              <CitationForceGraph
                key={`citation-graph-${citationId}-${refreshKey}`}
                data={data}
                width={graphWidth}
                height={graphHeight}
                onNodeClick={handleNodeClick}
                zoomLevel={zoomLevel}
                ref={canvasRef}
              />
            </div>

            {/* Canvas controls */}
            <div className="absolute bottom-4 right-4 flex gap-2 z-20">
              <Button
                variant="outline"
                size="sm"
                className="bg-[#141414]/80 border-[#84ff00]/40 text-[#84ff00] hover:bg-[#84ff00]/10 backdrop-blur-sm"
                onClick={handleRefresh}
                disabled={loading}
                title="Refresh citation data (bypass cache)"
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </div>
          {selectedPaper && (
            <div className="w-full lg:w-1/3 xl:w-1/4 overflow-y-auto border-t lg:border-t-0 border-[#84ff00]/20 bg-[#141414]">
              <div className="p-4">
                <PaperDetails paper={selectedPaper} />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-[#84ff00]/70">No citation data available</div>
      )}
    </div>
  )
}
