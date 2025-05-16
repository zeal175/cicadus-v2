import axios from "axios";
import xml2js from "xml2js";
import { extractAndAnalyzePdfCitations } from './pdfCitationExtractor';

export async function searchArxiv(query, maxResults = 5) {
  try {
    // Clean and encode the query for keyword search
    const cleanQuery = query.trim()
      .replace(/\s+/g, ' ') // Replace multiple spaces with single space
      .replace(/[^\w\s-]/g, ''); // Remove special characters except spaces and hyphens
    const encodedQuery = encodeURIComponent(cleanQuery);
    
    // Use the arXiv API search endpoint with keyword matching
    const url = `http://export.arxiv.org/api/query?search_query=all:${encodedQuery}&start=0&max_results=${maxResults}&sortBy=relevance&sortOrder=descending`;
    
    console.log("🔍 Searching arXiv with URL:", url);
    
    const response = await axios.get(url);
    const parser = new xml2js.Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(response.data);

    if (!result.feed.entry) {
      console.log("❌ No results found");
      return [];
    }
    
    // Handle multiple results
    const entries = Array.isArray(result.feed.entry) 
      ? result.feed.entry 
      : [result.feed.entry];

    return entries.map(paper => {
      const id = paper.id.split('/').pop().split('v')[0];
      return {
        id: id,
        title: paper.title.trim(),
        authors: Array.isArray(paper.author) ? paper.author.map(a => a.name) : [paper.author.name],
        abstract: paper.summary.trim(),
        year: new Date(paper.published).getFullYear(),
        url: paper.id,
        isArxiv: true,
        pdf_url: `https://arxiv.org/pdf/${id}.pdf`
      };
    });

  } catch (error) {
    console.error("❌ arXiv search error:", error);
    return [];
  }
}
