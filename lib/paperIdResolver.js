/**
 * Canonical Paper ID Resolver
 * Provides deterministic paper identification with proper fallback hierarchy
 * 
 * Priority order:
 * 1. DOI (most reliable)
 * 2. arXiv ID
 * 3. PubMed ID (pmid)
 * 4. Semantic Scholar Corpus ID
 * 5. Normalized fallback: normalized_title + first_author_lastname + year + venue
 */

/**
 * Normalize title for consistent comparison
 */
function normalizeTitle(title) {
  if (!title) return '';
  return title
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, '') // Remove punctuation
    .replace(/\s+/g, ' ') // Normalize whitespace
    .substring(0, 100); // Limit length
}

/**
 * Extract last name from author string
 */
function extractLastName(author) {
  if (!author) return 'unknown';
  const parts = author.trim().split(/\s+/);
  // Last name is typically the last part
  return parts[parts.length - 1].toLowerCase().replace(/[^\w]/g, '');
}

/**
 * Normalize venue name
 */
function normalizeVenue(venue) {
  if (!venue) return '';
  return venue
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .substring(0, 50);
}

/**
 * Get canonical paper identifier
 * Returns a deterministic ID based on priority hierarchy
 */
export function getCanonicalPaperId(paper) {
  // Priority 1: DOI (most reliable)
  if (paper.doi) {
    // Normalize DOI (remove protocol, lowercase)
    const doi = paper.doi.toLowerCase().trim();
    return `doi:${doi.replace(/^(https?:\/\/)?(dx\.)?doi\.org\//, '')}`;
  }

  // Priority 2: arXiv ID
  if (paper.arxivId) {
    return `arxiv:${paper.arxivId}`;
  }
  
  // Check for arXiv ID in URLs
  if (paper.url || paper.link) {
    const url = (paper.url || paper.link).toLowerCase();
    const arxivMatch = url.match(/arxiv\.org\/(?:abs|pdf)\/(\d+\.\d+)/);
    if (arxivMatch) {
      return `arxiv:${arxivMatch[1]}`;
    }
  }

  // Priority 3: PubMed ID
  if (paper.pmid || paper.pubmedId) {
    return `pmid:${paper.pmid || paper.pubmedId}`;
  }

  // Priority 4: Semantic Scholar Corpus ID
  if (paper.corpusId || paper.semanticScholarId) {
    return `corpus:${paper.corpusId || paper.semanticScholarId}`;
  }

  // Priority 5: Normalized fallback
  const title = normalizeTitle(paper.title || '');
  const year = paper.year || 'unknown';
  
  // Get first author's last name
  let firstAuthorLastName = 'unknown';
  if (paper.authors && Array.isArray(paper.authors) && paper.authors.length > 0) {
    firstAuthorLastName = extractLastName(paper.authors[0]);
  } else if (paper.author) {
    firstAuthorLastName = extractLastName(paper.author);
  }
  
  // Include venue if available for better uniqueness
  const venue = normalizeVenue(paper.venue || paper.journal || paper.publicationVenue || '');
  const venuePart = venue ? `-venue:${venue}` : '';
  
  return `title:${title}-author:${firstAuthorLastName}-year:${year}${venuePart}`;
}

/**
 * Get paper identifier for display (shorter, human-readable)
 */
export function getDisplayPaperId(paper) {
  if (paper.doi) {
    const doi = paper.doi.toLowerCase().trim().replace(/^(https?:\/\/)?(dx\.)?doi\.org\//, '');
    return `DOI: ${doi}`;
  }
  if (paper.arxivId) {
    return `arXiv: ${paper.arxivId}`;
  }
  if (paper.pmid || paper.pubmedId) {
    return `PubMed: ${paper.pmid || paper.pubmedId}`;
  }
  if (paper.corpusId || paper.semanticScholarId) {
    return `Corpus ID: ${paper.corpusId || paper.semanticScholarId}`;
  }
  return null; // No canonical ID available
}

/**
 * Check if paper has a canonical identifier (not fallback)
 */
export function hasCanonicalId(paper) {
  return !!(paper.doi || paper.arxivId || paper.pmid || paper.pubmedId || 
            paper.corpusId || paper.semanticScholarId ||
            (paper.url && paper.url.includes('arxiv.org')));
}

