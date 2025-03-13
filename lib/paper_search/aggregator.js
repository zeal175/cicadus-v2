import { title } from "process";

export function combineResults(semScholarResults, crossrefResults) {
    const combined = [];

    for (const item of semScholarResults) {
        combined.push({
            title: item.title,
            authors: item.authors?.map((a) => a.name) || [],
            abstract: item.abstract,
            doi: item.doi,
            year: item.year,
            source: "Semantic Scholar",
        });
    }

    for (const item of crossrefResults) {
        combined.push({
            //if the title is an array, we'll take the first element, else we'll take the string
            title: Array.isArray(item.title) ? item.title[0] : (typeof item.title === 'string' ? item.title : ''),
            authors: item.authors?.map((a) => a.family) || [],
            abstract: item.abstract,
            doi: item.doi,
            year: item["published-print"]?.["date-parts"]?.[0]?.[0],
            source: "Semantic Scholar",
        });
    }

    return combined;
}

export function deduplicatePapers(papers) {
    const seen = new Set();
    return papers.filter((paper) => {
        const key = paper.doi || paper.title;
        if(seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

export function sortByRelevance(papers) {
    return papers.sort((a,b) => (b.year || 0) - (a.year || 0));
}

export async function getPaperResults(topic) {
    const { searchSemanticScholar } = await import("./semanticScholar.js");
    const { searchCrossref } = await import("./crossref.js");
  
    const semScholarResults = await searchSemanticScholar(topic);
    const crossrefResults = await searchCrossref(topic);
  
    const combined = combineResults(semScholarResults, crossrefResults);
    const unique = deduplicatePapers(combined);
    const sorted = sortByRelevance(unique);
  
    return sorted;
  }
  

