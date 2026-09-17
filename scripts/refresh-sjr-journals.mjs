#!/usr/bin/env node
/**
 * Rebuild lib/paper_search/data/sjr-journals.json from a SCImago CSV
 * (journalrank.php?out=xls) or a GSVR-style sjr-index.json.
 *
 * Usage:
 *   node scripts/refresh-sjr-journals.mjs /path/to/scimagojr.csv
 *   node scripts/refresh-sjr-journals.mjs /path/to/sjr-index.json
 *
 * Download the official CSV from:
 *   https://www.scimagojr.com/journalrank.php  →  "Download data"
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.join(__dirname, "../lib/paper_search/data/sjr-journals.json");

function normalizeIssn(value) {
  if (!value) return null;
  const digits = String(value).toLowerCase().replace(/[^0-9x]/g, "");
  if (digits.length === 7) return digits.padStart(8, "0");
  return digits.length === 8 ? digits : null;
}

function normalizeTitleKey(value) {
  if (!value) return null;
  const key = String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
  return key.length >= 6 ? key : null;
}

function pickBetterQuartile(a, b) {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

function addIssn(issnMap, issn, quartile) {
  const key = normalizeIssn(issn);
  if (!key || !quartile) return;
  issnMap[key] = pickBetterQuartile(issnMap[key], quartile);
}

function uniqueTitleMap(titleToIssns) {
  const title = {};
  for (const [key, issns] of Object.entries(titleToIssns)) {
    const unique = [...new Set(issns)];
    if (unique.length === 1) title[key] = unique[0];
  }
  return title;
}

function parseQuartile(value) {
  const match = String(value || "").toUpperCase().match(/Q[1-4]/);
  return match ? match[0] : null;
}

function fromGsvrIndex(data) {
  const latestYear = String(data.endYear || "");
  const issn = {};
  const titleToIssns = {};

  for (const entry of data.entries || []) {
    const qmap = entry.q || {};
    let quartile = parseQuartile(qmap[latestYear]);
    if (!quartile) {
      const years = Object.keys(qmap).sort().reverse();
      for (const year of years) {
        quartile = parseQuartile(qmap[year]);
        if (quartile) break;
      }
    }
    if (!quartile) continue;

    const issns = (entry.i || []).map(normalizeIssn).filter(Boolean);
    for (const value of issns) addIssn(issn, value, quartile);

    const titleKey = normalizeTitleKey(entry.t || entry.n);
    if (titleKey && issns[0]) {
      if (!titleToIssns[titleKey]) titleToIssns[titleKey] = [];
      titleToIssns[titleKey].push(issns[0]);
    }
  }

  return {
    year: Number(data.endYear) || null,
    issn,
    title: uniqueTitleMap(titleToIssns),
  };
}

function parseCsvLine(line, delimiter) {
  const cells = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

function fromScimagoCsv(text) {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim()) || "";
  const delimiter = firstLine.includes(";") ? ";" : ",";
  const rows = text.split(/\r?\n/).filter((line) => line.trim());
  const header = parseCsvLine(rows[0], delimiter).map((h) => h.replace(/^\uFEFF/, ""));
  const index = Object.fromEntries(header.map((name, i) => [name.toLowerCase(), i]));
  const issnIdx = index.issn ?? index.issns;
  const quartileIdx = index["sjr best quartile"] ?? index.quartile ?? index["best quartile"];
  const titleIdx = index.title ?? index.source;
  const year = new Date().getFullYear();

  if (issnIdx == null || quartileIdx == null) {
    throw new Error(`Could not find Issn / SJR Best Quartile columns. Found: ${header.join(", ")}`);
  }

  const issn = {};
  const titleToIssns = {};
  for (const line of rows.slice(1)) {
    const cells = parseCsvLine(line, delimiter);
    const quartile = parseQuartile(cells[quartileIdx]);
    if (!quartile) continue;
    const issnField = cells[issnIdx] || "";
    const issns = issnField.split(/[,;]/).map(normalizeIssn).filter(Boolean);
    for (const value of issns) addIssn(issn, value, quartile);
    const titleKey = normalizeTitleKey(cells[titleIdx]);
    if (titleKey && issns[0]) {
      if (!titleToIssns[titleKey]) titleToIssns[titleKey] = [];
      titleToIssns[titleKey].push(issns[0]);
    }
  }

  return { year, issn, title: uniqueTitleMap(titleToIssns) };
}

const inputPath = process.argv[2];
if (!inputPath) {
  console.error("Usage: node scripts/refresh-sjr-journals.mjs <scimago.csv|sjr-index.json>");
  process.exit(1);
}

const raw = fs.readFileSync(inputPath, "utf8");
const looksJson = raw.trimStart().startsWith("{") || inputPath.endsWith(".json");
const result = looksJson ? fromGsvrIndex(JSON.parse(raw)) : fromScimagoCsv(raw);

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(result));
console.log(
  `Wrote ${OUT_PATH} (${Object.keys(result.issn).length} ISSNs, ${Object.keys(result.title).length} titles, year ${result.year})`
);
