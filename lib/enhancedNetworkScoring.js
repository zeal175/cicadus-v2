import { GoogleGenerativeAI } from "@google/generative-ai";
import axios from "axios";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

/**
 * Enhanced Network-Based Relevance Scoring
 * Compares abstracts with query, identifies direct/indirect connections
 */

// Main scoring function
export async function calculateNetworkRelevanceScore(paper, query, intentSignature, allPapers) {
  try {
    // Step 1: Abstract-Query Comparison
    const semanticAnalysis = await compareAbstractWithQuery(
      paper.abstract,
      query,
      intentSignature.keyTerms
    );
    
    // Step 2: Direct Connection Detection
    const directConnection = detectDirectConnection(
      paper,
      query,
      intentSignature.keyTerms,
      semanticAnalysis
    );
    
    // Step 3: Indirect Connection Detection (skip for performance, only for top papers)
    const indirectConnections = { hasFoundational: false, foundationalFor: [], buildsOn: [] };
    
    // Step 4: Network Position Score
    const networkScore = calculateNetworkPositionScore(directConnection, indirectConnections);
    
    // Step 5: Combined Score
    const finalScore = combineScores(semanticAnalysis, networkScore, paper);
    
    return {
      score: finalScore,
      connectionDistance: directConnection.isDirect ? 1 : 3,
      connectionType: directConnection.isDirect ? 'direct' : 'distant',
      directConnection,
      indirectConnections,
      semanticAnalysis
    };
  } catch (error) {
    console.error('Error in network relevance scoring:', error);
    // Fallback to simple scoring
    return fallbackScoring(paper, query, intentSignature);
  }
}

// Compare abstract with query using semantic similarity
async function compareAbstractWithQuery(abstract, query, keyTerms) {
  if (!abstract || abstract.length < 100) {
    return { similarity: 0, coverage: 0, keyTermMatches: [], specificConnections: [], relevanceExplanation: '' };
  }
  
  // Use gemini-2.5-flash for small work (abstract comparison)
  const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
  
  const prompt = `Analyze how well this research paper abstract addresses the user's query.

USER QUERY: "${query}"
KEY TERMS: ${keyTerms.join(', ')}

PAPER ABSTRACT:
"${abstract.substring(0, 2000)}"

TASK:
1. Semantic Similarity (0-100): How closely does the abstract address the query?
   - 80-100: Directly addresses the query with specific applications
   - 60-79: Strongly related, addresses core concepts
   - 40-59: Moderately related, some relevant aspects
   - 20-39: Weakly related, tangential connection
   - 0-19: Not relevant

2. Key Term Coverage: Which key terms are explicitly mentioned or discussed?

3. Specific Connections: What specific aspects of the query does this abstract address?

Return ONLY a JSON object:
{
  "similarity": <number 0-100>,
  "coverage": <number 0-100>,
  "keyTermMatches": [
    {"term": "<key term>", "presence": "explicit|discussed|implied", "relevance": <0-100>}
  ],
  "specificConnections": ["<connection 1>", "<connection 2>"],
  "relevanceExplanation": "<brief explanation>"
}`;

  try {
    const result = await model.generateContent(prompt);
    const responseText = result.response.text().trim();
    
    let analysis = {};
    try {
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        analysis = JSON.parse(jsonMatch[0]);
      }
    } catch (parseError) {
      analysis = fallbackAbstractAnalysis(abstract, query, keyTerms);
    }
    
    return {
      similarity: analysis.similarity || 0,
      coverage: analysis.coverage || 0,
      keyTermMatches: analysis.keyTermMatches || [],
      specificConnections: analysis.specificConnections || [],
      relevanceExplanation: analysis.relevanceExplanation || ''
    };
  } catch (error) {
    console.error('Error in abstract comparison:', error);
    return fallbackAbstractAnalysis(abstract, query, keyTerms);
  }
}

// Fallback rule-based analysis
function fallbackAbstractAnalysis(abstract, query, keyTerms) {
  const abstractLower = abstract.toLowerCase();
  const queryLower = query.toLowerCase();
  
  let similarity = 0;
  if (abstractLower.includes(queryLower)) {
    similarity = 90;
  } else {
    const termMatches = keyTerms.filter(term => 
      abstractLower.includes(term.toLowerCase())
    );
    similarity = (termMatches.length / keyTerms.length) * 80;
  }
  
  const keyTermMatches = keyTerms.map(term => {
    const termLower = term.toLowerCase();
    if (abstractLower.includes(termLower)) {
      return {
        term,
        presence: abstractLower.indexOf(termLower) < abstract.length * 0.3 ? 'explicit' : 'discussed',
        relevance: 80
      };
    }
    return { term, presence: 'none', relevance: 0 };
  });
  
  return {
    similarity,
    coverage: (keyTermMatches.filter(m => m.presence !== 'none').length / keyTerms.length) * 100,
    keyTermMatches,
    specificConnections: [],
    relevanceExplanation: ''
  };
}

// Detect if paper has direct connection to query
function detectDirectConnection(paper, query, keyTerms, semanticAnalysis) {
  const title = (paper.title || '').toLowerCase();
  const abstract = (paper.abstract || '').toLowerCase();
  const queryLower = query.toLowerCase();
  
  // High semantic similarity = direct connection
  if (semanticAnalysis.similarity >= 80) {
    return {
      isDirect: true,
      confidence: 'high',
      evidence: semanticAnalysis.specificConnections,
      explanation: semanticAnalysis.relevanceExplanation || 
                   `Abstract directly addresses "${query}" with ${semanticAnalysis.similarity}% similarity`
    };
  }
  
  // All key terms present with high coverage
  if (semanticAnalysis.coverage >= 80 && 
      semanticAnalysis.keyTermMatches.every(m => m.presence !== 'none')) {
    return {
      isDirect: true,
      confidence: 'high',
      evidence: semanticAnalysis.keyTermMatches.map(m => `${m.term}: ${m.presence}`),
      explanation: `All key terms (${keyTerms.join(', ')}) are discussed in detail`
    };
  }
  
  // Query appears in title or early in abstract
  if (title.includes(queryLower) || abstract.indexOf(queryLower) < 200) {
    return {
      isDirect: true,
      confidence: 'medium',
      evidence: ['Query appears in title or abstract introduction'],
      explanation: `Paper explicitly mentions "${query}"`
    };
  }
  
  // Moderate semantic similarity
  if (semanticAnalysis.similarity >= 60) {
    return {
      isDirect: true,
      confidence: 'medium',
      evidence: semanticAnalysis.specificConnections,
      explanation: `Strongly related to query with ${semanticAnalysis.similarity}% similarity`
    };
  }
  
  return {
    isDirect: false,
    confidence: 'low',
    evidence: [],
    explanation: ''
  };
}

