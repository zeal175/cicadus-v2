import axios from "axios";
import xml2js from "xml2js";
import { extractAndAnalyzePdfCitations } from './pdfCitationExtractor';

export async function searchArxiv(query, maxResults = 1) {
  try {
    // Clean and encode the query
    const cleanQuery = query.trim().replace(/[^\w\s-]/g, '');
    const encodedQuery = encodeURIComponent(cleanQuery);
    
    // Use the arXiv API search endpoint with exact title matching
    const url = `http://export.arxiv.org/api/query?search_query=ti:"${encodedQuery}"&start=0&max_results=${maxResults}&sortBy=submittedDate&sortOrder=descending`;
    
    console.log("🔍 Searching arXiv with URL:", url);
    
    const response = await axios.get(url);
    const parser = new xml2js.Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(response.data);

    if (!result.feed.entry) {
      console.log("⚠️ No exact title match found, trying fuzzy search");
      // Try fuzzy search if exact match fails
      const fuzzyUrl = `http://export.arxiv.org/api/query?search_query=all:${encodedQuery}&start=0&max_results=${maxResults}`;
      const fuzzyResponse = await axios.get(fuzzyUrl);
      const fuzzyResult = await parser.parseStringPromise(fuzzyResponse.data);
      
      if (!fuzzyResult.feed.entry) {
        console.log("❌ No results found in fuzzy search");
        return null;
      }
      result.feed.entry = fuzzyResult.feed.entry;
    }

    const entries = Array.isArray(result.feed.entry) ? result.feed.entry : [result.feed.entry];
    
    // Map the first result to our format
    const paper = entries[0];
    const id = paper.id.split('/').pop().split('v')[0]; // Extract clean arXiv ID
    
    console.log("📑 Found arXiv paper:", id);

    // Get citations directly from PDF
    console.log(`🔍 Extracting citations from PDF for ${id}`);
    const citations = await extractAndAnalyzePdfCitations(id, {
      title: paper.title,
      abstract: paper.summary,
      year: new Date(paper.published).getFullYear()
    });

    return {
      id: id,
      title: paper.title.trim(),
      authors: Array.isArray(paper.author) ? paper.author.map(a => a.name) : [paper.author.name],
      abstract: paper.summary.trim(),
      year: new Date(paper.published).getFullYear(),
      citations: citations,
      url: paper.id,
      isArxiv: true,
      pdf_url: `https://arxiv.org/pdf/${id}.pdf`
    };

  } catch (error) {
    console.error("❌ arXiv search error:", error);
    return null;
  }
}
