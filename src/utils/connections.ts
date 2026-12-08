import type { LaneId, SkillBlock, SwapConnection, SwapType } from '../types';

export const BEAT_STEP_PX = 100;
export const LANE_HEIGHT = 104;
export const BLOCK_TOP_OFFSET = 26;
export const BLOCK_HEIGHT = 52;
export const MIN_BLOCK_DURATION = 36;
export const SNAP_STEP_PX = 10;
export const MIN_OVERLAP_PX = 12;

export function makePairKey(sourceBlockId: string, targetBlockId: string): string {
  return `${sourceBlockId}->${targetBlockId}`;
}

export function makeBlockGroupKey(blockIds: string[]): string {
  return Array.from(new Set(blockIds)).sort().join('|');
}

export interface ComputedConnection {
  connection: SwapConnection;
  source: SkillBlock;
  target: SkillBlock;
  /** True when auto-inferred directly from cross-lane skill overlap (no manual link required) */
  isAuto: boolean;
  /** Overlap frame group key if this connection's source & target overlap */
  overlapGroupKey: string | null;
  path: string;
  startPoint: { x: number; y: number };
  endPoint: { x: number; y: number };
  labelPoint: { x: number; y: number };
  /** Angle (degrees) for rendering crisp custom arrowhead at endPoint */
  endAngleDeg: number;
  /** Quickswap cut X on source block (for rendering vertical cut marker) */
  swapCutX: number | null;
}

export interface OverlapFrame {
  id: string;
  /** Deterministic key of the participating block IDs, used for user dismissal */
  groupKey: string;
  blockIds: string[];
  start: number;
  end: number;
  minLane: LaneId;
  maxLane: LaneId;
  topY: number;
  bottomY: number;
  laneCount: number;
  cutPositions: number[];
  connectionIds: string[];
}

export interface OffFieldRange {
  startOffsetPx: number;
  endOffsetPx: number;
  cutX: number;
  connectionId: string;
}

export interface FieldSegment {
  start: number;
  end: number;
  activeLanes: LaneId[];
  primaryLane: LaneId;
  isQuickswap: boolean;
  overlapGroupKey: string | null;
}

export function laneTopY(laneId: LaneId): number {
  return laneId * LANE_HEIGHT;
}

export function laneCenterY(laneId: LaneId): number {
  return laneId * LANE_HEIGHT + BLOCK_TOP_OFFSET + BLOCK_HEIGHT / 2;
}

export function blockTopY(laneId: LaneId): number {
  return laneId * LANE_HEIGHT + BLOCK_TOP_OFFSET;
}

export function blockBottomY(laneId: LaneId): number {
  return laneId * LANE_HEIGHT + BLOCK_TOP_OFFSET + BLOCK_HEIGHT;
}

function evalCubic(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number
) {
  const mt = 1 - t;
  const x =
    mt * mt * mt * p0.x +
    3 * mt * mt * t * p1.x +
    3 * mt * t * t * p2.x +
    t * t * t * p3.x;
  const y =
    mt * mt * mt * p0.y +
    3 * mt * mt * t * p1.y +
    3 * mt * t * t * p2.y +
    t * t * t * p3.y;
  const dx =
    3 * mt * mt * (p1.x - p0.x) +
    6 * mt * t * (p2.x - p1.x) +
    3 * t * t * (p3.x - p2.x);
  const dy =
    3 * mt * mt * (p1.y - p0.y) +
    6 * mt * t * (p2.y - p1.y) +
    3 * t * t * (p3.y - p2.y);
  return { x, y, dx, dy };
}

interface RawOverlapGroup {
  start: number;
  end: number;
  lanes: LaneId[];
  blockIds: string[];
  groupKey: string;
}

