import type { ElementType, Language, SwapType, WeaponType } from './types';

export const ELEMENT_META: Record<
  ElementType,
  { zh: string; en: string; color: string; glow: string; icon: string }
> = {
  spectro: {
    zh: '衍射',
    en: 'Spectro',
    color: '#f2d56f',
    glow: 'rgba(242, 213, 111, 0.28)',
    icon: '/elements/T_IconElementLight2.webp',
  },
  havoc: {
    zh: '湮灭',
    en: 'Havoc',
    color: '#d96ec2',
    glow: 'rgba(217, 110, 194, 0.28)',
    icon: '/elements/T_IconElementDark2.webp',
  },
  glacio: {
    zh: '冷凝',
    en: 'Glacio',
    color: '#63d7ff',
    glow: 'rgba(99, 215, 255, 0.28)',
    icon: '/elements/T_IconElementIce2.webp',
  },
  fusion: {
    zh: '热熔',
    en: 'Fusion',
    color: '#ff7354',
    glow: 'rgba(255, 115, 84, 0.28)',
    icon: '/elements/T_IconElementFire2.webp',
  },
  electro: {
    zh: '导电',
    en: 'Electro',
    color: '#b57bff',
    glow: 'rgba(181, 123, 255, 0.28)',
    icon: '/elements/T_IconElementThunder2.webp',
  },
  aero: {
    zh: '气动',
    en: 'Aero',
    color: '#4de4b8',
    glow: 'rgba(77, 228, 184, 0.28)',
    icon: '/elements/T_IconElementWind2.webp',
  },
};

export const WEAPON_LABELS: Record<WeaponType, { zh: string; en: string }> = {
  broadblade: { zh: '长刃', en: 'Broadblade' },
  sword: { zh: '迅刀', en: 'Sword' },
  pistols: { zh: '佩枪', en: 'Pistols' },
  gauntlets: { zh: '臂铠', en: 'Gauntlets' },
  rectifier: { zh: '音感仪', en: 'Rectifier' },
};

export const SWAP_META: Record<
  SwapType,
  {
    zh: string;
    en: string;
    shortZh: string;
    shortEn: string;
    descZh: string;
    descEn: string;
    color: string;
    hotkey: string;
  }
> = {
  intro: {
    zh: '变奏轮切',
    en: 'Concerto Swap',
    shortZh: '变奏',
    shortEn: 'INTRO',
    descZh: '满协奏延奏→变奏头尾衔接（轮切）',
    descEn: 'Sequential Outro → Intro handoff (Rotation)',
    color: '#e8c474',
    hotkey: '1',
  },
  quickswap: {
    zh: '合轴切人',
    en: 'Quickswap',
    shortZh: '合轴',
    shortEn: 'QS',
    descZh: '拖成重叠即自动出合轴框与脱手；点选可自动吸附',
    descEn: 'Overlapping blocks auto-create Quickswap frames; or click to snap',
    color: '#3ee6d0',
    hotkey: '2',
  },
  normal: {
    zh: '普通切换',
    en: 'Normal Swap',
    shortZh: '切换',
    shortEn: 'SWAP',
    descZh: '无协奏直接切换角色（轮切过渡）',
    descEn: 'Plain non-Concerto swap transition',
    color: '#93a8c8',
    hotkey: '3',
  },
};

export const ROLE_PRESETS: Array<{
  zh: string;
  en: string;
  tone: 'gold' | 'cyan' | 'emerald';
}> = [
  { zh: '主C', en: 'Main DPS', tone: 'gold' },
  { zh: '副C', en: 'Sub DPS', tone: 'cyan' },
  { zh: '辅助', en: 'Support', tone: 'emerald' },
];

export const DEFAULT_ROLES: [string, string, string] = ['主C', '副C', '辅助'];

export function getRoleDisplay(role: string, lang: Language): string {
  const match = ROLE_PRESETS.find((r) => r.zh === role || r.en === role);
  if (match) return lang === 'zh' ? match.zh : match.en;
  return role;
}

export function getRoleTone(role: string): 'gold' | 'cyan' | 'emerald' | 'neutral' {
  const match = ROLE_PRESETS.find((r) => r.zh === role || r.en === role);
  return match?.tone ?? 'neutral';
}

