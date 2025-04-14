// buildCitationTree.js

import { supabase } from "@/lib/supabase";
import { SemanticCitations } from "./semanticCitations";
import { analyzeRelationships } from "./geminiRelationshipAnalyzer";

const citationCache = {};

function extractArxivId(input) {
  if (!input || typeof input !== "string") return input;
  const match = input.match(/abs\/(\d{4}\.\d{4,5})/);
  return match ? match[1] : input;
}

export async function buildCitationTree(paperId, depthOrData = 3, rootMetadata = null) {
  if (!paperId) return null;

  // Normalize arguments
  const depth = typeof depthOrData === "number" ? depthOrData : 1;
  const preFetchedCitations = Array.isArray(depthOrData) ? depthOrData : null;

  // Construct Supabase cache key
  const cacheKey = `${paperId}-depth${depth}`;

  // 1. Check Supabase for cached citation tree
  const { data: cached, error: fetchErr } = await supabase
    .from("citation_trees")
    .select("tree")
    .eq("paper_id", paperId)
    .limit(1)
    .maybeSingle();

  if (cached?.tree) {
    console.log("✅ Loaded citation tree from Supabase cache:", paperId);
    return cached.tree;
  }

  // 2. Load research paper metadata
  const { data: researchData, error: dbError } = await supabase
    .from("research_papers")
    .select("*");

  if (dbError || !researchData) {
    console.error("❌ Failed to fetch research data:", dbError);
    throw new Error("Database error while building tree.");
  }

  // 3. Match the paper from DB
  const normalizedId = paperId.replace("http://arxiv.org/abs/", "");
  let paperData = researchData.find(
    (paper) =>
      paper.id === normalizedId ||
      paper.doi === normalizedId ||
      paper.doi === paperId
  );

  // 4. If not found, fallback to semantic citation tree
  if (!paperData) {
    const semanticInput = extractArxivId(paperId);
    console.warn(`⚠️ Paper '${paperId}' not found in DB. Using semantic fallback...`);

    const refs = preFetchedCitations || (await SemanticCitations(semanticInput));
    const tree = fallbackTree(paperId, rootMetadata, refs);
    await saveTree(paperId, tree);
    return tree;
  }

  // 5. Resolve citation children (via DB or semantic fallback)
  let children = [];

  if (!paperData.references || paperData.references.length === 0) {
    const cleanId = extractArxivId(paperData.id || paperData.title);
    let refs = citationCache[cleanId];

    if (!refs) {
      refs = await SemanticCitations(cleanId);
      citationCache[cleanId] = refs;
    }

    paperData.citations = refs.length;

    children = refs.map(ref => ({
      id: ref.paperId,
      title: ref.title,
      authors: ref.authors,
      year: ref.year,
      citations: null,
      isOptimalPath: false,
      children: []
    }));
  } else {
    children = await Promise.all(
      paperData.references.map(async (refId) => {
        const subtree = await buildCitationTree(refId, depth - 1);
        if (subtree) return subtree;

        const cleanRefId = extractArxivId(refId);
        if (!citationCache[cleanRefId]) {
          citationCache[cleanRefId] = await SemanticCitations(cleanRefId);
        }

        const fallback = citationCache[cleanRefId]?.[0];
        return fallback
          ? {
              id: refId,
              title: fallback.title,
              authors: fallback.authors,
              year: fallback.year,
              citations: citationCache[cleanRefId].length,
              isOptimalPath: false,
              children: []
            }
          : null;
      })
    );
    children = children.filter(Boolean);
  }

  // 6. Enrich children with Gemini relationship data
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

  // 7. Assemble final tree structure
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

  // 8. Save built tree to Supabase for caching
  await saveTree(paperData.id, tree);
  return tree;
}

// Save tree to Supabase DB
async function saveTree(paperId, tree) {
  const { error } = await supabase
    .from("citation_trees")
    .upsert({
      paper_id: paperId,
      tree,
      updated_at: new Date().toISOString()
    });

  if (error) {
    console.error("❌ Failed to save tree:", error);
  } else {
    console.log("📦 Tree cached:", paperId);
  }
}

// Fallback tree construction
function fallbackTree(paperId, metadata, refs) {
  return {
    id: paperId,
    title: metadata?.title || paperId,
    authors: metadata?.authors?.map(a => a.name) || [],
    abstract: metadata?.abstract || "",
    year: metadata?.year || "",
    journal: metadata?.venue,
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
