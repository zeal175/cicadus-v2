import { describe, it, expect, beforeAll, vi } from "vitest";
import { GeminiValidator } from "../geminiValidator.js";

beforeAll(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("GeminiValidator.buildBatchPrompt / buildSimplifiedPrompt", () => {
  const v = new GeminiValidator("test-key-unused");

  it("batch prompt uses the body window and omits the bibliography line", () => {
    const intro = "We apply the method [1] in this study. " + "INTRO ".repeat(1500);
    const tail =
      "\nReferences\n[1] Key ref at end. Barrio-Hernandez Nature 622, 637–645 (2023).";
    const pdf = intro + tail;
    const prompt = v.buildBatchPrompt(pdf, [
      { title: "T", authors: ["A"], year: 2020, citationMarker: "[1]" },
    ]);
    expect(prompt).toContain("We apply the method");
    expect(prompt).toContain("citingQuote");
    expect(prompt).not.toContain("Key ref at end");
    expect(prompt).not.toContain("637–645");
    expect(prompt).not.toContain("Actual author");
    expect(prompt).not.toContain("extract URL");
    expect(prompt).not.toContain("Find the URL");
  });

  it("single prompt includes marker window and citingQuote field", () => {
    const pdf = "PAD ".repeat(400) + "See [4] below. " + "END ".repeat(200);
    const prompt = v.buildSimplifiedPrompt(pdf, {
      title: "X",
      authors: ["Y"],
      year: 2021,
      citationMarker: "[4]",
    });
    expect(prompt).toContain("[4]");
    expect(prompt).toContain("citingQuote");
    expect(prompt).not.toContain("Actual author");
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

  it("pattern context skips bibliography hits", () => {
    const body = "We use [61] to cluster predicted structures. ";
    const pdf =
      body +
      "PAD ".repeat(800) +
      "\nReferences\n[61] Barrio-Hernandez I. Nature 622, 637–645 (2023).";
    const enhanced = v.enhanceCitationsWithPatterns(pdf, [
      { citationMarker: "[61]", title: "X" },
    ]);
    expect(enhanced[0].hasPatternMatch).toBe(true);
    expect(enhanced[0].patternContext).toContain("cluster predicted");
    expect(enhanced[0].patternContext).not.toContain("637–645");
  });

  it("keeps extractor title/URL and stores citingQuote", () => {
    const parsed = v.parseBatchResponse(
      JSON.stringify({
        citations: [
          {
            relationshipType: "methodology",
            reason:
              "The paper uses this clustering approach in the methods section.",
            citingQuote: "We apply clustering [61] to predicted structures.",
            section: "methods",
            author: "HACKED",
            title: "HACKED TITLE",
            url: "https://evil.example",
          },
        ],
      }),
      [
        {
          title: "Real Title",
          authors: ["Real Author"],
          url: "https://doi.org/10.example/x",
        },
      ]
    );
    expect(parsed[0].title).toBe("Real Title");
    expect(parsed[0].author).toBe("Real Author");
    expect(parsed[0].url).toBe("https://doi.org/10.example/x");
    expect(parsed[0].citingQuote).toContain("We apply clustering");
    expect(parsed[0].relationshipType).toBe("methodology");
  });
});
