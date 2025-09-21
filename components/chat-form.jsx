"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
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
  Search as SearchIcon,
  MoreHorizontal as MoreHorizontalIcon,
  Trash2 as Trash2Icon,
  LogOut as LogOutIcon,
  Paperclip as PaperclipIcon,
  Clipboard,
  ThumbsUp,
  ThumbsDown,
  Check,
  DiamondPlus,
  Layout,
  Mic,
  Plus,
  FileText,
  Clock,
  Upload,
  Search,
  TrendingUp,
  GitCompare,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import ReactMarkdown from "react-markdown";
import { TypingAnimation } from "@/components/typing-animation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import CitationTreePopup from "@/components/citationTree/citationTreePopup";
import TreeNodeHorizontal from "@/components/citationTree/treeNodeHorizontal";
import NoteTakingPanel from "@/components/notes/NoteTakingPanel";
import PDFUpload from "@/components/PDFUpload";


export function ChatForm() {
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [currentConversationId, setCurrentConversationId] = useState(null);
  const [conversationWasNew, setConversationWasNew] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentMessageId, setCurrentMessageId] = useState(null);
  const [error, setError] = useState(null);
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
  const [thinkingPhase, setThinkingPhase] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [activeDropdownId, setActiveDropdownId] = useState(null);
  const [isResearch, setIsResearch] = useState(false);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [isResponding, setIsResponding] = useState(false);
  const [showNotesPanel, setShowNotesPanel] = useState(false);
  const [showPDFUpload, setShowPDFUpload] = useState(false);
  const [activeJobIds, setActiveJobIds] = useState([]);
  const [completedJobIds, setCompletedJobIds] = useState([]);
  const [processingLock, setProcessingLock] = useState(false);


  const { user, loading: authLoading, signOut } = useAuth();

  const router = useRouter();
  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const dropZoneRef = useRef(null);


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

  useEffect(() => {
    if (!user && !authLoading) {
      router.push('/login');
      return;
    }

    if (user && !authLoading) {
      const loadInitialData = async () => {
        try {
          console.log("🔄 Loading initial conversations...");
          const convs = await loadConversations();

          if (!convs || convs.length === 0) {
            console.log("📝 No conversations found, creating new one...");
            const newConv = await chatService.createConversation();
            setConversations([newConv]);
            setCurrentConversationId(newConv.id);
            setMessages([]);
            setConversationWasNew(true);
            setCitationId(null);
          } else {
            // Get saved conversation ID from localStorage
            const savedConversationId = localStorage.getItem('currentConversationId');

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

                  setMessages(restoredMsgs);
                  
                  // Set loading states to ensure UI shows thinking animation
                  if (thinkingData.isThinking) {
                    setIsGenerating(true);
                    setIsLoading(true);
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
                  setMessages(msgs);
                }
              } else {
                setMessages(msgs);
              }

              setConversationWasNew(msgs.length === 0);
            } catch (msgError) {
              console.error("❌ Error loading messages:", msgError);
              setError("Failed to load conversation messages. Please try refreshing the page.");
              setMessages([]);
              setConversationWasNew(true);
            }
          }
        } catch (error) {
          console.error("❌ Error in initial data load:", error);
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
  }, [user, authLoading]);


  useEffect(() => {
    if (currentConversationId && user) {
      const loadConversationMessages = async () => {
        try {
          console.log(`🔄 Loading messages for conversation: ${currentConversationId}`);
          const msgs = await chatService.getConversation(currentConversationId);
          setMessages(msgs);
          setConversationWasNew(msgs.length === 0);

          // Scroll to bottom after loading
          setTimeout(() => {
            scrollToBottom(true);
          }, 100);
        } catch (error) {
          console.error("❌ Error loading conversation messages:", error);
          setError("Failed to load messages. Please try refreshing the page.");
          setMessages([]);
          setConversationWasNew(true);
        }
      };

      loadConversationMessages();
    }
  }, [currentConversationId, user]);

  useEffect(() => {
    if (!currentConversationId) setConversationWasNew(true);
  }, [currentConversationId]);

  // Clear completed jobs when starting a new conversation
  useEffect(() => {
    if (conversationWasNew) {
      clearCompletedJobs();
    }
  }, [conversationWasNew]);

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
      setShowScrollButton(!isNearBottom);
    };

    container.addEventListener('scroll', handleScroll);
    return () => container.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (currentConversationId) {
      localStorage.setItem('currentConversationId', currentConversationId);
    }
  }, [currentConversationId]);

  // Listen for citation tree show events
  useEffect(() => {
    const handleShowCitationTree = (event) => {
      const { id, tree } = event.detail;
      console.log('🌳 Received showCitationTree event:', { id, tree });

      if (tree) {
        setSelectedCitationId(id);
        setSelectedCitationData(tree);
        setCitationTreeData(tree);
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

          // Update the thinking message with job status for progress tracking
          console.log(`📊 Updating job status: ${job.status}, processingTime: ${job.processingTimeMs}ms, jobType: ${job.jobType}, progress: ${job.progress}% (type: ${typeof job.progress}), progressMessage: ${job.progressMessage}`);
          console.log(`📊 Job result structure:`, {
            hasResult: !!job.result,
            hasPapers: !!(job.result?.papers),
            papersLength: job.result?.papers?.length || 0,
            resultKeys: job.result ? Object.keys(job.result) : []
          });
          
          // Always ensure thinking state is maintained during polling
          setMessages(prev => prev.map(m =>
            m.id === placeholderId
              ? { ...m, jobStatus: job.status, processingTime: job.processingTimeMs, jobType: job.jobType, progress: job.progress, progressMessage: job.progressMessage, isThinking: true }
              : m
          ));
          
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
              if (job.result?.papers && Array.isArray(job.result.papers)) {
                console.log('📊 Research job completed with papers, processing results:', job.result);
                const finalMsg = await processResearchResponse(job.result, userQuery);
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
                console.error('❌ Research job completed but no papers found:', job.result);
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
          if (finalJob.status === 'complete' && finalJob.jobType === 'research' && finalJob.result?.papers) {
            console.log('📊 Job completed during final check, processing results:', finalJob.result);
            const finalMsg = await processResearchResponse(finalJob.result, userQuery);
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
      await chatService.deleteConversation(conversationId);
      setConversations(prev => prev.filter(conv => conv.id !== conversationId));
      if (currentConversationId === conversationId) {
        setCurrentConversationId(null);
        setMessages([]);
        if (!conversationWasNew) {
          await createNewChat();
        }
      }
    } catch (error) {
      console.error('Error deleting conversation:', error);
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
      contentType: "chat"
    };
  };

  // Define processResearchResponse at component level so it can be accessed by polling
  const processResearchResponse = async (data, userQuery = null) => {
    // Helper function to ensure string values
    const ensureString = (value) => {
      if (typeof value === 'string') return value.trim();
      if (typeof value === 'object') return String(value).trim();
      if (value === null || value === undefined) return '';
      return String(value).trim();
    };

    // Process papers first
    const processedPapers = Array.isArray(data.papers)
      ? data.papers.map(paper => {
        // Process authors - handle both string and object formats
        let authorString;
        if (Array.isArray(paper.authors)) {
          authorString = paper.authors.map(author => {
            if (typeof author === 'string') return author;
            // Handle author object format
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
          citation: ensureString(paper.citation) || "",
          link: ensureString(paper.url || paper.link) || "#",
          source: paper.source,
          searchStrategy: paper.searchStrategy,
          relevanceScore: paper.relevanceScore,
          relevanceReason: paper.relevanceReason
        };
      })
      : [];

    // Use enhanced summary if available, otherwise fall back to legacy format
    let prelude, conclusion, keyFindings;

    if (data.enhancedSummary) {
      prelude = data.enhancedSummary.prelude || "Here are some relevant papers I found:";
      keyFindings = data.enhancedSummary.keyFindings || "";
      conclusion = data.enhancedSummary.conclusion || "Would you like me to explain any specific concepts from these papers in more detail?";
    } else {
      prelude = data.prelude || "Here are some relevant papers I found:";
      conclusion = data.conclusion || "Would you like me to explain any specific concepts from these papers in more detail?";
    }

    const formattedContent = {
      prelude,
      papers: processedPapers,
      conclusion,
      enhancedSummary: data.enhancedSummary,
      searchMetadata: data.searchMetadata,
      metadata: data.metadata
    };

    return {
      id: data.id || Date.now().toString(),
      role: "assistant",
      content: JSON.stringify(formattedContent),
      conversation_id: currentConversationId,
      contentType: "research" // Mark as research type for rendering
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ((!input.trim() && !fileContent) || isLoading || !user) return;

    let conversationId = currentConversationId;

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
            }
          }
        }

        // Create conversation if none
        if (!conversationId) {
          const newConversation = await chatService.createConversation();
          conversationId = newConversation.id;
          setCurrentConversationId(newConversation.id);
          setConversations((prev) => [newConversation, ...prev]);
        }

        // Save user message to DB
        await chatService.saveMessage(conversationId, userMessage.content, userMessage.role);

        // Decide if it's a research or chat request
        const endpoint = "/api/router";

        const payload = {
          messages: [...messages, userMessage],
          fileContent,
          fileName: uploadedFile?.name,
        };

        const controller = new AbortController();
        timeout = setTimeout(() => { // Assign to the outer timeout variable
          controller.abort();
        }, 180000); // 3 minutes timeout

        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal, // Add abort signal for timeout
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          console.error("❌ API Error:", response.status, errorData);

          // Handle specific error types
          if (response.status === 504) {
            throw new Error("Request timed out. The server is taking too long to respond. Please try a simpler query or try again later.");
          } else if (response.status >= 500) {
            throw new Error("Server error. Please try again in a moment.");
          } else {
            throw new Error(errorData.message || `Request failed with status ${response.status}`);
          }
        }

        const data = await response.json();
        let assistantMessage;

        // Debug log for needsClarification and intent
        console.log('[DEBUG] API response:', data);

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

          const pollIntervalMs = 2000;
          const maxPolls = 450; // ~15 minutes for research jobs

          const pollUntilComplete = async () => {
            let polls = 0;
            while (polls < maxPolls) {
              try {
                const res = await fetch(`/api/citation-jobs/status/${data.jobId}`);
                if (!res.ok) throw new Error(`Status HTTP ${res.status}`);
                const job = await res.json();

                // Update the thinking message with job status for progress tracking
                console.log(`📊 Updating job status: ${job.status}, processingTime: ${job.processingTimeMs}ms, jobType: ${job.jobType}, progress: ${job.progress}%, progressMessage: ${job.progressMessage}`);
                setMessages(prev => prev.map(m =>
                  m.id === placeholderId
                    ? { ...m, jobStatus: job.status, processingTime: job.processingTimeMs, jobType: job.jobType, progress: job.progress, progressMessage: job.progressMessage, isThinking: true }
                    : m
                ));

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

                if (job.status === 'complete' && job.jobType === 'research' && job.result?.papers) {
                  // Double-check if job was already completed to prevent race conditions
                  if (isJobCompleted(data.jobId)) {
                    console.log('⚠️ Job already completed by another process, stopping polling:', data.jobId);
                    removeActiveJob(data.jobId);
                    return;
                  }

                  // Mark job as completed immediately to prevent duplicate processing
                  markJobCompleted(data.jobId);

                  console.log('📊 Research job completed, processing results:', job.result);
                  const finalMsg = await processResearchResponse(job.result, userMessage.content);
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
                if (finalJob.status === 'complete' && finalJob.jobType === 'research' && finalJob.result?.papers) {
                  console.log('📊 Job completed during final check, processing results:', finalJob.result);
                  const finalMsg = await processResearchResponse(finalJob.result, userMessage.content);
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
          console.log('[DEBUG] Showing clarification message:', data.content);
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
          console.log('[DEBUG] Showing research response:', data.papers);
          assistantMessage = await processResearchResponse(data, userMessage.content);
        } else {
          setIsResearch(false);
          console.log('[DEBUG] Showing chat response:', data.content);
          assistantMessage = processChatResponse(data);
        }

        // Debug log for final assistantMessage
        console.log('[DEBUG] Final assistantMessage:', assistantMessage);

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
        setError("An error occurred. Please try again.");
        // Remove user message and placeholder if error
        setMessages((prev) => prev.filter((msg) => msg.id !== userMessage.id && msg.id !== placeholderId));
      } finally {
        setIsLoading(false);
        setIsGenerating(false);
        clearTimeout(timeout);
      }
    })();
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
      const textarea = document.querySelector('textarea[placeholder="Ask Cicadus"]');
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

    if (user.user_metadata?.full_name) {
      return user.user_metadata.full_name.split(' ')[0];
    }

    if (user.email) {
      const namePart = user.email.split('@')[0];
      const firstName = namePart.split(/[._-]/)[0];
      return firstName.charAt(0).toUpperCase() + firstName.slice(1);
    }

    return "Scholar";
  }, [user]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1E1E1E]">
        <div className="text-white">Loading...</div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <TooltipProvider>
      <div className="min-h-screen flex flex-col font-poppins sm:flex-row relative bg-[#1B1B1B]">

        {/* Sidebar Container */}
        <div
          className={`fixed left-0 top-0 z-50 h-screen bg-[#121212] border-r border-transparent transition-all duration-300 ease-in-out ${sidebarCollapsed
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
              className="fixed inset-0 bg-black/50 z-30 md:hidden transition-opacity duration-100"
              onClick={() => setSidebarCollapsed(true)}
            />
          )}

          <div className="flex flex-col h-full p-3 lg:p-3 p-4  relative z-50 bg-[#121212]">
            {/* Sidebar Header */}
            <div className="flex justify-between items-center mb-6 lg:mb-6 mb-8">
              <button
                onClick={() => setSidebarCollapsed(prev => !prev)}
                className="p-3 hover:bg-[#3A3A3A] rounded-full transition-colors"
              >
                <Menu className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 text-gray-300" />
              </button>
              <button className={`p-2 hover:bg-[#3A3A3A] rounded-full transition-opacity duration-150 ease-out ${sidebarCollapsed ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                <SearchIcon className="h-4 w-4 lg:h-4 lg:w-4 h-5 w-5 text-gray-300" />
              </button>
            </div>

            {/* New Chat and Saved Papers */}
            <div className="space-y-1.5 lg:space-y-1.5 space-y-2 mb-6 lg:mb-6 mb-8">
              <button onClick={createNewChat} className="flex items-center gap-3 w-full px-3 py-2 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md">
                <FilePenLine className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 mr-1 flex-shrink-0" />
                <span className={`whitespace-nowrap overflow-hidden transition-all duration-150 ease-out ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>New chat</span>
              </button>
              <button
                onClick={() => router.push('/saved-papers')}
                className="flex items-center gap-3 w-full px-3 py-2 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md"
              >
                <DiamondPlus className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 mr-1 flex-shrink-0" />
                <span className={`whitespace-nowrap overflow-hidden transition-all duration-150 ease-out ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>Saved Papers</span>
              </button>

              <button
                onClick={() => setShowNotesPanel(!showNotesPanel)}
                className="flex items-center gap-3 w-full px-3 py-2 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md"
              >
                <FileText className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 mr-1 flex-shrink-0" />
                <span className={`whitespace-nowrap overflow-hidden transition-all duration-150 ease-out ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>Research Notes</span>
              </button>


            </div>
            {/* Conversations List - make only this scrollable */}
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {!sidebarCollapsed && conversations.length > 0 && (
                <>
                  <h2 className="text-[#84CC16]/90 text-[13px] lg:text-[13px] xl:text-[14px] font-poppins font-medium px-2.5 mb-3 lg:mb-3 xl:mb-4 flex-shrink-0 transition-all duration-150 ease-out">Recent</h2>
                  {error && (
                    <div className="bg-red-500/10 border border-red-500 text-red-500 lg:text-xs xl:text-sm p-2 lg:p-2 p-3 rounded mb-3 lg:mb-3 mb-4 w-full flex-shrink-0">
                      {error}
                    </div>
                  )}
                  <div className="flex-1 overflow-y-auto space-y-0.5 lg:space-y-0.5 space-y-1 w-full scrollbar-hide">
                    {conversations.map((conv, index) => {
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
                          }}
                        >
                          <span className={cn("text-xs lg:text-xs truncate text-left",
                            currentConversationId === conv.id ? "text-[#E4FFCD]/90" : "text-gray-300"
                          )}>{customTitle}</span>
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
                                  <button
                                    className="flex items-center gap-2 w-full px-2 lg:px-2 px-3 py-1.5 lg:py-1.5 py-2 text-xs lg:text-xs text-sm text-gray-300 hover:bg-[#3A3A3A]"
                                    onClick={() => console.log("Pin chat:", conv.id)}
                                  >
                                    <DiamondPlus className="h-3 w-3 lg:h-3 lg:w-3 h-4 w-4" />
                                    <span>Pin</span>
                                  </button>
                                  <button
                                    className="flex items-center gap-2 w-full px-2 lg:px-2 px-3 py-1.5 lg:py-1.5 py-2 text-xs lg:text-xs text-sm text-gray-300 hover:bg-[#3A3A3A]"
                                    onClick={() => console.log("Rename chat:", conv.id)}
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
                </>
              )}
            </div>

            {/* Settings Button - sticky at bottom */}
            <div className="sticky bottom-0 left-0 right-0 bg-[#11111] pt-3 pb-2 z-10">
              <Popover>
                <PopoverTrigger asChild>
                  <button className="flex items-center gap-3 w-full px-2.5 py-1.5 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md">
                    <Settings className="h-4 w-4 lg:h-4 lg:w-4 h-5 w-5 flex-shrink-0" />
                    <span className={`whitespace-nowrap overflow-hidden transition-all duration-150 ease-out ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>Settings</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-52 lg:w-52 w-60 bg-[#282928] border-[#3A3A3A] text-white p-2" side="top" align="end" alignOffset={-120}>
                  <div className="flex flex-col gap-1">
                    <button className="flex items-center gap-3 w-full px-2 lg:px-2 px-3 py-1.5 lg:py-1.5 py-2 text-xs lg:text-xs text-sm text-gray-200 hover:bg-[#3A3A3A] rounded-md text-left">
                      <User className="h-4 w-4" />
                      <span>Personalization</span>
                    </button>
                    <button className="flex items-center gap-3 w-full px-2 lg:px-2 px-3 py-1.5 lg:py-1.5 py-2 text-xs lg:text-xs text-sm text-gray-200 hover:bg-[#3A3A3A] rounded-md text-left">
                      <Bot className="h-4 w-4" />
                      <span>AI assistant behavior</span>
                    </button>
                    <button className="flex items-center gap-3 w-full px-2 lg:px-2 px-3 py-1.5 lg:py-1.5 py-2 text-xs lg:text-xs text-sm text-gray-200 hover:bg-[#3A3A3A] rounded-md text-left">
                      <ShieldCheck className="h-4 w-4" />
                      <span>Data and privacy</span>
                    </button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>

        {/* Main Chat Form */}
        <div
          className={`flex-1 flex flex-col bg-[#1B1B1B] transition-all duration-200 ease-out ${
            // On mobile, always full width. On md+, adjust based on sidebar state
            'ml-0 md:ml-20 md:transition-all md:duration-200 md:ease-out'
            } ${!sidebarCollapsed ? 'md:ml-[256px]' : ''
            }`}
        >
          {conversationWasNew ? (
            <div className="flex flex-col h-full bg-[#1B1B1B] text-white mb-15 ">
              <header className="flex items-center justify-end p-4 relative">
                <div className="flex items-center gap-2">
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
                    <div className="absolute right-0 mt-10 w-48 bg-[#282928] border border-[#3A3A3A] rounded-md shadow-xl z-50">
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
              <main className="flex-1 flex flex-col items-center justify-center p-4">
                <h1 className="text-5xl lg:text-4xl text-[#8BFF7D] font-poppins font-normal mb-8 lg:mb-6 mb-8 tracking-wide">
                  Hi, {displayName}
                </h1>
                <div className="w-full max-w-3xl  lg:max-w-2xl max-w-3xl relative">
                  <form
                    onSubmit={handleSubmit}
                    className="relative flex flex-col bg-[#191919] py-3 rounded-2xl shadow-lg border-2 border-[#2F2F2F]"
                  >
                    {uploadedFile && (
                      <div className="px-4 pt-3">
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
                      placeholder="Ask Cicadus"
                      className="min-h-[32px] lg:min-h-[20px] max-h-[200px] lg:max-h-[180px] w-full resize-none bg-transparent px-4 lg:px-3 pt-1 pb-14 lg:pb-12 focus:outline-none text-white text-normal lg:text-sm font-poppins placeholder-white/50"
                      rows={1}
                      style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSubmit(e);
                        }
                      }}
                    />
                    <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-3 py-2 bg-transparent">
                      <div className="flex items-center gap-1">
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
                          className="p-1 hover:bg-gray-800 rounded-md"
                        >
                          <PaperclipIcon className="h-5 w-5 text-white/50" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPDFUpload(true)}
                          className="p-1 hover:bg-gray-800 rounded-md"
                          title="Upload PDF for Citation Tree"
                        >
                          <Upload className="h-5 w-5 text-white/50" />
                        </button>

                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="p-1 hover:bg-gray-800 rounded-md"
                        >
                          <MoreHorizontalIcon className="h-5 w-5 text-white/50" />
                        </button>
                        <button
                          type="submit"
                          disabled={!input.trim() || isLoading}
                          className="p-1.5  hover:bg-[#3A3A3A] rounded-md disabled:opacity-50 disabled:border-gray-600 disabled:cursor-not-allowed transition-colors"
                        >
                          <ArrowUp className={`h-5 w-5 ${input.trim() ? 'text-lime-500' : 'text-gray-500'} disabled:text-gray-600`} />
                        </button>
                      </div>
                    </div>
                  </form>


                  {/* Suggestive Divs */}
                  <div className="mt-4 animate-slide-in-up">
                    <div className="flex justify-left">
                      <button
                        onClick={() => setInputAndFocus("I need papers relevant to ")}
                        className="group px-3 py-1.5 bg-[#1A1A1A] hover:bg-[#2A2A2A] text-[#8BFF7D]/60 hover:text-[#8BFF7D]/100 border border-[#8BFF7D]/20 hover:border-[#8BFF7D]/70 rounded-full transition-all duration-200 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <div className="p-1 bg-[#B7FF77]/10 group-hover:bg-[#B7FF77]/20 rounded-full transition-colors">
                            <Search className="h-3.5 w-3.5 text-[#B7FF77]" />
                          </div>
                          <span className="font-light font-poppins text-xs">Search Papers</span>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              </main>
            </div>
          ) : (
            <div
              ref={dropZoneRef}
              className={cn(
                "h-full flex flex-col relative",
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
              {/* Top Bar with Avatar */}
              <div className="h-16 lg:h-14 border-b border-transparent flex items-center justify-between px-4 lg:px-3 sticky top-0 bg-[#1B1B1B] z-10">
                <div className="flex items-center gap-4 lg:gap-3">
                  {/* Mobile hamburger menu button */}
                  <button
                    onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                    className="p-2 hover:bg-[#3A3A3A] rounded-md md:hidden"
                  >
                    <Menu className="h-5 w-5 text-gray-300" />
                  </button>
                  <div className="text-[#fff] text-[16px] lg:text-[14px] font-poppins font-normal">
                    {conversations.find(conv => conv.id === currentConversationId)?.title || "New Chat"}
                  </div>
                </div>
                <div className="flex items-center gap-3 lg:gap-2">
                  <button className="flex items-center gap-2 px-3 lg:px-2 py-1.5 lg:py-1 bg-[#1B1B1B] text-sm lg:text-xs font-poppins text-white hover:bg-[#3A3A3A] rounded-xl transition-colors">
                    <Share className="h-4 w-4 lg:h-3 lg:w-3" />
                    <span>Share</span>
                  </button>
                  <button
                    onClick={() => deleteConversation(currentConversationId)}
                    className="p-2 lg:p-1.5 bg-[#1B1B1B] text-white hover:bg-[#3A3A3A] rounded-xl transition-colors"
                  >
                    <Trash2Icon className="h-4 w-4 lg:h-3 lg:w-3" />
                  </button>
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
                    <div className="absolute right-0 mt-10 w-48 bg-[#282928] border border-[#3A3A3A] rounded-md shadow-xl z-50">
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

              {/* Message Area */}
              <div
                ref={scrollContainerRef}
                className="flex-1 overflow-y-auto pb-32 scroll-smooth chat-container relative custom-scrollbar"
                style={{
                  overscrollBehavior: 'contain'
                }}
              >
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
                />

                {/* Scroll to bottom button */}
                {showScrollButton && (
                  <div className="fixed bottom-24 right-8 z-50">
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
              <div className={`fixed bottom-0 left-0 right-0 bg-[#1B1B1B] py-6 lg:py-4 transition-all duration-300 ease-in-out ${
                // On mobile, full width. On md+, adjust based on sidebar state
                'md:left-20'
                } ${!sidebarCollapsed ? 'md:left-[256px]' : ''
                }`}>
                <div className="max-w-[800px] lg:max-w-[700px] mx-auto px-8 lg:px-6">
                  <form
                    onSubmit={handleSubmit}
                    className="relative flex flex-col bg-[#191919] py-3 rounded-2xl shadow-lg border-2 border-[#2F2F2F]"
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
                      placeholder="Ask Cicadus"
                      className="min-h-[24px] lg:min-h-[20px] max-h-[200px] lg:max-h-[180px] w-full resize-none bg-transparent px-6 lg:px-4 pt-0 pb-14 lg:pb-12 focus:outline-none text-white text-normal lg:text-sm font-poppins placeholder-white/30"
                      rows={1}
                      style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSubmit(e);
                        }
                      }}
                    />
                    <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-3 lg:px-2 py-2 lg:py-1.5 bg-transparent">
                      <div className="flex items-center gap-1">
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
                          className="p-2 lg:p-1.5 border border-transparent hover:text-lime-500 rounded-md transition-colors"
                        >
                          <PaperclipIcon className={`h-5 w-5 lg:h-4 lg:w-4 ${input.trim() ? 'text-lime-500' : 'text-neutral-600'} disabled:text-gray-900`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPDFUpload(true)}
                          className="p-2 lg:p-1.5 border border-transparent hover:text-lime-500 rounded-md transition-colors"
                          title="Upload PDF for Citation Tree"
                        >
                          <Upload className={`h-5 w-5 lg:h-4 lg:w-4 ${input.trim() ? 'text-lime-500' : 'text-neutral-600'} disabled:text-gray-900`} />
                        </button>

                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="p-1 hover:bg-gray-800 rounded-md"
                        >
                          <MoreHorizontalIcon className="h-5 w-5 lg:h-4 lg:w-4 text-white/50" />
                        </button>
                        <button
                          type="submit"
                          disabled={!input.trim() || isLoading}
                          className="p-2 lg:p-1.5 hover:bg-[#3A3A3A] rounded-md disabled:opacity-50 disabled:border-gray-600 disabled:cursor-not-allowed transition-colors"
                        >
                          <ArrowUp className={`h-5 w-5 lg:h-4 lg:w-4 ${input.trim() ? 'text-lime-500' : 'text-neutral-500'} disabled:text-gray-600`} />
                        </button>
                      </div>
                    </div>
                  </form>
                  <div className="text-center mt-2 lg:mt-1.5 text-xs lg:text-[11px] text-gray-300">
                    Cicadus can make mistakes. Check important info.
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        {/* Citation Tree Popup */}
        {treePopupOpen && selectedCitationData && (
          <CitationTreePopup
            open={treePopupOpen}
            onOpenChange={(isOpen) => {
              setTreePopupOpen(isOpen);
              if (!isOpen) {
                // Clear citation data when closing popup
                setSelectedCitationId(null);
                setSelectedCitationData(null);
              }
            }}
            citationId={selectedCitationId}
            citationData={selectedCitationData}
          />
        )}

        {/* Notes Panel */}
        {showNotesPanel && (
          <div className="fixed right-0 top-0 h-full w-96 bg-[#1a1a1a] border-l border-gray-800 z-40 shadow-xl">
            <div className="h-full flex flex-col">
              <div className="p-4 border-b border-gray-800 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Research Notes</h2>
                <button
                  onClick={() => setShowNotesPanel(false)}
                  className="p-2 hover:bg-gray-800 rounded-md text-white/50 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1">
                <NoteTakingPanel
                  conversationId={currentConversationId}
                  showAllNotes={true}
                  onNoteCreated={(note) => {
                    // Optional: Handle note creation, maybe show a toast
                    console.log('Note created:', note);
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* PDF Upload Modal */}
        {showPDFUpload && (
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
    </TooltipProvider>
  );
}