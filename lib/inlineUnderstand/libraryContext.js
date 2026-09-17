import { createClient } from "@supabase/supabase-js";
import { retrieveRelevantPages, buildRetrievalQuery } from "@/lib/pageRetrieval";
import { resolveDisplayTitle } from "@/lib/pdfTitleUtils";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function normalizeUrl(url) {
  if (!url) return "";
  try {
    const u = new URL(url);
    u.hash = "";
    u.search = "";
    let host = u.hostname.replace(/^www\./, "");
    let path = u.pathname.replace(/\/$/, "");
    return `${host}${path}`.toLowerCase();
  } catch {
    return String(url).toLowerCase().trim();
  }
}

function extractArxivId(url) {
  const m = String(url || "").match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
  return m ? m[1].replace(/\.pdf$/i, "") : null;
}

function extractDoi(url) {
  const m = String(url || "").match(/doi\.org\/(10\.\d{4,}\/[^\s?#]+)/i);
  return m ? m[1].replace(/[).,;:]+$/, "") : null;
}

function titleOverlap(a, b) {
  const tok = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3);
  const A = new Set(tok(a));
  const B = new Set(tok(b));
  if (!A.size || !B.size) return 0;
  let m = 0;
  for (const t of A) if (B.has(t)) m++;
  return m / Math.max(A.size, B.size);
}

/**
 * Match the open-web page to a saved library paper (if any).
 * Prefer indexed arxiv/doi lookups over loading every citation tree.
 */
export async function matchSavedPaperFromPage(userId, pageUrl, pageTitle) {
  const arxivId = extractArxivId(pageUrl);
  const doi = extractDoi(pageUrl);

  if (arxivId) {
    const { data } = await supabaseAdmin
      .from("saved_papers")
      .select("id, name, citation_tree, external_id, root_paper_id")
      .eq("user_id", userId)
      .eq("external_id", arxivId)
      .limit(1)
      .maybeSingle();
    if (data) {
      return {
        savedPaperId: data.id,
        title: resolveDisplayTitle({
          name: data.name,
          citationTree: data.citation_tree,
          rootPaperId: data.root_paper_id,
        }),
        matchScore: 0.95,
      };
    }
  }

  if (doi) {
    const { data } = await supabaseAdmin
      .from("saved_papers")
      .select("id, name, citation_tree, external_id, root_paper_id")
      .eq("user_id", userId)
      .eq("external_id", doi)
      .limit(1)
      .maybeSingle();
    if (data) {
      return {
        savedPaperId: data.id,
        title: resolveDisplayTitle({
          name: data.name,
          citationTree: data.citation_tree,
          rootPaperId: data.root_paper_id,
        }),
        matchScore: 0.95,
      };
    }
  }

  const { data: papers, error } = await supabaseAdmin
    .from("saved_papers")
    .select("id, name, citation_tree, root_paper_id")
    .eq("user_id", userId)
    .limit(40);

  if (error || !papers?.length || !pageTitle) return null;

  const normPage = normalizeUrl(pageUrl);
  let best = null;
  let bestScore = 0;

  for (const p of papers) {
    let score = 0;
    const tree = p.citation_tree || {};
    const displayTitle = resolveDisplayTitle({
      name: p.name,
      citationTree: tree,
      rootPaperId: p.root_paper_id,
    });
    const overlap = titleOverlap(pageTitle, displayTitle);
    if (overlap > 0.55) score = Math.max(score, overlap);
    if (normPage && tree.pdfUrl && normalizeUrl(tree.pdfUrl) === normPage) score = 1;
    if (score > bestScore) {
      bestScore = score;
      best = { ...p, displayTitle };
    }
  }

  if (!best || bestScore < 0.5) return null;
  return {
    savedPaperId: best.id,
    title: best.displayTitle,
    matchScore: bestScore,
  };
}

/**
 * Optional library overlay. Field search is the primary corpus.
 * deep=false (extension): summaries only — skip slow paper_pages FTS.
 */
export async function fetchLibraryCompareContext(
  userId,
  selectedText,
  excludePaperId = null,
  { deep = false } = {}
) {
  const { data: papers } = await supabaseAdmin
    .from("saved_papers")
    .select("id, name, citation_tree, root_paper_id")
    .eq("user_id", userId)
    .limit(40);

  if (!papers?.length) return { passages: [], conflictPairs: [], librarySize: 0 };

  const otherIds = papers.map((p) => p.id).filter((id) => id !== excludePaperId);
  const paperTitleMap = new Map(
    papers.map((p) => [
      p.id,
      resolveDisplayTitle({
        name: p.name,
        citationTree: p.citation_tree,
        rootPaperId: p.root_paper_id,
      }),
    ])
  );

  let pages = [];
  const query = buildRetrievalQuery(selectedText);

  if (deep && otherIds.length) {
    try {
      pages = await retrieveRelevantPages(query, {
        savedPaperIds: otherIds,
        limit: 4,
      });
    } catch (err) {
      console.warn("[inline-understand] library page retrieval failed:", err.message);
    }
  }

  if (!pages.length && otherIds.length) {
    pages = await fallbackLibrarySnippets(otherIds, query);
  }

  const passages = pages.map((pg, i) => ({
    index: i + 1,
    savedPaperId: pg.saved_paper_id,
    paperTitle: paperTitleMap.get(pg.saved_paper_id) || "Saved paper",
    pageNumber: pg.page_number,
    sectionType: pg.section_type,
    excerpt: String(pg.content || "").slice(0, 400),
    sourceType: "library",
  }));

  let conflictPairs = [];
  if (deep && excludePaperId) {
    const loadRelationships = (columns) => supabaseAdmin
      .from("paper_relationships")
      .select(columns)
      .eq("user_id", userId)
      .eq("status", "complete")
      .eq("conflict", true)
      .is("project_id", null)
      .or(`paper_a_id.eq.${excludePaperId},paper_b_id.eq.${excludePaperId}`)
      .limit(8);
    let { data: rels, error: relationshipsError } = await loadRelationships(
      "paper_a_id, paper_b_id, conflict, conflict_type, evidence, evidence_a, evidence_b, intent"
    );
    if (
      relationshipsError &&
      /conflict_type|evidence_a|evidence_b|schema cache|42703|PGRST204/i.test(relationshipsError.message || "")
    ) {
      const legacyResult = await loadRelationships(
        "paper_a_id, paper_b_id, conflict, evidence, intent"
      );
      rels = legacyResult.data;
      relationshipsError = legacyResult.error;
    }
    if (relationshipsError) {
      console.warn("[inline-understand] conflict overlay lookup failed:", relationshipsError.message);
      rels = [];
    }

    conflictPairs = (rels || []).map((r) => {
      const otherId = r.paper_a_id === excludePaperId ? r.paper_b_id : r.paper_a_id;
      const currentEvidence = r.paper_a_id === excludePaperId ? r.evidence_a : r.evidence_b;
      const otherEvidence = r.paper_a_id === excludePaperId ? r.evidence_b : r.evidence_a;
      return {
        otherPaperId: otherId,
        otherTitle: paperTitleMap.get(otherId) || "Saved paper",
        evidence: String(r.evidence || "").slice(0, 400),
        currentEvidence: String(currentEvidence || "").slice(0, 400),
        otherEvidence: String(otherEvidence || "").slice(0, 400),
        conflictType: r.conflict_type || "direct_contradiction",
        intent: r.intent,
      };
    });
  }

  return { passages, conflictPairs, librarySize: papers.length };
}

/** Cheap overlay: score summaries in memory — no full_text scans */
async function fallbackLibrarySnippets(savedPaperIds, query) {
  const terms = String(query || "")
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 3)
    .slice(0, 6);
  if (!savedPaperIds.length) return [];

  const { data: summaries } = await supabaseAdmin
    .from("paper_summaries")
    .select("saved_paper_id, summary_text")
    .in("saved_paper_id", savedPaperIds)
    .limit(20);

  if (!summaries?.length) return [];

  const scored = summaries.map((row) => {
    const text = String(row.summary_text || "").toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (text.includes(t)) score += 1;
    }
    return { row, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const picked = (terms.length ? scored.filter((s) => s.score > 0) : scored).slice(0, 3);

  return picked.map(({ row }) => ({
    saved_paper_id: row.saved_paper_id,
    page_number: null,
    section_type: "summary",
    content: String(row.summary_text || "").slice(0, 400),
  }));
}

export function formatLibraryBlock(libraryContext, matchedPaper) {
  const lines = [
    "FIELD SEARCH IS REQUIRED. Search the broader scholarly web (arXiv, journals, reviews, related findings). Do NOT treat the user's saved library as the literature.",
  ];
  if (libraryContext.librarySize) {
    lines.push(`User has ${libraryContext.librarySize} saved papers — optional overlay only.`);
  }
  if (matchedPaper) {
    lines.push(`Current page may match library paper: "${matchedPaper.title}".`);
  }
  if (libraryContext.passages?.length) {
    lines.push("OPTIONAL LIBRARY OVERLAY (cite as [L1], [L2] only if actually relevant):");
    for (const p of libraryContext.passages) {
      lines.push(
        `[L${p.index}] "${p.paperTitle}" (${p.sectionType || "summary"}): ${p.excerpt}`
      );
    }
  } else {
    lines.push("No matching library passages. Rely entirely on field/web sources.");
  }
  if (libraryContext.conflictPairs?.length) {
    lines.push("Known library conflicts (optional):");
    for (const c of libraryContext.conflictPairs) {
      lines.push(
        `- vs "${c.otherTitle}" (${String(c.conflictType || "conflict").replaceAll("_", " ")}): ${c.evidence}`,
        c.currentEvidence ? `  Current paper evidence: ${c.currentEvidence}` : "",
        c.otherEvidence ? `  Other paper evidence: ${c.otherEvidence}` : ""
      );
    }
  }
  return lines.join("\n");
}