// Calculate score based on network position
function calculateNetworkPositionScore(directConnection, indirectConnections) {
  let score = 0;
  
  // Direct connection scoring
  if (directConnection.isDirect) {
    if (directConnection.confidence === 'high') {
      score += 100;
    } else if (directConnection.confidence === 'medium') {
      score += 70;
    } else {
      score += 50;
    }
  }
  
  // Indirect connection scoring (foundational)
  if (indirectConnections.hasFoundational) {
    const foundationalBonus = Math.min(
      indirectConnections.foundationalFor.length * 20,
      60
    );
    score += foundationalBonus;
    
    if (indirectConnections.foundationalAspects?.length > 0) {
      score += 10;
    }
  }
  
  return score;
}

// Combine all scores
function combineScores(semanticScore, networkScore, paper) {
  let finalScore = 0;
  
  // Base score from network position
  finalScore += networkScore;
  
  // Semantic similarity multiplier
  const semanticMultiplier = 0.7 + (semanticScore.similarity / 100) * 0.3;
  finalScore *= semanticMultiplier;
  
  // Accessibility multiplier
  const accessibilityMultiplier = paper.hasFullText ? 1.5 : 
                                 paper.pdfUrl ? 1.3 : 
                                 paper.doi ? 1.1 : 1.0;
  finalScore *= accessibilityMultiplier;
  
  // Recency bonus
  const currentYear = new Date().getFullYear();
  const yearsOld = currentYear - (paper.year || 2020);
  const recencyBonus = networkScore > 80 ? (yearsOld <= 3 ? 15 : yearsOld <= 5 ? 10 : 5) :
                       networkScore > 50 ? (yearsOld <= 3 ? 10 : yearsOld <= 5 ? 7 : 3) :
                       (yearsOld <= 3 ? 5 : yearsOld <= 5 ? 3 : 1);
  finalScore += recencyBonus;
  
  // Minimal citation impact
  if (paper.citationCount) {
    const citationBonus = Math.min(Math.log10(paper.citationCount + 1) * 2, 10);
    finalScore += citationBonus;
  }
  
  return Math.max(0, finalScore);
}

// Fallback scoring
function fallbackScoring(paper, query, intentSignature) {
  const title = (paper.title || '').toLowerCase();
  const abstract = (paper.abstract || '').toLowerCase();
  const queryLower = query.toLowerCase();
  const keyTerms = intentSignature.keyTerms;
  
  let score = 0;
  
  // Check for query/key term matches
  if (title.includes(queryLower)) {
    score += 100;
  } else {
    const termMatches = keyTerms.filter(term => title.includes(term.toLowerCase()));
    score += (termMatches.length / keyTerms.length) * 70;
  }
  
  // Accessibility
  if (paper.hasFullText) score *= 1.5;
  else if (paper.pdfUrl) score *= 1.3;
  
  // Recency
  const yearsOld = new Date().getFullYear() - (paper.year || 2020);
  if (yearsOld <= 3) score += 10;
  
  return {
    score,
    connectionDistance: title.includes(queryLower) ? 1 : 3,
    connectionType: title.includes(queryLower) ? 'direct' : 'distant',
    directConnection: { isDirect: title.includes(queryLower), confidence: 'medium', evidence: [], explanation: '' },
    indirectConnections: { hasFoundational: false, foundationalFor: [], buildsOn: [] },
    semanticAnalysis: { similarity: 50, coverage: 50, keyTermMatches: [], specificConnections: [], relevanceExplanation: '' }
  };
}

