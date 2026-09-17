# Cicadus Design System

This folder is the source of truth for Claude design work and `/design-sync`.

Cicadus is an evidence-first research workspace. The interface should feel dark, focused, precise, and trustworthy. It should help users move from "I need papers" to "I know what to read and why."

## Product Promise

Cicadus finds, verifies, and prioritizes research papers based on available full-paper context, not just titles, abstracts, or citations.

## Design Principles

1. Evidence first
   - Prioritize UI that shows what was verified, what was inferred, and what is uncertain.
   - Never imply a paper was sourced from a publisher API when it was discovered via Crossref/OpenAlex/etc.

2. Calm research focus
   - Use dark surfaces, soft borders, restrained motion, and low visual noise.
   - Highlight only the next useful action.

3. Trust through structure
   - Break complex research outputs into cards, rails, accordions, citations, and synthesis blocks.
   - Every recommendation should have a reason, source, and next step.

## Core Experience

The primary Cicadus flow is:

1. User asks for research help.
2. Cicadus searches papers.
3. Cicadus verifies available full text.
4. Cicadus recommends a reading path.
5. Cicadus maps citations, disagreements, gaps, and writing material.

## Files

- `tokens.json`: color, type, radius, spacing, and motion tokens.
- `components.md`: reusable component rules and examples.
- `patterns.md`: product-level interaction patterns.
- `claude.md`: instructions for Claude when designing Cicadus UI.

## How To Use With Claude

```bash
cd design-system
claude
/design-sync
```

When Claude designs new screens, it should follow this folder before inventing new visual styles.
