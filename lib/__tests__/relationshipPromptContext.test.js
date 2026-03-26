import { describe, it, expect } from "vitest";
import {
  buildBatchPaperContext,
  buildSinglePaperContext,
} from "../relationshipPromptContext.js";

describe("buildBatchPaperContext", () => {
  it("returns empty for invalid pdfText", () => {
    expect(buildBatchPaperContext(null, [])).toBe("");
    expect(buildBatchPaperContext("", [])).toBe("");
  });

  it("includes reference tail", () => {
    const pdf = "A".repeat(4000) + "REFERENCES\n[1] Doe. 2020.";
    const out = buildBatchPaperContext(pdf, [], { tailChars: 200 });
    expect(out).toContain("REFERENCES");
    expect(out).toContain("[1]");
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

  it("uses extracted_context when marker absent", () => {
    const pdf = "Z".repeat(500);
    const out = buildBatchPaperContext(
      pdf,
      [{ citationMarker: "[99]", context: "Enough context here. ".repeat(8) }],
      { maxTotalChars: 10000 }
    );
    expect(out).toContain("[extracted_context]");
  });

  it("truncates at maxTotalChars", () => {
    const pdf = "Q".repeat(60000);
    const out = buildBatchPaperContext(pdf, [], { maxTotalChars: 500 });
    expect(out.length).toBeLessThanOrEqual(520);
    expect(out).toContain("...[truncated]");
  });
});

describe("buildSinglePaperContext", () => {
  it("matches batch with one citation", () => {
    const pdf = "A".repeat(800) + " END";
    const c = { citationMarker: "[1]" };
    expect(buildSinglePaperContext(pdf, c, { maxTotalChars: 5000 })).toBe(
      buildBatchPaperContext(pdf, [c], { maxTotalChars: 5000 })
    );
  });
});