// Generate unique reading reasons based on paper content
export async function generateUniqueReadingReasons(paper, query, intentSignature) {
  // Use gemini-2.5-pro for content generation (reading reasons)
  const model = genAI.getGenerativeModel({ model: 'gemini-2.5-pro' });
  
  const paperContent = {
    title: paper.title || '',
    abstract: paper.abstract || '',
    excerpt: paper.excerpt || null,
    year: paper.year || null,
    authors: Array.isArray(paper.authors) ? 
      paper.authors.slice(0, 3).join(', ') : 
      (paper.authors || '')
  };
  
  const excerptContent = paperContent.excerpt ? `\nPaper Excerpt (from full text):\n"${paperContent.excerpt.substring(0, 2000)}"` : '';

  const prompt = `You are a research analyst extracting SPECIFIC, CITABLE insights from a paper for a user's query. Your job is to tell the user exactly what this paper contains so they can cite it directly without reading it fully.

USER'S RESEARCH QUERY: "${query}"
Key Terms: ${intentSignature.keyTerms.join(', ')}

PAPER:
Title: "${paperContent.title}"
${paperContent.authors ? `Authors: ${paperContent.authors}` : ''}
${paperContent.year ? `Year: ${paperContent.year}` : ''}
Abstract: "${paperContent.abstract.substring(0, 1500)}"${excerptContent}

TASK: Write 1 insight paragraph (3-4 sentences, 80-150 words) that extracts SPECIFIC findings from this paper.

WHAT YOU MUST INCLUDE (pick the most relevant):
- Exact terminologies, frameworks, or models the paper introduces or uses
- Specific numbers, metrics, percentages, or benchmarks reported
- Named methods, algorithms, datasets, or architectures
- Key conclusions or findings stated by the authors
- Specific comparisons or trade-offs the paper identifies

GOOD EXAMPLES:
- "Introduces the 'Adaptive Threshold Gating' (ATG) mechanism for transformer attention, reporting a 12.3% reduction in FLOPs on ImageNet-1K while maintaining 86.4% top-1 accuracy. The authors benchmark ATG against DeiT-S and Swin-T, showing consistent gains on COCO object detection (+1.8 AP). Directly relevant to your query because it provides concrete efficiency-accuracy trade-off data you can cite for lightweight vision transformers."
- "Defines three categories of federated learning attacks: 'model poisoning', 'data poisoning', and 'inference attacks', with a taxonomy of 47 defense mechanisms across 2018-2023 literature. Reports that differential privacy defenses reduce model accuracy by 3-7% on average. You can cite the taxonomy table (Table 2) and the defense-accuracy trade-off data for your security survey."
- "Proposes the 'Spectral Residual Saliency' (SRS) metric for anomaly detection in time-series data, validated on 5 public datasets (Yahoo, NAB, KPI, AWS, Azure). Achieves F1=0.92 on the KPI dataset, outperforming SPOT and DSPOT baselines by 15%. The SRS formulation (Equation 3) and the dataset comparison (Table 4) are directly citable for your anomaly detection research."

BAD EXAMPLES (too vague -- REJECT):
- "Selected because it provides a comprehensive framework for understanding the topic."
- "Chosen for its detailed analysis that directly addresses your research needs."
- "This paper presents a novel approach that is relevant to your query."

RULES:
- Extract REAL specifics from the abstract/excerpt -- names, numbers, terms, tables, equations
- If the abstract lacks specific data, extract the exact terminology and methodology names used
- End with a sentence connecting the most citable element to the user's query
- DO NOT generalize or use filler phrases like "comprehensive", "novel", "significant"
- DO NOT write in abstract style ("In this paper...", "We propose...")

Return ONLY a JSON array with 1 string.`;

  // Retry logic for rate limits
  const maxRetries = 2;
  let lastError = null;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const result = await model.generateContent(prompt);
      const responseText = result.response.text().trim();
      
      let reasons = [];
      try {
        const jsonMatch = responseText.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          reasons = JSON.parse(jsonMatch[0]);
        } else {
          reasons = JSON.parse(responseText);
        }
      } catch (parseError) {
        reasons = responseText
          .split(/\n|•|-/)
          .map(line => line.trim())
          .filter(line => line.length > 20 && line.length < 200)
          .slice(0, 3);
      }
      
      const isAbstractLike = (text) => {
        const abstractPatterns = [
          /^in this (paper|study|work|case|article)/i,
          /^this (paper|study|work|article) (presents|proposes|examines|investigates|describes)/i,
          /^we (propose|present|demonstrate|show|introduce|develop)/i,
          /^the (paper|study|authors?) (presents?|proposes?|examines?)/i,
          /^abstract:/i,
        ];
        return abstractPatterns.some(pattern => pattern.test(text));
      };

      const isTooVague = (text) => {
        const vaguePatterns = [
          /^selected because it provides a comprehensive/i,
          /^chosen for its detailed analysis/i,
          /directly addresses your research needs/i,
        ];
        const vagueCount = vaguePatterns.filter(p => p.test(text)).length;
        // Also flag if no specific terms (numbers, capitalized method names, etc.)
        const hasSpecifics = /\d+[\.\d]*%|\d+[\.\d]*\s*(AP|F1|mAP|accuracy|FLOPs)|[A-Z]{2,}[a-z]*[-]?[A-Z]|Table \d|Figure \d|Equation \d/i.test(text);
        return vagueCount > 0 || (!hasSpecifics && text.length < 150);
      };
      
      reasons = reasons
        .filter(reason => reason && typeof reason === 'string')
        .map(reason => reason.trim())
        .filter(reason => reason.length > 80 && reason.length < 800)
        .filter(reason => !isAbstractLike(reason))
        .slice(0, 1);
      
      // Fall back if no valid reasons after filtering
      if (reasons.length === 0) {
        console.log(`⚠️ Generated reason was abstract-like, using fallback for: "${paper.title?.substring(0, 50)}..."`);
        reasons = generateFallbackReasons(paper, { query, keyTerms: intentSignature.keyTerms, intentType: intentSignature.intentType });
      }
      
      return reasons;
      
    } catch (error) {
      lastError = error;
      
      // #region agent log
      // #endregion
      
      // Check if it's a rate limit error (429)
      const isRateLimit = error.status === 429 || 
                         (error.message && error.message.includes('429')) ||
                         (error.message && error.message.includes('quota'));
      
      if (isRateLimit && attempt < maxRetries) {
        // Extract retry delay from error if available, otherwise use exponential backoff
        let retryDelay = 60000; // Default 60 seconds (more conservative)
        try {
          // Try to parse RetryInfo from error message (Google API embeds JSON in error message)
          const errorMessage = error.message || JSON.stringify(error);
          const retryInfoMatch = errorMessage.match(/"retryDelay":"(\d+)s"/);
          if (retryInfoMatch && retryInfoMatch[1]) {
            retryDelay = parseInt(retryInfoMatch[1]) * 1000; // Convert seconds to ms
            // Add buffer - use 1.5x the suggested delay
            retryDelay = Math.ceil(retryDelay * 1.5);
          } else {
            // Try errorDetails array if available
            const errorDetails = error.errorDetails || [];
            const retryInfo = errorDetails.find(d => d && (d['@type']?.includes('RetryInfo') || d.retryDelay));
            if (retryInfo?.retryDelay) {
              const delayStr = String(retryInfo.retryDelay);
              retryDelay = delayStr.includes('s') ? 
                parseInt(delayStr) * 1000 : 
                parseInt(delayStr);
              retryDelay = Math.ceil(retryDelay * 1.5); // Add buffer
            }
          }
        } catch (e) {
          // Use exponential backoff: 60s, 120s (more conservative)
          retryDelay = 60000 * (attempt + 1);
        }
        
        // Ensure minimum delay of 60 seconds for rate limits (more conservative)
        if (retryDelay < 60000) {
          retryDelay = 60000 * (attempt + 1);
        }
        
        console.warn(`Rate limit hit for reading reasons (attempt ${attempt + 1}/${maxRetries + 1}). Retrying in ${retryDelay/1000}s...`);
        // #region agent log
        // #endregion
        await new Promise(resolve => setTimeout(resolve, retryDelay));
        continue; // Retry
      }
      
      // Not a rate limit or max retries reached - use fallback
      console.error('Error generating reading reasons:', error.message || error);
      break;
    }
  }
  
  // All retries failed or non-rate-limit error - use fallback
  return generateFallbackReasons(paper, { query, keyTerms: intentSignature.keyTerms, intentType: intentSignature.intentType });
}

