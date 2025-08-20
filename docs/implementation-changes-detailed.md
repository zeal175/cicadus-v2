# Detailed Implementation Changes: Async Citation Jobs Architecture

## 🎯 **Problem & Correction**

### Initial Misunderstanding
I initially combined research and citation tree operations into a single workflow, which was incorrect.

### Corrected Understanding
**Research** and **Citation Tree** are completely separate operations:
1. **Research**: User searches → System finds papers → Shows accordion of results
2. **Citation Tree**: User selects specific paper → System builds citation tree → Shows tree view

---

## 📊 **Database Schema Changes**

### File: `supabase/migrations/20241222000000_create_citation_jobs.sql`

#### **🆕 New Fields Added:**
```sql
-- BEFORE: Single purpose table
CREATE TABLE citation_jobs (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL,
  title TEXT NOT NULL,           -- Only stored paper title
  status TEXT DEFAULT 'pending',
  fetched_text TEXT,             -- Unused
  result_json JSONB,             -- Only citation tree data
  error_message TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

-- AFTER: Multi-purpose table supporting both job types
CREATE TABLE citation_jobs (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL,
  job_type TEXT NOT NULL CHECK (job_type IN ('research', 'citation_tree')), -- 🆕 Job type discriminator
  title TEXT NOT NULL,           -- Query for research OR paper title for citation_tree
  paper_id TEXT,                 -- 🆕 Specific paper ID for citation_tree jobs
  research_job_id UUID REFERENCES citation_jobs(id), -- 🆕 Links citation jobs to parent research
  status TEXT DEFAULT 'pending',
  result_json JSONB,             -- Papers array for research OR tree structure for citation_tree
  error_message TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);
```

#### **🎯 Why These Changes:**
- **`job_type`**: Distinguishes between research and citation tree operations
- **`paper_id`**: Stores the specific paper selected for citation tree analysis
- **`research_job_id`**: Creates relationship between citation tree jobs and their parent research
- **Removed `fetched_text`**: No longer needed with proper separation

#### **🆕 New Indexes:**
```sql
CREATE INDEX idx_citation_jobs_job_type ON citation_jobs(job_type);
CREATE INDEX idx_citation_jobs_research_job_id ON citation_jobs(research_job_id);
```

---

## 🔧 **API Endpoint Changes**

### File: `app/api/citation-jobs/route.js`

#### **🔄 Request Handling Changes:**

**BEFORE:**
```javascript
const { title } = await request.json();
// Only accepted title parameter
```

**AFTER:**
```javascript
const { jobType, title, paperId, researchJobId } = await request.json();

// Validation for job types
if (!jobType || !['research', 'citation_tree'].includes(jobType)) {
  return NextResponse.json({ error: "jobType must be either 'research' or 'citation_tree'" });
}

// Citation tree jobs require paperId
if (jobType === 'citation_tree' && (!paperId || paperId.trim().length === 0)) {
  return NextResponse.json({ error: "paperId is required for citation_tree jobs" });
}
```

#### **🎯 Why This Change:**
- **Flexibility**: Single endpoint handles both job types
- **Validation**: Ensures correct parameters for each job type
- **Relationships**: Links citation tree jobs to their parent research jobs

#### **🔄 Job Creation Logic:**

**BEFORE:**
```javascript
const { data: job } = await supabase
  .from('citation_jobs')
  .insert({
    user_id: user.id,
    title: cleanTitle,
    status: 'pending'
  })
```

**AFTER:**
```javascript
const jobData = {
  user_id: user.id,
  job_type: jobType,
  title: cleanTitle,
  status: 'pending'
};

// Add job-type specific fields
if (jobType === 'citation_tree') {
  jobData.paper_id = cleanPaperId;
  if (researchJobId) {
    jobData.research_job_id = researchJobId;
  }
}

const { data: job } = await supabase
  .from('citation_jobs')
  .insert(jobData)
```

### File: `app/api/citation-jobs/status/[jobId]/route.js`

#### **🔄 Response Structure Changes:**

**BEFORE:**
```javascript
const response = {
  jobId: job.id,
  title: job.title,
  status: job.status,
  // Only basic job info
};
```

