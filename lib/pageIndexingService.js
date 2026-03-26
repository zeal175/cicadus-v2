/**
 * Page Indexing Service
 * 
 * Core module for the page-indexed RAG system. Handles:
 * - Ingestion: PDF → structured per-page rows in paper_pages
 * - Reference parsing: reference pages → paper_references rows
 * - Citation context: pre-computed citation marker → context mappings
 * - Retrieval: query → ranked relevant pages via PostgreSQL full-text search
 * - Context lookup: citation marker → full page context for tree building
 * 
 * Every RAG consumer (research jobs, zen mode, citation tree) imports from here.
 */

import { createClient } from '@supabase/supabase-js';
import PositionAwarePdfParser from './positionAwarePdfParser.js';
import crypto from 'crypto';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ Missing Supabase environment variables for page indexing service');
}

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

// Section keywords used for font-based section detection
const SECTION_KEYWORDS = [
  'abstract', 'introduction', 'related work', 'background',
  'methods', 'methodology', 'experimental', 'experiment',
  'results', 'discussion', 'conclusion', 'conclusions',
  'references', 'bibliography', 'acknowledgments', 'acknowledgements', 'appendix'
];

// Map detected headings to canonical section types
const SECTION_TYPE_MAP = {
  'abstract': 'abstract',
  'introduction': 'introduction',
  'related work': 'related_work',
  'background': 'background',
  'literature review': 'related_work',
  'methods': 'methods',
  'methodology': 'methods',
  'experimental': 'methods',
  'experiment': 'methods',
  'materials and methods': 'methods',
  'results': 'results',
  'findings': 'results',
  'discussion': 'discussion',
  'conclusion': 'conclusion',
  'conclusions': 'conclusion',
  'summary': 'conclusion',
  'references': 'references',
  'bibliography': 'references',
  'works cited': 'references',
  'acknowledgments': 'acknowledgments',
  'acknowledgements': 'acknowledgments',
  'appendix': 'appendix',
};

/**
 * Sanitize text for database storage
 */
function sanitizeText(text) {
  if (!text || typeof text !== 'string') return text || '';
  return text
    .replace(/\u0000/g, '')
    .replace(/\\u0000/g, '')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s{3,}/g, ' ')
    .trim();
}

/**
 * Rough token count estimate (words ≈ tokens * 0.75)
 */
function estimateTokenCount(text) {
  if (!text) return 0;
  return Math.ceil(text.split(/\s+/).length * 1.33);
}

// ─────────────────────────────────────────────
// Section Detection
// ─────────────────────────────────────────────

/**
 * Detect section type for a page based on font-size headings.
 * Uses median font size across the document to identify headings.
 */
function detectSectionHeading(pageLines, medianFontSize) {
  if (!pageLines || pageLines.length === 0) return null;

  const headingThreshold = medianFontSize * 1.15;

  for (const line of pageLines) {
    if (!line.text || line.text.trim().length === 0) continue;
    if (line.text.trim().length > 80) continue; // Headings are short

    const isLargerFont = line.fontSize > headingThreshold;
    if (!isLargerFont) continue;

    const cleanText = line.text.trim()
      .replace(/^\d+(\.\d+)*\s*/, '') // strip section numbers like "3.1 "
      .toLowerCase();

    for (const keyword of SECTION_KEYWORDS) {
      if (cleanText.startsWith(keyword) || cleanText === keyword) {
        return {
          heading: line.text.trim(),
          sectionType: SECTION_TYPE_MAP[keyword] || 'body'
        };
      }
    }
  }
  return null;
}

/**
 * Calculate the median font size across all pages.
 */
function calculateMedianFontSize(structuredPages) {
  const allFontSizes = [];
  for (const page of structuredPages) {
    for (const line of page.lines || []) {
      if (line.fontSize && line.fontSize > 0) {
        allFontSizes.push(line.fontSize);
      }
    }
  }
  if (allFontSizes.length === 0) return 10; // fallback
  allFontSizes.sort((a, b) => a - b);
  const mid = Math.floor(allFontSizes.length / 2);
  return allFontSizes.length % 2 === 0
    ? (allFontSizes[mid - 1] + allFontSizes[mid]) / 2
    : allFontSizes[mid];
}

// ─────────────────────────────────────────────
// Citation Marker Scanning
// ─────────────────────────────────────────────

