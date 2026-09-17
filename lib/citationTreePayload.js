/**
 * Shared helpers for citation tree API payloads (semantic GET, tree build).
 */

import { displayText } from "./utils/displayText.js";

function coercePaperKnowledgeBase(kb) {
  if (!kb || typeof kb !== "object") return null;
  const overview = displayText(kb.overview, "", { collapse: false });
  const values = displayText(kb.values, "", { collapse: false });
  if (!overview || !values) return null;
  return { ...kb, overview, values };
}

export function getCitationTreeFromJobResult(result) {
  if (!result || typeof result !== "object") return null;
  const tree = result.citationTree ?? result.tree;
  return tree && typeof tree === "object" ? tree : null;
}

/** Job-stored KB: overview (body + further study) + values (bullet points: metrics, insights, terms) */
export function getPaperKnowledgeFromJobResult(result) {
  if (!result || typeof result !== "object") return null;
  return coercePaperKnowledgeBase(result.paperKnowledgeBase);
}

/** Matches citation_jobs.id when loading `/api/citations/semantic?id=…` */
export function isCitationJobUuid(id) {
  return (
    typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  );
}

/**
 * True when the payload has a usable paper snapshot KB (same shape as job result).
 * Used to avoid stale localStorage / embedded citation_tree without KB.
 */
export function hasValidPaperKnowledgeBase(raw) {
  if (!raw || typeof raw !== "object") return false;
  return Boolean(coercePaperKnowledgeBase(raw.paperKnowledgeBase));
}

/**
 * Build the object the citation graph expects from a completed job's `result_json`
 * (citationTree + paperKnowledgeBase). Use after polling `/api/citation-jobs/status/:uuid`.
 */
export function mergeCitationTreeWithJobResult(result) {
  if (!result || typeof result !== "object") return null;
  const tree = result.citationTree ?? result.tree;
  if (!tree || typeof tree !== "object") return null;
  const kb = getPaperKnowledgeFromJobResult(result);
  if (!kb) return { ...tree };
  return { ...tree, paperKnowledgeBase: kb };
}

/**
 * @param {object} citation - CitationExtractor matched item
 * @param {number} index - 0-based
 */
export function resolveCitationMarker(citation, index) {
  const callout = citation?.callout;
  if (callout?.text && String(callout.text).trim()) {
    return String(callout.text).trim();
  }
  if (Array.isArray(callout?.numbers) && callout.numbers.length > 0) {
    return `[${callout.numbers.join(", ")}]`;
  }
  return `[${index + 1}]`;
}
