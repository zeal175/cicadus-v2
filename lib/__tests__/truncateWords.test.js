import { describe, it, expect } from "vitest"
import { truncateWords, SNAPSHOT_MAX_WORDS } from "../utils/truncateWords.js"

describe("truncateWords", () => {
  it("returns empty for null/empty", () => {
    expect(truncateWords(null)).toBe("")
    expect(truncateWords("")).toBe("")
  })

  it("returns unchanged when under cap", () => {
    expect(truncateWords("one two three")).toBe("one two three")
  })

  it("truncates with ellipsis when over cap", () => {
    const words = Array.from({ length: SNAPSHOT_MAX_WORDS + 5 }, (_, i) => `w${i}`).join(" ")
    const out = truncateWords(words)
    expect(out.endsWith("…")).toBe(true)
    const noEllipsis = out.replace(/…$/, "").trim()
    expect(noEllipsis.split(/\s+/).filter(Boolean).length).toBe(SNAPSHOT_MAX_WORDS)
  })
})
