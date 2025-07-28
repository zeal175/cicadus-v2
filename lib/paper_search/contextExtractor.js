// Enhanced context extraction with multiple strategies
// This will significantly boost citation relationship success rates

const CONFIG = {
  maxContextLength: 600, // Increased for better context
  sentencePadding: 3, // More sentences before/after citation
  minContextLength: 30, // Reduced for more inclusive matching
  confidenceThreshold: 0.5, // Lowered for more matches
  maxFuzzyDistance: 3, // For fuzzy string matching
  contextStrategies: 8 // Increased number of strategies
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
    extractKeywordBasedContexts,
    extractBracketedReferences, // NEW
    extractInlineCitations, // NEW
    extractSectionBasedContexts // NEW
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
      
      // Enhanced context combination
      if (contexts.length > 1) {
        const combinedContext = combineContexts(contexts, citation);
        if (combinedContext) {
          bestContext = combinedContext.context;
          highestConfidence = Math.min(0.95, combinedContext.confidence);
        }
      }
      
      // Fallback: Use broader search if no context found
      if (!bestContext) {
        const fallbackContext = await extractFallbackContext(pdfText, citation);
        if (fallbackContext) {
          bestContext = fallbackContext.context;
          highestConfidence = fallbackContext.confidence;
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
  console.log(`   ⏱️ Time: ${contextTime}ms`);
  console.log(`   🎯 Contexts Found: ${contextsFound}/${citations.length} (${(contextsFound/citations.length*100).toFixed(1)}%)`);
  console.log(`   📈 Avg Confidence: ${avgConfidence.toFixed(2)}`);
  console.log(`   ═══════════════════════════════════════════════════════════`);
  
  return enrichedCitations;
}

// Strategy 1: Numbered references [1], [2], etc.
async function extractNumberedReferences(pdfText, citation, index) {
  const possibleNumbers = [index + 1, index, citation.id];
  
  for (const num of possibleNumbers) {
    const patterns = [
      new RegExp(`\\[${num}\\]([^\\[]{50,600})`, 'gi'),
      new RegExp(`([^.]{20,300})\\[${num}\\]([^.]{20,300})`, 'gi'),
      new RegExp(`([^.]{50,400}\\[${num}\\][^.]{50,400})`, 'gi'),
      // NEW: Handle multiple citations in brackets
      new RegExp(`\\[([^\\]]*,\\s*)?${num}([^\\]]*,\\s*)?\\]([^\\[]{50,600})`, 'gi')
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

// Strategy 2: Author-year patterns (ENHANCED)
async function extractAuthorYearReferences(pdfText, citation) {
  if (!citation.authors?.length || !citation.year) {
    return { context: null, confidence: 0 };
  }
  
  const firstAuthor = citation.authors[0].split(' ').pop(); // Last name
  const year = citation.year.toString();
  
  const patterns = [
    // Standard author-year
    new RegExp(`([^.]{50,400}${escapeRegex(firstAuthor)}[^.]*${year}[^.]{50,400})`, 'gi'),
    // Et al. patterns
    new RegExp(`([^.]{50,400}${escapeRegex(firstAuthor)}\\s+et\\s+al[^.]*${year}[^.]{50,400})`, 'gi'),
    // Citation in parentheses
    new RegExp(`([^.]{50,400}\\(${escapeRegex(firstAuthor)}[^)]*${year}\\)[^.]{50,400})`, 'gi'),
    // Multi-citation in parentheses
    new RegExp(`([^.]{50,400}\\((?:[A-Z][a-z]+(?:,?\\s+[A-Z][a-z]+)*(?:,?\\s+and\\s+[A-Z][a-z]+)?\\s+\\d{4};?\\s*)+\\)[^.]{50,400})`, 'gi'),
    // NEW: Author with initials
    new RegExp(`([^.]{50,400}${escapeRegex(firstAuthor)}[^.]*\\d{4}[^.]{50,400})`, 'gi'),
    // NEW: Multiple authors with "and"
    new RegExp(`([^.]{50,400}${escapeRegex(firstAuthor)}[^.]*and\\s+[A-Z][a-z]+[^.]*${year}[^.]{50,400})`, 'gi')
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

// Strategy 3: Enhanced fuzzy author matching
async function extractFuzzyAuthorMatches(pdfText, citation) {
  if (!citation.authors?.length) {
    return { context: null, confidence: 0 };
  }
  
  const authors = citation.authors.map(a => a.split(' ').pop()); // Last names
  
  for (const author of authors) {
    if (author.length < 3) continue;
    
    // Enhanced fuzzy patterns
    const fuzzyPatterns = [
      // Exact match with context
      new RegExp(`([^.]{100,600}[A-Z][a-z]*${author}[^.]{100,600})`, 'gi'),
      // Partial match (first 3+ characters)
      new RegExp(`([^.]{100,600}[A-Z][a-z]*${author.substring(0, Math.max(3, author.length - 1))}[^.]{100,600})`, 'gi'),
      // Common misspellings
      new RegExp(`([^.]{100,600}[A-Z][a-z]*${author.replace(/[aeiou]/g, '[aeiou]')}[^.]{100,600})`, 'gi')
    ];
    
    for (const pattern of fuzzyPatterns) {
      const matches = [...pdfText.matchAll(pattern)];
      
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
  }
  
  return { context: null, confidence: 0 };
}

// Strategy 4: Enhanced title keyword matching
async function extractTitleMatches(pdfText, citation) {
  if (!citation.title || citation.title === 'Unknown Title') {
    return { context: null, confidence: 0 };
  }
  
  // Extract meaningful keywords from title (3+ characters, not common words)
  const commonWords = new Set(['the', 'and', 'for', 'with', 'from', 'using', 'based', 'approach', 'method', 'analysis', 'study', 'research', 'paper', 'work']);
  const keywords = citation.title
    .toLowerCase()
    .split(/\s+/)
    .filter(word => word.length >= 3 && !commonWords.has(word))
    .slice(0, 4); // Increased to 4 keywords
  
  if (keywords.length === 0) {
    return { context: null, confidence: 0 };
  }
  
  // Find contexts containing multiple keywords
  for (let i = keywords.length; i >= 2; i--) {
    const combinations = getCombinations(keywords, i);
    
    for (const combo of combinations) {
      const pattern = new RegExp(
        `([^.]{100,600}${combo.map(escapeRegex).join('[^.]{0,100}[^.]*')}[^.]{100,600})`, 
        'gi'
      );
      
      const match = pdfText.match(pattern);
      if (match) {
        const context = cleanContext(match[0]);
        if (context.length >= CONFIG.minContextLength) {
          return {
            context,
            confidence: 0.6 + (i * 0.1),
            method: 'title_keywords'
          };
        }
      }
    }
  }
  
  return { context: null, confidence: 0 };
}

// Strategy 5: Enhanced keyword-based context extraction
async function extractKeywordBasedContexts(pdfText, citation) {
  if (!citation.title) {
    return { context: null, confidence: 0 };
  }
  
  // Enhanced domain-specific keyword patterns
  const domainKeywords = {
    ai_ml: ['neural', 'learning', 'algorithm', 'model', 'training', 'classification', 'deep', 'machine', 'artificial', 'intelligence'],
    nlp: ['language', 'text', 'semantic', 'parsing', 'translation', 'embedding', 'natural', 'processing', 'nlp'],
    cv: ['image', 'vision', 'detection', 'recognition', 'segmentation', 'feature', 'computer', 'visual'],
    systems: ['system', 'architecture', 'performance', 'scalable', 'distributed', 'network', 'protocol'],
    data: ['data', 'database', 'query', 'storage', 'analytics', 'mining', 'warehouse'],
    security: ['security', 'privacy', 'encryption', 'authentication', 'vulnerability', 'attack', 'defense']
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
    const pattern = new RegExp(`([^.]{100,600}${escapeRegex(keyword)}[^.]{100,600})`, 'gi');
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

// NEW Strategy 6: Bracketed references with various formats
async function extractBracketedReferences(pdfText, citation, index) {
  const patterns = [
    // [Author, Year] format
    new RegExp(`\\[([^\\]]*${citation.authors?.[0]?.split(' ').pop() || ''}[^\\]]*\\d{4}[^\\]]*)\\]([^\\[]{50,400})`, 'gi'),
    // [1, 2, 3] format
    new RegExp(`\\[\\d+(?:,\\s*\\d+)*\\]([^\\[]{50,400})`, 'gi'),
    // [Author et al., Year] format
    new RegExp(`\\[([^\\]]*et\\s+al[^\\]]*\\d{4}[^\\]]*)\\]([^\\[]{50,400})`, 'gi')
  ];
  
  for (const pattern of patterns) {
    const matches = [...pdfText.matchAll(pattern)];
    
    for (const match of matches) {
      const context = cleanContext(match[0]);
      if (context.length >= CONFIG.minContextLength) {
        return {
          context,
          confidence: 0.8,
          method: 'bracketed_reference'
        };
      }
    }
  }
  
  return { context: null, confidence: 0 };
}

// NEW Strategy 7: Inline citations
async function extractInlineCitations(pdfText, citation) {
  if (!citation.authors?.length) {
    return { context: null, confidence: 0 };
  }
  
  const firstAuthor = citation.authors[0].split(' ').pop();
  const year = citation.year?.toString();
  
  const patterns = [
    // "According to Author (Year)" format
    new RegExp(`([^.]{50,400}${escapeRegex(firstAuthor)}[^.]*${year || ''}[^.]{50,400})`, 'gi'),
    // "Author et al. (Year) showed" format
    new RegExp(`([^.]{50,400}${escapeRegex(firstAuthor)}[^.]*et\\s+al[^.]*${year || ''}[^.]{50,400})`, 'gi'),
    // "Previous work by Author" format
    new RegExp(`([^.]{50,400}${escapeRegex(firstAuthor)}[^.]{50,400})`, 'gi')
  ];
  
  for (const pattern of patterns) {
    const match = pdfText.match(pattern);
    if (match) {
      const context = cleanContext(match[0]);
      if (context.length >= CONFIG.minContextLength) {
        return {
          context,
          confidence: 0.75,
          method: 'inline_citation'
        };
      }
    }
  }
  
  return { context: null, confidence: 0 };
}

// NEW Strategy 8: Section-based context extraction
async function extractSectionBasedContexts(pdfText, citation) {
  // Look for citations in specific sections like "Related Work", "Background", etc.
  const sectionPatterns = [
    /related\s+work[^.]{0,100}/gi,
    /background[^.]{0,100}/gi,
    /literature\s+review[^.]{0,100}/gi,
    /previous\s+work[^.]{0,100}/gi
  ];
  
  for (const sectionPattern of sectionPatterns) {
    const sectionMatch = pdfText.match(sectionPattern);
    if (sectionMatch) {
      const sectionStart = sectionMatch.index;
      const sectionEnd = Math.min(sectionStart + 2000, pdfText.length);
      const sectionText = pdfText.substring(sectionStart, sectionEnd);
      
      // Look for citation in this section
      if (citation.authors?.length) {
        const firstAuthor = citation.authors[0].split(' ').pop();
        const authorPattern = new RegExp(`([^.]{50,400}${escapeRegex(firstAuthor)}[^.]{50,400})`, 'gi');
        const match = sectionText.match(authorPattern);
        
        if (match) {
          const context = cleanContext(match[0]);
          if (context.length >= CONFIG.minContextLength) {
            return {
              context,
              confidence: 0.7,
              method: 'section_based'
            };
          }
        }
      }
    }
  }
  
  return { context: null, confidence: 0 };
}

// NEW: Enhanced context combination
function combineContexts(contexts, citation) {
  if (contexts.length < 2) return null;
  
  // Sort by confidence
  const sortedContexts = contexts.sort((a, b) => b.confidence - a.confidence);
  
  // Take top 2-3 contexts and combine intelligently
  const topContexts = sortedContexts.slice(0, Math.min(3, contexts.length));
  
  // Remove overlapping content
  const uniqueContexts = [];
  for (const context of topContexts) {
    const isDuplicate = uniqueContexts.some(existing => 
      similarity(existing.context, context.context) > 0.7
    );
    
    if (!isDuplicate) {
      uniqueContexts.push(context);
    }
  }
  
  if (uniqueContexts.length === 0) return null;
  
  // Combine contexts
  const combinedText = uniqueContexts
    .map(c => c.context)
    .join(' ... ');
  
  if (combinedText.length <= CONFIG.maxContextLength) {
    const avgConfidence = uniqueContexts.reduce((sum, c) => sum + c.confidence, 0) / uniqueContexts.length;
    return {
      context: combinedText,
      confidence: Math.min(0.95, avgConfidence + 0.1)
    };
  }
  
  return null;
}

// NEW: Fallback context extraction
async function extractFallbackContext(pdfText, citation) {
  // Broader search patterns
  const patterns = [
    // Any mention of the author
    citation.authors?.[0] ? new RegExp(`([^.]{100,600}${escapeRegex(citation.authors[0].split(' ').pop())}[^.]{100,600})`, 'gi') : null,
    // Any mention of the year
    citation.year ? new RegExp(`([^.]{100,600}${citation.year}[^.]{100,600})`, 'gi') : null,
    // Any mention of key terms from title
    citation.title ? new RegExp(`([^.]{100,600}${citation.title.split(' ').slice(0, 3).map(escapeRegex).join('[^.]{0,50}')}[^.]{100,600})`, 'gi') : null
  ].filter(Boolean);
  
  for (const pattern of patterns) {
    const match = pdfText.match(pattern);
    if (match) {
      const context = cleanContext(match[0]);
      if (context.length >= CONFIG.minContextLength) {
        return {
          context,
          confidence: 0.3, // Low confidence for fallback
          method: 'fallback'
        };
      }
    }
  }
  
  return null;
}

// Utility functions
function cleanContext(text) {
  return text
    .replace(/\s+/g, ' ')
    .replace(/[^\w\s.,;:()[\]{}'"-]/g, '')
    .trim();
}

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getCombinations(arr, size) {
  if (size === 1) return arr.map(item => [item]);
  
  const combinations = [];
  for (let i = 0; i <= arr.length - size; i++) {
    const head = arr[i];
    const tailCombos = getCombinations(arr.slice(i + 1), size - 1);
    for (const combo of tailCombos) {
      combinations.push([head, ...combo]);
    }
  }
  return combinations;
}

function similarity(str1, str2) {
  const longer = str1.length > str2.length ? str1 : str2;
  const shorter = str1.length > str2.length ? str2 : str1;
  
  if (longer.length === 0) return 1.0;
  
  const editDistance = levenshteinDistance(longer, shorter);
  return (longer.length - editDistance) / longer.length;
}

function levenshteinDistance(str1, str2) {
  const matrix = [];
  
  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  
  return matrix[str2.length][str1.length];
} 