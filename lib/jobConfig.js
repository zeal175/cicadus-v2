// Job processing configuration
export const JOB_CONFIG = {
  // Timeout settings (in milliseconds)
  timeouts: {
    citationTree: process.env.JOB_TIMEOUT_MS || 1800000, // 30 minutes for large papers
    research: process.env.RESEARCH_JOB_TIMEOUT || 600000, // 10 minutes
    chat: process.env.CHAT_JOB_TIMEOUT || 300000, // 5 minutes
    default: process.env.DEFAULT_JOB_TIMEOUT || 600000 // 10 minutes
  },
  
  // Processing limits
  limits: {
    maxCitations: process.env.MAX_CITATIONS || 500, // Increased for large citation trees
    maxRetries: process.env.MAX_RETRIES || 3,
    maxConcurrentJobs: process.env.MAX_CONCURRENT_JOBS || 5
  },
  
  // Progress tracking
  progress: {
    enabled: true,
    updateInterval: 5000, // Update progress every 5 seconds
    saveProgress: true
  },
  
  // Fallback strategies
  fallback: {
    enabled: true,
    strategies: ['basic', 'regex', 'cached'],
    earlyFallback: true
  }
};

// Helper function to get timeout for job type
export function getJobTimeout(jobType) {
  return JOB_CONFIG.timeouts[jobType] || JOB_CONFIG.timeouts.default;
}

// Helper function to check if job should use fallback
export function shouldUseFallback(attempts, startTime, timeout) {
  const elapsed = Date.now() - startTime;
  const timeThreshold = timeout * 0.7; // Use fallback at 70% of timeout
  
  return attempts >= JOB_CONFIG.limits.maxRetries || elapsed > timeThreshold;
}

// Helper function to get optimal batch size
export function getOptimalBatchSize(complexity = 1.0) {
  let baseSize = 5; // Start with 5 citations per batch
  
  if (complexity > 1.5) baseSize = 2;
  else if (complexity > 1.2) baseSize = 3;
  else if (complexity < 0.8) baseSize = 8;
  
  return Math.min(baseSize, JOB_CONFIG.limits.maxCitations);
}