/**
 * Scan page text for citation markers.
 * Returns array of { marker, type, position }.
 */
function scanCitationMarkers(pageText, pageLines, medianFontSize) {
  const markers = [];
  if (!pageText) return markers;

  // Numbered citations: [3], [1,2,3], [1-5]
  const numberedPattern = /\[(\d+(?:[-,\s]*\d+)*)\]/g;
  let match;
  while ((match = numberedPattern.exec(pageText)) !== null) {
    markers.push({ marker: match[0], type: 'numbered', position: match.index });
  }

  // Author-year citations: (Smith, 2019), (Smith & Jones, 2019), (Smith et al., 2019)
  const authorYearPattern = /\(([A-Z][a-z]+(?:\s+(?:et\s+al\.|&\s+[A-Z][a-z]+))?),?\s*(\d{4}[a-z]?)\)/g;
  while ((match = authorYearPattern.exec(pageText)) !== null) {
    markers.push({ marker: match[0], type: 'author_year', position: match.index });
  }

  // Superscript detection via font-size analysis
  if (pageLines && medianFontSize) {
    const superscriptThreshold = medianFontSize * 0.8;
    for (const line of pageLines) {
      if (!line.items) continue;
      for (const item of line.items) {
        if (item.fontSize < superscriptThreshold && /^\d+$/.test(item.text.trim())) {
          markers.push({
            marker: `^${item.text.trim()}`,
            type: 'superscript',
            position: -1 // positional data not available at text level
          });
        }
      }
    }
  }

  return markers;
}

// ─────────────────────────────────────────────
// Function 1: ingestPaperPages
// ─────────────────────────────────────────────

/**
 * Parse a PDF buffer into structured pages and store them in paper_pages.
 * Also writes a concatenated full_text to paper_content for backward compat.
 * 
 * @param {string} savedPaperId - UUID of the saved_papers row
 * @param {Buffer} pdfBuffer - Raw PDF bytes
 * @param {string} userId - Owner user ID (for paper_content backward compat)
 * @returns {Promise<Array>} - Array of stored page records
 */
export async function ingestPaperPages(savedPaperId, pdfBuffer, userId = null) {
  const startTime = Date.now();
  console.log(`📄 [PAGE INDEXING] Starting ingestion for paper ${savedPaperId}`);

  // Check if already indexed
  const { count: existingCount } = await supabaseAdmin
    .from('paper_pages')
    .select('id', { count: 'exact', head: true })
    .eq('saved_paper_id', savedPaperId);

  if (existingCount && existingCount > 0) {
    console.log(`✅ [PAGE INDEXING] Paper ${savedPaperId} already indexed (${existingCount} pages), skipping`);
    const { data: existingPages } = await supabaseAdmin
      .from('paper_pages')
      .select('*')
      .eq('saved_paper_id', savedPaperId)
      .order('page_number', { ascending: true });
    return existingPages || [];
  }

  // Parse PDF with position-aware parser
  const parser = new PositionAwarePdfParser();
  const parsedData = await parser.parsePdfWithPositions(pdfBuffer);
  const structuredPages = parsedData.pages || [];

  if (structuredPages.length === 0) {
    console.warn(`⚠️ [PAGE INDEXING] No pages extracted for paper ${savedPaperId}`);
    return [];
  }

  const medianFontSize = calculateMedianFontSize(structuredPages);
  console.log(`📏 [PAGE INDEXING] Median font size: ${medianFontSize.toFixed(1)}, ${structuredPages.length} pages`);

  // Assign section types to each page
  let currentSectionType = 'body';
  let currentSectionHeading = null;

  const pageRows = structuredPages.map((page) => {
    const pageText = (page.lines || []).map(l => l.text).join('\n');
    const cleanText = sanitizeText(pageText);

    // Detect section heading on this page
    const heading = detectSectionHeading(page.lines, medianFontSize);
    if (heading) {
      currentSectionType = heading.sectionType;
      currentSectionHeading = heading.heading;
    }

    // Scan for citation markers (skip reference pages)
    const citations = currentSectionType !== 'references'
      ? scanCitationMarkers(cleanText, page.lines, medianFontSize)
      : [];

    // Build font metadata
    const fontSizes = (page.lines || []).map(l => l.fontSize).filter(Boolean);
    const headingsOnPage = (page.lines || [])
      .filter(l => l.fontSize > medianFontSize * 1.15 && l.text.trim().length <= 80)
      .map(l => l.text.trim());

    return {
      saved_paper_id: savedPaperId,
      page_number: page.pageNum,
      content: cleanText,
      section_type: currentSectionType,
      section_heading: currentSectionHeading,
      citations_on_page: citations,
      font_meta: {
        median_font_size: fontSizes.length > 0 ? fontSizes.reduce((a, b) => a + b, 0) / fontSizes.length : null,
        max_font_size: fontSizes.length > 0 ? Math.max(...fontSizes) : null,
        headings: headingsOnPage
      },
      token_count: estimateTokenCount(cleanText)
    };
  });

  // Batch insert into paper_pages (upsert to handle retries)
  const BATCH_SIZE = 20;
  const storedPages = [];

  for (let i = 0; i < pageRows.length; i += BATCH_SIZE) {
    const batch = pageRows.slice(i, i + BATCH_SIZE);
    const { data, error } = await supabaseAdmin
      .from('paper_pages')
      .upsert(batch, { onConflict: 'saved_paper_id,page_number' })
      .select();

    if (error) {
      console.error(`❌ [PAGE INDEXING] Error inserting pages batch ${i}:`, error.message);
      throw error;
    }
    if (data) storedPages.push(...data);
  }

  // Backward compatibility: write concatenated text to paper_content
  if (userId) {
    const fullText = sanitizeText(pageRows.map(p => p.content).join('\n\n'));
    const textHash = crypto.createHash('sha256').update(fullText).digest('hex');

    await supabaseAdmin
      .from('paper_content')
      .upsert({
        saved_paper_id: savedPaperId,
        user_id: userId,
        full_text: fullText,
        text_hash: textHash,
        updated_at: new Date().toISOString()
      }, { onConflict: 'saved_paper_id' });
  }

  const elapsed = Date.now() - startTime;
  console.log(`✅ [PAGE INDEXING] Ingested ${storedPages.length} pages for paper ${savedPaperId} in ${elapsed}ms`);

  return storedPages;
}

