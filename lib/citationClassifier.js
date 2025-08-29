// Intelligent citation relationship classifier using keyword matching
// This provides fast, reliable classification before Gemini validation

export class CitationClassifier {
  constructor() {
    // Define relationship patterns with high-confidence keywords
    this.relationshipPatterns = {
      methodology: {
        keywords: [
          'use', 'employ', 'implement', 'apply', 'adopt', 'follow', 'based on',
          'method', 'approach', 'technique', 'algorithm', 'framework', 'strategy',
          'procedure', 'process', 'workflow', 'pipeline', 'system', 'tool'
        ],
        confidence: 0.85,
        description: 'This citation provides or describes a method, approach, or technique that is used in the current work'
      },
      
      background: {
        keywords: [
          'build upon', 'extend', 'improve', 'enhance', 'advance', 'evolve',
          'foundation', 'basis', 'fundamental', 'theoretical', 'groundwork',
          'underpinning', 'cornerstone', 'base', 'root', 'origin', 'source'
        ],
        confidence: 0.80,
        description: 'This citation serves as the foundation or theoretical basis for the current work'
      },
      
      comparison: {
        keywords: [
          'compare', 'evaluate', 'benchmark', 'analyze', 'assess', 'examine',
          'versus', 'against', 'contrast', 'unlike', 'different from', 'similar to',
          'better than', 'worse than', 'outperform', 'underperform', 'superior', 'inferior'
        ],
        confidence: 0.75,
        description: 'This citation is used for comparison, evaluation, or benchmarking purposes'
      },
      
      application: {
        keywords: [
          'apply', 'deploy', 'utilize', 'leverage', 'harness', 'exploit',
          'real-world', 'practical', 'implementation', 'deployment', 'usage',
          'adoption', 'integration', 'incorporation', 'utilization'
        ],
        confidence: 0.70,
        description: 'This citation demonstrates practical application or real-world usage'
      },
      
      background: {
        keywords: [
          'background', 'context', 'overview', 'introduction', 'survey', 'review',
          'literature', 'related work', 'previous work', 'existing work', 'prior work',
          'state of the art', 'current state', 'overview', 'summary'
        ],
        confidence: 0.65,
        description: 'This citation provides background information or context for the current work'
      },
      
      critique: {
        keywords: [
          'criticize', 'critique', 'challenge', 'question', 'dispute', 'argue against',
          'limitation', 'weakness', 'drawback', 'shortcoming', 'flaw', 'issue',
          'problem', 'concern', 'disadvantage', 'negative', 'fail', 'inadequate'
        ],
        confidence: 0.70,
        description: 'This citation is critiqued, challenged, or its limitations are discussed'
      }
    };
  }

  /**
   * Classify citation relationship using keyword matching
   * @param {Object} citation - The citation object
   * @param {string} context - The extracted context sentence
   * @returns {Object} Classification result with confidence and reasoning
   */
  classifyCitation(citation, context) {
    if (!context || context.length < 20) {
      return {
        type: 'unknown',
        confidence: 0.0,
        reason: 'Insufficient context for classification',
        method: 'keyword_matching',
        needsGeminiValidation: false
      };
    }

    const normalizedContext = context.toLowerCase();
    const scores = {};
    const evidence = {};

    // Score each relationship type based on keyword matches
    for (const [type, pattern] of Object.entries(this.relationshipPatterns)) {
      let score = 0;
      const matchedKeywords = [];

      for (const keyword of pattern.keywords) {
        if (normalizedContext.includes(keyword)) {
          score += 1;
          matchedKeywords.push(keyword);
        }
      }

      // Normalize score by number of keywords
      const normalizedScore = score / pattern.keywords.length;
      scores[type] = normalizedScore * pattern.confidence;
      evidence[type] = matchedKeywords;
    }

    // Find the best matching relationship
    const bestType = Object.entries(scores).reduce((a, b) => a[1] > b[1] ? a : b);
    const [relationshipType, confidence] = bestType;

    // Determine if Gemini validation is needed
    const needsValidation = confidence < 0.7 || this.hasAmbiguousPatterns(normalizedContext);

    return {
      type: relationshipType,
      confidence: Math.round(confidence * 100) / 100,
      reason: this.generateReason(relationshipType, evidence[relationshipType], context),
      evidence: evidence[relationshipType],
      method: 'keyword_matching',
      needsGeminiValidation: needsValidation,
      alternativeTypes: this.getAlternativeTypes(scores, confidence)
    };
  }

  /**
   * Check if context has ambiguous patterns that need Gemini validation
   */
  hasAmbiguousPatterns(context) {
    const ambiguousPatterns = [
      /\b(however|but|although|despite|nevertheless)\b/i,
      /\b(may|might|could|would|should)\b/i,
      /\b(suggest|indicate|imply|hint)\b/i,
      /\b(seem|appear|look like)\b/i
    ];

    return ambiguousPatterns.some(pattern => pattern.test(context));
  }

  /**
   * Generate human-readable reason for the classification
   */
  generateReason(type, matchedKeywords, context) {
    const pattern = this.relationshipPatterns[type];
    const keywordList = matchedKeywords.slice(0, 3).join(', ');
    
    return `${pattern.description}. Detected keywords: "${keywordList}". Context: "${context.substring(0, 100)}..."`;
  }

  /**
   * Get alternative relationship types with their scores
   */
  getAlternativeTypes(scores, bestScore) {
    return Object.entries(scores)
      .filter(([_, score]) => score > bestScore * 0.7)
      .sort(([_, a], [__, b]) => b - a)
      .slice(0, 3)
      .map(([type, score]) => ({ type, confidence: Math.round(score * 100) / 100 }));
  }

  /**
   * Batch classify multiple citations
   */
  classifyBatch(citations, contexts) {
    return citations.map((citation, index) => {
      const context = contexts[index] || '';
      return {
        citationId: citation.id,
        classification: this.classifyCitation(citation, context)
      };
    });
  }
}
