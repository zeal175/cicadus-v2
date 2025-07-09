-- Add new columns for research context
ALTER TABLE research_papers
ADD COLUMN IF NOT EXISTS field VARCHAR(100),
ADD COLUMN IF NOT EXISTS domain VARCHAR(100),
ADD COLUMN IF NOT EXISTS intent VARCHAR(50);

-- Create an index on field and domain for faster filtering
CREATE INDEX IF NOT EXISTS idx_research_papers_field_domain ON research_papers(field, domain);

-- Create an index on intent for faster filtering
CREATE INDEX IF NOT EXISTS idx_research_papers_intent ON research_papers(intent); 