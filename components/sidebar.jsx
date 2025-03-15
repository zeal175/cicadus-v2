"use client"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"

export function Sidebar({ className }) {
  return (
    <div className={cn("pb-12 w-64 bg-[#2d2d2d] h-screen flex flex-col", className)}>
      <div className="flex-1 space-y-4 py-4">
        <div className="px-3 py-2">
          <h2 className="mb-2 px-4 text-lg font-semibold tracking-tight text-white">
            Chats
          </h2>
          <div className="space-y-1">
            <Button
              variant="ghost"
              className="w-full justify-start text-white hover:bg-[#404040] "
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mr-2 h-4 w-4 text-sm"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              New Chat
            </Button>
          </div>
        </div>
        <div className="px-3 py-2 flex-1">
          <h2 className="mb-2 px-4 text-lg font-semibold tracking-tight text-white">
            Recent
          </h2>
          <ScrollArea className="h-[calc(100vh-200px)] scrollbar-none ">
            <div className="space-y-1 pr-2">
              {/* You can map through recent chats here */}
              <Button
                variant="ghost"
                className="w-full justify-start font-normal text-white text-sm hover:bg-[#404040] "
              >
                Previous Chat 1
              </Button>
              {/* Add more buttons as needed */}
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  )
} 