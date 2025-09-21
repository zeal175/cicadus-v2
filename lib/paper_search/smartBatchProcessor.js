// Smart batch processing with quota management and graceful degradation
import { analyzeCitationRelationshipBatch, safeGeminiCall } from './geminiRelationshipAnalyzer.js';
import { analyzeCitationRelationshipFallback } from './fallbackRelationshipAnalyzer';

const QUOTA_MANAGER = {
  dailyLimit: 1000, // Adjust based on your Gemini quota
  used: 0,
  lastReset: new Date().toDateString(),
  
  checkQuota() {
    // Reset daily counter
    const today = new Date().toDateString();
    if (this.lastReset !== today) {
      this.used = 0;
      this.lastReset = today;
    }
    
    return this.used < this.dailyLimit;
  },
  
  useQuota(amount = 1) {
    this.used += amount;
  },
  
  getRemainingQuota() {
    return Math.max(0, this.dailyLimit - this.used);
  }
};

// Aggressive timeout and retry configuration
const PROCESSING_CONFIG = {
  maxRetries: 1,                // Reduced to prevent excessive retries
  baseTimeout: 15000,           // Reduced from 25000
  maxTimeout: 25000,            // Reduced from 60000
  adaptiveDelay: true,
  progressiveDegradation: true,
  earlyFallback: true,          // New: enable early fallback
  maxBatchSize: 2,              // New: maximum batch size
  timeoutThreshold: 3            // New: number of timeouts before switching to fallback
};

/**
 * Intelligent batch processing that maximizes AI usage while managing quota
 */
export async function processWithSmartBatching(citations, metadata) {
  console.log(`\n🧠 SMART BATCH PROCESSING:`);
  console.log(`   📚 Total Citations: ${citations.length}`);
  console.log(`   🎯 Quota Remaining: ${QUOTA_MANAGER.getRemainingQuota()}`);
  
  const results = [];
  const timeoutCount = { count: 0 }; // Track timeouts across all batches
  
  const strategies = [
    { name: 'high_confidence', priority: 1, batchSize: 1, timeoutMultiplier: 1.0 },
    { name: 'medium_confidence', priority: 2, batchSize: 1, timeoutMultiplier: 1.1 },
    { name: 'low_confidence', priority: 3, batchSize: 1, timeoutMultiplier: 1.2 }
  ];
  
  // 1. Categorize citations by confidence level
  const categorizedCitations = categorizeCitations(citations);
  
  // 2. Process high-value citations first with AI
  for (const strategy of strategies) {
    const citationBatch = categorizedCitations[strategy.name] || [];
    if (citationBatch.length === 0) continue;
    
    console.log(`\n📦 Processing ${strategy.name} citations (${citationBatch.length})`);
    
    const quotaNeeded = Math.ceil(citationBatch.length / strategy.batchSize);
    
    // Check if we should use fallback due to too many timeouts
    const shouldUseFallback = PROCESSING_CONFIG.earlyFallback && 
                             timeoutCount.count >= PROCESSING_CONFIG.timeoutThreshold;
    
    if (shouldUseFallback) {
      console.log(`   🔄 Too many timeouts (${timeoutCount.count}), using fallback for all remaining citations`);
      const fallbackResults = await processWithEnhancedFallback(citationBatch);
      results.push(...fallbackResults);
      continue;
    }
    
    if (QUOTA_MANAGER.checkQuota() && QUOTA_MANAGER.getRemainingQuota() >= quotaNeeded) {
      // Use AI analysis with enhanced error handling
      try {
        const aiResults = await processWithEnhancedAI(citationBatch, metadata, strategy, timeoutCount);
        results.push(...aiResults);
        QUOTA_MANAGER.useQuota(quotaNeeded);
        console.log(`   ✅ AI processed ${aiResults.length} citations`);
      } catch (error) {
        console.warn(`   ⚠️ AI failed for ${strategy.name}, using fallback: ${error.message}`);
        timeoutCount.count++;
        const fallbackResults = await processWithEnhancedFallback(citationBatch);
        results.push(...fallbackResults);
      }
    } else {
      // Use fallback analysis
      console.log(`   🔄 Quota insufficient, using enhanced fallback`);
      const fallbackResults = await processWithEnhancedFallback(citationBatch);
      results.push(...fallbackResults);
    }
  }
  
  console.log(`\n📊 SMART PROCESSING COMPLETE:`);
  console.log(`   ✅ Total Processed: ${results.length}`);
  console.log(`   🎯 Quota Used: ${QUOTA_MANAGER.used}`);
  console.log(`   ⏰ Timeouts Encountered: ${timeoutCount.count}`);
  console.log(`   🧠 AI vs Fallback: ${results.filter(r => r.method !== 'fallback').length}/${results.filter(r => r.method === 'fallback').length}`);
  
  return results;
}

