import { NextResponse } from 'next/server'
import { normalizePaperId } from '@/lib/paper_search/paperMetadataCache'
import { GoogleGenerativeAI } from "@google/generative-ai"
import pdf from 'pdf-parse/lib/pdf-parse.js'
import { analyzeCitationRelationshipBatch } from '@/lib/paper_search/geminiRelationshipAnalyzer.js'
import { SequentialCitationProcessor } from '@/lib/sequentialProcessor.js'
import PositionAwarePdfParser from '@/lib/positionAwarePdfParser.js'
import { uploadPDFToStorage } from '@/lib/storage'
import { resolveCitationMarker } from '@/lib/citationTreePayload.js'
import { isBoilerplateTitle, titleFromFilename } from '@/lib/pdfTitleUtils.js'

// Cloud Run Integration - Check if we should use Cloud Run service
const USE_CLOUD_RUN = process.env.USE_CLOUD_RUN === 'true';
const CLOUD_RUN_URL = process.env.CITATION_TREE_SERVICE_URL || 'https://citation-tree-service-gow2jtdvnq-uc.a.run.app';

/**
 * Dual-track PDF text: `linear` for in-text / UI (single-line friendly);
 * `withNewlines` preserves structure for reference-section detection and parsing.
 */
async function extractTextFromPDF(pdfBuffer) {
  console.log(`📃 Extracting text from PDF buffer (${pdfBuffer.byteLength} bytes)`);

  try {
    const data = await pdf(pdfBuffer);
    const extractedText = data.text;
    const pdfInfo = data.info && typeof data.info === 'object' ? data.info : {};

    console.log(`✅ Successfully extracted ${extractedText.length} characters of text from PDF`);

    const withNewlines = extractedText
      .replace(/\r\n/g, '\n')
      .replace(/\n{4,}/g, '\n\n\n')
      .trim();

    const linear = withNewlines
      .replace(/\s+/g, ' ')
      .replace(/\n\s*\n/g, '\n')
      .trim();

    console.log(`📄 Linear text: ${linear.length} chars; newline-preserving: ${withNewlines.length} chars`);
    return { linear, withNewlines, info: pdfInfo };

  } catch (error) {
    console.error(`❌ Error extracting text from PDF: ${error.message}`);
    return { linear: '', withNewlines: '', info: {} };
  }
}

/** Flatten extract-metadata link array into sidebar-friendly shape */
export function normalizePdfLinksForFrontend(metaLinks) {
  const urls = [];
  const dois = [];
  const arxivIds = [];
  if (!Array.isArray(metaLinks)) return { urls, dois, arxivIds };
  for (const item of metaLinks) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'url' && item.value) urls.push(item.value);
    if (item.type === 'doi' && item.value) dois.push(item.value);
    if (item.type === 'arxiv' && item.value) arxivIds.push(item.value);
  }
  return { urls, dois, arxivIds };
}

function extractArxivIdFromFilename(filename) {
  if (!filename || typeof filename !== 'string') return null;
  const base = filename.replace(/\.pdf$/i, '').trim();
  const m = base.match(/(\d{4}\.\d{4,5}(?:v\d+)?)/);
  return m ? m[1] : null;
}

/**
 * Same arXiv API path as non-upload papers — canonical title, authors, abstract, year.
 * @returns {Promise<{ title: string, authors: string[], abstract: string, year: number|null } | null>}
 */
