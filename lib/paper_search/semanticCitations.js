// semanticCitations.js
import axios from "axios";
import { 
  normalizePaperId,
  getCitationRelationshipsFromCache,
  saveCitationRelationshipsToCache,
  getPaperMetadataFromCache,
  savePaperMetadataToCache,
  getCitationsFromCache,
  saveCitationsToCache,
} from "./paperMetadataCache";
import { extractCitationsFromPdf } from './pdfCitationExtractor';
import { Parser } from "xml2js";
import {
  SEMANTIC_SCHOLAR_PAPER_FIELDS,
  toCitedPaperReferenceFields,
  unwrapSemanticScholarReference,
} from "./semanticScholarReferenceFields.js";

export {
  SEMANTIC_SCHOLAR_PAPER_FIELDS,
  toCitedPaperReferenceFields,
  unwrapSemanticScholarReference,
};

// 📦 Safe wrapper for exponential backoff and JSON sanity check
export async function fetchWithBackoff(url, retries = 5, delay = 1000) {
  try {
    // Do not use encodeURI() on the full string — it double-encodes path segments
    // that already contain % (e.g. DOI%3A… from encodeURIComponent).
    const headers = {};
    if (process.env.SEMANTIC_SCHOLAR_API_KEY) {
      headers["x-api-key"] = process.env.SEMANTIC_SCHOLAR_API_KEY;
    }
    const response = await axios.get(url, Object.keys(headers).length ? { headers } : undefined);
    return response;
  } catch (error) {
    const status = error?.response?.status;
    if (status === 404) {
      console.warn(`Resource not found (404) for URL: ${url}`);
      return { data: null };
    }
    if (status === 429 && retries > 0) {
      console.warn(`Rate limited. Retrying in ${delay}ms...`);
      await new Promise(res => setTimeout(res, delay));
      return fetchWithBackoff(url, retries - 1, delay * 2);
    }
    throw error;
  }
}

function formatReference(ref) {
  const paperId = ref.citedPaper?.paperId || "Unknown";
  const isArxivId = /^\d{4}\.\d{4,5}(v\d+)?$/.test(paperId) || 
                   /^[a-z-]+\/\d{7}(v\d+)?$/.test(paperId);
  
  // Format authors as a comma-separated string
  const authorsString = ref.citedPaper?.authors?.map(a => a.name).join(", ") || "";
  
  // Format year if available
  let formattedYear = ref.citedPaper?.year || "";
  if (formattedYear && !isNaN(parseInt(formattedYear))) {
    try {
      const date = new Date(formattedYear, 0); // Default to January of the year
      formattedYear = date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
    } catch (e) {
      console.warn(`Could not format year: ${formattedYear}`);
    }
  }
  
  // Determine the ID and URL
  let idValue = isArxivId ? `http://arxiv.org/abs/${paperId}` : 
               (ref.citedPaper?.doi ? `https://doi.org/${ref.citedPaper.doi}` : paperId);
  
  return {
    id: idValue,
    doi: idValue,
    title: ref.citedPaper?.title || (isArxivId ? `arXiv Paper ${paperId}` : "Unknown Reference"),
    authors: authorsString,
    year: formattedYear,
    abstract: ref.citedPaper?.abstract || "No abstract available",
    venue: ref.citedPaper?.venue || "",
    citations: "[]", // Empty array as a string to match the required format
    url: ref.citedPaper?.url || (isArxivId ? `https://arxiv.org/abs/${paperId}` : "#")
  };
}

// Add a recursion depth counter and limit
const MAX_RECURSION_DEPTH = 3;
const MAX_CITATIONS_PER_PAPER = 50;

