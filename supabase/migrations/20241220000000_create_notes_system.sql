-- Migration: Create comprehensive note-taking system
-- Date: 2024-12-20
-- Description: Adds note-taking, annotations, and tagging system for research papers

-- 1. Create notes table for general notes
CREATE TABLE public.notes (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    note_type TEXT DEFAULT 'general' CHECK (note_type IN ('general', 'paper', 'citation', 'idea', 'todo')),
    is_research_note BOOLEAN DEFAULT false,
    
    -- Optional associations
    paper_id TEXT, -- Can reference any paper ID (arXiv, DOI, etc.)
    saved_paper_id UUID REFERENCES public.saved_papers(id), -- Reference to saved papers
    conversation_id UUID REFERENCES public.conversations(id), -- Link to chat context
    
    -- Metadata
    tags TEXT[] DEFAULT '{}',
    color TEXT DEFAULT '#6366f1', -- Hex color for organization
    is_favorite BOOLEAN DEFAULT false,
    
    -- Content metadata
    word_count INTEGER DEFAULT 0,
    reading_time INTEGER DEFAULT 0, -- in minutes
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create paper_annotations table for specific text annotations
CREATE TABLE public.paper_annotations (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) NOT NULL,
    paper_id TEXT NOT NULL, -- arXiv ID, DOI, etc.
    
    -- Annotation data
    annotation_type TEXT DEFAULT 'highlight' CHECK (annotation_type IN ('highlight', 'note', 'bookmark', 'question')),
    content TEXT, -- The annotation text/note
    
    -- Position data (for PDF/text highlighting)
    page_number INTEGER,
    position_start INTEGER, -- Character/word position
    position_end INTEGER,
    selected_text TEXT, -- The actual highlighted text
    
    -- Visual styling
    color TEXT DEFAULT '#fbbf24',
    
    -- Link to note if this annotation has an associated note
    note_id UUID REFERENCES public.notes(id),
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Create reading_progress table to track paper reading status
CREATE TABLE public.reading_progress (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) NOT NULL,
    paper_id TEXT NOT NULL,
    
    -- Reading status
    status TEXT DEFAULT 'to_read' CHECK (status IN ('to_read', 'reading', 'completed', 'skipped')),
    priority INTEGER DEFAULT 3 CHECK (priority BETWEEN 1 AND 5), -- 1=highest, 5=lowest
    
    -- Progress tracking
    pages_read INTEGER DEFAULT 0,
    total_pages INTEGER,
    progress_percentage INTEGER DEFAULT 0 CHECK (progress_percentage BETWEEN 0 AND 100),
    
    -- Time tracking
    reading_time_minutes INTEGER DEFAULT 0,
    estimated_time_minutes INTEGER,
    
    -- Session data
    last_read_at TIMESTAMPTZ,
    started_reading_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Unique constraint: one progress record per user per paper
    UNIQUE(user_id, paper_id)
);

-- 4. Create note_tags table for tag management
CREATE TABLE public.note_tags (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) NOT NULL,
    name TEXT NOT NULL,
    color TEXT DEFAULT '#6366f1',
    description TEXT,
    usage_count INTEGER DEFAULT 0,
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Unique constraint: one tag name per user
    UNIQUE(user_id, name)
);

-- 5. Create research_projects table for organizing research
CREATE TABLE public.research_projects (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'completed', 'on_hold', 'archived')),
    
    -- Project metadata
    start_date DATE,
    end_date DATE,
    tags TEXT[] DEFAULT '{}',
    color TEXT DEFAULT '#6366f1',
    
    -- Progress tracking
    total_papers INTEGER DEFAULT 0,
    papers_read INTEGER DEFAULT 0,
    notes_count INTEGER DEFAULT 0,
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Create project_papers junction table
CREATE TABLE public.project_papers (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.research_projects(id) ON DELETE CASCADE,
    paper_id TEXT NOT NULL,
    user_id UUID REFERENCES auth.users(id) NOT NULL,
    
    -- Paper role in project
    relevance_score INTEGER DEFAULT 3 CHECK (relevance_score BETWEEN 1 AND 5),
    paper_role TEXT DEFAULT 'reference' CHECK (paper_role IN ('primary', 'secondary', 'reference', 'background')),
    
    added_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Unique constraint: one paper per project
    UNIQUE(project_id, paper_id)
);

-- 7. Enable Row Level Security (RLS) on all tables
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paper_annotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_papers ENABLE ROW LEVEL SECURITY;

-- 8. Create RLS policies for notes
CREATE POLICY "Users can view their own notes" ON public.notes
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own notes" ON public.notes
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own notes" ON public.notes
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own notes" ON public.notes
    FOR DELETE USING (auth.uid() = user_id);

-- 9. Create RLS policies for annotations
CREATE POLICY "Users can view their own annotations" ON public.paper_annotations
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own annotations" ON public.paper_annotations
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own annotations" ON public.paper_annotations
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own annotations" ON public.paper_annotations
    FOR DELETE USING (auth.uid() = user_id);