// ─────────────────────────────────────────────
// In-memory page parsing (no DB, for research jobs)
// ─────────────────────────────────────────────

/**
 * Parse a PDF buffer into structured pages in-memory WITHOUT storing to DB.
 * Used by research job processing where papers don't yet have a saved_paper_id.
 * 
 * @param {Buffer} pdfBuffer - Raw PDF bytes
 * @returns {Promise<Array>} - Array of page objects with content, section_type, etc.
 */
export async function parsePdfToPages(pdfBuffer) {
  const parser = new PositionAwarePdfParser();
  const parsedData = await parser.parsePdfWithPositions(pdfBuffer);
  const structuredPages = parsedData.pages || [];

  if (structuredPages.length === 0) return [];

  const medianFontSize = calculateMedianFontSize(structuredPages);

  let currentSectionType = 'body';
  let currentSectionHeading = null;

  return structuredPages.map((page) => {
    const pageText = (page.lines || []).map(l => l.text).join('\n');
    const cleanText = sanitizeText(pageText);

    const heading = detectSectionHeading(page.lines, medianFontSize);
    if (heading) {
      currentSectionType = heading.sectionType;
      currentSectionHeading = heading.heading;
    }

    return {
      page_number: page.pageNum,
      content: cleanText,
      section_type: currentSectionType,
      section_heading: currentSectionHeading,
      token_count: estimateTokenCount(cleanText)
    };
  });
}

/**
 * Score in-memory pages against a query for content-aware paper ranking.
 * Returns a relevance score (0-1) based on term frequency across pages.
 * 
 * @param {Array} pages - In-memory page objects from parsePdfToPages
 * @param {string} query - Search query
 * @returns {{ score: number, bestPageIdx: number, bestPageContent: string }}
 */
