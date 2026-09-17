/**
 * Root "Paper snapshot": prefers AI snapshot from PDF (`paperKnowledgeBase`: overview + values),
 * then short fallback copy when notes are missing. Does not duplicate the abstract.
 *
 * Generation uses an in-memory cheat sheet before composing overview/values; only the final
 * strings are persisted on the job. Both overview and "Useful for you" are capped to ~60 words
 * for display (see `truncateWords`).
 */

import { displayText } from "./displayText.js"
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

  if (kb && typeof kb === "object") {
    const overview = displayText(kb.overview, "", { collapse: false })
    const baseValues = displayText(kb.values, "", { collapse: false })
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
        "Reading notes from the full text are not ready yet. A short take on what this paper contributes will appear here."
      ),
      values: truncateWords(
        "Useful points and terms will show here once notes are generated from the PDF."
      ),
    }
  }

  return {
    overview: truncateWords(
      "Notes from the full PDF are not stored for this paper yet. Citation relationships still describe how references connect here."
    ),
    values: truncateWords(
      "Citation relationships below still show how this work uses its references."
    ),
  }
}
