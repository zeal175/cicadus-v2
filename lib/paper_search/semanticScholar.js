import axios from "axios";
import { withErrorHandling, withRetry, APIError, RateLimitError } from './errorHandler.js';
import { withCache, semanticScholarRateLimiter } from './cache.js';

let skipPublicSemanticScholarUntil = 0;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Core search function with rate limiting
async function _searchSemanticScholarAdvanced(query, options = {}) {
  // Rate limiting
  await semanticScholarRateLimiter.waitIfNeeded();
  const {
    maxResults = 20,
    fields = ['title', 'authors', 'abstract', 'doi', 'year', 'fieldsOfStudy', 'citationCount', 'influentialCitationCount', 'isOpenAccess', 'openAccessPdf', 'venue', 'publicationVenue', 'publicationDate'],
    sortBy = 'relevance', // relevance, citationCount, year
    yearRange = null,
    fieldsOfStudy = null,
    isOpenAccess = null,
    minCitationCount = null
  } = options;

  const baseUrl = "https://api.semanticscholar.org/graph/v1/paper/search";
  console.log(`🔍 Semantic Scholar Advanced Search: "${query}"`, options);

  const searchParams = {
    query: query,
    fields: fields.join(','),
    limit: Math.min(maxResults, 100), // SS max is 100
    sort: sortBy,
    ...(yearRange && { year: yearRange }),
    ...(fieldsOfStudy && { fieldsOfStudy: fieldsOfStudy }),
    ...(isOpenAccess !== null && { isOpenAccess: isOpenAccess }),
    ...(minCitationCount && { minCitationCount: minCitationCount })
  };

  try {
    const hasApiKey = Boolean(process.env.SEMANTIC_SCHOLAR_API_KEY);
    const now = Date.now();

    // In public/no-key mode, skip repeated attempts during cooldown after a 429.
    if (!hasApiKey && now < skipPublicSemanticScholarUntil) {
      const secondsLeft = Math.ceil((skipPublicSemanticScholarUntil - now) / 1000);
      console.log(`⏭️ Skipping Semantic Scholar (public mode cooldown active: ${secondsLeft}s left)`);
      return [];
    }

    const headers = {};
    
    // Add API key if available
    if (hasApiKey) {
      headers['x-api-key'] = process.env.SEMANTIC_SCHOLAR_API_KEY;
      console.log(`🔑 Using Semantic Scholar API key`);
    } else {
      console.log(`⚠️ No Semantic Scholar API key found - using public API with rate limits`);
    }
    
    const response = await axios.get(baseUrl, { 
      params: searchParams,
      headers
    });
    const papers = response.data?.data || [];
    
    console.log(`✅ Semantic Scholar found ${papers.length} papers`);
    
    // Add source metadata and extract openAccessPdfUrl for the PDF resolver
    return papers.map(paper => ({
      ...paper,
      source: 'semanticScholar',
      venue: paper.venue || paper.publicationVenue?.name || paper.venue,
      issn: paper.publicationVenue?.issn || null,
      issnList: [paper.publicationVenue?.issn, ...(paper.publicationVenue?.alternate_issns || [])].filter(Boolean),
      openAccessPdfUrl: paper.openAccessPdf?.url || null,
      searchStrategy: sortBy,
      searchOptions: options
    }));
    
  } catch (error) {
    if (error.response && error.response.status === 429) {
      const retryAfter = error.response.headers['retry-after'] || 60;

      // In no-key mode, don't block pipeline with wait/retry loops.
      if (!process.env.SEMANTIC_SCHOLAR_API_KEY) {
        skipPublicSemanticScholarUntil = Date.now() + (Number(retryAfter) * 1000);
        console.warn(`⚠️ Semantic Scholar public API rate-limited. Skipping and moving forward for ${retryAfter}s.`);
        return [];
      }

      throw new RateLimitError(
        `Semantic Scholar rate limit exceeded. Retry after ${retryAfter} seconds.`,
        retryAfter
      );
    }
    
    if (error.response) {
      throw new APIError(
        `Semantic Scholar API error: ${error.response.status} ${error.response.statusText}`,
        error.response.status,
        'Semantic Scholar'
      );
    }
    
    throw error;
  }
}