export function scorePageRelevance(pages, query) {
  if (!pages || pages.length === 0 || !query) {
    return { score: 0, bestPageIdx: -1, bestPageContent: '' };
  }

  const queryTerms = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);
  if (queryTerms.length === 0) return { score: 0, bestPageIdx: -1, bestPageContent: '' };

  let bestScore = 0;
  let bestPageIdx = -1;
  let totalScore = 0;

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (page.section_type === 'references') continue; // skip reference pages

    const content = page.content.toLowerCase();
    let pageScore = 0;

    for (const term of queryTerms) {
      const matches = content.split(term).length - 1;
      pageScore += matches;
    }

    // Boost for content-rich sections
    if (['abstract', 'introduction', 'methods', 'results', 'discussion', 'conclusion'].includes(page.section_type)) {
      pageScore *= 1.2;
    }

    if (pageScore > bestScore) {
      bestScore = pageScore;
      bestPageIdx = i;
    }
    totalScore += pageScore;
  }

  // Normalize score to 0-1 range
  const maxPossibleScore = queryTerms.length * 10 * pages.length;
  const normalizedScore = Math.min(1, totalScore / Math.max(maxPossibleScore, 1));

  return {
    score: normalizedScore,
    bestPageIdx,
    bestPageContent: bestPageIdx >= 0 ? pages[bestPageIdx].content : ''
  };
}

/**
 * Build an excerpt from the best pages for a given query.
 * Returns the most relevant page content (first 800 chars) with section label.
 * 
 * @param {Array} pages - In-memory page objects
 * @param {string} query - Search query
 * @param {number} maxLength - Max excerpt length
 * @returns {string|null}
 */
export function buildExcerptFromPages(pages, query, maxLength = 800) {
  if (!pages || pages.length === 0) return null;

  const { bestPageIdx, bestPageContent } = scorePageRelevance(pages, query);
  if (bestPageIdx < 0 || !bestPageContent) return null;

  const page = pages[bestPageIdx];
  const sectionLabel = page.section_type !== 'body' ? `[${page.section_type}] ` : '';

  let excerpt = sectionLabel + bestPageContent;
  if (excerpt.length > maxLength) {
    excerpt = excerpt.substring(0, maxLength - 3) + '...';
  }

  return sanitizeText(excerpt);
}

// ─────────────────────────────────────────────
// Function 2: parseAndStoreReferences
// ─────────────────────────────────────────────

/**
 * Parse reference pages and store individual references in paper_references.
 * Reuses splitting and parsing logic from CitationExtractor.
 * 
 * @param {string} savedPaperId - UUID of the saved_papers row
 * @param {Array} referencePages - Pages where section_type === 'references'
 * @returns {Promise<Array>} - Array of stored reference records
 */
export async function parseAndStoreReferences(savedPaperId, referencePages) {
  if (!referencePages || referencePages.length === 0) {
    console.log(`⚠️ [PAGE INDEXING] No reference pages to parse for paper ${savedPaperId}`);
    return [];
  }

  // Check if already parsed
  const { count: existingCount } = await supabaseAdmin
    .from('paper_references')
    .select('id', { count: 'exact', head: true })
    .eq('saved_paper_id', savedPaperId);

  if (existingCount && existingCount > 0) {
    console.log(`✅ [PAGE INDEXING] References already parsed for paper ${savedPaperId} (${existingCount} refs)`);
    const { data } = await supabaseAdmin
      .from('paper_references')
      .select('*')
      .eq('saved_paper_id', savedPaperId)
      .order('ref_number', { ascending: true });
    return data || [];
  }

  const referenceText = referencePages.map(p => p.content).join('\n');
  console.log(`📚 [PAGE INDEXING] Parsing references from ${referencePages.length} pages (${referenceText.length} chars)`);

  // Split into individual reference entries using simple heuristics
  const entries = splitReferenceEntries(referenceText);
  console.log(`📖 [PAGE INDEXING] Split into ${entries.length} reference entries`);

  const referenceRows = entries.map((entry, index) => {
    const parsed = parseReferenceEntry(entry);
    return {
      saved_paper_id: savedPaperId,
      ref_number: index + 1,
      raw_text: sanitizeText(entry),
      title: parsed.title ? sanitizeText(parsed.title) : null,
      authors: parsed.authors || [],
      year: parsed.year,
      doi: parsed.doi,
      url: parsed.url,
      venue: parsed.venue ? sanitizeText(parsed.venue) : null
    };
  });

  // Batch insert
  const BATCH_SIZE = 30;
  const storedRefs = [];

  for (let i = 0; i < referenceRows.length; i += BATCH_SIZE) {
    const batch = referenceRows.slice(i, i + BATCH_SIZE);
    const { data, error } = await supabaseAdmin
      .from('paper_references')
      .upsert(batch, { onConflict: 'saved_paper_id,ref_number' })
      .select();

    if (error) {
      console.error(`❌ [PAGE INDEXING] Error inserting references batch ${i}:`, error.message);
      continue; // don't fail the whole operation for a batch error
    }
    if (data) storedRefs.push(...data);
  }

  console.log(`✅ [PAGE INDEXING] Stored ${storedRefs.length} references for paper ${savedPaperId}`);
  return storedRefs;
}

