# Integration Guide: Connect Main App to Cloud Run Citation Service

This guide shows you how to modify your main Cicadus application to redirect citation tree requests to the Cloud Run service.

## 🔄 Quick Integration

### 1. Update Your Main API Route

Modify `app/api/citations/tree/route.js` to add Cloud Run redirection:

```javascript:app/api/citations/tree/route.js
// ... existing code ...

// Add this function to redirect to Cloud Run
async function redirectToCloudRun(paperInput, options = {}) {
  const cloudRunUrl = process.env.CITATION_TREE_SERVICE_URL || 
                     'https://citation-tree-service-xxxxx-uc.a.run.app';
  
  try {
    console.log(`🔄 Redirecting citation tree request to Cloud Run: ${cloudRunUrl}`);
    
    const response = await fetch(`${cloudRunUrl}/api/citations/tree`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Source': 'main-api',
        'X-Request-ID': options.requestId || Date.now().toString()
      },
      body: JSON.stringify({
        paperInput,
        options: {
          timeout: options.timeout || 300000,
          priority: options.priority || 'normal'
        }
      }),
      signal: AbortSignal.timeout(options.timeout || 300000)
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || `Cloud Run service error: ${response.status}`);
    }

    const result = await response.json();
    console.log(`✅ Cloud Run service returned citation tree with ${result.tree?.children?.length || 0} citations`);
    
    return result.tree;
    
  } catch (error) {
    console.error('❌ Cloud Run service error:', error);
    
    // Fallback to local processing if Cloud Run fails
    console.log('🔄 Falling back to local citation tree generation...');
    return await buildCitationTreeFromContent(paperInput);
  }
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const paperInput = searchParams.get('search') || searchParams.get('id');
    
    if (!paperInput) {
      return Response.json({ error: 'Paper input is required' }, { status: 400 });
    }

    // Check if we should redirect to Cloud Run
    const useCloudRun = process.env.USE_CLOUD_RUN === 'true';
    
    if (useCloudRun) {
      console.log('🚀 Using Cloud Run service for citation tree generation');
      const citationTree = await redirectToCloudRun(paperInput, {
        timeout: 300000, // 5 minutes
        requestId: Date.now().toString()
      });
      
      return Response.json({ 
        success: true,
        tree: citationTree,
        source: 'cloud-run',
        timestamp: new Date().toISOString()
      });
    } else {
      // Use local processing
      console.log('🏠 Using local citation tree generation');
      const citationTree = await buildCitationTreeFromContent(paperInput);
      
      return Response.json({ 
        success: true,
        tree: citationTree,
        source: 'local',
        timestamp: new Date().toISOString()
      });
    }

  } catch (error) {
    console.error('❌ Citation tree generation error:', error);
    
    return Response.json({
      error: error.message,
      type: error.name,
      timestamp: new Date().toISOString()
    }, { status: 500 });
  }
}
```

### 2. Set Environment Variables

Add these to your `.env.local` file:

```bash
# Cloud Run Integration
USE_CLOUD_RUN=true
CITATION_TREE_SERVICE_URL=https://citation-tree-service-xxxxx-uc.a.run.app

# Fallback settings
CITATION_TREE_FALLBACK_TIMEOUT=300000
CITATION_TREE_REQUEST_ID_PREFIX=cicadus-main
```

### 3. Update Citation Jobs API (Optional)

If you want to use Cloud Run for background citation jobs, update `app/api/citation-jobs/process/route.js`:

