import { GoogleGenerativeAI } from "@google/generative-ai";
import { createClient } from "@supabase/supabase-js";
import { resolveDisplayTitle } from "@/lib/pdfTitleUtils.js";
import { parseModelJson } from "@/lib/inlineUnderstand/parseModelJson.js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseAdmin = supabaseUrl && supabaseServiceKey
  ? createClient(supabaseUrl, supabaseServiceKey)
  : null;

const HIGH_SIGNAL_SECTIONS = new Set([
  "abstract",
  "methods",
  "results",
  "findings",
  "discussion",
  "conclusion",
  "limitations",
]);

const CLAIM_TYPES = new Set([
  "finding",
  "conclusion",
  "method",
  "limitation",
  "internal_tension",
]);

const DIRECTIONS = new Set(["positive", "negative", "null", "mixed", "descriptive"]);
const CONFLICT_TYPES = new Set([
  "none",
  "direct_contradiction",
  "method_disagreement",
  "scope_difference",
  "citation_critique",
]);
const CONFLICTING_TYPES = new Set([
  "direct_contradiction",
  "method_disagreement",
  "citation_critique",
]);
const MIN_RICH_CLAIM_COUNT = 3;
const STICKY_CONFLICT_CONFIDENCE = 0.7;
const WEAK_NON_CONFLICT_CONFIDENCE = 0.5;

const STOP_WORDS = new Set([
  "about", "after", "against", "among", "based", "because", "before", "between",
  "both", "could", "during", "each", "from", "have", "into", "more", "most",
  "other", "paper", "result", "study", "than", "that", "their", "these", "they",
  "this", "those", "through", "under", "using", "were", "which", "with", "within",
]);

function assertConfigured() {
  if (!supabaseAdmin) throw new Error("Supabase admin client is not configured");
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY environment variable not set");
}

function cleanModelJson(text) {
  const cleaned = String(text || "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  const objectStart = cleaned.indexOf("{");
  const objectEnd = cleaned.lastIndexOf("}");
  if (objectStart >= 0 && objectEnd > objectStart) {
    return cleaned.slice(objectStart, objectEnd + 1);
  }
  return cleaned;
}

export function parseConflictModelJson(text) {
  const cleaned = cleanModelJson(text);
  const candidates = [
    cleaned,
    cleaned.replace(/}\s*{/g, "},{"),
    cleaned.replace(/,\s*([}\]])/g, "$1"),
  ];

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // Try the next conservative repair.
    }
  }

  return parseModelJson(cleaned);
}

export async function generateParsedJson({
  model,
  prompt,
  maxOutputTokens,
  responseLabel,
}) {
  const generationConfig = {
    temperature: 0.1,
    maxOutputTokens,
    responseMimeType: "application/json",
  };
  const result = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig,
  });
  const raw = result.response.text();

  try {
    return parseConflictModelJson(raw);
  } catch (parseError) {
    console.warn(
      `[paper-conflicts] Invalid ${responseLabel} JSON; requesting one repair:`,
      parseError?.message || parseError
    );
    const repairResult = await model.generateContent({
      contents: [{
        role: "user",
        parts: [{
          text: `Repair the following model output into valid JSON.
Preserve only complete data already present. Do not add commentary or markdown.
Return one JSON object and correctly escape all quotes inside string values.

Invalid output:
${raw}`,
        }],
      }],
      generationConfig: {
        ...generationConfig,
        temperature: 0,
      },
    });
    return parseConflictModelJson(repairResult.response.text());
  }
}

function normalizeWhitespace(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function buildTopicTerms(...values) {
  return [...new Set(
    values
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, " ")
      .split(/\s+/)
      .map((term) => term.replace(/^-+|-+$/g, ""))
      .filter((term) => term.length > 3 && !STOP_WORDS.has(term))
  )].slice(0, 32);
}

export function claimSimilarity(claimA, claimB) {
  const termsA = new Set(
    claimA?.topic_terms?.length
      ? claimA.topic_terms
      : buildTopicTerms(claimA?.topic, claimA?.claim_text)
  );
  const termsB = new Set(
    claimB?.topic_terms?.length
      ? claimB.topic_terms
      : buildTopicTerms(claimB?.topic, claimB?.claim_text)
  );
  if (!termsA.size || !termsB.size) return 0;

  let intersection = 0;
  for (const term of termsA) {
    if (termsB.has(term)) intersection += 1;
  }
  return intersection / Math.max(termsA.size, termsB.size);
}

