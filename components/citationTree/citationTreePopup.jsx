"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import CitationGraphView from "@/components/citationGraph/citationGraphView"

export default function CitationTreePopup({ open, onOpenChange, citationData, citationId }) {
  const [zoomLevel, setZoomLevel] = useState(100)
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
      setRefreshKey((prev) => prev + 1)
      setFetchedTree(null)
    }
  }, [open])

  const dataToShow = citationData || fetchedTree

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[90vw] max-h-[90vh] p-0 gap-0">
        <DialogTitle className="sr-only">
          Citation Tree View
        </DialogTitle>
        
        <div className="flex flex-col h-full bg-[#1e1e1e] text-white">
          {/* Graph */}
          <div className="flex-1 relative min-h-[80vh]">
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
