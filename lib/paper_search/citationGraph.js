import { supabase } from "@/lib/supabase";
import { SemanticCitations } from "./semanticCitations";
import { analyzeRelationships } from "./geminiRelationshipAnalyzer";
import {
  normalizePaperId,
  getPaperMetadataFromCache,
  savePaperMetadataToCache,
  getCitationTreeFromCache,
  saveCitationTreeToCache,
  getCitationRelationshipsFromCache,
  saveCitationRelationshipsToCache,
  fetchPaperMetadataFromSemantic
} from "./paperMetadataCache";
import axios from "axios";
import xml2js from "xml2js";
import { searchArxiv } from "./arxiv";
import { extractAndAnalyzePdfCitations } from './pdfCitationExtractor';

// In-memory citation cache for the current session
const sessionCitationCache = {};

export async function buildCitationTree(paperId, depthOrData = 3, rootMetadata = null) {
  if (!paperId) return null;

  try {
    // Clean up arXiv ID format
    let cleanId = paperId;
    if (cleanId.startsWith('arXiv:')) {
      cleanId = cleanId.substring(6);
    }
    
    // Validate arXiv ID format
    const isArxivId = /^\d{4}\.\d{4,5}(?:v\d+)?$/.test(cleanId);
    if (!isArxivId) {
      console.error('❌ Invalid arXiv ID format:', cleanId);
      return null;
    }

    console.log("🔑 Building citation tree for:", cleanId);

    // Get cached tree if available and has citations
    const cachedTree = await getCitationTreeFromCache(cleanId);
    if (cachedTree && cachedTree.children && cachedTree.children.length > 0) {
      console.log(`📦 Using cached citation tree with ${cachedTree.children.length} citations`);
      return cachedTree;
    }

    // Get paper metadata from arXiv
    const arxivUrl = `http://export.arxiv.org/api/query?id_list=${cleanId}`;
    const response = await axios.get(arxivUrl);
    const parser = new xml2js.Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(response.data);
    const entry = result.feed.entry;

    const metadata = {
      id: cleanId,
      title: entry.title.trim(),
      authors: Array.isArray(entry.author) ? entry.author.map(a => a.name) : [entry.author.name],
      abstract: entry.summary.trim(),
      year: new Date(entry.published).getFullYear(),
      url: `https://arxiv.org/abs/${cleanId}`,
      pdf_url: `https://arxiv.org/pdf/${cleanId}.pdf`
    };

    // Extract citations from PDF
    console.log("📄 Extracting citations from PDF...");
    const citations = await extractAndAnalyzePdfCitations(cleanId, metadata);
    console.log(`📚 Processing ${citations.length} citations for tree`);

    if (!citations || citations.length === 0) {
      console.warn("⚠️ No citations found in PDF");
      return {
        ...metadata,
        children: []
      };
    }

    // Build tree structure with processed citations
    const tree = {
      ...metadata,
      children: citations.map(citation => ({
        id: citation.id || `citation-${Math.random().toString(36).substr(2, 9)}`,
        title: citation.title,
        authors: citation.authors,
        year: citation.year,
        abstract: citation.abstract || '',
        url: citation.url || '#',
        citation_text: citation.citation_text, // Keep original citation text
        children: [] // For now, just one level deep
      })).filter(node => node.title && node.title.length > 0) // Filter out invalid citations
    };

    console.log(`✅ Built tree with ${tree.children.length} citations`);

    // Only cache if we have citations
    if (tree.children.length > 0) {
      await saveCitationTreeToCache(cleanId, tree);
      console.log(`💾 Cached tree with ${tree.children.length} citations`);
    }

    return tree;

  } catch (error) {
    console.error("❌ Error building citation tree:", error);
    return null;
  }
}

/**
 * Fetch citations with caching
 * @param {string} paperId - Paper ID
 * @returns {Promise<Array>} - Citation relationships
 */
async function fetchCitationsWithCache(paperId) {
  const normalizedId = normalizePaperId(paperId);
  
  // Check session cache first (for the current request lifecycle)
  if (sessionCitationCache[normalizedId]) {
    console.log("✅ Using session cache for citations:", normalizedId);
    return sessionCitationCache[normalizedId];
  }
  
  // Check persistent cache
  const cachedCitations = await getCitationRelationshipsFromCache(normalizedId);
  if (cachedCitations) {
    console.log("✅ Using persistent cache for citations:", normalizedId);
    sessionCitationCache[normalizedId] = cachedCitations;
    return cachedCitations;
  }
  
  // Fetch from Semantic Scholar
  console.log("🔍 Fetching citations from Semantic Scholar:", normalizedId);
  const refs = await SemanticCitations(normalizedId);
  
  // Save to session cache
  sessionCitationCache[normalizedId] = refs;
  
  // Save to persistent cache
  await saveCitationRelationshipsToCache(normalizedId, refs);
  
  return refs;
}

