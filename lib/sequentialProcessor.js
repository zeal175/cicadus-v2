// Sequential citation processing with intelligent classification
// This replaces the old parallel architecture with a fast, reliable pipeline

import { CitationClassifier } from './citationClassifier.js';
import { GeminiValidator } from './geminiValidator.js';

export class SequentialCitationProcessor {
  constructor(geminiApiKey) {
    this.classifier = new CitationClassifier();
    this.validator = new GeminiValidator(geminiApiKey);
    this.stats = {
      totalProcessed: 0,
      keywordOnly: 0,
      geminiValidated: 0,
      geminiCorrected: 0,
      failed: 0
    };
  }

  /**
   * Process citations sequentially with intelligent classification
   * @param {Array} citations - Array of citation objects with context
   * @returns {Array} Processed citations with relationship analysis
   */
  async processCitationsSequentially(citations) {
    console.log(`🚀 NEW: Starting sequential citation processing for ${citations.length} citations`);
    
    const results = [];
    
    for (let i = 0; i < citations.length; i++) {
      const citation = citations[i];
      const context = citation.context;
      
      console.log(`\n📝 Processing citation ${i + 1}/${citations.length}: [${citation.citationMarker}]`);
      console.log(`   Title: "${citation.title?.substring(0, 60)}..."`);
      
      try {
        // Step 1: Fast keyword-based classification
        const classification = this.classifier.classifyCitation(citation, context);
        console.log(`🔍 Keyword classification: ${classification.type} (confidence: ${classification.confidence})`);
        
        if (!classification.needsGeminiValidation) {
          // High confidence - no Gemini needed
          console.log(`✅ High confidence classification, skipping Gemini validation`);
          
          const result = this.createResultFromClassification(citation, classification);
          results.push(result);
          
          this.stats.keywordOnly++;
          continue;
        }
        
        // Step 2: Send to Gemini for validation/correction
        console.log(`🤖 Sending to Gemini for validation/correction...`);
        const validation = await this.validator.validateClassification(citation, context, classification);
        
        if (validation.isCorrect) {
          // Gemini confirms the classification
          console.log(`✅ Gemini confirms classification: ${classification.type}`);
          console.log(`   Reasoning: ${validation.reasoning.substring(0, 100)}...`);
          
          const result = this.createResultFromValidation(citation, classification, validation, true);
          results.push(result);
          
          this.stats.geminiValidated++;
        } else {
          // Gemini corrects the classification
          console.log(`🔄 Gemini corrects to: ${validation.relationshipType}`);
          console.log(`   Reasoning: ${validation.reasoning.substring(0, 100)}...`);
          
          const result = this.createResultFromValidation(citation, classification, validation, false);
          results.push(result);
          
          this.stats.geminiCorrected++;
        }
        
      } catch (error) {
        console.error(`❌ Processing failed for citation ${i + 1}:`, error.message);
        
        // Fallback to basic classification
        const fallbackResult = this.createFallbackResult(citation, error.message);
        results.push(fallbackResult);
        
        this.stats.failed++;
      }
      
      // Small delay between citations to avoid overwhelming Gemini
      if (i < citations.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    
    this.stats.totalProcessed = citations.length;
    this.printProcessingStats();
    
    return results;
  }

  /**
   * Create result object from keyword classification
   */
  createResultFromClassification(citation, classification) {
    return {
      ...citation,
      relationship: {
        type: classification.type,
        description: classification.reason,
        confidence: classification.confidence,
        method: 'keyword_matching',
        evidence: classification.evidence,
        reasoning: classification.reason,
        keyPoints: this.extractKeyPoints(classification.reason),
        validated: false,
        geminiReason: null
      }
    };
  }

  /**
   * Create result object from Gemini validation
   */
  createResultFromValidation(citation, classification, validation, isConfirmed) {
    return {
      ...citation,
      relationship: {
        type: validation.relationshipType,
        description: validation.relationshipDescription,
        confidence: validation.confidence,
        method: isConfirmed ? 'keyword_matching + gemini_validation' : 'gemini_correction',
        evidence: validation.evidence,
        reasoning: validation.reasoning,
        keyPoints: validation.keyPoints,
        validated: true,
        geminiReason: validation.reasoning,
        originalClassification: isConfirmed ? null : {
          type: classification.type,
          confidence: classification.confidence
        }
      }
    };
  }

  /**
   * Create fallback result when processing fails
   */
  createFallbackResult(citation, errorMessage) {
    return {
      ...citation,
      relationship: {
        type: 'unknown',
        description: `Processing failed: ${errorMessage}`,
        confidence: 0.1,
        method: 'fallback',
        evidence: [],
        reasoning: `Unable to analyze due to error: ${errorMessage}`,
        keyPoints: ['Processing error occurred', 'Fallback analysis used'],
        validated: false,
        geminiReason: null,
        error: errorMessage
      }
    };
  }

  /**
   * Extract key points from reasoning text
   */
  extractKeyPoints(reasoning) {
    // Simple extraction of key points from reasoning
    const sentences = reasoning.split(/[.!?]+/).filter(s => s.trim().length > 10);
    return sentences.slice(0, 3).map(s => s.trim());
  }

  /**
   * Print processing statistics
   */
  printProcessingStats() {
    console.log(`\n📊 SEQUENTIAL PROCESSING STATISTICS:`);
    console.log(`   📝 Total Citations: ${this.stats.totalProcessed}`);
    console.log(`   ✅ Keyword Only (High Confidence): ${this.stats.keywordOnly}`);
    console.log(`   🤖 Gemini Validated: ${this.stats.geminiValidated}`);
    console.log(`   🔄 Gemini Corrected: ${this.stats.geminiCorrected}`);
    console.log(`   ❌ Failed (Fallback): ${this.stats.failed}`);
    console.log(`   🎯 Success Rate: ${((this.stats.totalProcessed - this.stats.failed) / this.stats.totalProcessed * 100).toFixed(1)}%`);
    console.log(`   💰 Gemini API Calls: ${this.stats.geminiValidated + this.stats.geminiCorrected}`);
    console.log(`   🚀 API Call Reduction: ${((this.stats.keywordOnly / this.stats.totalProcessed) * 100).toFixed(1)}%`);
  }

  /**
   * Get processing statistics
   */
  getStats() {
    return { ...this.stats };
  }

  /**
   * Reset statistics
   */
  resetStats() {
    this.stats = {
      totalProcessed: 0,
      keywordOnly: 0,
      geminiValidated: 0,
      geminiCorrected: 0,
      failed: 0
    };
  }
}

