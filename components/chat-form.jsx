"use client";

import { cn } from "@/lib/utils";
import { useState, useRef, useEffect } from "react";
import { ArrowUpIcon, Square, SearchIcon, MoreHorizontalIcon, Trash2Icon, LogOutIcon, PaperclipIcon, Clipboard, ThumbsUp, ThumbsDown, Check, DiamondPlus, GridIcon, MessageSquare, ImageIcon, Palette, Layout, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import ReactMarkdown from "react-markdown";
import { TypingAnimation } from "./typing-animation";
import { chatService } from "@/lib/chatService";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { isResearchQuery } from '@/lib/queryClassifier';


export function ChatForm({ onSubmit = () => { }, conversationId: initialConversationId = null }) {
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [currentConversationId, setCurrentConversationId] = useState(initialConversationId);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentMessageId, setCurrentMessageId] = useState(null);
  const [error, setError] = useState(null);
  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const { user, loading: authLoading, signOut } = useAuth();
  const router = useRouter();
  const [uploadedFile, setUploadedFile] = useState(null);
  const [fileContent, setFileContent] = useState(null);
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const dropZoneRef = useRef(null);
  const [copiedMessageId, setCopiedMessageId] = useState(null);
  const [conversationWasNew, setConversationWasNew] = useState(false);


  useEffect(() => {
    if (!user && !authLoading) router.push('/login');
    if (user && !authLoading) loadConversations();
  }, [user, authLoading]);

  useEffect(() => {
    if (currentConversationId && user) loadMessages(currentConversationId);
  }, [currentConversationId, user]);

  const loadConversations = async () => {
    try {
      setError(null);
      const data = await chatService.getConversations();
      setConversations(data);
    } catch (error) {
      console.error('Error loading conversations:', error);
      setError('Failed to load conversations.');
    }
  };

  const loadMessages = async (conversationId) => {
    try {
      setError(null);
      const data = await chatService.getConversation(conversationId);
      setMessages(data);
    } catch (error) {
      console.error('Error loading messages:', error);
      setError('Failed to load messages.');
    }
  };

  const createNewChat = async () => {
    try {
      const conversation = await chatService.createConversation();
      setConversations(prev => [conversation, ...prev]);
      setCurrentConversationId(conversation.id);
      setMessages([]);
      setConversationWasNew(true);
    } catch (error) {
      console.error('Error creating conversation:', error);
    }
  };
  

  const deleteConversation = async (conversationId) => {
    try {
      await chatService.deleteConversation(conversationId);
      setConversations(prev => prev.filter(conv => conv.id !== conversationId));
      if (currentConversationId === conversationId) {
        setCurrentConversationId(null);
        setMessages([]);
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
    let isNewConversation = false;

    const userMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: input.trim() || 'Please analyze the uploaded file.',
      conversation_id: currentConversationId,
    };
  
    try {
      const conversation = conversations.find((conv) => conv.id === conversationId);
      if (createNewChat ||(conversation && conversation.messages && conversation.messages.length === 1) ) {          
          const titleRes = await fetch('/api/generateTitle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: userMessage.content })
        });
      
        if (titleRes.ok) {
          const titleData = await titleRes.json();
          if (titleData.title) {
            await chatService.updateConversationTitle(conversationId, titleData.title);
            setConversations(prev =>
              prev.map(conv => conv.id === conversationId ? { ...conv, title: titleData.title } : conv)
            );
          } else {
            console.error("Title data is missing a title.");
          }
        } else {
          console.error("Failed to generate title");
        }
      }

      
      if (!conversationId) {
        const conversation = await chatService.createConversation();
        conversationId = conversation.id;
        isNewConversation = true; // mark locally that it's new
        setCurrentConversationId(conversationId);
        setConversations(prev => [conversation, ...prev]);
      }
  
      if (uploadedFile) {
        const fileMessage = {
          id: Date.now().toString() + '-file',
          role: 'user',
          content: uploadedFile.name,
          conversation_id: conversationId,
          isFileIndicator: true,
        };
        setMessages(prev => [...prev, fileMessage]);
      }
  
      setMessages(prev => [...prev, userMessage]);
      setInput('');
      setIsLoading(true);
      setUploadedFile(null);
      setFileContent(null);
  
      await chatService.saveMessage(conversationId, userMessage.content, userMessage.role);
      
      
      // After generating a title (if any), proceed to chat/research logic
      const isResearch = isResearchQuery(userMessage.content);
      const endpoint = isResearch ? '/api/research' : '/api/chat';
      const payload = isResearch
        ? { message: userMessage.content, fileContent, fileName: uploadedFile?.name }
        : { messages: [...messages, userMessage], fileContent, fileName: uploadedFile?.name };
      
      console.log("Sending payload to", endpoint, payload);
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'API request failed');
      }
      
      const data = await response.json();
      const assistantContent = data.content && data.content.trim() ? data.content : "No response received.";
      const assistantMessage = {
        id: data.id || Date.now().toString(),
        role: 'assistant',
        content: assistantContent,
        conversation_id: conversationId,
      };
  
      setIsGenerating(true);
      setCurrentMessageId(assistantMessage.id);
      setMessages(prev => [...prev, assistantMessage]);
      await chatService.saveMessage(conversationId, assistantMessage.content, assistantMessage.role);
  
      if (onSubmit) onSubmit(data);
    } catch (error) {
      console.error('Error in handleSubmit:', error);
      setError('An error occurred. Please try again.');
      setMessages(prev => prev.filter(msg => msg.id !== userMessage?.id));
    } finally {
      setIsLoading(false);
      setIsGenerating(false);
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
      console.log("Feedback saved!");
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

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const scrollToBottom = (smooth = false) => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto'
      });
    }
  };

  const markdownComponents = {
    p: ({ children }) => <p className="text-[#C5C5C5] mb-6 leading-relaxed text-base">{children}</p>,
    ul: ({ children }) => <ul className="list-none space-y-4 mb-8">{children}</ul>,
    ol: ({ children }) => <ol className="list-none space-y-4 mb-8">{children}</ol>,
    li: ({ children }) => (
      <li className="flex gap-3 text-[#C5C5C5] mb-2">
        <span className="text-[#7AB627] mt-[2px]">•</span>
        <span className="text-base">{children}</span>
      </li>
    ),
    h2: ({ children }) => <h2 className="text-[#7AB627] text-2xl font-semibold mt-8 mb-4">{children}</h2>,
    strong: ({ children }) => <strong className="font-semibold text-[#FFF] text-base ">{children}</strong>,
    em: ({ children }) => <em className="text-[#7AB627] not-italic text-base">{children}</em>,
    code: ({ children, className }) => {
      const isInline = !className;
      return isInline ? (
        <code className="bg-black rounded px-1 py-0.5 text-[#C5C5C5]">{children}</code>
      ) : (
        <code className="block bg-black rounded p-3 mb-4 text-[#C5C5C5] overflow-x-auto">{children}</code>
      );
    },
    a: ({ children, href }) => <a href={href} className="text-[#7AB627] hover:underline">{children}</a>,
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
        return 'bg-[#2D2D2D] text-gray-300 border-gray-500';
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
        return 'bg-[#2D2D2D] text-gray-300 border-gray-500';
    }
  };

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
      <div className="flex h-screen">
        {/* ------------------- Sidebar Start ------------------- */}
        <div className="w-[256px] fixed left-0 top-0 h-full bg-[#191919] overflow-y-auto">
          <div className="p-4 flex flex-col h-full">

            {/* Brand / Title Row */}
            <div className="mb-8 flex flex-col  space-y-12">
              {/* Title / Image on top */}
              <img src="cicadus.png" alt="Cicadus" className="h-8 w-max items-center justify-center" />

              {/* Buttons underneath */}
              <div className="flex  items-center justify-end">
                <Button
                  onClick={handleSignOut}
                  variant="ghost"
                  className="text-gray-400 hover:text-white"
                >
                  <LogOutIcon className="h-4 w-4" />
                </Button>

                <Button
                  onClick={createNewChat}
                  variant="ghost"
                  className="flex items-center text-gray-300 hover:bg-[#2D2D2D]"
                >
                  <DiamondPlus className="h-6 w-6" />
                </Button>
              </div>
            </div>


            {/* New Project Button (does nothing on click) */}
            <h2 className="text-white text-xs mb-2 text-left">Projects</h2>

            {/* New Project Button */}
            <Button
              onClick={() => { }}
              variant="ghost"
              className="flex items-center justify-start gap-2 text-gray-300 hover:bg-[#2D2D2D] w-full px-2 py-2 mb-6 "
            >
              <Layout className="h-4 w-4" />
              <span className="text-sm">New project</span>
            </Button>

            {/* Recent Chats Heading */}
            {conversations.length > 0 && (
              <>
                <div className="w-full flex items-center justify-between mb-3">
                  <h2 className="text-white text-xs text-left">Recent Chats</h2>
                </div>

                {error && (
                  <div className="bg-red-500/10 border border-red-500 text-red-500 text-sm p-3 rounded mb-4 w-full">
                    {error}
                  </div>
                )}

                <div className="space-y-1 w-full">
                  {conversations.map((conv) => {
                    // Use conversation title if it exists, otherwise generate a custom title.
                    const customTitle = conv.title || generateTitle(conv.messages || "");
                    return (
                      <div
                        key={conv.id}
                        className={cn(
                          "flex items-center justify-between p-2 rounded-md cursor-pointer",
                          currentConversationId === conv.id
                            ? "bg-[#404040]"
                            : "hover:bg-[#303030]"
                        )}
                        onClick={() => setCurrentConversationId(conv.id)}
                      >
                        <span className="text-gray-300 text-sm truncate text-left">
                          {customTitle}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteConversation(conv.id);
                          }}
                          className="p-1 hover:bg-[#505050] rounded"
                        >
                          <Trash2Icon className="h-4 w-4 text-gray-400" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* If no conversations */}
            {conversations.length === 0 && (
              <div className="text-gray-500 text-sm text-left mt-4">
                No chats yet.
              </div>
            )}
          </div>
        </div>

        {/* ------------------- Sidebar End ------------------- */}

        {/* ------------------- Main Chat Container Start ------------------- */}
        <div className="flex-1 ml-[256px]">
          <div
            ref={dropZoneRef}
            className={cn(
              "h-full flex flex-col relative",
              isDragging && "after:absolute after:inset-0 after:bg-[#353535]/50 after:border-2 after:border-dashed after:border-[#7AB627] after:rounded-lg after:z-50"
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
            <div className="h-full flex flex-col">
              <div ref={scrollContainerRef} className="flex-1 overflow-y-auto scrollbar-none pb-32">
                <div className="min-h-full py-4 space-y-6 max-w-[800px] mx-auto px-4">
                  {messages.map((message) => (
                    <div key={message.id} data-message className={cn("w-full flex", message.role === "user" ? "justify-end" : "justify-start")}>
                      <div className={cn("max-w-[85%] w-fit", message.role === "user" ? (message.isFileIndicator ? "bg-[#2D2D2D] text-gray-300 py-2 px-3 rounded-xl border border-[#404040]" : "bg-[#393939] text-white py-3 px-4 rounded-3xl") : "bg-transparent text-[#C5C5C5] py-3 px-4")}>
                        {message.role === "assistant" && message.id === currentMessageId ? (
                          <TypingAnimation text={message.content} speed={30} isGenerating={isGenerating} onComplete={() => { setIsGenerating(false); setCurrentMessageId(null); }} />
                        ) : (
                          <div className={message.role === "assistant" ? "prose prose-invert max-w-none" : ""}>
                            {message.role === "assistant" ? (
                              <div className="relative">
                                <ReactMarkdown components={markdownComponents}>{message.content}</ReactMarkdown>
                                <div className="flex space-x-2 mt-2 text-gray-300">
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <button onClick={() => handleCopy(message.id, message.content)} className="p-1 hover:bg-gray-600 rounded-md" title="Copy">
                                        {copiedMessageId === message.id ? <Check className="w-4 h-4 text-green-400" /> : <Clipboard className="w-4 h-4" />}
                                      </button>
                                    </TooltipTrigger>
                                    <TooltipContent>Copy to clipboard</TooltipContent>
                                  </Tooltip>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <button onClick={() => handleFeedback("up", message.id)} className="p-1 hover:bg-gray-600 rounded-md" title="Good">
                                        <ThumbsUp className="w-4 h-4" />
                                      </button>
                                    </TooltipTrigger>
                                    <TooltipContent>Mark as good response</TooltipContent>
                                  </Tooltip>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <button onClick={() => handleFeedback("down", message.id)} className="p-1 hover:bg-gray-600 rounded-md" title="Bad">
                                        <ThumbsDown className="w-4 h-4" />
                                      </button>
                                    </TooltipTrigger>
                                    <TooltipContent>Mark as bad response</TooltipContent>
                                  </Tooltip>
                                </div>
                              </div>
                            ) : (
                              message.content
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} style={{ height: '100px' }} />
                </div>
              </div>

              <div className="fixed bottom-0 left-[256px] right-0 bg-[#1E1E1E] py-6">
                <div className="max-w-[800px] mx-auto px-4">
                  <form onSubmit={handleSubmit} className="relative flex flex-col bg-[#353535] rounded-2xl shadow-lg">
                    {uploadedFile && (
                      <div className="px-4 pt-3">
                        <div className={cn("inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm", getFileTypeStyles(uploadedFile.name))}>
                          <PaperclipIcon className="h-3.5 w-3.5" />
                          <span>{uploadedFile.name}</span>
                          <button type="button" onClick={() => setUploadedFile(null)} className="ml-1 hover:bg-black/20 rounded p-0.5">
                            <Square className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                    <AutoResizeTextarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder="Ask anything"
                      className="min-h-[24px] max-h-[200px] w-full resize-none bg-transparent px-4 py-4 pb-14 focus:outline-none text-white text-base"
                      rows={1}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSubmit(e);
                        }
                      }}
                    />
                    <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-3 py-2 bg-transparent">
                      <div className="flex items-center gap-1">
                        <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept=".txt,.js,.jsx,.ts,.tsx,.md,.json,.csv,.py" />
                        <button type="button" onClick={() => fileInputRef.current?.click()} className="p-1 hover:bg-gray-800 rounded-md">
                          <PaperclipIcon className="h-5 w-5 text-gray-400" />
                        </button>
                        <button type="button" className="flex items-center gap-1 p-1 hover:bg-gray-800 rounded-md">
                          <SearchIcon className="h-5 w-5 text-gray-400" />
                          <span className="text-sm text-gray-400">Search</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" className="p-1 hover:bg-gray-800 rounded-md">
                          <MoreHorizontalIcon className="h-5 w-5 text-gray-400" />
                        </button>
                        <button type="submit" disabled={!input.trim() || isLoading} className="p-1 hover:bg-gray-800 rounded-md disabled:opacity-50 disabled:cursor-not-allowed">
                          <ArrowUpIcon className="h-5 w-5 text-gray-400" />
                        </button>
                      </div>
                    </div>
                  </form>
                  <div className="text-center mt-2 text-xs text-gray-300">
                    Cicadus can make mistakes. Check important info.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* ------------------- Main Chat Container End ------------------- */}
      </div>
    </TooltipProvider>
  );
}