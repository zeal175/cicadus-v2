import { describe, it, expect } from "vitest";
import {
  extractDoiFromPaper,
  extractArxivIdFromPaper,
  extractSemanticScholarIdFromPaper,
  titlesLikelySamePaper,
  getVisualizationIdentifiers,
} from "../paperIdResolver.js";

describe("visualization identifiers", () => {
  it("extracts DOI from doi.org links", () => {
    expect(
      extractDoiFromPaper({
        url: "https://doi.org/10.1038/s42004-026-01940-9",
      })
    ).toBe("10.1038/s42004-026-01940-9");
  });

  it("extracts Semantic Scholar IDs from paper URLs", () => {
    expect(
      extractSemanticScholarIdFromPaper({
        link: "https://www.semanticscholar.org/paper/Disentangling-coevolutionary-constraints/dc8c22319cc4",
      })
    ).toBe("dc8c22319cc4");
  });

  it("does not treat two protein papers as the same title", () => {
    expect(
      titlesLikelySamePaper(
        "Disentangling coevolutionary constraints for modeling protein conformations",
        "Mass Balance Approximation of Unfolding Improves Potential-Like Methods for Protein Stability Predictions"
      )
    ).toBe(false);
  });

  it("prefers DOI as the visualization paperId", () => {
    const ids = getVisualizationIdentifiers({
      title: "Disentangling coevolutionary constraints for modeling protein conformations",
      doi: "10.1038/s42004-026-01940-9",
      url: "https://www.semanticscholar.org/paper/foo/dc8c22319cc4",
    });
    expect(ids.paperId).toBe("10.1038/s42004-026-01940-9");
    expect(ids.doi).toBe("10.1038/s42004-026-01940-9");
  });
});
