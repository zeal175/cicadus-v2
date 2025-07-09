// Fallback relationship analyzer for when AI quota is exceeded
// Uses simple keyword-based rules to determine relationships

const relationshipKeywords = {
  background: [
    'background', 'foundation', 'basis', 'fundamental', 'overview', 'survey',
    'review', 'prior work', 'previous work', 'earlier', 'established',
    'known', 'traditional', 'standard', 'conventional', 'seminal'
  ],
  methodology: [
    'method', 'approach', 'technique', 'algorithm', 'procedure', 'framework',
    'implementation', 'model', 'system', 'architecture', 'design',
    'protocol', 'process', 'mechanism', 'strategy'
  ],
  comparison: [
    'compare', 'comparison', 'versus', 'vs', 'against', 'relative to',
    'similar to', 'unlike', 'different from', 'contrast', 'alternative',
    'competing', 'outperform', 'better than', 'worse than', 'benchmark'
  ],
  builds_upon: [
    'extends', 'builds on', 'based on', 'inspired by', 'following',
    'improves', 'enhances', 'modifies', 'adapts', 'derived from',
    'built upon', 'leverages', 'utilizes', 'incorporates', 'expands'
  ],
  critique: [
    'critique', 'criticism', 'limitation', 'problem', 'issue', 'flaw',
    'weakness', 'challenge', 'shortcoming', 'drawback', 'fails',
    'incorrect', 'inadequate', 'insufficient', 'problematic'
  ],
  application: [
    'apply', 'application', 'implement', 'deployment', 'use case',
    'practical', 'practice', 'real-world', 'industry', 'production',
    'deployed', 'utilized', 'employed', 'demonstrated', 'showcase'
  ]
};

export function analyzeFallbackRelationship(context, childTitle, childAbstract) {
  console.log(`\n🔄 FALLBACK RELATIONSHIP ANALYSIS FOR USER:`);
  console.log(`   📄 Paper: "${childTitle}"`);
  console.log(`   📝 Context Length: ${context ? context.length : 0} characters`);
  console.log(`   📋 Abstract Available: ${childAbstract ? 'YES' : 'NO'}`);
  
  if (context && context.trim().length > 0) {
    const shortContext = context.length > 150 ? context.substring(0, 150) + "..." : context;
    console.log(`   📖 Context Text: "${shortContext}"`);
  }
  
  if (!context || context.trim().length === 0) {
    console.log(`   ⚠️  FALLBACK RESULT: UNKNOWN (No context available)`);
    console.log(`   🔬 Method: Fallback keyword analysis`);
    console.log(`   ═══════════════════════════════════════════`);
    return {
      relationship: {
        type: 'unknown',
        description: 'No context available for analysis',
        confidence: 'low',
        method: 'fallback'
      }
    };
  }

  const combinedText = `${context} ${childTitle} ${childAbstract}`.toLowerCase();
  const scores = {};
  
  // Calculate scores for each relationship type
  Object.entries(relationshipKeywords).forEach(([type, keywords]) => {
    scores[type] = keywords.reduce((score, keyword) => {
      const matches = (combinedText.match(new RegExp(keyword, 'g')) || []).length;
      return score + matches;
    }, 0);
  });

  // Find the type with the highest score
  const bestMatch = Object.entries(scores).reduce((best, [type, score]) => {
    return score > best.score ? { type, score } : best;
  }, { type: 'unknown', score: 0 });

  // Log scoring details for user
  console.log(`   🎯 KEYWORD SCORING RESULTS:`);
  Object.entries(scores).forEach(([type, score]) => {
    if (score > 0) {
      console.log(`      ${type.toUpperCase()}: ${score} matches`);
    }
  });
  
  // Require a minimum score to assign a relationship
  if (bestMatch.score === 0) {
    console.log(`   ⚠️  FALLBACK RESULT: UNKNOWN (No keywords matched)`);
    console.log(`   🔬 Method: Fallback keyword analysis`);
    console.log(`   ═══════════════════════════════════════════`);
    return {
      relationship: {
        type: 'unknown',
        description: 'Unable to determine relationship from available context',
        confidence: 'low',
        method: 'fallback'
      }
    };
  }

  // Determine confidence based on score
  let confidence = 'low';
  if (bestMatch.score >= 3) confidence = 'high';
  else if (bestMatch.score >= 2) confidence = 'medium';

  console.log(`   ✅ FALLBACK RESULT: ${bestMatch.type.toUpperCase()}`);
  console.log(`   🎯 Score: ${bestMatch.score} keyword matches`);
  console.log(`   📊 Confidence: ${confidence.toUpperCase()}`);
  console.log(`   🔬 Method: Fallback keyword analysis`);
  console.log(`   ═══════════════════════════════════════════`);

  return {
    relationship: {
      type: bestMatch.type,
      description: `Detected ${bestMatch.type.replace('_', ' ')} relationship based on keyword analysis (score: ${bestMatch.score})`,
      confidence,
      method: 'fallback',
      keywords_matched: bestMatch.score
    }
  };
}

// Export a wrapper function that matches the AI analyzer interface
export async function analyzeCitationRelationshipFallback(context, childTitle = '', childAbstract = '') {
  try {
    return analyzeFallbackRelationship(context, childTitle, childAbstract);
  } catch (error) {
    console.error('Fallback relationship analysis failed:', error);
    return {
      relationship: {
        type: 'unknown',
        description: 'Fallback analysis failed',
        confidence: 'low',
        method: 'fallback_error'
      }
    };
  }
} 