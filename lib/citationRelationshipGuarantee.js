import { getRelationshipDisplayFields } from "./utils/paperContextShape.js";
import { looksLikeBibliographySpan } from "./relationshipPromptContext.js";

const PRODUCT_TYPES = new Set([
  "background",
  "methodology",
  "comparison",
  "builds_upon",
  "critique",
  "application",
  "unknown",
]);

const STUB_REASON =
  /^(no reason provided|no reasoning available|citation extracted using new pipeline|processing failed|unable to analyze|reference from semantic scholar)/i;

const GEMINI_METHODS = new Set([
  "gemini_analysis",
  "keyword_matching + gemini_validation",
  "gemini_correction",
]);

const HARD_FAIL_METHODS = new Set([
  "fallback",
  "semantic_scholar_supplement",
  "new_pipeline",
]);

/** One extra Gemini batch after the main pass — not a second full sweep. */
export const VAGUE_REASON_RETRY_BATCH_SIZE = 15;

export const IN_TEXT_USAGE_UNAVAILABLE =
  "Could not recover how this paper uses this citation in the body text.";

/**
 * True when the model paraphrased the reference list instead of in-text usage.
 * Fixture: Barrio-Hernandez Nature 622, 637–645 (2023) / “likely relevant”.
 */
export function isVagueRelationshipReason(reason, extras = {}) {
  const text = String(reason || "").replace(/\s+/g, " ").trim();
  if (!text) return true;
  if (STUB_REASON.test(text)) return false;
  if (text === IN_TEXT_USAGE_UNAVAILABLE) return false;

  if (/^Cited as \[\d+\](?:\s+in the paper text)?\s+as\b/i.test(text)) {
    return true;
  }
  if (/\blikely relevant\b/i.test(text)) return true;
  if (looksLikeBibliographySpan(text)) return true;
  if (/\d{3,4},\s+\d+[-–]\d+\s*\(\d{4}\)/.test(text)) return true;

  const title = String(extras.title || "").replace(/\s+/g, " ").trim();
  if (
    /details a methodology/i.test(text) &&
    title.length >= 24 &&
    text.toLowerCase().includes(title.slice(0, 40).toLowerCase())
  ) {
    return true;
  }
  return false;
}

function relationshipReasonText(citation) {
  const fields = getRelationshipDisplayFields(citation?.relationship);
  if (!fields) return "";
  return `${fields.description || ""} ${fields.reason || ""}`.trim();
}

export function citationHasVagueRelationshipReason(citation) {
  return isVagueRelationshipReason(relationshipReasonText(citation), {
    title: citation?.title,
  });
}

function isHardReasoningFailure(citation) {
  const fields = getRelationshipDisplayFields(citation?.relationship);
  if (!fields) return true;
  if (HARD_FAIL_METHODS.has(fields.method)) return true;
  if (fields.type === "reference") return true;
  const text = `${fields.description || ""} ${fields.reason || ""}`.trim();
  if (text.length < 24) return true;
  if (STUB_REASON.test(fields.description) || STUB_REASON.test(fields.reason)) {
    return true;
  }
  return false;
}

/**
 * Keep the typed label; replace a bibliography paraphrase with an honest line.
 * Does not invent a body quote.
 */
export function applyUnavailableInTextUsage(citation) {
  const fields = getRelationshipDisplayFields(citation?.relationship) || {};
  const type =
    PRODUCT_TYPES.has(fields.type) && fields.type !== "reference"
      ? fields.type
      : "unknown";
  const method = GEMINI_METHODS.has(fields.method)
    ? fields.method
    : "gemini_analysis";

  return {
    ...citation,
    citingQuote: "",
    context: citation?.context || "",
    relationship: {
      ...(citation?.relationship && typeof citation.relationship === "object"
        ? citation.relationship
        : {}),
      type,
      description: IN_TEXT_USAGE_UNAVAILABLE,
      reasoning: IN_TEXT_USAGE_UNAVAILABLE,
      geminiReason: IN_TEXT_USAGE_UNAVAILABLE,
      evidence: "",
      keyPoints: [],
      method,
      validated: true,
    },
  };
}

