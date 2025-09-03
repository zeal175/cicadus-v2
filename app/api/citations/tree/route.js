import { NextResponse } from 'next/server'
import { normalizePaperId } from '@/lib/paper_search/paperMetadataCache'
import { GoogleGenerativeAI } from "@google/generative-ai"
import pdf from 'pdf-parse/lib/pdf-parse.js'
import { analyzeCitationRelationshipBatch } from '@/lib/paper_search/geminiRelationshipAnalyzer.js'
import { SequentialCitationProcessor } from '@/lib/sequentialProcessor.js'

// Cloud Run Integration - Check if we should use Cloud Run service
const USE_CLOUD_RUN = process.env.USE_CLOUD_RUN === 'true';
const CLOUD_RUN_URL = process.env.CITATION_TREE_SERVICE_URL || 'https://citation-tree-service-gow2jtdvnq-uc.a.run.app';

// Helper function to extract text from PDF (full implementation)
async function extractTextFromPDF(pdfBuffer) {
  console.log(`📃 Extracting text from PDF buffer (${pdfBuffer.byteLength} bytes)`);

  try {
    // Use pdf-parse to extract text from the PDF buffer
    const data = await pdf(pdfBuffer);
    const extractedText = data.text;

    console.log(`✅ Successfully extracted ${extractedText.length} characters of text from PDF`);

    // Basic text cleaning
    const cleanText = extractedText
      .replace(/\s+/g, ' ')  // Normalize whitespace
      .replace(/\n\s*\n/g, '\n')  // Remove extra blank lines
      .trim();

    console.log(`📄 Cleaned text: ${cleanText.length} characters`);
    return cleanText;

  } catch (error) {
    console.error(`❌ Error extracting text from PDF: ${error.message}`);
    // Fallback to empty string if extraction fails
    return '';
  }
}

// NEW: Extract metadata from PDF text
function extractMetadataFromPDFText(text, filename) {
  console.log(`🔍 Extracting metadata from PDF text...`);
  
  const metadata = {
    title: '',
    authors: [],
    abstract: '',
    year: null,
    keywords: [],
    doi: null,
    venue: ''
  };

  try {
    // Extract title - look for patterns in the first few lines
    const lines = text.split('\n').slice(0, 30); // First 30 lines
    console.log(`🔍 Analyzing first ${lines.length} lines for title...`);
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const cleanLine = line.trim();
      
      // Skip empty lines
      if (!cleanLine) continue;
      
      console.log(`📄 Line ${i + 1}: "${cleanLine}"`);
      
      // Look for title patterns - more flexible matching
      if (cleanLine.length > 15 && cleanLine.length < 300) {
        // Check if it looks like a title
        const nonTitleWords = ['abstract', 'introduction', 'method', 'result', 'conclusion', 'reference', 'figure', 'table', 'author', 'email', 'university', 'department'];
        const hasNonTitleWords = nonTitleWords.some(word => cleanLine.toLowerCase().includes(word));
        
        // Title should start with capital letter and not contain email patterns
        const isEmailPattern = /@/.test(cleanLine);
        const isAuthorPattern = /university|department|college|institute/i.test(cleanLine);
        const isAbstractPattern = /^abstract/i.test(cleanLine);
        const isNumberPattern = /^\d+\.\d+/.test(cleanLine); // Skip arXiv IDs like "2508.21803v1"
        
        if (!hasNonTitleWords && !isEmailPattern && !isAuthorPattern && !isAbstractPattern && !isNumberPattern && /^[A-Z]/.test(cleanLine)) {
          // Additional check: title should have multiple words
          const wordCount = cleanLine.split(/\s+/).length;
          if (wordCount >= 3) {
            metadata.title = cleanLine;
            console.log(`📝 Extracted title: ${metadata.title}`);
            break;
          }
        }
      }
    }

    // Fallback: If no title found, try a more aggressive approach
    if (!metadata.title) {
      console.log(`🔍 No title found with standard patterns, trying fallback approach...`);
      for (let i = 0; i < Math.min(lines.length, 10); i++) {
        const line = lines[i].trim();
        if (line.length > 20 && line.length < 200 && /^[A-Z]/.test(line)) {
          // Skip obvious non-titles
          if (!line.includes('@') && !line.includes('University') && !line.includes('Abstract') && !/^\d+\.\d+/.test(line)) {
            const wordCount = line.split(/\s+/).length;
            if (wordCount >= 4) { // More words for fallback
              metadata.title = line;
              console.log(`📝 Fallback title found: ${metadata.title}`);
              break;
            }
          }
        }
      }
    }

    // Extract authors - look for author patterns in the first part of the document
    console.log(`🔍 Looking for authors in first 50 lines...`);
    const authorLines = text.split('\n').slice(0, 50);
    
    // Look for author patterns - more comprehensive approach
    for (let i = 0; i < authorLines.length; i++) {
      const line = authorLines[i].trim();
      
      // Skip empty lines
      if (!line) continue;
      
      // Look for lines that might contain author names
      // Pattern 1: Full names with email addresses - improved pattern
      const emailPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+[A-Z]\.)*)\s*\([^)]*@[^)]*\)/g;
      const emailMatches = [...line.matchAll(emailPattern)];
      for (const match of emailMatches) {
        const authorName = match[1].trim();
        // Better validation - should have at least first and last name
        const nameParts = authorName.split(/\s+/);
        if (nameParts.length >= 2 && authorName.length > 5 && authorName.length < 50) {
          metadata.authors.push(authorName);
          console.log(`📝 Found author with email: ${authorName}`);
        }
      }
      
      // Pattern 2: Names followed by university/affiliation - improved pattern
      const affiliationPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+[A-Z]\.)*)\s*[,\s]*[A-Z][a-z]+\s+University/gi;
      const affiliationMatches = [...line.matchAll(affiliationPattern)];
      for (const match of affiliationMatches) {
        const authorName = match[1].trim();
        const nameParts = authorName.split(/\s+/);
        if (nameParts.length >= 2 && authorName.length > 5 && authorName.length < 50) {
          metadata.authors.push(authorName);
          console.log(`📝 Found author with affiliation: ${authorName}`);
        }
      }
      
      // Pattern 3: Simple name patterns (First Last format)
      const namePattern = /^([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s*$/;
      const nameMatch = line.match(namePattern);
      if (nameMatch && !line.includes('@') && !line.includes('University') && !line.includes('Abstract')) {
        const authorName = nameMatch[1].trim();
        if (authorName.length > 2 && authorName.length < 50) {
          metadata.authors.push(authorName);
          console.log(`📝 Found author name: ${authorName}`);
        }
      }
      
      // Pattern 4: Comma-separated names
      const commaPattern = /([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)(?:\s*,\s*([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*))*/g;
      const commaMatches = [...line.matchAll(commaPattern)];
      for (const match of commaMatches) {
        const authors = match[0].split(',').map(author => author.trim());
        for (const author of authors) {
          if (author.length > 2 && author.length < 50 && !author.includes('@') && !author.includes('University')) {
            metadata.authors.push(author);
            console.log(`📝 Found author in comma list: ${author}`);
          }
        }
      }
    }

    // Remove duplicates and clean up authors
    metadata.authors = [...new Set(metadata.authors)]
      .filter(author => {
        // Additional filtering
        const hasNumbers = /\d/.test(author);
        const isTooShort = author.length < 5; // Increased minimum length
        const isTooLong = author.length > 50;
        const hasSpecialChars = /[^\w\s\.]/.test(author); // Allow periods for initials
        const isCommonWord = ['edu', 'com', 'org', 'net', 'university', 'department', 'college'].includes(author.toLowerCase());
        const hasAtLeastTwoWords = author.split(/\s+/).length >= 2;
        
        return !hasNumbers && !isTooShort && !isTooLong && !hasSpecialChars && !isCommonWord && hasAtLeastTwoWords;
      })
      .slice(0, 10); // Limit to 10 authors

    console.log(`📝 Extracted ${metadata.authors.length} authors: ${metadata.authors.join(', ')}`);

    // Extract abstract - look for abstract section
    console.log(`🔍 Looking for abstract section...`);
    const abstractPatterns = [
      /(?:^|\n)\s*abstract\s*[:\-]?\s*\n([^]*?)(?:\n\s*(?:introduction|1\.|keywords|key\s*words|index\s*terms|i\.|1\s+introduction)|\n\s*[A-Z][^a-z]|\n\s*\d+\.)/i,
      /(?:^|\n)\s*abstract\s*[:\-]?\s*([^]*?)(?:\n\s*(?:introduction|1\.|keywords|key\s*words|index\s*terms|i\.|1\s+introduction)|\n\s*[A-Z][^a-z]|\n\s*\d+\.)/i,
      /abstract\s*[:\-]?\s*([^]*?)(?:\n\s*(?:introduction|1\.|keywords|key\s*words|index\s*terms|i\.|1\s+introduction)|\n\s*[A-Z][^a-z]|\n\s*\d+\.)/i
    ];

    for (const pattern of abstractPatterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        let abstract = match[1]
          .replace(/\s+/g, ' ')
          .trim();
        
        // Clean up the abstract
        abstract = abstract.replace(/^abstract\s*[:\-]?\s*/i, ''); // Remove "Abstract:" prefix
        abstract = abstract.replace(/\n\s*\n/g, ' '); // Replace multiple newlines with space
        
        if (abstract.length > 50) { // Only use if it's substantial
          metadata.abstract = abstract.substring(0, 1000); // Limit abstract length
          console.log(`📝 Extracted abstract (${metadata.abstract.length} chars): ${metadata.abstract.substring(0, 100)}...`);
          break;
        }
      }
    }

    // Fallback: If no abstract found, try a more aggressive approach
    if (!metadata.abstract) {
      console.log(`🔍 No abstract found with standard patterns, trying fallback approach...`);
      // Look for any substantial text block that might be an abstract
      const textBlocks = text.split(/\n\s*\n/);
      for (const block of textBlocks) {
        const cleanBlock = block.trim();
        if (cleanBlock.length > 100 && cleanBlock.length < 2000) {
          // Check if it looks like an abstract (contains common abstract words)
          const abstractWords = ['paper', 'study', 'research', 'method', 'result', 'conclusion', 'approach', 'system', 'model', 'algorithm'];
          const hasAbstractWords = abstractWords.some(word => cleanBlock.toLowerCase().includes(word));
          
          if (hasAbstractWords && !cleanBlock.includes('@') && !cleanBlock.includes('University')) {
            metadata.abstract = cleanBlock.substring(0, 1000);
            console.log(`📝 Fallback abstract found: ${metadata.abstract.substring(0, 100)}...`);
            break;
          }
        }
      }
    }

    // Extract year - look for publication year patterns
    const yearPatterns = [
      /(?:^|\n)\s*(\d{4})\s*(?:$|\n)/g,
      /(?:^|\n)\s*(\d{4})\s*[,\-]/g,
      /(?:^|\n)\s*(\d{4})\s*[a-zA-Z]/g
    ];

    for (const pattern of yearPatterns) {
      const matches = [...text.matchAll(pattern)];
      for (const match of matches) {
        const year = parseInt(match[1]);
        if (year >= 1900 && year <= new Date().getFullYear() + 1) {
          metadata.year = year;
          console.log(`📝 Extracted year: ${metadata.year}`);
          break;
        }
      }
      if (metadata.year) break;
    }

    // Extract DOI if present
    const doiMatch = text.match(/(?:doi|DOI):\s*([^\s\n]+)/i);
    if (doiMatch) {
      metadata.doi = doiMatch[1];
      console.log(`📝 Extracted DOI: ${metadata.doi}`);
    }

    // Extract venue/journal
    const venuePatterns = [
      /(?:^|\n)\s*([A-Z][^.!?]*?)\s*,\s*\d{4}/g,
      /(?:^|\n)\s*([A-Z][^.!?]*?)\s*\(\d{4}\)/g,
      /(?:^|\n)\s*([A-Z][^.!?]*?)\s*\d{4}/g
    ];

    for (const pattern of venuePatterns) {
      const matches = [...text.matchAll(pattern)];
      for (const match of matches) {
        const venue = match[1].trim();
        if (venue.length > 5 && venue.length < 100) {
          metadata.venue = venue;
          console.log(`📝 Extracted venue: ${metadata.venue}`);
          break;
        }
      }
      if (metadata.venue) break;
    }

    console.log(`✅ Metadata extraction complete:`, {
      title: metadata.title ? 'Found' : 'Not found',
      authors: metadata.authors.length,
      abstract: metadata.abstract ? 'Found' : 'Not found',
      year: metadata.year || 'Not found',
      doi: metadata.doi || 'Not found',
      venue: metadata.venue || 'Not found'
    });

  } catch (error) {
    console.error(`❌ Error extracting metadata: ${error.message}`);
  }

  return metadata;
}

