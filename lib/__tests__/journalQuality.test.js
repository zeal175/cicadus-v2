import { describe, it, expect, afterEach } from "vitest";
import {
  normalizeIssn,
  formatIssn,
  lookupJournal,
  enrichPaperJournalQuality,
  passesJournalQualityGate,
  applyJournalQualityGate,
  setJournalIndexForTests,
} from "../paper_search/journalQuality.js";

describe("journalQuality", () => {
  afterEach(() => {
    setJournalIndexForTests(null);
  });

  it("normalizes ISSNs with or without hyphens", () => {
    expect(normalizeIssn("0028-0836")).toBe("00280836");
    expect(normalizeIssn("00280836")).toBe("00280836");
    expect(formatIssn("00280836")).toBe("0028-0836");
  });

  it("looks up Nature as Q1 by ISSN", () => {
    const match = lookupJournal({ issn: "0028-0836" });
    expect(match).toMatchObject({
      quartile: "Q1",
      scopusIndexed: true,
      matchedBy: "issn",
    });
  });

  it("looks up Nature as Q1 by venue title", () => {
    const match = lookupJournal({ venue: "Nature" });
    expect(match?.quartile).toBe("Q1");
    expect(match?.matchedBy).toBe("title");
  });

  it("requires Scopus index, quartile, and publisher", () => {
    setJournalIndexForTests({
      year: 2024,
      issn: { "12345678": "Q2" },
      title: {},
    });

    const enriched = enrichPaperJournalQuality({
      title: "A ranked paper",
      issn: "1234-5678",
      publisher: "Wiley",
      source: "crossref",
    });

    expect(enriched.quartile).toBe("Q2");
    expect(enriched.scopusIndexed).toBe(true);
    expect(passesJournalQualityGate(enriched)).toBe(true);
    expect(passesJournalQualityGate({ ...enriched, publisher: null })).toBe(false);
    expect(passesJournalQualityGate({ ...enriched, quartile: null })).toBe(false);
    expect(passesJournalQualityGate({ ...enriched, quartile: null }, { requireQuartile: false })).toBe(true);
  });

  it("relaxes only the quartile requirement when nothing survives the strict gate", () => {
    setJournalIndexForTests({ issn: {}, title: {} });
    const papers = [
      {
        title: "Scopus paper without quartile",
        source: "scopus",
        scopusId: "S123",
        publisher: "IEEE",
        scopusIndexed: true,
      },
      {
        title: "Unmatched preprint",
        source: "arxiv",
        publisher: null,
      },
    ];

    const gated = applyJournalQualityGate(papers);
    expect(gated.relaxed).toBe(true);
    expect(gated.papers).toHaveLength(1);
    expect(gated.papers[0].title).toBe("Scopus paper without quartile");
  });

  it("does not reintroduce unmatched preprints in the fallback", () => {
    const gated = applyJournalQualityGate([
      { title: "Preprint", source: "arxiv", publisher: "arXiv" },
    ]);
    expect(gated.papers).toHaveLength(0);
  });
});
