-- Inline Understand: account-scoped understandings from extension / future clients
-- Highlights on papers deferred until Logos Read (highlight_id nullable for later)

CREATE TABLE IF NOT EXISTS public.inline_understandings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  surface TEXT NOT NULL DEFAULT 'web' CHECK (surface IN ('web', 'cicadus', 'desktop')),
  page_url TEXT,
  page_title TEXT,
  quote TEXT NOT NULL,
  surrounding_passage TEXT,
  mode TEXT NOT NULL DEFAULT 'explain' CHECK (mode IN ('explain', 'fact-check', 'simplify')),
  question TEXT,
  answer TEXT NOT NULL,
  verdict TEXT CHECK (verdict IS NULL OR verdict IN ('supported', 'contested', 'unsupported', 'unclear')),
  sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  follow_up JSONB,
  saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE SET NULL,
  highlight_id UUID,
  model TEXT,
  retrieved_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inline_understandings_user_created
  ON public.inline_understandings (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inline_understandings_user_url
  ON public.inline_understandings (user_id, page_url);

ALTER TABLE public.inline_understandings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own inline understandings"
  ON public.inline_understandings
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.set_inline_understandings_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inline_understandings_updated ON public.inline_understandings;
CREATE TRIGGER trg_inline_understandings_updated
  BEFORE UPDATE ON public.inline_understandings
  FOR EACH ROW EXECUTE FUNCTION public.set_inline_understandings_updated_at();
