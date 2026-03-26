# Citation tree: endpoints and pipelines

Two different backends can populate the citation tree UI. They are **not** guaranteed to return the same `children` or metadata.

## PDF-backed pipeline (canonical for uploads / cron / jobs)

- **Entry:** `POST /api/citations/tree` (upload), `GET /api/citations/tree?id=…`, `POST /api/citations/cron`, `POST /api/citation-jobs/...` processing.
- **Build:** `buildCitationTreeFromContent` in `app/api/citations/tree/route.js`.
- **Sources:** arXiv PDF or uploaded PDF; text via `pdf-parse` with a **dual track** (`linear` + newline-preserving) for references vs. in-text search.
- **Extraction:** `CitationExtractor` (`lib/citationExtractor.js`) — reference section detection, parsing, callout matching, optional merge of **position-aware footnotes** (`lib/positionAwarePdfParser.js`).
- **Relationships:** `SequentialCitationProcessor` + `GeminiValidator`, using **tail-of-document + per-citation windows** in prompts (`lib/relationshipPromptContext.js`), not only the first N characters of the PDF.

## Semantic Scholar path (arXiv ID via semantic API)

- **Entry:** `GET /api/citations/semantic?id=<arxivId>`.
- **Build:** `buildCitationTree` in `lib/paper_search/citationGraph.js`.
- **Sources:** Semantic Scholar reference list + PDF context from `pdfCitationExtractor` — no `CitationExtractor` pass.

## Job ID refetch (popup / saved jobs)

- **Entry:** `GET /api/citations/semantic?id=<uuid>` when `id` is a citation job UUID.
- **Storage:** Completed jobs store the tree under `result.citationTree` (with legacy `result.tree` supported). Resolver: `getCitationTreeFromJobResult` in `lib/citationTreePayload.js`.

## Accuracy expectations

PDF layout, two-column text, and citation style vary widely. The pipeline aims to improve **in-text ↔ bibliography** alignment (including numbered styles when the reference list is predominantly numbered), but **100% accuracy is not guaranteed**.
