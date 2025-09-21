-- Add 'chat' and 'pdfUpload' to the job_type constraint
ALTER TABLE citation_jobs 
DROP CONSTRAINT IF EXISTS citation_jobs_job_type_check;

ALTER TABLE citation_jobs 
ADD CONSTRAINT citation_jobs_job_type_check 
CHECK (job_type IN ('research', 'citation_tree', 'chat', 'pdfUpload'));

-- Add index for chat job types
CREATE INDEX IF NOT EXISTS idx_citation_jobs_chat_type 
ON citation_jobs(job_type) 
WHERE job_type = 'chat';

-- Add columns for chat-specific metadata if needed
ALTER TABLE citation_jobs 
ADD COLUMN IF NOT EXISTS message_payload JSONB;

COMMENT ON COLUMN citation_jobs.message_payload IS 'For chat jobs: stores the full message payload including conversation history';

