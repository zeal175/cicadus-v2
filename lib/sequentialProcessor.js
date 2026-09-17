// Sequential citation processing with intelligent classification
// This replaces the old parallel architecture with a fast, reliable pipeline

import { CitationClassifier } from './citationClassifier.js';
import { GeminiValidator } from './geminiValidator.js';
import { looksLikeBibliographySpan } from './relationshipPromptContext.js';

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
   * @param {string} pdfText - The full PDF text for Gemini analysis
   * @returns {Array} Processed citations with relationship analysis
   */
  async processCitationsSequentially(citations, pdfText = '') {
    console.log(`🚀 NEW: Starting efficient batch processing for ${citations.length} citations`);
    
    const startTime = Date.now();
    const results = [];
    
    // Step 1: Send ALL citations to Gemini for validation with intelligent batching
    console.log(`🤖 Step 1: Starting Gemini validation for ALL ${citations.length} citations...`);
    
    try {
      // Use the new validateCitationsFromPDF method with intelligent batching
      const enrichedCitations = await this.validator.validateCitationsFromPDF(pdfText, citations);
      
      // Process all enriched citations
      enrichedCitations.forEach((enrichedCitation, index) => {
        const citation = citations[index];
        
        console.log(`✅ [GEMINI] Processed citation ${index + 1}/${citations.length}: ${enrichedCitation.relationshipType}`);
        
        const result = this.createResultFromEnrichedCitation(citation, enrichedCitation, null);
        results.push(result);
        
        this.stats.geminiValidated++;
      });
      
    } catch (error) {
      console.error(`❌ Gemini validation failed:`, error.message);
      
      // Fallback: Use original citations with basic data
      citations.forEach((citation, index) => {
        const fallbackResult = this.createFallbackResult(citation, error.message);
        results.push(fallbackResult);
        this.stats.failed++;
      });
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
   * Create result object from enriched citation (new Gemini validator)
   */
  createResultFromEnrichedCitation(citation, enrichedCitation, classification) {
    // Keep Crossref-resolved bibliography when present; Gemini still classifies relationship.
    const keepBibliography =
      citation.metadataEnrichment?.source &&
      citation.metadataEnrichment.source !== 'none';

    const title = keepBibliography
      ? citation.title
      : enrichedCitation.title || citation.title;
    const url = keepBibliography
      ? citation.url || enrichedCitation.url
      : enrichedCitation.url || citation.url;

    const citingQuote = String(enrichedCitation.citingQuote || "").trim();
    const extractorContext =
      citation.context ||
      enrichedCitation.context ||
      "";
    const contextFromPatterns =
      typeof enrichedCitation.patternContext === "string" &&
      enrichedCitation.patternContext.length > 20 &&
      enrichedCitation.patternContext !== "No pattern match found" &&
      enrichedCitation.patternContext !== "Author-year format"
        ? enrichedCitation.patternContext
        : "";
    const firstPatternContext = enrichedCitation.patternMatches?.[0]?.context || "";
    const context =
      (typeof extractorContext === "string" && extractorContext.trim().length >= 20
        ? extractorContext
        : "") ||
      citingQuote ||
      contextFromPatterns ||
      firstPatternContext ||
      extractorContext ||
      "";
    const evidence = citingQuote;
    const keyPoints = this.extractKeyPointsFromCitingText(citingQuote, context);

    return {
      ...citation,
      author: enrichedCitation.author,
      title,
      url,
      context,
      citingQuote,
      relationship: {
        type: enrichedCitation.relationshipType,
        description: enrichedCitation.reason,
        confidence: 0.9, // High confidence for Gemini results
        method: 'gemini_analysis',
        evidence,
        reasoning: enrichedCitation.reason,
        keyPoints,
        validated: true,
        geminiReason: enrichedCitation.reason,
        originalClassification: classification ? {
          type: classification.type,
          confidence: classification.confidence
        } : null
      }
    };
  }

  /**
   * Create result object from Gemini validation (legacy method)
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
        evidence: '',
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
   * Facts from the citing paper (quote / extractor window), not the AI reason.
   */
  extractKeyPointsFromCitingText(citingQuote, context) {
    const quote = String(citingQuote || "").replace(/\s+/g, " ").trim();
    const ctxRaw =
      typeof context === "string"
        ? context
        : context && typeof context.text === "string"
          ? context.text
          : "";
    const ctx = String(ctxRaw || "").replace(/\s+/g, " ").trim();
    const source = quote || ctx;
    if (!source || looksLikeBibliographySpan(source)) return [];

    const sentences = source
      .split(/[.!?]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 12 && !looksLikeBibliographySpan(s));

    if (sentences.length > 0) return sentences.slice(0, 3);
    return source.length > 12 ? [source.slice(0, 280)] : [];
  }

  /**
   * Print processing statistics
   */
  printProcessingStats() {
    console.log(`\n📊 SEQUENTIAL PROCESSING STATISTICS:`);
    console.log(`   📝 Total Citations: ${this.stats.totalProcessed}`);
    console.log(`   🤖 Gemini Validated: ${this.stats.geminiValidated}`);
    console.log(`   ❌ Failed (Fallback): ${this.stats.failed}`);
    console.log(`   🎯 Success Rate: ${((this.stats.totalProcessed - this.stats.failed) / this.stats.totalProcessed * 100).toFixed(1)}%`);
    console.log(`   💰 Gemini API Calls: ${this.stats.geminiValidated}`);
    console.log(`   🚀 Processing Method: Intelligent Batching (15 citations per batch, 5s cooldown)`);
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

