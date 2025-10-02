"use client";

import { useState } from "react";
import { Settings, ChevronLeft, Home, Microscope, GraduationCap, FileText, Users, Briefcase } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import AssistanceInquiry from "@/components/AssistanceInquiry";
import { useSidebar } from "@/hooks/use-sidebar";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";

export default function MainLayout({ children }) {
  const { state, setState } = useSidebar();
  const { user } = useAuth();

  const navigationItems = [
    { href: "/", label: "Home", icon: Home },
    { href: "/micro-tasks", label: "Micro-Tasks", icon: Briefcase },
    { href: "/applications", label: "My Applications", icon: FileText },
    { href: "/labs", label: "My Labs", icon: Microscope },
    { href: "/profile", label: "Profile", icon: Settings },
  ];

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
            <nav className="space-y-1 p-2">
              {navigationItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link key={item.href} href={item.href}>
                    <Button
                      variant="ghost"
                      className="w-full justify-start text-white/70 hover:text-white hover:bg-[#2A2A2A]"
                    >
                      <Icon className="h-4 w-4 mr-2" />
                      {state === "expanded" && <span>{item.label}</span>}
                    </Button>
                  </Link>
                );
              })}
            </nav>
          </SidebarContent>
          <SidebarFooter>
            <div className="p-2">
              <div className="text-xs text-white/50 mb-2">
                {user?.email}
              </div>
              <Button
                variant="ghost"
                className="w-full justify-start text-white/70 hover:text-white hover:bg-[#2A2A2A]"
                onClick={() => {
                  // Add logout functionality here
                  window.location.href = '/api/auth/logout';
                }}
              >
                <Settings className="h-4 w-4 mr-2" />
                {state === "expanded" && <span>Sign Out</span>}
              </Button>
            </div>
          </SidebarFooter>
        </Sidebar>
        <main className="flex-1 bg-[#121212]">
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
} 