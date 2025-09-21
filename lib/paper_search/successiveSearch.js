// Semantic Scholar imports removed to avoid rate limiting issues
import { searchCrossrefAdvanced, searchCrossrefMultiStrategy } from './crossref.js';
import { searchArxiv } from './arxiv.js';
import { searchOpenAlex, searchOpenAlexAdvanced } from './openalex.js';
import { searchPubMed, searchPubMedAdvanced } from './pubmed.js';
import { searchBioRxiv, searchPreprints } from './biorxiv.js';
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Main successive search orchestrator
export async function successiveSearch(query, userContext = {}) {
  console.log(`🚀 Starting Successive Search for: "${query}"`);
  
  // Clean and optimize the query
  const cleanQuery = cleanSearchQuery(query);
  console.log(`🧹 Cleaned query: "${cleanQuery}"`);
  
  const searchPlan = generateSearchPlan(cleanQuery, userContext);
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
    
    const iterationResults = await executeIteration(iterationConfig, cleanQuery, searchHistory);
    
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
  
  // Progress tracking for summary generation
  console.log(`📊 PROGRESS_UPDATE: 90% - Generating comprehensive summary`);
  onProgress(90, 'Generating comprehensive summary');
  
  // Progress update during summary generation
  console.log(`📊 PROGRESS_UPDATE: 95% - Finalizing summary`);
  onProgress(95, 'Finalizing summary');
  
  // Generate final comprehensive summary
  const finalSummary = await generateFinalSummary(cleanQuery, finalDeduplicated, searchHistory);
  
  // Final progress update
  console.log(`📊 PROGRESS_UPDATE: 100% - Research complete, preparing results`);
  onProgress(100, 'Research complete, preparing results');
  
  return {
    query: cleanQuery,
    totalResults: finalDeduplicated.length,
    iterations: searchHistory.length,
    results: finalDeduplicated,
    searchHistory,
    finalSummary,
    insights: extractFinalInsights(finalDeduplicated, searchHistory)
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

// Generate search plan based on query and context
function generateSearchPlan(initialQuery, userContext) {
  // Optimized search with fewer, more targeted iterations for faster execution
  const iterations = 4; // Reduced for 50% faster execution while maintaining quality
  
  return {
    iterations,
    getIterationConfig: async (iteration, searchHistory) => {
      switch (iteration) {
        case 1: // Broad exploration - High impact sources first
          return {
            query: initialQuery,
            sources: ['arxiv', 'crossref', 'openalex'], // Prioritize faster sources
            strategy: 'broad',
            maxResults: 60, // Increased to extract more quality papers
            sortBy: 'relevance',
            filters: { 
              yearRange: { start: 2015, end: 2024 },
              hasAbstract: true,
              minCitationCount: 1 // Ensure some quality indicator
            }
          };
          
        case 2: // Focused search based on findings
          return {
            query: await refineQuery(initialQuery, searchHistory),
            sources: ['crossref', 'openalex', 'arxiv'], // Reordered for better results
            strategy: 'focused',
            maxResults: 50, // Increased to extract more quality papers
            sortBy: 'citationCount',
            filters: { 
              minCitationCount: 2, // Moderate threshold for quality
              yearRange: { start: 2015, end: 2024 }
            }
          };
          
        case 3: // Medical/Biomedical + Semantic search combined
          return {
            query: await generateSemanticVariations(initialQuery, searchHistory),
            sources: ['pubmed', 'biorxiv', 'crossref'], // Added crossref for broader coverage
            strategy: 'medical_semantic',
            maxResults: 40, // Increased to extract more quality papers
            sortBy: 'relevance',
            filters: { 
              yearRange: { start: 2010, end: 2024 },
              hasAbstract: true
            }
          };
          
        case 4: // Comprehensive final search
          return {
            query: await generateFinalComprehensiveQuery(initialQuery, searchHistory),
            sources: ['crossref', 'openalex', 'arxiv'], // All high-quality sources
            strategy: 'comprehensive',
            maxResults: 50, // Increased to extract more quality papers
            sortBy: 'citationCount',
            filters: { 
              yearRange: { start: 2010, end: 2024 },
              hasAbstract: true,
              minCitationCount: 1 // Lower threshold to capture more papers
            }
          };
          
        default:
          // Final comprehensive search for any additional iterations
          return {
            query: await generateFinalComprehensiveQuery(initialQuery, searchHistory),
            sources: ['crossref', 'openalex', 'arxiv'],
            strategy: 'final',
            maxResults: 50,
            sortBy: 'citationCount',
            filters: { 
              yearRange: { start: 2005, end: 2024 }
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
async function executeIteration(config, originalQuery, searchHistory) {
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
  
  // Deduplicate and rank
  const deduplicated = deduplicateResults(allResults);
  const ranked = rankResults(deduplicated, query);
  
  return ranked.slice(0, maxResults);
}

// Optimized Gemini-powered query enhancement for faster processing
async function generateGeminiEnhancedQuery(originalQuery, searchHistory, iteration, strategy) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });
  
  // Simplified context for faster processing
  const previousResults = searchHistory.flatMap(h => h.results);
  const totalPapers = previousResults.length;
  const recentResults = searchHistory.length > 0 ? searchHistory[searchHistory.length - 1].results : [];
  
  // Use simplified prompt for faster response
  const prompt = `Generate an optimized search query for academic papers.

ORIGINAL QUERY: "${originalQuery}"
ITERATION: ${iteration}/4
STRATEGY: ${strategy}
PAPERS FOUND SO FAR: ${totalPapers}
RECENT RESULTS: ${recentResults.length}

INSTRUCTIONS:
- ${iteration === 1 ? 'Use broad, inclusive terms to capture the full scope' : 
    iteration === 2 ? 'Focus on specific technical aspects and implementations' : 
    iteration === 3 ? 'Explore related fields and interdisciplinary connections' : 
    'Fill any remaining gaps with comprehensive coverage'}
- Keep query concise (3-8 words)
- Use academic terminology
- Avoid repeating previous queries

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
    
    console.log(`  🤖 Gemini enhanced query: "${originalQuery}" → "${enhancedQuery}"`);
    return enhancedQuery;
  } catch (error) {
    console.error("Error generating Gemini enhanced query:", error);
    return fallbackQueryEnhancement(originalQuery, searchHistory, strategy);
  }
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

// Fallback query enhancement when Gemini fails
function fallbackQueryEnhancement(originalQuery, searchHistory, strategy) {
  if (searchHistory.length === 0) return originalQuery;
  
  const insights = extractInsights(searchHistory[searchHistory.length - 1].results);
  const keyTerms = extractKeyTerms(insights);
  
  // Generate focused query
  const focusedTerms = keyTerms.slice(0, 3);
  const refinedQuery = `${originalQuery} ${focusedTerms.join(' ')}`;
  
  console.log(`  🔄 Fallback query refined: "${originalQuery}" → "${refinedQuery}"`);
  return refinedQuery;
}

// Refine query based on previous search results (now uses Gemini)
async function refineQuery(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'focused');
}

// Generate complementary query for broader coverage (now uses Gemini)
async function generateComplementaryQuery(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'broad');
}

// Generate semantic variations for comprehensive search (now uses Gemini)
async function generateSemanticVariations(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'semantic');
}

// Generate related work query based on found papers (now uses Gemini)
async function generateRelatedWorkQuery(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'related');
}

// Generate final comprehensive query (now uses Gemini)
async function generateFinalComprehensiveQuery(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  return await generateGeminiEnhancedQuery(originalQuery, searchHistory, searchHistory.length + 1, 'comprehensive');
}

// Generate intermediate summary for each iteration
async function generateIterativeSummary(query, results, searchHistory, iteration) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });
  
  const previousIterations = searchHistory.length;
  const totalPapers = searchHistory.reduce((sum, h) => sum + h.results.length, 0) + results.length;
  
  const prompt = `Based on this research query: "${query}"

Current iteration ${iteration} found ${results.length} papers:
${results.slice(0, 5).map((p, i) => `${i+1}. ${p.title} (${p.year}) - ${p.source}`).join('\n')}

Previous iterations: ${previousIterations}
Total papers found so far: ${totalPapers}

Generate a concise, helpful summary (2-3 sentences) that follows Cicadus principles:
- Explain what we're discovering and why it matters
- Highlight key themes or patterns in accessible language
- Show how this builds our understanding of the topic
- Suggest what to explore next in clear, encouraging terms

Write like a smart, helpful peer who's excited about the research journey. Focus on helping users understand the value and implications of what we're finding.`;

  try {
    const result = await model.generateContent(prompt);
    return result.response.text().trim();
  } catch (error) {
    console.error("Error generating iterative summary:", error);
    return `I found ${results.length} papers in this search round, and we're building a comprehensive understanding of this important topic. Let me continue exploring to give you the full picture!`;
  }
}

// Generate final comprehensive summary
async function generateFinalSummary(query, allResults, searchHistory) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });
  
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

// Deduplicate results with improved logic
function deduplicateResults(results) {
  const seen = new Set();
  const unique = [];
  
  for (const paper of results) {
    // Create a more robust key for deduplication
    const key = createDeduplicationKey(paper);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(paper);
    } else {
      console.log(`🔄 Duplicate paper found and removed: ${paper.title}`);
    }
  }
  
  return unique;
}

// Create a robust deduplication key
function createDeduplicationKey(paper) {
  // Try multiple identifiers in order of preference
  if (paper.paperId) return `paperId:${paper.paperId}`;
  if (paper.doi) return `doi:${paper.doi.toLowerCase()}`;
  if (paper.arxivId) return `arxiv:${paper.arxivId}`;
  
  // Fallback to title + year + first author
  const title = (paper.title || '').toLowerCase().trim();
  const year = paper.year || 'unknown';
  const firstAuthor = paper.authors?.[0] || paper.author || 'unknown';
  
  return `title:${title}-year:${year}-author:${firstAuthor.toLowerCase()}`;
}

// Rank results by relevance
function rankResults(results, query) {
  return results.sort((a, b) => {
    const scoreA = calculateRelevanceScore(a, query);
    const scoreB = calculateRelevanceScore(b, query);
    return scoreB - scoreA;
  });
}

// Calculate relevance score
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
