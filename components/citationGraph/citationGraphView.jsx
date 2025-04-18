import { useState, useEffect, useRef } from 'react'
import { CircularProgress } from '@/components/ui/circular-progress'
import { Button } from '@/components/ui/button'
import { RefreshCw } from 'lucide-react'
import CitationForceGraph from './citationForceGraph'
import PaperDetails from '../paperDetails/paperDetails'

export default function CitationGraphView({ citationId, citationData, zoomLevel = 100 }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [graphWidth, setGraphWidth] = useState(800)
  const [graphHeight, setGraphHeight] = useState(600)
  const [refreshKey, setRefreshKey] = useState(0)
  const containerRef = useRef(null)

  useEffect(() => {
    if (containerRef.current) {
      const resizeObserver = new ResizeObserver(entries => {
        for (let entry of entries) {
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
    setRefreshKey(prev => prev + 1)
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

  const processNode = (node, isParent = false, index = 0) => {
    console.log("🔍 Raw node:", node)
    console.log("🔍 node.title:", node.title)
    console.log("🔍 node.metadata?.title:", node.metadata?.title)

    if (!node || typeof node !== "object") return null

    const meta = node.metadata || {};
    const actual = { ...meta, ...node }; // node last = takes priority

    const id = actual.id || `node-${String(index).padStart(2, "0")}`;
    const title = actual.title || id || "Untitled Paper";

    if (!actual.title) {
      console.warn("⚠️ Missing title for node:", actual);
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
      index
    }
  }

  const processData = (rawInput) => {
    try {
      const tree = rawInput?.tree || rawInput
      console.log("📦 Raw tree data received:", tree)

      const parentNode = processNode(tree, true)
      const children = Array.isArray(tree.children) ? tree.children : []

      console.log(`🧵 Found ${children.length} child nodes in tree`)
      const childNodes = children.map((c, i) => processNode(c, false, i)).filter(Boolean)

      const uniqueNodes = [parentNode, ...childNodes.filter(n => n.id !== parentNode.id)]

      const links = childNodes.map(child => ({
        source: parentNode.id,
        target: child.id,
        relationship: child.relationship,
        type: child.relationship?.type || "background"
      }))

      console.log("✅ Nodes prepared for graph:", uniqueNodes)
      console.log("🔗 Links prepared:", links)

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
        children: childNodes
      })

      setSelectedPaper(parentNode)
      setLoading(false)
    } catch (err) {
      console.error("❌ Error processing citation data:", err)
      setError(`Error processing citation data: ${err.message}`)
      setLoading(false)
    }
  }

  const fetchData = async () => {
    if (!citationId) return
    setLoading(true)
    setError(null)
    try {
      console.log("🌐 Fetching citation tree for:", citationId)
      const res = await fetch(`/api/citations/semantic?id=${citationId}`)
      if (!res.ok) throw new Error(await res.text())
      const raw = await res.json()
      console.log("📬 API response:", raw)
      if (!raw.tree || (!raw.tree.title && !raw.tree.id)) throw new Error("Invalid response from API")
      processData(raw.tree)
    } catch (err) {
      setError(`Failed to load citation data: ${err.message}`)
      setLoading(false)
    }
  }

  const handleNodeSelect = (node) => {
    console.log("🧠 Node selected:", node)
    const nodeData = data?.nodes?.find(n => n.id === node.id)
    setSelectedPaper({
      ...nodeData,
      x: node.x,
      y: node.y,
      vx: node.vx,
      vy: node.vy,
      index: node.index,
      relationship: nodeData?.relationship || node.relationship || null,
      metadata: nodeData?.metadata || {}
    })
  }

  return (
    <div className="flex flex-col h-full w-full" ref={containerRef}>
      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <CircularProgress className="w-8 h-8" />
          <span className="ml-2 text-gray-400">Loading citation data...</span>
        </div>
      ) : error ? (
        <div className="flex flex-1 items-center justify-center flex-col">
          <div className="text-red-500 mb-4">{error}</div>
          <Button onClick={() => setRefreshKey(prev => prev + 1)} variant="outline" size="sm">
            <RefreshCw className="mr-2 h-4 w-4" /> Retry
          </Button>
        </div>
      ) : data ? (
        <div className="flex flex-1 flex-col lg:flex-row w-full h-full">
          <div className="flex-1 border-r border-gray-800 relative">
            <CitationForceGraph
              key={`citation-graph-${citationId}-${refreshKey}`}
              data={data}
              width={graphWidth}
              height={graphHeight}
              onSelectNode={handleNodeSelect}
              zoomLevel={zoomLevel}
            />
          </div>
          {selectedPaper && (
            <div className="w-full lg:w-1/3 xl:w-1/4 overflow-y-auto border-t lg:border-t-0 border-gray-800 bg-black">
              <div className="p-4">
                <PaperDetails paper={selectedPaper} />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-gray-400">
          No citation data available
        </div>
      )}
    </div>
  )
}
