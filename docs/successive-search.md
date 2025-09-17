# Successive Search Implementation

## Overview

The Successive Search system provides intelligent, iterative research capabilities that maximize the potential of Semantic Scholar and Crossref APIs. It automatically refines search queries based on findings and provides comprehensive coverage of academic literature.

## Architecture

### Core Components

1. **Enhanced Search Sources**
   - `semanticScholar.js` - Advanced Semantic Scholar integration
   - `crossref.js` - Enhanced Crossref search capabilities
   - `arxiv.js` - ArXiv search (legacy support)

2. **Successive Search Engine**
   - `successiveSearch.js` - Main orchestrator for iterative searches
   - `aggregator.js` - Result combination and ranking

3. **Performance & Reliability**
   - `cache.js` - In-memory caching for API responses
   - `errorHandler.js` - Comprehensive error handling and retry logic

4. **UI Integration**
   - `MessageItem.jsx` - Enhanced display of search results
   - Progressive result display with search evolution

## Features

### Successive Search Flow

The system performs 3 iterations of increasingly focused searches:

```
Iteration 1: Broad Exploration
├── Sources: Semantic Scholar + Crossref
├── Strategy: Relevance-based
├── Focus: General topic coverage
└── Results: 15 papers

Iteration 2: Focused Search
├── Sources: Semantic Scholar + Crossref  
├── Strategy: Citation count-based
├── Focus: High-impact papers
└── Results: 12 papers

Iteration 3: Complementary Search
├── Sources: Semantic Scholar + Crossref
├── Strategy: Recent publications
├── Focus: Related but distinct areas
└── Results: 10 papers

Final: 37 papers with comprehensive synthesis
```

### Query Refinement

- **Term Extraction**: Identifies key terms from previous results
- **Query Evolution**: Builds focused queries based on findings
- **Complementary Search**: Finds related but distinct research areas

### Progressive Summarization

- **Iteration Summaries**: 2-3 sentence summaries after each search
- **Final Synthesis**: Comprehensive analysis across all findings
- **Structured Output**: Prelude, key findings, and conclusion

## API Reference

### Basic Usage

```javascript
import { successiveSearch } from './lib/paper_search/successiveSearch.js';
import { getAdvancedPaperResults } from './lib/paper_search/aggregator.js';

// Successive search for complex queries
const results = await successiveSearch('machine learning in healthcare', {
  maxResults: 25
});

// Advanced single search for simple queries
const results = await getAdvancedPaperResults('machine learning', {
  sources: ['semanticScholar', 'crossref'],
  maxResults: 20,
  sortBy: 'relevance'
});
```

### Advanced Configuration

```javascript
// Semantic Scholar with advanced options
const results = await searchSemanticScholarAdvanced('deep learning', {
  maxResults: 20,
  sortBy: 'citationCount',
  yearRange: { start: 2020, end: 2024 },
  minCitationCount: 10,
  isOpenAccess: true
});

// Crossref with filtering
const results = await searchCrossrefAdvanced('artificial intelligence', {
  maxResults: 15,
  sortBy: 'published',
  yearRange: { start: 2020, end: 2024 },
  contentType: 'journal-article',
  hasAbstract: true
});
```

## Configuration

### Environment Variables

```bash
# Required
GEMINI_API_KEY=your_gemini_api_key

# Optional
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

### Search Options

```javascript
const searchOptions = {
  maxResults: 20,           // Maximum papers per source
  sortBy: 'relevance',      // relevance, citationCount, year
  yearRange: {              // Filter by publication year
    start: 2020,
    end: 2024
  },
  minCitationCount: 5,      // Minimum citation count
  isOpenAccess: true,       // Open access papers only
  contentType: 'journal-article', // Crossref content type
  hasAbstract: true         // Papers with abstracts only
};
```

## Error Handling

The system includes comprehensive error handling:

### Error Types

- **APIError**: API-specific errors (400, 500, etc.)
- **RateLimitError**: Rate limit exceeded
- **NetworkError**: Connection issues
- **SearchError**: General search errors

### Retry Logic

- **Exponential Backoff**: Automatic retry with increasing delays
- **Rate Limit Handling**: Respects API rate limits
- **Fallback Strategies**: Multiple search approaches

### Example Error Handling

```javascript
try {
  const results = await successiveSearch(query);
} catch (error) {
  if (error instanceof RateLimitError) {
    console.log(`Rate limited. Retry after ${error.details.retryAfter}s`);
  } else if (error instanceof APIError) {
    console.log(`API error: ${error.message}`);
  } else {
    console.log(`Search error: ${error.message}`);
  }
}
```

## Performance Optimization

### Caching

- **In-Memory Cache**: 5-minute TTL for API responses
- **Cache Key**: Based on query and options
- **Automatic Cleanup**: LRU eviction when cache is full

### Rate Limiting

- **Semantic Scholar**: 30 requests/minute
- **Crossref**: 50 requests/minute
- **Automatic Queuing**: Respects API limits

### Parallel Processing

- **Concurrent Searches**: Multiple sources searched simultaneously
- **Async Operations**: Non-blocking API calls
- **Efficient Deduplication**: Smart result combination

## UI Integration

### Enhanced Display

The UI shows rich metadata and search evolution:

```jsx
// Search type indicator
{data.searchMetadata?.searchType && (
  <div className="search-type-indicator">
    {data.searchMetadata.searchType === 'successive' ? 'Successive Search' : 'Advanced Search'}
  </div>
)}

