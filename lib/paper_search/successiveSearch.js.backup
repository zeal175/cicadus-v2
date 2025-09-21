import { 
  searchSemanticScholarAdvanced, 
  searchSemanticScholarMultiStrategy,
  searchSemanticScholarCitations,
  searchSemanticScholarReferences,
  searchSemanticScholarRelated
} from './semanticScholar.js';
import { searchCrossrefAdvanced, searchCrossrefMultiStrategy } from './crossref.js';
import { searchArxiv } from './arxiv.js';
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
  
  for (let iteration = 1; iteration <= searchPlan.iterations; iteration++) {
    console.log(`\n🔍 Successive Search Iteration ${iteration}/${searchPlan.iterations}`);
    
    const iterationConfig = searchPlan.getIterationConfig(iteration, searchHistory);
    const iterationResults = await executeIteration(iterationConfig, cleanQuery, searchHistory);
    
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
    
    // Delay between iterations to be respectful (longer for public APIs)
    if (iteration < searchPlan.iterations) {
      const delay = process.env.SEMANTIC_SCHOLAR_API_KEY ? 5000 : 15000;
      console.log(`⏳ Waiting ${delay/1000}s before next iteration...`);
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
  
  // Final deduplication across all iterations
  const finalDeduplicated = deduplicateResults(allResults);
  console.log(`🔄 Final deduplication: ${allResults.length} → ${finalDeduplicated.length} papers`);
  
  // Generate final comprehensive summary
  const finalSummary = await generateFinalSummary(cleanQuery, finalDeduplicated, searchHistory);
  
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
  // Comprehensive search with more iterations
  const hasApiKey = !!process.env.SEMANTIC_SCHOLAR_API_KEY;
  const iterations = hasApiKey ? 6 : 4; // Increased iterations for comprehensive coverage
  
  return {
    iterations,
    getIterationConfig: (iteration, searchHistory) => {
      switch (iteration) {
        case 1: // Broad exploration
          return {
            query: initialQuery,
            sources: ['arxiv', 'crossref'],
            strategy: 'broad',
            maxResults: 25,
            sortBy: 'relevance',
            filters: { 
              yearRange: { start: 2020, end: 2024 },
              hasAbstract: true
            }
          };
          
        case 2: // Focused search based on findings
          const focusedQuery = refineQuery(initialQuery, searchHistory);
          return {
            query: focusedQuery,
            sources: ['arxiv', 'crossref'],
            strategy: 'focused',
            maxResults: 20,
            sortBy: 'citationCount',
            filters: { 
              minCitationCount: 5,
              yearRange: { start: 2018, end: 2024 }
            }
          };
          
        case 3: // Semantic search with variations
          const semanticQuery = generateSemanticVariations(initialQuery, searchHistory);
          return {
            query: semanticQuery,
            sources: ['crossref'],
            strategy: 'semantic',
            maxResults: 20,
            sortBy: 'relevance',
            filters: { 
              yearRange: { start: 2015, end: 2024 },
              hasAbstract: true
            }
          };
          
        case 4: // Citation-based search (if we have API key)
          if (process.env.SEMANTIC_SCHOLAR_API_KEY) {
            return {
              query: initialQuery,
              sources: ['semanticScholar'],
              strategy: 'citations',
              maxResults: 20,
              sortBy: 'citationCount',
              filters: { 
                yearRange: { start: 2015, end: 2024 },
                minCitationCount: 10
              }
            };
          } else {
            // Fallback to complementary search
            const complementaryQuery = generateComplementaryQuery(initialQuery, searchHistory);
            return {
              query: complementaryQuery,
              sources: ['crossref'],
              strategy: 'complementary',
              maxResults: 20,
              sortBy: 'year',
              filters: { 
                yearRange: { start: 2015, end: 2024 }
              }
            };
          }
          
        case 5: // Temporal expansion (recent + foundational)
          return {
            query: initialQuery,
            sources: ['arxiv', 'crossref'],
            strategy: 'temporal',
            maxResults: 25,
            sortBy: 'year',
            filters: { 
              yearRange: { start: 2010, end: 2024 }
            }
          };
          
        case 6: // Co-author and related work discovery (API key only)
          if (process.env.SEMANTIC_SCHOLAR_API_KEY) {
            return {
              query: generateRelatedWorkQuery(initialQuery, searchHistory),
              sources: ['semanticScholar'],
              strategy: 'related',
              maxResults: 20,
              sortBy: 'relevance',
              filters: { 
                yearRange: { start: 2015, end: 2024 }
              }
            };
          } else {
            // Final comprehensive search
            return {
              query: generateFinalComprehensiveQuery(initialQuery, searchHistory),
              sources: ['crossref'],
              strategy: 'final',
              maxResults: 30,
              sortBy: 'citationCount',
              filters: { 
                yearRange: { start: 2010, end: 2024 }
              }
            };
          }
          
        default:
          // Final comprehensive search for any additional iterations
          return {
            query: generateFinalComprehensiveQuery(initialQuery, searchHistory),
            sources: ['crossref'],
            strategy: 'final',
            maxResults: 30,
            sortBy: 'citationCount',
            filters: { 
              yearRange: { start: 2010, end: 2024 }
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
  
  // Execute searches sequentially to avoid rate limits
  for (const source of sources) {
    try {
      console.log(`  🔍 Searching ${source}...`);
      
      let sourceResults = [];
      switch (source) {
        case 'semanticScholar':
          if (strategy === 'citations' && searchHistory.length > 0) {
            // Citation-based search using top papers from previous iterations
            const topPapers = searchHistory.flatMap(h => h.results)
              .filter(p => p.paperId && p.citationCount > 10)
              .sort((a, b) => (b.citationCount || 0) - (a.citationCount || 0))
              .slice(0, 3);
            
            if (topPapers.length > 0) {
              const citationResults = [];
              for (const paper of topPapers) {
                try {
                  const citations = await searchSemanticScholarCitations(paper.paperId, {
                    maxResults: Math.ceil(maxResults / (sources.length * topPapers.length)),
                    sortBy,
                    ...filters
                  });
                  citationResults.push(...citations);
                } catch (error) {
                  console.error(`Error getting citations for paper ${paper.paperId}:`, error.message);
                }
              }
              sourceResults = citationResults;
            } else {
              // Fallback to regular search
              sourceResults = await searchSemanticScholarAdvanced(query, {
                maxResults: Math.ceil(maxResults / sources.length),
                sortBy,
                ...filters
              });
            }
          } else if (strategy === 'related' && searchHistory.length > 0) {
            // Related work search using top papers from previous iterations
            const topPapers = searchHistory.flatMap(h => h.results)
              .filter(p => p.paperId && p.citationCount > 5)
              .sort((a, b) => (b.citationCount || 0) - (a.citationCount || 0))
              .slice(0, 2);
            
            if (topPapers.length > 0) {
              const relatedResults = [];
              for (const paper of topPapers) {
                try {
                  const related = await searchSemanticScholarRelated(paper.paperId, {
                    maxResults: Math.ceil(maxResults / (sources.length * topPapers.length)),
                    sortBy,
                    ...filters
                  });
                  relatedResults.push(...related);
                } catch (error) {
                  console.error(`Error getting related papers for paper ${paper.paperId}:`, error.message);
                }
              }
              sourceResults = relatedResults;
            } else {
              // Fallback to regular search
              sourceResults = await searchSemanticScholarAdvanced(query, {
                maxResults: Math.ceil(maxResults / sources.length),
                sortBy,
                ...filters
              });
            }
          } else {
            // Regular search
            sourceResults = await searchSemanticScholarAdvanced(query, {
              maxResults: Math.ceil(maxResults / sources.length),
              sortBy,
              ...filters
            });
          }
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
          
        default:
          console.warn(`Unknown source: ${source}`);
          continue;
      }
      
      allResults.push(...sourceResults);
      console.log(`  ✅ ${source}: ${sourceResults.length} papers`);
      
      // Delay between sources to be respectful (10 seconds for public APIs)
      const delay = process.env.SEMANTIC_SCHOLAR_API_KEY ? 3000 : 10000;
      console.log(`  ⏳ Waiting ${delay/1000}s before next source...`);
      await new Promise(resolve => setTimeout(resolve, delay));
      
    } catch (error) {
      console.error(`  ❌ Error searching ${source}:`, error.message);
      
      // If it's a rate limit error, wait longer and skip remaining sources
      if (error.message.includes('rate limit')) {
        console.log(`  ⏳ Rate limit hit for ${source}, waiting 60s...`);
        await new Promise(resolve => setTimeout(resolve, 60000));
        
        // Skip remaining sources to avoid more rate limits
        console.log(`  ⏭️ Skipping remaining sources to avoid rate limits`);
        break;
      }
      
      continue;
    }
  }
  
  // Deduplicate and rank
  const deduplicated = deduplicateResults(allResults);
  const ranked = rankResults(deduplicated, query);
  
  return ranked.slice(0, maxResults);
}

// Refine query based on previous search results
function refineQuery(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  const insights = extractInsights(searchHistory[searchHistory.length - 1].results);
  const keyTerms = extractKeyTerms(insights);
  
  // Generate focused query
  const focusedTerms = keyTerms.slice(0, 3); // Top 3 terms
  const refinedQuery = `${originalQuery} ${focusedTerms.join(' ')}`;
  
  console.log(`  🔄 Query refined: "${originalQuery}" → "${refinedQuery}"`);
  return refinedQuery;
}

// Generate complementary query for broader coverage
function generateComplementaryQuery(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  const allInsights = searchHistory.flatMap(h => extractInsights(h.results));
  const commonTerms = findCommonTerms(allInsights);
  
  // Generate broader query
  const complementaryTerms = commonTerms.slice(0, 2);
  const complementaryQuery = `${originalQuery} ${complementaryTerms.join(' ')}`;
  
  console.log(`  🔄 Complementary query: "${originalQuery}" → "${complementaryQuery}"`);
  return complementaryQuery;
}

// Generate semantic variations for comprehensive search
function generateSemanticVariations(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  const allInsights = searchHistory.flatMap(h => extractInsights(h.results));
  const keyTerms = extractKeyTerms(allInsights[0] || { commonTerms: [] });
  
  // Generate semantic variations
  const variations = [
    originalQuery,
    `${originalQuery} methodology`,
    `${originalQuery} applications`,
    `${originalQuery} challenges`,
    `${originalQuery} future directions`
  ];
  
  // Add key terms from previous results
  if (keyTerms.length > 0) {
    variations.push(`${originalQuery} ${keyTerms.slice(0, 2).join(' ')}`);
  }
  
  // Return the most promising variation
  const selectedVariation = variations[Math.floor(Math.random() * variations.length)];
  
  console.log(`  🔄 Semantic variation: "${originalQuery}" → "${selectedVariation}"`);
  return selectedVariation;
}

// Generate related work query based on found papers
function generateRelatedWorkQuery(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  const allInsights = searchHistory.flatMap(h => extractInsights(h.results));
  const topFields = getTopItems(allInsights.flatMap(i => i.fieldsOfStudy), 3);
  const topVenues = getTopItems(allInsights.flatMap(i => i.venues), 2);
  
  // Build related work query
  let relatedQuery = originalQuery;
  
  if (topFields.length > 0) {
    relatedQuery += ` ${topFields.slice(0, 2).map(f => f.item).join(' ')}`;
  }
  
  console.log(`  🔄 Related work query: "${originalQuery}" → "${relatedQuery}"`);
  return relatedQuery;
}

// Generate final comprehensive query
function generateFinalComprehensiveQuery(originalQuery, searchHistory) {
  if (searchHistory.length === 0) return originalQuery;
  
  const allInsights = searchHistory.flatMap(h => extractInsights(h.results));
  const commonTerms = findCommonTerms(allInsights);
  const keyTerms = extractKeyTerms(allInsights[0] || { commonTerms: [] });
  
  // Combine original query with most important terms
  const importantTerms = [...commonTerms.slice(0, 2), ...keyTerms.slice(0, 2)];
  const uniqueTerms = [...new Set(importantTerms)];
  
  const comprehensiveQuery = `${originalQuery} ${uniqueTerms.join(' ')}`;
  
  console.log(`  🔄 Final comprehensive query: "${originalQuery}" → "${comprehensiveQuery}"`);
  return comprehensiveQuery;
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

Generate a concise summary (2-3 sentences) that:
- Acknowledges the current findings
- Highlights key themes or patterns emerging
- Suggests what to explore next
- Builds on previous iterations

Focus on the evolution of understanding, not just listing papers.`;

  try {
    const result = await model.generateContent(prompt);
    return result.response.text().trim();
  } catch (error) {
    console.error("Error generating iterative summary:", error);
    return `Found ${results.length} papers in iteration ${iteration}. Building comprehensive understanding...`;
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

Generate a comprehensive final summary (3-4 sentences) that:
- Synthesizes the key findings across all iterations
- Highlights the most important papers and themes
- Provides insights about the research landscape
- Suggests next steps for deeper exploration

Be authoritative and insightful, not just descriptive.`;

  try {
    const result = await model.generateContent(prompt);
    return result.response.text().trim();
  } catch (error) {
    console.error("Error generating final summary:", error);
    return `Comprehensive search completed: ${allResults.length} papers found across ${sources.join(', ')} sources.`;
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
  const sourceWeights = { semanticScholar: 1.0, crossref: 0.8, arxiv: 0.6 };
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
