"use client"

/**
 * /saved-papers is Cicadus Logos — the conflict-first library workspace.
 * Route path is kept for links/bookmarks; UI + APIs are Logos conflict detection.
 */
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import LogosShell from "@/components/logos/LogosShell"
import { Button } from "@/components/ui/button"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "@/hooks/use-toast"

let papersCache = null
let cacheTimestamp = null
const CACHE_DURATION = 5 * 60 * 1000

export default function SavedPapersPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const [savedPapers, setSavedPapers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [addToProjectDialogOpen, setAddToProjectDialogOpen] = useState(false)
  const [selectedPaperForProject, setSelectedPaperForProject] = useState(null)
  const [projects, setProjects] = useState([])
  const [loadingProjects, setLoadingProjects] = useState(false)
  const [addingToProject, setAddingToProject] = useState(null)

  const loadSavedPapers = async (forceRefresh = false) => {
    if (!user) return

    const now = Date.now()
    const isCacheValid = papersCache && cacheTimestamp && (now - cacheTimestamp) < CACHE_DURATION

    if (isCacheValid && !forceRefresh) {
      setSavedPapers(papersCache)
      setLoading(false)
      setError(null)
      return
    }

    setLoading(true)
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 20000)
      const response = await fetch("/api/saved-papers", {
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        throw new Error("Failed to fetch saved papers")
      }

      const result = await response.json()
      const papers = result.papers || []
      papersCache = papers
      cacheTimestamp = now
      setSavedPapers(papers)
      setError(null)
    } catch (err) {
      if (err.name === "AbortError") {
        setError("Request timed out. Please try again.")
      } else {
        console.error("Error loading saved papers:", err)
        setError("Failed to load saved papers")
      }
    } finally {
      setLoading(false)
    }
  }

  const clearCache = () => {
    papersCache = null
    cacheTimestamp = null
  }

  const handleDeletePaper = async (paperId) => {
    if (!user) return

    const response = await fetch(`/api/saved-papers?id=${paperId}`, {
      method: "DELETE",
    })

    if (!response.ok) {
      throw new Error("Failed to delete paper")
    }

    setSavedPapers((prev) => {
      const updatedPapers = prev.filter((paper) => paper.id !== paperId)
      papersCache = updatedPapers
      cacheTimestamp = Date.now()
      return updatedPapers
    })
  }

  const loadProjects = async () => {
    if (!user) return

    setLoadingProjects(true)
    try {
      const response = await fetch("/api/projects")
      if (!response.ok) {
        throw new Error("Failed to fetch projects")
      }
      const result = await response.json()
      setProjects(result.projects || [])
    } catch (err) {
      console.error("Error loading projects:", err)
      toast({
        title: "Error",
        description: "Failed to load projects",
        variant: "destructive",
      })
    } finally {
      setLoadingProjects(false)
    }
  }

  const handleOpenAddToProject = (paper) => {
    setSelectedPaperForProject(paper)
    setAddToProjectDialogOpen(true)
    loadProjects()
  }

  const handleAddToProject = async (projectId) => {
    if (!selectedPaperForProject || !user) return

    setAddingToProject(projectId)
    try {
      const response = await fetch(`/api/projects/${projectId}/papers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          savedPaperId: selectedPaperForProject.id,
          relevanceScore: 3,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || "Failed to add paper to project")
      }

      const project = projects.find((item) => item.id === projectId)
      toast({
        title: "Success",
        description: `Paper added to "${project?.name || "project"}" successfully`,
        duration: 3000,
      })

      setAddToProjectDialogOpen(false)
      setSelectedPaperForProject(null)
    } catch (err) {
      console.error("Error adding paper to project:", err)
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

  useEffect(() => {
    if (user) {
      loadSavedPapers()
    }
  }, [user])

  useEffect(() => {
    const handleBeforeUnload = () => {
      clearCache()
    }

    const handleVisibilityChange = () => {
      if (!document.hidden && user) {
        const now = Date.now()
        const isCacheValid = papersCache && cacheTimestamp && (now - cacheTimestamp) < CACHE_DURATION

        if (!isCacheValid) {
          loadSavedPapers()
        }
      }
    }

    window.addEventListener("beforeunload", handleBeforeUnload)
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [user])

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login")
    }
  }, [authLoading, user, router])

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#1E1E1E]">
        <CircularProgress className="h-8 w-8 text-white" />
      </div>
    )
  }

  if (!user) {
    return null
  }

  return (
    <>
      <LogosShell
        savedPapers={savedPapers}
        loading={loading}
        error={error}
        onRefresh={() => loadSavedPapers(true)}
        onDeletePaper={handleDeletePaper}
        onAddToProject={handleOpenAddToProject}
      />

      <Dialog open={addToProjectDialogOpen} onOpenChange={setAddToProjectDialogOpen}>
        <DialogContent className="max-w-md border-[#DDD]/20 bg-[#1B1B1B] text-white">
          <DialogHeader>
            <DialogTitle className="text-white">Add Paper to Project</DialogTitle>
            <DialogDescription className="text-white/60">
              {selectedPaperForProject?.name && (
                <span className="mt-2 block text-sm">
                  Select a project to add <span className="font-medium text-white/80">"{selectedPaperForProject.name}"</span>
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            {loadingProjects ? (
              <div className="flex items-center justify-center py-8">
                <CircularProgress className="h-6 w-6" />
                <span className="ml-3 text-sm text-white/70">Loading projects...</span>
              </div>
            ) : projects.length === 0 ? (
              <div className="py-8 text-center">
                <p className="mb-4 text-sm text-white/60">No projects found</p>
                <Button
                  onClick={() => {
                    setAddToProjectDialogOpen(false)
                    router.push("/projects")
                  }}
                  className="bg-[#B7FF77] text-black hover:bg-[#9BE62A]"
                  size="sm"
                >
                  Create Project
                </Button>
              </div>
            ) : (
              <div className="max-h-[300px] space-y-2 overflow-y-auto">
                {projects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => handleAddToProject(project.id)}
                    disabled={addingToProject !== null}
                    className="w-full rounded-lg border border-[#DDD]/20 p-3 text-left transition-all duration-200 hover:border-[#B7FF77]/40 hover:bg-[#DDD]/5 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between">
                      <div className="min-w-0 flex-1">
                        <h4 className="truncate text-sm font-medium text-white">
                          {project.name}
                        </h4>
                        {project.description && (
                          <p className="mt-1 line-clamp-1 text-xs text-white/50">
                            {project.description}
                          </p>
                        )}
                        {project.paper_count !== undefined && (
                          <p className="mt-1 text-xs text-white/40">
                            {project.paper_count} {project.paper_count === 1 ? "paper" : "papers"}
                          </p>
                        )}
                      </div>
                      {addingToProject === project.id && (
                        <CircularProgress className="ml-2 h-4 w-4" />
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
              className="text-white/60 hover:bg-[#DDD]/5 hover:text-white"
              disabled={addingToProject !== null}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
