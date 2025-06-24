"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Badge } from "@/components/ui/badge"
import { ArrowLeft, Calendar, FileText, Eye, Trash2, BookOpen, Plus } from "lucide-react"

import CitationGraphView from "@/components/citationGraph/citationGraphView"
import NoteTakingPanel from "@/components/notes/NoteTakingPanel"

export default function SavedPapersPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const [savedPapers, setSavedPapers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [viewMode, setViewMode] = useState('list') // 'list', 'graph', or 'notes'

  // Load saved papers
  const loadSavedPapers = async () => {
    if (!user) return

    setLoading(true)
    try {
      const response = await fetch('/api/saved-papers')
      if (!response.ok) {
        throw new Error('Failed to fetch saved papers')
      }
      const result = await response.json()
      setSavedPapers(result.papers || [])
      setError(null)
    } catch (err) {
      console.error('Error loading saved papers:', err)
      setError('Failed to load saved papers')
    } finally {
      setLoading(false)
    }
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

      // Remove from local state
      setSavedPapers(prev => prev.filter(paper => paper.id !== paperId))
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
            text: "Back to Saved Papers"
          }}
        />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#1E1E1E] text-white">
      {/* Header */}
      <div className="border-b border-[#333333] bg-gradient-to-r from-[#1A1A1A] via-[#1E1E1E] to-[#1A1A1A] backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20">
            <div className="flex items-center gap-6">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push('/')}
                className="text-white/90 hover:text-white hover:bg-[#2A2A2A]/80 transition-all duration-200 rounded-lg px-4 py-2 border border-transparent hover:border-[#7AB627]/30"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Chat
              </Button>
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#7AB627] to-[#6BA622] flex items-center justify-center">
                  <FileText className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-white">Saved Papers</h1>
                  <p className="text-sm text-white/60">Manage your citation collections</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 px-4 py-2 bg-[#2A2A2A]/50 rounded-lg border border-[#404040]/50">
                <div className="w-2 h-2 rounded-full bg-[#7AB627]"></div>
                <span className="text-sm font-medium text-white">
                  {savedPapers.length} {savedPapers.length === 1 ? 'paper' : 'papers'}
                </span>
              </div>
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
          <div className="flex flex-col items-center justify-center py-20">
            <div className="relative mb-8">
              <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#7AB627]/20 to-[#6BA622]/20 flex items-center justify-center">
                <FileText className="w-12 h-12 text-[#7AB627]" />
              </div>
              <div className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-gradient-to-br from-[#7AB627] to-[#6BA622] flex items-center justify-center">
                <span className="text-white font-bold text-sm">+</span>
              </div>
            </div>
            <h2 className="text-2xl font-bold text-white mb-3">No saved papers yet</h2>
            <p className="text-white/60 text-center max-w-lg mb-8 leading-relaxed">
              Start exploring citation trees and save your discoveries for easy access later. 
              Build your personal research library with just one click.
            </p>
            <Button
              onClick={() => router.push('/')}
              className="bg-gradient-to-r from-[#7AB627] to-[#6BA622] hover:from-[#6BA622] hover:to-[#5A9518] text-white px-8 py-3 rounded-lg font-medium transition-all duration-200 shadow-lg hover:shadow-xl"
            >
              Start Exploring
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {savedPapers.map((paper) => (
                             <Card key={paper.id} className="bg-gradient-to-br from-[#2A2A2A] to-[#252525] border-[#404040] hover:border-[#7AB627]/60 hover:shadow-lg hover:shadow-[#7AB627]/5 transition-all duration-300 group">
                 <CardHeader className="pb-3">
                   <div className="flex items-start justify-between">
                     <div className="flex-1 min-w-0">
                       <CardTitle className="text-white text-lg font-semibold truncate group-hover:text-[#7AB627]/90 transition-colors">
                         {paper.name}
                       </CardTitle>
                       {paper.description && (
                         <CardDescription className="text-white/60 text-sm mt-2 line-clamp-2 leading-relaxed">
                           {paper.description}
                         </CardDescription>
                       )}
                     </div>
                   </div>
                   <div className="flex items-center gap-2 text-xs text-white/50 mt-3 pt-2 border-t border-[#404040]/30">
                     <Calendar className="w-3 h-3" />
                     <span>Saved {new Date(paper.created_at).toLocaleDateString()}</span>
                   </div>
                 </CardHeader>
                 <CardContent className="pt-0">
                   <div className="flex items-center justify-between">
                     <div className="flex items-center gap-2">
                       {paper.root_paper_id && (
                         <Badge variant="outline" className="text-xs border-[#7AB627]/50 text-[#7AB627] bg-[#7AB627]/5 px-2 py-1">
                           {paper.root_paper_id}
                         </Badge>
                       )}
                     </div>
                     <div className="flex items-center gap-1">
                       <Button
                         size="sm"
                         variant="ghost"
                         onClick={() => handleViewPaper(paper)}
                         className="text-white/70 hover:text-white hover:bg-[#7AB627]/20 h-8 px-3 rounded-md transition-all duration-200"
                       >
                         <Eye className="w-4 h-4 mr-1" />
                         <span className="text-xs">View</span>
                       </Button>
                       <Button
                         size="sm"
                         variant="ghost"
                         onClick={() => handleViewNotes(paper)}
                         className="text-blue-400/70 hover:text-blue-300 hover:bg-blue-400/10 h-8 px-3 rounded-md transition-all duration-200"
                       >
                         <BookOpen className="w-4 h-4 mr-1" />
                         <span className="text-xs">Notes ({paper.notes?.length || 0})</span>
                       </Button>
                       <Button
                         size="sm"
                         variant="ghost"
                         onClick={() => handleDeletePaper(paper.id)}
                         className="text-red-400/70 hover:text-red-300 hover:bg-red-400/10 h-8 px-3 rounded-md transition-all duration-200"
                       >
                         <Trash2 className="w-4 h-4" />
                       </Button>
                     </div>
                   </div>
                 </CardContent>
               </Card>
            ))}
          </div>
        )}
      </div>

    </div>
  )
} 