"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Badge } from "@/components/ui/badge"
import { ArrowLeft, Calendar, FileText, Eye, Trash2, BookOpen, Plus, RefreshCw } from "lucide-react"

import CitationGraphView from "@/components/citationGraph/citationGraphView"
import NoteTakingPanel from "@/components/notes/NoteTakingPanel"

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
  const [viewMode, setViewMode] = useState('list') // 'list', 'graph', or 'notes'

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
      const response = await fetch('/api/saved-papers')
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
      console.error('Error loading saved papers:', err)
      setError('Failed to load saved papers')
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

  // View notes for a paper
  const handleViewNotes = (paper) => {
    setSelectedPaper(paper)
    setViewMode('notes')
  }

  // Back to list view
  const handleBackToList = () => {
    setSelectedPaper(null)
    setViewMode('list')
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

  // Render notes view
  if (viewMode === 'notes' && selectedPaper) {
    return (
      <div className="h-screen bg-[#1E1E1E] text-white">
        <div className="h-full">
          <NoteTakingPanel
            savedPaperId={selectedPaper.id}
            paperId={selectedPaper.root_paper_id}
            isResearchNote={true}
            showAllNotes={true}
            onNoteCreated={(note) => {
              console.log('Note created for saved paper:', note);
              // Optionally refresh the saved papers to update note counts
              loadSavedPapers();
            }}
            onClose={handleBackToList}
            className="h-full"
          />
        </div>
      </div>
    )
  }

  // Render citation graph view
  if (viewMode === 'graph' && selectedPaper) {
    return (
      <div className="h-screen bg-[#1E1E1E] text-white">
        {/* Citation Graph */}
        <CitationGraphView
          citationId={selectedPaper.root_paper_id}
          citationData={selectedPaper.citation_tree}
          savedPaperId={selectedPaper.id}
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
              Start exploring citation trees and save your discoveries for easy access later.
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
                      onClick={() => handleViewPaper(paper)}
                      className="text-white/40 hover:text-white hover:bg-[#DDD]/5 h-8 px-2 rounded-md transition-all duration-200"
                    >
                      <Eye className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleViewNotes(paper)}
                      className="text-white/40 hover:text-white hover:bg-[#DDD]/5 h-8 px-2 rounded-md transition-all duration-200"
                    >
                      <BookOpen className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeletePaper(paper.id)}
                      className="text-white/30 hover:text-white/60 hover:bg-[#DDD]/5 h-8 px-2 rounded-md transition-all duration-200"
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

    </div>
  )
} 