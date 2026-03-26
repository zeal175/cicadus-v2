import { describe, it, expect, beforeAll, vi } from "vitest";
import { GeminiValidator } from "../geminiValidator.js";

beforeAll(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("GeminiValidator.buildBatchPrompt / buildSimplifiedPrompt", () => {
  const v = new GeminiValidator("test-key-unused");

  it("batch prompt includes document tail (references region)", () => {
    const intro = "INTRO ".repeat(1500);
    const tail = "References\n[1] Key ref at end.";
    const pdf = intro + tail;
    const prompt = v.buildBatchPrompt(pdf, [
      { title: "T", authors: ["A"], year: 2020, citationMarker: "[1]" },
    ]);
    expect(prompt).toContain("Key ref at end");
  });

  it("single prompt includes marker window", () => {
    const pdf = "PAD ".repeat(400) + "See [4] below. " + "END ".repeat(200);
    const prompt = v.buildSimplifiedPrompt(pdf, {
      title: "X",
      authors: ["Y"],
      year: 2021,
      citationMarker: "[4]",
    });
    expect(prompt).toContain("[4]");
  });

  it("does not treat author-year marker as numeric citation id", () => {
    const num = v.extractCitationNumber({
      citationMarker: "[Sannon et al. 2022]",
      id: "citation-12",
      year: 2022,
    });
    expect(num).toBeNull();
  });

  it("parses pure numeric marker as citation id", () => {
    const num = v.extractCitationNumber({
      citationMarker: "[12]",
      id: "citation-12",
    });
    expect(num).toBe("12");
  });
});
