---
name: Page-Indexed RAG Redesign
overview: Replace the flat-text PDF storage and regex-based context extraction with a page-indexed ingestion pipeline that stores structured, per-page content in Supabase. This new layer serves both the research payload (better excerpts and reasoning for Gemini), zen mode (passage-level retrieval), and citation tree building (pre-indexed citation markers with full-page context).
todos:
  - id: migration
    content: Create Supabase migration for paper_pages, paper_references, citation_contexts tables with tsvector index and auto-populate trigger
    status: completed
  - id: page-indexing-service
    content: Create lib/pageIndexingService.js with ingestPaperPages(), parseAndStoreReferences(), buildCitationContexts(), retrieveRelevantPages(), getPageContext()
    status: completed
  - id: enhance-parser
    content: Add getStructuredPages() to positionAwarePdfParser.js that preserves font metadata for section detection
    status: completed
  - id: research-integration
    content: Update app/api/citation-jobs/process/route.js to use ingestPaperPages() and retrieveRelevantPages() instead of flat extraction
    status: completed
  - id: zen-integration
    content: Update lib/zenModeRAGService.js to use retrieveRelevantPages() instead of Gemini-based paper ranking
    status: completed
  - id: tree-integration
    content: Update lib/paper_search/citationGraph.js and lib/citationExtractor.js to use page-indexed data for citation context
    status: completed
  - id: deprecate-context-extractor
    content: Deprecate lib/paper_search/contextExtractor.js with fallback path for papers not yet re-indexed
    status: completed
isProject: false
---

# Page-Indexed RAG Redesign

## What This Solves

The current system stores PDF text as one flat blob in `paper_content.full_text`, then uses keyword overlap (`extractRelevantExcerpt`) and 60+ regex patterns (`contextExtractor.js`) to find relevant passages at query time. This redesign stores structured, per-page content at ingestion time so that retrieval, citation context, and Gemini prompts all improve without adding infrastructure complexity.

## Architecture Overview

```mermaid
flowchart TD
    subgraph ingestion [Ingestion Pipeline - New]
        PDF[PDF Buffer] --> Parser[positionAwarePdfParser.js - Enhanced]
        Parser --> PageSplitter[Page Splitter + Section Detector]
        PageSplitter --> PageStore["paper_pages table (per-page rows)"]
        PageSplitter --> RefParser[Reference Section Parser]
        RefParser --> RefStore["paper_references table"]
        PageStore --> CitScan[Citation Marker Scanner]
        CitScan --> CitStore["citation_contexts table"]
        PageStore --> TSVector["tsvector index (full-text search)"]
    end

    subgraph consumers [Consumers - Modified]
        ResearchJob["Research Job (process/route.js)"] -->|"uses"| Retrieval
        ZenMode["Zen Mode (zenModeRAGService.js)"] -->|"uses"| Retrieval
        TreeBuild["Citation Tree (citationGraph.js)"] -->|"uses"| CitStore
        Retrieval["retrieveRelevantPages()"] -->|"SQL full-text search"| PageStore
    end
```



## Database Schema (New Tables)

Three new tables. The existing `paper_content` table stays as-is for backward compatibility but new code writes to both.

### Table 1: `paper_pages`

Stores one row per page per paper. This is the core retrieval unit.

```sql
CREATE TABLE public.paper_pages (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
    page_number INTEGER NOT NULL,
    content TEXT NOT NULL,
    section_type TEXT DEFAULT 'body',
    section_heading TEXT,
    page_summary TEXT,
    citations_on_page JSONB DEFAULT '[]'::jsonb,
    font_meta JSONB DEFAULT '{}'::jsonb,
    token_count INTEGER DEFAULT 0,
    search_vector TSVECTOR,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(saved_paper_id, page_number)
);

CREATE INDEX idx_paper_pages_search ON paper_pages USING GIN(search_vector);
CREATE INDEX idx_paper_pages_paper_id ON paper_pages(saved_paper_id);
CREATE INDEX idx_paper_pages_section ON paper_pages(saved_paper_id, section_type);
```

**Key fields**:

