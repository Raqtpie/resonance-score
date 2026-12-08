export type Language = 'zh' | 'en';

export type ElementType = 'glacio' | 'fusion' | 'electro' | 'aero' | 'spectro' | 'havoc';

export type WeaponType = 'broadblade' | 'sword' | 'pistols' | 'gauntlets' | 'rectifier';

export interface Character {
  id: string;
  encoreId: number;
  releaseIndex: number;
  nameZh: string;
  nameEn: string;
  shortNameZh: string;
  shortNameEn: string;
  element: ElementType;
  elementIcon: string;
  rarity: 4 | 5;
  weapon: WeaponType;
  avatarUrl: string;
}

export type SkillType =
  | 'Intro'
  | 'BA'
  | 'HA'
  | 'E'
  | 'Forte'
  | 'R'
  | 'Q'
  | 'Dodge'
  | 'Jump'
  | 'Custom';

export interface SkillTemplate {
  type: SkillType;
  color: string;
  accentBg: string;
  iconZh: string;
  labelZh: string;
  iconEn: string;
  labelEn: string;
  defaultDuration: number; // in pixels (100px = 1.0s)
}

export type LaneId = 0 | 1 | 2;

export type TimelineId = 'startup' | 'loop';

export interface SkillBlock {
  id: string;
  laneId: LaneId;
  type: SkillType;
  label: string;
  startTime: number; // px, 100px = 1.0s
  duration: number;  // px, min 36px
  color: string;
}

/**
 * Three authentic Wuthering Waves swap connection semantics:
 * - 'intro':     变奏轮切 (Concerto Outro -> Intro sequential handoff, end-to-start)
 * - 'quickswap': 合轴切人 (Animation-cancel concurrent swap; exits mid-source while source lingers off-field)
 * - 'normal':    普通平切 (Non-Concerto sequential swap)
 */
export type SwapType = 'intro' | 'quickswap' | 'normal';

export interface SwapConnection {
  id: string;
  sourceBlockId: string;
  targetBlockId: string;
  type: SwapType;
  label?: string;
}

export interface TimelineData {
  blocks: SkillBlock[];
  connections: SwapConnection[];
  /** Auto-detected quickswap pairs ("sourceId->targetId") explicitly hidden by user */
  suppressedAutoPairs?: string[];
  /** Overlap frame group keys (sorted block IDs joined by "|") dismissed by user (e.g. lingering/滞场) */
  suppressedOverlapFrames?: string[];
}

export interface RotationSnapshot {
  title: string;
  characters: [string | null, string | null, string | null];
  /** Customizable team role tags per slot (e.g. 主C / 副C / 辅助) */
  roles?: [string, string, string];
  startup: TimelineData;
  loop: TimelineData;
}

export interface RotationPreset {
  id: string;
  nameZh: string;
  nameEn: string;
  tagZh: string;
  tagEn: string;
  descriptionZh: string;
  descriptionEn: string;
  data: RotationSnapshot;
}
