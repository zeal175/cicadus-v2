-- Add progress tracking fields to citation_jobs table
ALTER TABLE citation_jobs 
ADD COLUMN IF NOT EXISTS progress INTEGER DEFAULT 0 CHECK (progress BETWEEN 0 AND 100);

ALTER TABLE citation_jobs 
ADD COLUMN IF NOT EXISTS progress_message TEXT DEFAULT 'Starting...';

-- Add index for progress queries
CREATE INDEX IF NOT EXISTS idx_citation_jobs_progress 
ON citation_jobs(progress) 
WHERE status = 'processing';

-- Add comment for documentation
COMMENT ON COLUMN citation_jobs.progress IS 'Job progress percentage (0-100)';
COMMENT ON COLUMN citation_jobs.progress_message IS 'Current progress message/status';
