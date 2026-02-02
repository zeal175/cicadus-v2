"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { toast } from "@/hooks/use-toast"
import { ArrowLeft, Calendar, FileText, Eye, Trash2, Plus, RefreshCw, FolderPlus } from "lucide-react"

import CitationGraphView from "@/components/citationGraph/citationGraphView"
import { CITATION_TREE_HIDDEN } from "@/lib/featureFlags"

// Cache for saved papers - persists across tab switches
let papersCache = null
let cacheTimestamp = null
const CACHE_DURATION = 5 * 60 * 1000 // 5 minutes

export default function SavedPapersPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const [savedPapers, setSavedPapers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [viewMode, setViewMode] = useState('list') // 'list' or 'graph'
  const [addToProjectDialogOpen, setAddToProjectDialogOpen] = useState(false)
  const [selectedPaperForProject, setSelectedPaperForProject] = useState(null)
  const [projects, setProjects] = useState([])
  const [loadingProjects, setLoadingProjects] = useState(false)
  const [addingToProject, setAddingToProject] = useState(null) // Store project ID being added to

  // Load saved papers with caching
  const loadSavedPapers = async (forceRefresh = false) => {
    if (!user) return

    // Check if we have valid cached data
    const now = Date.now()
    const isCacheValid = papersCache && cacheTimestamp && (now - cacheTimestamp) < CACHE_DURATION

    if (isCacheValid && !forceRefresh) {
      console.log('📦 Using cached saved papers')
      setSavedPapers(papersCache)
      setLoading(false)
      setError(null)
      return
    }

    console.log('🔄 Fetching saved papers from API')
    setLoading(true)
    try {
      // Add timeout to prevent hanging requests
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000); // 20 second timeout for saved papers page
      
      const response = await fetch('/api/saved-papers', {
        signal: controller.signal
      })
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        throw new Error('Failed to fetch saved papers')
      }
      const result = await response.json()
      const papers = result.papers || []
      
      // Update cache
      papersCache = papers
      cacheTimestamp = now
      
      setSavedPapers(papers)
      setError(null)
    } catch (err) {
      if (err.name === 'AbortError') {
        console.error('Error loading saved papers: Request timed out')
        setError('Request timed out. Please try again.')
      } else {
        console.error('Error loading saved papers:', err)
        setError('Failed to load saved papers')
      }
    } finally {
      setLoading(false)
    }
  }

  // Clear cache (useful for hard refresh detection)
  const clearCache = () => {
    papersCache = null
    cacheTimestamp = null
    console.log('🗑️ Cache cleared')
  }

  // Delete a saved paper
  const handleDeletePaper = async (paperId) => {
    if (!user) return

    try {
      const response = await fetch(`/api/saved-papers?id=${paperId}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        throw new Error('Failed to delete paper')
      }

      // Remove from local state and update cache
      const updatedPapers = savedPapers.filter(paper => paper.id !== paperId)
      setSavedPapers(updatedPapers)
      
      // Update cache with new data
      papersCache = updatedPapers
      cacheTimestamp = Date.now()
    } catch (err) {
      console.error('Error deleting saved paper:', err)
      setError('Failed to delete saved paper')
    }
  }

  // View paper in graph view
  const handleViewPaper = (paper) => {
    setSelectedPaper(paper)
    setViewMode('graph')
  }

  // Back to list view
  const handleBackToList = () => {
    setSelectedPaper(null)
    setViewMode('list')
  }

  // Load projects for the add to project dialog
  const loadProjects = async () => {
    if (!user) return
    
    setLoadingProjects(true)
    try {
      const response = await fetch('/api/projects')
      if (!response.ok) {
        throw new Error('Failed to fetch projects')
      }
      const result = await response.json()
      setProjects(result.projects || [])
    } catch (err) {
      console.error('Error loading projects:', err)
      toast({
        title: "Error",
        description: "Failed to load projects",
        variant: "destructive",
      })
    } finally {
      setLoadingProjects(false)
    }
  }

  // Open add to project dialog
  const handleOpenAddToProject = (paper) => {
    setSelectedPaperForProject(paper)
    setAddToProjectDialogOpen(true)
    loadProjects()
  }

  // Add paper to project
  const handleAddToProject = async (projectId) => {
    if (!selectedPaperForProject || !user) return

    setAddingToProject(projectId)
    try {
      const response = await fetch(`/api/projects/${projectId}/papers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          savedPaperId: selectedPaperForProject.id,
          relevanceScore: 3
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to add paper to project')
      }

      const result = await response.json()
      
      // Find project name for success message
      const project = projects.find(p => p.id === projectId)
      const projectName = project?.name || 'project'
      
      toast({
        title: "Success",
        description: `Paper added to "${projectName}" successfully`,
        duration: 3000,
      })

      // Close dialog and reset state
      setAddToProjectDialogOpen(false)
      setSelectedPaperForProject(null)
    } catch (err) {
      console.error('Error adding paper to project:', err)
      toast({
        title: "Error",
        description: err.message || "Failed to add paper to project",
        variant: "destructive",
        duration: 5000,
      })
    } finally {
      setAddingToProject(null)
    }
  }

  // Load papers when component mounts or user changes
  useEffect(() => {
    if (user) {
      loadSavedPapers()
    }
  }, [user])

  // Detect hard refresh and clear cache
  useEffect(() => {
    const handleBeforeUnload = () => {
      // Clear cache on page unload (hard refresh/close)
      clearCache()
    }

    const handleVisibilityChange = () => {
      // When tab becomes visible, check if we need to refresh
      if (!document.hidden && user) {
        const now = Date.now()
        const isCacheValid = papersCache && cacheTimestamp && (now - cacheTimestamp) < CACHE_DURATION
        
        if (!isCacheValid) {
          console.log('🔄 Cache expired, refreshing papers')
          loadSavedPapers()
        }
      }
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [user])

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [authLoading, user, router])

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1E1E1E]">
        <CircularProgress className="w-8 h-8 text-white" />
      </div>
    )
  }

  if (!user) {
    return null
  }

  // Render citation graph view (hidden when citation tree disabled)
  if (!CITATION_TREE_HIDDEN && viewMode === 'graph' && selectedPaper) {
    return (
      <div className="h-screen bg-[#1E1E1E] text-white">
        <CitationGraphView
          citationId={selectedPaper.root_paper_id}
          citationData={selectedPaper.citation_tree}
          savedPaperId={selectedPaper.id}
          jobId={selectedPaper.job_id}
          zoomLevel={100}
          backButton={{
            show: true,
            onClick: handleBackToList,
          }}
        />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#1E1E1E] text-white">
      {/* Header */}
      <div className="border-b border-[#DDD]/10 bg-[#050505]/30 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push('/')}
                className="text-white/60 hover:text-white hover:bg-[#DDD]/5 transition-all duration-200 rounded-lg px-3 py-2"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back
              </Button>
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 rounded-lg bg-[#DDD]/10 flex items-center justify-center">
                  <FileText className="w-3 h-3 text-[#DDD]" />
                </div>
                <div>
                  <h1 className="text-lg font-light text-white">Saved Papers</h1>
                  <p className="text-xs text-white/40">{savedPapers.length} {savedPapers.length === 1 ? 'paper' : 'papers'}</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => loadSavedPapers(true)}
                disabled={loading}
                className="text-white/40 hover:text-white hover:bg-[#DDD]/5 transition-all duration-200 rounded-lg px-2 py-2"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <CircularProgress className="w-8 h-8" />
            <span className="ml-3 text-white/70">Loading saved papers...</span>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-12">
            <div className="text-red-400 mb-4">{error}</div>
            <Button
              onClick={loadSavedPapers}
              variant="outline"
              className="border-white text-white hover:bg-white/10"
            >
              Try Again
            </Button>
          </div>
        ) : savedPapers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16">
            <div className="w-16 h-16 rounded-lg bg-[#DDD]/5 flex items-center justify-center mb-6">
              <FileText className="w-8 h-8 text-[#DDD]" />
            </div>
            <h2 className="text-lg font-light text-white mb-2">No saved papers yet</h2>
            <p className="text-white/40 text-center max-w-md mb-6 leading-relaxed text-sm">
              {CITATION_TREE_HIDDEN ? 'Save papers from research for easy access later.' : 'Start exploring citation trees and save your discoveries for easy access later.'}
            </p>
            <Button
              onClick={() => router.push('/')}
              className="bg-transparent border border-[#DDD]/20 text-white/80 hover:text-white hover:bg-[#DDD]/5 px-6 py-2 rounded-lg font-light transition-all duration-200"
            >
              Start Exploring
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {savedPapers.map((paper) => (
              <div
                key={paper.id}
                className="bg-[#050505]/30 backdrop-blur-sm border border-[#DDD]/20 hover:border-[#DDD]/40 transition-all duration-300 group rounded-lg p-4"
              >
                <div className="flex items-center justify-between">
                  {/* Left side - Paper info */}
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    {/* Paper icon */}
                    <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-[#DDD]/5 flex items-center justify-center group-hover:bg-[#DDD]/10 transition-all duration-200">
                      <FileText className="w-4 h-4 text-[#DDD]" />
                    </div>
                    
                    {/* Paper details */}
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-light text-white group-hover:text-[#DDD] transition-colors truncate">
                        {paper.name}
                      </h3>
                      {paper.description && (
                        <p className="text-white/40 text-xs mt-1 line-clamp-1 leading-relaxed">
                          {paper.description}
                        </p>
                      )}
                      
                      {/* Metadata */}
                      <div className="flex items-center gap-3 mt-1 text-xs text-white/30">
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          <span>{new Date(paper.created_at).toLocaleDateString()}</span>
                        </div>
                        {paper.root_paper_id && (
                          <span className="text-white/20">•</span>
                        )}
                        {paper.root_paper_id && (
                          <span className="text-white/30 font-mono text-xs">
                            {paper.root_paper_id}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  
                  {/* Right side - Action buttons */}
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleOpenAddToProject(paper)}
                      className="text-white/40 hover:text-white hover:bg-[#DDD]/5 h-8 px-2 rounded-md transition-all duration-200"
                      title="Add to Project"
                    >
                      <FolderPlus className="w-4 h-4" />
                    </Button>
                    {!CITATION_TREE_HIDDEN && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleViewPaper(paper)}
                      className="text-white/40 hover:text-white hover:bg-[#DDD]/5 h-8 px-2 rounded-md transition-all duration-200"
                      title="View Citation Tree"
                    >
                      <Eye className="w-4 h-4" />
                    </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeletePaper(paper.id)}
                      className="text-white/30 hover:text-white/60 hover:bg-[#DDD]/5 h-8 px-2 rounded-md transition-all duration-200"
                      title="Delete Paper"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add to Project Dialog */}
      <Dialog open={addToProjectDialogOpen} onOpenChange={setAddToProjectDialogOpen}>
        <DialogContent className="bg-[#1B1B1B] border-[#DDD]/20 text-white max-w-md">
          <DialogHeader>
            <DialogTitle className="text-white">Add Paper to Project</DialogTitle>
            <DialogDescription className="text-white/60">
              {selectedPaperForProject?.name && (
                <span className="block mt-2 text-sm">
                  Select a project to add <span className="font-medium text-white/80">"{selectedPaperForProject.name}"</span>
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          
          <div className="py-4">
            {loadingProjects ? (
              <div className="flex items-center justify-center py-8">
                <CircularProgress className="w-6 h-6" />
                <span className="ml-3 text-white/70 text-sm">Loading projects...</span>
              </div>
            ) : projects.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-white/60 text-sm mb-4">No projects found</p>
                <Button
                  onClick={() => {
                    setAddToProjectDialogOpen(false)
                    router.push('/projects')
                  }}
                  className="bg-[#B7FF77] text-black hover:bg-[#9BE62A]"
                  size="sm"
                >
                  Create Project
                </Button>
              </div>
            ) : (
              <div className="space-y-2 max-h-[300px] overflow-y-auto">
                {projects.map((project) => (
                  <button
                    key={project.id}
                    onClick={() => handleAddToProject(project.id)}
                    disabled={addingToProject !== null}
                    className="w-full text-left p-3 rounded-lg border border-[#DDD]/20 hover:border-[#B7FF77]/40 hover:bg-[#DDD]/5 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0">
                        <h4 className="text-sm font-medium text-white truncate">
                          {project.name}
                        </h4>
                        {project.description && (
                          <p className="text-xs text-white/50 mt-1 line-clamp-1">
                            {project.description}
                          </p>
                        )}
                        {project.paper_count !== undefined && (
                          <p className="text-xs text-white/40 mt-1">
                            {project.paper_count} {project.paper_count === 1 ? 'paper' : 'papers'}
                          </p>
                        )}
                      </div>
                      {addingToProject === project.id && (
                        <CircularProgress className="w-4 h-4 ml-2" />
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setAddToProjectDialogOpen(false)
                setSelectedPaperForProject(null)
              }}
              className="text-white/60 hover:text-white hover:bg-[#DDD]/5"
              disabled={addingToProject !== null}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
} 