function detectRawOverlapGroups(blocks: SkillBlock[]): RawOverlapGroup[] {
  if (blocks.length < 2) return [];

  const points = new Set<number>();
  for (const b of blocks) {
    points.add(b.startTime);
    points.add(b.startTime + b.duration);
  }
  const sorted = Array.from(points).sort((a, b) => a - b);

  const slices: RawOverlapGroup[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end - start < 2) continue;
    const mid = (start + end) / 2;
    const activeBlocks = blocks.filter(
      (b) => b.startTime <= mid && b.startTime + b.duration >= mid
    );
    const activeLanes = Array.from(new Set(activeBlocks.map((b) => b.laneId))).sort(
      (a, b) => a - b
    ) as LaneId[];

    if (activeLanes.length >= 2) {
      const blockIds = activeBlocks.map((b) => b.id);
      slices.push({
        start,
        end,
        lanes: activeLanes,
        blockIds,
        groupKey: makeBlockGroupKey(blockIds),
      });
    }
  }

  const merged: RawOverlapGroup[] = [];
  for (const sl of slices) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(prev.end - sl.start) < 2 && prev.groupKey === sl.groupKey) {
      prev.end = sl.end;
    } else {
      merged.push({ ...sl });
    }
  }

  return merged.filter((m) => m.end - m.start >= MIN_OVERLAP_PX);
}

/**
 * Check if a suppressed overlap groupKey still represents an active cross-lane overlap.
 */
export function getActiveOverlapGroupKeys(blocks: SkillBlock[]): Set<string> {
  return new Set(detectRawOverlapGroups(blocks).map((g) => g.groupKey));
}

function buildCurveGeometry(
  conn: SwapConnection,
  source: SkillBlock,
  target: SkillBlock,
  isAuto: boolean,
  overlapGroupKey: string | null
): ComputedConnection {
  const goingDown = target.laneId > source.laneId;
  const sourceStart = source.startTime;
  const sourceEnd = source.startTime + source.duration;
  const targetStart = target.startTime;
  const targetEnd = target.startTime + target.duration;

  let p0: { x: number; y: number };
  let p1: { x: number; y: number };
  let p2: { x: number; y: number };
  let p3: { x: number; y: number };
  let swapCutX: number | null = null;

  if (conn.type === 'quickswap') {
    const overlapStart = Math.max(sourceStart, targetStart);
    const overlapEnd = Math.min(sourceEnd, targetEnd);
    const hasOverlap = overlapEnd - overlapStart >= MIN_OVERLAP_PX;

    if (targetStart >= sourceStart + 8 && targetStart <= sourceEnd - 4) {
      swapCutX = targetStart;
    } else if (hasOverlap) {
      swapCutX = Math.max(sourceStart + 12, Math.min(sourceEnd - 10, overlapStart));
    } else {
      swapCutX = Math.max(sourceStart + 14, sourceEnd - Math.min(28, source.duration * 0.35));
    }

    const startY = goingDown ? blockBottomY(source.laneId) : blockTopY(source.laneId);
    const endY = goingDown ? blockTopY(target.laneId) : blockBottomY(target.laneId);
    const targetAnchorX = targetStart + Math.min(14, target.duration * 0.25);

    p0 = { x: swapCutX, y: startY };
    p3 = { x: targetAnchorX, y: endY };

    const dy = endY - startY;
    const dx = p3.x - p0.x;
    const bowX = Math.abs(dx) < 24 ? 18 : 0;
    p1 = { x: p0.x + bowX, y: p0.y + dy * 0.42 };
    p2 = { x: p3.x + bowX * 0.35, y: p3.y - dy * 0.42 };
  } else {
    const gap = targetStart - sourceEnd;
    if (gap >= 22) {
      p0 = { x: sourceEnd, y: laneCenterY(source.laneId) };
      p3 = { x: targetStart, y: laneCenterY(target.laneId) };
      const curveSpan = Math.min(96, Math.max(26, gap * 0.55));
      p1 = { x: p0.x + curveSpan, y: p0.y };
      p2 = { x: p3.x - curveSpan, y: p3.y };
    } else {
      const startY = goingDown ? blockBottomY(source.laneId) : blockTopY(source.laneId);
      const endY = goingDown ? blockTopY(target.laneId) : blockBottomY(target.laneId);
      p0 = { x: Math.max(sourceStart + 12, sourceEnd - 6), y: startY };
      p3 = { x: Math.min(targetEnd - 12, targetStart + 8), y: endY };
      const dy = endY - startY;
      const spread = Math.abs(p3.x - p0.x) < 16 ? 14 : 0;
      p1 = { x: p0.x + spread, y: p0.y + dy * 0.48 };
      p2 = { x: p3.x - spread, y: p3.y - dy * 0.48 };
    }
  }

  const mid = evalCubic(p0, p1, p2, p3, 0.5);
  const nearEnd = evalCubic(p0, p1, p2, p3, 0.98);
  const endAngleDeg = (Math.atan2(nearEnd.dy, nearEnd.dx) * 180) / Math.PI;
  const path = `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}, ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`;

  return {
    connection: conn,
    source,
    target,
    isAuto,
    overlapGroupKey,
    path,
    startPoint: p0,
    endPoint: p3,
    labelPoint: { x: mid.x, y: mid.y },
    endAngleDeg,
    swapCutX,
  };
}