/**
 * Categorize citations by likely analysis success
 */
function categorizeCitations(citations) {
  const categories = {
    high_confidence: [],
    medium_confidence: [],
    low_confidence: []
  };
  
  citations.forEach(citation => {
    let score = 0;
    
    // Context quality (most important)
    if (citation.context) {
      if (citation.contextConfidence > 0.8) score += 4;
      else if (citation.contextConfidence > 0.5) score += 3;
      else score += 1;
    }
    
    // Metadata completeness
    if (citation.authors?.length > 0) score += 1;
    if (citation.year) score += 1;
    if (citation.abstract && citation.abstract !== 'No abstract available') score += 1;
    
    // Title quality
    if (citation.title && citation.title !== 'Unknown Title' && citation.title.length > 20) {
      score += 1;
    }
    
    // Context length (longer contexts are better for analysis)
    if (citation.context && citation.context.length > 200) score += 1;
    
    // Categorize based on score
    if (score >= 7) {
      categories.high_confidence.push(citation);
    } else if (score >= 4) {
      categories.medium_confidence.push(citation);
    } else {
      categories.low_confidence.push(citation);
    }
  });
  
  console.log(`   🎯 Categorization: High(${categories.high_confidence.length}) Med(${categories.medium_confidence.length}) Low(${categories.low_confidence.length})`);
  
  return categories;
}

/**
 * Enhanced AI processing with aggressive timeout handling
 */
