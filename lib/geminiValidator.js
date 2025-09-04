// Gemini validation service for citation relationship analysis
// Always provides reasoning for both confirmation and correction

import { GoogleGenerativeAI } from "@google/generative-ai";

export class GeminiValidator {
  constructor(apiKey) {
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.model = this.genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
  }

  /**
   * Validate citation classification with Gemini
   * Always provides reasoning for the relationship
   * @param {Object} citation - The citation object
   * @param {string} context - The extracted context
   * @param {Object} classification - The keyword classification result
   * @returns {Object} Validation result with reasoning
   */
  async validateClassification(citation, context, classification) {
    const prompt = this.buildValidationPrompt(citation, context, classification);
    
    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response.text();
      
      return this.parseValidationResponse(response, classification);
      
    } catch (error) {
      console.error('Gemini validation failed:', error.message);
      return this.createFallbackResult(classification, error.message);
    }
  }

  /**
   * Build the validation prompt for Gemini
   */
  buildValidationPrompt(citation, context, classification) {
    return `
You are an expert research analyst validating citation relationship classifications.

CITATION INFORMATION:
- Title: "${citation.title || 'Unknown'}"
- Authors: ${citation.authors?.join(', ') || 'Unknown'}
- Year: ${citation.year || 'Unknown'}
- Citation Marker: ${citation.citationMarker || 'Unknown'}

CONTEXT FROM PAPER:
"${context}"

KEYWORD CLASSIFICATION:
- Predicted Type: ${classification.type}
- Confidence: ${classification.confidence}
- Detected Keywords: ${classification.evidence?.join(', ') || 'None'}

INSTRUCTIONS:
1. Analyze the relationship between this citation and the main paper
2. Determine if the keyword classification is CORRECT or INCORRECT
3. Provide detailed reasoning for your decision
4. If incorrect, provide the correct relationship type with reasoning

RESPONSE FORMAT (JSON only):
{
  "isCorrect": true/false,
  "relationshipType": "correct_type",
  "confidence": 0.0-1.0,
  "reasoning": "Detailed explanation of why this classification is correct or incorrect",
  "evidence": "Specific evidence from the context that supports your decision",
  "relationshipDescription": "Clear description of how this citation relates to the main paper",
  "keyPoints": ["point1", "point2", "point3"]
}

IMPORTANT: 
- Always provide detailed reasoning for your decision
- Focus on the specific relationship shown in the context
- Be specific and detailed about how the citation is used in the paper as if you are a research analyston
- Return ONLY valid JSON, no additional text
- relationshipType should be one of the following: background, methodology, comparison, builds_upon, critique, application, unknown
`;
  }

  /**
   * Parse Gemini's validation response
   */
  parseValidationResponse(response, classification) {
    try {
      // Clean the response and extract JSON
      const cleanedResponse = response.trim();
      const jsonStart = cleanedResponse.indexOf('{');
      const jsonEnd = cleanedResponse.lastIndexOf('}') + 1;
      
      if (jsonStart === -1 || jsonEnd === 0) {
        throw new Error('No JSON found in response');
      }
      
      const jsonString = cleanedResponse.substring(jsonStart, jsonEnd);
      const parsed = JSON.parse(jsonString);
      
      // Validate required fields
      if (typeof parsed.isCorrect !== 'boolean') {
        throw new Error('Missing or invalid isCorrect field');
      }
      
      if (!parsed.relationshipType || !parsed.reasoning) {
        throw new Error('Missing required fields');
      }
      
      return {
        isCorrect: parsed.isCorrect,
        relationshipType: parsed.relationshipType,
        confidence: Math.max(0.1, Math.min(1.0, parsed.confidence || 0.8)),
        reasoning: parsed.reasoning,
        evidence: parsed.evidence || 'Gemini analysis',
        relationshipDescription: parsed.relationshipDescription || parsed.reasoning,
        keyPoints: parsed.keyPoints || [],
        method: 'gemini_validation'
      };
      
    } catch (error) {
      console.error('Failed to parse Gemini response:', error.message);
      return this.createFallbackResult(classification, `Response parsing failed: ${error.message}`);
    }
  }

  /**
   * Create fallback result when Gemini fails
   */
  createFallbackResult(classification, errorMessage) {
    return {
      isCorrect: true, // Assume keyword classification is correct
      relationshipType: classification.type,
      confidence: Math.max(0.3, classification.confidence - 0.2),
      reasoning: `Keyword classification used due to Gemini validation failure: ${errorMessage}`,
      evidence: classification.evidence || 'Keyword matching',
      relationshipDescription: classification.reason,
      keyPoints: ['Classification based on keyword analysis', 'Gemini validation unavailable'],
      method: 'fallback'
    };
  }

  /**
   * NEW: Batch validate multiple citations in a single Gemini call
   * Optimized for Gemini 2.0 Flash rate limits (2000 RPM) with 2-3 citations per call
   */
  async validateBatch(citations, contexts, classifications) {
    console.log(`🚀 Starting efficient batch validation of ${citations.length} citations...`);
    
    // Rate limit configuration for Gemini 2.0 Flash (2000 RPM)
    const BATCH_CONFIG = {
      citationsPerCall: 2, // Process 2 citations per Gemini call for optimal efficiency
      maxConcurrent: 5, // Process 5 batches simultaneously (10 citations at once)
      delayBetweenBatches: 100 // Small delay to avoid overwhelming the API
    };
    
    // Allow configuration override via environment variable
    if (process.env.GEMINI_BATCH_SIZE) {
      BATCH_CONFIG.citationsPerCall = Math.min(3, Math.max(1, parseInt(process.env.GEMINI_BATCH_SIZE)));
      console.log(`🔧 Using custom batch size: ${BATCH_CONFIG.citationsPerCall} citations per call`);
    }
    
    const results = [];
    const startTime = Date.now();
    
    // Group citations into batches for single API calls
    const citationBatches = [];
    for (let i = 0; i < citations.length; i += BATCH_CONFIG.citationsPerCall) {
      const batch = citations.slice(i, i + BATCH_CONFIG.citationsPerCall);
      const batchContexts = contexts.slice(i, i + BATCH_CONFIG.citationsPerCall);
      const batchClassifications = classifications.slice(i, i + BATCH_CONFIG.citationsPerCall);
      
      citationBatches.push({
        citations: batch,
        contexts: batchContexts,
        classifications: batchClassifications,
        startIndex: i
      });
    }
    
    console.log(`📦 Created ${citationBatches.length} batches (${BATCH_CONFIG.citationsPerCall} citations per batch)`);
    
    // Process batches in parallel groups
    for (let i = 0; i < citationBatches.length; i += BATCH_CONFIG.maxConcurrent) {
      const batchGroup = citationBatches.slice(i, i + BATCH_CONFIG.maxConcurrent);
      
      const batchNumber = Math.floor(i / BATCH_CONFIG.maxConcurrent) + 1;
      const totalBatchGroups = Math.ceil(citationBatches.length / BATCH_CONFIG.maxConcurrent);
      
      console.log(`📦 Processing batch group ${batchNumber}/${totalBatchGroups} (${batchGroup.length} batches)`);
      
      // Process batch group in parallel
      const batchPromises = batchGroup.map(async (batchData) => {
        try {
          const batchResults = await this.validateBatchSingleCall(
            batchData.citations, 
            batchData.contexts, 
            batchData.classifications,
            batchData.startIndex
          );
          return batchResults;
        } catch (error) {
          console.error(`❌ Batch validation failed for citations ${batchData.startIndex + 1}-${batchData.startIndex + batchData.citations.length}:`, error.message);
          
          // Fallback to individual processing for this batch
          return this.validateBatchFallback(
            batchData.citations, 
            batchData.contexts, 
            batchData.classifications,
            batchData.startIndex
          );
        }
      });
      
      // Wait for all batches in this group to complete
      const batchGroupResults = await Promise.all(batchPromises);
      results.push(...batchGroupResults.flat());
      
      // Progress update
      const completed = Math.min(i + BATCH_CONFIG.maxConcurrent, citationBatches.length);
      const progress = Math.round((completed / citationBatches.length) * 100);
      const elapsed = Math.round((Date.now() - startTime) / 1000);
      console.log(`📊 Progress: ${completed}/${citationBatches.length} batches (${progress}%) completed in ${elapsed}s`);
      
      // Small delay between batch groups
      if (i + BATCH_CONFIG.maxConcurrent < citationBatches.length) {
        await new Promise(resolve => setTimeout(resolve, BATCH_CONFIG.delayBetweenBatches));
      }
    }
    
    const totalTime = Math.round((Date.now() - startTime) / 1000);
    console.log(`🎉 All ${citations.length} citations validated in ${totalTime}s using efficient batching`);
    
    return results;
  }

  /**
   * NEW: Validate multiple citations in a single Gemini call
   * This is the core efficiency improvement - 2-3 citations per API call
   */
  async validateBatchSingleCall(citations, contexts, classifications, startIndex) {
    const prompt = this.buildBatchValidationPrompt(citations, contexts, classifications);
    
    try {
      console.log(`🤖 Validating ${citations.length} citations in single call: [${citations.map(c => c.citationMarker).join(', ')}]`);
      
      const result = await this.model.generateContent(prompt);
      const response = await result.response.text();
      
      const batchResults = this.parseBatchValidationResponse(response, citations, classifications);
      
      console.log(`✅ Batch validation completed for citations ${startIndex + 1}-${startIndex + citations.length}`);
      
      return batchResults.map((result, index) => ({
        citationId: citations[index].id,
        validation: result
      }));
      
    } catch (error) {
      console.error(`❌ Batch validation failed:`, error.message);
      throw error;
    }
  }

  /**
   * NEW: Build prompt for batch validation (2-3 citations at once)
   */
  buildBatchValidationPrompt(citations, contexts, classifications) {
    let prompt = `You are an expert research analyst validating citation relationship classifications for multiple citations at once.

INSTRUCTIONS:
1. Analyze the relationship between each citation and the main paper
2. Determine if the keyword classification is CORRECT or INCORRECT for each citation
3. Provide detailed reasoning for each decision
4. If incorrect, provide the correct relationship type with reasoning

CITATIONS TO ANALYZE:

`;

    citations.forEach((citation, index) => {
      const context = contexts[index];
      const classification = classifications[index];
      
      prompt += `CITATION ${index + 1}:
- Title: "${citation.title || 'Unknown'}"
- Authors: ${citation.authors?.join(', ') || 'Unknown'}
- Year: ${citation.year || 'Unknown'}
- Citation Marker: ${citation.citationMarker || 'Unknown'}

CONTEXT FROM PAPER:
"${context}"

KEYWORD CLASSIFICATION:
- Predicted Type: ${classification.type}
- Confidence: ${classification.confidence}
- Detected Keywords: ${classification.evidence?.join(', ') || 'None'}

`;
    });

    prompt += `RESPONSE FORMAT (JSON only):
{
  "results": [
    {
      "citationIndex": 0,
      "isCorrect": true/false,
      "relationshipType": "correct_type",
      "confidence": 0.0-1.0,
      "reasoning": "Detailed explanation of why this classification is correct or incorrect",
      "evidence": "Specific evidence from the context that supports your decision",
      "relationshipDescription": "Clear description of how this citation relates to the main paper",
      "keyPoints": ["point1", "point2", "point3"]
    },
    {
      "citationIndex": 1,
      "isCorrect": true/false,
      "relationshipType": "correct_type",
      "confidence": 0.0-1.0,
      "reasoning": "Detailed explanation of why this classification is correct or incorrect",
      "evidence": "Specific evidence from the context that supports your decision",
      "relationshipDescription": "Clear description of how this citation relates to the main paper",
      "keyPoints": ["point1", "point2", "point3"]
    }
  ]
}

IMPORTANT: 
- Always provide detailed reasoning for each decision
- Focus on the specific relationship shown in each context
- Be specific about how each citation is used in the paper
- Return ONLY valid JSON, no additional text
- relationshipType should be one of: background, methodology, comparison, builds_upon, critique, application, unknown
- citationIndex should match the order (0, 1, 2, etc.)`;

    return prompt;
  }

  /**
   * NEW: Parse batch validation response
   */
  parseBatchValidationResponse(response, citations, classifications) {
    try {
      // Clean the response and extract JSON
      const cleanedResponse = response.trim();
      const jsonStart = cleanedResponse.indexOf('{');
      const jsonEnd = cleanedResponse.lastIndexOf('}') + 1;
      
      if (jsonStart === -1 || jsonEnd === 0) {
        throw new Error('No JSON found in batch response');
      }
      
      const jsonString = cleanedResponse.substring(jsonStart, jsonEnd);
      const parsed = JSON.parse(jsonString);
      
      if (!parsed.results || !Array.isArray(parsed.results)) {
        throw new Error('Invalid batch response format');
      }
      
      // Validate and format each result
      return parsed.results.map((result, index) => {
        if (typeof result.isCorrect !== 'boolean') {
          throw new Error(`Missing or invalid isCorrect field for citation ${index}`);
        }
        
        if (!result.relationshipType || !result.reasoning) {
          throw new Error(`Missing required fields for citation ${index}`);
        }
        
        return {
          isCorrect: result.isCorrect,
          relationshipType: result.relationshipType,
          confidence: Math.max(0.1, Math.min(1.0, result.confidence || 0.8)),
          reasoning: result.reasoning,
          evidence: result.evidence || 'Gemini batch analysis',
          relationshipDescription: result.relationshipDescription || result.reasoning,
          keyPoints: result.keyPoints || [],
          method: 'gemini_batch_validation'
        };
      });
      
    } catch (error) {
      console.error('Failed to parse batch validation response:', error.message);
      throw error;
    }
  }

  /**
   * NEW: Fallback method for when batch validation fails
   */
  async validateBatchFallback(citations, contexts, classifications, startIndex) {
    console.log(`🔄 Using fallback individual validation for citations ${startIndex + 1}-${startIndex + citations.length}`);
    
    const results = [];
    
    for (let i = 0; i < citations.length; i++) {
      const citation = citations[i];
      const context = contexts[i];
      const classification = classifications[i];
      
      try {
        const validation = await this.validateClassification(citation, context, classification);
        results.push({
          citationId: citation.id,
          validation: validation
        });
      } catch (error) {
        console.error(`❌ Individual validation failed for citation ${startIndex + i + 1}:`, error.message);
        results.push({
          citationId: citation.id,
          validation: this.createFallbackResult(classification, error.message)
        });
      }
      
      // Small delay between individual calls
      if (i < citations.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 200));
      }
    }
    
    return results;
  }

  /**
   * Fast parallel validation for when rate limits aren't a concern
   * Use this for development or when you have higher rate limits
   */
  async validateBatchFast(citations, contexts, classifications) {
    console.log(`⚡ Starting fast parallel validation of ${citations.length} citations...`);
    
    const startTime = Date.now();
    
    // Process ALL citations simultaneously (fastest but uses more API quota)
    const allPromises = citations.map(async (citation, index) => {
      const context = contexts[index];
      const classification = classifications[index];
      
      console.log(`🤖 Starting validation ${index + 1}/${citations.length}: [${citation.citationMarker}]`);
      
      try {
        const validation = await this.validateClassification(citation, context, classification);
        console.log(`✅ Citation ${index + 1} completed`);
        
        return {
          citationId: citation.id,
          validation: validation
        };
      } catch (error) {
        console.error(`❌ Validation failed for citation ${index + 1}:`, error.message);
        return {
          citationId: citation.id,
          validation: this.createFallbackResult(classification, error.message)
        };
      }
    });
    
    const results = await Promise.all(allPromises);
    
    const totalTime = Math.round((Date.now() - startTime) / 1000);
    console.log(`🎉 All ${citations.length} citations validated in ${totalTime}s`);
    
    return results;
  }

  /**
   * Legacy sequential method (kept for backward compatibility)
   * Use validateBatch() for production or validateBatchFast() for development
   */
  async validateBatchSequential(citations, contexts, classifications) {
    console.log(`🐌 Starting sequential validation of ${citations.length} citations...`);
    
    const results = [];
    const startTime = Date.now();
    
    for (let i = 0; i < citations.length; i++) {
      const citation = citations[i];
      const context = contexts[i];
      const classification = classifications[i];
      
      console.log(`🤖 Validating citation ${i + 1}/${citations.length}: [${citation.citationMarker}]`);
      
      try {
        const validation = await this.validateClassification(citation, context, classification);
        results.push({
          citationId: citation.id,
          validation: validation
        });
        
        // Small delay between API calls
        if (i < citations.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
      } catch (error) {
        console.error(`Validation failed for citation ${i + 1}:`, error.message);
        results.push({
          citationId: citation.id,
          validation: this.createFallbackResult(classification, error.message)
        });
      }
    }
    
    const totalTime = Math.round((Date.now() - startTime) / 1000);
    console.log(`🎉 Sequential validation completed in ${totalTime}s`);
    
    return results;
  }
}