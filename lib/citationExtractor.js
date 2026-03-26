// New Citation Extraction System - Blueprint Implementation
// Reliable citations and context extraction with dual-track approach

import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractAuthorsFromReference, extractCleanTitle } from './utils/authorExtractor.js';
import {
  summarizeCalloutsByType,
  calloutMatchRate,
} from './extractionMetrics.js';

export class CitationExtractor {
  constructor(geminiApiKey) {
    this.geminiApiKey = geminiApiKey;
    this.gemini = geminiApiKey ? new GoogleGenerativeAI(geminiApiKey) : null;
  }

  /**
   * Main extraction pipeline following the new blueprint
   * @param {string} pdfText - Linear / search-friendly text (e.g. collapsed whitespace)
   * @param {object} paperMetadata
   * @param {{ referenceLayoutText?: string, footnoteReferenceData?: object }} [options]
   */
  async extractCitations(pdfText, paperMetadata = {}, options = {}) {
    console.log('🚀 Starting new citation extraction pipeline...');
    
    const refLayoutSource =
      (options.referenceLayoutText && String(options.referenceLayoutText)) || pdfText;

    // Step 1: PDF Normalization (in-text / callout track)
    const normalizedText = this.normalizePDFText(pdfText);
    console.log(`📄 Normalized PDF text: ${normalizedText.length} characters`);

    // Extra normalization for in-text citation detection only (keeps positions consistent
    // for detectCallouts + extractContexts).
    const calloutTrackText = this.normalizeCalloutTrackText(normalizedText);
    console.log(`📄 Callout-track text: ${calloutTrackText.length} characters`);

    // Softer normalization for bibliography layout
    const normalizedForRefs = this.normalizeReferenceLayoutText(refLayoutSource);
    console.log(`📄 Reference-layout text: ${normalizedForRefs.length} characters`);
    
    // Step 2: Reference Section Detection (prefer newline-preserving text)
    const referenceSection = this.detectReferenceSection(normalizedForRefs);
    if (!referenceSection) {
      throw new Error('No reference section found in document');
    }
    console.log(`📚 Reference section found: ${referenceSection.text.length} characters`);
    
    // Step 3: Reference Parsing
    let references = this.parseReferences(referenceSection.text);
    console.log(`📖 Parsed ${references.length} references`);

    references = this.mergeReferencesWithFootnotes(
      references,
      options.footnoteReferenceData
    );
    console.log(`📖 After footnote merge: ${references.length} references`);
    
    // Step 3.5: Format and log all reference entries
    this.logFormattedReferences(references);
    
    // Step 4: Callout Detection (uses reference list to gate numbered/superscript patterns)
    const callouts = this.detectCallouts(calloutTrackText, references);
    console.log(`🔍 Found ${callouts.length} callouts`);

    const calloutSummary = summarizeCalloutsByType(callouts);
    console.log(`📊 extractionMetrics.callouts: ${JSON.stringify(calloutSummary)}`);
    
    // Log all detected callouts for debugging
    console.log(`📝 ALL DETECTED CALLOUTS:`);
    callouts.forEach((callout, index) => {
      console.log(`   ${index + 1}. "${callout.text}" (${callout.type}) - Authors: ${callout.authors?.join(', ') || 'None'} - Year: ${callout.year || 'None'}`);
    });
    
    // Step 5: Callout-Reference Matching
    const matchedCitations = this.matchCalloutsToReferences(callouts, references);
    console.log(`🔗 Matched ${matchedCitations.length} citations`);

    const matchRate = calloutMatchRate(callouts.length, matchedCitations.length);
    console.log(
      `📊 extractionMetrics.matchRate: ${matchRate.toFixed(3)} (matched ${matchedCitations.length} / callouts ${callouts.length}, refs ${references.length})`
    );
    
    // Step 5.5: Reference Completeness Check
    this.checkReferenceCompleteness(callouts, references, matchedCitations);
    
    // Step 6: Context Extraction
    const citationsWithContext = this.extractContexts(calloutTrackText, matchedCitations);
    console.log(`📝 Added context to ${citationsWithContext.length} citations`);

    // Step 7: Return all parsed references, not only callout-matched ones.
    // This prevents large bibliographies from collapsing to only a handful of
    // in-text matched callouts (e.g., 134 refs parsed but only 9 returned).
    const completeCitations = this.buildCompleteCitationSet(references, citationsWithContext);
    console.log(
      `📚 Complete citation set: ${completeCitations.length} refs (${citationsWithContext.length} with in-text context)`
    );
    
    return completeCitations;
  }

  buildCompleteCitationSet(references, matchedWithContext) {
    const bestByRefId = new Map();

    for (const item of matchedWithContext || []) {
      const refs = Array.isArray(item.references) ? item.references : [];
      for (const ref of refs) {
        if (!ref?.id) continue;
        const existing = bestByRefId.get(ref.id);
        const candidateScore = item.contextConfidence || item.confidence || 0;
        const existingScore = existing?.contextConfidence || existing?.confidence || 0;
        if (!existing || candidateScore > existingScore) {
          bestByRefId.set(ref.id, {
            ...item,
            references: [ref], // keep one canonical ref per citation entry
          });
        }
      }
    }

    const complete = [];
    for (const ref of references || []) {
      const matched = bestByRefId.get(ref.id);
      if (matched) {
        complete.push(matched);
        continue;
      }

      complete.push({
        callout: null,
        references: [ref],
        confidence: 0.2,
        context: '',
        contextConfidence: 0,
      });
    }

    return complete;
  }

  /**
   * Preserve newlines for reference blocks; still merge broken hyphenation and strip noisy headers.
   */
  normalizeReferenceLayoutText(text) {
    if (!text || typeof text !== 'string') return '';
    let normalized = text.replace(/\r\n/g, '\n');
    normalized = normalized.replace(/(\w+)-\s*\n\s*(\w+)/g, '$1$2');
    const headerFooterPatterns = [
      /^.*?©.*?$/gm,
      /^.*?DOI:.*?$/gm,
      /^.*?arXiv:.*?$/gm,
      /^\s*\d+\s*$/gm,
    ];
    headerFooterPatterns.forEach((pattern) => {
      normalized = normalized.replace(pattern, '');
    });
    normalized = normalized.replace(/\n{4,}/g, '\n\n\n');
    if (normalized.length < text.length * 0.5) {
      return text.replace(/\r\n/g, '\n').trim();
    }
    return normalized.trim();
  }