/**
 * Split reference section text into individual entries.
 * Handles numbered [1], APA Author (Year), and line-based formats.
 */
function splitReferenceEntries(text) {
  const entries = [];

  // Strategy 1: Numbered references [1], [2], ...
  const numberedPattern = /\[(\d+)\]\s*/g;
  const numberedMatches = [...text.matchAll(numberedPattern)];

  if (numberedMatches.length >= 3) {
    for (let i = 0; i < numberedMatches.length; i++) {
      const start = numberedMatches[i].index + numberedMatches[i][0].length;
      const end = numberedMatches[i + 1] ? numberedMatches[i + 1].index : text.length;
      const entry = text.substring(start, end).trim();
      if (entry.length > 20) entries.push(entry);
    }
    if (entries.length >= 3) return entries;
  }

  // Strategy 2: APA-style — Author, A. A. (Year).
  const apaPattern = /(?:^|\n)([A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*)/g;
  const apaMatches = [...text.matchAll(apaPattern)];

  if (apaMatches.length >= 3) {
    entries.length = 0; // reset
    for (let i = 0; i < apaMatches.length; i++) {
      const start = apaMatches[i].index;
      const end = apaMatches[i + 1] ? apaMatches[i + 1].index : text.length;
      const entry = text.substring(start, end).trim();
      if (entry.length > 20) entries.push(entry);
    }
    if (entries.length >= 3) return entries;
  }

  // Strategy 3: Line-based fallback — split by double newlines or paragraph breaks
  const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim().length > 20);
  if (paragraphs.length >= 2) return paragraphs.map(p => p.trim());

  // Final fallback: treat entire block as one entry
  if (text.trim().length > 20) return [text.trim()];
  return [];
}

/**
 * Parse a single reference entry into structured fields.
 */
function parseReferenceEntry(entry) {
  const result = { authors: [], title: null, year: null, doi: null, url: null, venue: null };

  // Year
  const yearMatch = entry.match(/\b(19|20)\d{2}\b/);
  if (yearMatch) result.year = parseInt(yearMatch[0]);

  // DOI
  const doiMatch = entry.match(/\b(10\.\d{4,}\/[^\s]+)/);
  if (doiMatch) result.doi = doiMatch[1].replace(/[.,;)]+$/, '');

  // URL
  const urlMatch = entry.match(/https?:\/\/[^\s]+/);
  if (urlMatch) result.url = urlMatch[0].replace(/[.,;)]+$/, '');

  // Authors — extract first author last name
  const authorMatch = entry.match(/^([A-Z][a-z]+),\s*[A-Z]\./);
  if (authorMatch) {
    result.authors.push(authorMatch[1]);
    // Try to get more authors
    const allAuthorsPattern = /([A-Z][a-z]+),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g;
    let m;
    while ((m = allAuthorsPattern.exec(entry)) !== null) {
      if (!result.authors.includes(m[1])) result.authors.push(m[1]);
    }
  }

  // Title — text after "(Year). " pattern
  if (result.year) {
    const titleMatch = entry.match(new RegExp(`\\(${result.year}[a-z]?\\)\\.\\s*(.+?)(?:\\.|$)`));
    if (titleMatch) {
      result.title = titleMatch[1].trim();
    }
  }

  // Venue — look for journal patterns
  const venueMatch = entry.match(/(?:Journal of |Proceedings of |Conference on |IEEE |ACM )([^,]+)/i);
  if (venueMatch) result.venue = venueMatch[0].trim();

  return result;
}

// ─────────────────────────────────────────────
// Function 3: buildCitationContexts
// ─────────────────────────────────────────────

