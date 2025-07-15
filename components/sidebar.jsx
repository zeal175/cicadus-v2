"use client"

import {
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Bookmark,
  FileText,
  Settings,
  Search,
  Plus,
  Library,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { useSidebar } from "@/contexts/SidebarContext"

export function Sidebar({ className }) {
  const { state, toggle } = useSidebar()

  return (
    <div
      className={cn(
        "relative h-screen bg-[#111111] text-white transition-all duration-300 ease-in-out flex flex-col border-r border-gray-800",
        state === "expanded" ? "w-72" : "w-20",
        className
      )}
    >
      {/* Fixed Header */}
      <div className="p-4 flex items-center justify-between shrink-0">
        <h1 className={cn("text-lg font-bold", state === 'collapsed' && 'hidden')}>
          Cicadus
        </h1>
        <Button
          variant="ghost"
          size="icon"
          className="hover:bg-gray-800"
          onClick={toggle}
        >
          {state === "expanded" ? <ChevronLeft /> : <ChevronRight />}
        </Button>
      </div>

      {/* Fixed Top Navigation */}
      <div className="px-2 space-y-1 shrink-0">
        <SidebarLink href="/new-chat" icon={<Plus />} text="New chat" isExpanded={state === 'expanded'} />
        <SidebarLink href="/search" icon={<Search />} text="Search chats" isExpanded={state === 'expanded'} />
        <SidebarLink href="/library" icon={<Library />} text="Library" isExpanded={state === 'expanded'} />
      </div>

      {/* Projects Section */}
      <div className="mt-2 px-2 space-y-1 shrink-0">
        <div className={cn("px-4 py-2 text-sm text-gray-400", state === 'collapsed' && 'hidden')}>Projects</div>
        <SidebarLink href="/cicadus" icon={<FileText />} text="Cicadus" isExpanded={state === 'expanded'} />
        <SidebarLink href="/eva" icon={<FileText />} text="E.V.A" isExpanded={state === 'expanded'} />
      </div>

      {/* Scrollable Conversation List */}
      <div className="mt-4 flex-1 overflow-y-auto min-h-0">
        <div className={cn("px-4 py-2 text-sm font-medium text-[#4CAF50]", state === 'collapsed' && 'hidden')}>Recent</div>
        <div className="px-2 space-y-1">
          <ChatLink text="Surgical Consent Research Pa..." isActive isExpanded={state === 'expanded'} />
          <ChatLink text="Deep Learning for Medical Ima..." isExpanded={state === 'expanded'} />
          <ChatLink text="Machine Learning Definition in..." isExpanded={state === 'expanded'} />
          <ChatLink text="AI-Driven Text Summarization" isExpanded={state === 'expanded'} />
          <ChatLink text="AI for Pollution Control" isExpanded={state === 'expanded'} />
          <ChatLink text="Vector Embedding Papers" isExpanded={state === 'expanded'} />
          <ChatLink text="AI-Driven Drug Discovery" isExpanded={state === 'expanded'} />
          <ChatLink text="AGI Theory Papers" isExpanded={state === 'expanded'} />
          <ChatLink text="Suppression Vocates Injunction" isExpanded={state === 'expanded'} />
          <ChatLink text="AGI Foundations Research" isExpanded={state === 'expanded'} />
          <ChatLink text="Assistance Inquiry" isExpanded={state === 'expanded'} />
          <ChatLink text="Defining AGI" isExpanded={state === 'expanded'} />
          <ChatLink text="Affective Computing Defined" isExpanded={state === 'expanded'} />
          <ChatLink text="Deep Tech Insights" isExpanded={state === 'expanded'} />
          <ChatLink text="Autonomous AI Agents Develo..." isExpanded={state === 'expanded'} />
          <ChatLink text="Autonomous AI Agent Constru..." isExpanded={state === 'expanded'} />
          <ChatLink text="Human Genome Studies" isExpanded={state === 'expanded'} />
          <ChatLink text="Human Gene Stem Cells Rese..." isExpanded={state === 'expanded'} />
        </div>
      </div>

      {/* Fixed Settings Section */}
      <div className="mt-auto px-2 pb-4 pt-2 shrink-0 border-t border-gray-800">
        <SidebarLink href="/settings" icon={<Settings />} text="Settings" isExpanded={state === 'expanded'} />
      </div>
    </div>
  )
}

function SidebarLink({ href, icon, text, isExpanded }) {
  return (
    <Link href={href}>
      <Button
        variant="ghost"
        className="w-full justify-start items-center gap-3 hover:bg-gray-800 h-9 px-3"
      >
        {icon}
        <span className={cn(
          "text-sm truncate",
          isExpanded ? "opacity-100" : "opacity-0",
          "transition-opacity duration-200"
        )}>
          {text}
        </span>
      </Button>
    </Link>
  )
}

function ChatLink({ text, isActive, isExpanded }) {
  return (
    <Button
      variant="ghost"
      className={cn(
        "w-full justify-start items-center gap-3 h-9 px-3",
        isActive ? "bg-[#4CAF50] bg-opacity-20 hover:bg-opacity-30" : "hover:bg-gray-800"
      )}
    >
      <span className={cn(
        "text-sm truncate",
        isExpanded ? "opacity-100" : "opacity-0",
        "transition-opacity duration-200",
        isActive && "text-[#4CAF50]"
      )}>
        {text}
      </span>
    </Button>
  )
} 