// Enhanced Semantic Scholar search with error handling and caching
export const searchSemanticScholarAdvanced = withCache(
  withRetry(
    withErrorHandling(_searchSemanticScholarAdvanced, 'Semantic Scholar'),
    process.env.SEMANTIC_SCHOLAR_API_KEY ? 3 : 1
  ),
  'semanticScholar'
);

// Multiple search strategies for successive search
export async function searchSemanticScholarMultiStrategy(query, options = {}) {
  const strategies = [
    { ...options, sortBy: 'relevance' },
    { ...options, sortBy: 'citationCount' },
    { ...options, sortBy: 'year' }
  ];

  const allResults = [];
  
  for (const strategy of strategies) {
    try {
      const results = await searchSemanticScholarAdvanced(query, strategy);
      allResults.push(...results);
      
      // Small delay between requests to be respectful
      await delay(500);
    } catch (error) {
      console.error(`Error with strategy ${strategy.sortBy}:`, error.message);
    }
  }

  // Deduplicate and rank results
  return deduplicateAndRankResults(allResults);
}

// Legacy function for backward compatibility
export async function searchSemanticScholar(topic, retryCount = 1) {
  console.log("Using legacy Semantic Scholar search, consider upgrading to searchSemanticScholarAdvanced");
  
  const baseUrl = "https://api.semanticscholar.org/graph/v1/paper/search";
  console.log("Searching Semantic Scholar for: ", topic);
  
  // Extract field and domain information
  const fieldMatch = topic.match(/in\s+([^,]+?)(?:\s+specifically|$)/i);
  const domainMatch = topic.match(/specifically\s+([^,]+)(?:$|,)/i);
  
  // Build search parameters
  const searchParams = {
    query: topic,
    fields: "title,authors,abstract,doi,year,fieldsOfStudy",
    limit: 10,
  };

  try {
    const response = await axios.get(baseUrl, { params: searchParams });
    const papers = response.data?.data || [];
    
    // Filter results by field if specified
    if (fieldMatch) {
      const targetField = fieldMatch[1].trim().toLowerCase();
      return papers.filter(paper => {
        const paperFields = paper.fieldsOfStudy?.map(f => f.toLowerCase()) || [];
        return paperFields.some(field => 
          field === targetField || 
          field.includes(targetField) || 
          targetField.includes(field)
        );
      });
    }
    
    return papers;
  } catch (error) {
    if (error.response && error.response.status === 429 && retryCount > 0) {
      if (!process.env.SEMANTIC_SCHOLAR_API_KEY) {
        console.warn("⚠️ Semantic Scholar public API rate-limited in legacy mode. Skipping and moving forward.");
        return [];
      }
      console.error("Semantic Scholar rate limit exceeded:", error.message);
      await delay(1000);
      return await searchSemanticScholar(topic, retryCount - 1);
    } else {
      console.error("Semantic Scholar error:", error.message);
      return [];
    }
  }
}

// Helper function to deduplicate and rank results
function deduplicateAndRankResults(results) {
  const seen = new Set();
  const unique = [];
  
  for (const paper of results) {
    const key = paper.paperId || paper.doi || paper.title;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(paper);
    }
  }
  
  // Sort by relevance score (citation count + recency)
  return unique.sort((a, b) => {
    const scoreA = calculateRelevanceScore(a);
    const scoreB = calculateRelevanceScore(b);
    return scoreB - scoreA;
  });
}

