-- Create citation_jobs table for background job processing
CREATE TABLE IF NOT EXISTS citation_jobs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_type VARCHAR(20) NOT NULL CHECK (job_type IN ('research', 'citation_tree', 'chat', 'pdfUpload')),
  title TEXT NOT NULL,
  paper_id TEXT,
  research_job_id UUID REFERENCES citation_jobs(id),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'complete', 'error')),
  error_message TEXT,
  result_json JSONB,
  message_payload JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_citation_jobs_user_id ON citation_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_citation_jobs_job_type ON citation_jobs(job_type);
CREATE INDEX IF NOT EXISTS idx_citation_jobs_status ON citation_jobs(status);
CREATE INDEX IF NOT EXISTS idx_citation_jobs_created_at ON citation_jobs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_citation_jobs_user_status ON citation_jobs(user_id, status);

-- Add comments for documentation
COMMENT ON TABLE citation_jobs IS 'Background job processing for research, chat, and citation tree operations';
COMMENT ON COLUMN citation_jobs.job_type IS 'Type of job: research, citation_tree, chat, or pdfUpload';
COMMENT ON COLUMN citation_jobs.title IS 'Job title or description';
COMMENT ON COLUMN citation_jobs.paper_id IS 'ArXiv ID for citation_tree jobs, or pdf_upload for PDF uploads';
COMMENT ON COLUMN citation_jobs.research_job_id IS 'Links to parent research job for citation_tree jobs';
COMMENT ON COLUMN citation_jobs.status IS 'Job status: pending, processing, complete, or error';
COMMENT ON COLUMN citation_jobs.error_message IS 'Error message if job failed';
COMMENT ON COLUMN citation_jobs.result_json IS 'Job results stored as JSON';
COMMENT ON COLUMN citation_jobs.message_payload IS 'For chat jobs: stores the full message payload including conversation history';

-- Enable Row Level Security
ALTER TABLE citation_jobs ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
CREATE POLICY "Users can view their own jobs" ON citation_jobs
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own jobs" ON citation_jobs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own jobs" ON citation_jobs
  FOR UPDATE USING (auth.uid() = user_id);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_citation_jobs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update updated_at
CREATE TRIGGER update_citation_jobs_updated_at
  BEFORE UPDATE ON citation_jobs
  FOR EACH ROW
  EXECUTE FUNCTION update_citation_jobs_updated_at();