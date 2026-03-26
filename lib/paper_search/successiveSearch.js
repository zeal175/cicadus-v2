import { searchSemanticScholarAdvanced } from './semanticScholar.js';
import { searchCrossrefAdvanced, searchCrossrefMultiStrategy } from './crossref.js';
import { searchArxiv } from './arxiv.js';
import { searchOpenAlex, searchOpenAlexAdvanced } from './openalex.js';
import { searchPubMed, searchPubMedAdvanced } from './pubmed.js';
import { searchBioRxiv, searchPreprints } from './biorxiv.js';
import { searchScopusAdvanced } from './scopus.js';
import { searchCoreAdvanced } from './core.js';
import { GoogleGenerativeAI } from "@google/generative-ai";
import { generateIterativeSummary } from "../researchSummaryService.js";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Main successive search orchestrator
export async function successiveSearch(query, userContext = {}) {
  console.log(`🚀 Starting Successive Search for: "${query}"`);
  
  // Clean and optimize the query
  const cleanQuery = cleanSearchQuery(query);
  console.log(`🧹 Cleaned query: "${cleanQuery}"`);
  
  // Extract and anchor core intent - CRITICAL for maintaining relevance
  const intentSignature = extractIntentSignature(cleanQuery);
  console.log(`🎯 Intent Signature:`, {
    keyTerms: intentSignature.keyTerms,
    intentType: intentSignature.intentType,
    originalQuery: intentSignature.originalQuery
  });
  
  const searchPlan = generateSearchPlan(cleanQuery, userContext, intentSignature);
  const allResults = [];
  const searchHistory = [];
  
  // Progress callback function
  const onProgress = userContext.onProgress || (() => {});
  
  for (let iteration = 1; iteration <= searchPlan.iterations; iteration++) {
    console.log(`\n🔍 Successive Search Iteration ${iteration}/${searchPlan.iterations}`);
    
    // Progress tracking for loading bar - iteration start
    const iterationStartProgress = Math.floor((iteration - 1) / searchPlan.iterations * 80); // 0-80% range
    console.log(`📊 PROGRESS_UPDATE: ${iterationStartProgress}% - Starting iteration ${iteration}/${searchPlan.iterations}`);
    onProgress(iterationStartProgress, `Starting iteration ${iteration}/${searchPlan.iterations}`);
    
    // Small delay to ensure progress updates are visible
    await new Promise(resolve => setTimeout(resolve, 100));
    
    const iterationConfig = await searchPlan.getIterationConfig(iteration, searchHistory);
    
    // Progress update during iteration setup
    const iterationSetupProgress = Math.floor((iteration - 1) / searchPlan.iterations * 80) + 2;
    console.log(`📊 PROGRESS_UPDATE: ${iterationSetupProgress}% - Configuring search for iteration ${iteration}`);
    onProgress(iterationSetupProgress, `Configuring search for iteration ${iteration}`);
    
    // Small delay to ensure progress updates are visible
    await new Promise(resolve => setTimeout(resolve, 50));
    
    const iterationResults = await executeIteration(iterationConfig, cleanQuery, searchHistory, intentSignature);
    
    // Progress update during iteration processing
    const iterationMidProgress = Math.floor((iteration - 1) / searchPlan.iterations * 80) + 8;
    console.log(`📊 PROGRESS_UPDATE: ${iterationMidProgress}% - Processing results for iteration ${iteration}`);
    onProgress(iterationMidProgress, `Processing results for iteration ${iteration}`);
    
    // Progress tracking after iteration execution
    const iterationEndProgress = Math.floor(iteration / searchPlan.iterations * 80); // 0-80% range
    console.log(`📊 PROGRESS_UPDATE: ${iterationEndProgress}% - Completed iteration ${iteration}/${searchPlan.iterations}`);
    onProgress(iterationEndProgress, `Completed iteration ${iteration}/${searchPlan.iterations}`);
    
    // Progress update during summary generation
    const summaryProgress = Math.floor((iteration - 1) / searchPlan.iterations * 80) + 12;
    console.log(`📊 PROGRESS_UPDATE: ${summaryProgress}% - Generating summary for iteration ${iteration}`);
    onProgress(summaryProgress, `Generating summary for iteration ${iteration}`);
    
    // Generate intermediate summary
    const summary = await generateIterativeSummary(cleanQuery, iterationResults, searchHistory, iteration);
    
    // Update search plan based on findings
    searchPlan.updateBasedOnResults(iterationResults, summary, iteration);
    
    allResults.push(...iterationResults);
    searchHistory.push({
      iteration,
      query: iterationConfig.query,
      results: iterationResults,
      summary,
      insights: extractInsights(iterationResults),
      timestamp: new Date().toISOString()
    });
    
    // Show progress to user
    console.log(`📊 Iteration ${iteration} complete: ${iterationResults.length} papers found`);
    console.log(`💡 Summary: ${summary}`);
    
    // Continue searching for comprehensive coverage
    console.log(`📊 Iteration ${iteration} complete: ${allResults.length} total papers found so far`);
    
    // Early termination logic - stop if we have sufficient high-quality results
    const highQualityResults = allResults.filter(p => (p.citationCount || 0) > 2 || (p.year || 0) >= 2020).length;
    if (allResults.length > 80 && highQualityResults > 40) {
      console.log(`🎯 Early termination: Found ${allResults.length} total papers with ${highQualityResults} high-quality results. Stopping search.`);
      break;
    }
    
    // Adaptive delay between iterations based on results quality
    if (iteration < searchPlan.iterations) {
      const resultsQuality = iterationResults.length > 20 ? 'high' : iterationResults.length > 10 ? 'medium' : 'low';
      const delay = resultsQuality === 'high' ? 3000 : resultsQuality === 'medium' ? 5000 : 8000; // 3-8s adaptive delays
      console.log(`⏳ Waiting ${delay/1000}s before next iteration (${resultsQuality} quality results)...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  // If no results from API sources, try ArXiv as fallback
  if (allResults.length === 0) {
    console.log(`🔄 No results from API sources, trying ArXiv fallback...`);
    try {
      const arxivResults = await searchArxiv(cleanQuery, 20);
      if (arxivResults && arxivResults.length > 0) {
        allResults.push(...arxivResults.map(paper => ({
          ...paper,
          source: 'arxiv',
          searchStrategy: 'fallback'
        })));
        console.log(`✅ ArXiv fallback found ${arxivResults.length} papers`);
      }
    } catch (error) {
      console.error(`❌ ArXiv fallback failed:`, error.message);
    }
  }
  
  // Progress tracking for final processing
  console.log(`📊 PROGRESS_UPDATE: 80% - Finalizing results and generating summary`);
  onProgress(80, 'Finalizing results and generating summary');
  
  // Progress update during deduplication
  console.log(`📊 PROGRESS_UPDATE: 82% - Deduplicating and filtering results`);
  onProgress(82, 'Deduplicating and filtering results');
  
  // Final deduplication across all iterations
  const finalDeduplicated = deduplicateResults(allResults);
  console.log(`🔄 Final deduplication: ${allResults.length} → ${finalDeduplicated.length} papers`);
  
  // Progress update during final processing
  console.log(`📊 PROGRESS_UPDATE: 85% - Processing final results`);
  onProgress(85, 'Processing final results');
  
  // INTENT VALIDATION: Re-score all papers against original intent
  console.log(`🎯 Re-scoring all papers against original intent: "${intentSignature.originalQuery}"`);
  const intentScoredResults = finalDeduplicated.map(paper => ({
    ...paper,
    intentRelevanceScore: calculateIntentRelevanceScore(paper, intentSignature)
  }));
  
  // Filter by intent relevance threshold (minimum 12 points - lowered to show more papers)
  const MIN_INTENT_SCORE = 12;
  const intentFilteredResults = intentScoredResults.filter(paper => 
    paper.intentRelevanceScore >= MIN_INTENT_SCORE
  );
  
  console.log(`🎯 Intent filtering: ${intentScoredResults.length} → ${intentFilteredResults.length} papers (min score: ${MIN_INTENT_SCORE})`);
  
  // Log filtered papers for debugging
  const filteredOut = intentScoredResults.filter(paper => paper.intentRelevanceScore < MIN_INTENT_SCORE);
  if (filteredOut.length > 0) {
    console.log(`🚫 Filtered out ${filteredOut.length} low-intent-relevance papers`);
    filteredOut
      .sort((a, b) => b.intentRelevanceScore - a.intentRelevanceScore)
      .slice(0, 5)
      .forEach(paper => {
        console.log(`   - "${paper.title?.substring(0, 60)}..." (intent score: ${paper.intentRelevanceScore.toFixed(1)})`);
      });
  }
  
  // Final ranking by intent relevance
  const finalRanked = intentFilteredResults.sort((a, b) => 
    b.intentRelevanceScore - a.intentRelevanceScore
  );
  
  // Progress tracking for summary generation
  console.log(`📊 PROGRESS_UPDATE: 90% - Generating comprehensive summary`);
  onProgress(90, 'Generating comprehensive summary');
  
  // Progress update during summary generation
  console.log(`📊 PROGRESS_UPDATE: 95% - Finalizing summary`);
  onProgress(95, 'Finalizing summary');
  
  // Generate final comprehensive summary
  const finalSummary = await generateFinalSummary(cleanQuery, finalRanked, searchHistory);
  
  // Final progress update
  console.log(`📊 PROGRESS_UPDATE: 100% - Research complete, preparing results`);
  onProgress(100, 'Research complete, preparing results');
  
  return {
    query: cleanQuery,
    totalResults: finalRanked.length,
    iterations: searchHistory.length,
    results: finalRanked,
    searchHistory,
    finalSummary,
    insights: extractFinalInsights(finalRanked, searchHistory),
    intentSignature: {
      keyTerms: intentSignature.keyTerms,
      intentType: intentSignature.intentType
    }
  };
}

// Clean and optimize search query
function cleanSearchQuery(query) {
  return query
    .replace(/^i\s+(want|need)\s+/i, '') // Remove "i want/need" prefix
    .replace(/^papers?\s+related\s+to\s+/i, '') // Remove "papers related to" prefix
    .replace(/^find\s+me\s+/i, '') // Remove "find me" prefix
    .replace(/^get\s+me\s+/i, '') // Remove "get me" prefix
    .replace(/^show\s+me\s+/i, '') // Remove "show me" prefix
    .replace(/\s+/g, ' ') // Normalize whitespace
    .trim();
}

// Extract intent signature from query - anchors core intent for preservation
function extractIntentSignature(query) {
  const queryLower = query.toLowerCase().trim();
  const words = queryLower.split(/\s+/).filter(w => w.length > 2); // Filter out short words
  
  // Extract key terms (2-4 most important words/phrases)
  // Prioritize multi-word phrases and important academic terms
  const keyTerms = [];
  const importantPhrases = [
    'machine learning', 'deep learning', 'neural network', 'artificial intelligence',
    'quantum computing', 'natural language processing', 'computer vision',
    'reinforcement learning', 'supervised learning', 'unsupervised learning',
    'optimization algorithm', 'genetic algorithm', 'evolutionary algorithm',
    'data mining', 'big data', 'cloud computing', 'distributed systems',
    'cryptography', 'blockchain', 'internet of things', 'edge computing'
  ];
  
  // Check for important phrases first
  for (const phrase of importantPhrases) {
    if (queryLower.includes(phrase)) {
      keyTerms.push(phrase);
    }
  }
  
  // Add individual important words (nouns, technical terms)
  const importantWords = words.filter(word => {
    // Skip common stop words
    const stopWords = ['the', 'and', 'or', 'for', 'with', 'about', 'related', 'papers', 'paper'];
    if (stopWords.includes(word)) return false;
    // Include words not already in phrases
    return !keyTerms.some(phrase => phrase.includes(word));
  });
  
  // Take top 2-4 terms (prioritize phrases, then important words)
  const allTerms = [...keyTerms, ...importantWords.slice(0, Math.max(0, 4 - keyTerms.length))];
  const finalKeyTerms = allTerms.slice(0, 4);
  
  // Detect intent type
  let intentType = 'specific_topic'; // default
  if (queryLower.includes('review') || queryLower.includes('survey') || queryLower.includes('overview')) {
    intentType = 'review';
  } else if (queryLower.includes('compare') || queryLower.includes('comparison') || queryLower.includes('versus')) {
    intentType = 'comparison';
  } else if (queryLower.includes('method') || queryLower.includes('approach') || queryLower.includes('technique')) {
    intentType = 'method';
  } else if (queryLower.includes('application') || queryLower.includes('use case') || queryLower.includes('implementation')) {
    intentType = 'application';
  }
  
  return {
    originalQuery: query,
    keyTerms: finalKeyTerms.length > 0 ? finalKeyTerms : words.slice(0, 3),
    intentType,
    queryLower
  };
}

// Generate search plan based on query and context
function generateSearchPlan(initialQuery, userContext, intentSignature) {
  // Optimized search with fewer, more targeted iterations for faster execution
  const iterations = 4; // Reduced for 50% faster execution while maintaining quality
  
  return {
    iterations,
    getIterationConfig: async (iteration, searchHistory) => {
      switch (iteration) {
        case 1: // Broad exploration - High impact sources + CORE for full-text OA
          return {
            query: initialQuery,
            sources: ['scopus', 'arxiv', 'crossref', 'openalex', 'core'],
            strategy: 'broad',
            maxResults: 60,
            sortBy: 'relevance',
            filters: { 
              yearRange: { start: 2015, end: 2026 },
              hasAbstract: true,
              minCitationCount: 1
            }
          };
          
        case 2: // Focused search - citation-heavy sources + Semantic Scholar for OA PDFs
          return {
            query: await refineQuery(initialQuery, searchHistory, intentSignature),
            sources: ['scopus', 'crossref', 'semanticScholar', 'core'],
            strategy: 'focused',
            maxResults: 50,
            sortBy: 'citationCount',
            filters: { 
              minCitationCount: 2,
              yearRange: { start: 2015, end: 2026 }
            }
          };
          
        case 3: // Medical/Biomedical + Semantic search + CORE
          return {
            query: await generateSemanticVariations(initialQuery, searchHistory, intentSignature),
            sources: ['pubmed', 'biorxiv', 'crossref', 'core'],
            strategy: 'medical_semantic',
            maxResults: 40,
            sortBy: 'relevance',
            filters: { 
              yearRange: { start: 2008, end: 2026 },
              hasAbstract: true
            }
          };
          
        case 4: // Comprehensive final search - all high-value sources
          return {
            query: await generateFinalComprehensiveQuery(initialQuery, searchHistory, intentSignature),
            sources: ['scopus', 'openalex', 'semanticScholar', 'arxiv', 'core'],
            strategy: 'comprehensive',
            maxResults: 50,
            sortBy: 'citationCount',
            filters: { 
              yearRange: { start: 2008, end: 2026 },
              hasAbstract: true,
              minCitationCount: 1
            }
          };
          
        default:
          // Final comprehensive search for any additional iterations
          return {
            query: await generateFinalComprehensiveQuery(initialQuery, searchHistory, intentSignature),
            sources: ['scopus', 'crossref', 'openalex', 'arxiv', 'core'],
            strategy: 'final',
            maxResults: 50,
            sortBy: 'citationCount',
            filters: { 
              yearRange: { start: 2005, end: 2026 }
            }
          };
      }
    },
    updateBasedOnResults: (results, summary, iteration) => {
      // Update strategy based on what we found
      console.log(`📈 Search plan updated based on iteration ${iteration} results`);
    }
  };
}

// Execute a single search iteration
async function executeIteration(config, originalQuery, searchHistory, intentSignature) {
  const { query, sources, strategy, maxResults, sortBy, filters } = config;
  
  console.log(`  Strategy: ${strategy}`);
  console.log(`  Query: "${query}"`);
  console.log(`  Sources: ${sources.join(', ')}`);
  
  const allResults = [];
  
  // Execute searches in parallel for major speed improvement
  console.log(`  🚀 Searching ${sources.length} sources in parallel...`);
  
  const sourcePromises = sources.map(async (source) => {
    try {
      console.log(`  🔍 Searching ${source}...`);
      
      let sourceResults = [];
      switch (source) {

        case 'scopus':
          sourceResults = await searchScopusAdvanced(query, {
            maxResults: Math.ceil(maxResults / sources.length),
            sortBy: sortBy === 'citationCount' ? 'citationCount' : sortBy,
            ...filters
          });
          break;
          
        case 'crossref':
          sourceResults = await searchCrossrefAdvanced(query, {
            maxResults: Math.ceil(maxResults / sources.length),
            sortBy: sortBy === 'citationCount' ? 'is-referenced-by-count' : sortBy,
            ...filters
          });
          break;
          
        case 'arxiv':
          sourceResults = await searchArxiv(query, Math.ceil(maxResults / sources.length));
          break;
          
        case 'openalex':
          sourceResults = await searchOpenAlexAdvanced(query, {
            maxResults: Math.ceil(maxResults / sources.length),
            sortBy,
            ...filters
          });
          break;
          
        case 'pubmed':
          sourceResults = await searchPubMedAdvanced(query, {
            maxResults: Math.ceil(maxResults / sources.length),
            ...filters
          });
          break;
          
        case 'biorxiv':
          sourceResults = await searchPreprints(query, {
            maxResults: Math.ceil(maxResults / sources.length),
            ...filters
          });
          break;

        case 'semanticScholar':
          try {
            sourceResults = await searchSemanticScholarAdvanced(query, {
              maxResults: Math.ceil(maxResults / sources.length),
              sortBy: sortBy === 'citationCount' ? 'citationCount' : 'relevance',
              ...filters
            });
          } catch (ssError) {
            // Graceful degradation: log and return empty instead of failing the whole iteration
            console.warn(`⚠️ Semantic Scholar degraded gracefully: ${ssError.message}`);
            sourceResults = [];
          }
          break;

        case 'core':
          sourceResults = await searchCoreAdvanced(query, {
            maxResults: Math.ceil(maxResults / sources.length),
            sortBy: sortBy === 'citationCount' ? 'relevance' : sortBy,
            ...filters
          });
          break;
          
        default:
          console.warn(`Unknown source: ${source}`);
          return { source, results: [], error: null };
      }
      
      console.log(`  ✅ ${source}: ${sourceResults.length} papers`);
      return { source, results: sourceResults, error: null };
      
    } catch (error) {
      console.error(`  ❌ Error searching ${source}:`, error.message);
      return { source, results: [], error: error.message };
    }
  });
  
  // Wait for all sources to complete (parallel execution)
  const sourceResults = await Promise.allSettled(sourcePromises);
  
  // Process results and handle errors
  for (const result of sourceResults) {
    if (result.status === 'fulfilled') {
      const { source, results, error } = result.value;
      if (!error && results.length > 0) {
        allResults.push(...results);
      }
    } else {
      console.error(`  ❌ Promise rejected for source:`, result.reason);
    }
  }
  
  // INTENT-AWARE FILTERING: Filter by intent relevance before ranking
  const MIN_INTENT_SCORE_ITERATION = 12; // Slightly lower threshold during iterations
  const intentFiltered = filterByIntentRelevance(allResults, intentSignature, MIN_INTENT_SCORE_ITERATION);
  console.log(`  🎯 Intent filtering: ${allResults.length} → ${intentFiltered.length} papers (min score: ${MIN_INTENT_SCORE_ITERATION})`);
  
  // Deduplicate and rank
  const deduplicated = deduplicateResults(intentFiltered);
  const ranked = rankResultsByIntent(deduplicated, intentSignature);

  // Prioritise Scopus papers first so you can verify they work
  const scopusPapers = ranked.filter((p) => (p.source || '').toLowerCase() === 'scopus');
  const otherPapers = ranked.filter((p) => (p.source || '').toLowerCase() !== 'scopus');
  const scopusFirst = [...scopusPapers, ...otherPapers];

  // DEBUG log to verify Scopus papers
  console.log(`🔍 DEBUG [SuccessiveSearch]: Total papers: ${ranked.length}, Scopus papers: ${scopusPapers.length}`);
  if (scopusPapers.length > 0) {
    console.log(`🔍 DEBUG [SuccessiveSearch]: First Scopus titles:`, scopusPapers.slice(0, 3).map(p => p.title));
  } else {
    console.log(`⚠️ DEBUG [SuccessiveSearch]: No Scopus papers retrieved - check API key and network`);
  }

  return scopusFirst.slice(0, maxResults);
}

// Intent-preserving Gemini-powered query enhancement
async function generateGeminiEnhancedQuery(originalQuery, searchHistory, iteration, strategy, intentSignature) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  
  // Simplified context for faster processing
  const previousResults = searchHistory.flatMap(h => h.results);
  const totalPapers = previousResults.length;
  const recentResults = searchHistory.length > 0 ? searchHistory[searchHistory.length - 1].results : [];
  
  // Extract key terms that MUST be preserved
  const keyTerms = intentSignature.keyTerms;
  const keyTermsList = keyTerms.join(', ');
  
  // Use intent-preserving prompt
  const prompt = `Generate an optimized search query for academic papers.

ORIGINAL QUERY: "${originalQuery}"
CORE INTENT TERMS (MUST PRESERVE): ${keyTermsList}
INTENT TYPE: ${intentSignature.intentType}
ITERATION: ${iteration}/4
STRATEGY: ${strategy}
PAPERS FOUND SO FAR: ${totalPapers}
RECENT RESULTS: ${recentResults.length}

INSTRUCTIONS:
- MUST include at least 2 of these core terms: ${keyTermsList}
- Maintain the same research intent as the original query
- ${iteration === 1 ? 'Use broad, inclusive terms to capture the full scope' : 
    iteration === 2 ? 'Focus on specific technical aspects and implementations' : 
    iteration === 3 ? 'Explore related fields and interdisciplinary connections' : 
    'Fill any remaining gaps with comprehensive coverage'}
- Keep query concise (3-8 words)
- Use academic terminology
- Avoid repeating previous queries
- Do NOT change the core research topic

RESPONSE: Return only the search query, no quotes or formatting.`;

  try {
    const result = await model.generateContent(prompt);
    let enhancedQuery = result.response.text().trim();
    
    // Clean up the query
    enhancedQuery = enhancedQuery
      .replace(/^["']|["']$/g, '')
      .replace(/\n.*$/s, '')
      .replace(/\s+/g, ' ')
      .trim();
    
    // Validate that enhanced query preserves intent
    const validationResult = validateQueryIntent(enhancedQuery, intentSignature);
    
    if (!validationResult.isValid) {
      console.log(`  ⚠️ Enhanced query lost focus: "${enhancedQuery}" → "${originalQuery}" (${validationResult.reason})`);
      return originalQuery; // Fallback to original if validation fails
    }
    
    console.log(`  🤖 Gemini enhanced query: "${originalQuery}" → "${enhancedQuery}" (preserved ${validationResult.preservedTerms.length}/${keyTerms.length} key terms)`);
    return enhancedQuery;
  } catch (error) {
    console.error("Error generating Gemini enhanced query:", error);
    return fallbackQueryEnhancement(originalQuery, searchHistory, strategy, intentSignature);
  }
}

// Validate that enhanced query preserves original intent
function validateQueryIntent(enhancedQuery, intentSignature) {
  const enhancedLower = enhancedQuery.toLowerCase();
  const keyTerms = intentSignature.keyTerms;
  
  // Check how many key terms are preserved
  const preservedTerms = keyTerms.filter(term => 
    enhancedLower.includes(term.toLowerCase())
  );
  
  // Require at least 2 key terms (or 50% if fewer than 4 terms)
  const minRequired = keyTerms.length <= 2 ? keyTerms.length : Math.max(2, Math.floor(keyTerms.length * 0.5));
  const isValid = preservedTerms.length >= minRequired;
  
  return {
    isValid,
    preservedTerms,
    reason: isValid ? 'valid' : `Only ${preservedTerms.length}/${keyTerms.length} key terms preserved (need ${minRequired})`
  };
}

// Analyze search strategy and determine optimal approach
function analyzeSearchStrategy(searchHistory, iteration, strategy) {
  const totalIterations = 7; // Updated for comprehensive search
  const progress = iteration / totalIterations;
  
  if (searchHistory.length === 0) {
    return {
      maturity: 'initial',
      coverage: 'minimal',
      focus: 'broad exploration',
      direction: 'explore'
    };
  }
  
  const allResults = searchHistory.flatMap(h => h.results);
  const totalPapers = allResults.length;
  const uniqueSources = [...new Set(allResults.map(p => p.source))].length;
  const uniqueFields = [...new Set(allResults.flatMap(p => p.fieldsOfStudy || []))].length;
  
  // Calculate coverage quality
  let coverage = 'minimal';
  if (totalPapers > 50 && uniqueSources > 3) coverage = 'comprehensive';
  else if (totalPapers > 20 && uniqueSources > 2) coverage = 'good';
  else if (totalPapers > 10) coverage = 'moderate';
  
  // Determine search maturity
  let maturity = 'early';
  if (progress > 0.8) maturity = 'advanced';
  else if (progress > 0.5) maturity = 'intermediate';
  else if (progress > 0.3) maturity = 'developing';
  
  // Determine focus based on findings
  let focus = 'broad exploration';
  if (uniqueFields > 5) focus = 'cross-disciplinary';
  else if (totalPapers > 30) focus = 'comprehensive review';
  else if (iteration >= 4) focus = 'specific aspects';
  
  // Determine search direction
  let direction = 'explore';
  if (maturity === 'advanced' && coverage === 'comprehensive') {
    direction = 'deepen';
  } else if (maturity === 'intermediate' && coverage === 'good') {
    direction = 'balance';
  } else if (iteration >= 5) {
    direction = 'deepen';
  }
  
  return {
    maturity,
    coverage,
    focus,
    direction
  };
}

// Identify search gaps based on history and strategy
function identifySearchGaps(searchHistory, strategy) {
  const gaps = [];
  
  if (searchHistory.length === 0) {
    return ['initial exploration needed'];
  }
  
  const allResults = searchHistory.flatMap(h => h.results);
  const insights = extractInsights(allResults);
  
  // Check for temporal gaps
  const years = insights.years.filter(y => y && y > 1900);
  if (years.length > 0) {
    const yearRange = Math.max(...years) - Math.min(...years);
    if (yearRange < 5) gaps.push('temporal diversity needed');
    if (Math.max(...years) < 2020) gaps.push('recent papers needed');
  }
  
  // Check for source diversity
  const sources = [...new Set(allResults.map(p => p.source))];
  if (sources.length < 3) gaps.push('source diversity needed');
  
  // Check for field diversity
  const fields = insights.fieldsOfStudy;
  if (fields.length < 3) gaps.push('field diversity needed');
  
  // Check for methodology gaps
  const titles = allResults.map(p => p.title).join(' ').toLowerCase();
  if (!titles.includes('method') && !titles.includes('approach')) gaps.push('methodological papers needed');
  if (!titles.includes('review') && !titles.includes('survey')) gaps.push('review papers needed');
  if (!titles.includes('case study') && !titles.includes('empirical')) gaps.push('empirical studies needed');
  if (!titles.includes('experimental') && !titles.includes('experiment')) gaps.push('experimental studies needed');
  if (!titles.includes('simulation') && !titles.includes('model')) gaps.push('simulation/modeling papers needed');
  if (!titles.includes('framework') && !titles.includes('architecture')) gaps.push('framework/architecture papers needed');
  if (!titles.includes('challenge') && !titles.includes('limitation')) gaps.push('challenges/limitations papers needed');
  if (!titles.includes('future') && !titles.includes('trend')) gaps.push('future directions papers needed');
  
  // Check for citation gaps
  const citationCounts = allResults.map(p => p.citationCount || 0);
  const avgCitations = citationCounts.reduce((a, b) => a + b, 0) / citationCounts.length;
  if (avgCitations < 10) gaps.push('highly cited papers needed');
  if (avgCitations > 100) gaps.push('recent/emerging papers needed');
  
  return gaps.length > 0 ? gaps : ['comprehensive coverage achieved'];
}

// Analyze query diversity to avoid repetitive searches
function analyzeQueryDiversity(searchHistory) {
  if (searchHistory.length === 0) return { diversity: 'high', repeatedTerms: [] };
  
  const allQueries = searchHistory.map(h => h.query.toLowerCase());
  const allTerms = allQueries.flatMap(q => q.split(/\s+/));
  
  const termCounts = {};
  allTerms.forEach(term => {
    if (term.length > 3) {
      termCounts[term] = (termCounts[term] || 0) + 1;
    }
  });
  
  const repeatedTerms = Object.entries(termCounts)
    .filter(([, count]) => count > 2)
    .map(([term]) => term);
  
  const diversity = repeatedTerms.length > 5 ? 'low' : repeatedTerms.length > 2 ? 'moderate' : 'high';
  
  return { diversity, repeatedTerms };
}

// Analyze temporal coverage of results
function analyzeTemporalCoverage(results) {
  if (results.length === 0) return { coverage: 'none', yearRange: null, recent: 0 };
  
  const years = results.map(p => p.year).filter(y => y && y > 1900);
  if (years.length === 0) return { coverage: 'none', yearRange: null, recent: 0 };
  
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  const yearRange = maxYear - minYear;
  const recent = years.filter(y => y >= 2020).length;
  
  let coverage = 'limited';
  if (yearRange > 10 && recent > results.length * 0.3) coverage = 'comprehensive';
  else if (yearRange > 5 && recent > results.length * 0.2) coverage = 'good';
  else if (yearRange > 2) coverage = 'moderate';
  
  return { coverage, yearRange, recent };
}

// Fallback query enhancement when Gemini fails - preserves intent
function fallbackQueryEnhancement(originalQuery, searchHistory, strategy, intentSignature) {
  if (searchHistory.length === 0) return originalQuery;
  
  // Always preserve at least one key term from original intent
  const keyTerms = intentSignature.keyTerms;
  const preservedTerm = keyTerms[0] || '';
  
  const insights = extractInsights(searchHistory[searchHistory.length - 1].results);
  const extractedTerms = extractKeyTerms(insights);
  
  // Generate focused query while preserving intent
  const focusedTerms = extractedTerms.slice(0, 2);
  const refinedQuery = preservedTerm ? `${preservedTerm} ${focusedTerms.join(' ')}` : originalQuery;
  
  console.log(`  🔄 Fallback query refined: "${originalQuery}" → "${refinedQuery}"`);
  return refinedQuery;
}

// Refine query based on previous search results (intent-preserving)
async function refineQuery(originalQuery, searchHistory, intentSignature) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'focused', intentSignature);
}

// Generate complementary query for broader coverage (intent-preserving)
async function generateComplementaryQuery(originalQuery, searchHistory, intentSignature) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'broad', intentSignature);
}

// Generate semantic variations for comprehensive search (intent-preserving)
async function generateSemanticVariations(originalQuery, searchHistory, intentSignature) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'semantic', intentSignature);
}

// Generate related work query based on found papers (intent-preserving)
async function generateRelatedWorkQuery(originalQuery, searchHistory, intentSignature) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'related', intentSignature);
}

// Generate final comprehensive query (intent-preserving)
async function generateFinalComprehensiveQuery(originalQuery, searchHistory, intentSignature) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'comprehensive', intentSignature);
}

// Generate final comprehensive summary
async function generateFinalSummary(query, allResults, searchHistory) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  
  const topPapers = allResults.slice(0, 10);
  const sources = [...new Set(allResults.map(p => p.source))];
  
  const prompt = `Based on this research query: "${query}"

Comprehensive search found ${allResults.length} papers across ${sources.join(', ')} sources:

Top papers:
${topPapers.map((p, i) => `${i+1}. ${p.title} (${p.year}) - ${p.source}`).join('\n')}

Search evolution:
${searchHistory.map(h => `Iteration ${h.iteration}: ${h.results.length} papers - ${h.summary}`).join('\n')}

Generate a comprehensive final summary (3-4 sentences) that follows Cicadus principles:
- Explain what we discovered and why it matters for this research area
- Highlight the most important findings in accessible, engaging language
- Show how these papers paint a picture of the current research landscape
- Suggest clear, helpful next steps for deeper exploration

Write like a knowledgeable, enthusiastic research mentor who's excited to share what we've learned. Focus on helping users understand the value and significance of these findings.`;

  try {
    const result = await model.generateContent(prompt);
    return result.response.text().trim();
  } catch (error) {
    console.error("Error generating final summary:", error);
    return `I've completed a comprehensive search and found ${allResults.length} papers across ${sources.join(', ')} sources. These papers represent the current state of knowledge in this area and can help you understand both what we know and what exciting questions remain open for future research.`;
  }
}

// Extract insights from search results
function extractInsights(results) {
  const insights = {
    commonTerms: [],
    fieldsOfStudy: [],
    venues: [],
    years: [],
    sources: []
  };
  
  for (const paper of results) {
    // Extract terms from title
    if (paper.title) {
      const terms = paper.title.toLowerCase().split(/\s+/);
      insights.commonTerms.push(...terms);
    }
    
    // Extract fields of study
    if (paper.fieldsOfStudy) {
      insights.fieldsOfStudy.push(...paper.fieldsOfStudy);
    }
    
    // Extract venue
    if (paper.venue) {
      insights.venues.push(paper.venue);
    }
    
    // Extract year
    if (paper.year) {
      insights.years.push(paper.year);
    }
    
    // Extract source
    if (paper.source) {
      insights.sources.push(paper.source);
    }
  }
  
  return insights;
}

// Extract key terms from insights
function extractKeyTerms(insights) {
  const termCounts = {};
  insights.commonTerms.forEach(term => {
    if (term.length > 3) { // Filter out short words
      termCounts[term] = (termCounts[term] || 0) + 1;
    }
  });
  
  return Object.entries(termCounts)
    .sort(([,a], [,b]) => b - a)
    .slice(0, 10)
    .map(([term]) => term);
}

// Find common terms across all insights
function findCommonTerms(allInsights) {
  const allTerms = allInsights.flatMap(insights => insights.commonTerms);
  const termCounts = {};
  
  allTerms.forEach(term => {
    if (term.length > 3) {
      termCounts[term] = (termCounts[term] || 0) + 1;
    }
  });
  
  return Object.entries(termCounts)
    .sort(([,a], [,b]) => b - a)
    .slice(0, 5)
    .map(([term]) => term);
}

// Deduplicate results with improved logic -- merges OA fields from duplicates
function deduplicateResults(results) {
  const seen = new Map(); // key -> index in unique array
  const unique = [];
  
  for (const paper of results) {
    const key = createDeduplicationKey(paper);
    if (!seen.has(key)) {
      seen.set(key, unique.length);
      unique.push(paper);
    } else {
      // Merge valuable fields from the duplicate into the kept paper
      const idx = seen.get(key);
      const kept = unique[idx];
      if (!kept.openAccessPdfUrl && paper.openAccessPdfUrl) kept.openAccessPdfUrl = paper.openAccessPdfUrl;
      if (!kept.openAccessUrl && paper.openAccessUrl) kept.openAccessUrl = paper.openAccessUrl;
      if (!kept.downloadUrl && paper.downloadUrl) kept.downloadUrl = paper.downloadUrl;
      if (!kept.doi && paper.doi) kept.doi = paper.doi;
      if (!kept.arxivId && paper.arxivId) kept.arxivId = paper.arxivId;
      if ((!kept.abstract || kept.abstract === 'No abstract available') && paper.abstract && paper.abstract !== 'No abstract available') {
        kept.abstract = paper.abstract;
      }
      if (!kept.citationCount && paper.citationCount) kept.citationCount = paper.citationCount;
    }
  }
  
  return unique;
}

import { getCanonicalPaperId } from '../paperIdResolver';

// Create a robust deduplication key using canonical resolver
function createDeduplicationKey(paper) {
  return getCanonicalPaperId(paper);
}

// Rank results by intent relevance (new intent-aware ranking)
function rankResultsByIntent(results, intentSignature) {
  return results.sort((a, b) => {
    const scoreA = calculateIntentRelevanceScore(a, intentSignature);
    const scoreB = calculateIntentRelevanceScore(b, intentSignature);
    return scoreB - scoreA;
  });
}

// Legacy ranking function (kept for backward compatibility)
function rankResults(results, query) {
  return results.sort((a, b) => {
    const scoreA = calculateRelevanceScore(a, query);
    const scoreB = calculateRelevanceScore(b, query);
    return scoreB - scoreA;
  });
}

// Calculate intent-aware relevance score - prioritizes alignment with original intent
function calculateIntentRelevanceScore(paper, intentSignature) {
  if (!paper.title) return 0;
  
  let score = 0;
  const { keyTerms, originalQuery, queryLower } = intentSignature;
  const titleLower = (paper.title || '').toLowerCase();
  const abstractLower = (paper.abstract || '').toLowerCase();
  
  // 1. INTENT ALIGNMENT SCORE (0-50 points) - Highest priority
  // Exact phrase match in title (highest priority)
  if (titleLower.includes(queryLower)) {
    score += 50;
  }
  // All key terms appear in title (high priority)
  else if (keyTerms.every(term => titleLower.includes(term.toLowerCase()))) {
    score += 40;
    // Bonus if terms appear close together (phrase proximity)
    const firstTermIndex = titleLower.indexOf(keyTerms[0].toLowerCase());
    const lastTermIndex = titleLower.lastIndexOf(keyTerms[keyTerms.length - 1].toLowerCase());
    if (lastTermIndex - firstTermIndex < queryLower.length * 2) {
      score += 10; // Phrase proximity bonus
    }
  }
  // Most key terms appear in title
  else {
    const titleMatches = keyTerms.filter(term => titleLower.includes(term.toLowerCase()));
    const matchRatio = titleMatches.length / keyTerms.length;
    score += matchRatio * 30; // Proportional scoring
    
    // Heavy penalty for low match ratio
    if (matchRatio < 0.5) {
      score *= 0.3; // Heavy penalty - paper doesn't match intent well
    }
  }
  
  // 2. ABSTRACT RELEVANCE (0-30 points) - Medium weight
  if (paper.abstract && typeof paper.abstract === 'string') {
    // Exact phrase match in abstract
    if (abstractLower.includes(queryLower)) {
      score += 30;
    }
    // All key terms appear in abstract
    else if (keyTerms.every(term => abstractLower.includes(term.toLowerCase()))) {
      score += 20;
    }
    // Most key terms appear
    else {
      const abstractMatches = keyTerms.filter(term => abstractLower.includes(term.toLowerCase()));
      const matchRatio = abstractMatches.length / keyTerms.length;
      score += matchRatio * 15;
      
      // Penalty for low match ratio
      if (matchRatio < 0.4) {
        score *= 0.5;
      }
    }
  } else {
    // Penalty for missing abstract
    score *= 0.7;
  }
  
  // 3. CITATION COUNT (0-10 points, capped) - Reduced influence
  if (paper.citationCount) {
    // Use logarithmic scale but cap the contribution
    const citationScore = Math.min(Math.log(paper.citationCount + 1) * 2, 10);
    score += citationScore;
  }
  
  // 4. RECENCY BONUS (0-10 points) - Small weight
  if (paper.year) {
    const currentYear = new Date().getFullYear();
    const yearDiff = currentYear - paper.year;
    if (yearDiff <= 2) score += 10;
    else if (yearDiff <= 5) score += 7;
    else if (yearDiff <= 10) score += 4;
    else if (yearDiff <= 20) score += 2;
    // No bonus for very old papers
  }
  
  // 5. SOURCE QUALITY MULTIPLIER (small adjustment)
  const sourceWeights = { 
    scopus: 1.05,
    crossref: 1.0, 
    openalex: 1.0, 
    semanticScholar: 1.0,
    core: 0.95,
    arxiv: 0.95, 
    pubmed: 1.0, 
    biorxiv: 0.9 
  };
  score *= sourceWeights[paper.source] || 0.8;
  
  // 6. QUALITY INDICATORS (bonus)
  if (paper.doi) score += 2; // Has DOI
  if (paper.venue && paper.venue !== 'Unknown') score += 1; // Has venue
  
  return Math.max(0, score); // Ensure non-negative
}

// Legacy relevance scoring (kept for backward compatibility)
function calculateRelevanceScore(paper, query) {
  let score = 0;
  
  // Citation count
  if (paper.citationCount) {
    score += Math.log(paper.citationCount + 1) * 10;
  }
  
  // Title relevance
  if (paper.title) {
    const titleWords = paper.title.toLowerCase().split(/\s+/);
    const queryWords = query.toLowerCase().split(/\s+/);
    const matches = titleWords.filter(word => queryWords.some(qw => word.includes(qw) || qw.includes(word)));
    score += matches.length * 5;
  }
  
  // Abstract relevance
  if (paper.abstract) {
    const abstractWords = paper.abstract.toLowerCase().split(/\s+/);
    const queryWords = query.toLowerCase().split(/\s+/);
    const matches = abstractWords.filter(word => queryWords.some(qw => word.includes(qw) || qw.includes(word)));
    score += matches.length * 2;
  }
  
  // Recency
  if (paper.year) {
    score += (paper.year - 2010) * 0.5;
  }
  
  // Source quality
  const sourceWeights = { crossref: 1.0, openalex: 0.9, arxiv: 0.8, pubmed: 0.9, biorxiv: 0.7 };
  score *= sourceWeights[paper.source] || 0.5;
  
  return score;
}

// Filter results by intent relevance threshold
function filterByIntentRelevance(results, intentSignature, minScore = 12) {
  const scoredResults = results.map(paper => ({
    ...paper,
    intentRelevanceScore: calculateIntentRelevanceScore(paper, intentSignature)
  }));
  
  // Filter out low-relevance papers
  const relevantResults = scoredResults.filter(paper => 
    paper.intentRelevanceScore >= minScore
  );
  
  return relevantResults;
}

// Extract final insights
function extractFinalInsights(allResults, searchHistory) {
  const insights = extractInsights(allResults);
  
  return {
    totalPapers: allResults.length,
    sources: [...new Set(allResults.map(p => p.source))],
    yearRange: insights.years.length > 0 ? {
      min: Math.min(...insights.years),
      max: Math.max(...insights.years)
    } : null,
    topVenues: getTopItems(insights.venues, 5),
    topFields: getTopItems(insights.fieldsOfStudy, 5),
    searchEvolution: searchHistory.map(h => ({
      iteration: h.iteration,
      papersFound: h.results.length,
      summary: h.summary
    }))
  };
}

// Helper to get top items by frequency
function getTopItems(items, limit) {
  const counts = {};
  items.forEach(item => {
    counts[item] = (counts[item] || 0) + 1;
  });
  
  return Object.entries(counts)
    .sort(([,a], [,b]) => b - a)
    .slice(0, limit)
    .map(([item, count]) => ({ item, count }));
}
