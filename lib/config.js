// Redirect URL allowlist - only allow redirects to these hosts (prevents open redirect attacks)
const ALLOWED_REDIRECT_HOSTS = [
  'app.cicadus.com',
  'cicadus.com',
  'localhost',
  '127.0.0.1'
];

/**
 * Validate that a redirect URL is allowed (against allowlist).
 * @param {string} url - Full URL or path (e.g. 'https://app.cicadus.com/' or '/login')
 * @returns {boolean} - true if redirect is safe
 */
export function isAllowedRedirect(url) {
  if (!url || typeof url !== 'string') return false;
  // Relative URLs (same-origin) are always allowed
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return ALLOWED_REDIRECT_HOSTS.includes(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Get a safe redirect base URL - if the given URL is not allowed, returns default.
 */
export function getSafeRedirectBase(url) {
  if (isAllowedRedirect(url)) return url;
  return process.env.NODE_ENV === 'development'
    ? 'http://localhost:3000'
    : 'https://app.cicadus.com';
}

// Centralized configuration for the application
const config = {
  // Environment
  env: process.env.NODE_ENV || 'development',
  isDev: process.env.NODE_ENV === 'development',
  isProd: process.env.NODE_ENV === 'production',
  
  // Site URL configuration with proper fallbacks
  getSiteUrl: () => {
    // Client-side: use window.location.origin
    if (typeof window !== 'undefined') {
      return window.location.origin;
    }
    
    // Server-side: try environment variable first
    if (process.env.NEXT_PUBLIC_SITE_URL) {
      return process.env.NEXT_PUBLIC_SITE_URL;
    }
    
    // Vercel deployment URL fallback
    if (process.env.VERCEL_URL) {
      return `https://${process.env.VERCEL_URL}`;
    }
    
    // Development fallback only in development mode
    if (process.env.NODE_ENV === 'development') {
      return 'http://localhost:3000';
    }
    
    // Production fallback
    return 'https://app.cicadus.com';
  },
  
  // Get the appropriate site URL based on environment
  getSiteUrlForEnv: () => {
    if (process.env.NODE_ENV === 'development') {
      return 'http://localhost:3000';
    }
    
    // Production: use environment variable or fallback
    return process.env.NEXT_PUBLIC_SITE_URL || 'https://app.cicadus.com';
  },
  
  // API Configuration
  api: {
    baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000',
    timeout: 30000,
    adaptiveTimeout: true,    // NEW: Enable adaptive timeouts
    maxTimeout: 25000,        // NEW: Maximum timeout limit
    baseTimeout: 15000,       // NEW: Base timeout for simple requests
    retries: 2,               // NEW: Reduced retry count
    backoffMultiplier: 1.5,   // NEW: Exponential backoff multiplier
    jitter: true              // NEW: Add jitter to delays
  },
  
  // Supabase Configuration
  supabase: {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    isConfigured: () => {
      return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    },
    validate: () => {
      const errors = [];
      if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
        errors.push('NEXT_PUBLIC_SUPABASE_URL is missing');
      }
      if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
        errors.push('NEXT_PUBLIC_SUPABASE_ANON_KEY is missing');
      }
      return {
        isValid: errors.length === 0,
        errors
      };
    }
  },
  
  // AI Configuration
  ai: {
    gemini: {
      apiKey: process.env.GEMINI_API_KEY,
      model: 'gemini-2.5-pro',
      temperature: 0.2,
      maxTokens: 4000,        // NEW: Limit token usage
      responseMimeType: 'application/json'
    },
    openai: {
      apiKey: process.env.OPENAI_API_KEY,
      model: 'gpt-4',
      temperature: 0.3
    },
    hasGemini: () => !!process.env.GEMINI_API_KEY,
    hasOpenAI: () => !!process.env.OPENAI_API_KEY
  },
  
  // PDF Processing Configuration
  pdf: {
    extraction: {
      maxTextLength: 50000,   // NEW: Limit PDF text length
      maxCitations: 50,       // NEW: Limit number of citations processed
      timeout: 60000,         // NEW: PDF processing timeout
      retries: 1              // NEW: Reduced retries for PDF processing
    },
    gemini: {
      maxBatchSize: 2,        // NEW: Maximum batch size for Gemini
      maxContextLength: 300,  // NEW: Maximum context length per citation
      maxPromptLength: 6000,  // NEW: Maximum prompt length
      progressiveReduction: true, // NEW: Enable progressive batch reduction
      earlyFallback: true     // NEW: Enable early fallback on timeouts
    }
  },
  
  // Context Extraction Configuration
  context: {
    strategies: 6,            // NEW: Number of context extraction strategies
    confidence: {
      threshold: 0.4,         // NEW: Minimum confidence threshold
      boost: 0.1              // NEW: Confidence boost for combined contexts
    },
    fallback: {
      enabled: true,          // NEW: Enable fallback context extraction
      minLength: 20           // NEW: Minimum context length for fallback
    }
  },
  
  // Error Handling Configuration
  errorHandling: {
    maxRetries: 1,            // NEW: Reduced max retries
    exponentialBackoff: true, // NEW: Enable exponential backoff
    jitter: true,             // NEW: Add jitter to retry delays
    gracefulDegradation: true, // NEW: Enable graceful degradation
    fallbackStrategies: ['keyword', 'regex', 'basic'] // NEW: Fallback strategies
  },
  
  // Performance Configuration
  performance: {
    maxConcurrentRequests: 3, // NEW: Limit concurrent API requests
    requestDelay: 500,        // NEW: Delay between requests
    cacheTimeout: 3600000,    // NEW: Cache timeout (1 hour)
    enableCaching: true       // NEW: Enable response caching
  },
  
  // Enhanced deployment validation
  validateDeployment: () => {
    const errors = [];
    
    if (!process.env.NEXT_PUBLIC_SITE_URL && process.env.NODE_ENV === 'production') {
      errors.push('NEXT_PUBLIC_SITE_URL is required in production');
    }
    
    if (!config.supabase.isConfigured()) {
      errors.push('Supabase configuration is incomplete');
    }
    
    if (!config.ai.hasGemini()) {
      errors.push('GEMINI_API_KEY is required for AI features');
    }
    
    return {
      isValid: errors.length === 0,
      errors
    };
  }
};