// Add request batching and parallel processing
async function batchFetchCitations(paperIds, options = {}, depth = 0) {
  if (depth >= MAX_RECURSION_DEPTH) {
    console.log(`⚠️ Max recursion depth (${MAX_RECURSION_DEPTH}) reached`);
    return [];
  }

  // Process in batches of 5 to avoid rate limits
  const batchSize = 5;
  const batches = [];
  
  // Limit the number of citations per paper
  const limitedPaperIds = paperIds.slice(0, MAX_CITATIONS_PER_PAPER);
  
  for (let i = 0; i < limitedPaperIds.length; i += batchSize) {
    batches.push(limitedPaperIds.slice(i, i + batchSize));
  }

  const results = await Promise.all(
    batches.map(async (batch) => {
      const batchResults = await Promise.all(
        batch.map(async (paperId) => {
          try {
            // Check relationships cache
            const cachedCitations = await getCitationRelationshipsFromCache(paperId);
            if (cachedCitations) {
              console.log(`✅ Using cached citations for ${paperId}`);
              return cachedCitations;
            }

            console.log(`🌐 Fetching citations batch for ${paperId}`);
            const response = await fetchWithBackoff(
              `https://api.semanticscholar.org/graph/v1/paper/${paperId}/references?fields=${options.fields || ''}&limit=${MAX_CITATIONS_PER_PAPER}`
            );
            
            if (response?.data) {
              // Save to citation relationships cache
              await saveCitationRelationshipsToCache(paperId, response.data);
            }
            
            return response;
          } catch (error) {
            console.warn(`Failed to fetch citations for ${paperId}:`, error.message);
            return null;
          }
        })
      );
      // Add small delay between batches to respect rate limits
      await new Promise(resolve => setTimeout(resolve, 1000));
      return batchResults;
    })
  );

  return results.flat().filter(Boolean);
}

