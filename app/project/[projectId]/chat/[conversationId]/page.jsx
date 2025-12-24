"use client"

import { useState, useEffect } from "react"
import { useRouter, useParams } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Button } from "@/components/ui/button"
import { ArrowLeft, FileText } from "lucide-react"
import ChatForm from "@/components/chat-form"
import { chatService } from "@/lib/chatService"

export default function ProjectConversationPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const params = useParams()
  const projectId = params?.projectId
  const conversationId = params?.conversationId

  const [project, setProject] = useState(null)
  const [conversation, setConversation] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Load project details and conversation
  const loadData = async () => {
    if (!user || !projectId) return

    setLoading(true)
    try {
      const projectResponse = await fetch(`/api/projects/${projectId}`)
      
      if (!projectResponse.ok) {
        throw new Error('Failed to fetch project')
      }

      const projectResult = await projectResponse.json()
      setProject(projectResult.project)

      // Load conversation if conversationId is provided
      if (conversationId) {
        try {
          const conversations = await chatService.getConversations()
          const foundConversation = conversations.find(conv => conv.id === conversationId)
          if (foundConversation) {
            setConversation(foundConversation)
          }
        } catch (err) {
          console.error('Error loading conversation:', err)
        }
      }

      setError(null)
    } catch (err) {
      console.error('Error loading data:', err)
      setError('Failed to load project')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (user && projectId) {
      loadData()
    }
  }, [user, projectId, conversationId])

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [authLoading, user, router])

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1B1B1B]">
        <CircularProgress className="w-8 h-8 text-white" />
      </div>
    )
  }

  if (!user) {
    return null
  }

  if (error || !project) {
    return (
      <div className="min-h-screen bg-[#1B1B1B] text-white flex items-center justify-center">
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
    <div className="h-screen flex flex-col bg-[#1B1B1B]">
      {/* Project Header with Zen Mode Indicators */}
      <div className="sticky top-0 z-10 border-b border-lime-500/10 bg-[#1B1B1B]/95 backdrop-blur-xl flex-shrink-0">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push(`/project/${projectId}`)}
                className="text-white/50 hover:text-white hover:bg-white/5 h-9 px-3 -ml-3"
              >
                <ArrowLeft className="w-4 h-4 mr-1.5" />
                <span className="text-sm font-normal">Back</span>
              </Button>
              <div className="h-4 w-px bg-white/10" />
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-md bg-lime-500/10 flex items-center justify-center">
                  <FileText className="w-4 h-4 text-lime-500/70" />
                </div>
                <div>
                  <h1 className="text-base font-medium text-white leading-tight">
                    {conversation?.title || project.name}
                  </h1>
                  <p className="text-xs text-white/40 mt-0.5 leading-tight">
                    {conversation ? project.name : (project.description || '')}
                  </p>
                </div>
              </div>
              <div className="hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-lime-500/10 border border-lime-500/20 ml-2">
                <div className="relative">
                  <div className="w-1.5 h-1.5 rounded-full bg-lime-500/80 animate-pulse" />
                  <div className="absolute inset-0 w-1.5 h-1.5 rounded-full bg-lime-500/40 animate-ping" />
                </div>
                <span className="text-[10px] font-medium text-lime-400/70 uppercase tracking-wider">Zen Mode</span>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="hidden sm:flex items-center gap-2 text-xs text-white/40">
                <FileText className="w-3 h-3" />
                <span>{(project.papers || []).length} papers</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Chat Interface */}
      <div className="flex-1 min-h-0">
        <ChatForm projectId={projectId} conversationId={conversationId} />
      </div>
    </div>
  )
}