// Helper function to find and extract reference section
// COMPLETELY NEW: Dynamic citation extraction with 3-phase approach
export function findRealReferenceSection(text) {
  console.log('🔍 PHASE 1: Dynamic reference section detection...');

  // Step 1: Find all citation numbers in the document to know the range
  const allCitationNumbers = extractAllCitationNumbers(text);
  const maxCitationNumber = Math.max(...allCitationNumbers, 0);
  console.log(`📊 Found citation numbers: [${Math.min(...allCitationNumbers) || 0}] to [${maxCitationNumber}] (Total: ${allCitationNumbers.length} unique)`);

  // Step 2: Look for sections with consecutive citation lists
  // IMPROVED: Prioritize patterns that are more likely to be at the beginning
  const referencePatterns = [
    { pattern: /(?:\n|^)\s*(?:REFERENCES?|Bibliography|BIBLIOGRAPHY)\s*(?:\n|$)/i, priority: 10 },
    { pattern: /(?:\n|^)\s*\d+\.?\s*(?:REFERENCES?|Bibliography)\s*(?:\n|$)/i, priority: 8 },
    { pattern: /(?:\n|^)\s*(?:REFERENCES?|Bibliography)\s*[:\.]\s*(?:\n|$)/i, priority: 6 },
    { pattern: /(?:\n|^)\s*\[1\]\s+[A-Z]/i, priority: 4 }, // First citation pattern
    // NEW: Look for patterns that indicate the start of a reference list
    { pattern: /(?:\n|^)\s*(?:References|Bibliography)\s*\[1\]/i, priority: 12 }, // References [1] pattern
    { pattern: /(?:\n|^)\s*1\.\s*\[1\]/i, priority: 11 }, // 1. [1] pattern
  ];

  let bestCandidate = null;
  let maxValidCitations = 0;

  // Test each pattern
  for (const { pattern, priority } of referencePatterns) {
    const match = text.search(pattern);
    if (match !== -1) {
      const sectionText = text.substring(match, match + 20000); // Check 20KB sample
      const validCitations = countValidCitationsInSection(sectionText);

      console.log(`📍 Pattern "${pattern.source.substring(0, 30)}..." at ${match}: ${validCitations} valid citations`);

      // IMPROVED: Prioritize patterns that are both high priority AND closer to the beginning
      // This helps ensure we find the actual reference section start, not a citation in the middle
      const positionScore = Math.max(0, 1000 - Math.floor(match / 100)); // Closer positions get higher scores
      const totalScore = validCitations * priority + positionScore;
      
      if (totalScore > maxValidCitations) {
        maxValidCitations = totalScore;
        bestCandidate = { position: match, citations: validCitations, score: totalScore };
      }
    }
  }

  if (bestCandidate && maxValidCitations >= 3) {
    const referenceSection = text.substring(bestCandidate.position);
    
    // IMPROVED: Validate that this section actually starts with citation [1] or similar
    const startsWithFirstCitation = /^\s*\[1\]|^\s*1\.\s*\[1\]|^\s*1\.\s*[A-Z]/.test(referenceSection.trim());
    
    if (startsWithFirstCitation) {
      console.log(`✅ Selected reference section at position ${bestCandidate.position} (${bestCandidate.citations} citations) - starts with first citation`);
    } else {
      console.log(`⚠️ Selected reference section at position ${bestCandidate.position} (${bestCandidate.citations} citations) - may not start with first citation`);
      console.log(`📄 Section preview: "${referenceSection.substring(0, 200)}..."`);
    }
    
    return { section: referenceSection, startPos: bestCandidate.position, expectedCitations: maxCitationNumber };
  }

  console.log('⚠️ No clear reference section found, using fallback detection');
  
  // IMPROVED: Try to find the actual beginning by looking for citation [1]
  const firstCitationMatch = text.search(/\[\s*1\s*\]/);
  if (firstCitationMatch !== -1) {
    console.log(`🔍 Found citation [1] at position ${firstCitationMatch}, using as reference section start`);
    const referenceSection = text.substring(firstCitationMatch);
    return { section: referenceSection, startPos: firstCitationMatch, expectedCitations: maxCitationNumber };
  }
  
  return findCitationDenseArea(text, maxCitationNumber);
}

// Helper: Count valid citations in a section (not math formulas)
function countValidCitationsInSection(text) {
  const lines = text.split('\n').slice(0, 100); // Check first 100 lines
  let validCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length < 20) continue;

    // Check if line contains citation number AND looks like real citation
    const hasCitationNumber = /\[\d+\]/.test(trimmed);
    const hasAuthorPattern = /[A-Z][a-z]+(?:\s+[A-Z][a-z]*\.?)*/i.test(trimmed);
    const hasYear = /\b(19|20)\d{2}\b/.test(trimmed);
    const notMathFormula = !/^[^a-zA-Z]*[\d\s\+\-\*\/\(\)\[\]∞∈∆∇∑∏∫≤≥≈≠⊗⊕⟨⟩α β γ δ ε θ λ μ π σ φ ψ ω]+[^a-zA-Z]*$/.test(trimmed);

    if (hasCitationNumber && (hasAuthorPattern || hasYear) && notMathFormula) {
      validCount++;
    }
  }

  return validCount;
}

// Helper: Extract all citation numbers from document 
function extractAllCitationNumbers(text) {
  const matches = text.match(/\[(\d+)\]/g) || [];
  const numbers = matches.map(match => parseInt(match.replace(/[\[\]]/g, '')));
  return [...new Set(numbers)].sort((a, b) => a - b);
}

// Fallback: Find citation-dense areas with improved detection
function findCitationDenseArea(text, expectedMax) {
  console.log('🔍 Analyzing citation density across document...');

  // IMPROVED: Start from the beginning and scan the entire document
  // This ensures we don't miss the actual reference section at the start
  const chunkSize = 5000;
  let bestPosition = -1;
  let maxDensity = 0;

  // Scan from beginning to end, not just from 30% onwards
  for (let i = 0; i < text.length - chunkSize; i += chunkSize / 2) {
    const chunk = text.substring(i, i + chunkSize);
    const citationCount = (chunk.match(/\[\d+\]/g) || []).length;
    const density = citationCount / (chunkSize / 1000);

    if (density > maxDensity) {
      maxDensity = density;
      bestPosition = i;
    }
  }

  if (bestPosition !== -1 && maxDensity > 2) {
    console.log(`📚 Found citation-dense area at ${bestPosition} (density: ${maxDensity.toFixed(2)})`);
    
    // IMPROVED: Check if this position is actually near the beginning (first 20% of document)
    // If so, it's likely the real reference section
    const isNearBeginning = bestPosition < text.length * 0.2;
    if (isNearBeginning) {
      console.log(`✅ Citation-dense area is near document beginning (${bestPosition} < ${Math.floor(text.length * 0.2)}), likely the real reference section`);
    } else {
      console.log(`⚠️ Citation-dense area found in middle of document (${bestPosition} > ${Math.floor(text.length * 0.2)}), may not be the reference section`);
    }
    
    return {
      section: text.substring(bestPosition),
      startPos: bestPosition,
      expectedCitations: expectedMax
    };
  }

  console.log('❌ No suitable reference section found');
  return null;
}

// Helper function to count potential citations in text
function countPotentialCitations(text) {
  const citationPatterns = [
    /\[\d+\]/g,                    // [1], [2], [123]
    /\[\d+,\s*\d+\]/g,            // [1, 2], [3, 4]
    /\[\d+-\d+\]/g,               // [1-3], [5-8]
    /\(\w+\s+\d{4}\)/g,           // (Smith 2020)
    /\(\w+\s+et\s+al\.\s+\d{4}\)/g, // (Smith et al. 2020)
  ];

  let totalCount = 0;
  citationPatterns.forEach(pattern => {
    const matches = text.match(pattern);
    if (matches) {
      totalCount += matches.length;
    }
  });

  console.log(`🔢 Found approximately ${totalCount} citation markers in text`);
  return totalCount;
}

// OLD FUNCTION - REPLACED BY NEW 3-PHASE APPROACH
function splitTextIntoChunks_OLD(text, maxChunkSize = 2500) { // Reduced further to prevent JSON parsing issues
  console.log(`✂️ Splitting text of ${text.length} characters into chunks of max ${maxChunkSize} chars`);

  const chunks = [];

  // First, find the reference section
  const referenceSection = findReferenceSection(text);

  if (referenceSection && referenceSection.length > 0) {
    console.log('📚 Prioritizing reference section for citation extraction');

    // More aggressive chunking for large reference sections
    if (referenceSection.length > maxChunkSize) {
      console.log(`📖 Large reference section (${referenceSection.length} chars), creating multiple chunks`);

      // Split by individual citation entries first
      const citationEntries = referenceSection.split(/\n\s*(?=\[\d+\]|\d+\.|\(\d+\))/);
      let currentRefChunk = '';

      for (const entry of citationEntries) {
        if (currentRefChunk.length + entry.length > maxChunkSize && currentRefChunk.length > 0) {
          chunks.push(currentRefChunk.trim());
          currentRefChunk = entry;
        } else {
          currentRefChunk += (currentRefChunk ? '\n' : '') + entry;
        }
      }

      if (currentRefChunk.trim()) {
        chunks.push(currentRefChunk.trim());
      }
    } else {
      // Regular paragraph-based chunking for smaller sections
      const refParagraphs = referenceSection.split(/\n\s*\n/);
      let currentRefChunk = '';

      for (const paragraph of refParagraphs) {
        if (currentRefChunk.length + paragraph.length > maxChunkSize && currentRefChunk.length > 0) {
          chunks.push(currentRefChunk.trim());
          currentRefChunk = paragraph;
        } else {
          currentRefChunk += (currentRefChunk ? '\n\n' : '') + paragraph;
        }
      }

      if (currentRefChunk.trim()) {
        chunks.push(currentRefChunk.trim());
      }
    }

    console.log(`📖 Created ${chunks.length} chunks from reference section`);

    // Add some context from the main text if we have space for more chunks
    const mainText = text.slice(0, text.indexOf(referenceSection));
    if (chunks.length < 5 && mainText.length > 0) {
      console.log('📄 Adding context from main paper text');
      // Take the conclusion/discussion section which often has contextual citations
      const contextStart = Math.max(0, mainText.length - maxChunkSize * 2);
      const contextText = mainText.slice(contextStart);

      const contextParagraphs = contextText.split(/\n\s*\n/);
      let currentContextChunk = '';

      for (const paragraph of contextParagraphs) {
        if (currentContextChunk.length + paragraph.length > maxChunkSize && currentContextChunk.length > 0) {
          chunks.unshift(currentContextChunk.trim()); // Add at beginning
          currentContextChunk = paragraph;
        } else {
          currentContextChunk += (currentContextChunk ? '\n\n' : '') + paragraph;
        }
      }

      if (currentContextChunk.trim()) {
        chunks.unshift(currentContextChunk.trim());
      }
    }
  } else {
    // Fallback: split entire text normally
    console.log('📄 No reference section found, processing entire text');
    const paragraphs = text.split(/\n\s*\n/);
    let currentChunk = '';

    for (const paragraph of paragraphs) {
      if (currentChunk.length + paragraph.length > maxChunkSize && currentChunk.length > 0) {
        chunks.push(currentChunk.trim());
        currentChunk = paragraph;
      } else {
        currentChunk += (currentChunk ? '\n\n' : '') + paragraph;
      }
    }

    if (currentChunk.trim()) {
      chunks.push(currentChunk.trim());
    }
  }

  console.log(`📦 Created ${chunks.length} total chunks for processing`);
  return chunks;
}

