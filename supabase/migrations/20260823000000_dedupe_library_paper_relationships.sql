-- PostgreSQL treats NULL values as distinct inside a regular UNIQUE constraint.
-- Library relationships use project_id = NULL, so the table-level constraint
-- did not prevent duplicate rows for the same user and paper pair.

WITH ranked_library_relationships AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY user_id, paper_a_id, paper_b_id
      ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
    ) AS duplicate_rank
  FROM public.paper_relationships
  WHERE project_id IS NULL
)
DELETE FROM public.paper_relationships AS relationship
USING ranked_library_relationships AS ranked
WHERE relationship.id = ranked.id
  AND ranked.duplicate_rank > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_paper_relationships_unique_library_pair
  ON public.paper_relationships(user_id, paper_a_id, paper_b_id)
  WHERE project_id IS NULL;