- `section_type`: `'abstract'`, `'introduction'`, `'methods'`, `'results'`, `'discussion'`, `'references'`, `'conclusion'`, `'body'` -- detected via font-size heuristics
- `citations_on_page`: `[{"marker": "[3]", "type": "numbered", "position": 234}, {"marker": "(Smith, 2019)", "type": "author_year", "position": 567}]`
- `search_vector`: auto-populated from `content` via trigger
- `font_meta`: `{"median_font_size": 10, "max_font_size": 14, "headings": ["3.1 Methods"]}` -- preserved from parser

### Table 2: `paper_references`

Stores parsed references from the reference section. One row per reference per paper.

```sql
CREATE TABLE public.paper_references (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
    ref_number INTEGER,
    raw_text TEXT NOT NULL,
    title TEXT,
    authors JSONB DEFAULT '[]'::jsonb,
    year INTEGER,
    doi TEXT,
    url TEXT,
    venue TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(saved_paper_id, ref_number)
);

CREATE INDEX idx_paper_references_paper_id ON paper_references(saved_paper_id);
```

### Table 3: `citation_contexts`

Pre-computed citation contexts. Links a citation marker on a page to its reference.

```sql
CREATE TABLE public.citation_contexts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
    reference_id UUID REFERENCES public.paper_references(id) ON DELETE CASCADE,
    page_id UUID REFERENCES public.paper_pages(id) ON DELETE CASCADE,
    citation_marker TEXT NOT NULL,
    context_text TEXT NOT NULL,
    page_number INTEGER,
    section_type TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_citation_contexts_paper_id ON citation_contexts(saved_paper_id);
CREATE INDEX idx_citation_contexts_reference_id ON citation_contexts(reference_id);
```

### Auto-populate tsvector via trigger

```sql
CREATE OR REPLACE FUNCTION paper_pages_search_vector_trigger() RETURNS trigger AS $$
BEGIN
    NEW.search_vector := to_tsvector('english', COALESCE(NEW.content, '') || ' ' || COALESCE(NEW.section_heading, ''));
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tsvector_update_paper_pages
    BEFORE INSERT OR UPDATE ON paper_pages
    FOR EACH ROW EXECUTE FUNCTION paper_pages_search_vector_trigger();
```

## New Backend Module: `lib/pageIndexingService.js`

This is the core new file. It handles ingestion (PDF to pages) and retrieval (query to relevant pages). Every other consumer imports from here.

### Function 1: `ingestPaperPages(savedPaperId, pdfBuffer, userId)`

Called during research job processing and when papers are saved. Replaces the flat `extractAndStorePaperContent` flow.

**Steps**:

1. Parse PDF with `positionAwarePdfParser.js` (already extracts per-page data with font sizes and positions)
2. For each page, compute `section_type` using font-size headings:
  - Calculate median font size across all pages
  - Any line with `fontSize > median * 1.2` AND matching a section keyword = section heading
  - Section keywords: `abstract, introduction, related work, background, methods, methodology, experimental, results, discussion, conclusion, references, bibliography, acknowledgments, appendix`
  - Propagate section type to subsequent pages until a new heading is found
3. For each non-reference page, scan for citation markers:
  - Numbered: `/\[(\d+)\]/g`, `/\[(\d+(?:,\s*\d+)*)\]/g`
  - Author-year: `/\(([A-Z][a-z]+(?:\s+(?:et\s+al\.|&\s+[A-Z][a-z]+))?),?\s*(\d{4})\)/g`
  - Superscript: detected via font-size (items with `fontSize < median * 0.8` adjacent to regular text)
4. Store each page in `paper_pages` with content, section_type, citations_on_page, font_meta
5. Also store the full concatenated text in `paper_content.full_text` for backward compatibility
6. Return the array of page records

### Function 2: `parseAndStoreReferences(savedPaperId, referencePages)`

Called after ingestion. Takes pages where `section_type = 'references'` and parses individual references.

**Steps**:

1. Concatenate text from reference pages
2. Split into individual references using the existing `splitReferenceEntries` logic from [lib/citationExtractor.js](lib/citationExtractor.js) (reuse, not rewrite)
3. For each reference, extract title, authors, year, DOI, URL using existing `parseReferenceEntry` logic
4. Store in `paper_references`
5. Return the array of reference records

