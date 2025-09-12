/**
 * Chat Memory Management Configuration
 * 
 * This file contains configuration options for managing chat memory
 * to prevent crashes when conversation history becomes too large.
 */

export const CHAT_MEMORY_CONFIG = {
  // Maximum number of messages to keep in context
  maxMessages: parseInt(process.env.CHAT_MAX_MESSAGES) || 20,
  
  // Rough token limit (Gemini 2.0 has ~1M context, but we'll be conservative)
  maxTokens: parseInt(process.env.CHAT_MAX_TOKENS) || 30000,
  
  // Start summarizing when we have more than this many messages
  summaryThreshold: parseInt(process.env.CHAT_SUMMARY_THRESHOLD) || 10,
  
  // Maximum length for individual message content before truncation
  maxMessageLength: parseInt(process.env.CHAT_MAX_MESSAGE_LENGTH) || 2000,
  
  // Temperature for conversation summarization (lower = more focused)
  summaryTemperature: parseFloat(process.env.CHAT_SUMMARY_TEMPERATURE) || 0.3,
  
  // Maximum tokens for conversation summary
  maxSummaryTokens: parseInt(process.env.CHAT_MAX_SUMMARY_TOKENS) || 500,
  
  // Whether to enable memory management logging
  enableLogging: process.env.CHAT_MEMORY_LOGGING === 'true' || false,
  
  // Token estimation ratio (characters per token)
  tokenEstimationRatio: parseFloat(process.env.CHAT_TOKEN_RATIO) || 4,
  
  // Whether to include conversation summary in system prompt
  includeSummaryInPrompt: process.env.CHAT_INCLUDE_SUMMARY !== 'false',
  
  // Minimum messages before applying memory management
  minMessagesForManagement: parseInt(process.env.CHAT_MIN_MESSAGES) || 5
};

/**
 * Get memory management configuration with environment variable overrides
 */
export function getMemoryConfig() {
  return {
    ...CHAT_MEMORY_CONFIG,
    // Override with any environment-specific settings
    ...(process.env.NODE_ENV === 'development' && {
      enableLogging: true,
      maxMessages: 15, // Smaller for development
    }),
    ...(process.env.NODE_ENV === 'production' && {
      enableLogging: false,
      maxMessages: 25, // Larger for production
    })
  };
}

/**
 * Validate memory configuration
 */
export function validateMemoryConfig(config) {
  const errors = [];
  
  if (config.maxMessages < 1) {
    errors.push('maxMessages must be at least 1');
  }
  
  if (config.maxTokens < 1000) {
    errors.push('maxTokens must be at least 1000');
  }
  
  if (config.summaryThreshold < 2) {
    errors.push('summaryThreshold must be at least 2');
  }
  
  if (config.maxMessageLength < 100) {
    errors.push('maxMessageLength must be at least 100');
  }
  
  if (config.tokenEstimationRatio < 1) {
    errors.push('tokenEstimationRatio must be at least 1');
  }
  
  if (errors.length > 0) {
    throw new Error(`Invalid memory configuration: ${errors.join(', ')}`);
  }
  
  return true;
}

/**
 * Get memory management statistics for monitoring
 */
export function getMemoryStats(originalCount, managedCount, hasSummary) {
  return {
    originalMessageCount: originalCount,
    managedMessageCount: managedCount,
    messagesTruncated: originalCount - managedCount,
    conversationSummarized: hasSummary,
    memoryEfficiency: originalCount > 0 ? Math.round((1 - managedCount / originalCount) * 100) : 0,
    memoryReduction: originalCount > 0 ? Math.round((originalCount - managedCount) / originalCount * 100) : 0
  };
}
