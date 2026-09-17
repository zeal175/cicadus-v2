/**
 * Repair Gemini JSON: fences, trailing commas, truncation, unescaped quotes.
 * Search-grounded replies often wrap JSON in prose or omit JSON entirely.
 */

export function parseModelJson(text) {
  const raw = String(text || "");
  const extracted = extractJsonObject(raw);
  const candidates = [
    extracted,
    stripControlChars(extracted),
    closeTruncatedJson(stripControlChars(extracted)),
    closeTruncatedJson(fixTrailingCommas(escapeInteriorQuotes(stripControlChars(extracted)))),
  ];

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      /* try next */
    }
  }

  const fallback = extractFieldsLoosely(extracted);
  if (fallback.answer) return fallback;

  const prose = fallbackFromProse(raw);
  if (prose.answer) return prose;

  throw new Error("Expected valid JSON from model");
}

function extractJsonObject(text) {
  const cleaned = String(text || "")
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();
  const start = cleaned.indexOf("{");
  if (start === -1) return cleaned;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === "\\") {
        escape = true;
        continue;
      }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) return cleaned.slice(start, i + 1);
    }
  }
  return cleaned.slice(start);
}

function stripControlChars(s) {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .replace(/\r\n?|\n/g, " ")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");
}

function fixTrailingCommas(s) {
  return s.replace(/,\s*([}\]])/g, "$1");
}

/** Escape " inside strings that are not the closing quote. */
function escapeInteriorQuotes(s) {
  let out = "";
  let inString = false;
  let escape = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!inString) {
      out += c;
      if (c === '"') inString = true;
      continue;
    }
    if (escape) {
      out += c;
      escape = false;
      continue;
    }
    if (c === "\\") {
      out += c;
      escape = true;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < s.length && /\s/.test(s[j])) j++;
      const next = s[j];
      if (next === "," || next === "}" || next === "]" || next === ":" || next === undefined) {
        out += c;
        inString = false;
      } else {
        out += '\\"';
      }
      continue;
    }
    out += c;
  }
  return out;
}

function closeTruncatedJson(s) {
  let inString = false;
  let escape = false;
  const stack = [];

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === "\\") {
        escape = true;
        continue;
      }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "{") stack.push("}");
    else if (c === "[") stack.push("]");
    else if (c === "}" || c === "]") stack.pop();
  }

  let out = s;
  if (inString) out += '"';
  out = out.replace(/,\s*$/, "");
  while (stack.length) out += stack.pop();
  return fixTrailingCommas(out);
}

function extractQuoted(text, key) {
  const re = new RegExp(`"${key}"\\s*:\\s*"`);
  const m = re.exec(text);
  if (!m) return "";
  let i = m.index + m[0].length;
  let out = "";
  while (i < text.length) {
    const c = text[i];
    if (c === "\\") {
      out += text[i + 1] === "n" ? " " : text[i + 1] || "";
      i += 2;
      continue;
    }
    if (c === '"') break;
    out += c;
    i += 1;
  }
  return out.trim();
}

function extractStringArray(text, key) {
  const re = new RegExp(`"${key}"\\s*:\\s*\\[([^\\]]*)\\]`);
  const m = text.match(re);
  if (!m) return [];
  return [...m[1].matchAll(/"((?:\\.|[^"\\])*)"/g)].map((x) => x[1]).filter(Boolean);
}

function extractFieldsLoosely(text) {
  return {
    answer: extractQuoted(text, "answer"),
    verdict: extractQuoted(text, "verdict") || null,
    agrees: extractStringArray(text, "agrees"),
    conflicts: extractStringArray(text, "conflicts"),
    gaps: extractStringArray(text, "gaps"),
    libraryNotes: [],
    sources: [],
  };
}

const VERDICTS = ["supported", "contested", "unsupported", "unclear"];

function fallbackFromProse(text) {
  let raw = String(text || "")
    .replace(/```(?:json)?/gi, "")
    .replace(/【[^】]+】/g, "")
    .trim();
  if (!raw) return { answer: "", verdict: null, sources: [] };

  const first = raw.split(/\n/)[0].toLowerCase().replace(/[^a-z]/g, " ").trim();
  let verdict = null;
  for (const v of VERDICTS) {
    if (first === v || first.startsWith(v) || raw.toLowerCase().startsWith(v)) {
      verdict = v;
      raw = raw.replace(new RegExp(`^\\s*${v}\\s*[:.\\-–—]*\\s*`, "i"), "").trim() || raw;
      break;
    }
  }

  const answer = raw.replace(/\s+/g, " ").trim();
  if (answer.length < 24) return { answer: "", verdict: null, sources: [] };
  return { answer, verdict, sources: [] };
}
