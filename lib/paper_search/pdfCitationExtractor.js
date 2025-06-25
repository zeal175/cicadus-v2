import axios from 'axios';
import { extractCitationsWithGemini } from './geminiRelationshipAnalyzer';
import pdf from 'pdf-parse/lib/pdf-parse.js';
import xml2js from 'xml2js';
import { normalizeArxivId } from './arxiv';

// Configuration
const CONFIG = {
  pdf: {
    retries: 3,
    timeout: 10000,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
  },
  patterns: {
    references: [/references/i, /bibliography/i,/literature/i ],
    citations: [
      /\[\d+\]/,                    // [1], [2], [123]
      /\[\d+,\s*\d+\]/,            // [1, 2], [3, 4]
      /\[\d+-\d+\]/,               // [1-3], [5-8]
      /\[\d+,\s*\d+,\s*\d+\]/,     // [1, 2, 3]
      /\[\w+\d{4}\w?\]/            // [Smith2020a]
    ]
  },
  gemini: {
    batchSize: 5,
    rateLimit: 500
  }
};

async function downloadPdf(url, options = { retries: 3, timeout: 10000 }) {
  let pdfUrl = url;
  
  // Handle arXiv URLs
  if (url.includes('arxiv.org')) {
    const matches = url.match(/arxiv\.org(?:\/abs|\/pdf)?\/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
    if (matches) {
      pdfUrl = `https://arxiv.org/pdf/${matches[1]}.pdf`;
    }
  } else if (/^\d{4}\.\d{4,5}(?:v\d+)?$/.test(url)) {
    pdfUrl = `https://arxiv.org/pdf/${url}.pdf`;
  }

  console.log("📥 Downloading PDF from:", pdfUrl);

  for (let i = 0; i < options.retries; i++) {
    try {
      const response = await axios.get(pdfUrl, {
        responseType: 'arraybuffer',
        timeout: options.timeout * (i + 1),
        headers: {
          'User-Agent': options.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });

      if (response.status === 200 && response.data) {
        console.log(`✅ PDF downloaded successfully, size: ${response.data.length} bytes`);
        return response.data;
      }
    } catch (error) {
      console.warn(`⚠️ Attempt ${i + 1} failed for ${pdfUrl}:`, error.message);
      if (i === options.retries - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
    }
  }
  throw new Error('Failed to download PDF after multiple attempts');
}

function findReferenceSection(text) {
  for (const pattern of CONFIG.patterns.references) {
    const sections = text.split(pattern);
    if (sections.length > 1) {
      // Get the last section after the reference header
      return sections.pop().trim();
    }
  }
  return null;
}

function cleanReferenceText(text) {
  return text
    .replace(/\n+/g, ' ')    // Replace newlines with spaces
    .replace(/\s+/g, ' ')    // Normalize spaces
    .replace(/\[[\d,\s]+\]/g, '') // Remove citation numbers
    .trim();
}

// Add this helper function for text chunking
function chunkText(text, maxChunkSize = 8000) {
  // First split into individual references
  const references = splitIntoReferences(text);
  
  // Initialize chunks
  const chunks = [];
  let currentChunk = [];
  let currentSize = 0;

  // Process each reference
  for (const ref of references) {
    // If adding this reference would exceed chunk size, start a new chunk
    if (currentSize + ref.length > maxChunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentSize = 0;
    }

    currentChunk.push(ref);
    currentSize += ref.length;
  }

  // Add the last chunk if it has any references
  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

// Modify processWithGemini to handle chunks
async function processWithGemini(referenceText) {
  try {
    console.log("\n🔄 Starting Gemini processing...");
    const cleanedText = cleanReferenceText(referenceText);
    
    // Split into chunks
    const chunks = chunkText(cleanedText);
    console.log(`📦 Split references into ${chunks.length} chunks`);

    // Process each chunk
    const allCitations = [];
    for (let i = 0; i < chunks.length; i++) {
      console.log(`\n📝 Processing chunk ${i + 1} of ${chunks.length}`);
      const chunk = chunks[i];
      
      const citationsFromChunk = await extractCitationsWithGemini(chunk.join('\n\n'));
      
      if (citationsFromChunk.length > 0) {
        allCitations.push(...citationsFromChunk);
        console.log(`✅ Extracted ${citationsFromChunk.length} citations from chunk ${i + 1}`);
      }

      // Add delay between chunks to avoid rate limiting
      if (i < chunks.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    // Deduplicate citations
    const citationMap = new Map();
    allCitations
      .filter(citation => citation && typeof citation === 'object')
      .forEach(citation => {
        const key = `${citation.title}|${(citation.authors || []).join(',')}`;
        if (!citationMap.has(key)) {
          citationMap.set(key, {
            title: citation.title || "Unknown Title",
            authors: Array.isArray(citation.authors) ? citation.authors : 
                    typeof citation.authors === 'string' ? [citation.authors] : [],
            year: citation.year || null,
            doi: citation.doi || null,
            url: citation.url || '',
            venue: citation.venue || '',
            raw: citation.raw || ''
          });
        }
      });

    const finalCitations = Array.from(citationMap.values())
      .filter(citation => citation.title && citation.title !== "Unknown Title");

    console.log(`\n✨ Final results: ${finalCitations.length} unique citations`);
    return finalCitations;

  } catch (error) {
    console.error("❌ Gemini processing error:", error.message);
    console.error("Error stack:", error.stack);
    return [];
  }
}

async function extractCitationsFromPdf(arxivId) {
  try {
    // 1. Download PDF
    console.log("📥 Downloading PDF...");
    const pdfData = await downloadPdf(arxivId);
    if (!pdfData) {
      throw new Error("Failed to download PDF");
    }

    // 2. Extract text from PDF
    console.log("📄 Extracting text from PDF...");
    const data = await pdf(pdfData);
    console.log(`📄 Extracted ${data.text.length} characters of text`);

    // 3. Find reference section
    console.log("🔍 Finding reference section...");
    const referenceSection = findReferenceSection(data.text);
    if (!referenceSection) {
      console.warn("⚠️ No reference section found");
      return [];
    }
    console.log("📚 Found reference section");

    // 4. Process with Gemini and get structured data
    console.log("🤖 Processing with Gemini...");
    const processedCitations = await processWithGemini(referenceSection);
    
    if (!processedCitations || processedCitations.length === 0) {
      console.warn("⚠️ No citations extracted");
      return [];
    }

    console.log(`✅ Successfully processed ${processedCitations.length} citations`);

    // After getting processedCitations, extract contexts
    const citationContexts = await extractCitationContexts(data.text, processedCitations);
    
    // Enrich citations with context and analyze relationships
    const { analyzeCitationRelationship } = await import('./geminiRelationshipAnalyzer.js');
    const enrichedCitations = [];

    for (const citation of processedCitations) {
      const context = citationContexts[citation.title] || null;
      let relationship = { type: 'unknown', description: 'No context found in paper.' };

      if (context) {
        try {
          const prompt = `Based on the following context, what is the relationship of the cited paper "${citation.title}" to the main text? Context: "${context.join(' ')}" Respond with ONLY JSON: {"type": "...", "description": "..."}`;
          relationship = await analyzeCitationRelationship(prompt);
        } catch (error) {
          console.error(`💥 Failed to analyze relationship for "${citation.title}":`, error.message);
        }
      }
      
      enrichedCitations.push({ ...citation, context, relationship });
      
      // Add a small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 500)); 
    }

    return enrichedCitations;

  } catch (error) {
    console.error("❌ Error processing PDF:", error);
    return [];
  }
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

async function extractReferenceSection(text) {
  const referenceHeaders = [
    /references/i,
    /bibliography/i,
    /cited\s+references/i,
    /references\s+cited/i,
    /reference\s+list/i
  ];

  for (const pattern of referenceHeaders) {
    const sections = text.split(pattern);
    if (sections.length > 1) {
      return sections.pop();
    }
  }
  return null;
}

function splitIntoReferences(text) {
  console.log("\n🔍 Starting reference splitting...");
  console.log("Input text length:", text.length);
  console.log("First 200 chars:", text.substring(0, 200));

  // First, preserve URLs by replacing them with placeholders
  const urls = [];
  const textWithPlaceholders = text.replace(/(https?:\/\/[^\s]+)/g, (match) => {
    urls.push(match);
    return `__URL${urls.length - 1}__`;
  });
  console.log(`Found ${urls.length} URLs to preserve`);

  // Common patterns for reference separation
  const patterns = [
    // Pattern 1: Author-year format
    /(?:\n|\s{2,})(?=[A-Z][a-zA-Z\s,\.]+(?:et al\.)?\s*(?:\(\d{4}\)|,\s*\d{4}))/,
    
    // Pattern 2: Numbered references
    /(?:\n|\s{2,})(?=\d+\.\s+[A-Z]|\[\d+\]\s+[A-Z])/,
    
    // Pattern 3: DOI or PMID markers
    /(?:\s+)(?=doi:|PMID:)/i,
    
    // Pattern 4: Multiple spaces with author name
    /(?:\s{3,})(?=[A-Z][a-zA-Z\s,\.]+,)/
  ];

  // First try splitting by all patterns
  let allRefs = new Set();
  
  // Try each pattern
  patterns.forEach((pattern, index) => {
    console.log(`\nTrying pattern ${index + 1}: ${pattern}`);
    const refs = textWithPlaceholders.split(pattern)
      .map(ref => {
        // Restore URLs
        let processedRef = ref.replace(/__URL(\d+)__/g, (_, index) => urls[parseInt(index)]);
        return processedRef.trim();
      })
      .filter(ref => {
        // Filter valid references
        const isValid = (
          ref.length > 30 && // Minimum length
          /[A-Z]/.test(ref) && // Contains capital letters (author names)
          !ref.includes('©') && // Not a copyright notice
          !/^http[s]?:\/\//.test(ref) // Not just a URL
        );
        if (!isValid && ref.length > 30) {
          console.log("Filtered out potential reference:", ref.substring(0, 100));
        }
        return isValid;
      });
    
    console.log(`Pattern ${index + 1} found ${refs.length} potential references`);
    refs.forEach(ref => allRefs.add(ref));
  });

  // If no references found, try fallback pattern
  if (allRefs.size === 0) {
    console.log("\n⚠️ No references found with main patterns, trying fallback...");
    const fallbackRefs = text.split(/(?:\n\s*\n|\s{4,})/)
      .map(ref => ref.trim())
      .filter(ref => {
        const isValid = (
          ref.length > 30 &&
          /[A-Z]/.test(ref) &&
          !ref.includes('©') &&
          !/^http[s]?:\/\//.test(ref)
        );
        if (!isValid && ref.length > 30) {
          console.log("Filtered out fallback reference:", ref.substring(0, 100));
        }
        return isValid;
      });
    
    console.log(`Fallback found ${fallbackRefs.length} potential references`);
    fallbackRefs.forEach(ref => allRefs.add(ref));
  }

  // Convert Set back to array
  const uniqueRefs = Array.from(allRefs);
  
  // Post-process references
  console.log("\n📝 Post-processing references...");
  const processedRefs = uniqueRefs.map(ref => {
    // Clean up reference text
    let cleaned = ref
      .replace(/\s+/g, ' ')
      .replace(/\[(\d+)\]/g, '') // Remove citation numbers
      .trim();
    
    // Ensure URLs are properly spaced
    cleaned = cleaned.replace(/(https?:\/\/\S+)/g, ' $1 ').replace(/\s+/g, ' ');
    
    return cleaned;
  });

  console.log(`\n✅ Final results:`);
  console.log(`Found ${processedRefs.length} unique references after processing`);
  console.log("\nReference details:");
  processedRefs.forEach((ref, i) => {
    console.log(`\nReference ${i + 1}:`);
    console.log("Length:", ref.length);
    console.log("Preview:", ref.substring(0, 150) + "...");
    console.log("Contains year:", /\d{4}/.test(ref));
    console.log("Contains URL:", /https?:\/\//.test(ref));
    console.log("Contains DOI:", /doi:/i.test(ref));
  });
  
  return processedRefs;
}

async function splitReferencesWithGemini(text) {
  try {
    const prompt = `
    Split this text into individual academic citations.
    Return ONLY a JSON object with this exact format:
    {
      "references": [
        "complete citation text 1",
        "complete citation text 2"
      ]
    }

    Rules:
    1. Each citation should be complete and self-contained
    2. Include authors, title, year, and publication details
    3. Keep URLs and DOIs if present
    4. Do not modify the original text, just split it correctly
    5. Include ALL citations, don't skip any

    Text to split:
    ${text}
    `;

    const response = await analyzeRelationships(prompt);
    console.log("Split response:", response);
    
    if (response && Array.isArray(response.references)) {
      const validRefs = response.references
        .filter(ref => ref && typeof ref === 'string' && ref.length > 30)
        .map(ref => ref.trim());
      
      console.log(`Found ${validRefs.length} valid references from Gemini`);
      return validRefs;
    }

    // Fallback to simple splitting
    console.warn("⚠️ Using fallback splitting");
    return text.split(/(?:\n\s*\n|\s{3,})/)
      .map(ref => ref.trim())
      .filter(ref => ref.length > 30);

  } catch (error) {
    console.error("❌ Reference splitting error:", error);
    return [];
  }
}

function cleanCitation(citation) {
  return citation
    .trim()
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/`/g, "'")
    .replace(/^\d+\.?\s*|\[\d+\]\s*/, '') // Remove citation numbers
    .replace(/https?:\/\/[^\s]+/g, '')    // Remove URLs
    .trim();
}

async function processCitationsWithGemini(citations) {
  // Could be improved to process in batches
  const batchSize = CONFIG.gemini.batchSize;
  const results = [];
  
  for (let i = 0; i < citations.length; i += batchSize) {
    const batch = citations.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(citation => processSingleCitation(citation))
    );
    results.push(...batchResults);
    
    // Add delay between batches
    if (i + batchSize < citations.length) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  return results.filter(Boolean);
}

async function extractAndAnalyzePdfCitationsOld(arxivId, mainPaper) {
  try {
    console.log("🔍 Extracting citations from PDF for", arxivId);

    // Download and parse PDF
    const cleanId = arxivId.replace('arXiv:', '').trim();
    const pdfData = await downloadPdf(cleanId);
    
    if (!pdfData) {
      console.error("❌ No PDF data received");
      return [];
    }

    // Extract text from PDF
    const data = await pdf(pdfData);
    const text = data.text;
    console.log(`📄 Extracted ${text.length} characters of text`);

    // Get reference section
    const referenceSection = await extractReferenceSection(text);
    if (!referenceSection) {
      console.warn('⚠️ No reference section found');
      return [];
    }

    // Split into individual references
    const citations = splitIntoReferences(referenceSection);
    console.log(`📚 Found ${citations.length} citations to process`);

    // Process citations using Gemini
    const processedCitations = await processCitationsWithGemini(citations);
    console.log(`✅ Successfully processed ${processedCitations.length} citations`);

    return processedCitations;

  } catch (error) {
    console.error("❌ Error extracting citations:", error);
    return [];
  }
}

// Add type definitions
/**
 * @typedef {Object} CitationMetadata
 * @property {string} title
 * @property {string[]} authors
 * @property {string} abstract
 * @property {number} year
 * @property {string} url
 * @property {number} confidence
 */

// Add metrics
const metrics = {
  downloads: { success: 0, failed: 0 },
  extractions: { success: 0, failed: 0 },
  processing: { total: 0, average: 0 }
};

function updateMetrics(type, success) {
  metrics[type][success ? 'success' : 'failed']++;
}

// Add caching
const citationCache = new Map();

async function getCitationsWithCache(arxivId) {
  if (citationCache.has(arxivId)) {
    return citationCache.get(arxivId);
  }
  
  const citations = await extractCitationsFromPdf(arxivId);
  citationCache.set(arxivId, citations);
  return citations;
}

// Add proper type definitions and validation
/**
 * @typedef {Object} ProcessedCitation
 * @property {string} title
 * @property {string[]} authors
 * @property {number} year
 * @property {string} abstract
 * @property {string} url
 * @property {string} raw
 */

function validateCitation(citation) {
  const required = ['title', 'authors', 'year'];
  return required.every(field => citation[field]);
}

async function processAndAddToCitationGraph(arxivId) {
  const citations = await extractCitationsFromPdf(arxivId);
  
  // Check if citation graph module is available
  try {
    const { addCitationToGraph } = await import('./citationGraph');
    await Promise.all(citations.map(citation => addCitationToGraph(citation)));
  } catch (error) {
    console.warn('Citation graph functionality not available:', error.message);
  }
  
  return citations;
}

const failedQueue = new Set();

async function processFailedCitations() {
  // Logic to re-process citations that failed previously
  // This can be triggered manually or on a schedule
}

// Helper function to escape regex special characters
function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Helper function to extract citation contexts
async function extractCitationContexts(pdfText, citations) {
  console.log("\n🔄 Extracting citation contexts...");
  const contexts = {};
  let foundCount = 0;

  // First, try to find numbered references and create a mapping
  const numberedReferenceMap = await createNumberedReferenceMap(pdfText, citations);
  
  // Create a regex-friendly mapping of authors and numbered patterns
  const citationPatterns = citations.map((citation, index) => {
    const patterns = [];
    const title = citation.title || 'Untitled';
    
         // 1. Numbered reference patterns [1], [2], etc.
     const possibleNumbers = numberedReferenceMap[title] || [];
     possibleNumbers.forEach(num => {
       try {
         const numStr = escapeRegExp(num.toString());
         
         // Match exact number [1], [2], etc.
         patterns.push(new RegExp(`\\[${numStr}\\]`, 'gi'));
         
         // Match in comma-separated lists: [1,2,3], [1, 2, 3]
         patterns.push(new RegExp(`\\[(?:\\d+,\\s*)*${numStr}(?:\\s*,\\s*\\d+)*\\]`, 'gi'));
         
         // Match in ranges: [1-3], [5-8] (when our number is in the range)
         patterns.push(new RegExp(`\\[\\d+-${numStr}\\]`, 'gi')); // [1-3] when num is 3
         patterns.push(new RegExp(`\\[${numStr}-\\d+\\]`, 'gi')); // [3-5] when num is 3
         
         // Match mixed patterns: [1,3-5,7] when num is in any part
         patterns.push(new RegExp(`\\[(?:[\\d,\\s-]*,\\s*)?${numStr}(?:\\s*[,\\s-][\\d,\\s-]*)?\\]`, 'gi'));
         
       } catch (regexError) {
         console.warn(`⚠️ Failed to create numbered regex for [${num}]:`, regexError.message);
       }
     });
    
    // 2. Author-year patterns (existing functionality)
    const firstAuthor = (citation.authors && citation.authors.length > 0) ? citation.authors[0].split(' ').pop() : null;
    const year = citation.year;
    
    // Safety check for valid author name and year
    if (firstAuthor && year && firstAuthor.trim() && year.toString().trim()) {
      try {
        // Escape special regex characters in author name
        const escapedFirstAuthor = escapeRegExp(firstAuthor.trim());
        const escapedYear = escapeRegExp(year.toString().trim());
        // e.g., (Krueger, 2020) or Krueger (2020)
        patterns.push(new RegExp(`${escapedFirstAuthor},?\\s*\\(?${escapedYear}\\)?`, 'gi'));
        // e.g., (Krueger, 2020) - parenthetical format
        patterns.push(new RegExp(`\\(${escapedFirstAuthor},?\\s*${escapedYear}\\)`, 'gi'));
      } catch (regexError) {
        console.warn(`⚠️ Failed to create regex for "${firstAuthor}" (${year}):`, regexError.message);
      }
    }
    
    if (citation.authors && citation.authors.length > 1 && year && firstAuthor) {
      try {
        // e.g., (Krueger et al., 2020)
        const secondAuthor = citation.authors[1].split(' ').pop();
        if (secondAuthor && secondAuthor.trim()) {
          const escapedFirstAuthor = escapeRegExp(firstAuthor.trim());
          const escapedSecondAuthor = escapeRegExp(secondAuthor.trim());
          const escapedYear = escapeRegExp(year.toString().trim());
          patterns.push(new RegExp(`${escapedFirstAuthor} and ${escapedSecondAuthor},?\\s*\\(?${escapedYear}\\)?`, 'gi'));
          patterns.push(new RegExp(`${escapedFirstAuthor} et al\\.,?\\s*\\(?${escapedYear}\\)?`, 'gi'));
          // e.g., (Benson and Magee, 2015) - parenthetical format with two authors
          patterns.push(new RegExp(`\\(${escapedFirstAuthor} and ${escapedSecondAuthor},?\\s*${escapedYear}\\)`, 'gi'));
          // e.g., (Benson et al., 2015) - parenthetical format with et al.
          patterns.push(new RegExp(`\\(${escapedFirstAuthor} et al\\.,?\\s*${escapedYear}\\)`, 'gi'));
        }
      } catch (regexError) {
        console.warn(`⚠️ Failed to create multi-author regex for "${firstAuthor}" et al. (${year}):`, regexError.message);
      }
    }
    
         // 3. Fallback: Try generic numbered patterns for this citation's position
     // This helps when we can't perfectly match references to citations
     const fallbackNumber = index + 1; // Assume citations are in reference order
     try {
       const fallbackNumStr = escapeRegExp(fallbackNumber.toString());
       patterns.push(new RegExp(`\\[${fallbackNumStr}\\]`, 'gi'));
       patterns.push(new RegExp(`\\[(?:\\d+,\\s*)*${fallbackNumStr}(?:\\s*,\\s*\\d+)*\\]`, 'gi'));
     } catch (regexError) {
       console.warn(`⚠️ Failed to create fallback regex for [${fallbackNumber}]:`, regexError.message);
     }
     
     return { title, patterns, citationIndex: index };
  });

  // Extract contexts using all patterns
  for (const { title, patterns, citationIndex } of citationPatterns) {
    let foundContext = false;
    for (const pattern of patterns) {
      try {
        // Extract sentences containing the citation
        const matches = pdfText.match(new RegExp(`[^.!?]*${pattern.source}[^.!?]*[.!?]`, 'gi'));
        if (matches && matches.length > 0) {
          contexts[title] = (contexts[title] || []).concat(matches);
          foundContext = true;
        }
      } catch (regexError) {
        console.warn(`⚠️ Failed to execute regex for "${title}":`, regexError.message);
      }
    }
    
    if (foundContext) {
      console.log(`✅ Found context for: "${title}"`);
      foundCount++;
    } else {
      console.log(`⚠️ No context found for: "${title}"`);
    }
  }

  console.log(`\n✨ Found contexts for ${foundCount} out of ${citations.length} total citations.`);
  return contexts;
}

// Helper function to create a mapping between numbered references and citations
async function createNumberedReferenceMap(pdfText, citations) {
  console.log("🔢 Creating numbered reference mapping...");
  const referenceMap = {};
  
  // Find the references section
  const referenceSection = findReferenceSection(pdfText);
  if (!referenceSection) {
    console.log("⚠️ No reference section found for numbered mapping");
    return referenceMap;
  }
  
  // Split the reference section into individual references
  // Handle different numbered reference formats: [1], 1., (1), etc.
  const referenceEntries = referenceSection.split(/\n\s*(?:\[\d+\]|\d+\.|\(\d+\))\s*/).filter(entry => entry.trim());
  
  // Also try to extract explicit reference numbers from the text
  const explicitNumberMatches = referenceSection.match(/(?:\[\d+\]|\d+\.|\(\d+\))/g) || [];
  
  // Try to match each reference entry with our citations
  referenceEntries.forEach((entry, index) => {
    // Try to get the actual reference number from the text, fallback to index + 1
    let referenceNumber = index + 1;
    if (explicitNumberMatches[index]) {
      const numberMatch = explicitNumberMatches[index].match(/\d+/);
      if (numberMatch) {
        referenceNumber = parseInt(numberMatch[0]);
      }
    }
    
    // Clean the reference entry
    const cleanEntry = entry.replace(/\s+/g, ' ').trim().toLowerCase();
    
    // Try to match with our citations
    citations.forEach(citation => {
      if (!citation.title) return;
      
      const cleanTitle = citation.title.toLowerCase().replace(/[^\w\s]/g, '').trim();
      const cleanAuthors = (citation.authors || []).map(author => 
        author.toLowerCase().replace(/[^\w\s]/g, '').trim()
      );
      
      // Check if title appears in the reference entry
      const titleWords = cleanTitle.split(/\s+/).filter(word => word.length > 3);
      const titleMatches = titleWords.some(word => cleanEntry.includes(word));
      
      // Check if any author appears in the reference entry
      const authorMatches = cleanAuthors.some(author => {
        const authorParts = author.split(/\s+/);
        return authorParts.some(part => part.length > 2 && cleanEntry.includes(part));
      });
      
      // If we have a reasonable match, map this number to the citation
      if (titleMatches || authorMatches) {
        if (!referenceMap[citation.title]) {
          referenceMap[citation.title] = [];
        }
        referenceMap[citation.title].push(referenceNumber);
        console.log(`🔗 Mapped [${referenceNumber}] to "${citation.title}"`);
      }
    });
  });
  
  console.log(`📊 Created ${Object.keys(referenceMap).length} numbered reference mappings`);
  return referenceMap;
}

// Export the main functionality
export {
  extractCitationsFromPdf,
  processAndAddToCitationGraph,
  getCitationsWithCache,
  extractCitationContexts
}; 