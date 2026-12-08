import { useCallback, useEffect, useState } from 'react';
import { ROTATION_PRESETS } from '../data/presets';
import { SKILL_MAP } from '../data/skills';
import { DEFAULT_ROLES } from '../i18n';
import type {
  LaneId,
  Language,
  RotationSnapshot,
  SkillBlock,
  SkillType,
  SwapConnection,
  SwapType,
  TimelineId,
} from '../types';
import {
  MIN_BLOCK_DURATION,
  MIN_OVERLAP_PX,
  SNAP_STEP_PX,
  autoArrangeBlocks,
  getActiveOverlapGroupKeys,
  makePairKey,
} from '../utils/connections';

const STORAGE_KEY = 'resonance-score-v2.6-state';
const MAX_HISTORY = 40;

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function cloneSnapshot(s: RotationSnapshot): RotationSnapshot {
  return JSON.parse(JSON.stringify(s));
}

function parseAutoId(
  connId: string
): { sourceBlockId: string; targetBlockId: string; pairKey: string } | null {
  if (!connId.startsWith('auto:')) return null;
  const pairKey = connId.slice(5);
  const idx = pairKey.indexOf('->');
  if (idx === -1) return null;
  return {
    sourceBlockId: pairKey.slice(0, idx),
    targetBlockId: pairKey.slice(idx + 2),
    pairKey,
  };
}

function pruneStaleSuppressions(
  blocks: SkillBlock[],
  suppressed?: string[]
): string[] {
  if (!suppressed || suppressed.length === 0) return [];
  const ids = new Set(blocks.map((b) => b.id));
  return suppressed.filter((key) => {
    const idx = key.indexOf('->');
    if (idx === -1) return false;
    return ids.has(key.slice(0, idx)) && ids.has(key.slice(idx + 2));
  });
}

function pruneNonOverlappingFrames(
  blocks: SkillBlock[],
  suppressedFrames?: string[]
): string[] {
  if (!suppressedFrames || suppressedFrames.length === 0) return [];
  const activeKeys = getActiveOverlapGroupKeys(blocks);
  return suppressedFrames.filter((k) => activeKeys.has(k));
}

function loadInitialSnapshot(): RotationSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RotationSnapshot;
      if (
        parsed &&
        Array.isArray(parsed.characters) &&
        parsed.characters.length === 3 &&
        parsed.startup &&
        parsed.loop
      ) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return cloneSnapshot(ROTATION_PRESETS[0].data);
}

export interface LinkDraft {
  timeline: TimelineId;
  sourceBlockId: string;
}

export interface SelectedConnectionRef {
  timeline: TimelineId;
  connectionId: string;
}

