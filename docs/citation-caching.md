# Citation Caching System

This document describes the caching system implemented for the research paper citation API.

## Overview

The caching system is designed to optimize the citation tree creation process by:

1. Storing paper metadata, citation relationships, and full citation trees
2. Using a multi-level cache (memory and database)
3. Implementing cache expiration and invalidation mechanisms
4. Providing force refresh options for users

## Cache Structure

The caching system consists of three main components:

1. **Memory Cache**: Fast in-memory cache for the current session
2. **Database Cache**: Persistent cache stored in Supabase tables
3. **Cache Management**: Utilities for cache invalidation and cleanup

## Cache Tables

The following tables are used for persistent caching:

1. **paper_metadata**: Stores basic paper information
   - `paper_id`: Unique identifier for the paper
   - `metadata`: JSON object containing paper metadata
   - `updated_at`: Timestamp for cache expiration

2. **paper_citations**: Stores citation relationships
   - `paper_id`: Unique identifier for the paper
   - `citations`: JSON array of citation relationships
   - `updated_at`: Timestamp for cache expiration

3. **citation_trees**: Stores complete citation trees
   - `paper_id`: Unique identifier for the paper
   - `tree`: JSON object representing the citation tree
   - `updated_at`: Timestamp for cache expiration

## Cache Expiration

Cache entries expire after the following periods:

- Paper metadata: 7 days
- Citation relationships: 3 days
- Citation trees: 24 hours

## Usage

### API Endpoints

The citation API supports the following parameters:

- `id`: Paper ID (required)
- `refresh`: Set to `true` to bypass cache and force a fresh fetch

Example:
```
GET /api/citations/semantic?id=2402.17193
GET /api/citations/semantic?id=2402.17193&refresh=true
```

### Client-Side Usage

The citation graph component automatically uses cached data when available. Users can force a refresh by clicking the refresh button.

## Maintenance

Two maintenance scripts are provided:

1. **create-cache-tables.js**: Creates the necessary cache tables in Supabase
   ```
   node scripts/create-cache-tables.js
   ```

2. **cleanup-cache.js**: Removes expired cache entries
   ```
   node scripts/cleanup-cache.js
   ```

It's recommended to run the cleanup script periodically (e.g., daily) to prevent the cache from growing too large.

## Performance Considerations

- The memory cache has a maximum size of 500 items per cache type
- Oldest entries are removed first when the cache reaches its maximum size
- Cache entries are normalized to ensure consistent keys
- Paper IDs are normalized to handle different formats (arXiv, DOI, etc.)

## Implementation Details

The caching system is implemented in the following files:

- `lib/paper_search/paperMetadataCache.js`: Core caching functionality
- `lib/paper_search/citationGraph.js`: Citation tree building with cache integration
- `lib/paper_search/semanticCitations.js`: Semantic Scholar API integration with caching
- `app/api/citations/semantic/route.js`: API endpoint with cache support
- `components/citationGraph/citationGraphView.jsx`: Client-side component with cache refresh options