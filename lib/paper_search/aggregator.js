import { searchArxiv } from './arxiv.js';
import { searchSemanticScholar, searchSemanticScholarAdvanced, searchSemanticScholarMultiStrategy } from './semanticScholar.js';
import { searchCrossref, searchCrossrefAdvanced, searchCrossrefMultiStrategy } from './crossref.js';
import { searchOpenAlex, searchOpenAlexAdvanced } from './openalex.js';
import { searchPubMed, searchPubMedAdvanced } from './pubmed.js';
import { searchBioRxiv, searchPreprints } from './biorxiv.js';
import { searchScopus, searchScopusAdvanced } from './scopus.js';
import { searchCoreAdvanced } from './core.js';
import { successiveSearch } from './successiveSearch.js';
import { enrichAndGatePapers } from './journalQuality.js';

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
      publisher: item.publisher || null,
      venue: item.venue || item.publicationVenue?.name || null,
      issn: item.issn || item.publicationVenue?.issn || null,
      issnList: item.issnList || [item.publicationVenue?.issn].filter(Boolean),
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
      authors: item.authors?.map((a) => a.family) || item.author?.map((a) => a.family) || [],
      abstract: item.abstract || "No abstract available.",
      doi: item.doi || item.DOI,
      year: item.year || item["published-print"]?.["date-parts"]?.[0]?.[0],
      source: "Crossref",
      link: item.doi || item.DOI ? `${item.doi || item.DOI}` : "",
      publisher: item.publisher || null,
      venue: item.venue || item["container-title"]?.[0] || null,
      issn: item.issn || item.ISSN?.[0] || null,
      issnList: item.issnList || item.ISSN || [],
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

import { getCanonicalPaperId } from '../paperIdResolver';

// Create a robust deduplication key using canonical resolver
function createDeduplicationKey(paper) {
  return getCanonicalPaperId(paper);
}

export function sortByRelevance(papers) {
  return papers.sort((a, b) => (b.year || 0) - (a.year || 0));
}

/** Sort so that papers from a given source (e.g. Scopus) appear first; preserves existing order within each group. */
function prioritizeSource(papers, source = 'scopus') {
  const sourceLower = String(source).toLowerCase();
  return papers.sort((a, b) => {
    const aMatch = (a.source || '').toLowerCase() === sourceLower;
    const bMatch = (b.source || '').toLowerCase() === sourceLower;
    if (aMatch && !bMatch) return -1;
    if (!aMatch && bMatch) return 1;
    return 0;
  });
}

// Enhanced paper results with successive search
export async function getPaperResults(query, options = {}) {
  const { useSuccessiveSearch = false, maxResults = 15, skipArxiv = false } = options;
  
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
        publisher: paper.publisher,
        publisherFamily: paper.publisherFamily,
        quartile: paper.quartile,
        scopusIndexed: paper.scopusIndexed,
        issn: paper.issn,
        issnList: paper.issnList,
        venue: paper.venue,
        journal: paper.journal || paper.venue,
        isArxiv: paper.source === 'arxiv',
        searchStrategy: paper.searchStrategy,
        relevanceScore: paper.relevanceScore
      }));
    }

    // Legacy single search approach
    console.log("📚 Using legacy single search approach");
    
    if (!skipArxiv) {
      // Try arXiv first with 5 results; keep only journal-matched preprints.
      const arxivResults = await searchArxiv(query, 5);
      const arxivArray = Array.isArray(arxivResults)
        ? arxivResults
        : arxivResults
          ? [arxivResults]
          : [];
      if (arxivArray.length > 0) {
        const mapped = arxivArray.map((result) => ({
          id: result.id,
          title: result.title,
          authors: result.authors,
          abstract: result.abstract,
          year: result.year,
          url: result.url,
          doi: result.doi,
          arxivDoi: result.arxivDoi,
          journalRef: result.journalRef,
          venue: result.venue,
          isArxiv: true,
          source: 'arxiv'
        }));
        const gated = await enrichAndGatePapers(mapped);
        if (gated.papers.length > 0) {
          return gated.papers.slice(0, maxResults);
        }
      }
    } else {
      console.log("ℹ️ Skipping arXiv (DOI/PMID or explicit skip); using Semantic Scholar + Crossref");
    }

    if (!skipArxiv) {
      console.log("ℹ️ arXiv returned no Scopus-ranked journal matches; falling back to Semantic Scholar + Crossref");
    }
    const [semScholarResults, crossrefResults] = await Promise.all([
      searchSemanticScholar(query),
      searchCrossref(query)
    ]);

    const combined = combineResults(semScholarResults, crossrefResults, []);
    const unique = deduplicatePapers(combined);
    const sorted = sortByRelevance(unique);
    const gated = await enrichAndGatePapers(sorted);
    return gated.papers.slice(0, maxResults);

  } catch (error) {
    console.error("Error getting paper results:", error);
    return [];
  }
}

// New function for advanced multi-source search
export async function getAdvancedPaperResults(query, options = {}) {
  const {
    sources = ['scopus', 'semanticScholar', 'crossref', 'openalex', 'pubmed', 'biorxiv', 'core'],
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
        case 'scopus':
          return await searchScopusAdvanced(query, {
            maxResults: sourceMaxResults,
            sortBy: sortBy === 'citationCount' ? 'citationCount' : sortBy,
            yearRange
          });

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

        case 'core':
          return await searchCoreAdvanced(query, {
            maxResults: sourceMaxResults,
            sortBy: sortBy === 'citationCount' ? 'relevance' : sortBy,
            yearRange
          });
          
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
  
  // Deduplicate, sort by relevance, then prioritise Scopus so you can verify they work
  const deduplicated = deduplicatePapers(allResults);
  const sorted = sortByRelevance(deduplicated);
  prioritizeSource(sorted, 'scopus');

  const gated = await enrichAndGatePapers(sorted);

  // DEBUG log to verify Scopus papers
  const scopusCount = gated.papers.filter(p => (p.source || '').toLowerCase() === 'scopus').length;
  console.log(`🔍 DEBUG [Aggregator]: Total papers: ${gated.papers.length}, Scopus papers: ${scopusCount}`);

  return gated.papers.slice(0, maxResults);
}
