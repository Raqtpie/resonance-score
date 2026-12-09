# Resonance Score v2.0 — 鸣潮排轴器

Wuthering Waves (鸣潮) Rotation Builder with a Solaris-3 tactical UI, automatic Quickswap (合轴) & Rotation (轮切) link recognition, one-command Resonator syncing from `encore.moe`, and built-in Cloudflare D1 telemetry for real usage and export statistics.

## Features

- **65 Playable Resonators & Official Icons**: Local WebP avatars and element icons synced from `api-v2.encore.moe` (`npm run sync:characters`).
- **Automatic Swap Recognition**:
  - Cross-lane overlapping skills automatically generate Quickswap frames (`合轴框`), off-field residual shading (`脱手`), and `⇄ 合轴` curves (dismissible via top ribbon hover `×` or right-click menu for lingering skills).
  - Sequential cross-lane skills automatically link as `切换` (or golden `◆ 变奏` when dropping `变奏入场`).
  - Click any connection badge to switch between `变奏` / `合轴` / `切换`, annotate, or snap alignment.
- **Tactical Editing**: Editable squad role badges (`主C` / `副C` / `辅助` + custom), one-click topology-preserving `自动整理` (Auto Tidy), right-click context menus (`编辑` / `删除`), Undo/Redo, JSON import/export, and 2× PNG chart export.
- **Real Usage & Export Telemetry (Cloudflare Worker + D1)**:
  - Filters out vulnerability scanners & headless crawlers.
  - Tracks real sessions, daily unique visitors (UV), active rotation builders, PNG/JSON export counts, popular exported characters, visitor regions, and recent actions in an in-app **Stats** modal (`/api/stats`).

## Development

```bash
npm install
npm run dev
```

To test the Worker + local D1 stats together:

```bash
npm run d1:init:local
npm run dev:worker
```

## Sync Latest Characters from encore.moe

```bash
npm run sync:characters
```

## Deploy to Cloudflare Workers + D1

1. Authenticate Wrangler once (`npx wrangler login`) or set `CLOUDFLARE_API_TOKEN`.
2. Create the D1 database (`npx wrangler d1 create resonance-stats`) and put its `database_id` into `wrangler.jsonc`.
3. Apply the schema & deploy:

```bash
npm run d1:init:remote
npm run deploy
```
