// New Citation Extraction System - Blueprint Implementation
// Reliable citations and context extraction with dual-track approach

import { GoogleGenerativeAI } from "@google/generative-ai";

export class CitationExtractor {
  constructor(geminiApiKey) {
    this.geminiApiKey = geminiApiKey;
    this.gemini = geminiApiKey ? new GoogleGenerativeAI(geminiApiKey) : null;
  }

  /**
   * Main extraction pipeline following the new blueprint
   */
  async extractCitations(pdfText, paperMetadata = {}) {
    console.log('🚀 Starting new citation extraction pipeline...');
    
    // Step 1: PDF Normalization
    const normalizedText = this.normalizePDFText(pdfText);
    console.log(`📄 Normalized PDF text: ${normalizedText.length} characters`);
    
    // Step 2: Reference Section Detection
    const referenceSection = this.detectReferenceSection(normalizedText);
    if (!referenceSection) {
      throw new Error('No reference section found in document');
    }
    console.log(`📚 Reference section found: ${referenceSection.text.length} characters`);
    
    // Step 3: Reference Parsing
    const references = this.parseReferences(referenceSection.text);
    console.log(`📖 Parsed ${references.length} references`);
    
    // Step 4: Callout Detection
    const callouts = this.detectCallouts(normalizedText);
    console.log(`🔍 Found ${callouts.length} callouts`);
    
    // Step 5: Callout-Reference Matching
    const matchedCitations = this.matchCalloutsToReferences(callouts, references);
    console.log(`🔗 Matched ${matchedCitations.length} citations`);
    
    // Step 6: Context Extraction
    const citationsWithContext = this.extractContexts(normalizedText, matchedCitations);
    console.log(`📝 Added context to ${citationsWithContext.length} citations`);
    
    return citationsWithContext;
  }

  /**
   * Step 1: PDF Normalization
   * Strip headers/footers, merge hyphenated words, dual tracks
   */
  normalizePDFText(text) {
    console.log('🔧 Normalizing PDF text...');
    
    let normalized = text;
    
    // Only remove very specific patterns that are clearly headers/footers
    const headerFooterPatterns = [
      /^.*?©.*?$/gm, // Copyright notices
      /^.*?DOI:.*?$/gm, // DOI headers
      /^.*?arXiv:.*?$/gm, // arXiv headers
      /^\s*\d+\s*$/gm, // Standalone page numbers
    ];
    
    headerFooterPatterns.forEach(pattern => {
      normalized = normalized.replace(pattern, '');
    });
    
    // Merge hyphenated words (common in PDFs)
    normalized = normalized.replace(/(\w+)-\s*\n\s*(\w+)/g, '$1$2');
    
    // Normalize whitespace (be more conservative)
    normalized = normalized.replace(/\s+/g, ' ');
    normalized = normalized.replace(/\n\s*\n/g, '\n');
    
    // Remove excessive line breaks (but keep content)
    normalized = normalized.replace(/\n{4,}/g, '\n\n');
    
    console.log(`✅ Normalized text: ${text.length} → ${normalized.length} characters`);
    
    // Safety check - if we removed too much, return original
    if (normalized.length < text.length * 0.5) {
      console.log('⚠️ Normalization removed too much content, using original text');
      return text;
    }
    
    return normalized.trim();
  }

