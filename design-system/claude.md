# Claude Design Instructions

Use this file when running `/design-sync`.

## Role

You are designing for Cicadus, an evidence-first AI research workspace.

Your job is to preserve the existing product feel while making research outputs easier to trust, scan, and act on.

## Do

- Use dark research-focused layouts.
- Use `#B7FF77` as the primary action/highlight color.
- Use `#1B1B1B`, `#191919`, and `#050505` for surfaces.
- Use subtle borders: `white/[0.06]`, `white/10`, `#B7FF77/20`.
- Show evidence state on research results:
  - full text scanned
  - PDF resolved
  - abstract only
  - publisher inferred
- Keep publisher and source separate:
  - `Springer Nature · via crossref`
  - not `source: springer`
- Favor compact cards, accordions, split panels, rails, and contextual actions.
- Reuse shadcn-style components from `components/ui`.
- Use Tailwind classes that match existing code.

## Do Not

- Do not introduce a bright white SaaS dashboard look.
- Do not use heavy gradients or colorful charts unless the data requires it.
- Do not imply a paper was verified if it was only abstract-scored.
- Do not invent new brand colors without a strong reason.
- Do not rename existing components or change app data flow.

## Primary Screens To Support

1. Research chat
2. Essential paper list
3. Paper accordion details
4. Citation tree / graph
5. Logos workspace
6. Saved papers library
7. Research synthesis and writing panels

## Preferred UI Vocabulary

- "Start with these papers"
- "Full text scanned"
- "Abstract only"
- "Publisher inferred"
- "via Crossref / via OpenAlex / via Scopus"
- "Why this paper"
- "Useful for"
- "Cannot support"
- "Research gap"

## Visual Style

```text
dark, precise, academic, calm, evidence-grounded, low-noise
```

## Implementation Notes

- Existing design uses Tailwind and component primitives under `components/ui`.
- Existing brand color appears frequently as `#B7FF77`.
- Existing accent appears as `#67FFAA`.
- Existing app background is usually `#1B1B1B`.
- Existing research cards use dark backgrounds, soft borders, and rounded corners.

When generating new UI, prefer code that can be dropped into this repo with minimal refactoring.
