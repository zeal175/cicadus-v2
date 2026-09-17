import { describe, expect, it } from "vitest";
import { publisherPdfUrlGuesses } from "../paper_search/pdfResolver.js";

describe("publisherPdfUrlGuesses", () => {
  it("maps Nature Portfolio DOIs to the article PDF URL", () => {
    expect(publisherPdfUrlGuesses("10.1038/s42004-026-01940-9")).toEqual([
      "https://www.nature.com/articles/s42004-026-01940-9.pdf",
    ]);
    expect(publisherPdfUrlGuesses("https://doi.org/10.1038/nature11422")).toEqual([
      "https://www.nature.com/articles/nature11422.pdf",
    ]);
  });

  it("returns no guess for non-Nature DOIs", () => {
    expect(publisherPdfUrlGuesses("10.1016/j.scr.2023.103253")).toEqual([]);
  });
});