// Fallback reason generation - Explain what the paper discusses and how it aligns, not generic title mentions
export function generateFallbackReasons(paper, intentContext) {
  const abstract = paper.abstract || '';
  const excerpt = paper.excerpt || '';
  const query = intentContext.query || '';
  const keyTerms = intentContext.keyTerms || [];
  
  // Extract meaningful sentences from abstract/excerpt that explain what the paper discusses
  const contentSource = excerpt || abstract;
  if (!contentSource || contentSource.length < 30) {
    const title = paper.title || '';
    const yearStr = paper.year ? ` (${paper.year})` : '';
    if (title.length > 0) {
      return [`"${title}"${yearStr} -- full text not available for detailed extraction. Based on the title, this paper likely contains specific terminology and findings related to ${keyTerms[0] || 'your research topic'}. Access the full paper to extract citable data points and method details.`];
    }
    return [`Full text not available for detailed extraction. Paper metadata indicates relevance to ${keyTerms[0] || 'your research query'}. Access the full paper to identify specific findings, metrics, and terminologies you can cite.`];
  }
  
  // Extract specific, citable details from the content
  const contentLower = contentSource.toLowerCase();

  // Extract numbers and metrics
  const percentages = contentSource.match(/\d+[\.\d]*\s*%/g) || [];
  const specificNumbers = contentSource.match(/\d+[\.\d]*\s*(accuracy|F1|precision|recall|mAP|AP|AUC|BLEU|ROUGE|FLOPs|parameters|samples|subjects|patients|participants|datasets?)/gi) || [];

  // Extract capitalized terms that look like method/model names (2+ uppercase letters)
  const namedTerms = contentSource.match(/\b[A-Z][A-Za-z]*[-]?[A-Z][A-Za-z]*\b/g) || [];
  const uniqueTerms = [...new Set(namedTerms)].filter(t => t.length > 2 && !['The', 'This', 'That', 'These', 'However', 'Moreover', 'Furthermore', 'Additionally'].includes(t)).slice(0, 5);

  const title = paper.title || 'this paper';
  const year = paper.year ? ` (${paper.year})` : '';
  const primaryKeyTerm = keyTerms[0] || 'your research topic';

  // Build specifics string from what we actually found
  const specifics = [];
  if (uniqueTerms.length > 0) specifics.push(`uses/introduces ${uniqueTerms.slice(0, 3).join(', ')}`);
  if (percentages.length > 0) specifics.push(`reports metrics including ${percentages.slice(0, 2).join(' and ')}`);
  if (specificNumbers.length > 0 && percentages.length === 0) specifics.push(`reports ${specificNumbers.slice(0, 2).join(', ')}`);

  // Extract first substantive sentence from content as a concrete detail
  const sentences = contentSource.split(/(?<=[.!?])\s+/).filter(s => s.length > 40 && s.length < 200);
  const substantiveSentence = sentences.find(s => {
    const sl = s.toLowerCase();
    return !sl.startsWith('in this') && !sl.startsWith('we ') && !sl.startsWith('this paper') &&
           (sl.includes(primaryKeyTerm.toLowerCase()) || /\d/.test(s) || uniqueTerms.some(t => s.includes(t)));
  });

  let reason;
  if (specifics.length > 0) {
    reason = `This paper${year} ${specifics.join(', and ')}. ${substantiveSentence ? substantiveSentence.trim() : `Covers ${primaryKeyTerm} with specific terminology and data points that can be cited directly.`} Relevant to your query on ${primaryKeyTerm} because it provides concrete, citable details rather than general discussion.`;
  } else if (substantiveSentence) {
    reason = `From the paper${year}: "${substantiveSentence.trim()}" The paper addresses ${primaryKeyTerm} and contains specific content that can be referenced for your research.`;
  } else {
    reason = `This paper${year} discusses ${primaryKeyTerm} with content covering ${uniqueTerms.length > 0 ? uniqueTerms.join(', ') : 'relevant technical concepts'}. Review the full text for specific data points, method names, and results that you can cite directly in your work.`;
  }

  return [reason];
}

// Batch process reading reasons
export async function generateReadingReasonsForEssentialPapers(essentialPapers, query, intentSignature) {
  // Reduce batch size to avoid rate limits (process 2 at a time instead of 3)
  const BATCH_SIZE = 2;
  const batches = [];
  
  for (let i = 0; i < essentialPapers.length; i += BATCH_SIZE) {
    batches.push(essentialPapers.slice(i, i + BATCH_SIZE));
  }
  
  const papersWithReasons = [];
  let consecutiveRateLimitErrors = 0;
  const MAX_CONSECUTIVE_RATE_LIMITS = 2; // After 2 consecutive rate limit errors, use fallback for rest
  const MAX_PAPER_TIMEOUT = 30000; // 30 seconds max per paper
  
  console.log(`📋 Processing ${essentialPapers.length} papers in ${batches.length} batches of ${BATCH_SIZE}`);
  
  for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
    const batch = batches[batchIndex];
    console.log(`📦 Processing batch ${batchIndex + 1}/${batches.length} (${batch.length} papers)`);
    
    // If we've hit too many rate limits, skip AI generation for remaining papers
    if (consecutiveRateLimitErrors >= MAX_CONSECUTIVE_RATE_LIMITS) {
      console.warn(`⚠️ Too many consecutive rate limit errors (${consecutiveRateLimitErrors}). Using fallback reasons for remaining papers.`);
      for (const paper of batch) {
        papersWithReasons.push({ 
          ...paper, 
          readingReasons: generateFallbackReasons(paper, { query, keyTerms: intentSignature.keyTerms, intentType: intentSignature.intentType })
        });
      }
      continue;
    }
    
    // Process batch sequentially to avoid rate limits
    const batchResults = [];
    for (let paperIndex = 0; paperIndex < batch.length; paperIndex++) {
      const paper = batch[paperIndex];
      console.log(`  📄 Processing paper ${paperIndex + 1}/${batch.length}: "${paper.title?.substring(0, 60)}..."`);
      
      try {
        // Add timeout wrapper to prevent hanging
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Reading reasons generation timeout')), MAX_PAPER_TIMEOUT)
        );
        
        const reasonsPromise = generateUniqueReadingReasons(paper, query, intentSignature);
        const reasons = await Promise.race([reasonsPromise, timeoutPromise]);
        
        batchResults.push({ ...paper, readingReasons: reasons });
        consecutiveRateLimitErrors = 0; // Reset on success
        console.log(`  ✅ Generated reading reasons for paper ${paperIndex + 1}`);
      } catch (error) {
        // Check if it's a timeout
        if (error.message === 'Reading reasons generation timeout') {
          console.warn(`  ⏱️ Timeout generating reasons for "${paper.title?.substring(0, 60)}..." - using fallback`);
        }
        
        // Check if it's a rate limit error
        const isRateLimit = error.status === 429 || 
                           (error.message && error.message.includes('429')) ||
                           (error.message && error.message.includes('quota'));
        
        if (isRateLimit) {
          consecutiveRateLimitErrors++;
          console.warn(`  ⚠️ Rate limit error for paper ${paperIndex + 1} (consecutive: ${consecutiveRateLimitErrors})`);
        } else {
          consecutiveRateLimitErrors = 0; // Reset on non-rate-limit error
        }
        
        // Fallback already handled in generateUniqueReadingReasons, but catch here too
        console.error(`  ❌ Error generating reasons for "${paper.title?.substring(0, 60)}...":`, error.message || error);
        batchResults.push({ 
          ...paper, 
          readingReasons: generateFallbackReasons(paper, { query, keyTerms: intentSignature.keyTerms, intentType: intentSignature.intentType })
        });
      }
      
      // Add delay between papers to avoid rate limits (gemini-2.5-pro has rate limits)
      if (paperIndex < batch.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 2000)); // 2 seconds between papers (conservative)
      }
    }
    
    papersWithReasons.push(...batchResults);
    console.log(`✅ Batch ${batchIndex + 1}/${batches.length} completed`);
    
    // Longer delay between batches to ensure we stay under rate limits
    if (batchIndex < batches.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 5000)); // 5 seconds between batches
    }
  }
  
  console.log(`✅ All reading reasons generated for ${papersWithReasons.length} papers`);
  return papersWithReasons;
}

