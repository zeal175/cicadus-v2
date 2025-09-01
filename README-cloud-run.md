# Citation Tree Service - Cloud Run

A standalone service for generating academic citation trees, designed to run on Google Cloud Run.

## 🚀 Quick Deploy

```bash
# Make the script executable (if not already)
chmod +x deploy-to-cloud-run.sh

# Deploy to Cloud Run
./deploy-to-cloud-run.sh
```

## 📋 Prerequisites

1. **Google Cloud CLI** installed and authenticated
2. **Project ID**: `inbound-obelisk-466104-h1`
3. **Required APIs** will be enabled automatically during deployment

## 🏗️ Architecture

The service is a standalone Node.js application that:

- **Processes PDFs** from arXiv papers
- **Extracts citations** using pattern matching and text analysis
- **Generates citation trees** with metadata and relationships
- **Runs independently** from the main Cicadus application

## 📚 API Endpoints

### Health Check
```
GET /health
```
Returns service status and version information.

### Generate Citation Tree
```
POST /api/citations/tree
```
**Request Body:**
```json
{
  "paperInput": "2501.02493",
  "options": {
    "timeout": 300000
  }
}
```

**Response:**
```json
{
  "success": true,
  "tree": {
    "id": "2501.02493",
    "title": "Paper Title",
    "children": [...],
    "metadata": {...}
  },
  "processingTime": 45000,
  "source": "cloud-run-service"
}
```

### Batch Processing
```
POST /api/citations/tree/batch
```
**Request Body:**
```json
{
  "papers": ["2501.02493", "2501.02494"],
  "options": {
    "maxBatchSize": 5
  }
}
```

## 🔧 Configuration

### Environment Variables

- `GEMINI_API_KEY`: Your Gemini AI API key for enhanced processing
- `NODE_ENV`: Set to `production` for Cloud Run
- `PORT`: Port number (default: 8080)

### Cloud Run Settings

- **Memory**: 4GB (configurable)
- **CPU**: 2 vCPU (configurable)
- **Timeout**: 15 minutes (900 seconds)
- **Concurrency**: 10 requests per instance
- **Max Instances**: 5 (auto-scaling)

## 🐳 Docker

### Build Locally
```bash
docker build -t citation-tree-service .
docker run -p 8080:8080 citation-tree-service
```

### Build and Push to GCR
```bash
gcloud builds submit --tag gcr.io/inbound-obelisk-466104-h1/citation-tree-service
```

## 📊 Monitoring

### View Logs
```bash
gcloud logs read --filter resource.type=cloud_run_revision --filter resource.labels.service_name=citation-tree-service --limit=50
```

### Service Status
```bash
gcloud run services describe citation-tree-service --region=us-central1
```

## 🔄 Integration with Main App

To redirect citation tree requests from your main app to this service:

```javascript
// In your main API route
const cloudRunUrl = 'https://citation-tree-service-xxxxx-uc.a.run.app';

const response = await fetch(`${cloudRunUrl}/api/citations/tree`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ paperInput: '2501.02493' })
});
```

## 🚨 Troubleshooting

### Common Issues

1. **PDF Processing Fails**: Check if the paper exists on arXiv
2. **Timeout Errors**: Increase the timeout in Cloud Run settings
3. **Memory Issues**: Increase memory allocation for large PDFs
4. **API Key Missing**: Set the `GEMINI_API_KEY` environment variable

### Debug Mode

The service includes extensive logging. Check Cloud Run logs for detailed processing information.

## 📈 Performance

- **Typical Processing Time**: 30-120 seconds per paper
- **PDF Size Limit**: Up to 50MB
- **Citation Extraction**: Supports 20+ citation formats
- **Auto-scaling**: Handles 1-100+ concurrent requests

## 🔒 Security

- **CORS**: Enabled for cross-origin requests
- **Authentication**: None (public service)
- **Rate Limiting**: Implemented at Cloud Run level
- **Input Validation**: Sanitizes all inputs

## 📝 License

MIT License - See LICENSE file for details.