### Function 3: `buildCitationContexts(savedPaperId, pages, references)`

Called after references are parsed. Pre-computes citation contexts.

**Steps**:

1. For each page with `citations_on_page` entries:
  - For each citation marker on that page, extract 2-3 sentences surrounding it (500-800 chars)
  - Match the marker to a reference:
    - Numbered `[3]` maps to `paper_references` where `ref_number = 3`
    - Author-year `(Smith, 2019)` fuzzy-matches against `paper_references.authors` + `year`
  - Store in `citation_contexts` with the page_id, reference_id, context_text, section_type
2. Return the array of context records

### Function 4: `retrieveRelevantPages(query, options)`

The shared retrieval function used by research jobs, zen mode, and tree building.

**Signature**:

```javascript
export async function retrieveRelevantPages(query, {
  savedPaperIds = [],       // Filter to specific papers (for zen mode projects)
  excludeSections = ['references'],  // Skip reference pages by default
  limit = 15,
  sectionFilter = null      // Optional: only retrieve from 'methods', 'results', etc.
})
```

**Implementation**:

```sql
SELECT pp.*, sp.name as paper_title
FROM paper_pages pp
JOIN saved_papers sp ON sp.id = pp.saved_paper_id
WHERE pp.saved_paper_id = ANY($1)
  AND pp.section_type != ALL($2)
  AND pp.search_vector @@ plainto_tsquery('english', $3)
ORDER BY ts_rank(pp.search_vector, plainto_tsquery('english', $3)) DESC
LIMIT $4;
```

If fewer than 5 results are returned, expand the query using Gemini Flash to generate synonyms and search again. This is the only Gemini call in the retrieval path, and it only fires when needed.

### Function 5: `getPageContext(savedPaperId, citationMarker)`

For citation tree building. Returns the full page content where a citation marker appears.

```javascript
export async function getPageContext(savedPaperId, citationMarker) {
  // Query citation_contexts for this marker
  // Returns: { context_text, page_number, section_type, reference }
}
```

## Integration Points (What Changes in Existing Files)

### 1. Research Job Processing: [app/api/citation-jobs/process/route.js](app/api/citation-jobs/process/route.js)

**Current flow** (lines 828-880):

- Essential papers selected first based on metadata heuristics (citation count, accessibility score)
- `extractFullTextFromTopPapers()` downloads PDFs only for those selected essentials
- `extractRelevantExcerpt()` uses keyword overlap to find 500-char excerpts

**New flow** (ingestion-first, then selection):

1. After deduplication and accessibility filtering, take the top candidate papers (up to ~30)
2. Call `ingestPaperPages()` for each candidate -- downloads PDF, parses into pages, stores in `paper_pages`
3. Now that all candidates have indexed pages, call `retrieveRelevantPages(query, { savedPaperIds: candidateIds })` to rank candidates by actual content relevance (`ts_rank`)
4. Select essential papers (top 5-15) based on combined score: page relevance rank + network score + accessibility
5. For each essential paper, build excerpt from its top-ranked pages (first 800 chars of highest-ranked page)
6. Send page-level excerpts (with section labels) to Gemini for reading reasons, action items, and summary generation
7. Remaining candidates become additional papers with exclusion reasons

**Why this ordering matters**: The current system selects essentials from metadata alone (title, abstract, citation count), then extracts text. By ingesting first, selection is informed by actual full-text relevance to the query. A paper with a generic title but highly relevant methods section now gets surfaced.

**Backward compatibility**: `paper.fullText` and `paper.hasFullText` fields are still populated from concatenated page content so the frontend data contract does not change.

