# Complete PDF View Mode Flow: Backend to Frontend

## Overview

This document explains the complete flow of PDF view mode from backend processing to frontend display, including all the steps, components, and data flow involved.

## Complete Flow Diagram

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   PDF Upload    │───▶│  Citation Job    │───▶│  Background     │
│   (Frontend)    │    │  Creation        │    │  Processing     │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                │                        │
                                ▼                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │  Database        │    │  PDF Storage    │
                       │  Job Record      │    │  Upload         │
                       └──────────────────┘    └─────────────────┘
                                │                        │
                                ▼                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │  pdf_storage_url │    │  Storage URL    │
                       │  Field Update    │    │  Generation     │
                       └──────────────────┘    └─────────────────┘
                                │                        │
                                ▼                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │  Frontend        │    │  PDF Viewer     │
                       │  Status Check    │    │  Toggle         │
                       └──────────────────┘    └─────────────────┘
                                │                        │
                                ▼                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │  PDF Storage URL │    │  iframe         │
                       │  Retrieval       │    │  Display        │
                       └──────────────────┘    └─────────────────┘
```

## Step-by-Step Flow

### Phase 1: PDF Upload and Job Creation

#### Step 1: PDF Upload (Frontend)
**Location**: `components/PDFUpload.jsx` or similar upload component

```javascript
// User selects PDF file
const file = event.target.files[0];

// Convert to base64 for transmission
const reader = new FileReader();
reader.onload = (e) => {
  const base64Content = e.target.result.split(',')[1];
  // Send to backend
};
reader.readAsDataURL(file);
```

#### Step 2: Citation Job Creation
**Location**: `app/api/citation-jobs/route.js` (POST endpoint)

```javascript
// Validate PDF upload job
if (jobType === 'pdfUpload' || (jobType === 'citation_tree' && paperId === 'pdf_upload')) {
  if (!pdfContent) {
    return NextResponse.json({ error: "pdfContent is required for PDF upload jobs" }, { status: 400 });
  }
}

// Create job record in database
const jobData = {
  user_id: user.id,
  job_type: 'pdfUpload', // or 'citation_tree' with paperId: 'pdf_upload'
  title: title,
  paper_id: 'pdf_upload',
  status: 'pending',
  // pdfContent is passed in memory, not stored in database
};

const { data: job } = await supabase
  .from('citation_jobs')
  .insert(jobData)
  .select()
  .single();
```

#### Step 3: Background Processing Trigger
**Location**: `app/api/citation-jobs/route.js` (triggerBackgroundProcessing function)

```javascript
// Trigger PDF processing
if (jobType === 'pdfUpload') {
  setImmediate(() => {
    import('./process/route.js').then(({ processCitationTreeJobInBackground }) => {
      const pdfData = {
        content: pdfContent,
        filename: filename || 'uploaded.pdf'
      };
      
      processCitationTreeJobInBackground(jobId, title, 'pdf_upload', pdfData);
    });
  });
}
```

### Phase 2: PDF Processing and Storage

#### Step 4: PDF Processing
**Location**: `app/api/citation-jobs/process/route.js` (processCitationTreeJobInBackground function)

```javascript
// Check if this is a PDF upload
if (paperId === 'pdf_upload' && pdfData) {
  console.log(`📄 [JOB ${jobId}] Processing PDF upload: ${title}`);
  pdfContent = pdfData.content;
  
  // Store PDF in Supabase storage bucket
  const pdfBuffer = Buffer.from(pdfData.content, 'base64');
  const { url, path } = await uploadPDFToStorage(pdfBuffer, pdfData.filename, userId);
  pdfStorageUrl = url;
}
```

#### Step 5: PDF Storage Upload
**Location**: `lib/storage.js` (uploadPDFToStorage function)

```javascript
export async function uploadPDFToStorage(pdfBuffer, filename, userId) {
  // Generate unique filename
  const timestamp = Date.now();
  const sanitizedFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
  const storagePath = `pdfs/${userId}/${timestamp}_${sanitizedFilename}`;
  
  // Upload to Supabase storage
  const { data, error } = await supabaseAdmin.storage
    .from('pdf-storage')
    .upload(storagePath, pdfBuffer, {
      contentType: 'application/pdf',
      upsert: false
    });
  
  // Get public URL
  const { data: urlData } = supabaseAdmin.storage
    .from('pdf-storage')
    .getPublicUrl(data.path);
  
  return {
    url: urlData.publicUrl,
    path: data.path
  };
}
```

#### Step 6: Database Update
**Location**: `app/api/citation-jobs/process/route.js`

```javascript
// Update the job record with the PDF storage URL
const { error: updateError } = await supabaseAdmin
  .from('citation_jobs')
  .update({ pdf_storage_url: url })
  .eq('id', jobId);

