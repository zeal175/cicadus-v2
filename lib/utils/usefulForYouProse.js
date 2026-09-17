/**
 * "Useful for you" field: store and display as foresighter-style prose (sentences),
 * not bullet lists. Shared by `paperKnowledgeBase` (server) and sidebar (client).
 */

import { displayText } from "./displayText.js"

/** Normalize stored text to a single prose block; flatten legacy bullets / ", - " glitches. */
export function normalizeUsefulForYouProse(values) {
  let out =
    typeof values === "string" ? values.trim() : displayText(values, "", { collapse: false })
  if (!out) return ""
  const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const isBulletLine = (l) =>
    /^-\s/.test(l) || /^[•*]\s/.test(l) || /^\d+[.)]\s/.test(l)
  if (lines.length >= 2 && lines.every(isBulletLine)) {
    const parts = lines
      .map((l) =>
        l
          .replace(/^-\s+/, "")
          .replace(/^[•*]\s+/, "")
          .replace(/^\d+[.)]\s+/, "")
          .trim()
      )
      .filter(Boolean)
    if (parts.length) {
      out = parts.join(" — ")
      if (!/[.!?]$/.test(out)) out += "."
    }
  } else {
    out = lines.join(" ").replace(/\s+/g, " ").trim()
  }
  out = out.replace(/,\s*-\s*/g, ", ")
  return out
}

/** Extra client-side cleanup before render (same rules; safe to run twice). */
export function formatUsefulForYouForDisplay(text) {
  return normalizeUsefulForYouProse(text)
}
