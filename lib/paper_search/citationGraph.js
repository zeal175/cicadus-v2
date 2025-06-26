import { supabase } from "@/lib/supabase";
import { SemanticCitations } from "./semanticCitations";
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
import { extractCitationsFromPdf } from './pdfCitationExtractor';

// In-memory citation cache for the current session
const sessionCitationCache = {};

export async function buildCitationTree(paperId, depth = 1, citations = null) {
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

    if (!entry) {
      console.warn(`⚠️ No metadata found on arXiv for ${cleanId}.`);
      // Fallback or return a minimal tree
      return {
        id: cleanId,
        title: "Unknown Paper (Not on arXiv)",
        children: []
      };
    }

    const metadata = {
      id: cleanId,
      title: entry.title.trim(),
      authors: Array.isArray(entry.author) ? entry.author.map(a => a.name) : [entry.author.name],
      abstract: entry.summary.trim(),
      year: new Date(entry.published).getFullYear(),
      url: `https://arxiv.org/abs/${cleanId}`,
      pdf_url: `https://arxiv.org/pdf/${cleanId}.pdf`
    };

    // If citations are not provided, extract them
    if (!citations) {
      console.log("📄 Extracting citations from PDF...");
      citations = await extractCitationsFromPdf(cleanId);
      console.log(`📚 Processing ${citations.length} citations for tree`);
    }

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
      children: citations.map(citation => {
        const relationshipType = citation.relationship?.type || 'unknown';
        
        // Enhanced logging for user visibility
        console.log(`\n🌳 BUILDING TREE NODE FOR USER:`);
        console.log(`   📄 Paper: "${citation.title}"`);
        console.log(`   👥 Authors: ${citation.authors ? citation.authors.slice(0, 2).join(', ') + (citation.authors.length > 2 ? '...' : '') : 'None'}`);
        console.log(`   📅 Year: ${citation.year || 'Unknown'}`);
        console.log(`   🔗 DOI: ${citation.doi || 'Not available'}`);
        console.log(`   🏷️  RELATIONSHIP TYPE: ${relationshipType.toUpperCase()}`);
        
        if (relationshipType.toLowerCase() === 'unknown') {
            let reason = 'Not provided';
            if (!citation.relationship) {
                reason = 'No relationship object on citation.';
            } else if (!citation.relationship.type) {
                reason = 'Relationship object exists, but "type" is missing.';
            } else {
                reason = `Type was explicitly "${citation.relationship.type}".`;
            }
            console.log(`   ⚠️  UNKNOWN REASON: ${reason}`);
            console.log(`   📝 Description: ${citation.relationship?.description || 'No description available'}`);
        } else {
            console.log(`   ✅ RELATIONSHIP CONFIRMED: ${relationshipType.toUpperCase()}`);
            console.log(`   📝 Description: ${citation.relationship?.description || 'No description available'}`);
            if (citation.relationship?.confidence) {
                console.log(`   🎯 Confidence Level: ${citation.relationship.confidence.toUpperCase()}`);
            }
            if (citation.relationship?.method) {
                console.log(`   🔬 Analysis Method: ${citation.relationship.method.toUpperCase()}`);
            }
        }
        console.log(`   ═══════════════════════════════════════════`);
        
        return {
          id: citation.id || `citation-${Math.random().toString(36).substr(2, 9)}`,
          title: citation.title,
          authors: citation.authors,
          year: citation.year,
          abstract: citation.abstract || '',
          url: citation.url || '#',
          context: citation.context || null,
          relationship: citation.relationship || { type: 'unknown', description: 'Relationship not specified.' },
          children: [] 
        };
      }).filter(node => node.title && node.title.length > 0)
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
  
  return {
    id: normalizedId,
    title: displayTitle,
    url: paperUrl,
    authors: metadata?.authors || [],
    year: metadata?.year || "",
    abstract: metadata?.abstract || "No abstract available.",
    children: refs.map(ref => ({
      id: normalizePaperId(ref.paperId),
      title: ref.title || "Unknown Title",
      authors: ref.authors?.map(a => a.name) || [],
      year: ref.year || "",
      url: ref.url || "#"
    }))
  };
}