export async function fetchArxivApiMetadata(arxivIdRaw) {
  if (!arxivIdRaw || typeof arxivIdRaw !== 'string') return null;
  const arxivId = arxivIdRaw.replace(/^arxiv:/i, '').trim();
  if (!/^\d{4}\.\d{4,5}(?:v\d+)?$/.test(arxivId)) return null;
  const metadataUrl = `http://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`;
  try {
    const metadataResponse = await fetch(metadataUrl, {
      signal: AbortSignal.timeout(12000),
    });
    if (!metadataResponse.ok) return null;
    const metadataXml = await metadataResponse.text();
    let title = '';
    const titleMatches = metadataXml.match(/<title[^>]*>(.*?)<\/title>/gs);
    if (titleMatches && titleMatches.length > 0) {
      const paperTitleMatch = titleMatches.length > 1 ? titleMatches[1] : titleMatches[0];
      if (paperTitleMatch) {
        title = paperTitleMatch
          .replace(/<\/?title[^>]*>/g, '')
          .replace(/^\s*arXiv:\d+\.\d+\s*/, '')
          .replace(/\s+/g, ' ')
          .trim();
      }
    }
    let abstract = '';
    const abstractMatch = metadataXml.match(/<summary[^>]*>(.*?)<\/summary>/s);
    if (abstractMatch) {
      abstract = abstractMatch[1].replace(/\s+/g, ' ').trim();
    }
    const authors = [];
    const authorMatches = metadataXml.match(/<name[^>]*>(.*?)<\/name>/g);
    if (authorMatches) {
      authorMatches.forEach((match) => {
        const name = match
          .replace(/<\/?name[^>]*>/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (name) authors.push(name);
      });
    }
    let year = null;
    const publishedMatch = metadataXml.match(/<published>(.*?)<\/published>/);
    if (publishedMatch) {
      year = new Date(publishedMatch[1]).getFullYear();
    }
    if (!title && authors.length === 0) return null;
    return { title, authors, abstract, year };
  } catch (e) {
    console.warn(`⚠️ fetchArxivApiMetadata failed: ${e.message}`);
    return null;
  }
}

// NEW: Extract metadata from PDF text
/** @param {{ pdfInfo?: Record<string, string> }} [options] */
export function extractMetadataFromPDFText(text, filename, options = {}) {
  console.log(`🔍 Extracting metadata from PDF text...`);

  const metadata = {
    title: '',
    authors: [],
    abstract: '',
    year: null,
    keywords: [],
    doi: null,
    venue: '',
    links: [] // Store any links found
  };

  try {
    const pdfInfo = options.pdfInfo || {};
    if (pdfInfo.Title) {
      const t = String(pdfInfo.Title).replace(/\s+/g, ' ').trim();
      const looksLikeId = /^[\d.]+v?\d*$/i.test(t) || /^\d{4}\.\d{4,5}/.test(t) || /^arXiv:\d{4}\.\d{4,5}/i.test(t);
      if (t.length > 8 && t.length < 500 && !looksLikeId && !isBoilerplateTitle(t)) {
        metadata.title = t;
        console.log(`📝 Title from PDF document metadata (info): ${metadata.title.substring(0, 80)}...`);
      }
    }
    if (pdfInfo.Author && (!metadata.authors || metadata.authors.length === 0)) {
      const raw = String(pdfInfo.Author);
      const parts = raw
        .split(/\s*(?:;|&| and )\s*/i)
        .flatMap((p) => p.split(','))
        .map((s) => s.trim())
        .filter((s) => s.length > 2 && s.length < 120);
      if (parts.length > 0) {
        metadata.authors = parts.slice(0, 20);
        console.log(`📝 Authors from PDF document metadata: ${metadata.authors.length}`);
      }
    }

    // Extract title - enhanced patterns for better detection
    const lines = text.split('\n').slice(0, 50); // First 50 lines for better coverage
    console.log(`🔍 Analyzing first ${lines.length} lines for title...`);

    // Enhanced title detection patterns
    const titlePatterns = [
      // Pattern 1: Academic paper titles (capitalized, multiple words)
      /^[A-Z][^.!?]*[.!?]$/,
      // Pattern 2: Title-like patterns without ending punctuation
      /^[A-Z][^.!?]{20,}[^.!?]$/,
      // Pattern 3: Multi-line titles that span multiple lines
      /^[A-Z][^.!?\n]{15,}$/
    ];

    for (let i = 0; i < lines.length && !metadata.title; i++) {
      const line = lines[i];
      const cleanLine = line.trim();

      // Skip empty lines or very short lines
      if (!cleanLine || cleanLine.length < 10) continue;

      console.log(`📄 Line ${i + 1}: "${cleanLine.substring(0, 80)}..."`);

      // Look for title patterns - enhanced detection
      if (cleanLine.length > 15 && cleanLine.length < 400) {
        // Check if it looks like a title
        const nonTitleWords = ['abstract', 'introduction', 'method', 'result', 'conclusion', 'reference', 'figure', 'table', 'author', 'email', 'university', 'department', 'keywords', 'keyword', 'summary', 'overview'];
        const hasNonTitleWords = nonTitleWords.some(word => cleanLine.toLowerCase().includes(word));

        // Title should start with capital letter and not contain problematic patterns
        const isEmailPattern = /@/.test(cleanLine);
        const isAuthorPattern = /university|department|college|institute|school|faculty/i.test(cleanLine);
        const isAbstractPattern = /^abstract/i.test(cleanLine);
        const isNumberPattern =
          /^\d+\.\d+/.test(cleanLine) || /^\d{4}\.\d{4,5}(?:v\d+)?$/.test(cleanLine.trim());
        const isArxivHeader = /^arXiv:\d{4}\.\d{4,5}/i.test(cleanLine) || /^\d{4}\.\d{4,5}v\d/i.test(cleanLine);
        const isPageNumber = /^\d+$/.test(cleanLine);
        const isHeaderFooter = /page\s*\d+|vol\.?\s*\d+|issue\s*\d+/i.test(cleanLine);
        // Skip sentences that start with transition/introductory phrases — these are from the abstract, not the title
        const isTransitionPhrase = /^(Unlike|Although|However|While|In this|In recent|Despite|Furthermore|Moreover|In contrast|Recently|This paper|We propose|We present|Our work|Previous|Current|To address|For this|The main|It is|Here we)/i.test(cleanLine);

        if (!hasNonTitleWords && !isEmailPattern && !isAuthorPattern && !isAbstractPattern && !isNumberPattern && !isArxivHeader && !isPageNumber && !isHeaderFooter && !isTransitionPhrase) {
          // Enhanced title validation
          const wordCount = cleanLine.split(/\s+/).length;
          const hasCapitalStart = /^[A-Z]/.test(cleanLine);

          // Check for academic title characteristics
          const hasAcademicWords = /\b(model|system|method|analysis|study|approach|framework|algorithm|network|learning|processing|detection|recognition|classification|prediction)\b/i.test(cleanLine);

          if (hasCapitalStart && (wordCount >= 3 || hasAcademicWords || cleanLine.length > 50)) {
            // Additional validation: should not be all caps (likely a header)
            const allCapsRatio = (cleanLine.match(/[A-Z]/g) || []).length / cleanLine.length;
            if (allCapsRatio < 0.8 && !isBoilerplateTitle(cleanLine)) { // Less than 80% caps
              metadata.title = cleanLine;
              console.log(`📝 Extracted title: ${metadata.title}`);
              break;
            }
          }
        }
      }
    }

    // Enhanced fallback: scan text up to the "Abstract" marker for a title-shaped line
    if (!metadata.title) {
      console.log(`🔍 No title found in line scan, trying pre-abstract region fallback...`);
      const preAbstract = text.split(/\bAbstract\b/i)[0] || text.substring(0, 400);
      const fallbackLines = preAbstract.split('\n').map(l => l.trim()).filter(l => l.length > 10);
      for (const line of fallbackLines.slice(0, 15)) {
        if (
          line.length >= 15 && line.length <= 220 &&
          /^[A-Z]/.test(line) &&
          !/^arXiv:/i.test(line) &&
          !/^\d{4}\.\d{4,5}/.test(line) &&
          !/^(Unlike|Although|However|While|In this|In recent|Despite|Furthermore|Moreover|The main|It is|We |This )/i.test(line) &&
          !/@/.test(line) &&
          !/university|department|college|institute/i.test(line) &&
          !isBoilerplateTitle(line)
        ) {
          const wordCount = line.split(/\s+/).length;
          if (wordCount >= 3 && wordCount <= 20) {
            metadata.title = line;
            console.log(`📝 Pre-abstract fallback title: ${metadata.title}`);
            break;
          }
        }
      }
    }

    if (!metadata.title) {
      const fromFilename = titleFromFilename(filename);
      if (fromFilename) {
        metadata.title = fromFilename;
        console.log(`📝 Title from filename fallback: ${metadata.title}`);
      }
    }

    // Enhanced author extraction - more conservative approach to avoid abstract confusion
    console.log(`🔍 Looking for authors in first 30 lines only...`);
    const authorLines = text.split('\n').slice(0, 30); // Reduced scope to avoid abstract content

    // More conservative author patterns - only look for clear author indicators
    const authorPatterns = [
      // Pattern 1: Full names with email addresses (Name (email@domain.com))
      /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+[A-Z]\.)*)\s*\([^)]*@[^)]*\)/g,
      // Pattern 2: Names followed by university/affiliation
      /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+[A-Z]\.)*)\s*[,\s]*[A-Z][a-z]+\s+(?:University|College|Institute|Department|School|Faculty)/gi,
      // Pattern 3: Academic affiliation patterns (University Name, Department)
      /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+[A-Z]\.)*)\s*[,\s]*Department\s+of\s+[A-Z][a-z]+/gi,
      // Pattern 4: Names in author lists with numbers (1. Author Name)
      /^\d+\.\s*([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20})*(?:\s+[A-Z]\.)*)/gm,
      // Pattern 5: Names with middle initials (First M. Last)
      /\b([A-Z][a-z]{1,20})\s+([A-Z]\.)\s+([A-Z][a-z]{1,20})\b/g
    ];

    const foundAuthors = new Set();

    for (let i = 0; i < authorLines.length; i++) {
      const line = authorLines[i].trim();

      // Skip empty lines or lines that are clearly not author sections
      if (!line || line.length < 3) continue;

      // More aggressive filtering to avoid abstract content
      const skipPatterns = [
        'abstract', 'introduction', 'keywords', 'figure', 'table', 'summary', 'overview',
        'method', 'result', 'conclusion', 'approach', 'system', 'model', 'algorithm',
        'analysis', 'study', 'research', 'paper', 'present', 'develop', 'investigate',
        'demonstrate', 'novel', 'effective', 'efficient', 'proposed', 'framework',
        'competition', 'laws', 'intellectual', 'property', 'legal', 'field', 'interrelation',
        'principles', 'complementary', 'yet', 'using', 'case', 'assistance', 'criterion',
        'experiences', 'derived', 'economies', 'interdisciplinary', 'balance', 'known',
        'promote', 'fair', 'http', 'www.', /^\d+\.\d+/, /^[A-Z][a-z]+\s+[A-Z][a-z]+\s+[A-Z][a-z]+/ // Avoid long academic phrases
      ];
      
      const shouldSkip = skipPatterns.some(pattern => {
        if (typeof pattern === 'string') return line.toLowerCase().includes(pattern);
        return pattern.test(line);
      });

      if (shouldSkip) continue;

      // Additional check: if line is too long, it's likely not an author line
      if (line.length > 100) continue;

      // Apply author patterns
      for (const pattern of authorPatterns) {
        let match;
        while ((match = pattern.exec(line)) !== null) {
          // Extract the author name (first captured group)
          const authorName = match[1] ? match[1].trim() : match[0].trim();

          // Strict validation for author names
          if (authorName.length >= 4 && authorName.length <= 50) {
            const nameParts = authorName.split(/\s+/);
            const hasValidStructure = nameParts.length >= 2 && nameParts.length <= 4 && nameParts.every(part => part.length >= 2);

            // Additional validation
            const hasNumbers = /\d/.test(authorName);
            const hasTooManyCaps = (authorName.match(/[A-Z]/g) || []).length > authorName.length * 0.4;
            const isCommonWord = ['the', 'and', 'for', 'with', 'from', 'this', 'that', 'have', 'been', 'were', 'will', 'can', 'may', 'using', 'case', 'with', 'assistance', 'from', 'this', 'criterion', 'experiences', 'derived', 'these', 'economies', 'interdisciplinary', 'balance', 'competition', 'laws', 'known', 'promote', 'fair'].includes(authorName.toLowerCase());
            const hasAcademicWords = /\b(paper|study|research|method|result|conclusion|approach|system|model|algorithm|analysis|propose|present|develop|investigate|demonstrate|novel|effective|efficient|proposed|framework|competition|laws|intellectual|property|legal|field|interrelation|principles|complementary|using|case|assistance|criterion|experiences|derived|economies|interdisciplinary|balance|known|promote|fair)\b/i.test(authorName);

            if (!hasNumbers && !hasTooManyCaps && !isCommonWord && !hasAcademicWords && hasValidStructure) {
              foundAuthors.add(authorName);
              console.log(`📝 Found author: ${authorName}`);
            }
          }
        }
      }
    }

    // Convert Set to Array and apply final filtering
    metadata.authors = Array.from(foundAuthors)
      .filter(author => {
        // Final quality checks
        const hasValidLength = author.length >= 4 && author.length <= 50;
        const hasAtLeastTwoWords = author.split(/\s+/).length >= 2;
        const noSpecialChars = /^[\w\s\.,\-']+$/.test(author); // Allow common name characters
        const noConsecutiveCaps = !/[A-Z]{3,}/.test(author); // Avoid abbreviations
        const notAbstractContent = !/\b(paper|study|research|method|result|conclusion|approach|system|model|algorithm|analysis|propose|present|develop|investigate|demonstrate|novel|effective|efficient|proposed|framework|competition|laws|intellectual|property|legal|field|interrelation|principles|complementary|using|case|assistance|criterion|experiences|derived|economies|interdisciplinary|balance|known|promote|fair)\b/i.test(author);

        return hasValidLength && hasAtLeastTwoWords && noSpecialChars && noConsecutiveCaps && notAbstractContent;
      })
      .slice(0, 8); // Reduced limit to 8 authors

    // If no authors found, explicitly set to empty array
    if (metadata.authors.length === 0) {
      metadata.authors = [];
      console.log(`📝 No authors found - setting to empty array`);
    } else {
      console.log(`📝 Extracted ${metadata.authors.length} authors: ${metadata.authors.join(', ')}`);
    }

    // Enhanced abstract extraction - multiple patterns and strategies
    console.log(`🔍 Looking for abstract section...`);

    const abstractPatterns = [
      // Pattern 1: Abstract followed by Introduction or Keywords
      /(?:^|\n)\s*abstract\s*[:\-]?\s*\n?\s*([^]*?)(?:\n\s*(?:introduction|keywords|key\s*words|1\.?\s*introduction|1\s+introduction|methods?|background)|\n\s*[A-Z][^a-z]{3,}|\n\s*\d+\.)/i,
      // Pattern 2: Abstract without section headers
      /(?:^|\n)\s*abstract\s*[:\-]?\s*\n?\s*([^]*?)(?:\n\s*(?:introduction|keywords|key\s*words)|\n\s*[A-Z][^a-z]{3,})/i,
      // Pattern 3: Abstract at the beginning of document
      /^([^]*?)(?:\n\s*(?:introduction|keywords|key\s*words|1\.?\s*introduction)|\n\s*[A-Z][^a-z]{3,})/i,
      // Pattern 4: Summary or Overview sections
      /(?:^|\n)\s*(?:summary|overview)\s*[:\-]?\s*\n?\s*([^]*?)(?:\n\s*(?:introduction|keywords)|\n\s*[A-Z][^a-z]{3,})/i,
      // Pattern 5: Abstract in different languages
      /(?:^|\n)\s*(?:abstract|résumé|zusammenfassung|resumen)\s*[:\-]?\s*\n?\s*([^]*?)(?:\n\s*(?:introduction|keywords)|\n\s*[A-Z][^a-z]{3,})/i
    ];

    let foundAbstract = false;

    for (const pattern of abstractPatterns) {
      if (foundAbstract) break;

      const match = text.match(pattern);
      if (match && match[1]) {
        let abstract = match[1]
          .replace(/\s+/g, ' ')
          .trim();

        // Enhanced cleaning
        abstract = abstract.replace(/^abstract\s*[:\-]?\s*/i, ''); // Remove "Abstract:" prefix
        abstract = abstract.replace(/^(summary|overview|résumé|zusammenfassung|resumen)\s*[:\-]?\s*/i, '');
        abstract = abstract.replace(/\n\s*\n/g, ' '); // Replace multiple newlines with space
        abstract = abstract.replace(/\s*\n\s*/g, ' '); // Replace single newlines with space

        // Validate abstract content
        if (abstract.length > 100 && abstract.length < 3000) {
          // Check if it contains academic/abstract-like content
          const academicIndicators = ['paper', 'study', 'research', 'method', 'result', 'conclusion', 'approach', 'system', 'model', 'algorithm', 'analysis', 'propose', 'present', 'develop', 'investigate', 'demonstrate'];
          const hasAcademicContent = academicIndicators.some(word => abstract.toLowerCase().includes(word));

          // Avoid sections that are clearly not abstracts
          const nonAbstractIndicators = ['figure', 'table', 'equation', 'proof', 'theorem', 'lemma', 'definition', 'acknowledgment', 'reference'];
          const hasNonAbstractContent = nonAbstractIndicators.some(word => abstract.toLowerCase().includes(word));

          if (hasAcademicContent && !hasNonAbstractContent) {
            metadata.abstract = abstract.substring(0, 1500); // Increased limit for better abstracts
            console.log(`📝 Extracted abstract (${metadata.abstract.length} chars): ${metadata.abstract.substring(0, 120)}...`);
            foundAbstract = true;
          }
        }
      }
    }

    // Enhanced fallback abstract extraction
    if (!metadata.abstract) {
      console.log(`🔍 No abstract found with standard patterns, trying enhanced fallback approach...`);

      // Strategy 1: Look for substantial paragraphs in the first part of the document
      const firstPortion = text.substring(0, 3000); // First 3000 characters
      const paragraphs = firstPortion.split(/\n\s*\n/).filter(p => p.trim().length > 200);

      for (const paragraph of paragraphs) {
        const cleanParagraph = paragraph.trim();

        if (cleanParagraph.length > 200 && cleanParagraph.length < 2000) {
          // Enhanced validation for abstract-like content
          const academicWords = ['paper', 'study', 'research', 'method', 'result', 'conclusion', 'approach', 'system', 'model', 'algorithm', 'analysis', 'propose', 'present', 'develop', 'investigate', 'demonstrate', 'novel', 'effective', 'efficient', 'proposed'];
          const hasAcademicWords = academicWords.some(word => cleanParagraph.toLowerCase().includes(word));

          // Avoid non-abstract content
          const skipWords = ['@', 'university', 'department', 'introduction', 'figure', 'table', 'equation', 'proof', 'acknowledgment', 'reference', 'bibliography'];
          const shouldSkip = skipWords.some(word => cleanParagraph.toLowerCase().includes(word));

          if (hasAcademicWords && !shouldSkip && /^[A-Z]/.test(cleanParagraph)) {
            metadata.abstract = cleanParagraph.substring(0, 1500);
            console.log(`📝 Enhanced fallback abstract found (${metadata.abstract.length} chars): ${metadata.abstract.substring(0, 120)}...`);
            foundAbstract = true;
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
      /(?:^|\n)\s*([A-Z][^.!?]*?)\s*\d{4}/g,
      /(?:^|\n)\s*([A-Z][^.!?]*?)\s*\d{4}\s*:/g // Journal Name 2020:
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

    // Enhanced link extraction - URLs, DOIs, arXiv IDs
    console.log(`🔗 Extracting links from PDF text...`);

    // Extract URLs
    const urlPatterns = [
      /https?:\/\/[^\s<>"']+/gi,
      /www\.[^\s<>"']+/gi,
      /arxiv\.org\/(?:abs|pdf)\/[^\s<>"']+/gi
    ];

    const foundUrls = new Set();
    for (const pattern of urlPatterns) {
      const matches = [...text.matchAll(pattern)];
      for (const match of matches) {
        const url = match[0].trim();
        if (url.length > 10 && url.length < 500) {
          foundUrls.add(url);
        }
      }
    }

    // Extract DOIs
    const doiPatterns = [
      /doi:\s*([^\s\n]+)/gi,
      /doi\.org\/([^\s\n]+)/gi,
      /(?:DOI|doi):\s*([^\s\n]+)/gi,
      /10\.\d{4,5}\/[^\s\n]+/g // DOI format starting with 10.
    ];

    const foundDois = new Set();
    for (const pattern of doiPatterns) {
      const matches = [...text.matchAll(pattern)];
      for (const match of matches) {
        const doi = match[1] || match[0];
        const cleanDoi = doi.replace(/[.,;]$/, '').trim();
        if (cleanDoi.length > 10 && cleanDoi.length < 100) {
          foundDois.add(cleanDoi);
          // Also store in metadata.doi if not already set
          if (!metadata.doi) {
            metadata.doi = cleanDoi;
          }
        }
      }
    }

    // Extract arXiv IDs
    const arxivPatterns = [
      /arxiv:?\s*(\d{4}\.\d{4,5}(?:v\d+)?)/gi,
      /arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/gi,
      /(\d{4}\.\d{4,5}(?:v\d+)?)/g // Just the ID pattern
    ];

    const foundArxivIds = new Set();
    for (const pattern of arxivPatterns) {
      const matches = [...text.matchAll(pattern)];
      for (const match of matches) {
        const arxivId = match[1] || match[0];
        if (/^\d{4}\.\d{4,5}(?:v\d+)?$/.test(arxivId)) {
          foundArxivIds.add(arxivId);
        }
      }
    }

    // Store extracted links in metadata
    metadata.links = [
      ...Array.from(foundUrls).map(url => ({ type: 'url', value: url })),
      ...Array.from(foundDois).map(doi => ({ type: 'doi', value: doi })),
      ...Array.from(foundArxivIds).map(id => ({ type: 'arxiv', value: id, url: `https://arxiv.org/abs/${id}` }))
    ];

    console.log(`🔗 Extracted ${metadata.links.length} links:`, {
      urls: foundUrls.size,
      dois: foundDois.size,
      arxivIds: foundArxivIds.size
    });

    console.log(`✅ Metadata extraction complete:`, {
      title: metadata.title ? 'Found' : 'Not found',
      authors: metadata.authors.length,
      abstract: metadata.abstract ? 'Found' : 'Not found',
      year: metadata.year || 'Not found',
      doi: metadata.doi || 'Not found',
      venue: metadata.venue || 'Not found',
      links: metadata.links.length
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
  // ENHANCED: More comprehensive patterns for reference section detection
  const referencePatterns = [
    // High priority patterns - most likely to be reference sections
    { pattern: /(?:\n|^)\s*(?:REFERENCES?|Bibliography|BIBLIOGRAPHY|References Cited|Literature Cited)\s*(?:\n|$)/i, priority: 15 },
    { pattern: /(?:\n|^)\s*(?:References|Bibliography)\s*\[1\]/i, priority: 14 }, // References [1] pattern
    { pattern: /(?:\n|^)\s*1\.\s*\[1\]/i, priority: 13 }, // 1. [1] pattern
    { pattern: /(?:\n|^)\s*\d+\.?\s*(?:REFERENCES?|Bibliography)\s*(?:\n|$)/i, priority: 12 },
    { pattern: /(?:\n|^)\s*(?:REFERENCES?|Bibliography)\s*[:\.]\s*(?:\n|$)/i, priority: 11 },

    // Medium priority patterns
    { pattern: /(?:\n|^)\s*\[1\]\s+[A-Z]/i, priority: 9 }, // First citation pattern
    { pattern: /(?:\n|^)\s*1\.\s+[A-Z]/i, priority: 8 }, // 1. Author pattern
    { pattern: /(?:\n|^)\s*(?:REFERENCES?|Bibliography)\s*List\s*(?:\n|$)/i, priority: 7 },

    // Lower priority patterns - could be false positives
    { pattern: /(?:\n|^)\s*Citations?\s*(?:\n|$)/i, priority: 5 },
    { pattern: /(?:\n|^)\s*Works Cited\s*(?:\n|$)/i, priority: 5 },

    // Additional patterns for different formats
    { pattern: /(?:\n|^)\s*R\s*e\s*f\s*e\s*r\s*e\s*n\s*c\s*e\s*s?\s*(?:\n|$)/i, priority: 6 }, // Spaced out "REFERENCES"
    { pattern: /(?:\n|^)\s*B\s*i\s*b\s*l\s*i\s*o\s*g\s*r\s*a\s*p\s*h\s*y\s*(?:\n|$)/i, priority: 6 }, // Spaced out "BIBLIOGRAPHY"

    // International variations
    { pattern: /(?:\n|^)\s*(?:LITERATUR|Literatur|Bibliografie|Bibliographie)\s*(?:\n|$)/i, priority: 8 }, // German, Dutch, French
    { pattern: /(?:\n|^)\s*(?:REFERENCIAS|Referências)\s*(?:\n|$)/i, priority: 8 }, // Spanish, Portuguese
    { pattern: /(?:\n|^)\s*(?:СПИСОК ЛИТЕРАТУРЫ|ЛИТЕРАТУРА)\s*(?:\n|$)/i, priority: 8 }, // Russian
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
  const lines = text.split('\n').slice(0, 150); // Check first 150 lines for better coverage
  let validCount = 0;
  let consecutiveValidLines = 0;
  const maxConsecutiveValid = 5; // Require at least 5 consecutive valid citation lines

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length < 15) continue;

    // Enhanced validation for citation lines
    const hasCitationNumber = /\[\d+\]/.test(trimmed) || /^\d+\./.test(trimmed) || /^\d+\)\s/.test(trimmed);
    const hasAuthorPattern = /[A-Z][a-z]+(?:\s+[A-Z][a-z]*\.?)*/i.test(trimmed);
    const hasYear = /\b(19|20)\d{2}\b/.test(trimmed);
    const hasTitleIndicators = /"[^"]*"|'[^']*'/.test(trimmed) || /\b[A-Z][^.!?]*[.!?]$/.test(trimmed);
    const hasAcademicKeywords = /\b(vol|pp|no|issue|journal|conference|proceedings|transactions|letters|review)\b/i.test(trimmed);

    // Exclude lines that are clearly not citations
    const notMathFormula = !/^[^a-zA-Z]*[\d\s\+\-\*\/\(\)\[\]∞∈∆∇∑∏∫≤≥≈≠⊗⊕⟨⟩α β γ δ ε θ λ μ π σ φ ψ ω=<>]+[^a-zA-Z]*$/.test(trimmed);
    const notHeaderFooter = !/\b(page|fig|table|equation|section|chapter)\b/i.test(trimmed);
    const notEmailUrl = !/@|http|www\.|\.com|\.org|\.edu/i.test(trimmed);

    // A line is considered a valid citation if it has:
    // 1. A citation number OR
    // 2. Author pattern + (year OR title indicators OR academic keywords)
    const isValidCitation = (
      (hasCitationNumber && (hasAuthorPattern || hasYear || hasTitleIndicators)) ||
      (!hasCitationNumber && hasAuthorPattern && (hasYear || hasTitleIndicators || hasAcademicKeywords))
    ) && notMathFormula && notHeaderFooter && notEmailUrl;

    if (isValidCitation) {
      validCount++;
      consecutiveValidLines++;

      // If we have enough consecutive valid lines, this is likely a reference section
      if (consecutiveValidLines >= maxConsecutiveValid) {
        console.log(`✅ Found ${consecutiveValidLines} consecutive valid citation lines - likely reference section`);
        return validCount;
      }
    } else {
      // Reset consecutive counter if we hit a non-citation line
      consecutiveValidLines = 0;
    }

    // Safety check: if we've processed many lines without finding consecutive citations, stop
    if (lines.indexOf(line) > 100 && consecutiveValidLines < 3) {
      break;
    }
  }

  console.log(`📊 Found ${validCount} total valid citation lines, ${consecutiveValidLines} consecutive`);
  return validCount;
}

// ENHANCED: Extract all citation numbers from document (all formats)
function extractAllCitationNumbers(text) {
  const allNumbers = new Set();
  
  // Extract numbers from bracket format [1], [2], [3]
  const bracketMatches = text.match(/\[(\d+)\]/g) || [];
  bracketMatches.forEach(match => {
    const num = parseInt(match.replace(/[\[\]]/g, ''));
    if (!isNaN(num) && num > 0) allNumbers.add(num);
  });
  
  // Extract numbers from parenthesis format (1), (2), (3) - but exclude years
  const parenMatches = text.match(/\((\d+)\)/g) || [];
  parenMatches.forEach(match => {
    const num = parseInt(match.replace(/[()]/g, ''));
    // Only include numbers that are likely citations (1-100) not years (1900+)
    if (!isNaN(num) && num > 0 && num <= 100) allNumbers.add(num);
  });
  
  // Extract numbers from author-year format (Smith 2020) - but exclude years as they're not citation numbers
  // Years in author-year format are not citation numbers, they're publication years
  // We should not add years to the citation numbers set
  
  // Extract numbers from legal citation formats
  const legalMatches = text.match(/(\d+)\s+[A-Z][A-Z\s]+[A-Z]\s+\d+\s*\(\d{4}\)/g) || [];
  legalMatches.forEach(match => {
    const num = parseInt(match.match(/^(\d+)/)[1]);
    if (!isNaN(num) && num > 0) allNumbers.add(num);
  });
  
  // Extract numbers from superscript citation formats (Author^1, Smith^23)
  const superscriptMatches = text.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\^(\d{1,3})/g) || [];
  superscriptMatches.forEach(match => {
    const num = parseInt(match.match(/\^(\d{1,3})/)[1]);
    if (!isNaN(num) && num > 0) allNumbers.add(num);
  });
  
  // ENHANCED: Extract numbers from standalone superscript patterns (^1, ^23, etc.)
  const standaloneSuperscriptMatches = text.match(/\^(\d{1,3})/g) || [];
  standaloneSuperscriptMatches.forEach(match => {
    const num = parseInt(match.replace(/\^/g, ''));
    if (!isNaN(num) && num > 0) allNumbers.add(num);
  });
  
  // ENHANCED: Extract numbers from inline superscript patterns (text^1, word^23)
  const inlineSuperscriptMatches = text.match(/\w+\^(\d{1,3})/g) || [];
  inlineSuperscriptMatches.forEach(match => {
    const num = parseInt(match.match(/\^(\d{1,3})/)[1]);
    if (!isNaN(num) && num > 0) allNumbers.add(num);
  });
  
  // ENHANCED: Extract numbers from sentence-end citations (IPR.43, text.44, etc.)
  const sentenceEndMatches = text.match(/\w+\.(\d{1,3})/g) || [];
  sentenceEndMatches.forEach(match => {
    const num = parseInt(match.match(/\.(\d{1,3})/)[1]);
    if (!isNaN(num) && num > 0) allNumbers.add(num);
  });
  
  // ENHANCED: Extract numbers from paragraph-end citations (text.43, word.44)
  const paragraphEndMatches = text.match(/[a-zA-Z]+\.(\d{1,3})\s/g) || [];
  paragraphEndMatches.forEach(match => {
    const num = parseInt(match.match(/\.(\d{1,3})/)[1]);
    if (!isNaN(num) && num > 0) allNumbers.add(num);
  });
  
  // ENHANCED: Extract numbers from any standalone number (1-100) that could be a citation
  const standaloneNumbers = text.match(/\b(\d{1,3})\b/g) || [];
  standaloneNumbers.forEach(match => {
    const num = parseInt(match);
    if (!isNaN(num) && num > 0 && num <= 100) allNumbers.add(num);
  });
  
  // ENHANCED: Extract numbers from footnote patterns (39, 40, 41, etc.)
  const footnoteNumbers = text.match(/^(\d{1,3})\s+/gm) || [];
  footnoteNumbers.forEach(match => {
    const num = parseInt(match.trim());
    if (!isNaN(num) && num > 0) allNumbers.add(num);
  });
  
  // ENHANCED: Extract numbers from any line starting with number (more aggressive)
  const lineStartNumbers = text.match(/^(\d{1,3})/gm) || [];
  lineStartNumbers.forEach(match => {
    const num = parseInt(match.trim());
    if (!isNaN(num) && num > 0) allNumbers.add(num);
  });
  
  // ENHANCED: Extract numbers from any standalone number in text
  const allStandaloneNumbers = text.match(/\b(\d{1,3})\b/g) || [];
  allStandaloneNumbers.forEach(match => {
    const num = parseInt(match);
    if (!isNaN(num) && num > 0 && num <= 100) allNumbers.add(num);
  });
  
  // Convert to array and sort
  const validNumbers = Array.from(allNumbers).filter(num => !isNaN(num) && num > 0);
  
  // Additional filtering: Remove numbers that are likely years or other non-citation numbers
  const filteredNumbers = validNumbers.filter(num => {
  // ENHANCED: For footnote papers, be much more lenient
    if (num >= 1900 && num <= 2024) {
    // Keep if it appears in any citation format
      const bracketPattern = new RegExp(`\\[${num}\\]`, 'g');
    const superscriptPattern = new RegExp(`\\^${num}`, 'g');
    const sentenceEndPattern = new RegExp(`\\w+\\.${num}`, 'g');
    const footnotePattern = new RegExp(`^${num}\\s+`, 'gm');
    const standalonePattern = new RegExp(`\\b${num}\\b`, 'g');
    return bracketPattern.test(text) || superscriptPattern.test(text) || 
           sentenceEndPattern.test(text) || footnotePattern.test(text) || 
           standalonePattern.test(text);
  }
  // ENHANCED: For footnote papers, be more lenient with higher numbers
  if (num > 100) {
    // Only exclude very high numbers, but keep reasonable citation numbers
    return num <= 1000;
  }
  // ENHANCED: For numbers 1-100, be very permissive
  if (num >= 1 && num <= 100) {
    return true;
    }
    // Keep all other numbers
    return true;
  });
  
  // ENHANCED: Fallback detection for any missed citations
  const fallbackNumbers = new Set();
  
  // Look for any number that appears in the text that we might have missed
  const allTextNumbers = text.match(/\b(\d{1,3})\b/g) || [];
  allTextNumbers.forEach(match => {
    const num = parseInt(match);
    if (!isNaN(num) && num > 0 && num <= 100) {
      // Check if this number appears in a citation-like context
      const contextPattern = new RegExp(`[^\\d]${num}[^\\d]`, 'g');
      if (contextPattern.test(text)) {
        fallbackNumbers.add(num);
      }
    }
  });
  
  // Merge fallback numbers with filtered numbers
  const finalNumbers = new Set([...filteredNumbers, ...fallbackNumbers]);
  
  return Array.from(finalNumbers).sort((a, b) => a - b);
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

// NEW: Function to extract citations from footnote-style references
// This handles papers with footnote citations (e.g., legal papers, some academic papers)
function extractCitationsFromFootnotes(text) {
  console.log('📝 FOOTNOTE DETECTION: Looking for footnote-style citations...');
  
  // Footnote patterns - look for footnotes at the bottom of pages or end of document
  const footnotePatterns = [
    // Pattern 1: Simple numbered footnotes (most common) - more flexible
    /^(\d+)\s+(.+)$/,
    
    // Pattern 2: Numbered footnotes with periods
    /^(\d+)\.\s+(.+)$/,
    
    // Pattern 3: Legal-style footnotes with section symbols
    /^(\d+)\s+([^,]+),\s*§\s*([^,]+)\.?$/,
    
    // Pattern 4: Legal journal citations
    /^(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+(\d+)\s+([A-Z][A-Z\s]+[A-Z]),\s+(\d+),\s+(\d+)-(\d+)\s*\((\d{4})\)\.?$/,
    
    // Pattern 5: Online article citations with URLs
    /^(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+([^,]+)\s*\(([^)]+)\),\s+(https?:\/\/[^\s]+)\.?$/,
    
    // Pattern 6: Ibid citations
    /^(\d+)\s+(Ibid)\.?$/,
    
    // Pattern 7: General citation footnotes (more flexible)
    /^(\d+)\s+(.+)$/,
    
    // Pattern 8: Footnotes that might have leading whitespace
    /^\s*(\d+)\s+(.+)$/,
    
    // Pattern 9: Footnotes with various legal formats
    /^(\d+)\s+([A-Z][^.]*\.(?:\s+[A-Z][^.]*\.)*)$/,
    
    // Pattern 10: Footnotes with numbers at start of line (more aggressive)
    /^(\d{1,3})\s+(.+)$/,
    
    // Pattern 11: Footnotes with numbers and periods
    /^(\d{1,3})\.\s+(.+)$/,
    
    // Pattern 12: Footnotes with numbers and dashes
    /^(\d{1,3})-\s+(.+)$/,
    
    // Pattern 13: Footnotes with numbers and colons
    /^(\d{1,3}):\s+(.+)$/,
    
    // Pattern 14: Footnotes with numbers and parentheses
    /^(\d{1,3})\)\s+(.+)$/,
    
    // Pattern 15: Footnotes with numbers and brackets
    /^(\d{1,3})\]\s+(.+)$/,
    
    // Pattern 16: Very flexible pattern for any number at start of line
    /^(\d{1,3})[\.\s\-:\)\]]\s*(.+)$/,
    
    // Pattern 17: ENHANCED: Superscript footnote patterns (^1, ^23, etc.)
    /^(\d{1,3})\s+(.+)$/,
    
    // Pattern 18: ENHANCED: Footnotes with various separators
    /^(\d{1,3})[\.\s\-:\)\]\s]*\s*(.+)$/,
    
    // Pattern 19: ENHANCED: Footnotes that might be indented
    /^\s*(\d{1,3})\s+(.+)$/,
    
    // Pattern 20: ENHANCED: Footnotes with multiple spaces
    /^(\d{1,3})\s{2,}(.+)$/,
    
    // Pattern 21: ENHANCED: Footnotes that start with number and have proper academic format
    /^(\d{1,3})\s+([A-Z][^,]+,\s*[^,]+,\s*\d+\s+[A-Z\s]+,)/,
    
    // Pattern 22: ENHANCED: Footnotes with author names and titles
    /^(\d{1,3})\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*,\s*[^,]+)/,
    
    // Pattern 23: ENHANCED: Footnotes with legal citations
    /^(\d{1,3})\s+([A-Z][^,]+(?:Act|Code|Law)[^,]*)/,
    
    // Pattern 24: ENHANCED: Footnotes with Ibid
    /^(\d{1,3})\s+(Ibid)/,
    
    // Pattern 25: ENHANCED: Footnotes with URLs
    /^(\d{1,3})\s+([^,]+,\s*[^,]+,\s*[^,]+,\s*https?:\/\/[^\s]+)/,
    
    // Pattern 26: ENHANCED: Any line starting with number followed by text
    /^(\d{1,3})\s+(.+)$/,
    
    // Pattern 27: ENHANCED: Footnotes with multiple lines (academic format)
    /^(\d{1,3})\s+([A-Z][^,]+,\s*[^,]+,\s*\d+\s+[A-Z\s]+,.*?)(?=^\d{1,3}\s|$)/ms,
    
    // Pattern 28: ENHANCED: Footnotes with legal citations and sections
    /^(\d{1,3})\s+([A-Z][^,]+(?:Act|Code|Law|Act,|Code,|Law,)[^,]*)/,
    
    // Pattern 29: ENHANCED: Footnotes with Ibid or similar
    /^(\d{1,3})\s+(Ibid|ibid|Ibid\.|ibid\.)/,
    
    // Pattern 30: ENHANCED: Footnotes with incomplete URLs
    /^(\d{1,3})\s+([^,]+,\s*[^,]+,\s*[^,]+,\s*https?:\/\/[^\s]*)/,
    
    // Pattern 31: ENHANCED: Footnotes with just author and title
    /^(\d{1,3})\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*,\s*[^,]+)/,
    
    // Pattern 32: ENHANCED: Footnotes with journal citations
    /^(\d{1,3})\s+([^,]+,\s*[^,]+,\s*\d+\s+[A-Z\s]+,)/,
    
    // Pattern 33: ENHANCED: Footnotes with newspaper/blog citations
    /^(\d{1,3})\s+([^,]+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*https?:\/\/[^\s]+)/,
    
    // Pattern 34: ENHANCED: Footnotes with any text after number
    /^(\d{1,3})\s+(.+?)(?=\n|$)/,
    
    // Pattern 35: ENHANCED: Footnotes with indented text
    /^\s*(\d{1,3})\s+(.+)$/
  ];
  
  let footnoteCitations = [];
  let footnoteSection = '';
  let maxFootnoteNumber = 0;
  let footnoteNumbers = new Set();
  
  // Try to find footnote sections throughout the document (not just at the end)
  const textSections = text.split(/\n\s*\n/);
  
  // Check all sections, not just the last ones
  for (const section of textSections) {
    if (section.length < 30) continue; // Skip very short sections
    
    // Check if this section looks like footnotes - more flexible matching
    const footnoteMatches = section.match(/^\s*\d+\s+/gm);
    if (footnoteMatches && footnoteMatches.length >= 2) { // Reduced threshold to 2
      console.log(`📝 Found potential footnote section with ${footnoteMatches.length} footnotes`);
      footnoteSection = section;
      break;
    }
  }
  
  // If no dedicated section found, try a more aggressive line-by-line search
  if (!footnoteSection) {
    console.log('📝 No dedicated footnote section found, trying comprehensive footnote search...');
    const lines = text.split('\n');
    let potentialFootnotes = [];
    let foundFootnotes = new Set();
    
    // ULTRA-AGGRESSIVE SEARCH: Look for ANY line that starts with a number
    console.log('📝 Ultra-aggressive search: Looking for ANY line starting with a number...');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      
      // Look for lines that start with any number (1-3 digits)
      const numberMatch = line.match(/^(\d{1,3})\s*(.+)$/);
      if (numberMatch) {
        const footnoteNumber = parseInt(numberMatch[1]);
        if (footnoteNumber > 0 && footnoteNumber < 1000 && !foundFootnotes.has(footnoteNumber)) {
          let content = numberMatch[2].trim();
          
          // Clean up the content
          content = content.replace(/^[\.\-\:\;\)\]\s]+/, '').trim();
          
          // Very lenient filtering - accept almost anything
          if (content.length > 0) {
            potentialFootnotes.push(`${footnoteNumber} ${content}`);
            footnoteNumbers.add(footnoteNumber);
            foundFootnotes.add(footnoteNumber);
            maxFootnoteNumber = Math.max(maxFootnoteNumber, footnoteNumber);
            console.log(`📝 Ultra-aggressive found Footnote ${footnoteNumber}: "${content}"`);
          }
        }
      }
    }
    
    // If still not enough, try even more aggressive patterns
    if (potentialFootnotes.length < 30) {
      console.log('📝 Still not enough footnotes, trying even more aggressive patterns...');
      
      // Look for numbers anywhere in the line, not just at the start
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        
        // Look for patterns like "1. text" or "1 text" or "1) text"
        const patterns = [
          /^(\d{1,3})[\.\s]+(.+)$/,
          /^(\d{1,3})\)\s*(.+)$/,
          /^(\d{1,3})\-\s*(.+)$/,
          /^(\d{1,3})\:\s*(.+)$/,
          /^(\d{1,3})\;\s*(.+)$/,
          /^(\d{1,3})\]\s*(.+)$/,
          /^(\d{1,3})\s+(.+)$/
        ];
        
        for (const pattern of patterns) {
          const match = line.match(pattern);
          if (match) {
            const footnoteNumber = parseInt(match[1]);
            if (footnoteNumber > 0 && footnoteNumber < 1000 && !foundFootnotes.has(footnoteNumber)) {
              let content = match[2].trim();
              
              // Clean up the content
              content = content.replace(/^[\.\-\:\;\)\]\s]+/, '').trim();
              
              if (content.length > 0) {
                potentialFootnotes.push(`${footnoteNumber} ${content}`);
                footnoteNumbers.add(footnoteNumber);
                foundFootnotes.add(footnoteNumber);
                maxFootnoteNumber = Math.max(maxFootnoteNumber, footnoteNumber);
                console.log(`📝 Pattern search found Footnote ${footnoteNumber}: "${content}"`);
              }
            }
          }
        }
      }
    }
    
    // Sort footnotes by number
    potentialFootnotes.sort((a, b) => {
      const numA = parseInt(a.split(' ')[0]);
      const numB = parseInt(b.split(' ')[0]);
      return numA - numB;
    });
    
    if (potentialFootnotes.length >= 2) {
      footnoteSection = potentialFootnotes.join('\n');
      console.log(`📝 Comprehensive search found ${potentialFootnotes.length} footnotes`);
    }
  }
  
  // If still no footnotes found, try a completely different approach - look for footnote content in the text
  if (!footnoteSection) {
    console.log('📝 No footnotes found with line-based approach, trying content-based search...');
    
    // Look for common footnote patterns in the text
    const footnoteContentPatterns = [
      // URLs
      /https?:\/\/[^\s]+/g,
      // Legal citations
      /\d+\s+[A-Z][A-Z\s]+[A-Z]\s+\d+\s*\(\d{4}\)/g,
      // Author names followed by titles
      /[A-Z][a-z]+\s+[A-Z][a-z]+,\s+[^,]+,\s+\d+/g,
      // Ibid references
      /Ibid\.?/g,
      // Section references
      /§\s*\d+/g,
      // Case citations
      /[A-Z][a-z]+\s+v\.\s+[A-Z][a-z]+/g
    ];
    
    let contentBasedFootnotes = [];
    let footnoteCounter = 1;
    
    for (const pattern of footnoteContentPatterns) {
      const matches = [...text.matchAll(pattern)];
      for (const match of matches) {
        const content = match[0].trim();
        if (content.length > 5 && !contentBasedFootnotes.some(f => f.includes(content))) {
          contentBasedFootnotes.push(`${footnoteCounter} ${content}`);
          footnoteCounter++;
        }
      }
    }
    
    if (contentBasedFootnotes.length >= 5) {
      footnoteSection = contentBasedFootnotes.join('\n');
      console.log(`📝 Content-based search found ${contentBasedFootnotes.length} footnotes`);
    }
  }
  
  // If no dedicated section found, try to find footnotes by looking for consecutive numbered lines
  if (!footnoteSection) {
    console.log('📝 No dedicated footnote section found, looking for consecutive numbered lines...');
    const lines = text.split('\n');
    let consecutiveFootnotes = [];
    let currentSequence = [];
    let bestSequence = [];
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const numberMatch = line.match(/^\s*(\d+)\s+(.+)$/);
      
      if (numberMatch) {
        const footnoteNumber = parseInt(numberMatch[1]);
        if (footnoteNumber > 0) {
          currentSequence.push(line);
        } else {
          // Check if current sequence is better than best found so far
          if (currentSequence.length > bestSequence.length) {
            bestSequence = [...currentSequence];
          }
          currentSequence = [];
        }
      } else {
        // Check if current sequence is better than best found so far
        if (currentSequence.length > bestSequence.length) {
          bestSequence = [...currentSequence];
        }
        currentSequence = [];
      }
    }
    
    // Check if we found a sequence at the end
    if (currentSequence.length > bestSequence.length) {
      bestSequence = [...currentSequence];
    }
    
    if (bestSequence.length >= 2) {
      console.log(`📝 Found ${bestSequence.length} consecutive footnotes`);
      footnoteSection = bestSequence.join('\n');
    }
  }
  
  if (!footnoteSection) {
    // If no dedicated footnote section, look for scattered footnotes
    console.log('📝 No dedicated footnote section found, looking for scattered footnotes...');
    
    // Look for patterns throughout the text
    for (const pattern of footnotePatterns) {
      const globalPattern = new RegExp(pattern.source, pattern.flags + 'g');
      const matches = [...text.matchAll(globalPattern)];
      if (matches.length > 0) {
        console.log(`📝 Found ${matches.length} potential footnote citations with pattern`);
        footnoteSection = matches.map(match => match[0]).join('\n\n');
        break;
      }
    }
  }
  
  // If still no footnotes found, try a more aggressive approach for scattered footnotes
  if (!footnoteSection) {
    console.log('📝 Trying aggressive footnote detection for scattered footnotes...');
    
    // Look for scattered footnotes throughout the text (common when PDF footnotes are processed)
    const lines = text.split('\n');
    const potentialFootnotes = [];
    const footnoteNumbers = new Set();
    
    for (const line of lines) {
      const trimmedLine = line.trim();
      
      // Multiple patterns for scattered footnotes - prioritize broader patterns first
      const patterns = [
        /^(\d+)\s+(.+)$/,                    // Simple: "39 The Competition Act..." (most flexible)
        /^(\d+)\.\s+(.+)$/,                  // With period: "39. The Competition Act..."
        /^(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+(.+)$/, // Author, Title format
        /^(\d+)\s+([A-Z][^.]*\.(?:\s+[A-Z][^.]*\.)*)$/, // Legal format
        /^(\d+)\s+(Ibid)\.?$/,               // Ibid citations
        /^(\d+)\s+(https?:\/\/[^\s]+)/,      // URL citations
        /^(\d+)\s+([^,]+),\s*§\s*([^,]+)\.?$/, // Legal with section symbol
        /^(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+(\d+)\s+([A-Z][A-Z\s]+[A-Z]),\s+(\d+),\s+(\d+)-(\d+)\s*\((\d{4})\)\.?$/, // Academic journal format
        /^(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+([^,]+)\s*\(([^)]+)\),\s+(https?:\/\/[^\s]+)\.?$/, // Online article with URL
        /^(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+([^,]+)\s*\(([^)]+)\),\s+(https?:\/\/[^\s]+)\.?$/ // Online article format
      ];
      
      for (const pattern of patterns) {
        const match = trimmedLine.match(pattern);
        if (match) {
          const footnoteNumber = parseInt(match[1]);
          if (footnoteNumber > 0 && footnoteNumber < 1000) { // Reasonable range
            // Check if this looks like a real footnote (not just a numbered list item)
            const content = match[2] || match[0].replace(/^\d+[\.\s]*/, '').trim();
            
            // Filter out obvious non-footnotes
            if (content.length > 3 && 
                !content.match(/^(Chapter|Section|Page|Figure|Table|Appendix)/i) &&
                !content.match(/^\d+$/) && // Not just a number
                !content.match(/^[A-Z\s]+$/) && // Not just uppercase words
                (content.includes(' ') || content === 'Ibid') // Has spaces or is Ibid
            ) {
              potentialFootnotes.push(trimmedLine);
              footnoteNumbers.add(footnoteNumber);
              break; // Found a match, move to next line
            }
          }
        }
      }
    }
    
    // If no line-based footnotes found, try to find inline footnotes within text
    if (potentialFootnotes.length < 2) {
      console.log('📝 No line-based footnotes found, looking for inline footnotes...');
      
      // Look for inline footnote patterns within the text - prioritize patterns that match actual footnotes
      const inlinePatterns = [
        // Pattern 1: Legal citations with section symbols (most specific) - like "39 The Competition Act, 2002, § 3(3)(a)."
        /\s(\d+)\s+([^,]+),\s*§\s*([^,]+)\.?/g,
        // Pattern 2: Academic journal format - like "40 Jonida Lamaj, Interpretation of Articles 101 & 102 of TFEU, 4 EUROPEAN ACADEMIC RESEARCH, 6944, 6950-6952 (2016)."
        /\s(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+(\d+)\s+([A-Z][A-Z\s]+[A-Z]),\s+(\d+),\s+(\d+)-(\d+)\s*\((\d{4})\)\.?/g,
        // Pattern 3: Online articles with URLs - like "41 Prashant Reddy, Interim justice: Troubling trend, Business Standard (Mar. 30, 2013), https://www.business-standard.com/..."
        /\s(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+([^,]+)\s*\(([^)]+)\),\s+(https?:\/\/[^\s]+)\.?/g,
        // Pattern 4: Ibid citations - like "43 Ibid"
        /\s(\d+)\s+(Ibid)\.?/g,
        // Pattern 5: URL citations - like "4 https://trai.gov.in/..."
        /\s(\d+)\s+(https?:\/\/[^\s]+)/g,
        // Pattern 6: Legal format with periods - like "39 The Competition Act, 2002, § 3(3)(a)."
        /\s(\d+)\s+([A-Z][^.]*\.(?:\s+[A-Z][^.]*\.)*)/g,
        // Pattern 7: General pattern that captures more content
        /\s(\d+)\s+([^,]+(?:,\s*[^,]+)*)/g,
        // Pattern 8: Very general pattern as last resort
        /\s(\d+)\s+(.+?)(?=\s+\d+\s+|\n\n|$)/g
      ];
      
      // Add a more aggressive pattern that captures everything until the next footnote
      const aggressivePattern = /\s(\d+)\s+(.+?)(?=\s+\d+\s+|\n\n|$)/gs;
      
      // Add patterns for footnotes at the beginning of lines (most common format)
      const lineStartPatterns = [
        /^(\d+)\s+([^,]+),\s*§\s*([^,]+)\.?$/gm, // Legal with section symbol
        /^(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+(\d+)\s+([A-Z][A-Z\s]+[A-Z]),\s+(\d+),\s+(\d+)-(\d+)\s*\((\d{4})\)\.?$/gm, // Academic journal
        /^(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+([^,]+)\s*\(([^)]+)\),\s+(https?:\/\/[^\s]+)\.?$/gm, // Online article with URL
        /^(\d+)\s+(Ibid)\.?$/gm, // Ibid citations
        /^(\d+)\s+(https?:\/\/[^\s]+)\.?$/gm, // URL citations
        /^(\d+)\s+([A-Z][^.]*\.(?:\s+[A-Z][^.]*\.)*)$/gm, // Legal format with periods
        /^(\d+)\s+(.+)$/gm // General line-start pattern
      ];
      
      // First try line-start patterns (most common for footnotes)
      for (const pattern of lineStartPatterns) {
        const matches = [...text.matchAll(pattern)];
        if (matches.length > 0) {
          console.log(`📝 Found ${matches.length} line-start footnotes with pattern`);
          for (const match of matches) {
            const footnoteNumber = parseInt(match[1]);
            if (footnoteNumber > 0 && footnoteNumber < 1000) {
              const content = match[2] || match[0].replace(/^\s*\d+[\.\s]*/, '').trim();
              console.log(`📝 Line-start Footnote ${footnoteNumber}: "${content}"`);
              
              // Filter out patterns that only match author names (likely not footnotes)
              const isLikelyFootnote = content.length > 10 && (
                content.includes(',') || // Has commas (common in citations)
                content.includes('(') || // Has parentheses (years, etc.)
                content.includes('http') || // Has URLs
                content.includes('Ibid') || // Is Ibid
                content.includes('§') || // Has section symbols
                content.includes('.') || // Has periods
                content.includes('Journal') || // Contains journal names
                content.includes('Review') || // Contains review names
                content.includes('Act') || // Contains act names
                content.includes('Code') || // Contains code names
                content.match(/\d{4}/) // Contains years
              );
              
              if (content.length > 3 && isLikelyFootnote) {
                potentialFootnotes.push(`${footnoteNumber} ${content}`);
                footnoteNumbers.add(footnoteNumber);
              } else {
                console.log(`📝 Skipping Line-start ${footnoteNumber}: "${content}" (doesn't look like a footnote)`);
              }
            }
          }
          if (potentialFootnotes.length >= 2) {
            footnoteSection = potentialFootnotes.join('\n');
            break;
          }
        }
      }
      
      // If no line-start footnotes found, try inline patterns
      if (potentialFootnotes.length < 2) {
        for (const pattern of inlinePatterns) {
          const matches = [...text.matchAll(pattern)];
          if (matches.length > 0) {
            console.log(`📝 Found ${matches.length} inline footnotes with pattern`);
            for (const match of matches) {
              const footnoteNumber = parseInt(match[1]);
              if (footnoteNumber > 0 && footnoteNumber < 1000) {
                const content = match[2] || match[0].replace(/^\s*\d+[\.\s]*/, '').trim();
                console.log(`📝 Footnote ${footnoteNumber}: "${content}"`);
                
                        // More lenient filtering - capture more potential footnotes
        const isLikelyFootnote = content.length > 2 && (
          content.includes(',') || // Has commas (common in citations)
          content.includes('(') || // Has parentheses (years, etc.)
          content.includes('http') || // Has URLs
          content.includes('Ibid') || // Is Ibid (valid legal citation)
          content.includes('§') || // Has section symbols
          content.includes('.') || // Has periods
          content.includes('Journal') || // Contains journal names
          content.includes('Review') || // Contains review names
          content.includes('Act') || // Contains act names
          content.includes('Code') || // Contains code names
          content.includes('Law') || // Contains law references
          content.includes('Team') || // Contains team references
          content.includes('Author') || // Contains author references
          content.includes('Regulation') || // Contains regulation references
          content.match(/\d{4}/) || // Contains years
          content.length > 15 || // Longer content likely to be citations
          /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*$/.test(content) // Author names (valid in legal citations)
        );
        
        if (content.length > 2 && isLikelyFootnote) {
          potentialFootnotes.push(`${footnoteNumber} ${content}`);
          footnoteNumbers.add(footnoteNumber);
          console.log(`📝 Captured Footnote ${footnoteNumber}: "${content}"`);
        } else {
          console.log(`📝 Skipping ${footnoteNumber}: "${content}" (doesn't look like a footnote)`);
        }
              }
            }
            if (potentialFootnotes.length >= 2) {
              footnoteSection = potentialFootnotes.join('\n');
              break;
            }
          }
        }
      }
      
      // If still not enough footnotes, try the aggressive pattern
      if (potentialFootnotes.length < 2) {
        console.log('📝 Trying aggressive pattern for better content capture...');
        const aggressiveMatches = [...text.matchAll(aggressivePattern)];
        if (aggressiveMatches.length > 0) {
          console.log(`📝 Found ${aggressiveMatches.length} footnotes with aggressive pattern`);
          for (const match of aggressiveMatches) {
            const footnoteNumber = parseInt(match[1]);
            if (footnoteNumber > 0 && footnoteNumber < 1000) {
              const content = match[2].trim();
              console.log(`📝 Aggressive Footnote ${footnoteNumber}: "${content}"`);
              
              // Filter out patterns that only match author names (likely not footnotes)
              const isLikelyFootnote = content.length > 10 && (
                content.includes(',') || // Has commas (common in citations)
                content.includes('(') || // Has parentheses (years, etc.)
                content.includes('http') || // Has URLs
                content.includes('Ibid') || // Is Ibid
                content.includes('§') || // Has section symbols
                content.includes('.') || // Has periods
                content.includes('Journal') || // Contains journal names
                content.includes('Review') || // Contains review names
                content.includes('Act') || // Contains act names
                content.includes('Code') || // Contains code names
                content.match(/\d{4}/) // Contains years
              );
              
              if (content.length > 3 && isLikelyFootnote) {
                potentialFootnotes.push(`${footnoteNumber} ${content}`);
                footnoteNumbers.add(footnoteNumber);
              } else {
                console.log(`📝 Skipping Aggressive ${footnoteNumber}: "${content}" (doesn't look like a footnote)`);
              }
            }
          }
          if (potentialFootnotes.length >= 2) {
            footnoteSection = potentialFootnotes.join('\n');
          }
        }
      }
    }
    
    if (potentialFootnotes.length >= 2) {
      console.log(`📝 Found ${potentialFootnotes.length} scattered footnotes (numbers: ${Array.from(footnoteNumbers).sort((a,b) => a-b).join(', ')})`);
      footnoteSection = potentialFootnotes.join('\n');
    }
  }
  
  if (!footnoteSection) {
    console.log('❌ No footnote-style citations found');
    return null;
  }
  
  // Extract individual footnotes with better content capture
  const footnoteLines = footnoteSection.split('\n').filter(line => line.trim());
  console.log(`📝 Processing ${footnoteLines.length} potential footnote lines`);
  
  for (const line of footnoteLines) {
    // Try different footnote patterns
    for (const pattern of footnotePatterns) {
      const match = line.match(pattern);
      if (match) {
        const footnoteNumber = parseInt(match[1]);
        if (footnoteNumber && footnoteNumber > 0) {
          maxFootnoteNumber = Math.max(maxFootnoteNumber, footnoteNumber);
          
          // Extract citation content - use the full line content, not just capture groups
          let citationText = '';
          if (match.length > 2) {
            // Join all capture groups after the number
            citationText = match.slice(2).join(' ').trim();
          } else {
            // Fallback: remove the number and any leading punctuation
            citationText = match[0].replace(/^\d+[\.\s]*/, '').trim();
          }
          
          // If citation text is too short, try to get more content from the original line
          if (citationText.length < 10) {
            citationText = line.replace(/^\d+[\.\s]*/, '').trim();
          }
          
          if (citationText && citationText.length > 3) {
            footnoteCitations.push({
              number: footnoteNumber,
              text: citationText,
              type: 'footnote',
              source: 'footnote_extraction'
            });
          }
        }
        break; // Found a match, move to next line
      }
    }
  }
  
  if (footnoteCitations.length === 0) {
    console.log('❌ No valid footnote citations extracted');
    return null;
  }
  
  console.log(`✅ Extracted ${footnoteCitations.length} footnote citations (numbers 1-${maxFootnoteNumber})`);
  
  // Create mock reference data structure
  const referenceData = {
    section: footnoteSection,
    startPos: text.lastIndexOf(footnoteSection),
    endPos: text.length,
    isMainTextFallback: false,
    isFootnoteExtraction: true,
    scatteredCitations: false,
    pageBasedReferences: false,
    expectedCitations: maxFootnoteNumber,
    citationDetails: footnoteCitations,
    extractionMethod: 'footnote_detection'
  };
  
  console.log(`📊 Footnote extraction summary:`);
  console.log(`   - Footnotes found: ${footnoteCitations.length}`);
  console.log(`   - Number range: 1-${maxFootnoteNumber}`);
  console.log(`   - Section length: ${footnoteSection.length} characters`);
  console.log(`   - Extraction method: footnote_detection`);
  
  // Debug: Show what we found vs what we might be missing
  const foundNumbers = Array.from(footnoteNumbers).sort((a, b) => a - b);
  console.log(`🔍 DEBUG: Found footnote numbers: [${foundNumbers.join(', ')}]`);
  
  // Check for missing numbers in sequence
  const missingNumbers = [];
  for (let i = 1; i <= maxFootnoteNumber; i++) {
    if (!foundNumbers.includes(i)) {
      missingNumbers.push(i);
    }
  }
  
  if (missingNumbers.length > 0) {
    console.log(`⚠️ DEBUG: Missing footnote numbers: [${missingNumbers.slice(0, 20).join(', ')}${missingNumbers.length > 20 ? '...' : ''}]`);
    console.log(`📊 DEBUG: Found ${foundNumbers.length}/${maxFootnoteNumber} footnotes (${Math.round(foundNumbers.length/maxFootnoteNumber*100)}% coverage)`);
  }
  
  return referenceData;
}

// ENHANCED: Fallback function to extract citations from main text when no reference section exists
// This handles papers with scattered citations like the one in the image
function extractCitationsFromMainText(text) {
  console.log('🔄 FALLBACK: Extracting citations from main text (no reference section found)...');
  console.log('📄 This handles papers with scattered citations throughout the text');
  
  // Get all citation patterns
  const citationPatterns = getAllCitationPatterns();
  
  // Count total citations in the document
  let totalCitations = 0;
  const foundCitations = new Set();
  const citationDetails = [];
  
  citationPatterns.forEach((pattern, index) => {
    const matches = text.match(pattern);
    if (matches) {
      totalCitations += matches.length;
      matches.forEach(match => {
        foundCitations.add(match);
        citationDetails.push({
          marker: match,
          pattern: pattern.source,
          index: index
        });
      });
    }
  });
  
  console.log(`📊 Found ${totalCitations} total citation markers in main text`);
  console.log(`📋 Unique citation markers: ${foundCitations.size}`);
  
  // Log some examples of found citations
  const exampleCitations = Array.from(foundCitations).slice(0, 10);
  console.log(`📝 Example citations found: ${exampleCitations.join(', ')}`);
  
  if (totalCitations === 0) {
    console.log('❌ No citations found in main text either');
    return null;
  }
  
  // Extract citation numbers for processing
  const citationNumbers = extractAllCitationNumbers(text);
  const maxCitationNumber = citationNumbers.length > 0 ? Math.max(...citationNumbers) : 0;
  
  const minCitationNumber = citationNumbers.length > 0 ? Math.min(...citationNumbers) : 0;
  console.log(`🔢 Citation numbers found: [${minCitationNumber}] to [${maxCitationNumber}] (Total: ${citationNumbers.length} unique)`);
  
  // Check for page-based reference sections (like in the image)
  const pageBasedReferences = detectPageBasedReferences(text);
  if (pageBasedReferences.length > 0) {
    console.log(`📄 Found ${pageBasedReferences.length} page-based reference sections`);
  }
  
  // Return a mock reference section that contains the main text
  // This allows the existing processing pipeline to work
  return {
    section: text, // Use the entire text as the "reference section"
    startPos: 0,
    expectedCitations: maxCitationNumber,
    isMainTextFallback: true, // Flag to indicate this is a fallback
    scatteredCitations: true, // Flag to indicate scattered citations
    citationDetails: citationDetails, // Store citation details for better processing
    pageBasedReferences: pageBasedReferences // Store page-based references
  };
}

// NEW: Detect page-based reference sections (like in the image)
function detectPageBasedReferences(text) {
  console.log('🔍 Detecting page-based reference sections...');
  
  const pageBasedReferences = [];
  
  // Look for patterns like the ones in the image:
  // "44 Raju KD, Interface Between Competition Law..."
  // "45https://www.lakshmisri.com/Media/Uploads/Documents/..."
  // "46 Raju KD, Interface Between Competition Law..."
  
  const pageReferencePatterns = [
    // Pattern 1: Number followed by author name and title
    /(\d+)\s+([A-Z][a-z]+\s+[A-Z][a-z]+(?:,\s+[A-Z][a-z]+)*),\s+([^,]+),\s+(\d+)\s+([A-Z][A-Z\s]+[A-Z])\s+(\d+)\s*\((\d{4})\)\.?/g,
    
    // Pattern 2: Number followed by URL
    /(\d+)(https?:\/\/[^\s]+)/g,
    
    // Pattern 3: Number followed by simple reference
    /(\d+)\s+([^,]+),\s+(\d+)\s+([A-Z][A-Z\s]+[A-Z])\s+(\d+)\s*\((\d{4})\)\.?/g,
    
    // Pattern 4: Number followed by author and journal
    /(\d+)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s+([^,]+),\s+(\d+)\s+([A-Z][A-Z\s]+[A-Z])\s+(\d+)\s*\((\d{4})\)\.?/g
  ];
  
  pageReferencePatterns.forEach((pattern, index) => {
    const matches = [...text.matchAll(pattern)];
    matches.forEach(match => {
      pageBasedReferences.push({
        number: match[1],
        fullText: match[0],
        pattern: `page_reference_${index}`,
        position: match.index
      });
    });
  });
  
  // Sort by citation number
  pageBasedReferences.sort((a, b) => parseInt(a.number) - parseInt(b.number));
  
  console.log(`📄 Found ${pageBasedReferences.length} page-based references`);
  if (pageBasedReferences.length > 0) {
    console.log(`📝 Example page references: ${pageBasedReferences.slice(0, 3).map(r => r.number).join(', ')}`);
  }
  
  return pageBasedReferences;
}

// COMPREHENSIVE CITATION MARKER DETECTION SYSTEM
// This system supports all major academic citation formats for maximum compatibility

// Get all possible citation patterns used in academic papers
function getAllCitationPatterns() {
  return [
    // 1. NUMBERED BRACKET FORMATS (Most Common in Academic Papers)
    /\[\d+\]/g,                           // [1], [2], [123]
    /\[\d+,\s*\d+\]/g,                    // [1, 2], [3, 4]
    /\[\d+,\s*\d+,\s*\d+\]/g,             // [1, 2, 3]
    /\[\d+-\d+\]/g,                       // [1-3], [5-8]
    /\[\d+,\s*\d+-\d+\]/g,                // [1, 2-4]
    /\[\d+-\d+,\s*\d+\]/g,                // [1-3, 5]
    /\[\d+-\d+,\s*\d+-\d+\]/g,            // [1-3, 5-7]
    /\[\d+,\s*\d+,\s*\d+,\s*\d+\]/g,      // [1, 2, 3, 4]
    /\[\d+,\s*\d+,\s*\d+-\d+\]/g,         // [1, 2, 3-5]
    /\[\d+-\d+,\s*\d+,\s*\d+\]/g,         // [1-3, 4, 5]
    
    // 2. AUTHOR-YEAR FORMATS (APA, Chicago, Harvard, etc.)
    /\(\w+\s+\d{4}\)/g,                    // (Smith 2020)
    /\(\w+\s+et\s+al\.\s+\d{4}\)/g,        // (Smith et al. 2020)
    /\(\w+\s+&\s+\w+\s+\d{4}\)/g,          // (Smith & Jones 2020)
    /\(\w+\s+and\s+\w+\s+\d{4}\)/g,        // (Smith and Jones 2020)
    /\(\w+\s+\d{4}[a-z]?\)/g,             // (Smith 2020a), (Smith 2020b)
    /\(\w+\s+et\s+al\.\s+\d{4}[a-z]?\)/g, // (Smith et al. 2020a)
    /\(\w+\s+&\s+\w+\s+\d{4}[a-z]?\)/g,   // (Smith & Jones 2020a)
    /\(\w+\s+and\s+\w+\s+\d{4}[a-z]?\)/g, // (Smith and Jones 2020a)
    
    // 3. MULTIPLE AUTHOR-YEAR FORMATS
    /\(\w+\s+\d{4};\s*\w+\s+\d{4}\)/g,     // (Smith 2020; Jones 2021)
    /\(\w+\s+et\s+al\.\s+\d{4};\s*\w+\s+\d{4}\)/g, // (Smith et al. 2020; Jones 2021)
    /\(\w+\s+\d{4},\s*\d{4}\)/g,           // (Smith 2020, 2021)
    /\(\w+\s+et\s+al\.\s+\d{4},\s*\d{4}\)/g, // (Smith et al. 2020, 2021)
    /\(\w+\s+\d{4};\s*\w+\s+\d{4};\s*\w+\s+\d{4}\)/g, // (Smith 2020; Jones 2021; Brown 2022)
    
    // 4. FOOTNOTE FORMATS
    /\(\d+\)/g,                           // (1), (2), (3)
    /\(\d+,\s*\d+\)/g,                    // (1, 2), (3, 4)
    /\(\d+-\d+\)/g,                       // (1-3), (5-8)
    /\(\d+,\s*\d+-\d+\)/g,                // (1, 2-4)
    /\(\d+-\d+,\s*\d+\)/g,                // (1-3, 5)
    /\(\d+,\s*\d+,\s*\d+\)/g,             // (1, 2, 3)
    
    // 5. SUPERSCRIPT FORMATS
    /^\d+$/gm,                            // 1, 2, 3 (standalone numbers)
    /\s\d+\s/g,                           // 1 , 2 , 3 (spaced numbers)
    
    // 6. ALPHANUMERIC FORMATS
    /\[[A-Z]\d+\]/g,                      // [A1], [B2], [C3]
    /\[[A-Z]\d+,\s*[A-Z]\d+\]/g,          // [A1, B2]
    /\[[A-Z]\d+-\d+\]/g,                  // [A1-3]
    /\[[A-Z]\d+,\s*[A-Z]\d+-\d+\]/g,      // [A1, B2-4]
    
    // 7. ROMAN NUMERAL FORMATS
    /\[[ivxlcdm]+\]/gi,                   // [i], [ii], [iii], [iv]
    /\[[ivxlcdm]+,\s*[ivxlcdm]+\]/gi,     // [i, ii], [iii, iv]
    /\[[ivxlcdm]+-[ivxlcdm]+\]/gi,        // [i-iii], [iv-vi]
    
    // 8. COMBINED FORMATS
    /\[\d+[a-z]\]/g,                      // [1a], [2b], [3c]
    /\[\d+[a-z],\s*\d+[a-z]\]/g,          // [1a, 2b]
    /\[\d+[a-z]-\d+[a-z]\]/g,             // [1a-3c]
    
    // 9. SPECIAL FORMATS
    /\[\*\d+\]/g,                         // [*1], [*2] (special markers)
    /\[\d+\*\]/g,                         // [1*], [2*] (special markers)
    /\[\d+\+\]/g,                         // [1+], [2+] (special markers)
    /\[\+\d+\]/g,                         // [+1], [+2] (special markers)
    
    // 10. INLINE CITATION FORMATS WITH PAGE NUMBERS
    /\(\w+\s+\d{4},\s*p\.\s*\d+\)/g,      // (Smith 2020, p. 123)
    /\(\w+\s+\d{4},\s*pp\.\s*\d+-\d+\)/g, // (Smith 2020, pp. 123-125)
    /\(\w+\s+\d{4},\s*para\.\s*\d+\)/g,   // (Smith 2020, para. 5)
    /\(\w+\s+\d{4},\s*section\s*\d+\)/g,  // (Smith 2020, section 3)
    /\(\w+\s+\d{4},\s*\d+\)/g,            // (Smith 2020, 123)
    /\(\w+\s+\d{4},\s*\d+-\d+\)/g,        // (Smith 2020, 123-125)
    /\(\w+\s+\d{4},\s*\d+,\s*\d+\)/g,     // (Smith 2020, 123, 125)
    
    // 11. CHAPTER/SECTION FORMATS
    /\(\w+\s+\d{4},\s*ch\.\s*\d+\)/g,     // (Smith 2020, ch. 3)
    /\(\w+\s+\d{4},\s*chapter\s*\d+\)/g,  // (Smith 2020, chapter 3)
    /\(\w+\s+\d{4},\s*vol\.\s*\d+\)/g,    // (Smith 2020, vol. 2)
    /\(\w+\s+\d{4},\s*volume\s*\d+\)/g,   // (Smith 2020, volume 2)
    
    // 12. URL AND DOI FORMATS
    /\(\w+\s+\d{4},\s*retrieved\s+from\s+https?:\/\/[^\s)]+\)/gi, // (Smith 2020, retrieved from http://...)
    /\(\w+\s+\d{4},\s*doi:\s*[^\s)]+\)/gi, // (Smith 2020, doi: 10.1000/123)
    
    // 13. MULTIPLE YEAR FORMATS
    /\(\w+\s+\d{4}[a-z]?,\s*\d{4}[a-z]?\)/g, // (Smith 2020a, 2021b)
    /\(\w+\s+et\s+al\.\s+\d{4}[a-z]?,\s*\d{4}[a-z]?\)/g, // (Smith et al. 2020a, 2021b)
    
    // 14. COMPLEX MULTIPLE CITATIONS
    /\(\w+\s+et\s+al\.\s+\d{4};\s*\w+\s+et\s+al\.\s+\d{4}\)/g, // (Smith et al. 2020; Jones et al. 2021)
    
    // 15. CUSTOM FORMATS
    /\[\d+[a-z]\d+\]/g,                   // [1a2], [2b3] (custom formats)
    /\[\d+[a-z]\d+[a-z]\]/g,              // [1a2b], [2c3d] (custom formats)
    
    // 16. SPACED FORMATS
    /\[\s*\d+\s*\]/g,                     // [ 1 ], [ 2 ] (spaced brackets)
    /\[\s*\d+,\s*\d+\s*\]/g,              // [ 1 , 2 ] (spaced brackets with comma)
    /\[\s*\d+-\d+\s*\]/g,                 // [ 1 - 3 ] (spaced brackets with dash)
    
    // 17. PARENTHESIS WITH SPACES
    /\(\s*\d+\s*\)/g,                     // ( 1 ), ( 2 ) (spaced parentheses)
    /\(\s*\d+,\s*\d+\s*\)/g,              // ( 1 , 2 ) (spaced parentheses with comma)
    /\(\s*\d+-\d+\s*\)/g,                 // ( 1 - 3 ) (spaced parentheses with dash)
    
    // 18. MIXED FORMATS
    /\[\d+\]\s*\(\w+\s+\d{4}\)/g,          // [1] (Smith 2020) (mixed formats)
    /\(\w+\s+\d{4}\)\s*\[\d+\]/g,         // (Smith 2020) [1] (mixed formats)
    
    // 19. SPECIAL ACADEMIC FORMATS
    /\(\w+\s+\d{4},\s*as\s+cited\s+in\s+\w+\s+\d{4}\)/g, // (Smith 2020, as cited in Jones 2021)
    /\(\w+\s+\d{4},\s*in\s+\w+\s+\d{4}\)/g, // (Smith 2020, in Jones 2021)
    /\(\w+\s+\d{4},\s*quoted\s+in\s+\w+\s+\d{4}\)/g, // (Smith 2020, quoted in Jones 2021)
    
    // 20. IEEE FORMATS
    /\[\d+\]/g,                           // [1] (IEEE standard)
    /\[\d+,\s*\d+\]/g,                    // [1, 2] (IEEE multiple)
    /\[\d+-\d+\]/g,                       // [1-3] (IEEE range)
    
    // 21. NATURE/SCIENCE FORMATS
    /\(\d+\)/g,                           // (1) (Nature/Science style)
    /\(\d+,\s*\d+\)/g,                    // (1, 2) (Nature/Science multiple)
    /\(\d+-\d+\)/g,                       // (1-3) (Nature/Science range)
    
    // 22. VANCCOUVER FORMATS
    /\(\d+\)/g,                           // (1) (Vancouver style)
    /\(\d+,\s*\d+\)/g,                    // (1, 2) (Vancouver multiple)
    /\(\d+-\d+\)/g,                       // (1-3) (Vancouver range)
    
    // 23. CHICAGO FORMATS
    /\(\w+\s+\d{4}\)/g,                   // (Smith 2020) (Chicago author-date)
    /\(\w+\s+et\s+al\.\s+\d{4}\)/g,        // (Smith et al. 2020) (Chicago author-date)
    /\(\d+\)/g,                           // (1) (Chicago notes)
    
    // 24. MLA FORMATS
    /\(\w+\s+\d{4}\)/g,                   // (Smith 2020) (MLA)
    /\(\w+\s+et\s+al\.\s+\d{4}\)/g,        // (Smith et al. 2020) (MLA)
    
    // 25. HARVARD FORMATS
    /\(\w+\s+\d{4}\)/g,                   // (Smith 2020) (Harvard)
    /\(\w+\s+et\s+al\.\s+\d{4}\)/g,        // (Smith et al. 2020) (Harvard)
    
    // 26. TURABIAN FORMATS
    /\(\w+\s+\d{4}\)/g,                   // (Smith 2020) (Turabian)
    /\(\w+\s+et\s+al\.\s+\d{4}\)/g,        // (Smith et al. 2020) (Turabian)
    
    // 27. ACS FORMATS
    /\(\d+\)/g,                           // (1) (ACS)
    /\(\d+,\s*\d+\)/g,                    // (1, 2) (ACS multiple)
    /\(\d+-\d+\)/g,                       // (1-3) (ACS range)
    
    // 28. AMA FORMATS
    /\(\d+\)/g,                           // (1) (AMA)
    /\(\d+,\s*\d+\)/g,                    // (1, 2) (AMA multiple)
    /\(\d+-\d+\)/g,                       // (1-3) (AMA range)
    
    // 29. NLM FORMATS
    /\(\d+\)/g,                           // (1) (NLM)
    /\(\d+,\s*\d+\)/g,                    // (1, 2) (NLM multiple)
    /\(\d+-\d+\)/g,                       // (1-3) (NLM range)
    
    // 30. CSE FORMATS
    /\(\d+\)/g,                           // (1) (CSE)
    /\(\d+,\s*\d+\)/g,                    // (1, 2) (CSE multiple)
    /\(\d+-\d+\)/g,                       // (1-3) (CSE range)
    
    // 31. LEGAL CITATION FORMATS
    /Supra\./gi,                          // Supra. (legal citation)
    /Ibid\./gi,                           // Ibid. (legal citation)
    /Ibid/gi,                             // Ibid (legal citation without period)
    /Supra/gi,                            // Supra (legal citation without period)
    
    // 32. LEGAL JOURNAL FORMATS
    /\d+\s+[A-Z][A-Z\s]+[A-Z]\s+\d+\s*\(\d{4}\)\.?/g, // "9 JOURNAL OF LEGAL STUDIES AND RESEARCH 451 (2023)"
    /\d+\s+[A-Z][A-Z\s]+[A-Z]\s+\d+-\d+\s*\(\d{4}\)\.?/g, // "9 JOURNAL OF LEGAL STUDIES AND RESEARCH 451-460 (2023)"
    /\d+\s+[A-Z][A-Z\s]+[A-Z]\s+\d+,\s*\d+\s*\(\d{4}\)\.?/g, // "9 JOURNAL OF LEGAL STUDIES AND RESEARCH 451, 460 (2023)"
    
    // 33. LEGAL CASE CITATION FORMATS
    /\d+\s+[A-Z][A-Z\s]+[A-Z]\s+\d+\s*\(\d{4}\)\.?/g, // Case citations
    /[A-Z][a-z]+\s+v\.\s+[A-Z][a-z]+\s+\d+\s+[A-Z][A-Z\s]+[A-Z]\s+\d+\s*\(\d{4}\)\.?/g, // "Smith v. Jones 123 F.3d 456 (2023)"
    
    // 34. LEGAL STATUTE CITATION FORMATS
    /\d+\s+U\.S\.C\.\s+\d+\s*\(\d{4}\)\.?/g, // "42 U.S.C. 1983 (2023)"
    /\d+\s+U\.S\.C\.A\.\s+\d+\s*\(\d{4}\)\.?/g, // "42 U.S.C.A. 1983 (2023)"
    /\d+\s+F\.R\.C\.P\.\s+\d+\s*\(\d{4}\)\.?/g, // "Rule 12 F.R.C.P. (2023)"
    
    // 35. LEGAL REGULATION CITATION FORMATS
    /\d+\s+C\.F\.R\.\s+\d+\.\d+\s*\(\d{4}\)\.?/g, // "45 C.F.R. 164.502 (2023)"
    /\d+\s+Fed\.\s+Reg\.\s+\d+\s*\(\d{4}\)\.?/g, // "45 Fed. Reg. 12345 (2023)"
    
    // 36. LEGAL TREATISE CITATION FORMATS
    /\d+\s+[A-Z][A-Z\s]+[A-Z]\s+\d+\s*\(\d{4}\)\.?/g, // Treatise citations
    /[A-Z][a-z]+\s+[A-Z][a-z]+,\s+[A-Z][A-Z\s]+[A-Z]\s+\d+\s*\(\d{4}\)\.?/g, // "Smith Jones, LEGAL TREATISE 123 (2023)"
    
    // 37. LEGAL RESTATEMENT CITATION FORMATS
    /Restatement\s+\(\w+\)\s+\w+\s+\d+\s*\(\d{4}\)\.?/g, // "Restatement (Second) Torts 123 (2023)"
    /Restatement\s+\(\w+\)\s+\w+\s+\d+\.\d+\s*\(\d{4}\)\.?/g, // "Restatement (Second) Torts 123.4 (2023)"
    
    // 38. LEGAL UNIFORM LAW CITATION FORMATS
    /Uniform\s+[A-Z][A-Z\s]+[A-Z]\s+Act\s+\d+\s*\(\d{4}\)\.?/g, // "Uniform Commercial Code Act 123 (2023)"
    /U\.C\.C\.\s+\d+\s*\(\d{4}\)\.?/g, // "U.C.C. 123 (2023)"
    
    // 39. LEGAL CONSTITUTIONAL CITATION FORMATS
    /U\.S\.\s+Const\.\s+art\.\s+\d+,\s*§\s*\d+\s*\(\d{4}\)\.?/g, // "U.S. Const. art. I, § 8 (2023)"
    /U\.S\.\s+Const\.\s+amend\.\s+\d+\s*\(\d{4}\)\.?/g, // "U.S. Const. amend. I (2023)"
    
    // 40. LEGAL ADMINISTRATIVE CITATION FORMATS
    /\d+\s+[A-Z][A-Z\s]+[A-Z]\s+\d+\s*\(\d{4}\)\.?/g, // Administrative citations
    /[A-Z][a-z]+\s+[A-Z][a-z]+,\s+\d+\s+[A-Z][A-Z\s]+[A-Z]\s+\d+\s*\(\d{4}\)\.?/g, // "Smith Jones, 123 ADMINISTRATIVE LAW 456 (2023)"
    
    // 41. SUPERSCRIPT CITATION FORMATS
    /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\^(\d{1,3})/g, // Author^1, Author Name^23
  ];
}

// ENHANCED: Updated function to use comprehensive citation patterns
function countPotentialCitations(text) {
  const citationPatterns = getAllCitationPatterns();

  let totalCount = 0;
  const patternCounts = {};
  
  citationPatterns.forEach((pattern, index) => {
    const matches = text.match(pattern);
    if (matches) {
      totalCount += matches.length;
      patternCounts[index] = matches.length;
    }
  });
  
  // Log detailed breakdown for debugging
  const activePatterns = Object.keys(patternCounts).length;
  console.log(`🔢 Found ${totalCount} citation markers using ${activePatterns} different patterns`);
  
  // Log top patterns for debugging
  const topPatterns = Object.entries(patternCounts)
    .sort(([,a], [,b]) => b - a)
    .slice(0, 5);
  
  if (topPatterns.length > 0) {
    console.log(`📊 Top citation patterns: ${topPatterns.map(([idx, count]) => `Pattern ${idx}: ${count}`).join(', ')}`);
  }
  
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
  console.log(`📄 Reference section: ${referenceData.section.length} chars`);
  console.log(`📄 Original expectation: ${referenceData.expectedCitations} citations`);
  console.log(`📄 Section starts at position: ${referenceData.startPos} in document`);
  console.log(`📄 Section preview: "${referenceData.section.substring(0, 300)}..."`);

  // Handle different extraction methods
  if (referenceData.isFootnoteExtraction) {
    console.log(`📝 Processing footnote-style citations...`);
    return extractCitationsFromFootnotesData(referenceData);
  } else if (referenceData.isMainTextFallback) {
    console.log(`📝 Processing main text fallback citations...`);
    return extractCitationsFromMainText(referenceData);
  } else {
    // Traditional reference section processing
    console.log(`📝 Processing traditional reference section...`);
    return extractCitationsFromTraditionalReference(referenceData);
  }
}

// Extract citations from traditional reference sections
function extractCitationsFromTraditionalReference(referenceData) {
  // More intelligent estimation of expected citations
  const actualCitationNumbers = extractAllCitationNumbers(referenceData.section);
  const realisticMaxCitation = Math.max(...actualCitationNumbers.filter(num => num <= 1000), 0); // Cap at 1000 to avoid year inflation

  console.log(`📄 Realistic expectation: ${realisticMaxCitation} citations (based on actual citation numbers found)`);
  
  // Use the more realistic expectation
  const effectiveExpectedCitations = Math.min(realisticMaxCitation, referenceData.expectedCitations);
  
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
  // Use a more intelligent approach: stop after finding 10 consecutive missing citations
  let consecutiveMisses = 0;
  const maxConsecutiveMisses = 10;
  
  for (let i = 1; i <= effectiveExpectedCitations && consecutiveMisses < maxConsecutiveMisses; i++) {
    const citation = extractSingleCitationByNumber(referenceData.section, i);
    if (citation) {
      allCitations.push(citation);
      consecutiveMisses = 0; // Reset consecutive misses counter
      console.log(`📝 [${i}] "${citation.title.substring(0, 50)}..." by ${citation.authors[0] || 'Unknown'}`);
    } else {
      consecutiveMisses++;
      if (consecutiveMisses <= 5) { // Only log first 5 misses to reduce noise
      console.log(`❌ [${i}] Not found or invalid`);
      } else if (consecutiveMisses === 6) {
        console.log(`⚠️ [${i}] Not found - stopping detailed logging after 5 consecutive misses`);
      }
    }
  }
  
  if (consecutiveMisses >= maxConsecutiveMisses) {
    console.log(`🛑 Stopped extraction after ${maxConsecutiveMisses} consecutive missing citations`);
  }

  console.log(`📊 EXTRACTION COMPLETE: Found ${allCitations.length}/${effectiveExpectedCitations} citations (${Date.now() - startTime}ms)`);
  return allCitations;
}


// Extract citations from footnote data (Phase 2 processing)
function extractCitationsFromFootnotesData(referenceData) {
  console.log(`📝 Converting footnotes to citation format...`);
  
  if (!referenceData.citationDetails || referenceData.citationDetails.length === 0) {
    console.log(`❌ No footnote citation details found`);
    return [];
  }

  const allCitations = [];
  
  for (const footnote of referenceData.citationDetails) {
    // Debug: Check footnote structure
    console.log(`🔍 Processing footnote:`, footnote);
    
    // Convert footnote to citation format
    const citation = {
      citationMarker: `[${footnote.number}]`,
      title: extractTitleFromFootnote(footnote.text),
      authors: extractAuthorsFromFootnote(footnote.text),
      year: extractYearFromFootnote(footnote.text),
      venue: extractVenueFromFootnote(footnote.text),
      url: extractUrlFromFootnote(footnote.text),
      doi: extractDoiFromFootnote(footnote.text),
      rawText: footnote.text,
      source: 'footnote_extraction',
      footnoteNumber: footnote.number,
      confidence: footnote.confidence || 0.8
    };
    
    // Debug: Check created citation
    console.log(`🔍 Created citation:`, citation);
    
    allCitations.push(citation);
    console.log(`📝 Footnote ${footnote.number}: "${citation.title}" by ${citation.authors[0] || 'Unknown'}`);
  }
  
  console.log(`📊 FOOTNOTE EXTRACTION COMPLETE: Found ${allCitations.length} citations`);
  return allCitations;
}


// Helper functions for extracting metadata from footnotes
function extractTitleFromFootnote(text) {
  if (!text || typeof text !== 'string') return 'Unknown Title';
  
  // ENHANCED: For journal citations (e.g., "9 JOURNAL OF LEGAL STUDIES AND RESEARCH 451 (2023)")
  const journalMatch = text.match(/^\d+\s+([A-Z\s]+)\s+\d+\s+\([^)]+\)/);
  if (journalMatch) {
    return journalMatch[1].trim();
  }
  
  // ENHANCED: For legal citations, extract the act/law name
  if (text.includes('Act') || text.includes('Code') || text.includes('§')) {
    const actMatch = text.match(/([A-Z][^,]+(?:Act|Code|Law)[^,]*)/);
    if (actMatch) {
      return actMatch[1].trim();
    }
  }
  
  // ENHANCED: For academic citations, try to extract title
  // Pattern: "Author, Title, Journal, Vol, Pages (Year)"
  const academicMatch = text.match(/^[^,]+,\s*([^,]+),\s*\d+\s+[A-Z\s]+,/);
  if (academicMatch) {
    return academicMatch[1].trim();
  }
  
  // ENHANCED: For newspaper/blog citations (e.g., "Prashant Reddy, Interim justice: Troubling trend, Business Standard (Mar. 30, 2013)")
  if (text.includes('Business Standard') || text.includes('Taylor Wessing') || text.includes('Mar.') || text.includes('Jan.') || text.includes('Feb.') || text.includes('Apr.') || text.includes('May') || text.includes('Jun.') || text.includes('Jul.') || text.includes('Aug.') || text.includes('Sep.') || text.includes('Oct.') || text.includes('Nov.') || text.includes('Dec.')) {
    // Pattern: "Author, Title, Publication (Date)"
    const newspaperMatch = text.match(/^[^,]+,\s*([^,]+),\s*[^,]+/);
    if (newspaperMatch) {
      return newspaperMatch[1].trim();
    }
  }
  
  // ENHANCED: For URL-only citations, extract title from filename or URL path
  if (text.includes('http') && !text.includes(',')) {
    const urlMatch = text.match(/https?:\/\/[^\/]+\/([^\/]+)/);
    if (urlMatch) {
      const filename = urlMatch[1];
      // Decode URL-encoded characters
      const decodedFilename = decodeURIComponent(filename);
      // Remove file extension and clean up
      const title = decodedFilename.replace(/\.[^/.]+$/, '').replace(/%20/g, ' ').replace(/-/g, ' ');
      if (title.length > 5) {
        return title;
      }
    }
    
    // ENHANCED: Extract title from URL path segments
    const pathSegments = text.match(/https?:\/\/[^\/]+\/([^\/\s]+)/g);
    if (pathSegments) {
      for (const segment of pathSegments) {
        const cleanSegment = segment.replace(/https?:\/\/[^\/]+\//, '');
        const decodedSegment = decodeURIComponent(cleanSegment);
        const title = decodedSegment.replace(/\.[^/.]+$/, '').replace(/%20/g, ' ').replace(/-/g, ' ');
        if (title.length > 10 && title.length < 100) {
          return title;
        }
      }
    }
    
    // ENHANCED: Extract title from URL query parameters or fragments
    const queryMatch = text.match(/[?&](?:title|name|article)=([^&]+)/i);
    if (queryMatch) {
      const title = decodeURIComponent(queryMatch[1]).replace(/-/g, ' ');
      if (title.length > 5) {
        return title;
      }
    }
    
    // Fallback to domain name
    const domainMatch = text.match(/https?:\/\/([^\/\s]+)/);
    if (domainMatch) {
      const domain = domainMatch[1].replace('www.', '');
      const domainParts = domain.split('.');
      if (domainParts.length >= 2) {
        const siteName = domainParts[0];
        if (siteName.length > 3) {
          return siteName.charAt(0).toUpperCase() + siteName.slice(1) + ' Article';
        }
      }
      return domain;
    }
  }
  
  // ENHANCED: For URLs with other content, extract title from context
  if (text.includes('http')) {
    const urlMatch = text.match(/https?:\/\/([^\/\s]+)/);
    if (urlMatch) {
      const domain = urlMatch[1].replace('www.', '');
      const domainParts = domain.split('.');
      if (domainParts.length >= 2) {
        const siteName = domainParts[0];
        if (siteName.length > 3) {
          return siteName.charAt(0).toUpperCase() + siteName.slice(1) + ' Article';
        }
      }
      return domain;
    }
  }
  
  // ENHANCED: For Ibid citations, use "Ibid" as title
  if (text.trim().toLowerCase() === 'ibid' || text.trim().toLowerCase() === 'ibid.') {
    return 'Ibid (Previous Citation)';
  }
  
  // ENHANCED: For author names, use as title with "Author" suffix
  if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*$/.test(text.trim())) {
    return `${text.trim()} (Author)`;
  }
  
  // ENHANCED: For general citations, try to extract meaningful title
  const titleMatch = text.match(/,\s*([^,]+),\s*\d+/);
  if (titleMatch) {
    return titleMatch[1].trim();
  }
  
  // ENHANCED: Look for the most descriptive part
  const parts = text.split(',');
  if (parts.length > 1) {
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i].trim();
      if (part.length > 10 && !part.includes('http') && !part.match(/^\d+$/)) {
        return part;
      }
    }
  }
  
  // ENHANCED: For incomplete titles, try to extract from URL or domain
  if (text.includes('http')) {
    const urlMatch = text.match(/https?:\/\/([^\/\s]+)/);
    if (urlMatch) {
      const domain = urlMatch[1];
      const domainParts = domain.split('.');
      if (domainParts.length >= 2) {
        const siteName = domainParts[0];
        if (siteName.length > 3) {
          return siteName.charAt(0).toUpperCase() + siteName.slice(1) + ' Article';
        }
      }
    }
  }
  
  // Fallback: use first part of text
  return text.split(',')[0] || text.substring(0, 50) + '...';
}

