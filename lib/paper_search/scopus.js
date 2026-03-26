/**
 * Scopus Search API integration.
 * Uses Elsevier's Scopus Search API (https://api.elsevier.com/content/search/scopus).
 * Returns metadata + DOI so the existing pipeline can resolve to PDF (Unpaywall, arXiv, etc.) → download → extract.
 *
 * Requires: SCOPUS_API_KEY or ELSEVIER_API_KEY in environment.
 * Rate limits: 20,000 requests/week, 9 requests/second (Search API).
 */

import axios from 'axios';

const SCOPUS_SEARCH_BASE = 'https://api.elsevier.com/content/search/scopus';

// Throttle: 9 req/s max per Elsevier docs
const MIN_REQUEST_INTERVAL_MS = 120;
let lastRequestTime = 0;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getApiKey() {
  return process.env.SCOPUS_API_KEY || process.env.ELSEVIER_API_KEY;
}

/**
 * Build Scopus boolean query from free-text search.
 * TITLE-ABS-KEY searches title, abstract, and author keywords.
 *
 * Strategy: take the first 2 most important terms as required (AND),
 * then add remaining terms as optional (OR) to widen the result set
 * while keeping relevance. This avoids the all-AND problem where
 * 5+ required terms returns almost nothing.
 */
function buildScopusQuery(freeText) {
  const cleaned = String(freeText).replace(/"/g, ' ').replace(/[()]/g, ' ').trim();
  if (!cleaned) return 'TITLE-ABS-KEY(*)';

  const stopWords = new Set([
    'i', 'me', 'my', 'we', 'our', 'you', 'your', 'it', 'its', 'the', 'a', 'an',
    'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from',
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
    'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might',
    'can', 'need', 'want', 'find', 'get', 'show', 'give', 'about', 'related',
    'relevant', 'paper', 'papers', 'research', 'study', 'list', 'out', 'that',
    'this', 'these', 'those', 'what', 'which', 'who', 'how', 'not', 'all', 'any',
    'both', 'each', 'some', 'using', 'also', 'very', 'just', 'than', 'then',
    'post', 'pre', 'new', 'based', 'between', 'through', 'after', 'before',
  ]);

  const terms = cleaned
    .toLowerCase()
    .split(/[-\s]+/)
    .map(w => w.replace(/[^a-z0-9]/g, ''))
    .filter(w => w.length >= 3 && !stopWords.has(w));

  if (terms.length === 0) return 'TITLE-ABS-KEY(*)';
  if (terms.length === 1) return `TITLE-ABS-KEY(${terms[0]})`;

  // First 2 terms are required (AND) -- these anchor the search
  const required = terms.slice(0, 2).map(t => `TITLE-ABS-KEY(${t})`);

  // Remaining terms (up to 4 more) are optional (OR) -- they widen results
  const optional = terms.slice(2, 6);

  if (optional.length === 0) {
    return required.join(' AND ');
  }

  const optionalClause = optional.map(t => `TITLE-ABS-KEY(${t})`).join(' OR ');
  return `${required.join(' AND ')} AND (${optionalClause})`;
}

/**
 * Normalize a single Scopus API entry to our pipeline format
 * (same shape as crossref/openalex: title, authors, abstract, doi, year, url, source, citationCount, venue).
 */
function normalizeEntry(entry) {
  const title = entry['dc:title'] || 'Untitled';
  const abstract = entry['dc:description'] || 'No abstract available';
  const doi = entry['prism:doi'] || null;
  const coverDate = entry['prism:coverDate'];
  const year = coverDate ? parseInt(coverDate.substring(0, 4), 10) : null;
  const citationCount = parseInt(entry['citedby-count'], 10) || 0;
  const venue = entry['prism:publicationName'] || 'Unknown';

  const authorList = entry.author;
  const authors = Array.isArray(authorList)
    ? authorList.map((a) => {
        const name = a.authname || [a['given-name'], a.surname].filter(Boolean).join(' ').trim();
        return { name: name || 'Unknown', family: a.surname, given: a['given-name'] };
      })
    : [];

  const url = doi ? `https://doi.org/${doi}` : entry['prism:url'] || '';
  const id = entry['dc:identifier'] || doi || `scopus:${title?.slice(0, 50)}`;

  return {
    id,
    title,
    authors: authors.map((a) => (typeof a === 'object' && a?.name ? a.name : a)),
    authorDetails: authors,
    abstract,
    year,
    doi,
    url,
    source: 'scopus',
    citationCount,
    venue,
    prismUrl: entry['prism:url'],
    scopusId: entry['dc:identifier']?.replace(/^SCOPUS_ID:/i, ''),
  };
}

/**
 * Advanced Scopus search with filters and sort.
 * Aligned with searchCrossrefAdvanced / searchOpenAlexAdvanced options where possible.
 */
export async function searchScopusAdvanced(query, options = {}) {
  const {
    maxResults = 20,
    yearRange = null,
    sortBy = 'relevance',
    hasAbstract = true,
  } = options;

  const apiKey = getApiKey();
  if (!apiKey) {
    console.warn('⚠️ Scopus API key not set (SCOPUS_API_KEY or ELSEVIER_API_KEY). Skipping Scopus.');
    return [];
  }

  const scopusQuery = buildScopusQuery(query);
  console.log(`🔍 Scopus Advanced Search: "${query}"`, options);
  console.log(`🔍 DEBUG [Scopus]: Query sent to API: ${scopusQuery}`);

  const params = {
    query: scopusQuery,
    count: Math.min(Math.max(1, maxResults), 50), // STANDARD view allows up to 200; 50 balances quality and quota
    start: 0,
    view: 'STANDARD',
    httpAccept: 'application/json',
  };

  if (sortBy === 'citationCount') {
    params.sort = '-citedby-count';
  } else if (sortBy === 'date' || sortBy === 'published') {
    params.sort = '-coverDate';
  } else {
    params.sort = 'relevancy';
  }

  if (yearRange && (yearRange.start != null || yearRange.min != null) && (yearRange.end != null || yearRange.max != null)) {
    const start = yearRange.start ?? yearRange.min;
    const end = yearRange.end ?? yearRange.max;
    if (start != null && end != null) params.date = `${start}-${end}`;
  }

  try {
    const now = Date.now();
    const elapsed = now - lastRequestTime;
    if (elapsed < MIN_REQUEST_INTERVAL_MS) {
      await delay(MIN_REQUEST_INTERVAL_MS - elapsed);
    }
    lastRequestTime = Date.now();

    const response = await axios.get(SCOPUS_SEARCH_BASE, {
      params,
      timeout: 15000,
      headers: {
        'X-ELS-APIKey': apiKey,
        Accept: 'application/json',
        'User-Agent': 'Cicadus-Research/1.0 (https://cicadus.ai)',
      },
    });

    if (response.status === 429) {
      const remaining = response.headers['x-ratelimit-remaining'];
      console.warn(`⚠️ Scopus rate limit (429). Remaining: ${remaining}`);
      return [];
    }

    const data = response.data;
    const searchResults = data['search-results'];
    if (!searchResults) {
      console.log('❌ Scopus: unexpected response shape');
      console.log('🔍 DEBUG [Scopus]: Raw response:', JSON.stringify(data).slice(0, 500));
      return [];
    }

    // Log total results from API
    const totalResults = searchResults['opensearch:totalResults'];
    console.log(`🔍 DEBUG [Scopus]: API reports ${totalResults} total results`);

    const entries = searchResults.entry;
    
    // Check if entries is an error response (Scopus returns error as entry when something is wrong)
    if (!entries) {
      console.log('❌ Scopus: No entries in response');
      console.log('🔍 DEBUG [Scopus]: searchResults keys:', Object.keys(searchResults));
      return [];
    }

    // Handle single entry (could be error or single result)
    if (!Array.isArray(entries)) {
      // Check if it's an error entry
      if (entries.error) {
        console.log(`❌ Scopus API returned error: ${entries.error}`);
        return [];
      }
      const single = [entries];
      console.log('🔍 DEBUG [Scopus]: Single entry raw:', JSON.stringify(single[0]).slice(0, 500));
      const normalized = single.map(normalizeEntry);
      console.log(`✅ Scopus found ${normalized.length} paper(s)`);
      console.log(`🔍 DEBUG [Scopus]: Retrieved ${normalized.length} paper(s). First titles:`, normalized.slice(0, 3).map(p => p.title));
      return normalized;
    }

    // Check if first entry is an error
    if (entries[0]?.error) {
      console.log(`❌ Scopus API returned error: ${entries[0].error}`);
      return [];
    }

    // Log first raw entry for debugging
    console.log('🔍 DEBUG [Scopus]: First entry raw:', JSON.stringify(entries[0]).slice(0, 500));

    const normalized = entries.map(normalizeEntry);
    console.log(`✅ Scopus found ${normalized.length} papers`);
    console.log(`🔍 DEBUG [Scopus]: Retrieved ${normalized.length} paper(s). First titles:`, normalized.slice(0, 3).map(p => p.title));
    return normalized;
  } catch (error) {
    if (error.response) {
      if (error.response.status === 401) {
        console.error('Scopus API: invalid or missing API key');
      } else if (error.response.status === 429) {
        console.error('Scopus API: quota exceeded (429)');
      } else {
        console.error(`Scopus API error ${error.response.status}:`, error.response.data?.message || error.message);
      }
    } else {
      console.error('Scopus network error:', error.message);
    }
    return [];
  }
}

/**
 * Legacy simple search for backward compatibility.
 */
export async function searchScopus(query, maxResults = 10) {
  return searchScopusAdvanced(query, { maxResults, sortBy: 'relevance' });
}
