import { describe, expect, it } from "vitest";
import {
  applyUnavailableInTextUsage,
  citationHasProductReasoning,
  citationsMissingProductReasoning,
  IN_TEXT_USAGE_UNAVAILABLE,
  isVagueRelationshipReason,
  VAGUE_REASON_RETRY_BATCH_SIZE,
} from "../citationRelationshipGuarantee.js";

const BARRIO_VAGUE_REASON =
  "Cited as [61] in the paper text as 'Barrio-Hernandez I, Yeo J, Jänes J, Wein T, Varadi M, Velankar S, Beltrao P & Steinegger M. Clustering predicted structures at the scale of the known protein universe. Nature 622, 637–645 (2023)'. This citation details a methodology for clustering predicted structures and is likely relevant to the paper's computational approach.";

const BARRIO_TITLE =
  "Clustering predicted structures at the scale of the known protein universe";

describe("isVagueRelationshipReason", () => {
  it("flags the Barrio-Hernandez bibliography-paraphrase screenshot text", () => {
    expect(
      isVagueRelationshipReason(BARRIO_VAGUE_REASON, { title: BARRIO_TITLE })
    ).toBe(true);
  });

  it("accepts a grounded in-text usage reason", () => {
    expect(
      isVagueRelationshipReason(
        "The authors apply this clustering method in Methods to group AlphaFold models before comparison.",
        { title: BARRIO_TITLE }
      )
    ).toBe(false);
  });

  it("does not treat the honest unavailable line as vague", () => {
    expect(isVagueRelationshipReason(IN_TEXT_USAGE_UNAVAILABLE)).toBe(false);
  });
});

describe("citationHasProductReasoning", () => {
  it("rejects bibliography stubs without Gemini reasoning", () => {
    expect(
      citationHasProductReasoning({
        title: "KaiABC",
        relationship: { type: "reference", confidence: 0.6 },
      })
    ).toBe(false);
    expect(
      citationHasProductReasoning({
        relationship: {
          type: "unknown",
          description: "Citation extracted using new pipeline",
          method: "new_pipeline",
        },
      })
    ).toBe(false);
    expect(
      citationHasProductReasoning({
        relationship: {
          type: "unknown",
          description: "Processing failed: Request failed with status code 429",
          method: "fallback",
        },
      })
    ).toBe(false);
  });

  it("rejects vague Gemini text even when method is gemini_analysis", () => {
    expect(
      citationHasProductReasoning({
        title: BARRIO_TITLE,
        relationship: {
          type: "methodology",
          description: BARRIO_VAGUE_REASON,
          method: "gemini_analysis",
          reasoning: BARRIO_VAGUE_REASON,
        },
      })
    ).toBe(false);
  });

  it("accepts Gemini relationship analysis", () => {
    expect(
      citationHasProductReasoning({
        relationship: {
          type: "background",
          description:
            "Cited in the introduction to establish circadian clock genes in cyanobacteria as prior art.",
          method: "gemini_analysis",
          reasoning:
            "Cited in the introduction to establish circadian clock genes in cyanobacteria as prior art.",
        },
      })
    ).toBe(true);
  });

  it("lists nodes that still need reasoning", () => {
    const missing = citationsMissingProductReasoning([
      {
        title: "A",
        relationship: {
          type: "critique",
          description:
            "The paper challenges this method’s assumption of a single native fold.",
          method: "gemini_analysis",
        },
      },
      { title: "B", relationship: { type: "reference", confidence: 0.6 } },
    ]);
    expect(missing).toHaveLength(1);
    expect(missing[0].title).toBe("B");
  });

  it("keeps the type after replacing a vague reason with an honest line", () => {
    const patched = applyUnavailableInTextUsage({
      title: BARRIO_TITLE,
      citingQuote: "Nature 622, 637–645 (2023)",
      relationship: {
        type: "methodology",
        description: BARRIO_VAGUE_REASON,
        method: "gemini_analysis",
        evidence: "Barrio-Hernandez I. Nature 622, 637–645 (2023).",
        keyPoints: ["likely relevant"],
      },
    });
    expect(patched.relationship.type).toBe("methodology");
    expect(patched.relationship.description).toBe(IN_TEXT_USAGE_UNAVAILABLE);
    expect(patched.relationship.evidence).toBe("");
    expect(patched.citingQuote).toBe("");
    expect(citationHasProductReasoning(patched)).toBe(true);
  });

  it("caps the extra vague retry at one batch of 15", () => {
    expect(VAGUE_REASON_RETRY_BATCH_SIZE).toBe(15);
  });
});
