import { searchArxiv } from './arxiv.js';
import { searchSemanticScholar, searchSemanticScholarAdvanced, searchSemanticScholarMultiStrategy } from './semanticScholar.js';
import { searchCrossref, searchCrossrefAdvanced, searchCrossrefMultiStrategy } from './crossref.js';
import { searchOpenAlex, searchOpenAlexAdvanced } from './openalex.js';
import { searchPubMed, searchPubMedAdvanced } from './pubmed.js';
import { searchBioRxiv, searchPreprints } from './biorxiv.js';
import { successiveSearch } from './successiveSearch.js';

export function combineResults(semScholarResults, crossrefResults, arxivResults) {
  const combined = [];

  // Semantic Scholar results
  for (const item of semScholarResults) {
    combined.push({
      title: item.title,
      authors: item.authors?.map((a) => a.name) || [],
      abstract: item.abstract || "No abstract available.",
      doi: item.doi,
      year: item.year, // assuming this is already normalized
      source: "Semantic Scholar",
      link: item.doi ? `${item.doi}` : "",
    });
  }

  // Crossref results
  for (const item of crossrefResults) {
    combined.push({
      title: Array.isArray(item.title)
        ? item.title[0]
        : typeof item.title === "string"
        ? item.title
        : "",
      authors: item.authors?.map((a) => a.family) || [],
      abstract: item.abstract || "No abstract available.",
      doi: item.doi,
      year: item["published-print"]?.["date-parts"]?.[0]?.[0],
      source: "Crossref",
      link: item.doi ? `${item.doi}` : "",
    });
  }

  // arXiv results (with pdfHandler integration)
  const arxivArray = Array.isArray(arxivResults)
    ? arxivResults
    : arxivResults
    ? [arxivResults]
    : [];
  for (const item of arxivArray) {
    combined.push({
      title: item.title,
      authors: item.authors || [],
      abstract: item.abstract || "No abstract available.",
      doi: item.doi,
      // Normalize year if needed (pdfHandler may have converted it)
      year: item.year || new Date(item.published).getFullYear(),
      citations: item.citations, // from pdfHandler extraction
      pdfUrl: item.pdfUrl,       // new property from pdfHandler
      source: "Arxiv",
      link: item.doi || "",
    });
  }

  return combined;
}

export function deduplicatePapers(papers) {
  const seen = new Set();
  const unique = [];
  
  for (const paper of papers) {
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

export function sortByRelevance(papers) {
  return papers.sort((a, b) => (b.year || 0) - (a.year || 0));
}

// Enhanced paper results with successive search
export async function getPaperResults(query, options = {}) {
  const { useSuccessiveSearch = false, maxResults = 15 } = options;
  
  try {
    if (useSuccessiveSearch) {
      console.log("🚀 Using Successive Search for comprehensive results");
      const successiveResults = await successiveSearch(query, options);
      
      // Convert to legacy format for compatibility
      return successiveResults.results.map(paper => ({
        id: paper.paperId || paper.doi || paper.id,
        title: paper.title,
        authors: paper.authors?.map(a => a.name || a) || paper.author,
        abstract: paper.abstract,
        year: paper.year,
        url: paper.url || paper.link,
        doi: paper.doi,
        source: paper.source,
        citationCount: paper.citationCount,
        isArxiv: paper.source === 'arxiv',
        searchStrategy: paper.searchStrategy,
        relevanceScore: paper.relevanceScore
      }));
    }

    // Legacy single search approach
    console.log("📚 Using legacy single search approach");
    
    // Try arXiv first with 5 results
    const arxivResults = await searchArxiv(query, 5);
    if (arxivResults && Array.isArray(arxivResults)) {
      return arxivResults.map(result => ({
        id: result.id,
        title: result.title,
        authors: result.authors,
        abstract: result.abstract,
        year: result.year,
        url: result.url,
        isArxiv: true,
        source: 'arxiv'
      }));
    } else if (arxivResults) {
      // Single result case
      return [{
        id: arxivResults.id,
        title: arxivResults.title,
        authors: arxivResults.authors,
        abstract: arxivResults.abstract,
        year: arxivResults.year,
        url: arxivResults.url,
        isArxiv: true,
        source: 'arxiv'
      }];
    }

    // If no arXiv results, try other sources
    const [semScholarResults, crossrefResults] = await Promise.all([
      searchSemanticScholar(query),
      searchCrossref(query)
    ]);

    const combined = combineResults(semScholarResults, crossrefResults, []);
    const unique = deduplicatePapers(combined);
    const sorted = sortByRelevance(unique);
    return sorted.slice(0, maxResults);

  } catch (error) {
    console.error("Error getting paper results:", error);
    return [];
  }
}

// New function for advanced multi-source search
export async function getAdvancedPaperResults(query, options = {}) {
  const {
    sources = ['semanticScholar', 'crossref', 'openalex', 'pubmed', 'biorxiv'],
    maxResults = 20,
    sortBy = 'relevance',
    yearRange = null,
    minCitationCount = null,
    openAccessOnly = false,
    includePreprints = true
  } = options;

  console.log(`🔍 Advanced search: "${query}"`, options);

  const allResults = [];
  
  // Execute searches in parallel
  const searchPromises = sources.map(async (source) => {
    try {
      const sourceMaxResults = Math.ceil(maxResults / sources.length);
      
      switch (source) {
        case 'semanticScholar':
          return await searchSemanticScholarAdvanced(query, {
            maxResults: sourceMaxResults,
            sortBy,
            yearRange,
            minCitationCount
          });
          
        case 'crossref':
          return await searchCrossrefAdvanced(query, {
            maxResults: sourceMaxResults,
            sortBy: sortBy === 'citationCount' ? 'is-referenced-by-count' : sortBy,
            yearRange
          });
          
        case 'arxiv':
          return await searchArxiv(query, sourceMaxResults);
          
        case 'openalex':
          return await searchOpenAlexAdvanced(query, {
            maxResults: sourceMaxResults,
            sortBy,
            yearRange,
            openAccessOnly
          });
          
        case 'pubmed':
          return await searchPubMedAdvanced(query, {
            maxResults: sourceMaxResults,
            yearRange
          });
          
        case 'biorxiv':
          return includePreprints ? await searchPreprints(query, {
            maxResults: sourceMaxResults,
            yearRange
          }) : [];
          
        default:
          console.warn(`Unknown source: ${source}`);
          return [];
      }
    } catch (error) {
      console.error(`Error searching ${source}:`, error.message);
      return [];
    }
  });
  
  const results = await Promise.all(searchPromises);
  
  // Combine all results
  for (const sourceResults of results) {
    allResults.push(...sourceResults);
  }
  
  // Deduplicate and rank
  const deduplicated = deduplicatePapers(allResults);
  const sorted = sortByRelevance(deduplicated);
  
  return sorted.slice(0, maxResults);
}
