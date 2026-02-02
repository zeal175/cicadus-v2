# Research Process: Mermaid Flow

This document describes the end-to-end flow for a **research** query (e.g. *"artificial intelligence on cognitive debt"*) so you can see how the system works and where to fine-tune it.

---

## High-level flow (single diagram)

```mermaid
flowchart TB
  subgraph Client["Client (chat-form.jsx)"]
    A[User: "artificial intelligence on cognitive debt"]
    A --> B[POST /api/router]
    B --> C{Response}
    C -->|jobId + status: processing| D[Show loading UI + thought queue]
    D --> E[Poll /api/citation-jobs/status/:jobId]
    E --> F{status}
    F -->|complete| G[GET result_json]
    G --> H[processResearchResponse]
    H --> I[Render summary, essential papers, additional papers]
  end

  subgraph Router["/api/router/route.js"]
    R1[Parse message + optional mode]
    R1 --> R2[Intent detection]
    R2 --> R3{intent}
    R3 -->|research| R4[Extract topic from message]
    R4 --> R5[POST /api/citation-jobs]
    R5 --> R6[Return jobId, status: processing]
  end

  subgraph Jobs["/api/citation-jobs/route.js"]
    J1[Create row in citation_jobs]
    J1 --> J2[setImmediate: processResearchJobInBackground]
    J2 --> J3[Return jobId to router]
  end

  subgraph Process["/api/citation-jobs/process/route.js (background)"]
    P1[processResearchJobInBackground]
    P1 --> P2[Successive search]
    P2 --> P3[Deduplicate]
    P3 --> P4[Network scoring + sort]
    P4 --> P5[Select essential + additional]
    P5 --> P6[Extract text + excerpts]
    P6 --> P7[Exclusion reasons + reading reasons + action items]
    P7 --> P8[How to Proceed + selection criteria]
    P8 --> P9[Save result_json, status: complete]
  end

  B --> R1
  R6 --> C
  R5 --> J1
  J2 --> P1
  P9 --> F
```

---

## Step-by-step flow (detailed)

### 1. User → Router (intent & topic)

```mermaid
flowchart LR
  A["User message: e.g. 'artificial intelligence on cognitive debt'"]
  B[Router: intent detection]
  C[Research keywords / scientific terms / question patterns OR mode=research]
  D[Topic extraction: strip prefixes, normalize]
  E["Topic used as title: e.g. 'artificial intelligence cognitive debt'"]
  A --> B --> C --> D --> E
```

- **Where:** `app/api/router/route.js`
- **Fine-tune:** Heuristics for `researchKeywords`, `scientificTerms`, `researchQuestionPatterns`; topic extraction regex (e.g. "find papers about", "what do you think about").

---

### 2. Router → Citation job creation

```mermaid
flowchart LR
  A[Router]
  B[POST /api/citation-jobs]
  C[Body: jobType: 'research', title: topic]
  D[Citation jobs: insert citation_jobs row]
  E[setImmediate: run process in background]
  F[Return jobId to router]
  G[Router returns jobId + status: processing to client]
  A --> B --> C --> D --> E --> F --> G
```

- **Where:** `app/api/router/route.js` (research branch), `app/api/citation-jobs/route.js`
- **Fine-tune:** Job deduplication (same user + title + pending/processing), timeout / retries if you later call an external processor.

---

### 3. Successive search (0% → 80%)

```mermaid
flowchart TB
  subgraph SS["lib/paper_search/successiveSearch.js"]
    S0[Clean query + intent signature]
    S1[Generate search plan + iterations]
    S2[Iteration 1: broad exploration]
    S3[Execute iteration: aggregator → sources]
    S4[generateIterativeSummary]
    S5[Update plan from results]
    S6[Iteration 2: focused search]
    S7[Iteration 3: complementary search]
    S8[Early exit if enough high-quality results]
    S9[Return results + intentSignature + searchHistory]
  end
  S0 --> S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> S7 --> S8 --> S9
```

