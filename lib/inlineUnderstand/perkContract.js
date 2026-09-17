/**
 * Perk split for Inline Understand across surfaces.
 * Extension (web) is intentionally lighter than Cicadus in-app (cicadus).
 */

export const INLINE_SURFACES = ["web", "cicadus", "desktop"];

export const INLINE_MODES = [
  "compare",
  "fact-check",
  "context",
  "explain",
  "simplify",
];

export const INLINE_VERDICTS = ["supported", "contested", "unsupported", "unclear"];

/** Per-surface capabilities returned to clients */
export const SURFACE_PERKS = {
  web: {
    contextLine: "Field literature · independent sources",
    persistence: "account_history",
    canSaveOnHighlight: false,
    canOpenLibraryMatch: true,
    canProjectSearch: false,
    preferDocumentPages: false,
    enableWebGrounding: true,
    footerCta: { savedLabel: "Saved to claim trail", openLabel: "Open in library" },
  },
  cicadus: {
    contextLine: "Based on this document + your library",
    persistence: "highlight",
    canSaveOnHighlight: true,
    canOpenLibraryMatch: true,
    canProjectSearch: false,
    preferDocumentPages: true,
    enableWebGrounding: true,
    footerCta: { savedLabel: "Saved on highlight", openLabel: null },
  },
  desktop: {
    contextLine: "Field literature · independent sources",
    persistence: "account_history",
    canSaveOnHighlight: false,
    canOpenLibraryMatch: true,
    canProjectSearch: false,
    preferDocumentPages: false,
    enableWebGrounding: true,
    footerCta: { savedLabel: "Saved to claim trail", openLabel: "Open in library" },
  },
};

export function normalizeSurface(surface) {
  const s = String(surface || "web").toLowerCase();
  return INLINE_SURFACES.includes(s) ? s : "web";
}

export function getSurfacePerks(surface) {
  return SURFACE_PERKS[normalizeSurface(surface)] || SURFACE_PERKS.web;
}

/** Map legacy client modes to research-native modes */
export function normalizeMode(mode) {
  const m = String(mode || "fact-check").toLowerCase();
  if (m === "explain") return "context";
  if (INLINE_MODES.includes(m)) return m;
  return "fact-check";
}

export function qualifySelection(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return false;
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  return trimmed.length >= 40 || wordCount >= 8;
}

export const SELECTION_MAX = 2000;
export const SURROUNDING_MAX = 1000;

export function capText(text, max) {
  const s = String(text || "").trim();
  if (s.length <= max) return s;
  return s.slice(0, max);
}

export const MODE_LABELS = {
  compare: "Compare",
  "fact-check": "Check claim",
  context: "Context",
  explain: "Context",
  simplify: "Plain language",
};

export const LOADING_COPY = {
  compare: "Comparing across literature",
  "fact-check": "Checking this claim",
  context: "Placing in context",
  explain: "Placing in context",
  simplify: "Simplifying",
};
