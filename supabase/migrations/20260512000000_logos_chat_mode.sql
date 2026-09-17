ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'general';

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS logos_scope JSONB;

UPDATE public.conversations
SET mode = 'project'
WHERE project_id IS NOT NULL
  AND mode = 'general';

CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_logos_per_user
  ON public.conversations (user_id)
  WHERE mode = 'logos';

CREATE INDEX IF NOT EXISTS idx_conversations_user_mode_updated
  ON public.conversations (user_id, mode, updated_at DESC);
