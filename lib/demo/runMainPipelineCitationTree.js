/**
 * Mirrors citation_tree job processing in app/api/citation-jobs/process/route.js:
 * - arXiv ID in URL → buildCitationTreeFromContent(arxivId)
 * - else getPaperResults(title) → pick match → buildCitationTreeFromContent(selected.title)
 */
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { buildCitationTreeFromContent } from "@/app/api/citations/tree/route.js";

function extractArxivIdFromText(text) {
  if (!text) return null;
  const m = String(text).match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/i);
  return m ? m[1] : null;
}

/** Extract DOI string for Crossref / SS (avoids arXiv false positives on long biomedical titles). */
function normalizeDoiFromPaper(paper) {
  const raw = paper?.doi || paper?.link || paper?.url || "";
  const s = String(raw).trim();
  const m = s.match(/10\.\d{4,}\/[^\s]+/i);
  return m ? m[0].replace(/[).,;:]+$/, "") : null;
}

function extractPmidFromPaper(paper) {
  if (paper?.pmid) return String(paper.pmid).replace(/\D/g, "") || null;
  const blob = [paper?.link, paper?.url].filter(Boolean).join(" ");
  const m = blob.match(/pubmed\.ncbi\.lm\.nih\.gov\/(\d+)/i);
  return m ? m[1] : null;
}

function normDoi(d) {
  if (!d) return "";
  return String(d)
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, "")
    .trim();
}

export async function runMainPipelineCitationTreeForPaper(paper) {
  const blob = [paper.link, paper.url, paper.title].filter(Boolean).join(" ");
  const arxivId = extractArxivIdFromText(blob);
  if (arxivId) {
    return await buildCitationTreeFromContent(arxivId, {});
  }

  const searchTitle = paper.title?.trim();
  if (!searchTitle) {
    throw new Error("Paper has no title for search");
  }

  const doi = normalizeDoiFromPaper(paper);
  const pmid = extractPmidFromPaper(paper);
  const searchQuery = doi || searchTitle;
  const searchOptions =
    doi || pmid ? { skipArxiv: true } : {};

  const searchResults = await getPaperResults(searchQuery, searchOptions);
  if (!searchResults || searchResults.length === 0) {
    throw new Error(`No papers found for title: ${searchTitle.slice(0, 100)}`);
  }

  let selectedPaper = searchResults[0];
  const exactMatch = searchResults.find(
    (p) =>
      p.title &&
      p.title.toLowerCase().trim() === searchTitle.toLowerCase().trim()
  );
  if (exactMatch) {
    selectedPaper = exactMatch;
  } else if (doi) {
    const want = normDoi(doi);
    const byDoi = searchResults.find((p) => normDoi(p.doi) === want);
    if (byDoi) selectedPaper = byDoi;
  } else {
    const highSimilarityMatch = searchResults.find(
      (p) =>
        p.title &&
        p.title.toLowerCase().includes(searchTitle.toLowerCase().slice(0, 48))
    );
    if (highSimilarityMatch) selectedPaper = highSimilarityMatch;
  }

  const skipArxivResolution = Boolean(doi || pmid);
  const graphDoi =
    doi ||
    normDoi(selectedPaper.doi) ||
    normDoi(selectedPaper.link) ||
    normDoi(selectedPaper.url);
  return await buildCitationTreeFromContent(selectedPaper.title, {
    skipArxivResolution,
    citationGraphDoi: graphDoi || undefined,
    citationGraphPmid: pmid || undefined,
  });
}
