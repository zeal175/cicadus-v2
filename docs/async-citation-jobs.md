# Async Citation Jobs Architecture

## Overview

This document describes the new async citation jobs system that separates research and citation tree operations into background processing to avoid Vercel timeout issues.

**Two-Step Workflow:**
1. **Research Jobs**: User searches for papers → Background finds papers → Shows accordion of results
2. **Citation Tree Jobs**: User selects paper from accordion → Background builds citation tree → Shows tree in split view

## Architecture Components

### 1. Database Table: `citation_jobs`
```sql
-- Created in supabase/migrations/20241222000000_create_citation_jobs.sql
CREATE TABLE citation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  job_type TEXT NOT NULL CHECK (job_type IN ('research', 'citation_tree')),
  title TEXT NOT NULL,                   -- For research: search query, For citation_tree: paper title/id
  paper_id TEXT,                         -- For citation_tree jobs: the specific paper ID selected from research
  research_job_id UUID REFERENCES citation_jobs(id), -- For citation_tree jobs: reference to parent research job
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'processing' | 'complete' | 'error'
  result_json JSONB,                     -- For research: array of papers, For citation_tree: tree structure
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
```

### 2. API Endpoints

#### Submit Jobs: `POST /api/citation-jobs`

**Research Job:**
```javascript
// Submit a research job to find papers
const response = await fetch('/api/citation-jobs', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ 
    jobType: 'research',
    title: 'quantum computing algorithms' 
  })
});
```

**Citation Tree Job:**
```javascript
// Submit a citation tree job for a specific paper
const response = await fetch('/api/citation-jobs', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ 
    jobType: 'citation_tree',
    title: 'Attention Is All You Need',
    paperId: '1706.03762',
    researchJobId: 'parent-research-job-uuid' // optional
  })
});
```

**Response:**
```javascript
{
  "jobId": "uuid-here",
  "status": "pending",
  "message": "Job created successfully",
  "isExisting": false
}
```

#### Poll Status: `GET /api/citation-jobs/status/[jobId]`
```javascript
// Check job status
const response = await fetch(`/api/citation-jobs/status/${jobId}`);

// Response examples:
// Pending:
{ "jobId": "...", "status": "pending", "message": "Job is queued for processing" }

// Processing:
{ "jobId": "...", "status": "processing", "message": "Job is currently being processed", "processingTimeMs": 45000 }

// Complete:
{
  "jobId": "...",
  "status": "complete", 
  "message": "Job completed successfully",
  "result": { /* full citation tree data */ },
  "summary": {
    "totalCitations": 42,
    "paperSource": "arxiv",
    "processingTime": 127000
  }
}

// Error:
{ "jobId": "...", "status": "error", "message": "Job failed to complete", "error": "No papers found for the given title" }
```

#### Background Processor: `POST /api/citation-jobs/process`
Internal endpoint that handles the actual processing workflow.

### 3. Frontend Integration

#### Custom Hook: `useCitationJobs`
```javascript
import { useCitationJobs } from '@/hooks/use-citation-jobs';

function MyComponent() {
  const {
    jobs,                    // Array of all jobs
    isSubmitting,           // Boolean: currently submitting
    error,                  // String: error message
    hasActiveJobs,          // Boolean: any pending/processing jobs
    submitJob,              // Function: (title) => Promise
    getJob,                 // Function: (jobId) => job | null
    startPolling,           // Function: (jobId) => void
    stopPolling,            // Function: (jobId) => void
    loadUserJobs,           // Function: () => Promise
    clearError,             // Function: () => void
    isPolling               // Function: (jobId) => boolean
  } = useCitationJobs({ 
    autoStart: true,        // Auto-load and poll existing jobs
    pollInterval: 3000      // Poll every 3 seconds
  });

  const handleSubmit = async () => {
    try {
      const result = await submitJob('Attention Is All You Need');
      console.log('Job submitted:', result.jobId);
    } catch (error) {
      console.error('Failed to submit job:', error);
    }
  };

  return (
    <div>
      {jobs.map(job => (
        <div key={job.jobId}>
          <h3>{job.title}</h3>
          <span>Status: {job.status}</span>
          {job.status === 'complete' && (
            <p>Found {job.summary?.totalCitations} citations</p>
          )}
        </div>
      ))}
    </div>
  );
}
```

#### Citation Jobs Panel Component
```javascript
import CitationJobsPanel from '@/components/citationJobs/CitationJobsPanel';

<CitationJobsPanel 
  onJobComplete={(job) => {
    // Handle completed job - e.g., show citation tree
    console.log('Job completed:', job);
  }} 
/>
```

## Processing Workflow

1. **User Input**: User types a query like "citation tree for Attention Is All You Need"
2. **Auto-Detection**: Chat form detects citation keywords and extracts paper title
3. **Job Submission**: `submitJob()` creates entry in `citation_jobs` table with status 'pending'
4. **Background Trigger**: API triggers background processing endpoint
5. **Research Phase**: `getPaperResults()` searches arXiv, Semantic Scholar, CrossRef
6. **Citation Tree Phase**: `buildCitationTree()` extracts PDF citations and runs Gemini analysis
7. **Completion**: Job status updated to 'complete' with full results
8. **Frontend Update**: Polling detects completion and triggers UI update

## Integration with Existing Code

The async system integrates seamlessly with your existing codebase:

- **Preserves existing behavior**: Direct citation tree calls still work for small/cached papers
- **Reuses existing functions**: `getPaperResults()` and `buildCitationTree()` are used as-is
- **Maintains data structures**: Same citation tree format is returned
- **Backward compatible**: Existing citation tree components work unchanged

## Benefits

- ✅ **No more Vercel timeouts**: Long operations run in background
- ✅ **Better UX**: Users can submit requests and see progress
- ✅ **Concurrent processing**: Multiple jobs can run simultaneously
- ✅ **Persistent results**: Jobs are stored in database
- ✅ **Error handling**: Failed jobs show clear error messages
- ✅ **Progress tracking**: Real-time status updates

## Usage Examples

### Simple Citation Job
```javascript
// Chat input: "build citation tree for Attention Is All You Need"
// → Auto-detected and submitted as async job
// → User sees progress in Citation Jobs panel
// → Tree appears in split view when complete
```

### ArXiv ID Citation Job
```javascript
// Chat input: "2103.00020 citation tree"
// → Detected as arXiv ID, submitted directly
// → Background processes PDF and builds tree
// → Results shown with full semantic analysis
```

### Monitor Multiple Jobs
```javascript
// User can submit multiple jobs
// Citation Jobs panel shows all active/recent jobs
// Each job shows real-time status and progress
// Completed jobs trigger automatic tree display
```

## Error Handling

The system provides comprehensive error handling:

- **Network errors**: Automatic retry with exponential backoff
- **Processing errors**: Clear error messages in job status
- **Timeout protection**: Jobs fail gracefully after reasonable time limits
- **User feedback**: Errors are shown in both the jobs panel and chat

## Performance Considerations

- **Polling optimization**: Smart polling intervals (3s) with backoff
- **Resource management**: Background jobs use service role for database access
- **Caching**: Existing paper metadata cache is preserved and utilized
- **Concurrent limits**: Natural rate limiting through Gemini API quotas

This async architecture ensures your citation tree functionality works reliably within Vercel's constraints while providing an excellent user experience.
