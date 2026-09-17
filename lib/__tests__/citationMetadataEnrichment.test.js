import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("axios", () => ({
  default: {
    get: vi.fn(),
  },
}));

import axios from "axios";
import {
  normalizeDoi,
  extractFirstDoiFromText,
  enrichSingleCitationRecord,
  titleFromCrossrefReference,
  mapCrossrefReference,
} from "../citationMetadataEnrichment.js";

describe("citationMetadataEnrichment", () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockReset();
  });

  it("normalizeDoi strips doi.org prefix", () => {
    expect(normalizeDoi("https://doi.org/10.1234/abc")).toBe("10.1234/abc");
  });

  it("extractFirstDoiFromText finds DOI", () => {
    expect(
      extractFirstDoiFromText("See https://doi.org/10.1038/s41586-020-1234-x for details")
    ).toBe("10.1038/s41586-020-1234-x");
  });

  it("enriches from Crossref bibliographic match when title + author + year align", async () => {
    const crossrefItem = {
      DOI: "10.1038/nature11422",
      title: ["RNA-guided human genome engineering via Cas9"],
      author: [
        { given: "Le", family: "Cong" },
        { given: "Patrick D", family: "Hsu" },
      ],
      "published-print": { "date-parts": [[2013, 2, 15]] },
      URL: "https://doi.org/10.1038/nature11422",
    };

    vi.mocked(axios.get).mockResolvedValue({
      data: { message: { items: [crossrefItem] } },
    });

    const result = await enrichSingleCitationRecord({
      id: "citation-1",
      title: "Unknown Title",
      authors: ["Cong"],
      year: 2013,
      rawText:
        "Cong, L., Ran, F. A., Cox, D., Lin, S., et al. 2013. RNA-guided human genome engineering via Cas9.",
      doi: "",
      url: "",
      context: "",
      relationship: {},
    });

    expect(result.metadataEnrichment.source).toMatch(/^crossref-/);
    expect(result.title.toLowerCase()).toContain("rna-guided");
    expect(result.doi).toBe("10.1038/nature11422");
    expect(result.year).toBe(2013);
    expect(Array.isArray(result.authors)).toBe(true);
    expect(result.authors.length).toBeGreaterThan(0);
  });

  it("enriches by DOI when present on citation", async () => {
    vi.mocked(axios.get).mockResolvedValue({
      data: {
        message: {
          DOI: "10.1038/nature11422",
          title: ["RNA-guided human genome engineering via Cas9"],
          author: [{ given: "Le", family: "Cong" }],
          "published-print": { "date-parts": [[2013]] },
          URL: "https://doi.org/10.1038/nature11422",
        },
      },
    });

    const result = await enrichSingleCitationRecord({
      id: "c2",
      title: "garbage",
      authors: ["X"],
      year: 2000,
      doi: "10.1038/nature11422",
      rawText: "",
      url: "",
      context: "",
      relationship: {},
    });

    expect(result.metadataEnrichment.source).toBe("crossref-doi");
    expect(result.title.toLowerCase()).toContain("rna-guided");
    expect(result.doi).toBe("10.1038/nature11422");
  });

  it("parses Nature unstructured Crossref references into titles", () => {
    const ref = {
      DOI: "10.1126/science.1158868",
      author: "AG Murzin",
      year: "2008",
      unstructured:
        "Murzin, A. G. Metamorphic proteins. Science 320, 1725–1726 (2008).",
      "journal-title": "Science",
    };
    expect(titleFromCrossrefReference(ref)).toBe("Metamorphic proteins");
    const mapped = mapCrossrefReference(ref, 0);
    expect(mapped.doi).toBe("10.1126/science.1158868");
    expect(mapped.year).toBe(2008);
    expect(mapped.authors).toEqual([{ name: "AG Murzin" }]);
    expect(mapped.title).toBe("Metamorphic proteins");
  });
});