  /**
   * Step 2: Reference Section Detection
   * Multi-cue approach with multilingual support
   */
  detectReferenceSection(text) {
    console.log('🔍 Detecting reference section...');
    console.log(`📄 Text length: ${text.length} characters`);
    
    // Multilingual reference section keywords
    const referenceKeywords = [
      // English
      'references', 'bibliography', 'works cited', 'literature cited',
      'references and notes', 'citations', 'sources',
      // Spanish
      'referencias', 'bibliografía', 'citas',
      // French
      'références', 'bibliographie', 'citations',
      // German
      'literatur', 'quellen', 'referenzen',
      // Italian
      'riferimenti', 'bibliografia', 'citazioni',
      // Portuguese
      'referências', 'bibliografia', 'citações',
      // Chinese
      '参考文献', '引用文献',
      // Japanese
      '参考文献', '引用文献',
    ];
    
    // DOI cluster detection
    const doiPattern = /\b(10\.\d{4,}\/[^\s]+)/g;
    const doiMatches = [...text.matchAll(doiPattern)];
    console.log(`🔍 Found ${doiMatches.length} DOIs`);
    
    // Author-year density detection (more flexible patterns)
    const authorYearPatterns = [
      /\([A-Z][a-z]+,\s*\d{4}\)/g,  // (Smith, 2019)
      /\([A-Z][a-z]+\s+&\s+[A-Z][a-z]+,\s*\d{4}\)/g,  // (Smith & Jones, 2019)
      /\([A-Z][a-z]+,\s*\d{4}[a-z]?\)/g,  // (Smith, 2019a)
    ];
    
    let authorYearMatches = [];
    authorYearPatterns.forEach(pattern => {
      authorYearMatches.push(...[...text.matchAll(pattern)]);
    });
    console.log(`🔍 Found ${authorYearMatches.length} author-year patterns`);
    
    // Find reference section candidates
    const candidates = [];
    
    // Method 1: Keyword-based detection
    referenceKeywords.forEach(keyword => {
      const regex = new RegExp(`(?:\n|^)\\s*${keyword}\\s*(?:\n|$)`, 'i');
      const match = text.search(regex);
      if (match !== -1) {
        console.log(`✅ Found keyword "${keyword}" at position ${match}`);
        candidates.push({
          start: match,
          method: 'keyword',
          keyword: keyword,
          confidence: 0.8
        });
      }
    });
    
    // Method 2: DOI cluster detection
    if (doiMatches.length >= 2) { // Lowered threshold
      const firstDoi = doiMatches[0].index;
      const lastDoi = doiMatches[doiMatches.length - 1].index;
      const clusterStart = Math.max(0, firstDoi - 500); // Increased range
      const clusterEnd = Math.min(text.length, lastDoi + 500);
      
      console.log(`✅ Found DOI cluster: ${doiMatches.length} DOIs from ${clusterStart} to ${clusterEnd}`);
      candidates.push({
        start: clusterStart,
        end: clusterEnd,
        method: 'doi_cluster',
        confidence: 0.9,
        doiCount: doiMatches.length
      });
    }
    
    // Method 3: Author-year density
    if (authorYearMatches.length >= 3) { // Lowered threshold
      const firstMatch = authorYearMatches[0].index;
      const lastMatch = authorYearMatches[authorYearMatches.length - 1].index;
      const densityStart = Math.max(0, firstMatch - 500); // Increased range
      const densityEnd = Math.min(text.length, lastMatch + 500);
      
      console.log(`✅ Found author-year density: ${authorYearMatches.length} matches from ${densityStart} to ${densityEnd}`);
      candidates.push({
        start: densityStart,
        end: densityEnd,
        method: 'author_year_density',
        confidence: 0.7,
        matchCount: authorYearMatches.length
      });
    }
    
    // Method 4: Look for APA-style references (Author, A. A. (Year). Title...)
    const apaPattern = /[A-Z][a-z]+,\s*[A-Z]\.\s*[A-Z]\.\s*\(\d{4}\)/g;
    const apaMatches = [...text.matchAll(apaPattern)];
    if (apaMatches.length >= 2) {
      const firstMatch = apaMatches[0].index;
      const lastMatch = apaMatches[apaMatches.length - 1].index;
      const apaStart = Math.max(0, firstMatch - 200);
      const apaEnd = Math.min(text.length, lastMatch + 200);
      
      console.log(`✅ Found APA-style references: ${apaMatches.length} matches from ${apaStart} to ${apaEnd}`);
      candidates.push({
        start: apaStart,
        end: apaEnd,
        method: 'apa_style',
        confidence: 0.8,
        matchCount: apaMatches.length
      });
    }
    
    // Select best candidate
    if (candidates.length === 0) {
      console.log('⚠️ No reference section candidates found, using fallback');
      // Fallback: last 20-30% of document
      const fallbackStart = Math.floor(text.length * 0.7);
      return {
        text: text.substring(fallbackStart),
        start: fallbackStart,
        method: 'fallback',
        confidence: 0.3
      };
    }
    
    // Sort by confidence and position
    candidates.sort((a, b) => {
      if (a.confidence !== b.confidence) {
        return b.confidence - a.confidence;
      }
      return a.start - b.start;
    });
    
    const bestCandidate = candidates[0];
    const referenceStart = bestCandidate.start;
    const referenceEnd = bestCandidate.end || text.length;
    
    console.log(`✅ Selected reference section: ${bestCandidate.method} (confidence: ${bestCandidate.confidence})`);
    console.log(`📚 Reference section: ${referenceStart} to ${referenceEnd} (${referenceEnd - referenceStart} chars)`);
    
    const referenceText = text.substring(referenceStart, referenceEnd);
    
    // Show the FULL selected reference section without truncation
    console.log('📚 FULL SELECTED REFERENCE SECTION:');
    console.log('='.repeat(80));
    console.log(referenceText);
    console.log('='.repeat(80));
    
    return {
      text: referenceText,
      start: referenceStart,
      end: referenceEnd,
      method: bestCandidate.method,
      confidence: bestCandidate.confidence
    };
  }

