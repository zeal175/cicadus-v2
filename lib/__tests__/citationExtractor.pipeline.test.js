import { describe, it, expect, beforeAll, vi } from "vitest";
import { CitationExtractor } from "../citationExtractor.js";

beforeAll(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("CitationExtractor.normalizePDFText / normalizeReferenceLayoutText", () => {
  const ex = new CitationExtractor(null);

  it("merges hyphenation in linear normalize", () => {
    expect(ex.normalizePDFText("foo-\nbar")).toMatch(/foobar/);
  });

  it("keeps newlines in reference layout normalize", () => {
    const t = ex.normalizeReferenceLayoutText("Line one\n\nLine two");
    expect(t).toContain("\n");
  });
});

describe("CitationExtractor.shouldUseNumberedCalloutPatterns", () => {
  const ex = new CitationExtractor(null);

  it("returns false for empty or single reference", () => {
    expect(ex.shouldUseNumberedCalloutPatterns([])).toBe(false);
    expect(ex.shouldUseNumberedCalloutPatterns([{ id: 1, rawText: "[1] A", type: "numbered" }])).toBe(false);
  });

  it("returns true when enough refs look numbered", () => {
    const refs = [
      { id: 1, rawText: "[1] Smith, J. Paper. 2020.", type: "generic" },
      { id: 2, rawText: "[2] Jones, K. Other. 2021.", type: "generic" },
      { id: 3, rawText: "[3] Lee, L. More. 2022.", type: "generic" },
    ];
    expect(ex.shouldUseNumberedCalloutPatterns(refs)).toBe(true);
  });
});

describe("CitationExtractor.detectCallouts + numbered gate", () => {
  const ex = new CitationExtractor(null);

  it("detects [n] when references are predominantly numbered", () => {
    const refs = [
      { id: 1, rawText: "[1] A. Author. Title. 2019.", type: "numbered", authors: [], year: 2019, title: "T" },
      { id: 2, rawText: "[2] B. Author. Title. 2020.", type: "numbered", authors: [], year: 2020, title: "T2" },
      { id: 3, rawText: "[3] C. Author. Title. 2021.", type: "numbered", authors: [], year: 2021, title: "T3" },
    ];
    const text = "Prior work shows X [1] and Y [2, 3] hold.";
    const callouts = ex.detectCallouts(text, refs);
    const bracketed = callouts.filter((c) => c.type === "numbered");
    expect(bracketed.length).toBeGreaterThan(0);
    expect(bracketed.some((c) => c.text.includes("[1]"))).toBe(true);
  });

  it("does not add numbered callouts for APA-style reference list", () => {
    const refs = [
      { id: 1, rawText: "Smith, A. (2019). Title. Journal.", type: "apa", authors: ["Smith"], year: 2019, title: "T" },
      { id: 2, rawText: "Jones, B. (2020). Other. Journal.", type: "apa", authors: ["Jones"], year: 2020, title: "T2" },
    ];
    const text = "See [12] for dimensions (not a citation list case).";
    const callouts = ex.detectCallouts(text, refs);
    const numbered = callouts.filter((c) => c.type === "numbered");
    expect(numbered.length).toBe(0);
  });
});

describe("CitationExtractor.mergeReferencesWithFootnotes", () => {
  const ex = new CitationExtractor(null);

  it("returns primary when no footnote section", () => {
    const primary = [{ id: 1, rawText: "x", authors: [], year: 2020, title: "t" }];
    expect(ex.mergeReferencesWithFootnotes(primary, null)).toBe(primary);
  });

  it("fills from footnotes when primary empty", () => {
    const foot = {
      section:
        "Smith, J. (2020). Footnote ref one.\n\nJones, K. (2021). Footnote ref two.\n",
    };
    const merged = ex.mergeReferencesWithFootnotes([], foot);
    expect(merged.length).toBeGreaterThan(0);
  });
});

describe("CitationExtractor parse + match (synthetic)", () => {
  const ex = new CitationExtractor(null);

  it("parseReferences + detectCallouts + match author-year", () => {
    const refBlock = `References
Smith, A. (2019). Learning tests. Journal of Examples, 1(1), 1–10.`;
    const sec = ex.detectReferenceSection(refBlock);
    expect(sec).toBeTruthy();
    const refs = ex.parseReferences(sec.text);
    expect(refs.length).toBeGreaterThan(0);
    const body = ex.normalizePDFText(
      "We extend prior work (Smith, 2019) significantly."
    );
    const callouts = ex.detectCallouts(body, refs);
    expect(callouts.length).toBeGreaterThan(0);
    const matched = ex.matchCalloutsToReferences(callouts, refs);
    expect(matched.length).toBeGreaterThan(0);
    expect(matched[0].references[0].year).toBe(2019);
  });

  it("generic parse avoids using leading title word as author", () => {
    const reference = {
      id: 1,
      rawText: "",
      type: "unknown",
      authors: [],
      title: "",
      year: 2016,
      venue: "",
      doi: "",
      url: "",
      pages: "",
      volume: "",
      issue: "",
      normalized: "",
    };

    ex.parseGenericFormat(
      "About concern and being concerned. Management Learning 47, 3 (2016), 266–284. Carol Gilligan.",
      reference
    );

    expect(reference.authors[0]).not.toBe("About");
  });

  it("returns full reference set even when only some references have callouts", async () => {
    const pdf = `
Introduction
We rely on earlier work (Smith, 2019).

References
Smith, A. (2019). Learning tests. Journal of Examples, 1(1), 1–10.
Jones, B. (2021). Another reference. Example Review, 2(3), 20–33.
`.trim();

    const section = ex.detectReferenceSection(pdf);
    const parsedRefs = ex.parseReferences(section.text);
    const out = await ex.extractCitations(pdf, {}, {});
    // Should include all parsed references, not only the callout-matched subset.
    expect(out.length).toBe(parsedRefs.length);
  });

  it("detectCallouts: expands semicolon multi-citations into separate callouts", () => {
    const body = ex.normalizeCalloutTrackText(
      ex.normalizePDFText(
        "Prior work (Smith, 2019; Jones et al., 2020) supports this."
      )
    );
    const refs = [
      { id: 1, rawText: "Smith, A. (2019). T. J.", authors: ["Smith"], year: 2019 },
      { id: 2, rawText: "Jones, B. (2020). T2. J.", authors: ["Jones"], year: 2020 },
    ];
    const callouts = ex.detectCallouts(body, refs);
    const years = callouts.map((c) => c.year).sort();
    expect(callouts.length).toBeGreaterThanOrEqual(2);
    expect(years).toContain(2019);
    expect(years).toContain(2020);
  });

  it("detectCallouts: parenthetical et al. without comma before year", () => {
    const body = ex.normalizeCalloutTrackText(
      ex.normalizePDFText("See (Keppler et al. 2003) for labeling.")
    );
    const refs = [
      {
        id: 1,
        rawText: "Keppler, A. 2003. A general method.",
        authors: ["Keppler"],
        year: 2003,
      },
    ];
    const callouts = ex.detectCallouts(body, refs);
    expect(callouts.some((c) => c.authors[0] === "Keppler" && c.year === 2003)).toBe(
      true
    );
  });

  it("does not split wrapped author lines into new references before year", () => {
    const refBlock = `References
Los, G.V., L.P. Encell, M.G. McDougall, D.D. Hartzell, N. Karassina, C. Zimprich, M.G. Wood,
R. Learish, R.F. Ohana, M. Urh, D. Simpson, J. Mendez, K. Zimmerman, P. Otto, G.
Vidugiris, J. Zhu, A. Darzins, D.H. Klaubert, R.F. Bulleit, and K.V. Wood. 2008. HaloTag:
a novel protein labeling technology for cell imaging and protein analysis.
Keppler, A., S. Gendreizig, T. Gronemeyer, H. Pick, H. Vogel, and K. Johnsson. 2003. A general method.`;

    const sec = ex.detectReferenceSection(refBlock);
    const refs = ex.parseReferences(sec.text);

    expect(refs.length).toBe(2);
    expect(refs[0].rawText).toMatch(/^Los,/);
    expect(refs[0].rawText).toContain("Vidugiris");
    expect(refs[0].year).toBe(2008);
  });

  it("cuts NeurIPS checklist tail and keeps bibliography entries", () => {
    const refBlock = `References
Matt Mahoney. Large text compression benchmark, 2006.
Jason Weston, Sumit Chopra, and Antoine Bordes. Memory networks, 2014.
Checklist
1. For all authors...
(a) Did you describe the limitations of your work? [Yes]
A  Training details and additional results`;

    const sec = ex.detectReferenceSection(refBlock);
    const refs = ex.parseReferences(sec.text);

    expect(refs.length).toBe(2);
    expect(refs[0].rawText).toMatch(/^Matt Mahoney\./);
    expect(refs[1].rawText).toMatch(/^Jason Weston,/);
  });
});