// Search evolution timeline
{data.searchMetadata?.searchHistory && (
  <div className="search-evolution">
    {data.searchMetadata.searchHistory.map(iteration => (
      <div key={iteration.iteration}>
        Iteration {iteration.iteration}: {iteration.papersFound} papers
      </div>
    ))}
  </div>
)}
```

### Paper Cards

Enhanced paper display with metadata:

- **Source Indicators**: Shows which API found the paper
- **Citation Counts**: Displays citation information
- **Search Strategy**: Shows how the paper was found
- **Relevance Scores**: Internal ranking information

## Monitoring and Debugging

### Logging

The system provides detailed logging:

```javascript
// Search progress
console.log('🔍 Successive Search Iteration 1/3');
console.log('✅ Found 15 papers in iteration 1');

// API calls
console.log('🔍 Semantic Scholar Advanced Search: "machine learning"');
console.log('✅ Semantic Scholar found 8 papers');

// Caching
console.log('📦 Cache hit for semanticScholar: "machine learning"');
console.log('🔍 Cache miss for semanticScholar: "deep learning"');
```

### Error Tracking

All errors are logged with context:

```javascript
// Error details
{
  timestamp: '2024-01-15T10:30:00Z',
  error: {
    name: 'APIError',
    message: 'Semantic Scholar API error: 429 Too Many Requests',
    type: 'API_ERROR',
    details: { statusCode: 429, apiName: 'Semantic Scholar' }
  },
  context: { query: 'machine learning', options: {...} }
}
```

## Best Practices

### Query Optimization

1. **Use Specific Terms**: More specific queries yield better results
2. **Include Context**: Add domain-specific terms for better targeting
3. **Avoid Overly Broad Queries**: Too general queries may return irrelevant results

### Performance Tips

1. **Enable Caching**: Reduces API calls for repeated queries
2. **Use Appropriate Limits**: Don't request more papers than needed
3. **Monitor Rate Limits**: Respect API limits to avoid blocking

### Error Handling

1. **Implement Fallbacks**: Always have backup search strategies
2. **Handle Rate Limits**: Implement proper retry logic
3. **Log Errors**: Monitor and debug issues effectively

## Troubleshooting

### Common Issues

1. **API Rate Limits**
   - Solution: Implement proper rate limiting and retry logic
   - Check: Rate limit headers in API responses

2. **Empty Results**
   - Solution: Try broader or more specific queries
   - Check: API response status and error messages

3. **Slow Performance**
   - Solution: Enable caching and optimize query parameters
   - Check: Network latency and API response times

### Debug Mode

Enable detailed logging:

```javascript
// Set debug mode
process.env.DEBUG_SEARCH = 'true';

// Check cache status
console.log('Cache size:', searchCache.size());

// Monitor API calls
console.log('API calls made:', apiCallCount);
```

## Future Enhancements

### Planned Features

1. **Additional Sources**: PubMed, IEEE Xplore, ACM Digital Library
2. **Machine Learning**: Query optimization based on user feedback
3. **Real-time Updates**: Live search progress updates
4. **Advanced Filtering**: More sophisticated result filtering

### Extensibility

The system is designed for easy extension:

```javascript
// Add new search source
export async function searchNewSource(query, options) {
  // Implementation
}

// Register with aggregator
const sources = ['semanticScholar', 'crossref', 'newSource'];
```

## Support

For issues or questions:

1. Check the error logs for detailed error information
2. Verify API keys and environment variables
3. Test with simple queries first
4. Check network connectivity and API status

The successive search system provides a robust, intelligent approach to academic research that significantly improves upon traditional single-search methods.