// Generate action items for each paper using AI for more substantial guidance
export async function generateActionItems(paper, query, intentSignature, position) {
  const priority = position === 1 ? 'highest' : position <= 3 ? 'high' : 'medium';
  
  try {
    // Use gemini-2.5-pro for content generation (action items)
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-pro' });
    
    const paperContent = {
      title: paper.title || '',
      abstract: paper.abstract || '',
      excerpt: paper.excerpt || null,
      year: paper.year || null
    };
    
    const prompt = `You are providing concise, actionable guidance on how to use a research paper in the user's research.

USER'S RESEARCH INTENT:
Query: "${query}"
Key Terms: ${intentSignature.keyTerms.join(', ')}
Intent Type: ${intentSignature.intentType}
Reading Position: ${position === 1 ? 'First paper (start here)' : position <= 3 ? `Paper ${position} (high priority)` : `Paper ${position} (additional context)`}

PAPER TO USE:
Title: "${paperContent.title}"
${paperContent.year ? `Year: ${paperContent.year}` : ''}
Abstract: "${paperContent.abstract.substring(0, 2000)}"
${paperContent.excerpt ? `Relevant Excerpt: "${paperContent.excerpt.substring(0, 1000)}"` : ''}

TASK:
Generate concise, specific guidance (1-2 sentences, 30-80 words) that tells the user EXACTLY how to use this paper. Be brief but valuable:

1. **Primary action**: Start with the main use case - "**Cite as foundational**", "**Read section X**", "**Use method Y**"
2. **Specific justification**: Include one concrete reason why (specific section, method, or finding that addresses their query)

CRITICAL: Every word must add value. Be concise but credible.

Format with markdown for emphasis and proper line breaks:
- Use **bold** for action verbs (Cite, Read, Use, Focus on)
- Use **bold** for specific sections or methods
- Use double line breaks (blank line) to separate distinct points or sections
- Each distinct point should be on its own line with proper spacing

Example format with proper breaks:
"**Cite as foundational** - The paper's methodology in section 3 directly addresses your question about [key term] with [specific method].

**Read section 4** on [specific method] because it demonstrates [specific finding] that relates to your [key term] query."

IMPORTANT: If you have multiple distinct points, separate them with a blank line (double newline). This creates visual separation between different instructions.

Return ONLY the guidance text (1-2 sentences per point, 30-80 words total) with markdown formatting and proper line breaks (use blank lines between distinct points), nothing else. Be concise, specific, and actionable.`;
    
    const result = await model.generateContent(prompt);
    const instruction = result.response.text().trim();
    
    // Extract suggested sections from the instruction or infer from paper type
    const title = (paperContent.title || '').toLowerCase();
    let sections = ['introduction', 'methodology', 'results', 'conclusion'];
    
    if (title.includes('survey') || title.includes('review')) {
      sections = ['introduction', 'literature review', 'conclusion', 'future work'];
    } else if (title.includes('method') || title.includes('approach')) {
      sections = ['methodology', 'implementation', 'evaluation', 'results'];
    } else if (title.includes('case study') || title.includes('application')) {
      sections = ['introduction', 'case study', 'results', 'discussion'];
    }
    
    return [{
      type: intentSignature.intentType || 'specific_topic',
      instruction: instruction.length > 50 ? instruction : generateFallbackAction(paper, query, intentSignature, position),
      priority,
      sections: sections
    }];
    
  } catch (error) {
    console.warn(`Failed to generate AI action items for paper "${paper.title}", using fallback:`, error.message);
    return [generateFallbackAction(paper, query, intentSignature, position)];
  }
}

// Fallback action item generation
function generateFallbackAction(paper, query, intentSignature, position) {
  const title = (paper.title || '').toLowerCase();
  const priority = position === 1 ? 'highest' : position <= 3 ? 'high' : 'medium';
  
  let instruction, sections;
  
  if (title.includes('survey') || title.includes('review')) {
    instruction = `${position === 1 ? 'Start here' : 'Then read this'}: Read the introduction and conclusion sections to understand the ${intentSignature.keyTerms[0]} landscape. Pay attention to how the paper synthesizes existing research and identifies key trends or gaps.`;
    sections = ['introduction', 'conclusion', 'future work'];
  } else if (title.includes('method') || title.includes('approach') || title.includes('technique')) {
    instruction = `Focus on the methodology section - extract the ${intentSignature.keyTerms[0]} approach for your work. Study the technical details, implementation steps, and how the method addresses the core challenges.`;
    sections = ['methodology', 'implementation', 'results'];
  } else {
    instruction = `Read the core content sections that address ${intentSignature.keyTerms.slice(0, 2).join(' and ')}. Start with the introduction to understand the paper's contribution, then focus on the main sections that directly relate to your research query.`;
    sections = ['introduction', 'main content', 'conclusion'];
  }
  
  return [{
    type: intentSignature.intentType || 'specific_topic',
    instruction,
    priority,
    sections
  }];
}

/**
 * Citation Network Analysis
 * Analyzes backward (references) and forward (citations) connections
 * to discover relevant papers through citation networks
 */

