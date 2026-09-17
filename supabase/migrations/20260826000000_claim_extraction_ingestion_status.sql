-- Track claim extraction separately from PDF/page indexing so Logos can show
-- accurate preparation progress and avoid scanning incomplete papers.

ALTER TABLE public.saved_papers
  DROP CONSTRAINT IF EXISTS saved_papers_ingestion_status_check;

ALTER TABLE public.saved_papers
  ADD CONSTRAINT saved_papers_ingestion_status_check
  CHECK (
    ingestion_status IN (
      'pending',
      'processing',
      'extracting_claims',
      'indexed',
      'failed'
    )
  );
