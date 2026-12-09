import React, { useEffect, useRef, useState } from 'react';
import { CharacterPickerModal } from './components/CharacterPickerModal';
import { CommandDeck } from './components/CommandDeck';
import { Header } from './components/Header';
import { StatsModal } from './components/StatsModal';
import { TimelineSection } from './components/TimelineSection';
import { CHARACTER_MAP } from './data/characters';
import { ELEMENT_META, t } from './i18n';
import { useRotationStore } from './store/useRotationStore';
import type { LaneId, RotationSnapshot, SwapType, TimelineId } from './types';
import {
  trackEvent,
  trackSessionActiveUse,
  trackSessionVisit,
} from './utils/analytics';
import { MIN_OVERLAP_PX } from './utils/connections';
import { exportElementAsPng } from './utils/exportPng';

export function App() {
  const store = useRotationStore();
  const strings = t(store.language);

  const [pickerSlot, setPickerSlot] = useState<LaneId | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const fullBoardRef = useRef<HTMLDivElement>(null);

  const getSquadSummary = () => {
    const names = store.snapshot.characters
      .map((id) => {
        if (!id) return null;
        const c = CHARACTER_MAP[id];
        return c ? (store.language === 'zh' ? c.shortNameZh : c.shortNameEn) : null;
      })
      .filter((n): n is string => Boolean(n));
    return names.join(' · ') || store.snapshot.title || 'Empty Squad';
  };

  const markActiveUse = (actionHint?: string) => {
    const squad = getSquadSummary();
    const detail = actionHint ? `${actionHint} (${squad})` : squad;
    trackSessionActiveUse(store.language, detail, store.snapshot.characters);
  };

  // Record 1 deduplicated visit per browser session
  useEffect(() => {
    trackSessionVisit(store.language);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Global keyboard shortcuts (Esc, Delete, Ctrl/Cmd+Z undo/redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isTyping) {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }

      if (isTyping) return;

      if (e.key === 'Escape') {
        store.setLinkDraft(null);
        store.clearSelection();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (store.selectedConnection) {
          e.preventDefault();
          store.removeConnection(
            store.selectedConnection.timeline,
            store.selectedConnection.connectionId
          );
        } else if (store.selectedBlockIds.length > 0) {
          e.preventDefault();
          store.removeBlocks(store.selectedTimeline, store.selectedBlockIds);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);

  const handleToggleLinkSource = (timeline: TimelineId, blockId: string) => {
    store.setSelectedConnection(null);
    if (
      store.linkDraft &&
      store.linkDraft.timeline === timeline &&
      store.linkDraft.sourceBlockId === blockId
    ) {
      store.setLinkDraft(null);
      return;
    }
    store.setLinkDraft({ timeline, sourceBlockId: blockId });
  };

  const handleLinkBlockClick = (timeline: TimelineId, blockId: string) => {
    const draft = store.linkDraft;
    if (!draft || draft.timeline !== timeline) return;

    if (draft.sourceBlockId === blockId) {
      store.setLinkDraft(null);
      return;
    }

    const blocks = store.snapshot[timeline].blocks;
    const src = blocks.find((b) => b.id === draft.sourceBlockId);
    const dst = blocks.find((b) => b.id === blockId);
    if (!src || !dst) {
      store.setLinkDraft(null);
      return;
    }

    if (src.laneId === dst.laneId) {
      store.setLinkDraft({ timeline, sourceBlockId: blockId });
      return;
    }

    // Infer Quickswap if overlapping in time, otherwise Concerto Intro (user can switch type on click)
    const overlapStart = Math.max(src.startTime, dst.startTime);
    const overlapEnd = Math.min(src.startTime + src.duration, dst.startTime + dst.duration);
    const inferredType: SwapType =
      overlapEnd - overlapStart >= MIN_OVERLAP_PX ? 'quickswap' : 'intro';

    store.addConnection(timeline, src.id, dst.id, inferredType);
    markActiveUse('Link');
    store.setLinkDraft(null);
  };

  const handleExportSinglePng = async (el: HTMLElement, filename: string) => {
    setIsExporting(true);
    store.clearSelection();
    try {
      await exportElementAsPng(el, filename);
      trackEvent('export_single_png', {
        lang: store.language,
        detail: `${filename} · ${getSquadSummary()}`,
        characters: store.snapshot.characters,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportFullPng = async () => {
    if (!fullBoardRef.current) return;
    setIsExporting(true);
    store.clearSelection();
    try {
      const safeTitle = (store.snapshot.title || 'resonance-score')
        .replace(/[\\/:*?"<>|]/g, '-')
        .trim();
      await exportElementAsPng(fullBoardRef.current, safeTitle || 'resonance-score');
      trackEvent('export_full_png', {
        lang: store.language,
        detail: getSquadSummary(),
        characters: store.snapshot.characters,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(store.snapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(store.snapshot.title || 'resonance-score').trim()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    trackEvent('export_json', {
      lang: store.language,
      detail: getSquadSummary(),
      characters: store.snapshot.characters,
    });
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as RotationSnapshot;
        if (
          !parsed ||
          !Array.isArray(parsed.characters) ||
          parsed.characters.length !== 3 ||
          !parsed.startup ||
          !parsed.loop
        ) {
          throw new Error('Invalid schema');
        }
        store.loadPreset(parsed);
        trackEvent('import_json', {
          lang: store.language,
          detail: parsed.title || file.name,
          characters: parsed.characters,
        });
      } catch {
        window.alert(strings.importError);
      }
    };
    reader.readAsText(file);
  };

  const assignedChars = store.snapshot.characters
    .map((id) => (id ? CHARACTER_MAP[id] : null))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  return (
    <div className="wuwa-app">
      <div className="wuwa-bg-atmosphere" aria-hidden="true" />

      <Header
        language={store.language}
        onLanguageChange={store.setLanguage}
        title={store.snapshot.title}
        onTitleChange={store.setTitle}
        canUndo={store.canUndo}
        canRedo={store.canRedo}
        onUndo={store.undo}
        onRedo={store.redo}
        onLoadPreset={(data) => {
          store.loadPreset(data);
          trackEvent('load_preset', {
            lang: store.language,
            detail: data.title,
          });
        }}
        onExportFullPng={handleExportFullPng}
        isExporting={isExporting}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onOpenStats={() => setStatsOpen(true)}
        onClearAll={store.clearAll}
      />

      <main className="wuwa-main">
        <CommandDeck
          language={store.language}
          characters={store.snapshot.characters}
          roles={store.roles}
          activeLane={store.activeLane}
          onOpenPicker={(slot) => setPickerSlot(slot)}
          onClearSlot={(slot) => {
            store.setCharacter(slot, null);
            markActiveUse('Clear Slot');
          }}
          onQuickAddSkill={(skillType) => {
            store.addBlock(store.selectedTimeline, store.activeLane, skillType);
            markActiveUse(`Add ${skillType}`);
          }}
        />

        {/* Exportable Rotation Board (Startup + Loop) */}
        <div ref={fullBoardRef} className="rotation-board">
          <div className="board-banner">
            <div className="board-banner-left">
              <span className="wuwa-diamond" aria-hidden="true" />
              <span className="board-banner-title">
                {store.snapshot.title ||
                  (store.language === 'zh'
                    ? '鸣潮共鸣排轴方案'
                    : 'Wuthering Waves Rotation Plan')}
              </span>
            </div>

            <div className="board-banner-legend">
              <span className="legend-pill gold">
                <i />
                {store.language === 'zh' ? '◆ 变奏轮切' : '◆ Concerto'}
              </span>
              <span className="legend-pill cyan">
                <i />
                {store.language === 'zh'
                  ? '⇄ 合轴（重叠自动出框 · 顶部悬停或右键可隐藏）'
                  : '⇄ Quickswap (Auto frame · hover/right-click top bar to hide)'}
              </span>
              <span className="legend-pill silver">
                <i />
                {store.language === 'zh' ? '--- 普通切换' : '--- Normal'}
              </span>

              {assignedChars.length > 0 && (
                <div className="banner-squad-chips">
                  {assignedChars.map((c) => (
                    <span
                      key={c.id}
                      className="banner-char-chip"
                      style={
                        {
                          '--elem-color': ELEMENT_META[c.element].color,
                        } as React.CSSProperties
                      }
                    >
                      <img src={c.avatarUrl} alt="" />
                      <span>{store.language === 'zh' ? c.shortNameZh : c.shortNameEn}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {(['startup', 'loop'] as TimelineId[]).map((tlId) => (
            <TimelineSection
              key={tlId}
              timelineId={tlId}
              data={store.snapshot[tlId]}
              characters={store.snapshot.characters}
              roles={store.roles}
              language={store.language}
              isSelectedTimeline={store.selectedTimeline === tlId}
              activeLane={store.activeLane}
              selectedBlockIds={
                store.selectedTimeline === tlId ? store.selectedBlockIds : []
              }
              selectedConnectionId={
                store.selectedConnection?.timeline === tlId
                  ? store.selectedConnection.connectionId
                  : null
              }
              linkSourceBlockId={
                store.linkDraft?.timeline === tlId
                  ? store.linkDraft.sourceBlockId
                  : null
              }
              onActivateLane={(lane) => {
                store.setSelectedTimeline(tlId);
                store.setActiveLane(lane);
              }}
              onOpenPicker={(slot) => setPickerSlot(slot)}
              onChangeRole={(slot, role) => {
                store.setRole(slot, role);
                markActiveUse('Change Role');
              }}
              onAutoArrange={() => {
                store.autoArrange(tlId);
                markActiveUse('Auto Tidy');
                trackEvent('auto_arrange', {
                  lang: store.language,
                  detail: `${tlId} · ${getSquadSummary()}`,
                });
              }}
              onDropSkill={(lane, type, startTime) => {
                store.addBlock(tlId, lane, type, startTime);
                markActiveUse(`Drop ${type}`);
              }}
              onSelectBlock={(blockId, opts) => store.selectBlock(tlId, blockId, opts)}
              onClearSelection={store.clearSelection}
              onLinkBlockClick={(blockId) => handleLinkBlockClick(tlId, blockId)}
              onToggleLinkSource={(blockId) => handleToggleLinkSource(tlId, blockId)}
              onDirectConnect={(srcId, dstId, type) => {
                store.addConnection(tlId, srcId, dstId, type);
                markActiveUse('Connect');
              }}
              onCancelLinkMode={() => store.setLinkDraft(null)}
              onStartHistoryCheckpoint={store.pushHistoryCheckpoint}
              onBatchMove={(updates) => {
                store.updateBlocksBatch(tlId, updates, false);
                markActiveUse('Move Skill');
              }}
              onResizeBlock={(blockId, ns, nd) => {
                store.resizeBlock(tlId, blockId, ns, nd);
                markActiveUse('Resize Skill');
              }}
              onRenameBlock={(blockId, label) => {
                store.updateBlock(tlId, blockId, { label }, true);
                markActiveUse('Rename Skill');
              }}
              onDeleteBlocks={(blockIds) => {
                store.removeBlocks(tlId, blockIds);
                markActiveUse('Delete Skill');
              }}
              onSelectConnection={(connId) =>
                store.setSelectedConnection(
                  connId ? { timeline: tlId, connectionId: connId } : null
                )
              }
              onUpdateConnection={(connId, patch) => {
                store.updateConnection(tlId, connId, patch);
                markActiveUse('Edit Link');
              }}
              onSnapConnection={(connId, mode) =>
                store.snapConnectionBlocks(tlId, connId, mode)
              }
              onDeleteConnection={(connId) => store.removeConnection(tlId, connId)}
              onDismissOverlapFrame={(groupKey) =>
                store.dismissOverlapFrame(tlId, groupKey)
              }
              onRestoreOverlapFrame={(groupKey) =>
                store.restoreOverlapFrame(tlId, groupKey)
              }
              onExportSinglePng={handleExportSinglePng}
            />
          ))}
        </div>
      </main>

      <CharacterPickerModal
        isOpen={pickerSlot !== null}
        slot={pickerSlot ?? 0}
        assignedCharacters={store.snapshot.characters}
        language={store.language}
        onSelect={(charId) => {
          if (pickerSlot !== null) {
            store.setCharacter(pickerSlot, charId);
            markActiveUse('Select Resonator');
          }
        }}
        onClose={() => setPickerSlot(null)}
      />

      <StatsModal
        isOpen={statsOpen}
        language={store.language}
        onClose={() => setStatsOpen(false)}
      />
    </div>
  );
}

export default App;