// Fetch backward citations (what this paper cites) - from multiple official sources
async function fetchBackwardCitations(paper) {
  const allReferences = [];
  
  try {
    // Get paper ID (prefer DOI, then arXiv ID, then Semantic Scholar ID)
    let paperId = paper.doi || paper.arxivId || paper.paperId || paper.id;
    let doi = paper.doi;
    
    if (!paperId) {
      // Try to extract from URL
      if (paper.url) {
        const arxivMatch = paper.url.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
        if (arxivMatch) {
          paperId = arxivMatch[1];
        } else if (paper.url.includes('doi.org')) {
          paperId = paper.url.split('doi.org/')[1];
          doi = paperId;
        }
      }
    }
    
    if (!paperId) {
      return [];
    }
    
    // 1. Try Semantic Scholar (for arXiv and DOI)
    if (/^\d{4}\.\d{4,5}(v\d+)?$/.test(paperId)) {
      // arXiv ID
      try {
        const response = await axios.get(
          `https://api.semanticscholar.org/graph/v1/paper/ARXIV:${paperId}/references`,
          {
            params: { limit: 20, fields: 'title,abstract,year,authors,url,doi' },
            timeout: 5000
          }
        );
        if (response.data?.data) {
          const refs = response.data.data.map(ref => ({ ...(ref.paper || ref), source: 'semantic_scholar' }));
          allReferences.push(...refs);
        }
      } catch (error) {
        console.log(`⚠️ Semantic Scholar backward citations failed for ${paperId}:`, error.message);
      }
    } else if (doi || paperId.startsWith('10.')) {
      // DOI - URL encode the DOI properly
      const doiToUse = encodeURIComponent(doi || paperId);
      try {
        const response = await axios.get(
          `https://api.semanticscholar.org/graph/v1/paper/DOI:${doiToUse}/references`,
          {
            params: { limit: 20, fields: 'title,abstract,year,authors,url,doi' },
            timeout: 5000
          }
        );
        if (response.data?.data) {
          const refs = response.data.data.map(ref => ({ ...(ref.paper || ref), source: 'semantic_scholar' }));
          allReferences.push(...refs);
        }
      } catch (error) {
        // Try without encoding if encoding fails
        try {
          const doiPlain = doi || paperId;
          const response = await axios.get(
            `https://api.semanticscholar.org/graph/v1/paper/${doiPlain}/references`,
            {
              params: { limit: 20, fields: 'title,abstract,year,authors,url,doi' },
              timeout: 5000
            }
          );
          if (response.data?.data) {
            const refs = response.data.data.map(ref => ({ ...(ref.paper || ref), source: 'semantic_scholar' }));
            allReferences.push(...refs);
          }
        } catch (error2) {
          console.log(`⚠️ Semantic Scholar backward citations failed for DOI ${doi || paperId}:`, error2.message);
        }
      }
    }
    
    // 2. Try CrossRef for official references (if we have DOI)
    if (doi || (paperId.startsWith('10.') && !/^\d{4}\.\d{4,5}(v\d+)?$/.test(paperId))) {
      const doiToUse = doi || paperId;
      try {
        const response = await axios.get(
          `https://api.crossref.org/works/${doiToUse}`,
          {
            params: { mailto: 'research@cicadus.ai' },
            timeout: 5000,
            headers: {
              'User-Agent': 'Cicadus-Research/1.0 (https://cicadus.ai)'
            }
          }
        );
        
        if (response.data?.message?.reference) {
          const crossrefRefs = response.data.message.reference.map(ref => {
            // Handle author field - it might be an array, single object, or not exist
            let authors = [];
            if (ref.author) {
              if (Array.isArray(ref.author)) {
                authors = ref.author.map(a => ({
                  name: `${a.given || ''} ${a.family || ''}`.trim(),
                  family: a.family,
                  given: a.given
                }));
              } else if (typeof ref.author === 'object') {
                // Single author object
                authors = [{
                  name: `${ref.author.given || ''} ${ref.author.family || ''}`.trim(),
                  family: ref.author.family,
                  given: ref.author.given
                }];
              }
            }
            
            return {
              title: ref['article-title'] || ref['journal-title'] || ref.unstructured || 'Unknown',
              year: ref.year || null,
              authors: authors,
              doi: ref.DOI || null,
              source: 'crossref_official'
            };
          });
          allReferences.push(...crossrefRefs);
        }
      } catch (error) {
        console.log(`⚠️ CrossRef official references failed for ${doiToUse}:`, error.message);
      }
    }
    
    // 3. Try OpenAlex for references (if we have DOI or title)
    if (doi || paper.title) {
      try {
        // OpenAlex DOI format: https://doi.org/10.1016/j.scr.2023.103253
        const openAlexQuery = doi 
          ? `https://api.openalex.org/works/https://doi.org/${doi}`
          : `https://api.openalex.org/works?search=${encodeURIComponent(paper.title)}&per_page=1`;
        
        const response = await axios.get(openAlexQuery, { timeout: 5000 });
        const work = response.data?.results?.[0] || response.data;
        
        if (work?.referenced_works) {
          // Fetch details for referenced works (keep small to limit fan-out API calls)
          const refIds = work.referenced_works.slice(0, 8).map(id => id.replace('https://openalex.org/', ''));
          const refPromises = refIds.map(id => 
            axios.get(`https://api.openalex.org/works/${id}`, { timeout: 3000 }).catch(() => null)
          );
          const refResults = await Promise.all(refPromises);
          
          const openAlexRefs = refResults
            .filter(r => r?.data)
            .map(r => ({
              title: r.data.title || 'Unknown',
              year: r.data.publication_year || null,
              authors: r.data.authorships?.map(a => ({
                name: a.author?.display_name || 'Unknown'
              })) || [],
              doi: r.data.doi || null,
              url: r.data.primary_location?.landing_page_url || r.data.id,
              source: 'openalex_official'
            }));
          allReferences.push(...openAlexRefs);
        }
      } catch (error) {
        console.log(`⚠️ OpenAlex references failed:`, error.message);
      }
    }
    
    // Deduplicate by DOI or title
    const uniqueRefs = [];
    const seen = new Set();
    
    for (const ref of allReferences) {
      const key = ref.doi || ref.title?.toLowerCase() || '';
      if (key && !seen.has(key)) {
        seen.add(key);
        uniqueRefs.push(ref);
      }
    }
    
    return uniqueRefs;
  } catch (error) {
    console.log(`⚠️ Error fetching backward citations:`, error.message);
    return [];
  }
}