if (updateError) {
  console.warn(`⚠️ [JOB ${jobId}] Failed to update job with PDF storage URL:`, updateError);
} else {
  console.log(`✅ [JOB ${jobId}] Updated job record with PDF storage URL`);
}
```

### Phase 3: Frontend PDF Viewer Initialization

#### Step 7: Citation Graph View Load
**Location**: `components/citationGraph/citationGraphView.jsx`

```javascript
export default function CitationGraphView({ citationId, citationData, ... }) {
  const [showPDFViewer, setShowPDFViewer] = useState(false);
  const [pdfStorageUrl, setPdfStorageUrl] = useState(null);
  
  // Load PDF storage URL from database field pdf_storage_url using jobId
  useEffect(() => {
    const loadPDFStorageUrl = async () => {
      const jobId = data?.jobId || citationId;
      if (!jobId) return;
      
      // Get PDF storage URL from the citation job database field
      const response = await fetch(`/api/citation-jobs/status/${jobId}`);
      // ... (detailed in next step)
    };
    
    loadPDFStorageUrl();
  }, [data?.jobId, citationId]);
}
```

#### Step 8: PDF Storage URL Retrieval
**Location**: `app/api/citation-jobs/status/[jobId]/route.js`

```javascript
// Get job status and relevant data
const { data: job, error } = await supabase
  .from('citation_jobs')
  .select('id, job_type, title, paper_id, research_job_id, status, error_message, created_at, updated_at, result_json, progress, progress_message, pdf_storage_url')
  .eq('id', jobId)
  .eq('user_id', user.id)
  .single();

