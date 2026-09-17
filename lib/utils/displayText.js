/**
 * Flatten API/XML/author objects into copy that is safe to render.
 * Prevents React from showing "[object Object]" in accordions and the paper snapshot.
 */

const EMPTY = new Set(["", "[object object]", "undefined", "null"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function displayText(value, fallback = "", options = {}) {
  const collapse = options.collapse !== false;
  if (value == null || value === false) return fallback;

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    let text = String(value);
    if (collapse) text = text.replace(/\s+/g, " ");
    text = text.trim();
    if (!text || EMPTY.has(text.toLowerCase())) return fallback;
    return text;
  }

  if (Array.isArray(value)) {
    const joined = value
      .map((item) => displayText(item, "", options))
      .filter(Boolean)
      .join(collapse ? ", " : "\n");
    return joined || fallback;
  }

  if (isPlainObject(value)) {
    const givenFamily = [value.given, value.family, value.surname]
      .map((part) => displayText(part, "", options))
      .filter(Boolean)
      .join(" ")
      .trim();
    if (givenFamily) return givenFamily;

    const preferredKeys = [
      "_",
      "#text",
      "text",
      "value",
      "title",
      "name",
      "label",
      "overview",
      "description",
      "instruction",
      "reason",
      "content",
    ];
    for (const key of preferredKeys) {
      if (value[key] == null) continue;
      const inner = displayText(value[key], "", options);
      if (inner) return inner;
    }
  }

  return fallback;
}

export function displayAuthors(value, fallback = "Unknown authors") {
  if (value == null || value === "") return fallback;

  if (typeof value === "string") {
    const text = value.replace(/\s+/g, " ").trim();
    if (!text || EMPTY.has(text.toLowerCase())) return fallback;
    return text;
  }

  if (Array.isArray(value)) {
    const names = value.map((author) => displayText(author, "")).filter(Boolean);
    return names.length ? names.join(", ") : fallback;
  }

  return displayText(value, fallback);
}

export function displayRelationshipLabel(type) {
  const raw = displayText(type, "");
  if (!raw) return "";
  return raw
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function displayCount(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
    return value.trim();
  }
  return "";
}
