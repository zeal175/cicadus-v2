"use client";

import { cn } from "@/lib/utils";
import { useState, useRef, useEffect } from "react";
import { ArrowUpIcon, Square, PlusIcon, SearchIcon, MoreHorizontalIcon, Trash2Icon, LogOutIcon, PaperclipIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import ReactMarkdown from "react-markdown";
import { TypingAnimation } from "./typing-animation";
import { chatService } from "@/lib/chatService";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";

/**
 * @typedef {Object} ChatFormProps
 * @property {() => void} [onSubmit]
 * @property {string | null} [conversationId]
 */

/**
 * Chat form component that handles messages and conversations
 * @param {ChatFormProps} props
 */
export function ChatForm({ onSubmit = () => {}, conversationId: initialConversationId = null }) {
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
  const SCROLL_OFFSET = "80vh"; // This controls the empty space when starting new message
  const [uploadedFile, setUploadedFile] = useState(null);
  const [fileContent, setFileContent] = useState(null);
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const dropZoneRef = useRef(null);

  useEffect(() => {
    if (!user && !authLoading) {
      router.push('/login');
      return;
    }

    if (user && !authLoading) {
      loadConversations();
    }
  }, [user, authLoading]);

  useEffect(() => {
    if (currentConversationId && user) {
      loadMessages(currentConversationId);
    }
  }, [currentConversationId, user]);

  const loadConversations = async () => {
    try {
      setError(null);
      const data = await chatService.getConversations();
      setConversations(data);
    } catch (error) {
      console.error('Error loading conversations:', error);
      setError('Failed to load conversations. Please try again.');
    }
  };

  const loadMessages = async (conversationId) => {
    try {
      setError(null);
      const data = await chatService.getConversation(conversationId);
      setMessages(data);
    } catch (error) {
      console.error('Error loading messages:', error);
      setError('Failed to load messages. Please try again.');
    }
  };

  const createNewChat = async () => {
    try {
      const conversation = await chatService.createConversation();
      setConversations(prev => [conversation, ...prev]);
      setCurrentConversationId(conversation.id);
      setMessages([]);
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

  const scrollToBottom = (smooth = false) => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto'
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ((!input.trim() && !fileContent) || isLoading || !user) return;

    let userMessage;
    try {
      // Create new conversation if none exists
      let conversationId = currentConversationId;
      if (!conversationId) {
        const conversation = await chatService.createConversation();
        conversationId = conversation.id;
        setCurrentConversationId(conversationId);
        setConversations(prev => [conversation, ...prev]);
      }

      // If there's a file, create a file indicator message first
      if (uploadedFile) {
        const fileMessage = {
          id: Date.now().toString() + '-file',
          role: 'user',
          content: uploadedFile.name,
          conversation_id: conversationId,
          isFileIndicator: true
        };
        setMessages(prev => [...prev, fileMessage]);
      }

      userMessage = {
        id: Date.now().toString(),
        role: 'user',
        content: input.trim() || 'Please analyze the uploaded file.',
        conversation_id: conversationId
      };
      
      // Add user message to UI
      setMessages(prev => [...prev, userMessage]);
      setInput('');
      setIsLoading(true);
      
      // Clear the file after sending
      setUploadedFile(null);
      setFileContent(null);
      
      // Save user message to Supabase
      await chatService.saveMessage(
        conversationId,
        userMessage.content,
        userMessage.role
      );
      
      // Send the request to /api/chat
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [...messages, userMessage],
          fileContent: fileContent, 
          fileName: uploadedFile?.name
        })
      });
      
      if (!response.ok) {
        throw new Error('API request failed');
      }
      
      const data = await response.json();
      
      // Construct the assistant message
      const assistantMessage = {
        id: data.id || Date.now().toString(),
        role: 'assistant',
        content: data.content,          // Ensure this is a valid string
        conversation_id: conversationId
      };
      
      // **Save the assistant message to Supabase**
      await chatService.saveMessage(
        conversationId,
        assistantMessage.content,       // Must be non-null
        assistantMessage.role
      );
      
      // Add assistant message to UI
      setMessages(prev => [...prev, assistantMessage]);
      setIsLoading(false);
      
      setIsGenerating(true);
      setCurrentMessageId(assistantMessage.id);
      setMessages(prev => [...prev, assistantMessage]);

      // Save assistant message to Supabase
      await chatService.saveMessage(
        conversationId,
        assistantMessage.content,
        assistantMessage.role
      );

      if (onSubmit) {
        onSubmit(data);
      }
    } catch (error) {
      console.error('Error:', JSON.stringify(error, null, 2));
      let errorMessage = 'An unexpected error occurred. Please try again.';
      
      // Handle Supabase errors
      if (error?.code) {
        switch (error.code) {
          case '42P01':
            errorMessage = 'Database table not found. Please check your database setup.';
            break;
          case '42501':
            errorMessage = 'Permission denied. Please check your database permissions.';
            break;
          case '23505':
            errorMessage = 'Duplicate entry. This item already exists.';
            break;
          case '23503':
            errorMessage = 'Referenced record not found.';
            break;
          default:
            errorMessage = error.message || 'Database error. Please try again.';
        }
      }
      
      setError(errorMessage);
      setMessages(prev => prev.filter(msg => msg.id !== userMessage?.id)); // Remove failed message
    } finally {
      setIsLoading(false);
      setIsGenerating(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const content = e.target.result;
        setFileContent(content);
        setUploadedFile({
          name: file.name,
          size: file.size,
          type: file.type
        });
      };
      reader.readAsText(file);
    } catch (error) {
      console.error('Error reading file:', error);
      setError('Failed to read file. Please try again.');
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
    if (e.target === dropZoneRef.current) {
      setIsDragging(false);
    }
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
    if (files.length === 0) return;

    // Handle the first dropped file
    const file = files[0];
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const content = e.target.result;
        setFileContent(content);
        setUploadedFile({
          name: file.name,
          size: file.size,
          type: file.type
        });
      };
      reader.readAsText(file);
    } catch (error) {
      console.error('Error reading dropped file:', error);
      setError('Failed to read dropped file. Please try again.');
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const markdownComponents = {
    p: ({ children }) => (
      <p className="text-[#C5C5C5] mb-6 leading-relaxed text-base">{children}</p>
    ),
    ul: ({ children }) => (
      <ul className="list-none space-y-4 mb-8">{children}</ul>
    ),
    ol: ({ children }) => (
      <ol className="list-none space-y-4 mb-8">{children}</ol>
    ),
    li: ({ children }) => (
      <li className="flex gap-3 text-[#C5C5C5] mb-2">
        <span className="text-[#7AB627] mt-[2px]">•</span>
        <span className="text-base">{children}</span>
      </li>
    ),
    h2: ({ children }) => (
      <h2 className="text-[#7AB627] text-2xl font-semibold mt-8 mb-4">{children}</h2>
    ),
    strong: ({ children }) => (
      <strong className="font-semibold text-[#FFF] text-base">{children}</strong>
    ),
    em: ({ children }) => (
      <em className="text-[#7AB627] not-italic text-base">{children}</em>
    ),
    code: ({ children, className }) => {
      const isInline = !className;
      return isInline ? (
        <code className="bg-gray-800 rounded px-1 py-0.5 text-[#C5C5C5]">{children}</code>
      ) : (
        <code className="block bg-gray-800 rounded p-3 mb-4 text-[#C5C5C5] overflow-x-auto">
          {children}
        </code>
      );
    },
    a: ({ children, href }) => (
      <a href={href} className="text-[#7AB627] hover:underline">
        {children}
      </a>
    ),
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

  if (!user) {
    return null;
  }

  return (
    <TooltipProvider>
      <div className="flex h-screen">
        {/* Sidebar */}
        <div className="w-[256px] fixed left-0 top-0 h-full bg-[#191919] overflow-y-auto">
          <div className="p-4">
            <Button
              onClick={createNewChat}
              className="w-full mb-4 bg-[#404040] text-white hover:bg-[#505050]"
            >
              <PlusIcon className="mr-2 h-4 w-4" />
              New Chat
            </Button>
            
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white">Recent Chats</h2>
              <Button
                onClick={handleSignOut}
                variant="ghost"
                size="sm"
                className="text-gray-400 hover:text-white"
              >
                <LogOutIcon className="h-4 w-4" />
              </Button>
            </div>

            {error && (
              <div className="bg-red-500/10 border border-red-500 text-red-500 text-sm p-3 rounded mb-4">
                {error}
              </div>
            )}

            <div className="space-y-2">
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={cn(
                    "flex items-center justify-between p-2 rounded cursor-pointer",
                    currentConversationId === conv.id
                      ? "bg-[#404040]"
                      : "hover:bg-[#303030]"
                  )}
                  onClick={() => setCurrentConversationId(conv.id)}
                >
                  <span className="text-gray-300 truncate">{conv.title}</span>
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
              ))}
            </div>
          </div>
        </div>

        {/* Main Chat Container */}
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
              {/* Messages Container */}
              <div 
                ref={scrollContainerRef}
                className="flex-1 overflow-y-auto scrollbar-none pb-32"
              >
                <div className="min-h-full py-4 space-y-6 max-w-[800px] mx-auto px-4">
                  {messages.map((message) => (
                    <div
                      key={message.id}
                      data-message
                      className={cn(
                        "w-full flex",
                        message.role === "user" ? "justify-end" : "justify-start"
                      )}
                    >
                      <div
                        className={cn(
                          "max-w-[85%] w-fit",
                          message.role === "user" 
                            ? message.isFileIndicator
                              ? "bg-[#2D2D2D] text-gray-300 py-2 px-3 rounded-xl border border-[#404040]"
                              : "bg-[#393939] text-white py-3 px-4 rounded-3xl"
                            : "bg-transparent text-[#C5C5C5] py-3 px-4"
                        )}
                      >
                        {message.role === "assistant" && message.id === currentMessageId ? (
                          <TypingAnimation 
                            text={message.content}
                            speed={30}
                            scrollRef={scrollContainerRef}
                            isGenerating={isGenerating}
                            onComplete={() => {
                              setIsGenerating(false);
                              setCurrentMessageId(null);
                            }}
                          />
                        ) : (
                          <div className={message.role === "assistant" ? "prose prose-invert max-w-none" : ""}>
                            {message.role === "assistant" ? (
                              <ReactMarkdown components={markdownComponents}>
                                {message.content}
                              </ReactMarkdown>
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

              {/* Input Container */}
              <div className="fixed bottom-0 left-[256px] right-0 bg-[#1E1E1E] py-6">
                <div className="max-w-[800px] mx-auto px-4">
                  <form
                    onSubmit={handleSubmit}
                    className="relative flex flex-col bg-[#353535] rounded-2xl shadow-lg"
                  >
                    {/* File Indicator */}
                    {uploadedFile && (
                      <div className="px-4 pt-3">
                        <div className={cn(
                          "inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm",
                          getFileTypeStyles(uploadedFile.name)
                        )}>
                          <PaperclipIcon className="h-3.5 w-3.5" />
                          <span>{uploadedFile.name}</span>
                          <button
                            type="button"
                            onClick={() => setUploadedFile(null)}
                            className="ml-1 hover:bg-black/20 rounded p-0.5"
                          >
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
                    
                    {/* Bottom Bar */}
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
                        <button type="button" className="flex items-center gap-1 p-1 hover:bg-gray-800 rounded-md">
                          <SearchIcon className="h-5 w-5 text-gray-400" />
                          <span className="text-sm text-gray-400">Search</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button type="button" className="p-1 hover:bg-gray-800 rounded-md">
                          <MoreHorizontalIcon className="h-5 w-5 text-gray-400" />
                        </button>
                        <button 
                          type="submit"
                          disabled={!input.trim() || isLoading}
                          className="p-1 hover:bg-gray-800 rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
                        >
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
      </div>
    </TooltipProvider>
  );
}
