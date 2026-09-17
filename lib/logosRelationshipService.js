import { GoogleGenerativeAI } from "@google/generative-ai";
import { createClient } from "@supabase/supabase-js";
import { isPaperPreparing } from "@/lib/logosIngestionStatus";
import crypto from "crypto";
import { isMissingDbRelation } from "@/lib/paper_search/paperMetadataCache.js";
import { resolveDisplayTitle } from "@/lib/pdfTitleUtils.js";
import {
  classifyPaperClaims,
  extractPaperClaims,
  generateParsedJson,
  getCachedConflictsForPapers,
  relationshipFromCachedRow,
  savePaperRelationship,
  shouldPreservePriorConflict,
} from "@/lib/paperConflictWorkflow.js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabaseAdmin = supabaseUrl && supabaseServiceKey
  ? createClient(supabaseUrl, supabaseServiceKey)
  : null;

const INTENT_TO_GRAPH_TYPE = {
  BACKGROUND: "background",
  METHODOLOGY: "methodology",
  CRITIQUE: "critique",
  APPLICATION: "application",
  NONE: "unknown",
};

function assertConfigured() {
  if (!supabaseAdmin) throw new Error("Supabase admin client is not configured");
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY environment variable not set");
}

function orderedPair(a, b) {
  return String(a) < String(b) ? [a, b] : [b, a];
}

function normalizeRelationship(raw = {}) {
  const intent = ["BACKGROUND", "METHODOLOGY", "CRITIQUE", "APPLICATION", "NONE"].includes(raw.intent)
    ? raw.intent
    : "NONE";
  return {
    related: Boolean(raw.related),
    intent,
    conflict: Boolean(raw.conflict),
    evidence: typeof raw.evidence === "string" ? raw.evidence.slice(0, 4000) : "",
  };
}

function paperDisplayTitle(paper) {
  return resolveDisplayTitle({
    name: paper.name,
    citationTree: paper.citation_tree || paper.citationTree,
    rootPaperId: paper.root_paper_id || paper.rootPaperId,
  });
}

function normalizeDoi(doi) {
  if (!doi) return null;
  const match = String(doi).match(/10\.\d{4,}\/[^\s"'<>]+/i);
  return match ? match[0].replace(/[).,;:]+$/, "").toLowerCase() : null;
}

function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleTokens(title) {
  const stop = new Set(["a", "an", "and", "for", "in", "of", "on", "the", "to", "with"]);
  return normalizeTitle(title)
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && !stop.has(token));
}

function titleTokenOverlap(a, b) {
  const aTokens = new Set(titleTokens(a));
  const bTokens = new Set(titleTokens(b));
  if (aTokens.size === 0 || bTokens.size === 0) return 0;
  let matches = 0;
  for (const token of aTokens) {
    if (bTokens.has(token)) matches += 1;
  }
  return matches / Math.max(aTokens.size, bTokens.size);
}

function firstYear(value) {
  const match = String(value || "").match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : null;
}

function authorLastNames(authors) {
  return toAuthorList(authors)
    .map((author) => String(author).trim().split(/\s+/).pop()?.toLowerCase())
    .filter(Boolean);
}

function citationKey(citation) {
  const doi = normalizeDoi(citation.doi || citation.url || citation.id);
  if (doi) return `doi:${doi}`;
  const normalizedTitle = normalizeTitle(citation.title || citation.raw_text || citation.rawText);
  if (!normalizedTitle) return null;
  const year = firstYear(citation.year || citation.raw_text || citation.rawText);
  const tokens = titleTokens(normalizedTitle);
  const fingerprint = year && tokens.length >= 4
    ? `${year}:${[...new Set(tokens)].sort().join(" ")}`
    : normalizedTitle;
  return `title:${crypto.createHash("sha1").update(fingerprint).digest("hex")}`;
}

function isMissingOptionalSavedPaperColumn(error) {
  if (!error) return false;
  const msg = String(error.message || "");
  return /column|schema cache|42703|PGRST204|ingestion_status|ingestion_error|job_id/i.test(msg);
}

function safePaperYear(citationTree) {
  const year = citationTree?.year;
  if (!year) return null;
  const match = String(year).match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : year;
}

