// Gemini validation service for citation relationship analysis
// Always provides reasoning for both confirmation and correction

import { GoogleGenerativeAI } from "@google/generative-ai";

export class GeminiValidator {
  constructor(apiKey) {
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.model = this.genAI.getGenerativeModel({ model: "gemini-2.0-flash" });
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
- Be specific about how the citation is used in the paper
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
   * Batch validate multiple citations
   */
  async validateBatch(citations, contexts, classifications) {
    const results = [];
    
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
    
    return results;
  }
}
