import { useState, useEffect, useRef } from 'react'
import { CircularProgress } from '@/components/ui/circular-progress'
import { Button } from '@/components/ui/button'
import { ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react'
import CitationForceGraph from './citationForceGraph'
import PaperDetails from '../paperDetails/paperDetails'

export default function CitationGraphView({ citationId, citationData, zoomLevel = 100 }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [parentPapers, setParentPapers] = useState([])
  const [currentParentIndex, setCurrentParentIndex] = useState(0)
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
    if (!citationId) return;
    console.log("CitationGraphView: Props changed, resetting state");
    setData(null);
    setError(null);
    setParentPapers([]);
    setCurrentParentIndex(0);
    setRefreshKey(prev => prev + 1);
  }, [citationId]);

  useEffect(() => {
    if (citationData) {
      console.log("Received citation data directly:", citationData)
      if (!citationData.children || !Array.isArray(citationData.children)) {
        citationData.children = []
      }
      processData({ ...citationData })
    }
  }, [citationData, refreshKey])

  useEffect(() => {
    if (!citationId || citationData) return
    console.log("Fetching citation data for ID:", citationId)
    fetchData()
  }, [citationId, refreshKey])

  const processData = (rawData) => {
    console.log('Processing raw citation data:', rawData)
    try {
      if (!rawData || !rawData.id) {
        console.error('Cannot process citation data - invalid data')
        setError('Invalid citation data received')
        return
      }

      const processedData = {
        id: rawData.id,
        title: rawData.title || 'Unknown Paper',
        authors: rawData.authors || [],
        year: rawData.year || "",
        abstract: rawData.abstract || "No abstract available",
        citations: rawData.citations || 0,
        url: rawData.url || "#",
        children: (rawData.children || []).map(child => ({
          id: child.id || `child-${Math.random().toString(36).substr(2, 9)}`,
          title: child.title || child.id || "Unknown Title",
          authors: child.authors || [],
          year: child.year || "",
          abstract: child.abstract || "No abstract available",
          citations: child.citations || 0,
          url: child.url || "#",
        }))
      }

      setData(processedData)
      setSelectedPaper(processedData)
      setParentPapers([processedData])
      setCurrentParentIndex(0)
      setLoading(false)
    } catch (err) {
      console.error("Error processing citation data:", err)
      setError(`Error processing citation data: ${err.message}`)
      setLoading(false)
    }
  }

  const fetchData = async () => {
    if (!citationId) return
    setLoading(true)
    setError(null)

    try {
      const cacheBuster = new Date().getTime()
      const response = await fetch(`/api/citations/tree?id=${citationId}&depth=1&_=${cacheBuster}`)

      if (!response.ok) {
        const errorText = await response.text()
        throw new Error(`API error: ${response.status} - ${errorText}`)
      }

      const data = await response.json()
      const tree = data.tree

      if (!tree || (!tree.title && !tree.id)) {
        throw new Error("Invalid response from API: missing title and id")
      }

      processData(tree)
    } catch (err) {
      console.error("Error fetching citation data:", err)
      setError(`Failed to load citation data: ${err.message}`)
      setLoading(false)

      const mockData = {
        paperId: citationId,
        title: "Paper not found",
        authors: ["Unknown Author"],
        year: "Unknown",
        abstract: "This paper could not be found. This is mock data for visualization testing.",
        citationCount: 0,
        url: "#",
        references: []
      }

      processData(mockData)
    }
  }

  const handleNavigateToParent = (index) => {
    if (index >= 0 && index < parentPapers.length) {
      setSelectedPaper(parentPapers[index])
      setCurrentParentIndex(index)
    }
  }

  const handleRefresh = () => {
    setRefreshKey(prev => prev + 1)
    if (citationId && !citationData) fetchData()
    else if (citationData) processData({ ...citationData })
  }

  const handleNodeSelect = (node) => {
    const link = data?.children?.find(child => child.id === node.id);
    const enrichedNode = link?.relationship ? { ...node, relationship: link.relationship } : node;
    setSelectedPaper(enrichedNode);
  };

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
          <Button onClick={handleRefresh} variant="outline" size="sm">
            <RefreshCw className="mr-2 h-4 w-4" />
            Retry
          </Button>
        </div>
      ) : data ? (
        <div className="flex flex-1 flex-col lg:flex-row w-full h-full">
          <div className="flex-1 border-r border-gray-800 relative">
            <CitationForceGraph
              key={`citation-graph-${citationData?.id || 'empty'}-${refreshKey}`}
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
                {parentPapers.length > 1 && (
                  <div className="flex items-center mb-4 text-sm">
                    <Button variant="ghost" size="sm" disabled={currentParentIndex === 0} onClick={() => handleNavigateToParent(currentParentIndex - 1)}>
                      <ArrowLeft className="h-4 w-4 mr-1" /> Back
                    </Button>
                    <Button variant="ghost" size="sm" disabled={currentParentIndex === parentPapers.length - 1} onClick={() => handleNavigateToParent(currentParentIndex + 1)}>
                      Forward <ArrowRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                )}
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
