import axios from 'axios';

// OpenAlex API - Free scholarly data
const OPENALEX_BASE_URL = 'https://api.openalex.org';

// Rate limiting for OpenAlex (100K requests/month free)
const rateLimiter = {
  requests: 0,
  resetTime: Date.now() + (24 * 60 * 60 * 1000), // 24 hours
  maxRequests: 100000
};

// Helper function to check rate limits
function checkRateLimit() {
  const now = Date.now();
  if (now > rateLimiter.resetTime) {
    rateLimiter.requests = 0;
    rateLimiter.resetTime = now + (24 * 60 * 60 * 1000);
  }
  
  if (rateLimiter.requests >= rateLimiter.maxRequests) {
    throw new Error('OpenAlex rate limit exceeded. Try again tomorrow.');
  }
  
  rateLimiter.requests++;
}

// Helper function to reconstruct abstract from inverted index
function reconstructAbstract(abstractInvertedIndex) {
  if (!abstractInvertedIndex) return null;
  
  const words = [];
  for (const [word, positions] of Object.entries(abstractInvertedIndex)) {
    for (const position of positions) {
      words[position] = word;
    }
  }
  
  return words.join(' ').replace(/\s+/g, ' ').trim();
}

// Helper function to format author names
function formatAuthors(authorships) {
  if (!authorships || !Array.isArray(authorships)) return [];
  
  return authorships.map(authorship => ({
    name: authorship.author?.display_name || 'Unknown Author',
    orcid: authorship.author?.orcid,
    affiliation: authorship.institutions?.[0]?.display_name
  }));
}

function normalizeYearRange(yearRange) {
  if (!yearRange) return null;
  const min = yearRange.min ?? yearRange.start;
  const max = yearRange.max ?? yearRange.end;
  if (!min || !max) return null;
  return { min, max };
}

function getPublisherFromLocation(primaryLocation) {
  const source = primaryLocation?.source;
  return (
    source?.host_organization_name ||
    primaryLocation?.publisher ||
    null
  );
}

function getIssnsFromLocation(primaryLocation) {
  const source = primaryLocation?.source;
  const values = [];
  if (source?.issn_l) values.push(source.issn_l);
  if (Array.isArray(source?.issn)) values.push(...source.issn);
  return values.filter(Boolean);
}

// Helper function to calculate relevance score
function calculateRelevanceScore(work, query) {
  const queryTerms = query.toLowerCase().split(/\s+/);
  const title = (work.title || '').toLowerCase();
  const abstract = (work.abstract || '').toLowerCase();
  
  let score = 0;
  
  // Title matches (higher weight)
  queryTerms.forEach(term => {
    if (title.includes(term)) score += 3;
    if (abstract.includes(term)) score += 1;
  });
  
  // Citation count bonus
  score += Math.log(work.cited_by_count + 1) * 0.5;
  
  // Recent papers bonus
  const currentYear = new Date().getFullYear();
  const yearDiff = currentYear - (work.publication_year || 0);
  if (yearDiff <= 5) score += 1;
  
  return score;
}

