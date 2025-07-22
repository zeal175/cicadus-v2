// Enhanced context extraction with multiple strategies
// This will significantly boost citation relationship success rates

const CONFIG = {
  maxContextLength: 400,
  sentencePadding: 2, // sentences before/after citation
  minContextLength: 50,
  confidenceThreshold: 0.7
};

/**
 * Extract context for citations using multiple strategies
 * Returns contexts with confidence scores for better AI analysis
 */
export async function extractCitationContexts(pdfText, citations) {
  console.log(`\n🎯 ENHANCED CONTEXT EXTRACTION:`);
  console.log(`   📄 PDF Text: ${pdfText.length.toLocaleString()} characters`);
  console.log(`   📚 Citations: ${citations.length}`);
  
  const startTime = Date.now();
  const strategies = [
    extractNumberedReferences,
    extractAuthorYearReferences,
    extractFuzzyAuthorMatches,
    extractTitleMatches,
    extractKeywordBasedContexts
  ];
  
  const enrichedCitations = await Promise.all(
    citations.map(async (citation, index) => {
      const contexts = [];
      let bestContext = null;
      let highestConfidence = 0;
      
      console.log(`\n📖 Citation ${index + 1}: "${citation.title?.substring(0, 40)}..."`);
      
      // Try each strategy
      for (const strategy of strategies) {
        const result = await strategy(pdfText, citation, index);
        if (result.context) {
          contexts.push(result);
          console.log(`   ✅ ${strategy.name}: "${result.context.substring(0, 80)}..." (conf: ${result.confidence})`);
          
          if (result.confidence > highestConfidence) {
            bestContext = result.context;
            highestConfidence = result.confidence;
          }
        } else {
          console.log(`   ❌ ${strategy.name}: No match`);
        }
      }
      
      // Combine multiple contexts if available
      if (contexts.length > 1) {
        const combinedContext = contexts
          .sort((a, b) => b.confidence - a.confidence)
          .slice(0, 3) // Top 3 contexts
          .map(c => c.context)
          .join(' ... ');
        
        if (combinedContext.length <= CONFIG.maxContextLength) {
          bestContext = combinedContext;
          highestConfidence = Math.min(0.95, highestConfidence + 0.1); // Bonus for multiple sources
        }
      }
      
      return {
        ...citation,
        context: bestContext,
        contextConfidence: highestConfidence,
        contextsFound: contexts.length
      };
    })
  );
  
  const contextTime = Date.now() - startTime;
  const contextsFound = enrichedCitations.filter(c => c.context).length;
  const avgConfidence = enrichedCitations
    .filter(c => c.context)
    .reduce((sum, c) => sum + c.contextConfidence, 0) / contextsFound || 0;
  
  console.log(`\n📊 CONTEXT EXTRACTION COMPLETE:`);
  console.log(`   ⏱️  Time: ${contextTime}ms`);
  console.log(`   ✅ Success Rate: ${((contextsFound / citations.length) * 100).toFixed(1)}%`);
  console.log(`   📈 Average Confidence: ${avgConfidence.toFixed(2)}`);
  console.log(`   🎯 High Confidence (>0.7): ${enrichedCitations.filter(c => c.contextConfidence > 0.7).length}`);
  
  return enrichedCitations;
}

// Strategy 1: Numbered references [1], [2], etc.
async function extractNumberedReferences(pdfText, citation, index) {
  const possibleNumbers = [index + 1, index, citation.id];
  
  for (const num of possibleNumbers) {
    const patterns = [
      new RegExp(`\\[${num}\\]([^\\[]{50,400})`, 'gi'),
      new RegExp(`([^.]{20,200})\\[${num}\\]([^.]{20,200})`, 'gi'),
      new RegExp(`([^.]{50,300}\\[${num}\\][^.]{50,300})`, 'gi')
    ];
    
    for (const pattern of patterns) {
      const match = pdfText.match(pattern);
      if (match) {
        const context = cleanContext(match[0]);
        if (context.length >= CONFIG.minContextLength) {
          return {
            context,
            confidence: 0.9,
            method: 'numbered_reference'
          };
        }
      }
    }
  }
  
  return { context: null, confidence: 0 };
}

// Strategy 2: Author-year patterns
async function extractAuthorYearReferences(pdfText, citation) {
  if (!citation.authors?.length || !citation.year) {
    return { context: null, confidence: 0 };
  }
  
  const firstAuthor = citation.authors[0].split(' ').pop(); // Last name
  const year = citation.year.toString();
  
  const patterns = [
    // Standard author-year
    new RegExp(`([^.]{50,300}${escapeRegex(firstAuthor)}[^.]*${year}[^.]{50,300})`, 'gi'),
    // Et al. patterns
    new RegExp(`([^.]{50,300}${escapeRegex(firstAuthor)}\\s+et\\s+al[^.]*${year}[^.]{50,300})`, 'gi'),
    // Citation in parentheses
    new RegExp(`([^.]{50,300}\\(${escapeRegex(firstAuthor)}[^)]*${year}\\)[^.]{50,300})`, 'gi'),
    // NEW: Multi-citation in parentheses (e.g., (Burwell, Sample, and Racine 2017; Gordon and Seth 2024))
    new RegExp(`([^.]{50,300}\\((?:[A-Z][a-z]+(?:,?\\s+[A-Z][a-z]+)*(?:,?\\s+and\\s+[A-Z][a-z]+)?\\s+\\d{4};?\\s*)+\\)[^.]{50,300})`, 'gi')
  ];
  
  for (const pattern of patterns) {
    const match = pdfText.match(pattern);
    if (match) {
      const context = cleanContext(match[0]);
      if (context.length >= CONFIG.minContextLength) {
        return {
          context,
          confidence: 0.85,
          method: 'author_year'
        };
      }
    }
  }
  
  return { context: null, confidence: 0 };
}

