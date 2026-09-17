import axios from "axios";
import xml2js from "xml2js";
import { extractAndAnalyzePdfCitations } from './pdfCitationExtractor.js';

let skipArxivUntil = 0;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Map of fields to arXiv categories
const FIELD_CATEGORIES = {
  'computer science': 'cs',
  'computer vision': 'cs.CV',
  'artificial intelligence': 'cs.AI',
  'machine learning': 'cs.LG',
  'robotics': 'cs.RO',
  'computation and language': 'cs.CL',
  'neural networks': 'cs.NE',
  'mathematics': 'math',
  'physics': 'physics',
  'quantum': 'quant-ph',
  'statistics': 'stat',
  'biology': 'q-bio',
  'financial': 'q-fin'
};

// Map of subfields to specific categories
const SUBFIELD_CATEGORIES = {
  'vision': 'cs.CV',
  'nlp': 'cs.CL',
  'natural language': 'cs.CL',
  'deep learning': 'cs.LG',
  'reinforcement learning': 'cs.LG',
  'neural': 'cs.NE',
  'robotics': 'cs.RO',
  'ai': 'cs.AI'
};

/**
 * Clean and format search query for arXiv API
 * @param {string} query - Raw search query
 * @returns {string} - Cleaned query
 */
function cleanSearchQuery(query) {
  // Remove common prefixes that aren't part of the actual paper title
  const prefixesToRemove = [
    'generate a citation tree for',
    'citation tree for',
    'search for',
    'find paper',
    'find',
    'search',
    'paper titled',
    'paper about',
    'paper on',
    'paper',
    'article about',
    'article on',
    'article',
    'research on',
    'research about',
    'research',
  ];

  let cleanQuery = query.trim();
  
  // Remove prefixes
  for (const prefix of prefixesToRemove) {
    if (cleanQuery.toLowerCase().startsWith(prefix.toLowerCase())) {
      cleanQuery = cleanQuery.substring(prefix.length).trim();
    }
  }

  // Remove quotes at start/end if present
  cleanQuery = cleanQuery.replace(/^["']|["']$/g, '').trim();
  
  // Remove any remaining quotes
  cleanQuery = cleanQuery.replace(/["']/g, '');

  // CRITICAL FIX: Clean newlines and preserve special characters like colons
  cleanQuery = cleanQuery
    .replace(/\n/g, ' ')           // Replace newlines with spaces
    .replace(/\r/g, ' ')           // Replace carriage returns with spaces
    .replace(/\s+/g, ' ')          // Normalize multiple spaces to single space
    .trim();                       // Remove leading/trailing spaces

  console.log("🧹 Cleaned query:", cleanQuery);
  console.log("🔍 Query length:", cleanQuery.length);
  console.log("🔍 Contains colon:", cleanQuery.includes(':'));
  console.log("🔍 Contains newlines:", cleanQuery.includes('\n'));
  
  return cleanQuery;
}

function pickNamespacedField(entry, localName) {
  if (!entry || typeof entry !== 'object') return null;
  const key = Object.keys(entry).find((name) => name === localName || name.endsWith(`:${localName}`));
  if (!key) return null;
  const value = entry[key];
  if (value && typeof value === 'object' && value._) return String(value._).trim();
  return typeof value === 'string' ? value.trim() : null;
}

/**
 * Format paper data to match UI requirements
 * @param {Object} entry - arXiv API entry
 * @returns {Object} - Formatted paper data
 */
function formatPaperData(entry) {
  const id = entry.id.split('/').pop().split('v')[0];
  const authors = Array.isArray(entry.author) ? entry.author.map(a => a.name) : [entry.author.name];
  const arxivDoi = pickNamespacedField(entry, 'doi');
  const journalRef = pickNamespacedField(entry, 'journal_ref');
  
  return {
    id: id,
    title: entry.title.trim(),
    author: authors.join(', '), // String format for display
    authors: authors, // Array format for processing
    abstract: entry.summary?.trim() || 'No abstract available',
    year: new Date(entry.published).getFullYear(),
    url: `https://arxiv.org/abs/${id}`,
    link: `https://arxiv.org/abs/${id}`, // Alternative URL field
    pdf_url: `https://arxiv.org/pdf/${id}.pdf`,
    citations: null, // Will be populated by citation analysis
    isArxiv: true,
    source: 'arxiv',
    categories: entry.category?.term || [],
    published: entry.published,
    updated: entry.updated,
    doi: arxivDoi || null,
    arxivDoi: arxivDoi || null,
    journalRef: journalRef || null,
    venue: journalRef || 'arXiv'
  };
}

/**
 * Search arXiv API with multiple strategies
 * Strategy 1 (MAIN): Any words in title with year range - most flexible and effective
 * Strategy 2: Exact title match - for precise searches
 * Strategy 3: All words in title - for strict matching
 * Strategy 4: Abstract search - broader search
 * Strategy 5: All fields search - fallback option
 * 
 * @param {string} query - Search query
 * @param {number} maxResults - Maximum number of results
 * @returns {Promise<Array>} - Search results
 */
export async function searchArxiv(query, maxResults = 5) {
  const cleanQuery = cleanSearchQuery(query);
  const now = Date.now();
  if (now < skipArxivUntil) {
    const secondsLeft = Math.ceil((skipArxivUntil - now) / 1000);
    console.warn(`⏭️ Skipping arXiv search (cooldown active: ${secondsLeft}s left)`);
    return [];
  }
  
  // Generate search strategies - IMPROVED ORDER for better accuracy
  const searchStrategies = [
    // Strategy 1: Title field search without quotes (MAIN STRATEGY)
    {
      query: `ti:${cleanQuery}`,
      description: "Title field search without quotes (MAIN STRATEGY)"
    },
    // Strategy 2: Exact title without prefix (fallback)
    {
      query: `"${cleanQuery}"`,
      description: "Exact title with quotes (all fields)"
    },
    // Strategy 3: Any words in title (OR logic for flexibility)
    {
      query: `ti:(${cleanQuery.split(/\s+/).join(' OR ')})`,
      description: "Any words in title (OR logic)"
    },
    // Strategy 4: Key words in title (OR logic for flexibility)
    {
      query: `ti:(${cleanQuery.split(/\s+/).slice(0, 4).join(' OR ')})`,
      description: "Key words in title (OR logic)"
    },
    // Strategy 5: All fields search with key words
    {
      query: `all:(${cleanQuery.split(/\s+/).slice(0, 4).join(' OR ')})`,
      description: "All fields search with key words"
    }
  ];

  // Try each strategy until we find results
  for (let i = 0; i < searchStrategies.length; i++) {
    const strategy = searchStrategies[i];
    try {
      const strategyIndicator = i === 0 ? "🚀 MAIN STRATEGY" : `📋 Strategy ${i + 1}`;
      console.log(`\n${strategyIndicator}: ${strategy.description}`);
      console.log(`   Query: ${strategy.query}`);

      const url = `http://export.arxiv.org/api/query?search_query=${encodeURIComponent(strategy.query)}&start=0&max_results=${maxResults}&sortBy=relevance&sortOrder=descending`;
      console.log(`   URL: ${url}`);

      const response = await axios.get(url, { timeout: 12000 });
      const parser = new xml2js.Parser({ explicitArray: false });
      const result = await parser.parseStringPromise(response.data);

      if (result.feed.entry) {
        const entries = Array.isArray(result.feed.entry) ? result.feed.entry : [result.feed.entry];
        const successIndicator = i === 0 ? "🎯 MAIN STRATEGY SUCCESS" : "✅ Strategy Success";
        console.log(`${successIndicator}: Found ${entries.length} results with strategy: ${strategy.description}`);

        // Format papers consistently
        const papers = entries.map(entry => formatPaperData(entry));

        // Sort by relevance score
        papers.sort((a, b) => {
          const scoreA = calculateRelevanceScore(a, cleanQuery);
          const scoreB = calculateRelevanceScore(b, cleanQuery);
          return scoreB - scoreA;
        });

        return papers;
      }

      console.log(`ℹ️ No results found with strategy: ${strategy.description}`);

    } catch (error) {
      if (error?.response?.status === 429) {
        const retryAfterRaw = Number(error?.response?.headers?.["retry-after"]);
        const retryAfter = Number.isFinite(retryAfterRaw) && retryAfterRaw > 0 ? retryAfterRaw : 60;
        skipArxivUntil = Date.now() + retryAfter * 1000;
        console.warn(
          `⚠️ arXiv rate-limited (429). Entering cooldown for ${retryAfter}s and falling back to other sources.`
        );
        break;
      }
      console.error(`❌ Error with search strategy "${strategy.description}":`, error.message);
      // Be polite to arXiv between strategy attempts.
      await delay(250);
    }
  }

  console.log("❌ No results found with any search strategy");
  return [];
}

/**
 * Calculate relevance score for paper
 * @param {Object} paper - Paper metadata
 * @param {string} query - Search query
 * @returns {number} - Relevance score
 */
function calculateRelevanceScore(paper, query) {
  const queryWords = query.toLowerCase().split(/\s+/);
  const paperTitle = paper.title.toLowerCase();
  const searchQuery = query.toLowerCase();
  let score = 0;

  // Exact title match gets highest priority
  if (paperTitle === searchQuery) {
    score += 100; // Highest possible score for exact match
  } else if (paperTitle.includes(searchQuery)) {
    score += 50; // High score for containing the exact query
  } else if (searchQuery.includes(paperTitle)) {
    score += 30; // Medium-high score for query containing title
  }

  // Word-by-word matching
  const titleWords = paperTitle.split(/\s+/);
  const matchedWords = queryWords.filter(word => titleWords.includes(word));
  const wordMatchRatio = matchedWords.length / queryWords.length;
  score += wordMatchRatio * 20; // Up to 20 points for word matching

  // Individual word matches
  queryWords.forEach(word => {
    if (titleWords.includes(word)) score += 2;
  });

  // Abstract match score (lower priority)
  if (paper.abstract) {
    const abstractWords = paper.abstract.toLowerCase().split(/\s+/);
    queryWords.forEach(word => {
      if (abstractWords.includes(word)) score += 0.5;
    });
  }

  // Recency score (minor factor)
  const yearPublished = new Date(paper.published).getFullYear();
  const currentYear = new Date().getFullYear();
  score += Math.max(0, 1 - (currentYear - yearPublished) * 0.1);

  return score;
}
