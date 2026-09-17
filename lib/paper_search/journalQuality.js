import axios from "axios";
import { createRequire } from "node:module";
import { enrichPaperWithPublisher, inferPublisher } from "./publisherUtils.js";

const require = createRequire(import.meta.url);
const sjrJournals = require("./data/sjr-journals.json");

const CROSSREF_HEADERS = {
  "User-Agent": "Cicadus-Research/1.0 (https://cicadus.ai; mailto:support@cicadus.ai)",
};
const DOI_LOOKUP_LIMIT = 20;
const PUBLISHER_LOOKUP_LIMIT = 20;
const LOOKUP_CONCURRENCY = 4;

let indexOverride = null;

export function setJournalIndexForTests(index) {
  indexOverride = index;
}

function getIndex() {
  return indexOverride || sjrJournals;
}

export function normalizeIssn(value) {
  if (!value) return null;
  const digits = String(value).toLowerCase().replace(/[^0-9x]/g, "");
  if (digits.length === 7) return digits.padStart(8, "0");
  return digits.length === 8 ? digits : null;
}

export function formatIssn(value) {
  const normalized = normalizeIssn(value);
  if (!normalized) return null;
  return `${normalized.slice(0, 4)}-${normalized.slice(4).toUpperCase()}`;
}

export function normalizeVenueKey(value) {
  if (!value) return null;
  const key = String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
  return key.length >= 6 ? key : null;
}

function pushIssn(target, value) {
  if (Array.isArray(value)) {
    value.forEach((item) => pushIssn(target, item));
    return;
  }
  if (value && typeof value === "object") {
    pushIssn(target, value._ || value.issn || value.ISSN || value.issn_l);
    return;
  }
  const normalized = normalizeIssn(value);
  if (normalized && !target.includes(normalized)) target.push(normalized);
}

export function collectIssns(paper = {}) {
  const issns = [];
  pushIssn(issns, paper.issn);
  pushIssn(issns, paper.eIssn);
  pushIssn(issns, paper.issnL);
  pushIssn(issns, paper.issnList);
  pushIssn(issns, paper.ISSN);
  pushIssn(issns, paper.issnl);
  return issns;
}

function cleanPublisher(value) {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (["scopus", "crossref", "openalex", "arxiv", "pubmed", "biorxiv", "core", "semantic scholar", "semanticscholar", "unknown", "n/a", "none"].includes(lower)) {
    return null;
  }
  return trimmed;
}

export function lookupJournal(paper = {}) {
  const index = getIndex();
  const issns = collectIssns(paper);
  for (const issn of issns) {
    const quartile = index?.issn?.[issn];
    if (quartile) {
      return { issn, quartile, scopusIndexed: true, matchedBy: "issn" };
    }
  }

  const venueKey = normalizeVenueKey(paper.venue || paper.journal || paper.containerTitle || paper.journalRef);
  if (venueKey && index?.title?.[venueKey]) {
    const issn = index.title[venueKey];
    const quartile = index.issn?.[issn];
    if (quartile) {
      return { issn, quartile, scopusIndexed: true, matchedBy: "title" };
    }
  }

  return null;
}

function isScopusIndexed(paper, journal) {
  if (journal?.scopusIndexed) return true;
  if (paper.scopusId) return true;
  return String(paper.source || "").toLowerCase() === "scopus";
}

export function enrichPaperJournalQuality(paper = {}) {
  const journal = lookupJournal(paper);
  const issns = collectIssns(paper);
  const issn = journal?.issn || issns[0] || paper.issn || null;
  const publisherInfo = inferPublisher({
    ...paper,
    publisher: cleanPublisher(paper.publisher) || paper.publisher,
  });
  const publisher = cleanPublisher(paper.publisher) || cleanPublisher(publisherInfo.publisher);
  const venue = paper.venue && paper.venue !== "Unknown" ? paper.venue : paper.journal || null;

  return {
    ...paper,
    issn: issn ? formatIssn(issn) : paper.issn || null,
    issnList: issns.length ? issns.map(formatIssn).filter(Boolean) : paper.issnList,
    quartile: journal?.quartile || paper.quartile || null,
    scopusIndexed: isScopusIndexed(paper, journal),
    publisher: publisher || null,
    publisherFamily: publisherInfo.publisherFamily || paper.publisherFamily || null,
    venue: venue || paper.venue || null,
    journal: paper.journal && paper.journal !== "Unknown" ? paper.journal : venue || paper.journal || null,
    journalMatch: journal?.matchedBy || paper.journalMatch || null,
  };
}

export function passesJournalQualityGate(paper = {}, { requireQuartile = true } = {}) {
  const publisher = cleanPublisher(paper.publisher);
  if (!publisher) return false;
  if (!paper.scopusIndexed) return false;
  if (requireQuartile && !/^Q[1-4]$/i.test(String(paper.quartile || ""))) return false;
  return true;
}

