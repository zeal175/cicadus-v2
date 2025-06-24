"use client"

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import NoteTakingPanel from '@/components/notes/NoteTakingPanel';

export default function NotesPage() {
  const { user } = useAuth();

  if (!user) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p>Please sign in to view your notes.</p>
      </div>
    );
  }

  return (
    <div className="h-screen bg-gray-900">
      <NoteTakingPanel 
        showAllNotes={true}
        className="h-full"
      />
    </div>
  );
} 