function referenceMatchesPaper(reference, paper) {
  const refTitle = normalizeTitle(reference.title || reference.rawText || reference.raw_text);
  const paperTitle = normalizeTitle(paper.title);
  if (refTitle && paperTitle && (refTitle === paperTitle || refTitle.includes(paperTitle) || paperTitle.includes(refTitle))) {
    return true;
  }

  const paperDoi = normalizeDoi(paper.citationTree?.doi || paper.rootPaperId);
  const refDoi = normalizeDoi(reference.doi || reference.url || reference.id || reference.rawText);
  if (paperDoi && refDoi && paperDoi === refDoi) return true;

  const rootId = paper.rootPaperId || paper.citationTree?.arxivId || paper.citationTree?.doi;
  const haystack = [
    reference.id,
    reference.doi,
    reference.url,
    reference.rawText,
    reference.title,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (rootId && haystack.includes(String(rootId).toLowerCase().replace(/^arxiv:/, ""))) {
    return true;
  }

  const overlap = titleTokenOverlap(refTitle, paperTitle);
  if (overlap < 0.82) return false;

  const refYear = firstYear(reference.year || reference.rawText || reference.raw_text);
  const paperYear = firstYear(paper.citationTree?.year);
  if (refYear && paperYear && refYear === paperYear) return true;

  const refAuthors = new Set(authorLastNames(reference.authors));
  const paperAuthors = authorLastNames(paper.citationTree?.authors);
  return paperAuthors.some((author) => refAuthors.has(author));
}

function toAuthorList(authors) {
  if (Array.isArray(authors)) {
    return authors
      .map((author) => {
        if (typeof author === "string") return author;
        return author?.name || [author?.given, author?.family].filter(Boolean).join(" ").trim();
      })
      .filter(Boolean);
  }
  if (typeof authors === "string") {
    return authors.split(",").map((a) => a.trim()).filter(Boolean);
  }
  return [];
}

function citationFromTreeChild(child) {
  if (!child || typeof child !== "object") return null;
  const title = child.title || child.metadata?.title;
  if (!title) return null;
  return {
    id: child.id || child.doi || child.url || title,
    title,
    doi: normalizeDoi(child.doi || child.url || child.id),
    url: child.url || child.link || null,
    authors: toAuthorList(child.authors || child.author),
    year: child.year || null,
    venue: child.venue || child.source || null,
    abstract: child.abstract || "",
  };
}

async function loadStoredPaperReferences(savedPaperId, limit = 200) {
  const { data, error } = await supabaseAdmin
    .from("paper_references")
    .select("id, raw_text, title, authors, year, doi, url, venue")
    .eq("saved_paper_id", savedPaperId)
    .limit(limit);

  if (error) {
    console.warn(`Could not load paper_references for ${savedPaperId}:`, error.message);
    return [];
  }

  return (data || [])
    .map((ref) => ({
      id: ref.id,
      title: ref.title || ref.raw_text,
      rawText: ref.raw_text,
      doi: normalizeDoi(ref.doi || ref.url),
      url: ref.url || null,
      authors: toAuthorList(ref.authors),
      year: ref.year || null,
      venue: ref.venue || null,
      abstract: "",
    }))
    .filter((ref) => ref.title);
}

async function getPaperReferences(savedPaperId, citationTree, { preferStored = false, limit = 200 } = {}) {
  const state = await getPaperReferenceState(savedPaperId, citationTree, { preferStored, limit });
  return state.references;
}

async function getPaperReferenceState(savedPaperId, citationTree, { preferStored = false, limit = 200 } = {}) {
  const fromTree = Array.isArray(citationTree?.children)
    ? citationTree.children.map(citationFromTreeChild).filter(Boolean)
    : [];

  /**
   * Same priority as "Visualize paper" / PDF citation jobs: `result_json.citationTree.children`
   * is authoritative for cited works. Indexed `paper_references` are a fallback when the tree
   * is not populated yet (e.g. job still running) or legacy rows without children.
   */
  if (fromTree.length > 0) {
    return {
      references: fromTree.slice(0, limit),
      source: "citation_tree",
      status: "ready",
    };
  }

  if (preferStored) {
    const stored = await loadStoredPaperReferences(savedPaperId, limit);
    if (stored.length > 0) {
      return {
        references: stored,
        source: "paper_references",
        status: "ready",
      };
    }
  }

  const fallback = await loadStoredPaperReferences(savedPaperId, limit);
  return {
    references: fallback,
    source: fallback.length > 0 ? "paper_references" : "none",
    status: fallback.length > 0 ? "ready" : "missing",
  };
}

export async function getProjectPaperSelection({ userId, projectId, selectedPaperIds = [] }) {
  if (!supabaseAdmin) throw new Error("Supabase admin client is not configured");

  let query = supabaseAdmin
    .from("project_papers")
    .select(`
      saved_paper_id,
      saved_papers (
        id,
        name,
        description,
        citation_tree
      )
    `)
    .eq("project_id", projectId)
    .eq("user_id", userId);

  const selected = (selectedPaperIds || []).filter(Boolean);
  if (selected.length > 0) query = query.in("saved_paper_id", selected);

  const { data, error } = await query;
  if (error) throw error;

  return (data || [])
    .map((row) => row.saved_papers)
    .filter(Boolean)
    .map((paper) => ({
      id: paper.id,
      title: paperDisplayTitle(paper),
      description: paper.description || paper.citation_tree?.abstract || "",
      citationTree: paper.citation_tree || null,
    }));
}

export async function getLibraryPaperSelection({ userId, selectedPaperIds = [] }) {
  if (!supabaseAdmin) throw new Error("Supabase admin client is not configured");

  const buildQuery = (selectColumns) => {
    let q = supabaseAdmin
      .from("saved_papers")
      .select(selectColumns)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(500);

    const selected = (selectedPaperIds || []).filter(Boolean);
    if (selected.length > 0) q = q.in("id", selected);
    return q;
  };

  let query = buildQuery("id, name, description, citation_tree, root_paper_id, ingestion_status, ingestion_error, job_id");
  let { data, error } = await query;

  if (error && isMissingOptionalSavedPaperColumn(error)) {
    query = buildQuery("id, name, description, citation_tree, root_paper_id");
    const retry = await query;
    data = retry.data;
    error = retry.error;
  }

  if (error) throw error;

  return (data || []).map((paper) => ({
    id: paper.id,
    name: paper.name || null,
    title: paperDisplayTitle(paper),
    description: paper.description || paper.citation_tree?.abstract || "",
    citationTree: paper.citation_tree || null,
    rootPaperId: paper.root_paper_id || paper.citation_tree?.arxivId || paper.citation_tree?.doi || null,
    ingestionStatus: paper.ingestion_status || null,
    ingestionError: paper.ingestion_error || null,
    /** Job UUID lives in `citation_tree.citationJobUuid` after Logos sync; `job_id` column is optional. */
    jobId: paper.job_id || paper.citation_tree?.citationJobUuid || null,
  }));
}

async function getPaperSnippet(savedPaperId) {
  const { data: pages } = await supabaseAdmin
    .from("paper_pages")
    .select("content, section_type, page_number")
    .eq("saved_paper_id", savedPaperId)
    .neq("section_type", "references")
    .order("page_number", { ascending: true })
    .limit(12);

  const pageText = (pages || [])
    .map((page) => page.content)
    .filter(Boolean)
    .join("\n\n");

  if (pageText.length > 300) return pageText.slice(0, 12000);

  const { data: content } = await supabaseAdmin
    .from("paper_content")
    .select("full_text")
    .eq("saved_paper_id", savedPaperId)
    .maybeSingle();

  return (content?.full_text || "").slice(0, 12000);
}

async function comparePapersWithGemini(paperA, paperB, userId, { scanId, pairLabel } = {}) {
  const logPrefix = `[logos-conflicts] [${scanId || "unspecified"}] ${pairLabel || "pair"}`;
  console.log(`${logPrefix} extracting claims`);
  const [claimsA, claimsB] = await Promise.all([
    extractPaperClaims({ savedPaperId: paperA.id, userId }),
    extractPaperClaims({ savedPaperId: paperB.id, userId }),
  ]);
  console.log(`${logPrefix} claims ready`, { paperA: claimsA.length, paperB: claimsB.length });
  if (claimsA.length && claimsB.length) {
    try {
      const relationship = await classifyPaperClaims({ paperA, paperB, claimsA, claimsB });
      console.log(`${logPrefix} structured classification complete`, {
        conflict: relationship.conflict,
        conflictType: relationship.conflict_type || "none",
        confidence: relationship.confidence ?? null,
      });
      return relationship;
    } catch (error) {
      console.warn(
        `${logPrefix} structured comparison failed; using text fallback:`,
        error?.message || error
      );
    }
  }

  // Older or partially indexed papers can still use the previous text comparison fallback.
  console.log(`${logPrefix} running text fallback`);
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

  const [textA, textB] = await Promise.all([
    getPaperSnippet(paperA.id),
    getPaperSnippet(paperB.id),
  ]);

  const prompt = `Compare these two academic papers.

Paper A: ${paperA.title}
${textA}

Paper B: ${paperB.title}
${textB}

Does Paper A cite Paper B or vice versa?
Do they make contradictory claims?

Return JSON only:
{
  "related": true/false,
  "intent": "BACKGROUND/METHODOLOGY/CRITIQUE/APPLICATION/NONE",
  "conflict": true/false,
  "evidence": "specific quote showing the relationship"
}`;

  try {
    const relationship = await generateParsedJson({
      model,
      prompt,
      maxOutputTokens: 1600,
      responseLabel: "text relationship comparison",
    });
    const normalized = normalizeRelationship(relationship);
    console.log(`${logPrefix} text classification complete`, {
      related: normalized.related,
      conflict: normalized.conflict,
      intent: normalized.intent,
    });
    return normalized;
  } catch (e) {
    console.warn(
      `${logPrefix} text comparison remained invalid after repair; storing a neutral result:`,
      e?.message
    );
    return normalizeRelationship({ related: false, intent: "NONE", conflict: false, evidence: "" });
  }
}

async function getCachedRelationship({ userId, projectId, paperAId, paperBId }) {
  const [a, b] = orderedPair(paperAId, paperBId);
  const scopes = projectId ? [projectId, null] : [null];
  for (const scope of scopes) {
    let query = supabaseAdmin
      .from("paper_relationships")
      .select("*")
      .eq("user_id", userId)
      .eq("paper_a_id", a)
      .eq("paper_b_id", b)
      .eq("status", "complete");
    query = scope ? query.eq("project_id", scope) : query.is("project_id", null);

    const { data, error } = await query
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      if (isMissingDbRelation(error)) return null;
      console.warn("Could not read cached paper relationship:", error.message);
      continue;
    }
    if (data) return data;
  }
  return null;
}

