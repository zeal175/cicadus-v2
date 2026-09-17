/**
 * Lightweight page retrieval (FTS only) — no PDF.js / canvas dependency.
 * Used by inline-understand and re-exported from pageIndexingService.
 */

import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function retrieveRelevantPages(
  query,
  {
    savedPaperIds = [],
    excludeSections = ["references"],
    limit = 15,
    sectionFilter = null,
  } = {}
) {
  if (!query || savedPaperIds.length === 0) {
    console.warn("⚠️ [PAGE RETRIEVAL] Missing query or savedPaperIds");
    return [];
  }

  console.log(
    `🔍 [PAGE RETRIEVAL] Searching for: "${query.substring(0, 80)}..." across ${savedPaperIds.length} papers`
  );

  const results = await runFullTextSearch(
    query,
    savedPaperIds,
    excludeSections,
    sectionFilter,
    limit
  );

  if (results.length < 5) {
    console.log(`🔄 [PAGE RETRIEVAL] Only ${results.length} results, attempting query expansion...`);
    const expandedQuery = expandQueryTerms(query);
    if (expandedQuery !== query) {
      const expandedResults = await runFullTextSearch(
        expandedQuery,
        savedPaperIds,
        excludeSections,
        sectionFilter,
        limit
      );
      const seenIds = new Set(results.map((r) => r.id));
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

async function runFullTextSearch(query, savedPaperIds, excludeSections, sectionFilter, limit) {
  const { data, error } = await supabaseAdmin.rpc("search_paper_pages", {
    query_text: query,
    paper_ids: savedPaperIds,
    exclude_sections: excludeSections,
    section_filter: sectionFilter,
    result_limit: limit,
  });

  if (error) {
    console.warn(`⚠️ [PAGE RETRIEVAL] RPC search_paper_pages failed (${error.message}), using fallback`);
    return fallbackTextSearch(query, savedPaperIds, excludeSections, sectionFilter, limit);
  }

  return data || [];
}

async function fallbackTextSearch(query, savedPaperIds, excludeSections, sectionFilter, limit) {
  const queryTerms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 2)
    .slice(0, 5);

  if (queryTerms.length === 0) return [];

  let queryBuilder = supabaseAdmin
    .from("paper_pages")
    .select("*, saved_papers!inner(id, name)")
    .in("saved_paper_id", savedPaperIds)
    .not("section_type", "in", `(${excludeSections.join(",")})`)
    .limit(limit * 3);

  if (sectionFilter) {
    queryBuilder = queryBuilder.eq("section_type", sectionFilter);
  }

  queryBuilder = queryBuilder.ilike("content", `%${queryTerms[0]}%`);

  const { data, error } = await queryBuilder;

  if (error) {
    console.error("❌ [PAGE RETRIEVAL] Fallback search error:", error.message);
    return [];
  }

  if (!data?.length) return [];

  const scored = data.map((page) => {
    const content = page.content.toLowerCase();
    let score = 0;
    for (const term of queryTerms) {
      score += (content.match(new RegExp(term, "gi")) || []).length;
    }
    return { ...page, paper_title: page.saved_papers?.name, rank: score };
  });

  scored.sort((a, b) => b.rank - a.rank);
  return scored.slice(0, limit);
}

function expandQueryTerms(query) {
  const synonyms = {
    method: "methodology approach technique",
    result: "finding outcome performance",
    model: "architecture framework system",
    dataset: "data corpus benchmark",
    evaluate: "assess measure benchmark",
    improve: "enhance optimize increase",
    propose: "present introduce suggest",
    compare: "contrast evaluate benchmark",
    neural: "deep learning network",
    transformer: "attention mechanism self-attention",
    classification: "categorization prediction labeling",
    detection: "identification recognition localization",
    generation: "synthesis creation production",
    consciousness: "awareness global workspace",
    workspace: "global broadcast access",
  };

  const words = query.toLowerCase().split(/\s+/);
  const expanded = [...words];

  for (const word of words) {
    if (synonyms[word]) {
      expanded.push(...synonyms[word].split(" "));
    }
  }

  return [...new Set(expanded)].join(" ");
}

/** Build a short FTS-friendly query from a long selected passage */
export function buildRetrievalQuery(selectedText) {
  const stop = new Set([
    "the", "and", "for", "that", "this", "with", "from", "have", "been", "were",
    "was", "are", "its", "their", "they", "which", "when", "where", "what",
    "than", "then", "into", "about", "also", "can", "may", "not", "but",
  ]);
  const terms = String(selectedText || "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stop.has(w));

  const unique = [...new Set(terms)].slice(0, 10);
  if (unique.length >= 3) return unique.join(" ");
  return String(selectedText || "").slice(0, 200);
}

export async function isPaperIndexed(savedPaperId) {
  const { count } = await supabaseAdmin
    .from("paper_pages")
    .select("id", { count: "exact", head: true })
    .eq("saved_paper_id", savedPaperId);

  return (count || 0) > 0;
}
