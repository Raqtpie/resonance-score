import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, EyeOff, Pencil, Plus, Trash2, WandSparkles, X } from 'lucide-react';
import { CHARACTER_MAP } from '../data/characters';
import { ELEMENT_META, getRoleDisplay, getRoleTone, t } from '../i18n';
import type {
  LaneId,
  Language,
  SkillBlock,
  SkillType,
  SwapConnection,
  SwapType,
  TimelineData,
  TimelineId,
} from '../types';
import {
  LANE_HEIGHT,
  MIN_OVERLAP_PX,
  computeFieldSegments,
  computeTimelineAnalysis,
  laneCenterY,
  type ComputedConnection,
} from '../utils/connections';
import {
  ConnectionCurvesLayer,
  QuickswapOverlapLayer,
} from './ConnectionLayer';
import { ContextMenu, type ContextMenuState } from './ContextMenu';
import { RolePickerPopover } from './RolePickerPopover';
import { SkillBlockItem } from './SkillBlockItem';

interface TimelineSectionProps {
  timelineId: TimelineId;
  data: TimelineData;
  characters: [string | null, string | null, string | null];
  roles: [string, string, string];
  language: Language;
  isSelectedTimeline: boolean;
  activeLane: LaneId;
  selectedBlockIds: string[];
  selectedConnectionId: string | null;
  linkSourceBlockId: string | null;
  onActivateLane: (lane: LaneId) => void;
  onOpenPicker: (slot: LaneId) => void;
  onChangeRole: (slot: LaneId, role: string) => void;
  onAutoArrange: () => void;
  onDropSkill: (lane: LaneId, type: SkillType, startTime: number) => void;
  onSelectBlock: (
    blockId: string,
    opts: { multi?: boolean; range?: boolean }
  ) => void;
  onClearSelection: () => void;
  onLinkBlockClick: (blockId: string) => void;
  onToggleLinkSource: (blockId: string) => void;
  onDirectConnect: (
    sourceBlockId: string,
    targetBlockId: string,
    type: SwapType
  ) => void;
  onCancelLinkMode: () => void;
  onStartHistoryCheckpoint: () => void;
  onBatchMove: (updates: Record<string, Partial<SkillBlock>>) => void;
  onResizeBlock: (blockId: string, newStart: number, newDuration: number) => void;
  onRenameBlock: (blockId: string, label: string) => void;
  onDeleteBlocks: (blockIds: string[]) => void;
  onSelectConnection: (id: string | null) => void;
  onUpdateConnection: (id: string, patch: Partial<SwapConnection>) => void;
  onSnapConnection: (id: string, mode: 'rotation' | 'quickswap') => void;
  onDeleteConnection: (id: string) => void;
  onDismissOverlapFrame: (groupKey: string) => void;
  onRestoreOverlapFrame: (groupKey: string) => void;
  onExportSinglePng: (el: HTMLElement, filename: string) => void;
}