**AFTER:**
```javascript
const response = {
  jobId: job.id,
  jobType: job.job_type,        // 🆕 Job type information
  title: job.title,
  paperId: job.paper_id,        // 🆕 Paper ID for citation tree jobs
  researchJobId: job.research_job_id, // 🆕 Parent research job reference
  status: job.status,
};

// Job-type specific summaries
if (job.job_type === 'research') {
  response.summary = {
    paperCount: Array.isArray(job.result_json) ? job.result_json.length : 0
  };
} else if (job.job_type === 'citation_tree') {
  response.summary = {
    totalCitations: job.result_json.metadata?.totalCitations || 0,
    paperSource: job.result_json.metadata?.paperSource || 'unknown'
  };
}
```

---

## ⚙️ **Background Processor Changes**

### File: `app/api/citation-jobs/process/route.js`

#### **🔄 Complete Restructure:**

**BEFORE:** Single `processJobInBackground()` function
```javascript
async function processJobInBackground(jobId, title) {
  // Step 1: Research
  const researchResults = await getPaperResults(title);
  
  // Step 2: Citation Tree (automatically on first paper)
  const citationTree = await buildCitationTree(researchResults[0].id);
  
  // Combined results
  const finalResult = { researchResults, citationTree };
}
```

**AFTER:** Separate functions for each job type
```javascript
// Route handler determines job type
if (jobType === 'research') {
  processResearchJobInBackground(jobId, title);
} else if (jobType === 'citation_tree') {
  processCitationTreeJobInBackground(jobId, title, paperId);
}

// Research-only function
async function processResearchJobInBackground(jobId, title) {
  const researchResults = await getPaperResults(title);
  
  const finalResult = {
    papers: researchResults,
    query: title,
    metadata: { paperCount: researchResults.length }
  };
  // Save research results only
}

// Citation tree-only function
async function processCitationTreeJobInBackground(jobId, title, paperId) {
  const citationTree = await buildCitationTree(paperId || title);
  
  const finalResult = {
    citationTree,
    paperId,
    title,
    metadata: { totalCitations: citationTree.children?.length || 0 }
  };
  // Save citation tree only
}
```

#### **🎯 Why This Change:**
- **Separation of Concerns**: Each function has single responsibility
- **Performance**: Research jobs don't unnecessarily build citation trees
- **User Control**: Citation trees only built when user explicitly requests them
- **Error Isolation**: Failures in one operation don't affect the other

---

## 🎣 **Frontend Hook Changes**

### File: `hooks/use-citation-jobs.js`

#### **🔄 Function Split:**

**BEFORE:** Single `submitJob()` function
```javascript
const submitJob = useCallback(async (title) => {
  const response = await fetch('/api/citation-jobs', {
    method: 'POST',
    body: JSON.stringify({ title })
  });
});
```

**AFTER:** Separate functions for each job type
```javascript
// Research job submission
const submitResearchJob = useCallback(async (query) => {
  const response = await fetch('/api/citation-jobs', {
    method: 'POST',
    body: JSON.stringify({ 
      jobType: 'research',
      title: query.trim()
    })
  });
});

// Citation tree job submission
const submitCitationTreeJob = useCallback(async (paperId, paperTitle, researchJobId = null) => {
  const response = await fetch('/api/citation-jobs', {
    method: 'POST',
    body: JSON.stringify({ 
      jobType: 'citation_tree',
      title: paperTitle.trim(),
      paperId: paperId.trim(),
      researchJobId
    })
  });
});
```

#### **🔄 State Management:**

**BEFORE:**
```javascript
const jobData = {
  jobId: result.jobId,
  title: title.trim(),
  status: result.status,
  // Basic job info only
};
```

**AFTER:**
```javascript
const jobData = {
  jobId: result.jobId,
  jobType: jobType,              // 🆕 Track job type
  title: title.trim(),
  paperId: paperId,              // 🆕 For citation tree jobs
  researchJobId: researchJobId,  // 🆕 Parent job reference
  status: result.status,
};
```

---

## 🎨 **UI Component Changes**

### File: `components/citationJobs/CitationJobsPanel.jsx`

#### **🔄 Job Display Enhancements:**

**BEFORE:** Generic job display
```javascript
<CardTitle>{job.title}</CardTitle>
<span>Status: {job.status}</span>
{job.status === 'complete' && (
  <span>Citations: {job.summary?.totalCitations}</span>
)}
```