// Fetch forward citations (what cites this paper) - "cited by" from multiple official sources
async function fetchForwardCitations(paper) {
  const allCitations = [];
  
  try {
    let paperId = paper.doi || paper.arxivId || paper.paperId || paper.id;
    let doi = paper.doi;
    
    if (!paperId) {
      if (paper.url) {
        const arxivMatch = paper.url.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
        if (arxivMatch) {
          paperId = arxivMatch[1];
        } else if (paper.url.includes('doi.org')) {
          paperId = paper.url.split('doi.org/')[1];
          doi = paperId;
        }
      }
    }
    
    if (!paperId) {
      return [];
    }
    
    // 1. Try Semantic Scholar for "cited by"
    if (/^\d{4}\.\d{4,5}(v\d+)?$/.test(paperId)) {
      // arXiv ID
      try {
        const response = await axios.get(
          `https://api.semanticscholar.org/graph/v1/paper/ARXIV:${paperId}/citations`,
          {
            params: { limit: 20, fields: 'title,abstract,year,authors,url,doi' },
            timeout: 5000
          }
        );
        if (response.data?.data) {
          const citations = response.data.data.map(cit => ({ 
            ...(cit.citingPaper || cit), 
            source: 'semantic_scholar' 
          }));
          allCitations.push(...citations);
        }
      } catch (error) {
        console.log(`⚠️ Semantic Scholar forward citations failed for ${paperId}:`, error.message);
      }
    } else if (doi || paperId.startsWith('10.')) {
      // DOI - URL encode the DOI properly
      const doiToUse = encodeURIComponent(doi || paperId);
      try {
        const response = await axios.get(
          `https://api.semanticscholar.org/graph/v1/paper/DOI:${doiToUse}/citations`,
          {
            params: { limit: 20, fields: 'title,abstract,year,authors,url,doi' },
            timeout: 5000
          }
        );
        if (response.data?.data) {
          const citations = response.data.data.map(cit => ({ 
            ...(cit.citingPaper || cit), 
            source: 'semantic_scholar' 
          }));
          allCitations.push(...citations);
        }
      } catch (error) {
        // Try without encoding if encoding fails
        try {
          const doiPlain = doi || paperId;
          const response = await axios.get(
            `https://api.semanticscholar.org/graph/v1/paper/${doiPlain}/citations`,
            {
              params: { limit: 20, fields: 'title,abstract,year,authors,url,doi' },
              timeout: 5000
            }
          );
          if (response.data?.data) {
            const citations = response.data.data.map(cit => ({ 
              ...(cit.citingPaper || cit), 
              source: 'semantic_scholar' 
            }));
            allCitations.push(...citations);
          }
        } catch (error2) {
          console.log(`⚠️ Semantic Scholar forward citations failed for DOI ${doi || paperId}:`, error2.message);
        }
      }
    }
    
    // 2. Try CrossRef for official "cited by" count and list
    if (doi || (paperId.startsWith('10.') && !/^\d{4}\.\d{4,5}(v\d+)?$/.test(paperId))) {
      const doiToUse = doi || paperId;
      try {
        // First get the work to find citing works
        const workResponse = await axios.get(
          `https://api.crossref.org/works/${doiToUse}`,
          {
            params: { mailto: 'research@cicadus.ai' },
            timeout: 5000,
            headers: {
              'User-Agent': 'Cicadus-Research/1.0 (https://cicadus.ai)'
            }
          }
        );
        
        const citedByCount = workResponse.data?.message?.['is-referenced-by-count'] || 0;
        
        if (citedByCount > 0) {
          // Try to get citing works (this may require additional API calls)
          try {
            const citingResponse = await axios.get(
              `https://api.crossref.org/works`,
              {
                params: {
                  filter: `references:${doiToUse}`,
                  rows: 20,
                  mailto: 'research@cicadus.ai'
                },
                timeout: 5000,
                headers: {
                  'User-Agent': 'Cicadus-Research/1.0 (https://cicadus.ai)'
                }
              }
            );
            
            if (citingResponse.data?.message?.items) {
              const crossrefCitations = citingResponse.data.message.items.map(item => ({
                title: Array.isArray(item.title) ? item.title[0] : item.title || 'Unknown',
                year: item['published-print']?.['date-parts']?.[0]?.[0] || 
                      item['published-online']?.['date-parts']?.[0]?.[0] || null,
                authors: item.author?.map(a => ({
                  name: `${a.given || ''} ${a.family || ''}`.trim(),
                  family: a.family,
                  given: a.given
                })) || [],
                doi: item.DOI || null,
                url: item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : null),
                source: 'crossref_official_cited_by'
              }));
              allCitations.push(...crossrefCitations);
            }
          } catch (error) {
            console.log(`⚠️ CrossRef citing works fetch failed:`, error.message);
          }
        }
      } catch (error) {
        console.log(`⚠️ CrossRef cited by failed for ${doiToUse}:`, error.message);
      }
    }
    
    // 3. Try OpenAlex for "cited by" (if we have DOI or title)
    if (doi || paper.title) {
      try {
        // OpenAlex DOI format: https://doi.org/10.1016/j.scr.2023.103253
        const openAlexQuery = doi 
          ? `https://api.openalex.org/works/https://doi.org/${doi}`
          : `https://api.openalex.org/works?search=${encodeURIComponent(paper.title)}&per_page=1`;
        
        const response = await axios.get(openAlexQuery, { timeout: 5000 });
        const work = response.data?.results?.[0] || response.data;
        
        if (work?.cited_by_count > 0 && work?.cited_by_api_url) {
          try {
            const citedByResponse = await axios.get(work.cited_by_api_url, {
              params: { per_page: 20 },
              timeout: 5000
            });
            
            if (citedByResponse.data?.results) {
              const openAlexCitations = citedByResponse.data.results.map(citing => ({
                title: citing.title || 'Unknown',
                year: citing.publication_year || null,
                authors: citing.authorships?.map(a => ({
                  name: a.author?.display_name || 'Unknown'
                })) || [],
                doi: citing.doi || null,
                url: citing.primary_location?.landing_page_url || citing.id,
                source: 'openalex_official_cited_by'
              }));
              allCitations.push(...openAlexCitations);
            }
          } catch (error) {
            console.log(`⚠️ OpenAlex cited by fetch failed:`, error.message);
          }
        }
      } catch (error) {
        console.log(`⚠️ OpenAlex cited by failed:`, error.message);
      }
    }
    
    // Deduplicate by DOI or title
    const uniqueCitations = [];
    const seen = new Set();
    
    for (const cit of allCitations) {
      const key = cit.doi || cit.title?.toLowerCase() || '';
      if (key && !seen.has(key)) {
        seen.add(key);
        uniqueCitations.push(cit);
      }
    }
    
    return uniqueCitations;
  } catch (error) {
    console.log(`⚠️ Error fetching forward citations:`, error.message);
    return [];
  }
}

// Analyze if a citation is relevant to the query
async function analyzeCitationRelevance(citation, query, intentSignature) {
  try {
    const title = citation.title || '';
    const abstract = citation.abstract || '';
    
    if (!title && !abstract) {
      return { relevant: false, score: 0 };
    }
    
    // Quick keyword check first
    const queryLower = query.toLowerCase();
    const keyTerms = intentSignature.keyTerms || [];
    const titleLower = title.toLowerCase();
    const abstractLower = (abstract || '').toLowerCase();
    
    // Check if key terms appear
    const keyTermMatches = keyTerms.filter(term => 
      titleLower.includes(term.toLowerCase()) || 
      abstractLower.includes(term.toLowerCase())
    );
    
    if (keyTermMatches.length === 0 && !titleLower.includes(queryLower.split(' ')[0])) {
      return { relevant: false, score: 0 };
    }
    
    // Use AI for semantic comparison (lightweight)
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
    const prompt = `Quickly assess if this paper is relevant to the query.

Query: "${query}"
Key Terms: ${keyTerms.join(', ')}

Paper Title: "${title}"
Abstract: "${abstract.substring(0, 500)}"

Return ONLY a JSON object:
{
  "relevant": true/false,
  "score": 0-100,
  "reason": "brief explanation"
}`;

    try {
      const result = await model.generateContent(prompt);
      const responseText = result.response.text().trim();
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const analysis = JSON.parse(jsonMatch[0]);
        return {
          relevant: analysis.relevant || false,
          score: analysis.score || 0,
          reason: analysis.reason || ''
        };
      }
    } catch (error) {
      // Fallback to keyword-based scoring
      const keywordScore = (keyTermMatches.length / keyTerms.length) * 80;
      return {
        relevant: keywordScore > 40,
        score: keywordScore,
        reason: `Matches ${keyTermMatches.length} key terms`
      };
    }
    
    return { relevant: false, score: 0 };
  } catch (error) {
    console.log(`⚠️ Error analyzing citation relevance:`, error.message);
    return { relevant: false, score: 0 };
  }
}