async function processWithEnhancedAI(citations, metadata, strategy, timeoutCount) {
  const results = [];
  
  for (let i = 0; i < citations.length; i += strategy.batchSize) {
    const batch = citations.slice(i, i + strategy.batchSize);
    
    try {
      // Use adaptive timeout based on strategy
      const timeout = Math.min(
        PROCESSING_CONFIG.maxTimeout,
        PROCESSING_CONFIG.baseTimeout * strategy.timeoutMultiplier
      );
      
      console.log(`   🔄 Processing batch ${Math.floor(i/strategy.batchSize) + 1} with ${timeout}ms timeout`);
      
      const batchResults = await analyzeCitationRelationshipBatch(batch, metadata, PROCESSING_CONFIG.maxRetries);
      results.push(...batchResults.map(r => ({ ...r, method: 'ai' })));
      
    } catch (error) {
      console.warn(`   ⚠️ AI batch failed: ${error.message}, using fallback for ${batch.length} citations`);
      timeoutCount.count++;
      
      // Progressive degradation: try individual processing for complex citations
      if (PROCESSING_CONFIG.progressiveDegradation && batch.length > 1) {
        console.log(`   🔄 Attempting individual processing for complex citations`);
        const individualResults = await processIndividualCitations(batch, metadata);
        results.push(...individualResults);
      } else {
        const fallbackResults = await processWithFallback(batch);
        results.push(...fallbackResults);
      }
    }
    
    // Shorter adaptive delay between batches
    if (i + strategy.batchSize < citations.length) {
      const delay = PROCESSING_CONFIG.adaptiveDelay ? 
        Math.min(1000 * strategy.batchSize, 2000) : 500; // Reduced delays
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  return results;
}

/**
 * Process citations individually when batch processing fails
 */
async function processIndividualCitations(citations, metadata) {
  const results = [];
  
  for (const citation of citations) {
    try {
      // Create individual prompt for single citation
      const individualPrompt = `
        Analyze this single citation from the paper "${metadata.title}".
        
        Parent Paper Abstract: "${metadata.abstract || 'Not available'}"
        
        Citation Context: "${citation.context || 'No context available'}"
        Paper Title: "${citation.title}"
        Paper Abstract: "${citation.abstract || 'Not available'}"
        
        Return ONLY valid JSON with this structure:
        {
          "relationship": {
            "type": "one of: background, methodology, comparison, builds_upon, critique, application, unknown",
            "description": "Brief explanation focusing on HOW the citation is used (1-2 sentences)",
            "confidence": {
              "score": "number between 0.0 and 1.0",
              "reason": "brief explanation of why this confidence level was assigned"
            }
          }
        }`;
      
      const responseText = await safeGeminiCall(individualPrompt);
      const parsedResponse = JSON.parse(responseText);
      
      if (parsedResponse?.relationship) {
        results.push({
          ...parsedResponse.relationship,
          method: 'individual_ai'
        });
      } else {
        throw new Error("Invalid response format");
      }
      
    } catch (error) {
      console.warn(`   ⚠️ Individual processing failed for "${citation.title}": ${error.message}`);
      
      // Use fallback for this citation
      const fallbackResult = await analyzeCitationRelationshipFallback(
        citation.context || '', 
        citation.title, 
        citation.abstract
      );
      
      results.push({
        ...fallbackResult.relationship,
        method: 'individual_fallback'
      });
    }
    
    // Small delay between individual citations
    await new Promise(resolve => setTimeout(resolve, 300)); // Reduced delay
  }
  
  return results;
}

/**
 * Enhanced fallback with better relationship detection
 */
async function processWithEnhancedFallback(citations) {
  return Promise.all(citations.map(async citation => {
    const fallbackResult = await analyzeCitationRelationshipFallback(
      citation.context || '', 
      citation.title, 
      citation.abstract
    );
    
    // Enhance fallback with context confidence
    let enhancedResult = { ...fallbackResult.relationship };
    
    if (citation.contextConfidence > 0.7) {
      // Boost confidence for high-quality contexts
      enhancedResult.confidence = enhancedResult.confidence === 'low' ? 'medium' : enhancedResult.confidence;
      enhancedResult.description += ' (Enhanced by high-quality context)';
    }
    
    // Add context quality indicator
    if (citation.context) {
      enhancedResult.contextQuality = citation.contextConfidence || 0.3;
    }
    
    return {
      ...enhancedResult,
      method: 'enhanced_fallback'
    };
  }));
}

/**
 * Standard fallback processing
 */
async function processWithFallback(citations) {
  return Promise.all(citations.map(async citation => {
    const result = await analyzeCitationRelationshipFallback(
      citation.context || '', 
      citation.title, 
      citation.abstract
    );
    
    return {
      ...result.relationship,
      method: 'fallback'
    };
  }));
}

/**
 * Adaptive batch sizing based on success rate and content complexity
 */
export function getOptimalBatchSize(recentSuccessRate, contentComplexity = 1.0) {
  // Base batch size on success rate
  let baseSize = 1; // Reduced default
  
  // Adjust based on success rate
  if (recentSuccessRate > 0.8) baseSize = 2;
  else if (recentSuccessRate < 0.5) baseSize = 1;
  
  // Adjust for content complexity
  const adjustedSize = Math.max(1, Math.floor(baseSize / contentComplexity));
  
  return Math.min(adjustedSize, PROCESSING_CONFIG.maxBatchSize); // Cap at max batch size
}

/**
 * Calculate content complexity for adaptive processing
 */
export function calculateContentComplexity(citations) {
  if (!citations || citations.length === 0) return 1.0;
  
  const avgContextLength = citations.reduce((sum, c) => sum + (c.context?.length || 0), 0) / citations.length;
  const avgAbstractLength = citations.reduce((sum, c) => sum + (c.abstract?.length || 0), 0) / citations.length;
  const avgAuthors = citations.reduce((sum, c) => sum + (c.authors?.length || 0), 0) / citations.length;
  
  let complexity = 1.0;
  
  // More conservative complexity calculation
  if (avgContextLength > 300) complexity *= 1.2;  // Reduced from 500
  if (avgContextLength > 600) complexity *= 1.3;  // Reduced from 1000
  if (avgAbstractLength > 200) complexity *= 1.1; // Reduced from 300
  if (avgAuthors > 2) complexity *= 1.05;         // Reduced from 3
  
  return Math.min(complexity, 1.8); // Reduced cap from 2.5
} 