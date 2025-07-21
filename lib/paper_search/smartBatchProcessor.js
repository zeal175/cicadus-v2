// Smart batch processing with quota management and graceful degradation
import { analyzeCitationRelationshipBatch, safeGeminiCall } from './geminiRelationshipAnalyzer';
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

/**
 * Intelligent batch processing that maximizes AI usage while managing quota
 */
export async function processWithSmartBatching(citations, metadata) {
  console.log(`\n🧠 SMART BATCH PROCESSING:`);
  console.log(`   📚 Total Citations: ${citations.length}`);
  console.log(`   🎯 Quota Remaining: ${QUOTA_MANAGER.getRemainingQuota()}`);
  
  const results = [];
  const strategies = [
    { name: 'high_confidence', priority: 1, batchSize: 3 },
    { name: 'medium_confidence', priority: 2, batchSize: 5 },
    { name: 'low_confidence', priority: 3, batchSize: 8 }
  ];
  
  // 1. Categorize citations by confidence level
  const categorizedCitations = categorizeCitations(citations);
  
  // 2. Process high-value citations first with AI
  for (const strategy of strategies) {
    const citationBatch = categorizedCitations[strategy.name] || [];
    if (citationBatch.length === 0) continue;
    
    console.log(`\n📦 Processing ${strategy.name} citations (${citationBatch.length})`);
    
    const quotaNeeded = Math.ceil(citationBatch.length / strategy.batchSize);
    
    if (QUOTA_MANAGER.checkQuota() && QUOTA_MANAGER.getRemainingQuota() >= quotaNeeded) {
      // Use AI analysis
      try {
        const aiResults = await processWithAI(citationBatch, metadata, strategy.batchSize);
        results.push(...aiResults);
        QUOTA_MANAGER.useQuota(quotaNeeded);
        console.log(`   ✅ AI processed ${aiResults.length} citations`);
      } catch (error) {
        console.warn(`   ⚠️ AI failed for ${strategy.name}, using fallback`);
        const fallbackResults = await processWithFallback(citationBatch);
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
      if (citation.contextConfidence > 0.8) score += 3;
      else if (citation.contextConfidence > 0.5) score += 2;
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
    
    // Categorize based on score
    if (score >= 6) {
      categories.high_confidence.push(citation);
    } else if (score >= 3) {
      categories.medium_confidence.push(citation);
    } else {
      categories.low_confidence.push(citation);
    }
  });
  
  console.log(`   🎯 Categorization: High(${categories.high_confidence.length}) Med(${categories.medium_confidence.length}) Low(${categories.low_confidence.length})`);
  
  return categories;
}

/**
 * Process citations with AI analysis
 */
async function processWithAI(citations, metadata, batchSize) {
  const results = [];
  
  for (let i = 0; i < citations.length; i += batchSize) {
    const batch = citations.slice(i, i + batchSize);
    
    try {
      const batchResults = await analyzeCitationRelationshipBatch(batch, metadata, 2); // Reduced retries
      results.push(...batchResults.map(r => ({ ...r, method: 'ai' })));
    } catch (error) {
      console.warn(`   ⚠️ AI batch failed, using fallback for ${batch.length} citations`);
      const fallbackResults = await processWithFallback(batch);
      results.push(...fallbackResults);
    }
    
    // Small delay between batches
    await new Promise(resolve => setTimeout(resolve, 500));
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
 * Adaptive batch sizing based on success rate
 */
export function getOptimalBatchSize(recentSuccessRate) {
  if (recentSuccessRate > 0.8) return 5; // High success rate, larger batches
  if (recentSuccessRate > 0.6) return 3; // Medium success rate
  return 2; // Low success rate, smaller batches for better error handling
} 