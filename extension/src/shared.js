/** Shared constants for Cicadus Inline Understand extension */

export const DEFAULT_API_BASE =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_CICADUS_API_BASE
    ? import.meta.env.VITE_CICADUS_API_BASE
    : "http://localhost:3000";

export const APP_BASE =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_CICADUS_APP_BASE
    ? import.meta.env.VITE_CICADUS_APP_BASE
    : DEFAULT_API_BASE;

export const STORAGE_KEYS = {
  accessToken: "cicadus_access_token",
  refreshToken: "cicadus_refresh_token",
  expiresAt: "cicadus_expires_at",
  userEmail: "cicadus_user_email",
  apiBase: "cicadus_api_base",
};

export const MODES = [
  { id: "fact-check", label: "Check claim" },
];

export const LOADING_COPY = {
  "fact-check": "Checking this claim",
};

export function qualifySelection(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return false;
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  return trimmed.length >= 40 || wordCount >= 8;
}

export function getSurroundingPassage(selectedText, maxLen = 1000) {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return "";
  const range = sel.getRangeAt(0);
  let node = range.commonAncestorContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  const block =
    node?.closest?.("p, article, section, div, li, td, blockquote, main") || node;
  const text = block?.innerText || "";
  const idx = text.indexOf(selectedText);
  if (idx === -1) return text.slice(0, maxLen);
  const start = Math.max(0, idx - 400);
  const end = Math.min(text.length, idx + selectedText.length + 400);
  return text.slice(start, end).slice(0, maxLen);
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function citeChip(ref, sourceByIndex) {
  const n = String(ref).replace(/^L/i, "");
  const src = sourceByIndex.get(n);
  const label = escapeHtml(ref);
  if (src?.url) {
    return `<a class="cite" href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(src.title || "")}">[${label}]</a>`;
  }
  return `<span class="cite cite-soft">[${label}]</span>`;
}

function applyInline(raw, sourceByIndex) {
  let s = escapeHtml(String(raw || "").replace(/\\([*_`\[])/g, "$1"));
  const slots = [];
  const stash = (html) => {
    const i = slots.length;
    slots.push(html);
    return `\u0000${i}\u0000`;
  };

  s = s.replace(/\*\*([^*]+)\*\*/g, (_, inner) => stash(`<strong>${inner}</strong>`));
  s = s.replace(/__([^_]+)__/g, (_, inner) => stash(`<strong>${inner}</strong>`));
  s = s.replace(/\*([^*]+)\*/g, (_, inner) => stash(`<em>${inner}</em>`));
  s = s.replace(/(^|[\s(])_([^_]+)_/g, (_, pre, inner) => pre + stash(`<em>${inner}</em>`));
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)] || "");

  s = s.replace(/\[((?:L?\d+\s*,\s*)*L?\d+)\]/g, (_, group) =>
    group
      .split(/\s*,\s*/)
      .filter(Boolean)
      .map((ref) => citeChip(ref, sourceByIndex))
      .join("")
  );

  return s;
}

/** Strip model prefixes like "Agrees · " for cleaner UI rows */
export function cleanCompareLine(line) {
  return String(line || "")
    .replace(/^(Agrees|Conflicts|Gaps|Not addressed|Agree|Conflict|Gap)\s*[·•:\-–—]\s*/i, "")
    .trim();
}

/**
 * Safe lightweight markdown for the overlay card.
 * Supports: paragraphs, **bold**, *italic*, - lists, [1] and [1, 5] cites.
 */
export function renderInlineMarkdown(text, sources = []) {
  const sourceByIndex = new Map();
  (sources || []).forEach((s, i) => {
    if (s?.url) sourceByIndex.set(String(i + 1), s);
  });

  const inline = (raw) => applyInline(raw, sourceByIndex);

  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const html = [];
  let listItems = [];

  const flushList = () => {
    if (!listItems.length) return;
    html.push(
      `<ul class="md-list">${listItems.map((li) => `<li>${inline(li)}</li>`).join("")}</ul>`
    );
    listItems = [];
  };

  for (const line of lines) {
    const bullet = line.match(/^\s*[-•]\s+(.+)$/) || line.match(/^\s*\*\s+(.+)$/);
    if (bullet) {
      listItems.push(bullet[1]);
      continue;
    }
    flushList();
    const trimmed = line.trim();
    if (!trimmed) {
      html.push('<div class="md-gap"></div>');
      continue;
    }
    html.push(`<p class="md-p">${inline(trimmed)}</p>`);
  }
  flushList();

  return html.join("") || `<p class="md-p">${inline(text)}</p>`;
}