// Helper functions for dynamic configuration
export function getAdaptiveTimeout(complexity = 1.0) {
  const { baseTimeout, maxTimeout } = config.api;
  return Math.min(maxTimeout, Math.max(8000, baseTimeout * complexity));
}

export function analyzeComplexity(content) {
  const wordCount = content.split(/\s+/).length;
  const charCount = content.length;
  
  let complexity = 1.0;
  
  if (wordCount > 300) complexity *= 1.2;
  if (wordCount > 600) complexity *= 1.3;
  if (charCount > 5000) complexity *= 1.3;
  
  return Math.min(complexity, 1.5);
}

export function getOptimalBatchSize(successRate = 0.8, complexity = 1.0) {
  let baseSize = 1;
  
  if (successRate > 0.8) baseSize = 2;
  else if (successRate < 0.5) baseSize = 1;
  
  const adjustedSize = Math.max(1, Math.floor(baseSize / complexity));
  return Math.min(adjustedSize, config.pdf.gemini.maxBatchSize);
}

// Helper function to get OAuth redirect URL
export const getOAuthRedirectUrl = () => {
  // Use environment-aware site URL
  const siteUrl = process.env.NODE_ENV === 'development' 
    ? 'http://localhost:3000' 
    : (process.env.NEXT_PUBLIC_SITE_URL || 'https://app.cicadus.com')
  
  return `${siteUrl}/auth/callback`;
};

// Helper function to get API base URL for server-side calls
export const getApiBaseUrl = (request = null) => {
  // Dev: single origin — http://localhost:3000 (matches cookies / OAuth; avoid 127.0.0.1 mismatch)
  if (process.env.NODE_ENV === 'development') {
    return 'http://localhost:3000';
  }

  // If we have a request object (server-side), try to get from headers first
  if (request) {
    const protocol = request.headers.get('x-forwarded-proto') || 'https';
    const host = request.headers.get('host');

    if (host) {
      const cleanHost = host.replace(/^\[::1\]/, 'localhost');
      return `${protocol}://${cleanHost}`;
    }
  }
  
  // Fallback to site URL
  return config.getSiteUrl();
};

// Helper function to debug OAuth configuration
export const debugOAuthConfig = () => {
  if (process.env.NODE_ENV !== 'development') return;
  
  // Use environment-aware site URL
  const siteUrl = process.env.NODE_ENV === 'development' 
    ? 'http://localhost:3000' 
    : (process.env.NEXT_PUBLIC_SITE_URL || 'https://app.cicadus.com')
  
  const redirectUrl = getOAuthRedirectUrl();
  
  console.log('🔍 OAuth Configuration Debug:', {
    siteUrl,
    redirectUrl,
    supabaseUrl: config.supabase.url,
    hasSupabaseKey: !!config.supabase.anonKey,
    environment: process.env.NODE_ENV,
    isLocalhost: siteUrl.includes('localhost'),
    isHttps: siteUrl.startsWith('https://'),
  });
  
  // Validate OAuth setup
  const warnings = [];
  
  if (siteUrl.includes('localhost') && !siteUrl.startsWith('http://localhost')) {
    warnings.push('Localhost URL should use http:// for development');
  }
  
  if (!siteUrl.includes('localhost') && !siteUrl.startsWith('https://')) {
    warnings.push('Production URL should use https://');
  }
  
  if (!config.supabase.url) {
    warnings.push('NEXT_PUBLIC_SUPABASE_URL is not set');
  }
  
  if (!config.supabase.anonKey) {
    warnings.push('NEXT_PUBLIC_SUPABASE_ANON_KEY is not set');
  }
  
  if (warnings.length > 0) {
    console.warn('⚠️ OAuth Configuration Warnings:', warnings);
  } else {
    console.log('✅ OAuth configuration looks good');
  }
};

// Error handling utilities
export const errorHandling = {
  getBackoffDelay(attempt, baseDelay = 1000) {
    const delay = baseDelay * Math.pow(config.api.backoffMultiplier, attempt);
    const jitter = config.api.jitter ? delay * 0.1 * Math.random() : 0;
    return Math.min(delay + jitter, 4000); // Cap at 4 seconds
  },
  
  async retryWithBackoff(fn, maxRetries = config.errorHandling.maxRetries) {
    let lastError;
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;
        
        if (attempt === maxRetries) {
          throw error;
        }
        
        const delay = this.getBackoffDelay(attempt);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError;
  },
  
  async withGracefulDegradation(primaryFn, fallbackFn) {
    try {
      return await primaryFn();
    } catch (error) {
      console.warn('Primary function failed, using fallback:', error.message);
      return await fallbackFn();
    }
  }
};

// Log configuration status on import (development only)
if (process.env.NODE_ENV === 'development') {
  const validation = config.validateDeployment();
  if (!validation.isValid) {
    console.warn('⚠️ Configuration issues:', validation.errors);
  } else {
    console.log('✅ Configuration validated successfully');
  }
  
  // Debug OAuth config
  debugOAuthConfig();
}

export default config; 