// Main search function
export async function searchOpenAlex(query, options = {}) {
  const {
    maxResults = 20,
    sortBy = 'relevance',
    yearRange = null,
    openAccessOnly = false
  } = options;
  
  try {
    checkRateLimit();
    
    console.log(`🔍 OpenAlex search: "${query}"`);
    
    // Build search parameters
    let searchQuery = query;
    
    // Add year range filter if specified
    const normalizedYearRange = normalizeYearRange(yearRange);
    if (normalizedYearRange) {
      searchQuery += ` AND publication_year:${normalizedYearRange.min}-${normalizedYearRange.max}`;
    }
    
    // Add open access filter if requested
    if (openAccessOnly) {
      searchQuery += ' AND is_oa:true';
    }
    
    // Build sort parameter
    let sortParam = 'relevance_score:desc';
    if (sortBy === 'citationCount') {
      sortParam = 'cited_by_count:desc';
    } else if (sortBy === 'date') {
      sortParam = 'publication_date:desc';
    }
    
    const url = `${OPENALEX_BASE_URL}/works`;
    const params = {
      search: searchQuery,
      per_page: Math.min(maxResults, 200), // OpenAlex max is 200
      sort: sortParam,
      select: 'id,title,abstract_inverted_index,authorships,publication_year,doi,open_access,cited_by_count,publication_date,primary_location,concepts,mesh,type,language'
    };
    
    console.log(`📡 OpenAlex URL: ${url}`);
    console.log(`📋 Params:`, params);
    
    const response = await axios.get(url, { 
      params,
      timeout: 10000,
      headers: {
        'User-Agent': 'Cicadus-Research-Platform/1.0 (https://github.com/your-repo)'
      }
    });
    
    if (!response.data || !response.data.results) {
      console.log('❌ No results from OpenAlex');
      return [];
    }
    
    const works = response.data.results;
    console.log(`✅ OpenAlex found ${works.length} results`);
    
    // Format results to match your existing structure
    const formattedResults = works.map(work => {
      const abstract = reconstructAbstract(work.abstract_inverted_index);
      const authors = formatAuthors(work.authorships);
      
      return {
        id: work.id?.replace('https://openalex.org/', '') || work.doi,
        title: work.title || 'Untitled',
        authors: authors.map(a => a.name),
        authorDetails: authors,
        abstract: abstract,
        year: work.publication_year,
        doi: work.doi,
        url: work.primary_location?.landing_page_url || work.doi,
        source: 'openalex',
        publisher: getPublisherFromLocation(work.primary_location),
        venue: work.primary_location?.source?.display_name || 'Unknown',
        issn: getIssnsFromLocation(work.primary_location)[0] || null,
        issnList: getIssnsFromLocation(work.primary_location),
        citationCount: work.cited_by_count || 0,
        openAccess: work.open_access?.is_oa || work.is_oa || false,
        openAccessUrl: work.open_access?.oa_url || null,
        publicationDate: work.publication_date,
        concepts: work.concepts?.map(c => c.display_name) || [],
        meshTerms: work.mesh || [],
        type: work.type,
        language: work.language,
        relevanceScore: calculateRelevanceScore(work, query)
      };
    });
    
    // Sort by relevance score
    formattedResults.sort((a, b) => b.relevanceScore - a.relevanceScore);
    
    console.log(`📊 OpenAlex results processed: ${formattedResults.length} papers`);
    return formattedResults;
    
  } catch (error) {
    console.error('❌ OpenAlex search error:', error.message);
    
    if (error.message.includes('rate limit')) {
      console.log('⏳ OpenAlex rate limit reached, skipping this source');
    } else if (error.code === 'ECONNABORTED') {
      console.log('⏰ OpenAlex request timeout, skipping this source');
    } else {
      console.log('🔧 OpenAlex error details:', error.response?.data || error.message);
    }
    
    return [];
  }
}

