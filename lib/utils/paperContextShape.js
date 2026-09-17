/**
 * Normalize citation context for UI: API often sends a plain string;
 * sidebar expects { text, ... }.
 * Context is always from the **citing paper** (parent PDF body), not the cited work's abstract.
 */

import { displayText } from "./displayText.js"

export const CITING_PAPER_CONTEXT_SOURCE = 'citing_paper'

/**
 * @param {unknown} raw - string | { text?, rawText?, ... } | null
 * @returns {null | { text: string, callout?: string, confidence?: number, type?: string, source: string, rawText?: string|null, position?: unknown }}
 */
export function normalizePaperContext(raw) {
  if (raw == null || raw === '') return null

  if (typeof raw === 'string') {
    const t = raw.trim()
    if (!t) return null
    return {
      text: t,
      source: CITING_PAPER_CONTEXT_SOURCE,
    }
  }

  if (typeof raw === 'object') {
    const textFrom = displayText(raw.text, "") || displayText(raw.rawText, "")
    const trimmed = textFrom.trim()
    const callout = displayText(raw.callout, "") || undefined
    if (!trimmed && !callout) return null

    return {
      ...raw,
      text: trimmed || textFrom,
      source: raw.source || CITING_PAPER_CONTEXT_SOURCE,
      callout: callout || undefined,
      confidence:
        typeof raw.confidence === 'number'
          ? raw.confidence
          : raw.contextConfidence != null
            ? Number(raw.contextConfidence)
            : undefined,
      type: raw.type || raw.contextType || 'extracted',
      rawText: raw.rawText != null ? raw.rawText : null,
    }
  }

  return null
}

/**
 * Flatten nested relationship objects and collect all text fields the model may use.
 * @param {unknown} rel
 * @returns {null | { type: string, description: string, reason: string, evidence: string, keyPoints: string[], score: number|null, confidenceReason: string, method?: string }}
 */
export function getRelationshipDisplayFields(rel) {
  if (rel == null || typeof rel !== 'object') return null

  const r = rel.relationship && typeof rel.relationship === 'object' ? rel.relationship : rel

  const type = displayText(r.type, "unknown") || "unknown"
  const description =
    displayText(r.description, "") || displayText(r.relationshipDescription, "")
  const reason =
    displayText(r.reason, "") ||
    displayText(r.reasoning, "") ||
    displayText(r.geminiReason, "")

  const evidence = displayText(r.evidence, "")

  let keyPoints = []
  if (Array.isArray(r.key_points)) {
    keyPoints = r.key_points.map((x) => displayText(x, "")).filter(Boolean)
  } else if (Array.isArray(r.keyPoints)) {
    keyPoints = r.keyPoints.map((x) => displayText(x, "")).filter(Boolean)
  }

  let score = null
  let confidenceReason = ''
  const c = r.confidence
  if (c != null && typeof c === 'object') {
    if (typeof c.score === 'number' && !Number.isNaN(c.score)) score = c.score
    else if (typeof c.score === 'string') {
      const n = parseFloat(c.score)
      if (!Number.isNaN(n)) score = n
    }
    if (typeof c.reason === 'string') confidenceReason = c.reason.trim()
    else confidenceReason = displayText(c.reason, "")
  } else if (typeof c === 'number' && !Number.isNaN(c)) {
    score = c
  }

  return {
    type,
    description: description.trim(),
    reason: reason.trim(),
    evidence,
    keyPoints,
    score,
    confidenceReason,
    method: typeof r.method === 'string' ? r.method : undefined,
  }
}
