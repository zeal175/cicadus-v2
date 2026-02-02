-- Migration: Add pinned column to conversations table
-- Date: 2025-01-03
-- Description: Adds pinned column to allow users to pin important conversations

-- Add pinned column to conversations table
ALTER TABLE public.conversations 
ADD COLUMN IF NOT EXISTS pinned BOOLEAN DEFAULT false;

-- Create index for better query performance when filtering pinned conversations
CREATE INDEX IF NOT EXISTS idx_conversations_pinned ON public.conversations(pinned) WHERE pinned = true;