// Discover relevant papers from citation networks
export async function discoverPapersFromCitationNetworks(
  relevantPapers,
  query,
  intentSignature,
  existingPapers,
  jobId = null, // Optional jobId for cancellation checks
  maxTimeMs = 2 * 60 * 1000 // 2 minutes max
) {
  const startTime = Date.now();
  console.log(`🔍 Discovering papers from citation networks of ${relevantPapers.length} relevant papers...`);
  
  const discoveredPapers = new Map(); // Use Map to avoid duplicates
  const existingPaperIds = new Set(
    existingPapers.map(p => 
      p.doi || p.arxivId || p.paperId || p.id || p.url
    ).filter(Boolean)
  );
  
  // Keep discovery light: few seed papers × few refs/cites each × relevance LLM per edge
  const MAX_SEED_PAPERS = 3;
  const MAX_CITATIONS_PER_PAPER = 5;
  const topPapers = relevantPapers.slice(0, MAX_SEED_PAPERS);
  
  // Helper to check if we should stop
  const shouldStop = () => {
    const elapsed = Date.now() - startTime;
    if (elapsed > maxTimeMs) {
      console.log(`⏱️ Citation network discovery timeout after ${elapsed}ms`);
      return true;
    }
    return false;
  };
  
  // Helper to check if job is cancelled (if jobId provided)
  const checkCancelled = async () => {
    if (!jobId) return false;
    try {
      // Import supabase client dynamically to avoid circular dependencies
      const { createClient } = await import("@supabase/supabase-js");
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!supabaseUrl || !supabaseKey) return false;
      
      const supabaseAdmin = createClient(supabaseUrl, supabaseKey);
      const { data, error } = await supabaseAdmin
        .from('citation_jobs')
        .select('status')
        .eq('id', jobId)
        .single();
      
      if (error || !data) return false;
      return data.status === 'cancelled';
    } catch (error) {
      // If check fails, continue processing (don't block on cancellation check errors)
      return false;
    }
  };
  
  for (let paperIndex = 0; paperIndex < topPapers.length; paperIndex++) {
    const paper = topPapers[paperIndex];
    
    // Check timeout and cancellation before processing each paper
    if (shouldStop()) {
      console.log(`⏱️ Stopping citation discovery due to timeout`);
      break;
    }
    
    if (await checkCancelled()) {
      console.log(`🛑 Stopping citation discovery - job cancelled`);
      break;
    }
    
    try {
      console.log(`  📄 Processing paper ${paperIndex + 1}/${topPapers.length}: "${paper.title?.substring(0, 50)}"`);
      
      // Fetch backward citations (what this paper cites) - from official sources
      const backwardCitations = await fetchBackwardCitations(paper);
      const backwardSources = [...new Set(backwardCitations.map(c => c.source).filter(Boolean))];
      console.log(`  📚 Found ${backwardCitations.length} backward citations (references) from: ${backwardSources.join(', ') || 'various sources'}`);
      
      // Fetch forward citations (what cites this paper) - "cited by" from official sources
      const forwardCitations = await fetchForwardCitations(paper);
      const forwardSources = [...new Set(forwardCitations.map(c => c.source).filter(Boolean))];
      console.log(`  📖 Found ${forwardCitations.length} forward citations (cited by) from: ${forwardSources.join(', ') || 'various sources'}`);
      
      // No citation edges from any source — abort rest of citation-network discovery for this job
      if (backwardCitations.length === 0 && forwardCitations.length === 0) {
        console.log(
          `  🛑 No backward or forward citations for this seed; aborting citation network discovery`
        );
        break;
      }
      
      // Analyze backward citations (reduced limit)
      const backwardToAnalyze = backwardCitations.slice(0, MAX_CITATIONS_PER_PAPER);
      for (let i = 0; i < backwardToAnalyze.length; i++) {
        if (shouldStop() || await checkCancelled()) break;
        
        const citation = backwardToAnalyze[i];
        const citationId = citation.doi || citation.paperId || citation.id || citation.url;
        if (!citationId || existingPaperIds.has(citationId)) {
          continue;
        }
        
        try {
          const relevance = await analyzeCitationRelevance(citation, query, intentSignature);
          if (relevance.relevant && relevance.score > 50) {
            // Format citation as paper object
            const arxivId = /^\d{4}\.\d{4,5}(v\d+)?$/.test(citation.paperId) ? citation.paperId : null;
            const url = citation.url || (arxivId ? `https://arxiv.org/abs/${arxivId}` : null);
            
            const discoveredPaper = {
              title: citation.title || 'Unknown',
              abstract: citation.abstract || '',
              year: citation.year || null,
              authors: citation.authors?.map(a => a.name || a) || [],
              author: citation.authors?.map(a => a.name || a).join(', ') || '',
              doi: citation.doi || null,
              arxivId: arxivId,
              paperId: citation.paperId || null,
              url: url,
              link: url,
              source: 'citation_network',
              citationSource: citation.source || 'unknown',
              discoveredFrom: paper.title,
              discoveryType: 'backward_citation',
              citationRelevanceScore: relevance.score,
              hasFullText: false,
              pdfUrl: arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : null
            };
            
            discoveredPapers.set(citationId, discoveredPaper);
            existingPaperIds.add(citationId);
          }
        } catch (error) {
          console.warn(`  ⚠️ Error analyzing backward citation:`, error.message);
        }
        
        // Small delay to avoid rate limits
        if (i < backwardToAnalyze.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }
      
      // Analyze forward citations (reduced limit)
      const forwardToAnalyze = forwardCitations.slice(0, MAX_CITATIONS_PER_PAPER);
      for (let i = 0; i < forwardToAnalyze.length; i++) {
        if (shouldStop() || await checkCancelled()) break;
        
        const citation = forwardToAnalyze[i];
        const citationId = citation.doi || citation.paperId || citation.id || citation.url;
        if (!citationId || existingPaperIds.has(citationId)) {
          continue;
        }
        
        try {
          const relevance = await analyzeCitationRelevance(citation, query, intentSignature);
          if (relevance.relevant && relevance.score > 50) {
            const arxivId = /^\d{4}\.\d{4,5}(v\d+)?$/.test(citation.paperId) ? citation.paperId : null;
            const url = citation.url || (arxivId ? `https://arxiv.org/abs/${arxivId}` : null);
            
            const discoveredPaper = {
              title: citation.title || 'Unknown',
              abstract: citation.abstract || '',
              year: citation.year || null,
              authors: citation.authors?.map(a => a.name || a) || [],
              author: citation.authors?.map(a => a.name || a).join(', ') || '',
              doi: citation.doi || null,
              arxivId: arxivId,
              paperId: citation.paperId || null,
              url: url,
              link: url,
              source: 'citation_network',
              citationSource: citation.source || 'unknown',
              discoveredFrom: paper.title,
              discoveryType: 'forward_citation',
              citationRelevanceScore: relevance.score,
              hasFullText: false,
              pdfUrl: arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : null
            };
            
            discoveredPapers.set(citationId, discoveredPaper);
            existingPaperIds.add(citationId);
          }
        } catch (error) {
          console.warn(`  ⚠️ Error analyzing forward citation:`, error.message);
        }
        
        // Small delay to avoid rate limits
        if (i < forwardToAnalyze.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }
      
      // Delay between papers to respect rate limits
      if (paperIndex < topPapers.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    } catch (error) {
      console.log(`⚠️ Error discovering papers from ${paper.title}:`, error.message);
    }
  }
  
  const discoveredArray = Array.from(discoveredPapers.values());
  const elapsed = Date.now() - startTime;
  console.log(`✅ Discovered ${discoveredArray.length} new relevant papers from citation networks (took ${elapsed}ms)`);
  
  return discoveredArray;
}
