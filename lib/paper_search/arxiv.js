// lib/paper_search/arxiv.js
import axios from "axios";
import { Parser } from "xml2js";
import { SemanticCitations } from "./semanticCitations"; // Adjust the path if needed

export async function searchArxiv(query) {
  const apiUrl = "http://export.arxiv.org/api/query";
  const params = {
    search_query: `all:${query}`,
    start: 0,
    max_results: 5,
  };

  try {
    const response = await axios.get(apiUrl, { params });
    const xml = response.data;
    const parser = new Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(xml);

    let entries = result.feed.entry;
    // If there are no entries, return an empty array.
    if (!entries) return [];

    // If there's only one entry, wrap it in an array.
    if (!Array.isArray(entries)) {
      entries = [entries];
    }

    const papers = [];
    // Process each entry.
    for (const entry of entries) {
      const authors = Array.isArray(entry.author)
        ? entry.author.map((a) => a.name)
        : [entry.author.name];

      // Build the paper object.
      let paper = {
        title: entry.title.trim(),
        authors: authors,
        abstract: entry.summary.trim(),
        year: entry.published,
        // Initially set citations to what comes from arXiv (often undefined)
        citations: entry.citations,
        references: entry.references,
        doi: entry.id,
        published: entry.published,
      };

      // Extract the arXiv ID from the DOI.
      // Expected DOI format: "http://arxiv.org/abs/2209.14032v1"
      const idMatch = paper.doi.match(/abs\/(.+)$/);
      const arxivId = idMatch ? idMatch[1] : paper.doi;

      console.log(`Fetching semantic citations for paper ${arxivId}...`);
      const semanticCits = await SemanticCitations(paper.title);
      console.log(`Semantic citations for ${paper.title}:`, semanticCits);

      // Replace the citations field with the fetched semantic citations.
      paper.citations = semanticCits;
      papers.push(paper);
    }

    return papers;
  } catch (error) {
    console.error("Error fetching arXiv data:", error.message);
    return []; // Always return an array on error.
  }
}