export const TimelineSection: React.FC<TimelineSectionProps> = ({
  timelineId,
  data,
  characters,
  roles,
  language,
  isSelectedTimeline,
  activeLane,
  selectedBlockIds,
  selectedConnectionId,
  linkSourceBlockId,
  onActivateLane,
  onOpenPicker,
  onChangeRole,
  onAutoArrange,
  onDropSkill,
  onSelectBlock,
  onClearSelection,
  onLinkBlockClick,
  onToggleLinkSource,
  onDirectConnect,
  onCancelLinkMode,
  onStartHistoryCheckpoint,
  onBatchMove,
  onResizeBlock,
  onRenameBlock,
  onDeleteBlocks,
  onSelectConnection,
  onUpdateConnection,
  onSnapConnection,
  onDeleteConnection,
  onDismissOverlapFrame,
  onRestoreOverlapFrame,
  onExportSinglePng,
}) => {
  const strings = t(language);
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [dragOverLane, setDragOverLane] = useState<LaneId | null>(null);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [rolePicker, setRolePicker] = useState<{
    slot: LaneId;
    rect: DOMRect;
  } | null>(null);
  const [portDrag, setPortDrag] = useState<{
    sourceBlock: SkillBlock;
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    hoveredTargetId: string | null;
    inferredType: SwapType;
  } | null>(null);

  const suppressedFrames = data.suppressedOverlapFrames ?? [];

  const {
    items: computedConns,
    overlapFrames,
    offFieldByBlock,
    incomingIntroBlocks,
    quickswapTargetBlocks,
  } = useMemo(
    () =>
      computeTimelineAnalysis(
        data.blocks,
        data.connections,
        data.suppressedAutoPairs,
        suppressedFrames
      ),
    [data.blocks, data.connections, data.suppressedAutoPairs, suppressedFrames]
  );

  const fieldSegments = useMemo(
    () => computeFieldSegments(data.blocks, suppressedFrames),
    [data.blocks, suppressedFrames]
  );

  const stats = useMemo(() => {
    const maxEnd = data.blocks.reduce(
      (m, b) => Math.max(m, b.startTime + b.duration),
      0
    );
    const introCount = computedConns.filter((c) => c.connection.type === 'intro').length;
    const qsCount = overlapFrames.length;
    const normalCount = computedConns.filter((c) => c.connection.type === 'normal').length;
    return {
      maxEnd,
      skillCount: data.blocks.length,
      introCount,
      qsCount,
      normalCount,
    };
  }, [data.blocks, computedConns, overlapFrames.length]);

  const gridWidth = Math.max(960, stats.maxEnd + 260);

  const linkSourceBlock = linkSourceBlockId
    ? data.blocks.find((b) => b.id === linkSourceBlockId) ?? null
    : null;

  /**
   * Click-OR-Drag on any skill block's right-edge link port:
   * - Drag > 5px: live rubber-band wire to any other lane's block.
   * - Simple click (<= 5px): toggles click-to-link source mode cleanly!
   */
  const handleStartPortDrag = (sourceBlock: SkillBlock, e: React.PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const downX = e.clientX;
    const downY = e.clientY;
    const startX = sourceBlock.startTime + sourceBlock.duration;
    const startY = laneCenterY(sourceBlock.laneId);
    let dragging = false;

    const onMove = (moveEv: PointerEvent) => {
      if (!dragging && Math.hypot(moveEv.clientX - downX, moveEv.clientY - downY) < 6) {
        return;
      }
      dragging = true;
      const r = canvas.getBoundingClientRect();
      const currX = moveEv.clientX - r.left;
      const currY = moveEv.clientY - r.top;

      const underEl = document
        .elementFromPoint(moveEv.clientX, moveEv.clientY)
        ?.closest<HTMLElement>('[data-skill-block-id]');
      const candidateId = underEl?.dataset.skillBlockId ?? null;
      const candidateBlock = candidateId
        ? data.blocks.find((b) => b.id === candidateId) ?? null
        : null;

      let hoveredTargetId: string | null = null;
      let inferredType: SwapType = 'intro';

      if (candidateBlock && candidateBlock.laneId !== sourceBlock.laneId) {
        hoveredTargetId = candidateBlock.id;
        const sourceEnd = sourceBlock.startTime + sourceBlock.duration;
        const overlapStart = Math.max(sourceBlock.startTime, candidateBlock.startTime);
        const overlapEnd = Math.min(
          sourceEnd,
          candidateBlock.startTime + candidateBlock.duration
        );
        inferredType = overlapEnd - overlapStart >= MIN_OVERLAP_PX ? 'quickswap' : 'intro';
      }

      setPortDrag({
        sourceBlock,
        startX,
        startY,
        currX,
        currY,
        hoveredTargetId,
        inferredType,
      });
    };

    const onUp = (upEv: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);

      if (!dragging) {
        onToggleLinkSource(sourceBlock.id);
        return;
      }

      const underEl = document
        .elementFromPoint(upEv.clientX, upEv.clientY)
        ?.closest<HTMLElement>('[data-skill-block-id]');
      const candidateId = underEl?.dataset.skillBlockId ?? null;
      const candidateBlock = candidateId
        ? data.blocks.find((b) => b.id === candidateId) ?? null
        : null;

      if (candidateBlock && candidateBlock.laneId !== sourceBlock.laneId) {
        const sourceEnd = sourceBlock.startTime + sourceBlock.duration;
        const overlapStart = Math.max(sourceBlock.startTime, candidateBlock.startTime);
        const overlapEnd = Math.min(
          sourceEnd,
          candidateBlock.startTime + candidateBlock.duration
        );
        const finalType: SwapType =
          overlapEnd - overlapStart >= MIN_OVERLAP_PX ? 'quickswap' : 'intro';
        onDirectConnect(sourceBlock.id, candidateBlock.id, finalType);
      }

      setPortDrag(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const openBlockContextMenu = (block: SkillBlock, e: React.MouseEvent) => {
    const isInMulti =
      selectedBlockIds.length > 1 && selectedBlockIds.includes(block.id);
    const deleteIds = isInMulti ? selectedBlockIds : [block.id];
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          id: 'edit',
          label: strings.ctxEdit,
          icon: <Pencil size={13} />,
          onSelect: () => setEditingBlockId(block.id),
        },
        {
          id: 'delete',
          label: isInMulti
            ? strings.ctxDeleteMulti(deleteIds.length)
            : strings.ctxDelete,
          icon: <Trash2 size={13} />,
          danger: true,
          onSelect: () => onDeleteBlocks(deleteIds),
        },
      ],
    });
  };

  const openConnectionContextMenu = (
    item: ComputedConnection,
    e: React.MouseEvent
  ) => {
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          id: 'edit',
          label: strings.ctxEdit,
          icon: <Pencil size={13} />,
          onSelect: () => onSelectConnection(item.connection.id),
        },
        {
          id: 'delete',
          label: item.isAuto ? strings.ctxHideArrow : strings.ctxDelete,
          icon: <Trash2 size={13} />,
          danger: true,
          onSelect: () => onDeleteConnection(item.connection.id),
        },
      ],
    });
  };

  const openRibbonFrameContextMenu = (groupKey: string, e: React.MouseEvent) => {
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          id: 'dismiss-frame',
          label: strings.ctxDismissFrame,
          icon: <EyeOff size={13} />,
          danger: true,
          onSelect: () => onDismissOverlapFrame(groupKey),
        },
      ],
    });
  };

  const isStartup = timelineId === 'startup';
  const title = isStartup ? strings.startupTitle : strings.loopTitle;
  const subtitle = isStartup ? strings.startupSub : strings.loopSub;
  const exportName = isStartup
    ? language === 'zh'
      ? '鸣潮排轴-启动轴'
      : 'resonance-startup-rotation'
    : language === 'zh'
      ? '鸣潮排轴-循环轴'
      : 'resonance-loop-rotation';

  return (
    <section
      ref={sectionRef}
      className={`timeline-section ${isStartup ? 'is-startup' : 'is-loop'} ${
        isSelectedTimeline ? 'is-focused' : ''
      }`}
    >
      {/* Section Header */}
      <div className="timeline-header">
        <div className="timeline-header-left">
          <div className={`timeline-accent-bar ${isStartup ? 'startup' : 'loop'}`} />
          <div className="timeline-title-row">
            <h3 className="timeline-title">{title}</h3>
            <span className="timeline-subtitle">{subtitle}</span>
          </div>

          <div className="timeline-metrics">
            <span className="metric-chip">
              <span className="metric-label">{strings.skillCount}</span>
              <strong className="metric-val">{stats.skillCount}</strong>
            </span>
            <span className="metric-chip gold">
              <span className="metric-label">{strings.introCount}</span>
              <strong className="metric-val">{stats.introCount}</strong>
            </span>
            <span className="metric-chip cyan">
              <span className="metric-label">{strings.quickswapCount}</span>
              <strong className="metric-val">{stats.qsCount}</strong>
            </span>
            {stats.normalCount > 0 && (
              <span className="metric-chip silver">
                <span className="metric-label">{strings.normalCount}</span>
                <strong className="metric-val">{stats.normalCount}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="timeline-header-right" data-export-ignore="true">
          {linkSourceBlock && (
            <div className="link-mode-banner mode-intro">
              <span>{strings.linkPromptTarget(linkSourceBlock.label)}</span>
              <button
                type="button"
                className="link-banner-cancel"
                onClick={onCancelLinkMode}
              >
                <X size={13} />
                <span>{strings.cancelLink}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            className="btn-wuwa btn-ghost btn-sm"
            disabled={data.blocks.length === 0}
            title={strings.autoArrangeTip}
            onClick={onAutoArrange}
          >
            <WandSparkles size={14} />
            <span>{strings.autoArrange}</span>
          </button>

          <button
            type="button"
            className="btn-wuwa btn-ghost btn-sm"
            onClick={() => {
              if (sectionRef.current) onExportSinglePng(sectionRef.current, exportName);
            }}
          >
            <Download size={14} />
            <span>{strings.exportTimeline}</span>
          </button>
        </div>
      </div>

      {/* Timeline Body */}
      <div className="timeline-body">
        <div className="timeline-lanes-sidebar">
          <div className="sidebar-ribbon-cell">
            <span>{strings.onFieldTrack}</span>
          </div>

          {([0, 1, 2] as LaneId[]).map((lane) => {
            const charId = characters[lane];
            const char = charId ? CHARACTER_MAP[charId] : null;
            const elem = char ? ELEMENT_META[char.element] : null;
            const isActive = isSelectedTimeline && activeLane === lane;

            return (
              <div
                key={lane}
                className={`lane-header-card ${isActive ? 'is-active' : ''}`}
                style={
                  {
                    height: `${LANE_HEIGHT}px`,
                    '--elem-color': elem?.color ?? '#64748b',
                    '--elem-glow': elem?.glow ?? 'rgba(100,116,139,0.2)',
                  } as React.CSSProperties
                }
                onClick={() => onActivateLane(lane)}
              >
                <div className="lane-elem-strip" />
                {char ? (
                  <div className="lane-char-row">
                    <button
                      type="button"
                      className="lane-avatar-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPicker(lane);
                      }}
                      title={language === 'zh' ? '点击更换共鸣者' : 'Click to switch Resonator'}
                    >
                      <div className="lane-avatar-wrap">
                        <img
                          src={char.avatarUrl}
                          alt={language === 'zh' ? char.nameZh : char.nameEn}
                        />
                        <img src={char.elementIcon} alt="" className="lane-elem-badge" />
                      </div>
                    </button>
                    <div className="lane-char-meta">
                      <button
                        type="button"
                        className="lane-char-name-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPicker(lane);
                        }}
                        title={language === 'zh' ? '点击更换共鸣者' : 'Click to switch Resonator'}
                      >
                        {language === 'zh' ? char.shortNameZh : char.shortNameEn}
                      </button>
                      <button
                        type="button"
                        className={`lane-role-pill tone-${getRoleTone(roles[lane])}`}
                        title={strings.clickToChangeRole}
                        onClick={(e) => {
                          e.stopPropagation();
                          setRolePicker({
                            slot: lane,
                            rect: e.currentTarget.getBoundingClientRect(),
                          });
                        }}
                      >
                        <span>{getRoleDisplay(roles[lane], language)}</span>
                        <ChevronDown size={10} className="lane-role-caret" data-export-ignore="true" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="lane-empty-trigger"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPicker(lane);
                    }}
                  >
                    <Plus size={15} />
                    <span>{getRoleDisplay(roles[lane], language)}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div
          className="timeline-scroll-area"
          data-export-scroll="true"
          onClick={() => onClearSelection()}
        >
          <div className="timeline-grid-inner" style={{ width: `${gridWidth}px` }}>
            {/* Active On-Field & Quickswap Ribbon */}
            <div className="timeline-ribbon-track">
              <div className="field-ownership-bar">
                {fieldSegments.map((seg, idx) => {
                  const charId = characters[seg.primaryLane];
                  const char = charId ? CHARACTER_MAP[charId] : null;
                  const elemColor = char ? ELEMENT_META[char.element].color : '#94a3b8';
                  const widthPx = seg.end - seg.start;
                  const isTriple = seg.isQuickswap && seg.activeLanes.length >= 3;

                  const involvedNames = seg.activeLanes
                    .map((l) => {
                      const c = characters[l] ? CHARACTER_MAP[characters[l]!] : null;
                      return c
                        ? language === 'zh'
                          ? c.shortNameZh
                          : c.shortNameEn
                        : `P${l + 1}`;
                    })
                    .join(' + ');

                  return (
                    <div
                      key={idx}
                      className={`field-seg ${seg.isQuickswap ? 'is-quickswap' : ''} ${
                        isTriple ? 'is-triple' : ''
                      }`}
                      style={
                        {
                          left: `${seg.start}px`,
                          width: `${widthPx}px`,
                          '--seg-color': seg.isQuickswap ? '#3ee6d0' : elemColor,
                        } as React.CSSProperties
                      }
                      title={
                        seg.isQuickswap
                          ? `${isTriple ? strings.tripleFieldBadge : strings.dualFieldBadge}（${involvedNames}）· ${strings.dismissFrameTip}`
                          : char
                            ? language === 'zh'
                              ? char.shortNameZh
                              : char.shortNameEn
                            : `P${seg.primaryLane + 1}`
                      }
                      onContextMenu={(e) => {
                        if (!seg.isQuickswap || !seg.overlapGroupKey) return;
                        e.preventDefault();
                        e.stopPropagation();
                        openRibbonFrameContextMenu(seg.overlapGroupKey, e);
                      }}
                    >
                      {widthPx >= 34 && (
                        <span className="field-seg-label">
                          {seg.isQuickswap
                            ? `⇄ ${isTriple ? strings.tripleFieldBadge : strings.dualFieldBadge}`
                            : char
                              ? language === 'zh'
                                ? char.shortNameZh
                                : char.shortNameEn
                              : `P${seg.primaryLane + 1}`}
                        </span>
                      )}
                      {seg.isQuickswap && seg.overlapGroupKey && (
                        <button
                          type="button"
                          className="field-seg-dismiss-btn"
                          data-export-ignore="true"
                          aria-label={strings.dismissFrameBtn}
                          title={strings.dismissFrameTip}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDismissOverlapFrame(seg.overlapGroupKey!);
                          }}
                        >
                          <X size={10} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div
              ref={canvasRef}
              className="timeline-lanes-canvas"
              style={{ height: `${LANE_HEIGHT * 3}px` }}
            >
              {/* Layer 1: Quickswap Overlap Frames (behind blocks) */}
              <QuickswapOverlapLayer
                frames={overlapFrames}
                width={gridWidth}
                selectedConnectionId={selectedConnectionId}
              />

              {/* 3 Character Lanes */}
              {([0, 1, 2] as LaneId[]).map((lane) => {
                const laneBlocks = data.blocks.filter((b) => b.laneId === lane);
                const charId = characters[lane];
                const char = charId ? CHARACTER_MAP[charId] : null;
                const elemColor = char ? ELEMENT_META[char.element].color : '#64748b';
                const isActive = isSelectedTimeline && activeLane === lane;

                return (
                  <div
                    key={lane}
                    className={`timeline-lane ${isActive ? 'is-active' : ''} ${
                      dragOverLane === lane ? 'is-drag-over' : ''
                    }`}
                    style={
                      {
                        height: `${LANE_HEIGHT}px`,
                        '--lane-accent': elemColor,
                      } as React.CSSProperties
                    }
                    onClick={() => onActivateLane(lane)}
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes('application/x-resonance-skill')) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        setDragOverLane(lane);
                      }
                    }}
                    onDragLeave={() => setDragOverLane((prev) => (prev === lane ? null : prev))}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverLane(null);
                      const skillType = e.dataTransfer.getData(
                        'application/x-resonance-skill'
                      ) as SkillType;
                      if (!skillType) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const dropX = Math.max(0, e.clientX - rect.left - 45);
                      onDropSkill(lane, skillType, dropX);
                    }}
                  >
                    {laneBlocks.length === 0 && (
                      <div className="lane-empty-watermark" data-export-ignore="true">
                        {strings.emptyLane}
                      </div>
                    )}

                    {laneBlocks.map((block) => (
                      <SkillBlockItem
                        key={block.id}
                        block={block}
                        allTimelineBlocks={data.blocks}
                        language={language}
                        isSelected={selectedBlockIds.includes(block.id)}
                        selectedBlockIds={selectedBlockIds}
                        isLinkSource={linkSourceBlockId === block.id}
                        isLinkTargetCandidate={
                          Boolean(linkSourceBlock) &&
                          linkSourceBlock!.laneId !== block.laneId
                        }
                        isPortDragTarget={portDrag?.hoveredTargetId === block.id}
                        hasIncomingIntro={incomingIntroBlocks.has(block.id)}
                        hasIncomingQuickswap={quickswapTargetBlocks.has(block.id)}
                        offFieldRanges={offFieldByBlock[block.id] ?? []}
                        linkModeActive={linkSourceBlock !== null}
                        isEditingExternal={editingBlockId === block.id}
                        onStartEdit={() => setEditingBlockId(block.id)}
                        onStopEdit={() =>
                          setEditingBlockId((curr) => (curr === block.id ? null : curr))
                        }
                        onSelect={(ev) =>
                          onSelectBlock(block.id, {
                            multi: ev.ctrlKey || ev.metaKey,
                            range: ev.shiftKey,
                          })
                        }
                        onLinkClick={() => onLinkBlockClick(block.id)}
                        onStartHistoryCheckpoint={onStartHistoryCheckpoint}
                        onBatchMove={onBatchMove}
                        onResize={(ns, nd) => onResizeBlock(block.id, ns, nd)}
                        onRename={(lbl) => onRenameBlock(block.id, lbl)}
                        onOpenContextMenu={(ev) => openBlockContextMenu(block, ev)}
                        onStartPortDrag={handleStartPortDrag}
                      />
                    ))}
                  </div>
                );
              })}

              {/* Layer 2: Curves, Arrowheads, Popover */}
              <ConnectionCurvesLayer
                items={computedConns}
                suppressedOverlapFrames={suppressedFrames}
                width={gridWidth}
                language={language}
                selectedConnectionId={selectedConnectionId}
                portDragPreview={
                  portDrag
                    ? {
                        startX: portDrag.startX,
                        startY: portDrag.startY,
                        currX: portDrag.currX,
                        currY: portDrag.currY,
                        inferredType: portDrag.inferredType,
                      }
                    : null
                }
                onSelectConnection={onSelectConnection}
                onUpdateConnection={onUpdateConnection}
                onSnapConnection={onSnapConnection}
                onDeleteConnection={onDeleteConnection}
                onOpenConnectionContextMenu={openConnectionContextMenu}
                onDismissOverlapFrame={onDismissOverlapFrame}
                onRestoreOverlapFrame={onRestoreOverlapFrame}
              />
            </div>
          </div>
        </div>
      </div>

      <ContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />
      <RolePickerPopover
        anchorRect={rolePicker?.rect ?? null}
        currentRole={rolePicker ? roles[rolePicker.slot] : ''}
        language={language}
        onSelect={(newRole) => {
          if (rolePicker) onChangeRole(rolePicker.slot, newRole);
        }}
        onClose={() => setRolePicker(null)}
      />
    </section>
  );
};