function isUsefulCachedRelationship(rel) {
  return Boolean(
    rel?.related ||
    rel?.conflict ||
    (typeof rel?.evidence === "string" && rel.evidence.trim().length >= 20)
  );
}

async function getCachedConflictOverlayLinks({ userId, projectId, paperIds }) {
  if (!paperIds || paperIds.length < 2) return [];
  const data = await getCachedConflictsForPapers({ userId, projectId, paperIds });

  return data.map((rel) => ({
    source: `paper:${rel.paper_a_id}`,
    target: `paper:${rel.paper_b_id}`,
    type: "conflict",
    relationship: { type: "conflict", confidence: 0.9 },
    conflict: true,
    evidence: rel.evidence || "",
    evidenceA: rel.evidence_a || "",
    evidenceB: rel.evidence_b || "",
    conflictType: rel.conflict_type || "direct_contradiction",
    overlay: true,
  }));
}

async function saveRelationship({ userId, projectId, paperAId, paperBId, relationship, status = "complete", error = null }) {
  return savePaperRelationship({
    userId,
    projectId,
    paperAId,
    paperBId,
    relationship,
    status,
    error,
  });
}

export async function computePaperRelationships({
  userId,
  projectId = null,
  selectedPaperIds = [],
  force = false,
  maxPairs = 45,
  scanId = `scan-${Date.now().toString(36)}`,
}) {
  assertConfigured();
  const startedAt = Date.now();
  const papers = projectId
    ? await getProjectPaperSelection({ userId, projectId, selectedPaperIds })
    : await getLibraryPaperSelection({ userId, selectedPaperIds });
  const relationships = [];
  const pairs = [];

  for (let i = 0; i < papers.length; i++) {
    for (let j = i + 1; j < papers.length; j++) {
      pairs.push([papers[i], papers[j]]);
    }
  }

  const pairsToAnalyze = pairs.slice(0, maxPairs);
  let cacheHits = 0;
  let completedPairs = 0;
  let failedPairs = 0;
  let conflictCount = 0;
  console.log(`[logos-conflicts] [${scanId}] comparison plan ready`, {
    papers: papers.length,
    totalPairs: pairs.length,
    scheduledPairs: pairsToAnalyze.length,
    force,
  });

  for (let pairIndex = 0; pairIndex < pairsToAnalyze.length; pairIndex += 1) {
    const [paperA, paperB] = pairsToAnalyze[pairIndex];
    const pairLabel = `pair ${pairIndex + 1}/${pairsToAnalyze.length}`;
    const pairSummary = {
      paperA: `${paperA.id.slice(0, 8)} · ${paperA.title.slice(0, 60)}`,
      paperB: `${paperB.id.slice(0, 8)} · ${paperB.title.slice(0, 60)}`,
    };
    const prior = await getCachedRelationship({
      userId,
      projectId,
      paperAId: paperA.id,
      paperBId: paperB.id,
    });
    if (!force) {
      if (prior && isUsefulCachedRelationship(prior)) {
        cacheHits += 1;
        if (prior.conflict) conflictCount += 1;
        relationships.push(prior);
        console.log(`[logos-conflicts] [${scanId}] ${pairLabel} cache hit`, {
          ...pairSummary,
          conflict: Boolean(prior.conflict),
          conflictType: prior.conflict_type || "none",
        });
        continue;
      }
    }

    try {
      const pairStartedAt = Date.now();
      console.log(`[logos-conflicts] [${scanId}] ${pairLabel} analysis started`, pairSummary);
      await saveRelationship({
        userId,
        projectId,
        paperAId: paperA.id,
        paperBId: paperB.id,
        relationship: { related: false, intent: "NONE", conflict: false, evidence: "" },
        status: "processing",
      });
      const relationship = await comparePapersWithGemini(
        paperA,
        paperB,
        userId,
        { scanId, pairLabel }
      );
      const keepPrior = shouldPreservePriorConflict(prior, relationship);
      const toSave = keepPrior ? relationshipFromCachedRow(prior) : relationship;
      const saved = await saveRelationship({
        userId,
        projectId,
        paperAId: paperA.id,
        paperBId: paperB.id,
        relationship: toSave,
      });
      relationships.push(saved);
      completedPairs += 1;
      if (toSave.conflict) conflictCount += 1;
      console.log(`[logos-conflicts] [${scanId}] ${pairLabel} saved`, {
        conflict: Boolean(toSave.conflict),
        conflictType: toSave.conflict_type || "none",
        preservedPrior: keepPrior,
        durationMs: Date.now() - pairStartedAt,
      });
    } catch (e) {
      failedPairs += 1;
      console.error(`[logos-conflicts] [${scanId}] ${pairLabel} failed:`, e?.message || e);
      const restore = shouldPreservePriorConflict(prior, { conflict: false, conflict_type: "none", confidence: 0 })
        ? relationshipFromCachedRow(prior)
        : null;
      await saveRelationship({
        userId,
        projectId,
        paperAId: paperA.id,
        paperBId: paperB.id,
        relationship: restore || { related: false, intent: "NONE", conflict: false, evidence: "" },
        status: restore ? "complete" : "failed",
        error: restore ? null : e?.message || "Relationship computation failed",
      }).catch(() => {});
    }
  }

  console.log(`[logos-conflicts] [${scanId}] comparison run complete`, {
    papers: papers.length,
    totalPairs: pairs.length,
    scheduledPairs: pairsToAnalyze.length,
    cacheHits,
    completedPairs,
    failedPairs,
    conflicts: conflictCount,
    durationMs: Date.now() - startedAt,
  });

  return {
    papers,
    relationships,
    metadata: {
      totalPairs: pairs.length,
      analyzedPairs: pairsToAnalyze.length,
      cacheHits,
      completedPairs,
      failedPairs,
      conflictCount,
      durationMs: Date.now() - startedAt,
      maxPairs,
      truncated: pairs.length > pairsToAnalyze.length,
    },
  };
}

