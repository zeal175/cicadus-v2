import crypto from "crypto";
import { fetchForwardCitations } from "@/lib/enhancedNetworkScoring.js";
import { getLibraryPaperSelection } from "@/lib/logosRelationshipService.js";
import { isModernArxivId, stripArxivVersion } from "@/lib/paper_search/semanticScholar.js";

const PER_PAPER_LIMIT = 18;
const CONCURRENCY = 2;
const GLOBAL_CAP = 80;

function normalizeDoi(doi) {
  if (!doi) return null;
  const match = String(doi).match(/10\.\d{4,}\/[^\s"'<>]+/i);
  return match ? match[0].replace(/[).,;:]+$/, "").toLowerCase() : null;
}

function extractArxivFromText(text) {
  if (!text) return null;
  const match = String(text).match(/(\d{4}\.\d{4,5})(?:v\d+)?/i);
  if (!match) return null;
  const id = stripArxivVersion(match[1]);
  return isModernArxivId(id) ? id : null;
}

function resolveLibraryDoi(tree) {
  if (!tree || typeof tree !== "object") return null;
  return normalizeDoi(tree.doi || tree.externalIds?.DOI);
}

function resolveLibraryArxiv(paper) {
  const tree = paper.citationTree || {};
  const candidates = [
    tree.arxivId,
    paper.rootPaperId,
    paper.title,
    paper.name,
    tree.title,
    tree.pdfUrl,
    tree.url,
    ...(Array.isArray(tree.links)
      ? tree.links.map((link) => (typeof link === "object" ? link.value || link.url : link))
      : []),
  ];

  for (const candidate of candidates) {
    const arxivId = extractArxivFromText(candidate);
    if (arxivId) return arxivId;
  }

  return null;
}

function libraryPaperToSeed(paper) {
  const tree = paper.citationTree || {};
  const doi = resolveLibraryDoi(tree);
  const arxivId = resolveLibraryArxiv(paper);
  const url = tree.pdfUrl || tree.url || null;

  if (!doi && !arxivId && !url) return null;
  return {
    doi,
    arxivId,
    url,
    title: paper.title,
    preferArxiv: Boolean(arxivId),
  };
}

function discoveryKey(paper) {
  const doi = normalizeDoi(paper.doi);
  if (doi) return `doi:${doi}`;
  if (paper.paperId) return `ss:${paper.paperId}`;
  const title = String(paper.title || "").trim().toLowerCase();
  if (title) return `title:${crypto.createHash("sha1").update(title).digest("hex")}`;
  return `hash:${crypto.createHash("sha1").update(JSON.stringify(paper)).digest("hex")}`;
}

function normalizeCitingHit(raw) {
  const paper = raw.citingPaper || raw;
  const authors = Array.isArray(paper.authors)
    ? paper.authors.map((a) => (typeof a === "string" ? a : a?.name)).filter(Boolean)
    : [];
  const doi =
    normalizeDoi(paper.doi) ||
    normalizeDoi(paper.externalIds?.DOI);
  return {
    paperId: paper.paperId || null,
    title: paper.title || "Untitled",
    authors,
    year: paper.year || null,
    doi,
    url: paper.url || (doi ? `https://doi.org/${doi}` : null),
    abstract: paper.abstract || "",
    source: raw.source || paper.source || "semantic_scholar",
  };
}

async function runPool(items, worker, concurrency) {
  if (items.length === 0) return;
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const i = index;
      index += 1;
      await worker(items[i], i);
    }
  });
  await Promise.all(runners);
}