- **Where:** `app/api/citation-jobs/process/route.js` → `successiveSearch(title, { onProgress })` in `lib/paper_search/successiveSearch.js`
- **Progress:** `updateJobProgress(jobId, 0–80, message)` via `onProgress` and after search.
- **Fine-tune:** Number of iterations, early-termination thresholds, which sources are used in each iteration (`executeIteration`), `generateIterativeSummary` prompts.

---

### 4. Deduplication & accessibility (82% → 85%)

```mermaid
flowchart LR
  A[researchResults]
  B[deduplicatePapers]
  C[Filter accessible papers: fullText, pdfUrl, arXiv, DOI+abstract]
  D[accessiblePapers]
  A --> B --> C --> D
```

- **Where:** `app/api/citation-jobs/process/route.js` (deduplication + accessibility filter).
- **Fine-tune:** `deduplicatePapers` logic; accessibility rules (e.g. minimum abstract length, what counts as “has PDF”).

---

### 5. Network-based scoring & sort (85% → 87%)

```mermaid
flowchart TB
  A[accessiblePapers + title + intentSignature]
  B[calculateNetworkRelevanceScore per paper]
  C[valueScore, relevanceScore, connectionDistance]
  D[Sort: connectionDistance then valueScore]
  E[Optional: discoverPapersFromCitationNetworks]
  F[Re-score discovered papers, merge, re-sort]
  G[sortedPapers]
  A --> B --> C --> D --> E --> F --> G
```

- **Where:** `lib/enhancedNetworkScoring.js` (`calculateNetworkRelevanceScore`, `discoverPapersFromCitationNetworks`), `app/api/citation-jobs/process/route.js`.
- **Fine-tune:** Scoring formula, connection types, thresholds for “top relevant” papers and citation discovery timeout.

---

### 6. Essential vs additional papers (88%) + evidence roles & limits (95%)

```mermaid
flowchart TB
  A[sortedPapers]
  B[getAccessibilityScore per paper]
  C[veryHighRelevance >= 0.85]
  D[highRelevance + accessible]
  E[Fill up to MIN_ESSENTIAL_COUNT from rest]
  F[essentialPapers 5–15]
  G[additionalPapers = rest]
  H[Gemini: evidenceRole + readingPriority per paper]
  I[Gemini: evidenceLimits for set]
  A --> B --> C --> D --> E --> F
  F --> G
  F --> H --> I
```

- **Where:** `app/api/citation-jobs/process/route.js` (selection constants; then Gemini 2.5 Pro for classification).
- **Per essential paper:** `evidenceRole` = primary_evidence | context | counterexample; `readingPriority` = must_read | safe_to_skim.
- **Set-level:** `evidenceLimits` = { canSupport: string[], cannotSupport: string[] } (what claims this set can/can’t support).
- **Fine-tune:** Relevance thresholds, accessibility weight, min/max essential counts; role/limits prompt.

---

### 7. Full text & excerpts (90% → 94%) + structured exclusion (additional papers)

```mermaid
flowchart LR
  A[essentialPapers]
  B[Extract full text]
  C[Extract excerpts from PDF or abstract]
  D[additionalPapers: Gemini 2.5 Pro exclusion]
  E[One dimension + useful for instead]
  A --> B --> C
  C --> D --> E
```

- **Where:** Same process route; excerpt extraction; exclusion = Gemini 2.5 Pro with structured output.
- **Exclusion (additional papers):** Exactly one dimension: domain mismatch | population mismatch | method mismatch | outcome mismatch | too broad / too narrow | outdated compared to essential set; plus one short “what it’s useful for instead”. Stored as `exclusionReason` (display), `exclusionDimension`, `exclusionUsefulFor`.
- **Fine-tune:** Number of essential papers for extraction; excerpt length; exclusion prompt and dimension list.

---

### 8. Reading reasons & action items

```mermaid
flowchart LR
  A[essentialPapersWithReasons]
  B[generateReadingReasonsForEssentialPapers]
  C[generateActionItems per paper]
  D[essentialPapersWithActions]
  A --> B --> C --> D
```

- **Where:** `lib/enhancedNetworkScoring.js`, `app/api/citation-jobs/process/route.js`.
- **Fine-tune:** Prompts and format for “why read” and “action items”.