/**
 * Compute all manual connections + automatic overlap-detected quickswap connections,
 * dismissible overlap frames (合轴框), and off-field residual shading (脱手阴影).
 */
export function computeTimelineAnalysis(
  blocks: SkillBlock[],
  manualConnections: SwapConnection[],
  suppressedAutoPairs: string[] = [],
  suppressedOverlapFrames: string[] = []
): {
  items: ComputedConnection[];
  overlapFrames: OverlapFrame[];
  offFieldByBlock: Record<string, OffFieldRange[]>;
  incomingIntroBlocks: Set<string>;
  quickswapTargetBlocks: Set<string>;
} {
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const items: ComputedConnection[] = [];
  const offFieldByBlock: Record<string, OffFieldRange[]> = {};
  const incomingIntroBlocks = new Set<string>();
  const quickswapTargetBlocks = new Set<string>();
  const manualPairKeys = new Set<string>();
  const suppressedPairSet = new Set(suppressedAutoPairs);
  const suppressedFrameSet = new Set(suppressedOverlapFrames);

  const rawOverlaps = detectRawOverlapGroups(blocks);
  const activeOverlaps = rawOverlaps.filter((g) => !suppressedFrameSet.has(g.groupKey));

  // Helper: find matching raw overlap group for a pair of blocks (whether visible or suppressed)
  const findPairOverlapGroup = (aId: string, bId: string): RawOverlapGroup | null =>
    rawOverlaps.find((g) => g.blockIds.includes(aId) && g.blockIds.includes(bId)) ?? null;

  const isPairFrameSuppressed = (aId: string, bId: string): boolean => {
    const grp = findPairOverlapGroup(aId, bId);
    return grp !== null && suppressedFrameSet.has(grp.groupKey);
  };

  const registerOffField = (block: SkillBlock, cutX: number, connId: string) => {
    const end = block.startTime + block.duration;
    if (cutX <= block.startTime + 6 || cutX >= end - 4) return;
    const list = offFieldByBlock[block.id] ?? [];
    list.push({
      startOffsetPx: cutX - block.startTime,
      endOffsetPx: block.duration,
      cutX,
      connectionId: connId,
    });
    offFieldByBlock[block.id] = list;
  };

  // 1. Compute all explicit/manual connections
  for (const conn of manualConnections) {
    const source = blockMap.get(conn.sourceBlockId);
    const target = blockMap.get(conn.targetBlockId);
    if (!source || !target || source.laneId === target.laneId) continue;

    manualPairKeys.add(makePairKey(source.id, target.id));
    manualPairKeys.add(makePairKey(target.id, source.id));

    if (conn.type === 'intro') incomingIntroBlocks.add(target.id);
    if (conn.type === 'quickswap') quickswapTargetBlocks.add(target.id);

    const grp = findPairOverlapGroup(source.id, target.id);
    const computed = buildCurveGeometry(conn, source, target, false, grp?.groupKey ?? null);
    items.push(computed);

    if (
      conn.type === 'quickswap' &&
      computed.swapCutX !== null &&
      !isPairFrameSuppressed(source.id, target.id)
    ) {
      registerOffField(source, computed.swapCutX, conn.id);
    }
  }

  // 2. Automatically infer cross-lane swaps:
  //    (a) Overlapping cross-lane blocks -> Auto Quickswap (合轴)
  //    (b) Sequential cross-lane transition (no overlap) -> Auto Intro (if target is Intro) or Normal Swap (平切)
  const sortedByStart = [...blocks].sort((a, b) =>
    a.startTime !== b.startTime ? a.startTime - b.startTime : a.laneId - b.laneId
  );

  for (const target of sortedByStart) {
    const overlappingSources = sortedByStart.filter((src) => {
      if (src.id === target.id || src.laneId === target.laneId) return false;
      if (src.startTime > target.startTime - 8) return false;
      const srcEnd = src.startTime + src.duration;
      const overlapEnd = Math.min(srcEnd, target.startTime + target.duration);
      if (overlapEnd - target.startTime < MIN_OVERLAP_PX) return false;
      return true;
    });

    const activeOverlappingSources = overlappingSources.filter(
      (src) => !isPairFrameSuppressed(src.id, target.id)
    );

    if (activeOverlappingSources.length > 0) {
      for (const src of activeOverlappingSources) {
        registerOffField(src, target.startTime, `auto-off-${src.id}-${target.id}`);
      }

      const primarySource = activeOverlappingSources[activeOverlappingSources.length - 1];
      const pairKey = makePairKey(primarySource.id, target.id);

      const targetAlreadyLinkedFromOverlap = manualConnections.some((c) => {
        if (c.targetBlockId !== target.id) return false;
        const s = blockMap.get(c.sourceBlockId);
        if (!s) return false;
        return (
          Math.min(s.startTime + s.duration, target.startTime + target.duration) -
            Math.max(s.startTime, target.startTime) >=
          MIN_OVERLAP_PX
        );
      });

      if (
        !manualPairKeys.has(pairKey) &&
        !suppressedPairSet.has(pairKey) &&
        !targetAlreadyLinkedFromOverlap
      ) {
        const grp = findPairOverlapGroup(primarySource.id, target.id);
        const autoConn: SwapConnection = {
          id: `auto:${pairKey}`,
          sourceBlockId: primarySource.id,
          targetBlockId: target.id,
          type: 'quickswap',
        };
        quickswapTargetBlocks.add(target.id);
        items.push(
          buildCurveGeometry(autoConn, primarySource, target, true, grp?.groupKey ?? null)
        );
      }
      continue;
    }

    // If this block overlaps another block whose quickswap frame was intentionally dismissed (滞场),
    // skip auto-linking for that lingering transition unless the user links manually.
    if (overlappingSources.length > 0) {
      continue;
    }

    // (b) Sequential cross-lane transition: find the block that finished most recently before target starts.
    const targetHasManualIncoming = manualConnections.some(
      (c) => c.targetBlockId === target.id
    );
    if (targetHasManualIncoming) continue;

    const precedingBlocks = sortedByStart.filter(
      (b) =>
        b.id !== target.id &&
        b.startTime < target.startTime &&
        b.startTime + b.duration <= target.startTime + MIN_OVERLAP_PX
    );
    if (precedingBlocks.length === 0) continue;

    // Pick the block that ended latest (tie-break: started latest)
    precedingBlocks.sort((a, b) => {
      const endDiff = b.startTime + b.duration - (a.startTime + a.duration);
      return endDiff !== 0 ? endDiff : b.startTime - a.startTime;
    });

    const prevBlock = precedingBlocks[0];
    // Same character continuing combo -> no swap arrow
    if (prevBlock.laneId === target.laneId) continue;

    const seqPairKey = makePairKey(prevBlock.id, target.id);
    if (manualPairKeys.has(seqPairKey) || suppressedPairSet.has(seqPairKey)) {
      continue;
    }

    const inferredType: SwapType = target.type === 'Intro' ? 'intro' : 'normal';
    if (inferredType === 'intro') {
      incomingIntroBlocks.add(target.id);
    }

    const autoSeqConn: SwapConnection = {
      id: `auto:${seqPairKey}`,
      sourceBlockId: prevBlock.id,
      targetBlockId: target.id,
      type: inferredType,
    };
    items.push(buildCurveGeometry(autoSeqConn, prevBlock, target, true, null));
  }

  // 3. Build visible Overlap Frames (excluding user-dismissed frames)
  const overlapFrames: OverlapFrame[] = activeOverlaps.map((m, idx) => {
    const minLane = m.lanes[0];
    const maxLane = m.lanes[m.lanes.length - 1];

    const cutPositions = Array.from(
      new Set(
        blocks
          .filter(
            (b) =>
              m.blockIds.includes(b.id) &&
              b.startTime >= m.start - 2 &&
              b.startTime < m.end - 4
          )
          .map((b) => b.startTime)
      )
    ).sort((a, b) => a - b);

    const connectionIds = items
      .filter((c) => c.overlapGroupKey === m.groupKey)
      .map((c) => c.connection.id);

    return {
      id: `ovf-${idx}-${m.groupKey}`,
      groupKey: m.groupKey,
      blockIds: m.blockIds,
      start: m.start,
      end: m.end,
      minLane,
      maxLane,
      topY: blockTopY(minLane) - 14,
      bottomY: blockBottomY(maxLane) + 14,
      laneCount: m.lanes.length,
      cutPositions,
      connectionIds,
    };
  });

  return {
    items,
    overlapFrames,
    offFieldByBlock,
    incomingIntroBlocks,
    quickswapTargetBlocks,
  };
}

