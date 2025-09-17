// Comprehensive error handling for search operations

export class SearchError extends Error {
  constructor(message, type, details = {}) {
    super(message);
    this.name = 'SearchError';
    this.type = type;
    this.details = details;
  }
}

export class APIError extends SearchError {
  constructor(message, statusCode, apiName) {
    super(message, 'API_ERROR', { statusCode, apiName });
    this.name = 'APIError';
  }
}

export class RateLimitError extends SearchError {
  constructor(message, retryAfter) {
    super(message, 'RATE_LIMIT', { retryAfter });
    this.name = 'RateLimitError';
  }
}

export class NetworkError extends SearchError {
  constructor(message, originalError) {
    super(message, 'NETWORK_ERROR', { originalError: originalError.message });
    this.name = 'NetworkError';
  }
}

// Error handling wrapper for API calls
export function withErrorHandling(apiFunction, apiName) {
  return async (...args) => {
    try {
      return await apiFunction(...args);
    } catch (error) {
      console.error(`❌ ${apiName} error:`, error.message);
      
      // Handle different types of errors
      if (error.response) {
        const { status, statusText } = error.response;
        
        if (status === 429) {
          const retryAfter = error.response.headers['retry-after'] || 60;
          throw new RateLimitError(
            `${apiName} rate limit exceeded. Retry after ${retryAfter} seconds.`,
            retryAfter
          );
        }
        
        if (status >= 500) {
          throw new APIError(
            `${apiName} server error: ${status} ${statusText}`,
            status,
            apiName
          );
        }
        
        if (status === 400) {
          throw new APIError(
            `${apiName} bad request: ${statusText}`,
            status,
            apiName
          );
        }
        
        throw new APIError(
          `${apiName} API error: ${status} ${statusText}`,
          status,
          apiName
        );
      }
      
      if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
        throw new NetworkError(
          `${apiName} network error: Unable to connect`,
          error
        );
      }
      
      if (error.code === 'ETIMEDOUT') {
        throw new NetworkError(
          `${apiName} timeout: Request took too long`,
          error
        );
      }
      
      // Re-throw our custom errors
      if (error instanceof SearchError) {
        throw error;
      }
      
      // Unknown error
      throw new SearchError(
        `${apiName} unknown error: ${error.message}`,
        'UNKNOWN_ERROR',
        { originalError: error.message }
      );
    }
  };
}

// Retry wrapper with exponential backoff
export function withRetry(fn, maxRetries = 3, baseDelay = 1000) {
  return async (...args) => {
    let lastError;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await fn(...args);
      } catch (error) {
        lastError = error;
        
        // Don't retry certain errors
        if (error instanceof APIError && error.details.statusCode < 500) {
          throw error;
        }
        
        if (error instanceof RateLimitError) {
          // Wait for the specified time
          const waitTime = error.details.retryAfter * 1000;
          console.log(`⏳ Waiting ${error.details.retryAfter}s before retry...`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          continue;
        }
        
        if (attempt === maxRetries) {
          throw error;
        }
        
        // Exponential backoff
        const delay = baseDelay * Math.pow(2, attempt - 1);
        console.log(`🔄 Retry ${attempt}/${maxRetries} in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError;
  };
}

// Fallback search strategies
export function createFallbackStrategy(primarySearch, fallbackSearches) {
  return async (query, options) => {
    try {
      return await primarySearch(query, options);
    } catch (error) {
      console.warn(`⚠️ Primary search failed, trying fallbacks:`, error.message);
      
      for (const fallbackSearch of fallbackSearches) {
        try {
          console.log(`🔄 Trying fallback search...`);
          return await fallbackSearch(query, options);
        } catch (fallbackError) {
          console.warn(`⚠️ Fallback search failed:`, fallbackError.message);
          continue;
        }
      }
      
      throw new SearchError(
        'All search strategies failed',
        'ALL_STRATEGIES_FAILED',
        { 
          primaryError: error.message,
          fallbackCount: fallbackSearches.length
        }
      );
    }
  };
}

// Error recovery for successive search
export function createSuccessiveSearchFallback() {
  return async (query, options) => {
    console.log('🔄 Successive search failed, falling back to simple search...');
    
    // Import here to avoid circular dependencies
    const { getAdvancedPaperResults } = await import('./aggregator.js');
    
    return await getAdvancedPaperResults(query, {
      sources: ['semanticScholar', 'crossref'],
      maxResults: 10,
      sortBy: 'relevance'
    });
  };
}

// Error logging and monitoring
export function logError(error, context = {}) {
  const errorLog = {
    timestamp: new Date().toISOString(),
    error: {
      name: error.name,
      message: error.message,
      type: error.type || 'UNKNOWN',
      details: error.details || {}
    },
    context
  };
  
  console.error('🚨 Search Error Log:', JSON.stringify(errorLog, null, 2));
  
  // In production, you would send this to your monitoring service
  // e.g., Sentry, DataDog, etc.
}

// Graceful degradation
export function createGracefulDegradation(levels) {
  return async (query, options) => {
    for (const level of levels) {
      try {
        console.log(`🎯 Trying ${level.name}...`);
        return await level.search(query, options);
      } catch (error) {
        console.warn(`⚠️ ${level.name} failed:`, error.message);
        if (level.required) {
          throw error;
        }
        continue;
      }
    }
    
    throw new SearchError(
      'All search levels failed',
      'ALL_LEVELS_FAILED'
    );
  };
}
