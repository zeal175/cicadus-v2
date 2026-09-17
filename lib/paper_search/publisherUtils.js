const SPRINGER_DOI_PREFIXES = ["10.1007", "10.1038"];
const ELSEVIER_DOI_PREFIXES = ["10.1016"];
const DISCOVERY_SOURCES = new Set([
  "scopus",
  "crossref",
  "openalex",
  "arxiv",
  "pubmed",
  "biorxiv",
  "core",
  "semantic scholar",
  "semanticscholar",
  "semantic_scholar",
  "unknown",
  "n/a",
  "none",
]);

function normalizeText(value) {
  if (!value) return "";
  if (Array.isArray(value)) return value.filter(Boolean).join(" ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function includesAny(text, terms) {
  return terms.some((term) => text.includes(term));
}

function cleanPublisherName(value) {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (DISCOVERY_SOURCES.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

export function inferPublisher(paper = {}) {
  const existingFamily = paper.publisherFamily;
  if (existingFamily === "springer" || existingFamily === "elsevier") {
    return {
      publisher: paper.publisher || (existingFamily === "springer" ? "Springer Nature" : "Elsevier"),
      publisherFamily: existingFamily,
    };
  }

  const doi = normalizeText(paper.doi || paper.DOI).toLowerCase().replace(/^https?:\/\/doi\.org\//, "");
  if (SPRINGER_DOI_PREFIXES.some((prefix) => doi.startsWith(prefix))) {
    return { publisher: "Springer Nature", publisherFamily: "springer" };
  }
  if (ELSEVIER_DOI_PREFIXES.some((prefix) => doi.startsWith(prefix))) {
    return { publisher: "Elsevier", publisherFamily: "elsevier" };
  }

  const metadataText = [
    paper.publisher,
    paper.venue,
    paper.journal,
    paper.containerTitle,
    paper.url,
    paper.link,
    paper.prismUrl,
  ]
    .map(normalizeText)
    .join(" ")
    .toLowerCase();

  if (
    includesAny(metadataText, [
      "springer",
      "springer nature",
      "nature.com",
      "link.springer",
      "biomed central",
      "bmc ",
    ])
  ) {
    return { publisher: "Springer Nature", publisherFamily: "springer" };
  }

  if (
    includesAny(metadataText, [
      "elsevier",
      "sciencedirect",
      "science direct",
    ])
  ) {
    return { publisher: "Elsevier", publisherFamily: "elsevier" };
  }

  const existingPublisher = cleanPublisherName(paper.publisher);
  return {
    publisher: existingPublisher,
    publisherFamily: paper.publisherFamily || null,
  };
}

export function enrichPaperWithPublisher(paper = {}) {
  const publisherInfo = inferPublisher(paper);
  return {
    ...paper,
    publisher: cleanPublisherName(paper.publisher) || publisherInfo.publisher || null,
    publisherFamily: publisherInfo.publisherFamily || paper.publisherFamily || null,
  };
}

export function getPreferredPublisherScore(paper = {}) {
  const { publisherFamily } = inferPublisher(paper);
  return publisherFamily === "springer" || publisherFamily === "elsevier" ? 1 : 0;
}

export function formatPaperProvenanceLabel(paper = {}) {
  const publisher = cleanPublisherName(paper.publisher);
  const quartile = getPaperQuartile(paper);
  const parts = [];
  if (publisher) parts.push(publisher);
  if (quartile) parts.push(quartile);
  return parts.join(" · ");
}

export function getPaperQuartile(paper = {}) {
  const quartile = typeof paper.quartile === "string" ? paper.quartile.trim().toUpperCase() : "";
  return /^Q[1-4]$/.test(quartile) ? quartile : null;
}

export function isScopusIndexedPaper(paper = {}) {
  if (paper.scopusIndexed === true) return true;
  return Boolean(getPaperQuartile(paper));
}

export function getPaperJournalName(paper = {}) {
  const raw = paper.journal || paper.venue || paper.containerTitle || paper.journalRef || "";
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name || ["unknown", "n/a", "arxiv"].includes(name.toLowerCase())) return null;
  const publisher = cleanPublisherName(paper.publisher);
  if (publisher && name.toLowerCase() === publisher.toLowerCase()) return null;
  return name;
}