/**
 * Pre-compute citation contexts: for each citation marker on each page,
 * extract surrounding text and link to the matching reference.
 * 
 * @param {string} savedPaperId
 * @param {Array} pages - page records with citations_on_page
 * @param {Array} references - paper_references records
 * @returns {Promise<Array>} - stored citation_contexts records
 */
export async function buildCitationContexts(savedPaperId, pages, references) {
  if (!pages || pages.length === 0 || !references || references.length === 0) {
    return [];
  }

  // Check if already built
  const { count: existingCount } = await supabaseAdmin
    .from('citation_contexts')
    .select('id', { count: 'exact', head: true })
    .eq('saved_paper_id', savedPaperId);

  if (existingCount && existingCount > 0) {
    console.log(`✅ [PAGE INDEXING] Citation contexts already built for paper ${savedPaperId} (${existingCount} contexts)`);
    const { data } = await supabaseAdmin
      .from('citation_contexts')
      .select('*')
      .eq('saved_paper_id', savedPaperId);
    return data || [];
  }

  const contextRows = [];

  for (const page of pages) {
    const citations = page.citations_on_page || [];
    if (citations.length === 0) continue;

    for (const citation of citations) {
      // Extract surrounding context (2-3 sentences, 500-800 chars)
      const contextText = extractSurroundingContext(page.content, citation.marker, citation.position);
      if (!contextText || contextText.length < 20) continue;

      // Match marker to a reference
      const matchedRef = matchMarkerToReference(citation, references);

      contextRows.push({
        saved_paper_id: savedPaperId,
        reference_id: matchedRef?.id || null,
        page_id: page.id,
        citation_marker: citation.marker,
        context_text: sanitizeText(contextText),
        page_number: page.page_number,
        section_type: page.section_type
      });
    }
  }

  if (contextRows.length === 0) return [];

  // Batch insert
  const BATCH_SIZE = 30;
  const storedContexts = [];

  for (let i = 0; i < contextRows.length; i += BATCH_SIZE) {
    const batch = contextRows.slice(i, i + BATCH_SIZE);
    const { data, error } = await supabaseAdmin
      .from('citation_contexts')
      .insert(batch)
      .select();

    if (error) {
      console.error(`❌ [PAGE INDEXING] Error inserting citation contexts batch ${i}:`, error.message);
      continue;
    }
    if (data) storedContexts.push(...data);
  }

  console.log(`✅ [PAGE INDEXING] Built ${storedContexts.length} citation contexts for paper ${savedPaperId}`);
  return storedContexts;
}

/**
 * Extract 2-3 sentences surrounding a citation marker within page content.
 */
function extractSurroundingContext(pageContent, marker, position) {
  if (!pageContent) return null;

  // If we have a position, use it directly
  let searchPos = typeof position === 'number' && position >= 0
    ? position
    : pageContent.indexOf(marker);

  if (searchPos < 0) return null;

  // Expand to sentence boundaries
  const CONTEXT_RADIUS = 400; // chars in each direction
  const start = Math.max(0, searchPos - CONTEXT_RADIUS);
  const end = Math.min(pageContent.length, searchPos + marker.length + CONTEXT_RADIUS);

  let context = pageContent.substring(start, end);

  // Trim to sentence boundaries if possible
  const firstSentence = context.indexOf('. ');
  if (firstSentence > 0 && firstSentence < 60) {
    context = context.substring(firstSentence + 2);
  }
  const lastSentence = context.lastIndexOf('. ');
  if (lastSentence > context.length - 60 && lastSentence > 0) {
    context = context.substring(0, lastSentence + 1);
  }

  return context.trim();
}

/**
 * Match a citation marker to a reference from paper_references.
 */
function matchMarkerToReference(citation, references) {
  if (!citation || !references || references.length === 0) return null;

  // Numbered: [3] → ref_number = 3
  if (citation.type === 'numbered' || citation.type === 'superscript') {
    const nums = citation.marker.match(/\d+/g);
    if (nums) {
      const num = parseInt(nums[0]);
      return references.find(r => r.ref_number === num) || null;
    }
  }

  // Author-year: (Smith, 2019) → fuzzy match on authors + year
  if (citation.type === 'author_year') {
    const yearMatch = citation.marker.match(/(\d{4})/);
    const authorMatch = citation.marker.match(/([A-Z][a-z]+)/);

    if (yearMatch && authorMatch) {
      const year = parseInt(yearMatch[1]);
      const authorName = authorMatch[1].toLowerCase();

      return references.find(r => {
        if (!r.year || Math.abs(r.year - year) > 1) return false;
        const refAuthors = (r.authors || []).map(a => (typeof a === 'string' ? a : '').toLowerCase());
        return refAuthors.some(a => a.includes(authorName) || authorName.includes(a));
      }) || null;
    }
  }

  return null;
}

