import { title } from "process";

export function combineResults(semScholarResults, crossrefResults, arxivResults) {
  const combined = [];

  // Semantic Scholar results
  for (const item of semScholarResults) {
    combined.push({
      title: item.title,
      authors: item.authors?.map((a) => a.name) || [],
      abstract: item.abstract,
      doi: item.doi,
      year: item.year,
      source: "Semantic Scholar",
      link: item.doi ? `https://doi.org/${item.doi}` : "",
    });
  }

  // CrossRef results
  for (const item of crossrefResults) {
    combined.push({
      title: Array.isArray(item.title)
        ? item.title[0]
        : typeof item.title === "string"
        ? item.title
        : "",
      authors: item.authors?.map((a) => a.family) || [],
      abstract: item.abstract,
      doi: item.doi,
      year: item["published-print"]?.["date-parts"]?.[0]?.[0],
      source: "Semantic Scholar",
      link: item.doi ? `https://doi.org/${item.doi}` : "",
    });
  }

  // arXiv results
  // Ensure arxivResults is always an array.
  const arxivArray = Array.isArray(arxivResults)
    ? arxivResults
    : arxivResults
    ? [arxivResults]
    : [];
  for (const item of arxivArray) {
    combined.push({
      title: item.title,
      authors: item.authors || [],
      abstract: item.abstract,
      doi: item.doi,
      year: item.published,
      source: "Arxiv",
      // Assume item.doi is a full URL from arXiv (e.g., "http://arxiv.org/abs/1904.12345v1")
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

export async function getPaperResults(topic) {
  const { searchSemanticScholar } = await import("./semanticScholar.js");
  const { searchCrossref } = await import("./crossref.js");
  const { searchArxiv } = await import("./arxiv.js");

  const semScholarResults = await searchSemanticScholar(topic);
  const crossrefResults = await searchCrossref(topic);
  const arxivResults = await searchArxiv(topic);

  console.log("Arxiv Results:", arxivResults);

  const combined = combineResults(semScholarResults, crossrefResults, arxivResults);
  const unique = deduplicatePapers(combined);
  const sorted = sortByRelevance(unique);

  return sorted;
}
