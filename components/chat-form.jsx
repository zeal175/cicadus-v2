"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { chatService } from "@/lib/chatService";
import {
  Menu,
  ArrowDown,
  Settings,
  FilePenLine,
  User,
  Bot,
  ShieldCheck,
  Share,
  X,
} from "lucide-react";
import { InlineMath, BlockMath } from 'react-katex';
import 'katex/dist/katex.min.css';
import "../styles/animations.css";
import MessageList from "@/components/MessageList";
import {
  ArrowUp,
  Square,
  MoreHorizontal as MoreHorizontalIcon,
  Trash2 as Trash2Icon,
  LogOut as LogOutIcon,
  Paperclip as PaperclipIcon,
  Clipboard,
  ThumbsUp,
  ThumbsDown,
  Check,
  Brain,
  DiamondPlus,
  Layout,
  Mic,
  Plus,
  FileText,
  Clock,
  Upload,
  Download,
  ChevronsUpDown,
  CircleArrowUp,
  Info,
  ChevronRight,
  TrendingUp,
  GitCompare,
  FolderOpen,
  Pin,
  PinOff,
  MessageSquare,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CircularProgress } from "@/components/ui/circular-progress";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { formatErrorForDisplay } from "@/lib/errorMessages";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import ReactMarkdown from "react-markdown";
import { TypingAnimation } from "@/components/typing-animation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import CitationTreePopup from "@/components/citationTree/citationTreePopup";
import CitationGraphView from "@/components/citationGraph/citationGraphView";
import { LogosBetaTag } from "@/components/logos/LogosMark";
import PDFUpload from "@/components/PDFUpload";
import ProjectFileUpload from "@/components/ProjectFileUpload";
import InlineOnboarding from "@/components/InlineOnboarding";
import ShareDialog from "@/components/ShareDialog";
import { CITATION_TREE_HIDDEN } from "@/lib/featureFlags";
import { readDevBillingMode } from "@/lib/devBillingMode";
import { getBrowserTimeZoneHeader } from "@/lib/billing/clientTimezone";

