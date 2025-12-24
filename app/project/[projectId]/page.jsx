"use client"

import { useEffect } from "react"
import { useRouter, useParams } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { CircularProgress } from "@/components/ui/circular-progress"
import ChatForm from "@/components/chat-form"

export default function ProjectOverviewPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const params = useParams()
  const projectId = params?.projectId

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [authLoading, user, router])

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1B1B1B]">
        <CircularProgress className="w-8 h-8 text-white" />
      </div>
    )
  }

  if (!user) {
    return null
  }

  // Use ChatForm which already has the sidebar and main chat area structure
  // ChatForm will automatically show the project view when projectId is provided
  return <ChatForm projectId={projectId} />
}