function extractAuthorsFromFootnote(text) {
  if (!text || typeof text !== 'string') return ['Unknown'];
  
  // For Ibid citations, no specific author
  if (text.trim().toLowerCase() === 'ibid' || text.trim().toLowerCase() === 'ibid.') {
    return ['Ibid'];
  }
  
  // ENHANCED: For academic citations, extract author names properly
  // Pattern: "Author, Title, Journal, Vol, Pages (Year)"
  const academicAuthorMatch = text.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),/);
  if (academicAuthorMatch) {
    return [academicAuthorMatch[1].trim()];
  }
  
  // ENHANCED: For newspaper/blog citations (e.g., "Prashant Reddy, Interim justice: Troubling trend, Business Standard")
  if (text.includes('Business Standard') || text.includes('Taylor Wessing') || text.includes('Mar.') || text.includes('Jan.') || text.includes('Feb.') || text.includes('Apr.') || text.includes('May') || text.includes('Jun.') || text.includes('Jul.') || text.includes('Aug.') || text.includes('Sep.') || text.includes('Oct.') || text.includes('Nov.') || text.includes('Dec.')) {
    const authorMatch = text.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),/);
    if (authorMatch) {
      return [authorMatch[1].trim()];
    }
  }
  
  // ENHANCED: For journal citations (e.g., "Kapil Mudgil, IPR and Competition Law: The Power Couple Demystified, 9 JOURNAL OF LEGAL STUDIES AND RESEARCH 451 (2023)")
  const journalAuthorMatch = text.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[^,]+,\s*\d+\s+[A-Z\s]+/);
  if (journalAuthorMatch) {
    return [journalAuthorMatch[1].trim()];
  }
  
  // ENHANCED: For legal citations, try to extract author if present
  if (text.includes('Act') || text.includes('Code') || text.includes('§')) {
    const authorMatch = text.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),/);
    if (authorMatch) {
      return [authorMatch[1].trim()];
    }
  }
  
  // ENHANCED: For URL-only citations, try to extract author from filename or context
  if (text.includes('http') && !text.includes(',')) {
    // Try to extract author from URL path or filename
    const urlMatch = text.match(/https?:\/\/[^\/]+\/([^\/]+)/);
    if (urlMatch) {
      const filename = urlMatch[1];
      // Look for author names in filename
      const authorInFilename = filename.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/);
      if (authorInFilename) {
        return [authorInFilename[1].trim()];
      }
    }
  }
  
  // For author names, extract them
  if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*$/.test(text.trim())) {
    return [text.trim()];
  }
  
  // For academic citations, extract author names
  const authorMatch = text.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/);
  if (authorMatch) {
    return [authorMatch[1].trim()];
  }
  
  return ['Unknown'];
}

