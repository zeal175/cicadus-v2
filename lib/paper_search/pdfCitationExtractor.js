import axios from 'axios';
import { extractCitationsWithGemini } from './geminiRelationshipAnalyzer.js';
import pdf from 'pdf-parse/lib/pdf-parse.js';
import xml2js from 'xml2js';
// import { normalizeArxivId } from './arxiv.js'; // Function doesn't exist
import { extractCitationContexts } from './contextExtractor.js';
import { parsePdfToPages } from '@/lib/pageIndexingService';

// Configuration
const CONFIG = {
  pdf: {
    retries: 3,
    timeout: 15000,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
  },
  patterns: {
    references: [/references/i, /bibliography/i,/literature/i ],
    citations: [
      /\[\d+\]/,                    // [1], [2], [123]
      /\[\d+,\s*\d+\]/,            // [1, 2], [3, 4]
      /\[\d+-\d+\]/,               // [1-3], [5-8]
      /\[\d+,\s*\d+,\s*\d+\]/,     // [1, 2, 3]
      /\[\w+\d{4}\w?\]/           // [Smith2020a]
    ]
  },
  gemini: {
    batchSize: 2,
    rateLimit: 1000,
    maxRetries: 4,
    timeout: {
      chunk: 150000,
      overall: 180000
    }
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
function chunkText(text, maxChunkSize = 4000) {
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

  // Process all chunks to capture all citations (was limited to 5, now unlimited)
  console.log(`📦 Created ${chunks.length} chunks for processing`);
  return chunks;
}

// Modify processWithGemini to handle chunks with timeout
async function processWithGemini(referenceText, timeoutMs = CONFIG.gemini.timeout.overall) {
  try {
    console.log("\n🔄 Starting Gemini processing...");
    const cleanedText = cleanReferenceText(referenceText);
    
    // Limit text size to prevent excessive processing
    const maxTextSize = 20000; // 20KB limit
    const truncatedText = cleanedText.length > maxTextSize 
      ? cleanedText.substring(0, maxTextSize) + "..."
      : cleanedText;
    
    // Split into smaller chunks
    const chunks = chunkText(truncatedText, CONFIG.gemini.batchSize);
    console.log(`📦 Split references into ${chunks.length} chunks`);

    // Process chunks with improved error handling
    const processChunks = async () => {
      const allCitations = [];
      let failedChunks = 0;
      
      for (let i = 0; i < chunks.length; i++) {
        console.log(`\n📝 Processing chunk ${i + 1} of ${chunks.length}`);
        const chunk = chunks[i];
        
        // Try multiple times for each chunk
        for (let attempt = 1; attempt <= CONFIG.gemini.maxRetries; attempt++) {
          try {
            const chunkTimeout = new Promise((_, reject) => {
              setTimeout(() => reject(new Error(`Chunk ${i + 1} timeout`)), CONFIG.gemini.timeout.chunk);
            });
            
            const citationsFromChunk = await Promise.race([
              extractCitationsWithGemini(chunk.join('\n\n')),
              chunkTimeout
            ]);
            
            if (citationsFromChunk.length > 0) {
              allCitations.push(...citationsFromChunk);
              console.log(`✅ Extracted ${citationsFromChunk.length} citations from chunk ${i + 1}`);
              break; // Success, move to next chunk
            }
            
            // If no citations found but no error, try regex fallback
            const regexCitations = extractCitationsWithRegex(chunk.join('\n\n'));
            if (regexCitations.length > 0) {
              allCitations.push(...regexCitations);
              console.log(`📝 Regex fallback found ${regexCitations.length} citations in chunk ${i + 1}`);
              break;
            }
            
            // If both methods fail, try next attempt
            if (attempt < CONFIG.gemini.maxRetries) {
              console.warn(`⚠️ Attempt ${attempt} failed for chunk ${i + 1}, retrying...`);
              await new Promise(resolve => setTimeout(resolve, CONFIG.gemini.rateLimit));
            }
          } catch (chunkError) {
            if (attempt === CONFIG.gemini.maxRetries) {
              console.warn(`⚠️ All attempts failed for chunk ${i + 1}: ${chunkError.message}`);
              failedChunks++;
            }
          }
        }

        // Add delay between chunks
        if (i < chunks.length - 1) {
          await new Promise(resolve => setTimeout(resolve, CONFIG.gemini.rateLimit));
        }
      }
      
      // Log processing statistics
      const successRate = ((chunks.length - failedChunks) / chunks.length * 100).toFixed(1);
      console.log(`\n📊 Processing complete: ${successRate}% chunks processed successfully`);
      
      return allCitations;
    };

    // Race between processing and overall timeout
    const allCitations = await Promise.race([
      processChunks(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Overall processing timeout')), timeoutMs))
    ]);

    // Enhanced deduplication with fuzzy matching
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
            raw: citation.raw || '',
            relationship: {
              type: 'unknown',
              description: 'Relationship analysis pending',
              confidence: 'pending',
              method: 'awaiting_analysis'
            }
          });
        }
      });

    const finalCitations = Array.from(citationMap.values())
      .filter(citation => citation.title && citation.title !== "Unknown Title");

    console.log(`\n✨ Final results: ${finalCitations.length} unique citations`);
    return finalCitations;

  } catch (error) {
    if (error.message.includes('timeout')) {
      console.warn("⏰ Processing timed out, returning partial results");
      return []; // Return empty array to trigger fallback
    } else {
      console.error("❌ Processing error:", error.message);
      return [];
    }
  }
}

