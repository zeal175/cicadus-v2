// Enhanced context extraction with multiple strategies
// This will significantly boost citation relationship success rates

const CONFIG = {
  maxContextLength: 150, // Further reduced to prevent Gemini overload
  sentencePadding: 1,    // Reduced to 1 sentence before/after
  minContextLength: 30,  // Increased minimum for meaningful context
  confidenceThreshold: 0.4,
  maxFuzzyDistance: 2,
  contextStrategies: 4,  // Reduced to most effective strategies
  maxGeminiContextLength: 100 // New: Maximum context length for Gemini validation
};

/**
 * Extract context for citations using multiple strategies 
 * Returns contexts with confidence scores for better AI analysis
 */
export async function extractCitationContexts(pdfText, citations) {
  console.log(`\n🎯 ENHANCED CONTEXT EXTRACTION:`);
  console.log(`   📄 PDF Text: ${pdfText.length.toLocaleString()} characters`);
  console.log(`   📚 Citations: ${citations.length}`);
  
  // CRITICAL FIX: Exclude reference section from context extraction
  const paperBodyText = excludeReferenceSection(pdfText);
  console.log(`   📝 Paper Body Text (excluding references): ${paperBodyText.length.toLocaleString()} characters`);
  
  const startTime = Date.now();
  const strategies = [
    extractNumberedReferences,
    extractAuthorYearReferences,
    extractFuzzyAuthorMatches,
    extractTitleMatches,
    extractKeywordBasedContexts,
    extractBracketedReferences // Keep only the most effective strategies
  ];
  
  const enrichedCitations = await Promise.all(
    citations.map(async (citation, index) => {
      const contexts = [];
      let bestContext = null;
      let highestConfidence = 0;
      
      console.log(`\n📖 Citation ${index + 1}: "${citation.title?.substring(0, 40)}..."`);
      
      // Try each strategy using paper body text (no reference section)
      for (const strategy of strategies) {
        const result = await strategy(paperBodyText, citation, index);
        if (result.context) {
          contexts.push(result);
          console.log(`   ✅ ${strategy.name}: "${result.context.substring(0, 60)}..." (conf: ${result.confidence})`);
          
          if (result.confidence > highestConfidence) {
            bestContext = result.context;
            highestConfidence = result.confidence;
          }
        } else {
          console.log(`   ❌ ${strategy.name}: No match`);
        }
      }
      
      // Enhanced context combination with size limits
      if (contexts.length > 1) {
        const combinedContext = combineContextsOptimized(contexts, citation);
        if (combinedContext) {
          bestContext = combinedContext.context;
          highestConfidence = Math.min(0.95, combinedContext.confidence);
        }
      }
      
      // Fallback: Use broader search if no context found (still using paper body only)
      if (!bestContext) {
        const fallbackContext = await extractFallbackContext(paperBodyText, citation);
        if (fallbackContext) {
          bestContext = fallbackContext.context;
          highestConfidence = fallbackContext.confidence;
        }
      }
      
      // Truncate context for Gemini validation to prevent overload
      const truncatedContext = bestContext ? truncateContextForGemini(bestContext) : null;

      return {
        ...citation,
        context: truncatedContext,
        contextConfidence: highestConfidence,
        contextsFound: contexts.length,
        originalContext: bestContext // Keep original for debugging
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
      new RegExp(`\\[${num}\\]([^\\[]{20,150})`, 'gi'), // Further reduced context size
      new RegExp(`([^.]{10,75})\\[${num}\\]([^.]{10,75})`, 'gi'), // Much smaller context
      new RegExp(`([^.]{20,100}\\[${num}\\][^.]{20,100})`, 'gi'), // Smaller context
      // NEW: Handle multiple citations in brackets
      new RegExp(`\\[([^\\]]*,\\s*)?${num}([^\\]]*,\\s*)?\\]([^\\[]{20,150})`, 'gi')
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
    new RegExp(`([^.]{15,100}${escapeRegex(firstAuthor)}[^.]*${year}[^.]{15,100})`, 'gi'), // Much smaller context
    // Et al. patterns
    new RegExp(`([^.]{15,100}${escapeRegex(firstAuthor)}\\s+et\\s+al[^.]*${year}[^.]{15,100})`, 'gi'), // Much smaller context
    // Citation in parentheses
    new RegExp(`([^.]{15,100}\\(${escapeRegex(firstAuthor)}[^)]*${year}\\)[^.]{15,100})`, 'gi'), // Much smaller context
    // Multi-citation in parentheses
    new RegExp(`([^.]{15,100}\\((?:[A-Z][a-z]+(?:,?\\s+[A-Z][a-z]+)*(?:,?\\s+and\\s+[A-Z][a-z]+)?\\s+\\d{4};?\\s*)+\\)[^.]{15,100})`, 'gi'), // Much smaller context
    // NEW: Author with initials
    new RegExp(`([^.]{15,100}${escapeRegex(firstAuthor)}[^.]*\\d{4}[^.]{15,100})`, 'gi'), // Much smaller context
    // NEW: Multiple authors with "and"
    new RegExp(`([^.]{15,100}${escapeRegex(firstAuthor)}[^.]*and\\s+[A-Z][a-z]+[^.]*${year}[^.]{15,100})`, 'gi') // Much smaller context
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
    
    // Enhanced fuzzy patterns with reduced context size
    const fuzzyPatterns = [
      // Exact match with context
      new RegExp(`([^.]{50,200}[A-Z][a-z]*${author}[^.]{50,200})`, 'gi'), // Reduced context size
      // Partial match (first 3+ characters)
      new RegExp(`([^.]{50,200}[A-Z][a-z]*${author.substring(0, Math.max(3, author.length - 1))}[^.]{50,200})`, 'gi'), // Reduced context size
      // Common misspellings
      new RegExp(`([^.]{50,200}[A-Z][a-z]*${author.replace(/[aeiou]/g, '[aeiou]')}[^.]{50,200})`, 'gi') // Reduced context size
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
    .slice(0, 3); // Reduced from 4 keywords
  
  if (keywords.length === 0) {
    return { context: null, confidence: 0 };
  }
  
  // Find contexts containing multiple keywords
  for (let i = keywords.length; i >= 2; i--) {
    const combinations = getCombinations(keywords, i);
    
    for (const combo of combinations) {
      const pattern = new RegExp(
        `([^.]{50,200}${combo.map(escapeRegex).join('[^.]{0,50}[^.]*')}[^.]{50,200})`, // Reduced context size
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
    const pattern = new RegExp(`([^.]{50,200}${escapeRegex(keyword)}[^.]{50,200})`, 'gi'); // Reduced context size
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

// Strategy 6: Bracketed references with various formats
async function extractBracketedReferences(pdfText, citation, index) {
  const patterns = [
    // [Author, Year] format
    new RegExp(`\\[([^\\]]*${citation.authors?.[0]?.split(' ').pop() || ''}[^\\]]*\\d{4}[^\\]]*)\\]([^\\[]{30,200})`, 'gi'), // Reduced context size
    // [1, 2, 3] format
    new RegExp(`\\[\\d+(?:,\\s*\\d+)*\\]([^\\[]{30,200})`, 'gi'), // Reduced context size
    // [Author et al., Year] format
    new RegExp(`\\[([^\\]]*et\\s+al[^\\]]*\\d{4}[^\\]]*)\\]([^\\[]{30,200})`, 'gi') // Reduced context size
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

// NEW: Optimized context combination with size limits
function combineContextsOptimized(contexts, citation) {
  if (contexts.length < 2) return null;
  
  // Sort by confidence
  const sortedContexts = contexts.sort((a, b) => b.confidence - a.confidence);
  
  // Take top 2 contexts only (reduced from 3)
  const topContexts = sortedContexts.slice(0, Math.min(2, contexts.length));
  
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
  
  // Combine contexts with size limit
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
  
  // If combined is too long, just use the best context
  return {
    context: uniqueContexts[0].context,
    confidence: uniqueContexts[0].confidence
  };
}

// NEW: Fallback context extraction with size limits
async function extractFallbackContext(pdfText, citation) {
  // Broader search patterns with size limits
  const patterns = [
    // Any mention of the author
    citation.authors?.[0] ? new RegExp(`([^.]{50,200}${escapeRegex(citation.authors[0].split(' ').pop())}[^.]{50,200})`, 'gi') : null, // Reduced context size
    // Any mention of the year
    citation.year ? new RegExp(`([^.]{50,200}${citation.year}[^.]{50,200})`, 'gi') : null, // Reduced context size
    // Any mention of key terms from title
    citation.title ? new RegExp(`([^.]{50,200}${citation.title.split(' ').slice(0, 2).map(escapeRegex).join('[^.]{0,30}')}[^.]{50,200})`, 'gi') : null // Reduced context size and keywords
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

// CRITICAL NEW FUNCTION: Exclude reference section from context extraction
function excludeReferenceSection(pdfText) {
  const referencePatterns = [
    /references\s*$/i,
    /bibliography\s*$/i,
    /literature\s+cited\s*$/i,
    /references\s+cited\s*$/i,
    /cited\s+references\s*$/i,
    /reference\s+list\s*$/i
  ];
  
  // Find the reference section start
  let referenceStart = -1;
  let longestMatch = 0;
  
  for (const pattern of referencePatterns) {
    const sections = pdfText.split(pattern);
    if (sections.length > 1) {
      // Find the position where references start
      const beforeRef = sections[0];
      if (beforeRef.length > longestMatch) {
        longestMatch = beforeRef.length;
        referenceStart = beforeRef.length;
      }
    }
  }
  
  // If no clear reference section found, try alternative patterns
  if (referenceStart === -1) {
    // Look for section headers with reference keywords
    const altPatterns = [
      /\n\s*references\s*\n/i,
      /\n\s*bibliography\s*\n/i,
      /\n\s*\d+\s+references\s*\n/i,
      /\n\s*references\s+\[\d+\]/i
    ];
    
    for (const pattern of altPatterns) {
      const match = pdfText.search(pattern);
      if (match !== -1 && (referenceStart === -1 || match < referenceStart)) {
        referenceStart = match;
      }
    }
  }
  
  // If still no reference section found, use the last 20% as potential reference area
  if (referenceStart === -1) {
    referenceStart = Math.floor(pdfText.length * 0.8);
    console.log(`⚠️ No clear reference section found, using last 20% of document as reference area`);
  }
  
  // Return only the paper body (everything before references)
  const paperBody = pdfText.substring(0, referenceStart);
  console.log(`📝 Excluded reference section: ${pdfText.length - paperBody.length} characters removed`);
  
  return paperBody;
}

/**
 * Truncate context to prevent Gemini overload
 * Keeps the most relevant part of the context around the citation
 */
function truncateContextForGemini(context) {
  if (!context || context.length <= CONFIG.maxGeminiContextLength) {
    return context;
  }
  
  // Try to find sentence boundaries for clean truncation
  const sentences = context.split(/[.!?]+/);
  let truncated = '';
  
  for (const sentence of sentences) {
    if ((truncated + sentence).length <= CONFIG.maxGeminiContextLength) {
      truncated += sentence + '.';
    } else {
      break;
    }
  }
  
  // If no sentences fit, truncate by character count
  if (truncated.length < 20) {
    truncated = context.substring(0, CONFIG.maxGeminiContextLength - 3) + '...';
  }
  
  console.log(`✂️ Truncated context from ${context.length} to ${truncated.length} characters`);
  return truncated.trim();
} 