```javascript:app/api/citation-jobs/process/route.js
// ... existing code ...

// Add Cloud Run integration for citation tree jobs
async function processCitationTreeJobWithCloudRun(jobData) {
  const cloudRunUrl = process.env.CITATION_TREE_SERVICE_URL;
  
  if (!cloudRunUrl) {
    throw new Error('Cloud Run service URL not configured');
  }

  try {
    console.log(`🔄 Processing citation tree job with Cloud Run: ${cloudRunUrl}`);
    
    const response = await fetch(`${cloudRunUrl}/api/citations/tree`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Job-ID': jobData.id,
        'X-User-ID': jobData.user_id
      },
      body: JSON.stringify({
        paperInput: jobData.title,
        options: {
          timeout: 300000,
          priority: 'high'
        }
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || `Cloud Run service error: ${response.status}`);
    }

    const result = await response.json();
    return result.tree;
    
  } catch (error) {
    console.error('❌ Cloud Run processing failed:', error);
    throw error;
  }
}

// Update the main processing logic
if (jobData.job_type === 'citation_tree') {
  try {
    // Try Cloud Run first
    const citationTree = await processCitationTreeJobWithCloudRun(jobData);
    
    // Update job status
    await updateJobStatus(jobData.id, 'complete', { tree: citationTree });
    
  } catch (cloudRunError) {
    console.log('🔄 Cloud Run failed, falling back to local processing...');
    
    // Fallback to local processing
    const citationTree = await buildCitationTreeFromContent(jobData.title);
    await updateJobStatus(jobData.id, 'complete', { tree: citationTree });
  }
}
```

## 🔧 Configuration Options

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `USE_CLOUD_RUN` | Enable/disable Cloud Run redirection | `false` |
| `CITATION_TREE_SERVICE_URL` | Cloud Run service URL | Required if enabled |
| `CITATION_TREE_FALLBACK_TIMEOUT` | Timeout for fallback processing | `300000` (5 min) |
| `CITATION_TREE_REQUEST_ID_PREFIX` | Prefix for request IDs | `cicadus-main` |

### Request Options

When calling the Cloud Run service, you can pass these options:

```javascript
{
  paperInput: "2501.02493",
  options: {
    timeout: 300000,        // 5 minutes
    priority: "high",        // high/normal/low
    requestId: "custom-id"   // Custom request identifier
  }
}
```

## 🚀 Deployment Steps

### 1. Deploy Cloud Run Service

```bash
# Run the deployment script
./deploy-to-cloud-run.sh

# Note the service URL from the output
# Example: https://citation-tree-service-xxxxx-uc.a.run.app
```

### 2. Update Environment Variables

```bash
# In your main app's environment
USE_CLOUD_RUN=true
CITATION_TREE_SERVICE_URL=https://citation-tree-service-xxxxx-uc.a.run.app
```

### 3. Test Integration

```bash
# Test the service locally
node test-service.js --url https://citation-tree-service-xxxxx-uc.a.run.app

# Test from your main app
curl "http://localhost:3000/api/citations/tree?search=2501.02493"
```

## 🔍 Monitoring & Debugging

### Check Cloud Run Logs

```bash
gcloud logs read --filter resource.type=cloud_run_revision --filter resource.labels.service_name=citation-tree-service --limit=50
```

### Monitor Request Flow

The integration includes detailed logging:

```
🔄 Redirecting citation tree request to Cloud Run: https://citation-tree-service-xxxxx-uc.a.run.app
✅ Cloud Run service returned citation tree with 22 citations
🏷️ Source: cloud-run
```

### Fallback Behavior

If Cloud Run fails, the system automatically falls back to local processing:

```
❌ Cloud Run service error: timeout
🔄 Falling back to local citation tree generation...
🏠 Using local citation tree generation
```

## 📊 Performance Benefits

- **Reduced Load**: Main app no longer handles heavy PDF processing
- **Better Scalability**: Cloud Run auto-scales based on demand
- **Improved Reliability**: Fallback to local processing if needed
- **Resource Isolation**: Citation processing doesn't impact main app performance

## 🚨 Troubleshooting

### Common Issues

1. **Service Not Found**: Check the Cloud Run service URL
2. **Timeout Errors**: Increase timeout values or check Cloud Run settings
3. **CORS Issues**: Ensure Cloud Run service has CORS enabled
4. **Authentication**: Verify the service is publicly accessible

### Debug Commands

```bash
# Check service status
gcloud run services describe citation-tree-service --region=us-central1

# View recent logs
gcloud logs read --filter resource.type=cloud_run_revision --limit=10

# Test service directly
curl -X POST https://citation-tree-service-xxxxx-uc.a.run.app/health
```

## 🔄 Rollback Plan

If you need to disable Cloud Run integration:

```bash
# Set environment variable
USE_CLOUD_RUN=false

# Or remove the environment variable entirely
# The app will default to local processing
```

The integration is designed to be non-breaking - if Cloud Run fails, it automatically falls back to your existing local processing logic.
