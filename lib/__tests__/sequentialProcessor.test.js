import { describe, expect, it, beforeAll, vi } from "vitest";
import { SequentialCitationProcessor } from "../sequentialProcessor.js";

beforeAll(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("SequentialCitationProcessor.createResultFromEnrichedCitation", () => {
  const processor = new SequentialCitationProcessor("test-key-unused");

  it("stores citingQuote as evidence and keyPoints from the quote, not the AI reason", () => {
    const result = processor.createResultFromEnrichedCitation(
      { title: "Clustering predicted structures", authors: ["Barrio-Hernandez"] },
      {
        title: "Clustering predicted structures",
        author: "Barrio-Hernandez",
        relationshipType: "methodology",
        reason:
          "The paper borrows this clustering pipeline for large-scale structure comparison.",
        citingQuote:
          "We apply clustering [61] to predicted structures from AlphaFold.",
      },
      null
    );

    expect(result.relationship.evidence).toBe(
      "We apply clustering [61] to predicted structures from AlphaFold."
    );
    expect(result.relationship.keyPoints.join(" ")).toContain(
      "We apply clustering [61]"
    );
    expect(result.relationship.keyPoints.join(" ")).not.toContain(
      "borrows this clustering pipeline"
    );
    expect(result.context).toContain("We apply clustering [61]");
  });

  it("prefers extractor context when present and still uses the quote as evidence", () => {
    const result = processor.createResultFromEnrichedCitation(
      {
        title: "T",
        authors: ["A"],
        context: "Earlier we compared folding rates [3] against this baseline.",
      },
      {
        title: "T",
        author: "A",
        relationshipType: "comparison",
        reason: "Used as a comparison baseline in Results.",
        citingQuote: "Folding rates [3] were slower than the new model.",
      },
      null
    );

    expect(result.context).toContain("compared folding rates");
    expect(result.relationship.evidence).toContain("Folding rates [3]");
  });
});
