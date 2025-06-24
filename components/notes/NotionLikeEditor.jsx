"use client"

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { 
  Type, 
  Hash, 
  List, 
  CheckSquare, 
  Quote, 
  Code,
  Divide,
  Plus,
  MoreHorizontal,
  Trash2,
  Save,
  X,
  Expand,
  Minimize,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSidebar } from '@/contexts/SidebarContext'

const NOTE_COLORS = [
  { name: 'sky', className: 'border-l-sky-400', swatch: 'bg-sky-400' },
  { name: 'emerald', className: 'border-l-emerald-400', swatch: 'bg-emerald-400' },
  { name: 'amber', className: 'border-l-amber-400', swatch: 'bg-amber-400' },
  { name: 'rose', className: 'border-l-rose-400', swatch: 'bg-rose-400' },
  { name: 'violet', className: 'border-l-violet-400', swatch: 'bg-violet-400' },
  { name: 'default', className: 'border-l-gray-400', swatch: 'bg-gray-400' },
]

const BLOCK_TYPES = {
  paragraph: { 
    icon: Type, 
    label: 'Text', 
    placeholder: 'Type \'/\' for commands or just start writing...',
    shortcut: '/text'
  },
  heading1: { 
    icon: Hash, 
    label: 'Heading 1', 
    placeholder: 'Heading 1',
    shortcut: '/h1'
  },
  heading2: { 
    icon: Hash, 
    label: 'Heading 2', 
    placeholder: 'Heading 2',
    shortcut: '/h2'
  },
  heading3: { 
    icon: Hash, 
    label: 'Heading 3', 
    placeholder: 'Heading 3',
    shortcut: '/h3'
  },
  bulletList: { 
    icon: List, 
    label: 'Bullet List', 
    placeholder: 'List item',
    shortcut: '/bullet'
  },
  numberedList: { 
    icon: List, 
    label: 'Numbered List', 
    placeholder: 'List item',
    shortcut: '/number'
  },
  todoList: { 
    icon: CheckSquare, 
    label: 'To-do List', 
    placeholder: 'To-do',
    shortcut: '/todo'
  },
  quote: { 
    icon: Quote, 
    label: 'Quote', 
    placeholder: 'Quote',
    shortcut: '/quote'
  },
  code: { 
    icon: Code, 
    label: 'Code', 
    placeholder: 'Code',
    shortcut: '/code'
  },
  divider: { 
    icon: Divide, 
    label: 'Divider', 
    placeholder: '',
    shortcut: '/divider'
  }
}

