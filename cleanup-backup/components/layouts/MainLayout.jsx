"use client";

import { useState } from "react";
import { Settings, ChevronLeft } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import AssistanceInquiry from "@/components/AssistanceInquiry";
import { useSidebar } from "@/hooks/use-sidebar";

export default function MainLayout({ children }) {
  const { state, setState } = useSidebar();

  return (
    <SidebarProvider defaultOpen={state === "expanded"} onOpenChange={(open) => setState(open ? "expanded" : "collapsed")}>
      <div className="flex min-h-screen">
        <Sidebar>
          <SidebarHeader className="flex items-center justify-between px-3 py-2">
            <AssistanceInquiry onClick={() => console.log("New inquiry")} />
            <button
              onClick={() => setState(state === "expanded" ? "collapsed" : "expanded")}
              className="p-1 rounded-md hover:bg-[#2A2A2A] transition-colors"
            >
              <ChevronLeft
                className={`h-4 w-4 text-white/70 transition-transform duration-300 ${
                  state === "collapsed" ? "rotate-180" : ""
                }`}
              />
            </button>
          </SidebarHeader>
          <SidebarContent>
            {/* Your sidebar content here */}
          </SidebarContent>
          <SidebarFooter>
            <button className="flex w-full items-center gap-2 rounded-md p-2 text-sm text-white/70 transition-colors hover:bg-[#2A2A2A] hover:text-white">
              <Settings className="h-4 w-4" />
              <span>Settings</span>
            </button>
          </SidebarFooter>
        </Sidebar>
        <main className="flex-1 bg-[#121212]">
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
} 