function extractYearFromFootnote(text) {
  const yearMatch = text.match(/(\d{4})/);
  return yearMatch ? parseInt(yearMatch[1]) : null;
}

function extractVenueFromFootnote(text) {
  // For Ibid citations, use "Ibid" as venue
  if (text.trim() === 'Ibid') {
    return 'Ibid';
  }
  
  // For author names, use "Author" as venue
  if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*$/.test(text.trim())) {
    return 'Author';
  }
  
  // For URLs, use domain as venue
  if (text.includes('http')) {
    const urlMatch = text.match(/https?:\/\/([^\/\s]+)/);
    if (urlMatch) {
      return urlMatch[1].replace('www.', '');
    }
  }
  
  // For academic citations, try to extract journal/venue
  const venueMatch = text.match(/,\s*(\d+)\s+([A-Z][A-Z\s]+[A-Z])/);
  if (venueMatch) {
    return venueMatch[2].trim();
  }
  
  return null;
}

function extractUrlFromFootnote(text) {
  // Enhanced URL extraction using comprehensive patterns
  const urlPatterns = [
    /(https?:\/\/[^\s]+)/g,
    /https?:\/\/[^\s\n,)]+/g,
    /arxiv\.org\/[^\s\n,)]+/g,
    /doi\.org\/[^\s\n,)]+/g,
    /semanticscholar\.org\/[^\s\n,)]+/g,
    /scholar\.google\.com\/[^\s\n,)]+/g,
    /ieee\.org\/[^\s\n,)]+/g,
    /acm\.org\/[^\s\n,)]+/g,
    /springer\.com\/[^\s\n,)]+/g,
    /elsevier\.com\/[^\s\n,)]+/g,
    /wiley\.com\/[^\s\n,)]+/g,
    /nature\.com\/[^\s\n,)]+/g,
    /science\.org\/[^\s\n,)]+/g,
    /pnas\.org\/[^\s\n,)]+/g,
    /jstor\.org\/[^\s\n,)]+/g,
    /researchgate\.net\/[^\s\n,)]+/g,
    /academia\.edu\/[^\s\n,)]+/g,
    /dblp\.org\/[^\s\n,)]+/g,
    /pubmed\.ncbi\.nlm\.nih\.gov\/[^\s\n,)]+/g,
    /ncbi\.nlm\.nih\.gov\/[^\s\n,)]+/g,
    /trai\.gov\.in\/[^\s\n,)]+/g,
    /gov\.in\/[^\s\n,)]+/g,
    /\.pdf/g
  ];

  for (const pattern of urlPatterns) {
    const matches = [...text.matchAll(pattern)];
    for (const match of matches) {
      let url = match[0].trim();
      // Clean up URL
      url = url.replace(/[.,;)$]+$/, ''); // Remove trailing punctuation and parentheses
      if (url.length > 10 && url.length < 500) {
        console.log(`🔗 Found URL in footnote: ${url}`);
        return url;
      }
    }
  }
  
  return null;
}

