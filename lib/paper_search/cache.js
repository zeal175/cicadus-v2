// Simple in-memory cache for API responses
// In production, this should be replaced with Redis or similar

class SearchCache {
  constructor(maxSize = 100, ttl = 5 * 60 * 1000) { // 5 minutes TTL
    this.cache = new Map();
    this.maxSize = maxSize;
    this.ttl = ttl;
  }

  generateKey(query, options) {
    return `${query}_${JSON.stringify(options)}`;
  }

  get(query, options) {
    const key = this.generateKey(query, options);
    const item = this.cache.get(key);
    
    if (!item) return null;
    
    // Check if expired
    if (Date.now() - item.timestamp > this.ttl) {
      this.cache.delete(key);
      return null;
    }
    
    return item.data;
  }

  set(query, options, data) {
    const key = this.generateKey(query, options);
    
    // Remove oldest items if cache is full
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    
    this.cache.set(key, {
      data,
      timestamp: Date.now()
    });
  }

  clear() {
    this.cache.clear();
  }

  size() {
    return this.cache.size;
  }
}

// Global cache instance
export const searchCache = new SearchCache();

// Cache wrapper for search functions
export function withCache(searchFunction, cacheKey) {
  return async (query, options = {}) => {
    // Check cache first
    const cached = searchCache.get(query, options);
    if (cached) {
      console.log(`📦 Cache hit for ${cacheKey}: "${query}"`);
      return cached;
    }
    
    // Execute search function
    console.log(`🔍 Cache miss for ${cacheKey}: "${query}"`);
    const results = await searchFunction(query, options);
    
    // Cache results
    searchCache.set(query, options, results);
    
    return results;
  };
}

// Rate limiting helper
export class RateLimiter {
  constructor(requestsPerMinute = 60) {
    this.requests = [];
    this.limit = requestsPerMinute;
  }

  async waitIfNeeded() {
    const now = Date.now();
    const oneMinuteAgo = now - 60000;
    
    // Remove old requests
    this.requests = this.requests.filter(time => time > oneMinuteAgo);
    
    // If we're at the limit, wait
    if (this.requests.length >= this.limit) {
      const oldestRequest = Math.min(...this.requests);
      const waitTime = 60000 - (now - oldestRequest) + 1000; // Add 1 second buffer
      
      console.log(`⏳ Rate limit reached, waiting ${Math.ceil(waitTime / 1000)}s`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
    
    // Add current request
    this.requests.push(now);
  }
}

// Rate limiters for different APIs
// Very conservative limits for public APIs to avoid rate limiting
const hasSemanticScholarKey = !!process.env.SEMANTIC_SCHOLAR_API_KEY;
export const semanticScholarRateLimiter = new RateLimiter(hasSemanticScholarKey ? 100 : 5); // 5/min without key (very conservative)
export const crossrefRateLimiter = new RateLimiter(30); // 30 requests per minute (more conservative)
