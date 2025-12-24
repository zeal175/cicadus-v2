"use client"

import { useState, useEffect } from "react"
import { useRouter, usePathname } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { ArrowLeft, FolderOpen, Plus, FileText, Settings, Trash2, Edit } from "lucide-react"
import { toast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"

export default function ProjectsPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [newProjectName, setNewProjectName] = useState("")
  const [newProjectDescription, setNewProjectDescription] = useState("")
  const [creating, setCreating] = useState(false)

  // Load projects
  const loadProjects = async () => {
    if (!user) return

    setLoading(true)
    try {
      const response = await fetch('/api/projects')
      if (!response.ok) {
        throw new Error('Failed to fetch projects')
      }
      const result = await response.json()
      setProjects(result.projects || [])
      setError(null)
    } catch (err) {
      console.error('Error loading projects:', err)
      setError('Failed to load projects')
    } finally {
      setLoading(false)
    }
  }

  // Create new project
  const handleCreateProject = async () => {
    if (!newProjectName.trim()) {
      toast({
        title: "Error",
        description: "Project name is required",
        variant: "destructive",
      })
      return
    }

    setCreating(true)
    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: newProjectName.trim(),
          description: newProjectDescription.trim() || null
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to create project')
      }

      const result = await response.json()
      setProjects([result.project, ...projects])
      setNewProjectName("")
      setNewProjectDescription("")
      setCreateDialogOpen(false)
      
      toast({
        title: "Success",
        description: "Project created successfully",
      })
    } catch (err) {
      console.error('Error creating project:', err)
      toast({
        title: "Error",
        description: err.message || "Failed to create project",
        variant: "destructive",
      })
    } finally {
      setCreating(false)
    }
  }

  // Delete project
  const handleDeleteProject = async (projectId) => {
    if (!confirm('Are you sure you want to delete this project? This will not delete the papers, only remove them from this project.')) {
      return
    }

    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        throw new Error('Failed to delete project')
      }

      setProjects(projects.filter(p => p.id !== projectId))
      
      toast({
        title: "Success",
        description: "Project deleted successfully",
      })
    } catch (err) {
      console.error('Error deleting project:', err)
      toast({
        title: "Error",
        description: "Failed to delete project",
        variant: "destructive",
      })
    }
  }

  useEffect(() => {
    if (user) {
      loadProjects()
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

  const currentProjectId = pathname?.match(/\/project\/([^/]+)/)?.[1]

  return (
    <div className="min-h-screen bg-[#1B1B1B] text-white">
      <div className="max-w-4xl mx-auto px-6 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <CircularProgress className="w-8 h-8" />
            <span className="ml-3 text-white/70">Loading projects...</span>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-12">
            <div className="text-red-400 mb-4">{error}</div>
            <Button
              onClick={loadProjects}
              variant="outline"
              className="border-white/20 text-white hover:bg-white/5"
            >
              Try Again
            </Button>
          </div>
        ) : (
          <div className="space-y-0">
            {/* New Project Button */}
            <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
              <DialogTrigger asChild>
                <button
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 rounded-lg transition-colors text-left group"
                >
                  <div className="relative">
                    <FolderOpen className="w-5 h-5 text-white/70 group-hover:text-white transition-colors" />
                    <Plus className="w-3 h-3 text-white/70 group-hover:text-white transition-colors absolute -top-1 -right-1" />
                  </div>
                  <span className="text-white/90 group-hover:text-white font-medium">New project</span>
                </button>
              </DialogTrigger>
              <DialogContent className="bg-[#1E1E1E] border-[#DDD]/20 text-white">
                <DialogHeader>
                  <DialogTitle>Create New Project</DialogTitle>
                  <DialogDescription className="text-white/60">
                    Create a new knowledge base project to organize your saved papers
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="name">Project Name</Label>
                    <Input
                      id="name"
                      value={newProjectName}
                      onChange={(e) => setNewProjectName(e.target.value)}
                      placeholder="e.g., Machine Learning Research"
                      className="bg-[#050505] border-[#DDD]/20 text-white"
                    />
                  </div>
                  <div>
                    <Label htmlFor="description">Description (Optional)</Label>
                    <Textarea
                      id="description"
                      value={newProjectDescription}
                      onChange={(e) => setNewProjectDescription(e.target.value)}
                      placeholder="Brief description of this project..."
                      className="bg-[#050505] border-[#DDD]/20 text-white"
                      rows={3}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    variant="ghost"
                    onClick={() => setCreateDialogOpen(false)}
                    className="text-white/60 hover:text-white"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleCreateProject}
                    disabled={creating || !newProjectName.trim()}
                    className="bg-[#DDD]/10 hover:bg-[#DDD]/20 text-white"
                  >
                    {creating ? 'Creating...' : 'Create Project'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Projects List */}
            {projects.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16">
                <div className="w-16 h-16 rounded-lg bg-white/5 flex items-center justify-center mb-6">
                  <FolderOpen className="w-8 h-8 text-white/30" />
                </div>
                <h2 className="text-lg font-medium text-white/90 mb-2">No projects yet</h2>
                <p className="text-white/50 text-center max-w-md mb-6 leading-relaxed text-sm">
                  Create a project to organize your saved papers into knowledge bases.
                </p>
              </div>
            ) : (
              projects.map((project) => {
                const isActive = currentProjectId === project.id
                return (
                  <button
                    key={project.id}
                    onClick={() => router.push(`/project/${project.id}`)}
                    className={cn(
                      "w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-left group",
                      isActive 
                        ? "bg-white/10 hover:bg-white/15" 
                        : "hover:bg-white/5"
                    )}
                  >
                    <FolderOpen className={cn(
                      "w-5 h-5 flex-shrink-0 transition-colors",
                      isActive ? "text-white" : "text-white/70 group-hover:text-white"
                    )} />
                    <span className={cn(
                      "font-medium flex-1 text-left",
                      isActive ? "text-white" : "text-white/90 group-hover:text-white"
                    )}>
                      {project.name}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        )}
      </div>
    </div>
  )
}


