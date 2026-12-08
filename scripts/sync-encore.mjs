#!/usr/bin/env node
/**
 * Sync playable Resonator metadata and 256px WebP head avatars from encore.moe.
 * Usage: npm run sync:characters
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HEAD_DIR = path.join(ROOT, 'public', 'character-head');
const ELEM_DIR = path.join(ROOT, 'public', 'elements');
const OUT_TS = path.join(ROOT, 'src', 'data', 'characters.ts');

const ELEM_MAP = {
  1: 'glacio',
  2: 'fusion',
  3: 'electro',
  4: 'aero',
  5: 'spectro',
  6: 'havoc',
};

const WEAPON_MAP = {
  1: 'broadblade',
  2: 'sword',
  3: 'pistols',
  4: 'gauntlets',
  5: 'rectifier',
};

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadIfMissing(url, dest) {
  try {
    const stat = await fs.stat(dest);
    if (stat.size > 200) return false;
  } catch {
    // file missing
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(dest, buf);
  return true;
}

async function main() {
  await fs.mkdir(HEAD_DIR, { recursive: true });
  await fs.mkdir(ELEM_DIR, { recursive: true });

  console.log('Fetching character lists from api-v2.encore.moe...');
  const [zhData, enData] = await Promise.all([
    fetchJson('https://api-v2.encore.moe/api/zh-Hans/character'),
    fetchJson('https://api-v2.encore.moe/api/en/character'),
  ]);

  const enMap = new Map(enData.roleList.map((r) => [r.Id, r]));
  const characters = [];
  const downloads = new Map();

  for (let idx = 0; idx < zhData.roleList.length; idx++) {
    const r = zhData.roleList[idx];
    const en = enMap.get(r.Id) ?? r;
    const headUrl = r.RoleHeadIcon;
    const headFile = path.basename(headUrl);
    const elemIconPath = r.Element?.Icon ?? '';
    const elemFile = `${path.basename(elemIconPath)}.webp`;
    const elemUrl = `https://api-v2.encore.moe/resource/Data${elemIconPath}.webp`;

    downloads.set(path.join(HEAD_DIR, headFile), headUrl);
    if (elemIconPath) downloads.set(path.join(ELEM_DIR, elemFile), elemUrl);

    let nameZh = r.Name;
    let nameEn = en.Name;
    if (headFile.includes('T_IconRoleHead256_4_UI')) {
      nameZh = `${nameZh}(男)`;
      nameEn = `${nameEn} (M)`;
    } else if (headFile.includes('T_IconRoleHead256_5_UI')) {
      nameZh = `${nameZh}(女)`;
      nameEn = `${nameEn} (F)`;
    }

    characters.push({
      id: String(r.Id),
      encoreId: r.Id,
      releaseIndex: idx,
      nameZh,
      nameEn,
      shortNameZh: r.Name,
      shortNameEn: en.Name,
      element: ELEM_MAP[r.Element?.Id] ?? 'spectro',
      elementIcon: `/elements/${elemFile}`,
      rarity: r.QualityId ?? 5,
      weapon: WEAPON_MAP[r.WeaponType?.Id] ?? 'sword',
      avatarUrl: `/character-head/${headFile}`,
    });
  }

  let newlyDownloaded = 0;
  for (const [dest, url] of downloads.entries()) {
    const downloaded = await downloadIfMissing(url, dest);
    if (downloaded) newlyDownloaded++;
  }

  const tsContent = `import type { Character } from '../types';

// Auto-generated from https://api-v2.encore.moe (${characters.length} playable Resonators).
// Run \`npm run sync:characters\` to fetch the latest roster & avatars from encore.moe.
export const CHARACTERS: Character[] = ${JSON.stringify(characters, null, 2)};

export const CHARACTER_MAP: Record<string, Character> = Object.fromEntries(
  CHARACTERS.map((c) => [c.id, c])
);
`;

  await fs.writeFile(OUT_TS, tsContent, 'utf-8');
  console.log(`Synced ${characters.length} characters (${newlyDownloaded} new images downloaded).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
