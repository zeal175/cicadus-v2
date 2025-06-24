"use client"

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { CircularProgress } from '@/components/ui/circular-progress';
import { Calendar, Tag, ArrowLeft, BookOpen, Bookmark } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function SingleNotePage({ params }) {
  const { user } = useAuth();
  const [note, setNote] = useState(null);
  const [loading, setLoading] = useState(true);
  const noteId = params.noteId;

  useEffect(() => {
    if (user && noteId) {
      fetchNote();
    }
  }, [user, noteId]);

  const fetchNote = async () => {
    setLoading(true);
    try {
      // Since we don't have a direct endpoint for a single note,
      // we can fetch all and filter, or ideally, create a new endpoint.
      // For now, let's assume we can't change the API and just fetch all.
      const response = await fetch(`/api/notes`);
      if (!response.ok) {
        throw new Error('Failed to fetch notes');
      }
      const data = await response.json();
      const targetNote = data.notes.find(n => n.id === noteId);
      setNote(targetNote);
    } catch (error) {
      console.error('Error fetching note:', error);
    } finally {
      setLoading(false);
    }
  };
  
  const renderContent = (content) => {
    try {
      const blocks = JSON.parse(content);
      if (Array.isArray(blocks)) {
        return blocks.map((block, index) => (
          <p key={index} className="mb-4">{block.content}</p>
        ));
      }
      return <p>{content}</p>;
    } catch {
      return <p>{content}</p>;
    }
  };

  return (
    <div className="p-8">
      <Link href="/notes">
        <Button variant="ghost" className="mb-6">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Notes
        </Button>
      </Link>
      {loading ? (
        <div className="flex justify-center items-center h-64">
          <CircularProgress />
        </div>
      ) : !note ? (
        <div className="text-center py-16">
          <h2 className="text-xl font-semibold">Note not found</h2>
        </div>
      ) : (
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between mb-2">
              <CardTitle className="text-3xl flex-1">{note.title}</CardTitle>
              <div className="flex flex-col gap-2 ml-4">
                {note.is_research_note && (
                  <Badge variant="secondary" className="bg-blue-100 text-blue-800">
                    <BookOpen className="w-4 h-4 mr-2" />
                    Paper Note
                  </Badge>
                )}
                {note.saved_paper_id && (
                  <Badge variant="secondary" className="bg-green-100 text-green-800">
                    <Bookmark className="w-4 h-4 mr-2" />
                    Saved Paper
                  </Badge>
                )}
              </div>
            </div>
            <CardDescription>
              <div className="flex items-center text-sm text-gray-400 mt-2">
                <Calendar className="w-4 h-4 mr-2" />
                {new Date(note.created_at).toLocaleDateString()}
              </div>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="prose prose-invert max-w-none">
              {renderContent(note.content)}
            </div>
            <div className="flex flex-wrap gap-2 mt-6">
              {note.tags?.map((tag) => (
                <Badge key={tag} variant="secondary">
                  <Tag className="w-3 h-3 mr-1" />
                  {tag}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
} 