/**
 * Compute smart target startTime when alignment is requested from the connection popover.
 */
export function computeSnappedTargetStart(
  source: SkillBlock,
  target: SkillBlock,
  type: SwapType
): number {
  const sourceEnd = source.startTime + source.duration;
  if (type === 'quickswap') {
    const overlapStart = Math.max(source.startTime, target.startTime);
    const overlapEnd = Math.min(sourceEnd, target.startTime + target.duration);
    if (overlapEnd - overlapStart >= MIN_OVERLAP_PX && target.startTime >= source.startTime + 8) {
      return target.startTime;
    }
    const desired =
      source.startTime + Math.round((source.duration * 0.42) / SNAP_STEP_PX) * SNAP_STEP_PX;
    return Math.max(source.startTime + 20, Math.min(sourceEnd - 20, desired));
  }
  return Math.round((sourceEnd + 24) / SNAP_STEP_PX) * SNAP_STEP_PX;
}

/**
 * Compute active on-field ownership & dual-field (quickswap) ribbon segments across the timeline.
 * Respects user-dismissed overlap frames so lingering/滞场 segments display calmly as normal on-field play.
 */
export function computeFieldSegments(
  blocks: SkillBlock[],
  suppressedOverlapFrames: string[] = []
): FieldSegment[] {
  if (blocks.length === 0) return [];
  const suppressedSet = new Set(suppressedOverlapFrames);
  const points = new Set<number>();
  for (const b of blocks) {
    points.add(b.startTime);
    points.add(b.startTime + b.duration);
  }
  const sorted = Array.from(points).sort((a, b) => a - b);
  const raw: FieldSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end - start < 2) continue;
    const mid = (start + end) / 2;
    const covering = blocks
      .filter((b) => b.startTime <= mid && b.startTime + b.duration >= mid)
      .sort((a, b) => b.startTime - a.startTime);

    if (covering.length === 0) continue;
    const uniqueLanes = Array.from(new Set(covering.map((b) => b.laneId)));
    const groupKey = makeBlockGroupKey(covering.map((b) => b.id));
    const isDismissed = suppressedSet.has(groupKey);
    const isQuickswap =
      !isDismissed && uniqueLanes.length >= 2 && end - start >= MIN_OVERLAP_PX;

    raw.push({
      start,
      end,
      activeLanes: uniqueLanes,
      primaryLane: covering[0].laneId,
      isQuickswap,
      overlapGroupKey: isQuickswap ? groupKey : null,
    });
  }

  const merged: FieldSegment[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.end - seg.start) < 1 &&
      prev.primaryLane === seg.primaryLane &&
      prev.isQuickswap === seg.isQuickswap &&
      prev.overlapGroupKey === seg.overlapGroupKey &&
      (!seg.isQuickswap || prev.activeLanes.join(',') === seg.activeLanes.join(','))
    ) {
      prev.end = seg.end;
    } else {
      merged.push({ ...seg });
    }
  }

  return merged;
}

