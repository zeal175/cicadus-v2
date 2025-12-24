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
  ChevronDown,
  ChevronUp,
  FolderOpen,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { useSidebar } from "@/contexts/SidebarContext"
import { useEffect, useState, useCallback } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { chatService } from "@/lib/chatService"
import { usePathname, useRouter } from "next/navigation"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/hooks/use-toast"

export function Sidebar({ className }) {
  const { state, toggle } = useSidebar()
  const { user } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const [conversations, setConversations] = useState([])
  const [projects, setProjects] = useState([])
  const [expandedProjects, setExpandedProjects] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [loadingRetryCount, setLoadingRetryCount] = useState(0)
  const [createProjectDialogOpen, setCreateProjectDialogOpen] = useState(false)
  const [newProjectName, setNewProjectName] = useState("")
  const [newProjectDescription, setNewProjectDescription] = useState("")
  const [creatingProject, setCreatingProject] = useState(false)
  // Get current project from pathname
  const currentProjectId = pathname?.match(/\/project\/([^/]+)/)?.[1]
  const currentProject = projects.find(p => p.id === currentProjectId)
  
  // Auto-expand current project on mount and when pathname changes
  useEffect(() => {
    if (currentProjectId && !expandedProjects.has(currentProjectId)) {
      setExpandedProjects(prev => new Set([...prev, currentProjectId]));
    }
  }, [currentProjectId]);
  

  const loadData = useCallback(async () => {
    if (!user) return;
    
    try {
      setLoading(true);
      setError(null);
      
      // Load both projects and conversations in parallel
      const [projectsData, conversationsData] = await Promise.all([
        chatService.getProjectsWithConversations(),
        chatService.getConversations()
      ]);
      
      if (!Array.isArray(conversationsData)) {
        throw new Error("Invalid conversations data");
      }
      if (!Array.isArray(projectsData)) {
        throw new Error("Invalid projects data");
      }
      
      setProjects(projectsData);
      setConversations(conversationsData);
      setLoadingRetryCount(0);
      
      // Auto-expand all projects by default so they're all visible
      if (projectsData.length > 0) {
        setExpandedProjects(new Set(projectsData.map(p => p.id)));
      }
      
      // Also ensure current project is expanded if we're on a project page
      const currentPath = pathname || '';
      const projectMatch = currentPath.match(/\/project\/([^/]+)/);
      if (projectMatch) {
        setExpandedProjects(prev => new Set([...prev, projectMatch[1]]));
      }
    } catch (error) {
      console.error("Error loading data:", error);
      setError("Failed to load data");
      
      if (loadingRetryCount < 3) {
        const timeout = Math.pow(2, loadingRetryCount) * 1000;
        setTimeout(() => {
          setLoadingRetryCount(prev => prev + 1);
          loadData();
        }, timeout);
      }
    } finally {
      setLoading(false);
    }
  }, [user, loadingRetryCount, pathname]);

  // Load data when user changes
  useEffect(() => {
    if (user) {
      loadData();
    } else {
      setConversations([]);
      setProjects([]);
      setLoading(false);
      setError(null);
    }
  }, [user, loadData]);

  // Handle new chat creation
  const handleNewChat = async (projectId = null) => {
    try {
      const newConv = await chatService.createConversation('New Chat', projectId);
      if (projectId) {
        router.push(`/project/${projectId}/chat/${newConv.id}`);
      } else {
        router.push(`/chat/${newConv.id}`);
      }
      // Reload conversations to show the new one
      await loadData();
    } catch (error) {
      console.error('Error creating new chat:', error);
      toast({
        title: "Error",
        description: "Failed to create new chat",
        variant: "destructive",
      });
    }
  };

  // Handle project creation
  const handleCreateProject = async () => {
    if (!newProjectName.trim()) {
      toast({
        title: "Error",
        description: "Project name is required",
        variant: "destructive",
      });
      return;
    }

    setCreatingProject(true);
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
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to create project');
      }

      const result = await response.json();
      
      // Reload data
      await loadData();
      
      // Don't navigate - keep user in sidebar, just expand the new project
      setExpandedProjects(prev => new Set([...prev, result.project.id]));
      
      setNewProjectName("");
      setNewProjectDescription("");
      setCreateProjectDialogOpen(false);
      
      toast({
        title: "Success",
        description: "Project created successfully",
      });
    } catch (err) {
      console.error('Error creating project:', err);
      toast({
        title: "Error",
        description: err.message || "Failed to create project",
        variant: "destructive",
      });
    } finally {
      setCreatingProject(false);
    }
  };

  // Toggle project expansion
  const toggleProject = (projectId) => {
    setExpandedProjects(prev => {
      const newSet = new Set(prev);
      if (newSet.has(projectId)) {
        newSet.delete(projectId);
      } else {
        newSet.add(projectId);
      }
      return newSet;
    });
  };

  // Group conversations by project
  // Only conversations WITHOUT a project_id should appear in regular chats
  const conversationsByProject = {};
  const regularConversations = [];
  
  conversations.forEach(conv => {
    // Explicitly check for project_id - only include in regular chats if project_id is null, undefined, or empty
    const hasProjectId = conv.project_id && conv.project_id !== null && conv.project_id !== '';
    
    if (hasProjectId) {
      // This conversation belongs to a project - add it to the project's conversations
      if (!conversationsByProject[conv.project_id]) {
        conversationsByProject[conv.project_id] = [];
      }
      conversationsByProject[conv.project_id].push(conv);
    } else {
      // This conversation has no project_id - it's a regular chat
      regularConversations.push(conv);
    }
  });

  return (
    <div
      className={cn(
        "relative h-screen bg-[#171717] text-white transition-all duration-300 ease-in-out flex flex-col border-r border-white/10 z-[60]",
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
          className="hover:bg-white/10"
          onClick={toggle}
        >
          {state === "expanded" ? <ChevronLeft /> : <ChevronRight />}
        </Button>
      </div>

      {/* Fixed Top Navigation - New Chat Button */}
      <div className="px-2 shrink-0">
        <Button
          variant="ghost"
          className="w-full justify-start items-center gap-3 hover:bg-white/10 h-9 px-3 mb-2 rounded-md"
          onClick={() => handleNewChat()}
        >
          <Plus className="h-4 w-4 flex-shrink-0" />
          <span className={cn(
            "text-sm truncate",
            state === 'expanded' ? "opacity-100" : "opacity-0",
            "transition-opacity duration-200"
          )}>
            New chat
          </span>
        </Button>
      </div>

      {/* Scrollable Projects and Conversations */}
      <div className="mt-4 flex-1 overflow-y-auto min-h-0">
        {loading ? (
          <div className="flex items-center justify-center py-4">
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-lime-500"></div>
          </div>
        ) : error ? (
          <div className="px-4 py-2 text-sm text-red-500">
            {error}
            <button 
              onClick={loadData}
              className="ml-2 text-lime-500 hover:text-lime-400"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* Projects Section - Always visible when expanded */}
            {state === 'expanded' && (
              <div className="px-2 space-y-1">
                {/* New Project Button - Hidden for now */}
                {/* <Dialog open={createProjectDialogOpen} onOpenChange={setCreateProjectDialogOpen}>
                  <DialogTrigger asChild>
                    <Button
                      variant="ghost"
                      className="w-full justify-start items-center gap-3 hover:bg-white/10 h-9 px-3 rounded-md"
                    >
                      <div className="relative">
                        <FolderOpen className="h-4 w-4" />
                        <Plus className="h-3 w-3 absolute -top-1 -right-1" />
                      </div>
                      <span className="text-sm">New project</span>
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="bg-[#1E1E1E] border-[#DDD]/20 text-white">
                    <DialogHeader>
                      <DialogTitle>Create New Project</DialogTitle>
                      <DialogDescription className="text-white/60">
                        Create a new knowledge base project for organizing your papers.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div className="space-y-2">
                        <Label htmlFor="project-name">Project Name</Label>
                        <Input
                          id="project-name"
                          value={newProjectName}
                          onChange={(e) => setNewProjectName(e.target.value)}
                          placeholder="e.g., My Research Project"
                          className="bg-[#0A0A0A] border-[#DDD]/20 text-white"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="project-description">Description (Optional)</Label>
                        <Textarea
                          id="project-description"
                          value={newProjectDescription}
                          onChange={(e) => setNewProjectDescription(e.target.value)}
                          placeholder="Brief description of this project"
                          className="bg-[#0A0A0A] border-[#DDD]/20 text-white"
                          rows={3}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button
                        variant="outline"
                        onClick={() => setCreateProjectDialogOpen(false)}
                        className="border-[#DDD]/20"
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={handleCreateProject}
                        disabled={creatingProject || !newProjectName.trim()}
                        className="bg-lime-500 text-black hover:bg-lime-400"
                      >
                        {creatingProject ? "Creating..." : "Create Project"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog> */}

                {/* Projects List - Collapsible */}
                {projects.length > 0 && (
                  <div className="space-y-1">
                    {projects.map((project) => {
                      const isActive = currentProjectId === project.id;
                      const isExpanded = expandedProjects.has(project.id);
                      const projectConversations = conversationsByProject[project.id] || [];
                      
                      return (
                        <Collapsible
                          key={project.id}
                          open={isExpanded}
                          onOpenChange={(open) => {
                            if (open) {
                              setExpandedProjects(prev => new Set([...prev, project.id]));
                            } else {
                              setExpandedProjects(prev => {
                                const newSet = new Set(prev);
                                newSet.delete(project.id);
                                return newSet;
                              });
                            }
                          }}
                        >
                          <CollapsibleTrigger asChild>
                            <Button
                              variant="ghost"
                              className={cn(
                                "w-full justify-between items-center gap-2 h-9 px-3 rounded-md",
                                isActive ? "bg-lime-500/20 hover:bg-lime-500/30" : "hover:bg-white/10"
                              )}
                            >
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <FolderOpen className="h-4 w-4 flex-shrink-0" />
                                <span className="text-sm truncate flex-1 text-left">
                                  {project.name}
                                </span>
                                {projectConversations.length > 0 && (
                                  <span className="text-xs text-gray-400 flex-shrink-0">
                                    {projectConversations.length}
                                  </span>
                                )}
                              </div>
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4 flex-shrink-0" />
                              ) : (
                                <ChevronRight className="h-4 w-4 flex-shrink-0" />
                              )}
                            </Button>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <div className="ml-4 space-y-1 pl-2 border-l border-white/10 mt-1">
                              {projectConversations.length === 0 ? (
                                <div className="px-4 py-1 text-xs text-gray-500">
                                  No chats yet
                                </div>
                              ) : (
                                projectConversations.map((conv) => {
                                  const isConvActive = pathname === `/project/${project.id}/chat/${conv.id}`;
                                  return (
                                    <ChatLink
                                      key={conv.id}
                                      text={conv.title || "New Chat"}
                                      href={`/project/${project.id}/chat/${conv.id}`}
                                      isExpanded={true}
                                      isActive={isConvActive}
                                    />
                                  );
                                })
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="w-full justify-start h-8 px-3 text-xs text-gray-400 hover:text-white hover:bg-white/10 rounded-md"
                                onClick={() => handleNewChat(project.id)}
                              >
                                <Plus className="h-3 w-3 mr-2" />
                                New chat
                              </Button>
                            </div>
                          </CollapsibleContent>
                        </Collapsible>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Regular Chats Section (conversations without project) */}
            {regularConversations.length > 0 && state === 'expanded' && (
              <div className="mt-4 px-2 space-y-1">
                <div className="px-4 py-2 text-sm font-medium text-gray-400">
                  Regular Chats
                </div>
                {regularConversations.map((conv) => {
                  const isConvActive = pathname === `/chat/${conv.id}`;
                  return (
                    <ChatLink
                      key={conv.id}
                      text={conv.title || "New Chat"}
                      href={`/chat/${conv.id}`}
                      isExpanded={state === 'expanded'}
                      isActive={isConvActive}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Fixed Settings Section */}
      <div className="mt-auto px-2 pb-4 shrink-0">
        <SidebarLink href="/settings" icon={<Settings />} text="Settings" isExpanded={state === 'expanded'} />
      </div>
    </div>
  );
}

function SidebarLink({ href, icon, text, isExpanded }) {
  return (
    <Link href={href}>
      <Button
        variant="ghost"
        className="w-full justify-start items-center gap-3 hover:bg-white/10 h-9 px-3 rounded-md"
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

function ChatLink({ text, href, isActive, isExpanded }) {
  return (
    <Link href={href}>
      <Button
        variant="ghost"
        className={cn(
          "w-full justify-start items-center gap-3 h-9 px-3 rounded-md",
          isActive ? "bg-lime-500/20 hover:bg-lime-500/30" : "hover:bg-white/10"
        )}
      >
        <MessageSquare className="h-4 w-4 flex-shrink-0" />
        <span className={cn(
          "text-sm truncate",
          isExpanded ? "opacity-100" : "opacity-0",
          "transition-opacity duration-200",
          isActive && "text-lime-400"
        )}>
          {text}
        </span>
      </Button>
    </Link>
  )
} 