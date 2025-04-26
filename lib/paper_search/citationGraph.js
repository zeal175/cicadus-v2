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
  saveCitationRelationshipsToCache
} from "./paperMetadataCache";

// In-memory citation cache for the current session
const sessionCitationCache = {};

export async function buildCitationTree(paperId, depthOrData = 3, rootMetadata = null) {
  if (!paperId) return null;

  const depth = typeof depthOrData === "number" ? depthOrData : 1;
  const preFetchedCitations = Array.isArray(depthOrData) ? depthOrData : null;

  const normalizedId = normalizePaperId(paperId);
  const cacheKey = `${normalizedId}-depth${depth}`;

  // 1️⃣ Check for cached citation tree
  const cachedTree = await getCitationTreeFromCache(normalizedId);
  if (cachedTree) {
    console.log("✅ Loaded citation tree from cache:", normalizedId);
    return cachedTree;
  }

  // 2️⃣ Load research paper metadata
  const { data: researchData, error: dbError } = await supabase
    .from("research_papers")
    .select("*");

  if (dbError || !researchData) {
    console.error("❌ Failed to fetch research data:", dbError);
    throw new Error("Database error while building tree.");
  }

  // 3️⃣ Match paper from DB
  let paperData = researchData.find(
    (paper) =>
      paper.id === normalizedId ||
      paper.doi === normalizedId ||
      normalizePaperId(paper.doi) === normalizedId
  );

  // 4️⃣ Fallback: Not in DB, use Semantic
  if (!paperData) {
    console.warn(`⚠️ Paper '${paperId}' not found in DB. Using semantic fallback...`);
    
    // Check if we have cached metadata for this paper
    const cachedMetadata = await getPaperMetadataFromCache(normalizedId);
    if (cachedMetadata) {
      console.log("✅ Using cached metadata for paper:", normalizedId);
      paperData = cachedMetadata;
    } else {
      // Fetch citations from Semantic Scholar
      const refs = preFetchedCitations || await fetchCitationsWithCache(normalizedId);
      const tree = fallbackTree(normalizedId, rootMetadata, refs);
      await saveCitationTreeToCache(normalizedId, tree);
      return tree;
    }
  }

  // 5️⃣ Resolve citation children
  let children = [];

  if (!paperData.references || paperData.references.length === 0) {
    // Check for cached citation relationships
    const cachedCitations = await getCitationRelationshipsFromCache(normalizedId);
    
    if (cachedCitations) {
      console.log("✅ Using cached citation relationships for:", normalizedId);
      children = cachedCitations.map(ref => ({
        id: ref.paperId,
        title: ref.title,
        authors: ref.authors,
        year: ref.year,
        citations: ref.citations || 0,
        isOptimalPath: false,
        metadata: {
          paperId: ref.paperId,
          title: ref.title,
          authors: ref.authors,
          year: ref.year,
          citations: ref.citations || 0,
          url: `https://arxiv.org/abs/${ref.paperId}`,
          venue: ref.venue || "",
          abstract: ref.abstract || ""
        },
        children: []
      }));
    } else {
      // Fetch citations from Semantic Scholar
      const refs = await fetchCitationsWithCache(normalizedId);
      paperData.citations = refs.length;

      // Save citations to cache
      await saveCitationRelationshipsToCache(normalizedId, refs);

      children = refs.map(ref => ({
        id: ref.paperId,
        title: ref.title,
        authors: ref.authors,
        year: ref.year,
        citations: ref.citations || 0,
        isOptimalPath: false,
        metadata: {
          paperId: ref.paperId,
          title: ref.title,
          authors: ref.authors,
          year: ref.year,
          citations: ref.citations || 0,
          url: `https://arxiv.org/abs/${ref.paperId}`,
          venue: ref.venue || "",
          abstract: ref.abstract || ""
        },
        children: []
      }));
    }
  } else {
    children = await Promise.all(
      paperData.references.map(async (refId) => {
        // Try to get from cache first
        const subtree = await getCitationTreeFromCache(refId);
        if (subtree) return subtree;

        // If not in cache, recursively build the tree
        const builtSubtree = await buildCitationTree(refId, depth - 1);
        if (builtSubtree) return builtSubtree;

        // Last resort: fetch from Semantic Scholar
        const cleanRefId = normalizePaperId(refId);
        const refs = await fetchCitationsWithCache(cleanRefId);
        
        const fallback = refs?.[0];
        return fallback
          ? {
              id: refId,
              title: fallback.title,
              authors: fallback.authors,
              year: fallback.year,
              citations: refs.length,
              isOptimalPath: false,
              children: []
            }
          : null;
      })
    );
    children = children.filter(Boolean);
  }

  // 6️⃣ Enrich children with Gemini semantic relationship data
  if (children.length && paperData.abstract) {
    children = await analyzeRelationships(
      {
        id: paperData.id,
        title: paperData.title,
        abstract: paperData.abstract,
        year: paperData.year,
      },
      children
    );
  }

  // 7️⃣ Assemble final tree
  const tree = {
    id: paperData.id,
    title: paperData.title,
    authors: paperData.authors,
    abstract: paperData.abstract,
    year: formatYear(paperData.year),
    journal: paperData.journal,
    doi: paperData.doi,
    citations: paperData.citations,
    isOptimalPath: false,
    children,
  };

  // 8️⃣ Save to cache
  await saveCitationTreeToCache(normalizedId, tree);
  
  // Also save paper metadata to cache
  await savePaperMetadataToCache(normalizedId, {
    id: paperData.id,
    title: paperData.title,
    authors: paperData.authors,
    abstract: paperData.abstract,
    year: paperData.year,
    journal: paperData.journal,
    doi: paperData.doi,
    citations: paperData.citations
  });
  
  return tree;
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
  // Create a tree structure from the paper metadata and references
  const tree = {
    id: paperId,
    title: metadata?.title || paperId,
    authors: metadata?.authors?.map(a => a.name) || [],
    abstract: metadata?.abstract || "",
    year: metadata?.year || "",
    journal: metadata?.venue,
    metadata: {
      ...metadata,
      paperId,
      citations: refs?.length || 0,
      references: refs?.map(r => r.paperId) || [],
      venue: metadata?.venue || "",
      url: metadata?.url || `https://arxiv.org/abs/${paperId}`
    },
    doi: paperId,
    citations: refs?.length || 0,
    isOptimalPath: false,
    children: refs?.map(ref => ({
      id: ref.paperId,
      title: ref.title,
      authors: ref.authors,
      year: ref.year,
      citations: null,
      isOptimalPath: false,
      children: [],
      relationship: {
        type: "background",
        reason: "Semantic fallback"
      }
    })) || []
  };
  
  // Save paper metadata to cache
  savePaperMetadataToCache(paperId, {
    id: paperId,
    title: metadata?.title || paperId,
    authors: metadata?.authors?.map(a => a.name) || [],
    abstract: metadata?.abstract || "",
    year: metadata?.year || "",
    journal: metadata?.venue,
    doi: paperId,
    citations: refs?.length || 0
  }).catch(err => console.error("Failed to cache paper metadata:", err));
  
  // Save citation relationships to cache
  if (refs && refs.length > 0) {
    saveCitationRelationshipsToCache(paperId, refs)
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