function paperTitle(paper) {
  return resolveDisplayTitle({
    name: paper?.name,
    citationTree: paper?.citation_tree,
    rootPaperId: paper?.root_paper_id,
  });
}

function paperMentionsPaper(source, target) {
  const targetTitle = normalizeWhitespace(paperTitle(target)).toLowerCase();
  const targetRootId = normalizeWhitespace(target?.root_paper_id).toLowerCase();
  const sourceTree = source?.citation_tree || {};
  const references = [
    ...(Array.isArray(sourceTree.references) ? sourceTree.references : []),
    ...(Array.isArray(sourceTree.citations) ? sourceTree.citations : []),
    ...(Array.isArray(sourceTree.children) ? sourceTree.children : []),
  ];

  return references.some((reference) => {
    const text = normalizeWhitespace([
      reference?.title,
      reference?.doi,
      reference?.id,
      reference?.url,
      reference?.raw_text,
      reference?.rawText,
    ].filter(Boolean).join(" ")).toLowerCase();
    return Boolean(
      (targetRootId && text.includes(targetRootId)) ||
      (targetTitle.length >= 20 && text.includes(targetTitle))
    );
  });
}

export function rankCandidatePapers({
  sourcePaper,
  sourceClaims,
  candidatePapers,
  claimsByPaper,
  limit = 8,
  minimumScore = 0.12,
}) {
  return (candidatePapers || [])
    .filter((paper) => paper?.id && paper.id !== sourcePaper?.id)
    .map((paper) => {
      const candidateClaims = claimsByPaper.get(paper.id) || [];
      let claimScore = 0;
      for (const sourceClaim of sourceClaims || []) {
        for (const candidateClaim of candidateClaims) {
          claimScore = Math.max(claimScore, claimSimilarity(sourceClaim, candidateClaim));
        }
      }
      const citationMatch =
        paperMentionsPaper(sourcePaper, paper) || paperMentionsPaper(paper, sourcePaper);
      return {
        paper,
        claimScore,
        citationMatch,
        score: Math.min(1, claimScore + (citationMatch ? 0.45 : 0)),
      };
    })
    .filter((item) => item.score >= minimumScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function quoteAppearsInSource(quote, sourceText) {
  const normalizedQuote = normalizeWhitespace(quote).toLowerCase();
  const normalizedSource = normalizeWhitespace(sourceText).toLowerCase();
  if (!normalizedQuote || normalizedQuote.length < 12) return false;
  return normalizedSource.includes(normalizedQuote);
}

function normalizeClaim(raw, index, sourceText) {
  const claimText = normalizeWhitespace(raw?.claim_text || raw?.claim || raw?.finding);
  const topic = normalizeWhitespace(raw?.topic || raw?.construct || raw?.outcome);
  if (!claimText || !topic) return null;

  const claimType = CLAIM_TYPES.has(raw?.claim_type) ? raw.claim_type : "finding";
  const direction = DIRECTIONS.has(raw?.direction) ? raw.direction : "descriptive";
  const evidenceQuote = quoteAppearsInSource(raw?.evidence_quote, sourceText)
    ? normalizeWhitespace(raw.evidence_quote)
    : "";
  const tensionEvidenceQuote = quoteAppearsInSource(raw?.tension_evidence_quote, sourceText)
    ? normalizeWhitespace(raw.tension_evidence_quote)
    : "";

  return {
    claim_index: index,
    claim_type: claimType,
    claim_text: claimText.slice(0, 2000),
    topic: topic.slice(0, 500),
    direction,
    population: normalizeWhitespace(raw?.population).slice(0, 500) || null,
    setting: normalizeWhitespace(raw?.setting).slice(0, 500) || null,
    methodology: normalizeWhitespace(raw?.methodology).slice(0, 1000) || null,
    evidence_quote: evidenceQuote.slice(0, 2000) || null,
    tension_evidence_quote: tensionEvidenceQuote.slice(0, 2000) || null,
    section_hint: normalizeWhitespace(raw?.section_hint).slice(0, 200) || null,
    topic_terms: buildTopicTerms(topic, claimText),
  };
}

async function loadPaperSource(savedPaperId, userId) {
  const { data: paper, error: paperError } = await supabaseAdmin
    .from("saved_papers")
    .select("id, user_id, name, description, citation_tree, root_paper_id")
    .eq("id", savedPaperId)
    .eq("user_id", userId)
    .single();
  if (paperError || !paper) throw paperError || new Error("Saved paper not found");

  const { data: pages } = await supabaseAdmin
    .from("paper_pages")
    .select("content, section_type, page_number")
    .eq("saved_paper_id", savedPaperId)
    .neq("section_type", "references")
    .order("page_number", { ascending: true })
    .limit(80);

  const allPages = pages || [];
  const preferredPages = allPages.filter((page) => HIGH_SIGNAL_SECTIONS.has(page.section_type));
  const selectedPages = preferredPages.length ? preferredPages : allPages;
  let sourceText = selectedPages
    .map((page) => `[${page.section_type || "body"}; page ${page.page_number || "unknown"}]\n${page.content || ""}`)
    .join("\n\n")
    .slice(0, 18000);

  if (sourceText.length < 500) {
    const { data: content } = await supabaseAdmin
      .from("paper_content")
      .select("full_text")
      .eq("saved_paper_id", savedPaperId)
      .maybeSingle();
    sourceText = String(
      content?.full_text ||
      paper.citation_tree?.pdfContent ||
      paper.description ||
      ""
    ).slice(0, 18000);
  }

  return { paper, sourceText };
}

export async function getPaperClaims(savedPaperId, userId) {
  if (!supabaseAdmin) return [];
  const { data, error } = await supabaseAdmin
    .from("paper_claims")
    .select("*")
    .eq("saved_paper_id", savedPaperId)
    .eq("user_id", userId)
    .order("claim_index", { ascending: true });
  if (error) {
    if (/paper_claims|schema cache|does not exist|42P01/i.test(error.message || "")) return [];
    throw error;
  }
  return data || [];
}

function parseExtractedClaims(parsed, sourceText) {
  const rawClaims = Array.isArray(parsed) ? parsed : parsed?.claims;
  return (Array.isArray(rawClaims) ? rawClaims : [])
    .slice(0, 8)
    .map((claim, index) => normalizeClaim(claim, index, sourceText))
    .filter(Boolean);
}

export function shouldPreservePriorConflict(prior, next) {
  const priorConfidence = Number(prior?.confidence) || 0;
  const nextConfidence = Number(next?.confidence) || 0;
  const priorIsStickyConflict =
    Boolean(prior?.conflict) && priorConfidence >= STICKY_CONFLICT_CONFIDENCE;
  const nextIsWeakNonConflict =
    !next?.conflict &&
    (!next?.conflict_type || next.conflict_type === "none") &&
    nextConfidence < WEAK_NON_CONFLICT_CONFIDENCE;
  return priorIsStickyConflict && nextIsWeakNonConflict;
}

export function relationshipFromCachedRow(cached) {
  if (!cached) return null;
  return {
    related: Boolean(cached.related),
    intent: cached.intent || "NONE",
    conflict: Boolean(cached.conflict),
    conflict_type: cached.conflict_type || (cached.conflict ? "direct_contradiction" : "none"),
    evidence: cached.evidence || "",
    evidence_a: cached.evidence_a || "",
    evidence_b: cached.evidence_b || "",
    confidence: cached.confidence ?? null,
    comparison_basis: cached.comparison_basis || {},
  };
}

export async function extractPaperClaims({ savedPaperId, userId, force = false }) {
  assertConfigured();
  const cached = await getPaperClaims(savedPaperId, userId);
  if (!force && cached.length >= MIN_RICH_CLAIM_COUNT) return cached;

  const { paper, sourceText } = await loadPaperSource(savedPaperId, userId);
  if (sourceText.length < 200) return cached;

  const model = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
    .getGenerativeModel({ model: "gemini-2.5-flash" });
  const prompt = `Extract 3-8 explicit, testable claims from this academic paper.

Paper: ${paperTitle(paper)}

Always include, when the text supports it:
1. The primary outcome / primary endpoint result, with direction positive, negative, or null
2. The main efficacy conclusion for the studied intervention
3. The studied population and care setting for that result

Prefer Results, Discussion, and Conclusion. Do not stop at a single abstract sentence. Do not invent missing details.

If the paper makes a claim while acknowledging a limitation that weakens that same claim, use claim_type "internal_tension" and provide the limitation as tension_evidence_quote.

Return JSON only:
{
  "claims": [
    {
      "claim_type": "finding|conclusion|method|limitation|internal_tension",
      "claim_text": "specific claim",
      "topic": "shared outcome or construct suitable for comparing papers",
      "direction": "positive|negative|null|mixed|descriptive",
      "population": "population or null",
      "setting": "setting or null",
      "methodology": "method or null",
      "evidence_quote": "exact quote from the supplied text",
      "tension_evidence_quote": "exact limitation quote for internal tension, otherwise empty",
      "section_hint": "section and page label from the supplied text"
    }
  ]
}

Paper text:
${sourceText}`;

  let claims = [];
  try {
    const parsed = await generateParsedJson({
      model,
      prompt,
      maxOutputTokens: 4000,
      responseLabel: "claim extraction",
    });
    claims = parseExtractedClaims(parsed, sourceText);
    if (claims.length < MIN_RICH_CLAIM_COUNT && sourceText.length >= 1500) {
      const retry = await generateParsedJson({
        model,
        prompt: `${prompt}

The previous extraction returned fewer than 3 claims. Extract 3-8 claims. Claim 0 must be the primary endpoint result.`,
        maxOutputTokens: 4000,
        responseLabel: "claim extraction retry",
      });
      const retried = parseExtractedClaims(retry, sourceText);
      if (retried.length > claims.length) claims = retried;
    }
  } catch (parseError) {
    console.warn(
      `[paper-conflicts] Claim extraction skipped for ${savedPaperId} after invalid JSON:`,
      parseError?.message || parseError
    );
    return cached;
  }
  if (!claims.length) return cached;
  if (!force && cached.length && claims.length <= cached.length) return cached;

  const now = new Date().toISOString();
  const rows = claims.map((claim) => ({
    ...claim,
    user_id: userId,
    saved_paper_id: savedPaperId,
    updated_at: now,
  }));

  const { error: deleteError } = await supabaseAdmin
    .from("paper_claims")
    .delete()
    .eq("saved_paper_id", savedPaperId)
    .eq("user_id", userId);
  if (deleteError) throw deleteError;

  const { data, error } = await supabaseAdmin
    .from("paper_claims")
    .insert(rows)
    .select("*");
  if (error) throw error;
  return data || rows;
}

function synthesisToClaim(summary) {
  const card = summary?.synthesis_card || {};
  const claimText = normalizeWhitespace(card.key_finding || summary?.summary_text);
  const topic = normalizeWhitespace(card.research_question || claimText);
  if (!claimText || !topic) return null;
  return {
    claim_text: claimText,
    topic,
    methodology: normalizeWhitespace(card.methodology),
    population: "",
    setting: "",
    direction: "descriptive",
    topic_terms: buildTopicTerms(topic, claimText),
  };
}

async function findCandidates({ sourcePaper, sourceClaims, userId, limit }) {
  const { data: papers, error: papersError } = await supabaseAdmin
    .from("saved_papers")
    .select("id, name, description, citation_tree, root_paper_id")
    .eq("user_id", userId)
    .neq("id", sourcePaper.id)
    .limit(500);
  if (papersError) throw papersError;
  if (!papers?.length) return [];

  const paperIds = papers.map((paper) => paper.id);
  const [{ data: claims }, { data: summaries }] = await Promise.all([
    supabaseAdmin.from("paper_claims").select("*").in("saved_paper_id", paperIds),
    supabaseAdmin
      .from("paper_summaries")
      .select("saved_paper_id, synthesis_card, summary_text")
      .in("saved_paper_id", paperIds),
  ]);

  const claimsByPaper = new Map();
  for (const claim of claims || []) {
    if (!claimsByPaper.has(claim.saved_paper_id)) claimsByPaper.set(claim.saved_paper_id, []);
    claimsByPaper.get(claim.saved_paper_id).push(claim);
  }
  for (const summary of summaries || []) {
    if (claimsByPaper.has(summary.saved_paper_id)) continue;
    const fallback = synthesisToClaim(summary);
    if (fallback) claimsByPaper.set(summary.saved_paper_id, [fallback]);
  }

  return rankCandidatePapers({
    sourcePaper,
    sourceClaims,
    candidatePapers: papers,
    claimsByPaper,
    limit,
  });
}

export const CLASSIFY_CLAIMS_INSTRUCTIONS = `Compare the structured claims from two academic papers.

A real contradiction requires the same intervention or exposure, the same outcome construct, a comparable clinical population, and opposing findings (positive vs null/negative, or opposite directions).

Study design is not a scope difference. Observational vs RCT, sample size, quality, dose, or follow-up length do not turn an opposite-efficacy result into scope_difference. Put those caveats in the explanation and still use direct_contradiction.

Use scope_difference only when the claims cannot be compared: different conditions, clearly different populations (for example prophylaxis in healthy contacts vs treatment of hospitalized patients), or unrelated outcomes (for example QT interval vs mortality). Closely related efficacy endpoints for the same condition, such as mortality vs clinical improvement in hospitalized COVID-19, still count as the same outcome construct.

A method disagreement requires an explicit disagreement about an appropriate method or assumption. Citation critique requires explicit criticism of the other paper.`;

function claimBlock(claims) {
  return (claims || []).map((claim, index) => [
    `Claim ${index}: ${claim.claim_text}`,
    `Topic: ${claim.topic}`,
    `Direction: ${claim.direction}`,
    `Population: ${claim.population || "not stated"}`,
    `Setting: ${claim.setting || "not stated"}`,
    `Method: ${claim.methodology || "not stated"}`,
    `Evidence: ${claim.evidence_quote || "no validated quote"}`,
  ].join("\n")).join("\n\n");
}

function normalizeClassification(raw, claimsA, claimsB) {
  const conflictType = CONFLICT_TYPES.has(raw?.conflict_type) ? raw.conflict_type : "none";
  const claimAIndex = Number.isInteger(raw?.paper_a_claim_index) ? raw.paper_a_claim_index : 0;
  const claimBIndex = Number.isInteger(raw?.paper_b_claim_index) ? raw.paper_b_claim_index : 0;
  const claimA = claimsA?.[claimAIndex] || claimsA?.[0] || null;
  const claimB = claimsB?.[claimBIndex] || claimsB?.[0] || null;
  const confidence = Math.max(0, Math.min(1, Number(raw?.confidence) || 0));

  return {
    related: Boolean(raw?.related) || conflictType !== "none",
    intent: ["BACKGROUND", "METHODOLOGY", "CRITIQUE", "APPLICATION", "NONE"].includes(raw?.intent)
      ? raw.intent
      : "NONE",
    conflict: CONFLICTING_TYPES.has(conflictType),
    conflict_type: conflictType,
    evidence: normalizeWhitespace(raw?.explanation).slice(0, 4000),
    evidence_a: claimA?.evidence_quote || claimA?.claim_text || "",
    evidence_b: claimB?.evidence_quote || claimB?.claim_text || "",
    confidence,
    comparison_basis: {
      paperAClaimIndex: claimAIndex,
      paperBClaimIndex: claimBIndex,
      paperATopic: claimA?.topic || null,
      paperBTopic: claimB?.topic || null,
    },
  };
}

export async function classifyPaperClaims({ paperA, paperB, claimsA, claimsB }) {
  assertConfigured();
  const model = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
    .getGenerativeModel({ model: "gemini-2.5-flash" });

  const prompt = `${CLASSIFY_CLAIMS_INSTRUCTIONS}

Paper A: ${paperTitle(paperA)}
${claimBlock(claimsA)}

Paper B: ${paperTitle(paperB)}
${claimBlock(claimsB)}

Return JSON only:
{
  "related": true,
  "intent": "BACKGROUND|METHODOLOGY|CRITIQUE|APPLICATION|NONE",
  "conflict_type": "none|direct_contradiction|method_disagreement|scope_difference|citation_critique",
  "confidence": 0.0,
  "paper_a_claim_index": 0,
  "paper_b_claim_index": 0,
  "explanation": "neutral explanation of the relationship"
}`;

  const run = async (responseLabel) => {
    const raw = await generateParsedJson({
      model,
      prompt,
      maxOutputTokens: 1200,
      responseLabel,
    });
    return normalizeClassification(raw, claimsA, claimsB);
  };

  let result = await run("claim classification");
  if (!result.conflict && result.conflict_type === "none" && result.confidence === 0) {
    result = await run("claim classification retry");
  }
  return result;
}

function orderedPair(a, b) {
  return String(a) < String(b) ? [a, b] : [b, a];
}

function isMissingConflictColumns(error) {
  return /conflict_type|evidence_a|evidence_b|confidence|comparison_basis|analyzed_at|schema cache|42703|PGRST204/i
    .test(error?.message || "");
}

export async function savePaperRelationship({
  userId,
  projectId = null,
  paperAId,
  paperBId,
  relationship,
  status = "complete",
  error = null,
}) {
  if (!supabaseAdmin) throw new Error("Supabase admin client is not configured");
  const [a, b] = orderedPair(paperAId, paperBId);
  const swapped = a !== paperAId;
  const inputBasis = relationship?.comparison_basis || {};
  const comparisonBasis = swapped
    ? {
        ...inputBasis,
        paperAClaimIndex: inputBasis.paperBClaimIndex ?? null,
        paperBClaimIndex: inputBasis.paperAClaimIndex ?? null,
        paperATopic: inputBasis.paperBTopic ?? null,
        paperBTopic: inputBasis.paperATopic ?? null,
      }
    : inputBasis;
  const basePayload = {
    user_id: userId,
    project_id: projectId,
    paper_a_id: a,
    paper_b_id: b,
    related: Boolean(relationship?.related),
    intent: relationship?.intent || "NONE",
    conflict: Boolean(relationship?.conflict),
    evidence: relationship?.evidence || "",
    status,
    error,
    updated_at: new Date().toISOString(),
  };
  const richPayload = {
    ...basePayload,
    conflict_type: relationship?.conflict_type || "none",
    evidence_a: (swapped ? relationship?.evidence_b : relationship?.evidence_a) || "",
    evidence_b: (swapped ? relationship?.evidence_a : relationship?.evidence_b) || "",
    confidence: relationship?.confidence ?? null,
    comparison_basis: comparisonBasis,
    analyzed_at: status === "complete" ? new Date().toISOString() : null,
  };

  const write = async (payload) => {
    let existingQuery = supabaseAdmin
      .from("paper_relationships")
      .select("id")
      .eq("user_id", userId)
      .eq("paper_a_id", a)
      .eq("paper_b_id", b);
    existingQuery = projectId
      ? existingQuery.eq("project_id", projectId)
      : existingQuery.is("project_id", null);
    const { data: existing, error: lookupError } = await existingQuery
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (existing?.id) {
      const { data: updated, error: updateError } = await supabaseAdmin
        .from("paper_relationships")
        .update(payload)
        .eq("id", existing.id)
        .select()
        .single();
      if (updateError) throw updateError;
      return updated;
    }

    const { data, error: insertError } = await supabaseAdmin
      .from("paper_relationships")
      .insert(payload)
      .select()
      .single();
    if (insertError) throw insertError;
    return data;
  };

  try {
    return await write(richPayload);
  } catch (writeError) {
    if (!isMissingConflictColumns(writeError)) throw writeError;
    return write(basePayload);
  }
}

async function getLibraryRelationship(userId, paperAId, paperBId) {
  const [a, b] = orderedPair(paperAId, paperBId);
  const { data, error } = await supabaseAdmin
    .from("paper_relationships")
    .select("*")
    .eq("user_id", userId)
    .eq("paper_a_id", a)
    .eq("paper_b_id", b)
    .is("project_id", null)
    .eq("status", "complete")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data || null;
}

export async function runConflictDetectionForPaper({
  savedPaperId,
  userId,
  force = false,
  maxCandidates = 8,
}) {
  assertConfigured();
  const runId = `ingest-${String(savedPaperId).slice(0, 8)}-${Date.now().toString(36)}`;
  const startedAt = Date.now();
  console.log(`[logos-conflicts] [${runId}] background scan started`, {
    paperId: savedPaperId,
    maxCandidates,
    force,
  });
  const { paper: sourcePaper } = await loadPaperSource(savedPaperId, userId);
  const sourceClaims = await extractPaperClaims({ savedPaperId, userId, force });
  if (!sourceClaims.length) {
    console.log(`[logos-conflicts] [${runId}] stopped: no extractable claims`, {
      durationMs: Date.now() - startedAt,
    });
    return { claimsExtracted: 0, candidates: 0, analyzed: 0, conflicts: 0 };
  }
  console.log(`[logos-conflicts] [${runId}] source claims ready`, {
    claims: sourceClaims.length,
  });

  const candidates = await findCandidates({
    sourcePaper,
    sourceClaims,
    userId,
    limit: maxCandidates,
  });
  console.log(`[logos-conflicts] [${runId}] candidates ranked`, {
    candidates: candidates.length,
  });
  let analyzed = 0;
  let conflicts = 0;

  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
    const candidate = candidates[candidateIndex];
    const pairLabel = `candidate ${candidateIndex + 1}/${candidates.length}`;
    const prior = await getLibraryRelationship(userId, sourcePaper.id, candidate.paper.id);
    if (!force && prior) {
      console.log(`[logos-conflicts] [${runId}] ${pairLabel} cache hit`, {
        paperId: candidate.paper.id,
        conflict: Boolean(prior.conflict),
      });
      continue;
    }

    try {
      console.log(`[logos-conflicts] [${runId}] ${pairLabel} analysis started`, {
        paperId: candidate.paper.id,
        similarity: candidate.score ?? null,
      });
      const candidateClaims = await extractPaperClaims({
        savedPaperId: candidate.paper.id,
        userId,
        force: false,
      });
      if (!candidateClaims.length) {
        console.log(`[logos-conflicts] [${runId}] ${pairLabel} skipped: no candidate claims`);
        continue;
      }
      const relationship = await classifyPaperClaims({
        paperA: sourcePaper,
        paperB: candidate.paper,
        claimsA: sourceClaims,
        claimsB: candidateClaims,
      });
      const keepPrior = shouldPreservePriorConflict(prior, relationship);
      const toSave = keepPrior ? relationshipFromCachedRow(prior) : relationship;
      await savePaperRelationship({
        userId,
        paperAId: sourcePaper.id,
        paperBId: candidate.paper.id,
        relationship: toSave,
      });
      analyzed += 1;
      if (toSave.conflict) conflicts += 1;
      console.log(`[logos-conflicts] [${runId}] ${pairLabel} saved`, {
        conflict: Boolean(toSave.conflict),
        conflictType: toSave.conflict_type || "none",
        preservedPrior: keepPrior,
        confidence: toSave.confidence ?? null,
      });
    } catch (error) {
      console.warn(
        `[logos-conflicts] [${runId}] ${pairLabel} failed for ${sourcePaper.id}/${candidate.paper.id}:`,
        error?.message || error
      );
    }
  }

  console.log(`[logos-conflicts] [${runId}] background scan complete`, {
    claimsExtracted: sourceClaims.length,
    candidates: candidates.length,
    analyzed,
    conflicts,
    durationMs: Date.now() - startedAt,
  });

  return {
    claimsExtracted: sourceClaims.length,
    candidates: candidates.length,
    analyzed,
    conflicts,
  };
}

export async function getCachedConflictsForPapers({
  userId,
  paperIds,
  projectId = null,
}) {
  if (!supabaseAdmin || !paperIds?.length) return [];
  let query = supabaseAdmin
    .from("paper_relationships")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "complete")
    .eq("conflict", true)
    .in("paper_a_id", paperIds)
    .in("paper_b_id", paperIds);

  if (projectId) {
    query = query.or(`project_id.eq.${projectId},project_id.is.null`);
  } else {
    query = query.is("project_id", null);
  }
  const { data, error } = await query;
  if (error) {
    console.warn("[paper-conflicts] cached conflict lookup failed:", error.message);
    return [];
  }

  const byPair = new Map();
  for (const relationship of data || []) {
    const key = orderedPair(relationship.paper_a_id, relationship.paper_b_id).join(":");
    const existing = byPair.get(key);
    if (!existing || (projectId && relationship.project_id === projectId)) {
      byPair.set(key, relationship);
    }
  }
  return [...byPair.values()];
}
