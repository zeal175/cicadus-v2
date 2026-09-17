import { describe, it, expect } from "vitest";
import {
  getCitationTreeFromJobResult,
  getPaperKnowledgeFromJobResult,
  hasValidPaperKnowledgeBase,
  isCitationJobUuid,
  mergeCitationTreeWithJobResult,
  resolveCitationMarker,
} from "../citationTreePayload.js";

describe("getCitationTreeFromJobResult", () => {
  it("returns null for null/undefined/non-object", () => {
    expect(getCitationTreeFromJobResult(null)).toBeNull();
    expect(getCitationTreeFromJobResult(undefined)).toBeNull();
    expect(getCitationTreeFromJobResult("x")).toBeNull();
  });

  it("prefers citationTree over tree when both exist", () => {
    const preferred = { id: "a", title: "from citationTree" };
    const legacy = { id: "b", title: "from tree" };
    expect(
      getCitationTreeFromJobResult({ citationTree: preferred, tree: legacy })
    ).toBe(preferred);
  });

  it("falls back to tree when citationTree missing", () => {
    const legacy = { id: "job-1", children: [] };
    expect(getCitationTreeFromJobResult({ tree: legacy })).toBe(legacy);
  });

  it("returns null when keys exist but are not objects", () => {
    expect(getCitationTreeFromJobResult({ citationTree: "bad" })).toBeNull();
    expect(getCitationTreeFromJobResult({ tree: 42 })).toBeNull();
  });

  it("handles empty result object", () => {
    expect(getCitationTreeFromJobResult({})).toBeNull();
  });
});

describe("getPaperKnowledgeFromJobResult", () => {
  it("returns null when missing or invalid", () => {
    expect(getPaperKnowledgeFromJobResult(null)).toBeNull();
    expect(getPaperKnowledgeFromJobResult({})).toBeNull();
    expect(getPaperKnowledgeFromJobResult({ paperKnowledgeBase: {} })).toBeNull();
  });

  it("returns KB when overview and values are strings", () => {
    const kb = { overview: "A", values: "B", source: "test" };
    expect(getPaperKnowledgeFromJobResult({ paperKnowledgeBase: kb })).toEqual(kb);
  });

  it("coerces object-shaped overview/values into strings", () => {
    expect(
      getPaperKnowledgeFromJobResult({
        paperKnowledgeBase: { overview: { text: "A" }, values: { _: "B" }, source: "xml" },
      })
    ).toEqual({ overview: "A", values: "B", source: "xml" });
    expect(
      hasValidPaperKnowledgeBase({
        paperKnowledgeBase: { overview: { text: "A" }, values: ["- b"] },
      })
    ).toBe(true);
  });
});

describe("isCitationJobUuid", () => {
  it("accepts lowercase UUID", () => {
    expect(
      isCitationJobUuid("61e59de4-93f5-4c20-86f3-8e213135a768")
    ).toBe(true);
  });

  it("rejects arxiv id and tree ids", () => {
    expect(isCitationJobUuid("2502.12675")).toBe(false);
    expect(isCitationJobUuid("pdf_123_abc")).toBe(false);
    expect(isCitationJobUuid(null)).toBe(false);
  });
});

describe("hasValidPaperKnowledgeBase", () => {
  it("false when missing or empty strings", () => {
    expect(hasValidPaperKnowledgeBase(null)).toBe(false);
    expect(hasValidPaperKnowledgeBase({})).toBe(false);
    expect(
      hasValidPaperKnowledgeBase({
        paperKnowledgeBase: { overview: "", values: "- x" },
      })
    ).toBe(false);
    expect(
      hasValidPaperKnowledgeBase({
        paperKnowledgeBase: { overview: "a", values: "   " },
      })
    ).toBe(false);
  });

  it("true when overview and values are non-empty", () => {
    expect(
      hasValidPaperKnowledgeBase({
        paperKnowledgeBase: { overview: "A", values: "- b" },
      })
    ).toBe(true);
  });
});

describe("mergeCitationTreeWithJobResult", () => {
  it("returns null when result missing or no tree", () => {
    expect(mergeCitationTreeWithJobResult(null)).toBeNull();
    expect(mergeCitationTreeWithJobResult({})).toBeNull();
    expect(mergeCitationTreeWithJobResult({ paperKnowledgeBase: { overview: "a", values: "b" } })).toBeNull();
  });

  it("returns tree copy without KB when paperKnowledgeBase invalid", () => {
    const tree = { id: "pdf_x", title: "T" };
    expect(mergeCitationTreeWithJobResult({ citationTree: tree })).toEqual(tree);
  });

  it("merges valid paperKnowledgeBase onto citationTree", () => {
    const tree = { id: "pdf_x", title: "T" };
    const kb = { overview: "ov", values: "val" };
    expect(
      mergeCitationTreeWithJobResult({
        citationTree: tree,
        paperKnowledgeBase: kb,
      })
    ).toEqual({ ...tree, paperKnowledgeBase: kb });
  });

  it("uses tree key when citationTree absent", () => {
    const tree = { id: "legacy", children: [] };
    const kb = { overview: "o", values: "v" };
    expect(
      mergeCitationTreeWithJobResult({ tree, paperKnowledgeBase: kb })
    ).toEqual({ ...tree, paperKnowledgeBase: kb });
  });
});

describe("resolveCitationMarker", () => {
  it("uses callout.text when present", () => {
    expect(
      resolveCitationMarker({ callout: { text: "(Smith, 2019)" } }, 0)
    ).toBe("(Smith, 2019)");
  });

  it("trims callout text", () => {
    expect(resolveCitationMarker({ callout: { text: "  [3]  " } }, 2)).toBe("[3]");
  });

  it("uses callout.numbers when no text", () => {
    expect(
      resolveCitationMarker({ callout: { numbers: [1, 3] } }, 0)
    ).toBe("[1, 3]");
  });

  it("falls back to [index+1]", () => {
    expect(resolveCitationMarker({ callout: {} }, 4)).toBe("[5]");
    expect(resolveCitationMarker({}, 0)).toBe("[1]");
  });

  it("edge: empty callout.text falls through to fallback", () => {
    expect(resolveCitationMarker({ callout: { text: "   " } }, 1)).toBe("[2]");
  });
});
