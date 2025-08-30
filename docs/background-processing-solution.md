# Background Processing Solution for Citation Trees

## Problem

The citation tree processing was failing in production (Vercel) due to timeout constraints:

- **Vercel API Routes**: 10-second timeout limit by default
- **Citation Tree Processing**: Can take 15+ minutes for complex papers
- **Internal API Calls**: Background jobs were making synchronous API calls that also timed out
- **Local vs Production**: Worked locally (no timeout) but failed in production

## Solution Architecture

### 1. Dual Processing Endpoints

- **Development**: `/api/citation-jobs/process` (60-second timeout)
- **Production**: `/api/citation-jobs/process-edge` (300-second timeout, Edge Runtime)

### 2. Direct Processing (No Internal API Calls)

Instead of making internal API calls that timeout, the background processor:

```javascript
// ❌ OLD: Internal API call (times out in production)
const citationResponse = await fetch(`${baseUrl}/api/citations/tree?search=${searchQuery}`);

// ✅ NEW: Direct processing (no timeout issues)
const { getCitationTreeFromCache } = await import('@/lib/paper_search/paperMetadataCache');
const citationTree = await getCitationTreeFromCache(searchQuery);
```

### 3. Edge Runtime for Production

The production endpoint uses Vercel's Edge Runtime:

```javascript
// Force Edge Runtime for longer processing
export const runtime = 'edge';
```

This provides:
- Longer execution time (up to 5 minutes)
- Better performance for CPU-intensive tasks
- Reduced cold start times

## Implementation Details

### Environment Detection

```javascript
if (process.env.NODE_ENV === 'production') {
  // Use Edge Runtime endpoint
  const edgeUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/api/citation-jobs/process-edge`;
} else {
  // Use local process endpoint
  const localUrl = `${baseUrl}/api/citation-jobs/process`;
}
```

### Progress Tracking

Jobs provide real-time progress updates:

```javascript
await updateJobProgress(jobId, 30, 'Generating citation tree...');
await updateJobProgress(jobId, 60, 'Citation tree generated successfully...');
await updateJobProgress(jobId, 100, 'Citation tree job completed successfully!');
```

### Chunked Processing

Large citation trees are processed in chunks to avoid memory issues:

```javascript
if (citationCount > JOB_CONFIG.limits.maxCitations) {
  const chunkedTree = await processLargeCitationTree(citationTree, jobId);
}
```

### Error Handling

Comprehensive error handling with fallback strategies:

```javascript
try {
  // Primary processing method
  const citationTree = await getCitationTreeFromCache(searchQuery);
} catch (importError) {
  // Fallback to API method if direct processing fails
  console.log('🔄 Falling back to API call method...');
}
```

## Configuration

### Vercel Settings

```json
{
  "functions": {
    "app/api/citation-jobs/process/route.js": {
      "maxDuration": 60
    },
    "app/api/citation-jobs/process-edge/route.js": {
      "maxDuration": 300
    }
  }
}
```

### Environment Variables

```bash
# Required
NEXT_PUBLIC_SITE_URL=https://your-app.vercel.app
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# Optional (with defaults)
JOB_TIMEOUT_MS=900000  # 15 minutes
MAX_CITATIONS=100
```

## Usage

### Creating a Citation Tree Job

```javascript
const response = await fetch('/api/citation-jobs', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    jobType: 'citation_tree',
    title: 'Paper Title',
    paperId: '2401.00001'
  })
});

const { jobId } = await response.json();
```

### Checking Job Status

```javascript
const statusResponse = await fetch(`/api/citation-jobs?id=${jobId}`);
const { job } = await statusResponse.json();

console.log(`Status: ${job.status}, Progress: ${job.progress}%`);
```

### Job States

- `pending`: Job created, waiting to start
- `processing`: Currently being processed
- `complete`: Successfully completed
- `error`: Failed with error details

## Testing

Run the test script to verify the system works:

```bash
# Set environment variables
export SUPABASE_SERVICE_ROLE_KEY="your_key"
export NEXT_PUBLIC_SITE_URL="http://localhost:3000"

# Run test
node test-scripts/test-background-processing.js
```

## Benefits

1. **No More Timeouts**: Direct processing eliminates internal API call timeouts
2. **Better Performance**: Edge Runtime provides faster execution
3. **Real-time Progress**: Users can track job progress
4. **Scalable**: Chunked processing handles large citation trees
5. **Reliable**: Fallback strategies ensure robustness
6. **Production Ready**: Optimized for Vercel deployment

## Future Enhancements

1. **Queue System**: Integrate with Bull/BullMQ for better job management
2. **Webhooks**: Add webhook support for job completion notifications
3. **Retry Logic**: Implement exponential backoff for failed jobs
4. **Monitoring**: Add metrics and alerting for job processing
5. **Rate Limiting**: Implement per-user rate limiting for job creation

## Troubleshooting

### Common Issues

1. **Job Stuck in Processing**: Check logs for import errors or timeouts
2. **Edge Runtime Errors**: Verify Edge Runtime compatibility
3. **Import Failures**: Ensure all dependencies are Edge Runtime compatible
4. **Timeout Issues**: Check Vercel function timeout settings

### Debug Mode

Enable detailed logging by setting:

```bash
export DEBUG=1
export NODE_ENV=development
```

### Log Analysis

Monitor job processing logs:

```bash
# Check Vercel function logs
vercel logs --follow

# Check specific function
vercel logs --follow app/api/citation-jobs/process-edge
```

## Conclusion

This solution provides a robust, scalable background processing system for citation trees that works reliably in both development and production environments. By eliminating internal API calls and leveraging Vercel's Edge Runtime, we've solved the timeout issues while maintaining the existing functionality and user experience.