// Fallback citation extraction using regex patterns
function extractCitationsWithRegex(referenceText) {
  console.log("🔄 Enhanced regex citation extraction...");
  
  const citations = [];
  
  // Split by common citation separators, not just newlines
  const separators = [
    /\n\s*\[\d+\]/g,     // [1], [2], etc. on new lines
    /\n\s*\d+\./g,       // 1. 2. etc. on new lines  
    /\n\n+/g,            // Double newlines
    /(?<=\.)\s*(?=[A-Z][a-z]+,?\s+[A-Z])/g // Sentence end followed by Author pattern
  ];
  
  let potentialCitations = [referenceText];
  
  for (const separator of separators) {
    const newCitations = [];
    for (const text of potentialCitations) {
      newCitations.push(...text.split(separator));
    }
    potentialCitations = newCitations;
  }
  
  // Filter and process each potential citation
  const candidateLines = potentialCitations
    .map(line => line.trim())
    .filter(line => line.length > 15) // More lenient length requirement
    .filter(line => {
      // Must have some basic academic citation elements
      const hasYear = /\b(19|20)\d{2}\b/.test(line);
      const hasAuthor = /[A-Z][a-z]+,?\s+[A-Z]/.test(line);
      const hasTitle = /"[^"]{5,}"/.test(line) || /\.\s*[A-Z][^.]{10,}/.test(line);
      
      return hasYear || hasAuthor || hasTitle;
    });
  
  console.log(`📋 Processing ${candidateLines.length} potential citation lines`);
  
  for (let i = 0; i < candidateLines.length; i++) {
    const line = candidateLines[i];
    
    const citation = {
      title: "Unknown Title",
      authors: [],
      year: null,
      doi: null,
      url: null,
      venue: null,
      raw: line,
      relationship: {
        type: 'unknown',
        description: 'Relationship analysis pending. This will be determined through semantic analysis.',
        confidence: 'pending',
        method: 'awaiting_ai_analysis'
      }
    };
    
    // Enhanced year extraction
    const yearMatches = line.match(/\b(19|20)\d{2}\b/g);
    if (yearMatches) {
      citation.year = yearMatches[yearMatches.length - 1]; // Take the last year found
    }
    
    // Enhanced DOI extraction
    const doiMatch = line.match(/doi:?\s*([^\s,)]+)/i);
    if (doiMatch) {
      citation.doi = doiMatch[1].replace(/[.,;]$/, ''); // Remove trailing punctuation
    }

    // Enhanced arXiv extraction
    const arxivMatch = line.match(/(?:arxiv:?\s*|arxiv\.org\/(?:abs|pdf)\/)?(\d{4}\.\d{4,5}(?:v\d+)?)/i);
    if (arxivMatch) {
      citation.url = `https://arxiv.org/abs/${arxivMatch[1]}`;
    }

    // Enhanced URL extraction from citations - more comprehensive patterns
    const urlPatterns = [
      /https?:\/\/[^\s<>"'.,;)]+/gi,
      /www\.[^\s<>"'.,;)]+/gi,
      /arxiv\.org\/(?:abs|pdf)\/[^\s<>"'.,;)]+/gi,
      /doi\.org\/[^\s<>"'.,;)]+/gi,
      /scholar\.google\.com\/[^\s<>"'.,;)]+/gi,
      /semanticscholar\.org\/[^\s<>"'.,;)]+/gi,
      /ieee\.org\/[^\s<>"'.,;)]+/gi,
      /acm\.org\/[^\s<>"'.,;)]+/gi,
      /springer\.com\/[^\s<>"'.,;)]+/gi,
      /elsevier\.com\/[^\s<>"'.,;)]+/gi,
      /wiley\.com\/[^\s<>"'.,;)]+/gi,
      /nature\.com\/[^\s<>"'.,;)]+/gi,
      /science\.org\/[^\s<>"'.,;)]+/gi,
      /pnas\.org\/[^\s<>"'.,;)]+/gi,
      /jstor\.org\/[^\s<>"'.,;)]+/gi,
      /researchgate\.net\/[^\s<>"'.,;)]+/gi,
      /academia\.edu\/[^\s<>"'.,;)]+/gi,
      /dblp\.org\/[^\s<>"'.,;)]+/gi,
      /pubmed\.ncbi\.nlm\.nih\.gov\/[^\s<>"'.,;)]+/gi,
      /ncbi\.nlm\.nih\.gov\/[^\s<>"'.,;)]+/gi
    ];

    const foundUrls = [];
    const foundDois = [];
    const foundArxivIds = [];

    for (const pattern of urlPatterns) {
      const matches = [...line.matchAll(pattern)];
      for (const match of matches) {
        let url = match[0].trim();
        // Clean up URL
        url = url.replace(/[.,;)$]+$/, ''); // Remove trailing punctuation and parentheses
        if (url.length > 10 && url.length < 500) {
          foundUrls.push(url);
        }
      }
    }

    // Extract DOIs from the citation text
    const doiPatterns = [
      /doi:\s*([^\s\n,)]+)/gi,
      /doi\.org\/([^\s\n,)]+)/gi,
      /(?:DOI|doi):\s*([^\s\n,)]+)/gi,
      /10\.\d{4,5}\/[^\s\n,)]+/g // DOI format starting with 10.
    ];

    for (const pattern of doiPatterns) {
      const matches = [...line.matchAll(pattern)];
      for (const match of matches) {
        const doi = match[1] || match[0];
        const cleanDoi = doi.replace(/[.,;)$]+$/, '').trim();
        if (cleanDoi.length > 10 && cleanDoi.length < 100) {
          foundDois.push(cleanDoi);
        }
      }
    }

    // Extract arXiv IDs from the citation text
    const arxivPatterns = [
      /arxiv:?\s*(\d{4}\.\d{4,5}(?:v\d+)?)/gi,
      /arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/gi,
      /(\d{4}\.\d{4,5}(?:v\d+)?)/g // Just the ID pattern
    ];

    for (const pattern of arxivPatterns) {
      const matches = [...line.matchAll(pattern)];
      for (const match of matches) {
        const arxivId = match[1] || match[0];
        if (/^\d{4}\.\d{4,5}(?:v\d+)?$/.test(arxivId)) {
          foundArxivIds.push(arxivId);
        }
      }
    }

    // Prioritize URLs: arXiv > DOI > other URLs
    if (foundArxivIds.length > 0) {
      citation.url = `https://arxiv.org/abs/${foundArxivIds[0]}`;
      citation.arxivId = foundArxivIds[0];
    } else if (foundDois.length > 0) {
      citation.url = `https://doi.org/${foundDois[0]}`;
      citation.doi = foundDois[0];
    } else if (foundUrls.length > 0) {
      citation.url = foundUrls[0];
    }

    // Store all found links for comprehensive access
    citation.links = {
      urls: foundUrls,
      dois: foundDois,
      arxivIds: foundArxivIds
    };

    // Store all found URLs for backward compatibility
    if (foundUrls.length > 0) {
      citation.allUrls = foundUrls;
    }
    
    // Enhanced title extraction with multiple patterns
    let titleFound = false;
    
    // Pattern 1: Text in quotes
    const titleQuotesMatch = line.match(/"([^"]{5,})"/);
    if (titleQuotesMatch) {
      citation.title = titleQuotesMatch[1].trim();
      titleFound = true;
    }
    
    // Pattern 2: Title after period and before "In" or venue
    if (!titleFound) {
      const titleMatch = line.match(/\.\s*([A-Z][^.]{10,}?)(?:\s+In\s|\s+Proceedings|\s+Journal|\.\s*$)/);
      if (titleMatch) {
        citation.title = titleMatch[1].trim();
        titleFound = true;
      }
    }
    
    // Pattern 3: Title between author and year
    if (!titleFound && citation.year) {
      const beforeYear = line.substring(0, line.lastIndexOf(citation.year));
      const afterAuthor = beforeYear.match(/\)\.\s*(.+)$/) || beforeYear.match(/,\s*(.{10,})$/);
      if (afterAuthor) {
        citation.title = afterAuthor[1].trim().replace(/\.$/, '');
        titleFound = true;
      }
    }
    
    // Pattern 4: Fall back to longest reasonable text segment
    if (!titleFound) {
      const segments = line.split(/[.;]/).filter(seg => seg.trim().length > 10);
      if (segments.length > 0) {
        citation.title = segments[0].trim();
      }
    }
    
    // Enhanced author extraction
    const authorPatterns = [
      // Pattern 1: Last, First format
      /([A-Z][a-z]+(?:-[A-Z][a-z]+)?),\s*([A-Z][a-z]*\.?)/g,
      // Pattern 2: First Last format  
      /([A-Z][a-z]*\.?\s+[A-Z][a-z]+(?:-[A-Z][a-z]+)?)/g,
      // Pattern 3: Simple lastname patterns
      /\b([A-Z][a-z]{2,})\s+(?:et\s+al\.?|and\s|&\s|,)/g
    ];
    
    const foundAuthors = new Set();
    
    for (const pattern of authorPatterns) {
      let match;
      while ((match = pattern.exec(line)) !== null) {
        const author = match[1] ? `${match[1]}, ${match[2] || ''}`.trim() : match[0].trim();
        if (author.length > 2 && !foundAuthors.has(author)) {
          foundAuthors.add(author);
        }
      }
    }
    
    citation.authors = Array.from(foundAuthors).slice(0, 6); // Max 6 authors
    
    // Only keep citations that have meaningful content
    const hasValidTitle = citation.title !== "Unknown Title" && citation.title.length > 5;
    const hasValidAuthors = citation.authors.length > 0;
    const hasYear = citation.year !== null;
    
    if (hasValidTitle || (hasValidAuthors && hasYear)) {
      console.log(`✅ Extracted: "${citation.title.substring(0, 50)}..." by ${citation.authors.slice(0, 2).join(', ')} (${citation.year || 'no year'})`);
      citations.push(citation);
    } else {
      console.log(`⚠️ Skipped low-quality citation: "${line.substring(0, 50)}..."`);
    }
  }
  
  console.log(`✅ Enhanced regex extraction found ${citations.length} citations`);
  return citations;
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

    console.log(`📚 Found ${referenceSection.length} characters in reference section`);

    // 4. Try Gemini processing first, with fallback
    console.log("🔄 Processing citations...");
    let citations = [];
    
    try {
      // Try Gemini first with reasonable timeout
      console.log("🤖 Attempting Gemini extraction...");
      citations = await processWithGemini(referenceSection, 20000); // 20 second timeout for thorough extraction
      console.log(`✅ Gemini extracted ${citations.length} citations`);
      
      if (citations.length === 0) {
        console.warn("⚠️ Gemini returned no citations, trying regex fallback");
        citations = extractCitationsWithRegex(referenceSection);
        console.log(`📝 Regex extracted ${citations.length} citations`);
      }
    } catch (error) {
      console.warn("⚠️ Gemini extraction failed, using regex fallback:", error.message);
      citations = extractCitationsWithRegex(referenceSection);
      console.log(`📝 Regex fallback extracted ${citations.length} citations`);
    }
    
    // If still no citations, try alternative extraction methods
    if (citations.length === 0) {
      console.warn("⚠️ Primary methods failed, trying alternative extraction...");
      
      // Try extracting from different sections
      const alternativeSections = [
        data.text.substring(data.text.length * 0.8), // Last 20% of document
        data.text.match(/REFERENCES[\s\S]*$/i)?.[0] || '', // Everything after "REFERENCES"
        data.text.match(/Bibliography[\s\S]*$/i)?.[0] || '' // Everything after "Bibliography"
      ];
      
      for (const section of alternativeSections) {
        if (section && section.length > 100) {
          const altCitations = extractCitationsWithRegex(section);
          if (altCitations.length > 0) {
            console.log(`📚 Alternative extraction found ${altCitations.length} citations`);
            citations = altCitations;
            break;
          }
        }
      }
    }

    console.log(`✅ Successfully extracted ${citations.length} citations`);
    
    // Show a few examples of what was extracted
    if (citations.length > 0) {
      console.log("📋 Sample citations extracted:");
      citations.slice(0, 3).forEach((cit, i) => {
        console.log(`   ${i + 1}. "${cit.title.substring(0, 60)}..." by ${cit.authors.slice(0, 2).join(', ')} (${cit.year || 'no year'})`);
      });
      if (citations.length > 3) {
        console.log(`   ... and ${citations.length - 3} more citations`);
      }
    }
    
    // Improved quality filtering (less aggressive, more citations preserved)
    console.log("🔍 Smart quality filtering...");
    const qualityCitations = citations.filter((citation, index) => {
      const originalTitle = citation.title;
      
      // Basic title validation - be more lenient
      if (!citation.title || citation.title.length < 5) {
        console.log(`❌ Filtered citation ${index + 1}: Title too short "${citation.title}"`);
        return false;
      }
      
      // Only filter out obviously malformed titles
      const titleLower = citation.title.toLowerCase();
      const obviouslyBad = [
        'the cookies', 'the script', '__tcfapi', 'cookies policy', 'privacy policy'
      ];
      
      if (obviouslyBad.some(bad => titleLower.includes(bad))) {
        console.log(`❌ Filtered citation ${index + 1}: Malformed title "${citation.title}"`);
        return false;
      }
      
      // More lenient author validation
      if (!citation.authors || citation.authors.length === 0) {
        // Don't filter out - just add placeholder authors
        citation.authors = ['Unknown Author'];
        console.log(`⚠️ Citation ${index + 1}: No authors found, using placeholder for "${citation.title.substring(0, 30)}..."`);
      } else {
        // Clean authors but be more permissive
        const validAuthors = citation.authors.filter(author => 
          author && typeof author === 'string' && author.length > 1 && 
          !author.toLowerCase().includes('__tcfapi') && 
          !author.toLowerCase().includes('cookies policy')
        );
        
        if (validAuthors.length === 0) {
          citation.authors = ['Unknown Author'];
          console.log(`⚠️ Citation ${index + 1}: Invalid authors cleaned, using placeholder for "${citation.title.substring(0, 30)}..."`);
        } else {
          citation.authors = validAuthors;
        }
      }
      
      console.log(`✅ Kept citation ${index + 1}: "${citation.title.substring(0, 40)}..." by ${citation.authors.slice(0, 2).join(', ')}`);
      return true;
    });
    
    console.log(`📊 Fast filtering: ${citations.length} → ${qualityCitations.length} citations`);
    
    // 🚀 PAGE-INDEXED: Try page-based context extraction first, fallback to regex strategies
    console.log("🎯 Starting context extraction (page-indexed → regex fallback)...");
    let enrichedCitations;
    try {
      const pdfBuffer = Buffer.from(response.data);
      const pages = await parsePdfToPages(pdfBuffer);
      if (pages.length > 0) {
        console.log(`📄 [PAGE CONTEXT] Parsed ${pages.length} pages, extracting page-based contexts...`);
        enrichedCitations = extractPageBasedContexts(pages, qualityCitations);
        const withCtx = enrichedCitations.filter(c => c.context).length;
        console.log(`📄 [PAGE CONTEXT] Got contexts for ${withCtx}/${enrichedCitations.length} citations`);
        // If page-based extraction got fewer than half, supplement with regex fallback
        if (withCtx < enrichedCitations.length * 0.5) {
          console.log(`🔄 [PAGE CONTEXT] Supplementing with regex-based extraction...`);
          const regexCitations = await extractCitationContexts(data.text, qualityCitations);
          enrichedCitations = enrichedCitations.map((cit, i) => {
            if (!cit.context && regexCitations[i]?.context) {
              return { ...cit, context: regexCitations[i].context, contextConfidence: regexCitations[i].contextConfidence };
            }
            return cit;
          });
        }
      } else {
        enrichedCitations = await extractCitationContexts(data.text, qualityCitations);
      }
    } catch (pageErr) {
      console.warn(`⚠️ [PAGE CONTEXT] Page-based extraction failed: ${pageErr.message}, using regex fallback`);
      enrichedCitations = await extractCitationContexts(data.text, qualityCitations);
    }
    
    // Final processing summary
    console.log("\n📊 CITATION EXTRACTION SUMMARY:");
    console.log(`   📄 PDF Text Length: ${data.text.length.toLocaleString()} characters`);
    console.log(`   📚 Reference Section: ${referenceSection.length.toLocaleString()} characters`);
    console.log(`   🔍 Raw Citations Extracted: ${citations.length}`);
    console.log(`   ✅ Citations After Quality Filter: ${qualityCitations.length}`);
    console.log(`   🔗 Citations With Context: ${enrichedCitations.filter(c => c.context).length}`);
    console.log(`   📈 Final Citation Count: ${enrichedCitations.length}`);
    
    if (enrichedCitations.length > 0) {
      console.log("   🎯 Final Citations Preview:");
      enrichedCitations.slice(0, 5).forEach((cit, i) => {
        const hasContext = cit.context ? "✅" : "❌";
        const confidence = cit.contextConfidence ? ` (conf: ${cit.contextConfidence.toFixed(2)})` : '';
        console.log(`      ${i + 1}. ${hasContext} "${cit.title.substring(0, 45)}..." (${cit.year || 'no year'})${confidence}`);
      });
      if (enrichedCitations.length > 5) {
        console.log(`      ... and ${enrichedCitations.length - 5} more citations`);
      }
    }
    console.log("   ═══════════════════════════════════════════════════════════");
    
    return enrichedCitations;

  } catch (error) {
    console.error("❌ Error extracting citations:", error);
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
          raw: cleanCitation, // Keep raw citation for debugging
          relationship: {
            type: 'unknown',
            description: 'Relationship analysis pending. This will be determined through semantic analysis.',
            confidence: 'pending',
            method: 'awaiting_ai_analysis'
          }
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
      raw: cleanCitation,
      relationship: {
        type: 'unknown',
        description: 'Relationship analysis pending. This will be determined through semantic analysis.',
        confidence: 'pending',
        method: 'awaiting_ai_analysis'
      }
    };

  } catch (error) {
    console.error("❌ Citation extraction error:", error);
    return {
      title: "Unknown Title",
      authors: [],
      year: null,
      raw: citation,
      relationship: {
        type: 'unknown',
        description: 'Relationship analysis pending. This will be determined through semantic analysis.',
        confidence: 'pending',
        method: 'awaiting_ai_analysis'
      }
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

/**
 * Extract context for citations using page-indexed data.
 * Searches through parsed pages to find where each citation appears,
 * then extracts surrounding text as context (500-800 chars).
 * Falls back gracefully if a citation isn't found in any page.
 */
function extractPageBasedContexts(pages, citations) {
  // Build a combined body text from non-reference pages for lookup
  const bodyPages = pages.filter(p => p.section_type !== 'references');

  return citations.map((citation) => {
    let bestContext = null;
    let bestConfidence = 0;

    // Try to find citation by author name in page content
    const firstAuthor = citation.authors?.[0]?.split(' ').pop();
    const year = citation.year?.toString();

    for (const page of bodyPages) {
      const content = page.content || '';
      if (content.length < 50) continue;

      let found = false;

      // Check for author-year mention
      if (firstAuthor && year) {
        const authorYearPattern = new RegExp(
          `${firstAuthor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^.]{0,50}${year}`,
          'gi'
        );
        const match = content.match(authorYearPattern);
        if (match) {
          found = true;
          const matchIdx = content.indexOf(match[0]);
          const start = Math.max(0, matchIdx - 300);
          const end = Math.min(content.length, matchIdx + match[0].length + 300);
          bestContext = content.substring(start, end).trim();
          bestConfidence = 0.85;
          break; // found a good match, stop searching
        }
      }

      // Check for numbered citation reference [N]
      if (!found && citation.footnoteNumber) {
        const numPattern = new RegExp(`\\[${citation.footnoteNumber}\\]`, 'g');
        const match = content.match(numPattern);
        if (match) {
          const matchIdx = content.indexOf(match[0]);
          const start = Math.max(0, matchIdx - 300);
          const end = Math.min(content.length, matchIdx + match[0].length + 300);
          bestContext = content.substring(start, end).trim();
          bestConfidence = 0.9;
          break;
        }
      }
    }

    return {
      ...citation,
      context: bestContext,
      contextConfidence: bestConfidence,
      contextsFound: bestContext ? 1 : 0
    };
  });
}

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



// Export the main functionality
export {
  extractCitationsFromPdf,
  processAndAddToCitationGraph,
  getCitationsWithCache
}; 