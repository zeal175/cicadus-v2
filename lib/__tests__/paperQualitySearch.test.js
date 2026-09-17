import { describe, it, expect } from "vitest";
import {
  inferPublisher,
  formatPaperProvenanceLabel,
  getPaperJournalName,
} from "../paper_search/publisherUtils.js";
import { buildScopusQuery } from "../paper_search/scopus.js";

describe("inferPublisher", () => {
  it("does not treat Scopus as Elsevier", () => {
    const result = inferPublisher({
      source: "scopus",
      title: "An IEEE paper found via Scopus",
      venue: "IEEE Transactions on Pattern Analysis and Machine Intelligence",
    });
    expect(result.publisherFamily).not.toBe("elsevier");
    expect(result.publisher).not.toBe("Elsevier");
  });

  it("keeps Crossref/OpenAlex publisher names", () => {
    expect(inferPublisher({ publisher: "Wiley" }).publisher).toBe("Wiley");
  });

  it("still infers Springer Nature from DOI prefixes", () => {
    expect(inferPublisher({ doi: "10.1007/s11263-020-01234-5" })).toMatchObject({
      publisher: "Springer Nature",
      publisherFamily: "springer",
    });
  });
});

describe("formatPaperProvenanceLabel", () => {
  it("renders publisher and quartile without a discovery-source suffix", () => {
    expect(
      formatPaperProvenanceLabel({
        publisher: "Springer Nature",
        quartile: "Q1",
        source: "citation_network",
      })
    ).toBe("Springer Nature · Q1");
  });
});

describe("getPaperJournalName", () => {
  it("keeps journal name distinct from publisher", () => {
    expect(
      getPaperJournalName({
        venue: "Communications Chemistry",
        publisher: "Springer Nature",
      })
    ).toBe("Communications Chemistry");
  });
});

describe("buildScopusQuery", () => {
  it("quotes multi-word phrases instead of splitting them", () => {
    const query = buildScopusQuery("machine learning for protein folding");
    expect(query).toContain('TITLE-ABS-KEY("machine learning")');
    expect(query).toContain('TITLE-ABS-KEY("protein folding")');
    expect(query).not.toMatch(/TITLE-ABS-KEY\(machine\)/);
  });
});