/**
 * True when a citation node has the relationship reasoning the product shows
 * (type + a real "why this matters" sentence). Stub bibliography rows fail.
 * Bibliography-paraphrase Gemini text also fails even if method is gemini_analysis.
 */
export function citationHasProductReasoning(citation) {
  const fields = getRelationshipDisplayFields(citation?.relationship);
  if (!fields) return false;
  const text = `${fields.description || ""} ${fields.reason || ""}`.trim();
  if (text.length < 24) return false;
  if (STUB_REASON.test(fields.description) || STUB_REASON.test(fields.reason)) {
    return false;
  }
  if (HARD_FAIL_METHODS.has(fields.method)) return false;
  if (fields.type === "reference") return false;
  if (!PRODUCT_TYPES.has(fields.type)) return false;
  if (isVagueRelationshipReason(text, { title: citation?.title })) return false;
  if (GEMINI_METHODS.has(fields.method)) return true;
  return fields.type !== "unknown" && text.length >= 40;
}

export function citationsMissingProductReasoning(citations) {
  return (Array.isArray(citations) ? citations : []).filter(
    (c) => !citationHasProductReasoning(c)
  );
}

/**
 * Run Gemini relationship analysis on any children that lack product reasoning.
 * Throws instead of returning bibliography-only nodes.
 *
 * @param {object[]} citations
 * @param {string} pdfText
 */
export async function ensureCitationRelationshipReasoning(citations, pdfText) {
  if (!Array.isArray(citations) || citations.length === 0) return citations;

  const text = typeof pdfText === "string" ? pdfText.trim() : "";
  if (text.length < 400) {
    throw new Error(
      "Paper full text is required to generate citation relationship reasoning"
    );
  }
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      "GEMINI_API_KEY is required to generate citation relationship reasoning"
    );
  }

  const missing = citationsMissingProductReasoning(citations);
  if (missing.length === 0) return citations;

  const { SequentialCitationProcessor } = await import("./sequentialProcessor.js");
  const processor = new SequentialCitationProcessor(process.env.GEMINI_API_KEY);
  if (!processor?.validator?.model) {
    throw new Error("Citation relationship analyzer failed to initialize");
  }

  console.log(
    `🧠 Ensuring relationship reasoning for ${missing.length}/${citations.length} citations`
  );

  let analyzedMissing = await processor.processCitationsSequentially(missing, text);

  const retrySourceIdx = [];
  analyzedMissing.forEach((c, i) => {
    if (!citationHasProductReasoning(c)) retrySourceIdx.push(i);
  });
  const retryIdx = retrySourceIdx.slice(0, VAGUE_REASON_RETRY_BATCH_SIZE);
  if (retryIdx.length > 0) {
    console.warn(
      `🔁 Retrying relationship reasoning for ${retryIdx.length} citations (max ${VAGUE_REASON_RETRY_BATCH_SIZE})`
    );
    const retried = await processor.processCitationsSequentially(
      retryIdx.map((i) => missing[i]),
      text
    );
    retryIdx.forEach((i, j) => {
      analyzedMissing[i] = retried[j];
    });
  }

  analyzedMissing = analyzedMissing.map((c) => {
    if (citationHasVagueRelationshipReason(c) && !isHardReasoningFailure(c)) {
      return applyUnavailableInTextUsage(c);
    }
    return c;
  });

  const out = citations.map((c) => {
    const idx = missing.indexOf(c);
    return idx >= 0 ? analyzedMissing[idx] : c;
  });

  const leftover = citationsMissingProductReasoning(out);
  if (leftover.length > 0) {
    throw new Error(
      `Citation relationship reasoning is required but missing for ${leftover.length} of ${out.length} references`
    );
  }
  return out;
}
