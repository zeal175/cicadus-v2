-- Add job_id field to saved_papers table to link to citation_jobs
ALTER TABLE public.saved_papers 
ADD COLUMN IF NOT EXISTS job_id UUID REFERENCES public.citation_jobs(id);

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_saved_papers_job_id ON public.saved_papers(job_id);

-- Add comment for documentation
COMMENT ON COLUMN public.saved_papers.job_id IS 'Reference to the citation_jobs record that generated this saved paper';