### Research Job Sequence Flow

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant Router as /api/router
    participant Jobs as /api/citation-jobs
    participant Process as process/route.js
    participant Search as successiveSearch
    participant PIS as pageIndexingService
    participant Parser as positionAwarePdfParser
    participant DB as Supabase
    participant Gemini as Gemini API

    FE->>Router: POST /api/router {message, mode: research}
    Router->>Jobs: POST /api/citation-jobs {jobType: research, title}
    Jobs->>DB: INSERT citation_jobs (status: pending)
    Jobs-->>Router: {jobId, status: processing}
    Router-->>FE: {jobId, jobSubmitted: true}

    Note over FE,DB: Frontend polls /api/citation-jobs/status/{jobId} every 2s

    Jobs->>Process: triggerBackgroundProcessing(jobId, title)

    rect rgb(40, 40, 40)
        Note over Process,Search: Phase 1: Paper Discovery (0-80%)
        Process->>Search: successiveSearch(title)
        Search->>Search: 4 iterations across Scopus, arXiv, Crossref, OpenAlex, PubMed
        Search-->>Process: {results: ~50-100 papers}
    end

    rect rgb(40, 40, 40)
        Note over Process,DB: Phase 2: Dedup + Filter (82-87%)
        Process->>Process: deduplicatePapers()
        Process->>Process: filterAccessiblePapers()
        Process->>Process: calculateNetworkRelevanceScore()
        Note over Process: ~30 candidate papers remain
    end

    rect rgb(40, 40, 40)
        Note over Process,DB: Phase 3: Page Ingestion (87-92%)
        loop For each candidate paper (up to 30)
            Process->>PIS: ingestPaperPages(paperId, pdfBuffer)
            PIS->>Parser: getStructuredPages(pdfBuffer)
            Parser-->>PIS: [{pageNum, lines, fontSize, positions}]
            PIS->>PIS: detectSections(pages) via font-size heuristics
            PIS->>PIS: scanCitationMarkers(pages)
            PIS->>DB: INSERT paper_pages (content, section_type, citations_on_page, search_vector)
            PIS->>DB: INSERT paper_content (full_text) for backward compat
            PIS-->>Process: pageRecords[]
        end
    end

    rect rgb(40, 40, 40)
        Note over Process,DB: Phase 4: Content-Aware Selection (92-94%)
        Process->>PIS: retrieveRelevantPages(query, {savedPaperIds: candidateIds})
        PIS->>DB: SELECT ... WHERE search_vector @@ query ORDER BY ts_rank DESC
        DB-->>PIS: top 15 pages ranked by content relevance
        PIS-->>Process: rankedPages[]
        Process->>Process: Score papers: pageRelevance + networkScore + accessibility
        Process->>Process: Top 5-15 = essentialPapers, rest = additionalPapers
        Note over Process: Each essential paper has its best page as excerpt
    end

    rect rgb(40, 40, 40)
        Note over Process,Gemini: Phase 5: Enrichment (94-98%)
        Process->>Gemini: Generate reading reasons per essential paper (with page excerpts + section labels)
        Gemini-->>Process: readingReasons[], actionItems[], evidenceRoles
        Process->>Gemini: Generate exclusion reasons for additional papers
        Gemini-->>Process: exclusionReasons[]
        Process->>Gemini: Generate summary (title, declaration, selectionCriteria, howToProceed)
        Gemini-->>Process: summary{}
    end

    rect rgb(40, 40, 40)
        Note over Process,DB: Phase 6: Save Result (100%)
        Process->>Process: Assemble {essentialPapers, additionalPapers, summary}
        Process->>DB: UPDATE citation_jobs SET result_json, status=complete
    end

    FE->>Jobs: GET /api/citation-jobs/status/{jobId}
    Jobs->>DB: SELECT status, result_json FROM citation_jobs
    DB-->>Jobs: {status: complete, result_json: {...}}
    Jobs-->>FE: {status: complete, result: {essentialPapers, additionalPapers, summary}}
    FE->>FE: processResearchResponse() and render
