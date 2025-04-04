import { supabase } from "@/lib/supabase";
import { SemanticCitations } from "./semanticCitations";

// A simple in-memory cache to avoid duplicate fetches
const citationCache = {};

// Make sure you have a helper to extract the arXiv ID if needed.
function extractArxivId(input) {
  if (!input || typeof input !== 'string') return input;
  
  // This regex captures the numeric part and ignores version numbers.
  const match = input.match(/abs\/(\d{4}\.\d{4,5})/);
  return match ? match[1] : input;
}

/**
 * Build a citation tree for a paper
 * @param {string} paperId - The paper ID to build a tree for
 * @param {number|Array} depthOrData - Either a depth number (default=3) or pre-fetched citation data
 * @returns {Object|null} - A tree structure of citations or null if not found
 */
export async function buildCitationTree(paperId, depthOrData = 3) {
  if (!paperId) return null;
  
  // Handle the case where the second parameter is semanticData array
  let depth = 3;
  let preFetchedCitations = null;
  
  if (Array.isArray(depthOrData)) {
    preFetchedCitations = depthOrData;
    depth = 1; // Just build a simple tree with the provided data
  } else if (typeof depthOrData === 'number') {
    depth = depthOrData;
  }
  
  if (depth <= 0) return null;

  // Fetch all research papers from your DB (or your cache)
  const { data: researchData, error } = await supabase
    .from("research_papers")
    .select("*");
  if (error || !researchData) {
    console.error("Failed to load research data from Supabase:", error);
    throw new Error("Failed to load research data from Supabase");
  }

  // Normalize the paperId (e.g., strip "http://arxiv.org/abs/")
  const normalizedId = paperId.replace("http://arxiv.org/abs/", "");
  let paperData = researchData.find(
    (paper) =>
      paper.id === normalizedId ||
      paper.doi === normalizedId ||
      paper.doi === paperId
  );

  // If the paper is not found in your DB, you can opt for a fallback here.
  if (!paperData) {
    console.warn(`Paper with ID/DOI '${paperId}' not found in DB. Using semantic fallback...`);
    
    // Use pre-fetched citations if available
    let fetchedRefs = preFetchedCitations;
    
    // If not provided, fetch them now
    if (!fetchedRefs) {
      const semanticInput = extractArxivId(paperId);
      console.log("Clean arXiv id:", semanticInput);
      fetchedRefs = await SemanticCitations(semanticInput);
    }
    
    if (!fetchedRefs || fetchedRefs.length === 0) {
      console.warn(`No citations found for paper ID: ${paperId}`);
      return {
        id: paperId,
        title: paperId,
        authors: "",
        abstract: "",
        year: "",
        journal: undefined,
        doi: paperId,
        citations: 0,
        isOptimalPath: false,
        children: []
      };
    }
    
    // Build a leaf node using semantic citations
    const leafChildren = fetchedRefs.map(ref => ({
      id: ref.paperId,
      title: ref.title,
      authors: ref.authors,
      year: ref.year,
      citations: null,
      isOptimalPath: false,
      children: []
    }));
    
    return {
      id: paperId,
      title: paperId, // Fallback title if nothing else is available
      authors: "",
      abstract: "",
      year: "",
      journal: undefined,
      doi: paperId,
      citations: fetchedRefs.length,
      isOptimalPath: false,
      children: leafChildren
    };
  }

  let children = [];
  // If no references stored in DB, fetch them from Semantic Scholar
  if (!paperData.references || paperData.references.length === 0) {
    console.log(`No references in DB for paper "${paperData.title}". Fetching from Semantic Scholar...`);
    
    // Use pre-fetched citations if available
    let fetchedRefs = preFetchedCitations;
    
    // If not provided, fetch them now
    if (!fetchedRefs) {
      const cleanId = extractArxivId(paperData.id || paperData.title);
      console.log(`Fetching references using paper id: ${cleanId}`);
      fetchedRefs = await SemanticCitations(cleanId);
      
      // Cache the result
      citationCache[cleanId] = fetchedRefs;
    }
    
    paperData.citations = fetchedRefs ? fetchedRefs.length : 0;
    children = fetchedRefs ? fetchedRefs.map(ref => ({
      id: ref.paperId,
      title: ref.title,
      authors: ref.authors,
      year: ref.year,
      citations: null,
      isOptimalPath: false,
      children: [] // leaf node
    })) : [];
  }
   else {
    // Otherwise, build children recursively using stored DB references.
    children = await Promise.all(
      paperData.references.map(async (refId) => {
        const subtree = await buildCitationTree(refId, depth - 1);
        if (subtree) return subtree;

        // Fallback: if not in DB, fetch via Semantic Scholar
        const cleanRefId = extractArxivId(refId);
        if (!citationCache[cleanRefId]) {
          citationCache[cleanRefId] = await SemanticCitations(cleanRefId);
        }
        const fetchedRefs = citationCache[cleanRefId];
        if (fetchedRefs && fetchedRefs.length > 0) {
          return {
            id: refId,
            title: fetchedRefs[0].title,
            authors: fetchedRefs[0].authors,
            year: fetchedRefs[0].year,
            citations: fetchedRefs.length,
            isOptimalPath: false,
            children: [] // leaf node
          };
        }
        return null;
      })
    );
    children = children.filter(Boolean);
  }

  return {
    id: paperData.id,
    title: paperData.title,
    authors: paperData.authors,
    abstract: paperData.abstract,
    year: new Date(paperData.year).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }),
    journal: paperData.journal,
    doi: paperData.doi,
    citations: paperData.citations,
    isOptimalPath: false,
    children,
  };
}
