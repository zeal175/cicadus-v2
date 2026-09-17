function contextText(citation) {
  if (citation == null) return "";
  if (typeof citation.context === "string") return citation.context;
  if (citation.context && typeof citation.context.text === "string") {
    return citation.context.text;
  }
  return "";
}

/**
 * Index of the bibliography heading in the latter part of the PDF, or -1.
 */
export function findReferencesSectionIndex(text) {
  if (!text || typeof text !== "string") return -1;
  const re =
    /(?:^|[\n\r])\s*(references|bibliography|works cited|literature cited)\s*(?:[\n\r]|$)/gi;
  let last = -1;
  let m;
  while ((m = re.exec(text)) !== null) {
    last = m.index;
  }
  if (last >= 0 && last > text.length * 0.35) return last;
  return -1;
}

/**
 * True when a span is a reference-list entry (Nature-style volume/pages/year, etc.).
 */
export function looksLikeBibliographySpan(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (!t) return false;
  // Short spans only — a 1k-char body window can mention Nature + et al. without being a ref-list row.
  if (t.length < 520 && /\d{3,4},\s+\d+[-–]\d+\s*\(\d{4}\)/.test(t)) return true;
  if (
    t.length < 520 &&
    /\bet al\.\b/i.test(t) &&
    /\(\d{4}\)/.test(t) &&
    /\b(Nature|Science|Cell|PNAS)\b/i.test(t)
  ) {
    return true;
  }
  if (/^\s*\[\d+\]\s+[A-Z][\s\S]{8,}\(\d{4}\)\s*\.?\s*$/.test(t) && t.length < 500) {
    return true;
  }
  if (/\b(vol\.|pp\.|doi:\s*10\.)/i.test(t) && /\(\d{4}\)/.test(t) && t.length < 400) {
    return true;
  }
  return false;
}

/**
 * Drop bibliography paraphrases; keep a real body sentence (or empty).
 */
export function sanitizeCitingQuote(quote) {
  const q = String(quote || "").replace(/\s+/g, " ").trim();
  if (!q) return "";
  if (looksLikeBibliographySpan(q)) return "";
  if (/^Cited as \[\d+\]/i.test(q)) return "";
  return q.slice(0, 800);
}

export function findNumericCitationIndexes(pdfText, n) {
  const num = String(n);
  if (!num || !/^\d+$/.test(num)) return [];
  const re = new RegExp(`\\[[^\\]]*?\\b${num}\\b[^\\]]*\\]`, "g");
  const indexes = [];
  let m;
  while ((m = re.exec(pdfText)) !== null) {
    indexes.push(m.index);
  }
  return indexes;
}

/**
 * In-text usage windows for one citation, excluding the reference list.
 */
export function collectInTextWindows(pdfText, citation, options = {}) {
  const {
    windowHalf = 600,
    maxWindows = 3,
    maxContextFallbackChars = 2000,
  } = options;
  if (!pdfText || typeof pdfText !== "string") return [];

  const refStart = findReferencesSectionIndex(pdfText);
  const windows = [];
  const seen = new Set();

  const addWindow = (idx, markerLen, label) => {
    if (idx < 0 || seen.has(idx)) return;
    if (refStart >= 0 && idx >= refStart) return;
    const start = Math.max(0, idx - windowHalf);
    const bodyEnd = refStart >= 0 ? refStart : pdfText.length;
    const end = Math.min(bodyEnd, idx + markerLen + windowHalf);
    const slice = pdfText.slice(start, end).replace(/\s+/g, " ").trim();
    if (!slice || looksLikeBibliographySpan(slice)) return;
    seen.add(idx);
    windows.push({ label, text: slice });
  };

  const marker = String(citation?.citationMarker || "").trim();
  const num = marker.match(/^\[(\d+)\]$/)?.[1];
  if (num) {
    for (const idx of findNumericCitationIndexes(pdfText, num)) {
      if (windows.length >= maxWindows) break;
      addWindow(idx, marker.length, marker);
    }
  } else if (marker.length >= 3) {
    let idx = 0;
    while (windows.length < maxWindows) {
      idx = pdfText.indexOf(marker, idx);
      if (idx === -1) break;
      addWindow(idx, marker.length, marker);
      idx += marker.length;
    }
  }

  const ctx = contextText(citation).replace(/\s+/g, " ").trim();
  if (
    windows.length === 0 &&
    ctx.length >= 20 &&
    !looksLikeBibliographySpan(ctx)
  ) {
    windows.push({
      label: "extracted",
      text: ctx.slice(0, maxContextFallbackChars),
    });
  }

  return windows;
}

export function buildBatchPaperContext(pdfText, citations = [], options = {}) {
  const {
    maxTotalChars = 28000,
    windowHalf = 600,
    maxWindowsPerCitation = 3,
    maxContextFallbackChars = 2000,
  } = options;

  if (!pdfText || typeof pdfText !== "string") {
    return "";
  }

  const parts = [];
  for (const cit of citations) {
    const marker = String(cit?.citationMarker || "").trim();
    const windows = collectInTextWindows(pdfText, cit, {
      windowHalf,
      maxWindows: maxWindowsPerCitation,
      maxContextFallbackChars,
    });
    if (windows.length > 0) {
      const body = windows.map((w) => w.text).join("\n---\n");
      parts.push(`[citation_window]\n${marker || "(no marker)"}\n${body}`);
      continue;
    }
    const ctx = contextText(cit);
    if (ctx.length >= 20 && !looksLikeBibliographySpan(ctx)) {
      parts.push(`[extracted_context]\n${ctx.slice(0, maxContextFallbackChars)}`);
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
    windowHalf = 700,
    maxContextFallbackChars = 4000,
  } = options;

  return buildBatchPaperContext(pdfText, citation ? [citation] : [], {
    maxTotalChars,
    windowHalf,
    maxWindowsPerCitation: 3,
    maxContextFallbackChars,
  });
}