// Helper function to parse citation text flexibly
function parseFlexibleCitation(citationNumber, fullText) {
  const text = fullText.trim();

  // Extract various parts using flexible patterns
  let author = 'Unknown Author';
  let title = 'Unknown Title';
  let year = null;
  let venue = '';
  let url = '';
  let accessed = '';

  try {
    // Extract URL first (most reliable)
    const urlMatch = text.match(/(https?:\/\/[^\s]+)/);
    if (urlMatch) {
      url = urlMatch[1];
    }

    // Extract year (look for 4-digit year)
    const yearMatch = text.match(/\b(19|20)\d{2}\b/);
    if (yearMatch) {
      year = parseInt(yearMatch[0]);
    }

    // Extract accessed date
    const accessedMatch = text.match(/Accessed:\s*([^.]+)/i);
    if (accessedMatch) {
      accessed = accessedMatch[1].trim();
    }

    // Extract title (try multiple strategies)
    // Strategy 1: Quoted title
    const quotedTitleMatch = text.match(/["'""]([^"'"]+)["'"]/);
    if (quotedTitleMatch) {
      title = quotedTitleMatch[1].trim();
    } else {
      // Strategy 2: After first comma, before venue indicators
      const commaMatch = text.match(/^[^,]+,\s*([^,]+?)(?:,|\.|$)/);
      if (commaMatch && commaMatch[1].length > 5) {
        title = commaMatch[1].trim();
      } else {
        // Strategy 3: After author name pattern, before year
        if (year) {
          const beforeYear = text.substring(0, text.indexOf(year.toString()));
          const titleMatch = beforeYear.match(/[^,]+,\s*(.+)$/);
          if (titleMatch) {
            title = titleMatch[1].trim();
          }
        }
      }
    }

    // Extract author (beginning of citation, before first comma)
    const authorMatch = text.match(/^([^,]+)/);
    if (authorMatch && authorMatch[1].length > 1) {
      author = authorMatch[1].trim();
    }

    // Extract venue/source (everything else that's not title, author, year, url)
    let remainingText = text
      .replace(new RegExp(escapeRegex(title), 'gi'), '')
      .replace(new RegExp(escapeRegex(author), 'gi'), '')
      .replace(/\b(19|20)\d{2}\b/, '')
      .replace(/(https?:\/\/[^\s]+)/, '')
      .replace(/Accessed:\s*[^.]+/gi, '')
      .replace(/\[Online\]/gi, '')
      .replace(/Available:/gi, '')
      .replace(/["""'']/g, '')
      .replace(/[.,;]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (remainingText.length > 3) {
      venue = remainingText.substring(0, 100); // Limit venue length
    }

    // Clean up extracted values
    title = title.replace(/["""'']/g, '').trim();
    author = author.replace(/["""'']/g, '').trim();

    // Only return if we have meaningful content
    if (title.length > 3 && author.length > 1) {
      return {
        id: `citation-${citationNumber}`,
        title: title.substring(0, 200),
        authors: [author],
        year: year,
        citationMarker: `[${citationNumber}]`,
        venue: venue || null,
        url: url || null,
        accessed: accessed || null,
        raw: text,
        extractedBy: 'flexible-regex'
      };
    }
  } catch (error) {
    console.warn(`⚠️ Error parsing citation [${citationNumber}]:`, error.message);
  }

  return null;
}

// Helper function to escape regex special characters  
function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Helper function to extract key words from text
function extractKeyWords(text) {
  if (!text || text.length < 10) return [];

  // Extract words longer than 4 characters, excluding common stop words
  const stopWords = new Set([
    'this', 'that', 'with', 'have', 'will', 'from', 'they', 'know', 'want', 'been', 'good', 'much', 'some', 'time', 'very', 'when', 'come', 'just', 'into', 'than', 'more', 'other', 'about', 'many', 'then', 'them', 'these', 'people', 'would', 'write', 'like', 'so', 'her', 'said', 'each', 'which', 'she', 'do', 'how', 'their', 'if', 'up', 'out', 'many', 'then', 'them', 'these', 'people', 'would', 'write', 'like', 'so', 'her', 'said', 'each', 'which', 'she', 'do', 'how', 'their', 'if', 'up', 'out'
  ]);

  const words = text.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 4 && !stopWords.has(word))
    .slice(0, 5); // Return top 5 key words

  return words;
}

// PHASE 2: Complete citation extraction from reference section
function extractAllCitationsFromReference(referenceData) {
  if (!referenceData || !referenceData.section) {
    console.log("❌ No reference section data provided");
    return [];
  }

  console.log(`🔍 PHASE 2: Comprehensive citation extraction`);
  console.log(`📄 Reference section: ${referenceData.section.length} chars, expecting ~${referenceData.expectedCitations} citations`);
  console.log(`📄 Section starts at position: ${referenceData.startPos} in document`);
  console.log(`📄 Section preview: "${referenceData.section.substring(0, 300)}..."`);
  
  // IMPROVED: Validate that we're actually at the beginning of the reference section
  const startsWithFirstCitation = /^\s*\[1\]|^\s*1\.\s*\[1\]|^\s*1\.\s*[A-Z]/.test(referenceData.section.trim());
  if (!startsWithFirstCitation) {
    console.log(`⚠️ WARNING: Section may not start with first citation. First 100 chars: "${referenceData.section.substring(0, 100)}"`);
  } else {
    console.log(`✅ Section starts with first citation as expected`);
  }

  const startTime = Date.now();
  const allCitations = [];

  // Extract citations sequentially by number to ensure we get them all
  for (let i = 1; i <= referenceData.expectedCitations; i++) {
    const citation = extractSingleCitationByNumber(referenceData.section, i);
    if (citation) {
      allCitations.push(citation);
      console.log(`📝 [${i}] "${citation.title.substring(0, 50)}..." by ${citation.authors[0] || 'Unknown'}`);
    } else {
      console.log(`❌ [${i}] Not found or invalid`);
    }
  }

  console.log(`📊 EXTRACTION COMPLETE: Found ${allCitations.length}/${referenceData.expectedCitations} citations (${Date.now() - startTime}ms)`);
  return allCitations;
}

// Extract a specific citation by its number
function extractSingleCitationByNumber(referenceText, citationNumber) {
  // Look for citation [N] followed by content until next citation or end
  const pattern = new RegExp(`\\[${citationNumber}\\]\\s*([\\s\\S]*?)(?=\\s*\\[\\d+\\]|$)`, 'i');
  const match = referenceText.match(pattern);

  if (!match || !match[1]) {
    return null;
  }

  const citationText = match[1].trim();

  // Validate this looks like a real citation (not math formula)
  // Validate this looks like a real citation (not math formula)
  if (citationText.length < 15) {
    return null;
  }

  if (/^[\s\d\+\-\*\/\(\)\[\]∞∈∆∇∑∏∫≤≥≈≠⊗⊕⟨⟩αβγδεθλμπσφψω]+$/.test(citationText.replace(/\s/g, ''))) {
    return null;
  }
  
  // Additional check: must contain at least some alphabetic characters
  if (!/[a-zA-Z]/.test(citationText)) {
    return null;
  }

  // ENHANCED: Add more context information to the citation
  const enhancedCitation = parseAdvancedCitation(citationNumber, citationText);

  if (enhancedCitation) {
    // Add additional context hints that might help with context extraction
    enhancedCitation.contextHints = {
      hasAuthor: !!(enhancedCitation.authors && enhancedCitation.authors.length > 0),
      hasTitle: !!(enhancedCitation.title && enhancedCitation.title !== 'Unknown Title'),
      hasYear: !!enhancedCitation.year,
      hasVenue: !!enhancedCitation.venue,
      hasUrl: !!enhancedCitation.url,
      hasDoi: !!enhancedCitation.doi,
      textLength: citationText.length,
      keyWords: extractKeyWords(citationText)
    };
  }

  return enhancedCitation;
}

// Advanced citation parser with better intelligence
function parseAdvancedCitation(citationNumber, text) {
  const citation = {
    id: `citation-${citationNumber}`,
    citationMarker: `[${citationNumber}]`,
    title: 'Unknown Title',
    authors: [],
    year: null,
    venue: null,
    url: null,
    doi: null,
    raw: text
  };

  try {
    // Extract URL/DOI (highest confidence)
    const urlMatch = text.match(/(https?:\/\/[^\s,]+)/);
    if (urlMatch) citation.url = urlMatch[1];

    const doiMatch = text.match(/(?:doi:?\s*|DOI:?\s*)([^\s,]+)/i);
    if (doiMatch) citation.doi = doiMatch[1];

    // Extract year (4-digit)
    const yearMatch = text.match(/\b(19|20)\d{2}\b/);
    if (yearMatch) citation.year = parseInt(yearMatch[0]);

    // Extract authors (multiple strategies)
    const authors = extractAuthorsAdvanced(text);
    if (authors.length > 0) citation.authors = authors;

    // Extract title (multiple strategies)
    const title = extractTitleAdvanced(text, authors, citation.year);
    if (title && title.length > 3) citation.title = title;

    // Extract venue/publication
    const venue = extractVenueAdvanced(text, title, authors);
    if (venue) citation.venue = venue;

    return citation;

  } catch (error) {
    console.warn(`⚠️ Error parsing citation [${citationNumber}]: ${error.message}`);
    return citation; // Return what we have
  }
}

// Advanced author extraction
function extractAuthorsAdvanced(text) {
  const authors = [];

  // Pattern 1: "Last, First" format
  const lastFirstPattern = /([A-Z][a-z]+(?:-[A-Z][a-z]+)?),\s*([A-Z][a-z]*\.?)/g;
  let match;
  while ((match = lastFirstPattern.exec(text)) !== null) {
    authors.push(`${match[1]}, ${match[2]}`);
  }

  // Pattern 2: "First Last" format at beginning
  if (authors.length === 0) {
    const firstLastPattern = /^([A-Z][a-z]+(?:\s+[A-Z]\.?)*\s+[A-Z][a-z]+)/;
    const firstMatch = text.match(firstLastPattern);
    if (firstMatch) authors.push(firstMatch[1]);
  }

  // Pattern 3: "Author et al." format
  if (authors.length === 0) {
    const etAlPattern = /([A-Z][a-z]+(?:\s+[A-Z]\.?)*)\s+et\s+al\.?/i;
    const etAlMatch = text.match(etAlPattern);
    if (etAlMatch) authors.push(etAlMatch[1] + ' et al.');
  }

  return authors.slice(0, 5); // Max 5 authors
}

// Advanced title extraction  
function extractTitleAdvanced(text, authors, year) {
  // Strategy 1: Title in quotes
  const quotedMatch = text.match(/["'""]([^"'"]+)["'"]/);
  if (quotedMatch && quotedMatch[1].length > 5) {
    return quotedMatch[1].trim();
  }

  // Strategy 2: After authors, before year/venue
  if (authors.length > 0) {
    const authorText = authors[0].split(',')[0]; // Get last name
    const afterAuthorPattern = new RegExp(`${escapeRegex(authorText)}[^.]*?\\.\\s*([^.]+?)\\s*(?:${year}|\\.|,|$)`, 'i');
    const afterAuthorMatch = text.match(afterAuthorPattern);
    if (afterAuthorMatch && afterAuthorMatch[1].length > 5) {
      return afterAuthorMatch[1].trim();
    }
  }

  // Strategy 3: Between punctuation marks
  const segments = text.split(/[.;]/).filter(seg => seg.trim().length > 10 && seg.trim().length < 200);
  if (segments.length > 0) {
    return segments[0].trim();
  }

  return 'Unknown Title';
}

// Advanced venue extraction
function extractVenueAdvanced(text, title, authors) {
  // Remove title and authors from text to find venue
  let cleanText = text;
  if (title !== 'Unknown Title') {
    cleanText = cleanText.replace(new RegExp(escapeRegex(title), 'gi'), '');
  }
  authors.forEach(author => {
    cleanText = cleanText.replace(new RegExp(escapeRegex(author), 'gi'), '');
  });

  // Look for venue indicators
  const venuePatterns = [
    /(?:In\s+|Proceedings\s+of\s+|Journal\s+of\s+|Conference\s+on\s+)([^,.]+)/i,
    /([A-Z][^,.]{5,50})(?:\s*,\s*\d{4}|\s*\.|$)/
  ];

  for (const pattern of venuePatterns) {
    const match = cleanText.match(pattern);
    if (match && match[1] && match[1].length > 3) {
      return match[1].trim();
    }
  }

  return null;
}

// PHASE 3: Extract citation contexts from paper body - ENHANCED for full sentences
async function extractCitationContextsFromPaper(citations, paperBody) {
  console.log(`🔍 PHASE 3: Extracting contexts for ${citations.length} citations from paper body (${paperBody.length} chars)`);

  const citationsWithContext = [];

  for (const citation of citations) {
    const citationNumber = citation.citationMarker.replace(/[\[\]]/g, '');

    // ENHANCED: First try to find the exact citation marker with full sentence context
    const exactContext = findExactCitationMarkerContext(paperBody, citationNumber);
    
    if (exactContext) {
      citationsWithContext.push({
        ...citation,
        context: exactContext,
        contextConfidence: 0.95, // High confidence for exact matches
        contextLocations: 1,
        contextType: 'exact_marker'
      });
      
      console.log(`🎯 [${citationNumber}] Found exact citation marker context: "${exactContext.substring(0, 100)}..."`);
      continue; // Skip to next citation
    }

    // Find all occurrences of this citation in the paper body
    const contexts = findCitationContextsInText(paperBody, citationNumber);

    if (contexts.length > 0) {
      // Use the longest/best context
      const bestContext = contexts.reduce((best, current) =>
        current.context.length > best.context.length ? current : best
      );

      citationsWithContext.push({
        ...citation,
        context: bestContext.context,
        contextConfidence: bestContext.confidence,
        contextLocations: contexts.length,
        contextType: 'pattern_match'
      });

      console.log(`📝 [${citationNumber}] Found ${contexts.length} context(s): "${bestContext.context.substring(0, 100)}..."`);
    } else {
      // ENHANCED: Try alternative context extraction methods
      const alternativeContext = findAlternativeContext(paperBody, citation, citationNumber);

      citationsWithContext.push({
        ...citation,
        context: alternativeContext || null,
        contextConfidence: alternativeContext ? 0.3 : 0,
        contextLocations: alternativeContext ? 1 : 0,
        contextType: alternativeContext ? 'alternative' : 'none'
      });

      if (alternativeContext) {
        console.log(`📝 [${citationNumber}] Found alternative context: "${alternativeContext.substring(0, 100)}..."`);
      } else {
        console.log(`❌ [${citationNumber}] No context found in paper body`);
      }
    }
  }

  const foundContexts = citationsWithContext.filter(c => c.context).length;
  const exactMatches = citationsWithContext.filter(c => c.contextType === 'exact_marker').length;
  console.log(`📊 PHASE 3 COMPLETE: Found contexts for ${foundContexts}/${citations.length} citations (${exactMatches} exact marker matches)`);

  return citationsWithContext;
}

// Find citation contexts in text - ENHANCED to extract FULL SENTENCES
function findCitationContextsInText(text, citationNumber) {
  const contexts = [];
  
  // ENHANCED: Extract the FULL SENTENCE containing the citation marker
  const fullSentencePattern = new RegExp(`([^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi');
  
  // Also handle multiple citations in brackets like [1, 2, 3]
  const multiCitationPattern = new RegExp(`([^.]*\\[[^\\]]*${citationNumber}[^\\]]*\\][^.]*\\.)`, 'gi');
  
  // Handle author-year citations like (Smith 2020)
  const authorYearPattern = new RegExp(`([^.]*\\([^)]*\\d{4}[^)]*\\)[^.]*\\.)`, 'gi');
  
  const patterns = [
    { pattern: fullSentencePattern, type: 'full_sentence', priority: 1.0 },
    { pattern: multiCitationPattern, type: 'multi_citation', priority: 0.9 },
    { pattern: authorYearPattern, type: 'author_year', priority: 0.8 }
  ];

  for (const { pattern, type, priority } of patterns) {
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const fullSentence = match[1].trim();
      
      // Validate that this is a meaningful sentence
      if (isValidSentence(fullSentence)) {
        // Clean up the sentence
        const cleanedSentence = cleanSentence(fullSentence);
        
        contexts.push({
          context: cleanedSentence,
          confidence: calculateContextConfidence(cleanedSentence, citationNumber) * priority,
          position: match.index,
          type: type,
          sentenceLength: cleanedSentence.length
        });
      }
    }
  }

  // Remove duplicates and sort by confidence
  const uniqueContexts = contexts
    .filter((context, index, arr) =>
      arr.findIndex(c => c.context === context.context) === index
    )
    .sort((a, b) => b.confidence - a.confidence);

  console.log(`📝 [${citationNumber}] Found ${uniqueContexts.length} full sentence contexts`);
  
  return uniqueContexts.slice(0, 3); // Return top 3 contexts
}

// Helper: Validate if a sentence is meaningful
function isValidSentence(sentence) {
  // Must have reasonable length
  if (sentence.length < 20 || sentence.length > 1000) return false;
  
  // Must contain alphabetic characters
  if (!/[a-zA-Z]/.test(sentence)) return false;
  
  // Must not be just mathematical symbols
  if (/^[\s\d\+\-\*\/\(\)\[\]∞∈∆∇∑∏∫≤≥≈≠⊗⊕⟨⟩αβγδεθλμπσφψω]+$/.test(sentence.replace(/\s/g, ''))) return false;
  
  // Must end with proper sentence ending
  if (!/[.!?]$/.test(sentence.trim())) return false;
  
  return true;
}

// Helper: Clean up sentence for better readability
function cleanSentence(sentence) {
  return sentence
    .replace(/\s+/g, ' ')           // Normalize whitespace
    .replace(/\n+/g, ' ')           // Replace newlines with spaces
    .replace(/\t+/g, ' ')           // Replace tabs with spaces
    .replace(/\s+([.,!?])/g, '$1') // Remove spaces before punctuation
    .trim();
}

// NEW: Find exact citation marker context with full sentence
function findExactCitationMarkerContext(paperBody, citationNumber) {
  // Look for the exact citation marker [N] with full sentence context
  const patterns = [
    // Pattern 1: Full sentence containing [N]
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
    // Pattern 2: Full sentence containing [N, M, ...] 
    new RegExp(`([^.]*\\[[^\\]]*${citationNumber}[^\\]]*\\][^.]*\\.)`, 'gi'),
    // Pattern 3: Full sentence containing (Author Year) format
    new RegExp(`([^.]*\\([^)]*\\d{4}[^)]*\\)[^.]*\\.)`, 'gi'),
    // Pattern 4: Handle cases where citation might be at sentence boundary
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*[.!?])`, 'gi'),
    // Pattern 5: Handle cases where citation might be followed by another sentence
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*\\.\\s*[^.]*)`, 'gi')
  ];

  for (const pattern of patterns) {
    const match = paperBody.match(pattern);
    if (match && match[1]) {
      const fullSentence = match[1].trim();
      if (isValidSentence(fullSentence)) {
        console.log(`🎯 [${citationNumber}] Found exact citation marker in sentence: "${fullSentence.substring(0, 100)}..."`);
        return cleanSentence(fullSentence);
      }
    }
  }

  return null;
}

// ENHANCED: Alternative context extraction using multiple strategies
function findAlternativeContext(paperBody, citation, citationNumber) {
  console.log(`🔍 [${citationNumber}] Trying alternative context extraction methods...`);

  // Use context hints if available for more targeted search
  if (citation.contextHints) {
    console.log(`📊 [${citationNumber}] Context hints:`, citation.contextHints);
  }

  // Strategy 1: Look for author names in the paper body
  if (citation.authors && citation.authors.length > 0) {
    const authorContext = findContextByAuthor(paperBody, citation.authors[0], citationNumber);
    if (authorContext) {
      console.log(`📝 [${citationNumber}] Found context by author: "${authorContext.substring(0, 100)}..."`);
      return authorContext;
    }
  }

  // Strategy 2: Look for title keywords in the paper body
  if (citation.title && citation.title !== 'Unknown Title') {
    const titleContext = findContextByTitle(paperBody, citation.title, citationNumber);
    if (titleContext) {
      console.log(`📝 [${citationNumber}] Found context by title: "${titleContext.substring(0, 100)}..."`);
      return titleContext;
    }
  }

  // Strategy 3: Look for year references
  if (citation.year) {
    const yearContext = findContextByYear(paperBody, citation.year, citationNumber);
    if (yearContext) {
      console.log(`📝 [${citationNumber}] Found context by year: "${yearContext.substring(0, 100)}..."`);
      return yearContext;
    }
  }

  // Strategy 4: Look for venue/journal references
  if (citation.venue) {
    const venueContext = findContextByVenue(paperBody, citation.venue, citationNumber);
    if (venueContext) {
      console.log(`📝 [${citationNumber}] Found context by venue: "${venueContext.substring(0, 100)}..."`);
      return venueContext;
    }
  }

  // Strategy 5: Use extracted keywords from citation text
  if (citation.contextHints && citation.contextHints.keyWords && citation.contextHints.keyWords.length > 0) {
    const keywordContext = findContextByKeywords(paperBody, citation.contextHints.keyWords, citationNumber);
    if (keywordContext) {
      console.log(`📝 [${citationNumber}] Found context by keywords: "${keywordContext.substring(0, 100)}..."`);
      return keywordContext;
    }
  }

  // Strategy 6: Look for broader patterns in the paper
  const broaderContext = findBroaderContext(paperBody, citation, citationNumber);
  if (broaderContext) {
    console.log(`📝 [${citationNumber}] Found broader context: "${broaderContext.substring(0, 100)}..."`);
    return broaderContext;
  }

  console.log(`❌ [${citationNumber}] No alternative context found`);
  return null;
}

// Helper: Find context by author name - ENHANCED to extract full sentences
function findContextByAuthor(paperBody, authorName, citationNumber) {
  if (!authorName || authorName === 'Unknown Author') return null;

  // Extract last name from author
  const lastName = authorName.split(',')[0].split(' ').pop();
  if (!lastName || lastName.length < 2) return null;

  // ENHANCED: Look for author mentions with FULL SENTENCE context
  const patterns = [
    // Full sentence containing author name and citation
    new RegExp(`([^.]*${escapeRegex(lastName)}[^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
    // Full sentence containing citation and author name
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*${escapeRegex(lastName)}[^.]*\\.)`, 'gi'),
    // Full sentence containing just author name (fallback)
    new RegExp(`([^.]*${escapeRegex(lastName)}[^.]*\\.)`, 'gi')
  ];

  for (const pattern of patterns) {
    const match = paperBody.match(pattern);
    if (match && match[1]) {
      const fullSentence = match[1].trim();
      if (isValidSentence(fullSentence)) {
        return cleanSentence(fullSentence);
      }
    }
  }

  return null;
}

// Helper: Find context by title keywords - ENHANCED to extract full sentences
function findContextByTitle(paperBody, title, citationNumber) {
  if (!title || title === 'Unknown Title') return null;

  // Extract key words from title (words longer than 4 characters)
  const keyWords = title.split(/\s+/)
    .filter(word => word.length > 4)
    .slice(0, 3); // Use top 3 key words

  if (keyWords.length === 0) return null;

  // ENHANCED: Look for title keywords with FULL SENTENCE context
  for (const keyWord of keyWords) {
    const patterns = [
      // Full sentence containing title keyword and citation
      new RegExp(`([^.]*${escapeRegex(keyWord)}[^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
      // Full sentence containing citation and title keyword
      new RegExp(`([^.]*\\[${citationNumber}\\][^.]*${escapeRegex(keyWord)}[^.]*\\.)`, 'gi'),
      // Full sentence containing just title keyword (fallback)
      new RegExp(`([^.]*${escapeRegex(keyWord)}[^.]*\\.)`, 'gi')
    ];

    for (const pattern of patterns) {
      const match = paperBody.match(pattern);
      if (match && match[1]) {
        const fullSentence = match[1].trim();
        if (isValidSentence(fullSentence)) {
          return cleanSentence(fullSentence);
        }
      }
    }
  }

  return null;
}

// Helper: Find context by year - ENHANCED to extract full sentences
function findContextByYear(paperBody, year, citationNumber) {
  if (!year) return null;

  const yearStr = year.toString();
  const patterns = [
    // Full sentence containing year and citation
    new RegExp(`([^.]*${yearStr}[^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
    // Full sentence containing citation and year
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*${yearStr}[^.]*\\.)`, 'gi'),
    // Full sentence containing year in parentheses
    new RegExp(`([^.]*\\([^)]*${yearStr}[^)]*\\)[^.]*\\.)`, 'gi'),
    // Full sentence containing just year (fallback)
    new RegExp(`([^.]*${yearStr}[^.]*\\.)`, 'gi')
  ];

  for (const pattern of patterns) {
    const match = paperBody.match(pattern);
    if (match && match[1]) {
      const fullSentence = match[1].trim();
      if (isValidSentence(fullSentence)) {
        return cleanSentence(fullSentence);
      }
    }
  }

  return null;
}

// Helper: Find context by venue - ENHANCED to extract full sentences
function findContextByVenue(paperBody, venue, citationNumber) {
  if (!venue) return null;

  // Extract key words from venue
  const keyWords = venue.split(/\s+/)
    .filter(word => word.length > 3)
    .slice(0, 2); // Use top 2 key words

  if (keyWords.length === 0) return null;

  // ENHANCED: Look for venue keywords with FULL SENTENCE context
  for (const keyWord of keyWords) {
    const patterns = [
      // Full sentence containing venue keyword and citation
      new RegExp(`([^.]*${escapeRegex(keyWord)}[^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
      // Full sentence containing citation and venue keyword
      new RegExp(`([^.]*\\[${citationNumber}\\][^.]*${escapeRegex(keyWord)}[^.]*\\.)`, 'gi'),
      // Full sentence containing just venue keyword (fallback)
      new RegExp(`([^.]*${escapeRegex(keyWord)}[^.]*\\.)`, 'gi')
    ];

    for (const pattern of patterns) {
      const match = paperBody.match(pattern);
      if (match && match[1]) {
        const fullSentence = match[1].trim();
        if (isValidSentence(fullSentence)) {
          return cleanSentence(fullSentence);
        }
      }
    }
  }

  return null;
}

// Helper: Find context by keywords - ENHANCED to extract full sentences
function findContextByKeywords(paperBody, keywords, citationNumber) {
  if (!keywords || keywords.length === 0) return null;

  // ENHANCED: Look for keywords with FULL SENTENCE context
  for (const keyword of keywords) {
    const patterns = [
      // Full sentence containing keyword and citation
      new RegExp(`([^.]*${escapeRegex(keyword)}[^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
      // Full sentence containing citation and keyword
      new RegExp(`([^.]*\\[${citationNumber}\\][^.]*${escapeRegex(keyword)}[^.]*\\.)`, 'gi'),
      // Full sentence containing just keyword (fallback)
      new RegExp(`([^.]*${escapeRegex(keyword)}[^.]*\\.)`, 'gi')
    ];

    for (const pattern of patterns) {
      const match = paperBody.match(pattern);
      if (match && match[1]) {
        const fullSentence = match[1].trim();
        if (isValidSentence(fullSentence)) {
          return cleanSentence(fullSentence);
        }
      }
    }
  }

  return null;
}

// Helper: Find broader context patterns - ENHANCED to extract full sentences
function findBroaderContext(paperBody, citation, citationNumber) {
  // ENHANCED: Look for FULL SENTENCES that might mention related concepts
  const broaderPatterns = [
    // Look for full sentences with academic language that might be related
    /([^.]*(?:previous|earlier|recent|existing|related|similar|work|study|research|approach|method|technique|algorithm|model|framework|system|analysis|evaluation|comparison|discussion|conclusion|introduction|background|literature|survey|review)[^.]*\.)/gi,
    // Look for full sentences with citation-like patterns
    /([^.]*(?:shows|demonstrates|proves|establishes|found|observed|reported|suggests|indicates|proposes|presents|introduces|develops|implements|evaluates|compares|analyzes|discusses|concludes|reviews|surveys)[^.]*\.)/gi
  ];

  for (const pattern of broaderPatterns) {
    const matches = paperBody.match(pattern);
    if (matches && matches.length > 0) {
      // Return the first match that seems relevant
      for (const match of matches) {
        const fullSentence = match.trim();
        if (isValidSentence(fullSentence)) {
          return cleanSentence(fullSentence);
        }
      }
    }
  }

  return null;
}

// Calculate context confidence score
function calculateContextConfidence(context, citationNumber) {
  let score = 0.5; // Base score

  // Higher score for academic language
  if (/\b(we|our|this|these|however|furthermore|moreover|therefore|thus|hence)\b/i.test(context)) {
    score += 0.2;
  }

  // Higher score for relationship words
  if (/\b(show|demonstrates|prove|establish|found|observed|reported|suggest|indicate)\b/i.test(context)) {
    score += 0.2;
  }

  // Higher score for proper sentence structure
  if (/^[A-Z].*[.!?]$/.test(context.trim())) {
    score += 0.1;
  }

  // Lower score for very short contexts
  if (context.length < 100) {
    score -= 0.2;
  }

  return Math.min(1.0, Math.max(0.1, score));
}

// Helper function for text chunking (used by legacy AI extraction)
function splitTextIntoChunks(text, maxChunkSize = 2500) {
  console.log(`✂️ Splitting text of ${text.length} characters into chunks of max ${maxChunkSize} chars`);

  const chunks = [];
  for (let i = 0; i < text.length; i += maxChunkSize) {
    chunks.push(text.slice(i, i + maxChunkSize));
  }

  console.log(`📦 Created ${chunks.length} chunks`);
  return chunks;
}

// Helper function to calculate string similarity
function calculateSimilarity(str1, str2) {
  const longer = str1.length > str2.length ? str1 : str2;
  const shorter = str1.length > str2.length ? str2 : str1;

  if (longer.length === 0) return 1.0;

  const editDistance = levenshteinDistance(longer, shorter);
  return (longer.length - editDistance) / longer.length;
}

// Helper function to calculate Levenshtein distance
function levenshteinDistance(str1, str2) {
  const matrix = [];

  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[str2.length][str1.length];
}

// NEW: Sequential citation processing with intelligent classification
async function processCitationsSequentially(textChunks, arxivId, title) {
  console.log(`🚀 NEW: Sequential citation processing with intelligent classification`);

  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY environment variable not set');
  }

  // First, extract citations from chunks using the existing method
  const allCitations = [];
  for (let i = 0; i < textChunks.length; i++) {
    const chunk = textChunks[i];
    console.log(`📖 Processing chunk ${i + 1}/${textChunks.length} for citation extraction`);
    
    try {
      const citations = await processSingleChunk(null, chunk, i, arxivId, title);
      allCitations.push(...citations);
    } catch (error) {
      console.error(`❌ Error processing chunk ${i + 1}: ${error.message}`);
    }
  }

  console.log(`📚 Extracted ${allCitations.length} citations from chunks`);

  // Now process citations sequentially with intelligent classification
  // Create unique job ID for this processing session
  const jobId = `citation_tree_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  const processor = new SequentialCitationProcessor(process.env.GEMINI_API_KEY, jobId);
  
  // CRITICAL: Validate citations array before processing
  if (!Array.isArray(allCitations)) {
    console.error(`❌ [CRITICAL] allCitations is not an array: ${typeof allCitations}`);
    throw new Error('Citation processing failed - invalid citations array');
  }
  
  console.log(`🔒 [ISOLATION] Processing ${allCitations.length} citations for job: ${jobId}`);
  console.log(`🔒 [ISOLATION] Citations array type: ${Array.isArray(allCitations) ? 'Array' : typeof allCitations}`);
  
  const processedCitations = await processor.processCitationsSequentially(allCitations);

  console.log(`✅ [JOB ${jobId}] Sequential processing complete: ${processedCitations.length} citations processed`);
  
  // Cleanup processor state
  processor.resetJobState();
  
  return processedCitations;
}

// Helper function to process a single chunk
async function processSingleChunk(model, chunk, chunkIndex, arxivId, title) {
  console.log(`🧠 Processing chunk ${chunkIndex + 1} (${chunk.length} chars)`);

  const extractionPrompt = `
You are an expert research assistant. Extract ALL citations and references from this text chunk of the research paper "${title}" (arXiv:${arxivId}).

Text chunk:
"""
${chunk}
"""

INSTRUCTIONS:
1. Look for citation markers like [1], [2], (Smith 2020), (Author et al. 2023), etc.
2. Look for bibliography entries that start with numbers like "1. Author, A..."
3. Look for inline references mentioning authors and years
4. Extract the full bibliographic information for each citation
5. Be especially thorough - this text may contain many citations that need to be found
6. Look for citations in various formats: numbered, author-year, bracketed, etc.
7. Include ANY reference that mentions an author and publication details

For each citation found, return a JSON object with:
- title: The complete title of the cited work (required)
- authors: Array of author names (required)
- year: Publication year (required if available)
- semanticType: One of: "foundational", "methodological", "comparative", "extension", "application", "background"
- relationship: Brief description of how this citation relates to the main paper
- context: The sentence or context where this citation appears (important for understanding)
- arxivId: arXiv ID if mentioned (format: YYYY.NNNNN)
- doi: DOI if mentioned
- venue: Journal/conference name if available
- citationMarker: The citation marker used (e.g., "[1]", "(Smith 2020)")

Be thorough and capture ALL citations, even if information is incomplete.

Return ONLY a valid JSON array of citation objects. If no citations are found, return an empty array [].

Example format:
[
  {
    "title": "Deep Learning for Natural Language Processing",
    "authors": ["Smith, J.", "Johnson, M."],
    "year": 2023,
    "semanticType": "foundational",
    "relationship": "Provides theoretical foundation for our approach",
    "context": "Previous work by Smith and Johnson (2023) established the foundations for deep learning in NLP...",
    "arxivId": "2023.12345",
    "doi": "10.1234/example",
    "venue": "Nature Machine Intelligence",
    "citationMarker": "[1]"
  }
]
`;

  try {
    // Add timeout protection to Gemini call
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Gemini API timeout')), 30000); // 30 second timeout
    });

    const result = await Promise.race([
      model.generateContent(extractionPrompt),
      timeoutPromise
    ]);

    const response = await result.response.text();

    // Try to extract and validate JSON
    const citations = await validateAndRepairResponse(response, chunkIndex);
    console.log(`✅ Chunk ${chunkIndex + 1}: Found ${citations.length} citations`);
    return citations;

  } catch (error) {
    console.error(`❌ Error processing chunk ${chunkIndex + 1}: ${error.message}`);
    if (error.message === 'Gemini API timeout') {
      console.error(`⏰ Gemini API timed out for chunk ${chunkIndex + 1}`);
    }
    return []; // Return empty array on error
  }
}

// Helper function to validate and repair JSON responses
async function validateAndRepairResponse(response, chunkIndex) {
  console.log(`🔍 Validating response from chunk ${chunkIndex + 1}`);

  try {
    // First, try to parse as-is
    const cleaned = response.trim();
    const jsonMatch = cleaned.match(/\[[\s\S]*\]/);

    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }

    console.log(`⚠️ Response is not valid JSON, attempting repair for chunk ${chunkIndex + 1}`);

    // Attempt to repair common JSON issues
    let repairedJson = cleaned
      .replace(/```json\s*/, '') // Remove code block markers
      .replace(/```\s*$/, '')
      .replace(/,\s*}/g, '}') // Remove trailing commas in objects
      .replace(/,\s*]/g, ']') // Remove trailing commas in arrays
      .replace(/'/g, '"'); // Replace single quotes with double quotes

    const repairedMatch = repairedJson.match(/\[[\s\S]*\]/);
    if (repairedMatch) {
      const repaired = JSON.parse(repairedMatch[0]);
      if (Array.isArray(repaired)) {
        console.log(`✅ Successfully repaired JSON for chunk ${chunkIndex + 1}`);
        return repaired;
      }
    }

    console.warn(`⚠️ Could not repair JSON for chunk ${chunkIndex + 1}, using fallback`);
    return [];

  } catch (parseError) {
    console.error(`❌ JSON validation failed for chunk ${chunkIndex + 1}: ${parseError.message}`);
    return [];
  }
}

// Helper function to deduplicate citations - balanced approach for accuracy
function deduplicateCitations(allCitations) {
  console.log(`🔄 Deduplicating ${allCitations.length} citations`);

  const unique = [];

  for (const citation of allCitations) {
    // Skip if completely empty or very short
    if (!citation.title || citation.title.trim().length < 3) {
      console.log(`⚠️ Skipping citation with no/minimal title: "${citation.title}"`);
      continue;
    }

    // More precise deduplication to avoid false citations
    const normalizedTitle = citation.title.toLowerCase().trim()
      .replace(/[^\w\s]/g, '') // Remove punctuation
      .replace(/\s+/g, ' '); // Normalize whitespace

    // Check for duplicates with better similarity detection
    let isDuplicate = false;
    for (const existingCitation of unique) {
      const existingNormalized = (existingCitation.title || '').toLowerCase().trim()
        .replace(/[^\w\s]/g, '')
        .replace(/\s+/g, ' ');

      // Check for exact match
      if (normalizedTitle === existingNormalized) {
        isDuplicate = true;
        console.log(`📝 Found exact duplicate: "${citation.title}"`);
        break;
      }

      // Check for partial duplicates (90%+ word overlap)
      const words1 = normalizedTitle.split(' ').filter(w => w.length > 2);
      const words2 = existingNormalized.split(' ').filter(w => w.length > 2);

      if (words1.length > 0 && words2.length > 0) {
        const commonWords = words1.filter(w => words2.includes(w));
        const similarity = (commonWords.length * 2) / (words1.length + words2.length);

        if (similarity > 0.9) {
          isDuplicate = true;
          console.log(`📝 Found similar duplicate (${Math.round(similarity * 100)}%): "${citation.title}"`);
          break;
        }
      }
    }

    if (!isDuplicate) {
      unique.push(citation);
    }
  }

  console.log(`✅ Deduplicated to ${unique.length} unique citations`);
  return unique;
}

// Helper function to enrich citations with metadata
async function enrichCitationsWithMetadata(citations) {
  console.log(`🔍 Enriching ${citations.length} citations with metadata`);

  // For now, just add IDs and clean up the data
  // In a full implementation, you'd call external APIs to get more metadata
  const enriched = citations.map((citation, index) => ({
    id: `citation-${index + 1}`,
    title: citation.title || 'Unknown Title',
    authors: Array.isArray(citation.authors) ? citation.authors : [],
    year: citation.year || null,
    semanticType: citation.semanticType || 'background',
    relationship: citation.relationship || 'Related work',
    context: citation.context || '',
    arxivId: citation.arxivId || null,
    doi: citation.doi || null,
    url: citation.arxivId ? `https://arxiv.org/abs/${citation.arxivId}` : null,
    enrichedAt: new Date().toISOString()
  }));

  console.log(`✅ Enriched ${enriched.length} citations`);
  return enriched;
}



// Helper function to analyze semantic relationships using Gemini
async function analyzeSemanticRelationships(citations, paperMetadata, paperContext) {
  console.log(`🧠 Starting semantic relationship analysis for ${citations.length} citations...`);

  if (!citations || citations.length === 0) {
    console.log('⚠️ No citations to analyze');
    return citations;
  }

  try {
    // Prepare citations for batch analysis
    const citationsForAnalysis = citations.map(citation => ({
      title: citation.title,
      authors: citation.authors,
      abstract: citation.abstract || '', // Will be empty for most, but included for completeness
      context: citation.context || '',
      year: citation.year,
      doi: citation.doi,
      venue: citation.venue
    }));

    console.log(`📊 Analyzing relationships using Gemini...`);
    const relationships = await analyzeCitationRelationshipBatch(
      citationsForAnalysis,
      {
        title: paperMetadata.title,
        abstract: paperMetadata.abstract,
        authors: paperMetadata.authors,
        context: paperContext
      }
    );

    // Merge relationship analysis back into citations
    const citationsWithRelationships = citations.map((citation, index) => {
      const relationship = relationships[index];

      if (relationship) {
        return {
          ...citation,
          relationship: {
            type: relationship.type || 'unknown',
            description: relationship.description || 'No description available',
            confidence: relationship.confidence || { score: 0.3, reason: 'Default confidence' },
            evidence: relationship.evidence || '',
            key_points: relationship.key_points || []
          }
        };
      }

      // Enhanced fallback relationship using our improved function
      const fallbackRelationship = analyzeCitationRelationshipFallback(citation, paperContext);
      return {
        ...citation,
        relationship: fallbackRelationship
      };
    });

    const successfulAnalyses = citationsWithRelationships.filter(c =>
      c.relationship && c.relationship.type !== 'unknown'
    );

    console.log(`✅ Relationship analysis complete: ${successfulAnalyses.length}/${citations.length} successful`);

    // Log relationship type distribution
    const typeDistribution = {};
    citationsWithRelationships.forEach(citation => {
      const type = citation.relationship?.type || 'unknown';
      typeDistribution[type] = (typeDistribution[type] || 0) + 1;
    });

    console.log(`📊 Relationship types found:`, typeDistribution);

    return citationsWithRelationships;

  } catch (error) {
    console.error(`❌ Error in semantic relationship analysis: ${error.message}`);

    // Return citations with fallback relationships
    return citations.map(citation => ({
      ...citation,
      relationship: {
        type: 'unknown',
        description: 'Analysis failed due to error',
        confidence: { score: 0.1, reason: 'System error during analysis' },
        evidence: '',
        key_points: []
      }
    }));
  }
}

// Simple fallback function using ONLY the defined relationship types
function analyzeCitationRelationshipFallback(citation, paperContext) {
  // Use ONLY the 7 defined relationship types with their exact names
  const validTypes = [
    'background',
    'methodology',
    'comparison',
    'builds_upon',
    'critique',
    'application',
    'unknown'
  ];

  // Default to 'background' for most citations
  const type = 'background';
  const description = 'Provides background or foundational information';
  const confidence = 0.5;

  return {
    type,
    description,
    confidence: {
      score: confidence,
      reason: 'Simple fallback using defined relationship types'
    },
    evidence: `${citation.title} (${citation.authors?.join(', ') || 'Unknown'}) - ${citation.venue || 'No venue'}`,
    key_points: [
      `Citation type: ${type}`,
      `Relevance: ${description}`,
      `Source: ${citation.venue || 'Unknown'}`,
      `Year: ${citation.year || 'Unknown'}`
    ]
  };
}

// Function to search for arXiv ID using paper title
async function searchForArxivId(title) {
  console.log(`🔍 Searching arXiv for title: "${title}"`);

  try {
    // Clean the title - remove line breaks, extra whitespace, and normalize
    const cleanTitle = title
      .replace(/\n/g, ' ')  // Replace line breaks with spaces
      .replace(/\s+/g, ' ') // Normalize multiple spaces to single space
      .trim();

    console.log(`🧹 Cleaned title: "${cleanTitle}"`);

    // Try multiple search strategies
    const searchStrategies = [
      // 1. Exact title search
      `ti:"${cleanTitle}"`,
      // 2. All words search (more flexible)
      `all:"${cleanTitle}"`,
      // 3. Search without quotes (even more flexible)
      `ti:${cleanTitle.replace(/[:"]/g, '')}`
    ];

    for (let i = 0; i < searchStrategies.length; i++) {
      const searchQuery = searchStrategies[i];
      const encodedQuery = encodeURIComponent(searchQuery);
      const arxivSearchUrl = `http://export.arxiv.org/api/query?search_query=${encodedQuery}&start=0&max_results=10`;

      console.log(`📡 ArXiv search strategy ${i + 1}: ${searchQuery}`);
      console.log(`📡 ArXiv search URL: ${arxivSearchUrl}`);

      const response = await fetch(arxivSearchUrl, {
        signal: AbortSignal.timeout(15000) // 15 second timeout for each search
      });
      if (!response.ok) {
        console.error(`❌ ArXiv search failed: ${response.status}`);
        continue; // Try next strategy
      }

      const xml = await response.text();
      console.log(`📄 ArXiv search response received (${xml.length} chars)`);

      // Extract entries from XML
      const entryMatches = xml.match(/<entry>(.*?)<\/entry>/gs);
      if (!entryMatches || entryMatches.length === 0) {
        console.log(`❌ No papers found with strategy ${i + 1}: "${searchQuery}"`);
        continue; // Try next strategy
      }

      console.log(`📚 Found ${entryMatches.length} potential matches with strategy ${i + 1}`);

      // Look for the best match
      for (let j = 0; j < entryMatches.length; j++) {
        const entry = entryMatches[j];

        // Extract title and arXiv ID from entry
        const entryTitleMatch = entry.match(/<title>(.*?)<\/title>/s);
        const entryIdMatch = entry.match(/<id>http:\/\/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/);

        if (entryTitleMatch && entryIdMatch) {
          const entryTitle = entryTitleMatch[1].replace(/^\s*arXiv:\d+\.\d+\s*/, '').trim().toLowerCase();
          const entryId = entryIdMatch[1];
          const searchTitle = cleanTitle.toLowerCase().trim();

          console.log(`🔍 Comparing:
          Search: "${searchTitle}"
          Found:  "${entryTitle}"
          ID:     ${entryId}`);

          // Check for exact match or very high similarity
          if (entryTitle === searchTitle ||
            entryTitle.includes(searchTitle) ||
            searchTitle.includes(entryTitle)) {
            console.log(`✅ Found matching paper: ${entryId}`);
            return entryId;
          }

          // Check for substantial word overlap (fuzzy matching)
          const searchWords = searchTitle.split(/\s+/).filter(w => w.length > 3);
          const entryWords = entryTitle.split(/\s+/).filter(w => w.length > 3);
          const matchedWords = searchWords.filter(word =>
            entryWords.some(entryWord =>
              entryWord.includes(word) || word.includes(entryWord)
            )
          );

          const similarity = matchedWords.length / Math.max(searchWords.length, entryWords.length);
          console.log(`📊 Similarity score: ${similarity.toFixed(2)} (${matchedWords.length}/${Math.max(searchWords.length, entryWords.length)} words)`);

          if (similarity > 0.5) { // 50% word overlap threshold (lowered further)
            console.log(`✅ Found similar paper: ${entryId} (similarity: ${similarity.toFixed(2)})`);
            return entryId;
          }
        }
      } // End of entry loop

      // If we found results with this strategy but no good matches, try next strategy
      console.log(`⚠️ Found papers but no good matches with strategy ${i + 1}, trying next strategy...`);
    } // End of search strategy loop

    // If no strategy worked, return null
    console.log(`❌ No sufficiently similar papers found after trying all strategies for: "${cleanTitle}"`);
    return null;

  } catch (error) {
    console.error(`❌ Error searching arXiv: ${error.message}`);
    if (error.name === 'TimeoutError') {
      console.error(`⏰ ArXiv search timed out for: "${title}"`);
    }
    return null;
  }
}

// New proper citation tree building function following the workflow diagrams
export async function buildCitationTreeFromContent(paperInput) {
  console.log(`🌳 Building citation tree for: "${paperInput}"`);

  // Step 1: Handle different input types
  let arxivId = null;
  let title = paperInput;
  let paperMetadata = {};
  let pdfBuffer = null;

  // Check if this is a PDF upload
  if (typeof paperInput === 'object' && paperInput.type === 'pdf_upload') {
    console.log(`📄 Processing PDF upload: ${paperInput.title}`);
    // Use filename as fallback title, but we'll extract the real title from PDF content
    title = paperInput.title;
    paperMetadata = {
      title: paperInput.title, // This will be overridden by extracted title
      filename: paperInput.filename,
      size: paperInput.size,
      type: 'pdf_upload',
      authors: [],
      abstract: '',
      year: null
    };
    
    // Convert base64 content back to buffer
    try {
      pdfBuffer = Buffer.from(paperInput.content, 'base64');
      console.log(`📄 PDF buffer created: ${pdfBuffer.length} bytes`);
    } catch (error) {
      throw new Error(`Failed to process PDF content: ${error.message}`);
    }
  } else if (typeof paperInput === 'string') {
    // Handle string input (arXiv ID or search query)
    if (paperInput.match(/^\d{4}\.\d{4,5}$/)) {
      arxivId = paperInput;
      console.log(`✅ Using provided arXiv ID: ${arxivId}`);
    } else {
      const arxivMatch = paperInput.match(/\b(\d{4}\.\d{4,5})\b/);
      if (arxivMatch) {
        arxivId = arxivMatch[1];
        console.log(`✅ Extracted arXiv ID from input: ${arxivId}`);
      } else {
        console.log(`🔍 No arXiv ID found, searching for paper: "${paperInput}"`);
        arxivId = await searchForArxivId(paperInput);
        if (arxivId) {
          console.log(`✅ Found arXiv ID from search: ${arxivId}`);
        } else {
          throw new Error(`Could not find an arXiv ID for "${paperInput}". Please provide a paper title that exists on arXiv or include the arXiv ID directly (format: YYYY.NNNNN).`);
        }
      }
    }
  } else {
    throw new Error('Invalid input type. Expected string (arXiv ID/search) or PDF upload object.');
  }

  // For PDF uploads, skip arXiv ID requirement
  if (!pdfBuffer && !arxivId) {
    throw new Error('No valid arXiv ID found for citation tree generation');
  }

  // Step 2: Get paper metadata from arXiv (skip for PDF uploads)
  if (arxivId) {
    console.log(`📄 Fetching metadata for arXiv:${arxivId}...`);
    const metadataUrl = `http://export.arxiv.org/api/query?id_list=${arxivId}`;

    // Initialize metadata for arXiv papers
    paperMetadata = {
      title: title,
      abstract: '',
      authors: [],
      url: `https://arxiv.org/abs/${arxivId}`,
      arxivId: arxivId
    };

  try {
    const metadataResponse = await fetch(metadataUrl, {
      signal: AbortSignal.timeout(10000) // 10 second timeout for metadata
    });
    if (!metadataResponse.ok) {
      throw new Error(`Failed to fetch metadata: ${metadataResponse.status}`);
    }

    const metadataXml = await metadataResponse.text();

    // Extract title - more robust extraction
    const titleMatches = metadataXml.match(/<title[^>]*>(.*?)<\/title>/gs);
    if (titleMatches && titleMatches.length > 0) {
      // Skip the first title (usually the API title) and get the paper title
      const paperTitleMatch = titleMatches.length > 1 ? titleMatches[1] : titleMatches[0];
      if (paperTitleMatch) {
        title = paperTitleMatch.replace(/<\/?title[^>]*>/g, '')
          .replace(/^\s*arXiv:\d+\.\d+\s*/, '')
          .replace(/\s+/g, ' ')
          .trim();
        paperMetadata.title = title;
        console.log(`📝 Extracted title: ${title}`);
      }
    }

    // Extract abstract - more robust extraction
    const abstractMatch = metadataXml.match(/<summary[^>]*>(.*?)<\/summary>/s);
    if (abstractMatch) {
      paperMetadata.abstract = abstractMatch[1]
        .replace(/\s+/g, ' ')
        .trim();
      console.log(`📝 Extracted abstract (${paperMetadata.abstract.length} chars)`);
    }

    // Extract authors - more robust extraction
    const authorMatches = metadataXml.match(/<name[^>]*>(.*?)<\/name>/g);
    if (authorMatches) {
      paperMetadata.authors = authorMatches.map(match =>
        match.replace(/<\/?name[^>]*>/g, '')
          .replace(/\s+/g, ' ')
          .trim()
      ).filter(author => author.length > 0);
      console.log(`📝 Extracted ${paperMetadata.authors.length} authors`);
    }

    // Also extract year and other metadata
    const publishedMatch = metadataXml.match(/<published>(.*?)<\/published>/);
    if (publishedMatch) {
      const publishedDate = new Date(publishedMatch[1]);
      paperMetadata.year = publishedDate.getFullYear();
      console.log(`📝 Extracted year: ${paperMetadata.year}`);
    }

  } catch (metadataError) {
    console.warn(`⚠️ Could not fetch metadata: ${metadataError.message}`);
  }
  }

  // Step 3: Fetch PDF from arXiv (skip if already have PDF buffer from upload)
  if (!pdfBuffer && arxivId) {
    console.log(`📄 Fetching PDF for arXiv:${arxivId}...`);
    const pdfUrl = `https://arxiv.org/pdf/${arxivId}.pdf`;
    console.log(`🔗 PDF Download Link: ${pdfUrl}`);

    const pdfResponse = await fetch(pdfUrl);
    if (!pdfResponse.ok) {
      throw new Error(`Failed to fetch PDF: ${pdfResponse.status}`);
    }

    const downloadedPdfBuffer = await pdfResponse.arrayBuffer();
    pdfBuffer = Buffer.from(downloadedPdfBuffer);
    console.log(`📄 PDF downloaded (${pdfBuffer.length} bytes) from ${pdfUrl}`);
  }

  // Step 4: Extract Raw Text from PDF
  console.log(`📃 Extracting raw text from PDF...`);
  const rawText = await extractTextFromPDF(pdfBuffer);

  if (!rawText || rawText.length === 0) {
    throw new Error('No text could be extracted from the PDF');
  }

  // Step 4.5: Extract metadata from PDF text (for PDF uploads)
  if (paperMetadata.type === 'pdf_upload') {
    console.log(`🔍 Extracting metadata from PDF text...`);
    const extractedMetadata = extractMetadataFromPDFText(rawText, paperMetadata.filename);
    
    // Merge extracted metadata with existing metadata
    paperMetadata = {
      ...paperMetadata,
      title: extractedMetadata.title || paperMetadata.title,
      authors: extractedMetadata.authors.length > 0 ? extractedMetadata.authors : paperMetadata.authors,
      abstract: extractedMetadata.abstract || paperMetadata.abstract,
      year: extractedMetadata.year || paperMetadata.year,
      doi: extractedMetadata.doi,
      venue: extractedMetadata.venue
    };
    
    // Update title if we found a better one
    if (extractedMetadata.title && extractedMetadata.title !== paperMetadata.title) {
      title = extractedMetadata.title;
      paperMetadata.title = extractedMetadata.title; // Also update the metadata object
      console.log(`📝 Updated title from PDF: ${title}`);
      console.log(`📝 Original filename title: ${paperInput.title}`);
      console.log(`📝 Extracted title: ${extractedMetadata.title}`);
    } else {
      console.log(`⚠️ No title extracted from PDF, using filename: ${title}`);
    }
  }

  // Step 4.5: PHASE 1 - Find real reference section 
  console.log(`📊 Starting dynamic citation extraction workflow...`);
  const referenceData = findRealReferenceSection(rawText);

  if (!referenceData) {
    throw new Error('No valid reference section found in the document');
  }

  console.log(`📈 Reference Section Analysis:`);
  console.log(`   • Total text length: ${rawText.length} characters`);
  console.log(`   • Reference section found: Yes`);
  console.log(`   • Reference section length: ${referenceData.section.length} characters`);
  console.log(`   • Expected citations: ${referenceData.expectedCitations}`);
  console.log(`   • Section starts at position: ${referenceData.startPos}`);

  // Step 5: Split Text into Manageable Chunks
  console.log(`✂️ Splitting text into manageable chunks...`);
  const textChunks = splitTextIntoChunks(rawText);
  console.log(`📦 Created ${textChunks.length} text chunks`);

  // Step 6: PHASE 2 - Extract ALL citations from reference section
  console.log(`🎯 PHASE 2: Extracting citations from reference section...`);
  let allCitations = extractAllCitationsFromReference(referenceData);

  if (allCitations.length === 0) {
    console.log(`❌ No citations extracted, falling back to AI-based extraction`);
    // Fallback to AI-based extraction using NEW sequential processor
    allCitations = await processCitationsSequentially(textChunks, arxivId, title);
  } else {
    console.log(`✅ Successfully extracted ${allCitations.length} citations from reference section`);
  }

  // Step 7: PHASE 3 - Extract contexts from paper body
  console.log(`🎯 PHASE 3: Extracting citation contexts from paper body...`);
  const paperBody = rawText.substring(0, referenceData.startPos); // Everything before references
  const citationsWithContext = await extractCitationContextsFromPaper(allCitations, paperBody);
  console.log(`✅ Added contexts to ${citationsWithContext.filter(c => c.context).length}/${citationsWithContext.length} citations`);

  // Step 8: Deduplicate and Consolidate Citations
  console.log(`🔄 Deduplicating and consolidating citations...`);
  const uniqueCitations = deduplicateCitations(citationsWithContext);

  // Step 9: Enrich Citations with Additional Metadata
  console.log(`🔍 Enriching citations with additional metadata...`);
  const enrichedCitations = await enrichCitationsWithMetadata(uniqueCitations);

  // Step 10: NEW - Analyze Semantic Relationships using Sequential Intelligent Processing
  console.log(`🧠 NEW: Analyzing semantic relationships using sequential intelligent processing...`);
  
  // Use the new sequential processor for relationship analysis
  const processor = new SequentialCitationProcessor(process.env.GEMINI_API_KEY);
  const citationsWithRelationships = await processor.processCitationsSequentially(enrichedCitations);
  
  console.log(`✅ Sequential relationship analysis complete: ${citationsWithRelationships.length} citations processed`);

  // Step 10: Create final citation tree structure
  // Generate unique ID for the citation tree
  const treeId = arxivId || `pdf_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  const citationTree = {
    id: treeId,
    title: title,
    arxivId: arxivId || null,
    url: arxivId ? `https://arxiv.org/abs/${arxivId}` : null,
    pdfUrl: arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : null,
    children: citationsWithRelationships,
    generatedAt: new Date().toISOString(),
    type: 'citation_tree',
    // Include paper metadata for frontend display
    authors: paperMetadata.authors || [],
    abstract: paperMetadata.abstract || '',
    year: paperMetadata.year || null,
    // PDF upload specific metadata
    filename: paperMetadata.filename || null,
    uploadType: paperMetadata.type || 'arxiv',
    metadata: {
      totalCitations: citationsWithRelationships.length,
      expectedCitations: referenceData.expectedCitations,
      hasReferenceSection: !!referenceData.section,
      referenceSectionLength: referenceData.section ? referenceData.section.length : 0,
      pdfSize: pdfBuffer.length,
      chunksProcessed: textChunks.length,
      rawTextLength: rawText.length,
      // Include paper metadata in metadata section as well
      paper: {
        title: paperMetadata.title || title,
        authors: paperMetadata.authors || [],
        abstract: paperMetadata.abstract || '',
        year: paperMetadata.year || null
      },
      processingSteps: {
        pdfDownloaded: true,
        textExtracted: rawText.length > 0,
        metadataExtracted: !!(paperMetadata.title && paperMetadata.authors && paperMetadata.abstract),
        referenceSectionFound: !!referenceData.section,
        chunksCreated: textChunks.length,
        citationsExtracted: allCitations.length,
        citationsDeduplicated: uniqueCitations.length,
        citationsEnriched: enrichedCitations.length,
        relationshipsAnalyzed: citationsWithRelationships.filter(c => c.relationship && c.relationship.type !== 'unknown').length
      }
    }
  };

  console.log(`✅ Citation tree generated with ${citationTree.children?.length || 0} citations`);
  return citationTree;
}

// NEW: Handle PDF upload requests
export async function POST(request) {
  try {
    console.log('📄 PDF Upload request received');
    
    // Parse the request body
    const contentType = request.headers.get('content-type');
    
    if (contentType?.includes('multipart/form-data')) {
      // Handle file upload
      const formData = await request.formData();
      const file = formData.get('pdf');
      const title = formData.get('title') || 'Uploaded PDF';
      
      if (!file) {
        return NextResponse.json({
          error: 'No PDF file provided'
        }, { status: 400 });
      }
      
      // Validate file type
      if (file.type !== 'application/pdf') {
        return NextResponse.json({
          error: 'File must be a PDF'
        }, { status: 400 });
      }
      
      // Validate file size (max 50MB)
      const maxSize = 50 * 1024 * 1024; // 50MB
      if (file.size > maxSize) {
        return NextResponse.json({
          error: 'File size must be less than 50MB'
        }, { status: 400 });
      }
      
      console.log(`📄 Processing uploaded PDF: ${file.name} (${file.size} bytes)`);
      
      // Convert file to buffer
      const arrayBuffer = await file.arrayBuffer();
      const pdfBuffer = Buffer.from(arrayBuffer);
      
      // Create paper input object for processing
      const paperInput = {
        type: 'pdf_upload',
        title: title,
        filename: file.name,
        content: pdfBuffer.toString('base64'),
        size: file.size
      };
      
      // Process the PDF using existing workflow
      console.log('🌳 Building citation tree from uploaded PDF...');
      const tree = await buildCitationTreeFromContent(paperInput);
      
      return NextResponse.json({ tree }, {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache, must-revalidate'
        }
      });
      
    } else if (contentType?.includes('application/json')) {
      // Handle JSON request (for direct PDF content)
      const body = await request.json();
      
      if (!body.pdfContent || !body.title) {
        return NextResponse.json({
          error: 'Missing required fields: pdfContent and title'
        }, { status: 400 });
      }
      
      console.log(`📄 Processing PDF from JSON: ${body.title}`);
      
      // Create paper input object
      const paperInput = {
        type: 'pdf_upload',
        title: body.title,
        content: body.pdfContent, // Should be base64 encoded
        filename: body.filename || 'uploaded.pdf'
      };
      
      // Process the PDF
      const tree = await buildCitationTreeFromContent(paperInput);
      
      return NextResponse.json({ tree }, {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache, must-revalidate'
        }
      });
    } else {
      return NextResponse.json({
        error: 'Unsupported content type. Use multipart/form-data or application/json'
      }, { status: 400 });
    }
    
  } catch (error) {
    console.error('❌ PDF upload processing error:', error);
    return NextResponse.json({
      error: 'Failed to process PDF upload',
      details: error.message
    }, { 
      status: 500,
      headers: {
        'Content-Type': 'application/json'
      }
    });
  }
}

export async function GET(request) {
  try {
    // Parse URL parameters
     const { searchParams } = new URL(request.url);
     const paperId = searchParams.get("id");
     const forceRefresh = searchParams.get("refresh") === "true";
     const searchQuery = searchParams.get("search");
    // Cloud Run Integration - Redirect to Cloud Run service if enabled
    if (USE_CLOUD_RUN) {
      console.log('🚀 Redirecting to Cloud Run service:', CLOUD_RUN_URL);
      
      try {
        // Forward the request to Cloud Run
        const cloudRunResponse = await fetch(`${CLOUD_RUN_URL}/api/citations/tree`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            paperInput: {
              type: 'arxiv_search',
              title: searchParams.get("search") || searchParams.get("id")
            }
          })
        });
        
        if (cloudRunResponse.ok) {
          const result = await cloudRunResponse.json();
                  return NextResponse.json(result, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            'X-Service': 'Cloud Run'
          }
        });
        } else {
          console.log('⚠️ Cloud Run service failed, falling back to local processing');
        }
      } catch (cloudRunError) {
        console.log('⚠️ Cloud Run service error, falling back to local processing:', cloudRunError.message);
      }
    }
    
   

    // Validate input
    if (!paperId && !searchQuery) {
      return NextResponse.json({
        error: "Either paper ID or search query is required"
      }, {
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    // If we have a search query, extract arXiv ID and build tree
    if (searchQuery) {
      console.log("🔍 Processing search query:", searchQuery);
      try {
        const tree = await buildCitationTreeFromContent(searchQuery);
        return NextResponse.json({ tree }, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache, must-revalidate'
          }
        });
      } catch (searchError) {
        return NextResponse.json({
          error: searchError.message,
          searchQuery: searchQuery
        }, {
          status: 404,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache'
          }
        });
      }
    }

    // Clean and normalize the arXiv ID
    let cleanId;
    try {
      cleanId = normalizePaperId(paperId);
    } catch (error) {
      // If normalization fails, try to find the paper using the ID as a search query
      try {
        console.log("🔍 ID normalization failed, trying as search query:", paperId);
        const tree = await buildCitationTreeFromContent(paperId);
        return NextResponse.json({ tree }, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache, must-revalidate'
          }
        });
      } catch (searchError) {
        return NextResponse.json({
          error: "Invalid arXiv ID format and search returned no results",
          details: error.message,
          searchError: searchError.message
        }, {
          status: 400,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache'
          }
        });
      }
    }

    console.log(`🔍 Processing request for arXiv ID: ${cleanId}`);

    // Force refresh - no cache checks
    console.log("🔄 Force refresh requested - bypassing cache");

    // Build citation tree using proper workflow
    console.log("🌳 Building citation tree...");
    const tree = await buildCitationTreeFromContent(cleanId);

    if (!tree) {
      return NextResponse.json({
        error: "Failed to generate citation tree",
        paperId: cleanId
      }, {
        status: 404,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    // Validate tree structure
    if (!tree.id || !tree.title || !Array.isArray(tree.children)) {
      console.error("❌ Invalid tree structure:", tree);
      return NextResponse.json({
        error: "Generated tree has invalid structure",
        paperId: cleanId
      }, {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    // Return the tree
            return NextResponse.json({ tree }, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache, must-revalidate'
          }
        });

  } catch (err) {
    console.error("❌ Error in citation tree API:", err);
    return NextResponse.json({
      error: err.message || "Internal server error",
      details: process.env.NODE_ENV === 'development' ? err.stack : undefined
    }, {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store, no-cache'
      }
    });
  }
}
