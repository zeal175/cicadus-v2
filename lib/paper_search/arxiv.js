// lib/paper_search/arxiv.js
import axios from "axios";
import { Parser } from "xml2js";

export async function searchArxiv(query) {
  const apiUrl = "http://export.arxiv.org/api/query";
  const params = {
    search_query: `all:${query}`,
    start: 0,
    max_results: 10,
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

    // Normalize entries to a consistent format.
    const papers = entries.map((entry) => {
      const authors = Array.isArray(entry.author)
        ? entry.author.map((a) => a.name)
        : [entry.author.name];
      return {
        title: entry.title.trim(),
        authors: authors,
        abstract: entry.summary.trim(),
        year: entry.published,         
        citations: entry.citations,    
        references: entry.references,  
        doi: entry.id,
        published: entry.published,
        
      };
    });
    return papers;
  } catch (error) {
    console.error("Error fetching arXiv data:", error.message);
    return []; // Always return an array on error.
  }
}