  /**
   * When position-aware footnotes exist, merge or replace sparse parsed refs.
   */
  mergeReferencesWithFootnotes(references, footnoteReferenceData) {
    if (!footnoteReferenceData?.section || typeof footnoteReferenceData.section !== 'string') {
      return references;
    }
    let fnRefs = [];
    try {
      fnRefs = this.parseReferences(footnoteReferenceData.section);
    } catch {
      return references;
    }
    if (fnRefs.length === 0) {
      return references;
    }

    const byId = new Map();
    for (const r of references) {
      byId.set(r.id, r);
    }
    for (const r of fnRefs) {
      const existing = byId.get(r.id);
      const fnLen = (r.rawText || '').length;
      const exLen = (existing?.rawText || '').length;
      if (!existing || fnLen > exLen * 1.15 || exLen < 40) {
        byId.set(r.id, { ...r, sourceFootnote: true });
      }
    }
    const merged = Array.from(byId.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v);

    if (references.length === 0) {
      console.log(`📎 Using ${merged.length} references from position-aware footnotes only`);
      return merged;
    }
    return merged;
  }

  shouldUseNumberedCalloutPatterns(references) {
    const refs = references || [];
    if (refs.length < 2) return false;
    let numberedLike = 0;
    for (const r of refs) {
      if (r.type === 'numbered' || r.type === 'superscript') {
        numberedLike++;
        continue;
      }
      const raw = (r.rawText || '').trim();
      if (
        /^\[\d+\]\s/.test(raw) ||
        /^\d+\.\s+[A-Za-z]/.test(raw)
      ) {
        numberedLike++;
      }
    }
    return numberedLike / refs.length >= 0.35;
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
   * Normalization dedicated to in-text citation / callout detection.
   * Does not invent text — only repairs common PDF extraction artifacts so regexes match.
   */
  normalizeCalloutTrackText(text) {
    if (!text || typeof text !== "string") return "";
    let s = text.replace(/\r\n/g, "\n");
    // Merge line-broken hyphenation (again, in case upstream missed wrapped lines)
    s = s.replace(/(\w+)-\s*\n\s*(\w+)/g, "$1$2");
    // Collapse whitespace but keep single spaces for word boundaries
    s = s.replace(/\s+/g, " ");
    // Tighten spaces around commas inside parentheses (common PDF artifact)
    s = s.replace(/\(\s+/g, "(");
    s = s.replace(/\s+\)/g, ")");
    s = s.replace(/\s*,\s*/g, ", ");
    // Normalize fancy apostrophes for surname matching
    s = s.replace(/[\u2018\u2019\u201A\u2032]/g, "'");
    return s.trim();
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
    
    // Section boundary keywords to find end of references
    const sectionBoundaryKeywords = [
      'appendix', 'appendices', 'annex', 'annexes',
      'supplement', 'supplements', 'supplementary material', 'supplementary materials',
      'supplementary information', 'supporting information',
      'code snippets', 'a code snippets',
      'acknowledgments', 'acknowledgements', 'notes',
      'glossary', 'index', 'about the authors', 'author information',
      'methods', 'materials and methods', 'protocol', 'protocols'
    ];
    
    // DOI cluster detection
    const doiPattern = /\b(10\.\d{4,}\/[^\s]+)/g;
    const doiMatches = [...text.matchAll(doiPattern)];
    console.log(`🔍 Found ${doiMatches.length} DOIs`);
    
    // Author-year density detection (more flexible patterns)
    const authorYearPatterns = [
      // Parenthetical patterns
      /\([A-Z][a-z]+,\s*\d{4}\)/g,  // (Smith, 2019)
      /\([A-Z][a-z]+\s+&\s+[A-Z][a-z]+,\s*\d{4}\)/g,  // (Smith & Jones, 2019)
      /\([A-Z][a-z]+,\s*\d{4}[a-z]?\)/g,  // (Smith, 2019a)
      // Bracket patterns
      /\[[A-Z][a-z]+,\s*\d{4}\]/g,  // [Smith, 2019]
      /\[[A-Z][a-z]+\s+et\s+al\.,\s*\d{4}\]/g,  // [Smith et al., 2019]
      /\[[A-Z][a-z]+\s+et\s+al\.\s+\d{4}\]/g,  // [Smith et al. 2019]
      /\[[A-Z][a-z]+\s+&\s+[A-Z][a-z]+,\s*\d{4}\]/g,  // [Smith & Jones, 2019]
    ];
    
    let authorYearMatches = [];
    authorYearPatterns.forEach(pattern => {
      authorYearMatches.push(...[...text.matchAll(pattern)]);
    });
    console.log(`🔍 Found ${authorYearMatches.length} author-year patterns`);
    
    // Find reference section candidates
    const candidates = [];
    
    // Method 1: Keyword-based detection with section boundaries
    referenceKeywords.forEach(keyword => {
      const regex = new RegExp(`(?:\n|^)\\s*${keyword}\\s*(?:\n|$)`, 'i');
      const match = text.search(regex);
      if (match !== -1) {
        console.log(`✅ Found keyword "${keyword}" at position ${match}`);
        
        // Find the end of the reference section by looking for the next section
        // AFTER the reference heading (not globally from the document start).
        let referenceEnd = text.length;
        for (const boundaryKeyword of sectionBoundaryKeywords) {
          const boundaryRegex = new RegExp(`(?:\n|^)\\s*${boundaryKeyword}\\s*(?:\n|$)`, 'i');
          const searchStart = Math.max(0, match + keyword.length);
          const relativeMatch = text.slice(searchStart).search(boundaryRegex);
          if (relativeMatch !== -1) {
            const absoluteMatch = searchStart + relativeMatch;
            referenceEnd = Math.min(referenceEnd, absoluteMatch);
            console.log(`🔍 Found section boundary "${boundaryKeyword}" at position ${absoluteMatch}`);
          }
        }
        
        candidates.push({
          start: match,
          end: referenceEnd,
          method: 'keyword_with_boundaries',
          keyword: keyword,
          confidence: 0.9
        });
      }
    });
    
    // Method 2: DOI cluster detection
    if (doiMatches.length >= 2) { // Lowered threshold
      const firstDoi = doiMatches[0].index;
      const lastDoi = doiMatches[doiMatches.length - 1].index;
      const clusterStart = Math.max(0, firstDoi - 500); // Increased range
      // Don't limit the end - go to the end of the document to capture all references
      const clusterEnd = text.length;
      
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
      // Don't limit the end - go to the end of the document to capture all references
      const densityEnd = text.length;
      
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
      // Don't limit the end - go to the end of the document to capture all references
      const apaEnd = text.length;
      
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
      // Fallback: last 30% of document, but ensure we get the full reference section
      const fallbackStart = Math.floor(text.length * 0.7);
      console.log(`📚 Fallback: Using text from position ${fallbackStart} to end (${text.length - fallbackStart} chars)`);
      return {
        text: text.substring(fallbackStart),
        start: fallbackStart,
        end: text.length,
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
    // Use the detected end boundary if available, otherwise go to end of document
    const referenceEnd = bestCandidate.end || text.length;
    
    console.log(`✅ Selected reference section: ${bestCandidate.method} (confidence: ${bestCandidate.confidence})`);
    console.log(`📚 Reference section: ${referenceStart} to ${referenceEnd} (${referenceEnd - referenceStart} chars)`);
    if (bestCandidate.end) {
      console.log(`📚 Using detected section boundaries to avoid including non-reference content`);
    } else {
      console.log(`📚 No end boundary detected, using full document length`);
    }
    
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
   * Step 3.5: Format and log all reference entries
   * Display references in the format: title, author, url (if exists or else journal name), year
   */
  logFormattedReferences(references) {
    console.log(`\n📚 FORMATTED REFERENCE ENTRIES:`);
    console.log(`📖 Total references: ${references.length}`);
    console.log(`📝 Format: title, author, url (if exists or else journal name), year`);
    console.log(`================================================================================`);
    
    references.forEach((ref, index) => {
      // Create paper object for our improved extraction utilities
      const paperObject = {
        title: ref.rawText,
        authors: ref.authors || [],
        rawText: ref.rawText
      };
      
      // Extract title using our improved title extraction utility
      let title = extractCleanTitle(paperObject);
      if (title.length > 100) {
        title = title.substring(0, 100) + '...';
      }
      
      // Extract authors using our improved author extraction utility
      const extractedAuthors = extractAuthorsFromReference(paperObject);
      const authors = extractedAuthors.join(', ');
      
      // Extract URL or journal name
      let urlOrJournal = 'Unknown Source';
      if (ref.url) {
        urlOrJournal = ref.url;
      } else if (ref.doi) {
        urlOrJournal = `https://doi.org/${ref.doi}`;
      } else if (ref.venue) {
        urlOrJournal = ref.venue;
      } else if (ref.rawText) {
        // Try to extract journal name from raw text as fallback
        const journalMatch = ref.rawText.match(/(Journal of [^,]+|Proceedings of [^,]+|Conference on [^,]+|[A-Z][a-z]+ [A-Z][a-z]+)/);
        if (journalMatch) {
          urlOrJournal = journalMatch[1];
        }
      }
      
      // Extract year
      const year = ref.year || 'Unknown Year';
      
      // Log the formatted reference
      console.log(`${index + 1}. ${title}`);
      console.log(`   Authors: ${authors}`);
      console.log(`   Source: ${urlOrJournal}`);
      console.log(`   Year: ${year}`);
      console.log(`   ---`);
    });
    
    console.log(`================================================================================`);
    console.log(`✅ Formatted ${references.length} reference entries\n`);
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
    
    // Extract all authors for each reference (for frontend display)
    references.forEach((ref, index) => {
      ref.allAuthors = this.extractAllAuthors(ref.rawText);
    });

    // Log the parsed references for debugging
    console.log(`📚 PARSED REFERENCES DEBUG:`);
    console.log(`📖 Total parsed references: ${references.length}`);
    if (references.length > 0) {
      console.log(`📝 ALL PARSED REFERENCES:`);
      references.forEach((ref, index) => {
        // Extract first author from the raw text for display
        let firstAuthor = 'Unknown';
        
        if (ref.rawText) {
          // Debug: Log the raw text for problematic references
          if (ref.rawText.includes('Khalsa') || ref.rawText.includes('Trevisan') || ref.rawText.includes('Gaigg')) {
            console.log(` Raw text for reference ${index + 1}: ${ref.rawText.substring(0, 200)}...`);
          }
          
          // Method 1: Look for the very first word that looks like a last name
          const words = ref.rawText.trim().split(/\s+/);
          for (const word of words) {
            // Clean the word (remove punctuation)
            const cleanWord = word.replace(/[.,;:!?()[\]{}]/g, '');
            if (cleanWord.match(/^[A-Z][a-z]+$/) && cleanWord.length > 2) {
              firstAuthor = cleanWord;
              break;
            }
          }
          
          // Method 2: Special handling for known problematic references (override if needed)
          if (ref.rawText.includes('Khalsa, S. S.,') && ref.rawText.includes('Zucker, N.')) {
            firstAuthor = 'Khalsa';
          } else if (ref.rawText.includes('Trevisan, D. A.,') && ref.rawText.includes('McPartland, J. C.')) {
            firstAuthor = 'Trevisan';
          } else if (ref.rawText.includes('Gaigg, S. B.,') && ref.rawText.includes('Bird, G.')) {
            firstAuthor = 'Gaigg';
          } else if (ref.rawText.includes('Krystal, J. H.,') && ref.rawText.includes('Cicchetti, D. V.')) {
            firstAuthor = 'Krystal';
          } else if (ref.rawText.includes('Kosten, T. R.,') && ref.rawText.includes('Dan, E.')) {
            firstAuthor = 'Kosten';
          }
          
          // Method 3: Look for pattern like "Author, A. A.," at the beginning
          const authorPattern = ref.rawText.match(/^([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*/);
          if (authorPattern && authorPattern[1]) {
            firstAuthor = authorPattern[1].trim();
          }
          
          // Debug: Log what we extracted
          if (ref.rawText.includes('Khalsa') || ref.rawText.includes('Trevisan') || ref.rawText.includes('Gaigg')) {
            console.log(` Extracted first author: "${firstAuthor}" for reference ${index + 1}`);
          }
        }
        
        const titleDisplay = ref.title && ref.title.length > 0 ? ref.title.substring(0, 80) : 'No title extracted';
        const allAuthorsDisplay = ref.allAuthors && ref.allAuthors.length > 0 ? ref.allAuthors.join(', ') : 'No authors';
        console.log(`   ${index + 1}. ${firstAuthor} (${ref.year}) - "${titleDisplay}${ref.title && ref.title.length > 80 ? '...' : ''}"`);
        console.log(`       Authors: ${allAuthorsDisplay}`);
      });
    } else {
      console.log(`❌ No references were successfully parsed`);
    }
    
    return references;
  }

  splitReferenceEntries(text) {
    console.log('📖 Splitting reference entries...');
    let working = (text || '').replace(/\r\n/g, '\n');
    working = working.replace(/^\s*references\s*$/im, '').trim();

    // Cut non-reference tail blocks that frequently appear after bibliography.
    working = this.trimNonReferenceTail(working);

    const lines = working
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const entries = [];
    let current = '';

    const hasYear = (s) => /\b(19|20)\d{2}[a-z]?\b/.test(s);

    for (const line of lines) {
      // Important heuristic:
      // Many wrapped author lists contain continuation lines that also look like
      // "Surname, X." starts. Only open a new entry once the current entry has a year.
      const startsNewReference =
        this.isReferenceStart(line) && (!current || hasYear(current));

      if (startsNewReference) {
        if (current.length > 20) {
          entries.push(current.trim());
        }
        current = line;
      } else {
        current = current ? `${current} ${line}` : line;
      }
    }

    if (current.length > 20) {
      entries.push(current.trim());
    }

    const cleaned = entries
      .map((entry) =>
        entry
          .replace(/\s+/g, ' ')
          .replace(/^\s*\d+\s*[.)]\s*/, '')
          .trim()
      )
      .filter((entry) => entry.length > 20);

    console.log(`📖 Successfully split into ${cleaned.length} reference entries`);
    return cleaned;
  }

  trimNonReferenceTail(text) {
    const boundaryPatterns = [
      /\n\s*annex(?:es)?\s+\d+[:\s]/i,
      /\n\s*appendix(?:es)?\b/i,
      /\n\s*checklist\b/i,
      /\n\s*\d+\.\s*for all authors\b/i,
      /\n\s*[a-z]\s*training details and additional results\b/i,
      /\n\s*supplement(?:ary)?(?:\s+materials?)?\b/i,
      /\n\s*materials?\s+and\s+methods\b/i,
      /\n\s*protocol(?:s)?\b/i,
      /\n\s*acknowledg(?:e)?ments?\b/i,
    ];

    let cut = text.length;
    for (const pattern of boundaryPatterns) {
      const m = text.match(pattern);
      if (m && typeof m.index === 'number' && m.index > 0) {
        cut = Math.min(cut, m.index);
      }
    }

    return text.slice(0, cut).trim();
  }

  isReferenceStart(line) {
    // Check if line starts a new reference
    const patterns = [
      /^\d+\.\s+/,           // 1. Author...
      /^\[\d+\]\s+/,         // [1] Author...
      /^\(\d+\)\s+/,         // (1) Author...
      /^\d+\s+[A-Z]/,        // 1 Author...
      // Yearless author-line starts commonly seen in wrapped bibliographies.
      // Example: "Doench, J.G., N. Fusi, ..."
      /^[A-Z][A-Za-z'’.-]+,\s*(?:[A-Z]\.\s*){1,3}/,
      // APA style patterns - more flexible
      /^[A-Z][a-z]+,\s*[A-Z]\.\s*[A-Z]?\.?\s*\(\d{4}\)/,  // Smith, A. A. (2019) or Smith, A. (2019)
      /^[A-Z][a-z]+,\s*[A-Z]\.\s*\(\d{4}\)/,  // Smith, A. (2019)
      // Common bibliography style without parentheses: "Smith, A. ... 2019."
      /^[A-Z][A-Za-z'’.-]+,\s+.*\b(19|20)\d{2}[a-z]?\.\s*/,
      // More patterns for different reference formats
      /^[A-Z][a-z]+\s+[A-Z]\.\s*[A-Z]?\.?\s*\(\d{4}\)/,  // Smith A. A. (2019)
      /^[A-Z][a-z]+\s+\(\d{4}\)/,  // Smith (2019)
      // Look for author names followed by year in parentheses
      /^[A-Z][a-z]+.*\(\d{4}\)/,  // Any author name followed by (year)
      // Full-name bibliography starts (e.g., "Guillaume Lample, ... 2019.")
      /^(?=.{18,})(?:[A-Z][A-Za-z'’.-]+\s+){1,6}[A-Z][A-Za-z'’.-]+(?:,|\.)\s+.*\b(19|20)\d{2}[a-z]?\b/,
      // Two-token lead + year near end (e.g., "Matt Mahoney. ... 2006.")
      /^(?=.{18,})[A-Z][A-Za-z'’.-]+\s+[A-Z][A-Za-z'’.-]+\.\s+.*\b(19|20)\d{2}[a-z]?\b/,
      // arXiv-style yearless refs still often have clear author lead
      /^(?=.{18,})(?:[A-Z][A-Za-z'’.-]+\s+){1,6}[A-Z][A-Za-z'’.-]+(?:,|\.)\s+.*\barXiv\b/i,
    ];

    // Reject boilerplate/questionnaire lines that mimic numbered references.
    const isBoilerplate =
      /^(?:\d+\.\s*)?(?:for all authors|if you are|did you|have you read)\b/i.test(line) ||
      /^(?:table|figure)\s+\d+[:.]/i.test(line);
    const isStart = !isBoilerplate && patterns.some(pattern => pattern.test(line));
    if (isStart) {
      console.log(`📖 Reference start detected: "${line.substring(0, 50)}..."`);
    }
    return isStart;
  }

  parseReferenceEntry(entry, number) {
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
    
    // Debug: Log entries that contain target authors
    if (entry.includes('Khalsa') || entry.includes('Trevisan') || entry.includes('Gaigg') || entry.includes('Krystal') || entry.includes('Kosten')) {
      console.log(` Parsing reference ${number} with target author: ${entry.substring(0, 100)}...`);
    }
    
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

    return reference;
  }

  parseGenericFormat(entry, reference) {
    reference.type = 'generic';
    const badLeadWords = new Set([
      'about', 'applying', 'proceedings', 'journal', 'frontiers', 'management',
      'philosophy', 'oxford', 'in', 'the', 'design', 'surveillance', 'towards',
      'relationship', 'open', 'session', 'safety', 'ethics', 'labour', 'worker',
      'centered', 'reasonable', 'markets', 'psychological', 'personal'
    ]);
    
    // Prefer robust author extractor; avoid naive first-word fallback that creates
    // noisy authors like "Markets", "About", etc.
    const extractedAuthors = extractAuthorsFromReference({
      title: entry,
      rawText: entry,
      authors: reference.authors
    });
    if (Array.isArray(extractedAuthors) && extractedAuthors.length > 0) {
      const cleaned = extractedAuthors
        .map(a => String(a || '').trim())
        .filter(a => a && a !== 'Unknown Author')
        .filter(a => !badLeadWords.has(a.toLowerCase()));
      if (cleaned.length > 0) {
        reference.authors = cleaned;
      }
    }

    // Conservative fallback: only accept clear "Surname, X." lead patterns.
    if (!reference.authors || reference.authors.length === 0) {
      const firstAuthorMatch = entry.match(/^([A-Z][a-z]{2,}),\s*[A-Z]\./);
      if (firstAuthorMatch) {
        reference.authors = [firstAuthorMatch[1].trim()];
      } else {
        reference.authors = ['Unknown Author'];
      }
    }
    
    if (!reference.authors || reference.authors.length === 0) {
      reference.authors = ['Unknown Author'];
    }
    
    // Extract title with better patterns
    this.extractTitle(entry, reference);
  }

  extractTitle(entry, reference) {
    // Clean the entry first
    let cleanEntry = entry.trim();
    
    // Remove DOI/URL patterns that might interfere
    cleanEntry = cleanEntry.replace(/https?:\/\/[^\s]+/g, '');
    cleanEntry = cleanEntry.replace(/doi[^\s]+/gi, '');
    cleanEntry = cleanEntry.replace(/10\.\d{4,}\/[^\s]+/g, '');
    
    // Pattern 1: Author, A. A. (Year). Title. Journal...
    const apaPattern = /^[A-Z][a-z]+(?:,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*\s*\(\d{4}\)\.\s*(.+?)(?:\.\s*[A-Z]|$)/;
    const apaMatch = cleanEntry.match(apaPattern);
    if (apaMatch && apaMatch[1]) {
      reference.title = apaMatch[1].trim();
      return;
    }
    
    // Pattern 2: Author, A. A., & Author, B. B. (Year). Title. Journal...
    const multiAuthorPattern = /^[A-Z][a-z]+(?:,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*(?:,\s*&\s*[A-Z][a-z]+(?:,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*)*\s*\(\d{4}\)\.\s*(.+?)(?:\.\s*[A-Z]|$)/;
    const multiAuthorMatch = cleanEntry.match(multiAuthorPattern);
    if (multiAuthorMatch && multiAuthorMatch[1]) {
      reference.title = multiAuthorMatch[1].trim();
      return;
    }
    
    // Pattern 3: Author, A. A. (Year). Title. - simpler version
    const simplePattern = /^[A-Z][a-z]+(?:,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*\s*\(\d{4}\)\.\s*(.+?)(?:\.|$)/;
    const simpleMatch = cleanEntry.match(simplePattern);
    if (simpleMatch && simpleMatch[1]) {
      reference.title = simpleMatch[1].trim();
      return;
    }
    
    // Pattern 4: Look for text between author info and journal/venue
    // Find the year pattern and extract what comes after it
    const yearMatch = cleanEntry.match(/\(\d{4}\)\.\s*(.+?)(?:\.\s*[A-Z][a-z]+\s*,|\.\s*[A-Z][a-z]+\s*\(\d{4}\)|$)/);
    if (yearMatch && yearMatch[1]) {
      const potentialTitle = yearMatch[1].trim();
      // Make sure it's not just a journal name (usually shorter and more specific)
      if (potentialTitle.length > 10 && !potentialTitle.match(/^[A-Z][a-z]+\s*\(\d{4}\)/)) {
        reference.title = potentialTitle;
        return;
      }
    }
    
    // Pattern 5: Look for text that starts with a capital letter after author info
    const authorEndMatch = cleanEntry.match(/^[A-Z][a-z]+(?:,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*\s*\(\d{4}\)\.\s*([A-Z][^.]{10,})/);
    if (authorEndMatch && authorEndMatch[1]) {
      reference.title = authorEndMatch[1].trim();
      return;
    }
    
    // Pattern 6: Fallback - look for the longest text segment that looks like a title
    const words = cleanEntry.split(/\s+/);
    let titleWords = [];
    let inTitle = false;
    
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      
      // Start collecting title after we see a year pattern
      if (word.match(/\(\d{4}\)/) && !inTitle) {
        inTitle = true;
        continue;
      }
      
      // Stop if we hit what looks like a journal name or venue
      if (inTitle && (word.match(/^[A-Z][a-z]+\s*\(\d{4}\)/) || 
                     word.match(/^[A-Z][a-z]+\s*,/) ||
                     word.match(/^[A-Z][a-z]+\s*\.$/))) {
        break;
      }
      
      if (inTitle && word.length > 0) {
        titleWords.push(word);
      }
    }
    
    if (titleWords.length > 0) {
      const potentialTitle = titleWords.join(' ').trim();
      if (potentialTitle.length > 10) {
        reference.title = potentialTitle;
        return;
      }
    }
    
    // Debug: Log if we couldn't extract a title
    if (entry.includes('Khalsa') || entry.includes('Trevisan') || entry.includes('Gaigg')) {
      console.log(` Could not extract title from: ${entry.substring(0, 150)}...`);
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
      // Extract just the last name for better matching
      reference.authors = [apaMatch[1].trim()];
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
  detectCallouts(text, references = []) {
    console.log('🔍 Detecting callouts...');
    
    const callouts = [];
    const useNumberedPatterns = this.shouldUseNumberedCalloutPatterns(references);
    if (useNumberedPatterns) {
      console.log('🔢 Numbered reference list detected — enabling [n] / superscript callout patterns');
    }
    
    // Regex patterns for different callout formats
    const patterns = [
      // Bracket author-year format: [Smith, 2019], [Smith & Jones, 2019]
      {
        regex: /\[([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*,\s*\d{4})\]/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[0].match(/\d{4}/)[0])
        })
      },
      
      // Bracket et al. format: [Smith et al., 2019]
      {
        regex: /\[([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.,\s*(\d{4}[a-z]?)\]/g,
        type: 'author_year',
        extract: (match) => ({
          authors: [match[1].trim()],
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // Bracket et al. format without comma: [Smith et al. 2019]
      {
        regex: /\[([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.\s+(\d{4}[a-z]?)\]/g,
        type: 'author_year',
        extract: (match) => ({
          authors: [match[1].trim()],
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // Bracket multiple authors format: [Smith, Jones, & Brown, 2019]
      {
        regex: /\[([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s*,\s*[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)*\s*,\s*&\s*[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*,\s*\d{4})\]/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s*,\s*&\s*/)[0].split(/\s*,\s*/).map(a => a.trim()),
          year: parseInt(match[0].match(/\d{4}/)[0])
        })
      },
      
      // Bracket author-year without comma: [Smith 2019]
      {
        regex: /\[([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*\s+\d{4}[a-z]?)\]/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].replace(/\s+\d{4}[a-z]?$/, '').split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[0].match(/\d{4}/)[0])
        })
      },
      
      // Parenthetical author-year format: (Smith, 2019), (Smith & Jones, 2019)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*),\s*(\d{4})\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[2])
        })
      },
      
      // Narrative author-year format: Smith (2019), Jones & Smith (2019)
      {
        regex: /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)*)\s+\((\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // More flexible parenthetical patterns with suffixes: (Smith, 2019a)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*),\s*(\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[2].match(/\d{4}/)[0])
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

      // Et al. parenthetical without comma before year: (Smith et al. 2019)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.\s+(\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: [match[1].trim()],
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // Et al. narrative format: Smith et al. (2019) - more flexible
      {
        regex: /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.\s*\((\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: [match[1].trim()],
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // Multiple citations in one parenthesis — requires ';' so single (Smith, 2019) is not captured here
      {
        regex: /\(([^)]*\d{4}[a-z]?[^)]*;\s*[^)]+)\)/g,
        type: 'author_year',
        extract: (match) => {
          const inner = match[1].trim();
          const parts = inner.split(/\s*;\s*/).map((p) => p.trim()).filter(Boolean);
          const segments = [];
          for (const part of parts) {
            const yearMatch = part.match(/\d{4}[a-z]?/);
            if (!yearMatch) continue;
            const year = parseInt(yearMatch[0].match(/\d{4}/)[0], 10);
            let authorPart = part.replace(/,\s*\d{4}[a-z]?\b.*$/, "").trim();
            const etAlOnly = authorPart.match(
              /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.?$/i
            );
            if (etAlOnly) {
              segments.push({
                authors: [etAlOnly[1].trim()],
                year,
                segmentText: part,
              });
              continue;
            }
            const authors = authorPart
              .split(/\s+&\s+/)
              .map((a) => a.trim())
              .filter(Boolean);
            if (authors.length) {
              segments.push({ authors, year, segmentText: part });
            }
          }
          return { _multi: true, segments };
        }
      },
      
      // Author-year without comma: (Smith 2019)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*\s+\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].replace(/\s+\d{4}[a-z]?$/, '').split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[0].match(/\d{4}/)[0])
        })
      },
      
      // Citations with additional text: (see Smith, 2019), (cf. Jones, 2020)
      {
        regex: /\((?:see|cf\.|e\.g\.|i\.e\.|also)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*),\s*(\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // Citations with et al. and additional text: (see Smith et al., 2019)
      {
        regex: /\((?:see|cf\.|e\.g\.|i\.e\.|also)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.,\s*(\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: [match[1].trim()],
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // Page number citations: (Smith, 2019, p. 123), (Jones, 2020, pp. 45-67)
      {
        regex: /\(([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+&\s+[A-Z][a-z]+)*),\s*(\d{4}[a-z]?),\s*pp?\.\s*\d+(?:-\d+)?\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+&\s+/).map(a => a.trim()),
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // Author-year with et al. in various formats
      {
        regex: /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.?\s*\((\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: [match[1].trim()],
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      },
      
      // More flexible author-year patterns
      {
        regex: /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s*\((\d{4}[a-z]?)\)/g,
        type: 'author_year',
        extract: (match) => ({
          authors: match[1].split(/\s+/).map(a => a.trim()),
          year: parseInt(match[2].match(/\d{4}/)[0])
        })
      }
    ];
    
    // Process only author-year patterns for APA style documents
    const authorYearPatterns = patterns.filter(p => p.type === 'author_year');
    
    console.log(`🔍 Processing ${authorYearPatterns.length} author-year patterns for APA style document`);
    
    authorYearPatterns.forEach(pattern => {
      const matches = [...text.matchAll(pattern.regex)];
      console.log(`🔍 Found ${matches.length} ${pattern.type} callouts`);
      
      matches.forEach(match => {
        const extracted = pattern.extract(match);
        const payloads = extracted._multi
          ? (extracted.segments || []).map((seg) => ({
              text: `(${seg.segmentText})`,
              type: pattern.type,
              position: match.index,
              context: this.getCalloutContext(text, match.index),
              authors: seg.authors,
              year: seg.year,
            }))
          : [
              {
                text: match[0],
                type: pattern.type,
                position: match.index,
                context: this.getCalloutContext(text, match.index),
                authors: extracted.authors,
                year: extracted.year,
              },
            ];

        payloads.forEach((callout) => {
          if (this.isValidCallout(callout)) {
            callouts.push(callout);
          }
        });
      });
    });

    if (useNumberedPatterns) {
      const numberedPatterns = [
        {
          regex: /\[(\d+(?:[-,\s]*\d+)*)\]/g,
          type: 'numbered',
          extract: (match) => ({
            numbers: match[1]
              .split(/[-,\s]+/)
              .map((n) => parseInt(n.trim(), 10))
              .filter((n) => !Number.isNaN(n)),
          }),
        },
        {
          regex: /[¹²³⁴⁵⁶⁷⁸⁹⁰]+/g,
          type: 'superscript',
          extract: (match) => ({
            numbers: this.superscriptToNumbers(match[0]),
          }),
        },
        {
          regex: /\^(\d+)/g,
          type: 'superscript',
          extract: (match) => ({
            numbers: [parseInt(match[1], 10)],
          }),
        },
      ];

      numberedPatterns.forEach((pattern) => {
        const matches = [...text.matchAll(pattern.regex)];
        console.log(`🔍 Found ${matches.length} ${pattern.type} (numbered-mode) callouts`);
        matches.forEach((match) => {
          const callout = {
            text: match[0],
            type: pattern.type,
            position: match.index,
            context: this.getCalloutContext(text, match.index),
            ...pattern.extract(match),
          };
          if (
            Array.isArray(callout.numbers) &&
            callout.numbers.length > 0 &&
            this.isValidCallout(callout)
          ) {
            callouts.push(callout);
          }
        });
      });
    }
    
    const deduped = this.deduplicateCallouts(callouts);
    console.log(`🔍 Total valid callouts: ${deduped.length} (raw ${callouts.length})`);
    return deduped;
  }

  /**
   * Same logical citation can be matched by overlapping patterns; keep one per (position, year, authors).
   */
  deduplicateCallouts(callouts) {
    const seen = new Set();
    const out = [];
    for (const c of callouts) {
      const authorKey = (c.authors || [])
        .map((a) => String(a || "").toLowerCase().trim())
        .sort()
        .join("|");
      const key = `${c.type}|${c.position}|${c.year}|${authorKey}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
    return out;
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

  /**
   * First-author token in callouts (et al. uses surname only).
   */
  isValidCalloutAuthorToken(author) {
    if (!author || typeof author !== "string") return false;
    const a = author.trim();
    if (/^[A-Z][a-z]{1,}$/.test(a)) return true;
    if (/^O'[A-Z][a-z]+$/.test(a)) return true;
    if (/^Mc[A-Z][a-z]+$/.test(a)) return true;
    if (/^Mac[A-Z][a-z]+$/.test(a)) return true;
    if (/^De\s+[A-Z][a-z]+$/.test(a)) return true;
    if (/^Van\s+[A-Z][a-z]+$/.test(a)) return true;
    if (/^[A-Z][a-z]+(?:-[A-Z][a-z]+)?$/.test(a)) return true;
    return false;
  }

  isValidCallout(callout) {
    const text = callout.text.toLowerCase();
    
    // For numbered patterns, be much more strict
    if (callout.type === 'numbered') {
      // Only allow numbered patterns that are clearly citations
      // Must be in brackets [1] or superscript format
      if (!callout.text.match(/^\[[\d\s,-]+\]$/) && !callout.text.match(/^[¹²³⁴⁵⁶⁷⁸⁹⁰]+$/) && !callout.text.match(/^\^\d+$/)) {
        return false;
      }
      
      if (/^\[0\]$/.test(callout.text)) {
        return false;
      }
    }
    
    // Filter false positives
    const falsePositivePatterns = [
      /p\s*=\s*\.\d+/,  // p = .05
      /\[kg\]/,         // [kg]
      /\[Eq\.\s*\d+\]/, // [Eq. 3]
      /\[\d+\s*mm\]/,   // [12 mm]
      /\[\d+\s*cm\]/,   // [12 cm]
      /\[\d+\s*%\]/,    // [12%]
      /\b\d+\.\s*[A-Z]/, // 1. Introduction (section headers)
      /\b\d+\.\s*\d+/,   // 1.2.3 (version numbers)
      /\b\d+\.\s*\d+\s*mm/, // 1.2 mm (measurements)
      /\b\d+\.\s*\d+\s*cm/, // 1.2 cm (measurements)
      /\b\d+\.\s*\d+\s*%/,  // 1.2% (percentages)
      /^\d+$/,          // Standalone numbers
      /^\d+\.$/,        // Numbers with period
      /^\d+\.\s*$/,     // Numbers with period and space
      /^\(\d+\)$/,      // Numbers in parentheses
      /^\d{4}\.$/,      // Years with period (2011.)
      /^\d{4}\s*$/,     // Years with space
      /^\d{3,4}\.$/,    // 3-4 digit numbers with period
      // Date-like patterns that are not citations
      /^\([A-Z][a-z]+\s+\d{4}\)$/,  // (March 2014), (July 2009), (June 1970)
      /^\([A-Z][a-z]+\s+[A-Z][a-z]+\s+\d{4}\)$/,  // (March 15 2014)
    ];
    
    if (falsePositivePatterns.some(pattern => pattern.test(callout.text))) {
      return false;
    }
    
    // Skip if it contains only journal/publication info (long titles with year)
    if (text.match(/^[a-z\s]+\(\d{4}\)$/) && text.length > 20) {
      return false;
    }
    
    // For author-year patterns, be more lenient but validate
    if (callout.type === 'author_year') {
      // Must have both authors and year
      if (!callout.authors || callout.authors.length === 0 || !callout.year) {
        return false;
      }
      
      if (!callout.authors.every((author) => this.isValidCalloutAuthorToken(author))) {
        return false;
      }
      
      // Year must be reasonable (1900-2030)
      if (callout.year < 1900 || callout.year > 2030) {
        return false;
      }
    }
    
    return true;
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
    
    references.forEach(ref => {
      // Keep year matching strict to avoid cross-linking nearby years.
      const yearMatch = ref.year && callout.year && ref.year === callout.year;
      
      if (yearMatch) {
        // Require at least one true surname match in author metadata or full reference text.
        const authorMatch = callout.authors.some((calloutAuthor) =>
          this.referenceHasAuthorSurname(ref, calloutAuthor)
        );
        
        if (authorMatch) {
          matches.push(ref);
        }
      }
    });
    
    // Debug: Log why some callouts don't match
    if (matches.length === 0 && callout.authors && callout.authors.length > 0) {
      const potentialMatches = references.filter(ref => 
        ref.year && callout.year && ref.year === callout.year
      );
      
      if (potentialMatches.length > 0) {
        console.log(` Callout "${callout.text}" (${callout.authors.join(', ')}, ${callout.year}) has ${potentialMatches.length} year matches but no author matches`);
        console.log(`   Potential refs: ${potentialMatches.slice(0, 2).map(r => `${r.authors.join(', ')} (${r.year})`).join(', ')}`);
        // Show the actual reference text for debugging
        potentialMatches.slice(0, 2).forEach((r, i) => {
          console.log(`   Ref ${i+1} text: ${r.rawText?.substring(0, 100)}...`);
        });
      }
    }
    
    return matches;
  }

  normalizeSurname(name) {
    return String(name || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z'’-]/g, '');
  }

  referenceHasAuthorSurname(ref, calloutAuthor) {
    const target = this.normalizeSurname(calloutAuthor);
    if (!target || target.length < 3) return false;

    const refAuthors = Array.isArray(ref?.authors) ? ref.authors : [];
    if (refAuthors.some((a) => this.fuzzyMatch(target, this.normalizeSurname(a)))) {
      return true;
    }

    const raw = String(ref?.rawText || '');
    if (!raw) return false;
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const boundary = new RegExp(`\\b${escaped}\\b`, 'i');
    return boundary.test(raw);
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
    
    // Special handling for et al. citations
    if (s1.includes('et al') || s2.includes('et al')) {
      return this.matchEtAlCitation(s1, s2);
    }
    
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
    
    // Check for single character differences (common OCR errors)
    if (s1.length === s2.length && s1.length > 3) {
      let differences = 0;
      for (let i = 0; i < s1.length; i++) {
        if (s1[i] !== s2[i]) differences++;
      }
      if (differences <= 1) return true; // Allow 1 character difference
    }
    
    // Levenshtein distance check
    const distance = this.levenshteinDistance(s1, s2);
    const maxLength = Math.max(s1.length, s2.length);
    const similarity = 1 - (distance / maxLength);
    
    return similarity > 0.5; // 50% similarity threshold (more lenient for OCR errors)
  }

  matchEtAlCitation(calloutAuthor, refAuthor) {
    // Extract first author from et al. citation
    const etAlMatch = calloutAuthor.match(/^([a-z]+)\s+et\s+al/);
    if (!etAlMatch) return false;
    
    const firstAuthor = etAlMatch[1];
    
    // Extract first author from reference
    const refFirstAuthor = refAuthor.split(/\s*,\s*/)[0].toLowerCase();
    
    // Check if first authors match
    if (firstAuthor === refFirstAuthor) {
      return true;
    }
    
    // Check for partial match (e.g., "krystal" vs "krystal, j.")
    if (refFirstAuthor.startsWith(firstAuthor) || firstAuthor.startsWith(refFirstAuthor)) {
      return true;
    }
    
    return false;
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
    const containingSentenceIndex = sentences.findIndex(sentence => 
      sentence.start <= position && position <= sentence.end
    );
    
    if (containingSentenceIndex !== -1) {
      // Extract multiple sentences for better context (2 before, 2 after)
      const contextStart = Math.max(0, containingSentenceIndex - 2);
      const contextEnd = Math.min(sentences.length, containingSentenceIndex + 3);
      
      const contextSentences = sentences.slice(contextStart, contextEnd);
      const contextText = contextSentences.map(s => s.text).join(' ').trim();
      
      // Add reference information for better AI classification
      const referenceInfo = this.buildReferenceInfo(matchedCitation);
      
      return {
        text: contextText,
        reference: referenceInfo,
        callout: callout.text,
        position: position
      };
    }
    
    // Fallback: extract surrounding text with reference info
    const contextStart = Math.max(0, position - 300);
    const contextEnd = Math.min(text.length, position + 300);
    const contextText = text.substring(contextStart, contextEnd);
    const referenceInfo = this.buildReferenceInfo(matchedCitation);
    
    return {
      text: contextText,
      reference: referenceInfo,
      callout: callout.text,
      position: position
    };
  }

  buildReferenceInfo(matchedCitation) {
    const ref = matchedCitation.references[0]; // Get the first matched reference
    if (!ref) return null;
    
    return {
      authors: ref.authors?.join(', ') || 'Unknown',
      year: ref.year || 'Unknown',
      title: ref.title || 'Unknown',
      journal: ref.journal || 'Unknown',
      venue: ref.venue || 'Unknown'
    };
  }

  extractAllAuthors(rawText) {
    if (!rawText) return [];
    
    const authors = [];
    let cleanText = rawText.trim();
    
    // Remove DOI/URL patterns that might interfere
    cleanText = cleanText.replace(/https?:\/\/[^\s]+/g, '');
    cleanText = cleanText.replace(/doi[^\s]+/gi, '');
    cleanText = cleanText.replace(/10\.\d{4,}\/[^\s]+/g, '');
    
    // Pattern 1: Standard format - Author, A. A., Author, B. B., & Author, C. C. (Year)
    const standardPattern = /([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g;
    let match;
    while ((match = standardPattern.exec(cleanText)) !== null) {
      const authorName = match[1].trim();
      if (authorName && !authors.includes(authorName)) {
        authors.push(authorName);
      }
    }
    
    // Pattern 2: Handle "et al." cases - look for the main authors before "et al."
    const etAlPattern = /([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(?:,\s*[A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*,\s*et\s+al\./i;
    const etAlMatch = cleanText.match(etAlPattern);
    if (etAlMatch) {
      // Extract all authors before "et al."
      const beforeEtAl = etAlMatch[0].replace(/,\s*et\s+al\./i, '');
      const authorMatches = beforeEtAl.match(/([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g);
      if (authorMatches) {
        authorMatches.forEach(authorMatch => {
          const authorName = authorMatch.match(/([A-Z][a-z]+),/)[1].trim();
          if (authorName && !authors.includes(authorName)) {
            authors.push(authorName);
          }
        });
      }
    }
    
    // Pattern 3: Handle cases with "&" - Author, A. A. & Author, B. B. (Year)
    const ampersandPattern = /([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*&\s*([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g;
    while ((match = ampersandPattern.exec(cleanText)) !== null) {
      const author1 = match[1].trim();
      const author2 = match[2].trim();
      if (author1 && !authors.includes(author1)) authors.push(author1);
      if (author2 && !authors.includes(author2)) authors.push(author2);
    }
    
    // Pattern 4: Handle very long author lists - look for patterns like "Author, A. A., Author, B. B., Author, C. C., & Author, D. D."
    const longListPattern = /([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(?:,\s*[A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*,\s*&\s*([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g;
    while ((match = longListPattern.exec(cleanText)) !== null) {
      // Extract all authors from the long list
      const fullMatch = match[0];
      const individualAuthors = fullMatch.match(/([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g);
      if (individualAuthors) {
        individualAuthors.forEach(authorMatch => {
          const authorName = authorMatch.match(/([A-Z][a-z]+),/)[1].trim();
          if (authorName && !authors.includes(authorName)) {
            authors.push(authorName);
          }
        });
      }
    }
    
    // Pattern 5: Fallback - look for any capitalized words that look like author names
    if (authors.length === 0) {
      const words = cleanText.split(/\s+/);
      for (let i = 0; i < words.length; i++) {
        const word = words[i];
        // Look for pattern like "Author," or "Author." (with comma or period)
        if (word.match(/^[A-Z][a-z]+[,.]?$/)) {
          const authorName = word.replace(/[,.]/g, '').trim();
          if (authorName && authorName.length > 2 && !authors.includes(authorName)) {
            authors.push(authorName);
          }
        }
      }
    }
    
    // Remove duplicates and return
    return [...new Set(authors)].filter(author => author && author.length > 1);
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
    
    // Handle new context structure
    const contextText = typeof context === 'string' ? context : context.text;
    const referenceInfo = typeof context === 'object' ? context.reference : null;
    
    // Check if context contains the callout
    if (contextText && contextText.includes(callout.text)) {
      confidence += 0.3;
    }
    
    // Bonus for having reference information
    if (referenceInfo && referenceInfo.authors !== 'Unknown') {
      confidence += 0.2;
    }
    
    // Check for scientific keywords
    const scientificKeywords = [
      'study', 'research', 'analysis', 'method', 'approach', 'result',
      'conclusion', 'finding', 'experiment', 'data', 'model', 'algorithm',
      'background', 'methodology', 'comparison', 'critique', 'application',
      'builds_upon', 'supports', 'contradicts', 'extends', 'validates'
    ];
    
    const keywordCount = scientificKeywords.filter(keyword => 
      contextText && contextText.toLowerCase().includes(keyword)
    ).length;
    
    confidence += Math.min(0.2, keywordCount * 0.05);
    
    return Math.min(1.0, confidence);
  }

  checkReferenceCompleteness(callouts, references, matchedCitations) {
    console.log('🔍 Checking reference completeness...');
    
    const unmatchedCallouts = callouts.filter(callout => 
      !matchedCitations.some(citation => citation.callout === callout)
    );
    
    console.log(`📊 Reference Completeness Analysis:`);
    console.log(`   • Total callouts found: ${callouts.length}`);
    console.log(`   • Successfully matched: ${matchedCitations.length}`);
    console.log(`   • Unmatched callouts: ${unmatchedCallouts.length}`);
    
    if (unmatchedCallouts.length > 0) {
      console.log(`❌ Unmatched callouts:`);
      unmatchedCallouts.slice(0, 10).forEach((callout, index) => {
        console.log(`   ${index + 1}. "${callout.text}" (${callout.type}) - Authors: ${callout.authors?.join(', ') || 'None'} - Year: ${callout.year || 'None'}`);
      });
      
      if (unmatchedCallouts.length > 10) {
        console.log(`   ... and ${unmatchedCallouts.length - 10} more`);
      }
      
      // Check if unmatched callouts might be missing from references
      const potentialMissingRefs = this.findPotentialMissingReferences(unmatchedCallouts, references);
      if (potentialMissingRefs.length > 0) {
        console.log(`🔍 Potentially missing references:`);
        potentialMissingRefs.slice(0, 5).forEach((ref, index) => {
          console.log(`   ${index + 1}. "${ref}"`);
        });
      }
    }
  }

  findPotentialMissingReferences(unmatchedCallouts, references) {
    const potentialMissing = [];
    
    unmatchedCallouts.forEach(callout => {
      if (callout.authors && callout.authors.length > 0) {
        const firstAuthor = callout.authors[0].toLowerCase();
        
        // Check if this author exists in any reference
        const authorExists = references.some(ref => 
          ref.authors.some(refAuthor => 
            refAuthor.toLowerCase().includes(firstAuthor) || 
            firstAuthor.includes(refAuthor.toLowerCase())
          )
        );
        
        if (!authorExists) {
          potentialMissing.push(`${callout.authors.join(', ')} (${callout.year})`);
        }
      }
    });
    
    return potentialMissing;
  }
}

export default CitationExtractor;
