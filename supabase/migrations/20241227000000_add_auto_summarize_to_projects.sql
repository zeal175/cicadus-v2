-- Migration: Add optional columns to projects table if they don't exist
-- Date: 2024-12-27
-- Description: Ensures the zen_mode_enabled and auto_summarize columns exist in the projects table

-- Add zen_mode_enabled column if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'projects' 
        AND column_name = 'zen_mode_enabled'
    ) THEN
        ALTER TABLE public.projects 
        ADD COLUMN zen_mode_enabled BOOLEAN DEFAULT true;
    END IF;
END $$;

-- Add auto_summarize column if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'projects' 
        AND column_name = 'auto_summarize'
    ) THEN
        ALTER TABLE public.projects 
        ADD COLUMN auto_summarize BOOLEAN DEFAULT true;
    END IF;
END $$;

-- Add paper_count column if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'projects' 
        AND column_name = 'paper_count'
    ) THEN
        ALTER TABLE public.projects 
        ADD COLUMN paper_count INTEGER DEFAULT 0;
    END IF;
END $$;

-- Create or replace trigger function to update project paper_count
CREATE OR REPLACE FUNCTION update_project_paper_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE public.projects
        SET paper_count = (
            SELECT COUNT(*) 
            FROM public.project_papers 
            WHERE project_id = NEW.project_id
        )
        WHERE id = NEW.project_id;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE public.projects
        SET paper_count = (
            SELECT COUNT(*) 
            FROM public.project_papers 
            WHERE project_id = OLD.project_id
        )
        WHERE id = OLD.project_id;
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ language 'plpgsql';

-- Drop trigger if it exists and recreate it
DROP TRIGGER IF EXISTS update_project_paper_count_trigger ON public.project_papers;
CREATE TRIGGER update_project_paper_count_trigger
    AFTER INSERT OR DELETE ON public.project_papers
    FOR EACH ROW
    EXECUTE FUNCTION update_project_paper_count();

