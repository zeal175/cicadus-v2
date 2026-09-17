-- Logos / multi-paper library metadata
-- Keeps the existing saved_papers + project_papers model and adds only the fields
-- needed to track uploaded/imported PDFs and cached cross-paper relationships.

ALTER TABLE public.saved_papers
  ADD COLUMN IF NOT EXISTS upload_source TEXT DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS pdf_storage_url TEXT,
  ADD COLUMN IF NOT EXISTS external_source TEXT,
  ADD COLUMN IF NOT EXISTS external_id TEXT,
  ADD COLUMN IF NOT EXISTS ingestion_status TEXT DEFAULT 'pending'
    CHECK (ingestion_status IN ('pending', 'processing', 'indexed', 'failed')),
  ADD COLUMN IF NOT EXISTS ingestion_error TEXT;

CREATE INDEX IF NOT EXISTS idx_saved_papers_ingestion_status
  ON public.saved_papers(user_id, ingestion_status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_papers_external_source_id
  ON public.saved_papers(user_id, external_source, external_id)
  WHERE external_source IS NOT NULL AND external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.paper_relationships (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  -- Must reference public.projects (Cicadus KB), not research_projects (optional notes migration).
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  paper_a_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
  paper_b_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
  related BOOLEAN DEFAULT false,
  intent TEXT DEFAULT 'NONE'
    CHECK (intent IN ('BACKGROUND', 'METHODOLOGY', 'CRITIQUE', 'APPLICATION', 'NONE')),
  conflict BOOLEAN DEFAULT false,
  evidence TEXT,
  status TEXT DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'complete', 'failed')),
  error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CHECK (paper_a_id <> paper_b_id),
  UNIQUE(user_id, project_id, paper_a_id, paper_b_id)
);

ALTER TABLE public.paper_relationships ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own paper relationships" ON public.paper_relationships
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create own paper relationships" ON public.paper_relationships
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own paper relationships" ON public.paper_relationships
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own paper relationships" ON public.paper_relationships
  FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_paper_relationships_project
  ON public.paper_relationships(project_id, status, conflict);

CREATE INDEX IF NOT EXISTS idx_paper_relationships_user
  ON public.paper_relationships(user_id, status, conflict);