-- 10. Create RLS policies for reading progress
CREATE POLICY "Users can view their own reading progress" ON public.reading_progress
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own reading progress" ON public.reading_progress
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own reading progress" ON public.reading_progress
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own reading progress" ON public.reading_progress
    FOR DELETE USING (auth.uid() = user_id);

-- 11. Create RLS policies for tags
CREATE POLICY "Users can view their own tags" ON public.note_tags
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own tags" ON public.note_tags
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own tags" ON public.note_tags
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own tags" ON public.note_tags
    FOR DELETE USING (auth.uid() = user_id);

-- 12. Create RLS policies for research projects
CREATE POLICY "Users can view their own research projects" ON public.research_projects
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own research projects" ON public.research_projects
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own research projects" ON public.research_projects
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own research projects" ON public.research_projects
    FOR DELETE USING (auth.uid() = user_id);

-- 13. Create RLS policies for project papers
CREATE POLICY "Users can view their own project papers" ON public.project_papers
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own project papers" ON public.project_papers
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own project papers" ON public.project_papers
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own project papers" ON public.project_papers
    FOR DELETE USING (auth.uid() = user_id);

-- 14. Create indexes for better performance
CREATE INDEX idx_notes_user_id ON public.notes(user_id);
CREATE INDEX idx_notes_paper_id ON public.notes(paper_id);
CREATE INDEX idx_notes_created_at ON public.notes(created_at DESC);
CREATE INDEX idx_notes_tags ON public.notes USING GIN(tags);
CREATE INDEX idx_notes_note_type ON public.notes(note_type);
CREATE INDEX idx_notes_is_research_note ON public.notes(is_research_note);

CREATE INDEX idx_annotations_user_id ON public.paper_annotations(user_id);
CREATE INDEX idx_annotations_paper_id ON public.paper_annotations(paper_id);
CREATE INDEX idx_annotations_created_at ON public.paper_annotations(created_at DESC);

CREATE INDEX idx_reading_progress_user_id ON public.reading_progress(user_id);
CREATE INDEX idx_reading_progress_paper_id ON public.reading_progress(paper_id);
CREATE INDEX idx_reading_progress_status ON public.reading_progress(status);

CREATE INDEX idx_note_tags_user_id ON public.note_tags(user_id);
CREATE INDEX idx_note_tags_name ON public.note_tags(name);

CREATE INDEX idx_research_projects_user_id ON public.research_projects(user_id);
CREATE INDEX idx_research_projects_status ON public.research_projects(status);

CREATE INDEX idx_project_papers_project_id ON public.project_papers(project_id);
CREATE INDEX idx_project_papers_paper_id ON public.project_papers(paper_id);

-- 15. Create trigger function for updating timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- 16. Create triggers for updating timestamps
CREATE TRIGGER update_notes_updated_at
    BEFORE UPDATE ON public.notes
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_annotations_updated_at
    BEFORE UPDATE ON public.paper_annotations
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_reading_progress_updated_at
    BEFORE UPDATE ON public.reading_progress
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_note_tags_updated_at
    BEFORE UPDATE ON public.note_tags
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_research_projects_updated_at
    BEFORE UPDATE ON public.research_projects
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- 17. Create function to auto-update word count and reading time
CREATE OR REPLACE FUNCTION update_note_metadata()
RETURNS TRIGGER AS $$
BEGIN
    -- Calculate word count
    NEW.word_count = array_length(string_to_array(NEW.content, ' '), 1);
    
    -- Estimate reading time (assuming 200 words per minute)
    NEW.reading_time = CEIL(NEW.word_count::FLOAT / 200);
    
    RETURN NEW;
END;
$$ language 'plpgsql';

-- 18. Create trigger for automatic note metadata updates
CREATE TRIGGER update_note_metadata_trigger
    BEFORE INSERT OR UPDATE ON public.notes
    FOR EACH ROW
    EXECUTE FUNCTION update_note_metadata();

-- 19. Create function to update tag usage count
CREATE OR REPLACE FUNCTION update_tag_usage_count()
RETURNS TRIGGER AS $$
BEGIN
    -- Update usage count for tags in the new/updated note
    IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
        UPDATE public.note_tags 
        SET usage_count = (
            SELECT COUNT(*) 
            FROM public.notes 
            WHERE user_id = note_tags.user_id 
            AND note_tags.name = ANY(notes.tags)
        )
        WHERE user_id = NEW.user_id 
        AND name = ANY(NEW.tags);
    END IF;
    
    -- Update usage count for tags in the old note (if updating/deleting)
    IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
        UPDATE public.note_tags 
        SET usage_count = (
            SELECT COUNT(*) 
            FROM public.notes 
            WHERE user_id = note_tags.user_id 
            AND note_tags.name = ANY(notes.tags)
        )
        WHERE user_id = OLD.user_id 
        AND name = ANY(OLD.tags);
    END IF;
    
    RETURN COALESCE(NEW, OLD);
END;
$$ language 'plpgsql';

-- 20. Create trigger for tag usage count updates
CREATE TRIGGER update_tag_usage_count_trigger
    AFTER INSERT OR UPDATE OR DELETE ON public.notes
    FOR EACH ROW
    EXECUTE FUNCTION update_tag_usage_count(); 