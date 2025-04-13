import axios from "axios";
import { Parser } from "xml2js";
import { SemanticCitations } from "./semanticCitations"; // Adjust path if needed

export async function searchArxiv(query, count = 5) {
  const apiUrl = "http://export.arxiv.org/api/query";
  const params = {
    search_query: `all:${query}`,
    start: 0,
    max_results: count,
  };

  try {
    const response = await axios.get(apiUrl, { params });
    const xml = response.data;
    const parser = new Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(xml);

    let entries = result.feed.entry;
    if (!entries) return [];
    if (!Array.isArray(entries)) entries = [entries];

    const papers = [];

    for (const entry of entries) {
      const authors = Array.isArray(entry.author)
        ? entry.author.map((a) => a.name)
        : [entry.author.name];

      let paper = {
        title: entry.title.trim(),
        authors,
        abstract: entry.summary.trim(),
        year: entry.published,
        citations: entry.citations,
        references: entry.references,
        doi: entry.id,
        published: entry.published,
      };

      const idMatch = paper.doi.match(/abs\/(.+)$/);
      const arxivId = idMatch ? idMatch[1] : paper.doi;

      console.log(`Fetching semantic citations for paper ${arxivId}...`);
      const semanticCits = await SemanticCitations(paper.title);
      console.log(`Semantic citations for ${paper.title}:`, semanticCits);

      paper.citations = semanticCits;
      papers.push(paper);
    }

    return papers;
  } catch (error) {
    console.error("Error fetching arXiv data:", error.message);
    return [];
  }
}
