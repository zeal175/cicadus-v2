-- Structured paper claims support cheaper, evidence-grounded conflict detection.
CREATE TABLE IF NOT EXISTS public.paper_claims (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
  claim_index INTEGER NOT NULL CHECK (claim_index >= 0),
  claim_type TEXT DEFAULT 'finding' NOT NULL
    CHECK (claim_type IN ('finding', 'conclusion', 'method', 'limitation', 'internal_tension')),
  claim_text TEXT NOT NULL,
  topic TEXT NOT NULL,
  direction TEXT DEFAULT 'mixed' NOT NULL
    CHECK (direction IN ('positive', 'negative', 'null', 'mixed', 'descriptive')),
  population TEXT,
  setting TEXT,
  methodology TEXT,
  evidence_quote TEXT,
  tension_evidence_quote TEXT,
  section_hint TEXT,
  topic_terms TEXT[] DEFAULT '{}'::TEXT[] NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  UNIQUE(saved_paper_id, claim_index)
);

ALTER TABLE public.paper_claims ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own paper claims" ON public.paper_claims
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create own paper claims" ON public.paper_claims
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own paper claims" ON public.paper_claims
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own paper claims" ON public.paper_claims
  FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_paper_claims_user_paper
  ON public.paper_claims(user_id, saved_paper_id);

CREATE INDEX IF NOT EXISTS idx_paper_claims_topic_terms
  ON public.paper_claims USING GIN(topic_terms);

ALTER TABLE public.paper_relationships
  ADD COLUMN IF NOT EXISTS conflict_type TEXT DEFAULT 'none'
    CHECK (conflict_type IN (
      'none',
      'direct_contradiction',
      'method_disagreement',
      'scope_difference',
      'citation_critique'
    )),
  ADD COLUMN IF NOT EXISTS evidence_a TEXT,
  ADD COLUMN IF NOT EXISTS evidence_b TEXT,
  ADD COLUMN IF NOT EXISTS confidence NUMERIC(4, 3)
    CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  ADD COLUMN IF NOT EXISTS comparison_basis JSONB DEFAULT '{}'::JSONB,
  ADD COLUMN IF NOT EXISTS analyzed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_paper_relationships_conflict_type
  ON public.paper_relationships(user_id, conflict_type)
  WHERE status = 'complete';