export function applyJournalQualityGate(papers = [], { allowQuartileFallback = true } = {}) {
  const list = Array.isArray(papers) ? papers : [];
  const strict = list.filter((paper) => passesJournalQualityGate(paper, { requireQuartile: true }));
  if (strict.length > 0) {
    console.log(`🎚️ Journal quality gate: ${list.length} → ${strict.length} papers (Scopus + quartile + publisher)`);
    return { papers: strict, relaxed: false };
  }

  if (!allowQuartileFallback) {
    console.log(`🎚️ Journal quality gate: ${list.length} → 0 papers`);
    return { papers: [], relaxed: false };
  }

  const relaxed = list.filter((paper) => passesJournalQualityGate(paper, { requireQuartile: false }));
  console.warn(
    `⚠️ Journal quality gate found 0 papers with quartile; relaxing quartile only (${list.length} → ${relaxed.length}). Unmatched preprints stay excluded.`
  );
  return { papers: relaxed, relaxed: true };
}

function normalizeDoi(value) {
  if (!value || typeof value !== "string") return null;
  const cleaned = value.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  return cleaned.toLowerCase().startsWith("10.") ? cleaned : null;
}

function candidateDois(paper) {
  return [paper.doi, paper.journalDoi, paper.arxivDoi]
    .map(normalizeDoi)
    .filter(Boolean);
}

async function mapPool(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      try {
        results[index] = await mapper(items[index], index);
      } catch {
        results[index] = null;
      }
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

async function lookupCrossrefWork(doi) {
  const response = await axios.get(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
    timeout: 8000,
    headers: CROSSREF_HEADERS,
  });
  const item = response.data?.message;
  if (!item) return null;
  return {
    issnList: item.ISSN || [],
    publisher: item.publisher || null,
    venue: item["container-title"]?.[0] || null,
  };
}

async function lookupCrossrefJournal(issn) {
  const hyphenated = formatIssn(issn);
  if (!hyphenated) return null;
  const response = await axios.get(`https://api.crossref.org/journals/${hyphenated}`, {
    timeout: 8000,
    headers: CROSSREF_HEADERS,
  });
  return {
    publisher: response.data?.message?.publisher || null,
    title: response.data?.message?.title || null,
  };
}

function mergeCrossrefMetadata(paper, metadata) {
  if (!metadata) return paper;
  return {
    ...paper,
    issnList: [...collectIssns(paper), ...(metadata.issnList || [])],
    publisher: cleanPublisher(paper.publisher) || cleanPublisher(metadata.publisher) || paper.publisher,
    venue: paper.venue && paper.venue !== "Unknown" ? paper.venue : metadata.venue || paper.venue,
    journal: paper.journal && paper.journal !== "Unknown" ? paper.journal : metadata.venue || paper.journal,
  };
}

export async function enrichPapersWithJournalQuality(papers = []) {
  if (!Array.isArray(papers) || papers.length === 0) return [];

  const missingIssnOrVenue = papers.filter((paper) => {
    const missingIssn = collectIssns(paper).length === 0;
    const missingVenue = !paper.venue || paper.venue === "Unknown";
    return (missingIssn || missingVenue) && candidateDois(paper).length > 0;
  });
  const dois = [...new Set(missingIssnOrVenue.flatMap(candidateDois))].slice(0, DOI_LOOKUP_LIMIT);
  const doiMetadata = new Map();

  if (dois.length > 0) {
    console.log(`🔎 Looking up ISSN/publisher for ${dois.length} DOIs missing journal identifiers`);
    const fetched = await mapPool(dois, LOOKUP_CONCURRENCY, lookupCrossrefWork);
    dois.forEach((doi, index) => {
      if (fetched[index]) doiMetadata.set(doi, fetched[index]);
    });
  }

  const withDois = papers.map((paper) => {
    const needsMerge = collectIssns(paper).length === 0 || !paper.venue || paper.venue === "Unknown";
    if (!needsMerge) return paper;
    for (const doi of candidateDois(paper)) {
      if (doiMetadata.has(doi)) return mergeCrossrefMetadata(paper, doiMetadata.get(doi));
    }
    return paper;
  });

  let enriched = withDois.map(enrichPaperJournalQuality);

  const missingPublisherIssns = [
    ...new Set(
      enriched
        .filter((paper) => paper.quartile && paper.scopusIndexed && !cleanPublisher(paper.publisher))
        .flatMap((paper) => collectIssns(paper))
    ),
  ].slice(0, PUBLISHER_LOOKUP_LIMIT);

  if (missingPublisherIssns.length > 0) {
    console.log(`🔎 Looking up publisher for ${missingPublisherIssns.length} ranked ISSNs`);
    const fetched = await mapPool(missingPublisherIssns, LOOKUP_CONCURRENCY, lookupCrossrefJournal);
    const publisherByIssn = new Map();
    missingPublisherIssns.forEach((issn, index) => {
      const publisher = cleanPublisher(fetched[index]?.publisher);
      if (publisher) publisherByIssn.set(issn, publisher);
    });

    enriched = enriched.map((paper) => {
      if (cleanPublisher(paper.publisher)) return paper;
      for (const issn of collectIssns(paper)) {
        if (publisherByIssn.has(issn)) {
          return { ...paper, publisher: publisherByIssn.get(issn) };
        }
      }
      return paper;
    });
  }

  return enriched.map(enrichPaperJournalQuality);
}

export async function enrichAndGatePapers(papers = [], options = {}) {
  const withPublisher = (Array.isArray(papers) ? papers : []).map(enrichPaperWithPublisher);
  const enriched = await enrichPapersWithJournalQuality(withPublisher);
  return applyJournalQualityGate(enriched, options);
}
