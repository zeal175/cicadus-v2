import { supabase } from "@/lib/supabase";
import { SemanticCitations } from "./semanticCitations";
import { analyzeRelationships } from "./geminiRelationshipAnalyzer";

const citationCache = {};

// 🔍 Normalize any input (arXiv link, arXiv:ID, DOI link) into clean paper ID
function extractPaperId(input) {
  if (!input || typeof input !== "string") return input;

  // arxiv.org/abs/2402.17193v1 → 2402.17193
  const arxivMatch = input.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})(v\d+)?/i);
  if (arxivMatch) return arxivMatch[1];

  // arXiv:2402.17193v2 → 2402.17193
  const colonMatch = input.match(/arxiv:(\d{4}\.\d{4,5})(v\d+)?/i);
  if (colonMatch) return colonMatch[1];

  // DOI link → extract DOI part
  if (input.startsWith("http") && input.includes("doi.org")) {
    return input.split("doi.org/")[1].split("?")[0];
  }

  // Strip version suffix if present
  return input.replace(/v\d+$/, "");
}

export async function buildCitationTree(paperId, depthOrData = 3, rootMetadata = null) {
  if (!paperId) return null;

  const depth = typeof depthOrData === "number" ? depthOrData : 1;
  const preFetchedCitations = Array.isArray(depthOrData) ? depthOrData : null;

  const normalizedId = extractPaperId(paperId);
  const cacheKey = `${normalizedId}-depth${depth}`;

  // 1️⃣ Check Supabase for cached citation tree
  const { data: cached, error: fetchErr } = await supabase
    .from("citation_trees")
    .select("tree")
    .eq("paper_id", normalizedId)
    .limit(1)
    .maybeSingle();

  if (cached?.tree) {
    console.log("✅ Loaded citation tree from Supabase cache:", normalizedId);
    return cached.tree;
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
      extractPaperId(paper.doi) === normalizedId
  );

  // 4️⃣ Fallback: Not in DB, use Semantic
  if (!paperData) {
    console.warn(`⚠️ Paper '${paperId}' not found in DB. Using semantic fallback...`);
    const refs = preFetchedCitations || (await SemanticCitations(normalizedId));
    const tree = fallbackTree(normalizedId, rootMetadata, refs);
    await saveTree(normalizedId, tree);
    return tree;
  }

  // 5️⃣ Resolve citation children
  let children = [];

  if (!paperData.references || paperData.references.length === 0) {
    const cleanId = extractPaperId(paperData.id || paperData.title);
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
    children = await Promise.all(
      paperData.references.map(async (refId) => {
        const subtree = await buildCitationTree(refId, depth - 1);
        if (subtree) return subtree;

        const cleanRefId = extractPaperId(refId);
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

  // 8️⃣ Save to Supabase
  await saveTree(paperData.id, tree);
  return tree;
}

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

function fallbackTree(paperId, metadata, refs) {
  return {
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