async function fetchArxivCitations(arxivId) {
  try {
    // Get paper details from arXiv API
    const arxivUrl = `http://export.arxiv.org/api/query?id_list=${arxivId}`;
    const response = await axios.get(arxivUrl);
    const parser = new Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(response.data);
    const entry = result?.feed?.entry;
    if (!entry) return [];

    // Single paper vs multiple (explicitArray: false still yields an array when multiple)
    const entries = Array.isArray(entry) ? entry : [entry];
    const first = entries[0];
    if (!first) return [];

    const raw = first.identifier;
    if (raw == null) return [];

    const identifiers = Array.isArray(raw) ? raw : [raw];

    const identifierToString = (id) => {
      if (id == null) return null;
      if (typeof id === "string") {
        const s = id.trim();
        return s.length ? s : null;
      }
      if (typeof id === "object" && id._ != null) {
        const s = String(id._).trim();
        return s.length ? s : null;
      }
      return null;
    };

    const extractDoiFromUrl = (s) => {
      const low = s.toLowerCase();
      const markers = ["https://doi.org/", "http://doi.org/", "https://dx.doi.org/", "http://dx.doi.org/"];
      for (const m of markers) {
        const i = low.indexOf(m);
        if (i !== -1) {
          return s
            .slice(i + m.length)
            .replace(/[#?].*$/, "")
            .trim();
        }
      }
      return null;
    };

    const seen = new Set();
    const dois = [];
    for (const item of identifiers) {
      const id = identifierToString(item);
      if (!id) continue;

      let doi = null;
      if (/^10\.\d{4,9}\//i.test(id)) {
        doi = id.replace(/[#?].*$/, "").trim();
      } else if (/^doi:/i.test(id)) {
        doi = id.replace(/^doi:/i, "").trim();
      } else if (id.toLowerCase().includes("doi.org/") || id.toLowerCase().includes("dx.doi.org/")) {
        doi = extractDoiFromUrl(id);
      }

      if (doi && !seen.has(doi)) {
        seen.add(doi);
        dois.push(doi);
      }
    }

    return dois;
  } catch (error) {
    console.error('❌ Error fetching arXiv metadata:', error);
    return [];
  }
}

async function fetchReferencesForPaper(paperId, options = {}, depth = 0) {
  if (depth >= MAX_RECURSION_DEPTH) {
    console.log(`⚠️ Max depth (${MAX_RECURSION_DEPTH}) reached for ${paperId}`);
    return [];
  }

  // Clean and validate the paper ID
  let cleanId = paperId;
  if (cleanId.startsWith('arXiv:')) {
    cleanId = cleanId.substring(6);
  }

  // Check if it's an arXiv ID
  const isArxivId = /^\d{4}\.\d{4,5}(v\d+)?$/.test(cleanId);
  
  try {
    // Get cached citations first
    const cached = await getCitationRelationshipsFromCache(cleanId);
    if (cached?.length > 0) {
      console.log(`✅ Using cached citations for ${cleanId}`);
      return cached;
    }

    // For arXiv papers, try multiple sources
    if (isArxivId) {
      // 1. Try arXiv API first
      const arxivDois = await fetchArxivCitations(cleanId);
      if (arxivDois.length > 0) {
        // Try to get citations for each DOI
        const citationPromises = arxivDois.map(doi => 
          fetchWithBackoff(`https://api.semanticscholar.org/graph/v1/paper/DOI:${doi}/references`)
        );
        const citationResults = await Promise.all(citationPromises);
        const citations = citationResults
          .filter(res => res?.data?.data)
          .flatMap(res => res.data.data);
        if (citations.length > 0) {
          return citations;
        }
      }

      // 2. Try PDF extraction
      try {
        const pdfCitations = await extractCitationsFromPdf(cleanId, options);
        if (pdfCitations?.length > 0) {
          console.log(`✅ Successfully extracted ${pdfCitations.length} citations from PDF`);
          // Format citations to match Semantic Scholar format
          const formattedCitations = pdfCitations.map(citation => ({
            paperId: citation.id,
            title: citation.title,
            abstract: citation.abstract,
            year: citation.year,
            authors: citation.authors,
            url: citation.url || `https://arxiv.org/abs/${cleanId}`,
            citations: citation.citations || 0,
            doi: citation.doi || null,
            citationCount: citation.citations || 0,
            isExtracted: true
          }));

          await saveCitationRelationshipsToCache(cleanId, formattedCitations);
          return formattedCitations;
        } else {
          console.warn('⚠️ No citations found in PDF extraction');
        }
      } catch (error) {
        console.error('❌ PDF extraction error:', error.message);
      }

      // 3. Try CrossRef API
      try {
        const crossRefUrl = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(options.title)}&rows=1`;
        const crossRefResponse = await axios.get(crossRefUrl);
        const work = crossRefResponse.data?.message?.items?.[0];
        if (work?.reference) {
          return work.reference.map(ref => ({
            paperId: ref.DOI || `ref-${Math.random().toString(36).substr(2, 9)}`,
            title: ref.article_title || ref['article-title'] || ref.unstructured || 'Unknown Title',
            year: ref.year || '',
            authors: ref.author || [],
            doi: ref.DOI || null
          }));
        }
      } catch (error) {
        console.warn('⚠️ CrossRef lookup failed:', error.message);
      }
    }

    // Final fallback to direct Semantic Scholar API
    console.log(`🌐 Final fallback to Semantic Scholar for ${cleanId}`);
    const apiUrl = `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(cleanId)}/references`;
    
    const response = await fetchWithBackoff(apiUrl);
    if (!response?.data?.data) {
      console.warn(`⚠️ No citations found for ${cleanId}`);
      return [];
    }

    return response.data.data;

  } catch (error) {
    console.error(`❌ Error fetching references: ${error.message}`);
    return [];
  }
}

// Update the export function
export async function SemanticCitations(paperId, options = {}) {
  if (!paperId) {
    console.error("❌ No paper ID provided to SemanticCitations");
    return [];
  }

  try {
    const startTime = Date.now();
    console.log(`🔍 Starting citation fetch for: ${paperId}`);
    
    const references = await fetchReferencesForPaper(paperId, options, 0);
    
    const duration = Date.now() - startTime;
    console.log(`⏱️ Citation fetch completed in ${duration}ms`);
    console.log(`📊 Total citations found: ${references.length}`);
    
    return references;
  } catch (err) {
    console.error(`❌ Error in SemanticCitations: ${err.message}`);
    return [];
  }
}

export function extractProperPaperId(paper) {
  // Try to get arXiv ID first
  const arxivPattern = /arxiv\.org\/abs\/(\d{4}\.\d{4,5}(?:v\d+)?)/i;
  const arxivDirectPattern = /^(\d{4}\.\d{4,5}(?:v\d+)?)$/;
  const doiPattern = /^10\.\d{4,9}\/[-._;()\/:a-zA-Z0-9]+$/;

  // Check if it's a direct arXiv ID
  if (arxivDirectPattern.test(paper.paperId)) {
    return paper.paperId;
  }

  // Check if paperId is a DOI
  if (doiPattern.test(paper.paperId)) {
    return paper.paperId;
  }

  // Try to extract arXiv ID from URL
  if (paper.url) {
    const arxivMatch = paper.url.match(arxivPattern);
    if (arxivMatch) {
      return arxivMatch[1];
    }
  }

  // Try to get DOI
  if (paper.doi) {
    return paper.doi;
  }

  // If Semantic Scholar ID is available, use it as last resort
  if (paper.paperId && paper.paperId.startsWith('S2')) {
    return paper.paperId;
  }

  return null;
}

function normalizeDoiForSs(doi) {
  if (!doi) return null;
  const m = String(doi).match(/10\.\d{4,}\/[^\s]+/i);
  return m ? m[0].replace(/[).,;:]+$/, "") : null;
}

/**
 * Fetch reference list from Semantic Scholar using DOI:… paper id (stable for journal articles).
 */
export async function SemanticCitationsByDoi(doi, options = {}) {
  const d = normalizeDoiForSs(doi);
  if (!d) return [];
  const fields = toCitedPaperReferenceFields(options.fields);
  const limit = Math.min(Math.max(Number(options.limit) || 200, 1), 1000);
  const url = `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(
    "DOI:" + d
  )}/references?limit=${limit}&fields=${fields}`;
  try {
    const { data } = await fetchWithBackoff(url);
    const list = data?.data || [];
    console.log(`📚 Semantic Scholar references by DOI:${d}: ${list.length}`);
    return list;
  } catch (e) {
    const status = e?.response?.status;
    const apiError = e?.response?.data?.error;
    console.warn(
      "SemanticCitationsByDoi failed:",
      status ? `HTTP ${status}` : "",
      apiError || e?.message || e
    );
    return [];
  }
}

function normalizeTitleForMatch(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim();
}

function pickBestTitleMatch(title, items) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const want = title.toLowerCase().trim();
  const exact = items.find((p) => p.title?.toLowerCase().trim() === want);
  if (exact) return exact;

  const normWant = normalizeTitleForMatch(title);
  if (normWant.length >= 12) {
    const normHit = items.find(
      (p) => normalizeTitleForMatch(p.title || "") === normWant
    );
    if (normHit) return normHit;
  }

  const prefix = want.slice(0, Math.min(56, want.length));
  if (prefix.length >= 16) {
    const sub = items.find(
      (p) =>
        p.title &&
        (p.title.toLowerCase().includes(prefix) ||
          want.includes(p.title.toLowerCase().slice(0, Math.min(56, p.title.length))))
    );
    if (sub) return sub;
  }

  return null;
}

export async function SemanticCitationsByTitle(title, options = {}) {
  const pmid = options.pmid ? String(options.pmid).replace(/\D/g, "") : null;
  const searchQuery = pmid || title;
  const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(
    searchQuery
  )}&fields=paperId,title,abstract,authors,year,url,doi`;
  
  try {
    const { data } = await fetchWithBackoff(searchUrl);
    const items = data?.data || [];
    let match = pmid
      ? pickBestTitleMatch(title, items) || items[0]
      : pickBestTitleMatch(title, items);

    if (!match) {
      console.log(`⚠️ No match found for title: ${title}`);
      return [];
    }

    // Extract proper paper ID
    const paperId = extractProperPaperId(match);
    
    if (!paperId) {
      console.error(`❌ Could not extract valid paper ID for: ${title}`);
      return [];
    }

    const metadata = {
      id: paperId,
      doi: match.doi || paperId,
      year: match.year,
      title: match.title,
      authors: match.authors?.map(a => a.name).join(", "),
      abstract: match.abstract,
      citations: "[]",
      url: match.url
    };

    // Always log the cleaned citation ID
    const normalizedId = normalizePaperId(paperId);
    console.log(`🔑 Using citation ID: ${normalizedId}`);
    
    // Save metadata to cache
    await savePaperMetadataToCache(normalizedId, metadata);
    
    // Check relationships cache
    const cachedCitations = await getCitationRelationshipsFromCache(normalizedId);
    if (cachedCitations) {
      return cachedCitations;
    }

    // Fetch references from Semantic Scholar
    console.log(`🌐 Fetching references for paper: ${paperId}`);
    const references = await fetchReferencesForPaper(paperId, options);
    
    if (references?.length > 0) {
      // Save to relationships cache
      await saveCitationRelationshipsToCache(normalizedId, references);
      return references;
    }

    return [];
  } catch (err) {
    console.error(`❌ Error fetching references: ${err.message}`);
    return [];
  }
}