// Structure response
const response = {
  jobId: job.id,
  jobType: job.job_type,
  title: job.title,
  paperId: job.paper_id,
  researchJobId: job.research_job_id,
  status: job.status,
  createdAt: job.created_at,
  updatedAt: job.updated_at,
  progress: job.progress !== null && job.progress !== undefined ? job.progress : 0,
  progressMessage: job.progress_message || 'Starting...',
  pdfStorageUrl: job.pdf_storage_url  // ← This is the key field
};
```

#### Step 9: PDF Storage URL Validation
**Location**: `components/citationGraph/citationGraphView.jsx`

```javascript
if (response.ok) {
  const result = await response.json();
  
  // Check if pdf_storage_url field exists and is not null
  if (result.pdfStorageUrl && result.pdfStorageUrl !== null && result.pdfStorageUrl !== '') {
    setPdfStorageUrl(result.pdfStorageUrl);
    console.log('📄 [PDF VIEWER] Loaded PDF storage URL from database:', result.pdfStorageUrl);
    console.log('✅ [PDF VIEWER] PDF viewer toggle should now be visible!');
  } else {
    console.log('⚠️ [PDF VIEWER] pdf_storage_url is NULL or empty in database');
    setPdfStorageUrl(null);
  }
}
```

### Phase 4: PDF Viewer Toggle and Display

#### Step 10: PDF Viewer Toggle Button
**Location**: `components/citationGraph/citationGraphView.jsx`

```javascript
// PDF Viewer Toggle Button - only shows if pdfStorageUrl exists
{pdfStorageUrl && (
  <div className="bg-[#2a2a2a] rounded-lg flex items-center shadow-lg">
    <button 
      onClick={handlePDFViewerToggle}
      className={`p-2 text-white hover:bg-[#404040] rounded-lg transition-colors relative ${
        showPDFViewer ? 'bg-[#7AB627] hover:bg-[#6BA622]' : ''
      }`}
      title="Toggle PDF Viewer"
    >
      <BookOpen className="h-5 w-5" />
      {/* Green dot indicator */}
      <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full border-2 border-[#2a2a2a]"></div>
    </button>
  </div>
)}
```

#### Step 11: PDF Viewer Toggle Handler
**Location**: `components/citationGraph/citationGraphView.jsx`

```javascript
// Handle PDF viewer toggle
const handlePDFViewerToggle = useCallback(() => {
  setShowPDFViewer(prev => !prev);
}, []);
```

#### Step 12: PDF Viewer Display
**Location**: `components/citationGraph/citationGraphView.jsx`

```javascript
<div className="relative flex-1 z-10 w-full h-full">
  {showPDFViewer && pdfStorageUrl ? (
    // PDF Viewer Mode
    <div className="w-full h-full bg-white">
      <iframe
        src={pdfStorageUrl}
        className="w-full h-full border-0"
        title="PDF Viewer"
        style={{ minHeight: '100%' }}
      />
    </div>
  ) : (
    // Citation Graph Mode (default)
    <CitationForceGraph
      key={`graph-view-${refreshKey}`}
      data={data}
      width={graphWidth}
      height={graphHeight}
      onNodeClick={handleNodeClick}
      zoomLevel={zoomLevel}
      selectedNodeId={selectedPaper?.id}
    />
  )}
</div>
```

## Key Components and Their Roles

### Backend Components

1. **Citation Jobs API** (`app/api/citation-jobs/route.js`)
   - Creates job records for PDF uploads
   - Triggers background processing
   - Handles job type validation

2. **Citation Jobs Process** (`app/api/citation-jobs/process/route.js`)
   - Processes PDF uploads in background
   - Uploads PDFs to storage
   - Updates database with storage URL

3. **Citation Jobs Status** (`app/api/citation-jobs/status/[jobId]/route.js`)
   - Retrieves job status and PDF storage URL
   - Provides data to frontend

4. **Storage Module** (`lib/storage.js`)
   - Handles PDF upload to Supabase storage
   - Generates public URLs
   - Manages file organization

### Frontend Components

1. **Citation Graph View** (`components/citationGraph/citationGraphView.jsx`)
   - Main component that manages PDF viewer state
   - Loads PDF storage URL from backend
   - Renders PDF viewer toggle and iframe

2. **PDF Upload Component** (`components/PDFUpload.jsx`)
   - Handles file selection and upload
   - Converts files to base64
   - Triggers job creation

## State Management

### Frontend State Variables

```javascript
const [showPDFViewer, setShowPDFViewer] = useState(false);  // Controls PDF viewer visibility
const [pdfStorageUrl, setPdfStorageUrl] = useState(null);   // Stores the PDF URL
```

### Database Fields

```sql
-- citation_jobs table
pdf_storage_url TEXT  -- Stores the public URL to the uploaded PDF
```

## Conditional Rendering Logic

### PDF Viewer Toggle Visibility
```javascript
// Toggle button only shows if PDF storage URL exists
{pdfStorageUrl && (
  <button onClick={handlePDFViewerToggle}>
    <BookOpen className="h-5 w-5" />
  </button>
)}
```

### PDF Viewer Display
```javascript
// PDF viewer only shows if both conditions are met
{showPDFViewer && pdfStorageUrl ? (
  <iframe src={pdfStorageUrl} />
) : (
  <CitationForceGraph />
)}
```

## Error Handling and Debugging

### Backend Error Handling
- PDF upload failures are logged but don't stop processing
- Database update failures are logged with detailed error information
- Storage upload errors are caught and reported

### Frontend Error Handling
- Failed API requests are logged to console
- Missing PDF storage URLs trigger debug logging
- Automatic flow checks are triggered on failures

### Debug Features
- Comprehensive logging at each step
- Debug API endpoints for flow analysis
- Test functions for manual PDF URL setting
- Development-only debug information display

## Security Considerations

### Authentication
- All API endpoints require user authentication
- RLS policies ensure users can only access their own jobs
- PDF storage URLs are user-specific

### File Security
- PDF files are stored in user-specific directories
- File names are sanitized to prevent path traversal
- File type validation ensures only PDFs are uploaded

## Performance Optimizations

### Lazy Loading
- PDF processing happens in background
- PDF viewer is only loaded when needed
- iframe loading is deferred until toggle is activated

### Caching
- PDF storage URLs are cached in component state
- Job status is cached to avoid repeated API calls
- Storage URLs are permanent and don't expire

## Integration Points

### With Citation System
- PDF uploads create citation tree jobs
- PDF content is processed for citation extraction
- Results are stored in the same job record

### With Storage System
- Uses Supabase storage for PDF files
- Generates public URLs for direct access
- Organizes files by user and timestamp

### With UI System
- Integrates with existing citation graph view
- Uses consistent styling and theming
- Maintains responsive design principles

## Troubleshooting Guide

### Common Issues

1. **PDF Viewer Toggle Not Visible**
   - Check if `pdfStorageUrl` state is set
   - Verify job has `pdf_storage_url` in database
   - Check browser console for API errors

2. **PDF Not Loading in iframe**
   - Verify PDF storage URL is accessible
   - Check iframe src attribute
   - Ensure PDF file exists in storage

3. **Job Processing Fails**
   - Check background processing logs
   - Verify PDF upload to storage succeeded
   - Check database update errors

### Debug Tools

1. **Flow Check API** (`/api/debug/pdf-storage-flow`)
   - Comprehensive analysis of entire flow
   - Step-by-step validation
   - Detailed error reporting

2. **Test Functions**
   - `setTestPDFUrl()` - Sets test PDF URL
   - `checkPDFStorageUrl()` - Manual URL check
   - Debug logging throughout the flow

3. **Browser Console**
   - Detailed logging at each step
   - Request/response analysis
   - State change tracking