function extractDoiFromFootnote(text) {
  // Enhanced DOI extraction using comprehensive patterns
  const doiPatterns = [
    /doi:\s*([^\s\n,)]+)/gi,
    /doi\.org\/([^\s\n,)]+)/gi,
    /(?:DOI|doi):\s*([^\s\n,)]+)/gi,
    /10\.\d{4,5}\/[^\s\n,)]+/g // DOI format starting with 10.
  ];

  for (const pattern of doiPatterns) {
    const matches = [...text.matchAll(pattern)];
    for (const match of matches) {
      const doi = match[1] || match[0];
      const cleanDoi = doi.replace(/[.,;)$]+$/, '').trim();
      if (cleanDoi.length > 10 && cleanDoi.length < 100) {
        console.log(`🔗 Found DOI in footnote: ${cleanDoi}`);
        return cleanDoi;
      }
    }
  }
  
  return null;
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
    // Enhanced URL extraction using comprehensive patterns from pdfCitationExtractor.js
    const foundUrls = [];
    const foundDois = [];
    const foundArxivIds = [];

    // Comprehensive URL patterns for academic platforms
    const urlPatterns = [
      /https?:\/\/[^\s\n,)]+/g,
      /arxiv\.org\/[^\s\n,)]+/g,
      /doi\.org\/[^\s\n,)]+/g,
      /semanticscholar\.org\/[^\s\n,)]+/g,
      /scholar\.google\.com\/[^\s\n,)]+/g,
      /ieee\.org\/[^\s\n,)]+/g,
      /acm\.org\/[^\s\n,)]+/g,
      /springer\.com\/[^\s\n,)]+/g,
      /elsevier\.com\/[^\s\n,)]+/g,
      /wiley\.com\/[^\s\n,)]+/g,
      /nature\.com\/[^\s\n,)]+/g,
      /science\.org\/[^\s\n,)]+/g,
      /pnas\.org\/[^\s\n,)]+/g,
      /jstor\.org\/[^\s\n,)]+/g,
      /researchgate\.net\/[^\s\n,)]+/g,
      /academia\.edu\/[^\s\n,)]+/g,
      /dblp\.org\/[^\s\n,)]+/g,
      /pubmed\.ncbi\.nlm\.nih\.gov\/[^\s\n,)]+/g,
      /ncbi\.nlm\.nih\.gov\/[^\s\n,)]+/g,
      /trai\.gov\.in\/[^\s\n,)]+/g,
      /gov\.in\/[^\s\n,)]+/g,
      /\.pdf/g
    ];

    for (const pattern of urlPatterns) {
      const matches = [...text.matchAll(pattern)];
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
      const matches = [...text.matchAll(pattern)];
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
      const matches = [...text.matchAll(pattern)];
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

    console.log(`🔗 Enhanced URL extraction for citation ${citationNumber}:`, {
      foundUrls: foundUrls.length,
      foundDois: foundDois.length,
      foundArxivIds: foundArxivIds.length,
      finalUrl: citation.url,
      links: citation.links
    });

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

  // ENHANCED: Pattern 1: "First Last" format at beginning (e.g., "Prashant Reddy, Interim justice")
  const firstLastPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),/;
  const firstMatch = text.match(firstLastPattern);
  if (firstMatch) {
    authors.push(firstMatch[1].trim());
    return authors; // Return early for this common pattern
  }

  // ENHANCED: Pattern 2: "Last, First" format
  const lastFirstPattern = /([A-Z][a-z]+(?:-[A-Z][a-z]+)?),\s*([A-Z][a-z]*\.?)/g;
  let match;
  while ((match = lastFirstPattern.exec(text)) !== null) {
    authors.push(`${match[1]}, ${match[2]}`);
  }

  // ENHANCED: Pattern 3: Journal citations (e.g., "Kapil Mudgil, IPR and Competition Law")
  if (authors.length === 0) {
    const journalAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[^,]+,\s*\d+\s+[A-Z\s]+/;
    const journalMatch = text.match(journalAuthorPattern);
    if (journalMatch) {
      authors.push(journalMatch[1].trim());
    }
  }

  // ENHANCED: Pattern 4: "Author et al." format
  if (authors.length === 0) {
    const etAlPattern = /([A-Z][a-z]+(?:\s+[A-Z]\.?)*)\s+et\s+al\.?/i;
    const etAlMatch = text.match(etAlPattern);
    if (etAlMatch) authors.push(etAlMatch[1] + ' et al.');
  }

  // ENHANCED: Pattern 5: Single author name at start
  if (authors.length === 0) {
    const singleAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s/;
    const singleMatch = text.match(singleAuthorPattern);
    if (singleMatch) {
      authors.push(singleMatch[1].trim());
    }
  }

  return authors.slice(0, 5); // Max 5 authors
}