```

### 2. Zen Mode: [lib/zenModeRAGService.js](lib/zenModeRAGService.js)

**Current flow**:

- `retrieveRelevantPapers()` sends all paper summaries to Gemini for ranking
- `buildRAGContext()` gets full text from `paper_content`, extracts 1000-char keyword excerpts
- `generateZenModeResponse()` sends context to Gemini Pro

**New flow**:

- Replace `retrieveRelevantPapers()` + `buildRAGContext()` with:
  1. Get all `saved_paper_ids` in the project
  2. Call `retrieveRelevantPages(query, { savedPaperIds })` -- returns top 15 pages across all papers
  3. Group pages by paper, format as context:
    ```
     [Paper 1: "Multimodal Emotion Detection"] (page 5, Methods)
     "We employed a dual-stream architecture combining facial action units..."

     [Paper 1: "Multimodal Emotion Detection"] (page 8, Results)
     "The fusion model achieved 87.3% accuracy on IEMOCAP..."
    ```
  4. Send to `generateZenModeResponse()` (unchanged)

**Key improvement**: Passage-level retrieval instead of paper-level. The LLM sees the actual relevant paragraphs, not keyword-matched sentences from a flat blob.

### 3. Citation Tree: [lib/paper_search/citationGraph.js](lib/paper_search/citationGraph.js) + [lib/citationExtractor.js](lib/citationExtractor.js)

**Current flow**:

- Downloads PDF, extracts flat text
- 10-strategy regex extraction in `contextExtractor.js` with 100-char context windows
- Reference section detected by regex on flat text

**New flow**:

- After PDF download, call `ingestPaperPages()` to get structured pages
- Reference section is already identified (pages with `section_type = 'references'`)
- Call `parseAndStoreReferences()` on reference pages
- Call `buildCitationContexts()` to pre-compute all contexts
- For relationship classification, use `getPageContext()` to get full-page context (500-800 tokens) instead of 100-char regex snippets
- `contextExtractor.js` is no longer needed for new papers (kept for backward compat with already-processed papers)

### 4. Enhanced positionAwarePdfParser: [lib/positionAwarePdfParser.js](lib/positionAwarePdfParser.js)

**Current state**: Already extracts per-page data with font sizes, x/y positions, and line grouping. But this metadata is discarded after footnote extraction.

**Changes**:

- Add a new method `getStructuredPages()` that returns page data with font metadata preserved
- The existing `processPageContent()` (line 146) already produces `{ pageNum, lines, pageHeight, pageWidth }` with `fontSize` per line -- this is exactly what `ingestPaperPages()` needs for section detection
- No changes to the existing parsing logic, just expose the already-computed data

## What Gets Deleted / Deprecated

- [lib/paper_search/contextExtractor.js](lib/paper_search/contextExtractor.js) (851 lines) -- deprecated. New papers use `citation_contexts` table. Kept for backward compat.
- `extractRelevantExcerpt()` in [lib/zenModeRAGService.js](lib/zenModeRAGService.js) -- replaced by `retrieveRelevantPages()`
- `extractFullTextFromPaper()` in [app/api/citation-jobs/process/route.js](app/api/citation-jobs/process/route.js) -- replaced by `ingestPaperPages()`
- The Gemini-as-search-engine call in `retrieveRelevantPapers()` -- replaced by PostgreSQL full-text search

## Migration Path

The existing `paper_content` table continues to work. New code writes to both `paper_content` (full blob, backward compat) and `paper_pages` (structured). Consumers check for `paper_pages` first, fall back to `paper_content` if a paper hasn't been re-indexed.

## File Summary


| File                                                    | Action                                                               |
| ------------------------------------------------------- | -------------------------------------------------------------------- |
| `supabase/migrations/YYYYMMDD_create_page_indexing.sql` | NEW -- creates 3 tables + indexes + triggers                         |
| `lib/pageIndexingService.js`                            | NEW -- core module with 5 functions                                  |
| `lib/positionAwarePdfParser.js`                         | MODIFY -- add `getStructuredPages()` method                          |
| `app/api/citation-jobs/process/route.js`                | MODIFY -- replace `extractFullTextFromPaper` with `ingestPaperPages` |
| `lib/zenModeRAGService.js`                              | MODIFY -- replace Gemini ranking with `retrieveRelevantPages`        |
| `lib/paper_search/citationGraph.js`                     | MODIFY -- use page-indexed data for tree building                    |
| `lib/citationExtractor.js`                              | MODIFY -- reference parsing reused, context extraction replaced      |
| `lib/paper_search/contextExtractor.js`                  | DEPRECATE -- no longer called for new papers                         |


