-- Add pdf_data column for storing PDF upload data
-- This keeps result_json clean for final citation tree results

ALTER TABLE citation_jobs 
ADD COLUMN IF NOT EXISTS pdf_data JSONB;

COMMENT ON COLUMN citation_jobs.pdf_data IS 'For citation_tree jobs with PDF uploads: stores the PDF data including base64 content, filename, and size';

-- Add index for pdf_data queries
CREATE INDEX IF NOT EXISTS idx_citation_jobs_pdf_data 
ON citation_jobs USING GIN (pdf_data) 
WHERE pdf_data IS NOT NULL;

-- Add constraint to ensure pdf_data is only used for citation_tree jobs
ALTER TABLE citation_jobs 
ADD CONSTRAINT citation_jobs_pdf_data_check 
CHECK (
  (pdf_data IS NULL) OR 
  (job_type = 'citation_tree' AND pdf_data IS NOT NULL)
);
