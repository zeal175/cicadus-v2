function contextText(citation) {
  if (citation == null) return "";
  if (typeof citation.context === "string") return citation.context;
  if (citation.context && typeof citation.context.text === "string") {
    return citation.context.text;
  }
  return "";
}

export function buildBatchPaperContext(pdfText, citations = [], options = {}) {
  const {
    maxTotalChars = 28000,
    tailChars = 8000,
    windowHalf = 600,
    maxContextFallbackChars = 2000,
  } = options;

  if (!pdfText || typeof pdfText !== "string") {
    return "";
  }

  const parts = [];
  const tail =
    pdfText.length > tailChars ? pdfText.slice(-tailChars) : pdfText;
  parts.push(`[end_of_paper_and_references]\n${tail}`);

  const seen = new Set();
  for (const cit of citations) {
    const marker = cit?.citationMarker;
    if (marker && typeof marker === "string" && marker.trim()) {
      const m = marker.trim();
      let idx = pdfText.indexOf(m);
      while (idx !== -1 && seen.has(idx)) {
        idx = pdfText.indexOf(m, idx + 1);
      }
      if (idx !== -1) {
        seen.add(idx);
        const start = Math.max(0, idx - windowHalf);
        const end = Math.min(pdfText.length, idx + m.length + windowHalf);
        parts.push(`[citation_window]\n${m}\n${pdfText.slice(start, end)}`);
        continue;
      }
    }
    const ctx = contextText(cit);
    if (ctx.length >= 20) {
      parts.push(
        `[extracted_context]\n${ctx.slice(0, maxContextFallbackChars)}`
      );
    }
  }

  let combined = parts.join("\n\n---\n\n");
  if (combined.length > maxTotalChars) {
    combined = combined.slice(0, maxTotalChars) + "\n...[truncated]";
  }
  return combined;
}

export function buildSinglePaperContext(pdfText, citation, options = {}) {
  const {
    maxTotalChars = 12000,
    tailChars = 6000,
    windowHalf = 700,
    maxContextFallbackChars = 4000,
  } = options;

  return buildBatchPaperContext(pdfText, citation ? [citation] : [], {
    maxTotalChars,
    tailChars,
    windowHalf,
    maxContextFallbackChars,
  });
}
