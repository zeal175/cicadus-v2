import axios from 'axios';
import { analyzeRelationships } from './geminiRelationshipAnalyzer';
import pdf from 'pdf-parse/lib/pdf-parse.js';
import xml2js from 'xml2js';

// Add retry logic for PDF downloads
async function downloadPdfWithRetry(url, retries = 3) {
  // Ensure we're using the correct arXiv PDF URL format
  let pdfUrl = url;
  
  // Clean up the arXiv ID and construct proper URL
  if (url.includes('arxiv.org')) {
    // Extract the ID from various URL formats
    const matches = url.match(/arxiv\.org(?:\/abs|\/pdf)?\/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
    if (matches) {
      pdfUrl = `https://arxiv.org/pdf/${matches[1]}.pdf`;
    }
  } else if (/^\d{4}\.\d{4,5}(?:v\d+)?$/.test(url)) {
    // If it's just an arXiv ID
    pdfUrl = `https://arxiv.org/pdf/${url}.pdf`;
  }

  console.log("📥 Attempting to download PDF from:", pdfUrl);

  for (let i = 0; i < retries; i++) {
    try {
      const response = await axios.get(pdfUrl, {
        responseType: 'arraybuffer',
        timeout: 10000 * (i + 1),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
      });

      if (response.status === 200 && response.data) {
        console.log(`✅ PDF downloaded successfully, size: ${response.data.length} bytes`);
        return response.data;
      }
    } catch (error) {
      console.warn(`⚠️ Attempt ${i + 1} failed for ${pdfUrl}:`, error.message);
      if (i === retries - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
    }
  }
  throw new Error('Failed to download PDF after multiple attempts');
}

// Helper function to extract arXiv ID from text
function extractArxivId(text) {
  const arxivPatterns = [
    /arXiv:(\d{4}\.\d{4,5}(?:v\d+)?)/i,
    /arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/i
  ];

  for (const pattern of arxivPatterns) {
    const match = text.match(pattern);
    if (match) return match[1];
  }
  return null;
}

// Helper function to fetch arXiv metadata
async function fetchArxivMetadata(arxivId) {
  try {
    const response = await axios.get(`http://export.arxiv.org/api/query?id_list=${arxivId}`);
    const parser = new xml2js.Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(response.data);
    const entry = result.feed.entry;

    return {
      id: arxivId,
      title: entry.title.trim(),
      authors: Array.isArray(entry.author) ? entry.author.map(a => a.name) : [entry.author.name],
      abstract: entry.summary.trim(),
      year: new Date(entry.published).getFullYear(),
      url: `https://arxiv.org/abs/${arxivId}`
    };
  } catch (error) {
    console.warn(`⚠️ Failed to fetch arXiv metadata for ${arxivId}:`, error.message);
    return null;
  }
}

// Helper function to fetch DOI metadata
async function fetchDoiMetadata(doi) {
  try {
    const response = await axios.get(`https://api.crossref.org/works/${doi}`);
    const work = response.data.message;
    
    return {
      id: doi,
      title: work.title[0],
      authors: work.author?.map(a => `${a.given} ${a.family}`),
      abstract: work.abstract,
      year: work.published['date-parts'][0][0],
      url: work.URL
    };
  } catch (error) {
    console.warn(`⚠️ Failed to fetch DOI metadata for ${doi}:`, error.message);
    return null;
  }
}

function extractCitationDetails(citation) {
  try {
    // Clean up the citation text
    const cleanCitation = citation.trim()
      .replace(/\n/g, ' ')  // Replace newlines with spaces
      .replace(/\s+/g, ' ') // Normalize multiple spaces
      .replace(/`/g, "'");  // Replace backticks with apostrophes

    // Match patterns for different citation formats
    const patterns = [
      // Pattern 1: Author(s) (Year). Title. Publisher/Journal...
      /^(.*?)\((\d{4})\)\.\s*(.*?)(?:\.|\sin\s|$)/i,
      
      // Pattern 2: Author(s). "Title." Year...
      /^(.*?)\.\s*["'"](.*?)["'"]\.\s*.*?(\d{4})/i,
      
      // Pattern 3: Author(s). Title. Year...
      /^(.*?)\.\s*(.*?)\.\s*.*?(\d{4})/i
    ];

    for (const pattern of patterns) {
      const match = cleanCitation.match(pattern);
      if (match) {
        const [_, authors, yearOrTitle, titleOrYear] = match;
        
        // Determine which group is year and which is title
        const year = /^\d{4}$/.test(yearOrTitle) ? yearOrTitle : titleOrYear;
        const title = /^\d{4}$/.test(yearOrTitle) ? titleOrYear : yearOrTitle;

        // Clean up authors string and split into array
        const authorsList = authors.split(/,|and/)
          .map(author => author.trim())
          .filter(Boolean);

        return {
          title: title.trim(),
          authors: authorsList,
          year: year,
          raw: cleanCitation // Keep raw citation for debugging
        };
      }
    }

    // Fallback: Try to extract at least year and basic info
    const yearMatch = cleanCitation.match(/\b(19|20)\d{2}\b/);
    const basicTitle = cleanCitation.split('.')[0].trim();
    
    console.warn("⚠️ Using fallback citation parsing for:", cleanCitation);
    
    return {
      title: basicTitle || "Unknown Title",
      authors: [],
      year: yearMatch ? yearMatch[0] : null,
      raw: cleanCitation
    };

  } catch (error) {
    console.error("❌ Citation extraction error:", error);
    return {
      title: "Unknown Title",
      authors: [],
      year: null,
      raw: citation
    };
  }
}

export async function extractAndAnalyzePdfCitations(arxivId, mainPaper) {
  try {
    console.log("🔍 Extracting citations from PDF for", arxivId);

    // Make sure arxivId is properly formatted
    const cleanId = arxivId.replace('arXiv:', '').trim();
    const pdfData = await downloadPdfWithRetry(cleanId);

    if (!pdfData) {
      console.error("❌ No PDF data received");
      return [];
    }

    // Parse PDF text
    const data = await pdf(pdfData);
    const text = data.text;
    console.log(`📄 Extracted ${text.length} characters of text`);

    // Try multiple patterns to find reference section
    const referenceHeaders = [
      /references/i,
      /bibliography/i,
      /cited\s+references/i,
      /references\s+cited/i,
      /reference\s+list/i
    ];

    let referenceSection = null;
    for (const pattern of referenceHeaders) {
      const sections = text.split(pattern);
      if (sections.length > 1) {
        referenceSection = sections.pop();
        console.log(`📚 Found reference section with header: ${pattern}`);
        break;
      }
    }

    if (!referenceSection) {
      console.warn('⚠️ No reference section found');
      return [];
    }

    // Split references using multiple patterns
    let citations = [];
    const citationPatterns = [
      /\[\d+\]/,                    // [1], [2], etc.
      /\[\w+\d{4}\w?\]/,           // [Smith2019a]
      /^\d+\.\s/m,                  // 1. , 2. , etc.
      /\n\s*(?=\[\d+\])/,          // Newline followed by [1]
      /\n\s*(?=\d+\.\s)/m,         // Newline followed by 1.
      /(?:\n\s*){2,}/              // Double newlines (fallback)
    ];

    for (const pattern of citationPatterns) {
      const split = referenceSection.split(pattern);
      if (split.length > 1) {
        citations = split
          .slice(1)  // Skip text before first citation
          .map(citation => citation.trim())
          .filter(citation => citation.length > 20 && !citation.includes('©')); // Basic filtering
        
        if (citations.length > 0) {
          console.log(`📚 Found ${citations.length} citations using pattern: ${pattern}`);
          break;
        }
      }
    }

    console.log(`📚 Found ${citations.length} citations to process`);

    // Process citations in parallel with rate limiting
    const processedCitations = await Promise.all(
      citations.map(async (citation, index) => {
        try {
          // Rate limit requests
          await new Promise(resolve => setTimeout(resolve, index * 500));

          console.log(`Processing citation ${index + 1}:`, citation.substring(0, 100) + "...");

          // Try to get arXiv ID first
          const arxivId = extractArxivId(citation);
          if (arxivId) {
            console.log(`Found arXiv ID in citation ${index + 1}:`, arxivId);
            const metadata = await fetchArxivMetadata(arxivId);
            if (metadata) return metadata;
          }

          // Try DOI next
          const doiMatch = citation.match(/10\.\d{4,9}\/[-._;()\/:a-zA-Z0-9]+/);
          if (doiMatch) {
            console.log(`Found DOI in citation ${index + 1}:`, doiMatch[0]);
            const metadata = await fetchDoiMetadata(doiMatch[0]);
            if (metadata) return metadata;
          }

          // Enhanced fallback extraction
          const details = extractCitationDetails(citation);

          console.log(`Fallback extraction for citation ${index + 1}:`, {
            title: details.title.substring(0, 50) + "...",
            authors: details.authors.length,
            year: details.year
          });

          return {
            id: `citation-${index + 1}`,
            title: details.title,
            authors: details.authors,
            abstract: '',
            year: details.year,
            url: '',
            citation_text: citation, // Keep original text
            ...details
          };
        } catch (error) {
          console.warn(`Error processing citation ${index + 1}:`, error.message);
          return null;
        }
      })
    );

    const validCitations = processedCitations.filter(Boolean);
    console.log(`✅ Successfully processed ${validCitations.length} citations`);
    return validCitations;

  } catch (error) {
    console.error("❌ Error extracting citations:", error);
    return [];
  }
}

// Enhanced extraction helpers
function extractEnhancedTitle(citation) {
  // Remove leading numbers and brackets
  let text = citation.replace(/^\d+\.?\s*|\[\d+\]\s*/, '');
  
  // Split by year if present
  const yearMatch = text.match(/\b(19|20)\d{2}\b/);
  if (yearMatch) {
    text = text.split(yearMatch[0])[1] || text;
  }

  // Remove URLs
  text = text.replace(/https?:\/\/[^\s]+/g, '');

  // Get the main title part
  const parts = text.split(/[.?!]\s+/);
  return parts[0]?.trim() || text.trim();
}

function extractEnhancedAuthors(citation) {
  // Get text before the first period
  const authorSection = citation.split('.')[0];
  
  // Split by common author separators
  const authors = authorSection
    .split(/,|\band\b|&/)
    .map(author => {
      // Clean up each author name
      return author
        .replace(/^\d+\.?\s*|\[\d+\]\s*/, '') // Remove citation numbers
        .replace(/\(.*?\)/g, '') // Remove parentheses
        .trim();
    })
    .filter(author => {
      // Filter out non-author text
      return author.length > 0 && 
             !author.match(/^\d+$/) && // Not just a number
             !author.match(/^(https?|www)/) // Not a URL
    });

  return authors;
}

// Helper functions for extraction
function extractTitle(ref) {
  // Remove authors and year
  const withoutAuthors = ref.split('.').slice(1).join('.');
  return withoutAuthors.split('(')[0].trim();
}

function extractAuthors(ref) {
  return ref.split('.')[0].split(',').map(a => a.trim());
}

function extractYear(ref) {
  const match = ref.match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : '';
}

function extractDoi(ref) {
  const match = ref.match(/10\.\d{4,9}\/[-._;()\/:a-zA-Z0-9]+/);
  return match ? match[0] : null;
}

function extractUrl(ref) {
  const match = ref.match(/https?:\/\/[^\s]+/);
  return match ? match[0] : '#';
} 