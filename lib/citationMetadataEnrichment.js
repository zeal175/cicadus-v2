/**
 * Post-extraction metadata enrichment for citation trees (Crossref).
 * Fills canonical title, authors[], year (and doi/url/abstract when available)
 * so graph nodes and bibliography exports stay accurate.
 */

import axios from "axios";

const CROSSREF_BASE = "https://api.crossref.org/works";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function crossrefHeaders() {
  const mailto = process.env.CROSSREF_MAILTO || "mailto:hello@cicadus.com";
  return {
    "User-Agent": `Cicadus-CitationTree/1.0 (${mailto})`,
    Accept: "application/json",
  };
}

/** @param {string} [doi] */
export function normalizeDoi(doi) {
  if (!doi || typeof doi !== "string") return "";
  let d = doi.trim();
  d = d.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
  d = d.replace(/[)\].,;]+$/, "");
  return d;
}

/** @param {string} text */
export function extractFirstDoiFromText(text) {
  if (!text || typeof text !== "string") return "";
  const m = text.match(/\b(10\.\d{4,}\/[^\s\])]+)/i);
  return m ? normalizeDoi(m[1]) : "";
}

/**
 * @param {string[]} authors
 * @returns {string}
 */
function firstAuthorSurnameFromList(authors) {
  if (!Array.isArray(authors) || !authors.length) return "";
  const first = String(authors[0] || "").trim();
  if (!first) return "";
  const comma = first.split(",")[0].trim();
  const parts = comma.split(/\s+/).filter(Boolean);
  return (parts[parts.length - 1] || parts[0] || "").replace(/[^a-zA-Z\-']/g, "");
}

/**
 * @param {import('axios').AxiosResponse['data']} data
 */
function mapCrossrefMessage(message) {
  if (!message || typeof message !== "object") return null;
  const titleArr = message.title;
  const title = Array.isArray(titleArr)
    ? titleArr[0]
    : typeof titleArr === "string"
      ? titleArr
      : "";
  const authors =
    message.author?.map((a) => {
      const g = a.given || "";
      const f = a.family || "";
      const name = `${g} ${f}`.trim();
      return name || f || g || "";
    }).filter(Boolean) || [];
  const year =
    message["published-print"]?.["date-parts"]?.[0]?.[0] ||
    message["published-online"]?.["date-parts"]?.[0]?.[0] ||
    message["published-other"]?.["date-parts"]?.[0]?.[0] ||
    message["issued"]?.["date-parts"]?.[0]?.[0] ||
    null;
  const doi = message.DOI ? normalizeDoi(message.DOI) : "";
  const url = message.URL || (doi ? `https://doi.org/${doi}` : "");
  let abstract = message.abstract || "";
  if (abstract && abstract.includes("<")) {
    abstract = abstract.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
  const venue = Array.isArray(message["container-title"])
    ? message["container-title"][0]
    : message["container-title"] || "";
  return {
    title: title || "",
    authors,
    year: year || null,
    doi,
    url,
    abstract: abstract || "",
    venue: venue || "",
  };
}

function authorsFromCrossrefReference(ref) {
  if (Array.isArray(ref?.author)) {
    return ref.author
      .map((a) => {
        if (typeof a === "string") return a.trim();
        if (!a || typeof a !== "object") return "";
        return `${a.given || ""} ${a.family || ""}`.trim() || a.name || "";
      })
      .filter(Boolean);
  }
  if (ref?.author && typeof ref.author === "object") {
    const n = `${ref.author.given || ""} ${ref.author.family || ""}`.trim();
    return n ? [n] : [];
  }
  if (typeof ref?.author === "string" && ref.author.trim()) return [ref.author.trim()];
  return [];
}

/**
 * Nature/Crossref bibliography rows often have unstructured text and no article-title.
 */
export function titleFromCrossrefReference(ref) {
  if (!ref || typeof ref !== "object") return "Untitled reference";
  const article = String(ref["article-title"] || "").trim();
  if (article) return article;

  const unstructured = String(ref.unstructured || "").trim();
  const journal = String(ref["journal-title"] || "").trim();
  if (!unstructured) return journal || "Untitled reference";

  let s = unstructured.replace(/\s*\(\d{4}[a-z]?\)\.?\s*$/i, "").trim();
  if (journal) {
    const idx = s.toLowerCase().lastIndexOf(journal.toLowerCase());
    if (idx > 0) {
      s = s.slice(0, idx).trim().replace(/[.,;:]+$/, "");
    }
  }
  const chunks = s.split(/\.\s+/).map((x) => x.trim()).filter(Boolean);
  if (chunks.length >= 2) {
    const last = chunks[chunks.length - 1];
    if (last.length >= 8 && !/^\d/.test(last)) return last;
  }
  return s.length >= 8 ? s : unstructured.slice(0, 240);
}

/**
 * @param {object} ref Crossref `message.reference[]` item
 * @param {number} [idx]
 */
export function mapCrossrefReference(ref, idx = 0) {
  if (!ref || typeof ref !== "object") return null;
  const doi = ref.DOI ? normalizeDoi(ref.DOI) : "";
  const authors = authorsFromCrossrefReference(ref);
  return {
    paperId: doi || `crossref_ref_${idx}`,
    title: titleFromCrossrefReference(ref),
    authors: authors.map((name) => ({ name })),
    year: ref.year ? Number(ref.year) || ref.year : null,
    doi: doi || null,
    venue: ref["journal-title"] || null,
    url: doi ? `https://doi.org/${doi}` : null,
    abstract: "",
  };
}

/**
 * @param {string} doi
 * @returns {Promise<{ work: ReturnType<typeof mapCrossrefMessage>, references: ReturnType<typeof mapCrossrefReference>[] } | null>}
 */
export async function fetchCrossrefWorkWithReferences(doi) {
  const clean = normalizeDoi(doi);
  if (!clean) return null;
  try {
    const res = await axios.get(`${CROSSREF_BASE}/${encodeURIComponent(clean)}`, {
      timeout: 15000,
      headers: crossrefHeaders(),
    });
    const message = res.data?.message;
    if (!message) return null;
    const references = Array.isArray(message.reference)
      ? message.reference.map((ref, i) => mapCrossrefReference(ref, i)).filter(Boolean)
      : [];
    return { work: mapCrossrefMessage(message), references };
  } catch (e) {
    if (e.response?.status === 404) return null;
    console.warn(`[citationMetadataEnrichment] DOI lookup failed for ${clean}:`, e.message);
    return null;
  }
}

/**
 * @param {string} doi
 */
export async function fetchCrossrefWorkByDoi(doi) {
  const packed = await fetchCrossrefWorkWithReferences(doi);
  return packed?.work || null;
}

/**
 * @param {string} query
 * @param {{ year?: number|null, rows?: number }} [opts]
 */
export async function searchCrossrefBibliographic(query, opts = {}) {
  const q = String(query || "").trim();
  if (q.length < 12) return [];
  const rows = Math.min(opts.rows ?? 5, 10);
  try {
    const params = {
      "query.bibliographic": q,
      rows,
    };
    if (opts.year) {
      params["filter"] = `from-pub-date:${opts.year},until-pub-date:${opts.year}`;
    }
    const res = await axios.get(CROSSREF_BASE, {
      params,
      timeout: 12000,
      headers: crossrefHeaders(),
    });
    const items = res.data?.message?.items || [];
    return items.map((item) => mapCrossrefMessage(item)).filter(Boolean);
  } catch (e) {
    if (e.response?.status === 429) {
      await delay(1500);
      return searchCrossrefBibliographic(query, { ...opts, rows: 3 });
    }
    console.warn(`[citationMetadataEnrichment] bibliographic search failed:`, e.message);
    return [];
  }
}

/**
 * @param {object} hint { authors: string[], year: number|null }
 * @param {ReturnType<typeof mapCrossrefMessage>} candidate
 */
function scoreCandidate(hint, candidate) {
  if (!candidate?.title) return 0;
  let score = 0.5;
  const y = hint.year && candidate.year ? Number(hint.year) === Number(candidate.year) : false;
  if (y) score += 2;
  const s1 = firstAuthorSurnameFromList(hint.authors || []).toLowerCase();
  const s2 = firstAuthorSurnameFromList(candidate.authors || []).toLowerCase();
  if (s1 && s2 && (s1 === s2 || s2.startsWith(s1) || s1.startsWith(s2))) score += 2;
  return score;
}

/**
 * @param {object} citation — processed citation row from tree route
 */
export async function enrichSingleCitationRecord(citation) {
  const hint = {
    authors: Array.isArray(citation.authors) ? citation.authors : [],
    year: citation.year || null,
    title: citation.title || "",
  };

  let enriched = null;
  let source = "none";

  const doiFromField = normalizeDoi(citation.doi);
  const doiFromText = extractFirstDoiFromText(citation.rawText || "");
  const doi = doiFromField || doiFromText;

  if (doi) {
    enriched = await fetchCrossrefWorkByDoi(doi);
    if (enriched?.title) source = "crossref-doi";
  }

  if (!enriched?.title) {
    const parts = [];
    const a0 = hint.authors[0];
    if (a0 && !/^unknown$/i.test(String(a0).trim())) {
      parts.push(String(a0).split(",")[0].trim());
    }
    if (hint.year) parts.push(String(hint.year));
    const titlePart =
      hint.title && !/^unknown title$/i.test(String(hint.title).trim())
        ? String(hint.title).slice(0, 160)
        : "";
    const rawSnippet = (citation.rawText || "").replace(/\s+/g, " ").slice(0, 220);
    if (titlePart) parts.push(titlePart);
    else if (rawSnippet) parts.push(rawSnippet);

    const q = parts.join(" ").trim();
    if (q.length >= 14) {
      let candidates = await searchCrossrefBibliographic(q, {
        year: hint.year || undefined,
        rows: 6,
      });
      if (candidates.length === 0 && hint.year) {
        candidates = await searchCrossrefBibliographic(q, { rows: 6 });
      }
      let best = null;
      let bestScore = 0;
      for (const c of candidates) {
        const sc = scoreCandidate(hint, c);
        if (sc > bestScore) {
          bestScore = sc;
          best = c;
        }
      }
      if (best?.title && bestScore >= 2.5) {
        enriched = best;
        source = "crossref-search";
      } else if (best?.title && bestScore >= 0.5 && hint.year && best.year === hint.year) {
        enriched = best;
        source = "crossref-search-loose";
      }
    }
  }

  if (!enriched?.title) {
    return {
      ...citation,
      metadataEnrichment: { source: "none" },
    };
  }

  return {
    ...citation,
    title: enriched.title || citation.title,
    authors:
      enriched.authors?.length > 0 ? enriched.authors : citation.authors,
    year: enriched.year ?? citation.year,
    doi: enriched.doi || citation.doi,
    url: enriched.url || citation.url,
    abstract:
      enriched.abstract && enriched.abstract.length > 0
        ? enriched.abstract
        : citation.abstract,
    metadataEnrichment: {
      source,
      priorTitle: citation.title,
      priorAuthors: citation.authors,
    },
  };
}

/**
 * @param {object[]} citations
 * @param {{ batchSize?: number, batchDelayMs?: number }} [opts]
 */
export async function enrichCitationRecords(citations, opts = {}) {
  const batchSize = opts.batchSize ?? 4;
  const batchDelayMs = opts.batchDelayMs ?? 180;
  const out = [];
  for (let i = 0; i < citations.length; i += batchSize) {
    const batch = citations.slice(i, i + batchSize);
    const done = await Promise.all(batch.map((c) => enrichSingleCitationRecord(c)));
    out.push(...done);
    if (i + batchSize < citations.length) await delay(batchDelayMs);
  }
  return out;
}

/**
 * Root paper: DOI from metadata or first pages of PDF text.
 * @param {object} paperMetadata
 * @param {string} rawText
 */
export async function enrichRootPaperMetadata(paperMetadata, rawText) {
  const meta = paperMetadata && typeof paperMetadata === "object" ? paperMetadata : {};
  const doi =
    normalizeDoi(meta.doi) ||
    extractFirstDoiFromText(rawText?.slice(0, 8000) || "");
  if (!doi) return null;

  const enriched = await fetchCrossrefWorkByDoi(doi);
  if (!enriched?.title) return null;

  return {
    title: enriched.title,
    authors: enriched.authors?.length ? enriched.authors : meta.authors,
    year: enriched.year ?? meta.year,
    abstract: enriched.abstract || meta.abstract,
    doi: enriched.doi || meta.doi,
    venue: meta.venue,
    metadataEnrichment: { source: "crossref-doi-root" },
  };
}

/**
 * @param {object[]} processedCitations
 * @param {object} paperMetadata
 * @param {{ rawText?: string }} ctx
 */
export async function enrichCitationTreeMetadata(processedCitations, paperMetadata, ctx = {}) {
  console.log(
    `📚 Metadata enrichment: ${processedCitations.length} citations (Crossref)`
  );

  let rootPatch = null;
  try {
    rootPatch = await enrichRootPaperMetadata(paperMetadata, ctx.rawText || "");
    if (rootPatch) {
      console.log(`✅ Root paper metadata enriched via Crossref (DOI)`);
    }
  } catch (e) {
    console.warn(`⚠️ Root metadata enrichment skipped: ${e.message}`);
  }

  let enrichedChildren;
  try {
    enrichedChildren = await enrichCitationRecords(processedCitations);
    const n = enrichedChildren.filter(
      (c) => c.metadataEnrichment?.source && c.metadataEnrichment.source !== "none"
    ).length;
    console.log(`✅ Enriched ${n}/${processedCitations.length} citation rows from Crossref`);
  } catch (e) {
    console.warn(`⚠️ Citation enrichment failed, using extracted metadata: ${e.message}`);
    enrichedChildren = processedCitations;
  }

  return { enrichedChildren, rootPatch };
}