// ─────────────────────────────────────────────
// Function 4: retrieveRelevantPages
// ─────────────────────────────────────────────

/**
 * Retrieve the most relevant pages for a query using PostgreSQL full-text search.
 * Shared retrieval function used by research jobs, zen mode, and tree building.
 * 
 * @param {string} query - Search query
 * @param {Object} options
 * @param {string[]} options.savedPaperIds - Filter to specific papers
 * @param {string[]} options.excludeSections - Section types to exclude (default: ['references'])
 * @param {number} options.limit - Max results (default: 15)
 * @param {string|null} options.sectionFilter - Only retrieve from specific section
 * @returns {Promise<Array>} - Ranked page results with paper metadata
 */
export async function retrieveRelevantPages(query, {
  savedPaperIds = [],
  excludeSections = ['references'],
  limit = 15,
  sectionFilter = null
} = {}) {
  if (!query || savedPaperIds.length === 0) {
    console.warn('⚠️ [PAGE RETRIEVAL] Missing query or savedPaperIds');
    return [];
  }

  console.log(`🔍 [PAGE RETRIEVAL] Searching for: "${query.substring(0, 80)}..." across ${savedPaperIds.length} papers`);

  // Build and run the full-text search query
  const results = await runFullTextSearch(query, savedPaperIds, excludeSections, sectionFilter, limit);

  // If fewer than 5 results, expand the query with synonyms
  if (results.length < 5) {
    console.log(`🔄 [PAGE RETRIEVAL] Only ${results.length} results, attempting query expansion...`);
    const expandedQuery = expandQueryTerms(query);

    if (expandedQuery !== query) {
      const expandedResults = await runFullTextSearch(expandedQuery, savedPaperIds, excludeSections, sectionFilter, limit);

      // Merge results, deduplicate by page id
      const seenIds = new Set(results.map(r => r.id));
      for (const result of expandedResults) {
        if (!seenIds.has(result.id)) {
          results.push(result);
          seenIds.add(result.id);
        }
      }
    }
  }

  console.log(`✅ [PAGE RETRIEVAL] Found ${results.length} relevant pages`);
  return results.slice(0, limit);
}

/**
 * Execute the PostgreSQL full-text search.
 */
async function runFullTextSearch(query, savedPaperIds, excludeSections, sectionFilter, limit) {
  // Use Supabase's textSearch for tsvector querying
  // We use RPC for the ts_rank ordering since Supabase JS doesn't expose it directly
  const { data, error } = await supabaseAdmin.rpc('search_paper_pages', {
    query_text: query,
    paper_ids: savedPaperIds,
    exclude_sections: excludeSections,
    section_filter: sectionFilter,
    result_limit: limit
  });

  if (error) {
    // Fallback: if RPC doesn't exist yet, use basic filter approach
    console.warn(`⚠️ [PAGE RETRIEVAL] RPC search_paper_pages failed (${error.message}), using fallback`);
    return await fallbackTextSearch(query, savedPaperIds, excludeSections, sectionFilter, limit);
  }

  return data || [];
}

/**
 * Fallback search using basic LIKE matching when RPC isn't available.
 */
async function fallbackTextSearch(query, savedPaperIds, excludeSections, sectionFilter, limit) {
  const queryTerms = query.toLowerCase().split(/\s+/).filter(t => t.length > 2).slice(0, 5);

  if (queryTerms.length === 0) return [];

  let queryBuilder = supabaseAdmin
    .from('paper_pages')
    .select('*, saved_papers!inner(id, name)')
    .in('saved_paper_id', savedPaperIds)
    .not('section_type', 'in', `(${excludeSections.join(',')})`)
    .limit(limit * 3); // fetch more for client-side ranking

  if (sectionFilter) {
    queryBuilder = queryBuilder.eq('section_type', sectionFilter);
  }

  // Use ilike for the first query term to narrow results
  queryBuilder = queryBuilder.ilike('content', `%${queryTerms[0]}%`);

  const { data, error } = await queryBuilder;

  if (error) {
    console.error('❌ [PAGE RETRIEVAL] Fallback search error:', error.message);
    return [];
  }

  if (!data || data.length === 0) return [];

  // Client-side relevance scoring
  const scored = data.map(page => {
    const content = page.content.toLowerCase();
    let score = 0;
    for (const term of queryTerms) {
      const termCount = (content.match(new RegExp(term, 'gi')) || []).length;
      score += termCount;
    }
    return { ...page, paper_title: page.saved_papers?.name, rank: score };
  });

  // Sort by score descending
  scored.sort((a, b) => b.rank - a.rank);

  return scored.slice(0, limit);
}