export default function NotionLikeEditor({ 
  paperId = null, 
  savedPaperId = null, 
  conversationId = null,
  isResearchNote = false,
  onNoteCreated = () => {},
  onClose = () => {},
  existingNote = null,
  className = ""
}) {
  const { user } = useAuth()
  const { state: sidebarState, isMobile } = useSidebar()
  const [blocks, setBlocks] = useState([
    { id: 'block-1', type: 'paragraph', content: '', checked: false }
  ])
  const [title, setTitle] = useState('')
  const [color, setColor] = useState('default')
  const [isEditing, setIsEditing] = useState(false)
  const [focusedBlockId, setFocusedBlockId] = useState('block-1')
  const [showSlashMenu, setShowSlashMenu] = useState(false)
  const [slashMenuPosition, setSlashMenuPosition] = useState({ x: 0, y: 0 })
  const [slashQuery, setSlashQuery] = useState('')
  const [isAutoSaving, setIsAutoSaving] = useState(false)
  const [lastSaved, setLastSaved] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isFullScreen, setIsFullScreen] = useState(false)
  
  const blockRefs = useRef({})
  const slashMenuRef = useRef(null)
  const containerRef = useRef(null)
  const markdownTimeouts = useRef({})

  // Load existing note if provided
  useEffect(() => {
    if (existingNote) {
      setTitle(existingNote.title || '')
      setIsEditing(true)
      setColor(existingNote.color || 'default')
      
      // Try to parse blocks from content
      try {
        const parsedBlocks = JSON.parse(existingNote.content)
        if (Array.isArray(parsedBlocks) && parsedBlocks.length > 0) {
          setBlocks(parsedBlocks)
          setFocusedBlockId(parsedBlocks[0].id)
        } else {
          // If content is not blocks, create a single paragraph block
          setBlocks([{
            id: 'block-1',
            type: 'paragraph',
            content: existingNote.content,
            checked: false
          }])
        }
      } catch {
        // If content is not JSON, treat as plain text
        setBlocks([{
          id: 'block-1',
          type: 'paragraph',
          content: existingNote.content,
          checked: false
        }])
      }
    }
  }, [existingNote])

  const isNoteEffectivelyEmpty = blocks.length === 1 && blocks[0].content.trim() === '';

  const filteredBlockTypes = Object.entries(BLOCK_TYPES).filter(([key, blockType]) =>
    blockType.label.toLowerCase().includes(slashQuery.toLowerCase()) ||
    blockType.shortcut.toLowerCase().includes(slashQuery.toLowerCase())
  )

  const addBlock = useCallback((afterBlockId, type = 'paragraph') => {
    const newBlockId = `block-${Date.now()}`
    const newBlock = { 
      id: newBlockId, 
      type, 
      content: '', 
      checked: type === 'todoList' ? false : undefined 
    }
    
    setBlocks(prev => {
      const index = prev.findIndex(block => block.id === afterBlockId)
      const newBlocks = [...prev]
      newBlocks.splice(index + 1, 0, newBlock)
      return newBlocks
    })
    
    // Focus the new block after a brief delay
    setTimeout(() => {
      setFocusedBlockId(newBlockId)
      blockRefs.current[newBlockId]?.focus()
    }, 50)
    
    return newBlockId
  }, [])

  const updateBlock = useCallback((blockId, updates) => {
    setBlocks(prev => prev.map(block => 
      block.id === blockId ? { ...block, ...updates } : block
    ))
  }, [])

  const deleteBlock = useCallback((blockId) => {
    setBlocks(prev => {
      const filtered = prev.filter(block => block.id !== blockId)
      return filtered.length === 0 ? [{ id: 'block-1', type: 'paragraph', content: '', checked: false }] : filtered
    })
  }, [])

  const handleKeyDown = (e, blockId, blockIndex) => {
    const block = blocks.find(b => b.id === blockId)
    
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (block.type === 'divider') return
      
      // If empty heading or list item, convert to paragraph
      if (!block.content && (block.type.includes('heading') || block.type.includes('List'))) {
        updateBlock(blockId, { type: 'paragraph' })
        return
      }
      
      addBlock(blockId, block.type.includes('List') ? block.type : 'paragraph')
    }
    
    if (e.key === 'Backspace' && !block.content && blocks.length > 1) {
      e.preventDefault()
      deleteBlock(blockId)
      const prevBlock = blocks[blockIndex - 1]
      if (prevBlock) {
        setFocusedBlockId(prevBlock.id)
        setTimeout(() => blockRefs.current[prevBlock.id]?.focus(), 50)
      }
    }
    
    if (e.key === 'ArrowUp' && blockIndex > 0) {
      const prevBlock = blocks[blockIndex - 1]
      setFocusedBlockId(prevBlock.id)
      blockRefs.current[prevBlock.id]?.focus()
    }
    
    if (e.key === 'ArrowDown' && blockIndex < blocks.length - 1) {
      const nextBlock = blocks[blockIndex + 1]
      setFocusedBlockId(nextBlock.id)
      blockRefs.current[nextBlock.id]?.focus()
    }
  }

  const handleContentChange = (blockId, content) => {
    updateBlock(blockId, { content })
    
    // Handle slash commands
    if (content.endsWith('/')) {
      const element = blockRefs.current[blockId]
      if (element) {
        const rect = element.getBoundingClientRect()
        setSlashMenuPosition({ x: rect.left, y: rect.bottom + 5 })
        setShowSlashMenu(true)
        setSlashQuery('')
      }
    } else if (content.includes('/') && showSlashMenu) {
      const slashIndex = content.lastIndexOf('/')
      const query = content.substring(slashIndex + 1)
      setSlashQuery(query)
    } else if (showSlashMenu && !content.includes('/')) {
      setShowSlashMenu(false)
    }

    // Handle markdown shortcuts with a delay to avoid interrupting typing flow
    const block = blocks.find(b => b.id === blockId)
    const isDefaultParagraph = !block || block.type === 'paragraph'
    
    if (isDefaultParagraph && !content.includes('/')) {
      // Clear any existing timeout for this block
      if (markdownTimeouts.current[blockId]) {
        clearTimeout(markdownTimeouts.current[blockId])
      }
      
      // Check for exact patterns that should trigger conversion after a delay
      if (content === '- ' || content === '# ' || content === '## ' || content === '### ' || 
          /^\d+\. $/.test(content) || content === '[] ' || content === '> ') {
        
        markdownTimeouts.current[blockId] = setTimeout(() => {
          // Double-check the content hasn't changed
          const currentBlock = blocks.find(b => b.id === blockId)
          if (currentBlock && currentBlock.content === content) {
            if (content === '# ') {
              updateBlock(blockId, { type: 'heading1', content: '' })
            } else if (content === '## ') {
              updateBlock(blockId, { type: 'heading2', content: '' })
            } else if (content === '### ') {
              updateBlock(blockId, { type: 'heading3', content: '' })
            } else if (content === '- ') {
              updateBlock(blockId, { type: 'bulletList', content: '' })
            } else if (/^\d+\. $/.test(content)) {
              updateBlock(blockId, { type: 'numberedList', content: '' })
            } else if (content === '[] ') {
              updateBlock(blockId, { type: 'todoList', content: '', checked: false })
            } else if (content === '> ') {
              updateBlock(blockId, { type: 'quote', content: '' })
            }
          }
          delete markdownTimeouts.current[blockId]
        }, 500) // 500ms delay
      }
    }
  }

  const insertBlockType = (blockId, blockType) => {
    updateBlock(blockId, { type: blockType, content: '' })
    setShowSlashMenu(false)
  }

  const toggleTodo = (blockId) => {
    const block = blocks.find(b => b.id === blockId)
    if (block) {
      updateBlock(blockId, { checked: !block.checked })
    }
  }

  const saveNote = async () => {
    if (isSaving) return; // Prevent multiple save requests
    if (!user || (!title.trim() && isNoteEffectivelyEmpty)) {
      console.log('Skipping save for empty note.')
      return
    }

    setIsSaving(true)
    setIsAutoSaving(true)
    
    try {
      const noteData = {
        title: title.trim() || 'Untitled Note',
        content: JSON.stringify(blocks),
        paper_id: paperId,
        saved_paper_id: savedPaperId,
        conversation_id: conversationId,
        color: color,
        is_research_note: isResearchNote,
      }

      let response;
      if (isEditing && existingNote?.id) {
        response = await fetch(`/api/notes?id=${existingNote.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...noteData, id: existingNote.id }),
        })
      } else {
        // Creating a new note
        response = await fetch('/api/notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(noteData),
        })
      }

      if (!response.ok) {
        throw new Error(`Failed to save note: ${await response.text()}`)
      }

      const savedNote = await response.json()
      onNoteCreated(savedNote)
      setLastSaved(new Date().toLocaleTimeString())
      if (!isEditing) {
        onClose() // Close panel after creating a new note
      }
    } catch (error) {
      console.error("Error saving note:", error)
    } finally {
      setIsSaving(false)
      setIsAutoSaving(false)
    }
  }

  const renderBlock = (block, index) => {
    const placeholderText = (isNoteEffectivelyEmpty && index === 0)
      ? (BLOCK_TYPES[block.type]?.placeholder || 'Type something...')
      : ''

    const commonProps = {
      id: `block-input-${block.id}`,
      value: block.content,
      onChange: (e) => handleContentChange(block.id, e.target.value),
      onKeyDown: (e) => handleKeyDown(e, block.id, index),
      onFocus: () => setFocusedBlockId(block.id),
      ref: el => (blockRefs.current[block.id] = el),
      className: "w-full bg-transparent focus:outline-none text-white border-0 focus-visible:ring-0 focus-visible:ring-offset-0 p-0",
      placeholder: placeholderText
    }

    switch (block.type) {
      case 'heading1':
        return <Input {...commonProps} className={cn(commonProps.className, "text-4xl lg:text-3xl font-bold")} />
      case 'heading2':
        return <Input {...commonProps} className={cn(commonProps.className, "text-3xl lg:text-2xl font-semibold border-b border-gray-700 pb-1")} />
      case 'heading3':
        return <Input {...commonProps} className={cn(commonProps.className, "text-2xl lg:text-xl font-medium text-gray-300")} />
      
      case 'bulletList':
        return (
          <div className="flex items-start">
            <span className="text-gray-400 mr-2 lg:mr-1.5 mt-1 text-base lg:text-sm">•</span>
            <Input {...commonProps} className={cn(commonProps.className, "text-base lg:text-sm")} />
          </div>
        )
      case 'numberedList':
        return (
          <div className="flex items-start">
            <span className="text-gray-400 mr-2 lg:mr-1.5 mt-1 text-base lg:text-sm">{index + 1}.</span>
            <Input {...commonProps} className={cn(commonProps.className, "text-base lg:text-sm")} />
          </div>
        )
      case 'todoList':
        return (
          <div className="flex items-center">
            <input 
              type="checkbox" 
              checked={block.checked} 
              onChange={() => toggleTodo(block.id)}
              className="mr-2 lg:mr-1.5 h-4 w-4 lg:h-3 lg:w-3 rounded bg-gray-700 border-gray-600 text-indigo-500 focus:ring-indigo-500"
            />
            <Input {...commonProps} className={cn(block.checked && "line-through text-gray-500", commonProps.className, "text-base lg:text-sm")} />
          </div>
        )
        
      case 'quote':
        return (
          <div className="border-l-4 lg:border-l-3 border-gray-600 pl-4 lg:pl-3">
            <Input {...commonProps} className={cn("italic text-gray-300", commonProps.className, "text-base lg:text-sm")} />
          </div>
        )

      case 'code':
        return (
          <pre className="bg-gray-900/50 p-3 lg:p-2 rounded-md">
            <textarea 
              {...commonProps} 
              className="font-mono text-sm lg:text-xs text-yellow-300 w-full bg-transparent outline-none resize-none"
              rows={Math.max(3, block.content.split('\n').length)}
            />
          </pre>
        )

      case 'divider':
        return <hr className="border-gray-700 my-4 lg:my-3" />
        
      default: // paragraph
        return <Input {...commonProps} className={cn(commonProps.className, "text-base lg:text-sm")} />
    }
  }
  
  // Handle click outside for slash menu
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (slashMenuRef.current && !slashMenuRef.current.contains(event.target)) {
        setShowSlashMenu(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  // Cleanup timeouts on unmount
  useEffect(() => {
    return () => {
      Object.values(markdownTimeouts.current).forEach(timeout => {
        if (timeout) clearTimeout(timeout)
      })
    }
  }, [])

  const getSidebarWidth = () => {
    if (isMobile) return 0; // On mobile, sidebar is an overlay, so it takes no space
    return sidebarState === 'expanded' ? 255 : 80;
  }
  const sidebarWidth = getSidebarWidth()

  return (
    <div className={cn(
      "flex flex-col bg-[#1e1e1e]", 
      isFullScreen 
        ? "fixed top-0 bottom-0 z-50" 
        : "h-full",
      className
    )}
    style={isFullScreen ? { left: `${sidebarWidth}px`, width: `calc(100vw - ${sidebarWidth}px)` } : {}}
    >
      {/* Top bar */}
      <div className="flex justify-between items-center p-2 lg:p-1.5 border-b border-gray-800">
        <div>
          {/* Can add breadcrumbs or other info here */}
        </div>
        <div className="flex items-center gap-2 lg:gap-1.5">
          <span className="text-xs lg:text-[11px] text-gray-500">
            {isSaving ? 'Saving...' : (lastSaved ? `Saved at ${lastSaved}`: '')}
          </span>
          <Button onClick={saveNote} size="sm" variant="ghost" className="p-2 lg:p-1.5 text-gray-400 hover:text-white" disabled={isSaving}>
            <Save className="w-4 h-4 lg:w-3 lg:h-3" />
          </Button>
          <Button onClick={() => setIsFullScreen(!isFullScreen)} size="sm" variant="ghost" className="p-2 lg:p-1.5 text-gray-400 hover:text-white">
            {isFullScreen ? <Minimize className="w-4 h-4 lg:w-3 lg:h-3" /> : <Expand className="w-4 h-4 lg:w-3 lg:h-3" />}
          </Button>
          <Button onClick={onClose} size="sm" variant="ghost" className="p-2 lg:p-1.5 text-gray-400 hover:text-white">
            <X className="w-4 h-4 lg:w-3 lg:h-3" />
          </Button>
        </div>
      </div>
      
      {/* Editor Header */}
      <div className="p-4 lg:p-3">
        <div className="flex items-center gap-4 lg:gap-3 mb-4 lg:mb-3">
          <div className="flex-1">
            <Input
              placeholder="Untitled Note"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="text-2xl lg:text-xl font-medium bg-transparent border-none focus:ring-0 p-0 text-white placeholder-gray-500"
            />
          </div>
          <div className="flex items-center gap-1">
            {NOTE_COLORS.map(c => (
              <button
                key={c.name}
                onClick={() => setColor(c.name)}
                className={cn(
                  "w-5 h-5 lg:w-4 lg:h-4 rounded-full border-2 transition-all",
                  c.swatch,
                  color === c.name ? 'border-white' : 'border-transparent hover:border-white/50'
                )}
                title={`Set color to ${c.name}`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Blocks */}
      <div className="flex-1 overflow-y-auto px-4 lg:px-3 pb-12 lg:pb-8" ref={containerRef}>
        <div className="p-4 lg:p-3 space-y-1 lg:space-y-0.5">
          {blocks.map((block, index) => renderBlock(block, index))}
        </div>
      </div>

      {/* Slash Command Menu */}
      {showSlashMenu && (
        <Card 
          ref={slashMenuRef}
          style={{ position: 'fixed', left: slashMenuPosition.x, top: slashMenuPosition.y, zIndex: 50 }}
          className="bg-gray-800 border-gray-700 text-white w-64 lg:w-56 shadow-xl"
        >
          <CardContent className="p-2 lg:p-1.5 max-h-60 lg:max-h-52 overflow-y-auto">
            {filteredBlockTypes.length > 0 ? (
              filteredBlockTypes.map(([key, blockType]) => (
                <div
                  key={key}
                  onClick={() => insertBlockType(focusedBlockId, key)}
                  className="flex items-center gap-3 lg:gap-2 p-2 lg:p-1.5 rounded hover:bg-gray-700 cursor-pointer"
                >
                  <blockType.icon className="w-5 h-5 lg:w-4 lg:h-4 text-gray-400" />
                  <div>
                    <p className="font-medium text-sm lg:text-xs">{blockType.label}</p>
                    <p className="text-xs lg:text-[11px] text-gray-500">{blockType.shortcut}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="p-2 lg:p-1.5 text-sm lg:text-xs text-gray-400">No results</p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
} 