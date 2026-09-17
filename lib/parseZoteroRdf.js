/**
 * Parse Zotero "Zotero RDF" export (.rdf = RDF/XML) into shapes compatible with
 * normalizeZoteroItem() in saved-papers zotero import routes.
 */

import { load } from "cheerio";

function normSpace(s) {
  return typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "";
}

function attrAbout(el, $) {
  const n = $(el);
  return normSpace(n.attr("rdf:about") || n.attr("about") || "");
}

/**
 * Walk up from a node to the nearest element carrying rdf:about (item root).
 */
function findItemRoot($, start) {
  let cur = start;
  while (cur && cur.type === "tag") {
    const about = attrAbout(cur, $);
    if (about) return cur;
    cur = cur.parent;
  }
  return null;
}

function textFirst($, root, selectors) {
  for (const sel of selectors) {
    const t = normSpace($(root).find(sel).first().text());
    if (t) return t;
  }
  return "";
}

function extractCreators($, root) {
  const creators = [];
  const seen = new Set();

  $(root)
    .find(
      "dc\\:creator, dcterms\\:creator, creator"
    )
    .each((_, creatorEl) => {
      const person = $(creatorEl).find("foaf\\:Person, Person").first();
      if (person.length) {
        const surname = normSpace(person.find("foaf\\:surname, surname").first().text());
        const given = normSpace(person.find("foaf\\:givenName, givenName, foaf\\:name").first().text());
        const full = [given, surname].filter(Boolean).join(" ").trim();
        const name = full || normSpace(person.text());
        if (name && !seen.has(name)) {
          seen.add(name);
          creators.push({
            creatorType: "author",
            firstName: given || undefined,
            lastName: surname || undefined,
            name: name || undefined,
          });
        }
      } else {
        const literal = normSpace($(creatorEl).clone().children().remove().end().text()) || normSpace($(creatorEl).text());
        if (literal && !seen.has(literal)) {
          seen.add(literal);
          creators.push({ name: literal });
        }
      }
    });

  return creators;
}

function yearFromDate(dateStr) {
  if (!dateStr) return null;
  const m = String(dateStr).match(/\d{4}/);
  return m ? m[0] : null;
}

/**
 * @param {string} rdfXml
 * @returns {Array<{ data: Record<string, unknown>, key?: string }>}
 */
export function parseZoteroRdfToImportItems(rdfXml) {
  if (!rdfXml || typeof rdfXml !== "string") return [];

  const trimmed = rdfXml.trim();
  if (!trimmed.includes("<") || !trimmed.includes(">")) return [];

  const $ = load(trimmed, { xmlMode: true, decodeEntities: true });

  const rootsByAbout = new Map();

  const titleSelectors = [
    "dcterms\\:title",
    "dc\\:title",
    "title",
    "bibo\\:shortTitle",
  ];

  $("dcterms\\:title, dc\\:title, title").each((_, titleEl) => {
    const titleText = normSpace($(titleEl).text());
    if (!titleText) return;

    const root = findItemRoot($, titleEl);
    if (!root) return;

    const about = attrAbout(root, $);
    if (!about) return;

    if (!rootsByAbout.has(about)) {
      rootsByAbout.set(about, root);
    }
  });

  // Fallback: any element with rdf:about that looks like an item (has type or title)
  if (rootsByAbout.size === 0) {
    $("*[rdf\\:about]").each((_, el) => {
      const about = attrAbout(el, $);
      if (!about || about.includes("attachment") || about.includes("collection")) return;

      const title = textFirst($, el, titleSelectors);
      if (title) rootsByAbout.set(about, el);
    });
  }

  const items = [];

  rootsByAbout.forEach((root, about) => {
    const title =
      textFirst($, root, titleSelectors) ||
      normSpace($(root).find("dcterms\\:title, dc\\:title").first().text());

    if (!title) return;

    const abstract =
      textFirst($, root, [
        "dcterms\\:abstract",
        "dc\\:description",
        "bibo\\:abstract",
        "abstract",
        "description",
      ]) || "";

    const dateStr =
      textFirst($, root, ["dcterms\\:date", "dc\\:date", "date", "prism\\:publicationDate"]) || "";

    const doi =
      textFirst($, root, [
        "bibo\\:doi",
        "prism\\:doi",
        "doi",
      ]) || null;

    const url =
      textFirst($, root, ["dcterms\\:identifier", "bibo\\:uri", "dc\\:identifier", "url", "link"]) ||
      null;

    const creators = extractCreators($, root);

    const externalId = about.replace(/^.*\//, "").replace(/^#/, "") || null;

    items.push({
      key: externalId || undefined,
      data: {
        key: externalId || undefined,
        title,
        abstractNote: abstract,
        date: dateStr || undefined,
        DOI: doi || undefined,
        doi: doi || undefined,
        url: url || undefined,
        creators,
      },
    });
  });

  return items;
}