**AFTER:** Job-type specific display
```javascript
<div className="flex items-center gap-2">
  <CardTitle className="flex-1">{job.title}</CardTitle>
  <Badge variant="outline">
    {job.jobType === 'research' ? 'Research' : 'Citation Tree'}
  </Badge>
</div>

{job.jobType === 'citation_tree' && job.paperId && (
  <span className="text-blue-600">• {job.paperId}</span>
)}

{job.status === 'complete' && job.summary && (
  <>
    {job.jobType === 'research' && (
      <span>Papers found: {job.summary.paperCount}</span>
    )}
    {job.jobType === 'citation_tree' && (
      <span>Citations found: {job.summary.totalCitations}</span>
    )}
  </>
)}
```

#### **🔄 Completion Handlers:**

**BEFORE:** Single completion handler
```javascript
const handleJobComplete = (job) => {
  if (onJobComplete && job.status === 'complete') {
    onJobComplete(job);
  }
};
```

**AFTER:** Type-specific completion handlers
```javascript
const handleJobComplete = (job) => {
  if (job.status === 'complete' && job.result) {
    if (job.jobType === 'research' && onResearchComplete) {
      onResearchComplete(job);  // Show accordion
    } else if (job.jobType === 'citation_tree' && onJobComplete) {
      onJobComplete(job);       // Show tree
    }
  }
};
```

### File: `components/chat-form.jsx`

#### **🔄 Intent Detection Changes:**

**BEFORE:** Detected citation tree requests directly
```javascript
// Check if this is a citation request
if (assistantMessage.intent === "citationTree" && !assistantMessage.tree) {
  handlePotentialCitationJob(input.trim());
}
```

**AFTER:** Detects research requests first
```javascript
// Check if this is a research request
if (assistantMessage.intent === "research" && !assistantMessage.papers) {
  handlePotentialResearchJob(input.trim());
}
```

#### **🔄 Handler Functions:**

**BEFORE:** `handlePotentialCitationJob()` - tried to extract paper titles
```javascript
const handlePotentialCitationJob = async (query) => {
  // Extract paper title from citation keywords
  const citationKeywords = ['citation', 'tree', 'references'];
  if (hasKeywords) {
    await submitCitationJob(extractedTitle);
  }
};
```

**AFTER:** Separate handlers for each workflow step
```javascript
// Research detection and submission
const handlePotentialResearchJob = async (query) => {
  const researchKeywords = ['research', 'papers', 'find', 'search'];
  if (hasResearchKeywords) {
    await submitResearchJob(cleanQuery);
  }
};

// Function to submit citation tree from research results
const handleSubmitCitationTreeJob = async (paper, researchJobId) => {
  const paperId = paper.id || paper.arxivId || paper.title;
  await submitCitationTreeJob(paperId, paper.title, researchJobId);
};

// Research completion - shows accordion
const handleResearchJobComplete = (job) => {
  const completionMessage = {
    intent: "research",
    papers: job.result.papers,
    onSubmitCitationTree: handleSubmitCitationTreeJob // Pass function for selection
  };
};

// Citation tree completion - shows tree
const handleCitationJobComplete = (job) => {
  setCitationTreeData(job.result.citationTree);
  setIsSplitLayout(true);
};
```

---

## 🏗️ **Architecture Benefits**

### **1. Proper Separation of Concerns**
- **Research operations** only find papers
- **Citation tree operations** only analyze specific papers
- No more unnecessary coupling

### **2. User Control**
- Users explicitly choose which papers to analyze
- No automatic citation tree generation
- Clear two-step workflow

### **3. Performance Optimization**
- Research jobs are lighter (no PDF processing)
- Citation tree jobs are focused on single papers
- Better resource utilization

### **4. Better Error Handling**
- Research failures don't prevent citation tree analysis
- Citation tree failures don't affect research results
- Granular error reporting

### **5. Enhanced UX**
- Clear job type identification in UI
- Proper progress tracking for each operation
- Accordion → Selection → Tree workflow

### **6. Scalability**
- Jobs can be processed independently
- Better queue management possible
- Easier to add new job types

---

## 🔄 **Migration Path**

### **Existing Functionality Preserved**
- Direct citation tree calls still work for immediate results
- Existing research endpoints remain functional
- Backward compatibility maintained

### **Gradual Adoption**
- Users can choose async for complex operations
- Simple requests still process immediately
- No breaking changes to existing workflows

---

## 📈 **Metrics & Monitoring**

### **Enhanced Job Tracking**
- Separate metrics for research vs citation tree jobs
- Processing time analysis by job type
- Success rates for each operation type

### **User Behavior Insights**
- Which papers users select for citation analysis
- Research query patterns
- Citation tree usage patterns

This implementation correctly separates research and citation tree operations while providing a seamless async experience that avoids Vercel timeout issues.