export function buildRelationshipGraph(papers, relationships) {
  const nodes = papers.map((paper) => ({
    id: paper.id,
    title: paper.title,
    authors: paper.citationTree?.authors || "",
    year: paper.citationTree?.year || null,
    abstract: paper.description || paper.citationTree?.abstract || "",
    relationship: { type: "library" },
  }));

  const links = (relationships || [])
    .filter((rel) => rel.related || rel.conflict)
    .map((rel) => ({
      source: rel.paper_a_id,
      target: rel.paper_b_id,
      type: rel.conflict ? "conflict" : INTENT_TO_GRAPH_TYPE[rel.intent] || "unknown",
      relationship: {
        type: rel.conflict ? "conflict" : INTENT_TO_GRAPH_TYPE[rel.intent] || "unknown",
        confidence: rel.conflict ? 0.9 : 0.7,
      },
      conflict: rel.conflict,
      evidence: rel.evidence,
    }));

  return {
    id: `logos_${Date.now()}`,
    title: "Logos Paper Network",
    type: "citation_tree",
    nodes,
    links,
    children: nodes,
    metadata: {
      totalPapers: nodes.length,
      totalRelationships: links.length,
    },
  };
}

async function getCachedRelationshipLinks({ userId, projectId = null, paperIds }) {
  if (!paperIds || paperIds.length < 2) return [];

  const loadRelationships = (columns) => {
    let query = supabaseAdmin
      .from("paper_relationships")
      .select(columns)
      .eq("user_id", userId)
      .eq("status", "complete")
      .in("paper_a_id", paperIds)
      .in("paper_b_id", paperIds);
    return projectId ? query.eq("project_id", projectId) : query.is("project_id", null);
  };

  let { data, error } = await loadRelationships(
    "id, paper_a_id, paper_b_id, intent, conflict, conflict_type, evidence, evidence_a, evidence_b, confidence, comparison_basis, analyzed_at, status, related"
  );
  if (
    error &&
    /conflict_type|evidence_a|evidence_b|confidence|comparison_basis|analyzed_at|schema cache|42703|PGRST204/i.test(error.message || "")
  ) {
    const legacy = await loadRelationships(
      "id, paper_a_id, paper_b_id, intent, conflict, evidence, status, related"
    );
    data = legacy.data;
    error = legacy.error;
  }
  if (error) {
    if (isMissingDbRelation(error)) return [];
    console.warn("Could not load cached Logos relationships:", error.message);
    return [];
  }

  return (data || [])
    .filter((rel) => rel.related || rel.conflict)
    .map((rel) => {
      const type = rel.conflict ? "conflict" : INTENT_TO_GRAPH_TYPE[rel.intent] || "unknown";
      return {
        source: `paper:${rel.paper_a_id}`,
        target: `paper:${rel.paper_b_id}`,
        type,
        relationship: { type, confidence: rel.conflict ? 0.9 : 0.7 },
        conflict: rel.conflict,
        conflictId: rel.id || `${rel.paper_a_id}:${rel.paper_b_id}`,
        paperAId: rel.paper_a_id,
        paperBId: rel.paper_b_id,
        conflictType: rel.conflict_type || (rel.conflict ? "direct_contradiction" : "none"),
        evidence: rel.evidence || "",
        evidenceA: rel.evidence_a || "",
        evidenceB: rel.evidence_b || "",
        confidence: rel.confidence ?? (rel.conflict ? 0.9 : 0.7),
        comparisonBasis: rel.comparison_basis || {},
        analyzedAt: rel.analyzed_at || null,
        overlay: rel.conflict,
      };
    });
}

