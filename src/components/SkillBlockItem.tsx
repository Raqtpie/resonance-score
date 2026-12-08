import React, { useEffect, useRef, useState } from 'react';
import { Link2 } from 'lucide-react';
import { SKILL_MAP } from '../data/skills';
import { t } from '../i18n';
import type { Language, SkillBlock } from '../types';
import {
  BLOCK_HEIGHT,
  BLOCK_TOP_OFFSET,
  MIN_BLOCK_DURATION,
  SNAP_STEP_PX,
  type OffFieldRange,
} from '../utils/connections';

interface SkillBlockItemProps {
  block: SkillBlock;
  allTimelineBlocks: SkillBlock[];
  language: Language;
  isSelected: boolean;
  selectedBlockIds: string[];
  isLinkSource: boolean;
  isLinkTargetCandidate: boolean;
  isPortDragTarget: boolean;
  hasIncomingIntro: boolean;
  hasIncomingQuickswap: boolean;
  offFieldRanges: OffFieldRange[];
  linkModeActive: boolean;
  isEditingExternal: boolean;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onSelect: (e: React.MouseEvent) => void;
  onLinkClick: () => void;
  onStartHistoryCheckpoint: () => void;
  onBatchMove: (updates: Record<string, Partial<SkillBlock>>) => void;
  onResize: (newStart: number, newDuration: number) => void;
  onRename: (label: string) => void;
  onOpenContextMenu: (e: React.MouseEvent) => void;
  onStartPortDrag: (block: SkillBlock, e: React.PointerEvent) => void;
}

