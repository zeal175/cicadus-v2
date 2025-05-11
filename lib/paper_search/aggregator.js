import { searchArxiv } from './arxiv';
import { searchSemanticScholar } from './semanticScholar';
import { searchCrossref } from './crossref';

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
  return papers.filter((paper) => {
    const key = paper.doi || paper.title;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export function sortByRelevance(papers) {
  return papers.sort((a, b) => (b.year || 0) - (a.year || 0));
}

export async function getPaperResults(query) {
  try {
    // Try arXiv first with 5 results
    const arxivResults = await searchArxiv(query, 5); // Modified to request 5 results
    if (arxivResults && Array.isArray(arxivResults)) {
      return arxivResults.map(result => ({
        id: result.id,
        title: result.title,
        authors: result.authors,
        abstract: result.abstract,
        year: result.year,
        url: result.url,
        isArxiv: true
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
        isArxiv: true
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
    return sorted.slice(0, 5); // Ensure we return max 5 results

  } catch (error) {
    console.error("Error getting paper results:", error);
    return [];
  }
}
