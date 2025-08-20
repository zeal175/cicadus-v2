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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import ReactMarkdown from "react-markdown";
import { TypingAnimation } from "@/components/typing-animation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import CitationTreePopup from "@/components/citationTree/citationTreePopup";
import { TreeNodeHorizontal } from "@/components/citationTree/treeNodeHorizontal";
import SplitLayout from "@/components/layouts/SplitLayout";
import NoteTakingPanel from "@/components/notes/NoteTakingPanel";
import CitationJobsPanel from "@/components/citationJobs/CitationJobsPanel";
import { useCitationJobs } from "@/hooks/use-citation-jobs";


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
  const [isSplitLayout, setIsSplitLayout] = useState(false);
  const [isLoadingTree, setIsLoadingTree] = useState(false);
  const [citationId, setCitationId] = useState(null);
  const [treePopupOpen, setTreePopupOpen] = useState(false);
  const [selectedCitationId, setSelectedCitationId] = useState(null);
  const [selectedCitationData, setSelectedCitationData] = useState(null);
  const [thinkingPhase, setThinkingPhase] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeDropdownId, setActiveDropdownId] = useState(null);
  const [isResearch, setIsResearch] = useState(false);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [isResponding, setIsResponding] = useState(false);
  const [showNotesPanel, setShowNotesPanel] = useState(false);
  const [showCitationJobs, setShowCitationJobs] = useState(false);

  const { user, loading: authLoading, signOut } = useAuth();
  const { 
    submitResearchJob, 
    submitCitationTreeJob, 
    isSubmitting: isSubmittingJob 
  } = useCitationJobs();
  const router = useRouter();
  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const dropZoneRef = useRef(null);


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
              setMessages(msgs);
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ((!input.trim() && !fileContent) || isLoading || !user) return;

    let conversationId = currentConversationId;

    // Define processResearchResponse here where it has access to conversationId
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
              link: ensureString(paper.url || paper.link) || "#"
            };
          })
        : [];

      // Generate dynamic prelude and conclusion if userQuery is provided
      let prelude = data.prelude || "Here are some relevant papers I found:";
      let conclusion = data.conclusion || "Would you like me to explain any specific concepts from these papers in more detail?";

      if (userQuery && processedPapers.length > 0) {
        try {
          const summaryResponse = await fetch('/api/research/generate-summary', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userQuery,
              papers: processedPapers
            })
          });

          if (summaryResponse.ok) {
            const summaryData = await summaryResponse.json();
            prelude = summaryData.prelude || prelude;
            conclusion = summaryData.conclusion || conclusion;
          }
        } catch (error) {
          console.error('Error generating dynamic summary:', error);
          // Keep default values
        }
      }

      const formattedContent = {
        prelude,
        papers: processedPapers,
        conclusion
      };

      return {
        id: data.id || Date.now().toString(),
        role: "assistant",
        content: JSON.stringify(formattedContent),
        conversation_id: conversationId,
        contentType: "research" // Mark as research type for rendering
      };
    };

    const processChatResponse = (data) => {
      return {
        id: data.id || Date.now().toString(),
        role: "assistant",
        content: data.content?.trim() || "No response received.",
        conversation_id: conversationId,
        contentType: "chat"
      };
    };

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

        // Check if this is a background job response
        if (data.jobId && (data.status === "processing" || data.jobSubmitted)) {
          console.log('🔄 Background job created:', data.jobId);
          // Do not render any interim text; keep the existing thinking bubble
          // Poll the job and replace the placeholder when complete

          const pollIntervalMs = 2000;
          const maxPolls = 180; // ~6 minutes

          const pollUntilComplete = async () => {
            let polls = 0;
            while (polls < maxPolls) {
              try {
                const res = await fetch(`/api/citation-jobs/status/${data.jobId}`);
                if (!res.ok) throw new Error(`Status HTTP ${res.status}`);
                const job = await res.json();

                if (job.status === 'complete' && job.jobType === 'research' && job.result?.papers) {
                  const finalMsg = await processResearchResponse({ papers: job.result.papers }, userMessage.content);
                  setMessages(prev => prev.map(m => m.id === placeholderId ? finalMsg : m));
                  setCurrentMessageId(finalMsg.id);
                  setIsGenerating(false);
                  setIsLoading(false);
                  setIsResearch(true);
                  await chatService.saveMessage(conversationId, finalMsg.content, finalMsg.role);
                  return;
                }

                if (job.status === 'complete' && job.jobType === 'chat' && job.result?.content) {
                  const finalMsg = processChatResponse({ content: job.result.content });
                  setMessages(prev => prev.map(m => m.id === placeholderId ? finalMsg : m));
                  setCurrentMessageId(finalMsg.id);
                  setIsGenerating(false);
                  setIsLoading(false);
                  setIsResearch(false);
                  await chatService.saveMessage(conversationId, finalMsg.content, finalMsg.role);
                  return;
                }

                if (job.status === 'error') {
                  const jobTypeText = job.jobType === 'research' ? 'Research' : job.jobType === 'chat' ? 'Chat' : 'Job';
                  const errMsg = processChatResponse({ content: job.error || `${jobTypeText} processing failed. Please try again.` });
                  setMessages(prev => prev.map(m => m.id === placeholderId ? errMsg : m));
                  setCurrentMessageId(errMsg.id);
                  setIsGenerating(false);
                  setIsLoading(false);
                  return;
                }
              } catch (_) {
                // ignore transient errors
              }
              polls += 1;
              await new Promise(r => setTimeout(r, pollIntervalMs));
            }

            const timeoutMsg = processChatResponse({ content: 'Still working on your request. Please wait a bit longer or try again.' });
            setMessages(prev => prev.map(m => m.id === placeholderId ? timeoutMsg : m));
            setCurrentMessageId(timeoutMsg.id);
            setIsGenerating(false);
            setIsLoading(false);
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
          setIsSplitLayout(true);
        } else if (assistantMessage.intent === "research" && assistantMessage.tree) {
          setCitationId(assistantMessage.tree.id);
          setCitationTreeData(assistantMessage.tree);
          setIsSplitLayout(true);
        }
        
        // For immediate responses (not background jobs), replace the placeholder now
        setMessages((prev) => prev.map(msg => 
          msg.id === placeholderId ? assistantMessage : msg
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
    setIsSplitLayout(false)
  }

  // Handler for potential research job submission
  const handlePotentialResearchJob = async (query) => {
    try {
      // Check if this looks like a research request
      const researchKeywords = ['research', 'papers', 'find', 'search', 'literature', 'studies'];
      const hasResearchKeywords = researchKeywords.some(keyword => 
        query.toLowerCase().includes(keyword)
      );

      if (hasResearchKeywords && query.length > 10) {
        // Clean up the query
        const cleanQuery = query
          .replace(/research|papers|find|search|literature|studies|for|about|on/gi, '')
          .replace(/["']/g, '')
          .trim();

        if (cleanQuery && cleanQuery.length > 3) {
          console.log(`🚀 Submitting research job for: "${cleanQuery}"`);
          
          // Show the citation jobs panel
          setShowCitationJobs(true);
          
          // Submit the research job
          await submitResearchJob(cleanQuery);
          
          // Add a message indicating the job was submitted
          const jobMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            content: `I'm searching for papers about "${cleanQuery}". This may take a moment to find the most relevant research. You can monitor the progress in the Citation Jobs panel.`,
            conversation_id: currentConversationId,
            contentType: "chat",
            intent: "researchJobSubmitted"
          };

          setMessages(prev => [...prev, jobMessage]);
          await chatService.saveMessage(currentConversationId, jobMessage.content, jobMessage.role);
        }
      }
    } catch (error) {
      console.error("Error submitting research job:", error);
      setError(`Failed to submit research job: ${error.message}`);
    }
  };

  // Function to submit citation tree job from research results
  const handleSubmitCitationTreeJob = async (paper, researchJobId = null) => {
    try {
      console.log(`🌳 Submitting citation tree job for paper: "${paper.title}"`);
      
      // Show the citation jobs panel if not already visible
      setShowCitationJobs(true);
      
      // Submit the citation tree job
      const paperId = paper.id || paper.arxivId || paper.title;
      await submitCitationTreeJob(paperId, paper.title, researchJobId);
      
      // Add a message indicating the job was submitted
      const jobMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: `I'm generating a citation tree for "${paper.title}". This may take a few minutes to analyze the paper and extract citation relationships.`,
        conversation_id: currentConversationId,
        contentType: "chat",
        intent: "citationTreeJobSubmitted"
      };

      setMessages(prev => [...prev, jobMessage]);
      await chatService.saveMessage(currentConversationId, jobMessage.content, jobMessage.role);
    } catch (error) {
      console.error("Error submitting citation tree job:", error);
      setError(`Failed to submit citation tree job: ${error.message}`);
    }
  };

  // Handler for when a research job completes
  const handleResearchJobComplete = (job) => {
    try {
      if (job.result && job.result.papers) {
        // Add a completion message with research results
        const completionMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: `✅ Research completed for "${job.title}"! Found ${job.result.papers.length} relevant papers.`,
          conversation_id: currentConversationId,
          contentType: "chat",
          intent: "research",
          papers: job.result.papers,
          onSubmitCitationTree: handleSubmitCitationTreeJob // Pass the function for paper selection
        };

        setMessages(prev => [...prev, completionMessage]);
        chatService.saveMessage(currentConversationId, completionMessage.content, completionMessage.role);

        console.log(`🎉 Research job completed for "${job.title}"`);
      }
    } catch (error) {
      console.error("Error handling research job completion:", error);
    }
  };

  // Handler for when a citation tree job completes
  const handleCitationJobComplete = (job) => {
    try {
      if (job.result && job.result.citationTree) {
        // Set the citation tree data from the completed job
        setCitationTreeData(job.result.citationTree);
        setCitationId(job.result.citationTree.id || job.jobId);
        setIsSplitLayout(true);

        // Add a completion message
        const completionMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: `✅ Citation tree for "${job.title}" is ready! Found ${job.summary?.totalCitations || 0} citations. The tree is now displayed in the split view.`,
          conversation_id: currentConversationId,
          contentType: "chat",
          intent: "citationJobComplete",
          tree: job.result.citationTree
        };

        setMessages(prev => [...prev, completionMessage]);
        chatService.saveMessage(currentConversationId, completionMessage.content, completionMessage.role);

        console.log(`🎉 Citation job completed for "${job.title}"`);
      }
    } catch (error) {
      console.error("Error handling citation job completion:", error);
    }
  };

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

  // Poll for job completion
  const pollJobStatus = async (jobId, messageId) => {
    const maxAttempts = 60; // 5 minutes (5s intervals)
    let attempts = 0;
    
    const poll = async () => {
      try {
        const response = await fetch(`/api/jobs/status/${jobId}`);
        
        if (!response.ok) {
          throw new Error(`Failed to check job status: ${response.status}`);
        }
        
        const jobData = await response.json();
        console.log(`📊 Job ${jobId} status:`, jobData.status);
        
        if (jobData.status === 'completed') {
          // Update the message with the result
          const resultMessage = {
            id: messageId,
            role: "assistant",
            content: jobData.result.content,
            conversation_id: currentConversationId,
            contentType: jobData.result.intent === "research" ? "research" : "chat",
            status: "completed",
            intent: jobData.result.intent,
            papers: jobData.result.papers,
            tree: jobData.result.tree
          };
          
          setMessages((prev) => prev.map(msg => 
            msg.id === messageId ? resultMessage : msg
          ));
          
          // Update the message in the database
          await chatService.saveMessage(currentConversationId, resultMessage.content, resultMessage.role);
          
          // Handle research results
          if (jobData.result.intent === "research" && jobData.result.papers) {
            setIsResearch(true);
            console.log('📄 Research results received:', jobData.result.papers);
          }
          
          // Handle citation tree results
          if (jobData.result.intent === "citation_tree" && jobData.result.tree) {
            setCitationId(jobData.result.tree.id);
            setCitationTreeData(jobData.result.tree);
            setIsSplitLayout(true);
            console.log('🌳 Citation tree received:', jobData.result.tree);
          }
          
          console.log('✅ Job completed successfully');
          
        } else if (jobData.status === 'failed') {
          // Update the message with error
          const errorMessage = {
            id: messageId,
            role: "assistant",
            content: `Sorry, I encountered an error while processing your request: ${jobData.error}`,
            conversation_id: currentConversationId,
            contentType: "chat",
            status: "failed"
          };
          
          setMessages((prev) => prev.map(msg => 
            msg.id === messageId ? errorMessage : msg
          ));
          
          // Update the message in the database
          await chatService.saveMessage(currentConversationId, errorMessage.content, errorMessage.role);
          
          console.log('❌ Job failed:', jobData.error);
          
        } else if (jobData.status === 'processing') {
          // Continue polling
          attempts++;
          if (attempts < maxAttempts) {
            setTimeout(poll, 5000); // Poll every 5 seconds
          } else {
            // Timeout after 5 minutes
            const timeoutMessage = {
              id: messageId,
              role: "assistant",
              content: "Sorry, the request is taking longer than expected. Please try again with a simpler question.",
              conversation_id: currentConversationId,
              contentType: "chat",
              status: "timeout"
            };
            
            setMessages((prev) => prev.map(msg => 
              msg.id === messageId ? timeoutMessage : msg
            ));
            
            await chatService.saveMessage(currentConversationId, timeoutMessage.content, timeoutMessage.role);
            
            console.log('⏰ Job polling timed out');
          }
        }
        
      } catch (error) {
        console.error('Error polling job status:', error);
        attempts++;
        if (attempts < maxAttempts) {
          setTimeout(poll, 5000);
        }
      }
    };
    
    // Start polling
    poll();
  };

  const markdownComponents = {
    p: ({ children }) => (
      <p className="text-[#CCCCCC] text-[16px] leading-relaxed tracking-wide mb-5 max-w-3xl">{children}</p>
    ),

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

    strong: ({ children }) => (
      <strong className="font-semibold text-white">{children}</strong>
    ),

    em: ({ children }) => (
      <em className="text-lime-400 not-italic">{children}</em>
    ),

    blockquote: ({ children }) => (
      <blockquote className="border-l-4 border-lime-500 pl-4 text-[#AAAAAA] italic mb-6 bg-gradient-to-r from-[#1f1f1f] to-[#2c2c2c] rounded-md py-2 px-3">
        {children}
      </blockquote>
    ),

    code: ({ children, className }) => {
      const isInline = !className;
      return isInline ? (
        <code className="bg-[#151515] text-lime-300 px-1.5 py-0.5 rounded-md text-sm font-mono">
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

    thead: ({ children }) => <thead className="bg-[#151515]">{children}</thead>,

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
    p: ({ children }) => <p className="m-0 p-0 text-[16px] lg:text-[14px] tracking-wide">{children}</p>,
    // More compact styling for user messages
    ul: ({ children }) => <ul className="list-none m-0 p-0 space-y-1 lg:space-y-0.5">{children}</ul>,
    ol: ({ children }) => <ol className="list-none m-0 p-0 space-y-1 lg:space-y-0.5">{children}</ol>,
    li: ({ children }) => <li className="m-0 p-0 text-[14px] lg:text-[12px] leading-tight">{children}</li>,
    code: ({ children }) => <code className="bg-[#222] text-white px-1 py-0.5 rounded text-xs lg:text-[11px]">{children}</code>,
    pre: ({ children }) => <pre className="bg-[#222] p-2 lg:p-1.5 rounded text-xs lg:text-[11px] my-1 overflow-x-auto">{children}</pre>,
    a: ({ href, children }) => <a href={href} className="text-blue-400 hover:underline text-[14px] lg:text-[12px]" target="_blank" rel="noopener noreferrer">{children}</a>,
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
      <div className="min-h-screen flex flex-col font-poppins sm:flex-row relative">

        {/* Sidebar Container */}
        <div
          className={`fixed left-0 top-0 z-40 h-full bg-[#101010] overflow-y-auto border-r border-transparent transition-all duration-300 ease-in-out no-scrollbar ${
            sidebarCollapsed 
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
              className="fixed inset-0 bg-black/50 z-30 md:hidden"
              onClick={() => setSidebarCollapsed(true)}
            />
          )}
          
          <div className="flex flex-col h-full p-3 lg:p-3 p-4 relative z-40 bg-[#101010]">
            {/* Sidebar Header */}
            <div className="flex justify-between items-center mb-6 lg:mb-6 mb-8">
              <button
                onClick={() => setSidebarCollapsed(prev => !prev)}
                className="p-2 hover:bg-[#3A3A3A] rounded-full transition-colors"
              >
                <Menu className="h-4 w-4 lg:h-4 lg:w-4 h-5 w-5 text-gray-300" />
              </button>
              <button className={`p-2 hover:bg-[#3A3A3A] rounded-full transition-opacity duration-200 ${sidebarCollapsed ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}> 
                <SearchIcon className="h-4 w-4 lg:h-4 lg:w-4 h-5 w-5 text-gray-300" />
              </button>
            </div>

            {/* New Chat and Saved Papers */}
            <div className="space-y-1.5 lg:space-y-1.5 space-y-2 mb-6 lg:mb-6 mb-8">
              <button onClick={createNewChat} className="flex items-center gap-3 w-full px-2.5 py-1.5 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md">
                <FilePenLine className="h-4 w-4 lg:h-4 lg:w-4 h-5 w-5 mr-1 flex-shrink-0" />
                <span className={`whitespace-nowrap overflow-hidden transition-all duration-200 ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>New chat</span>
              </button>
              <button 
                onClick={() => router.push('/saved-papers')}
                className="flex items-center gap-3 w-full px-2.5 py-1.5 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md"
              >
                <DiamondPlus className="h-4 w-4 lg:h-4 lg:w-4 h-5 w-5 mr-1 flex-shrink-0" />
                <span className={`whitespace-nowrap overflow-hidden transition-all duration-200 ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>Saved Papers</span>
              </button>
              
              <button 
                onClick={() => setShowNotesPanel(!showNotesPanel)}
                className="flex items-center gap-3 w-full px-2.5 py-1.5 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md"
              >
                <FileText className="h-4 w-4 lg:h-4 lg:w-4 h-5 w-5 mr-1 flex-shrink-0" />
                <span className={`whitespace-nowrap overflow-hidden transition-all duration-200 ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>Research Notes</span>
              </button>
              

            </div>
            {/* Conversations List - make only this scrollable */}
            <div className="flex-1 flex flex-col min-h-0">
              {conversations.length > 0 && (
                <>
                  <h2 className="text-[#84CC16]/90 text-[13px] lg:text-[13px] xl:text-[14px] font-poppins font-medium px-2.5 mb-3 lg:mb-3 xl:mb-4 flex-shrink-0">Recent</h2>
                  {error && (
                    <div className="bg-red-500/10 border border-red-500 text-red-500  lg:text-xs xl:text-sm p-2 lg:p-2 p-3 rounded mb-3 lg:mb-3 mb-4 w-full flex-shrink-0">
                      {error}
                    </div>
                  )}
                  <div className="flex-1 overflow-y-auto space-y-0.5 lg:space-y-0.5 space-y-1 w-full scrollbar-hide min-h-0">
                    {conversations.map((conv) => {
                      const customTitle = conv.title || "New Chat";
                      return (
                        <div
                          key={conv.id}
                          className={cn(
                            "flex items-center justify-between px-2.5 py-1.5 rounded-2xl lg:rounded-2xl rounded-3xl cursor-pointer group",
                            currentConversationId === conv.id
                              ? "bg-[#B7FF77]/50 "
                              : "hover:bg-[#1B1B1B]"
                          )}
                          onClick={() => {
                            setCurrentConversationId(conv.id);
                          }}
                        >
                          <span className={cn("text-xs lg:text-xs  truncate text-left",
                            currentConversationId === conv.id ? "text-[#E4FFCD]/90" : "text-gray-300"
                          )}>{customTitle}</span>
                          <div className="relative">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveDropdownId(activeDropdownId === conv.id ? null : conv.id);
                              }}
                              className="p-1 hover:bg-[#404040] rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <MoreHorizontalIcon className="h-3 w-3 lg:h-3 lg:w-3 h-4 w-4 text-gray-400" />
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
            <div className="sticky bottom-0 left-0 right-0 bg-[#101010] pt-3 pb-2 z-10">
              <Popover>
                <PopoverTrigger asChild>
                  <button className="flex items-center gap-3 w-full px-2.5 py-1.5 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md">
                    <Settings className="h-4 w-4 lg:h-4 lg:w-4 h-5 w-5 flex-shrink-0" />
                    <span className={`whitespace-nowrap overflow-hidden transition-all duration-200 ${sidebarCollapsed ? 'max-w-0 opacity-0' : 'max-w-full opacity-100'}`}>Settings</span>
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
          className={`flex-1 flex flex-col bg-[#151515] transition-all duration-300 ease-in-out ${
            // On mobile, always full width. On md+, adjust based on sidebar state
            'ml-0 md:ml-20 md:transition-all md:duration-300 md:ease-in-out'
          } ${
            !sidebarCollapsed ? 'md:ml-[256px]' : ''
          }`}
        >
          {conversationWasNew ? (
            <div className="flex flex-col h-full bg-[#151515] text-white">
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
                          className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gradient-to-r hover:from-[#B7FF77] hover:to-[#84CC16] hover:text-[#151515] flex items-center gap-2 transition-colors duration-200"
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
                <h1 className="text-5xl lg:text-4xl text-transparent bg-clip-text font-poppins font-medium bg-gradient-to-r from-[#F0FFCE] via-[#B7FF77] to-[#67FFAA] mb-8 lg:mb-6 mb-8 tracking-wide">
                  Hi, {displayName}
                </h1>
                <div className="w-full max-w-3xl lg:max-w-2xl max-w-3xl relative">
                  <form
                    onSubmit={handleSubmit}
                    className="relative flex flex-col bg-[#151515] rounded-2xl shadow-lg border border-neutral-700"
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
                      className="min-h-[24px] lg:min-h-[20px] max-h-[200px] lg:max-h-[180px] w-full resize-none bg-transparent px-4 lg:px-3 py-4 lg:py-3 pb-14 lg:pb-12 focus:outline-none text-white text-normal lg:text-sm font-poppins"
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
                          <PaperclipIcon className="h-5 w-5 text-gray-400" />
                        </button>
                        {citationTreeData && (
                          <button
                            type="button"
                            onClick={() => handleShowCitationTree(citationId)}
                            className="flex items-center gap-1 p-1 hover:bg-neutral-700 rounded-md"
                          >
                            <SearchIcon className="h-5 w-5 text-neutral-700" />
                            <span className="text-sm text-neutral-700">Show Tree</span>
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="p-1 hover:bg-gray-800 rounded-md"
                        >
                          <MoreHorizontalIcon className="h-5 w-5 text-gray-400" />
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
                  <div className="text-center mt-2 text-xs text-gray-300">
                    Cicadus can make mistakes. Check important info.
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
                "after:absolute after:inset-0 after:bg-[#151515] after:border-2 after:border-dashed after:border-[#7AB627] after:rounded-lg after:z-50"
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
              <div className="h-16 lg:h-14 border-b border-transparent flex items-center justify-between px-4 lg:px-3 sticky top-0 bg-[#151515] z-10">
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
                  <button className="flex items-center gap-2 px-3 lg:px-2 py-1.5 lg:py-1 bg-[#151515] text-sm lg:text-xs font-poppins text-white hover:bg-[#3A3A3A] rounded-xl transition-colors">
                    <Share className="h-4 w-4 lg:h-3 lg:w-3" />
                    <span>Share</span>
                  </button>
                  <button
                    onClick={() => deleteConversation(currentConversationId)}
                    className="p-2 lg:p-1.5 bg-[#151515] text-white hover:bg-[#3A3A3A] rounded-xl transition-colors"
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
                          className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gradient-to-r hover:from-[#B7FF77] hover:to-[#84CC16] hover:text-[#151515] flex items-center gap-2 transition-colors duration-200"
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
              <div className={`fixed bottom-0 left-0 right-0 bg-[#151515] py-6 lg:py-4 transition-all duration-300 ease-in-out ${
                // On mobile, full width. On md+, adjust based on sidebar state
                'md:left-20'
              } ${
                !sidebarCollapsed ? 'md:left-[256px]' : ''
              }`}>
                <div className="max-w-[800px] lg:max-w-[700px] mx-auto px-8 lg:px-6">
                  <form
                    onSubmit={handleSubmit}
                    className="relative flex flex-col bg-[#151515] rounded-3xl lg:rounded-2xl py-1 shadow-lg border border-[#333333]"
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
                      className="min-h-[24px] lg:min-h-[20px] max-h-[200px] lg:max-h-[180px] w-full resize-none bg-transparent px-6 lg:px-4 py-2 lg:py-1.5 pb-14 lg:pb-12 focus:outline-none text-white text-normal lg:text-sm font-poppins"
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
                        {/* Debug log */}
                        {console.log("🔍 Citation data:", { citationId, citationTreeData })}
                        {/* Modified Show Tree button condition */}
                        {(citationId || citationTreeData?.id) && (
                          <button
                            type="button"
                            onClick={() => handleShowCitationTree(citationId || citationTreeData.id)}
                            className="flex items-center gap-1 p-1 hover:text-lime-500 rounded-md transition-colors"
                          >
                            <SearchIcon className="h-5 w-5 lg:h-4 lg:w-4 text-green-500" />
                            <span className="text-sm lg:text-xs text-green-500">Show Tree</span>
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="p-1 hover:bg-gray-800 rounded-md"
                        >
                          <MoreHorizontalIcon className="h-5 w-5 lg:h-4 lg:w-4 text-gray-400" />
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
        
        {/* Notes Panel */}
        {showNotesPanel && (
          <div className="fixed right-0 top-0 h-full w-96 bg-[#1a1a1a] border-l border-gray-800 z-40 shadow-xl">
            <div className="h-full flex flex-col">
              <div className="p-4 border-b border-gray-800 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Research Notes</h2>
                <button
                  onClick={() => setShowNotesPanel(false)}
                  className="p-2 hover:bg-gray-800 rounded-md text-gray-400 hover:text-white transition-colors"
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

        {/* Citation Jobs Panel */}
        {showCitationJobs && (
          <div className="fixed right-0 top-0 h-full w-96 bg-[#1a1a1a] border-l border-gray-800 z-40 shadow-xl">
            <div className="h-full flex flex-col">
              <div className="p-4 border-b border-gray-800 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Citation Jobs</h2>
                <button
                  onClick={() => setShowCitationJobs(false)}
                  className="p-2 hover:bg-gray-800 rounded-md text-gray-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-auto p-4">
                <CitationJobsPanel 
                  onJobComplete={handleCitationJobComplete}
                  onResearchComplete={handleResearchJobComplete}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}