/**
 * Simple query expansion: add OR-connected synonyms for common research terms.
 */
function expandQueryTerms(query) {
  const synonyms = {
    'method': 'methodology approach technique',
    'result': 'finding outcome performance',
    'model': 'architecture framework system',
    'dataset': 'data corpus benchmark',
    'evaluate': 'assess measure benchmark',
    'improve': 'enhance optimize increase',
    'propose': 'present introduce suggest',
    'compare': 'contrast evaluate benchmark',
    'neural': 'deep learning network',
    'transformer': 'attention mechanism self-attention',
    'classification': 'categorization prediction labeling',
    'detection': 'identification recognition localization',
    'generation': 'synthesis creation production'
  };

  const words = query.toLowerCase().split(/\s+/);
  const expanded = [...words];

  for (const word of words) {
    if (synonyms[word]) {
      expanded.push(...synonyms[word].split(' '));
    }
  }

  return [...new Set(expanded)].join(' ');
}

// ─────────────────────────────────────────────
// Function 5: getPageContext
// ─────────────────────────────────────────────

/**
 * For citation tree building: get the full page context where a citation marker appears.
 * 
 * @param {string} savedPaperId
 * @param {string} citationMarker - e.g. "[3]" or "(Smith, 2019)"
 * @returns {Promise<Object|null>} - { context_text, page_number, section_type, reference }
 */
export async function getPageContext(savedPaperId, citationMarker) {
  // First try pre-computed citation_contexts
  const { data: ctxData, error: ctxError } = await supabaseAdmin
    .from('citation_contexts')
    .select('*, paper_references(*)')
    .eq('saved_paper_id', savedPaperId)
    .eq('citation_marker', citationMarker)
    .limit(1)
    .maybeSingle();

  if (ctxData) {
    return {
      context_text: ctxData.context_text,
      page_number: ctxData.page_number,
      section_type: ctxData.section_type,
      reference: ctxData.paper_references || null
    };
  }

  // Fallback: search paper_pages for the marker text
  const { data: pages } = await supabaseAdmin
    .from('paper_pages')
    .select('*')
    .eq('saved_paper_id', savedPaperId)
    .neq('section_type', 'references')
    .ilike('content', `%${citationMarker}%`)
    .limit(1);

  if (pages && pages.length > 0) {
    const page = pages[0];
    const context = extractSurroundingContext(page.content, citationMarker, -1);
    return {
      context_text: context || page.content.substring(0, 800),
      page_number: page.page_number,
      section_type: page.section_type,
      reference: null
    };
  }

  return null;
}

// ─────────────────────────────────────────────
// Utility: Check if a paper has been page-indexed
// ─────────────────────────────────────────────

/**
 * Check whether a paper already has page-indexed data.
 * @param {string} savedPaperId
 * @returns {Promise<boolean>}
 */
export async function isPaperIndexed(savedPaperId) {
  const { count } = await supabaseAdmin
    .from('paper_pages')
    .select('id', { count: 'exact', head: true })
    .eq('saved_paper_id', savedPaperId);

  return (count || 0) > 0;
}

/**
 * Get all pages for a paper, grouped by section.
 * @param {string} savedPaperId
 * @returns {Promise<Array>}
 */
export async function getPaperPages(savedPaperId) {
  const { data, error } = await supabaseAdmin
    .from('paper_pages')
    .select('*')
    .eq('saved_paper_id', savedPaperId)
    .order('page_number', { ascending: true });

  if (error) {
    console.error('❌ [PAGE INDEXING] Error fetching paper pages:', error.message);
    return [];
  }

  return data || [];
}
