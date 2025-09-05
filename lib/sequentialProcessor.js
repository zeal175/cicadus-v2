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
   * Process citations with intelligent classification and efficient batch validation
   * @param {Array} citations - Array of citation objects with context
   * @returns {Array} Processed citations with relationship analysis
   */
  async processCitationsSequentially(citations) {
    console.log(`🚀 NEW: Starting efficient batch processing for ${citations.length} citations`);
    
    const startTime = Date.now();
    const results = [];
    
    // Step 1: Fast keyword-based classification for all citations
    console.log(`🔍 Step 1: Running keyword classification for all citations...`);
    const classifications = [];
    const citationsNeedingValidation = [];
    const contextsNeedingValidation = [];
    const classificationsNeedingValidation = [];
    
    for (let i = 0; i < citations.length; i++) {
      const citation = citations[i];
      const context = citation.context;
      
      console.log(`📝 Classifying citation ${i + 1}/${citations.length}: [${citation.citationMarker || 'UNDEFINED'}]`);
      console.log(`🔍 Citation object:`, JSON.stringify(citation, null, 2));
      
      try {
        const classification = this.classifier.classifyCitation(citation, context);
        classifications.push(classification);
        
        if (!classification.needsGeminiValidation) {
          // High confidence - no Gemini needed
          console.log(`✅ High confidence classification, skipping Gemini validation`);
          
          const result = this.createResultFromClassification(citation, classification);
          results.push(result);
          
          this.stats.keywordOnly++;
        } else {
          // Needs Gemini validation - add to batch
          citationsNeedingValidation.push(citation);
          contextsNeedingValidation.push(context);
          classificationsNeedingValidation.push(classification);
        }
        
      } catch (error) {
        console.error(`❌ Classification failed for citation ${i + 1}:`, error.message);
        
        // Fallback to basic classification
        const fallbackResult = this.createFallbackResult(citation, error.message);
        results.push(fallbackResult);
        
        this.stats.failed++;
      }
    }
    
    console.log(`📊 Classification complete: ${this.stats.keywordOnly} high-confidence, ${citationsNeedingValidation.length} need validation`);
    
    // Step 2: Efficient batch validation for citations that need it
    if (citationsNeedingValidation.length > 0) {
      console.log(`🤖 Step 2: Starting efficient batch validation for ${citationsNeedingValidation.length} citations...`);
      
      try {
        const batchResults = await this.validator.validateBatch(
          citationsNeedingValidation,
          contextsNeedingValidation,
          classificationsNeedingValidation
        );
        
        // Process batch validation results
        batchResults.forEach((batchResult, index) => {
          const citation = citationsNeedingValidation[index];
          const classification = classificationsNeedingValidation[index];
          const validation = batchResult.validation;
          
          if (validation.isCorrect) {
            // Gemini confirms the classification
            console.log(`✅ [BATCH] Gemini confirms classification: ${classification.type}`);
            
            const result = this.createResultFromValidation(citation, classification, validation, true);
            results.push(result);
            
            this.stats.geminiValidated++;
          } else {
            // Gemini corrects the classification
            console.log(`🔄 [BATCH] Gemini corrects to: ${validation.relationshipType}`);
            
            const result = this.createResultFromValidation(citation, classification, validation, false);
            results.push(result);
            
            this.stats.geminiCorrected++;
          }
        });
        
      } catch (error) {
        console.error(`❌ Batch validation failed, falling back to individual processing:`, error.message);
        
        // Fallback to individual processing
        for (let i = 0; i < citationsNeedingValidation.length; i++) {
          const citation = citationsNeedingValidation[i];
          const context = contextsNeedingValidation[i];
          const classification = classificationsNeedingValidation[i];
          
          try {
            const validation = await this.validator.validateClassification(citation, context, classification);
            
            if (validation.isCorrect) {
              const result = this.createResultFromValidation(citation, classification, validation, true);
              results.push(result);
              this.stats.geminiValidated++;
            } else {
              const result = this.createResultFromValidation(citation, classification, validation, false);
              results.push(result);
              this.stats.geminiCorrected++;
            }
            
          } catch (individualError) {
            console.error(`❌ Individual validation failed for citation ${i + 1}:`, individualError.message);
            
            const fallbackResult = this.createFallbackResult(citation, individualError.message);
            results.push(fallbackResult);
            this.stats.failed++;
          }
          
          // Small delay between individual calls
          if (i < citationsNeedingValidation.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 200));
          }
        }
      }
    }
    
    this.stats.totalProcessed = citations.length;
    const totalTime = Math.round((Date.now() - startTime) / 1000);
    
    console.log(`🎉 Processing complete: ${citations.length} citations processed in ${totalTime}s`);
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

  // Add method to get job status
  getJobStatus() {
    return {
      ...this.stats,
      uptime: Date.now() - this.stats.startTime
    };
  }

  // Add cleanup method for better memory management
  cleanup() {
    console.log(`🧹 [JOB ${this.jobId}] Cleaning up processor resources...`);
    
    // Clear any references that might cause memory leaks
    this.stats = null;
    this.classifier = null;
    this.validator = null;
    
    console.log(`✅ [JOB ${this.jobId}] Cleanup completed`);
  }
}

