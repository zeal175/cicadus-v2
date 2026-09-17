# Cicadus — Chrome Extension

Grammarly-style **Check claim** for the open web. Highlight a passage → Cicadus verifies it against independent literature → saved to your Cicadus account.

## Prerequisites

- Cicadus app running (`npm run dev` at repo root)
- **Use the same host as the dev server** — if sign-in lands on a 404, you likely have a stale process on port 3000. Run `lsof -i :3000`, kill extra `node` processes, then `npm run dev` again.
- Supabase migration applied: `supabase/migrations/20260814000000_inline_understandings.sql`
- `GEMINI_API_KEY` set in `.env.local`

## Build

```bash
cd extension
npm install
npm run build
```

Output: `extension/dist/`

## Load in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select `extension/dist`
4. Pin **Cicadus**
5. **Reload** the extension after every rebuild (↻ on `chrome://extensions`)

## Sign in

1. Click the extension icon → **Sign in**
2. Complete login on Cicadus (`/auth/extension` handoff)
3. Tab closes automatically; extension stores your session

## Use

1. On any http/https page, highlight a **passage** (≥40 chars or ≥8 words)
2. Click the **Cicadus** chip
3. Cicadus **checks the claim** against field literature
4. Optional: one follow-up question
5. Answer is **auto-saved** to your account (see Recent claims in popup)

Right-click selection → **Check claim with Cicadus**

## Configuration

Set API base in extension storage (optional) or build-time env:

```bash
VITE_CICADUS_API_BASE=http://localhost:3000 npm run build
```

Production default: `http://localhost:3000` (change in `src/shared.js` or env for `https://app.cicadus.com`).

## Architecture

| Piece | Role |
|-------|------|
| `content.js` | Selection chip + shadow-DOM card on any page |
| `background.js` | Auth token storage, API proxy |
| `auth-bridge.js` | Token handoff on Cicadus domain |
| `/api/inline-understand` | Gemini + DB persistence |
| `/auth/extension` | Sign-in callback page |

## Perk split (web vs Cicadus app)

**Extension (web):** page context + web sources, account history, no in-page markers.

**Cicadus app (later):** document-owned context, highlight markers, library integration.

## Deferred

- Logos Read + PDF text-layer selection (in-app perk layer)
- Desktop native overlay (after extension signal)
