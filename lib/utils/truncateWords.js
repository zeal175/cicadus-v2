/** Default cap for Paper snapshot Overview + Useful for you (whole block). */
export const SNAPSHOT_MAX_WORDS = 60

/**
 * Trims prose to at most `maxWords` words; adds an ellipsis when truncated.
 * @param {string | null | undefined} text
 * @param {number} [maxWords]
 */
export function truncateWords(text, maxWords = SNAPSHOT_MAX_WORDS) {
  if (text == null || typeof text !== "string") return ""
  const t = text.trim()
  if (!t) return ""
  const words = t.split(/\s+/).filter(Boolean)
  if (words.length <= maxWords) return t
  return `${words.slice(0, maxWords).join(" ")}…`
}
