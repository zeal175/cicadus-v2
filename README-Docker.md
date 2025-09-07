# Docker Setup for Cicadus v2

This document provides instructions for running the Cicadus v2 application using Docker.

## Prerequisites

- Docker and Docker Compose installed on your system
- Environment variables configured (see Environment Setup section)

## Quick Start

### Production Build
```bash
# Build and run the production application
docker-compose up cicadus-app

# Or build and run in detached mode
docker-compose up -d cicadus-app
```

### Development with Hot Reload
```bash
# Run development version with hot reload
docker-compose --profile dev up cicadus-dev
```

### Citation Tree Service Only
```bash
# Run only the citation tree service
docker-compose --profile citation-service up citation-tree-service
```

## Environment Setup

Create a `.env.local` file in the root directory with the following variables:

```env
# Required environment variables
GEMINI_API_KEY=your_gemini_api_key_here
SUPABASE_URL=your_supabase_url_here
SUPABASE_ANON_KEY=your_supabase_anon_key_here
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key_here

# Optional
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NODE_ENV=production
```

## Available Services

### 1. Main Application (cicadus-app)
- **Port**: 3000
- **Purpose**: Production-ready Next.js application
- **Features**: Optimized build, health checks, non-root user

### 2. Development Application (cicadus-dev)
- **Port**: 3001
- **Purpose**: Development with hot reload
- **Features**: Volume mounting for live code changes

### 3. Citation Tree Service (citation-tree-service)
- **Port**: 8080
- **Purpose**: Standalone citation processing service
- **Features**: Optimized for Cloud Run deployment

## Docker Commands

### Building Images
```bash
# Build main application
docker build -t cicadus-app .

# Build development version
docker build -f Dockerfile.dev -t cicadus-dev .

# Build citation service
docker build -f Dockerfile.citation-service -t citation-service .
```

### Running Containers
```bash
# Run main application
docker run -p 3000:3000 --env-file .env.local cicadus-app

# Run development version
docker run -p 3001:3000 -v $(pwd):/app -v /app/node_modules cicadus-dev

# Run citation service
docker run -p 8080:8080 --env-file .env.local citation-service
```

### Docker Compose Commands
```bash
# Start all services
docker-compose up

# Start specific service
docker-compose up cicadus-app

# Start with profiles
docker-compose --profile dev up
docker-compose --profile citation-service up

# Stop all services
docker-compose down

# Rebuild and start
docker-compose up --build

# View logs
docker-compose logs -f cicadus-app
```

## Health Checks

All services include health checks:

- **Main App**: `http://localhost:3000/api/health`
- **Citation Service**: `http://localhost:8080/health`

## Troubleshooting

### Common Issues

1. **Port Already in Use**
   ```bash
   # Check what's using the port
   lsof -i :3000
   
   # Kill the process or use different port
   docker-compose up -p 3001:3000 cicadus-app
   ```

2. **Permission Issues**
   ```bash
   # Fix file permissions
   sudo chown -R $USER:$USER .
   ```

3. **Environment Variables Not Loading**
   ```bash
   # Check if .env.local exists and has correct format
   cat .env.local
   
   # Restart with environment file
   docker-compose down
   docker-compose up --build
   ```

4. **Build Failures**
   ```bash
   # Clean Docker cache
   docker system prune -a
   
   # Rebuild without cache
   docker-compose build --no-cache
   ```

### Logs and Debugging

```bash
# View container logs
docker-compose logs -f cicadus-app

# Execute commands in running container
docker-compose exec cicadus-app sh

# Check container status
docker-compose ps

# View resource usage
docker stats
```

## Production Deployment

### Using Docker Compose
```bash
# Production deployment
docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

### Using Docker Swarm
```bash
# Initialize swarm
docker swarm init

# Deploy stack
docker stack deploy -c docker-compose.yml cicadus
```

### Using Kubernetes
```bash
# Generate Kubernetes manifests
kompose convert

# Apply to cluster
kubectl apply -f .
```

## Performance Optimization

### Multi-stage Build Benefits
- Smaller production images
- Faster builds with layer caching
- Security with non-root users
- Optimized dependencies

### Resource Limits
```yaml
# Add to docker-compose.yml
services:
  cicadus-app:
    deploy:
      resources:
        limits:
          memory: 2G
          cpus: '1.0'
        reservations:
          memory: 1G
          cpus: '0.5'
```

## Security Considerations

- All containers run as non-root users
- Minimal Alpine Linux base images
- No unnecessary packages in production
- Environment variables for sensitive data
- Health checks for monitoring

## Monitoring

### Health Checks
```bash
# Check service health
curl http://localhost:3000/api/health
curl http://localhost:8080/health
```

### Metrics
```bash
# Container stats
docker stats

# Resource usage
docker-compose top
```

## Backup and Recovery

### Volume Backups
```bash
# Backup volumes
docker run --rm -v cicadus_data:/data -v $(pwd):/backup alpine tar czf /backup/data-backup.tar.gz -C /data .

# Restore volumes
docker run --rm -v cicadus_data:/data -v $(pwd):/backup alpine tar xzf /backup/data-backup.tar.gz -C /data
```

## Support

For issues related to Docker setup:
1. Check the logs: `docker-compose logs -f`
2. Verify environment variables
3. Ensure all required services are running
4. Check port availability
5. Review the troubleshooting section above
