// Centralized configuration for environment-specific settings
export const config = {
  // Get the current environment
  isDevelopment: process.env.NODE_ENV === 'development',
  isProduction: process.env.NODE_ENV === 'production',
  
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
    
    throw new Error('NEXT_PUBLIC_SITE_URL must be set in production environment');
  },
  
  // Enhanced API configuration with adaptive timeouts
  api: {
    timeout: 30000,
    retries: 3,
    adaptiveTimeout: true,
    maxTimeout: 60000,
    baseTimeout: 20000
  },
  
  // Enhanced PDF processing configuration
  pdf: {
    extraction: {
      maxRetries: 3,
      baseTimeout: 25000,
      maxTimeout: 60000,
      adaptiveBatching: true,
      contextStrategies: 8,
      minContextLength: 30,
      maxContextLength: 600
    },
    gemini: {
      maxRetries: 2,
      baseTimeout: 20000,
      maxTimeout: 45000,
      adaptiveTimeouts: true,
      progressiveDegradation: true,
      batchSize: {
        simple: 4,
        moderate: 3,
        complex: 2,
        veryComplex: 1
      }
    }
  },
  
  // Enhanced context extraction configuration
  context: {
    strategies: {
      numberedReferences: true,
      authorYearReferences: true,
      fuzzyAuthorMatches: true,
      titleMatches: true,
      keywordBased: true,
      bracketedReferences: true,
      inlineCitations: true,
      sectionBased: true
    },
    confidence: {
      threshold: 0.5,
      highThreshold: 0.8,
      mediumThreshold: 0.6
    },
    fallback: {
      enabled: true,
      maxSearchPatterns: 5,
      minContextLength: 30
    }
  },
  
  // Enhanced error handling configuration
  errorHandling: {
    maxRetries: 3,
    exponentialBackoff: true,
    jitter: 0.1,
    gracefulDegradation: true,
    fallbackStrategies: true
  },
  
  // Supabase configuration validation
  supabase: {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    isConfigured: () => {
      return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    }
  },
  
  // AI API keys validation
  ai: {
    gemini: process.env.GEMINI_API_KEY,
    openai: process.env.OPENAI_API_KEY,
    hasGemini: () => !!process.env.GEMINI_API_KEY,
    hasOpenAI: () => !!process.env.OPENAI_API_KEY,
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
  },
  
  // Adaptive timeout calculation
  getAdaptiveTimeout: (baseTimeout, complexity = 1.0, maxTimeout = null) => {
    const calculatedTimeout = Math.min(
      maxTimeout || config.api.maxTimeout,
      Math.max(config.api.baseTimeout, baseTimeout * complexity)
    );
    return calculatedTimeout;
  },
  
  // Content complexity analysis
  analyzeComplexity: (content) => {
    if (!content) return 1.0;
    
    const wordCount = content.split(/\s+/).length;
    const charCount = content.length;
    const citationCount = (content.match(/citation|reference|cite/gi) || []).length;
    
    let complexity = 1.0;
    
    // Adjust based on content characteristics
    if (wordCount > 500) complexity *= 1.3;
    if (wordCount > 1000) complexity *= 1.5;
    if (charCount > 8000) complexity *= 1.4;
    if (citationCount > 3) complexity *= 1.2;
    
    return Math.min(complexity, 2.5); // Cap at 2.5x
  },
  
  // Batch size calculation based on complexity
  getOptimalBatchSize: (complexity = 1.0, successRate = 0.7) => {
    let baseSize = 3; // Default
    
    // Adjust based on success rate
    if (successRate > 0.8) baseSize = 4;
    else if (successRate < 0.5) baseSize = 2;
    
    // Adjust based on complexity
    const adjustedSize = Math.max(1, Math.floor(baseSize / complexity));
    
    return Math.min(adjustedSize, 4); // Cap at 4
  }
};

// Helper function to get OAuth redirect URL
export const getOAuthRedirectUrl = () => {
  return `${config.getSiteUrl()}/auth/callback`;
};

// Helper function to get API base URL for server-side calls
export const getApiBaseUrl = (request = null) => {
  // For development, always use IPv4 localhost to avoid IPv6 connection issues
  if (process.env.NODE_ENV === 'development') {
    return 'http://127.0.0.1:3000';
  }
  
  // If we have a request object (server-side), try to get from headers first
  if (request) {
    const protocol = request.headers.get('x-forwarded-proto') || 'https';
    const host = request.headers.get('host');
    
    if (host) {
      // Fix IPv6 localhost issues
      const cleanHost = host.replace(/^\[::1\]/, '127.0.0.1');
      return `${protocol}://${cleanHost}`;
    }
  }
  
  // Fallback to site URL
  return config.getSiteUrl();
};

// Helper function to debug OAuth configuration
export const debugOAuthConfig = () => {
  if (process.env.NODE_ENV !== 'development') return;
  
  const siteUrl = config.getSiteUrl();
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

// Enhanced error handling utilities
export const errorHandling = {
  // Exponential backoff with jitter
  getBackoffDelay: (attempt, baseDelay = 1000, maxDelay = 8000) => {
    const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
    const jitter = delay * 0.1 * Math.random();
    return delay + jitter;
  },
  
  // Retry with exponential backoff
  retryWithBackoff: async (fn, maxRetries = 3, baseDelay = 1000) => {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        if (attempt === maxRetries) throw error;
        
        const delay = errorHandling.getBackoffDelay(attempt, baseDelay);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  },
  
  // Graceful degradation helper
  withGracefulDegradation: async (primaryFn, fallbackFn, errorHandler = null) => {
    try {
      return await primaryFn();
    } catch (error) {
      if (errorHandler) errorHandler(error);
      
      try {
        return await fallbackFn();
      } catch (fallbackError) {
        console.error('Both primary and fallback functions failed:', fallbackError);
        throw fallbackError;
      }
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