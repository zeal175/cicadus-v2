import { describe, expect, it } from "vitest";
import {
  SEMANTIC_SCHOLAR_CITATION_FIELDS,
  buildSemanticScholarPaperId,
  isModernArxivId,
  stripArxivVersion,
} from "@/lib/paper_search/semanticScholar.js";
import {
  toCitedPaperReferenceFields,
  unwrapSemanticScholarReference,
} from "@/lib/paper_search/semanticScholarReferenceFields.js";

describe("semanticScholar citation helpers", () => {
  it("uses valid citation fields without doi", () => {
    expect(SEMANTIC_SCHOLAR_CITATION_FIELDS).toContain("externalIds");
    expect(SEMANTIC_SCHOLAR_CITATION_FIELDS).not.toContain("doi");
  });

  it("strips arxiv version suffix", () => {
    expect(stripArxivVersion("1706.03762v7")).toBe("1706.03762");
    expect(stripArxivVersion("ARXIV:1810.04805v2")).toBe("1810.04805");
  });

  it("validates modern arxiv ids", () => {
    expect(isModernArxivId("1706.03762")).toBe(true);
    expect(isModernArxivId("9140.7141")).toBe(false);
  });

  it("prefers arxiv when requested", () => {
    expect(
      buildSemanticScholarPaperId({
        doi: "10.18653/v1/2020.findings-emnlp.301",
        arxivId: "1706.03762",
        preferArxiv: true,
      })
    ).toBe("ARXIV:1706.03762");
  });

  it("builds DOI paper id when arxiv not preferred", () => {
    expect(
      buildSemanticScholarPaperId({
        doi: "10.18653/v1/2020.findings-emnlp.301",
        arxivId: "1706.03762",
      })
    ).toBe("DOI:10.18653/v1/2020.findings-emnlp.301");
  });

  it("builds arxiv id from pdf url", () => {
    expect(
      buildSemanticScholarPaperId({
        url: "https://arxiv.org/pdf/1706.03762v1.pdf",
      })
    ).toBe("ARXIV:1706.03762");
  });

  it("prefixes citedPaper fields and maps doi to externalIds", () => {
    const fields = toCitedPaperReferenceFields(
      "paperId,title,abstract,authors,year,url,doi,venue,citationCount"
    );
    expect(fields).toContain("citedPaper.title");
    expect(fields).toContain("citedPaper.externalIds");
    expect(fields).not.toContain("citedPaper.doi");
    expect(fields.split(",").some((f) => f === "doi" || f === "title")).toBe(false);
  });

  it("unwraps citedPaper and copies DOI from externalIds", () => {
    const p = unwrapSemanticScholarReference({
      citedPaper: {
        paperId: "abc",
        title: "Metamorphic proteins",
        externalIds: { DOI: "10.1126/science.1158868" },
      },
    });
    expect(p.title).toBe("Metamorphic proteins");
    expect(p.doi).toBe("10.1126/science.1158868");
  });
});