const DICT = {
  zh: {
    brandSub: 'SOLARIS-3 战术排轴终端 · 鸣潮排轴器',
    presets: '示例：卡夏千',
    exportAll: '导出完整轴图',
    exportJson: '导出 JSON',
    importJson: '导入 JSON',
    undo: '撤销',
    redo: '重做',
    clearAll: '清空画布',
    confirmClear: '确认清空所有角色、技能块和连线吗？',
    teamSection: '共鸣者编队',
    teamHint: 'encore.moe 65 位最新共鸣者',
    slot: (n: number) => `槽位 ${n}`,
    skillsSection: '技能模块仓库',
    skillsHint: '拖拽或点击追加技能；跨角色自动连线，点连线可切换变奏 / 合轴 / 切换',
    startupTitle: '启动轴',
    startupSub: 'OPENING ROTATION',
    loopTitle: '循环轴',
    loopSub: 'LOOP ROTATION',
    exportTimeline: '导出单轴 PNG',
    autoArrange: '自动整理',
    autoArrangeTip: '自动规整技能间距并保留现有合轴重叠关系（可 Ctrl+Z 撤销）',
    rolePickerTitle: '角色定位',
    roleCustomPlaceholder: '自定义定位（如：光噪 / 效应）',
    clickToChangeRole: '点击修改角色定位（主C / 副C / 辅助等）',
    skillCount: '技能',
    quickswapCount: '合轴',
    introCount: '变奏',
    normalCount: '切换',
    onFieldTrack: '前台主控 / 合轴窗口',
    dualFieldBadge: '合轴',
    tripleFieldBadge: '三人合轴',
    dismissFrameTip: '悬停点 × 或右键可移除此合轴虚框（仅保留滞场）',
    dismissFrameBtn: '移除合轴框（仅滞场）',
    restoreFrameBtn: '恢复合轴框',
    offFieldTag: '脱手',
    emptyLane: '拖拽技能至此轨道，或点击上方技能追加',
    linkPromptTarget: (label: string) =>
      `连线中：起点「${label}」→ 请点击其他角色轨道的目标技能块（Esc 取消）`,
    cancelLink: '取消连线',
    editConnTitle: '编辑切人连线',
    editAutoConnTitle: '自动识别连线（点击切换类型或加备注）',
    alignRotation: '拆开为轮切（头尾衔接）',
    alignQuickswap: '对齐合轴（后摇重叠）',
    connNotePlaceholder: '备注（如：延奏增伤 / 后摇切）',
    deleteConn: '删除连线',
    hideAutoConn: '隐藏此连线',
    pickerTitle: '选择共鸣者',
    pickerSearch: '搜索中文名 / 英文名...',
    pickerAll: '全部属性',
    pickerNewest: '最新上线优先',
    pickerClassic: '经典上线顺序',
    pickerCount: (n: number) => `共 ${n} 位共鸣者`,
    clearSlot: '移出槽位',
    activeLaneHint: '当前追加目标',
    ctxEdit: '编辑',
    ctxDelete: '删除',
    ctxDeleteMulti: (n: number) => `删除已选 (${n})`,
    ctxHideArrow: '隐藏连线',
    ctxDismissFrame: '移除合轴框',
    quickGuideTitle: '操作说明',
    guideItems: [
      '自动合轴：不同角色技能横向重叠即自动出「合轴框」与脱手阴影；若仅为滞场，悬停顶部「⇄ 合轴」点 × 或右键菜单移除虚框',
      '创建与切换连线：跨角色自动连线，也可点击/拖动技能右侧圆点手动连线；点击或右键连线可编辑类型与备注',
      '技能编辑：双击或右键菜单改名 · 拖左右边缘调长度 · Ctrl/Shift 多选整体移动 · 右键打开菜单删除',
      '历史与存档：Ctrl/Cmd+Z 撤销 · 排轴数据自动保存于本地浏览器',
    ],
    rotationTitlePlaceholder: '输入排轴标题（如：长离散华合轴循环）...',
    importError: '导入失败：JSON 格式不正确',
    exporting: '导出中...',
    statsBtn: '统计',
    statsBtnTip: '查看真实访问、排轴与导出数据统计',
    statsTitle: '站点真实使用统计',
    statsSubtitle: '仅统计真实浏览器会话 · 已过滤漏洞扫描器',
    statsRefresh: '刷新',
    statsLoading: '正在读取 D1 统计数据...',
    statsDbPending: 'D1 数据库尚未绑定，部署后将自动启用云端统计。',
    statsUnavailable: '本地静态预览模式下未启动 Worker（运行 npm run dev:worker 可本地联调 D1 统计）。',
    statsVisits: '真实访问会话',
    statsToday: '今日',
    statsActiveUse: '实际排轴人数',
    statsEngagement: '参与率',
    statsExports: '累计导出次数',
    statsTools: '工具操作',
    statsTrend14d: '近 14 日真实访问与导出趋势（北京时间）',
    statsVisitsShort: '访问',
    statsActiveShort: '排轴',
    statsExportShort: '导出',
    statsRegionsAndChars: '访客地区与导出热门角色',
    statsCountries: '访客地区分布（按每日独立访客）',
    statsTopChars: '导出轴图热门共鸣者',
    statsNoExportsYet: '暂无导出角色记录',
    statsRecentFeed: '最近真实用户动态',
    statsNoEventsYet: '暂无有效操作动态',
  },
  en: {
    brandSub: 'SOLARIS-3 TACTICAL ROTATION TERMINAL · WUTHERING WAVES',
    presets: 'Demo: Cartethyia',
    exportAll: 'Export Full Chart',
    exportJson: 'Export JSON',
    importJson: 'Import JSON',
    undo: 'Undo',
    redo: 'Redo',
    clearAll: 'Clear All',
    confirmClear: 'Clear all characters, skill blocks, and swap links?',
    teamSection: 'Resonator Squad',
    teamHint: 'encore.moe · 65 Resonators',
    slot: (n: number) => `Slot ${n}`,
    skillsSection: 'Skill Modules',
    skillsHint: 'Drag/click to add; cross-lane swaps auto-link — click any link to switch type',
    startupTitle: 'Startup Rotation',
    startupSub: 'OPENING ROTATION',
    loopTitle: 'Loop Rotation',
    loopSub: 'LOOP ROTATION',
    exportTimeline: 'Export PNG',
    autoArrange: 'Auto Tidy',
    autoArrangeTip: 'Tidy spacing while preserving quickswap overlaps (Ctrl+Z to undo)',
    rolePickerTitle: 'Squad Role',
    roleCustomPlaceholder: 'Custom role (e.g. Buffer / Flex)',
    clickToChangeRole: 'Click to change role (Main DPS / Sub DPS / Support)',
    skillCount: 'Skills',
    quickswapCount: 'Quickswap',
    introCount: 'Intro',
    normalCount: 'Swap',
    onFieldTrack: 'On-Field / Overlap',
    dualFieldBadge: 'QS',
    tripleFieldBadge: '3-Way QS',
    dismissFrameTip: 'Hover × or right-click to remove Quickswap frame (keep lingering)',
    dismissFrameBtn: 'Remove QS Frame',
    restoreFrameBtn: 'Restore QS Frame',
    offFieldTag: 'OFF',
    emptyLane: 'Drop skills here or click a module above',
    linkPromptTarget: (label: string) =>
      `Linking from "${label}" → Click a skill on another lane (Esc to cancel)`,
    cancelLink: 'Cancel Link',
    editConnTitle: 'Edit Swap Connection',
    editAutoConnTitle: 'Auto Swap Link (click to switch type or note)',
    alignRotation: 'Split to Sequential',
    alignQuickswap: 'Snap Quickswap Overlap',
    connNotePlaceholder: 'Note (e.g. Outro buff / Cancel)',
    deleteConn: 'Delete Link',
    hideAutoConn: 'Hide Arrow',
    pickerTitle: 'Select Resonator',
    pickerSearch: 'Search name (EN / ZH)...',
    pickerAll: 'All',
    pickerNewest: 'Newest First',
    pickerClassic: 'Release Order',
    pickerCount: (n: number) => `${n} Resonators`,
    clearSlot: 'Remove',
    activeLaneHint: 'Active lane',
    ctxEdit: 'Edit',
    ctxDelete: 'Delete',
    ctxDeleteMulti: (n: number) => `Delete Selected (${n})`,
    ctxHideArrow: 'Hide Arrow',
    ctxDismissFrame: 'Remove QS Frame',
    quickGuideTitle: 'Controls',
    guideItems: [
      'Auto Quickswap: Overlapping skills auto-create a Quickswap frame; hover × or right-click top tag to dismiss for lingering skills',
      'Link & Switch: Cross-lane swaps auto-link; click or right-click any link to switch Concerto / Quickswap / Normal',
      'Edit: Double-click or right-click to edit/delete · Drag edges to resize · Ctrl/Shift multi-select',
      'History: Ctrl/Cmd+Z undo · Auto-saved locally in your browser',
    ],
    rotationTitlePlaceholder: 'Rotation title (e.g. Changli Quickswap Loop)...',
    importError: 'Import failed: invalid JSON format',
    exporting: 'Exporting...',
    statsBtn: 'Stats',
    statsBtnTip: 'View real usage, engagement, and export statistics',
    statsTitle: 'Live Usage Telemetry',
    statsSubtitle: 'Real browser sessions only · Vulnerability scanners filtered',
    statsRefresh: 'Refresh',
    statsLoading: 'Loading D1 telemetry...',
    statsDbPending: 'D1 database is not bound yet; cloud telemetry activates on deploy.',
    statsUnavailable: 'Worker API is offline in static Vite dev mode (run npm run dev:worker for local D1).',
    statsVisits: 'Real Visits',
    statsToday: 'Today',
    statsActiveUse: 'Active Builders',
    statsEngagement: 'Engage',
    statsExports: 'Total Exports',
    statsTools: 'Tool Actions',
    statsTrend14d: '14-Day Real Traffic & Exports (UTC+8)',
    statsVisitsShort: 'Visits',
    statsActiveShort: 'Active',
    statsExportShort: 'Exports',
    statsRegionsAndChars: 'Regions & Most Exported Resonators',
    statsCountries: 'Visitor Regions (Daily Unique)',
    statsTopChars: 'Top Exported Resonators',
    statsNoExportsYet: 'No exported squads recorded yet',
    statsRecentFeed: 'Recent Activity Feed',
    statsNoEventsYet: 'No active events recorded yet',
  },
} as const;

export function t(lang: Language) {
  return DICT[lang];
}
