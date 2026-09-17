/**
 * CORE API v3 integration.
 * Searches the world's largest open access collection (285M+ full-text papers).
 *
 * API: https://api.core.ac.uk/v3
 * Auth: Bearer token via CORE_API_KEY env var (free registration at core.ac.uk).
 *
 * CORE indexes institutional repositories where authors deposit postprints of
 * IEEE, ACM, Springer, and Elsevier papers (legal green open access), making it
 * a high-value source for full-text access without publisher API fees.
 */

import axios from 'axios';

const CORE_SEARCH_BASE = 'https://api.core.ac.uk/v3/search/works';
const CORE_WORKS_BASE = 'https://api.core.ac.uk/v3/works';
const CORE_DISCOVER_BASE = 'https://api.core.ac.uk/v3/discover';

const MIN_REQUEST_INTERVAL_MS = 200;
let lastRequestTime = 0;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getApiKey() {
  return process.env.CORE_API_KEY || '';
}

function getHeaders() {
  const apiKey = getApiKey();
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'Cicadus-Research/1.0 (https://cicadus.ai)',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  return headers;
}

/**
 * Normalize a CORE work record to the unified pipeline format.
 */
function normalizeWork(work) {
  const title = work.title || 'Untitled';
  const abstract = work.abstract || 'No abstract available';
  const doi = work.doi || null;
  const year = work.yearPublished || null;
  const citationCount = work.citationCount || 0;

  const authorList = work.authors || [];
  const authors = authorList.map((a) => {
    if (typeof a === 'string') return a;
    return a.name || [a.firstName, a.lastName].filter(Boolean).join(' ') || 'Unknown';
  });

  const downloadUrl = work.downloadUrl || null;
  const fullTextUrl = work.sourceFulltextUrls?.[0] || null;
  const url = doi ? `https://doi.org/${doi}` : work.links?.[0]?.url || downloadUrl || '';

  return {
    id: work.id ? `core:${work.id}` : doi || `core:${title?.slice(0, 50)}`,
    title,
    authors,
    abstract,
    year,
    doi,
    url,
    source: 'core',
    citationCount,
    venue: work.journals?.[0]?.title || work.publisher || 'Unknown',
    publisher: work.publisher || null,
    downloadUrl,
    fullTextUrl,
    language: work.language?.code || work.language?.name || null,
    documentType: work.documentType || null,
    openAccessPdfUrl: downloadUrl || fullTextUrl || null,
  };
}

/**
 * Search CORE for academic papers with filters.
 *
 * @param {string} query - Free-text search query
 * @param {object} options - Search options
 * @returns {Promise<Array>} Normalized paper results
 */
export async function searchCoreAdvanced(query, options = {}) {
  const {
    maxResults = 20,
    yearRange = null,
    sortBy = 'relevance',
    hasAbstract = false,
  } = options;

  const apiKey = getApiKey();
  if (!apiKey) {
    console.warn('⚠️ CORE_API_KEY not set. Skipping CORE search.');
    return [];
  }

  // Build query string with optional year filter
  let q = query;
  if (yearRange) {
    const start = yearRange.start ?? yearRange.min;
    const end = yearRange.end ?? yearRange.max;
    if (start && end) {
      q = `(${query}) AND yearPublished>=${start} AND yearPublished<=${end}`;
    }
  }

  console.log(`🔍 CORE Search: "${query}" (limit: ${maxResults})`);

  try {
    const now = Date.now();
    const elapsed = now - lastRequestTime;
    if (elapsed < MIN_REQUEST_INTERVAL_MS) {
      await delay(MIN_REQUEST_INTERVAL_MS - elapsed);
    }
    lastRequestTime = Date.now();

    const params = {
      q,
      limit: Math.min(Math.max(1, maxResults), 100),
      offset: 0,
    };

    if (sortBy === 'recency' || sortBy === 'date') {
      params.sort = 'recency';
    }

    const response = await axios.get(CORE_SEARCH_BASE, {
      params,
      timeout: 15000,
      headers: getHeaders(),
    });

    const data = response.data;
    if (!data || !data.results) {
      console.log('❌ CORE: unexpected response shape');
      return [];
    }

    console.log(`🔍 CORE: API reports ${data.totalHits || 0} total hits`);

    const results = data.results || [];
    const normalized = results.map(normalizeWork);

    // Optional: filter out papers without abstracts
    const filtered = hasAbstract
      ? normalized.filter((p) => p.abstract && p.abstract !== 'No abstract available' && p.abstract.length > 50)
      : normalized;

    console.log(`✅ CORE found ${filtered.length} papers`);
    return filtered;
  } catch (error) {
    if (error.response) {
      if (error.response.status === 401) {
        console.error('CORE API: invalid or missing API key');
      } else if (error.response.status === 429) {
        console.warn('CORE API: rate limit exceeded');
      } else {
        console.error(`CORE API error ${error.response.status}:`, error.response.data?.message || error.message);
      }
    } else {
      console.error('CORE network error:', error.message);
    }
    return [];
  }
}

/**
 * Legacy simple search for backward compatibility.
 */
export async function searchCore(query, maxResults = 10) {
  return searchCoreAdvanced(query, { maxResults, sortBy: 'relevance' });
}

/**
 * Resolve a DOI to a CORE download URL.
 * Uses the CORE discover endpoint to find a full-text link for a given DOI.
 *
 * @param {string} doi - The DOI to look up
 * @returns {Promise<{downloadUrl: string|null, source: string}>}
 */
export async function resolveDoiViaCORE(doi) {
  if (!doi) return { downloadUrl: null, source: 'core' };

  const apiKey = getApiKey();
  if (!apiKey) return { downloadUrl: null, source: 'core' };

  const cleanDoi = doi.replace(/^https?:\/\/doi\.org\//i, '').trim();
  if (!cleanDoi) return { downloadUrl: null, source: 'core' };

  try {
    const now = Date.now();
    const elapsed = now - lastRequestTime;
    if (elapsed < MIN_REQUEST_INTERVAL_MS) {
      await delay(MIN_REQUEST_INTERVAL_MS - elapsed);
    }
    lastRequestTime = Date.now();

    console.log(`🔍 CORE DOI lookup: ${cleanDoi}`);

    const response = await axios.post(
      CORE_DISCOVER_BASE,
      { doi: cleanDoi },
      {
        timeout: 10000,
        headers: {
          ...getHeaders(),
          'Content-Type': 'application/json',
        },
      }
    );

    const data = response.data;
    if (data && data.fullTextLink) {
      console.log(`✅ CORE found full-text link for ${cleanDoi}: ${data.fullTextLink}`);
      return { downloadUrl: data.fullTextLink, source: 'core' };
    }

    return { downloadUrl: null, source: 'core' };
  } catch (error) {
    if (error.response?.status !== 404) {
      console.error(`❌ CORE DOI lookup error for ${cleanDoi}: ${error.message}`);
    }
    return { downloadUrl: null, source: 'core' };
  }
}
