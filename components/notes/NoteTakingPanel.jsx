"use client"

import React, { useState, useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CircularProgress } from '@/components/ui/circular-progress'
import NotionLikeEditor from './NotionLikeEditor'
import { 
  Plus, 
  FileText,
  Edit3,
  Search,
  ArrowLeft,
  Trash2,
  Clock,
  Calendar,
  BookOpen,
  Save
} from 'lucide-react'
import { cn } from '@/lib/utils'

const noteBorderColors = {
  sky: 'border-l-sky-400 hover:border-l-sky-300',
  emerald: 'border-l-emerald-400 hover:border-l-emerald-300',
  amber: 'border-l-amber-400 hover:border-l-amber-300',
  rose: 'border-l-rose-400 hover:border-l-rose-300',
  violet: 'border-l-violet-400 hover:border-l-violet-300',
  default: 'border-l-gray-400 hover:border-l-gray-300',
};

export default function NoteTakingPanel({ 
  paperId = null, 
  savedPaperId = null, 
  conversationId = null,
  isResearchNote = false,
  showAllNotes = false,
  onNoteCreated = () => {},
  onClose = () => {},
  className = ""
}) {
  const { user } = useAuth()
  const [view, setView] = useState('editor') // 'editor', 'library', 'edit'
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedNote, setSelectedNote] = useState(null)

  // Load notes when component mounts or user changes
  useEffect(() => {
    if (user && view === 'library') {
      loadNotes()
    }
  }, [user, view])

  // Refresh search when search term changes
  useEffect(() => {
    if (user && view === 'library' && searchTerm !== '') {
      const timer = setTimeout(() => {
        loadNotes()
      }, 300) // Debounce search
      return () => clearTimeout(timer)
    }
  }, [searchTerm])

  const loadNotes = async () => {
    if (!user) return
    
    setLoading(true)
    try {
      const params = new URLSearchParams()
      
      // Only apply paper/saved paper filters if not showing all notes
      if (!showAllNotes) {
        if (paperId) params.append('paperId', paperId)
        if (savedPaperId) params.append('savedPaperId', savedPaperId)
      }
      
      if (searchTerm) params.append('search', searchTerm)
      params.append('limit', '50')

      const response = await fetch(`/api/notes?${params}`)
      if (!response.ok) throw new Error('Failed to fetch notes')
      
      const data = await response.json()
      setNotes(data.notes || [])
    } catch (error) {
      console.error('Error loading notes:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleNoteCreated = (savedNote) => {
    onNoteCreated(savedNote)

    // Intelligently update the notes list without a full refresh
    setNotes(prevNotes => {
      const noteExists = prevNotes.some(note => note.id === savedNote.id)
      if (noteExists) {
        // Update existing note
        return prevNotes.map(note => 
          note.id === savedNote.id ? savedNote : note
        )
      } else {
        // Add new note to the top of the list
        return [savedNote, ...prevNotes]
      }
    })
  }

  const handleDeleteNote = async (noteId) => {
    try {
      const response = await fetch(`/api/notes?id=${noteId}`, {
        method: 'DELETE'
      })
      
      if (!response.ok) throw new Error('Failed to delete note')
      
      setNotes(prev => prev.filter(note => note.id !== noteId))
    } catch (error) {
      console.error('Error deleting note:', error)
    }
  }

  const handleEditNote = (note) => {
    setSelectedNote(note)
    setView('edit')
  }

  const filteredNotes = notes.filter(note => {
    const matchesSearch = searchTerm === '' || 
      note.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      note.content.toLowerCase().includes(searchTerm.toLowerCase())
    
    return matchesSearch
  })

  // Parse note content (it might be JSON from blocks or plain text)
  const parseNoteContent = (content) => {
    try {
      const blocks = JSON.parse(content)
      if (Array.isArray(blocks)) {
        return blocks.map(block => block.content).join(' ').slice(0, 100)
      }
      return content.slice(0, 100)
    } catch {
      return content.slice(0, 100)
    }
  }

  // Editor view
  if (view === 'editor') {
    return (
      <div className={cn("h-full flex flex-col bg-[#1a1a1a] text-white relative", className)}>
        {/* Header with library access */}
        <div className="absolute top-4 lg:top-3 left-4 lg:left-3 z-10">
          <Button
            onClick={() => setView('library')}
            size="sm"
            variant="ghost"
            className="p-2 lg:p-1.5 hover:bg-gray-800 rounded-md text-gray-400 hover:text-white transition-colors"
          >
            <FileText className="w-4 h-4 lg:w-3 lg:h-3" />
          </Button>
        </div>
        
        <NotionLikeEditor
          paperId={paperId}
          savedPaperId={savedPaperId}
          conversationId={conversationId}
          isResearchNote={isResearchNote}
          onNoteCreated={handleNoteCreated}
          onClose={() => setView('library')}
          className="h-full"
        />
      </div>
    )
  }

  // Edit existing note view
  if (view === 'edit' && selectedNote) {
    return (
      <div className={cn("h-full flex flex-col bg-[#1a1a1a] text-white relative", className)}>
        <NotionLikeEditor
          paperId={paperId}
          savedPaperId={savedPaperId}
          conversationId={conversationId}
          isResearchNote={isResearchNote}
          onNoteCreated={handleNoteCreated}
          onClose={() => setView('library')}
          existingNote={selectedNote}
          className="h-full"
        />
      </div>
    )
  }

  // Library view
  return (
    <div className={cn("h-full flex flex-col bg-[#1a1a1a] text-white", className)}>
      {/* Header */}
      <div className="p-4 lg:p-3 border-b border-gray-800">
        <div className="flex items-center justify-between mb-4 lg:mb-3">
          <div className="flex items-center gap-3 lg:gap-2">
            <Button
              onClick={() => setView('editor')}
              size="sm"
              variant="ghost"
              className="p-2 lg:p-1.5 hover:bg-gray-800 rounded-md text-gray-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4 lg:w-3 lg:h-3" />
            </Button>
            <h2 className="text-lg lg:text-base font-semibold">
              {showAllNotes ? 'All Notes' : 'My Notes'}
            </h2>
          </div>
          <div className="flex items-center gap-2 lg:gap-1.5">
            <Button
              onClick={() => setView('editor')}
              size="sm"
              className="bg-[#B7FF77]/70 hover:bg-[#B7FF77]/80 text-white text-sm lg:text-xs px-3 lg:px-2 py-1.5 lg:py-1"
            >
              <Plus className="w-4 h-4 lg:w-3 lg:h-3 mr-2 lg:mr-1" />
              New Note
            </Button>
            <Button
              onClick={onClose}
              size="sm"
              variant="ghost"
              className="p-2 lg:p-1.5 hover:bg-gray-800 rounded-md text-gray-400 hover:text-white transition-colors"
            >
              ×
            </Button>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 lg:left-2 top-1/2 transform -translate-y-1/2 w-4 h-4 lg:w-3 lg:h-3 text-gray-400" />
          <Input
            placeholder="Search notes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 lg:pl-8 bg-[#2a2a2a] border-gray-700 text-white text-sm lg:text-xs py-2 lg:py-1.5"
          />
        </div>
      </div>

      {/* Notes List */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center p-8 lg:p-6 h-full">
            <div className="flex flex-col items-center">
              <CircularProgress className="w-6 h-6 lg:w-5 lg:h-5 mb-2 lg:mb-1" />
              <span className="text-sm lg:text-xs text-gray-400">Loading notes...</span>
            </div>
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 lg:p-6 text-center">
            <FileText className="w-12 h-12 lg:w-10 lg:h-10 text-gray-500 mb-4 lg:mb-3" />
            <h3 className="text-lg lg:text-base font-medium text-gray-300 mb-2 lg:mb-1">
              {searchTerm ? 'No notes found' : 'No notes yet'}
            </h3>
            <p className="text-gray-500 mb-4 lg:mb-3 text-sm lg:text-xs">
              {searchTerm ? 'Try adjusting your search terms' : 'Start taking notes to organize your research'}
            </p>
            <Button
              onClick={() => setView('editor')}
              variant="outline"
              className="border-gray-600 text-gray-300 hover:bg-gray-800 text-sm lg:text-xs px-3 lg:px-2 py-2 lg:py-1.5"
            >
              Create your first note
            </Button>
          </div>
        ) : (
          <div className="p-3 lg:p-2 space-y-2 lg:space-y-1.5">
            {filteredNotes.map((note, index) => (
              <Card 
                key={note.id} 
                className={cn(
                  "bg-[#2a2a2a] border border-gray-700/60 border-l-4 hover:border-l-8 lg:hover:border-l-6 hover:bg-[#333333] transition-all duration-100 ease-in-out shadow-md",
                  "hover:translate-x-1 lg:hover:translate-x-0.5",
                  noteBorderColors[note.color] || noteBorderColors.default
                )}
              >
                <CardContent className="p-2 lg:p-1.5">
                  <div className="flex justify-between items-start mb-1 lg:mb-0.5">
                    <h3 
                      className="font-medium text-sm lg:text-xs text-white/90 cursor-pointer hover:text-white"
                      onClick={() => handleEditNote(note)}
                    >
                      {note.title || "Untitled Note"}
                    </h3>
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="w-7 h-7 lg:w-6 lg:h-6 text-gray-400 hover:text-red-500 hover:bg-red-500/10"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDeleteNote(note.id)
                      }}
                    >
                      <Trash2 className="w-4 h-4 lg:w-3 lg:h-3" />
                    </Button>
                  </div>

                  {/* Note Type Badges */}
                  <div className="flex flex-wrap gap-1 lg:gap-0.5 mb-2 lg:mb-1.5">
                    {note.is_research_note && (
                      <Badge 
                        variant="secondary" 
                        className="bg-blue-500/20 text-blue-300 border-blue-500/30 text-xs lg:text-[11px] px-2 lg:px-1.5 py-0.5 lg:py-0"
                      >
                        <BookOpen className="w-3 h-3 lg:w-2.5 lg:h-2.5 mr-1 lg:mr-0.5" />
                        Paper Note
                      </Badge>
                    )}
                    {note.saved_paper_id && (
                      <Badge 
                        variant="secondary" 
                        className="bg-green-500/20 text-green-300 border-green-500/30 text-xs lg:text-[11px] px-2 lg:px-1.5 py-0.5 lg:py-0"
                      >
                        <Save className="w-3 h-3 lg:w-2.5 lg:h-2.5 mr-1 lg:mr-0.5" />
                        Saved Paper
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs lg:text-[11px] text-gray-500">
                    <div className="flex items-center gap-1.5 lg:gap-1">
                      <Calendar className="w-3 h-3 lg:w-2.5 lg:h-2.5" />
                      <span>{new Date(note.created_at).toLocaleDateString()}</span>
                    </div>
                    <div className="flex items-center gap-1.5 lg:gap-1">
                      <Clock className="w-3 h-3 lg:w-2.5 lg:h-2.5" />
                      <span>{new Date(note.created_at).toLocaleTimeString()}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  )
} 