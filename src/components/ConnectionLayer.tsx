import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRightLeft, Eye, EyeOff, Layers, Trash2, X } from 'lucide-react';
import { SWAP_META, t } from '../i18n';
import type { Language, SwapConnection, SwapType } from '../types';
import {
  LANE_HEIGHT,
  type ComputedConnection,
  type OverlapFrame,
} from '../utils/connections';

interface OverlapFramesProps {
  frames: OverlapFrame[];
  width: number;
  selectedConnectionId: string | null;
}

/**
 * Layer 1 (behind skill blocks):
 * Renders the Solaris-3 tactical Quickswap Frame perimeter & L-brackets
 * for every non-dismissed cross-lane overlap region.
 */
export const QuickswapOverlapLayer: React.FC<OverlapFramesProps> = ({
  frames,
  width,
  selectedConnectionId,
}) => {
  const height = LANE_HEIGHT * 3;
  if (frames.length === 0) return null;

  return (
    <svg
      className="timeline-svg-underlay"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="qs-curtain-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3ee6d0" stopOpacity="0.16" />
          <stop offset="50%" stopColor="#3ee6d0" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#3ee6d0" stopOpacity="0.16" />
        </linearGradient>
        <linearGradient id="qs-triple-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3ee6d0" stopOpacity="0.2" />
          <stop offset="50%" stopColor="#e8c474" stopOpacity="0.09" />
          <stop offset="100%" stopColor="#3ee6d0" stopOpacity="0.2" />
        </linearGradient>
      </defs>

      {frames.map((frame) => {
        const isSel =
          selectedConnectionId !== null &&
          frame.connectionIds.includes(selectedConnectionId);
        const isTriple = frame.laneCount >= 3;
        const x = frame.start;
        const y = frame.topY;
        const w = Math.max(12, frame.end - frame.start);
        const h = Math.max(20, frame.bottomY - frame.topY);
        const c = Math.min(9, w * 0.35, h * 0.25);

        return (
          <g key={frame.id} className={isSel ? 'is-selected' : ''}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx={5}
              fill={isTriple ? 'url(#qs-triple-grad)' : 'url(#qs-curtain-grad)'}
              stroke={isTriple ? '#f3d99b' : '#3ee6d0'}
              strokeOpacity={isSel ? 0.95 : 0.65}
              strokeWidth={isSel ? 1.8 : 1.3}
              strokeDasharray="5 3"
            />

            <path
              d={[
                `M ${x} ${y + c} L ${x} ${y} L ${x + c} ${y}`,
                `M ${x + w - c} ${y} L ${x + w} ${y} L ${x + w} ${y + c}`,
                `M ${x} ${y + h - c} L ${x} ${y + h} L ${x + c} ${y + h}`,
                `M ${x + w - c} ${y + h} L ${x + w} ${y + h} L ${x + w} ${y + h - c}`,
              ].join(' ')}
              fill="none"
              stroke={isTriple ? '#f6dfa8' : '#7ff5e6'}
              strokeWidth={2.2}
              strokeLinecap="square"
            />

            {frame.cutPositions.map((cx, idx) => (
              <line
                key={idx}
                x1={cx}
                y1={y + 2}
                x2={cx}
                y2={y + h - 2}
                stroke="#3ee6d0"
                strokeOpacity={0.5}
                strokeWidth={1.2}
                strokeDasharray="2 3"
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
};

interface ConnectionCurvesLayerProps {
  items: ComputedConnection[];
  suppressedOverlapFrames: string[];
  width: number;
  language: Language;
  selectedConnectionId: string | null;
  portDragPreview: {
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    inferredType: SwapType;
  } | null;
  onSelectConnection: (id: string | null) => void;
  onUpdateConnection: (id: string, patch: Partial<SwapConnection>) => void;
  onSnapConnection: (id: string, mode: 'rotation' | 'quickswap') => void;
  onDeleteConnection: (id: string) => void;
  onOpenConnectionContextMenu: (item: ComputedConnection, e: React.MouseEvent) => void;
  onDismissOverlapFrame: (groupKey: string) => void;
  onRestoreOverlapFrame: (groupKey: string) => void;
}

const SWAP_TYPES: SwapType[] = ['intro', 'quickswap', 'normal'];

/**
 * Layer 2 (above skill blocks):
 * Renders interactive top-edge Quickswap frame dismiss tags (`合轴 ×`),
 * block-anchored Bezier curves, directional arrowheads, midpoint badges,
 * live port-drag preview, and viewport-aware portaled Connection Inspector Popover.
 */
export const ConnectionCurvesLayer: React.FC<ConnectionCurvesLayerProps> = ({
  items,
  suppressedOverlapFrames,
  width,
  language,
  selectedConnectionId,
  portDragPreview,
  onSelectConnection,
  onUpdateConnection,
  onSnapConnection,
  onDeleteConnection,
  onOpenConnectionContextMenu,
  onDismissOverlapFrame,
  onRestoreOverlapFrame,
}) => {
  const strings = t(language);
  const height = LANE_HEIGHT * 3;
  const wrapRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverPos, setPopoverPos] = useState<{ left: number; top: number } | null>(null);

  const selectedItem = items.find((i) => i.connection.id === selectedConnectionId) ?? null;

  useLayoutEffect(() => {
    if (!selectedItem || !wrapRef.current) {
      setPopoverPos(null);
      return;
    }

    const updatePos = () => {
      if (!wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const popW = 272;
      const popH = selectedItem.overlapGroupKey ? 238 : 204;
      const anchorX = rect.left + selectedItem.labelPoint.x;
      const anchorY = rect.top + selectedItem.labelPoint.y;

      const left = Math.max(12, Math.min(window.innerWidth - popW - 12, anchorX - popW / 2));
      const fitsBelow = anchorY + 18 + popH <= window.innerHeight - 12;
      const top = fitsBelow
        ? Math.max(12, anchorY + 18)
        : Math.max(12, anchorY - popH - 16);
      setPopoverPos({ left, top });
    };

    updatePos();
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [selectedItem]);

  useEffect(() => {
    if (!selectedItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSelectConnection(null);
    };
    const onOutsideClick = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node) &&
        !(e.target as HTMLElement)?.closest('.conn-group')
      ) {
        onSelectConnection(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onOutsideClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onOutsideClick);
    };
  }, [selectedItem, onSelectConnection]);

  const previewPath = portDragPreview
    ? (() => {
        const { startX, startY, currX, currY } = portDragPreview;
        const dx = currX - startX;
        const dy = currY - startY;
        const c1x = startX + (Math.abs(dx) > 40 ? dx * 0.45 : 32);
        const c1y = startY + dy * 0.15;
        const c2x = currX - (Math.abs(dx) > 40 ? dx * 0.45 : 32);
        const c2y = currY - dy * 0.15;
        return `M ${startX} ${startY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${currX} ${currY}`;
      })()
    : null;

  const isSelectedFrameDismissed =
    selectedItem?.overlapGroupKey != null &&
    suppressedOverlapFrames.includes(selectedItem.overlapGroupKey);

  return (
    <div
      ref={wrapRef}
      className="connection-overlay-wrap"
      style={{ width: `${width}px`, height: `${height}px` }}
    >
      <svg
        className="timeline-svg-overlay"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
      >
        <defs>
          <filter id="glow-gold" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="glow-cyan" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {items.map((item) => {
          const { connection, isAuto, path, startPoint, endPoint, endAngleDeg, labelPoint } = item;
          const meta = SWAP_META[connection.type];
          const isSelected = selectedConnectionId === connection.id;
          const strokeColor = meta.color;
          const isQuickswap = connection.type === 'quickswap';
          const isIntro = connection.type === 'intro';
          const isNormal = connection.type === 'normal';

          const badgeText =
            connection.label?.trim() ||
            (language === 'zh' ? meta.shortZh : meta.shortEn);
          const estTextWidth = Array.from(badgeText).reduce(
            (sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 11.5 : 7),
            0
          );
          const pillW = Math.max(46, estTextWidth + 22);
          const pillH = 20;

          return (
            <g
              key={connection.id}
              className={`conn-group conn-${connection.type} ${isAuto ? 'is-auto' : ''} ${
                isSelected ? 'is-selected' : ''
              }`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectConnection(isSelected ? null : connection.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenConnectionContextMenu(item, e);
              }}
            >
              <path
                d={path}
                fill="none"
                stroke="transparent"
                strokeWidth={18}
                className="conn-hit-path"
              />

              {(isIntro || isQuickswap || isSelected) && (
                <path
                  d={path}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={isSelected ? 0.52 : isAuto ? 0.18 : 0.24}
                  strokeWidth={isSelected ? 7 : 5}
                  strokeLinecap="round"
                />
              )}

              <path
                d={path}
                fill="none"
                stroke={strokeColor}
                strokeWidth={isSelected ? 3 : isNormal ? 2 : 2.4}
                strokeDasharray={isNormal ? '6 4' : undefined}
                strokeLinecap="round"
                filter={isIntro ? 'url(#glow-gold)' : isQuickswap ? 'url(#glow-cyan)' : undefined}
                className="conn-main-path"
              />

              {isIntro && (
                <rect
                  x={startPoint.x - 4}
                  y={startPoint.y - 4}
                  width={8}
                  height={8}
                  fill={strokeColor}
                  stroke="#090c12"
                  strokeWidth={1.2}
                  transform={`rotate(45 ${startPoint.x} ${startPoint.y})`}
                />
              )}
              {isQuickswap && (
                <circle
                  cx={startPoint.x}
                  cy={startPoint.y}
                  r={4.2}
                  fill="#090c12"
                  stroke={strokeColor}
                  strokeWidth={2}
                />
              )}
              {isNormal && (
                <circle cx={startPoint.x} cy={startPoint.y} r={3} fill={strokeColor} />
              )}

              <g transform={`translate(${endPoint.x}, ${endPoint.y}) rotate(${endAngleDeg})`}>
                <path
                  d="M -9 -4.8 L 1.5 0 L -9 4.8 L -6.5 0 Z"
                  fill={strokeColor}
                  stroke="#090c12"
                  strokeWidth={0.7}
                />
              </g>

              <g className="conn-badge" transform={`translate(${labelPoint.x}, ${labelPoint.y})`}>
                <rect
                  x={-pillW / 2}
                  y={-pillH / 2}
                  width={pillW}
                  height={pillH}
                  rx={4}
                  fill="#0d131f"
                  fillOpacity={0.95}
                  stroke={strokeColor}
                  strokeOpacity={isSelected ? 1 : 0.78}
                  strokeWidth={isSelected ? 1.6 : 1.1}
                  strokeDasharray={isAuto ? '3 2' : undefined}
                />
                <text
                  x={0}
                  y={0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={strokeColor}
                  fontSize="10.5"
                  fontWeight="600"
                  letterSpacing="0.02em"
                >
                  {isIntro ? '◆ ' : isQuickswap ? '⇄ ' : ''}
                  {badgeText}
                </text>
              </g>
            </g>
          );
        })}

        {portDragPreview && previewPath && (
          <g className="conn-preview" pointerEvents="none">
            <path
              d={previewPath}
              fill="none"
              stroke={SWAP_META[portDragPreview.inferredType].color}
              strokeWidth={2.5}
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
            <circle
              cx={portDragPreview.currX}
              cy={portDragPreview.currY}
              r={5}
              fill={SWAP_META[portDragPreview.inferredType].color}
            />
          </g>
        )}
      </svg>

      {selectedItem &&
        popoverPos &&
        createPortal(
          <div
            ref={popoverRef}
            className="conn-popover"
            data-export-ignore="true"
            style={{
              left: `${popoverPos.left}px`,
              top: `${popoverPos.top}px`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="conn-popover-head">
              <span>
                {selectedItem.isAuto ? strings.editAutoConnTitle : strings.editConnTitle}
              </span>
              <button
                type="button"
                className="conn-popover-close"
                onClick={() => onSelectConnection(null)}
                aria-label="Close"
              >
                <X size={13} />
              </button>
            </div>

            <div className="conn-type-tabs">
              {SWAP_TYPES.map((st) => {
                const meta = SWAP_META[st];
                const active = selectedItem.connection.type === st;
                return (
                  <button
                    key={st}
                    type="button"
                    className={`conn-type-tab type-${st} ${active ? 'active' : ''}`}
                    onClick={() =>
                      onUpdateConnection(selectedItem.connection.id, { type: st })
                    }
                  >
                    {language === 'zh' ? meta.shortZh : meta.shortEn}
                  </button>
                );
              })}
            </div>

            <div className="conn-align-row">
              <button
                type="button"
                className="conn-align-btn"
                onClick={() =>
                  onSnapConnection(selectedItem.connection.id, 'rotation')
                }
              >
                <ArrowRightLeft size={12} />
                <span>{strings.alignRotation}</span>
              </button>
              <button
                type="button"
                className="conn-align-btn cyan"
                onClick={() =>
                  onSnapConnection(selectedItem.connection.id, 'quickswap')
                }
              >
                <Layers size={12} />
                <span>{strings.alignQuickswap}</span>
              </button>
            </div>

            {/* Toggle Quickswap Overlap Frame (for lingering / 滞场 cases) */}
            {selectedItem.overlapGroupKey && (
              <button
                type="button"
                className="conn-frame-toggle-btn"
                onClick={() => {
                  const key = selectedItem.overlapGroupKey!;
                  if (isSelectedFrameDismissed) {
                    onRestoreOverlapFrame(key);
                  } else {
                    onDismissOverlapFrame(key);
                    if (selectedItem.isAuto) onSelectConnection(null);
                  }
                }}
              >
                {isSelectedFrameDismissed ? <Eye size={13} /> : <EyeOff size={13} />}
                <span>
                  {isSelectedFrameDismissed
                    ? strings.restoreFrameBtn
                    : strings.dismissFrameBtn}
                </span>
              </button>
            )}

            <input
              type="text"
              className="conn-note-input"
              value={selectedItem.connection.label ?? ''}
              onChange={(e) =>
                onUpdateConnection(selectedItem.connection.id, {
                  label: e.target.value,
                })
              }
              placeholder={strings.connNotePlaceholder}
            />

            <button
              type="button"
              className="conn-delete-btn"
              onClick={() => onDeleteConnection(selectedItem.connection.id)}
            >
              <Trash2 size={13} />
              <span>
                {selectedItem.isAuto ? strings.hideAutoConn : strings.deleteConn}
              </span>
            </button>
          </div>,
          document.body
        )}
    </div>
  );
};
