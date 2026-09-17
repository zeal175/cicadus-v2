-- Expand inline understand modes for research-native Compare + Context

ALTER TABLE public.inline_understandings
  DROP CONSTRAINT IF EXISTS inline_understandings_mode_check;

ALTER TABLE public.inline_understandings
  ADD CONSTRAINT inline_understandings_mode_check
  CHECK (mode IN ('explain', 'fact-check', 'simplify', 'compare', 'context'));

ALTER TABLE public.inline_understandings
  ADD COLUMN IF NOT EXISTS extra JSONB NOT NULL DEFAULT '{}'::jsonb;