export async function buildLibraryGraph({ userId, selectedPaperIds = [], includeCachedRelationships = true }) {
  if (!supabaseAdmin) throw new Error("Supabase admin client is not configured");
  const papers = await getLibraryPaperSelection({ userId, selectedPaperIds });

  const nodes = [];
  const links = [];
  const citationNodesByKey = new Map();
  const referencesByPaperId = new Map();
  const paperCitationCounts = new Map();
  const paperReferenceStatus = new Map();
  const linkKeys = new Set();

  for (const paper of papers) {
    const referenceState = await getPaperReferenceState(paper.id, paper.citationTree, {
      preferStored: true,
      limit: 300,
    });
    const references = referenceState.references;
    const graphStatus =
      references.length > 0
        ? "ready"
        : isPaperPreparing(paper)
          ? "indexing"
          : paper.ingestionStatus === "failed"
            ? "failed"
            : "missing_references";

    nodes.push({
      id: `paper:${paper.id}`,
      savedPaperId: paper.id,
      nodeType: "paper",
      title: paper.title,
      authors: toAuthorList(paper.citationTree?.authors),
      year: safePaperYear(paper.citationTree),
      abstract: paper.description || paper.citationTree?.abstract || "",
      relationship: { type: "library" },
      citations: 0,
      jobId: paper.jobId || null,
      citationJobUuid: paper.jobId || paper.citationTree?.citationJobUuid || null,
      referenceSource: referenceState.source,
      referenceCount: references.length,
      graphStatus,
      ingestionStatus: paper.ingestionStatus || null,
      ingestionError: paper.ingestionError || null,
    });

    referencesByPaperId.set(paper.id, references);
    paperCitationCounts.set(paper.id, references.length);
    paperReferenceStatus.set(paper.id, {
      source: referenceState.source,
      count: references.length,
      status: graphStatus,
      ingestionStatus: paper.ingestionStatus || null,
      ingestionError: paper.ingestionError || null,
    });

    for (const reference of references) {
      const key = citationKey(reference);
      if (!key) continue;
      if (!citationNodesByKey.has(key)) {
        citationNodesByKey.set(key, {
          id: `citation:${key}`,
          nodeType: "citation",
          citationKey: key,
          title: reference.title || "Untitled Citation",
          authors: toAuthorList(reference.authors),
          year: reference.year || null,
          doi: normalizeDoi(reference.doi),
          url: reference.url || (normalizeDoi(reference.doi) ? `https://doi.org/${normalizeDoi(reference.doi)}` : "#"),
          venue: reference.venue || null,
          abstract: reference.abstract || reference.rawText || "",
          relationship: { type: "citation_bridge" },
          citedByPaperIds: [],
          citations: 0,
        });
      }

      const citationNode = citationNodesByKey.get(key);
      if (!citationNode.citedByPaperIds.includes(paper.id)) {
        citationNode.citedByPaperIds.push(paper.id);
        citationNode.citations = citationNode.citedByPaperIds.length;
      }
    }
  }

  for (const citationNode of citationNodesByKey.values()) {
    /** PKM-style graph: every cited work is a node (Obsidian-like), not only multi-library bridges. */
    nodes.push(citationNode);
    for (const paperId of citationNode.citedByPaperIds) {
      const linkKey = `citation_bridge:${paperId}:${citationNode.id}`;
      if (linkKeys.has(linkKey)) continue;
      linkKeys.add(linkKey);
      links.push({
        source: `paper:${paperId}`,
        target: citationNode.id,
        type: "citation_bridge",
        relationship: { type: "citation_bridge", confidence: 1 },
        sharedBridge: citationNode.citedByPaperIds.length > 1,
      });
    }
  }

  for (const sourcePaper of papers) {
    const references = referencesByPaperId.get(sourcePaper.id) || [];
    for (const targetPaper of papers) {
      if (sourcePaper.id === targetPaper.id) continue;
      if (!references.some((reference) => referenceMatchesPaper(reference, targetPaper))) continue;

      const linkKey = `cites_paper:${sourcePaper.id}:${targetPaper.id}`;
      if (linkKeys.has(linkKey)) continue;
      linkKeys.add(linkKey);
      links.push({
        source: `paper:${sourcePaper.id}`,
        target: `paper:${targetPaper.id}`,
        type: "cites_paper",
        relationship: { type: "cites_paper", confidence: 0.95 },
        evidence: `${sourcePaper.title} appears to cite ${targetPaper.title}`,
      });
    }
  }

  if (includeCachedRelationships) {
    const selectedIds = papers.map((paper) => paper.id);
    for (const relLink of await getCachedRelationshipLinks({ userId, projectId: null, paperIds: selectedIds })) {
      const linkKey = `${relLink.type}:${relLink.source}:${relLink.target}`;
      if (linkKeys.has(linkKey)) continue;
      linkKeys.add(linkKey);
      links.push(relLink);
    }
  }

  const sharedCitationCount = [...citationNodesByKey.values()].filter(
    (node) => node.citedByPaperIds.length > 1
  ).length;

  return {
    id: "logos_library",
    title: "",
    type: "logos_library",
    nodeType: "canvas_root",
    nodes,
    links,
    children: [],
    selectedPaperIds: papers.map((paper) => paper.id),
    metadata: {
      totalPapers: papers.length,
      totalCitationNodes: nodes.filter((node) => node.nodeType === "citation").length,
      sharedCitations: sharedCitationCount,
      totalLinks: links.length,
      conflictCount: links.filter((link) => link.conflict).length,
      paperCitationCounts: Object.fromEntries(paperCitationCounts),
      paperReferenceStatus: Object.fromEntries(paperReferenceStatus),
      incompletePaperIds: [...paperReferenceStatus.entries()]
        .filter(([, status]) => status.status !== "ready")
        .map(([paperId]) => paperId),
      graphModel: "logos_network",
    },
  };
}

