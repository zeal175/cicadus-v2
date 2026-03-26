"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import CitationGraphView from "@/components/citationGraph/citationGraphView"
import { normalizePaperId } from "@/lib/paper_search/paperMetadataCache"

export default function CitationTreePopup({ open, onOpenChange, citationData, citationId, jobId }) {
  const [zoomLevel, setZoomLevel] = useState(100)
  const [refreshKey, setRefreshKey] = useState(0)
  const [fetchedTree, setFetchedTree] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  // Fetch tree if only citationId is available
  useEffect(() => {
    const fetchTree = async () => {
      if (!citationId) return;
      
      try {
        setLoading(true);
        setError(null);
        console.log("🌳 Fetching citation tree for:", citationId);

        // Clean and validate the ID
        let cleanId;
        try {
          cleanId = normalizePaperId(citationId);
        } catch (error) {
          throw new Error("Invalid arXiv ID format");
        }

        // Fetch the tree from semantic API (which includes PDF content from job results)
        const res = await fetch(`/api/citations/semantic?id=${encodeURIComponent(cleanId)}`, {
          headers: {
            'Accept': 'application/json',
            'Cache-Control': 'no-cache'
          }
        });

        if (!res.ok) {
          const errorData = await res.json();
          throw new Error(errorData.error || "Failed to load citation tree");
        }

        const data = await res.json();
        
        // Semantic API returns the tree directly, not wrapped in a 'tree' property
        const tree = data.tree || data;
        
        if (!tree || !tree.id || !tree.title) {
          throw new Error("Invalid tree data received");
        }

        console.log("✅ Citation tree loaded:", tree.title);
        console.log("🔍 Tree PDF content check:", {
          hasPdfContent: !!tree.pdfContent,
          pdfContentLength: tree.pdfContent?.length || 0,
          filename: tree.filename
        });
        setFetchedTree(tree);
        setError(null);

      } catch (err) {
        console.error("❌ Citation tree fetch error:", err);
        setError(err.message);
        setFetchedTree(null);
      } finally {
        setLoading(false);
      }
    };

    if (open && citationId && !citationData) {
      fetchTree();
    }
  }, [open, citationId, citationData]);

  // Reset state when popup opens
  useEffect(() => {
    if (open) {
      setZoomLevel(100);
      setRefreshKey(prev => prev + 1);
      setError(null);
      if (!citationData) {
        setFetchedTree(null);
      }
    }
  }, [open, citationData]);

  // Use citation data from props or fetched data
  const dataToShow = citationData || fetchedTree;

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} className="fixed inset-0 z-50">
      <DialogContent
        className="max-w-screen-lg w-full h-screen p-0 gap-0 bg-[#121212] text-white border border-gray-800 flex flex-col"
        style={{ 
          maxWidth: '100vw', 
          maxHeight: '100vh',
          width: '100vw',
          height: '100vh'
        }}
      >
        <DialogTitle className="sr-only">
          Citation Tree View
        </DialogTitle>
        <div className="flex-1 w-full h-full relative">
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-lime-500" />
            </div>
          ) : error ? (
            <div className="flex items-center justify-center h-full text-red-500 p-4">
              {error}
            </div>
          ) : dataToShow ? (
            <CitationGraphView
              citationId={citationId}
              citationData={dataToShow}
              jobId={jobId}
              refreshKey={refreshKey}
              zoomLevel={zoomLevel}
              onZoomChange={setZoomLevel}
              className="w-full h-full"
              onClose={() => onOpenChange(false)}
            />
          ) : (
            <div className="flex items-center justify-center h-full text-gray-500">
              No citation data available
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
