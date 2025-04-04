import { useState, useEffect } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { ZoomIn, ZoomOut, Maximize2, Minimize2, RefreshCw } from 'lucide-react'
import CitationGraphView from '@/components/citationGraph/citationGraphView'

export default function CitationTreePopup({ open, onOpenChange, citationData, citationId }) {
  const [zoomLevel, setZoomLevel] = useState(100)
  const [isFullScreen, setIsFullScreen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0) // Used to force complete remount/refresh
  
  // Debug the data being passed to the popup
  useEffect(() => {
    if (open) {
      console.log("CitationTreePopup opened with:", {
        citationId,
        citationDataPresent: !!citationData,
        citationDataType: citationData ? typeof citationData : 'none',
        refreshKey
      });
      
      if (citationData) {
        console.log("Citation data summary:", {
          id: citationData.id || citationData.paperId,
          title: citationData.title,
          hasChildren: !!citationData.children,
          childrenCount: citationData.children?.length || 0
        });
      }
    }
  }, [open, citationId, citationData, refreshKey]);

  // Force a refresh of the data and view when opened
  useEffect(() => {
    if (open) {
      setRefreshKey(prev => prev + 1); // Increment to force remount of CitationGraphView
    }
  }, [open]);

  const handleZoomIn = () => {
    setZoomLevel(prev => Math.min(prev + 10, 200));
  }

  const handleZoomOut = () => {
    setZoomLevel(prev => Math.max(prev - 10, 50));
  }

  const toggleFullScreen = () => {
    setIsFullScreen(prev => !prev);
  }
  
  const handleRefresh = () => {
    // Force reload of citation data by incrementing the key
    setRefreshKey(prev => prev + 1);
  }
  
  // Reset zoom when popup opens
  useEffect(() => {
    if (open) {
      setZoomLevel(100);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`p-0 overflow-hidden ${isFullScreen ? 'max-w-screen max-h-screen w-screen h-screen' : 'sm:max-w-[90vw] max-h-[90vh]'}`}>
        <div className="flex flex-col h-full bg-black text-white">
          {/* Header with controls */}
          <div className="flex justify-between items-center p-2 border-b border-gray-800">
            <DialogTitle className="text-lg max-w-[60%] truncate">
              {citationData?.title || (citationId ? `Citation Graph: ${citationId}` : 'Loading...')}
            </DialogTitle>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={handleRefresh} title="Refresh citation data">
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
          
          {/* Graph container */}
          <div className="flex-1 relative min-h-[400px]">
            {!citationData && !citationId ? (
              <div className="absolute inset-0 flex items-center justify-center text-gray-400">
                No citation data available to display
              </div>
            ) : (
              <CitationGraphView 
                key={`graph-view-${refreshKey}`} // Force remount when refreshKey changes
                citationData={citationData} 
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