  /**
   * Step 3: Reference Parsing
   * Parse Author-Year, Numbered, and Superscript formats
   */
  parseReferences(referenceText) {
    console.log('📖 Parsing references...');
    
    const references = [];
    
    // Split into individual references
    const referenceEntries = this.splitReferenceEntries(referenceText);
    
    referenceEntries.forEach((entry, index) => {
      const parsed = this.parseReferenceEntry(entry, index + 1);
      if (parsed) {
        references.push(parsed);
      }
    });
    
    return references;
  }

  splitReferenceEntries(text) {
    console.log('📖 Splitting reference entries...');
    console.log(`📄 Reference text preview: ${text.substring(0, 200)}...`);
    
    // Debug: show the FULL reference section without truncation
    console.log('📄 FULL REFERENCE SECTION:');
    console.log('='.repeat(80));
    console.log(text);
    console.log('='.repeat(80));
    console.log(`📄 Reference section length: ${text.length} characters`);
    
    // Don't split by lines - split by reference patterns directly in the text
    let entries = [];
    
    // Since references are in continuous text form, split at each author-year pattern
    // Each pattern like "Author, A. A. (Year)" starts a new reference
    
    // Find all author-year patterns that start references
    const authorYearPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(?:&\s*[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)?\(\d{4}\))/g;
    
    let splitPoints = [];
    let match;
    
    // Find all potential reference start points
    while ((match = authorYearPattern.exec(text)) !== null) {
      splitPoints.push({
        start: match.index,
        pattern: match[0]
      });
    }
    
    console.log(`📖 Found ${splitPoints.length} author-year patterns for splitting`);
    
    // If we found patterns, split the text at these points
    if (splitPoints.length > 0) {
      for (let i = 0; i < splitPoints.length; i++) {
        const currentPoint = splitPoints[i];
        const nextPoint = splitPoints[i + 1];
        
        const entryStart = currentPoint.start;
        const entryEnd = nextPoint ? nextPoint.start : text.length;
        
        let entry = text.substring(entryStart, entryEnd).trim();
        
        // Clean up the entry - remove any trailing incomplete text from next reference
        if (nextPoint && entry.length > 100) {
          // Find the last complete sentence ending (period, DOI, URL, etc.)
          const lastDoi = entry.lastIndexOf('doi.org');
          const lastHttp = entry.lastIndexOf('http');
          const lastPeriod = entry.lastIndexOf('. ');
          
          // Find the best cut point
          let cutPoint = -1;
          if (lastDoi > 0) {
            // Find end of DOI
            const doiEnd = entry.indexOf(' ', lastDoi);
            cutPoint = doiEnd > 0 ? doiEnd : entry.length;
          } else if (lastHttp > 0) {
            // Find end of URL
            const urlEnd = entry.indexOf(' ', lastHttp);
            cutPoint = urlEnd > 0 ? urlEnd : entry.length;
          } else if (lastPeriod > entry.length * 0.7) {
            // Use last period if it's in the latter part of the text
            cutPoint = lastPeriod + 2;
          }
          
          if (cutPoint > 0 && cutPoint < entry.length) {
            entry = entry.substring(0, cutPoint).trim();
          }
        }
        
        // Only add substantial entries
        if (entry.length > 80) {
          entries.push(entry);
          console.log(`📖 Split reference ${entries.length}: ${entry.substring(0, 80)}...`);
        }
      }
    } else {
      console.log('📖 No author-year patterns found, trying alternative splitting...');
      
      // Fallback: Look for any patterns that might indicate reference boundaries
      // Split by author names followed by years, even without initials
      const simpleAuthorPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s*\(\d{4}\))/g;
      let simpleMatches = [];
      
      while ((match = simpleAuthorPattern.exec(text)) !== null) {
        simpleMatches.push({
          start: match.index,
          pattern: match[0]
        });
      }
      
      if (simpleMatches.length > 0) {
        console.log(`📖 Using simple author-year patterns: ${simpleMatches.length} found`);
        
        for (let i = 0; i < simpleMatches.length; i++) {
          const currentMatch = simpleMatches[i];
          const nextMatch = simpleMatches[i + 1];
          
          const entryStart = currentMatch.start;
          const entryEnd = nextMatch ? nextMatch.start : text.length;
          
          const entry = text.substring(entryStart, entryEnd).trim();
          if (entry.length > 80) {
            entries.push(entry);
          }
        }
      } else {
        // Last resort: treat the entire text as one big reference list
        console.log('📖 No clear patterns found, splitting by DOI/URL boundaries...');
        
        const boundaries = [];
        const doiPattern = /doi\.org\/[^\s]+/g;
        
        while ((match = doiPattern.exec(text)) !== null) {
          boundaries.push(match.index + match[0].length);
        }
        
        if (boundaries.length > 0) {
          boundaries.unshift(0); // Add start
          boundaries.push(text.length); // Add end
          
          for (let i = 0; i < boundaries.length - 1; i++) {
            const entry = text.substring(boundaries[i], boundaries[i + 1]).trim();
            if (entry.length > 80) {
              entries.push(entry);
            }
          }
        } else {
          // Absolute fallback
          entries.push(text);
        }
      }
    }
    
