import { describe, it, expect } from "vitest"
import { buildRootPaperInsights } from "../utils/rootPaperInsights.js"

describe("buildRootPaperInsights", () => {
  it("prefers paperKnowledgeBase and does not append citation cross-check", () => {
    const kb = {
      overview: "We built X and measured Y in cells.",
      values: "- Useful for labs doing Z.",
    }
    const out = buildRootPaperInsights(
      [
        {
          context: {
            text:
              "This longer passage from the citing paper is used to verify snapshot behavior.",
          },
          relationship: { type: "methodology" },
        },
      ],
      { paperKnowledgeBase: kb, title: "T", abstract: "ignored" }
    )
    expect(out.overview).toBe(kb.overview)
    expect(out.values).toContain("Useful for labs")
    expect(out.values).not.toContain("Citation cross-check")
    expect(out.values).not.toContain("---")
    expect(out.values).not.toContain("How refs are used")
  })

  it("falls back when no KB without long in-text quote blocks", () => {
    const out = buildRootPaperInsights(
      [
        {
          context: { text: "Longer passage from the citing paper body for context." },
          relationship: { type: "background", confidence: { score: 0.8 } },
        },
      ],
      {}
    )
    expect(out.overview).toContain("full PDF")
    expect(out.values).not.toContain("In-text passages")
    expect(out.values).not.toContain("How refs are used in-text")
  })

  it("coerces object-shaped paperKnowledgeBase fields", () => {
    const out = buildRootPaperInsights([], {
      paperKnowledgeBase: {
        overview: { text: "We built X and measured Y in cells." },
        values: { _: "- Useful for labs doing Z." },
      },
    })
    expect(out.overview).toContain("We built X")
    expect(out.values).toContain("Useful for labs")
  })

  it("empty-tree placeholder does not blame a missing Gemini key", () => {
    const out = buildRootPaperInsights([], {})
    expect(out.overview.toLowerCase()).not.toContain("gemini")
    expect(out.overview).toContain("full text")
  })
})
