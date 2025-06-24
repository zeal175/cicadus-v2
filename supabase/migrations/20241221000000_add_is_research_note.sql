-- Add is_research_note column to existing notes table
-- This migration adds the research note flag to support paper-specific notes

-- Add the column if it doesn't exist
DO $$ 
BEGIN 
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'notes' 
        AND column_name = 'is_research_note'
    ) THEN
        ALTER TABLE public.notes ADD COLUMN is_research_note BOOLEAN DEFAULT false;
    END IF;
END $$;

-- Add index for performance
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes 
        WHERE tablename = 'notes' 
        AND indexname = 'idx_notes_is_research_note'
    ) THEN
        CREATE INDEX idx_notes_is_research_note ON public.notes(is_research_note);
    END IF;
END $$; 