function calculateRelevanceScore(paper) {
  let score = 0;
  
  // Citation count (if available)
  if (paper.citationCount) {
    score += Math.log(paper.citationCount + 1) * 10;
  }
  
  // Influential citation count
  if (paper.influentialCitationCount) {
    score += paper.influentialCitationCount * 5;
  }
  
  // Recency bonus
  if (paper.year) {
    score += (paper.year - 2010) * 0.5;
  }
  
  // Open access bonus
  if (paper.isOpenAccess) {
    score += 2;
  }
  
  return score;
}

export const SEMANTIC_SCHOLAR_CITATION_FIELDS = [
  "title",
  "abstract",
  "year",
  "authors",
  "url",
  "externalIds",
  "paperId",
  "venue",
];

function normalizeDoiForLookup(doi) {
  if (!doi) return null;
  const match = String(doi).match(/10\.\d{4,}\/[^\s"'<>]+/i);
  return match ? match[0].replace(/[).,;:]+$/, "").toLowerCase() : null;
}

export function stripArxivVersion(arxivId) {
  if (!arxivId) return null;
  return String(arxivId).replace(/^arxiv:/i, "").replace(/v\d+$/i, "").trim();
}

export function isModernArxivId(arxivId) {
  const id = stripArxivVersion(arxivId);
  if (!id || !/^\d{4}\.\d{4,5}$/.test(id)) return false;
  const month = parseInt(id.slice(2, 4), 10);
  return month >= 1 && month <= 12;
}

/**
 * Build a Semantic Scholar paper_id path segment (DOI:…, ARXIV:…, or raw id).
 * When preferArxiv is true, arXiv wins over DOI for lookup.
 */
export function buildSemanticScholarPaperId({ doi, arxivId, url, paperId, preferArxiv = false } = {}) {
  const normalizedDoi = normalizeDoiForLookup(doi);
  let arxiv = stripArxivVersion(arxivId);

  if (!arxiv && url) {
    const arxivMatch = String(url).match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
    if (arxivMatch) arxiv = stripArxivVersion(arxivMatch[1]);
  }

  if (preferArxiv && arxiv && isModernArxivId(arxiv)) {
    return `ARXIV:${arxiv}`;
  }
  if (normalizedDoi) {
    return `DOI:${normalizedDoi}`;
  }
  if (arxiv && isModernArxivId(arxiv)) {
    return `ARXIV:${arxiv}`;
  }
  if (paperId) return String(paperId);
  if (url && String(url).includes("doi.org")) {
    const fromUrl = normalizeDoiForLookup(String(url).split("doi.org/")[1]);
    if (fromUrl) return `DOI:${fromUrl}`;
  }
  return null;
}

export function normalizeSemanticScholarCitationHit(raw) {
  const paper = raw?.citingPaper || raw || {};
  const doi =
    normalizeDoiForLookup(paper.doi) ||
    normalizeDoiForLookup(paper.externalIds?.DOI);
  return {
    ...paper,
    doi,
    source: "semantic_scholar",
  };
}

/**
 * Fetch papers that cite the given Semantic Scholar paper id.
 * @returns {Promise<{ citations: object[], error: string|null }>}
 */
export async function fetchPaperCitations(paperId, options = {}) {
  const {
    limit = 20,
    fields = SEMANTIC_SCHOLAR_CITATION_FIELDS,
    timeout = 8000,
  } = options;

  if (!paperId) return { citations: [], error: "missing_paper_id" };

  const rawId = String(paperId);
  let pathId = rawId;
  if (/^DOI:/i.test(rawId)) {
    pathId = `DOI:${encodeURIComponent(rawId.slice(4))}`;
  } else if (/^ARXIV:/i.test(rawId)) {
    pathId = `ARXIV:${encodeURIComponent(rawId.slice(6))}`;
  } else {
    pathId = encodeURIComponent(rawId);
  }
  const citationsUrl = `https://api.semanticscholar.org/graph/v1/paper/${pathId}/citations`;

  try {
    await semanticScholarRateLimiter.waitIfNeeded();

    const headers = {};
    if (process.env.SEMANTIC_SCHOLAR_API_KEY) {
      headers["x-api-key"] = process.env.SEMANTIC_SCHOLAR_API_KEY;
    }

    const response = await axios.get(citationsUrl, {
      params: {
        fields: fields.join(","),
        limit: Math.min(limit, 100),
      },
      headers,
      timeout,
    });

    const citations = (response.data?.data || []).map(normalizeSemanticScholarCitationHit);
    return { citations, error: null };
  } catch (error) {
    const status = error.response?.status;
    const message = error.response?.statusText || error.message;
    return {
      citations: [],
      error: status ? `http_${status}` : message,
    };
  }
}

// Citation-based search functions
export async function searchSemanticScholarCitations(paperId, options = {}) {
  const { maxResults = 20 } = options;

  console.log(`🔗 Semantic Scholar Citation Search for paper: ${paperId}`);

  const { citations, error } = await fetchPaperCitations(paperId, { limit: maxResults });
  if (error) {
    console.error(`❌ Error searching citations for paper ${paperId}:`, error);
    throw new Error(error);
  }

  console.log(`✅ Found ${citations.length} papers that cite this work`);
  return citations.map((citation) => ({
    ...citation,
    source: "semanticScholar",
    searchStrategy: "citations",
  }));
}

export async function searchSemanticScholarReferences(paperId, options = {}) {
  const {
    maxResults = 20,
    fields = ['title', 'authors', 'abstract', 'doi', 'year', 'fieldsOfStudy', 'citationCount', 'influentialCitationCount', 'isOpenAccess', 'openAccessPdf', 'venue', 'publicationVenue', 'publicationDate'],
    sortBy = 'citationCount'
  } = options;

  console.log(`🔗 Semantic Scholar References Search for paper: ${paperId}`);

  try {
    const headers = {};
    if (process.env.SEMANTIC_SCHOLAR_API_KEY) {
      headers['x-api-key'] = process.env.SEMANTIC_SCHOLAR_API_KEY;
    }

    // Get papers that this paper references
    const referencesUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/references`;
    const referencesResponse = await axios.get(referencesUrl, {
      params: {
        fields: fields.join(','),
        limit: Math.min(maxResults, 100),
        sort: sortBy
      },
      headers
    });

    const references = referencesResponse.data.data || [];
    console.log(`✅ Found ${references.length} papers referenced by this work`);

    return references.map(reference => ({
      ...reference,
      source: 'semanticScholar',
      searchStrategy: 'references'
    }));

  } catch (error) {
    console.error(`❌ Error searching references for paper ${paperId}:`, error.message);
    throw error;
  }
}

export async function searchSemanticScholarRelated(paperId, options = {}) {
  const {
    maxResults = 20,
    fields = ['title', 'authors', 'abstract', 'doi', 'year', 'fieldsOfStudy', 'citationCount', 'influentialCitationCount', 'isOpenAccess', 'openAccessPdf', 'venue', 'publicationVenue', 'publicationDate'],
    sortBy = 'relevance'
  } = options;

  console.log(`🔗 Semantic Scholar Related Papers Search for paper: ${paperId}`);

  try {
    const headers = {};
    if (process.env.SEMANTIC_SCHOLAR_API_KEY) {
      headers['x-api-key'] = process.env.SEMANTIC_SCHOLAR_API_KEY;
    }

    // Get related papers
    const relatedUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/recommendations`;
    const relatedResponse = await axios.get(relatedUrl, {
      params: {
        fields: fields.join(','),
        limit: Math.min(maxResults, 100),
        sort: sortBy
      },
      headers
    });

    const related = relatedResponse.data.data || [];
    console.log(`✅ Found ${related.length} related papers`);

    return related.map(paper => ({
      ...paper,
      source: 'semanticScholar',
      searchStrategy: 'related'
    }));

  } catch (error) {
    console.error(`❌ Error searching related papers for paper ${paperId}:`, error.message);
    throw error;
  }
}