export const SkillBlockItem: React.FC<SkillBlockItemProps> = ({
  block,
  allTimelineBlocks,
  language,
  isSelected,
  selectedBlockIds,
  isLinkSource,
  isLinkTargetCandidate,
  isPortDragTarget,
  hasIncomingIntro,
  hasIncomingQuickswap,
  offFieldRanges,
  linkModeActive,
  isEditingExternal,
  onStartEdit,
  onStopEdit,
  onSelect,
  onLinkClick,
  onStartHistoryCheckpoint,
  onBatchMove,
  onResize,
  onRename,
  onOpenContextMenu,
  onStartPortDrag,
}) => {
  const strings = t(language);
  const tpl = SKILL_MAP[block.type];
  const icon = language === 'zh' ? tpl.iconZh : tpl.iconEn;

  const isEditing = isEditingExternal;
  const [draftLabel, setDraftLabel] = useState(block.label);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const movedRef = useRef(false);

  useEffect(() => {
    setDraftLabel(block.label);
  }, [block.label]);

  useEffect(() => {
    if (isEditing) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [isEditing]);

  // Compute earliest off-field residual start if this block is quickswapped out of
  const earliestOffField =
    offFieldRanges.length > 0
      ? offFieldRanges.reduce((min, r) => (r.startOffsetPx < min.startOffsetPx ? r : min))
      : null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isEditing) return;
    if ((e.target as HTMLElement).closest('[data-no-block-drag="true"]')) return;

    // If user is in explicit click-to-link mode, handle linking on click instead of dragging
    if (linkModeActive) {
      e.stopPropagation();
      onLinkClick();
      return;
    }

    e.stopPropagation();
    const targetEl = e.currentTarget;
    targetEl.setPointerCapture(e.pointerId);

    const startClientX = e.clientX;
    movedRef.current = false;
    let checkpointed = false;

    const multiActive = isSelected && selectedBlockIds.length > 1;
    const selectedSet = new Set(multiActive ? selectedBlockIds : [block.id]);

    // Snapshot initial positions of all dragged blocks
    const initialStarts = new Map<string, number>();
    for (const b of allTimelineBlocks) {
      if (selectedSet.has(b.id)) initialStarts.set(b.id, b.startTime);
    }

    // Track single-block neighbor swap state cleanly during drag
    let currentBlocks = allTimelineBlocks.map((b) => ({ ...b }));

    const onPointerMove = (moveEv: PointerEvent) => {
      const rawDx = moveEv.clientX - startClientX;
      if (!movedRef.current && Math.abs(rawDx) < 4) return;

      if (!movedRef.current) {
        movedRef.current = true;
        setIsDragging(true);
        if (!checkpointed) {
          checkpointed = true;
          onStartHistoryCheckpoint();
        }
      }

      const snap = (val: number) =>
        moveEv.altKey ? Math.round(val) : Math.round(val / SNAP_STEP_PX) * SNAP_STEP_PX;

      if (multiActive) {
        // Multi-block rigid translation clamped against unselected neighbors
        let clampedDx = snap(rawDx);
        for (const id of selectedSet) {
          const orig = allTimelineBlocks.find((b) => b.id === id);
          if (!orig) continue;
          const baseStart = initialStarts.get(id) ?? orig.startTime;
          if (baseStart + clampedDx < 0) {
            clampedDx = -baseStart;
          }
          const unselectedLane = allTimelineBlocks.filter(
            (b) => b.laneId === orig.laneId && !selectedSet.has(b.id)
          );
          for (const other of unselectedLane) {
            const otherEnd = other.startTime + other.duration;
            if (otherEnd <= baseStart && baseStart + clampedDx < otherEnd) {
              clampedDx = Math.max(clampedDx, otherEnd - baseStart);
            }
            if (
              other.startTime >= baseStart + orig.duration &&
              baseStart + orig.duration + clampedDx > other.startTime
            ) {
              clampedDx = Math.min(clampedDx, other.startTime - (baseStart + orig.duration));
            }
          }
        }
        const updates: Record<string, Partial<SkillBlock>> = {};
        for (const id of selectedSet) {
          const baseStart = initialStarts.get(id) ?? 0;
          updates[id] = { startTime: Math.max(0, baseStart + clampedDx) };
        }
        onBatchMove(updates);
        return;
      }

      // Single-block drag with neighbor clamp + push-past-50px swap (preserved & refined from v1)
      const selfInit = initialStarts.get(block.id) ?? block.startTime;
      const desired = Math.max(0, snap(selfInit + rawDx));
      const selfCurr = currentBlocks.find((b) => b.id === block.id);
      if (!selfCurr) return;

      const laneNeighbors = currentBlocks
        .filter((b) => b.laneId === block.laneId && b.id !== block.id)
        .sort((a, b) => a.startTime - b.startTime);

      const leftNeighbor = [...laneNeighbors]
        .reverse()
        .find((b) => b.startTime + b.duration <= selfCurr.startTime + 2);
      const rightNeighbor = laneNeighbors.find(
        (b) => b.startTime >= selfCurr.startTime + selfCurr.duration - 2
      );

      let nextStart = desired;
      const updates: Record<string, Partial<SkillBlock>> = {};

      if (leftNeighbor) {
        const minAllowed = leftNeighbor.startTime + leftNeighbor.duration;
        if (desired < minAllowed) {
          if (minAllowed - desired > 50) {
            // Swap left!
            const swappedSelfStart = leftNeighbor.startTime;
            const swappedNeighborStart = swappedSelfStart + selfCurr.duration + 8;
            selfCurr.startTime = swappedSelfStart;
            leftNeighbor.startTime = swappedNeighborStart;
            updates[block.id] = { startTime: swappedSelfStart };
            updates[leftNeighbor.id] = { startTime: swappedNeighborStart };
            onBatchMove(updates);
            return;
          }
          nextStart = minAllowed;
        }
      }

      if (rightNeighbor) {
        const maxAllowed = rightNeighbor.startTime - selfCurr.duration;
        if (desired > maxAllowed) {
          if (desired - maxAllowed > 50) {
            // Swap right!
            const swappedNeighborStart = selfCurr.startTime;
            const swappedSelfStart = swappedNeighborStart + rightNeighbor.duration + 8;
            rightNeighbor.startTime = swappedNeighborStart;
            selfCurr.startTime = swappedSelfStart;
            updates[rightNeighbor.id] = { startTime: swappedNeighborStart };
            updates[block.id] = { startTime: swappedSelfStart };
            onBatchMove(updates);
            return;
          }
          nextStart = maxAllowed;
        }
      }

      selfCurr.startTime = Math.max(0, nextStart);
      updates[block.id] = { startTime: selfCurr.startTime };
      onBatchMove(updates);
    };

    const onPointerUp = (upEv: PointerEvent) => {
      targetEl.releasePointerCapture(upEv.pointerId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      setIsDragging(false);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleResizePointerDown = (
    edge: 'left' | 'right',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;

    const handleEl = e.currentTarget;
    handleEl.setPointerCapture(e.pointerId);
    onStartHistoryCheckpoint();
    setIsResizing(true);

    const startClientX = e.clientX;
    const origStart = block.startTime;
    const origDuration = block.duration;
    const origEnd = origStart + origDuration;

    const laneNeighbors = allTimelineBlocks.filter(
      (b) => b.laneId === block.laneId && b.id !== block.id
    );
    const leftBound = laneNeighbors
      .filter((b) => b.startTime + b.duration <= origStart + 2)
      .reduce((m, b) => Math.max(m, b.startTime + b.duration), 0);
    const rightBound = laneNeighbors
      .filter((b) => b.startTime >= origEnd - 2)
      .reduce((m, b) => Math.min(m, b.startTime), Infinity);

    const onMove = (moveEv: PointerEvent) => {
      const dx = moveEv.clientX - startClientX;
      const snap = (v: number) =>
        moveEv.altKey ? Math.round(v) : Math.round(v / SNAP_STEP_PX) * SNAP_STEP_PX;

      if (edge === 'right') {
        const rawDur = snap(origDuration + dx);
        const maxDur = rightBound === Infinity ? rawDur : rightBound - origStart;
        const nextDur = Math.max(MIN_BLOCK_DURATION, Math.min(maxDur, rawDur));
        onResize(origStart, nextDur);
      } else {
        const rawStart = snap(origStart + dx);
        const maxStart = origEnd - MIN_BLOCK_DURATION;
        const nextStart = Math.max(leftBound, Math.min(maxStart, rawStart));
        const nextDur = origEnd - nextStart;
        onResize(nextStart, nextDur);
      }
    };

    const onUp = (upEv: PointerEvent) => {
      handleEl.releasePointerCapture(upEv.pointerId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setIsResizing(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const commitRename = () => {
    const trimmed = draftLabel.trim();
    if (trimmed && trimmed !== block.label) {
      onRename(trimmed);
    } else {
      setDraftLabel(block.label);
    }
    onStopEdit();
  };

  return (
    <div
      data-skill-block-id={block.id}
      data-lane-id={block.laneId}
      className={[
        'skill-block',
        isSelected ? 'is-selected' : '',
        isDragging ? 'is-dragging' : '',
        isResizing ? 'is-resizing' : '',
        isLinkSource ? 'is-link-source' : '',
        isLinkTargetCandidate ? 'is-link-candidate' : '',
        isPortDragTarget ? 'is-port-drop-target' : '',
        hasIncomingIntro ? 'has-intro-in' : '',
        hasIncomingQuickswap ? 'has-quickswap-in' : '',
        earliestOffField ? 'has-offfield-tail' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        {
          left: `${block.startTime}px`,
          top: `${BLOCK_TOP_OFFSET}px`,
          width: `${block.duration}px`,
          height: `${BLOCK_HEIGHT}px`,
          '--block-color': block.color,
        } as React.CSSProperties
      }
      onPointerDown={handlePointerDown}
      onClick={(e) => {
        e.stopPropagation();
        if (movedRef.current) return;
        if (linkModeActive) return;
        onSelect(e);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (linkModeActive) return;
        onStartEdit();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpenContextMenu(e);
      }}
      title={earliestOffField ? `${block.label}（${strings.offFieldTag}）` : block.label}
    >
      {/* Off-field residual hatching when quickswapped mid-animation */}
      {earliestOffField && (
        <div
          className="offfield-residual-overlay"
          style={{
            left: `${earliestOffField.startOffsetPx}px`,
            width: `${Math.max(0, block.duration - earliestOffField.startOffsetPx)}px`,
          }}
        >
          <span className="offfield-cut-line" />
          {block.duration - earliestOffField.startOffsetPx >= 34 && (
            <span className="offfield-label">{strings.offFieldTag}</span>
          )}
        </div>
      )}

      {/* Left keycap stripe */}
      {icon && <div className="skill-block-stripe">{icon}</div>}

      {/* Content */}
      <div className="skill-block-body">
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            className="skill-block-input"
            data-no-block-drag="true"
            value={draftLabel}
            onChange={(e) => setDraftLabel(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') {
                setDraftLabel(block.label);
                onStopEdit();
              }
            }}
          />
        ) : (
          <span className="skill-block-label">{block.label}</span>
        )}
      </div>

      {/* Left & Right Resize Handles */}
      {!linkModeActive && !isEditing && (
        <>
          <div
            className="block-resize-handle left"
            data-no-block-drag="true"
            data-export-ignore="true"
            onPointerDown={(e) => handleResizePointerDown('left', e)}
          />
          <div
            className="block-resize-handle right"
            data-no-block-drag="true"
            data-export-ignore="true"
            onPointerDown={(e) => handleResizePointerDown('right', e)}
          />
        </>
      )}

      {/* Direct Drag-to-Link Port */}
      {!isEditing && (
        <button
          type="button"
          className="block-link-port"
          data-no-block-drag="true"
          data-export-ignore="true"
          title={
            language === 'zh'
              ? '点击或按住拖线到其他角色技能块（连好后点标签可切类型）'
              : 'Click or drag to another lane skill to link (click pill to switch type)'
          }
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartPortDrag(block, e);
          }}
        >
          <Link2 size={11} />
        </button>
      )}
    </div>
  );
};
