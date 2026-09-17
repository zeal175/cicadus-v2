# Components

Use the existing app stack: React, Tailwind, shadcn-style primitives in `components/ui`, HeroUI progress where already used, and lucide-react icons.

## App Shell

Use for primary workspaces, chat, Logos, saved papers, and project pages.

- Background: `#1B1B1B`
- Text: `#ECECEC`
- Top/bottom borders: `border-white/[0.06]`
- Layout should feel dense but readable.
- Prefer split panels and rails over floating dashboards.

Example classes:

```tsx
<div className="flex h-[100dvh] flex-col bg-[#1B1B1B] text-[#ececec]">
  <div className="border-b border-white/[0.06] bg-[#1B1B1B]" />
</div>
```

## Primary Button

Use for the one main action on a surface.

- Fill: `#B7FF77`
- Text: black
- Hover: `#9BE62A`
- Radius: `rounded-md` or `rounded-lg`
- Height: `h-8` to `h-10`

```tsx
<Button className="bg-[#B7FF77] text-black hover:bg-[#9BE62A]">
  Continue
</Button>
```

## Secondary Button

Use for lower-risk actions.

- Background: `white/[0.05]` or `#B7FF77/10`
- Text: `white/70` or `#B7FF77`
- Border: `white/[0.10]` or `#B7FF77/20`

```tsx
<button className="rounded-md border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-white/70 hover:bg-white/[0.08]">
  View details
</button>
```

## Research Result Card

Use for essential papers, synthesis cards, gaps, and evidence blocks.

- Background: `#1B1B1B` or `#191919`
- Border: `#333` or `#B7FF77/20`
- Radius: `rounded-lg` or `rounded-xl`
- Title: white or `text-gray-200`
- Metadata: gray + brand highlight for publisher/source
- Use accordions when details are long.

```tsx
<div className="rounded-lg border border-[#333] bg-[#1B1B1B] p-4">
  <h3 className="text-sm font-medium text-gray-200">Paper title</h3>
  <p className="mt-1 text-xs text-gray-400">
    2025 <span className="mx-2">•</span>
    <span className="text-[#B7FF77]">Springer Nature · via crossref</span>
  </p>
</div>
```

## Evidence Badge

Use to clarify how confident Cicadus is.

Recommended labels:

- `Full text scanned`
- `PDF resolved`
- `Abstract only`
- `Publisher inferred`
- `Open access`

```tsx
<span className="rounded bg-[#B7FF77]/15 px-2 py-0.5 text-[10px] font-medium text-[#B7FF77]">
  Full text scanned
</span>
```

## Selection Criteria Panel

Use when explaining why results were chosen.

- Background: `#1B1B1B/50`
- Border: `#B7FF77/20`
- Header: `#B7FF77`
- Body: `text-gray-300`, relaxed line height
- Keep factual: selected years, content scanned count, source limits.

```tsx
<section className="rounded-lg border border-[#B7FF77]/20 bg-[#1B1B1B]/50 p-4">
  <h3 className="mb-2 text-sm font-semibold text-[#B7FF77]">Selection Criteria</h3>
  <p className="text-sm leading-relaxed text-gray-300">...</p>
</section>
```

## Input / Composer

Use for chat and research prompts.

- Background: transparent inside a dark bordered container
- Border: `white/10`
- Placeholder: `white/30`
- Focus: `#B7FF77/30`
- Main send button: orange only where currently used; otherwise brand green.

## Accordions

Use for paper cards and expandable evidence.

- Collapsed state should show rank, title, year, publisher/source.
- Expanded state should show:
  - why selected
  - evidence source
  - excerpt if available
  - actions / reading instructions
  - citation tree action

## Graph / Canvas Panels

Use for citation trees, relationship graphs, and Logos canvas.

- Background: deep black / dark panel
- Node highlight: brand green
- Relationship colors should be semantic but subdued.
- Avoid large colorful dashboards; keep research focus.
