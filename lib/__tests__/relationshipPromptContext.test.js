import { describe, it, expect } from "vitest";
import {
  buildBatchPaperContext,
  buildSinglePaperContext,
  collectInTextWindows,
  looksLikeBibliographySpan,
  sanitizeCitingQuote,
} from "../relationshipPromptContext.js";

describe("looksLikeBibliographySpan / sanitizeCitingQuote", () => {
  it("detects Nature volume/pages bibliography lines", () => {
    const line =
      "Barrio-Hernandez I. et al. Clustering predicted structures at the scale of the known protein universe. Nature 622, 637–645 (2023).";
    expect(looksLikeBibliographySpan(line)).toBe(true);
    expect(sanitizeCitingQuote(line)).toBe("");
  });

  it("keeps a real in-text sentence", () => {
    const quote = "We apply clustering [61] to predicted structures from AlphaFold.";
    expect(looksLikeBibliographySpan(quote)).toBe(false);
    expect(sanitizeCitingQuote(quote)).toBe(quote);
  });
});

describe("buildBatchPaperContext", () => {
  it("returns empty for invalid pdfText", () => {
    expect(buildBatchPaperContext(null, [])).toBe("");
    expect(buildBatchPaperContext("", [])).toBe("");
  });

  it("includes the in-text window and omits the bibliography line", () => {
    const body = "We follow clustering [1] on predicted structures. ";
    const pad = "A".repeat(2500);
    const refs =
      "\nReferences\n[1] Barrio-Hernandez I. et al. Nature 622, 637–645 (2023).";
    const out = buildBatchPaperContext(body + pad + refs, [
      { citationMarker: "[1]" },
    ]);
    expect(out).toContain("We follow clustering");
    expect(out).toContain("[citation_window]");
    expect(out).not.toContain("637–645");
    expect(out).not.toContain("[end_of_paper_and_references]");
  });

  it("adds window around citationMarker", () => {
    const pdf = "x".repeat(200) + " work [7] for eval " + "y".repeat(200);
    const out = buildBatchPaperContext(pdf, [{ citationMarker: "[7]" }], {
      windowHalf: 30,
      maxTotalChars: 50000,
    });
    expect(out).toContain("[citation_window]");
    expect(out).toContain("work");
  });

  it("uses extractor context when marker is absent from the body", () => {
    const pdf = "Z".repeat(500);
    const out = buildBatchPaperContext(
      pdf,
      [{ citationMarker: "[99]", context: "Enough context here. ".repeat(8) }],
      { maxTotalChars: 10000 }
    );
    expect(out).toContain("Enough context here");
  });

  it("truncates at maxTotalChars", () => {
    const pdf = "We cite [1] in this sentence. ".repeat(2000);
    const out = buildBatchPaperContext(
      pdf,
      Array.from({ length: 8 }, () => ({ citationMarker: "[1]" })),
      { maxTotalChars: 500 }
    );
    expect(out.length).toBeLessThanOrEqual(520);
    expect(out).toContain("...[truncated]");
  });
});

describe("collectInTextWindows", () => {
  it("skips [n] hits after the References heading", () => {
    const body = "Prior work [61] showed clustering works. ";
    const pdf =
      body +
      "B".repeat(2000) +
      "\nReferences\n[61] Barrio-Hernandez I. Nature 622, 637–645 (2023).";
    const windows = collectInTextWindows(pdf, { citationMarker: "[61]" });
    expect(windows.length).toBeGreaterThan(0);
    expect(windows.some((w) => w.text.includes("Prior work"))).toBe(true);
    expect(windows.every((w) => !w.text.includes("637–645"))).toBe(true);
  });
});

describe("buildSinglePaperContext", () => {
  it("matches batch with one citation when window options match", () => {
    const pdf = "A".repeat(800) + " see [1] here END";
    const c = { citationMarker: "[1]" };
    const opts = { maxTotalChars: 5000, windowHalf: 200 };
    expect(buildSinglePaperContext(pdf, c, opts)).toBe(
      buildBatchPaperContext(pdf, [c], {
        ...opts,
        maxWindowsPerCitation: 3,
      })
    );
  });
});
