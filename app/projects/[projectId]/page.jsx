"use client"

import { useState, useEffect } from "react"
import { useRouter, useParams } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { ArrowLeft, FileText, Plus, Trash2, MessageSquare, X } from "lucide-react"
import { toast } from "@/hooks/use-toast"
import { chatService } from "@/lib/chatService"

export default function ProjectDetailPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const params = useParams()
  const projectId = params.projectId

  const [project, setProject] = useState(null)
  const [savedPapers, setSavedPapers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [addPaperDialogOpen, setAddPaperDialogOpen] = useState(false)
  const [availablePapers, setAvailablePapers] = useState([])
  const [loadingAvailablePapers, setLoadingAvailablePapers] = useState(false)
  const [selectedPaperIds, setSelectedPaperIds] = useState(new Set())
  const [addingPapers, setAddingPapers] = useState(false)

  // Load project details
  const loadProject = async () => {
    if (!user || !projectId) return

    setLoading(true)
    try {
      const response = await fetch(`/api/projects/${projectId}`)
      if (!response.ok) {
        throw new Error('Failed to fetch project')
      }
      const result = await response.json()
      setProject(result.project)
      setError(null)
    } catch (err) {
      console.error('Error loading project:', err)
      setError('Failed to load project')
    } finally {
      setLoading(false)
    }
  }

  // Load available papers (not in project) - only called when dialog opens
  const loadAvailablePapers = async () => {
    setLoadingAvailablePapers(true)
    try {
      // Add timeout to prevent hanging requests
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000); // 15 second timeout
      
      const response = await fetch('/api/saved-papers', {
        signal: controller.signal
      })
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        throw new Error('Failed to fetch saved papers')
      }
      const result = await response.json()
      const projectPaperIds = new Set((project?.papers || []).map(p => p.savedPaperId))
      const available = (result.papers || []).filter(p => !projectPaperIds.has(p.id))
      setAvailablePapers(available)
    } catch (err) {
      if (err.name === 'AbortError') {
        console.error('Error loading available papers: Request timed out')
        toast({
          title: "Error",
          description: "Request timed out. Please try again.",
          variant: "destructive",
        })
      } else {
        console.error('Error loading available papers:', err)
        toast({
          title: "Error",
          description: "Failed to load available papers",
          variant: "destructive",
        })
      }
    } finally {
      setLoadingAvailablePapers(false)
    }
  }

  // Toggle paper selection
  const handleTogglePaper = (paperId) => {
    setSelectedPaperIds(prev => {
      const newSet = new Set(prev)
      if (newSet.has(paperId)) {
        newSet.delete(paperId)
      } else {
        newSet.add(paperId)
      }
      return newSet
    })
  }

  // Add selected papers to project
  const handleAddSelectedPapers = async () => {
    if (selectedPaperIds.size === 0) {
      toast({
        title: "No papers selected",
        description: "Please select at least one paper to add",
        variant: "destructive",
      })
      return
    }

    setAddingPapers(true)
    const paperIdsArray = Array.from(selectedPaperIds)
    let successCount = 0
    let errorCount = 0
    const errors = []

    try {
      // Add papers sequentially to avoid overwhelming the server
      for (const savedPaperId of paperIdsArray) {
    try {
      const response = await fetch(`/api/projects/${projectId}/papers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          savedPaperId
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to add paper')
          }
          successCount++
        } catch (err) {
          errorCount++
          errors.push(err.message)
          console.error('Error adding paper:', err)
        }
      }

      // Reload project
      await loadProject()
      setSelectedPaperIds(new Set())
      setAddPaperDialogOpen(false)
      
      if (errorCount === 0) {
      toast({
        title: "Success",
          description: `${successCount} paper${successCount > 1 ? 's' : ''} added to project`,
        })
      } else {
        toast({
          title: "Partial success",
          description: `${successCount} paper${successCount > 1 ? 's' : ''} added, ${errorCount} failed`,
          variant: successCount > 0 ? "default" : "destructive",
      })
      }
    } catch (err) {
      console.error('Error adding papers:', err)
      toast({
        title: "Error",
        description: err.message || "Failed to add papers",
        variant: "destructive",
      })
    } finally {
      setAddingPapers(false)
    }
  }

  // Add single paper to project (for backward compatibility)
  const handleAddPaper = async (savedPaperId) => {
    setSelectedPaperIds(new Set([savedPaperId]))
    await handleAddSelectedPapers()
  }

  // Remove paper from project
  const handleRemovePaper = async (savedPaperId) => {
    try {
      const response = await fetch(`/api/projects/${projectId}/papers?savedPaperId=${savedPaperId}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        throw new Error('Failed to remove paper')
      }

      // Reload project
      await loadProject()
      
      toast({
        title: "Success",
        description: "Paper removed from project",
      })
    } catch (err) {
      console.error('Error removing paper:', err)
      toast({
        title: "Error",
        description: "Failed to remove paper",
        variant: "destructive",
      })
    }
  }

  // Start Zen mode chat - create new conversation and navigate
  const handleStartZenChat = async () => {
    try {
      const newConv = await chatService.createConversation('New Chat', projectId);
      router.push(`/project/${projectId}/chat/${newConv.id}`);
    } catch (error) {
      console.error('Error creating new chat:', error);
      toast({
        title: "Error",
        description: "Failed to create new chat",
        variant: "destructive",
      });
    }
  }

  useEffect(() => {
    if (user && projectId) {
      loadProject()
    }
  }, [user, projectId])

  useEffect(() => {
    if (addPaperDialogOpen) {
      loadAvailablePapers()
      setSelectedPaperIds(new Set())
    }
  }, [addPaperDialogOpen, project])

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [authLoading, user, router])

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1E1E1E]">
        <CircularProgress className="w-8 h-8 text-white" />
      </div>
    )
  }

  if (!user) {
    return null
  }

  if (error || !project) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-white flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-400 mb-4">{error || 'Project not found'}</div>
          <Button
            onClick={() => router.push('/projects')}
            variant="outline"
            className="border-white text-white hover:bg-white/10"
          >
            Back to Projects
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#1E1E1E] text-white">
      {/* Header */}
      <div className="border-b border-[#DDD]/10 bg-[#050505]/30 backdrop-blur-sm relative z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push('/projects')}
                className="text-white/60 hover:text-white hover:bg-[#DDD]/5 transition-all duration-200 rounded-lg px-3 py-2"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back
              </Button>
              <div className="flex items-center gap-3">
                <h1 className="text-lg font-light text-white">{project.name}</h1>
                {project.description && (
                  <p className="text-xs text-white/40 hidden sm:block">{project.description}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {project.zen_mode_enabled && (
                <Button
                  onClick={handleStartZenChat}
                  className="bg-lime-500/20 hover:bg-lime-500/30 text-lime-400 border border-lime-500/30 font-medium"
                >
                  <MessageSquare className="w-4 h-4 mr-2" />
                  New Chat
                </Button>
              )}
              <Dialog open={addPaperDialogOpen} onOpenChange={setAddPaperDialogOpen}>
                <Button
                  onClick={() => setAddPaperDialogOpen(true)}
                  className="bg-[#DDD]/10 hover:bg-[#DDD]/20 text-white border border-[#DDD]/20"
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Add Papers
                </Button>
                <DialogContent className="bg-[#1E1E1E] border-[#DDD]/20 text-white max-h-[80vh] flex flex-col w-full max-w-2xl">
                  <DialogHeader>
                    <DialogTitle>Add Papers to Project</DialogTitle>
                    <DialogDescription className="text-white/60">
                      Select one or more papers from your saved papers to add to this project
                    </DialogDescription>
                  </DialogHeader>
                  <div className="flex-1 overflow-y-auto min-h-0 space-y-2 pr-2">
                    {loadingAvailablePapers ? (
                      <div className="flex items-center justify-center py-8">
                        <CircularProgress className="w-6 h-6" />
                      </div>
                    ) : availablePapers.length === 0 ? (
                      <div className="text-center py-8 text-white/40">
                        No available papers. All your saved papers are already in this project.
                      </div>
                    ) : (
                      availablePapers.map((paper) => (
                        <Card
                          key={paper.id}
                          className={`bg-[#050505]/30 border-[#DDD]/20 hover:border-[#DDD]/40 cursor-pointer transition-colors ${
                            selectedPaperIds.has(paper.id) ? 'border-[#DDD]/60 bg-[#DDD]/5' : ''
                          }`}
                          onClick={() => handleTogglePaper(paper.id)}
                        >
                          <CardContent className="p-4">
                            <div className="flex items-start gap-3">
                              <Checkbox
                                checked={selectedPaperIds.has(paper.id)}
                                onCheckedChange={() => handleTogglePaper(paper.id)}
                                className="mt-0.5 flex-shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              />
                              <div className="flex-1 min-w-0">
                                <h3 className="text-sm font-light text-white break-words">
                                  {paper.name}
                                </h3>
                                {paper.description && (
                                  <p className="text-xs text-white/40 mt-1 line-clamp-2 break-words">
                                    {paper.description}
                                  </p>
                                )}
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))
                    )}
                  </div>
                  <DialogFooter className="mt-4 flex-shrink-0">
                    <div className="flex items-center justify-between w-full">
                      <span className="text-sm text-white/60">
                        {selectedPaperIds.size} paper{selectedPaperIds.size !== 1 ? 's' : ''} selected
                      </span>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          onClick={() => {
                            setAddPaperDialogOpen(false)
                            setSelectedPaperIds(new Set())
                          }}
                          disabled={addingPapers}
                          className="border-[#DDD]/20 text-white hover:bg-[#DDD]/10"
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={handleAddSelectedPapers}
                          disabled={selectedPaperIds.size === 0 || addingPapers}
                          className="bg-[#DDD]/10 hover:bg-[#DDD]/20 text-white border border-[#DDD]/20"
                        >
                          {addingPapers ? (
                            <>
                              <CircularProgress className="w-4 h-4 mr-2" />
                              Adding...
                            </>
                          ) : (
                            <>
                              <Plus className="w-4 h-4 mr-2" />
                              Add Selected
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6">
          <div className="flex items-center gap-2 text-sm text-white/60">
            <FileText className="w-4 h-4" />
            <span>{(project.papers || []).length} paper{(project.papers || []).length !== 1 ? 's' : ''} in this project</span>
          </div>
        </div>

        {project.papers && project.papers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16">
            <div className="w-16 h-16 rounded-lg bg-[#DDD]/5 flex items-center justify-center mb-6">
              <FileText className="w-8 h-8 text-[#DDD]" />
            </div>
            <h2 className="text-lg font-light text-white mb-2">No papers yet</h2>
            <p className="text-white/40 text-center max-w-md mb-6 leading-relaxed text-sm">
              Use the "Add Papers" button in the header above to add papers to this project.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {project.papers.map((projectPaper) => {
              const paper = projectPaper.paper
              if (!paper) return null

              return (
                <Card
                  key={projectPaper.id}
                  className="bg-[#050505]/30 backdrop-blur-sm border border-[#DDD]/20 hover:border-[#DDD]/40 transition-all duration-300"
                >
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#DDD]/5 flex items-center justify-center flex-shrink-0">
                          <FileText className="w-4 h-4 text-[#DDD]" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="text-sm font-light text-white truncate">
                            {paper.name}
                          </h3>
                          {paper.description && (
                            <p className="text-white/40 text-xs mt-1 line-clamp-1">
                              {paper.description}
                            </p>
                          )}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemovePaper(projectPaper.savedPaperId)}
                        className="text-white/30 hover:text-white/60 hover:bg-[#DDD]/5 h-8 px-2"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}


