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
  
  // API configuration
  api: {
    timeout: 30000,
    retries: 3,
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
  
  // Deployment validation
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

// Helper function to get OAuth redirect URL
export const getOAuthRedirectUrl = () => {
  return `${config.getSiteUrl()}/auth/callback`;
};

// Helper function to get API base URL for server-side calls
export const getApiBaseUrl = (request = null) => {
  // If we have a request object (server-side), try to get from headers first
  if (request) {
    const protocol = request.headers.get('x-forwarded-proto') || 'https';
    const host = request.headers.get('host');
    
    if (host) {
      return `${protocol}://${host}`;
    }
  }
  
  // Fallback to site URL
  return config.getSiteUrl();
};

// Log configuration status on import (development only)
if (process.env.NODE_ENV === 'development') {
  const validation = config.validateDeployment();
  if (!validation.isValid) {
    console.warn('⚠️ Configuration issues:', validation.errors);
  } else {
    console.log('✅ Configuration validated successfully');
  }
} 