// Advanced search with filters
export async function searchOpenAlexAdvanced(query, options = {}) {
  const {
    maxResults = 20,
    sortBy = 'relevance',
    yearRange = null,
    openAccessOnly = false,
    concepts = [],
    meshTerms = [],
    language = 'en'
  } = options;
  
  try {
    checkRateLimit();
    
    console.log(`🔍 OpenAlex advanced search: "${query}"`);
    
    // Build complex search query
    let searchQuery = query;
    
    // Add concept filters
    if (concepts.length > 0) {
      const conceptQuery = concepts.map(c => `concepts.display_name:"${c}"`).join(' OR ');
      searchQuery += ` AND (${conceptQuery})`;
    }
    
    // Add MeSH terms filters
    if (meshTerms.length > 0) {
      const meshQuery = meshTerms.map(m => `mesh_terms:"${m}"`).join(' OR ');
      searchQuery += ` AND (${meshQuery})`;
    }
    
    // Add year range
    const normalizedYearRange = normalizeYearRange(yearRange);
    if (normalizedYearRange) {
      searchQuery += ` AND publication_year:${normalizedYearRange.min}-${normalizedYearRange.max}`;
    }
    
    // Add open access filter
    if (openAccessOnly) {
      searchQuery += ' AND is_oa:true';
    }
    
    // Add language filter
    if (language) {
      searchQuery += ` AND language:"${language}"`;
    }
    
    const url = `${OPENALEX_BASE_URL}/works`;
    const params = {
      search: searchQuery,
      per_page: Math.min(maxResults, 200),
      sort: sortBy === 'citationCount' ? 'cited_by_count:desc' : 'relevance_score:desc',
      select: 'id,title,abstract_inverted_index,authorships,publication_year,doi,open_access,cited_by_count,publication_date,primary_location,concepts,mesh,type,language,referenced_works_count,referenced_works'
    };
    
    const response = await axios.get(url, { 
      params,
      timeout: 15000,
      headers: {
        'User-Agent': 'Cicadus-Research-Platform/1.0'
      }
    });
    
    if (!response.data || !response.data.results) {
      return [];
    }
    
    const works = response.data.results;
    console.log(`✅ OpenAlex advanced search found ${works.length} results`);
    
    // Format results with enhanced metadata
    const formattedResults = works.map(work => {
      const abstract = reconstructAbstract(work.abstract_inverted_index);
      const authors = formatAuthors(work.authorships);
      
      return {
        id: work.id?.replace('https://openalex.org/', '') || work.doi,
        title: work.title || 'Untitled',
        authors: authors.map(a => a.name),
        authorDetails: authors,
        abstract: abstract,
        year: work.publication_year,
        doi: work.doi,
        url: work.primary_location?.landing_page_url || work.doi,
        source: 'openalex',
        publisher: getPublisherFromLocation(work.primary_location),
        venue: work.primary_location?.source?.display_name || 'Unknown',
        issn: getIssnsFromLocation(work.primary_location)[0] || null,
        issnList: getIssnsFromLocation(work.primary_location),
        citationCount: work.cited_by_count || 0,
        referenceCount: work.referenced_works_count || 0,
        openAccess: work.open_access?.is_oa || work.is_oa || false,
        openAccessUrl: work.open_access?.oa_url || null,
        publicationDate: work.publication_date,
        concepts: work.concepts?.map(c => ({
          name: c.display_name,
          score: c.score,
          level: c.level
        })) || [],
        meshTerms: work.mesh || [],
        type: work.type,
        language: work.language,
        relevanceScore: calculateRelevanceScore(work, query),
        searchStrategy: 'openalex_advanced'
      };
    });
    
    // Sort by relevance score
    formattedResults.sort((a, b) => b.relevanceScore - a.relevanceScore);
    
    return formattedResults;
    
  } catch (error) {
    console.error('❌ OpenAlex advanced search error:', error.message);
    return [];
  }
}

// Get work details by ID
export async function getOpenAlexWork(workId) {
  try {
    checkRateLimit();
    
    const url = `${OPENALEX_BASE_URL}/works/${workId}`;
    const response = await axios.get(url, {
      timeout: 10000,
      headers: {
        'User-Agent': 'Cicadus-Research-Platform/1.0'
      }
    });
    
    if (!response.data) return null;
    
    const work = response.data;
    const abstract = reconstructAbstract(work.abstract_inverted_index);
    const authors = formatAuthors(work.authorships);
    
    return {
      id: work.id?.replace('https://openalex.org/', '') || work.doi,
      title: work.title || 'Untitled',
      authors: authors.map(a => a.name),
      authorDetails: authors,
      abstract: abstract,
      year: work.publication_year,
      doi: work.doi,
      url: work.primary_location?.landing_page_url || work.doi,
      source: 'openalex',
      publisher: getPublisherFromLocation(work.primary_location),
      venue: work.primary_location?.source?.display_name || 'Unknown',
      issn: getIssnsFromLocation(work.primary_location)[0] || null,
      issnList: getIssnsFromLocation(work.primary_location),
      citationCount: work.cited_by_count || 0,
      openAccess: work.is_oa || false,
      publicationDate: work.publication_date,
      concepts: work.concepts?.map(c => c.display_name) || [],
      meshTerms: work.mesh_terms || [],
      type: work.type,
      language: work.language
    };
    
  } catch (error) {
    console.error('❌ OpenAlex work fetch error:', error.message);
    return null;
  }
}

// Get rate limit status
export function getOpenAlexRateLimitStatus() {
  const now = Date.now();
  const timeUntilReset = Math.max(0, rateLimiter.resetTime - now);
  const hoursUntilReset = Math.ceil(timeUntilReset / (1000 * 60 * 60));
  
  return {
    requestsUsed: rateLimiter.requests,
    requestsRemaining: Math.max(0, rateLimiter.maxRequests - rateLimiter.requests),
    resetInHours: hoursUntilReset,
    isLimited: rateLimiter.requests >= rateLimiter.maxRequests
  };
}