function fallbackTree(paperId, metadata, refs) {
  const normalizedId = normalizePaperId(paperId);
  console.log("🔑 Using citation ID in fallbackTree:", normalizedId);
  
  // If metadata is missing or incomplete, try to fetch it
  if (!metadata || !metadata.title || metadata.title === paperId) {
    console.log("⚠️ Missing or incomplete metadata in fallbackTree, fetching from API...");
    // We'll fetch metadata asynchronously, but continue with what we have for now
    fetchPaperMetadataFromSemantic(normalizedId)
      .then(freshMetadata => {
        if (freshMetadata && freshMetadata.title !== "Unknown Title") {
          console.log("✅ Successfully fetched fresh metadata for fallbackTree");
          savePaperMetadataToCache(normalizedId, freshMetadata)
            .catch(err => console.error("Failed to cache fresh metadata:", err));
        }
      })
      .catch(err => console.error("Failed to fetch fresh metadata:", err));
  }
  
  // Determine if this is likely an arXiv ID
  const isArxivId = /^\d{4}\.\d{4,5}$/.test(normalizedId) || 
                   /^[a-z-]+\/\d{7}(v\d+)?$/.test(normalizedId);
  
  // Determine if this is likely a DOI
  const isDoi = normalizedId.startsWith("10.") && normalizedId.includes("/");
  
  // Create a meaningful title if none exists
  let displayTitle = "Unknown Paper";
  if (metadata?.title && metadata.title !== paperId) {
    displayTitle = metadata.title;
  } else if (isArxivId) {
    displayTitle = `arXiv Paper ${normalizedId}`;
  } else if (isDoi) {
    displayTitle = `Paper with DOI ${normalizedId}`;
  }
  
  // Create a meaningful URL if possible
  let paperUrl = "#";
  if (metadata?.url && metadata.url !== "#") {
    paperUrl = metadata.url;
  } else if (isArxivId) {
    paperUrl = `https://arxiv.org/abs/${normalizedId}`;
  } else if (isDoi) {
    paperUrl = `https://doi.org/${normalizedId}`;
  }
  
  // Format the ID to use in the tree
  let idToUse = normalizedId; // Use the normalized ID instead of the original paperId
  if (isArxivId && !idToUse.includes("arxiv.org")) {
    idToUse = `http://arxiv.org/abs/${normalizedId}`;
  } else if (isDoi && !idToUse.startsWith("http")) {
    idToUse = `https://doi.org/${normalizedId}`;
  }
  
  // Format authors as a string if it's an array
  let authorsString = "";
  if (metadata?.authors) {
    if (Array.isArray(metadata.authors)) {
      authorsString = metadata.authors.map(a => typeof a === 'string' ? a : a.name).join(", ");
    } else if (typeof metadata.authors === 'string') {
      authorsString = metadata.authors;
    }
  }
  
  // Format year if needed
  let formattedYear = metadata?.year || "";
  if (formattedYear && !isNaN(parseInt(formattedYear)) && !formattedYear.includes(" ")) {
    try {
      const date = new Date(formattedYear, 0);
      formattedYear = date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
    } catch (e) {
      console.warn(`Could not format year: ${formattedYear}`);
    }
  }
  
  // Create a tree structure from the paper metadata and references
  const tree = {
    id: idToUse,
    title: displayTitle,
    authors: authorsString,
    abstract: metadata?.abstract || "No abstract available",
    year: formattedYear,
    journal: metadata?.venue || metadata?.journal || "",
    metadata: {
      paperId: normalizedId,
      title: displayTitle,
      citations: "[]",
      references: refs?.map(r => r.paperId) || [],
      venue: metadata?.venue || metadata?.journal || "",
      url: paperUrl,
      abstract: metadata?.abstract || "No abstract available"
    },
    doi: idToUse,
    citations: "[]",
    isOptimalPath: false,
    children: refs?.map(ref => {
      // Format reference authors as string if needed
      const refAuthors = Array.isArray(ref.authors) ? ref.authors.join(", ") : (ref.authors || "");
      
      // Ensure each reference has a proper ID format
      let refId = ref.paperId || ref.id;
      if (refId && !/^\d{4}\.\d{4,5}$/.test(refId) && !/^10\.\d+\//.test(refId) && refId.length > 20) {
        // Create a citation-like ID
        const hashNum = parseInt(refId.substring(0, 8), 16) % 10000;
        const paddedNum = hashNum.toString().padStart(4, '0');
        const currentYear = new Date().getFullYear().toString().substring(2);
        const currentMonth = (new Date().getMonth() + 1).toString().padStart(2, '0');
        refId = `${currentYear}${currentMonth}.${paddedNum}`;
      }
      
      return {
        id: refId,
        title: ref.title || "Unknown Reference",
        authors: refAuthors,
        year: ref.year || "",
        citations: "[]",
        isOptimalPath: false,
        children: [],
        relationship: {
          type: "background",
          reason: "Semantic fallback"
        }
      };
    }) || []
  };
  
  // Save paper metadata to cache with improved values
  savePaperMetadataToCache(normalizedId, {
    id: idToUse,
    doi: idToUse,
    title: displayTitle,
    authors: authorsString,
    abstract: metadata?.abstract || "No abstract available",
    year: formattedYear,
    journal: metadata?.venue || metadata?.journal || "",
    venue: metadata?.venue || metadata?.journal || "",
    url: paperUrl,
    citations: "[]"
  }).catch(err => console.error("Failed to cache paper metadata:", err));
  
  // Save citation relationships to cache
  if (refs && refs.length > 0) {
    saveCitationRelationshipsToCache(normalizedId, refs)
      .catch(err => console.error("Failed to cache citation relationships:", err));
  }
  
  return tree;
}

function formatYear(y) {
  if (!y) return "";
  try {
    return new Date(y).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return y;
  }
}

export async function addCitationToGraph(citation) {
  // Implementation of adding citation to graph
  // ...
}
