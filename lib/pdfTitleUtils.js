const BOILERPLATE_PATTERNS = [
  /google/i,
  /hereby grants/i,
  /permission to reproduce/i,
  /reproduce the tables/i,
  /journalistic or scholarly/i,
  /scholarly works/i,
  /proper attribution/i,
  /all rights reserved/i,
  /copyright\s*©/i,
  /intellectual property/i,
  /tables and figures in this paper/i,
];

export function isBoilerplateTitle(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (t.length < 12) return false;
  return BOILERPLATE_PATTERNS.some((pattern) => pattern.test(t));
}

export function extractArxivIdFromFilename(filename) {
  if (!filename || typeof filename !== "string") return null;
  const base = filename.replace(/\.pdf$/i, "").trim();
  const match = base.match(/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
  return match ? match[1] : null;
}

export function titleFromFilename(filename) {
  if (!filename) return null;
  const arxivId = extractArxivIdFromFilename(filename);
  // Never use arXiv IDs as display titles — callers should do API lookup instead
  if (arxivId) return null;
  const stem = filename.replace(/\.[a-z]{2,4}$/i, "").replace(/[_-]/g, " ").trim();
  if (!stem || stem.length < 3) return null;
  if (/^\d{4}\.\d{4,5}(?:v\d+)?$/i.test(stem)) return null;
  // Short alphanumeric codes (e.g. "bengio03a", "paper2024") are not real titles
  if (/^[a-z0-9]+$/i.test(stem) && stem.length < 25 && !stem.includes(" ")) return null;
  if (isBoilerplateTitle(stem)) return null;
  return stem;
}

function pickTitle(candidate) {
  const t = String(candidate || "").replace(/\s+/g, " ").trim();
  if (!t || t.length < 3 || isBoilerplateTitle(t)) return null;
  return t;
}

export function resolveDisplayTitle({ name, citationTree, filename, rootPaperId }) {
  const tree = citationTree && typeof citationTree === "object" ? citationTree : {};
  const candidates = [
    tree.title,
    name,
    titleFromFilename(filename),
    rootPaperId && /^\d{4}\.\d{4,5}/.test(String(rootPaperId))
      ? `arXiv:${String(rootPaperId).replace(/^arxiv:/i, "")}`
      : null,
    tree.arxivId ? `arXiv:${String(tree.arxivId).replace(/^arxiv:/i, "")}` : null,
  ];

  for (const candidate of candidates) {
    const title = pickTitle(candidate);
    if (title) return title;
  }

  return "Untitled Paper";
}
