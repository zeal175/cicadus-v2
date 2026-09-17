-- Fix Logos relationship ownership so project-scoped rows reference public.projects
-- while library-scoped Saved Papers rows can use project_id = NULL.

ALTER TABLE public.paper_relationships
  DROP CONSTRAINT IF EXISTS paper_relationships_project_id_fkey;

ALTER TABLE public.paper_relationships
  ADD CONSTRAINT paper_relationships_project_id_fkey
    FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

ALTER TABLE public.paper_relationships
  DROP CONSTRAINT IF EXISTS paper_relationships_user_id_project_id_paper_a_id_paper_b_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_paper_relationships_unique_library
  ON public.paper_relationships (user_id, paper_a_id, paper_b_id)
  WHERE project_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_paper_relationships_unique_project
  ON public.paper_relationships (user_id, project_id, paper_a_id, paper_b_id)
  WHERE project_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_paper_relationships_library_status
  ON public.paper_relationships (user_id, status, conflict)
  WHERE project_id IS NULL;