    const filteredEntries = entries.filter(entry => entry.trim().length > 20);
    console.log(`📖 Split into ${filteredEntries.length} reference entries`);
    
    // Debug: show ALL entries without truncation
    console.log(`📖 ALL REFERENCE ENTRIES (${filteredEntries.length} total):`);
    console.log('='.repeat(80));
    filteredEntries.forEach((entry, index) => {
      console.log(`📖 ENTRY ${index + 1}:`);
      console.log('-'.repeat(40));
      console.log(entry);
      console.log('-'.repeat(40));
    });
    console.log('='.repeat(80));
    
    // Debug: show what patterns were found
    console.log(`📖 Author-year patterns found: ${splitPoints.length}`);
    
    return filteredEntries;
  }

  isReferenceStart(line) {
    // Check if line starts a new reference
    const patterns = [
      /^\d+\.\s+/,           // 1. Author...
      /^\[\d+\]\s+/,         // [1] Author...
      /^\(\d+\)\s+/,         // (1) Author...
      /^\d+\s+[A-Z]/,        // 1 Author...
      // APA style patterns - more flexible
      /^[A-Z][a-z]+,\s*[A-Z]\.\s*[A-Z]?\.?\s*\(\d{4}\)/,  // Smith, A. A. (2019) or Smith, A. (2019)
      /^[A-Z][a-z]+,\s*[A-Z]\.\s*\(\d{4}\)/,  // Smith, A. (2019)
      // More patterns for different reference formats
      /^[A-Z][a-z]+\s+[A-Z]\.\s*[A-Z]?\.?\s*\(\d{4}\)/,  // Smith A. A. (2019)
      /^[A-Z][a-z]+\s+\(\d{4}\)/,  // Smith (2019)
      // Look for author names followed by year in parentheses
      /^[A-Z][a-z]+.*\(\d{4}\)/,  // Any author name followed by (year)
    ];
    
    const isStart = patterns.some(pattern => pattern.test(line));
    if (isStart) {
      console.log(`📖 Reference start detected: "${line.substring(0, 50)}..."`);
    }
    return isStart;
  }

  parseReferenceEntry(entry, number) {
    console.log(`📖 Parsing reference ${number}: ${entry.substring(0, 100)}...`);
    
    const reference = {
      id: number,
      rawText: entry.trim(),
      type: 'unknown',
      authors: [],
      title: '',
      year: null,
      venue: '',
      doi: '',
      url: '',
      pages: '',
      volume: '',
      issue: '',
      normalized: ''
    };
    
    // Extract DOI
    const doiMatch = entry.match(/\b(10\.\d{4,}\/[^\s]+)/);
    if (doiMatch) {
      reference.doi = doiMatch[1];
    }
    
    // Extract URL
    const urlMatch = entry.match(/https?:\/\/[^\s]+/);
    if (urlMatch) {
      reference.url = urlMatch[0];
    }
    
    // Extract year
    const yearMatch = entry.match(/\b(19|20)\d{2}\b/);
    if (yearMatch) {
      reference.year = parseInt(yearMatch[0]);
      console.log(`📖 Found year: ${reference.year} in reference ${number}`);
    } else {
      console.log(`📖 No year found in reference ${number}: ${entry.substring(0, 50)}...`);
    }
    
    // Parse based on format
    if (this.isAPAFormat(entry)) {
      this.parseAPAFormat(entry, reference);
    } else if (this.isAuthorYearFormat(entry)) {
      this.parseAuthorYearFormat(entry, reference);
    } else if (this.isNumberedFormat(entry)) {
      this.parseNumberedFormat(entry, reference);
    } else if (this.isSuperscriptFormat(entry)) {
      this.parseSuperscriptFormat(entry, reference);
    } else {
      // Fallback: try to extract basic info from any reference format
      this.parseGenericFormat(entry, reference);
    }
    
    // Normalize to canonical form
    reference.normalized = this.normalizeReference(reference);
    
    console.log(`📖 Parsed reference ${number}: ${reference.authors.join(', ')} (${reference.year})`);
    console.log(`📖 Reference ${number} raw text: ${reference.rawText.substring(0, 100)}...`);
    
    return reference;
  }

  parseGenericFormat(entry, reference) {
    reference.type = 'generic';
    
    // Try to extract author from the beginning of the entry
    // Look for patterns like "Author, A. A. (Year)" or "Author A. A. (Year)"
    const authorPatterns = [
      /^([A-Z][a-z]+,\s*[A-Z]\.\s*[A-Z]?\.?\s*\(\d{4}\))/,  // Smith, A. A. (2019)
      /^([A-Z][a-z]+\s+[A-Z]\.\s*[A-Z]?\.?\s*\(\d{4}\))/,  // Smith A. A. (2019)
      /^([A-Z][a-z]+,\s*[A-Z]\.\s*\(\d{4}\))/,  // Smith, A. (2019)
      /^([A-Z][a-z]+\s+[A-Z]\.\s*\(\d{4}\))/,  // Smith A. (2019)
      /^([A-Z][a-z]+\s+\(\d{4}\))/,  // Smith (2019)
      /^([A-Z][a-z]+)/  // Just the last name
    ];
    
    for (const pattern of authorPatterns) {
      const authorMatch = entry.match(pattern);
      if (authorMatch) {
        reference.authors = [authorMatch[1].trim()];
        break;
      }
    }
    
    // Try to extract title (usually after author, before year)
    const titlePatterns = [
      /^[A-Z][a-z]+.*?\.\s*(.+?)\s*\(\d{4}\)/,  // After author name
      /^[A-Z][a-z]+.*?\.\s*(.+?)\s*\(\d{4}\)/,  // After author name with initials
      /^[A-Z][a-z]+.*?\.\s*(.+?)\s*\(\d{4}\)/   // After author name with year
    ];
    
    for (const pattern of titlePatterns) {
      const titleMatch = entry.match(pattern);
      if (titleMatch) {
        reference.title = titleMatch[1].trim();
        break;
      }
    }
    
    // If no title found, try to extract from the beginning
    if (!reference.title) {
      const titleMatch = entry.match(/^[A-Z][a-z]+.*?\.\s*(.+?)(?:\s*\(\d{4}\)|$)/);
      if (titleMatch) {
        reference.title = titleMatch[1].trim();
      }
    }
  }

  isAPAFormat(entry) {
    // Check for APA format: Author, A. A. (Year). Title...
    return /^[A-Z][a-z]+,\s*[A-Z]\.\s*[A-Z]\.?\s*\(\d{4}\)/.test(entry.trim());
  }

  isAuthorYearFormat(entry) {
    // Check for (Author, Year) pattern
    return /\([A-Z][a-z]+,\s*\d{4}\)/.test(entry);
  }

  isNumberedFormat(entry) {
    // Check for [1], 1., (1) patterns
    return /^(\d+\.|\[\d+\]|\(\d+\))/.test(entry.trim());
  }

  isSuperscriptFormat(entry) {
    // Check for superscript numbers
    return /^[¹²³⁴⁵⁶⁷⁸⁹⁰]+/.test(entry.trim());
  }

  parseAuthorYearFormat(entry, reference) {
    reference.type = 'author_year';
    
    // Extract authors from (Author, Year) pattern
    const authorMatches = entry.match(/\(([^,]+),\s*(\d{4})\)/g);
    if (authorMatches) {
      authorMatches.forEach(match => {
        const authorYear = match.match(/\(([^,]+),\s*(\d{4})\)/);
        if (authorYear) {
          reference.authors.push(authorYear[1].trim());
          if (!reference.year) {
            reference.year = parseInt(authorYear[2]);
          }
        }
      });
    }
    
    // Extract title (usually before the first author-year)
    const titleMatch = entry.match(/^(.+?)(?:\s*\([A-Z][a-z]+,\s*\d{4}\))/);
    if (titleMatch) {
      reference.title = titleMatch[1].trim();
    }
  }

  parseAPAFormat(entry, reference) {
    reference.type = 'apa';
    
    // APA format: Author, A. A. (Year). Title. Journal, Volume(Issue), pages.
    const apaMatch = entry.match(/^([A-Z][a-z]+),\s*([A-Z]\.\s*[A-Z]\.?)\s*\((\d{4})\)\.\s*(.+?)(?:\.|$)/);
    if (apaMatch) {
      reference.authors = [apaMatch[1] + ', ' + apaMatch[2].trim()];
      reference.year = parseInt(apaMatch[3]);
      reference.title = apaMatch[4].trim();
      
      // Extract journal and venue information
      const journalMatch = entry.match(/\.\s*([^,]+),\s*(\d+)(?:\(([^)]+)\))?/);
      if (journalMatch) {
        reference.venue = journalMatch[1].trim();
        reference.volume = journalMatch[2];
        if (journalMatch[3]) {
          reference.issue = journalMatch[3];
        }
      }
      
      // Extract pages
      const pagesMatch = entry.match(/(\d+)-(\d+)/);
      if (pagesMatch) {
        reference.pages = pagesMatch[0];
      }
    }
  }

  parseNumberedFormat(entry, reference) {
    reference.type = 'numbered';
    
    // Remove numbering
    const cleanEntry = entry.replace(/^(\d+\.|\[\d+\]|\(\d+\))\s*/, '');
    
    // Extract authors (usually at the beginning)
    const authorMatch = cleanEntry.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/);
    if (authorMatch) {
      reference.authors = [authorMatch[1].trim()];
    }
    
    // Extract title (usually after authors, before year)
    const titleMatch = cleanEntry.match(/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s+(.+?)\s+\(\d{4}\)/);
    if (titleMatch) {
      reference.title = titleMatch[1].trim();
    }
  }

  parseSuperscriptFormat(entry, reference) {
    reference.type = 'superscript';
    
    // Remove superscript numbers
    const cleanEntry = entry.replace(/^[¹²³⁴⁵⁶⁷⁸⁹⁰]+\s*/, '');
    
    // Similar parsing to numbered format
    this.parseNumberedFormat(cleanEntry, reference);
  }

  normalizeReference(reference) {
    // Create a normalized version for matching
    const parts = [];
    
    if (reference.authors.length > 0) {
      parts.push(reference.authors[0].toLowerCase());
    }
    
    if (reference.year) {
      parts.push(reference.year.toString());
    }
    
    if (reference.title) {
      parts.push(reference.title.toLowerCase().substring(0, 50));
    }
    
    return parts.join(' ');
  }

  /**
   * Step 4: Callout Detection
   * Detect various callout formats with false positive filtering
   */
  detectCallouts(text) {
    console.log('🔍 Detecting callouts...');
    
    const callouts = [];
    
    // Regex patterns for different callout formats
    const patterns = [
      // Parenthetical author-year format: (Smith, 2019), (Smith & Jones, 2019)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*,\s*\d{4})\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[0].match(/\d{4}/)[0])
        })
      },
      
      // Narrative author-year format: Smith (2019), Jones & Smith (2019)
      {
        regex: /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)*)\s+\((\d{4})\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[2])
        })
      },
      
      // More flexible parenthetical patterns with suffixes: (Smith, 2019a)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*,\s*\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[0].match(/\d{4}/)[0])
        })
      },
      
      // Et al. parenthetical format: (Smith et al., 2019)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.,\s*(\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: [match[1].trim()],
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // Et al. narrative format: Smith et al. (2019)
      {
        regex: /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.\s+\((\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: [match[1].trim()],
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // Multiple citations in one parenthesis: (Smith, 2019; Jones, 2020)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*,\s*\d{4}[a-z]?(?:\s*;\s*[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*,\s*\d{4}[a-z]?)*)\)/g,
        type: 'author_year',
        extract: (match) => {
          // Split by semicolon and process each citation
          const citations = match[1].split(/\s*;\s*/);
          const results = [];
          citations.forEach(citation => {
            const yearMatch = citation.match(/\d{4}/);
            if (yearMatch) {
              const year = parseInt(yearMatch[0]);
              const authorPart = citation.replace(/,\s*\d{4}[a-z]?/, '');
              const authors = authorPart.split(/\s+&\s+/).map(a => a.trim());
              results.push({ authors, year });
            }
          });
          return results.length > 0 ? results[0] : { authors: [], year: null }; // Return first for now
        }
      },
      
      // Author-year without comma: (Smith 2019)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*\s+\d{4})\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].replace(/\s+\d{4}$/, '').split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[0].match(/\d{4}/)[0])
        })
      },
      
      // Numbered format: [12], [12-14], [12,15]
      {
        regex: /\[(\d+(?:[-,\s]*\d+)*)\]/g,
        type: 'numbered',
        extract: (match) => ({
          numbers: match[1].split(/[-,\s]+/).map(n => parseInt(n.trim())).filter(n => !isNaN(n))
        })
      },
      
      // Superscript format: ¹², ³⁴
      {
        regex: /[¹²³⁴⁵⁶⁷⁸⁹⁰]+/g,
        type: 'superscript',
        extract: (match) => ({
          numbers: this.superscriptToNumbers(match[0])
        })
      }
    ];
    
    patterns.forEach(pattern => {
      const matches = [...text.matchAll(pattern.regex)];
      console.log(`🔍 Found ${matches.length} ${pattern.type} callouts`);
      
      matches.forEach(match => {
        const callout = {
          text: match[0],
          type: pattern.type,
          position: match.index,
          context: this.getCalloutContext(text, match.index),
          ...pattern.extract(match)
        };
        
        console.log(`🔍 Callout: "${callout.text}" at position ${callout.position}`);
        
        // Filter false positives
        if (this.isValidCallout(callout)) {
          console.log(`✅ Valid callout: "${callout.text}"`);
          callouts.push(callout);
        } else {
          console.log(`❌ Invalid callout: "${callout.text}"`);
        }
      });
    });
    
    console.log(`🔍 Total valid callouts: ${callouts.length}`);
    return callouts;
  }

  superscriptToNumbers(superscript) {
    const superscriptMap = {
      '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5,
      '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9, '⁰': 0
    };
    
    return superscript.split('').map(char => superscriptMap[char]).filter(n => n !== undefined);
  }

  getCalloutContext(text, position) {
    const contextStart = Math.max(0, position - 100);
    const contextEnd = Math.min(text.length, position + 100);
    return text.substring(contextStart, contextEnd);
  }

  isValidCallout(callout) {
    // Filter false positives
    const falsePositivePatterns = [
      /p\s*=\s*\.\d+/,  // p = .05
      /\[kg\]/,         // [kg]
      /\[Eq\.\s*\d+\]/, // [Eq. 3]
      /\[\d+\s*mm\]/,   // [12 mm]
      /\[\d+\s*cm\]/,   // [12 cm]
      /\[\d+\s*%\]/,    // [12%]
    ];
    
    return !falsePositivePatterns.some(pattern => pattern.test(callout.text));
  }

  /**
   * Step 5: Callout-Reference Matching
   * Match callouts to references with exact and fuzzy matching
   */
  matchCalloutsToReferences(callouts, references) {
    console.log('🔗 Matching callouts to references...');
    
    const matchedCitations = [];
    
    callouts.forEach(callout => {
      const matches = this.findReferenceMatches(callout, references);
      if (matches.length > 0) {
        matchedCitations.push({
          callout: callout,
          references: matches,
          confidence: this.calculateMatchConfidence(callout, matches)
        });
      }
    });
    
    return matchedCitations;
  }

  findReferenceMatches(callout, references) {
    const matches = [];
    
    if (callout.type === 'author_year') {
      matches.push(...this.matchAuthorYearCallout(callout, references));
    } else if (callout.type === 'numbered') {
      matches.push(...this.matchNumberedCallout(callout, references));
    } else if (callout.type === 'superscript') {
      matches.push(...this.matchSuperscriptCallout(callout, references));
    }
    
    return matches;
  }

  matchAuthorYearCallout(callout, references) {
    const matches = [];
    
    console.log(`🔍 Matching callout: ${callout.text} (year: ${callout.year})`);
    
    references.forEach(ref => {
      if (ref.year && Math.abs(ref.year - callout.year) <= 1) {
        // Year tolerance of ±1
        let authorMatch = false;
        
        // If reference has authors, try to match them
        if (ref.authors.length > 0) {
          authorMatch = callout.authors.some(calloutAuthor => 
            ref.authors.some(refAuthor => {
              const match = this.fuzzyMatch(calloutAuthor, refAuthor);
              return match;
            })
          );
        } else {
          // If no authors extracted, try to match callout authors to reference text
          const referenceText = ref.rawText.toLowerCase();
          const calloutText = callout.text.toLowerCase();
          
          // Check if callout authors appear in reference text
          authorMatch = callout.authors.some(author => {
            const authorInText = referenceText.includes(author.toLowerCase());
            return authorInText;
          });
        }
        
        if (authorMatch) {
          console.log(`✅ Found match: ${ref.authors.join(', ')} (${ref.year})`);
          matches.push(ref);
        }
      }
    });
    
    console.log(`🔍 Found ${matches.length} matches for callout: ${callout.text}`);
    return matches;
  }

  matchNumberedCallout(callout, references) {
    const matches = [];
    
    callout.numbers.forEach(number => {
      const ref = references.find(r => r.id === number);
      if (ref) {
        matches.push(ref);
      }
    });
    
    return matches;
  }

  matchSuperscriptCallout(callout, references) {
    // Similar to numbered matching
    return this.matchNumberedCallout(callout, references);
  }

  fuzzyMatch(str1, str2) {
    // Simple Levenshtein distance for OCR noise tolerance
    const s1 = str1.toLowerCase().trim();
    const s2 = str2.toLowerCase().trim();
    
    // Exact match first
    if (s1 === s2) return true;
    
    // Check if one contains the other (for partial matches)
    if (s1.includes(s2) || s2.includes(s1)) return true;
    
    // Check for common author name variations
    const s1Parts = s1.split(/\s+/);
    const s2Parts = s2.split(/\s+/);
    
    // If both have multiple parts, check if any part matches
    if (s1Parts.length > 1 && s2Parts.length > 1) {
      const hasCommonPart = s1Parts.some(part1 => 
        s2Parts.some(part2 => part1 === part2)
      );
      if (hasCommonPart) return true;
    }
    
    // Levenshtein distance check
    const distance = this.levenshteinDistance(s1, s2);
    const maxLength = Math.max(s1.length, s2.length);
    const similarity = 1 - (distance / maxLength);
    
    console.log(`🔍 Fuzzy match: "${s1}" vs "${s2}" = ${similarity.toFixed(2)} (distance: ${distance})`);
    return similarity > 0.6; // 60% similarity threshold
  }

  levenshteinDistance(str1, str2) {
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

  calculateMatchConfidence(callout, matches) {
    if (matches.length === 0) return 0;
    
    let confidence = 0.5; // Base confidence
    
    // Exact match bonus
    if (callout.type === 'numbered' && matches.length === 1) {
      confidence += 0.3;
    }
    
    // Author-year match quality
    if (callout.type === 'author_year') {
      const exactAuthorMatch = matches.some(ref => 
        ref.authors.some(refAuthor => 
          callout.authors.some(calloutAuthor => 
            refAuthor.toLowerCase() === calloutAuthor.toLowerCase()
          )
        )
      );
      
      if (exactAuthorMatch) {
        confidence += 0.2;
      }
    }
    
    return Math.min(1.0, confidence);
  }

  /**
   * Step 6: Context Extraction
   * Extract scientific-aware context with validation
   */
  extractContexts(text, matchedCitations) {
    console.log('📝 Extracting contexts...');
    
    const citationsWithContext = [];
    
    matchedCitations.forEach(matchedCitation => {
      const context = this.extractCitationContext(text, matchedCitation);
      
      citationsWithContext.push({
        ...matchedCitation,
        context: context,
        contextConfidence: this.validateContext(context, matchedCitation.callout)
      });
    });
    
    return citationsWithContext;
  }

  extractCitationContext(text, matchedCitation) {
    const callout = matchedCitation.callout;
    const position = callout.position;
    
    // Tokenize sentences (scientific-aware)
    const sentences = this.tokenizeSentences(text);
    
    // Find sentence containing the callout
    const containingSentence = sentences.find(sentence => 
      sentence.start <= position && position <= sentence.end
    );
    
    if (containingSentence) {
      return containingSentence.text;
    }
    
    // Fallback: extract surrounding text
    const contextStart = Math.max(0, position - 200);
    const contextEnd = Math.min(text.length, position + 200);
    return text.substring(contextStart, contextEnd);
  }

  tokenizeSentences(text) {
    // Scientific-aware sentence tokenization
    const sentences = [];
    const sentenceEndings = /[.!?]+/g;
    let lastIndex = 0;
    let match;
    
    while ((match = sentenceEndings.exec(text)) !== null) {
      const sentence = text.substring(lastIndex, match.index + match[0].length);
      
      // Skip if it's a common abbreviation
      if (!this.isAbbreviation(sentence)) {
        sentences.push({
          text: sentence.trim(),
          start: lastIndex,
          end: match.index + match[0].length
        });
      }
      
      lastIndex = match.index + match[0].length;
    }
    
    // Add remaining text
    if (lastIndex < text.length) {
      sentences.push({
        text: text.substring(lastIndex).trim(),
        start: lastIndex,
        end: text.length
      });
    }
    
    return sentences;
  }

  isAbbreviation(sentence) {
    const abbreviations = [
      'et al.', 'Fig.', 'Table', 'Eq.', 'Ref.', 'Vol.', 'pp.', 'p.',
      'Dr.', 'Prof.', 'Inc.', 'Ltd.', 'Co.', 'Corp.'
    ];
    
    return abbreviations.some(abbr => sentence.includes(abbr));
  }

  validateContext(context, callout) {
    if (!context) return 0;
    
    let confidence = 0.5;
    
    // Check if context contains the callout
    if (context.includes(callout.text)) {
      confidence += 0.3;
    }
    
    // Check for scientific keywords
    const scientificKeywords = [
      'study', 'research', 'analysis', 'method', 'approach', 'result',
      'conclusion', 'finding', 'experiment', 'data', 'model', 'algorithm'
    ];
    
    const keywordCount = scientificKeywords.filter(keyword => 
      context.toLowerCase().includes(keyword)
    ).length;
    
    confidence += Math.min(0.2, keywordCount * 0.05);
    
    return Math.min(1.0, confidence);
  }
}

export default CitationExtractor;