// Strategy 3: Fuzzy author matching (handles spelling variations)
async function extractFuzzyAuthorMatches(pdfText, citation) {
  if (!citation.authors?.length) {
    return { context: null, confidence: 0 };
  }
  
  const authors = citation.authors.map(a => a.split(' ').pop()); // Last names
  
  for (const author of authors) {
    if (author.length < 3) continue;
    
    // Find all occurrences of similar author names
    const fuzzyPattern = new RegExp(`([^.]{100,400}[A-Z][a-z]*${author.substring(1)}[^.]{100,400})`, 'gi');
    const matches = [...pdfText.matchAll(fuzzyPattern)];
    
    for (const match of matches) {
      const context = cleanContext(match[0]);
      if (context.length >= CONFIG.minContextLength && 
          (citation.year ? context.includes(citation.year) : true)) {
        return {
          context,
          confidence: 0.7,
          method: 'fuzzy_author'
        };
      }
    }
  }
  
  return { context: null, confidence: 0 };
}

// Strategy 4: Title keyword matching
async function extractTitleMatches(pdfText, citation) {
  if (!citation.title || citation.title === 'Unknown Title') {
    return { context: null, confidence: 0 };
  }
  
  // Extract meaningful keywords from title (3+ characters, not common words)
  const commonWords = new Set(['the', 'and', 'for', 'with', 'from', 'using', 'based', 'approach', 'method', 'analysis']);
  const keywords = citation.title
    .toLowerCase()
    .split(/\s+/)
    .filter(word => word.length >= 3 && !commonWords.has(word))
    .slice(0, 3); // Top 3 keywords
  
  if (keywords.length === 0) {
    return { context: null, confidence: 0 };
  }
  
  // Find contexts containing multiple keywords
  for (let i = keywords.length; i >= 2; i--) {
    const combinations = getCombinations(keywords, i);
    
    for (const combo of combinations) {
      const pattern = new RegExp(
        `([^.]{100,400}${combo.map(escapeRegex).join('[^.]{0,50}[^.]*')}[^.]{100,400})`, 
        'gi'
      );
      
      const match = pdfText.match(pattern);
      if (match) {
        const context = cleanContext(match[0]);
        if (context.length >= CONFIG.minContextLength) {
          return {
            context,
            confidence: 0.6 + (i * 0.1), // Higher confidence for more keyword matches
            method: 'title_keywords'
          };
        }
      }
    }
  }
  
  return { context: null, confidence: 0 };
}

// Strategy 5: Keyword-based context extraction (domain-specific)
async function extractKeywordBasedContexts(pdfText, citation) {
  if (!citation.title) {
    return { context: null, confidence: 0 };
  }
  
  // Domain-specific keyword patterns
  const domainKeywords = {
    ai_ml: ['neural', 'learning', 'algorithm', 'model', 'training', 'classification'],
    nlp: ['language', 'text', 'semantic', 'parsing', 'translation', 'embedding'],
    cv: ['image', 'vision', 'detection', 'recognition', 'segmentation', 'feature'],
    systems: ['system', 'architecture', 'performance', 'scalable', 'distributed']
  };
  
  // Find domain
  let domain = null;
  let domainScore = 0;
  
  for (const [domainName, keywords] of Object.entries(domainKeywords)) {
    const score = keywords.filter(kw => 
      citation.title.toLowerCase().includes(kw) || 
      citation.abstract?.toLowerCase().includes(kw)
    ).length;
    
    if (score > domainScore) {
      domain = domainName;
      domainScore = score;
    }
  }
  
  if (!domain) {
    return { context: null, confidence: 0 };
  }
  
  // Look for contexts mentioning domain keywords
  const relevantKeywords = domainKeywords[domain];
  for (const keyword of relevantKeywords) {
    const pattern = new RegExp(`([^.]{100,400}${escapeRegex(keyword)}[^.]{100,400})`, 'gi');
    const matches = [...pdfText.matchAll(pattern)];
    
    for (const match of matches) {
      const context = cleanContext(match[0]);
      if (context.length >= CONFIG.minContextLength && 
          relevantKeywords.some(kw => context.toLowerCase().includes(kw))) {
        return {
          context,
          confidence: 0.5,
          method: 'domain_keywords'
        };
      }
    }
  }
  
  return { context: null, confidence: 0 };
}

// Helper functions
function cleanContext(context) {
  return context
    .replace(/\s+/g, ' ')
    .replace(/\[[0-9,\s-]+\]/g, '')
    .replace(/^\W+|\W+$/g, '')
    .trim();
}

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getCombinations(array, size) {
  if (size === 1) return array.map(x => [x]);
  if (size === array.length) return [array];
  
  const result = [];
  for (let i = 0; i <= array.length - size; i++) {
    const head = array[i];
    const tailCombos = getCombinations(array.slice(i + 1), size - 1);
    tailCombos.forEach(combo => result.push([head, ...combo]));
  }
  return result;
} 