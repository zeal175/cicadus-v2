-- Add structured synthesis card fields to paper_summaries.
-- Stored as JSONB to allow schema evolution without further migrations.
-- Shape: { research_question, methodology, key_finding, limitation }
ALTER TABLE public.paper_summaries
  ADD COLUMN IF NOT EXISTS synthesis_card JSONB;

COMMENT ON COLUMN public.paper_summaries.synthesis_card IS
  'Structured per-paper synthesis: {research_question, methodology, key_finding, limitation}';