/**
 * Topology-preserving Auto-Arrange (自动整理):
 * - Tidies left margin, same-lane combo gaps, and sequential cross-lane swap spacing.
 * - Preserves every existing cross-lane overlap (合轴 / 滞场) with clean uniform overlap windows.
 * - Resolves accidental same-lane collisions cleanly.
 */
export function autoArrangeBlocks(blocks: SkillBlock[]): SkillBlock[] {
  if (blocks.length === 0) return blocks;

  const START_MARGIN = 20;
  const SAME_LANE_GAP = 14;
  const SEQ_SWAP_GAP = 36;

  const sorted = [...blocks].sort((a, b) =>
    a.startTime !== b.startTime ? a.startTime - b.startTime : a.laneId - b.laneId
  );

  const newStarts = new Map<string, number>();
  const newDurations = new Map<string, number>();
  const laneEnd: Record<LaneId, number> = { 0: 0, 1: 0, 2: 0 };

  const snap10 = (v: number) => Math.max(0, Math.round(v / SNAP_STEP_PX) * SNAP_STEP_PX);

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const dur = Math.max(MIN_BLOCK_DURATION, snap10(curr.duration));
    newDurations.set(curr.id, dur);

    const minLaneStart =
      laneEnd[curr.laneId] > 0 ? laneEnd[curr.laneId] + SAME_LANE_GAP : START_MARGIN;

    if (i === 0) {
      newStarts.set(curr.id, START_MARGIN);
      laneEnd[curr.laneId] = START_MARGIN + dur;
      continue;
    }

    // Check if curr originally overlapped any earlier cross-lane block
    const overlappingEarlier = sorted.slice(0, i).filter((prev) => {
      if (prev.laneId === curr.laneId) return false;
      const ovStart = Math.max(prev.startTime, curr.startTime);
      const ovEnd = Math.min(prev.startTime + prev.duration, curr.startTime + curr.duration);
      return ovEnd - ovStart >= MIN_OVERLAP_PX;
    });

    let nextStart: number;

    if (overlappingEarlier.length > 0) {
      // Anchor neatly into the most recently started overlapping cross-lane block
      const src = overlappingEarlier[overlappingEarlier.length - 1];
      const srcNewStart = newStarts.get(src.id) ?? START_MARGIN;
      const srcDur = newDurations.get(src.id) ?? src.duration;
      const srcNewEnd = srcNewStart + srcDur;

      if (curr.startTime - src.startTime < 10) {
        // Simultaneous start preserved
        nextStart = Math.max(minLaneStart, srcNewStart);
      } else {
        // Clean uniform quickswap cut window (~45% into source, keeping readable overlap)
        const offset = Math.max(
          30,
          Math.min(srcDur - 40, snap10(srcDur * 0.45))
        );
        const desired = srcNewStart + offset;
        nextStart = Math.max(minLaneStart, desired);
        // If same-lane gap didn't force it past source end, keep at least 30px overlap
        if (nextStart > srcNewEnd - 30 && minLaneStart <= srcNewEnd - 30) {
          nextStart = snap10(srcNewEnd - 40);
        }
      }
    } else {
      // Sequential block: find the block that finished latest so far
      let latestEnd = START_MARGIN;
      let latestLane: LaneId = curr.laneId;
      for (let j = 0; j < i; j++) {
        const prev = sorted[j];
        const prevEnd = (newStarts.get(prev.id) ?? 0) + (newDurations.get(prev.id) ?? prev.duration);
        if (prevEnd > latestEnd) {
          latestEnd = prevEnd;
          latestLane = prev.laneId;
        }
      }
      const gap = latestLane === curr.laneId ? SAME_LANE_GAP : SEQ_SWAP_GAP;
      nextStart = Math.max(minLaneStart, snap10(latestEnd + gap));
    }

    nextStart = snap10(nextStart);
    newStarts.set(curr.id, nextStart);
    laneEnd[curr.laneId] = Math.max(laneEnd[curr.laneId], nextStart + dur);
  }

  return blocks.map((b) => ({
    ...b,
    startTime: newStarts.get(b.id) ?? b.startTime,
    duration: newDurations.get(b.id) ?? b.duration,
  }));
}