export function useRotationStore() {
  const [language, setLanguage] = useState<Language>('zh');
  const [snapshot, setSnapshot] = useState<RotationSnapshot>(loadInitialSnapshot);
  const [past, setPast] = useState<RotationSnapshot[]>([]);
  const [future, setFuture] = useState<RotationSnapshot[]>([]);

  const [linkDraft, setLinkDraft] = useState<LinkDraft | null>(null);
  const [selectedTimeline, setSelectedTimeline] = useState<TimelineId>('loop');
  const [activeLane, setActiveLane] = useState<LaneId>(0);
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);
  const [lastSelectedBlockId, setLastSelectedBlockId] = useState<string | null>(null);
  const [selectedConnection, setSelectedConnection] =
    useState<SelectedConnectionRef | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore quota errors
    }
  }, [snapshot]);

  const commit = useCallback(
    (updater: (prev: RotationSnapshot) => RotationSnapshot, recordHistory = true) => {
      setSnapshot((prev) => {
        const next = updater(prev);
        if (recordHistory) {
          setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prev]);
          setFuture([]);
        }
        return next;
      });
    },
    []
  );

  const undo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setSnapshot((curr) => {
        setFuture((f) => [curr, ...f.slice(0, MAX_HISTORY - 1)]);
        return previous;
      });
      setSelectedBlockIds([]);
      setSelectedConnection(null);
      return prevPast.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setSnapshot((curr) => {
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), curr]);
        return next;
      });
      setSelectedBlockIds([]);
      setSelectedConnection(null);
      return prevFuture.slice(1);
    });
  }, []);

  const setTitle = useCallback(
    (title: string) => {
      commit((prev) => ({ ...prev, title }), false);
    },
    [commit]
  );

  const setCharacter = useCallback(
    (slot: LaneId, charId: string | null) => {
      commit((prev) => {
        const nextChars: [string | null, string | null, string | null] = [
          ...prev.characters,
        ] as [string | null, string | null, string | null];
        if (charId !== null) {
          const existingIdx = nextChars.indexOf(charId);
          if (existingIdx !== -1 && existingIdx !== slot) {
            nextChars[existingIdx] = nextChars[slot];
          }
        }
        nextChars[slot] = charId;
        return { ...prev, characters: nextChars };
      });
    },
    [commit]
  );

  const setRole = useCallback(
    (slot: LaneId, role: string) => {
      const cleaned = role.trim() || DEFAULT_ROLES[slot];
      commit((prev) => {
        const base = prev.roles ? [...prev.roles] : [...DEFAULT_ROLES];
        base[slot] = cleaned;
        return {
          ...prev,
          roles: base as [string, string, string],
        };
      });
    },
    [commit]
  );

  const autoArrange = useCallback(
    (timeline: TimelineId) => {
      commit((prev) => {
        const tl = prev[timeline];
        if (tl.blocks.length === 0) return prev;
        const arranged = autoArrangeBlocks(tl.blocks);
        return {
          ...prev,
          [timeline]: {
            ...tl,
            blocks: arranged,
            suppressedOverlapFrames: pruneNonOverlappingFrames(
              arranged,
              tl.suppressedOverlapFrames
            ),
          },
        };
      });
    },
    [commit]
  );

  const addBlock = useCallback(
    (
      timeline: TimelineId,
      laneId: LaneId,
      type: SkillType,
      startTime?: number,
      lang: Language = language
    ) => {
      const tpl = SKILL_MAP[type];
      const newId = uid('blk');
      commit((prev) => {
        const tl = prev[timeline];
        let computedStart = startTime;
        if (computedStart === undefined) {
          const laneBlocks = tl.blocks.filter((b) => b.laneId === laneId);
          const maxEnd = laneBlocks.reduce(
            (m, b) => Math.max(m, b.startTime + b.duration),
            0
          );
          computedStart = maxEnd === 0 ? 20 : maxEnd + 16;
        }
        const snappedStart = Math.max(
          0,
          Math.round(computedStart / SNAP_STEP_PX) * SNAP_STEP_PX
        );
        const block: SkillBlock = {
          id: newId,
          laneId,
          type,
          label: lang === 'zh' ? tpl.labelZh : tpl.labelEn,
          startTime: snappedStart,
          duration: tpl.defaultDuration,
          color: tpl.color,
        };
        return {
          ...prev,
          [timeline]: {
            ...tl,
            blocks: [...tl.blocks, block],
          },
        };
      });
      setSelectedTimeline(timeline);
      setActiveLane(laneId);
      setSelectedBlockIds([newId]);
      setLastSelectedBlockId(newId);
    },
    [commit, language]
  );

  const updateBlock = useCallback(
    (
      timeline: TimelineId,
      blockId: string,
      patch: Partial<SkillBlock>,
      recordHistory = true
    ) => {
      commit(
        (prev) => {
          const tl = prev[timeline];
          const nextBlocks = tl.blocks.map((b) =>
            b.id === blockId ? { ...b, ...patch } : b
          );
          return {
            ...prev,
            [timeline]: {
              ...tl,
              blocks: nextBlocks,
              suppressedAutoPairs: pruneStaleSuppressions(
                nextBlocks,
                tl.suppressedAutoPairs
              ),
              suppressedOverlapFrames: pruneNonOverlappingFrames(
                nextBlocks,
                tl.suppressedOverlapFrames
              ),
            },
          };
        },
        recordHistory
      );
    },
    [commit]
  );

  const updateBlocksBatch = useCallback(
    (
      timeline: TimelineId,
      updates: Record<string, Partial<SkillBlock>>,
      recordHistory = false
    ) => {
      commit(
        (prev) => {
          const tl = prev[timeline];
          const nextBlocks = tl.blocks.map((b) =>
            updates[b.id] ? { ...b, ...updates[b.id] } : b
          );
          return {
            ...prev,
            [timeline]: {
              ...tl,
              blocks: nextBlocks,
              suppressedAutoPairs: pruneStaleSuppressions(
                nextBlocks,
                tl.suppressedAutoPairs
              ),
              suppressedOverlapFrames: pruneNonOverlappingFrames(
                nextBlocks,
                tl.suppressedOverlapFrames
              ),
            },
          };
        },
        recordHistory
      );
    },
    [commit]
  );

  const pushHistoryCheckpoint = useCallback(() => {
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), cloneSnapshot(snapshot)]);
    setFuture([]);
  }, [snapshot]);

  const removeBlocks = useCallback(
    (timeline: TimelineId, blockIds: string[]) => {
      if (blockIds.length === 0) return;
      const toRemove = new Set(blockIds);
      commit((prev) => {
        const tl = prev[timeline];
        const nextBlocks = tl.blocks.filter((b) => !toRemove.has(b.id));
        return {
          ...prev,
          [timeline]: {
            blocks: nextBlocks,
            connections: tl.connections.filter(
              (c) => !toRemove.has(c.sourceBlockId) && !toRemove.has(c.targetBlockId)
            ),
            suppressedAutoPairs: pruneStaleSuppressions(
              nextBlocks,
              tl.suppressedAutoPairs
            ),
            suppressedOverlapFrames: pruneNonOverlappingFrames(
              nextBlocks,
              tl.suppressedOverlapFrames
            ),
          },
        };
      });
      setSelectedBlockIds((ids) => ids.filter((id) => !toRemove.has(id)));
      setLinkDraft((d) => (d && toRemove.has(d.sourceBlockId) ? null : d));
    },
    [commit]
  );

  const addConnection = useCallback(
    (
      timeline: TimelineId,
      sourceBlockId: string,
      targetBlockId: string,
      type: SwapType
    ) => {
      if (sourceBlockId === targetBlockId) return;
      let createdId: string | null = null;

      commit((prev) => {
        const tl = prev[timeline];
        const source = tl.blocks.find((b) => b.id === sourceBlockId);
        const target = tl.blocks.find((b) => b.id === targetBlockId);
        if (!source || !target || source.laneId === target.laneId) return prev;

        const existing = tl.connections.find(
          (c) =>
            c.sourceBlockId === sourceBlockId && c.targetBlockId === targetBlockId
        );

        const pairKey = makePairKey(sourceBlockId, targetBlockId);
        const nextSuppressed = (tl.suppressedAutoPairs ?? []).filter(
          (k) => k !== pairKey
        );

        if (existing) {
          createdId = existing.id;
          return {
            ...prev,
            [timeline]: {
              ...tl,
              connections: tl.connections.map((c) =>
                c.id === existing.id ? { ...c, type } : c
              ),
              suppressedAutoPairs: nextSuppressed,
            },
          };
        }

        const newConn: SwapConnection = {
          id: uid('conn'),
          sourceBlockId,
          targetBlockId,
          type,
        };
        createdId = newConn.id;
        return {
          ...prev,
          [timeline]: {
            ...tl,
            connections: [...tl.connections, newConn],
            suppressedAutoPairs: nextSuppressed,
          },
        };
      });

      if (createdId) {
        setSelectedConnection({ timeline, connectionId: createdId });
      }
    },
    [commit]
  );

  const updateConnection = useCallback(
    (
      timeline: TimelineId,
      connectionId: string,
      patch: Partial<SwapConnection>
    ) => {
      const autoParsed = parseAutoId(connectionId);
      if (autoParsed) {
        const newId = uid('conn');
        commit((prev) => {
          const tl = prev[timeline];
          const src = tl.blocks.find((b) => b.id === autoParsed.sourceBlockId);
          const dst = tl.blocks.find((b) => b.id === autoParsed.targetBlockId);
          let fallbackType: SwapType = 'normal';
          if (src && dst) {
            const ov =
              Math.min(src.startTime + src.duration, dst.startTime + dst.duration) -
              Math.max(src.startTime, dst.startTime);
            if (ov >= MIN_OVERLAP_PX) fallbackType = 'quickswap';
            else if (dst.type === 'Intro') fallbackType = 'intro';
          }
          const newConn: SwapConnection = {
            id: newId,
            sourceBlockId: autoParsed.sourceBlockId,
            targetBlockId: autoParsed.targetBlockId,
            type: patch.type ?? fallbackType,
            label: patch.label,
          };
          return {
            ...prev,
            [timeline]: {
              ...tl,
              connections: [...tl.connections, newConn],
              suppressedAutoPairs: (tl.suppressedAutoPairs ?? []).filter(
                (k) => k !== autoParsed.pairKey
              ),
            },
          };
        });
        setSelectedConnection({ timeline, connectionId: newId });
        return;
      }

      commit((prev) => ({
        ...prev,
        [timeline]: {
          ...prev[timeline],
          connections: prev[timeline].connections.map((c) =>
            c.id === connectionId ? { ...c, ...patch } : c
          ),
        },
      }));
    },
    [commit]
  );

  const snapConnectionBlocks = useCallback(
    (timeline: TimelineId, connectionId: string, mode: 'rotation' | 'quickswap') => {
      const autoParsed = parseAutoId(connectionId);
      let nextSelectedId = connectionId;

      commit((prev) => {
        const tl = prev[timeline];
        const existingConn = autoParsed
          ? null
          : tl.connections.find((c) => c.id === connectionId) ?? null;

        const sourceBlockId = autoParsed
          ? autoParsed.sourceBlockId
          : existingConn?.sourceBlockId;
        const targetBlockId = autoParsed
          ? autoParsed.targetBlockId
          : existingConn?.targetBlockId;
        if (!sourceBlockId || !targetBlockId) return prev;

        const source = tl.blocks.find((b) => b.id === sourceBlockId);
        const target = tl.blocks.find((b) => b.id === targetBlockId);
        if (!source || !target) return prev;

        const inferredAutoType: SwapType = (() => {
          const ov =
            Math.min(source.startTime + source.duration, target.startTime + target.duration) -
            Math.max(source.startTime, target.startTime);
          if (ov >= MIN_OVERLAP_PX) return 'quickswap';
          return target.type === 'Intro' ? 'intro' : 'normal';
        })();
        const currType: SwapType = existingConn?.type ?? inferredAutoType;
        const targetType: SwapType =
          mode === 'quickswap'
            ? 'quickswap'
            : currType === 'quickswap'
              ? 'intro'
              : currType;

        let newTargetStart: number;
        if (mode === 'quickswap') {
          const desired =
            source.startTime +
            Math.round((source.duration * 0.42) / SNAP_STEP_PX) * SNAP_STEP_PX;
          newTargetStart = Math.max(
            source.startTime + 20,
            Math.min(source.startTime + source.duration - 20, desired)
          );
        } else {
          newTargetStart =
            Math.round((source.startTime + source.duration + 24) / SNAP_STEP_PX) *
            SNAP_STEP_PX;
        }

        const delta = newTargetStart - target.startTime;
        const nextBlocks = tl.blocks.map((b) => {
          if (b.id === target.id) {
            return { ...b, startTime: Math.max(0, newTargetStart) };
          }
          if (b.laneId === target.laneId && delta > 0 && b.startTime >= target.startTime) {
            const newTargetEnd = newTargetStart + target.duration;
            if (b.startTime < newTargetEnd + 8) {
              return { ...b, startTime: Math.max(0, b.startTime + delta) };
            }
          }
          return b;
        });

        let nextConnections = tl.connections;
        if (autoParsed) {
          const promotedId = uid('conn');
          nextSelectedId = promotedId;
          nextConnections = [
            ...tl.connections,
            {
              id: promotedId,
              sourceBlockId,
              targetBlockId,
              type: targetType,
            },
          ];
        } else {
          nextConnections = tl.connections.map((c) =>
            c.id === connectionId ? { ...c, type: targetType } : c
          );
        }

        return {
          ...prev,
          [timeline]: {
            blocks: nextBlocks,
            connections: nextConnections,
            suppressedAutoPairs: pruneStaleSuppressions(
              nextBlocks,
              tl.suppressedAutoPairs
            ),
            suppressedOverlapFrames: pruneNonOverlappingFrames(
              nextBlocks,
              tl.suppressedOverlapFrames
            ),
          },
        };
      });

      setSelectedConnection({ timeline, connectionId: nextSelectedId });
    },
    [commit]
  );

  const removeConnection = useCallback(
    (timeline: TimelineId, connectionId: string) => {
      const autoParsed = parseAutoId(connectionId);
      commit((prev) => {
        const tl = prev[timeline];
        if (autoParsed) {
          const prevSup = tl.suppressedAutoPairs ?? [];
          return {
            ...prev,
            [timeline]: {
              ...tl,
              suppressedAutoPairs: prevSup.includes(autoParsed.pairKey)
                ? prevSup
                : [...prevSup, autoParsed.pairKey],
            },
          };
        }

        const removed = tl.connections.find((c) => c.id === connectionId);
        let nextSuppressed = tl.suppressedAutoPairs ?? [];
        if (removed) {
          // Suppress automatic re-creation for this pair so deleting a manual link stays deleted
          const pk = makePairKey(removed.sourceBlockId, removed.targetBlockId);
          if (!nextSuppressed.includes(pk)) {
            nextSuppressed = [...nextSuppressed, pk];
          }
        }

        return {
          ...prev,
          [timeline]: {
            ...tl,
            connections: tl.connections.filter((c) => c.id !== connectionId),
            suppressedAutoPairs: nextSuppressed,
          },
        };
      });
      setSelectedConnection((sel) =>
        sel && sel.connectionId === connectionId ? null : sel
      );
    },
    [commit]
  );

  /** Dismiss a specific Quickswap overlap frame (for lingering/滞场 skills) */
  const dismissOverlapFrame = useCallback(
    (timeline: TimelineId, groupKey: string) => {
      commit((prev) => {
        const tl = prev[timeline];
        const prevDismissed = tl.suppressedOverlapFrames ?? [];
        if (prevDismissed.includes(groupKey)) return prev;
        return {
          ...prev,
          [timeline]: {
            ...tl,
            suppressedOverlapFrames: [...prevDismissed, groupKey],
          },
        };
      });
    },
    [commit]
  );

  const restoreOverlapFrame = useCallback(
    (timeline: TimelineId, groupKey: string) => {
      commit((prev) => {
        const tl = prev[timeline];
        return {
          ...prev,
          [timeline]: {
            ...tl,
            suppressedOverlapFrames: (tl.suppressedOverlapFrames ?? []).filter(
              (k) => k !== groupKey
            ),
          },
        };
      });
    },
    [commit]
  );

  const loadPreset = useCallback(
    (presetData: RotationSnapshot) => {
      commit(() => cloneSnapshot(presetData));
      setSelectedBlockIds([]);
      setSelectedConnection(null);
      setLinkDraft(null);
    },
    [commit]
  );

  const clearAll = useCallback(() => {
    commit(() => ({
      title: '',
      characters: [null, null, null],
      roles: [...DEFAULT_ROLES],
      startup: {
        blocks: [],
        connections: [],
        suppressedAutoPairs: [],
        suppressedOverlapFrames: [],
      },
      loop: {
        blocks: [],
        connections: [],
        suppressedAutoPairs: [],
        suppressedOverlapFrames: [],
      },
    }));
    setSelectedBlockIds([]);
    setSelectedConnection(null);
    setLinkDraft(null);
  }, [commit]);

  const selectBlock = useCallback(
    (
      timeline: TimelineId,
      blockId: string,
      opts: { multi?: boolean; range?: boolean } = {}
    ) => {
      setSelectedTimeline(timeline);
      setSelectedConnection(null);

      const block = snapshot[timeline].blocks.find((b) => b.id === blockId);
      if (block) setActiveLane(block.laneId);

      if (opts.range && lastSelectedBlockId) {
        const blocks = snapshot[timeline].blocks;
        const anchor = blocks.find((b) => b.id === lastSelectedBlockId);
        if (anchor && block && anchor.laneId === block.laneId) {
          const laneSorted = blocks
            .filter((b) => b.laneId === block.laneId)
            .sort((a, b) => a.startTime - b.startTime);
          const i1 = laneSorted.findIndex((b) => b.id === anchor.id);
          const i2 = laneSorted.findIndex((b) => b.id === block.id);
          if (i1 !== -1 && i2 !== -1) {
            const [lo, hi] = i1 < i2 ? [i1, i2] : [i2, i1];
            setSelectedBlockIds(laneSorted.slice(lo, hi + 1).map((b) => b.id));
            return;
          }
        }
      }

      if (opts.multi) {
        setSelectedBlockIds((prev) =>
          prev.includes(blockId)
            ? prev.filter((id) => id !== blockId)
            : [...prev, blockId]
        );
        setLastSelectedBlockId(blockId);
        return;
      }

      setSelectedBlockIds([blockId]);
      setLastSelectedBlockId(blockId);
    },
    [lastSelectedBlockId, snapshot]
  );

  const clearSelection = useCallback(() => {
    setSelectedBlockIds([]);
    setSelectedConnection(null);
  }, []);

  const resizeBlock = useCallback(
    (
      timeline: TimelineId,
      blockId: string,
      newStart: number,
      newDuration: number
    ) => {
      updateBlock(
        timeline,
        blockId,
        {
          startTime: Math.max(0, newStart),
          duration: Math.max(MIN_BLOCK_DURATION, newDuration),
        },
        false
      );
    },
    [updateBlock]
  );

  return {
    language,
    setLanguage,
    snapshot,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undo,
    redo,
    setTitle,
    setCharacter,
    setRole,
    autoArrange,
    roles: (snapshot.roles ?? DEFAULT_ROLES) as [string, string, string],
    addBlock,
    updateBlock,
    updateBlocksBatch,
    resizeBlock,
    pushHistoryCheckpoint,
    removeBlocks,
    addConnection,
    updateConnection,
    snapConnectionBlocks,
    removeConnection,
    dismissOverlapFrame,
    restoreOverlapFrame,
    loadPreset,
    clearAll,
    linkDraft,
    setLinkDraft,
    selectedTimeline,
    setSelectedTimeline,
    activeLane,
    setActiveLane,
    selectedBlockIds,
    setSelectedBlockIds,
    selectBlock,
    clearSelection,
    selectedConnection,
    setSelectedConnection,
  };
}
