# Resonance Score v2.0 — 鸣潮排轴器

Wuthering Waves (鸣潮) Rotation Builder with a Solaris-3 tactical UI, automatic Quickswap (合轴) & Rotation (轮切) link recognition, and one-command Resonator syncing from `encore.moe`.

## Features

- **65 Playable Resonators & Official Icons**: Local WebP avatars and element icons synced from `api-v2.encore.moe` (`npm run sync:characters`).
- **Automatic Swap Recognition**:
  - Cross-lane overlapping skills automatically generate Quickswap frames (`合轴框`), off-field residual shading (`脱手`), and `⇄ 合轴` curves (dismissible via top ribbon hover `×` or right-click for lingering skills).
  - Sequential cross-lane skills automatically link as `切换` (or golden `◆ 变奏` when dropping `变奏入场`).
  - Click any connection badge to switch between `变奏` / `合轴` / `切换`, annotate, or snap alignment.
- **Tactical Editing**: Editable squad role badges (`主C` / `副C` / `辅助` + custom), one-click topology-preserving `自动整理` (Auto Tidy), right-click context menus (`编辑` / `删除`), Undo/Redo, JSON import/export, and 2× PNG chart export.

## Development

```bash
npm install
npm run dev
```

## Sync Latest Characters from encore.moe

```bash
npm run sync:characters
```

## Build & Deploy to Cloudflare Workers

```bash
npm run build
npx wrangler deploy
```