export async function buildSharedCitationCanvas({ userId, projectId, selectedPaperIds = [] }) {
  if (!supabaseAdmin) throw new Error("Supabase admin client is not configured");
  const papers = await getProjectPaperSelection({ userId, projectId, selectedPaperIds });

  const nodes = [];
  const links = [];
  const citationNodesByKey = new Map();
  const paperCitationCounts = new Map();

  for (const paper of papers) {
    nodes.push({
      id: `paper:${paper.id}`,
      savedPaperId: paper.id,
      nodeType: "paper",
      title: paper.title,
      authors: toAuthorList(paper.citationTree?.authors),
      year: paper.citationTree?.year || null,
      abstract: paper.description || paper.citationTree?.abstract || "",
      relationship: { type: "library" },
      citations: 0,
    });

    const references = await getPaperReferences(paper.id, paper.citationTree);
    paperCitationCounts.set(paper.id, references.length);

    for (const reference of references) {
      const key = citationKey(reference);
      if (!key) continue;
      const citationId = `citation:${key}`;

      if (!citationNodesByKey.has(key)) {
        const citationNode = {
          id: citationId,
          nodeType: "citation",
          citationKey: key,
          title: reference.title || "Untitled Citation",
          authors: toAuthorList(reference.authors),
          year: reference.year || null,
          doi: normalizeDoi(reference.doi),
          url: reference.url || (normalizeDoi(reference.doi) ? `https://doi.org/${normalizeDoi(reference.doi)}` : "#"),
          venue: reference.venue || null,
          abstract: reference.abstract || reference.rawText || "",
          relationship: { type: "citation_bridge" },
          citedByPaperIds: [],
          citations: 0,
        };
        citationNodesByKey.set(key, citationNode);
        nodes.push(citationNode);
      }

      const citationNode = citationNodesByKey.get(key);
      if (!citationNode.citedByPaperIds.includes(paper.id)) {
        citationNode.citedByPaperIds.push(paper.id);
        citationNode.citations = citationNode.citedByPaperIds.length;
      }

      links.push({
        source: `paper:${paper.id}`,
        target: citationId,
        type: "citation_bridge",
        relationship: { type: "citation_bridge", confidence: 1 },
        sharedBridge: citationNode.citedByPaperIds.length > 1,
      });
    }
  }

  const selectedIds = papers.map((paper) => paper.id);
  const conflictOverlayLinks = await getCachedConflictOverlayLinks({
    userId,
    projectId,
    paperIds: selectedIds,
  });
  links.push(...conflictOverlayLinks);

  const sharedCitationCount = [...citationNodesByKey.values()].filter(
    (node) => node.citedByPaperIds.length > 1
  ).length;

  return {
    id: `logos_canvas_${projectId}_${Date.now()}`,
    title: "Logos Shared Citation Canvas",
    type: "logos_canvas",
    nodeType: "canvas_root",
    nodes,
    links,
    children: nodes.filter((node) => node.nodeType !== "paper"),
    selectedPaperIds: papers.map((paper) => paper.id),
    metadata: {
      totalPapers: papers.length,
      totalCitations: citationNodesByKey.size,
      sharedCitations: sharedCitationCount,
      conflictOverlays: conflictOverlayLinks.length,
      paperCitationCounts: Object.fromEntries(paperCitationCounts),
      graphModel: "paper_citation_bipartite",
    },
  };
}

