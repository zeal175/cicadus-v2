/**
 * Root "Paper snapshot": prefers AI snapshot from PDF (`paperKnowledgeBase`: overview + values),
 * then short fallback copy when notes are missing. Does not duplicate the abstract.
 *
 * Generation uses an in-memory cheat sheet before composing overview/values; only the final
 * strings are persisted on the job. Both overview and "Useful for you" are capped to ~60 words
 * for display (see `truncateWords`).
 */

import { truncateWords } from "./truncateWords.js"

/**
 * @deprecated Kept for parsing legacy job `values` that still contain a `---` appendix.
 * New jobs no longer append citation cross-check text after this separator.
 */
export const ROOT_SNAPSHOT_APPENDIX_SEP = "\n\n---\n\n"

/**
 * @param {Array<object>} childNodes
 * @param {{
 *   title?: string,
 *   abstract?: string,
 *   paperKnowledgeBase?: { overview?: string, values?: string } | null
 * }} parentPaper
 * @returns {null | { overview: string, values: string }}
 */
export function buildRootPaperInsights(childNodes, parentPaper = {}) {
  const nodes = Array.isArray(childNodes) ? childNodes : []
  const kb = parentPaper.paperKnowledgeBase

  if (kb && typeof kb.overview === "string" && typeof kb.values === "string") {
    const overview = kb.overview.trim()
    const baseValues = kb.values.trim()
    if (overview && baseValues) {
      return {
        overview: truncateWords(overview),
        values: truncateWords(baseValues),
      }
    }
  }

  /** Legacy jobs: no reading notes — short placeholder (no long in-text quotes) */
  if (nodes.length === 0) {
    return {
      overview: truncateWords(
        "Reading notes from the PDF are not stored for this job yet. They are saved when processing completes (server needs GEMINI_API_KEY). The overview is a one- or two-line take on what the paper contributes — not the abstract."
      ),
      values: truncateWords(
        "Useful points (values, insights, terms) will appear here after the job stores notes from the full PDF."
      ),
    }
  }

  const overview = truncateWords(
    "Notes from the full PDF were not stored for this job. Re-run processing to capture a short snapshot of strengths and follow-on ideas. Citation relationships below still describe how references connect to this paper."
  )

  let values =
    "Citation relationships add context on how each reference is used. Re-run processing for full-PDF notes."

  if (!values.trim()) {
    values = "Citation relationships will add more context here after processing completes."
  }

  return {
    overview,
    values: truncateWords(values),
  }
}
