export const SEMANTIC_SCHOLAR_PAPER_FIELDS =
  "paperId,title,abstract,authors,year,url,externalIds,venue,citationCount";

/**
 * Semantic Scholar /references rejects top-level paper fields and unknown names.
 * Nested fields must be `citedPaper.*`. There is no `doi` field — use externalIds.
 */
export function toCitedPaperReferenceFields(fields) {
  const raw = String(fields || SEMANTIC_SCHOLAR_PAPER_FIELDS)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const out = [];
  let hasExternalIds = false;

  for (const f of raw) {
    const unprefixed = f.startsWith("citedPaper.") ? f.slice("citedPaper.".length) : f;
    if (unprefixed === "doi") {
      hasExternalIds = true;
      out.push("citedPaper.externalIds");
      continue;
    }
    if (unprefixed === "externalIds") hasExternalIds = true;
    out.push(`citedPaper.${unprefixed}`);
  }

  if (!hasExternalIds) out.push("citedPaper.externalIds");
  return [...new Set(out)].join(",");
}

export function unwrapSemanticScholarReference(ref) {
  const p = ref?.citedPaper || ref?.paper || ref;
  if (!p || typeof p !== "object") return null;
  const doi = p.doi || p.externalIds?.DOI || null;
  return { ...p, doi };
}
