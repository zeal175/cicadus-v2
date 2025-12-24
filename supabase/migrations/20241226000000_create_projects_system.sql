-- Migration: Create projects and Zen mode RAG system
-- Date: 2024-12-26
-- Description: Adds projects (knowledge bases), paper summaries, content storage, and Zen mode support

-- 1. Add project_id to conversations table for Zen mode
ALTER TABLE public.conversations 
ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_project_id ON public.conversations(project_id);

-- 2. Create projects table (knowledge bases)
CREATE TABLE IF NOT EXISTS public.projects (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    
    -- Settings
    zen_mode_enabled BOOLEAN DEFAULT true,
    auto_summarize BOOLEAN DEFAULT true,
    
    -- Metadata
    paper_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT projects_name_not_empty CHECK (char_length(trim(name)) > 0)
);

-- 3. Create project_papers junction table (link saved papers to projects)
CREATE TABLE IF NOT EXISTS public.project_papers (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    
    -- Paper role in project
    relevance_score INTEGER DEFAULT 3 CHECK (relevance_score BETWEEN 1 AND 5),
    added_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Unique constraint: one paper per project
    UNIQUE(project_id, saved_paper_id)
);

-- 4. Create paper_summaries table (RAG-optimized summaries)
CREATE TABLE IF NOT EXISTS public.paper_summaries (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    
    -- Summary content
    summary_text TEXT NOT NULL,
    key_points JSONB DEFAULT '[]'::jsonb, -- Array of key points for RAG
    
    -- Metadata
    generated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Future: embeddings for vector search (pgvector)
    -- embeddings vector(1536) -- Will be added when pgvector is enabled
    
    -- Unique constraint: one summary per paper
    UNIQUE(saved_paper_id)
);

-- 5. Create paper_content table (full PDF text for RAG)
CREATE TABLE IF NOT EXISTS public.paper_content (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    
    -- Content
    full_text TEXT NOT NULL,
    text_hash TEXT, -- For deduplication
    
    -- Metadata
    extracted_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Unique constraint: one content per paper
    UNIQUE(saved_paper_id)
);

-- 6. Enable Row Level Security (RLS)
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paper_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paper_content ENABLE ROW LEVEL SECURITY;

-- 7. Create RLS policies for projects
CREATE POLICY "Users can view their own projects" ON public.projects
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own projects" ON public.projects
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own projects" ON public.projects
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own projects" ON public.projects
    FOR DELETE USING (auth.uid() = user_id);

-- 8. Create RLS policies for project_papers
CREATE POLICY "Users can view their own project papers" ON public.project_papers
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own project papers" ON public.project_papers
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own project papers" ON public.project_papers
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own project papers" ON public.project_papers
    FOR DELETE USING (auth.uid() = user_id);

-- 9. Create RLS policies for paper_summaries
CREATE POLICY "Users can view their own paper summaries" ON public.paper_summaries
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own paper summaries" ON public.paper_summaries
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own paper summaries" ON public.paper_summaries
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own paper summaries" ON public.paper_summaries
    FOR DELETE USING (auth.uid() = user_id);

-- 10. Create RLS policies for paper_content
CREATE POLICY "Users can view their own paper content" ON public.paper_content
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own paper content" ON public.paper_content
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own paper content" ON public.paper_content
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own paper content" ON public.paper_content
    FOR DELETE USING (auth.uid() = user_id);

-- 11. Create indexes for better performance
CREATE INDEX idx_projects_user_id ON public.projects(user_id);
CREATE INDEX idx_projects_created_at ON public.projects(created_at DESC);

CREATE INDEX idx_project_papers_project_id ON public.project_papers(project_id);
CREATE INDEX idx_project_papers_saved_paper_id ON public.project_papers(saved_paper_id);
CREATE INDEX idx_project_papers_user_id ON public.project_papers(user_id);

CREATE INDEX idx_paper_summaries_saved_paper_id ON public.paper_summaries(saved_paper_id);
CREATE INDEX idx_paper_summaries_user_id ON public.paper_summaries(user_id);
CREATE INDEX idx_paper_summaries_updated_at ON public.paper_summaries(updated_at DESC);

CREATE INDEX idx_paper_content_saved_paper_id ON public.paper_content(saved_paper_id);
CREATE INDEX idx_paper_content_user_id ON public.paper_content(user_id);
CREATE INDEX idx_paper_content_text_hash ON public.paper_content(text_hash);

-- 12. Create trigger function to update project paper_count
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

-- 13. Create triggers for updating project paper_count
CREATE TRIGGER update_project_paper_count_trigger
    AFTER INSERT OR DELETE ON public.project_papers
    FOR EACH ROW
    EXECUTE FUNCTION update_project_paper_count();

-- 14. Create trigger for updating timestamps
CREATE TRIGGER update_projects_updated_at
    BEFORE UPDATE ON public.projects
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_paper_summaries_updated_at
    BEFORE UPDATE ON public.paper_summaries
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_paper_content_updated_at
    BEFORE UPDATE ON public.paper_content
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- 15. Add comments for documentation
COMMENT ON TABLE public.projects IS 'Knowledge base projects for organizing saved papers';
COMMENT ON TABLE public.project_papers IS 'Junction table linking papers to projects';
COMMENT ON TABLE public.paper_summaries IS 'RAG-optimized summaries of papers for semantic search';
COMMENT ON TABLE public.paper_content IS 'Full PDF text content for RAG retrieval';
COMMENT ON COLUMN public.conversations.project_id IS 'Links conversation to a project for Zen mode';





