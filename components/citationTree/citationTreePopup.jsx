import { useState, useEffect } from 'react'
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { ZoomIn, ZoomOut, Maximize2, Minimize2, RefreshCw } from 'lucide-react'
import CitationGraphView from '@/components/citationGraph/citationGraphView'

export default function CitationTreePopup({ open, onOpenChange, citationData, citationId }) {
  const [zoomLevel, setZoomLevel] = useState(100)
  const [isFullScreen, setIsFullScreen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [fetchedTree, setFetchedTree] = useState(null)

  // 🌐 Try fetching tree if only citationId is available
  useEffect(() => {
    const fetchTree = async () => {
      try {
        console.log("🧠 Auto-fetching citation tree for:", citationId)

        const res = await fetch(`/api/citations/tree?id=${citationId}`)
        const data = await res.json()

        if (res.ok && data?.tree) {
          setFetchedTree(data.tree)
          console.log("✅ Loaded fallback tree inside popup:", data.tree.title)
        } else {
          console.warn("❌ Failed to load citation tree:", data.error)
        }
      } catch (err) {
        console.error("💥 Citation tree fetch error:", err)
      }
    }

    if (open && citationId && !citationData) {
      fetchTree()
    }
  }, [open, citationId, citationData])

  // 🔁 Reset on open
  useEffect(() => {
    if (open) {
      setZoomLevel(100)
      setRefreshKey(prev => prev + 1)
      setFetchedTree(null)
    }
  }, [open])

  const handleZoomIn = () => setZoomLevel(z => Math.min(z + 10, 200))
  const handleZoomOut = () => setZoomLevel(z => Math.max(z - 10, 50))
  const toggleFullScreen = () => setIsFullScreen(f => !f)
  const handleRefresh = () => setRefreshKey(k => k + 1)

  const dataToShow = citationData || fetchedTree

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`p-0 overflow-hidden ${isFullScreen ? 'max-w-screen max-h-screen w-screen h-screen' : 'sm:max-w-[90vw] max-h-[90vh]'}`}>
        <div className="flex flex-col h-full bg-black text-white">
          {/* Header */}
          <div className="flex justify-between items-center p-2 border-b border-gray-800">
            <DialogTitle className="text-lg max-w-[60%] truncate">
              {dataToShow?.title || `Citation Tree: ${citationId}`}
            </DialogTitle>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={handleRefresh}>
                <RefreshCw className="h-5 w-5" />
              </Button>
              <Button variant="ghost" size="icon" onClick={handleZoomOut}>
                <ZoomOut className="h-5 w-5" />
              </Button>
              <span className="text-sm">{zoomLevel}%</span>
              <Button variant="ghost" size="icon" onClick={handleZoomIn}>
                <ZoomIn className="h-5 w-5" />
              </Button>
              <Button variant="ghost" size="icon" onClick={toggleFullScreen} className="mr-6">
                {isFullScreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
              </Button>
            </div>
          </div>

          {/* Graph */}
          <div className="flex-1 relative min-h-[400px]">
            {!dataToShow ? (
              <div className="absolute inset-0 flex items-center justify-center text-gray-400">
                Loading citation tree...
              </div>
            ) : (
              <CitationGraphView
                key={`graph-view-${refreshKey}`}
                citationData={dataToShow}
                citationId={citationId}
                zoomLevel={zoomLevel}
              />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
