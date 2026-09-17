# Product Patterns

## Evidence-First Recommendations

When Cicadus recommends papers, the UI should make the recommendation feel assured.

Prioritize:

1. What was scanned
2. Why it matches the user's intent
3. What to read next

Avoid:

- generic "top papers" language
- publisher/source labels that imply false provenance
- freehand claims like "last two years" unless computed from dates

## Paper Metadata Pattern

Always separate publisher from discovery source.

Correct:

```text
Springer Nature · via crossref
```

Meaning:

- `Springer Nature`: inferred publisher
- `crossref`: discovery metadata source

Incorrect:

```text
source: springer
```

Only use `source: springer` if a Springer API directly returns the paper.

## Trust Language

Use factual wording.

Good:

- "Full text scanned from publisher PDF."
- "Selected papers span 2023-2025."
- "Newer papers were included when their scanned content matched the query."
- "This paper is abstract-only, so it is lower confidence."

Avoid:

- "best paper" without evidence
- "last two years" unless computed from current year
- "Springer result" when the paper was discovered via Crossref/OpenAlex

## Research Result Flow

For paper discovery screens:

1. Show a concise selection criteria panel.
2. Show "Start with These N Papers."
3. Each paper card should show rank, title, year, publisher/source, and evidence status.
4. Expanded paper details should show reading reason, excerpt, and action items.
5. Additional papers should explain why they were not essential.

## Full-Text Assurance Pattern

When full text is available:

- Show `Full text scanned`.
- Show excerpt source.
- Prefer content-grounded wording.

When full text is not available:

- Show `Abstract only`.
- Avoid overconfident recommendations.
- Explain that the paper was selected from metadata/abstract fit.

## Empty / Partial States

If Cicadus cannot verify enough full text:

- Do not hide the result.
- Tell the user the scan coverage.
- Keep recommendations useful but lower confidence.

Example:

```text
We scanned 8 PDFs from 20 candidates. The remaining papers were evaluated from abstract and citation metadata.
```

## Writing Assistance Pattern

When generating writing support:

- Prefer ready-to-use claims with citations.
- Keep claims grounded in the selected papers.
- Show limitations or "cannot support" notes.

## Research Gaps Pattern

Research gaps should include:

- gap statement
- why it matters
- papers that support the gap
- what evidence is missing
- possible research question

## Logos Conflict-First Workspace

Logos is the conflict map for a user's paper library. Its primary flow is:

```text
Add paper → extract claims → scan related papers → surface conflicts
→ inspect both sides → turn unresolved tension into a research question
```

### Information Architecture

Primary modes:

1. `Graph` — the paper network with conflicts as first-class red edges
2. `Conflicts` — a browsable inbox of cached paper disagreements
3. `Gap` — a resolution tool that turns selected conflicts into research questions

Secondary tools:

- `Understand`
- `Write`

Keep secondary tools available, but visually quieter than the three primary modes.

### Conflict Vocabulary

Use these labels consistently:

- `Direct contradiction`
- `Method disagreement`
- `Scope difference`
- `Citation critique`

Use these processing states:

- `Indexing paper`
- `Extracting claims`
- `Scanning related papers`
- `Ready`
- `Analysis failed`

### Conflict Evidence Pattern

Every conflict detail should show:

1. Paper A title and evidence
2. Paper B title and evidence
3. Why Cicadus classified the relationship as a conflict
4. Conflict type and confidence when available

Never show a contradiction as verified when one side lacks evidence. Use `Evidence unavailable` and retain the neutral explanation.

### Conflict Interaction Pattern

- Selecting a conflict in the inbox opens the same detail panel used by a graph-edge click.
- Selecting papers in the library rail scopes Graph, Conflicts, and Gap together.
- The graph refreshes softly while papers are still processing; it must not interrupt an open detail.
- Conflict red is reserved for conflict edges, compact type labels, and error states. Do not tint the whole workspace red.

### Empty and Partial States

- Fewer than two papers: `Add at least two papers to compare claims.`
- Papers still processing: name the active step instead of showing a generic spinner.
- No conflicts: `No supported conflicts found in this paper set.`
- Missing evidence: keep the relationship visible, lower its confidence, and state which side is unavailable.

## Tone

Cicadus should sound like a precise research partner:

- direct
- grounded
- calm
- not salesy
- never overclaims
