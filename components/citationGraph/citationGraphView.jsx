"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Button } from "@/components/ui/button"
import { RefreshCw, ZoomIn, ZoomOut, Home, Save, FolderOpen, BookmarkPlus, FileText, ArrowLeft } from "lucide-react"
import CitationForceGraph from "./citationForceGraph"
import PaperDetailsSidebar from "../paperDetails/PaperDetailsSidebar"
import { Dock, DockIcon } from "src/components/magicui/dock"
import { useAuth } from "@/contexts/AuthContext"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import NoteTakingPanel from "../notes/NoteTakingPanel"
import { cn } from "@/lib/utils"



export default function CitationGraphView({ citationId, citationData, savedPaperId = null, zoomLevel = 100, onSelectNode, backButton = null }) {
  const [data, setData] = useState(null)
  const [rawTreeData, setRawTreeData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [graphWidth, setGraphWidth] = useState(800)
  const [graphHeight, setGraphHeight] = useState(600)
  const [refreshKey, setRefreshKey] = useState(0)
  const containerRef = useRef(null)
  const [zoom, setZoom] = useState(1)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  
  // Save/Load functionality state
  const { user } = useAuth()
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)
  const [loadDialogOpen, setLoadDialogOpen] = useState(false)
  const [savedPapers, setSavedPapers] = useState([])
  const [saving, setSaving] = useState(false)
  const [loadingSavedPapers, setLoadingSavedPapers] = useState(false)
  const [saveForm, setSaveForm] = useState({
    name: '',
    description: ''
  })
  
  // Notes functionality state
  const [showNotesPanel, setShowNotesPanel] = useState(false)

  const processNode = useCallback((node, isParent = false, index = 0) => {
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
  }, []);

  const processData = useCallback((rawInput) => {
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

      // Create links for all child nodes, ensuring no orphaned nodes
      const links = uniqueNodes
        .filter(node => node.id !== parentNode.id) // Exclude parent node
        .map((child) => ({
          source: parentNode.id,
          target: child.id,
          type: child.relationship?.type || "unknown",
          description: child.relationship?.description || "No relationship specified",
        }))

      // Debug: Ensure nodes and links are properly synchronized
      console.log("🔗 Node-Link Sync Debug:", {
        totalNodes: uniqueNodes.length,
        totalLinks: links.length,
        expectedLinks: uniqueNodes.length - 1, // All nodes except parent should have links
        nodeIds: uniqueNodes.map(n => n.id),
        linkTargets: links.map(l => l.target)
      })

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
  }, [processNode]);

  const fetchData = useCallback(async (forceRefresh = false) => {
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
  }, [citationId, processData]);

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
      }
    });
    
    resizeObserver.observe(containerRef.current);
    return () => resizeObserver.disconnect();
  }, []);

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
  }, [citationData, refreshKey, processData])

  useEffect(() => {
    if (!citationId || citationData) return
    fetchData()
  }, [citationId, citationData, refreshKey, fetchData])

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

  const handleRefresh = useCallback(async () => {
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
      } else {
        setError("No citation data available after refresh.");
      }
    } catch (err) {
      console.error("Failed to refresh citation data:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [citationId, processData]);

  const closeSidebar = () => {
    setSelectedPaper(null)
  }

  const handleZoom = useCallback((delta) => {
    setZoom(prev => {
      const newZoom = prev + delta;
      return Math.min(Math.max(0.5, newZoom), 2); // Limit zoom between 0.5x and 2x
    });
  }, []);

  const handleReset = useCallback(() => {
    setZoom(1);
    setPosition({ x: 0, y: 0 });
  }, []);

  // Save/Load functionality
  const loadSavedPapers = useCallback(async () => {
    if (!user) return;
    
    setLoadingSavedPapers(true);
    try {
      const response = await fetch('/api/saved-papers');
      if (!response.ok) {
        throw new Error('Failed to fetch saved papers');
      }
      const result = await response.json();
      setSavedPapers(result.papers || []);
    } catch (err) {
      console.error('Error loading saved papers:', err);
      setError('Failed to load saved papers');
    } finally {
      setLoadingSavedPapers(false);
    }
  }, [user]);

  const handleSavePaper = async () => {
    if (!user) {
      setError('Authentication required to save papers');
      return;
    }

    if (!data || !rawTreeData) {
      setError('No citation data to save');
      return;
    }

    if (!saveForm.name.trim()) {
      setError('Please enter a name for the saved paper');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/saved-papers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: saveForm.name.trim(),
          description: saveForm.description.trim() || null,
          citation_tree: rawTreeData,
          root_paper_id: citationId
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to save paper');
      }

      const result = await response.json();
      console.log('✅ Paper saved successfully:', result);
      
      // Close dialog and reset form
      setSaveDialogOpen(false);
      setSaveForm({ name: '', description: '' });
      
      // Refresh saved papers list
      await loadSavedPapers();
      
      // Show success message (could be a toast in a real app)
      setError(null);
    } catch (err) {
      console.error('Error saving paper:', err);
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLoadPaper = async (savedPaper) => {
    try {
      // Load the saved citation tree data
      if (savedPaper.citation_tree) {
        console.log('📥 Loading saved paper:', savedPaper.name);
        setRawTreeData(savedPaper.citation_tree);
        processData(savedPaper.citation_tree);
        setLoadDialogOpen(false);
        
        // Update the refresh key to trigger a re-render
        setRefreshKey((prev) => prev + 1);
      }
    } catch (err) {
      console.error('Error loading saved paper:', err);
      setError('Failed to load saved paper');
    }
  };

  const handleDeleteSavedPaper = async (paperId) => {
    if (!user) return;

    try {
      const response = await fetch(`/api/saved-papers?id=${paperId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Failed to delete paper');
      }

      // Refresh the saved papers list
      await loadSavedPapers();
    } catch (err) {
      console.error('Error deleting saved paper:', err);
      setError('Failed to delete saved paper');
    }
  };

  // Load saved papers when component mounts or user changes
  useEffect(() => {
    if (user) {
      loadSavedPapers();
    }
  }, [user, loadSavedPapers]);

  // Auto-populate save form with current paper title
  useEffect(() => {
    if (data?.title && saveDialogOpen) {
      setSaveForm(prev => ({
        ...prev,
        name: prev.name || `Citation Tree: ${data.title}`,
      }));
    }
  }, [data?.title, saveDialogOpen]);

  return (
    <div 
      className={`relative w-full h-screen bg-[#1e1e1e] ${
        showNotesPanel ? 'pl-96' : ''
      } ${
        selectedPaper ? 'pr-96' : ''
      }`}
      ref={containerRef}
    >
      {/* Back Button - Hidden when notes panel is open */}
      {backButton && backButton.show && !showNotesPanel && (
        <div className="absolute top-4 left-4 z-50">
          <Button
            variant="ghost"
            size="sm"
            onClick={backButton.onClick}
            className="text-white/90 hover:text-white hover:bg-[#2A2A2A]/80 transition-all duration-200 rounded-lg px-4 py-2 border border-transparent"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            {backButton.text}
          </Button>
        </div>
      )}
      
      <div className={cn(
        "absolute top-4 z-20 transition-all duration-300",
        showNotesPanel ? "left-[460px]" : (backButton && backButton.show ? "left-20" : "left-16")
      )}>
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
          <button onClick={handleRefresh} className="p-2 text-white hover:bg-[#404040] rounded-r-lg transition-colors">
            <RefreshCw className="h-5 w-5" />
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
          {user && data && (
            <DockIcon onClick={() => setSaveDialogOpen(true)}><Save className="w-5 h-5 text-white/80" /></DockIcon>
          )}
          {user && (
            <DockIcon onClick={() => {setLoadDialogOpen(true); loadSavedPapers();}}><FolderOpen className="w-5 h-5 text-white/80" /></DockIcon>
          )}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <DockIcon onClick={() => setShowNotesPanel(!showNotesPanel)}>
                  <FileText className="w-5 h-5 text-white/80" />
                </DockIcon>
              </TooltipTrigger>
              <TooltipContent>
                <p>{showNotesPanel ? 'Hide Notes' : 'Show Notes'}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </Dock>
      </div>

      {/* Paper details popover */}
      {selectedPaper && (
        <PaperDetailsSidebar 
          paper={selectedPaper}
          onClose={closeSidebar} 
        />
      )}

      {/* Notes Panel */}
      {showNotesPanel && (
        <div className="fixed left-0 top-0 h-full w-96 bg-[#1a1a1a] border-r border-gray-800 shadow-xl z-40">
          <NoteTakingPanel
            paperId={selectedPaper?.id || data?.id}
            savedPaperId={savedPaperId}
            showAllNotes={true}
            onNoteCreated={(note) => {
              console.log('Note created for paper:', note);
            }}
            className="h-full"
            onClose={() => setShowNotesPanel(false)}
            isResearchNote={true}
          />
        </div>
      )}

      {/* Save Dialog */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="sm:max-w-[425px] bg-[#2a2a2a] border-[#404040]">
          <DialogHeader>
            <DialogTitle className="text-white">Save Citation Tree</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="name" className="text-white">Name</Label>
              <Input
                id="name"
                value={saveForm.name}
                onChange={(e) => setSaveForm(prev => ({ ...prev, name: e.target.value }))}
                placeholder="Enter a name for this citation tree"
                className="bg-[#1e1e1e] border-[#404040] text-white"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="description" className="text-white">Description (optional)</Label>
              <Textarea
                id="description"
                value={saveForm.description}
                onChange={(e) => setSaveForm(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Add a description..."
                className="bg-[#1e1e1e] border-[#404040] text-white"
                rows={3}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button 
              variant="outline" 
              onClick={() => setSaveDialogOpen(false)}
              className="border-[#404040] text-white hover:bg-[#404040]"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleSavePaper}
              disabled={saving || !saveForm.name.trim()}
              className="bg-[#7AB627] hover:bg-[#6BA622] text-white"
            >
              {saving ? <CircularProgress className="w-4 h-4 mr-2" /> : <BookmarkPlus className="w-4 h-4 mr-2" />}
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Load Dialog */}
      <Dialog open={loadDialogOpen} onOpenChange={setLoadDialogOpen}>
        <DialogContent className="sm:max-w-[600px] bg-[#2a2a2a] border-[#404040]">
          <DialogHeader>
            <DialogTitle className="text-white">Load Saved Citation Tree</DialogTitle>
          </DialogHeader>
          <div className="max-h-[400px] overflow-y-auto">
            {loadingSavedPapers ? (
              <div className="flex items-center justify-center py-8">
                <CircularProgress className="w-6 h-6" />
                <span className="ml-2 text-white/70">Loading saved papers...</span>
              </div>
            ) : savedPapers.length === 0 ? (
              <div className="text-center py-8 text-white/70">
                No saved papers found. Save a citation tree to see it here.
              </div>
            ) : (
              <div className="grid gap-3">
                {savedPapers.map((paper) => (
                  <Card key={paper.id} className="bg-[#1e1e1e] border-[#404040] hover:bg-[#333333] transition-colors">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <CardTitle className="text-white text-sm font-medium">{paper.name}</CardTitle>
                          {paper.description && (
                            <CardDescription className="text-white/60 text-xs mt-1">
                              {paper.description}
                            </CardDescription>
                          )}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteSavedPaper(paper.id)}
                          className="ml-2 text-red-400 border-red-400/30 hover:bg-red-400/10 hover:border-red-400"
                        >
                          Delete
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <div className="flex items-center justify-between text-xs text-white/60">
                        <span>Saved: {new Date(paper.created_at).toLocaleDateString()}</span>
                        <Button
                          size="sm"
                          onClick={() => handleLoadPaper(paper)}
                          className="bg-[#7AB627] hover:bg-[#6BA622] text-white"
                        >
                          Load
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
