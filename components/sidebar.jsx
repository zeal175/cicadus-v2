"use client"

import {
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Bookmark,
  FileText,
  Settings,
  Search,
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
      <div className="p-4 flex items-center justify-between">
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
      <nav className="flex-1 px-4 space-y-2">
        <SidebarLink href="/new-chat" icon={<MessageSquare />} text="New Chat" isExpanded={state === 'expanded'} />
        <SidebarLink href="/saved-papers" icon={<Bookmark />} text="Saved Papers" isExpanded={state === 'expanded'} />
        <SidebarLink href="/notes" icon={<FileText />} text="Notes" isExpanded={state === 'expanded'} />
      </nav>
      <div className="p-4">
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
        className="w-full justify-start items-center gap-4 hover:bg-gray-800"
      >
        {icon}
        <span className={cn(isExpanded ? "opacity-100" : "opacity-0", "transition-opacity duration-200")}>
          {text}
        </span>
      </Button>
    </Link>
  )
} 