---

### 9. How to Proceed & selection criteria

```mermaid
flowchart LR
  A[Essential paper titles + query]
  B[Gemini: How to Proceed guide]
  C[Gemini: selection criteria text]
  D[totalPapers = essentialCount + additionalCount]
  E[selectionCriteria for declaration]
  A --> B --> C --> D --> E
```

- **Where:** `app/api/citation-jobs/process/route.js` (prompts and `totalPapers` / `selectionCriteria` used in the saved result).
- **Fine-tune:** Prompt text for “How to Proceed” and “selection criteria”; ensuring declaration uses `totalPapers` so “analyzed X, selected Y” is consistent.

---

### 10. Save result & client render

```mermaid
flowchart LR
  A[Assemble finalResult]
  B[essentialPapers, additionalPapers, summary, howToProceed, selectionCriteria]
  C[supabase: result_json, status: complete]
  D[updateJobProgress 100%]
  E[Client poll sees complete]
  F[processResearchResponse]
  G[Render summary, essential, additional, export]
  A --> B --> C --> D --> E --> F --> G
```

- **Where:** `app/api/citation-jobs/process/route.js` (final assembly and DB update); `components/chat-form.jsx` (`processResearchResponse` and UI).
- **Fine-tune:** Shape of `result_json`; how `processResearchResponse` maps it to summary text and lists; export options.

---

## Where to fine-tune (quick reference)

| Goal | Where |
|------|--------|
| When a message is treated as research | `app/api/router/route.js` – intent heuristics, topic extraction |
| How many papers are searched | `lib/paper_search/successiveSearch.js` – iterations, early exit, sources |
| Which papers are “essential” | `app/api/citation-jobs/process/route.js` – relevance/accessibility thresholds, MIN/MAX essential counts |
| Why a paper wasn’t essential | Same file – exclusion = one dimension + “useful for” (Gemini 2.5 Pro); dimensions: domain/population/method/outcome/scope/outdated |
| Primary evidence vs context vs counterexample | Same file – Stage 6 Gemini: evidenceRole, readingPriority per paper |
| Safe-to-skim vs must-read | Same file – Stage 6 Gemini: readingPriority |
| What claims the set can/can’t support (limits) | Same file – Stage 6 Gemini: evidenceLimits (canSupport, cannotSupport) in summary |
| “Analyzed X, selected Y” wording | Same file – `totalPapers`, `selectionCriteria` |
| Reading reasons & action items | `lib/enhancedNetworkScoring.js` + process route |
| How to Proceed text | Process route – How to Proceed Gemini prompt |
| Loading UX (thoughts, progress) | `components/MessageItem.jsx` (thought queue), `/api/research/thought` (thought text) |

---

## Example: “Artificial intelligence on cognitive debt”

1. **Router:** Intent = research; topic ≈ “artificial intelligence cognitive debt” (or the full phrase, depending on extraction).
2. **Job:** One `citation_jobs` row with `job_type: 'research'`, `title` = that topic.
3. **Successive search:** 3 iterations (or fewer with early exit) over Crossref, ArXiv, OpenAlex, PubMed, BioRxiv, etc., with iterative summaries refining the plan.
4. **Dedupe + accessibility:** Duplicates removed; only papers with fullText/pdfUrl/arXiv/DOI+long abstract kept.
5. **Scoring:** Each paper gets a network relevance score and connection distance; optional citation discovery adds more papers.
6. **Essential:** Up to 15 papers selected by relevance + accessibility; the rest are “additional.”
7. **Excerpts:** Full text and excerpts for essential only; exclusion reasons for additional (Gemini 2.5 Pro).
8. **Copy:** Reading reasons and action items for essential papers; “How to Proceed” and selection criteria generated.
9. **Result:** `result_json` with essential list, additional list, summary, howToProceed, selectionCriteria; client shows “I analyzed X papers and selected these Y” and the full UI.

Use this flow and the “Where to fine-tune” table to adjust behavior for queries like “artificial intelligence on cognitive debt” without changing overall structure or APIs.
