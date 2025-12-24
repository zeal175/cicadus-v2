-- Migration: Add conversation sharing system
-- Date: 2025-01-04
-- Description: Adds sharing functionality with collaborative and snapshot modes

-- 1. Add sharing columns to conversations table
ALTER TABLE public.conversations 
ADD COLUMN IF NOT EXISTS is_shared BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS share_token TEXT UNIQUE,
ADD COLUMN IF NOT EXISTS share_mode TEXT CHECK (share_mode IN ('collaborative', 'snapshot')) DEFAULT NULL,
ADD COLUMN IF NOT EXISTS shared_at TIMESTAMPTZ DEFAULT NULL;

-- Create index for share_token lookups
CREATE INDEX IF NOT EXISTS idx_conversations_share_token ON public.conversations(share_token) WHERE share_token IS NOT NULL;

-- 2. Create shared_conversation_access table for collaborative sharing
-- Tracks who has access to shared conversations
CREATE TABLE IF NOT EXISTS public.shared_conversation_access (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE NOT NULL,
    shared_by_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    shared_with_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    -- For public shares (no specific user), shared_with_user_id is NULL
    access_token TEXT UNIQUE NOT NULL,
    can_edit BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Unique constraint: one access record per user per conversation
    UNIQUE(conversation_id, shared_with_user_id)
);

CREATE INDEX IF NOT EXISTS idx_shared_access_conversation_id ON public.shared_conversation_access(conversation_id);
CREATE INDEX IF NOT EXISTS idx_shared_access_token ON public.shared_conversation_access(access_token);
CREATE INDEX IF NOT EXISTS idx_shared_access_user_id ON public.shared_conversation_access(shared_with_user_id);

-- 3. Create shared_conversation_snapshots table for snapshot sharing
-- Stores a copy of the conversation and messages at the time of sharing
CREATE TABLE IF NOT EXISTS public.shared_conversation_snapshots (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    original_conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE NOT NULL,
    share_token TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    shared_by_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    snapshot_data JSONB NOT NULL, -- Stores full conversation and messages
    created_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Metadata
    message_count INTEGER DEFAULT 0,
    expires_at TIMESTAMPTZ, -- Optional expiration
    is_active BOOLEAN DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_snapshots_token ON public.shared_conversation_snapshots(share_token) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_snapshots_original_id ON public.shared_conversation_snapshots(original_conversation_id);

-- 4. Update RLS policies for shared conversations

-- Allow users to view conversations they own OR have access to
DROP POLICY IF EXISTS "Users can view their own conversations" ON public.conversations;
CREATE POLICY "Users can view their own conversations" ON public.conversations
    FOR SELECT USING (
        auth.uid() = user_id OR
        (is_shared = true AND share_token IS NOT NULL) OR
        EXISTS (
            SELECT 1 FROM public.shared_conversation_access
            WHERE conversation_id = conversations.id
            AND shared_with_user_id = auth.uid()
        )
    );

-- Allow users to view messages in conversations they own OR have access to
DROP POLICY IF EXISTS "Users can view messages in their conversations" ON public.messages;
CREATE POLICY "Users can view messages in their conversations" ON public.messages
    FOR SELECT USING (
        auth.uid() IN (
            SELECT user_id FROM public.conversations WHERE id = conversation_id
        ) OR
        EXISTS (
            SELECT 1 FROM public.conversations c
            JOIN public.shared_conversation_access sca ON sca.conversation_id = c.id
            WHERE c.id = messages.conversation_id
            AND (c.is_shared = true OR sca.shared_with_user_id = auth.uid())
        )
    );

-- Allow users to create messages in conversations they own OR have collaborative access
DROP POLICY IF EXISTS "Users can create messages in their conversations" ON public.messages;
CREATE POLICY "Users can create messages in their conversations" ON public.messages
    FOR INSERT WITH CHECK (
        auth.uid() IN (
            SELECT user_id FROM public.conversations WHERE id = conversation_id
        ) OR
        EXISTS (
            SELECT 1 FROM public.conversations c
            JOIN public.shared_conversation_access sca ON sca.conversation_id = c.id
            WHERE c.id = messages.conversation_id
            AND c.share_mode = 'collaborative'
            AND sca.shared_with_user_id = auth.uid()
            AND sca.can_edit = true
        )
    );

-- Enable RLS on new tables
ALTER TABLE public.shared_conversation_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_conversation_snapshots ENABLE ROW LEVEL SECURITY;

-- Policies for shared_conversation_access
CREATE POLICY "Users can view their own shared access records" ON public.shared_conversation_access
    FOR SELECT USING (
        auth.uid() = shared_by_user_id OR
        auth.uid() = shared_with_user_id
    );

CREATE POLICY "Users can create access records for conversations they own" ON public.shared_conversation_access
    FOR INSERT WITH CHECK (auth.uid() = shared_by_user_id);

CREATE POLICY "Users can delete access records they created" ON public.shared_conversation_access
    FOR DELETE USING (auth.uid() = shared_by_user_id);

-- Policies for shared_conversation_snapshots
CREATE POLICY "Users can view snapshots they created" ON public.shared_conversation_snapshots
    FOR SELECT USING (
        auth.uid() = shared_by_user_id OR
        -- Allow viewing via share_token (public access)
        share_token IS NOT NULL
    );

CREATE POLICY "Users can create snapshots for their conversations" ON public.shared_conversation_snapshots
    FOR INSERT WITH CHECK (
        auth.uid() = shared_by_user_id AND
        EXISTS (
            SELECT 1 FROM public.conversations
            WHERE id = original_conversation_id
            AND user_id = auth.uid()
        )
    );

CREATE POLICY "Users can delete snapshots they created" ON public.shared_conversation_snapshots
    FOR DELETE USING (auth.uid() = shared_by_user_id);

-- Function to generate secure share tokens
CREATE OR REPLACE FUNCTION generate_share_token()
RETURNS TEXT AS $$
DECLARE
    token TEXT;
BEGIN
    -- Generate a secure random token (32 characters)
    token := encode(gen_random_bytes(16), 'base64');
    -- Remove special characters and make URL-safe
    token := replace(replace(token, '/', '_'), '+', '-');
    token := substring(token from 1 for 32);
    RETURN token;
END;
$$ LANGUAGE plpgsql;

