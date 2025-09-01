#!/bin/bash

# Deploy Citation Tree Service to Cloud Run
# Project ID: inbound-obelisk-466104-h1
# Optimized for free tier usage

set -e

# Configuration
PROJECT_ID="inbound-obelisk-466104-h1"
SERVICE_NAME="citation-tree-service"
REGION="us-central1"
IMAGE_NAME="gcr.io/$PROJECT_ID/$SERVICE_NAME"

echo "🚀 Deploying Citation Tree Service to Cloud Run (Free Tier Optimized)"
echo "Project ID: $PROJECT_ID"
echo "Service Name: $SERVICE_NAME"
echo "Region: $REGION"
echo "Image: $IMAGE_NAME"
echo ""

# Check if gcloud is installed
if ! command -v gcloud &> /dev/null; then
    echo "❌ Error: gcloud CLI is not installed. Please install it first."
    exit 1
fi

# Check if user is authenticated
if ! gcloud auth list --filter=status:ACTIVE --format="value(account)" | grep -q .; then
    echo "❌ Error: Not authenticated with gcloud. Please run 'gcloud auth login' first."
    exit 1
fi

# Set the project
echo "📋 Setting project to $PROJECT_ID..."
gcloud config set project $PROJECT_ID

# Enable required APIs
echo "🔧 Enabling required APIs..."
gcloud services enable cloudbuild.googleapis.com
gcloud services enable run.googleapis.com
gcloud services enable containerregistry.googleapis.com

# Build and push the Docker image
echo "🏗️ Building and pushing Docker image..."
gcloud builds submit --tag $IMAGE_NAME --timeout=2h

# Deploy to Cloud Run with free-tier optimized settings
echo "🚀 Deploying to Cloud Run (Free Tier Optimized)..."
gcloud run deploy $SERVICE_NAME \
    --image $IMAGE_NAME \
    --platform managed \
    --region $REGION \
    --allow-unauthenticated \
    --memory 2Gi \
    --cpu 1 \
    --timeout 600 \
    --concurrency 5 \
    --max-instances 2 \
    --min-instances 0 \
    --set-env-vars "NODE_ENV=production" \
    --port 8080

# Get the service URL
SERVICE_URL=$(gcloud run services describe $SERVICE_NAME --region=$REGION --format="value(status.url)")

echo ""
echo "✅ Deployment successful!"
echo "Service URL: $SERVICE_URL"
echo ""
echo "💰 Free Tier Optimization:"
echo "  • Memory: 2GB (reduced from 4GB)"
echo "  • CPU: 1 vCPU (reduced from 2 vCPU)"
echo "  • Max Instances: 2 (reduced from 5)"
echo "  • Min Instances: 0 (scales to zero when idle)"
echo "  • Timeout: 10 minutes (reduced from 15 minutes)"
echo "  • Concurrency: 5 requests per instance"
echo ""
echo "🧪 Testing the service..."

# Test the health endpoint
if curl -f "$SERVICE_URL/health" > /dev/null 2>&1; then
    echo "✅ Health check passed"
else
    echo "❌ Health check failed"
fi

echo ""
echo "📚 API Endpoints:"
echo "  Health: $SERVICE_URL/health"
echo "  Citation Tree: $SERVICE_URL/api/citations/tree"
echo "  Batch: $SERVICE_URL/api/citations/tree/batch"
echo ""
echo "🔧 To update environment variables (like GEMINI_API_KEY), run:"
echo "  gcloud run services update $SERVICE_NAME --region=$REGION --set-env-vars GEMINI_API_KEY=your_key_here"
echo ""
echo "📊 To view logs:"
echo "  gcloud logs read --filter resource.type=cloud_run_revision --filter resource.labels.service_name=$SERVICE_NAME --limit=50"
echo ""
echo "💡 Free Tier Tips:"
echo "  • Service scales to 0 when not in use (no charges)"
echo "  • 2 million requests per month included"
echo "  • 360,000 vCPU-seconds per month included"
echo "  • Monitor usage with: gcloud billing budgets list"