export async function buildConflictAnswer({ userId, projectId, selectedPaperIds = [] }) {
  const { papers, relationships } = await computePaperRelationships({
    userId,
    projectId,
    selectedPaperIds,
  });

  const titleById = new Map(papers.map((paper) => [paper.id, paper.title]));
  const conflicts = relationships.filter((rel) => rel.conflict);

  if (conflicts.length === 0) {
    return {
      answer: "I did not find direct contradictions among the selected papers. The cached comparison found relationships, but none were marked as conflicts.",
      conflicts: [],
    };
  }

  const lines = ["## Conflicts in Your Library", ""];
  const formatted = conflicts.map((rel, idx) => {
    const item = {
      paperA: titleById.get(rel.paper_a_id) || "Paper A",
      paperB: titleById.get(rel.paper_b_id) || "Paper B",
      evidence: rel.evidence || "No specific quote returned.",
      evidenceA: rel.evidence_a || "",
      evidenceB: rel.evidence_b || "",
      intent: rel.intent,
      conflictType: rel.conflict_type || "direct_contradiction",
      confidence: rel.confidence ?? null,
    };
    lines.push(
      `### ${idx + 1}. ${item.paperA} ↔ ${item.paperB}`,
      `- **Paper A:** ${item.paperA}`,
      `- **Paper B:** ${item.paperB}`,
      `- **Conflict type:** ${item.conflictType.replaceAll("_", " ")}`,
      `- **Why this matters:** These papers appear to disagree or critique each other in a way that can affect how you synthesize the literature.`,
      `- **Evidence:** ${item.evidence}`,
      item.evidenceA ? `- **Paper A evidence:** ${item.evidenceA}` : "",
      item.evidenceB ? `- **Paper B evidence:** ${item.evidenceB}` : "",
      ""
    );
    return item;
  });

  return { answer: lines.join("\n"), conflicts: formatted };
}