export async function discoverCitingPapersForLibrary({ userId, selectedPaperIds = [] }) {
  const papers = await getLibraryPaperSelection({ userId, selectedPaperIds });
  const libraryDois = new Set(
    papers.map((p) => resolveLibraryDoi(p.citationTree)).filter(Boolean)
  );
  const libraryTitles = new Set(
    papers.map((p) => String(p.title || "").trim().toLowerCase()).filter(Boolean)
  );

  const discovered = new Map();
  let seeds = 0;
  let skippedNoId = 0;
  let apiErrors = 0;
  const failedSeeds = [];

  await runPool(
    papers,
    async (libraryPaper) => {
      const seed = libraryPaperToSeed(libraryPaper);
      if (!seed) {
        skippedNoId += 1;
        return;
      }
      seeds += 1;

      let citing = [];
      try {
        const result = await fetchForwardCitations({
          doi: seed.doi,
          arxivId: seed.arxivId,
          url: seed.url,
          title: seed.title,
          preferArxiv: seed.preferArxiv,
        });
        citing = result.citations || [];
        if (result.ssError && citing.length === 0) {
          apiErrors += 1;
          failedSeeds.push({
            paperId: libraryPaper.id,
            seed: seed.arxivId || seed.doi || seed.url,
            reason: result.ssError,
          });
        }
      } catch (error) {
        apiErrors += 1;
        failedSeeds.push({
          paperId: libraryPaper.id,
          reason: error?.message || "fetch_failed",
        });
        citing = [];
      }

      for (const raw of citing.slice(0, PER_PAPER_LIMIT)) {
        if (discovered.size >= GLOBAL_CAP) return;
        const hit = normalizeCitingHit(raw);
        const key = discoveryKey(hit);
        if (hit.doi && libraryDois.has(hit.doi)) continue;
        if (libraryTitles.has(String(hit.title || "").trim().toLowerCase())) continue;

        const existing = discovered.get(key);
        if (existing) {
          if (!existing.citedLibraryPaperIds.includes(libraryPaper.id)) {
            existing.citedLibraryPaperIds.push(libraryPaper.id);
          }
          continue;
        }

        discovered.set(key, {
          ...hit,
          discoveryKey: key,
          citedLibraryPaperIds: [libraryPaper.id],
        });
      }
    },
    CONCURRENCY
  );

  const discoveredPapers = Array.from(discovered.values());

  return {
    discoveredPapers,
    stats: {
      seeds,
      hits: discoveredPapers.length,
      skippedNoId,
      librarySize: papers.length,
      apiErrors,
      failedSeeds: failedSeeds.slice(0, 10),
    },
  };
}

export function mergeCitingDiscoveriesIntoGraph(graph, { discoveredPapers, stats }) {
  if (!graph || !Array.isArray(graph.nodes)) return graph;

  const nodes = [...graph.nodes];
  const links = [...graph.links];
  const linkKeys = new Set(
    links.map((l) => {
      const s = typeof l.source === "object" ? l.source.id : l.source;
      const t = typeof l.target === "object" ? l.target.id : l.target;
      return `${s}:${t}`;
    })
  );

  for (const hit of discoveredPapers || []) {
    const nodeId = `discovery:${hit.discoveryKey}`;
    if (!nodes.some((n) => n.id === nodeId)) {
      nodes.push({
        id: nodeId,
        nodeType: "discovery",
        title: hit.title,
        authors: hit.authors || [],
        year: hit.year,
        doi: hit.doi,
        url: hit.url || "#",
        abstract: hit.abstract || "",
        relationship: { type: "cites_library" },
        citedLibraryPaperIds: hit.citedLibraryPaperIds || [],
        citations: (hit.citedLibraryPaperIds || []).length,
        externalSource: hit.source,
      });
    }

    const paperNodeIds = new Set(
      nodes.filter((n) => n.nodeType === "paper").map((n) => n.id)
    );

    for (const libraryId of hit.citedLibraryPaperIds || []) {
      const target = `paper:${libraryId}`;
      if (!paperNodeIds.has(target)) continue;
      const linkKey = `${nodeId}:${target}`;
      if (linkKeys.has(linkKey)) continue;
      linkKeys.add(linkKey);
      links.push({
        source: nodeId,
        target,
        type: "cites_library",
        relationship: { type: "cites_library", confidence: 0.85 },
      });
    }
  }

  return {
    ...graph,
    nodes,
    links,
    metadata: {
      ...(graph.metadata || {}),
      citingDiscovery: {
        ...stats,
        discoveredCount: discoveredPapers?.length || 0,
      },
    },
  };
}