/** Project chat page wraps us in flex-1 min-h-0 below a header — must use h-full, not h-screen, or scrolling breaks. */
export function ChatForm({ projectId: propProjectId = null, conversationId: propConversationId = null }) {
  const isEmbeddedProjectChat = Boolean(propProjectId && propConversationId);
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [currentConversationId, setCurrentConversationId] = useState(propConversationId);
  const [conversationWasNew, setConversationWasNew] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const prevIsGeneratingRef = useRef(false);
  const [currentMessageId, setCurrentMessageId] = useState(null);
  const [error, setError] = useState(null);
  const [usageLimitInfo, setUsageLimitInfo] = useState(null);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [fileContent, setFileContent] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState(null);
  const [showCitationPopup, setShowCitationPopup] = useState(false);
  const [citationTreeData, setCitationTreeData] = useState(null);

  const [isLoadingTree, setIsLoadingTree] = useState(false);
  const [citationId, setCitationId] = useState(null);
  const [treePopupOpen, setTreePopupOpen] = useState(false);
  const [selectedCitationId, setSelectedCitationId] = useState(null);
  const [selectedCitationData, setSelectedCitationData] = useState(null);
  /** citation_jobs.id (UUID) for graph KB + PDF URL — not the tree `pdf_…` id */
  const [selectedCitationJobId, setSelectedCitationJobId] = useState(null);
  const [thinkingPhase, setThinkingPhase] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [activeDropdownId, setActiveDropdownId] = useState(null);
  const [isResearch, setIsResearch] = useState(false);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [hasMoreContentBelow, setHasMoreContentBelow] = useState(false);
  const [isResponding, setIsResponding] = useState(false);
  const [showPDFUpload, setShowPDFUpload] = useState(false);
  const [activeJobIds, setActiveJobIds] = useState([]);
  const [completedJobIds, setCompletedJobIds] = useState([]);
  const [processingLock, setProcessingLock] = useState(false);
  const [projects, setProjects] = useState([]);
  const [expandedProjects, setExpandedProjects] = useState(new Set());
  const [createProjectDialogOpen, setCreateProjectDialogOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDescription, setNewProjectDescription] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState(propProjectId);
  const [projectConversations, setProjectConversations] = useState([]);
  const [projectDetails, setProjectDetails] = useState(null);
  const [loadingProject, setLoadingProject] = useState(false);
  const [showProjectFileUpload, setShowProjectFileUpload] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [mode, setMode] = useState('research'); // Mode switcher state: 'chat' | 'research' | 'zen'
  const [zenModeProjectId, setZenModeProjectId] = useState(null); // Selected project for zen mode
  const [projectPapers, setProjectPapers] = useState([]); // Papers in selected project
  const [projectOverviewTab, setProjectOverviewTab] = useState('discovery');
  const [selectedLogosPaperIds, setSelectedLogosPaperIds] = useState(new Set());
  const [logosNetworkGraph, setLogosNetworkGraph] = useState(null);
  const [buildingLogosNetwork, setBuildingLogosNetwork] = useState(false);
  const [showAddSavedPapersDialog, setShowAddSavedPapersDialog] = useState(false);
  const [availableSavedPapers, setAvailableSavedPapers] = useState([]);
  const [loadingSavedPapers, setLoadingSavedPapers] = useState(false);
  const [selectedSavedPaperIds, setSelectedSavedPaperIds] = useState(new Set());
  const [addingSavedPapers, setAddingSavedPapers] = useState(false);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [renameConversationId, setRenameConversationId] = useState(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [showWelcomeMessage, setShowWelcomeMessage] = useState(false);
  const [userProfile, setUserProfile] = useState(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  /** From GET /api/billing/entitlement (live mode only for label). */
  const [billingEntitlement, setBillingEntitlement] = useState(null);
  /** Dev UI: see `lib/devBillingMode.js` — "live" uses real entitlement; "free"|"pro" only override sidebar label. */
  const [devBillingMode, setDevBillingMode] = useState("live");
  /** Shown on each server 403 generation-limit (dismissible; opens again on next exhaustion). */
  const [quotaExhaustionModalOpen, setQuotaExhaustionModalOpen] = useState(false);

  const hasActiveResearchJobRef = useRef(false);
  const prevHasActiveResearchJobRef = useRef(false);
  /** True from Enter until the user/assistant thread is safe to reload from the DB. */
  const inFlightSubmitRef = useRef(false);
  const isGeneratingRef = useRef(false);
  const skipNextConversationLoadRef = useRef(false);
  const inFlightConversationIdRef = useRef(null);

  // Use propProjectId if provided, otherwise use selectedProjectId state
  const activeProjectId = propProjectId || selectedProjectId;

  // Track active project details for header display fallback
  const activeProjectDetails = activeProjectId
    ? projectDetails || projects.find((project) => project.id === activeProjectId) || null
    : null;

  // Sync propConversationId with state
  // Only sync if we're actually on a conversation page (not just project overview)
  useEffect(() => {
    if (inFlightSubmitRef.current || isGeneratingRef.current) return;
    if (propConversationId && propConversationId !== currentConversationId) {
      // Only set if we're in a conversation route, not just project overview
      if (propConversationId) {
        setCurrentConversationId(propConversationId);
      }
    } else if (!propConversationId && currentConversationId && propProjectId) {
      // If we're on a project page but no conversationId in URL, clear the conversation
      // This happens when navigating from /project/[id]/chat/[convId] to /project/[id]
      setCurrentConversationId(null);
      setMessages([]);
    }
  }, [propConversationId, propProjectId]);

  // Ensure project overview is visible when a project is selected from sidebar/navigation
  // without an explicit conversation route.
  useEffect(() => {
    if (inFlightSubmitRef.current || isGeneratingRef.current) return;
    if (activeProjectId && !propConversationId) {
      setCurrentConversationId(null);
      setMessages([]);
    }
  }, [activeProjectId, propConversationId]);

  useEffect(() => {
    if (!activeProjectId) return;
    setMode("zen");
    setZenModeProjectId(activeProjectId);
  }, [activeProjectId]);

  const { user, loading: authLoading, signOut } = useAuth();

  const router = useRouter();
  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const dropZoneRef = useRef(null);
  
  // Project cache for performance
  const projectCache = useRef(new Map());
  const projectCacheTimestamp = useRef(new Map());
  const PROJECT_CACHE_DURATION = 5 * 60 * 1000; // 5 minutes


  // Handle Page Visibility API to ensure thinking animations continue properly
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        // Tab became visible - check if we have any thinking messages that need to continue
        const thinkingMessages = messages.filter(msg => msg.isThinking);
        if (thinkingMessages.length > 0) {
          console.log('🔄 Tab became visible, found thinking messages:', thinkingMessages.length);
          // Ensure loading states are active for thinking messages
          setIsGenerating(true);
          setIsLoading(true);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [messages]);

  // Periodic check to ensure thinking state persists
  useEffect(() => {
    const thinkingMessages = messages.filter(msg => msg.isThinking);
    if (thinkingMessages.length > 0 && (!isGenerating || !isLoading)) {
      console.log('🔄 Found thinking messages, ensuring loading states are active');
      setIsGenerating(true);
      setIsLoading(true);
    }
  }, [messages, isGenerating, isLoading]);

  // Fetch user profile and check if new user
  useEffect(() => {
    if (!user || authLoading) return;
    
    const fetchUserProfile = async () => {
      try {
        const response = await fetch('/api/user/profile');
        if (response.ok) {
          const profile = await response.json();
          setUserProfile(profile);
          
          // Check if user is new: created within last 24 hours, no jobs created, first login
          if (profile) {
            const createdAt = new Date(profile.created_at);
            const now = new Date();
            const hoursSinceCreation = (now - createdAt) / (1000 * 60 * 60);
            const isNewUser = hoursSinceCreation < 24 && 
                             (!profile.first_job_created_at || profile.total_jobs_count === 0) &&
                             !localStorage.getItem('welcome_shown');
            
            if (isNewUser) {
              setShowWelcomeMessage(true);
              // Hide welcome after 5 seconds
              setTimeout(() => {
                setShowWelcomeMessage(false);
                localStorage.setItem('welcome_shown', 'true');
              }, 5000);
            }
          }
        }
      } catch (error) {
        console.error('Error fetching user profile:', error);
      }
    };
    
    fetchUserProfile();
  }, [user, authLoading]);

  useEffect(() => {
    setDevBillingMode(readDevBillingMode());
  }, []);

  useEffect(() => {
    if (!user || authLoading) {
      setBillingEntitlement(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/billing/entitlement", {
          credentials: "include",
          headers: { ...getBrowserTimeZoneHeader() },
        });
        const data = await res.json().catch(() => null);
        if (cancelled || !data || data.error) return;
        setBillingEntitlement(data);
        if (typeof data.freeResearchRemaining === "number" && data.freeResearchRemaining > 0) {
          setUsageLimitInfo(null);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, authLoading]);

  useEffect(() => {
    const onBillingUpdated = () => {
      if (!user || authLoading) return;
      (async () => {
        try {
          const res = await fetch("/api/billing/entitlement", {
            credentials: "include",
            headers: { ...getBrowserTimeZoneHeader() },
          });
          const data = await res.json().catch(() => null);
          if (data && !data.error) {
            setBillingEntitlement(data);
            if (typeof data.freeResearchRemaining === "number" && data.freeResearchRemaining > 0) {
              setUsageLimitInfo(null);
            }
          }
        } catch {
          /* ignore */
        }
      })();
    };
    window.addEventListener("cicadus-billing-updated", onBillingUpdated);
    return () => window.removeEventListener("cicadus-billing-updated", onBillingUpdated);
  }, [user, authLoading]);

  // Refresh billing entitlement after a generation finishes so free-tier counts stay accurate
  useEffect(() => {
    if (prevIsGeneratingRef.current && !isGenerating && user && !authLoading) {
      (async () => {
        try {
          const res = await fetch("/api/billing/entitlement", {
            credentials: "include",
            headers: { ...getBrowserTimeZoneHeader() },
          });
          const data = await res.json().catch(() => null);
          if (data && !data.error) {
            setBillingEntitlement(data);
            if (typeof data.freeResearchRemaining === "number" && data.freeResearchRemaining > 0) {
              setUsageLimitInfo(null);
            }
          }
        } catch {
          /* ignore */
        }
      })();
    }
    prevIsGeneratingRef.current = isGenerating;
  }, [isGenerating, user, authLoading]);

  useEffect(() => {
    if (!usageLimitInfo?.resetAt) {
      setQuotaExhaustionModalOpen(false);
    }
  }, [usageLimitInfo?.resetAt]);

  const isResearchQuotaExhaustedRaw = useMemo(() => {
    if (mode !== "research") return false;
    const ent = billingEntitlement;
    if (!ent || ent.isGuest || ent.subscribed) return false;
    if (devBillingMode !== "live") return false;
    const exhaustedFromEnt = (Number(ent.freeResearchRemaining) || 0) <= 0;
    const exhaustedFromApi = Boolean(usageLimitInfo?.resetAt);
    return exhaustedFromEnt || exhaustedFromApi;
  }, [mode, devBillingMode, billingEntitlement, usageLimitInfo?.resetAt]);

  const hasActiveResearchJob = useMemo(() => {
    const activeFromMessages = messages.some((m) => {
      if (m.jobType !== "research") return false;
      const st = m.jobStatus;
      if (st === "complete" || st === "failed" || st === "cancelled") return false;
      return true;
    });
    if (activeFromMessages) return true;
    const pendingPlaceholder = messages.some(
      (m) =>
        m.isPlaceholder &&
        m.isThinking &&
        m.jobType !== "citation_tree" &&
        m.jobType !== "chat" &&
        (m.jobType === "research" || m.jobType == null) &&
        m.jobStatus !== "complete" &&
        m.jobStatus !== "failed" &&
        m.jobStatus !== "cancelled"
    );
    if (pendingPlaceholder) return true;
    if (isGenerating && isResearch) return true;
    return false;
  }, [messages, isGenerating, isResearch]);

  const researchComposerQuotaLocked = useMemo(
    () => isResearchQuotaExhaustedRaw && !hasActiveResearchJob,
    [isResearchQuotaExhaustedRaw, hasActiveResearchJob]
  );

  useEffect(() => {
    hasActiveResearchJobRef.current = hasActiveResearchJob;
  }, [hasActiveResearchJob]);

  useEffect(() => {
    const prev = prevHasActiveResearchJobRef.current;
    prevHasActiveResearchJobRef.current = hasActiveResearchJob;
    if (mode !== "research" || devBillingMode !== "live") return;
    const ent = billingEntitlement;
    if (!ent || ent.isGuest || ent.subscribed) return;
    if (prev && !hasActiveResearchJob && isResearchQuotaExhaustedRaw) {
      setQuotaExhaustionModalOpen(true);
    }
  }, [
    hasActiveResearchJob,
    isResearchQuotaExhaustedRaw,
    mode,
    devBillingMode,
    billingEntitlement,
  ]);

  // Check onboarding status
  useEffect(() => {
    const checkOnboardingStatus = async () => {
      if (!user || authLoading || onboardingChecked) return;

      try {
        const response = await fetch('/api/user/onboarding-status');
        if (response.ok) {
          const data = await response.json();
          console.log('📋 Onboarding status:', data);
          // Show onboarding if onboarding_completed is false or null
          const shouldShow = data.onboarding_completed === false || data.onboarding_completed === null;
          console.log('📋 Should show onboarding:', shouldShow);
          setShowOnboarding(shouldShow);
          setOnboardingChecked(true);
        } else {
          console.warn('⚠️ Failed to fetch onboarding status, defaulting to show');
          // If API fails, assume onboarding not completed
          setShowOnboarding(true);
          setOnboardingChecked(true);
        }
      } catch (error) {
        console.error('❌ Error checking onboarding status:', error);
        // On error, show onboarding to be safe
        setShowOnboarding(true);
        setOnboardingChecked(true);
      }
    };

    if (user && !authLoading) {
      checkOnboardingStatus();
    }
  }, [user, authLoading, onboardingChecked]);

  useEffect(() => {
    if (!user && !authLoading) {
      router.push('/login');
      return;
    }

    if (user && !authLoading) {
      const loadInitialData = async () => {
        try {
          // If propConversationId is provided, load that specific conversation
          // But only if we're not in a project context OR if the conversation belongs to the project
          if (propConversationId) {
            console.log(`📂 Loading conversation from prop: ${propConversationId}`);
            try {
              const msgs = await chatService.getConversation(propConversationId);
              
              // Check if conversation belongs to the current project (if in project context)
              if (propProjectId) {
                const conv = msgs && msgs.length > 0 ? msgs[0] : null;
                if (conv && conv.project_id !== propProjectId) {
                  // Conversation doesn't belong to this project, don't load it
                  console.log(`⚠️ Conversation ${propConversationId} doesn't belong to project ${propProjectId}, showing project list instead`);
                  setCurrentConversationId(null);
                  setMessages([]);
                  // Load conversations list for context
                  const convs = await loadConversations();
                  setConversations(convs || []);
                  return;
                }
              }
              
              if (inFlightSubmitRef.current || isGeneratingRef.current) {
                setConversationWasNew(false);
                const convs = await loadConversations();
                setConversations(convs || []);
                return;
              }

              setMessages(msgs || []);
              setCurrentConversationId(propConversationId);
              setConversationWasNew(false);
              
              // Load conversations list for context
              const convs = await loadConversations();
              setConversations(convs || []);
              return;
            } catch (err) {
              console.error('Error loading conversation from prop:', err);
              // Fall through to normal loading
            }
          }
          
          console.log("🔄 Loading initial conversations...");
          const convs = await loadConversations();

          if (inFlightSubmitRef.current || isGeneratingRef.current) {
            setConversations(convs || []);
            setConversationWasNew(false);
            return;
          }

          // If we're in a project context but no conversationId is provided, just show the list
          // Don't auto-create or auto-load any conversation
          if (propProjectId && !propConversationId) {
            console.log("📂 Project context without conversationId - showing project list");
            setConversations(convs || []);
            setCurrentConversationId(null);
            setMessages([]);
            return;
          }

          if (!convs || convs.length === 0) {
            // Only auto-create if we're NOT in a project context
            // In project context, user should explicitly create a chat
            if (!propProjectId) {
              console.log("📝 No conversations found, creating new one...");
              const newConv = await chatService.createConversation('New Chat', null);
              setConversations([newConv]);
              setCurrentConversationId(newConv.id);
              setMessages([]);
              setConversationWasNew(true);
              setCitationId(null);
            } else {
              // In project context, just show empty state
              setConversations([]);
              setCurrentConversationId(null);
              setMessages([]);
            }
          } else {
            // Get saved conversation ID from localStorage (only if not in project context)
            const savedConversationId = !propProjectId ? localStorage.getItem('currentConversationId') : null;

            // Check if the saved conversation still exists
            const savedConversationExists = savedConversationId &&
              convs.some(conv => conv.id === savedConversationId);

            // Use saved conversation or latest one
            const conversationId = savedConversationExists ? savedConversationId : convs[0].id;

            console.log(`📂 Loading conversation: ${conversationId}`);
            setConversations(convs);
            setCurrentConversationId(conversationId);

            try {
              const msgs = await chatService.getConversation(conversationId);

              if (inFlightSubmitRef.current || isGeneratingRef.current) {
                setConversationWasNew(false);
                return;
              }

              // Restore thinking state from localStorage for this conversation
              const thinkingStateKey = `thinking_state_${conversationId}`;
              const savedThinkingState = localStorage.getItem(thinkingStateKey);

              if (savedThinkingState) {
                try {
                  const thinkingData = JSON.parse(savedThinkingState);
                  console.log('🔄 Restoring thinking state:', thinkingData);
                  console.log('🔄 Progress data:', {
                    progress: thinkingData.progress,
                    progressMessage: thinkingData.progressMessage,
                    type: typeof thinkingData.progress
                  });

                  // Ensure we have a placeholder message for thinking state
                  let restoredMsgs = msgs;
                  const existingPlaceholder = msgs.find(msg => msg.id === thinkingData.placeholderId);
                  
                  if (!existingPlaceholder && thinkingData.isThinking) {
                    // Create a new placeholder message if it doesn't exist
                    const placeholderMsg = {
                      id: thinkingData.placeholderId,
                      role: 'assistant',
                      content: '',
                      isThinking: true,
                      jobStatus: thinkingData.jobStatus,
                      processingTime: thinkingData.processingTime,
                      jobType: thinkingData.jobType,
                      progress: thinkingData.progress,
                      progressMessage: thinkingData.progressMessage,
                      conversation_id: conversationId
                    };
                    restoredMsgs = [...msgs, placeholderMsg];
                    console.log('🔄 Created missing placeholder message:', placeholderMsg);
                    console.log('🔄 Placeholder progress:', {
                      progress: placeholderMsg.progress,
                      progressMessage: placeholderMsg.progressMessage,
                      type: typeof placeholderMsg.progress
                    });
                  } else if (existingPlaceholder) {
                    // Update existing placeholder with thinking state
                    restoredMsgs = msgs.map(msg => {
                      if (msg.id === thinkingData.placeholderId) {
                        return {
                          ...msg,
                          isThinking: thinkingData.isThinking,
                          jobStatus: thinkingData.jobStatus,
                          processingTime: thinkingData.processingTime,
                          jobType: thinkingData.jobType,
                          progress: thinkingData.progress,
                          progressMessage: thinkingData.progressMessage
                        };
                      }
                      return msg;
                    });
                    console.log('🔄 Updated existing placeholder with progress:', {
                      progress: thinkingData.progress,
                      progressMessage: thinkingData.progressMessage
                    });
                  }

                  setMessages((prev) => {
                    if (prev.some((m) => m.isThinking || m.isPlaceholder)) return prev;
                    return restoredMsgs;
                  });
                  
                  // Set loading states to ensure UI shows thinking animation
                  if (thinkingData.isThinking) {
                    setIsGenerating(true);
                    isGeneratingRef.current = true;
                    setIsLoading(true);
                    setConversationWasNew(false);
                    console.log('🔄 Set loading states for thinking animation');
                  }

                  // If there's an active thinking state, resume polling
                  if (thinkingData.isThinking && thinkingData.jobId) {
                    console.log('🔄 Resuming polling for job:', thinkingData.jobId);
                    
                    // First, fetch current job status to get real progress
                    fetchCurrentJobStatus(thinkingData.jobId, thinkingData.placeholderId, thinkingData.userQuery, conversationId)
                      .catch(error => {
                        console.error('❌ Error fetching current job status:', error);
                      });
                    
                    // Then start polling
                    setTimeout(() => {
                      resumeJobPolling(thinkingData.jobId, thinkingData.placeholderId, thinkingData.userQuery, conversationId);
                    }, 100);
                  }
                } catch (parseError) {
                  console.error('❌ Error parsing thinking state:', parseError);
                  setMessages((prev) => {
                    if (prev.some((m) => m.isThinking || m.isPlaceholder)) return prev;
                    return msgs;
                  });
                }
              } else {
                setMessages((prev) => {
                  if (prev.some((m) => m.isThinking || m.isPlaceholder)) return prev;
                  return msgs;
                });
              }

              setConversationWasNew(msgs.length === 0 && !savedThinkingState);
            } catch (msgError) {
              console.error("❌ Error loading messages:", msgError);
              if (inFlightSubmitRef.current || isGeneratingRef.current) {
                setConversationWasNew(false);
                return;
              }
              setError("Failed to load conversation messages. Please try refreshing the page.");
              setMessages([]);
              setConversationWasNew(true);
            }
          }
        } catch (error) {
          console.error("❌ Error in initial data load:", error);
          if (inFlightSubmitRef.current || isGeneratingRef.current) {
            setConversationWasNew(false);
            return;
          }
          setError("Failed to load conversations. Please try refreshing the page.");
          // Create a new conversation as fallback
          try {
            const newConv = await chatService.createConversation();
            setConversations([newConv]);
            setCurrentConversationId(newConv.id);
            setMessages([]);
            setConversationWasNew(true);
            setCitationId(null);
          } catch (fallbackError) {
            console.error("❌ Fallback creation failed:", fallbackError);
            setError("Unable to start a new conversation. Please refresh the page.");
          }
        }
      };

      loadInitialData();
    }
  }, [user?.id, authLoading, propProjectId, propConversationId]);

  // Load projects
  useEffect(() => {
    if (user && !authLoading) {
      const loadProjects = async () => {
        try {
          const projectsData = await chatService.getProjectsWithConversations();
          if (Array.isArray(projectsData)) {
            setProjects(projectsData);
          }
        } catch (error) {
          console.error("Error loading projects:", error);
        }
      };
      loadProjects();
    }
  }, [user, authLoading]);

  // Load project papers when a project is selected (for zen mode and project overview)
  const loadProjectPapers = async (projectId) => {
    try {
      const response = await fetch(`/api/projects/${projectId}`);
      if (response.ok) {
        const result = await response.json();
        const papers = result.project?.papers || [];
        const paperList = papers.map((pp) => pp.paper).filter(Boolean);
        setProjectPapers(paperList);
        return paperList;
      }
      return [];
    } catch (error) {
      console.error("Error loading project papers:", error);
      return [];
    }
  };

  // Load available saved papers (not already in project)
  const loadAvailableSavedPapers = async () => {
    if (!activeProjectId) return;
    
    setLoadingSavedPapers(true);
    try {
      const response = await fetch('/api/saved-papers');
      if (!response.ok) {
        throw new Error('Failed to fetch saved papers');
      }
      const result = await response.json();
      const allPapers = result.papers || [];
      
      // Get papers already in project
      const projectPaperIds = new Set((projectDetails?.papers || []).map(pp => pp.savedPaperId));
      
      // Filter out papers already in project
      const available = allPapers.filter(p => !projectPaperIds.has(p.id));
      setAvailableSavedPapers(available);
    } catch (err) {
      console.error('Error loading available saved papers:', err);
      toast({
        title: "Error",
        description: "Failed to load saved papers",
        variant: "destructive",
      });
    } finally {
      setLoadingSavedPapers(false);
    }
  };

  // Toggle saved paper selection
  const handleToggleSavedPaper = (paperId) => {
    setSelectedSavedPaperIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(paperId)) {
        newSet.delete(paperId);
      } else {
        newSet.add(paperId);
      }
      return newSet;
    });
  };

  const handleToggleLogosPaper = (paperId) => {
    setSelectedLogosPaperIds(prev => {
      const next = new Set(prev);
      if (next.has(paperId)) {
        next.delete(paperId);
      } else {
        next.add(paperId);
      }
      return next;
    });
  };

  const handleBuildLogosNetwork = async () => {
    if (!activeProjectId || selectedLogosPaperIds.size < 2) {
      toast({
        title: "Select at least two papers",
        description: "Logos needs two or more papers to build a shared-citation canvas.",
        variant: "destructive",
      });
      return;
    }

    setBuildingLogosNetwork(true);
    try {
      const response = await fetch(`/api/projects/${activeProjectId}/logos-canvas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedPaperIds: Array.from(selectedLogosPaperIds) }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to build Logos canvas');
      }
      const result = await response.json();
      setLogosNetworkGraph(result.graph);
      toast({
        title: "Logos canvas ready",
        description: "Shared citations now bridge your selected papers.",
      });
    } catch (err) {
      console.error('Error building Logos canvas:', err);
      toast({
        title: "Canvas Failed",
        description: err.message || "Failed to build Logos canvas",
        variant: "destructive",
      });
    } finally {
      setBuildingLogosNetwork(false);
    }
  };

  useEffect(() => {
    if (!activeProjectId || projectPapers.length === 0) {
      setSelectedLogosPaperIds(new Set());
      return;
    }
    setSelectedLogosPaperIds((prev) => {
      const currentIds = new Set(projectPapers.map((paper) => paper.id).filter(Boolean));
      const kept = new Set([...prev].filter((id) => currentIds.has(id)));
      if (kept.size === 0) return currentIds;
      return kept;
    });
  }, [activeProjectId, projectPapers]);

  // Add selected saved papers to project
  const handleAddSelectedSavedPapers = async () => {
    if (selectedSavedPaperIds.size === 0 || !activeProjectId) {
      toast({
        title: "No papers selected",
        description: "Please select at least one paper to add",
        variant: "destructive",
      });
      return;
    }

    setAddingSavedPapers(true);
    const paperIdsArray = Array.from(selectedSavedPaperIds);
    let successCount = 0;
    let errorCount = 0;

    try {
      // Add papers sequentially to avoid overwhelming the server
      for (const savedPaperId of paperIdsArray) {
        try {
          const response = await fetch(`/api/projects/${activeProjectId}/papers`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              savedPaperId,
              relevanceScore: 3
            })
          });

          if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Failed to add paper');
          }
          successCount++;
        } catch (err) {
          errorCount++;
          console.error('Error adding paper:', err);
        }
      }

      // Refresh project data
      if (activeProjectId) {
        projectCache.current.delete(activeProjectId);
        projectCacheTimestamp.current.delete(activeProjectId);
        setLoadingProject(true);
        try {
          const [projectResponse] = await Promise.all([
            fetch(`/api/projects/${activeProjectId}`),
          ]);
          if (projectResponse.ok) {
            const projectResult = await projectResponse.json();
            setProjectDetails(projectResult.project);
            if (projectResult.project?.papers) {
              setProjectPapers(projectResult.project.papers.map((pp) => pp.paper).filter(Boolean));
            }
            projectCache.current.set(activeProjectId, {
              project: projectResult.project,
              conversations: projectConversations
            });
            projectCacheTimestamp.current.set(activeProjectId, Date.now());
          }
        } catch (err) {
          console.error('Error refreshing project:', err);
        } finally {
          setLoadingProject(false);
        }
      }

      setSelectedSavedPaperIds(new Set());
      setShowAddSavedPapersDialog(false);
      
      if (errorCount === 0) {
        toast({
          title: "Success",
          description: `${successCount} paper${successCount > 1 ? 's' : ''} added to project`,
        });
      } else {
        toast({
          title: "Partial success",
          description: `${successCount} paper${successCount > 1 ? 's' : ''} added, ${errorCount} failed`,
          variant: successCount > 0 ? "default" : "destructive",
        });
      }
    } catch (err) {
      console.error('Error adding saved papers:', err);
      toast({
        title: "Error",
        description: err.message || "Failed to add papers",
        variant: "destructive",
      });
    } finally {
      setAddingSavedPapers(false);
    }
  };

  // Load project conversations when a project is selected (with caching)
  useEffect(() => {
    if (activeProjectId && user && !authLoading) {
      const loadProjectData = async () => {
        // Check cache first
        const cachedProject = projectCache.current.get(activeProjectId);
        const cacheTime = projectCacheTimestamp.current.get(activeProjectId);
        const now = Date.now();
        
        if (cachedProject && cacheTime && (now - cacheTime) < PROJECT_CACHE_DURATION) {
          // Use cached data
          setProjectDetails(cachedProject.project);
          setProjectConversations(cachedProject.conversations);
          // Load papers from cached project
          if (cachedProject.project?.papers) {
            setProjectPapers(cachedProject.project.papers.map((pp) => pp.paper).filter(Boolean));
          }
          setLoadingProject(false);
          return;
        }

        setLoadingProject(true);
        try {
          const [projectResponse, conversationsData] = await Promise.all([
            fetch(`/api/projects/${activeProjectId}`),
            chatService.getConversationsByProject(activeProjectId)
          ]);

          let projectData = null;
          if (projectResponse.ok) {
            const projectResult = await projectResponse.json();
            projectData = projectResult.project;
            setProjectDetails(projectData);
            // Load papers
            if (projectData?.papers) {
              setProjectPapers(projectData.papers.map((pp) => pp.paper).filter(Boolean));
            }
          }

          // Load first message for each conversation to use as description
          const conversationsWithDescriptions = await Promise.all(
            (conversationsData || []).map(async (conv) => {
              try {
                const messages = await chatService.getConversation(conv.id);
                const firstUserMessage = messages.find(m => m.role === 'user');
                return {
                  ...conv,
                  description: firstUserMessage?.content?.substring(0, 150) || null
                };
              } catch (err) {
                console.error(`Error loading messages for conversation ${conv.id}:`, err);
                return { ...conv, description: null };
              }
            })
          );
          
          setProjectConversations(conversationsWithDescriptions);
          
          // Cache the data
          if (projectData) {
            projectCache.current.set(activeProjectId, {
              project: projectData,
              conversations: conversationsWithDescriptions
            });
            projectCacheTimestamp.current.set(activeProjectId, now);
          }
        } catch (error) {
          console.error("Error loading project data:", error);
        } finally {
          setLoadingProject(false);
        }
      };
      loadProjectData();
    } else {
      setProjectDetails(null);
      setProjectConversations([]);
      setProjectPapers([]);
    }
  }, [activeProjectId, user, authLoading]);

  // Load available saved papers when dialog opens
  useEffect(() => {
    if (showAddSavedPapersDialog && activeProjectId) {
      loadAvailableSavedPapers();
      setSelectedSavedPaperIds(new Set());
    }
  }, [showAddSavedPapersDialog, activeProjectId, projectDetails]);

  useEffect(() => {
    if (projectOverviewTab === 'library' && activeProjectId) {
      loadAvailableSavedPapers();
    }
  }, [projectOverviewTab, activeProjectId, projectDetails]);

  useEffect(() => {
    if (currentConversationId && user) {
      if (skipNextConversationLoadRef.current) {
        skipNextConversationLoadRef.current = false;
        return;
      }

      const loadConversationMessages = async () => {
        try {
          console.log(`🔄 Loading messages for conversation: ${currentConversationId}`);
          const msgs = await chatService.getConversation(currentConversationId);

          const keepOptimisticThread = () => {
            const inFlightForThisConversation =
              (inFlightSubmitRef.current || isGeneratingRef.current) &&
              (!inFlightConversationIdRef.current ||
                inFlightConversationIdRef.current === currentConversationId);
            if (inFlightForThisConversation) {
              setConversationWasNew(false);
              return true;
            }
            return false;
          };

          if (keepOptimisticThread()) {
            return;
          }

          const replaceUnlessInFlight = (nextMessages) => {
            setMessages((prev) => {
              if (
                inFlightConversationIdRef.current === currentConversationId &&
                prev.some((m) => m.isThinking || m.isPlaceholder)
              ) {
                return prev;
              }
              return nextMessages;
            });
          };
          
          // Restore thinking state from localStorage for this conversation
          const thinkingStateKey = `thinking_state_${currentConversationId}`;
          const savedThinkingState = localStorage.getItem(thinkingStateKey);

          if (savedThinkingState) {
            try {
              const thinkingData = JSON.parse(savedThinkingState);
              console.log('🔄 Restoring thinking state:', thinkingData);

              // Ensure we have a placeholder message for thinking state
              let restoredMsgs = msgs;
              const existingPlaceholder = msgs.find(msg => msg.id === thinkingData.placeholderId);
              
              if (!existingPlaceholder && thinkingData.isThinking) {
                // Create a new placeholder message if it doesn't exist
                const placeholderMsg = {
                  id: thinkingData.placeholderId,
                  role: 'assistant',
                  content: '',
                  isThinking: true,
                  thinkingPhase: thinkingData.thinkingPhase || 0,
                  progress: thinkingData.progress,
                  progressMessage: thinkingData.progressMessage
                };
                restoredMsgs = [...msgs, placeholderMsg];
              } else if (existingPlaceholder && thinkingData.isThinking) {
                // Update existing placeholder with thinking state
                restoredMsgs = msgs.map(msg => 
                  msg.id === thinkingData.placeholderId 
                    ? { ...msg, isThinking: true, thinkingPhase: thinkingData.thinkingPhase || 0, progress: thinkingData.progress, progressMessage: thinkingData.progressMessage }
                    : msg
                );
              }

              if (
                thinkingData.isThinking &&
                thinkingData.userQuery &&
                !restoredMsgs.some((m) => m.role === "user" && m.content === thinkingData.userQuery)
              ) {
                restoredMsgs = [
                  {
                    id: `user-restored-${currentConversationId}`,
                    role: "user",
                    content: thinkingData.userQuery,
                    conversation_id: currentConversationId,
                  },
                  ...restoredMsgs,
                ];
              }

              replaceUnlessInFlight(restoredMsgs);
              
              // Restore loading states if thinking
              if (thinkingData.isThinking) {
                setIsGenerating(true);
                isGeneratingRef.current = true;
                setIsLoading(true);
                setCurrentMessageId(thinkingData.placeholderId);
                setConversationWasNew(false);
              } else {
                replaceUnlessInFlight(msgs);
                setIsGenerating(false);
                isGeneratingRef.current = false;
                setIsLoading(false);
                setConversationWasNew(msgs.length === 0);
              }
            } catch (parseError) {
              console.error('❌ Error parsing thinking state:', parseError);
              replaceUnlessInFlight(msgs);
              setConversationWasNew(msgs.length === 0);
            }
          } else {
            replaceUnlessInFlight(msgs);
            setConversationWasNew(msgs.length === 0);
          }

          // Scroll to bottom after loading
          setTimeout(() => {
            scrollToBottom(true);
          }, 100);
        } catch (error) {
          console.error("❌ Error loading conversation messages:", error);
          if (inFlightSubmitRef.current || isGeneratingRef.current) {
            setConversationWasNew(false);
            return;
          }
          setError("Failed to load messages. Please try refreshing the page.");
          setMessages([]);
          setConversationWasNew(true);
        }
      };

      loadConversationMessages();
    }
  }, [currentConversationId, user?.id]);

  useEffect(() => {
    if (!currentConversationId && !inFlightSubmitRef.current && !isGeneratingRef.current) {
      setConversationWasNew(true);
    }
  }, [currentConversationId]);

  // Clear completed jobs when starting a new conversation
  useEffect(() => {
    if (conversationWasNew) {
      clearCompletedJobs();
    }
  }, [conversationWasNew]);

  useEffect(() => {
    isGeneratingRef.current = isGenerating;
    if (!isGenerating) {
      inFlightSubmitRef.current = false;
      inFlightConversationIdRef.current = null;
    }
  }, [isGenerating]);

  useEffect(() => {
    let phaseTimer;

    if (isGenerating) {
      setThinkingPhase(0);

      phaseTimer = setInterval(() => {
        setThinkingPhase(prev => {
          const newPhase = prev < 2 ? prev + 1 : prev;
          return newPhase;
        });
      }, 2000); // Change phase every 2 seconds
    }

    return () => {
      if (phaseTimer) clearInterval(phaseTimer);
    };
  }, [isGenerating]);

  useEffect(() => {
    if (currentMessageId && (!isGenerating ||
      (messages.find(m => m.id === currentMessageId)?.content.length > 500))) {
      setCurrentMessageId(null);
    }
  }, [currentMessageId, isGenerating, messages]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = container;
      const isNearBottom = scrollHeight - scrollTop - clientHeight < 100;
      const hasMoreContent = scrollHeight > clientHeight && !isNearBottom;
      
      setShowScrollButton(!isNearBottom);
      setHasMoreContentBelow(hasMoreContent);
    };

    // Initial check
    handleScroll();
    
    container.addEventListener('scroll', handleScroll);
    return () => container.removeEventListener('scroll', handleScroll);
  }, [messages.length]); // Re-check when messages change

  useEffect(() => {
    if (currentConversationId) {
      localStorage.setItem('currentConversationId', currentConversationId);
    }
  }, [currentConversationId]);

  // Listen for citation tree show events
  useEffect(() => {
    const handleShowCitationTree = (event) => {
      const { id, tree, jobId, paperKnowledgeBase } = event.detail || {};
      console.log('🌳 Received showCitationTree event:', { id, tree, jobId });

      if (tree) {
        setSelectedCitationId(id);
        // Merge job result fields when dispatched separately (e.g. legacy callers)
        let merged = tree;
        if (paperKnowledgeBase && typeof paperKnowledgeBase === "object") {
          merged = { ...merged, paperKnowledgeBase };
        }
        if (jobId && typeof jobId === "string" && !merged.citationJobUuid) {
          merged = { ...merged, citationJobUuid: jobId };
        }
        setSelectedCitationJobId(jobId || merged.citationJobUuid || null);
        setSelectedCitationData(merged);
        setCitationTreeData(merged);
        setCitationId(id);
        setTreePopupOpen(true);
      }
    };

    window.addEventListener('showCitationTree', handleShowCitationTree);

    return () => {
      window.removeEventListener('showCitationTree', handleShowCitationTree);
    };
  }, []);

  // Function to track active jobs and prevent duplicate processing
  const addActiveJob = (jobId) => {
    setActiveJobIds(prev => {
      if (!prev.includes(jobId)) {
        const newArray = [...prev, jobId];
        console.log('📝 Added active job:', jobId, 'Total active jobs:', newArray.length);
        return newArray;
      }
      return prev;
    });
  };

  const removeActiveJob = (jobId) => {
    setActiveJobIds(prev => {
      const newArray = prev.filter(id => id !== jobId);
      console.log('📝 Removed active job:', jobId, 'Remaining active jobs:', newArray.length);
      return newArray;
    });
  };

  const isJobActive = (jobId) => {
    return activeJobIds.includes(jobId);
  };

  const isJobCompleted = (jobId) => {
    return completedJobIds.includes(jobId);
  };

  const markJobCompleted = (jobId) => {
    setCompletedJobIds(prev => {
      if (!prev.includes(jobId)) {
        const newArray = [...prev, jobId];
        console.log('✅ Marked job as completed:', jobId, 'Total completed jobs:', newArray.length);
        return newArray;
      }
      return prev;
    });
  };

  const clearCompletedJobs = () => {
    setCompletedJobIds([]);
    console.log('🧹 Cleared all completed jobs');
  };

  // Safe job processing with global lock to prevent race conditions
  const safeProcessJob = async (jobId, processFunction) => {
    if (processingLock) {
      console.log('🔒 Processing lock active, skipping job:', jobId);
      return;
    }

    if (isJobCompleted(jobId)) {
      console.log('⚠️ Job already completed, skipping:', jobId);
      return;
    }

    if (isJobActive(jobId)) {
      console.log('⚠️ Job already active, skipping:', jobId);
      return;
    }

    setProcessingLock(true);
    addActiveJob(jobId);

    try {
      await processFunction();
    } finally {
      setProcessingLock(false);
    }
  };

  // Function to fetch current job status and update progress immediately
  const fetchCurrentJobStatus = async (jobId, placeholderId, userQuery, conversationId) => {
    try {
      console.log('🔄 Fetching current job status for:', jobId);
      const res = await fetch(`/api/citation-jobs/status/${jobId}`);
      if (!res.ok) throw new Error(`Status HTTP ${res.status}`);
      const job = await res.json();

      console.log('📊 Current job status:', job.status, 'Processing time:', job.processingTimeMs);
      
      // Update the message with current job status immediately
      setMessages(prev => prev.map(m =>
        m.id === placeholderId
          ? { ...m, jobStatus: job.status, processingTime: job.processingTimeMs, jobType: job.jobType, progress: job.progress, progressMessage: job.progressMessage, isThinking: true }
          : m
      ));

      // Set isResearch to true if this is a research job
      console.log(`🔍 Job type detection: jobType=${job.jobType}, isResearch=${isResearch}`);
      if (job.jobType === 'research') {
        console.log(`✅ Setting isResearch to true for research job`);
        setIsResearch(true);
      } else {
        console.log(`❌ Job is not a research job, jobType=${job.jobType}`);
      }
      
      // Update localStorage with current status
      const thinkingStateKey = `thinking_state_${conversationId}`;
      localStorage.setItem(thinkingStateKey, JSON.stringify({
        isThinking: true,
        jobId: jobId,
        placeholderId: placeholderId,
        userQuery: userQuery,
        jobStatus: job.status,
        processingTime: job.processingTimeMs,
        jobType: job.jobType,
        progress: job.progress,
        progressMessage: job.progressMessage
      }));
      
      console.log('✅ Updated job status and progress immediately');
    } catch (error) {
      console.error('❌ Error fetching current job status:', error);
    }
  };

  // Function to resume job polling after tab switch
  const resumeJobPolling = async (jobId, placeholderId, userQuery, conversationId) => {
    console.log(`🔄 Resuming polling for job ${jobId}`);

    // Check if job is already completed
    if (isJobCompleted(jobId)) {
      console.log('⚠️ Job already completed, skipping duplicate polling:', jobId);
      return;
    }

    // Check if job is already being processed
    if (isJobActive(jobId)) {
      console.log('⚠️ Job already being processed, skipping duplicate polling:', jobId);
      return;
    }

    // Add job to active tracking
    addActiveJob(jobId);

    const pollIntervalMs = 2000;
    const maxPolls = 450; // ~15 minutes for research jobs

    const pollUntilComplete = async () => {
      let polls = 0;
      let partialResearchRendered = false;
      const startTime = Date.now();
      const maxPollTime = 5 * 60 * 1000; // 5 minutes max
      
      // Ensure thinking state is properly set at the start
      setMessages(prev => prev.map(m => 
        m.id === placeholderId 
          ? { ...m, isThinking: true, jobStatus: 'processing' }
          : m
      ));
      setIsGenerating(true);
      setIsLoading(true);
      
      while (polls < maxPolls) {
        // Check if we've been polling too long
        if (Date.now() - startTime > maxPollTime) {
          console.error('❌ Polling timeout after 5 minutes');
          const timeoutMsg = processChatResponse({ content: 'Request timed out. Please try again.' });
          setMessages(prev => prev.map(m => m.id === placeholderId ? { ...timeoutMsg, isThinking: false } : m));
          setCurrentMessageId(timeoutMsg.id);
          setIsGenerating(false);
          setIsLoading(false);
          const thinkingStateKey = `thinking_state_${conversationId}`;
          localStorage.removeItem(thinkingStateKey);
          return;
        }
        try {
          const res = await fetch(`/api/citation-jobs/status/${jobId}`);
          if (!res.ok) throw new Error(`Status HTTP ${res.status}`);
          const job = await res.json();

          if (
            !partialResearchRendered &&
            job.status === 'processing' &&
            job.partial &&
            job.jobType === 'research' &&
            job.result?.metadata?.isPartial &&
            Array.isArray(job.result?.essentialPapers) &&
            job.result.essentialPapers.length > 0
          ) {
            partialResearchRendered = true;
            const partialMsg = await processResearchResponse(job.result, userQuery, jobId);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === placeholderId
                  ? {
                      ...partialMsg,
                      id: placeholderId,
                      isThinking: false,
                      researchPartial: true,
                      jobStatus: job.status,
                      jobType: job.jobType,
                      progress: job.progress,
                      progressMessage: job.progressMessage,
                      processingTime: job.processingTimeMs
                    }
                  : m
              )
            );
            setIsResearch(true);
          }

          // Update the thinking message with job status for progress tracking
          console.log(`📊 Updating job status: ${job.status}, processingTime: ${job.processingTimeMs}ms, jobType: ${job.jobType}, progress: ${job.progress}% (type: ${typeof job.progress}), progressMessage: ${job.progressMessage}`);
          console.log(`📊 Job result structure:`, {
            hasResult: !!job.result,
            hasEssentialPapers: !!(job.result?.essentialPapers),
            hasAdditionalPapers: !!(job.result?.additionalPapers),
            hasLegacyPapers: !!(job.result?.papers),
            essentialCount: job.result?.essentialPapers?.length || 0,
            additionalCount: job.result?.additionalPapers?.length || 0,
            legacyPapersLength: job.result?.papers?.length || 0,
            resultKeys: job.result ? Object.keys(job.result) : []
          });
          
          // Keep spinner until partial research renders or job finishes; after partial, keep showing content with progress
          setMessages((prev) =>
            prev.map((m) =>
              m.id === placeholderId
                ? {
                    ...m,
                    jobStatus: job.status,
                    processingTime: job.processingTimeMs,
                    jobType: job.jobType,
                    progress: job.progress,
                    progressMessage: job.progressMessage,
                    isThinking: partialResearchRendered ? false : true
                  }
                : m
            )
          );
          
          // Ensure loading states remain active during polling
          if (job.status !== 'complete' && job.status !== 'error') {
            setIsGenerating(true);
            setIsLoading(true);
          }

        // Save thinking state to localStorage
        const thinkingStateKey = `thinking_state_${conversationId}`;
        localStorage.setItem(thinkingStateKey, JSON.stringify({
          isThinking: true,
          jobId: jobId,
          placeholderId: placeholderId,
          userQuery: userQuery,
          jobStatus: job.status,
          processingTime: job.processingTimeMs,
          jobType: job.jobType
        }));
        
        // Force re-render to ensure thinking animation persists
        console.log('🔄 Forcing thinking state persistence for job:', jobId);

          // Check if job is complete
          if (job.status === 'complete') {
            // Double-check if job was already completed to prevent race conditions
            if (isJobCompleted(jobId)) {
              console.log('⚠️ Job already completed by another process, stopping polling:', jobId);
              removeActiveJob(jobId);
              return;
            }

            console.log('🎉 Job completed!', {
              jobType: job.jobType,
              hasResult: !!job.result,
              resultKeys: job.result ? Object.keys(job.result) : []
            });

            // Mark job as completed immediately to prevent duplicate processing
            markJobCompleted(jobId);

            // Handle research jobs
            if (job.jobType === 'research') {
              // REVAMPED: Check for new structure (essentialPapers/additionalPapers) or legacy (papers)
              // Accept structure if EITHER essentialPapers OR additionalPapers exists as arrays
              const hasEssentialPapers = Array.isArray(job.result?.essentialPapers);
              const hasAdditionalPapers = Array.isArray(job.result?.additionalPapers);
              const hasNewStructure = hasEssentialPapers || hasAdditionalPapers;
              const hasLegacyStructure = Array.isArray(job.result?.papers);
              
              // Debug logging
              console.log('🔍 Checking research result structure:', {
                hasResult: !!job.result,
                hasEssentialPapers,
                hasAdditionalPapers,
                hasNewStructure,
                hasLegacyStructure,
                essentialCount: job.result?.essentialPapers?.length ?? 'N/A',
                additionalCount: job.result?.additionalPapers?.length ?? 'N/A',
                legacyCount: job.result?.papers?.length ?? 'N/A',
                resultKeys: job.result ? Object.keys(job.result) : []
              });
              
              if (hasNewStructure || hasLegacyStructure) {
                console.log('📊 Research job completed with papers, processing results:', {
                  hasEssentialPapers,
                  hasAdditionalPapers,
                  hasLegacyPapers: hasLegacyStructure,
                  essentialCount: job.result?.essentialPapers?.length || 0,
                  additionalCount: job.result?.additionalPapers?.length || 0,
                  legacyCount: job.result?.papers?.length || 0
                });
                const finalMsg = await processResearchResponse(job.result, userQuery, jobId);
                setMessages(prev => prev.map(m => m.id === placeholderId ? { ...finalMsg, isThinking: false } : m));
                setCurrentMessageId(finalMsg.id);
                setIsGenerating(false);
                setIsLoading(false);
                setIsResearch(true);
                await chatService.saveMessage(conversationId, finalMsg.content, finalMsg.role);

                // Clear thinking state from localStorage
                localStorage.removeItem(thinkingStateKey);
                // Mark job as completed and remove from active tracking
                markJobCompleted(jobId);
                removeActiveJob(jobId);
                return;
              } else {
                console.error('❌ Research job completed but no papers found:', {
                  result: job.result,
                  resultType: typeof job.result,
                  hasResult: !!job.result,
                  resultKeys: job.result ? Object.keys(job.result) : [],
                  essentialPapersType: typeof job.result?.essentialPapers,
                  additionalPapersType: typeof job.result?.additionalPapers,
                  papersType: typeof job.result?.papers
                });
                // Still stop polling even if no papers
                const errorMsg = processChatResponse({ content: 'Research completed but no papers were found. Please try a different search.' });
                setMessages(prev => prev.map(m => m.id === placeholderId ? { ...errorMsg, isThinking: false } : m));
                setCurrentMessageId(errorMsg.id);
                setIsGenerating(false);
                setIsLoading(false);
                localStorage.removeItem(thinkingStateKey);
                // Mark job as completed and remove from active tracking
                markJobCompleted(jobId);
                removeActiveJob(jobId);
                return;
              }
            }
          }

          if (job.status === 'complete' && job.jobType === 'chat' && job.result?.content) {
            const finalMsg = processChatResponse({ content: job.result.content });
            setMessages(prev => prev.map(m => m.id === placeholderId ? { ...finalMsg, isThinking: false } : m));
            setCurrentMessageId(finalMsg.id);
            setIsGenerating(false);
            setIsLoading(false);
            setIsResearch(false);
            await chatService.saveMessage(conversationId, finalMsg.content, finalMsg.role);

            // Clear thinking state from localStorage
            localStorage.removeItem(thinkingStateKey);
            // Remove job from active tracking
            removeActiveJob(jobId);
            return;
          }

          if (job.status === 'complete' && job.jobType === 'citation_tree' && job.result?.citationTree) {
            const finalMsg = {
              id: placeholderId,
              role: "assistant",
              content: `✅ Citation tree for "${job.title}" is ready! Found ${job.result?.totalCitations || 0} citations.`,
              conversation_id: conversationId,
              contentType: "citationTree",
              intent: "citationTree",
              tree: job.result.citationTree
            };

            setMessages(prev => prev.map(m => m.id === placeholderId ? { ...finalMsg, isThinking: false } : m));
            setCurrentMessageId(finalMsg.id);
            setIsGenerating(false);
            setIsLoading(false);
            setIsResearch(false);

            // Set citation tree data to show the 'Show Tree' button
            if (job.result.citationTree && typeof job.result.citationTree === 'object') {
              setCitationTreeData(job.result.citationTree);
              setCitationId(job.result.citationTree.id || job.id);
            } else {
              console.error('❌ Invalid citation tree data:', job.result.citationTree);
            }

            // Dispatch global event for MessageItem components to update
            window.dispatchEvent(new CustomEvent('citationTreeCompleted', {
              detail: {
                tree: job.result.citationTree,
                title: job.title,
                jobId: job.jobId
              }
            }));

            await chatService.saveMessage(conversationId, finalMsg.content, finalMsg.role);

            // Clear thinking state from localStorage
            localStorage.removeItem(thinkingStateKey);
            // Remove job from active tracking
            removeActiveJob(jobId);
            return;
          }

          if (job.status === 'error') {
            const jobTypeText = job.jobType === 'research' ? 'Research' :
              job.jobType === 'chat' ? 'Chat' :
                job.jobType === 'citation_tree' ? 'Citation tree' : 'Job';
            const errMsg = processChatResponse({ content: job.error || `${jobTypeText} processing failed. Please try again.` });
            setMessages(prev => prev.map(m => m.id === placeholderId ? { ...errMsg, isThinking: false } : m));
            setCurrentMessageId(errMsg.id);
            setIsGenerating(false);
            setIsLoading(false);

            // Clear thinking state from localStorage
            localStorage.removeItem(thinkingStateKey);
            // Remove job from active tracking
            removeActiveJob(jobId);
            return;
          }
        } catch (error) {
          console.log(`⚠️ Polling error:`, error);
        }
        polls += 1;
        console.log(`⏳ Polling ${polls}/${maxPolls}`);
        await new Promise(r => setTimeout(r, pollIntervalMs));
      }

      console.log(`⏰ Polling timeout reached after ${polls} polls (${(polls * pollIntervalMs) / 1000}s). Job may still be running.`);

      // Final check to see if job completed during the last poll
      try {
          const finalRes = await fetch(`/api/citation-jobs/status/${jobId}`);
          if (finalRes.ok) {
            const finalJob = await finalRes.json();
            // REVAMPED: Check for new structure (essentialPapers/additionalPapers) or legacy (papers)
            const hasEssentialPapers = Array.isArray(finalJob.result?.essentialPapers);
            const hasAdditionalPapers = Array.isArray(finalJob.result?.additionalPapers);
            const hasNewStructure = hasEssentialPapers || hasAdditionalPapers;
            const hasLegacyStructure = Array.isArray(finalJob.result?.papers);
            
            if (finalJob.status === 'complete' && finalJob.jobType === 'research' && (hasNewStructure || hasLegacyStructure)) {
              console.log('📊 Job completed during final check, processing results:', finalJob.result);
              const finalMsg = await processResearchResponse(finalJob.result, userQuery, jobId);
              setMessages(prev => prev.map(m => m.id === placeholderId ? { ...finalMsg, isThinking: false } : m));
              setCurrentMessageId(finalMsg.id);
              setIsGenerating(false);
              setIsLoading(false);
              setIsResearch(true);
              await chatService.saveMessage(currentConversationId, finalMsg.content, finalMsg.role);

              // Clear thinking state from localStorage
              const thinkingStateKey = `thinking_state_${currentConversationId}`;
              localStorage.removeItem(thinkingStateKey);
              return;
            }
          }
      } catch (finalError) {
        console.log('Final check failed:', finalError);
      }

      const timeoutMsg = processChatResponse({ content: 'Still working on your request. Please wait a bit longer or try again.' });
      setMessages(prev => prev.map(m => m.id === placeholderId ? { ...timeoutMsg, isThinking: false } : m));
      setCurrentMessageId(timeoutMsg.id);
      setIsGenerating(false);
      setIsLoading(false);

      // Clear thinking state from localStorage
      const thinkingStateKey = `thinking_state_${conversationId}`;
      localStorage.removeItem(thinkingStateKey);
      // Remove job from active tracking
      removeActiveJob(jobId);
    };

    pollUntilComplete();
  };

  const loadConversations = async () => {
    try {
      console.log("🔄 Loading conversations...");
      setError(null);
      const data = await chatService.getConversations();
      if (!data || !Array.isArray(data)) {
        throw new Error("Invalid conversations data received");
      }
      setConversations(data);
      return data;
    } catch (error) {
      console.error("❌ Error loading conversations:", error);
      setError("Failed to load conversations. Please try refreshing the page.");
      return [];
    }
  };

  // Handle new chat creation within a project
  const handleNewChat = async (projectId = null) => {
    try {
      const newConv = await chatService.createConversation('New Chat', projectId);
      if (projectId) {
        // Invalidate cache for this project since we added a new conversation
        projectCache.current.delete(projectId);
        projectCacheTimestamp.current.delete(projectId);
        
        // Reload project conversations
        const conversationsData = await chatService.getConversationsByProject(projectId);
        const conversationsWithDescriptions = await Promise.all(
          (conversationsData || []).map(async (conv) => {
            try {
              const messages = await chatService.getConversation(conv.id);
              const firstUserMessage = messages.find(m => m.role === 'user');
              return {
                ...conv,
                description: firstUserMessage?.content?.substring(0, 150) || null
              };
            } catch (err) {
              return { ...conv, description: null };
            }
          })
        );
        setProjectConversations(conversationsWithDescriptions);
        
        // Update cache with new data
        const cachedProject = projectCache.current.get(projectId);
        if (cachedProject) {
          projectCache.current.set(projectId, {
            ...cachedProject,
            conversations: conversationsWithDescriptions
          });
          projectCacheTimestamp.current.set(projectId, Date.now());
        }
        
        // Navigate to the new conversation
        router.push(`/project/${projectId}/chat/${newConv.id}`);
      } else {
        setCurrentConversationId(newConv.id);
        setMessages([]);
        setSelectedProjectId(null);
        const convs = await loadConversations();
        setConversations(convs || []);
      }
    } catch (error) {
      console.error('Error creating new chat:', error);
      toast({
        title: "Error",
        description: "Failed to create new chat",
        variant: "destructive",
      });
    }
  };

  // Handle project selection
  const handleProjectClick = (projectId) => {
    // Only change the main content area, keep sidebar untouched
    // Show the list of chats for this project, don't navigate to any chat
    if (selectedProjectId === projectId) {
      // If clicking the same project, deselect it
      setSelectedProjectId(null);
      setCurrentConversationId(null);
      setMessages([]);
      // Navigate back to base project view (no chat)
      router.push(`/project/${projectId}`);
    } else {
      // Select the project (main content will change to show chat list)
      setSelectedProjectId(projectId);
      setCurrentConversationId(null);
      setMessages([]);
      // Navigate to project view (no chat selected)
      router.push(`/project/${projectId}`);
    }
    // Don't clear cache - let it be used if available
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
      
      // Reload projects
      const projectsData = await chatService.getProjectsWithConversations();
      if (Array.isArray(projectsData)) {
        setProjects(projectsData);
        setExpandedProjects(prev => new Set([...prev, result.project.id]));
      }
      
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

  const createNewChat = async () => {
    // Check if a "New Chat" already exists (with no messages)
    const existingNewChat = conversations.find(
      (conv) => (conv.title === "New Chat" || !conv.title) && currentConversationId === conv.id && messages.length === 0
    );

    if (existingNewChat) {
      console.warn("A new chat already exists.");
      return;
    }

    try {
      const conversation = await chatService.createConversation();
      setConversations(prev => [conversation, ...prev]);
      setCurrentConversationId(conversation.id);
      setMessages([]);
      setConversationWasNew(true);
      setCitationId(null);
    } catch (error) {
      console.error("Error creating conversation:", error);
    }
  };


  const deleteConversation = async (conversationId) => {
    try {
      // Find which project this conversation belongs to before deleting
      const convToDelete = conversations.find(c => c.id === conversationId);
      const projectId = convToDelete?.project_id;
      
      await chatService.deleteConversation(conversationId);
      setConversations(prev => prev.filter(conv => conv.id !== conversationId));
      
      // Invalidate cache if conversation belonged to a project
      if (projectId) {
        projectCache.current.delete(projectId);
        projectCacheTimestamp.current.delete(projectId);
      }
      
      if (currentConversationId === conversationId) {
        setCurrentConversationId(null);
        setMessages([]);
        if (!conversationWasNew) {
          await createNewChat();
        }
      }
    } catch (error) {
      console.error('Error deleting conversation:', error);
      toast({
        title: "Error",
        description: "Failed to delete conversation",
        variant: "destructive",
      });
    }
  };

  const pinConversation = async (conversationId) => {
    try {
      await chatService.pinConversation(conversationId);
      setConversations(prev => 
        prev.map(conv => 
          conv.id === conversationId ? { ...conv, pinned: true } : conv
        )
      );
      setActiveDropdownId(null);
      toast({
        title: "Pinned",
        description: "Conversation pinned",
      });
    } catch (error) {
      console.error('Error pinning conversation:', error);
      toast({
        title: "Error",
        description: "Failed to pin conversation",
        variant: "destructive",
      });
    }
  };

  const unpinConversation = async (conversationId) => {
    try {
      await chatService.unpinConversation(conversationId);
      setConversations(prev => 
        prev.map(conv => 
          conv.id === conversationId ? { ...conv, pinned: false } : conv
        )
      );
      setActiveDropdownId(null);
      toast({
        title: "Unpinned",
        description: "Conversation unpinned",
      });
    } catch (error) {
      console.error('Error unpinning conversation:', error);
      toast({
        title: "Error",
        description: "Failed to unpin conversation",
        variant: "destructive",
      });
    }
  };

  const handleRenameClick = (conversationId, currentTitle) => {
    setRenameConversationId(conversationId);
    setRenameTitle(currentTitle || "");
    setRenameDialogOpen(true);
    setActiveDropdownId(null);
  };

  const handleRenameSubmit = async () => {
    if (!renameConversationId || !renameTitle.trim()) {
      toast({
        title: "Error",
        description: "Please enter a valid title",
        variant: "destructive",
      });
      return;
    }

    try {
      await chatService.updateConversationTitle(renameConversationId, renameTitle.trim());
      setConversations(prev => 
        prev.map(conv => 
          conv.id === renameConversationId ? { ...conv, title: renameTitle.trim() } : conv
        )
      );
      setRenameDialogOpen(false);
      setRenameConversationId(null);
      setRenameTitle("");
      toast({
        title: "Renamed",
        description: "Conversation renamed successfully",
      });
    } catch (error) {
      console.error('Error renaming conversation:', error);
      toast({
        title: "Error",
        description: "Failed to rename conversation",
        variant: "destructive",
      });
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      router.push('/login');
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };

  // Define processChatResponse at component level so it can be accessed by polling
  const processChatResponse = (data) => {
    return {
      id: data.id || Date.now().toString(),
      role: "assistant",
      content: data.content?.trim() || "No response received.",
      conversation_id: currentConversationId,
      contentType: "chat",
      papersUsed: data.papersUsed || null, // Include papersUsed for Zen mode citations
      mode: data.mode || null,
      conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
      projectId: data.projectId || null,
    };
  };

  // REVAMPED: Process research response with essential/additional paper structure
  const processResearchResponse = async (data, userQuery = null, jobId = null) => {
    // Helper function to ensure string values
    const ensureString = (value) => {
      if (typeof value === 'string') return value.trim();
      if (typeof value === 'object') return String(value).trim();
      if (value === null || value === undefined) return '';
      return String(value).trim();
    };

    // Helper function to process papers
    const processPaper = (paper) => {
      let authorString;
      if (Array.isArray(paper.authors)) {
        authorString = paper.authors.map(author => {
          if (typeof author === 'string') return author;
          if (typeof author === 'object') {
            const name = [author.given, author.family].filter(Boolean).join(' ');
            return name || 'Unknown Author';
          }
          return 'Unknown Author';
        }).join(', ');
      } else if (typeof paper.authors === 'string') {
        authorString = paper.authors;
      } else if (typeof paper.author === 'string') {
        authorString = paper.author;
      } else if (Array.isArray(paper.author)) {
        authorString = paper.author.map(a => ensureString(a)).join(', ');
      } else {
        authorString = 'Unknown Author';
      }

      return {
        title: ensureString(paper.title) || "Untitled",
        author: authorString,
        year: ensureString(paper.year) || "N/A",
        abstract: ensureString(paper.abstract) || "No abstract available",
        citation: ensureString(paper.citationCount || paper.citation) || "",
        link: ensureString(paper.url || paper.link) || "#",
        source: paper.source,
        publisher: paper.publisher || null,
        publisherFamily: paper.publisherFamily || null,
        quartile: paper.quartile || null,
        scopusIndexed: paper.scopusIndexed || false,
        issn: paper.issn || null,
        venue: paper.venue || paper.journal || paper.containerTitle || null,
        journal: paper.journal || paper.venue || paper.containerTitle || null,
        relevanceScore: paper.valueScore || paper.relevanceScore || 0,
        readingReasons: paper.readingReasons || [],
        actionItems: paper.actionItems || [],
        excerpt: paper.excerpt || null,
        doi: paper.doi || null,
        url: paper.url || paper.link || null,
        arxivId: paper.arxivId || null,
        paperId: paper.paperId || paper.id || null,
        accessibility: paper.accessibility || 'abstract-only',
        position: paper.position || 0,
        connectionType: paper.networkRelevance?.connectionType || 'distant',
        semanticSimilarity: paper.networkRelevance?.semanticAnalysis?.similarity || 0
      };
    };

    // Process essential papers
    const processedEssentialPapers = Array.isArray(data.essentialPapers)
      ? data.essentialPapers.map(processPaper)
      : [];

    // Process additional papers
    const processedAdditionalPapers = Array.isArray(data.additionalPapers)
      ? data.additionalPapers.map(processPaper)
      : [];

    const formattedContent = {
      query: userQuery || data.query,
      essentialPapers: processedEssentialPapers,
      additionalPapers: processedAdditionalPapers,
      summary: data.summary || {
        title: `Your ${processedEssentialPapers.length} Essential Papers`,
        declaration: `I've analyzed ${processedEssentialPapers.length + processedAdditionalPapers.length} papers and selected these ${processedEssentialPapers.length} as your starting point for what to read and how to use each paper.`,
        authority: `Start with these papers.`,
        totalPapers: data.metadata?.paperCount || processedEssentialPapers.length + processedAdditionalPapers.length,
        essentialCount: processedEssentialPapers.length,
        additionalCount: processedAdditionalPapers.length
      },
      intentSignature: data.intentSignature || {},
      querySignals: data.querySignals || data.metadata?.querySignals || data.searchMetadata?.querySignals,
      searchMetadata: data.searchMetadata,
      metadata: data.metadata,
      jobId: jobId || null
    };

    return {
      id: data.id || Date.now().toString(),
      role: "assistant",
      content: JSON.stringify(formattedContent),
      conversation_id: currentConversationId,
      contentType: "research",
      jobId: jobId || null
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ((!input.trim() && !fileContent) || isLoading || !user) return;
    if (isGenerating || inFlightSubmitRef.current) return;

    // Client-side guard: server still enforces 403 (cannot bypass by tampering).
    if (mode === "research") {
      if (devBillingMode === "live") {
        const ent = billingEntitlement;
        if (ent && !ent.isGuest && !ent.subscribed && (Number(ent.freeResearchRemaining) || 0) <= 0) return;
      }
      if (usageLimitInfo?.resetAt) return;
    }

    let conversationId = currentConversationId;

    inFlightSubmitRef.current = true;
    isGeneratingRef.current = true;
    inFlightConversationIdRef.current = currentConversationId || null;
    // 1) Immediately switch layout out of "new chat"
    setConversationWasNew(false);

    // Prepare user message
    const userMessage = {
      id: Date.now().toString(),
      role: "user",
      content: input.trim() || "Please analyze the uploaded file.",
      conversation_id: currentConversationId,
    };

    // Add user message and a placeholder for the assistant's response
    const placeholderId = "assistant-placeholder-" + Date.now();
    const placeholderMessage = {
      id: placeholderId,
      role: "assistant",
      content: "",
      conversation_id: conversationId,
      isPlaceholder: true,
      isThinking: true,
      jobStatus: 'pending',
      processingTime: 0,
      jobType: null
    };
    setMessages((prev) => [...prev, userMessage, placeholderMessage]);
    setIsGenerating(true);

    // Clear input and set loading state immediately
    setInput("");
    setIsLoading(true);
    setUploadedFile(null);
    setFileContent(null);

    let timeout; // Move timeout declaration here

    // Use an async IIFE to handle the request logic
    (async () => {
      let handedOffToBackgroundJob = false;
      try {
        // Scroll to the bottom to make room for the response
        setTimeout(() => {
          scrollToBottom();
        }, 100);

        // Check if we need to update the conversation's title
        const conversation = conversations.find((conv) => conv.id === conversationId);
        if (
          conversationWasNew ||
          (conversation && conversation.messages && conversation.messages.length === 1)
        ) {
          const titleRes = await fetch("/api/generateTitle", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: userMessage.content }),
          });
          if (titleRes.ok) {
            const titleData = await titleRes.json();
            if (titleData.title) {
              await chatService.updateConversationTitle(conversationId, titleData.title);
              setConversations((prev) =>
                prev.map((conv) =>
                  conv.id === conversationId ? { ...conv, title: titleData.title } : conv
                )
              );
              
              // Invalidate cache if conversation belongs to a project
              if (activeProjectId) {
                projectCache.current.delete(activeProjectId);
                projectCacheTimestamp.current.delete(activeProjectId);
              }
            }
          }
        }

        // Create conversation if none
        if (!conversationId) {
          const newConversation = await chatService.createConversation('New Chat', activeProjectId);
          conversationId = newConversation.id;
          userMessage.conversation_id = conversationId;
          inFlightConversationIdRef.current = conversationId;
          skipNextConversationLoadRef.current = true;
          setCurrentConversationId(newConversation.id);
          setConversations((prev) => [newConversation, ...prev]);
          
          // Invalidate cache if in a project
          if (activeProjectId) {
            projectCache.current.delete(activeProjectId);
            projectCacheTimestamp.current.delete(activeProjectId);
          }
          
          // Navigate to project-based URL if projectId is provided
          if (activeProjectId) {
            router.push(`/project/${activeProjectId}/chat/${newConversation.id}`);
          }
        }

        if (conversationId) {
          try {
            localStorage.setItem(`thinking_state_${conversationId}`, JSON.stringify({
              isThinking: true,
              placeholderId,
              userQuery: userMessage.content,
              jobStatus: 'pending',
            }));
          } catch {
            /* ignore private-mode / quota */
          }
        }

        // Route based on selected mode
        let endpoint = "/api/router";
        
        // Determine projectId and endpoint based on mode
        let projectIdForRequest = null;
        if (activeProjectId) {
          // Project chats are Logos/Zen-aware by default and can be scoped to selected papers.
          projectIdForRequest = activeProjectId;
        } else if (mode === 'zen') {
          // Zen mode uses projectId from zen mode selector (not sidebar)
          projectIdForRequest = zenModeProjectId;
          if (!zenModeProjectId) {
            toast({
              title: "Project Required",
              description: "Please select a project in Zen mode to continue",
              variant: "destructive",
            });
            setIsLoading(false);
            return;
          }
          // Zen mode uses projectId to route to zen-query endpoint
        } else if (mode === 'chat') {
          projectIdForRequest = null; // Chat mode doesn't use projects
          // For chat mode, we can add a hint to the message to avoid research detection
          // The router will detect it as chat if no research keywords are present
        } else if (mode === 'research') {
          projectIdForRequest = null; // Research mode doesn't use projects
          // For research mode, we can add research keywords to ensure it's detected as research
          // Or we can directly call the research endpoint
        }

        const payload = {
          messages: [...messages, userMessage],
          fileContent,
          fileName: uploadedFile?.name,
          projectId: projectIdForRequest,
          selectedPaperIds: activeProjectId ? Array.from(selectedLogosPaperIds) : [],
          // Add mode hint for router to respect user's choice
          mode: activeProjectId ? 'zen' : mode
        };

        const controller = new AbortController();
        timeout = setTimeout(() => { // Assign to the outer timeout variable
          controller.abort();
        }, 180000); // 3 minutes timeout

        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getBrowserTimeZoneHeader() },
          body: JSON.stringify(payload),
          signal: controller.signal, // Add abort signal for timeout
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          console.error("❌ API Error:", response.status, errorData);

          if (response.status === 403) {
            const resetAt =
              errorData?.resetAt ||
              errorData?.reset_at ||
              errorData?.nextResetAt ||
              billingEntitlement?.freeTierResetsAtUtc ||
              null;
            const resetAtLocal =
              errorData?.resetAtLocal ||
              errorData?.reset_at_local ||
              billingEntitlement?.freeTierResetsAtLocal ||
              null;
            setMessages((prev) =>
              prev.filter((m) => m.id !== userMessage.id && m.id !== placeholderId)
            );
            setInput(userMessage.content);
            setIsGenerating(false);
            isGeneratingRef.current = false;
            inFlightSubmitRef.current = false;
            setIsLoading(false);
            clearTimeout(timeout);
            let citRem = Number(billingEntitlement?.freeCitationTreeRemaining) || 0;
            let finalResetAt = resetAt;
            let finalResetLocal = resetAtLocal || null;
            try {
              const er = await fetch("/api/billing/entitlement", {
                credentials: "include",
                headers: { ...getBrowserTimeZoneHeader() },
              });
              const ed = await er.json();
              if (ed && !ed.error) {
                setBillingEntitlement(ed);
                citRem = Number(ed.freeCitationTreeRemaining) || 0;
                if (ed.freeTierResetsAtUtc) finalResetAt = ed.freeTierResetsAtUtc;
                if (ed.freeTierResetsAtLocal) finalResetLocal = ed.freeTierResetsAtLocal;
              }
            } catch {
              /* keep last known balance */
            }
            setUsageLimitInfo({
              resetAt: finalResetAt,
              resetAtLocal: finalResetLocal,
              citationTreeRemaining: citRem,
            });
            if (!hasActiveResearchJobRef.current) {
              setQuotaExhaustionModalOpen(true);
            }
            return;
          }

          // Handle specific error types
          if (response.status === 504) {
            throw new Error("Request timed out. The server is taking too long to respond. Please try a simpler query or try again later.");
          } else if (response.status >= 500) {
            throw new Error("Server error. Please try again in a moment.");
          } else {
            throw new Error(
              errorData.error ||
              errorData.message ||
              `Request failed with status ${response.status}`
            );
          }
        }

        await chatService.saveMessage(conversationId, userMessage.content, userMessage.role);

        const data = await response.json();
        let assistantMessage;

        // Check if response indicates an error
        if (data.error || data.fallback) {
          console.warn("⚠️ API returned error or fallback:", data);
          setError(data.content || "Something went wrong. Please try again.");
          setIsGenerating(false);
          setIsResponding(false);
          clearTimeout(timeout);
          return;
        }

        // Check if this is a background job response (should be ALL chat/research requests now)
        if (data.jobId && (data.status === "processing" || data.jobSubmitted)) {
          console.log('🔄 Background job created:', data.jobId, 'Intent:', data.intent);

          // Update the thinking message with job information
          setMessages(prev => prev.map(m =>
            m.id === placeholderId
              ? { ...m, jobStatus: data.status || 'processing', jobType: data.intent }
              : m
          ));

          // Do not render any interim text; keep the existing thinking bubble
          // Poll the job and replace the placeholder when complete

          // Check if job is already completed
          if (isJobCompleted(data.jobId)) {
            console.log('⚠️ Job already completed, skipping duplicate polling:', data.jobId);
            return;
          }

          // Check if job is already being processed
          if (isJobActive(data.jobId)) {
            console.log('⚠️ Job already being processed, skipping duplicate polling:', data.jobId);
            return;
          }

          // Add job to active tracking
          addActiveJob(data.jobId);
          handedOffToBackgroundJob = true;

          const pollIntervalMs = 2000;
          const maxPolls = 450; // ~15 minutes for research jobs

          const pollUntilComplete = async () => {
            let polls = 0;
            let partialResearchRendered = false;
            while (polls < maxPolls) {
              try {
                const res = await fetch(`/api/citation-jobs/status/${data.jobId}`);
                if (!res.ok) throw new Error(`Status HTTP ${res.status}`);
                const job = await res.json();

                if (
                  !partialResearchRendered &&
                  job.status === 'processing' &&
                  job.partial &&
                  job.jobType === 'research' &&
                  job.result?.metadata?.isPartial &&
                  Array.isArray(job.result?.essentialPapers) &&
                  job.result.essentialPapers.length > 0
                ) {
                  partialResearchRendered = true;
                  const partialMsg = await processResearchResponse(job.result, userMessage.content, data.jobId);
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === placeholderId
                        ? {
                            ...partialMsg,
                            id: placeholderId,
                            isThinking: false,
                            researchPartial: true,
                            jobStatus: job.status,
                            jobType: job.jobType,
                            progress: job.progress,
                            progressMessage: job.progressMessage,
                            processingTime: job.processingTimeMs
                          }
                        : m
                    )
                  );
                  setIsResearch(true);
                }

                // Update the thinking message with job status for progress tracking
                console.log(`📊 Updating job status: ${job.status}, processingTime: ${job.processingTimeMs}ms, jobType: ${job.jobType}, progress: ${job.progress}%, progressMessage: ${job.progressMessage}`);
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === placeholderId
                      ? {
                          ...m,
                          jobStatus: job.status,
                          processingTime: job.processingTimeMs,
                          jobType: job.jobType,
                          progress: job.progress,
                          progressMessage: job.progressMessage,
                          isThinking: partialResearchRendered ? false : true
                        }
                      : m
                  )
                );

          // Set isResearch to true if this is a research job
          console.log(`🔍 Polling job type detection: jobType=${job.jobType}, isResearch=${isResearch}`);
          if (job.jobType === 'research') {
            console.log(`✅ Setting isResearch to true for research job during polling`);
            setIsResearch(true);
          } else {
            console.log(`❌ Polling job is not a research job, jobType=${job.jobType}`);
          }

                // Save thinking state to localStorage for persistence across tab switches
                const thinkingStateKey = `thinking_state_${conversationId}`;
                localStorage.setItem(thinkingStateKey, JSON.stringify({
                  isThinking: true,
                  jobId: data.jobId,
                  placeholderId: placeholderId,
                  userQuery: userMessage.content,
                  jobStatus: job.status,
                  processingTime: job.processingTimeMs,
                  jobType: job.jobType,
                  progress: job.progress,
                  progressMessage: job.progressMessage
                }));

                // REVAMPED: Check for new structure (essentialPapers/additionalPapers) or legacy (papers)
                const hasEssentialPapers = Array.isArray(job.result?.essentialPapers);
                const hasAdditionalPapers = Array.isArray(job.result?.additionalPapers);
                const hasNewStructure = hasEssentialPapers || hasAdditionalPapers;
                const hasLegacyStructure = Array.isArray(job.result?.papers);
                
                if (job.status === 'complete' && job.jobType === 'research' && (hasNewStructure || hasLegacyStructure)) {
                  // Double-check if job was already completed to prevent race conditions
                  if (isJobCompleted(data.jobId)) {
                    console.log('⚠️ Job already completed by another process, stopping polling:', data.jobId);
                    removeActiveJob(data.jobId);
                    return;
                  }

                  // Mark job as completed immediately to prevent duplicate processing
                  markJobCompleted(data.jobId);

                  console.log('📊 Research job completed, processing results:', job.result);
                  const finalMsg = await processResearchResponse(job.result, userMessage.content, data.jobId);
                  setMessages(prev => prev.map(m => m.id === placeholderId ? { ...finalMsg, isThinking: false } : m));
                  setCurrentMessageId(finalMsg.id);
                  setIsGenerating(false);
                  setIsLoading(false);
                  setIsResearch(true);
                  await chatService.saveMessage(conversationId, finalMsg.content, finalMsg.role);

                  // Clear thinking state from localStorage
                  const thinkingStateKey = `thinking_state_${conversationId}`;
                  localStorage.removeItem(thinkingStateKey);
                  // Mark job as completed and remove from active tracking
                  markJobCompleted(data.jobId);
                  removeActiveJob(data.jobId);
                  return;
                }

                if (job.status === 'complete' && job.jobType === 'chat' && job.result?.content) {
                  // Double-check if job was already completed to prevent race conditions
                  if (isJobCompleted(data.jobId)) {
                    console.log('⚠️ Job already completed by another process, stopping polling:', data.jobId);
                    removeActiveJob(data.jobId);
                    return;
                  }

                  // Mark job as completed immediately to prevent duplicate processing
                  markJobCompleted(data.jobId);

                  const finalMsg = processChatResponse({ content: job.result.content });
                  setMessages(prev => prev.map(m => m.id === placeholderId ? { ...finalMsg, isThinking: false } : m));
                  setCurrentMessageId(finalMsg.id);
                  setIsGenerating(false);
                  setIsLoading(false);
                  setIsResearch(false);
                  await chatService.saveMessage(conversationId, finalMsg.content, finalMsg.role);

                  // Clear thinking state from localStorage
                  const thinkingStateKey = `thinking_state_${conversationId}`;
                  localStorage.removeItem(thinkingStateKey);
                  // Mark job as completed and remove from active tracking
                  markJobCompleted(data.jobId);
                  removeActiveJob(data.jobId);
                  return;
                }

                if (job.status === 'complete' && job.jobType === 'citation_tree' && job.result?.citationTree) {
                  // Double-check if job was already completed to prevent race conditions
                  if (isJobCompleted(data.jobId)) {
                    console.log('⚠️ Job already completed by another process, stopping polling:', data.jobId);
                    removeActiveJob(data.jobId);
                    return;
                  }

                  // Mark job as completed immediately to prevent duplicate processing
                  markJobCompleted(data.jobId);

                  // Handle citation tree completion - show the tree
                  const finalMsg = {
                    id: placeholderId,
                    role: "assistant",
                    content: `✅ Citation tree for "${job.title}" is ready! Found ${job.result?.totalCitations || 0} citations.`,
                    conversation_id: conversationId,
                    contentType: "citationTree",
                    intent: "citationTree",
                    tree: job.result.citationTree
                  };

                  setMessages(prev => prev.map(m => m.id === placeholderId ? { ...finalMsg, isThinking: false } : m));
                  setCurrentMessageId(finalMsg.id);
                  setIsGenerating(false);
                  setIsLoading(false);
                  setIsResearch(false);

                  // Set citation tree data to show the 'Show Tree' button
                  if (job.result.citationTree && typeof job.result.citationTree === 'object') {
                    setCitationTreeData(job.result.citationTree);
                    setCitationId(job.result.citationTree.id || job.id);
                  } else {
                    console.error('❌ Invalid citation tree data:', job.result.citationTree);
                  }

                  // Dispatch global event for MessageItem components to update
                  window.dispatchEvent(new CustomEvent('citationTreeCompleted', {
                    detail: {
                      tree: job.result.citationTree,
                      title: job.title,
                      jobId: job.jobId
                    }
                  }));

                  await chatService.saveMessage(conversationId, finalMsg.content, finalMsg.role);

                  // Clear thinking state from localStorage
                  const thinkingStateKey = `thinking_state_${conversationId}`;
                  localStorage.removeItem(thinkingStateKey);
                  // Mark job as completed and remove from active tracking
                  markJobCompleted(data.jobId);
                  removeActiveJob(data.jobId);
                  return;
                }

                if (job.status === 'error') {
                  const jobTypeText = job.jobType === 'research' ? 'Research' :
                    job.jobType === 'chat' ? 'Chat' :
                      job.jobType === 'citation_tree' ? 'Citation tree' : 'Job';
                  const errMsg = processChatResponse({ content: job.error || `${jobTypeText} processing failed. Please try again.` });
                  setMessages(prev => prev.map(m => m.id === placeholderId ? { ...errMsg, isThinking: false } : m));
                  setCurrentMessageId(errMsg.id);
                  setIsGenerating(false);
                  setIsLoading(false);

                  // Clear thinking state from localStorage
                  const thinkingStateKey = `thinking_state_${conversationId}`;
                  localStorage.removeItem(thinkingStateKey);
                  // Mark job as completed and remove from active tracking
                  markJobCompleted(data.jobId);
                  removeActiveJob(data.jobId);
                  return;
                }
              } catch (_) {
                // ignore transient errors
              }
              polls += 1;
              await new Promise(r => setTimeout(r, pollIntervalMs));
            }

            console.log(`⏰ Polling timeout reached after ${polls} polls (${(polls * pollIntervalMs) / 1000}s). Job may still be running.`);

            // Final check to see if job completed during the last poll
            try {
              const finalRes = await fetch(`/api/citation-jobs/status/${data.jobId}`);
              if (finalRes.ok) {
                const finalJob = await finalRes.json();
                // Check for new structure (essentialPapers/additionalPapers) or legacy (papers)
                const hasEssentialPapers = Array.isArray(finalJob.result?.essentialPapers);
                const hasAdditionalPapers = Array.isArray(finalJob.result?.additionalPapers);
                const hasNewStructure = hasEssentialPapers || hasAdditionalPapers;
                const hasLegacyStructure = Array.isArray(finalJob.result?.papers);
                
                if (finalJob.status === 'complete' && finalJob.jobType === 'research' && (hasNewStructure || hasLegacyStructure)) {
                  console.log('📊 Job completed during final check, processing results:', finalJob.result);
                  const finalMsg = await processResearchResponse(finalJob.result, userMessage.content, data.jobId);
                  setMessages(prev => prev.map(m => m.id === placeholderId ? { ...finalMsg, isThinking: false } : m));
                  setCurrentMessageId(finalMsg.id);
                  setIsGenerating(false);
                  setIsLoading(false);
                  setIsResearch(true);
                  await chatService.saveMessage(conversationId, finalMsg.content, finalMsg.role);
                  // Remove job from active tracking
                  removeActiveJob(data.jobId);
                  return;
                }
              }
            } catch (finalError) {
              console.log('Final check failed:', finalError);
            }

            const timeoutMsg = processChatResponse({ content: 'Still working on your request. Please wait a bit longer or try again.' });
            setMessages(prev => prev.map(m => m.id === placeholderId ? { ...timeoutMsg, isThinking: false } : m));
            setCurrentMessageId(timeoutMsg.id);
            setIsGenerating(false);
            setIsLoading(false);

            // Clear thinking state from localStorage
            const thinkingStateKey = `thinking_state_${conversationId}`;
            localStorage.removeItem(thinkingStateKey);
            // Remove job from active tracking
            removeActiveJob(data.jobId);
          };

          pollUntilComplete();
          clearTimeout(timeout);
          return;
        }

        // Handle research clarification
        if (data.needsClarification) {
          assistantMessage = {
            id: data.id,
            role: "assistant",
            content: data.content,
            conversation_id: conversationId,
            contentType: "chat",
            context: data.context,
            suggestedFields: data.suggestedFields,
            intent: data.intent
          };
        } else if (data.intent === "research" && data.papers) {
          setIsResearch(true);
          assistantMessage = await processResearchResponse(data, userMessage.content, data.jobId || null);
        } else {
          setIsResearch(false);
          assistantMessage = processChatResponse(data);
        }

        // Handle citationTree intent or if tree is present in research result
        if (assistantMessage.intent === "citationTree" && assistantMessage.tree) {
          setCitationId(assistantMessage.tree.id);
          setCitationTreeData(assistantMessage.tree);
        } else if (assistantMessage.intent === "research" && assistantMessage.tree) {
          setCitationId(assistantMessage.tree.id);
          setCitationTreeData(assistantMessage.tree);
        }

        // For immediate responses (not background jobs), replace the placeholder now
        setMessages((prev) => prev.map(msg =>
          msg.id === placeholderId ? { ...assistantMessage, isThinking: false } : msg
        ));
        setCurrentMessageId(assistantMessage.id);

        // Save assistant message to DB
        await chatService.saveMessage(conversationId, assistantMessage.content, assistantMessage.role);

      } catch (error) {
        console.error("Error in handleSubmit:", error);
        
        // Format error with user-friendly message
        const friendlyError = formatErrorForDisplay(error, { type: mode === 'research' ? 'research' : 'chat' });
        
        const errorMessage = {
          id: placeholderId,
          role: "assistant",
          content: friendlyError.message,
          conversation_id: conversationId,
          error: error,
          timeout: error.name === 'AbortError' || error.message?.includes('timeout'),
        };
        
        setMessages((prev) => prev.map(msg => 
          msg.id === placeholderId ? errorMessage : msg
        ));
        setCurrentMessageId(placeholderId);
        setError(friendlyError.message);
      } finally {
        if (!handedOffToBackgroundJob) {
          inFlightSubmitRef.current = false;
          isGeneratingRef.current = false;
          setIsLoading(false);
          setIsGenerating(false);
        } else {
          setIsLoading(false);
        }
        clearTimeout(timeout);
      }
    })();
  };

  // Retry handler for failed messages
  const handleRetry = async (messageId) => {
    const failedMessage = messages.find(m => m.id === messageId);
    if (!failedMessage) return;

    // Find the user message that preceded this error
    const messageIndex = messages.findIndex(m => m.id === messageId);
    if (messageIndex === -1) return;

    // Find the previous user message
    let userMessageIndex = messageIndex - 1;
    while (userMessageIndex >= 0 && messages[userMessageIndex].role !== 'user') {
      userMessageIndex--;
    }

    if (userMessageIndex >= 0) {
      const userMessage = messages[userMessageIndex];
      // Remove the error message and retry with the user message
      setMessages(prev => prev.filter(m => m.id !== messageId));
      setInput(userMessage.content);
      // Trigger submit after a brief delay
      setTimeout(() => {
        const form = document.querySelector('form');
        if (form) {
          const submitEvent = new Event('submit', { bubbles: true, cancelable: true });
          form.dispatchEvent(submitEvent);
        }
      }, 100);
    }
  };

  // Cancel handler for running jobs
  const handleCancel = async (messageId) => {
    const thinkingMessage = messages.find(m => m.id === messageId && m.isThinking);
    if (!thinkingMessage) return;

    // Get jobId from message - check multiple possible locations
    let jobId = thinkingMessage.jobId;
    if (!jobId && thinkingMessage.content) {
      try {
        const content = typeof thinkingMessage.content === 'string' 
          ? JSON.parse(thinkingMessage.content) 
          : thinkingMessage.content;
        jobId = content?.jobId;
      } catch (e) {
        // Content might not be JSON
      }
    }
    
    // Also check if jobId is stored in localStorage thinking state
    if (!jobId) {
      try {
        const savedThinkingState = localStorage.getItem(`thinking_${messageId}`);
        if (savedThinkingState) {
          const thinkingData = JSON.parse(savedThinkingState);
          jobId = thinkingData.jobId;
        }
      } catch (e) {
        // Ignore localStorage errors
      }
    }
    
    if (jobId) {
      try {
        // Call cancel API endpoint
        const response = await fetch(`/api/citation-jobs/${jobId}/cancel`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
        });

        if (!response.ok) {
          const error = await response.json();
          console.error('Failed to cancel job:', error);
          toast({
            title: "Error",
            description: error.error || "Failed to cancel job",
            variant: "destructive",
          });
          return;
        }
      } catch (error) {
        console.error('Error cancelling job:', error);
        toast({
          title: "Error",
          description: "Failed to cancel job",
          variant: "destructive",
        });
        return;
      }
    }

    // Remove the thinking message
    setMessages(prev => prev.filter(m => m.id !== messageId));
    setIsGenerating(false);
    setIsLoading(false);
    
    // Stop polling for this job if it was being polled
    if (jobId) {
      removeActiveJob(jobId);
    }
    
    // Clear localStorage thinking state
    try {
      localStorage.removeItem(`thinking_${messageId}`);
    } catch (e) {
      // Ignore localStorage errors
    }
    
    toast({
      title: "Cancelled",
      description: jobId ? "Job cancelled" : "Cancelled",
    });
  };

  const handleShowCitationTree = async (id) => {
    if (!id) {
      console.warn("Missing citation ID");
      return;
    }

    // If we already have tree data for this ID, show it
    if (citationTreeData && citationId === id) {
      console.log("🌳 Using existing tree data:", { id, citationTreeData });
      setSelectedCitationId(id);
      setSelectedCitationData(citationTreeData);
      setSelectedCitationJobId(citationTreeData.citationJobUuid || null);
      setTreePopupOpen(true);
      return;
    }

    // Otherwise fetch new tree data
    await fetchCitationTree(id);
  };

  const fetchCitationTree = async (citationId) => {
    try {
      console.log("🌳 Fetching citation tree for ID:", citationId);
      setIsLoadingTree(true);
      setTreePopupOpen(true);

      // Clean and validate the citation ID
      let cleanId = citationId;
      if (typeof cleanId === 'string') {
        // Handle arXiv URLs
        if (cleanId.includes("arxiv.org")) {
          const match = cleanId.match(/arxiv\.org(?:\/abs|\/pdf)?\/(\d{4}\.\d{4,5})/i);
          if (match) cleanId = match[1];
        }
        // Handle arXiv prefix
        if (cleanId.includes("arXiv:")) {
          cleanId = cleanId.replace(/^arXiv:/i, '').trim();
        }
        // Remove version suffix
        cleanId = cleanId.replace(/v\d+$/, "");
      }

      // Validate arXiv ID format
      if (!cleanId.match(/^\d{4}\.\d{4,5}$/)) {
        throw new Error("Invalid arXiv ID format");
      }

      // Fetch the citation tree
      const res = await fetch(`/api/citations/tree?id=${encodeURIComponent(cleanId)}`, {
        headers: {
          'Accept': 'application/json',
          'Cache-Control': 'no-cache'
        }
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Failed to load citation tree");
      }

      const data = await res.json();
      console.log("📊 Citation tree response:", data);

      if (!data.tree) {
        throw new Error("Invalid tree data received");
      }

      // Update state with the tree data
      setCitationTreeData(data.tree);
      setCitationId(cleanId);
      setSelectedCitationId(cleanId);
      setSelectedCitationData(data.tree);
      setSelectedCitationJobId(data.tree?.citationJobUuid || null);

    } catch (err) {
      console.error("❌ Citation Tree Error:", err);
      setError(`Failed to load citation tree: ${err.message}`);
      setTreePopupOpen(false);
    } finally {
      setIsLoadingTree(false);
    }
  };

  function handleCloseSplit() {
    // Split layout functionality removed
  }









  function handleCopy(messageId, text) {
    navigator.clipboard.writeText(text)
      .then(() => setCopiedMessageId(messageId))
      .catch(err => console.error("Failed to copy text:", err));
  }

  async function handleFeedback(type, messageId) {
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId, feedback: type }),
      });
      if (!res.ok) throw new Error("Feedback API request failed");
    } catch (err) {
      console.error("Error saving feedback:", err);
    }
  }

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const content = e.target.result;
        setFileContent(content);
        setUploadedFile({ name: file.name, size: file.size, type: file.type });
      };
      reader.readAsText(file);
    } catch (error) {
      console.error("Error reading file:", error);
      setError("Failed to read file. Please try again.");
    }
  };

  // Helper function to set input and focus textarea
  const setInputAndFocus = (text) => {
    setInput(text);
    setTimeout(() => {
      const textarea = document.querySelector('textarea[placeholder*="Ask Cicadus"], textarea[placeholder*="Query knowledge"]');
      if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 100);
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.target === dropZoneRef.current) setIsDragging(false);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    const file = files[0];
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const content = e.target.result;
        setFileContent(content);
        setUploadedFile({ name: file.name, size: file.size, type: file.type });
      };
      reader.readAsText(file);
    } catch (error) {
      console.error("Error reading dropped file:", error);
      setError("Failed to read dropped file. Please try again.");
    }
  };

  // We'll use a ref to track if we're loading a conversation
  const isLoadingConversation = useRef(false);

  // We don't want to auto-scroll on every message change
  // This was causing the locked-at-bottom behavior

  const scrollToBottom = () => {
    const container = scrollContainerRef.current;
    if (container) {
      const lastMessage = container.querySelector('.message:last-of-type');
      if (lastMessage) {
        const viewportHeight = container.clientHeight;
        const topOffset = viewportHeight * 0.3;
        const targetScroll = lastMessage.offsetTop - topOffset;

        container.scrollTo({
          top: targetScroll,
          behavior: 'smooth'
        });
      }
    }
  };

  const scrollToAbsoluteBottom = () => {
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTo({
        top: container.scrollHeight - container.clientHeight,
        behavior: 'smooth'
      });
    }
  };

  const handleAvatarClick = () => {
    // Toggle the visibility of the user dropdown menu
    setActiveDropdownId(activeDropdownId === 'user-menu' ? null : 'user-menu');
  };

  // Citation Marker Component
  const CitationMarker = ({ number, className = "" }) => {
    return (
      <span
        className={`inline-flex items-center justify-center w-5 h-5 text-xs font-medium text-[#bf77ff] bg-transparent border border-[#bf77ff] rounded-sm mx-0.5 ${className}`}
        style={{
          minWidth: '20px',
          minHeight: '20px',
          fontSize: '11px',
          lineHeight: '1',
          verticalAlign: 'super'
        }}
      >
        {number}
      </span>
    );
  };

  // Function to process text and replace citation markers
  const processCitationMarkers = (text) => {
    if (!text || typeof text !== 'string') return text;

    // Replace superscript citation patterns (¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ¹⁰) with CitationMarker components
    const superscriptPattern = /([¹²³⁴⁵⁶⁷⁸⁹¹⁰]+)/g;

    return text.replace(superscriptPattern, (match) => {
      // Convert superscript numbers to regular numbers
      const superscriptToNumber = {
        '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5',
        '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '¹⁰': '10'
      };

      const numbers = match.split('').map(char => superscriptToNumber[char] || char).join('');
      return `<CitationMarker number="${numbers}" />`;
    });
  };

  // Function to process text with citations, math, and bold formatting
  const processText = (text) => {
    if (!text || typeof text !== 'string') return text;

    let processed = processCitationMarkers(text);
    processed = processMathFormulas(processed);

    // Process bold text with **text** syntax - handle multiple bold sections
    processed = processed.replace(/\*\*(.*?)\*\*/g, (match, content) => {
      // Escape any existing HTML tags in the content
      const escapedContent = content.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<strong class="font-semibold text-white">${escapedContent}</strong>`;
    });

    // Split by CitationMarker, InlineMath/BlockMath components, and bold tags
    const parts = processed.split(/(<CitationMarker[^>]*\/>|<InlineMath[^>]*\/>|<BlockMath[^>]*\/>|<strong[^>]*>.*?<\/strong>)/g);

    return parts.map((part, index) => {
      if (part.startsWith('<CitationMarker')) {
        const numberMatch = part.match(/number="([^"]+)"/);
        const number = numberMatch ? numberMatch[1] : '1';
        return <CitationMarker key={index} number={number} />;
      } else if (part.startsWith('<InlineMath')) {
        const mathMatch = part.match(/math="([^"]+)"/);
        const math = mathMatch ? mathMatch[1].replace(/&quot;/g, '"') : '';
        return <InlineMath key={index} math={math} />;
      } else if (part.startsWith('<BlockMath')) {
        const mathMatch = part.match(/math="([^"]+)"/);
        const math = mathMatch ? mathMatch[1].replace(/&quot;/g, '"') : '';
        return <BlockMath key={index} math={math} />;
      } else if (part.startsWith('<strong')) {
        // Extract the text content from the strong tag and unescape it
        const textMatch = part.match(/<strong[^>]*>(.*?)<\/strong>/);
        const text = textMatch ? textMatch[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>') : part;
        return <strong key={index} className="font-semibold text-white">{text}</strong>;
      } else {
        return part;
      }
    });
  };

  // Function to process mathematical formulas
  const processMathFormulas = (text) => {
    if (!text || typeof text !== 'string') return text;

    // Process inline math (single $)
    let processedText = text.replace(/\$([^$]+)\$/g, (match, formula) => {
      return `<InlineMath math="${formula.replace(/"/g, '&quot;')}" />`;
    });

    // Process block math (double $$)
    processedText = processedText.replace(/\$\$([^$]+)\$\$/g, (match, formula) => {
      return `<BlockMath math="${formula.replace(/"/g, '&quot;')}" />`;
    });

    return processedText;
  };

  const markdownComponents = {
    p: ({ children }) => {
      // Process the children to handle citation markers, math formulas, and bold text
      const processChildren = (child) => {
        if (typeof child === 'string') {
          return processText(child);
        }
        return child;
      };

      return (
        <p className="text-[#CCCCCC] text-[16px] leading-relaxed tracking-wide mb-5 max-w-3xl">
          {Array.isArray(children) ? children.map(processChildren) : processChildren(children)}
        </p>
      );
    },

    ul: ({ children }) => (
      <ul className="list-disc list-inside text-[#C5C5C5] space-y-2 mb-6 ml-4">{children}</ul>
    ),

    ol: ({ children }) => (
      <ol className="list-decimal list-inside text-[#C5C5C5] space-y-2 mb-6 ml-4">{children}</ol>
    ),

    li: ({ children }) => (
      <li className="text-[#DDDDDD] text-[15px] leading-relaxed pl-2">{children}</li>
    ),

    h1: ({ children }) => (
      <>
        <hr className="border-t border-[#2C2C2C] my-10" />
        <h1 className="text-lime-400 text-3xl font-extrabold mb-6 flex items-center gap-2">
          <DiamondPlus className="w-6 h-6 text-lime-400" />
          {children}
        </h1>
      </>
    ),

    h2: ({ children }) => (
      <>
        <hr className="border-t border-[#222] my-8" />
        <h2 className="text-lime-300 text-2xl font-bold mb-3">{children}</h2>
      </>
    ),

    h3: ({ children }) => (
      <h3 className="text-lime-200 text-xl font-semibold mt-6 mb-2">{children}</h3>
    ),

    hr: () => <hr className="my-6 border-t border-[#333]" />,

    strong: ({ children }) => {
      // Process children to handle any nested formatting
      const processChildren = (child) => {
        if (typeof child === 'string') {
          return processText(child);
        }
        return child;
      };

      return (
        <strong className="font-semibold text-white">
          {Array.isArray(children) ? children.map(processChildren) : processChildren(children)}
        </strong>
      );
    },

    em: ({ children }) => (
      <em className="text-lime-400 not-italic">{children}</em>
    ),

    blockquote: ({ children }) => (
      <blockquote className="border-l-4 border-lime-500 pl-4 text-[#AAAAAA] italic mb-6 bg-gradient-to-r from-[#1B1B1B] to-[#2c2c2c] rounded-md py-2 px-3">
        {children}
      </blockquote>
    ),

    code: ({ children, className }) => {
      const isInline = !className;
      return isInline ? (
        <code className="bg-[#1B1B1B] text-lime-300 px-1.5 py-0.5 rounded-md text-sm font-mono">
          {children}
        </code>
      ) : (
        <pre className="bg-[#0F0F0F] text-[#C5C5C5] text-sm p-4 rounded-lg mb-6 overflow-x-auto border border-lime-500/10 shadow-inner font-mono">
          <code>{children}</code>
        </pre>
      );
    },

    pre: ({ children }) => <pre className="mb-6">{children}</pre>,

    a: ({ children, href }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-lime-400 hover:text-lime-300 transition duration-150 underline underline-offset-2"
      >
        {children}
      </a>
    ),

    table: ({ children }) => (
      <div className="overflow-x-auto mb-6 border border-[#333] rounded-lg shadow-sm">
        <table className="w-full text-sm text-left text-[#C5C5C5]">{children}</table>
      </div>
    ),

    thead: ({ children }) => <thead className="bg-[#1B1B1B]">{children}</thead>,

    tbody: ({ children }) => <tbody>{children}</tbody>,

    tr: ({ children }) => (
      <tr className="border-b border-[#333]">{children}</tr>
    ),

    th: ({ children }) => (
      <th className="py-2 px-4 text-left text-lime-300 font-semibold">{children}</th>
    ),

    td: ({ children }) => (
      <td className="py-2 px-4 text-[#CCCCCC] text-sm">{children}</td>
    ),
  };



  const userMarkdownComponents = {
    p: ({ children }) => {
      const processChildren = (child) => {
        if (typeof child === 'string') {
          return processText(child);
        }
        return child;
      };
      return (
        <p className="m-0 p-0 text-[16px] lg:text-[14px] tracking-wide">
          {Array.isArray(children) ? children.map(processChildren) : processChildren(children)}
        </p>
      );
    },
    // More compact styling for user messages
    ul: ({ children }) => <ul className="list-none m-0 p-0 space-y-1 lg:space-y-0.5">{children}</ul>,
    ol: ({ children }) => <ol className="list-none m-0 p-0 space-y-1 lg:space-y-0.5">{children}</ol>,
    li: ({ children }) => <li className="m-0 p-0 text-[14px] lg:text-[12px] leading-tight">{children}</li>,
    code: ({ children }) => <code className="bg-[#222] text-white px-1 py-0.5 rounded text-xs lg:text-[11px]">{children}</code>,
    pre: ({ children }) => <pre className="bg-[#222] p-2 lg:p-1.5 rounded text-xs lg:text-[11px] my-1 overflow-x-auto">{children}</pre>,
    a: ({ href, children }) => <a href={href} className="text-blue-400 hover:underline text-[14px] lg:text-[12px]" target="_blank" rel="noopener noreferrer">{children}</a>,
    strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
  };

  const getFileTypeStyles = (fileName) => {
    const extension = fileName.split('.').pop().toLowerCase();
    switch (extension) {
      case 'csv':
      case 'xlsx':
      case 'xls':
        return 'bg-[#1D3829] text-[#4CAF50] border-[#4CAF50]';
      case 'pdf':
        return 'bg-[#3B1D1D] text-[#FF5252] border-[#FF5252]';
      case 'doc':
      case 'docx':
        return 'bg-[#1D2A3B] text-[#2196F3] border-[#2196F3]';
      case 'txt':
        return 'bg-[#282928] text-gray-300 border-gray-500';
      case 'js':
      case 'jsx':
      case 'ts':
      case 'tsx':
        return 'bg-[#3B371D] text-[#FFD700] border-[#FFD700]';
      case 'py':
        return 'bg-[#1D3B3B] text-[#00BCD4] border-[#00BCD4]';
      case 'json':
        return 'bg-[#3B1D3B] text-[#E91E63] border-[#E91E63]';
      case 'md':
        return 'bg-[#2D2D3B] text-[#9C27B0] border-[#9C27B0]';
      default:
        return 'bg-[#282928] text-gray-300 border-gray-500';
    }
  };

  const displayName = useMemo(() => {
    if (!user) return "Scholar";

    const full = user.user_metadata?.full_name?.trim();
    if (full) return full;

    if (user.email) {
      const namePart = user.email.split("@")[0];
      const firstName = namePart.split(/[._-]/)[0];
      return firstName.charAt(0).toUpperCase() + firstName.slice(1);
    }

    return "Scholar";
  }, [user]);

  /** One-line plan under the name in the sidebar profile row (subscription-aware). */
  const sidebarPlanLabel = useMemo(() => {
    const ent = billingEntitlement;
    if (ent && !ent.isGuest && ent.subscribed) {
      const tier = String(ent.subscriptionTier || "").toLowerCase();
      if (tier === "solo") return "Solo plan";
      if (tier === "pro") return "Pro plan";
      return "Pro plan";
    }
    if (devBillingMode === "free") return "Free plan";
    if (devBillingMode === "pro") return "Pro plan";
    return "Free plan";
  }, [devBillingMode, billingEntitlement]);

  const showSidebarUpgradeDot = useMemo(() => {
    const ent = billingEntitlement;
    if (ent && !ent.isGuest && ent.subscribed) return false;
    return true;
  }, [billingEntitlement]);

  /** Research mode: show callout + lock submit when free research quota is exhausted (server enforces 403). */
  const researchQuotaBanner = useMemo(() => {
    if (mode !== "research") return null;
    const ent = billingEntitlement;
    if (!ent || ent.isGuest || ent.subscribed) return null;
    let exhaustedFromEnt = false;
    if (devBillingMode === "live" && ent) {
      exhaustedFromEnt = (Number(ent.freeResearchRemaining) || 0) <= 0;
    }
    const exhaustedFromApi = Boolean(usageLimitInfo?.resetAt);
    if (!exhaustedFromEnt && !exhaustedFromApi) return null;
    if (hasActiveResearchJob) return null;
    const resetAt = usageLimitInfo?.resetAt || ent.freeTierResetsAtUtc || null;
    const resetAtLocal =
      usageLimitInfo?.resetAtLocal || ent.freeTierResetsAtLocal || null;
    const ct =
      usageLimitInfo?.citationTreeRemaining !== undefined && usageLimitInfo.citationTreeRemaining !== null
        ? Number(usageLimitInfo.citationTreeRemaining) || 0
        : Number(ent.freeCitationTreeRemaining) || 0;
    const fullyExhausted = ct <= 0;
    return { resetAt, resetAtLocal, citationTreeRemaining: ct, fullyExhausted };
  }, [mode, devBillingMode, billingEntitlement, usageLimitInfo, hasActiveResearchJob]);

  /** Claude-style composer bar: chat 403 (messages) or research limit (research / usage). */
  const showComposerQuotaBar = useMemo(
    () =>
      Boolean(
        researchQuotaBanner ||
          (Boolean(usageLimitInfo?.resetAt) && !hasActiveResearchJob)
      ),
    [researchQuotaBanner, usageLimitInfo?.resetAt, hasActiveResearchJob]
  );

  const quotaUntilDisplay = useMemo(() => {
    if (researchQuotaBanner?.resetAtLocal) return researchQuotaBanner.resetAtLocal;
    if (researchQuotaBanner?.resetAt) {
      const dt = new Date(researchQuotaBanner.resetAt);
      if (!Number.isNaN(dt.getTime())) {
        return dt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      }
    }
    if (usageLimitInfo?.resetAtLocal) return usageLimitInfo.resetAtLocal;
    if (usageLimitInfo?.resetAt) {
      const dt = new Date(usageLimitInfo.resetAt);
      if (!Number.isNaN(dt.getTime())) {
        return dt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      }
    }
    return "";
  }, [researchQuotaBanner, usageLimitInfo]);

  const quotaBarKeyword = useMemo(() => {
    if (researchQuotaBanner) {
      return researchQuotaBanner.fullyExhausted ? "usage" : "research";
    }
    return "messages";
  }, [researchQuotaBanner]);

  const quotaBarSubline = useMemo(() => {
    if (!researchQuotaBanner || researchQuotaBanner.fullyExhausted) return null;
    const n = researchQuotaBanner.citationTreeRemaining;
    return `You can still visualize ${n} paper${n === 1 ? "" : "s"} with citation tree runs.`;
  }, [researchQuotaBanner]);

  const profileMenuDropdownContent = useMemo(
    () => (
      <>
        <div className="border-b border-white/10 px-3 py-2.5 pt-3">
          <p className="line-clamp-3 text-[13px] font-medium leading-snug text-[#ececec]">{displayName}</p>
        </div>
        <DropdownMenuItem
          asChild
          className="mt-0.5 cursor-pointer rounded-md px-2 py-2 text-[13px] text-[#ececec] focus:bg-white/[0.08]"
        >
          <Link href="/pricing" className="flex w-full items-center gap-3">
            <CircleArrowUp className="h-[15px] w-[15px] shrink-0 text-[#ececec]/90" strokeWidth={1.5} />
            <span>Upgrade plan</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          asChild
          className="cursor-pointer rounded-md px-2 py-2 text-[13px] text-[#ececec] focus:bg-white/[0.08]"
        >
          <a
            href="https://cicadus.com/blog"
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center gap-3"
          >
            <Info className="h-[15px] w-[15px] shrink-0 text-[#ececec]/90" strokeWidth={1.5} />
            <span className="min-w-0 flex-1">Learn more</span>
            <ChevronRight className="h-[15px] w-[15px] shrink-0 text-white/40" strokeWidth={1.5} />
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-white/10" />
        <DropdownMenuItem
          className="cursor-pointer rounded-md px-2 py-2 text-[13px] text-[#ececec] focus:bg-white/[0.08]"
          onClick={() => void handleSignOut()}
        >
          <span className="flex w-full items-center gap-3">
            <LogOutIcon className="h-[15px] w-[15px] shrink-0 text-[#ececec]/90" strokeWidth={1.5} />
            <span>Log out</span>
          </span>
        </DropdownMenuItem>
      </>
    ),
    [displayName, handleSignOut]
  );

  const profileMenuContentClassName =
    "min-w-[260px] rounded-xl border border-white/10 bg-[#2c2c2c] p-1.5 text-[#ececec] shadow-xl";

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1E1E1E]">
        <div className="text-white">Loading...</div>
      </div>
    );
  }

  if (!user) return null;

  const composerQuotaBarNode = showComposerQuotaBar ? (
    <div
      className="flex items-start justify-between gap-3 rounded-t-2xl border-0 border-b border-white/10 bg-[#191919] px-4 py-2.5"
      role="status"
      aria-live="polite"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-normal leading-snug text-white/[0.92]">
          You are out of free{" "}
          <span className="underline decoration-white/45 underline-offset-[3px]">{quotaBarKeyword}</span>
          {quotaUntilDisplay ? (
            <>
              {" "}
              until <span className="font-medium text-white">{quotaUntilDisplay}</span>
            </>
          ) : (
            " for this window"
          )}
          .
        </p>
        {quotaBarSubline ? (
          <p className="mt-1 text-[11px] leading-relaxed text-white/45">{quotaBarSubline}</p>
        ) : null}
      </div>
      <Link
        href="/pricing"
        className="shrink-0 text-[13px] text-white/[0.92] underline decoration-white/40 underline-offset-4 hover:text-white"
      >
        Upgrade
      </Link>
    </div>
  ) : null;

  // Helper function to handle query selection from onboarding
  const handleOnboardingQuerySelect = (query) => {
    setInput(query);
    // Auto-detect if it's a research query and set mode
    if (query.toLowerCase().includes('research') || 
        query.toLowerCase().includes('papers') || 
        query.toLowerCase().includes('arxiv') ||
        query.toLowerCase().includes('citation tree')) {
      setMode('research');
    }
    // Focus the textarea
    setTimeout(() => {
      const textarea = document.querySelector('textarea[placeholder*="Ask Cicadus"], textarea[placeholder*="Query knowledge"]');
      if (textarea) {
        textarea.focus();
        // Move cursor to end
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 100);
  };

  return (
    <TooltipProvider>
      <div
        className={cn(
          "min-h-0 flex flex-col font-poppins sm:flex-row relative bg-[#1B1B1B] overflow-hidden",
          isEmbeddedProjectChat ? "h-full" : "h-screen"
        )}
      >

        {/* Sidebar Container */}
        <div
          className={`fixed left-0 top-0 z-30 h-screen bg-[#121212] border-r border-transparent transition-all duration-300 ease-in-out ${sidebarCollapsed
              ? 'w-20'
              : 'w-[85vw] sm:w-[320px] md:w-[256px]'
            } ${
            // On mobile, hide sidebar when collapsed, show overlay when expanded
            sidebarCollapsed
              ? '-translate-x-full md:translate-x-0'
              : 'translate-x-0'
            }`}
        >
          {/* Mobile overlay backdrop */}
          {!sidebarCollapsed && (
            <div
              className="fixed inset-0 bg-black/50 z-20 md:hidden transition-opacity duration-100"
              onClick={() => setSidebarCollapsed(true)}
            />
          )}

          <div className="relative z-30 flex h-full min-h-0 flex-col overflow-hidden bg-[#121212] p-3 p-4 lg:p-3">
            {/* Sidebar Header */}
            <div className="flex items-center mb-6 lg:mb-6 mb-8">
              <button
                onClick={() => setSidebarCollapsed(prev => !prev)}
                className="p-3 hover:bg-[#3A3A3A] rounded-full transition-colors"
              >
                <Menu className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 text-gray-300" />
              </button>
            </div>

            {/* New Chat and Cicadus Logos */}
            <div className="space-y-1.5 lg:space-y-1.5 space-y-2 mb-6 lg:mb-6 mb-8">
              <button onClick={createNewChat} className="flex items-center gap-3 w-full px-3 py-2 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md">
                <FilePenLine className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 mr-1 flex-shrink-0" />
                <span className={`whitespace-nowrap overflow-hidden transition-all duration-150 ease-out ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>New chat</span>
              </button>
              <button
                onClick={() => router.push('/saved-papers')}
                className="flex items-center gap-3 w-full px-3 py-2 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md"
              >
                <Brain className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 mr-1 flex-shrink-0" />
                <span className={`inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap overflow-hidden transition-all duration-150 ease-out ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>
                  Cicadus Logos
                  <LogosBetaTag />
                </span>
              </button>

            </div>

            <Dialog open={renameDialogOpen} onOpenChange={setRenameDialogOpen}>
              <DialogContent className="bg-[#1E1E1E] border-[#DDD]/20 text-white">
                <DialogHeader>
                  <DialogTitle>Rename Conversation</DialogTitle>
                  <DialogDescription className="text-white/60">
                    Enter a new name for this conversation
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="rename-title">Title</Label>
                    <Input
                      id="rename-title"
                      value={renameTitle}
                      onChange={(e) => setRenameTitle(e.target.value)}
                      placeholder="Enter conversation title"
                      className="bg-[#2A2A2A] border-[#3A3A3A] text-white placeholder:text-gray-500"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleRenameSubmit();
                        }
                        if (e.key === 'Escape') {
                          setRenameDialogOpen(false);
                        }
                      }}
                      autoFocus
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setRenameDialogOpen(false);
                      setRenameConversationId(null);
                      setRenameTitle("");
                    }}
                    className="bg-transparent border-[#3A3A3A] text-gray-300 hover:bg-[#3A3A3A]"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleRenameSubmit}
                    className="bg-[#B7FF77] text-black hover:bg-[#9BE62A]"
                    disabled={!renameTitle.trim()}
                  >
                    Rename
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Projects section */}
            {!sidebarCollapsed && (
              <div className="space-y-1.5 lg:space-y-1.5 space-y-2 mb-6 lg:mb-6 mb-8">
                <div className="flex items-center justify-between px-2.5">
                  <h2 className="text-[#84CC16]/90 text-[13px] lg:text-[13px] xl:text-[14px] font-poppins font-medium">
                    Projects
                  </h2>
                  <button
                    onClick={() => router.push('/projects')}
                    className="text-[11px] text-white/55 hover:text-white transition-colors"
                    title="Open Projects"
                  >
                    Manage
                  </button>
                </div>
                {/* New Project Dialog - Hidden for now */}
                {/* <Dialog open={createProjectDialogOpen} onOpenChange={setCreateProjectDialogOpen}>
                  <DialogTrigger asChild>
                    <button className="flex items-center gap-3 w-full px-3 py-2 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md">
                      <div className="relative">
                <FolderOpen className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 mr-1 flex-shrink-0" />
                        <Plus className="h-3 w-3 absolute -top-1 -right-1" />
                      </div>
                      <span className="text-sm">New project</span>
              </button>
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

                {/* Projects List - Simple buttons, no dropdown */}
                {projects.length > 0 && (
                  <div className="space-y-1">
                    {projects.map((project) => {
                      const isActive = activeProjectId === project.id;
                      
                      return (
                        <button
                          key={project.id}
                          onClick={() => handleProjectClick(project.id)}
                          className={cn(
                            "w-full flex items-center gap-2 h-9 px-3 rounded-md text-sm text-gray-300 hover:bg-[#1B1B1B]",
                            isActive ? "bg-[#B7FF77]/20 hover:bg-[#B7FF77]/30" : ""
                          )}
                        >
                          <FolderOpen className="h-4 w-4 flex-shrink-0" />
                          <span className="text-sm truncate flex-1 text-left">
                            {project.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {projects.length === 0 && (
                  <button
                    onClick={() => router.push('/projects')}
                    className="w-full text-left px-3 py-2 rounded-md text-sm text-white/55 hover:bg-[#1B1B1B] hover:text-white transition-colors"
                  >
                    No projects yet. Create one in Projects.
                  </button>
                )}
              </div>
            )}

            {/* Conversations List - make only this scrollable */}
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {!sidebarCollapsed && (() => {
                // Always show all conversations in sidebar (both project and non-project)
                // Sort: pinned first, then by created_at descending
                const regularConversations = conversations
                  .filter(conv => !conv.project_id)
                  .sort((a, b) => {
                    // Pinned conversations first
                    if (a.pinned && !b.pinned) return -1;
                    if (!a.pinned && b.pinned) return 1;
                    // Then by created_at descending
                    return new Date(b.created_at) - new Date(a.created_at);
                  });
                
                return (
                <>
                  <h2 className="text-[#84CC16]/90 text-[13px] lg:text-[13px] xl:text-[14px] font-poppins font-medium px-2.5 mb-3 lg:mb-3 xl:mb-4 flex-shrink-0 transition-all duration-150 ease-out">Recent</h2>
                  {error && (
                    <div className="bg-red-500/10 border border-red-500 text-red-500 lg:text-xs xl:text-sm p-2 lg:p-2 p-3 rounded mb-3 lg:mb-3 mb-4 w-full flex-shrink-0">
                      {error}
                    </div>
                  )}
                  {regularConversations.length > 0 ? (
                  <div className="flex-1 overflow-y-auto space-y-0.5 lg:space-y-0.5 space-y-1 w-full scrollbar-hide">
                      {regularConversations.map((conv, index) => {
                      const customTitle = conv.title || "New Chat";
                      return (
                        <div
                          key={conv.id}
                          className={cn(
                            "flex items-center justify-between px-2.5 py-1.5 rounded-2xl lg:rounded-2xl rounded-3xl cursor-pointer group transition-colors duration-100 ease-out",
                            currentConversationId === conv.id
                              ? "bg-[#B7FF77]/50 "
                              : "hover:bg-[#1B1B1B]"
                          )}
                          onClick={() => {
                            setCurrentConversationId(conv.id);
                            setSelectedProjectId(null); // Clear project selection when clicking a regular conversation
                          }}
                        >
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            {conv.pinned && (
                              <Pin className="h-3 w-3 lg:h-3 lg:w-3 h-4 w-4 text-[#84CC16] flex-shrink-0" />
                            )}
                            <span className={cn("text-xs lg:text-xs truncate text-left flex-1",
                              currentConversationId === conv.id ? "text-[#E4FFCD]/90" : "text-gray-300"
                            )}>{customTitle}</span>
                          </div>
                          <div className="relative">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveDropdownId(activeDropdownId === conv.id ? null : conv.id);
                              }}
                              className="p-1 hover:bg-[#404040] rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-100 ease-out"
                            >
                              <MoreHorizontalIcon className="h-3 w-3 lg:h-3 lg:w-3 h-4 w-4 text-white/50" />
                            </button>
                            {activeDropdownId === conv.id && (
                              <div
                                className="absolute right-0 mt-1 w-32 lg:w-32 w-36 bg-[#282928] border border-[#3A3A3A] rounded-md shadow-lg z-50"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="py-1">
                                  {conv.pinned ? (
                                    <button
                                      className="flex items-center gap-2 w-full px-2 lg:px-2 px-3 py-1.5 lg:py-1.5 py-2 text-xs lg:text-xs text-sm text-gray-300 hover:bg-[#3A3A3A]"
                                      onClick={() => unpinConversation(conv.id)}
                                    >
                                      <PinOff className="h-3 w-3 lg:h-3 lg:w-3 h-4 w-4" />
                                      <span>Unpin</span>
                                    </button>
                                  ) : (
                                    <button
                                      className="flex items-center gap-2 w-full px-2 lg:px-2 px-3 py-1.5 lg:py-1.5 py-2 text-xs lg:text-xs text-sm text-gray-300 hover:bg-[#3A3A3A]"
                                      onClick={() => pinConversation(conv.id)}
                                    >
                                      <Pin className="h-3 w-3 lg:h-3 lg:w-3 h-4 w-4" />
                                      <span>Pin</span>
                                    </button>
                                  )}
                                  <button
                                    className="flex items-center gap-2 w-full px-2 lg:px-2 px-3 py-1.5 lg:py-1.5 py-2 text-xs lg:text-xs text-sm text-gray-300 hover:bg-[#3A3A3A]"
                                    onClick={() => handleRenameClick(conv.id, conv.title)}
                                  >
                                    <Clipboard className="h-3 w-3 lg:h-3 lg:w-3 h-4 w-4" />
                                    <span>Rename</span>
                                  </button>
                                  <button
                                    className="flex items-center gap-2 w-full px-2 lg:px-2 px-3 py-1.5 lg:py-1.5 py-2 text-xs lg:text-xs text-sm text-gray-300 hover:bg-[#3A3A3A]"
                                    onClick={() => {
                                      deleteConversation(conv.id);
                                      setActiveDropdownId(null);
                                    }}
                                  >
                                    <Trash2Icon className="h-3 w-3 lg:h-3 lg:w-3 h-4 w-4" />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-8 px-4">
                      <div className="w-12 h-12 rounded-lg bg-[#DDD]/5 flex items-center justify-center mb-4">
                        <MessageSquare className="w-6 h-6 text-[#DDD]/40" />
                      </div>
                      <h3 className="text-sm font-light text-white/60 mb-1">No conversations yet</h3>
                      <p className="text-xs text-white/40 text-center max-w-xs">
                        Start a new chat to begin exploring research topics
                      </p>
                    </div>
                  )}
                </>
                );
              })()}
            </div>

            {sidebarCollapsed ? (
              <div className="hidden w-full shrink-0 flex-col items-center border-t border-[#2a2a2a] bg-[#121212] py-3 md:flex">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25"
                      title="Account"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#d4d0c8] text-xs font-semibold text-[#2d2d2d]">
                        {(displayName?.[0] || "U").toUpperCase()}
                      </div>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    side="right"
                    align="end"
                    className={cn(profileMenuContentClassName, "z-[100]")}
                  >
                    {profileMenuDropdownContent}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : (
              <div className="relative -mx-4 w-[calc(100%+2rem)] shrink-0 border-t border-[#2a2a2a] bg-[#121212] lg:-mx-3 lg:w-[calc(100%+1.5rem)]">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-2 py-2 text-left outline-none transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.06] focus-visible:outline-none"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#d4d0c8] text-xs font-semibold text-[#2d2d2d]">
                        {(displayName?.[0] || "U").toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-medium leading-tight text-white/95">
                          {displayName}
                        </p>
                        <p className="mt-0.5 text-[10px] leading-tight text-white/45">{sidebarPlanLabel}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <div className="relative pointer-events-none" aria-hidden>
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 text-white/80">
                            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </span>
                          {showSidebarUpgradeDot ? (
                            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#3b82f6] ring-2 ring-[#121212]" />
                          ) : null}
                        </div>
                        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-white/40" strokeWidth={1.75} />
                      </div>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    side="top"
                    align="start"
                    sideOffset={6}
                    className={cn(profileMenuContentClassName, "z-[100]")}
                  >
                    {profileMenuDropdownContent}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}

            {/* Settings Button - Hidden for now (can be implemented later) */}
            {/* Settings UI can be implemented with:
                - Personalization: Theme preferences, display settings
                - AI assistant behavior: Response style, verbosity
                - Data and privacy: Export data, delete account, privacy settings
            */}
          </div>
        </div>

        {/* Main Chat Form */}
        <div
          className={`flex-1 min-h-0 flex flex-col transition-all duration-500 ease-out bg-[#1B1B1B] ${
            // On mobile, always full width. On md+, adjust based on sidebar state
            'ml-0 md:ml-20 md:transition-all md:duration-200 md:ease-out'
            } ${!sidebarCollapsed ? 'md:ml-[256px]' : ''
            }`}
        >
          {conversationWasNew ? (
            <div className="flex flex-col h-full text-white mb-15 transition-all duration-500 bg-[#1B1B1B]">
              <header className="flex items-center justify-between p-4 relative z-10">
                {/* Welcome message for new users */}
                {showWelcomeMessage && (
                  <div className="flex items-center gap-2 animate-fade-in">
                    <h1 className="text-lg font-light text-white">
                      Hi {displayName}
                    </h1>
                    <span className="text-lg font-light text-[#B7FF77] animate-fade-in" style={{ animationDelay: '0.3s', opacity: 0, animation: 'fadeIn 1s ease-in-out 0.3s forwards' }}>
                      Welcome to Cicadus
                    </span>
                  </div>
                )}
                {!showWelcomeMessage && (
                  <h1 className="text-lg font-light text-white">
                    Hi {displayName}
                  </h1>
                )}
                <div className="relative flex items-center gap-2">
                  <button
                    onClick={() => setActiveDropdownId(activeDropdownId === 'user-menu' ? null : 'user-menu')}
                    className="rounded-full overflow-hidden"
                  >
                    <Avatar className="h-8 w-8">
                      {user?.user_metadata?.avatar_url ? (
                        <img
                          src={user.user_metadata.avatar_url}
                          alt="User Avatar"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <AvatarFallback>{user?.email?.[0]?.toUpperCase() || 'U'}</AvatarFallback>
                      )}
                    </Avatar>
                  </button>
                  {activeDropdownId === 'user-menu' && (
                    <div className="absolute right-0 top-full mt-2 w-48 bg-[#282928] border border-[#3A3A3A] rounded-md shadow-xl z-50">
                      <div className="px-4 py-3 border-b border-[#3A3A3A] text-left text-sm text-gray-300 break-words max-w-full">
                        {user.email}
                      </div>
                      <div className="py-2">
                        <button
                          className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gradient-to-r hover:from-[#B7FF77] hover:to-[#84CC16] hover:text-[#1B1B1B] flex items-center gap-2 transition-colors duration-200"
                          onClick={handleSignOut}
                        >
                          <LogOutIcon className="w-4 h-4" />
                          Sign out
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </header>
              {/* Project Overview View - Show when project is selected but no conversation */}
              {activeProjectId && !currentConversationId && (
                <div className="flex-1 flex flex-col bg-[#1B1B1B] text-white overflow-hidden">
                  {/* Header - Minimal height with project title and Add Papers button */}
                  <div className="sticky top-0 z-10 border-b border-white/5 bg-[#1B1B1B]/95 backdrop-blur-xl flex-shrink-0">
                    <div className="max-w-4xl mx-auto px-6 py-2">
                      <div className="flex items-center justify-between">
                        <h1 className="text-base font-medium text-white">
                          {activeProjectDetails?.name || 'Project'}
                        </h1>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setShowAddSavedPapersDialog(true)}
                            className="flex items-center gap-2 px-3 py-1.5 bg-[#DDD]/10 hover:bg-[#DDD]/20 text-white border border-[#DDD]/20 rounded-md text-sm font-medium transition-colors"
                          >
                            <FolderOpen className="h-4 w-4" />
                            <span>Add Saved Papers</span>
                          </button>
                          {!CITATION_TREE_HIDDEN && (
                          <button
                            onClick={() => setShowProjectFileUpload(true)}
                            className="flex items-center gap-2 px-3 py-1.5 bg-lime-500/20 hover:bg-lime-500/30 text-lime-400 border border-lime-500/30 rounded-md text-sm font-medium transition-colors"
                            disabled={uploadingFile}
                          >
                            {uploadingFile ? (
                              <>
                                <CircularProgress className="w-4 h-4" />
                                <span>Uploading...</span>
                              </>
                            ) : (
                              <>
                                <Plus className="h-4 w-4" />
                                <span>Add Papers</span>
                              </>
                            )}
                          </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Papers / Library Tabs */}
                  <div className="flex-1 overflow-y-auto">
                    <div className="max-w-4xl mx-auto px-6 py-5">
                      <div className="mb-4 rounded-xl border border-white/10 bg-black/20 p-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="inline-flex w-fit rounded-lg border border-white/10 bg-[#1B1B1B]/80 p-1">
                            <button
                              type="button"
                              onClick={() => setProjectOverviewTab('discovery')}
                              className={cn(
                                "rounded-md px-3 py-1.5 text-sm transition-colors",
                                projectOverviewTab === 'discovery'
                                  ? "bg-lime-500/20 text-lime-300"
                                  : "text-white/50 hover:text-white"
                              )}
                            >
                              Discovery
                            </button>
                            <button
                              type="button"
                              onClick={() => setProjectOverviewTab('library')}
                              className={cn(
                                "rounded-md px-3 py-1.5 text-sm transition-colors",
                                projectOverviewTab === 'library'
                                  ? "bg-lime-500/20 text-lime-300"
                                  : "text-white/50 hover:text-white"
                              )}
                            >
                              My Library
                            </button>
                          </div>
                          {projectOverviewTab === 'discovery' && projectPapers.length > 0 && !logosNetworkGraph && (
                            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-3">
                              <span className="text-xs text-white/45 sm:text-right">
                                {selectedLogosPaperIds.size} selected for Logos
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                onClick={handleBuildLogosNetwork}
                                disabled={buildingLogosNetwork || selectedLogosPaperIds.size < 2}
                                className="h-8 bg-lime-500 text-black hover:bg-lime-400"
                              >
                                {buildingLogosNetwork ? "Building..." : "Build Logos canvas"}
                              </Button>
                            </div>
                          )}
                        </div>
                        {projectOverviewTab === 'discovery' && !logosNetworkGraph && (
                          <p className="mt-3 border-t border-white/5 pt-3 text-xs leading-relaxed text-white/45">
                            Select two or more project papers, then open the canvas to see shared citations. Project chat
                            uses the same selection for Logos-style answers.
                          </p>
                        )}
                      </div>
                      {logosNetworkGraph && projectOverviewTab === 'discovery' && (
                        <div className="mb-4 overflow-hidden rounded-xl border border-[#DDD]/20 bg-[#050505]/30">
                          <div className="flex flex-col gap-2 border-b border-white/10 bg-[#1B1B1B]/95 px-4 py-2.5 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 items-center gap-2">
                              <GitCompare className="h-4 w-4 flex-shrink-0 text-lime-400" aria-hidden />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-white">Logos canvas</p>
                                <p className="truncate text-xs text-white/45">Shared citations across your selection</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setLogosNetworkGraph(null)}
                              className="flex flex-shrink-0 items-center justify-center gap-2 rounded-md border border-[#DDD]/20 bg-[#DDD]/10 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-[#DDD]/20"
                            >
                              Back to papers
                            </button>
                          </div>
                          <div className="h-[min(520px,70vh)] min-h-[300px]">
                            <CitationGraphView
                              citationId={logosNetworkGraph.id}
                              citationData={logosNetworkGraph}
                              onClose={() => setLogosNetworkGraph(null)}
                            />
                          </div>
                        </div>
                      )}
                      {loadingProject ? (
                        <div className="flex items-center justify-center py-12">
                          <CircularProgress className="w-8 h-8" />
                        </div>
                      ) : projectOverviewTab === 'library' ? (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <p className="text-sm text-white/50">
                              Add saved papers to this project, then select them in Discovery for Logos analysis.
                            </p>
                            <button
                              type="button"
                              onClick={loadAvailableSavedPapers}
                              className="text-xs text-lime-300 hover:text-lime-200"
                            >
                              Refresh
                            </button>
                          </div>
                          {loadingSavedPapers ? (
                            <div className="flex items-center justify-center py-8">
                              <CircularProgress className="w-6 h-6" />
                            </div>
                          ) : availableSavedPapers.length === 0 ? (
                            <div className="rounded-lg border border-white/10 bg-black/20 p-6 text-center text-sm text-white/45">
                              All saved papers are already in this project, or your library is empty.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {availableSavedPapers.map((paper) => (
                                <Card
                                  key={paper.id}
                                  className={`bg-[#050505]/30 border-[#DDD]/20 hover:border-[#DDD]/40 cursor-pointer transition-colors ${
                                    selectedSavedPaperIds.has(paper.id) ? 'border-lime-500/60 bg-lime-500/5' : ''
                                  }`}
                                  onClick={() => handleToggleSavedPaper(paper.id)}
                                >
                                  <CardContent className="p-4">
                                    <div className="flex items-start gap-3">
                                      <Checkbox
                                        checked={selectedSavedPaperIds.has(paper.id)}
                                        onCheckedChange={() => handleToggleSavedPaper(paper.id)}
                                        className="mt-0.5 flex-shrink-0"
                                        onClick={(e) => e.stopPropagation()}
                                      />
                                      <div className="flex-1 min-w-0">
                                        <h3 className="text-sm font-light text-white break-words">
                                          {paper.name}
                                        </h3>
                                        {paper.description && (
                                          <p className="text-xs text-white/40 mt-1 line-clamp-2 break-words">
                                            {paper.description}
                                          </p>
                                        )}
                                        {paper.ingestion_status && (
                                          <p className="mt-2 text-[11px] uppercase tracking-wide text-white/35">
                                            {paper.ingestion_status}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  </CardContent>
                                </Card>
                              ))}
                              <div className="sticky bottom-2 flex items-center justify-between rounded-lg border border-white/10 bg-[#1B1B1B]/95 p-3 backdrop-blur">
                                <span className="text-sm text-white/60">
                                  {selectedSavedPaperIds.size} paper{selectedSavedPaperIds.size !== 1 ? 's' : ''} selected
                                </span>
                                <Button
                                  onClick={handleAddSelectedSavedPapers}
                                  disabled={selectedSavedPaperIds.size === 0 || addingSavedPapers}
                                  className="bg-lime-500 text-black hover:bg-lime-400"
                                >
                                  {addingSavedPapers ? "Adding..." : "Add Selected"}
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (() => {
                        if (projectPapers.length === 0) {
                          return (
                            <div className="text-center py-12">
                              <p className="text-white/50 text-sm mb-4">No papers yet</p>
                            </div>
                          );
                        }

                        return (
                          <div className="space-y-2">
                            {projectPapers.map((paper, idx) => (
                              <div
                                key={paper.id || idx}
                                className={cn(
                                  "bg-[#050505]/30 backdrop-blur-sm border transition-all duration-300 group rounded-lg p-4",
                                  selectedLogosPaperIds.has(paper.id)
                                    ? "border-lime-500/35 hover:border-lime-500/50 bg-lime-500/[0.04]"
                                    : "border-[#DDD]/20 hover:border-[#DDD]/40"
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-3 flex-1 min-w-0">
                                    <Checkbox
                                      checked={selectedLogosPaperIds.has(paper.id)}
                                      onCheckedChange={() => handleToggleLogosPaper(paper.id)}
                                      className="flex-shrink-0"
                                      title="Include in Logos analysis"
                                    />
                                    <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-[#DDD]/5 flex items-center justify-center group-hover:bg-[#DDD]/10 transition-all duration-200">
                                      <FileText className="w-4 h-4 text-[#DDD]" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <h3 className="text-sm font-light text-white group-hover:text-[#DDD] transition-colors truncate">
                                        {paper.name || 'Untitled Paper'}
                                      </h3>
                                      {paper.description && (
                                        <p className="text-white/40 text-xs mt-1 line-clamp-1 leading-relaxed">
                                          {paper.description}
                                        </p>
                                      )}
                                      {paper.ingestion_status && (
                                        <p className="mt-1 text-[11px] uppercase tracking-wide text-white/30">
                                          {paper.ingestion_status}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Add Papers Button at Bottom - Only show when there are papers (hidden when citation tree disabled) */}
                  {!CITATION_TREE_HIDDEN && projectPapers.length > 0 && (
                    <div className="sticky bottom-0 border-t border-white/5 bg-[#1B1B1B]/95 backdrop-blur-xl flex-shrink-0">
                      <div className="max-w-4xl mx-auto px-6 py-4">
                        <button
                          onClick={() => setShowProjectFileUpload(true)}
                          className="w-full px-4 py-3 bg-lime-500/20 hover:bg-lime-500/30 text-lime-400 border border-lime-500/30 rounded-md text-sm font-medium flex items-center justify-center gap-2"
                          disabled={uploadingFile}
                        >
                          {uploadingFile ? (
                            <>
                              <CircularProgress className="w-4 h-4" />
                              <span>Uploading...</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-4 w-4" />
                              <span>Add Papers</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Project File Upload Dialog (hidden when citation tree disabled) */}
                  {!CITATION_TREE_HIDDEN && (
                  <Dialog open={showProjectFileUpload} onOpenChange={setShowProjectFileUpload}>
                    <DialogContent className="max-w-md bg-[#1B1B1B] border-[#67FFAA]/40 text-white">
                      <DialogHeader>
                        <DialogTitle className="text-[#67FFAA]">Add File to Project</DialogTitle>
                        <DialogDescription className="text-white/60">
                          Upload a PDF file to add to this project's knowledge base
                        </DialogDescription>
                      </DialogHeader>
                      <ProjectFileUpload
                        projectId={activeProjectId}
                        onUploadComplete={async () => {
                          setShowProjectFileUpload(false);
                          // Refresh project data
                          if (activeProjectId) {
                            projectCache.current.delete(activeProjectId);
                            projectCacheTimestamp.current.delete(activeProjectId);
                            // Reload project data
                            setLoadingProject(true);
                            try {
                              const [projectResponse] = await Promise.all([
                                fetch(`/api/projects/${activeProjectId}`),
                              ]);
                              if (projectResponse.ok) {
                                const projectResult = await projectResponse.json();
                                setProjectDetails(projectResult.project);
                                // Reload papers
                                if (projectResult.project?.papers) {
                                  setProjectPapers(projectResult.project.papers.map((pp) => pp.paper).filter(Boolean));
                                }
                                // Update cache
                                projectCache.current.set(activeProjectId, {
                                  project: projectResult.project,
                                  conversations: projectConversations
                                });
                                projectCacheTimestamp.current.set(activeProjectId, Date.now());
                              }
                            } catch (err) {
                              console.error('Error refreshing project:', err);
                            } finally {
                              setLoadingProject(false);
                            }
                          }
                          toast({
                            title: "File Added",
                            description: "The file has been successfully added to the project.",
                          });
                        }}
                        onUploadStart={() => setUploadingFile(true)}
                        onUploadEnd={() => setUploadingFile(false)}
                      />
                    </DialogContent>
                  </Dialog>
                  )}

                  {/* Add Saved Papers Dialog */}
                  <Dialog open={showAddSavedPapersDialog} onOpenChange={setShowAddSavedPapersDialog}>
                    <DialogContent className="bg-[#1E1E1E] border-[#DDD]/20 text-white max-h-[80vh] flex flex-col w-full max-w-2xl">
                      <DialogHeader>
                        <DialogTitle>Add Saved Papers to Project</DialogTitle>
                        <DialogDescription className="text-white/60">
                          Select one or more saved papers to add to this project
                        </DialogDescription>
                      </DialogHeader>
                      <div className="flex-1 overflow-y-auto min-h-0 space-y-2 pr-2">
                        {loadingSavedPapers ? (
                          <div className="flex items-center justify-center py-8">
                            <CircularProgress className="w-6 h-6" />
                          </div>
                        ) : availableSavedPapers.length === 0 ? (
                          <div className="text-center py-8 text-white/40">
                            No available papers. All your saved papers are already in this project.
                          </div>
                        ) : (
                          availableSavedPapers.map((paper) => (
                            <Card
                              key={paper.id}
                              className={`bg-[#050505]/30 border-[#DDD]/20 hover:border-[#DDD]/40 cursor-pointer transition-colors ${
                                selectedSavedPaperIds.has(paper.id) ? 'border-[#DDD]/60 bg-[#DDD]/5' : ''
                              }`}
                              onClick={() => handleToggleSavedPaper(paper.id)}
                            >
                              <CardContent className="p-4">
                                <div className="flex items-start gap-3">
                                  <Checkbox
                                    checked={selectedSavedPaperIds.has(paper.id)}
                                    onCheckedChange={() => handleToggleSavedPaper(paper.id)}
                                    className="mt-0.5 flex-shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                  <div className="flex-1 min-w-0">
                                    <h3 className="text-sm font-light text-white break-words">
                                      {paper.name}
                                    </h3>
                                    {paper.description && (
                                      <p className="text-xs text-white/40 mt-1 line-clamp-2 break-words">
                                        {paper.description}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                          ))
                        )}
                      </div>
                      <DialogFooter className="mt-4 flex-shrink-0">
                        <div className="flex items-center justify-between w-full">
                          <span className="text-sm text-white/60">
                            {selectedSavedPaperIds.size} paper{selectedSavedPaperIds.size !== 1 ? 's' : ''} selected
                          </span>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              onClick={() => {
                                setShowAddSavedPapersDialog(false);
                                setSelectedSavedPaperIds(new Set());
                              }}
                              disabled={addingSavedPapers}
                              className="border-[#DDD]/20 text-white hover:bg-[#DDD]/10"
                            >
                              Cancel
                            </Button>
                            <Button
                              onClick={handleAddSelectedSavedPapers}
                              disabled={selectedSavedPaperIds.size === 0 || addingSavedPapers}
                              className="bg-[#DDD]/10 hover:bg-[#DDD]/20 text-white border border-[#DDD]/20"
                            >
                              {addingSavedPapers ? (
                                <>
                                  <CircularProgress className="w-4 h-4 mr-2" />
                                  Adding...
                                </>
                              ) : (
                                <>
                                  <Plus className="w-4 h-4 mr-2" />
                                  Add Selected
                                </>
                              )}
                            </Button>
                          </div>
                        </div>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
              )}

              {/* Regular Chat View - Show when conversation is selected or no project */}
              {(!activeProjectId || currentConversationId) && (
                <>
              <main className="flex-1 flex flex-col items-center justify-center p-4">
                {!activeProjectId && (
                  <div className="text-center mb-10 lg:mb-8">
                    <h1 className="text-5xl lg:text-4xl font-poppins font-light mb-3 tracking-tight text-[#8BFF7D]">
                      Hi, {displayName}
                    </h1>
                  </div>
                )}
                <div className="relative w-full min-w-0 max-w-3xl lg:max-w-2xl">
                  <div
                    className={cn(
                      "min-w-0 w-full",
                      showComposerQuotaBar &&
                        cn(
                          "overflow-hidden rounded-2xl shadow-lg",
                          activeProjectId
                            ? "border border-lime-500/25 shadow-[0_0_24px_rgba(132,204,22,0.08)]"
                            : "border-2 border-[#2F2F2F] bg-[#191919]"
                        )
                    )}
                  >
                    {composerQuotaBarNode}
                    <form
                      onSubmit={handleSubmit}
                      className={cn(
                        "relative flex min-w-0 flex-col transition-all duration-300",
                        activeProjectId
                          ? showComposerQuotaBar
                            ? "rounded-none rounded-b-xl border-0 border-t border-lime-500/15 bg-white/[0.02] py-4 shadow-none backdrop-blur-sm"
                            : "rounded-xl border border-lime-500/20 bg-white/[0.02] py-4 shadow-[0_0_20px_rgba(132,204,22,0.05)] backdrop-blur-sm"
                          : showComposerQuotaBar
                            ? "rounded-none rounded-b-xl border-0 bg-[#191919] py-4 shadow-none"
                            : "rounded-xl border-2 border-[#2F2F2F] bg-[#191919] py-4 shadow-lg"
                      )}
                    >
                    {uploadedFile && (
                      <div className="px-4 pt-2">
                        <div
                          className={cn(
                            "inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm",
                            getFileTypeStyles(uploadedFile.name)
                          )}
                        >
                          <PaperclipIcon className="h-3.5 w-3.5" />
                          <span>{uploadedFile.name}</span>
                          <button
                            type="button"
                            onClick={() => setUploadedFile(null)}
                            className="ml-1 hover:bg-neutral-600 rounded p-0.5"
                          >
                            <Square className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                    <AutoResizeTextarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={activeProjectId ? "Query knowledge base..." : "Ask Cicadus"}
                      className={`box-border min-h-[32px] min-w-0 w-full max-w-full lg:min-h-[20px] max-h-[200px] lg:max-h-[180px] resize-none bg-transparent px-6 lg:px-4 pt-1 pb-14 lg:pb-12 focus:outline-none text-white text-normal lg:text-sm font-poppins transition-colors ${
                        activeProjectId 
                          ? 'placeholder:text-lime-400/30 placeholder:font-light' 
                          : 'placeholder:text-white/50'
                      }`}
                      rows={1}
                      style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          if (mode === "research" && researchComposerQuotaLocked) return;
                          handleSubmit(e);
                        }
                      }}
                    />
                    <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-3 py-2 bg-transparent">
                      <div className="flex items-center gap-0.5">
                        <input
                          type="file"
                          ref={fileInputRef}
                          onChange={handleFileUpload}
                          className="hidden"
                          accept=".txt,.js,.jsx,.ts,.tsx,.md,.json,.csv,.py"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="hidden"
                          aria-hidden="true"
                          tabIndex={-1}
                        >
                          <PaperclipIcon className="h-4 w-4" />
                        </button>
                        {!CITATION_TREE_HIDDEN && (
                        <button
                          type="button"
                          onClick={() => setShowPDFUpload(true)}
                          className={`p-2 rounded-lg transition-all duration-200 ${
                            activeProjectId
                              ? 'text-white/40 hover:text-lime-400/80 hover:bg-lime-500/10'
                              : 'text-white/50 hover:text-lime-500 hover:bg-white/5'
                          }`}
                          title="Upload PDF for Citation Tree"
                        >
                          {showComposerQuotaBar && !activeProjectId ? (
                            <Plus className="h-4 w-4" strokeWidth={1.75} />
                          ) : (
                            <Upload className="h-4 w-4" />
                          )}
                        </button>
                        )}
                        {/* Mode Switcher - Adjacent to upload buttons */}
                        <div className="flex min-w-0 items-center gap-0.5 ml-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                onClick={() => setMode('research')}
                                className={cn(
                                  "p-2 rounded-lg transition-all duration-200 text-xs font-medium",
                                  mode === 'research'
                                    ? activeProjectId
                                      ? 'text-lime-400 bg-lime-500/20 border border-lime-500/30'
                                      : 'text-lime-500 bg-white/5'
                                    : activeProjectId
                                      ? 'text-white/40 hover:text-lime-400/80 hover:bg-lime-500/10'
                                      : 'text-white/50 hover:text-lime-500 hover:bg-white/5'
                                )}
                              >
                                Research
                              </button>
                            </TooltipTrigger>
                            <TooltipContent className="bg-[#1B1B1B] border-[#C3FF38]/40 text-white">
                              <p className="text-xs">Search for papers across multiple academic databases</p>
                            </TooltipContent>
                          </Tooltip>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {showComposerQuotaBar && !activeProjectId ? (
                          <span className="hidden items-center gap-1 text-[11px] text-white/40 sm:inline-flex">
                            {mode === "research" ? "Research" : "Chat"}
                            <ChevronDown className="h-3 w-3 opacity-50" aria-hidden />
                          </span>
                        ) : null}
                        <button
                          type="submit"
                          disabled={!input.trim() || isLoading}
                          className={cn(
                            "p-2.5 transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-30",
                            showComposerQuotaBar && !activeProjectId
                              ? input.trim()
                                ? "rounded-xl bg-[#ea580c] text-white shadow-md hover:bg-[#c2410c]"
                                : "rounded-xl bg-white/10 text-white/35"
                              : activeProjectId
                                ? input.trim()
                                  ? "rounded-lg border border-lime-500/30 bg-lime-500/20 text-lime-400 hover:bg-lime-500/30"
                                  : "rounded-lg text-white/30"
                                : input.trim()
                                  ? "rounded-lg text-lime-500 hover:bg-white/5"
                                  : "rounded-lg text-white/30"
                          )}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </form>
                  </div>
                  {!activeProjectId ? (
                    <p className="mt-3 text-center text-[11px] font-normal leading-relaxed text-white/35">
                      Cicadus is AI and can make mistakes. Please double-check responses.
                    </p>
                  ) : null}

                  {/* Research Field Widgets - Only show when not in project mode and no messages */}
                  {!activeProjectId && messages.length === 0 && !isGenerating && (
                    <div className="mt-6 animate-slide-in-up">
                      <p className="text-xs text-white/40 mb-3 font-poppins">Explore research topics:</p>
                      <div className="flex flex-wrap gap-2">
                        {/* AI & Machine Learning */}
                        <button
                          onClick={() => {
                            setInputAndFocus("I'm investigating whether transformer architectures fundamentally outperform recurrent neural networks for sequential learning tasks, particularly in scenarios with limited training data. What does the current literature reveal about their comparative performance, architectural trade-offs, and practical deployment considerations?");
                            setMode('research');
                          }}
                          className="group px-3 py-1.5 bg-[#1A1A1A] hover:bg-[#2A2A2A] text-[#67FFAA]/60 hover:text-[#67FFAA]/100 border border-[#67FFAA]/20 hover:border-[#67FFAA]/70 rounded-full transition-all duration-200 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <div className="p-1 bg-[#67FFAA]/10 group-hover:bg-[#67FFAA]/20 rounded-full transition-colors">
                              <TrendingUp className="h-3.5 w-3.5 text-[#67FFAA]" />
                            </div>
                            <span className="font-light font-poppins text-xs">AI & ML</span>
                          </div>
                        </button>

                        {/* Quantum Computing */}
                        <button
                          onClick={() => {
                            setInputAndFocus("I need to understand how quantum error correction mechanisms differ across various quantum computing architectures, and whether current approaches can scale to practical fault-tolerant quantum systems. What are the fundamental limitations and recent breakthroughs in this area?");
                            setMode('research');
                          }}
                          className="group px-3 py-1.5 bg-[#1A1A1A] hover:bg-[#2A2A2A] text-[#C3FF38]/60 hover:text-[#C3FF38]/100 border border-[#C3FF38]/20 hover:border-[#C3FF38]/70 rounded-full transition-all duration-200 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <div className="p-1 bg-[#C3FF38]/10 group-hover:bg-[#C3FF38]/20 rounded-full transition-colors">
                              <GitCompare className="h-3.5 w-3.5 text-[#C3FF38]" />
                            </div>
                            <span className="font-light font-poppins text-xs">Quantum Computing</span>
                          </div>
                        </button>

                        {/* Neuroscience & Brain Research */}
                        <button
                          onClick={() => {
                            setInputAndFocus("I'm exploring the mechanisms of synaptic plasticity and how they relate to memory formation. Specifically, I want to understand whether long-term potentiation and depression follow similar molecular pathways across different brain regions, and what recent experimental evidence reveals about their temporal dynamics.");
                            setMode('research');
                          }}
                          className="group px-3 py-1.5 bg-[#1A1A1A] hover:bg-[#2A2A2A] text-[#8BFF7D]/60 hover:text-[#8BFF7D]/100 border border-[#8BFF7D]/20 hover:border-[#8BFF7D]/70 rounded-full transition-all duration-200 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <div className="p-1 bg-[#8BFF7D]/10 group-hover:bg-[#8BFF7D]/20 rounded-full transition-colors">
                              <FileText className="h-3.5 w-3.5 text-[#8BFF7D]" />
                            </div>
                            <span className="font-light font-poppins text-xs">Neuroscience</span>
                          </div>
                        </button>

                        {/* Computer Vision & Image Processing */}
                        <button
                          onClick={() => {
                            setInputAndFocus("I'm comparing vision transformer architectures with traditional convolutional neural networks for medical image analysis. What are the trade-offs in terms of computational efficiency, accuracy on small datasets, and interpretability? Are there hybrid approaches that combine the strengths of both?");
                            setMode('research');
                          }}
                          className="group px-3 py-1.5 bg-[#1A1A1A] hover:bg-[#2A2A2A] text-[#67FFAA]/60 hover:text-[#67FFAA]/100 border border-[#67FFAA]/20 hover:border-[#67FFAA]/70 rounded-full transition-all duration-200 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <div className="p-1 bg-[#67FFAA]/10 group-hover:bg-[#67FFAA]/20 rounded-full transition-colors">
                              <Layout className="h-3.5 w-3.5 text-[#67FFAA]" />
                            </div>
                            <span className="font-light font-poppins text-xs">Computer Vision</span>
                          </div>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </main>
                </>
              )}
            </div>
          ) : (
            <div
              ref={dropZoneRef}
              className={cn(
                "flex-1 min-h-0 flex flex-col relative",
                isDragging &&
                "after:absolute after:inset-0 after:bg-[#1B1B1B] after:border-2 after:border-dashed after:border-[#7AB627] after:rounded-lg after:z-50"
              )}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            >
              {isDragging && (
                <div className="absolute inset-0 flex items-center justify-center z-[51] pointer-events-none">
                  <div className="bg-[#1E1E1E] px-6 py-4 rounded-lg border border-[#7AB627] shadow-xl">
                    <p className="text-[#7AB627] text-lg font-medium">Drop your file here</p>
                  </div>
                </div>
              )}
              {/* Top Bar with Avatar - Hidden when in project mode */}
              {!activeProjectId && (
                <div className="h-16 lg:h-14 border-b border-transparent flex items-center justify-between px-6 lg:px-4 sticky top-0 z-10 bg-[#1B1B1B]">
                  <div className="flex items-center gap-4 lg:gap-3">
                    {/* Mobile hamburger menu button */}
                    <button
                      onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                      className="p-2 hover:bg-white/5 rounded-lg md:hidden transition-colors"
                    >
                      <Menu className="h-5 w-5 text-white/50" />
                    </button>
                    <div className="text-[15px] lg:text-[13px] font-medium tracking-tight text-white/90">
                      {conversations.find(conv => conv.id === currentConversationId)?.title || "New Chat"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Share button hidden for now */}
                    {/* <button 
                      onClick={() => setShowShareDialog(true)}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg transition-all duration-200 bg-white/5 text-white/70 hover:bg-white/10"
                    >
                      <Share className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Share</span>
                    </button> */}
                    <button
                      onClick={() => deleteConversation(currentConversationId)}
                      className="p-1.5 rounded-lg transition-all duration-200 bg-white/5 text-white/70 hover:bg-white/10"
                    >
                      <Trash2Icon className="h-3.5 w-3.5" />
                    </button>
                    <div className="relative">
                      <button
                        onClick={() => setActiveDropdownId(activeDropdownId === 'user-menu' ? null : 'user-menu')}
                        className="rounded-full overflow-hidden"
                      >
                        <Avatar className="h-8 w-8">
                          {user?.user_metadata?.avatar_url ? (
                            <img
                              src={user.user_metadata.avatar_url}
                              alt="User Avatar"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <AvatarFallback>{user?.email?.[0]?.toUpperCase() || 'U'}</AvatarFallback>
                          )}
                        </Avatar>
                      </button>
                      {activeDropdownId === 'user-menu' && (
                    <div className="absolute right-0 top-full mt-2 w-48 bg-[#282928] border border-[#3A3A3A] rounded-md shadow-xl z-50">
                          <div className="px-4 py-3 border-b border-[#3A3A3A] text-left text-sm text-gray-300 break-words max-w-full">
                            {user.email}
                          </div>
                          <div className="py-2">
                            <button
                              className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gradient-to-r hover:from-[#B7FF77] hover:to-[#84CC16] hover:text-[#1B1B1B] flex items-center gap-2 transition-colors duration-200"
                              onClick={handleSignOut}
                            >
                              <LogOutIcon className="w-4 h-4" />
                              Sign out
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Message Area */}
              <div
                ref={scrollContainerRef}
                className={cn(
                  "flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-smooth chat-container relative custom-scrollbar transition-all duration-500",
                  showComposerQuotaBar
                    ? "pb-[max(26rem,min(42svh,36rem))] sm:pb-[max(24rem,min(38svh,32rem))]"
                    : "pb-44 sm:pb-40"
                )}
                style={{
                  overscrollBehavior: 'contain',
                  WebkitOverflowScrolling: 'touch'
                }}
              >
                {/* Show inline onboarding when no messages and onboarding not completed */}
                {messages.length === 0 && !isGenerating && showOnboarding && onboardingChecked ? (
                  <div className="flex items-center justify-center min-h-[60vh] px-4 py-8">
                    <InlineOnboarding
                      onQuerySelect={handleOnboardingQuerySelect}
                      onDismiss={() => {
                        setShowOnboarding(false);
                      }}
                      showPointers={true}
                    />
                  </div>
                ) : messages.length > 0 || isGenerating ? (
                  <MessageList
                    messages={messages}
                    markdownComponents={markdownComponents}
                    userMarkdownComponents={userMarkdownComponents}
                    currentTypingMessageId={currentMessageId}
                    onCopy={handleCopy}
                    onFeedback={handleFeedback}
                    copiedMessageId={copiedMessageId}
                    isGenerating={isGenerating}
                    queryType={isResearch ? "research" : "chat"}
                    isZenMode={false} // Will be determined per message based on message.mode
                    onRetry={handleRetry}
                    onCancel={handleCancel}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 py-8">
                    <div className="w-16 h-16 rounded-lg bg-[#DDD]/5 flex items-center justify-center mb-4">
                      <MessageSquare className="w-8 h-8 text-[#DDD]/40" />
                    </div>
                    <h3 className="text-base font-light text-white/60 mb-2">Start a conversation</h3>
                    <p className="text-sm text-white/40 text-center max-w-md mb-6">
                      Ask a question or explore a research topic to get started
                    </p>
                  </div>
                )}

                {/* Scroll to bottom button */}
                {showScrollButton && (
                  <div
                    className={cn(
                      "fixed left-1/2 -translate-x-1/2 z-50",
                      showComposerQuotaBar
                        ? "bottom-[min(42svh,17rem)] sm:bottom-[15rem] lg:bottom-[14rem]"
                        : "bottom-[140px] lg:bottom-[130px]"
                    )}
                  >
                    <button
                      onClick={scrollToBottom}
                      className="p-2 rounded-full bg-[#282928] hover:bg-[#3D3D3D] transition-colors shadow-lg"
                      aria-label="Scroll to bottom"
                    >
                      <ArrowDown className="h-5 w-5 text-white" />
                    </button>
                  </div>
                )}
              </div>
              
              <div className={`fixed bottom-0 left-0 right-0 py-6 lg:py-5 transition-all duration-300 ease-in-out backdrop-blur-xl ${
                activeProjectId 
                  ? 'bg-[#1B1B1B]/95 border-t border-lime-500/10' 
                  : 'bg-[#1B1B1B]'
              } ${
                // On mobile, full width. On md+, adjust based on sidebar state
                'md:left-20'
                } ${!sidebarCollapsed ? 'md:left-[256px]' : ''
                }`}>
                <div className="mx-auto max-w-[800px] min-w-0 px-8 lg:max-w-[700px] lg:px-6">
                  <div
                    className={cn(
                      "min-w-0 w-full",
                      showComposerQuotaBar &&
                        cn(
                          "overflow-hidden rounded-2xl shadow-lg",
                          selectedProjectId
                            ? "border border-lime-500/25 shadow-[0_0_24px_rgba(132,204,22,0.08)]"
                            : "border border-white/10 bg-[#191919]"
                        )
                    )}
                  >
                    {composerQuotaBarNode}
                    <form
                      onSubmit={handleSubmit}
                      className={cn(
                        "relative flex min-w-0 flex-col transition-all duration-300",
                        selectedProjectId
                          ? showComposerQuotaBar
                            ? "rounded-none rounded-b-xl border-0 border-t border-lime-500/15 bg-white/[0.02] py-4 shadow-none backdrop-blur-sm"
                            : "rounded-xl border border-lime-500/20 bg-white/[0.02] py-4 shadow-[0_0_20px_rgba(132,204,22,0.05)] backdrop-blur-sm"
                          : showComposerQuotaBar
                            ? "rounded-none rounded-b-xl border-0 bg-[#191919] py-4 shadow-none"
                            : "rounded-xl border border-white/10 bg-[#191919] py-4"
                      )}
                    >
                    {uploadedFile && (
                      <div className="px-4 lg:px-3 pt-3 lg:pt-2">
                        <div
                          className={cn(
                            "inline-flex items-center gap-2 px-2.5 lg:px-2 py-1.5 lg:py-1 rounded-lg text-sm lg:text-xs",
                            getFileTypeStyles(uploadedFile.name)
                          )}
                        >
                          <PaperclipIcon className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                          <span>{uploadedFile.name}</span>
                          <button
                            type="button"
                            onClick={() => setUploadedFile(null)}
                            className="ml-1 hover:bg-[#3A3A3A] rounded p-0.5 transition-colors"
                          >
                            <Square className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                    <AutoResizeTextarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={activeProjectId ? "Query knowledge base..." : "Ask Cicadus"}
                      className={`box-border min-h-[24px] min-w-0 w-full max-w-full lg:min-h-[20px] max-h-[200px] lg:max-h-[180px] resize-none bg-transparent px-6 lg:px-4 pt-0 pb-14 lg:pb-12 focus:outline-none text-white text-normal lg:text-sm font-poppins transition-colors ${
                        activeProjectId 
                          ? 'placeholder:text-lime-400/30 placeholder:font-light' 
                          : 'placeholder:text-white/30'
                      }`}
                      rows={1}
                      style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          if (mode === "research" && researchComposerQuotaLocked) return;
                          handleSubmit(e);
                        }
                      }}
                    />
                    <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-4 lg:px-3 py-2.5 lg:py-2 bg-transparent">
                      <div className="flex min-w-0 items-center gap-0.5">
                        <input
                          type="file"
                          ref={fileInputRef}
                          onChange={handleFileUpload}
                          className="hidden"
                          accept=".txt,.js,.jsx,.ts,.tsx,.md,.json,.csv,.py"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="hidden"
                          aria-hidden="true"
                          tabIndex={-1}
                        >
                          <PaperclipIcon className="h-4 w-4" />
                        </button>
                        {!CITATION_TREE_HIDDEN && (
                        <button
                          type="button"
                          onClick={() => setShowPDFUpload(true)}
                          className={`p-2 rounded-lg transition-all duration-200 ${
                            activeProjectId
                              ? 'text-white/40 hover:text-lime-400/80 hover:bg-lime-500/10'
                              : 'text-white/50 hover:text-lime-500 hover:bg-white/5'
                          }`}
                          title="Upload PDF for Citation Tree"
                        >
                          {showComposerQuotaBar && !selectedProjectId ? (
                            <Plus className="h-4 w-4" strokeWidth={1.75} />
                          ) : (
                            <Upload className="h-4 w-4" />
                          )}
                        </button>
                        )}
                        {/* Mode Switcher - Adjacent to upload buttons */}
                        <div className="flex items-center gap-0.5 ml-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                onClick={() => setMode('research')}
                                className={cn(
                                  "p-2 rounded-lg transition-all duration-200 text-xs font-medium",
                                  mode === 'research'
                                    ? activeProjectId
                                      ? 'text-lime-400 bg-lime-500/20 border border-lime-500/30'
                                      : 'text-lime-500 bg-white/5'
                                    : activeProjectId
                                      ? 'text-white/40 hover:text-lime-400/80 hover:bg-lime-500/10'
                                      : 'text-white/50 hover:text-lime-500 hover:bg-white/5'
                                )}
                              >
                                Research
                              </button>
                            </TooltipTrigger>
                            <TooltipContent className="bg-[#1B1B1B] border-[#C3FF38]/40 text-white">
                              <p className="text-xs">Search for papers across multiple academic databases</p>
                            </TooltipContent>
                          </Tooltip>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {showComposerQuotaBar && !selectedProjectId ? (
                          <span className="hidden items-center gap-1 text-[11px] text-white/40 sm:inline-flex">
                            {mode === "research" ? "Research" : "Chat"}
                            <ChevronDown className="h-3 w-3 opacity-50" aria-hidden />
                          </span>
                        ) : null}
                        <button
                          type="submit"
                          disabled={!input.trim() || isLoading}
                          className={cn(
                            "p-2.5 transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-30",
                            showComposerQuotaBar && !selectedProjectId
                              ? input.trim()
                                ? "rounded-xl bg-[#ea580c] text-white shadow-md hover:bg-[#c2410c]"
                                : "rounded-xl bg-white/10 text-white/35"
                              : selectedProjectId
                                ? input.trim()
                                  ? "rounded-lg border border-lime-500/30 bg-lime-500/20 text-lime-400 hover:bg-lime-500/30"
                                  : "rounded-lg text-white/30"
                                : input.trim()
                                  ? "rounded-lg text-lime-500 hover:bg-white/5"
                                  : "rounded-lg text-white/30"
                          )}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </form>
                  </div>
                  <div
                    className={`mt-3 text-center lg:mt-2 ${
                      activeProjectId
                        ? "text-[10px] font-medium uppercase tracking-wider text-lime-400/30"
                        : "text-[11px] font-normal leading-relaxed text-white/35"
                    }`}
                  >
                    {activeProjectId
                      ? "Powered by RAG • Knowledge Base Active"
                      : "Cicadus is AI and can make mistakes. Please double-check responses."}
                  </div>
                </div>
              </div>
              
              {/* Scroll-to-bottom arrow - only when chat has >1 user message and content below */}
              {hasMoreContentBelow && messages.filter(m => m.role === 'user').length > 1 && (
                <div 
                  className={cn(
                    "fixed left-1/2 -translate-x-1/2 z-[45] transition-opacity duration-300",
                    showComposerQuotaBar
                      ? "bottom-[min(42svh,17rem)] sm:bottom-[15rem] lg:bottom-[14rem]"
                      : "bottom-[140px] lg:bottom-[130px]"
                  )}
                >
                  <button
                    onClick={scrollToAbsoluteBottom}
                    className="p-2 rounded-full bg-[#282928] hover:bg-[#3D3D3D] transition-colors shadow-lg"
                    aria-label="Scroll to bottom"
                  >
                    <ArrowDown className="w-4 h-4 text-white/70" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        {/* Citation Tree Popup (hidden when citation tree disabled) */}
        {!CITATION_TREE_HIDDEN && treePopupOpen && selectedCitationData && (
          <CitationTreePopup
            open={treePopupOpen}
            onOpenChange={(isOpen) => {
              setTreePopupOpen(isOpen);
              if (!isOpen) {
                setSelectedCitationId(null);
                setSelectedCitationData(null);
                setSelectedCitationJobId(null);
              }
            }}
            citationId={selectedCitationId}
            citationData={selectedCitationData}
            jobId={selectedCitationJobId}
          />
        )}

        {/* PDF Upload Modal (hidden when citation tree disabled) */}
        {!CITATION_TREE_HIDDEN && showPDFUpload && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-transparent rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="p-6">
                <div className="flex items-center justify-between mb-4">
                  <button
                    onClick={() => setShowPDFUpload(false)}
                    className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-md text-gray-500 hover:text-gray-700 dark:text-white/50 dark:hover:text-gray-200 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <PDFUpload
                  onTreeGenerated={(tree) => {
                    console.log('🌳 Citation tree generated from PDF:', tree);
                    setShowPDFUpload(false);

                    // Show the citation tree
                    window.dispatchEvent(new CustomEvent('showCitationTree', {
                      detail: {
                        id: tree.id,
                        tree: tree,
                        jobId: tree.citationJobUuid,
                        paperKnowledgeBase: tree.paperKnowledgeBase,
                        type: 'tree'
                      }
                    }));
                  }}
                  onClose={() => setShowPDFUpload(false)}
                />
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Share Dialog */}
      <ShareDialog
        open={showShareDialog}
        onOpenChange={setShowShareDialog}
        conversationId={currentConversationId}
        conversationTitle={conversations.find(conv => conv.id === currentConversationId)?.title}
      />

      <Dialog open={quotaExhaustionModalOpen} onOpenChange={setQuotaExhaustionModalOpen}>
        <DialogContent className="max-w-md border border-[#3a3a3a] bg-[#1e1e1e] text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold text-white">Try Cicadus</DialogTitle>
            <DialogDescription className="text-left text-sm text-white/70">
              You&apos;ve used your free research quota for now. Upgrade for more depth, speed, and room to explore papers.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2.5 py-2 text-sm text-white/85">
            <li className="flex gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#7AB627]" aria-hidden />
              <span>Higher limits for research runs and citation tree jobs</span>
            </li>
            <li className="flex gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#7AB627]" aria-hidden />
              <span>Priority when PDFs and large graphs need extra time</span>
            </li>
          </ul>
          <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 sm:w-auto"
              onClick={() => setQuotaExhaustionModalOpen(false)}
            >
              Not now
            </Button>
            <Button
              type="button"
              className="w-full bg-[#7AB627] text-black hover:bg-[#6BA622] sm:w-auto"
              asChild
            >
              <Link href="/pricing">View plans &amp; pricing</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}

// Default export for compatibility
export default ChatForm;