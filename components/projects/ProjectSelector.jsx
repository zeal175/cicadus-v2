"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Badge } from "@/components/ui/badge"
import { FolderOpen, ChevronDown } from "lucide-react"

export default function ProjectSelector({ selectedProjectId, onProjectChange, className = "" }) {
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(false)
  const [popoverOpen, setPopoverOpen] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()

  // Load projects only when Zen mode is on
  useEffect(() => {
    const loadProjects = async () => {
      // Only load if Zen mode is on (selectedProjectId exists)
      if (!selectedProjectId) {
        return
      }

      setLoading(true)
      try {
        const response = await fetch('/api/projects')
        if (response.ok) {
          const result = await response.json()
          setProjects(result.projects || [])
        }
      } catch (err) {
        console.error('Error loading projects:', err)
      } finally {
        setLoading(false)
      }
    }

    loadProjects()
  }, [selectedProjectId])

  // Check URL for projectId
  useEffect(() => {
    const urlProjectId = searchParams?.get('projectId')
    if (urlProjectId && urlProjectId !== selectedProjectId) {
      onProjectChange(urlProjectId)
    }
  }, [searchParams, selectedProjectId, onProjectChange])

  const selectedProject = projects.find(p => p.id === selectedProjectId)
  const isZenModeOn = !!selectedProjectId

  const handleToggle = async (checked) => {
    if (checked) {
      // Load projects first when turning on
      setLoading(true)
      try {
        const response = await fetch('/api/projects')
        if (response.ok) {
          const result = await response.json()
          const loadedProjects = result.projects || []
          setProjects(loadedProjects)
          
          // If no project selected, select first available project
          if (!selectedProjectId && loadedProjects.length > 0) {
            const firstProject = loadedProjects.find(p => p.zen_mode_enabled) || loadedProjects[0]
            onProjectChange(firstProject.id)
            const params = new URLSearchParams(searchParams?.toString())
            params.set('projectId', firstProject.id)
            router.push(`/?${params.toString()}`, { scroll: false })
          }
        }
      } catch (err) {
        console.error('Error loading projects:', err)
      } finally {
        setLoading(false)
      }
    } else {
      // Turn off Zen mode
      onProjectChange(null)
      const params = new URLSearchParams(searchParams?.toString())
      params.delete('projectId')
      router.push(`/?${params.toString()}`, { scroll: false })
    }
  }

  const handleProjectSelect = (projectId) => {
    onProjectChange(projectId)
    const params = new URLSearchParams(searchParams?.toString())
    params.set('projectId', projectId)
    router.push(`/?${params.toString()}`, { scroll: false })
    setPopoverOpen(false)
  }

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {/* Zen Mode Toggle - Hidden for now */}
      {/* <div className="flex items-center gap-1.5">
        <Switch
          checked={isZenModeOn}
          onCheckedChange={handleToggle}
          className="data-[state=checked]:bg-lime-500"
        />
        <span className="text-xs text-white/60 hidden sm:inline">Zen</span>
      </div> */}

      {/* Project Selector Button - Minimal */}
      {isZenModeOn && (
        <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className={`h-7 w-7 p-0 bg-[#050505] border border-[#DDD]/20 text-white/80 hover:bg-[#DDD]/5 hover:border-lime-500/30 transition-colors ${
                selectedProject ? 'border-lime-500/30 text-lime-400' : ''
              }`}
              title={selectedProject ? selectedProject.name : "Select Project"}
            >
              <FolderOpen className="w-4 h-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent 
            className="w-64 p-2 bg-[#1E1E1E] border-[#DDD]/20 text-white"
            align="start"
          >
            <div className="space-y-1">
              {projects.length === 0 ? (
                <div className="px-3 py-2 text-sm text-white/40 text-center">
                  No projects available
                </div>
              ) : (
                projects.map((project) => (
                  <button
                    key={project.id}
                    onClick={() => handleProjectSelect(project.id)}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-left transition-colors ${
                      selectedProjectId === project.id
                        ? 'bg-lime-500/20 text-lime-400 border border-lime-500/30'
                        : 'text-white/80 hover:bg-[#DDD]/10'
                    }`}
                  >
                    <FolderOpen className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1 truncate">{project.name}</span>
                    {project.zen_mode_enabled && (
                      <Badge variant="outline" className="ml-2 border-lime-400/30 text-lime-400 text-xs flex-shrink-0">
                        Zen
                      </Badge>
                    )}
                  </button>
                ))
              )}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}