// Advanced title extraction  
function extractTitleAdvanced(text, authors, year) {
  // ENHANCED: Strategy 1: Newspaper/blog citations (e.g., "Prashant Reddy, Interim justice: Troubling trend, Business Standard")
  const newspaperMatch = text.match(/^[^,]+,\s*([^,]+),\s*[^,]+/);
  if (newspaperMatch && newspaperMatch[1].length > 5) {
    return newspaperMatch[1].trim();
  }

  // ENHANCED: Strategy 2: Journal citations (e.g., "Kapil Mudgil, IPR and Competition Law: The Power Couple Demystified, 9 JOURNAL OF LEGAL STUDIES AND RESEARCH")
  const journalMatch = text.match(/^[^,]+,\s*([^,]+),\s*\d+\s+[A-Z\s]+/);
  if (journalMatch && journalMatch[1].length > 5) {
    return journalMatch[1].trim();
  }

  // ENHANCED: Strategy 3: URL-only citations - extract title from filename
  if (text.includes('http') && !text.includes(',')) {
    // ENHANCED: Extract title from URL path segments
    const pathSegments = text.match(/https?:\/\/[^\/]+\/([^\/\s]+)/g);
    if (pathSegments) {
      for (const segment of pathSegments) {
        const cleanSegment = segment.replace(/https?:\/\/[^\/]+\//, '');
        const decodedSegment = decodeURIComponent(cleanSegment);
        const title = decodedSegment.replace(/\.[^/.]+$/, '').replace(/%20/g, ' ').replace(/-/g, ' ');
        if (title.length > 10 && title.length < 100) {
          return title;
        }
      }
    }
    
    // ENHANCED: Extract title from URL query parameters or fragments
    const queryMatch = text.match(/[?&](?:title|name|article)=([^&]+)/i);
    if (queryMatch) {
      const title = decodeURIComponent(queryMatch[1]).replace(/-/g, ' ');
      if (title.length > 5) {
        return title;
      }
    }
    
    const urlMatch = text.match(/https?:\/\/[^\/]+\/([^\/]+)/);
    if (urlMatch) {
      const filename = urlMatch[1];
      const decodedFilename = decodeURIComponent(filename);
      const title = decodedFilename.replace(/\.[^/.]+$/, '').replace(/%20/g, ' ').replace(/-/g, ' ');
      if (title.length > 5) {
        return title;
      }
    }
  }

  // Strategy 4: Title in quotes
  const quotedMatch = text.match(/["'""]([^"'"]+)["'"]/);
  if (quotedMatch && quotedMatch[1].length > 5) {
    return quotedMatch[1].trim();
  }

  // Strategy 5: After authors, before year/venue
  if (authors.length > 0) {
    const authorText = authors[0].split(',')[0]; // Get last name
    const afterAuthorPattern = new RegExp(`${escapeRegex(authorText)}[^.]*?\\.\\s*([^.]+?)\\s*(?:${year}|\\.|,|$)`, 'i');
    const afterAuthorMatch = text.match(afterAuthorPattern);
    if (afterAuthorMatch && afterAuthorMatch[1].length > 5) {
      return afterAuthorMatch[1].trim();
    }
  }

  // Strategy 6: Between punctuation marks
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
    // Debug: Check if citation marker exists
    if (!citation.citationMarker) {
      console.log(`⚠️ Citation missing citationMarker:`, citation);
      continue;
    }
    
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
      let alternativeContext = findAlternativeContext(paperBody, citation, citationNumber);
      
      // For footnotes, try to find the actual footnote text in the document
      if (!alternativeContext && citation.source === 'footnote_extraction' && citation.rawText) {
        console.log(`🔍 [${citationNumber}] Trying to find footnote text in document...`);
        alternativeContext = findFootnoteTextInDocument(paperBody, citation.rawText, citationNumber);
        
        if (alternativeContext) {
          console.log(`🎯 [${citationNumber}] Found footnote text context: "${alternativeContext.substring(0, 100)}..."`);
        }
      }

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

// Find footnote text in the document for context extraction
function findFootnoteTextInDocument(paperBody, footnoteText, citationNumber) {
  // Try to find the footnote text in the document
  const lines = paperBody.split('\n');
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // Look for lines that contain the footnote text
    if (line.includes(footnoteText)) {
      // Get context around this line
      const start = Math.max(0, i - 2);
      const end = Math.min(lines.length, i + 3);
      const context = lines.slice(start, end).join(' ').trim();
      
      if (context.length > 20) {
        return context;
      }
    }
  }
  
  // If not found, try to find lines that start with the citation number
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    if (line.startsWith(`${citationNumber} `) || line.startsWith(`${citationNumber}.`)) {
      // Get context around this line
      const start = Math.max(0, i - 2);
      const end = Math.min(lines.length, i + 3);
      const context = lines.slice(start, end).join(' ').trim();
      
      if (context.length > 20) {
        return context;
      }
    }
  }
  
  return null;
}

// ENHANCED: Comprehensive citation context extraction for all formats
function findCitationContextsInText(text, citationNumber) {
  const contexts = [];
  
  // Get all possible citation patterns for this specific citation number
  const citationPatterns = [
    // Bracket formats
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[[^\\]]*${citationNumber}[^\\]]*\\][^.]*\\.)`, 'gi'),
    
    // Parenthesis formats
    new RegExp(`([^.]*\\(${citationNumber}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Author-year formats (if citationNumber is a year)
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Alphanumeric formats
    new RegExp(`([^.]*\\[[A-Z]${citationNumber}\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[[A-Z]${citationNumber}[^\\]]*\\][^.]*\\.)`, 'gi'),
    
    // Roman numeral formats
    new RegExp(`([^.]*\\[[ivxlcdm]*${citationNumber}[ivxlcdm]*\\][^.]*\\.)`, 'gi'),
    
    // Combined formats
    new RegExp(`([^.]*\\[${citationNumber}[a-z]\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}[a-z][^\\]]*\\][^.]*\\.)`, 'gi'),
    
    // Special formats
    new RegExp(`([^.]*\\[\\*${citationNumber}\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}\\*\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[\\+${citationNumber}\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}\\+\\][^.]*\\.)`, 'gi'),
    
    // Spaced formats
    new RegExp(`([^.]*\\[\\s*${citationNumber}\\s*\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\(\\s*${citationNumber}\\s*\\)[^.]*\\.)`, 'gi'),
    
    // Mixed formats
    new RegExp(`([^.]*\\[${citationNumber}\\]\\s*\\([^)]+\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]+\\)\\s*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
    
    // Custom formats
    new RegExp(`([^.]*\\[${citationNumber}[a-z]\\d+\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}[a-z]\\d+[a-z]\\][^.]*\\.)`, 'gi'),
    
    // Page number formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*p\\.\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*pp\\.\\s*\\d+-\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Chapter/Section formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*ch\\.\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*chapter\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*vol\\.\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // DOI/URL formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*doi:[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*retrieved\\s+from[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Multiple citation formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*;[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Special academic formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*as\\s+cited\\s+in[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*in[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*quoted\\s+in[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Legal citation formats
    new RegExp(`([^.]*Supra[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*Ibid[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\d+\\s+[A-Z][A-Z\\s]+[A-Z]\\s+\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*[A-Z][a-z]+\\s+v\\.\\s+[A-Z][a-z]+\\s+\\d+\\s+[A-Z][A-Z\\s]+[A-Z]\\s+\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\d+\\s+U\\.S\\.C\\.\\s+\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\d+\\s+C\\.F\\.R\\.\\s+\\d+\\.\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*Restatement\\s+\\(\\w+\\)\\s+\\w+\\s+\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*U\\.S\\.\\s+Const\\.\\s+art\\.\\s+\\d+,\\s*§\\s*\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    
    // Superscript citation formats
    new RegExp(`([^.]*[A-Z][a-z]+(?:\\s+[A-Z][a-z]+)?\\^\\d{1,3}[^.]*\\.)`, 'gi'),
  ];
  
  const patterns = citationPatterns.map((pattern, index) => ({
    pattern,
    type: `comprehensive_pattern_${index}`,
    priority: 1.0 - (index * 0.02) // Slight priority decrease for later patterns
  }));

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

  console.log(`📝 [${citationNumber}] Found ${uniqueContexts.length} contexts using comprehensive patterns`);
  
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

// ENHANCED: Find exact citation marker context with comprehensive pattern support
function findExactCitationMarkerContext(paperBody, citationNumber) {
  // Use the same comprehensive patterns as findCitationContextsInText
  const citationPatterns = [
    // Bracket formats
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[[^\\]]*${citationNumber}[^\\]]*\\][^.]*\\.)`, 'gi'),
    
    // Parenthesis formats
    new RegExp(`([^.]*\\(${citationNumber}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Author-year formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Alphanumeric formats
    new RegExp(`([^.]*\\[[A-Z]${citationNumber}\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[[A-Z]${citationNumber}[^\\]]*\\][^.]*\\.)`, 'gi'),
    
    // Roman numeral formats
    new RegExp(`([^.]*\\[[ivxlcdm]*${citationNumber}[ivxlcdm]*\\][^.]*\\.)`, 'gi'),
    
    // Combined formats
    new RegExp(`([^.]*\\[${citationNumber}[a-z]\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}[a-z][^\\]]*\\][^.]*\\.)`, 'gi'),
    
    // Special formats
    new RegExp(`([^.]*\\[\\*${citationNumber}\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}\\*\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[\\+${citationNumber}\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}\\+\\][^.]*\\.)`, 'gi'),
    
    // Spaced formats
    new RegExp(`([^.]*\\[\\s*${citationNumber}\\s*\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\(\\s*${citationNumber}\\s*\\)[^.]*\\.)`, 'gi'),
    
    // Mixed formats
    new RegExp(`([^.]*\\[${citationNumber}\\]\\s*\\([^)]+\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]+\\)\\s*\\[${citationNumber}\\][^.]*\\.)`, 'gi'),
    
    // Custom formats
    new RegExp(`([^.]*\\[${citationNumber}[a-z]\\d+\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}[a-z]\\d+[a-z]\\][^.]*\\.)`, 'gi'),
    
    // Page number formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*p\\.\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*pp\\.\\s*\\d+-\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Chapter/Section formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*ch\\.\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*chapter\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*vol\\.\\s*\\d+[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // DOI/URL formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*doi:[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*retrieved\\s+from[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Multiple citation formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*;[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Special academic formats
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*as\\s+cited\\s+in[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*in[^)]*\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*quoted\\s+in[^)]*\\)[^.]*\\.)`, 'gi'),
    
    // Legal citation formats
    new RegExp(`([^.]*Supra[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*Ibid[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\d+\\s+[A-Z][A-Z\\s]+[A-Z]\\s+\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*[A-Z][a-z]+\\s+v\\.\\s+[A-Z][a-z]+\\s+\\d+\\s+[A-Z][A-Z\\s]+[A-Z]\\s+\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\d+\\s+U\\.S\\.C\\.\\s+\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\d+\\s+C\\.F\\.R\\.\\s+\\d+\\.\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*Restatement\\s+\\(\\w+\\)\\s+\\w+\\s+\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*U\\.S\\.\\s+Const\\.\\s+art\\.\\s+\\d+,\\s*§\\s*\\d+\\s*\\(\\d{4}\\)[^.]*\\.)`, 'gi'),
    
    // Superscript citation formats
    new RegExp(`([^.]*[A-Z][a-z]+(?:\\s+[A-Z][a-z]+)?\\^\\d{1,3}[^.]*\\.)`, 'gi'),
    
    // Handle cases where citation might be at sentence boundary
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*[.!?])`, 'gi'),
    new RegExp(`([^.]*\\(${citationNumber}\\)[^.]*[.!?])`, 'gi'),
    
    // Handle cases where citation might be followed by another sentence
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*\\.\\s*[^.]*)`, 'gi'),
    new RegExp(`([^.]*\\(${citationNumber}\\)[^.]*\\.\\s*[^.]*)`, 'gi'),
    
    // Additional comprehensive patterns for better context extraction
    new RegExp(`([^.]*\\[${citationNumber}[a-z]\\d+\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}[a-z]\\d+[a-z]\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[${citationNumber}[a-z]\\d+[a-z]\\d+\\][^.]*\\.)`, 'gi'),
    
    // Multi-citation formats
    new RegExp(`([^.]*\\[${citationNumber}[,\\s]*\\d+[^\\]]*\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[\\d+[,\\s]*${citationNumber}[^\\]]*\\][^.]*\\.)`, 'gi'),
    
    // Range formats
    new RegExp(`([^.]*\\[${citationNumber}-\\d+\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[\\d+-${citationNumber}\\][^.]*\\.)`, 'gi'),
    
    // Superscript formats
    new RegExp(`([^.]*\\^${citationNumber}\\^[^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\^\\[${citationNumber}\\]\\^[^.]*\\.)`, 'gi'),
    
    // Parenthetical with additional context
    new RegExp(`([^.]*\\([^)]*${citationNumber}[^)]*,\\s*[^)]+\\)[^.]*\\.)`, 'gi'),
    
    // Multiple citation markers in same sentence
    new RegExp(`([^.]*\\[${citationNumber}\\][^.]*\\[\\d+\\][^.]*\\.)`, 'gi'),
    new RegExp(`([^.]*\\[\\d+\\][^.]*\\[${citationNumber}\\][^.]*\\.)`, 'gi')
  ];

  for (const pattern of citationPatterns) {
    const matches = [...paperBody.matchAll(pattern)];
    if (matches.length > 0) {
      // Find the best match for this specific citation number
      for (const match of matches) {
        if (match[1]) {
      const fullSentence = match[1].trim();
          if (isValidSentence(fullSentence) && fullSentence.includes(`[${citationNumber}]`)) {
        console.log(`🎯 [${citationNumber}] Found exact citation marker in sentence: "${fullSentence.substring(0, 100)}..."`);
        return cleanSentence(fullSentence);
          }
        }
      }
    }
  }
  
  // If no exact match found, try to find the citation number anywhere in the text
  console.log(`🔍 [${citationNumber}] No exact marker found, searching for citation number in text...`);
  const lines = paperBody.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.includes(citationNumber) && line.length > 20) {
      // Get context around this line
      const start = Math.max(0, i - 1);
      const end = Math.min(lines.length, i + 2);
      const context = lines.slice(start, end).join(' ').trim();
      
      if (context.length > 20) {
        console.log(`🎯 [${citationNumber}] Found citation number in context: "${context.substring(0, 100)}..."`);
        return cleanSentence(context);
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
  
  // Validate Gemini API key before creating processor
  if (!process.env.GEMINI_API_KEY) {
    console.error('❌ GEMINI_API_KEY environment variable not set');
    throw new Error('GEMINI_API_KEY environment variable not set');
  }
  
  console.log(`🔑 Using Gemini API key: ${process.env.GEMINI_API_KEY.substring(0, 10)}...`);
  const processor = new SequentialCitationProcessor(process.env.GEMINI_API_KEY);
  
  // Debug: Check if processor is properly initialized
  if (!processor || !processor.validator || !processor.validator.model) {
    console.error('❌ SequentialCitationProcessor not properly initialized');
    throw new Error('SequentialCitationProcessor initialization failed');
  }
  
  // CRITICAL: Validate citations array before processing
  if (!Array.isArray(allCitations)) {
    console.error(`❌ [CRITICAL] allCitations is not an array: ${typeof allCitations}`);
    throw new Error('Citation processing failed - invalid citations array');
  }
  
  console.log(`🔒 [ISOLATION] Processing ${allCitations.length} citations for job: ${jobId}`);
  console.log(`🔒 [ISOLATION] Citations array type: ${Array.isArray(allCitations) ? 'Array' : typeof allCitations}`);
  
  const processedCitations = await processor.processCitationsSequentially(allCitations);

  console.log(`✅ [JOB ${jobId}] Sequential processing complete: ${processedCitations.length} citations processed`);
  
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

// Helper function to deduplicate citations - allows same citation with different contexts
function deduplicateCitations(allCitations) {
  console.log(`🔄 Processing ${allCitations.length} citations for context-aware deduplication`);

  const citationGroups = new Map();
  const processed = [];

  for (const citation of allCitations) {
    // Skip if completely empty or very short
    if (!citation.title || citation.title.trim().length < 3) {
      console.log(`⚠️ Skipping citation with no/minimal title: "${citation.title}"`);
      continue;
    }

    // Normalize title for grouping
    const normalizedTitle = citation.title.toLowerCase().trim()
      .replace(/[^\w\s]/g, '') // Remove punctuation
      .replace(/\s+/g, ' '); // Normalize whitespace

    // Check if we have a similar citation already
    let foundGroup = false;
    for (const [groupKey, group] of citationGroups) {
      const groupNormalized = group[0].title.toLowerCase().trim()
        .replace(/[^\w\s]/g, '')
        .replace(/\s+/g, ' ');

      // Check for exact match
      if (normalizedTitle === groupNormalized) {
        // Same citation - check if context is different
        const hasDifferentContext = group.every(existing => 
          !existing.context || !citation.context || 
          existing.context !== citation.context
        );
        
        // ENHANCED: Also check if citation markers are different (different usage contexts)
        const hasDifferentMarkers = group.every(existing => 
          !existing.citationMarker || !citation.citationMarker || 
          existing.citationMarker !== citation.citationMarker
        );
        
        if (hasDifferentContext || hasDifferentMarkers) {
          group.push(citation);
          console.log(`📝 Added citation with different context/marker: "${citation.title}" (context: ${hasDifferentContext}, marker: ${hasDifferentMarkers})`);
          foundGroup = true;
          break;
        } else {
          console.log(`📝 Skipping duplicate citation with same context and marker: "${citation.title}"`);
          foundGroup = true;
          break;
        }
      }

      // Check for partial duplicates (90%+ word overlap)
      const words1 = normalizedTitle.split(' ').filter(w => w.length > 2);
      const words2 = groupNormalized.split(' ').filter(w => w.length > 2);

      if (words1.length > 0 && words2.length > 0) {
        const commonWords = words1.filter(w => words2.includes(w));
        const similarity = (commonWords.length * 2) / (words1.length + words2.length);

        if (similarity > 0.9) {
          // Similar citation - check if context is different
          const hasDifferentContext = group.every(existing => 
            !existing.context || !citation.context || 
            existing.context !== citation.context
          );
          
          // ENHANCED: Also check if citation markers are different
          const hasDifferentMarkers = group.every(existing => 
            !existing.citationMarker || !citation.citationMarker || 
            existing.citationMarker !== citation.citationMarker
          );
          
          if (hasDifferentContext || hasDifferentMarkers) {
            group.push(citation);
            console.log(`📝 Added similar citation (${Math.round(similarity * 100)}%) with different context/marker: "${citation.title}" (context: ${hasDifferentContext}, marker: ${hasDifferentMarkers})`);
            foundGroup = true;
            break;
          } else {
            console.log(`📝 Skipping similar duplicate (${Math.round(similarity * 100)}%) with same context and marker: "${citation.title}"`);
            foundGroup = true;
            break;
          }
        }
      }
    }

    // If no group found, create a new one
    if (!foundGroup) {
      const groupKey = normalizedTitle;
      citationGroups.set(groupKey, [citation]);
      console.log(`📝 Created new citation group: "${citation.title}"`);
    }
  }

  // Flatten all groups into final array
  for (const group of citationGroups.values()) {
    processed.push(...group);
  }

  console.log(`✅ Processed to ${processed.length} citations (${citationGroups.size} unique titles with multiple contexts allowed)`);
  return processed;
}

// Helper function to enrich citations with metadata
async function enrichCitationsWithMetadata(citations) {
  console.log(`🔍 Enriching ${citations.length} citations with metadata`);

  // For now, just add IDs and clean up the data
  // In a full implementation, you'd call external APIs to get more metadata
  const enriched = citations.map((citation, index) => {
    // Preserve extracted URLs and links
    let finalUrl = null;
    let links = null;
    
    // Priority 1: Use extracted URL from citation processing
    if (citation.url) {
      finalUrl = citation.url;
      console.log(`🔗 Preserving extracted URL for citation ${index + 1}: ${finalUrl}`);
    }
    // Priority 2: Use arxivId to construct URL
    else if (citation.arxivId) {
      finalUrl = `https://arxiv.org/abs/${citation.arxivId}`;
      console.log(`🔗 Using arXiv URL for citation ${index + 1}: ${finalUrl}`);
    }
    
    // Preserve extracted links if available
    if (citation.links) {
      links = citation.links;
      console.log(`🔗 Preserving extracted links for citation ${index + 1}:`, links);
    }
    
    // If we have a URL but no links object, create one
    if (finalUrl && !links) {
      links = {
        urls: [finalUrl],
        dois: citation.doi ? [citation.doi] : [],
        arxivIds: citation.arxivId ? [citation.arxivId] : []
      };
    }
    
    const enrichedCitation = {
      id: `citation-${index + 1}`,
      title: citation.title || 'Unknown Title',
      authors: Array.isArray(citation.authors) ? citation.authors : [],
      year: citation.year || null,
      semanticType: citation.semanticType || 'background',
      relationship: citation.relationship || 'Related work',
      context: citation.context || '',
      arxivId: citation.arxivId || null,
      doi: citation.doi || null,
      url: finalUrl,
      links: links,
      enrichedAt: new Date().toISOString()
    };
    
    console.log(`🔍 Enriched citation ${index + 1}:`, {
      id: enrichedCitation.id,
      title: enrichedCitation.title,
      url: enrichedCitation.url,
      links: enrichedCitation.links
    });
    
    return enrichedCitation;
  });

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
            (entryTitle.length >= 24 && (entryTitle.includes(searchTitle) || searchTitle.includes(entryTitle)))) {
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

          if (similarity > 0.75) {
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
export async function buildCitationTreeFromContent(paperInput, options = {}) {
  const onProgress = typeof options?.onProgress === 'function' ? options.onProgress : null;
  const reportProgress = async (progress, message) => {
    if (!onProgress) return;
    try {
      await onProgress(progress, message);
    } catch (e) {
      console.warn('⚠️ buildCitationTreeFromContent onProgress callback failed:', e?.message || e);
    }
  };

  // Handle logging properly for both string and object inputs
  const logTitle = typeof paperInput === 'object' ? paperInput.title : paperInput;
  console.log(`🌳 Building citation tree for: "${logTitle}"`);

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
      const skipArxivResolution = Boolean(options?.skipArxivResolution);
      if (!skipArxivResolution) {
        arxivId = await searchForArxivId(paperInput);
      } else {
        console.log(
          `ℹ️ Skipping arXiv title resolution (journal / DOI / PMID path) — using Semantic Scholar graph`
        );
        arxivId = null;
      }
      if (arxivId) {
        console.log(`✅ Found arXiv ID from search: ${arxivId}`);
      } else {
        console.warn(
          `⚠️ Could not resolve arXiv ID for "${paperInput}". Trying publisher PDF, then Semantic Scholar citation graph.`
        );

        const journalDoi = options?.citationGraphDoi || null;
        if (journalDoi) {
          try {
            const { resolvePaperPdf } = await import('@/lib/paper_search/pdfResolver.js');
            const publisherPdf = await resolvePaperPdf(
              {
                doi: journalDoi,
                title: options?.requestedTitle || paperInput,
                url: `https://doi.org/${journalDoi}`,
              },
              { download: true, timeout: 25000 }
            );
            if (publisherPdf?.buffer) {
              pdfBuffer = publisherPdf.buffer;
              title = options?.requestedTitle || paperInput;
              paperMetadata = {
                title,
                doi: journalDoi,
                type: 'pdf_upload',
                filename: `${String(journalDoi).replace(/[^\w.-]+/g, '_')}.pdf`,
                authors: [],
                abstract: '',
                year: null,
                url: `https://doi.org/${journalDoi}`,
                pdfUrl: publisherPdf.pdfUrl || null,
              };
              try {
                const { fetchCrossrefWorkByDoi } = await import(
                  '@/lib/citationMetadataEnrichment.js'
                );
                const work = await fetchCrossrefWorkByDoi(journalDoi);
                if (work?.title) {
                  title = work.title;
                  paperMetadata = {
                    ...paperMetadata,
                    title: work.title,
                    authors: work.authors || [],
                    year: work.year || null,
                    abstract: work.abstract || '',
                    url: work.url || paperMetadata.url,
                    venue: work.venue || null,
                  };
                }
              } catch (metaErr) {
                console.warn(
                  `⚠️ Crossref root metadata skipped: ${metaErr?.message || metaErr}`
                );
              }
              console.log(
                `📄 Publisher PDF ready for citation analysis (${pdfBuffer.length} bytes via ${publisherPdf.resolvedVia})`
              );
            }
          } catch (pdfErr) {
            console.warn(
              `⚠️ Publisher PDF download failed: ${pdfErr?.message || pdfErr}`
            );
          }
        }

        if (!pdfBuffer) {
          throw new Error(
            'Could not download the paper PDF. Citation relationship reasoning requires the full text — bibliography-only graphs are not returned.'
          );
        }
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

  // Step 4: Extract Raw Text from PDF with Position-Aware Parser
  console.log(`📃 Extracting raw text from PDF...`);
  const pdfTextTracks = await extractTextFromPDF(pdfBuffer);
  const rawText = pdfTextTracks.linear;
  const referenceLayoutText = pdfTextTracks.withNewlines || rawText;
  const pdfDocumentInfo = pdfTextTracks.info || {};

  if (!rawText || rawText.length === 0) {
    throw new Error('No text could be extracted from the PDF');
  }

  // Step 4.1: Try Position-Aware PDF Parsing for Footnotes
  console.log(`🔍 Attempting position-aware PDF parsing for footnotes...`);
  let positionAwareFootnotes = null;
  try {
    const positionParser = new PositionAwarePdfParser();
    const positionData = await positionParser.parsePdfWithPositions(pdfBuffer);
    
    if (positionData.footnotes && positionData.footnotes.length > 0) {
      console.log(`✅ Position-aware parser found ${positionData.footnotes.length} footnotes across ${positionData.pagesWithFootnotes} pages`);
      positionAwareFootnotes = positionParser.convertFootnotesToReferenceData(positionData.footnotes);
    } else {
      console.log(`📝 Position-aware parser found no footnotes, will use fallback methods`);
    }
  } catch (positionError) {
    console.log(`⚠️ Position-aware parsing failed: ${positionError.message}, using fallback methods`);
  }

  // Step 4.5: Extract metadata from PDF text (for PDF uploads) — same quality bar as arXiv path when possible
  let resolvedPdfArxivId = null;
  if (paperMetadata.type === 'pdf_upload') {
    console.log(`🔍 Extracting metadata from PDF text...`);
    const extractedMetadata = extractMetadataFromPDFText(rawText, paperMetadata.filename, {
      pdfInfo: pdfDocumentInfo,
    });

    const arxivFromFilename = extractArxivIdFromFilename(paperMetadata.filename || '');
    const arxivFromText = (extractedMetadata.links || [])
      .filter((l) => l && l.type === 'arxiv' && l.value)
      .map((l) => l.value)[0];
    const arxivToResolve = arxivFromFilename || arxivFromText;
    let arxivEnriched = null;
    if (arxivToResolve) {
      resolvedPdfArxivId = arxivToResolve.replace(/v\d+$/i, '') || arxivToResolve;
      console.log(`📄 Resolving arXiv metadata for upload: ${arxivToResolve}`);
      arxivEnriched = await fetchArxivApiMetadata(arxivToResolve);
    }

    const normalizedLinks = normalizePdfLinksForFrontend(extractedMetadata.links);

    const fileStem = (paperMetadata.filename || '').replace(/\.pdf$/i, '');
    const filenameLooksLikeArxivOnly = /^\d{4}\.\d{4,5}(?:v\d+)?$/i.test(fileStem);

    const extractedTitle = String(extractedMetadata.title || '').trim();
    const arxivTitle = String(arxivEnriched?.title || '').trim();
    const titleTokenOverlap = (a, b) => {
      if (!a || !b) return 0;
      const norm = (s) =>
        s
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length > 2);
      const sa = new Set(norm(a));
      const sb = new Set(norm(b));
      if (sa.size === 0 || sb.size === 0) return 0;
      let inter = 0;
      for (const w of sa) if (sb.has(w)) inter++;
      return inter / Math.max(sa.size, sb.size);
    };
    const titleMismatch =
      extractedTitle &&
      arxivTitle &&
      titleTokenOverlap(extractedTitle, arxivTitle) < 0.35;

    if (titleMismatch) {
      console.warn(
        `⚠️ PDF title mismatch with arXiv metadata; keeping extracted title`,
        { extractedTitle, arxivTitle }
      );
    }

    let mergedTitle =
      (titleMismatch ? extractedTitle : (arxivTitle || extractedTitle)) ||
      paperMetadata.title;
    if (filenameLooksLikeArxivOnly && mergedTitle === paperMetadata.title) {
      mergedTitle = (arxivEnriched && arxivEnriched.title) || extractedMetadata.title || mergedTitle;
    }

    let mergedAuthors =
      (arxivEnriched && arxivEnriched.authors && arxivEnriched.authors.length > 0
        ? arxivEnriched.authors
        : null) ||
      (extractedMetadata.authors.length > 0 ? extractedMetadata.authors : paperMetadata.authors);

    let mergedAbstract =
      (arxivEnriched && arxivEnriched.abstract) ||
      extractedMetadata.abstract ||
      paperMetadata.abstract;
    let mergedYear =
      (arxivEnriched && arxivEnriched.year) ||
      extractedMetadata.year ||
      paperMetadata.year;

    paperMetadata = {
      ...paperMetadata,
      title: mergedTitle,
      authors: Array.isArray(mergedAuthors) ? mergedAuthors : [],
      abstract: mergedAbstract,
      year: mergedYear,
      doi: extractedMetadata.doi || paperMetadata.doi,
      venue: extractedMetadata.venue || paperMetadata.venue,
      links: normalizedLinks,
    };

    if (
      (!paperMetadata.title || paperMetadata.title === paperInput.title) &&
      !filenameLooksLikeArxivOnly &&
      fileStem.length > 3
    ) {
      paperMetadata.title = fileStem;
      mergedTitle = fileStem;
    }

    title = paperMetadata.title;
    if (arxivEnriched?.title) {
      console.log(`📝 PDF upload: merged metadata from arXiv API where applicable (${arxivToResolve || 'n/a'})`);
    }
  }

  // Step 4.5: NEW CITATION EXTRACTION PIPELINE
  console.log(`🚀 Starting new citation extraction pipeline...`);
  await reportProgress(45, 'Extracting citations from paper...');
  
  // Import the new citation extractor
  const { CitationExtractor } = await import('@/lib/citationExtractor.js');
  const citationExtractor = new CitationExtractor(process.env.GEMINI_API_KEY);
  
  // Extract citations using the new blueprint
  let allCitations = [];
  try {
    allCitations = await citationExtractor.extractCitations(rawText, paperMetadata, {
      referenceLayoutText,
      footnoteReferenceData: positionAwareFootnotes || undefined,
    });
    console.log(`✅ Successfully extracted ${allCitations.length} citations using new pipeline`);
    
    // Log the reference list for debugging
    console.log(`📚 REFERENCE LIST DEBUG:`);
    if (allCitations.length > 0) {
      console.log(`📖 Total references found: ${allCitations.length}`);
      console.log(`📝 First 10 references:`);
      allCitations.slice(0, 10).forEach((citation, index) => {
        const ref = citation.references?.[0];
        if (ref) {
          console.log(`   ${index + 1}. ${ref.authors?.join(', ')} (${ref.year}) - "${ref.title?.substring(0, 50)}..."`);
        }
      });
      if (allCitations.length > 10) {
        console.log(`   ... and ${allCitations.length - 10} more references`);
      }
    } else {
      console.log(`❌ No references found in the extracted citations`);
    }
  } catch (error) {
    console.error(`❌ New citation extraction failed: ${error.message}`);
    console.log('🔄 Falling back to legacy extraction...');
    
    // Fallback to legacy extraction if new pipeline fails
    // Create text chunks for the legacy method
    const chunkSize = 8000;
    const textChunks = [];
    for (let i = 0; i < rawText.length; i += chunkSize) {
      textChunks.push(rawText.substring(i, i + chunkSize));
    }
    
    allCitations = await processCitationsSequentially(textChunks, arxivId, title);
  }

  // Step 5: Process citations (contexts already extracted by new pipeline)
  console.log(`📊 Citation Analysis:`);
  console.log(`   • Total text length: ${rawText.length} characters`);
  console.log(`   • Citations extracted: ${allCitations.length}`);
  console.log(`   • Citations with context: ${allCitations.filter(c => c.context).length}`);
  
  // Citations already have context from the new pipeline
  const citationsWithContext = allCitations;

  // Step 6: Process citations for final format
  console.log(`🔄 Processing citations for final format...`);
  await reportProgress(55, 'Processing extracted citations...');
  
  // Convert new citation format to expected format
  const processedCitations = citationsWithContext.map((citation, index) => {
    const reference = citation.references?.[0]; // Use first reference if multiple matches
    if (!reference) return null;
    
    return {
      id: `citation-${index + 1}`,
      title: reference.title || 'Unknown Title',
      authors: reference.authors || ['Unknown'],
      year: reference.year || null,
      venue: reference.venue || '',
      url: reference.url || '',
      doi: reference.doi || '',
      rawText: reference.rawText || '',
      context:
        typeof citation.context === 'string'
          ? citation.context
          : citation.context?.text != null
            ? String(citation.context.text)
            : '',
      contextConfidence: citation.contextConfidence || 0,
      confidence: citation.confidence || 0.5,
      source: 'new_pipeline',
      citationMarker: resolveCitationMarker(citation, index),
      relationship: {
        type: 'unknown',
        description: 'Citation extracted using new pipeline',
        confidence: citation.confidence || 0.5,
        method: 'new_pipeline'
      }
    };
  }).filter(c => c !== null);
  
  console.log(`✅ Processed ${processedCitations.length} citations`);

  // Step 6.5: Crossref enrichment — canonical title / authors / year for root + each child
  let citationsForRelationships = processedCitations;
  await reportProgress(65, 'Enriching citation metadata...');
  try {
    const { enrichCitationTreeMetadata } = await import(
      '@/lib/citationMetadataEnrichment.js'
    );
    const { enrichedChildren, rootPatch } = await enrichCitationTreeMetadata(
      processedCitations,
      paperMetadata,
      { rawText }
    );
    citationsForRelationships = enrichedChildren;
    if (rootPatch && typeof rootPatch === 'object') {
      if (rootPatch.title) {
        title = rootPatch.title;
        paperMetadata = {
          ...paperMetadata,
          title: rootPatch.title,
          authors: rootPatch.authors ?? paperMetadata.authors,
          year: rootPatch.year ?? paperMetadata.year,
          abstract: rootPatch.abstract ?? paperMetadata.abstract,
          doi: rootPatch.doi ?? paperMetadata.doi,
        };
      }
    }
  } catch (enrichErr) {
    console.warn(
      `⚠️ Metadata enrichment skipped: ${enrichErr.message}`
    );
  }

  // Step 7: AI Relationship Analysis (Optional)
  console.log(`🧠 Analyzing semantic relationships...`);
  await reportProgress(75, 'Analyzing semantic relationships...');
  
  let citationsWithRelationships = citationsForRelationships;

  if (citationsForRelationships.length > 0) {
    await reportProgress(82, 'Validating citation relationships with Gemini...');
    const { ensureCitationRelationshipReasoning } = await import(
      '@/lib/citationRelationshipGuarantee.js'
    );
    citationsWithRelationships = await ensureCitationRelationshipReasoning(
      citationsForRelationships,
      rawText
    );
    console.log(
      `✅ AI relationship analysis complete: ${citationsWithRelationships.length} citations processed`
    );
    await reportProgress(
      90,
      `AI relationship analysis complete (${citationsWithRelationships.length} citations)`
    );
  }

  let semanticScholarSupplementAdded = 0;
  // When PDF bibliography extraction is thin (OCR, unusual layout, or no "References" block),
  // supplement from Semantic Scholar using DOI / arXiv / title so Logos graphs stay useful.
  if (paperMetadata.type === 'pdf_upload') {
    const pdfChildCount = citationsWithRelationships.length;
    const shortPdfText = rawText.length < 2800;
    const sparseThreshold = shortPdfText ? 22 : 14;
    if (pdfChildCount < sparseThreshold) {
      await reportProgress(88, 'Supplementing sparse references from Semantic Scholar...');
      const normKey = (c) => {
        const doi = String(c?.doi || '')
          .toLowerCase()
          .replace(/^https?:\/\/(dx\.)?doi\.org\//, '')
          .trim();
        if (doi) return `doi:${doi}`;
        return `t:${String(c?.title || '')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .replace(/[^a-z0-9\s-]/gi, '')
          .trim()
          .slice(0, 140)}`;
      };
      const rootTitleKey = normKey({ title: paperMetadata.title || title, doi: null });

      const extractSsPaper = (row) => {
        if (!row) return null;
        if (row.citedPaper) {
          const p = row.citedPaper;
          return { ...p, doi: p.doi || p.externalIds?.DOI || null };
        }
        if (row.paper) {
          const p = row.paper;
          return { ...p, doi: p.doi || p.externalIds?.DOI || null };
        }
        if (row.title && (row.paperId || row.doi)) {
          return { ...row, doi: row.doi || row.externalIds?.DOI || null };
        }
        return null;
      };

      const toAuthorsArray = (p) => {
        if (!p?.authors) return ['Unknown'];
        if (Array.isArray(p.authors)) {
          return p.authors
            .map((a) => (typeof a === 'string' ? a : a?.name))
            .filter(Boolean);
        }
        if (typeof p.authors === 'string') return [p.authors];
        return ['Unknown'];
      };

      const existingKeys = new Set(citationsWithRelationships.map(normKey));
      const merged = [...citationsWithRelationships];
      const maxTotal = 80;
      const maxAdd = Math.min(45, maxTotal - merged.length);

      try {
        const { SemanticCitationsByTitle, SemanticCitationsByDoi, SemanticCitations } =
          await import('@/lib/paper_search/semanticCitations.js');
        const { fetchCrossrefWorkWithReferences } = await import(
          '@/lib/citationMetadataEnrichment.js'
        );
        const fields =
          'paperId,title,abstract,authors,year,url,externalIds,venue,citationCount';

        let ssRows = [];
        if (paperMetadata.doi) {
          ssRows = await SemanticCitationsByDoi(paperMetadata.doi, { fields, limit: 200 });
          if (!ssRows?.length) {
            const cr = await fetchCrossrefWorkWithReferences(paperMetadata.doi);
            if (cr?.references?.length) {
              ssRows = cr.references;
            }
          }
        }
        if ((!ssRows || ssRows.length === 0) && resolvedPdfArxivId) {
          ssRows = await SemanticCitations(resolvedPdfArxivId, {
            title: paperMetadata.title || title,
            fields,
          });
        }
        if ((!ssRows || ssRows.length === 0) && arxivId) {
          ssRows = await SemanticCitations(arxivId, {
            title: paperMetadata.title || title,
            fields,
          });
        }
        const qTitle = String(paperMetadata.title || title || '').trim();
        if ((!ssRows || ssRows.length === 0) && qTitle.length > 10) {
          ssRows = await SemanticCitationsByTitle(qTitle, { fields });
        }

        let added = 0;
        for (const row of ssRows || []) {
          if (added >= maxAdd || merged.length >= maxTotal) break;
          const p = extractSsPaper(row);
          if (!p?.title) continue;

          const child = {
            id: p.paperId || p.doi || `s2-sup-${Date.now()}-${added}`,
            title: p.title,
            authors: toAuthorsArray(p),
            year: p.year != null ? Number(p.year) || p.year : null,
            venue: p.venue || '',
            url: p.url || (p.doi ? `https://doi.org/${p.doi}` : ''),
            doi: p.doi || '',
            rawText: '',
            context: '',
            contextConfidence: 0,
            confidence: 0.48,
            source: 'semantic_scholar_supplement',
            citationMarker: null,
            relationship: {
              type: 'reference',
              description:
                'Reference from Semantic Scholar (added because PDF bibliography extraction was sparse)',
              confidence: 0.52,
              method: 'semantic_scholar_supplement',
            },
          };

          const k = normKey(child);
          if (!k || k === 't:' || existingKeys.has(k)) continue;
          if (k === rootTitleKey) continue;

          existingKeys.add(k);
          merged.push(child);
          added += 1;
        }

        if (added > 0) {
          semanticScholarSupplementAdded = added;
          citationsWithRelationships = merged;
          console.log(
            `📚 Semantic Scholar supplement: +${added} refs (PDF pipeline had ${pdfChildCount}; threshold ${sparseThreshold})`
          );
          const { ensureCitationRelationshipReasoning } = await import(
            '@/lib/citationRelationshipGuarantee.js'
          );
          citationsWithRelationships = await ensureCitationRelationshipReasoning(
            citationsWithRelationships,
            rawText
          );
        } else {
          console.log(
            `📚 Semantic Scholar supplement: no rows added (PDF had ${pdfChildCount} refs; tried DOI/arXiv/title)`
          );
        }
      } catch (supErr) {
        console.warn(`⚠️ Semantic Scholar supplement failed: ${supErr?.message || supErr}`);
      }
    }
  }

  // Step 10: Generate paper recommendation
  console.log('🎯 STEP 10: Generating paper recommendation...');
  await reportProgress(92, 'Generating paper recommendation...');
  let paperRecommendation = null;
  
  try {
    // Import the recommendation generation function directly
    const { generateRecommendation } = await import('./generateRecommendation.js');
    
    paperRecommendation = await generateRecommendation({
      title: paperMetadata.title || title,
      abstract: paperMetadata.abstract || '',
      topics: [], // Could be extracted from paper analysis
      focusAreas: [], // Could be extracted from paper analysis
      citationCount: citationsWithRelationships.length,
      categories: {}, // Could be extracted from citation analysis
      pdfContent: pdfBuffer ? pdfBuffer.toString('base64') : null,
      filename: paperMetadata.filename || null
    });
    
    console.log(`✅ Paper recommendation generated successfully`);
  } catch (error) {
    console.warn(`⚠️ Paper recommendation generation failed: ${error.message}`);
  }

  // Step 11: Create final citation tree structure
  // Generate unique ID for the citation tree
  const effectiveArxivId = arxivId || resolvedPdfArxivId || null;
  const treeId = arxivId || `pdf_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  const citationTree = {
    id: treeId,
    title: title,
    arxivId: effectiveArxivId,
    url: effectiveArxivId ? `https://arxiv.org/abs/${effectiveArxivId}` : (paperMetadata.url || null),
    pdfUrl: effectiveArxivId ? `https://arxiv.org/pdf/${effectiveArxivId}.pdf` : null,
    doi: paperMetadata.doi || null,
    venue: paperMetadata.venue || null,
    links: paperMetadata.links || null,
    children: citationsWithRelationships,
    recommendation: paperRecommendation, // Include recommendation in the tree
    generatedAt: new Date().toISOString(),
    type: 'citation_tree',
    // Include paper metadata for frontend display
    authors: paperMetadata.authors || [],
    abstract: paperMetadata.abstract || '',
    year: paperMetadata.year || null,
    // PDF upload specific metadata
    filename: paperMetadata.filename || null,
    uploadType: paperMetadata.type || 'arxiv',
    // Include extracted PDF text for paper review
    pdfContent: rawText, // Include the extracted text content
    metadata: {
      totalCitations: citationsWithRelationships.length,
      extractionMethod: 'new_pipeline',
      pdfSize: pdfBuffer.length,
      rawTextLength: rawText.length,
      hasRecommendation: !!paperRecommendation,
      // Include paper metadata in metadata section as well
      paper: {
        title: paperMetadata.title || title,
        authors: paperMetadata.authors || [],
        abstract: paperMetadata.abstract || '',
        year: paperMetadata.year || null,
        doi: paperMetadata.doi || null,
        venue: paperMetadata.venue || null,
        links: paperMetadata.links || null,
      },
      processingSteps: {
        pdfDownloaded: true,
        textExtracted: rawText.length > 0,
        referenceLayoutTextChars: referenceLayoutText?.length || 0,
        dualTrackPdfText: true,
        positionAwareFootnotesMerged: Boolean(
          positionAwareFootnotes?.totalFootnotes > 0
        ),
        metadataExtracted: !!(paperMetadata.title && paperMetadata.authors && paperMetadata.abstract),
        citationsExtracted: allCitations.length,
        citationsProcessed: processedCitations.length,
        relationshipsAnalyzed: citationsWithRelationships.filter(c => c.relationship && c.relationship.type !== 'unknown').length,
        semanticScholarSupplementAdded,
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
      
      // Store PDF in Supabase storage bucket
      let pdfStorageUrl = null;
      try {
        console.log('📤 Uploading PDF to storage bucket...');
        const { url } = await uploadPDFToStorage(pdfBuffer, file.name, 'anonymous');
        pdfStorageUrl = url;
        console.log('✅ PDF uploaded to storage:', url);
      } catch (storageError) {
        console.error('❌ Failed to store PDF in storage bucket:', storageError);
        // Continue processing even if storage fails
      }
      
      // Create paper input object for processing
      const paperInput = {
        type: 'pdf_upload',
        title: title,
        filename: file.name,
        content: pdfBuffer.toString('base64'),
        size: file.size,
        storageUrl: pdfStorageUrl
      };
      
      // Process the PDF using existing workflow
      console.log('🌳 Building citation tree from uploaded PDF...');
      const tree = await buildCitationTreeFromContent(paperInput);
      
      // Include PDF storage URL in the tree data
      if (pdfStorageUrl) {
        tree.pdfStorageUrl = pdfStorageUrl;
      }
      
      return NextResponse.json({ 
        tree,
        pdfStorageUrl 
      }, {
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
      
      // Store PDF in Supabase storage bucket if we have the content
      let pdfStorageUrl = null;
      if (body.pdfContent) {
        try {
          console.log('📤 Uploading PDF to storage bucket from JSON...');
          const pdfBuffer = Buffer.from(body.pdfContent, 'base64');
          const { url } = await uploadPDFToStorage(pdfBuffer, body.filename || 'uploaded.pdf', 'anonymous');
          pdfStorageUrl = url;
          console.log('✅ PDF uploaded to storage:', url);
        } catch (storageError) {
          console.error('❌ Failed to store PDF in storage bucket:', storageError);
          // Continue processing even if storage fails
        }
      }
      
      // Create paper input object
      const paperInput = {
        type: 'pdf_upload',
        title: body.title,
        content: body.pdfContent, // Should be base64 encoded
        filename: body.filename || 'uploaded.pdf',
        storageUrl: pdfStorageUrl
      };
      
      // Process the PDF
      const tree = await buildCitationTreeFromContent(paperInput);
      
      // Include PDF storage URL in the tree data
      if (pdfStorageUrl) {
        tree.pdfStorageUrl = pdfStorageUrl;
      }
      
      return NextResponse.json({ 
        tree,
        pdfStorageUrl 
      }, {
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
    const { handleApiError } = await import('@/lib/apiErrorHandler')
    return handleApiError(error, 'citations-tree-post')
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
        const { handleApiError } = await import('@/lib/apiErrorHandler')
        return handleApiError(searchError, 'citations-tree-get')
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
