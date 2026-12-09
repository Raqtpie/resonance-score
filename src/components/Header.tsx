import React, { useRef } from 'react';
import {
  BarChart3,
  Download,
  FileDown,
  FileUp,
  Languages,
  Redo2,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { DEFAULT_PRESET } from '../data/presets';
import { t } from '../i18n';
import type { Language, RotationSnapshot } from '../types';

interface HeaderProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  title: string;
  onTitleChange: (title: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onLoadPreset: (data: RotationSnapshot) => void;
  onExportFullPng: () => void;
  isExporting: boolean;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onOpenStats: () => void;
  onClearAll: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  language,
  onLanguageChange,
  title,
  onTitleChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onLoadPreset,
  onExportFullPng,
  isExporting,
  onExportJson,
  onImportJson,
  onOpenStats,
  onClearAll,
}) => {
  const strings = t(language);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleClearClick = () => {
    if (window.confirm(strings.confirmClear)) {
      onClearAll();
    }
  };

  return (
    <header className="wuwa-header">
      <div className="wuwa-header-inner">
        <div className="brand-cluster">
          <div className="brand-emblem" aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none">
              <path
                d="M6 12L12 6H34V28L28 34H6V12Z"
                stroke="currentColor"
                strokeOpacity="0.4"
                strokeWidth="1.4"
              />
              <path
                d="M8 21H13L16.5 13L20.5 28L24.5 10L28.5 24L31 19H34"
                stroke="url(#brand-wave)"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <defs>
                <linearGradient id="brand-wave" x1="8" y1="20" x2="34" y2="20" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#3ee6d0" />
                  <stop offset="0.55" stopColor="#e8c474" />
                  <stop offset="1" stopColor="#f5dfa6" />
                </linearGradient>
              </defs>
            </svg>
          </div>
          <div className="brand-text">
            <div className="brand-title-row">
              <h1 className="brand-title">RESONANCE SCORE</h1>
              <span className="brand-ver">v2.0</span>
            </div>
            <p className="brand-sub">{strings.brandSub}</p>
          </div>

          <div className="header-divider" aria-hidden="true" />

          <input
            type="text"
            className="rotation-title-input"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder={strings.rotationTitlePlaceholder}
            aria-label={strings.rotationTitlePlaceholder}
          />
        </div>

        <div className="header-actions">
          {/* Single Real Example Rotation (卡夏千) */}
          <button
            type="button"
            className="btn-wuwa btn-gold-subtle"
            onClick={() => onLoadPreset(DEFAULT_PRESET.data)}
            title={
              language === 'zh'
                ? DEFAULT_PRESET.descriptionZh
                : DEFAULT_PRESET.descriptionEn
            }
          >
            <Sparkles size={15} />
            <span>{strings.presets}</span>
          </button>

          {/* Undo / Redo */}
          <div className="btn-group">
            <button
              type="button"
              className="btn-wuwa btn-icon"
              onClick={onUndo}
              disabled={!canUndo}
              title={`${strings.undo} (Ctrl/Cmd+Z)`}
              aria-label={strings.undo}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="btn-wuwa btn-icon"
              onClick={onRedo}
              disabled={!canRedo}
              title={`${strings.redo} (Ctrl/Cmd+Shift+Z)`}
              aria-label={strings.redo}
            >
              <Redo2 size={15} />
            </button>
          </div>

          {/* JSON Import / Export */}
          <div className="btn-group">
            <button
              type="button"
              className="btn-wuwa btn-icon"
              onClick={onExportJson}
              title={strings.exportJson}
              aria-label={strings.exportJson}
            >
              <FileDown size={15} />
            </button>
            <button
              type="button"
              className="btn-wuwa btn-icon"
              onClick={() => fileInputRef.current?.click()}
              title={strings.importJson}
              aria-label={strings.importJson}
            >
              <FileUp size={15} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportJson(f);
                e.target.value = '';
              }}
            />
          </div>

          {/* Full Chart Export */}
          <button
            type="button"
            className="btn-wuwa btn-gold"
            onClick={onExportFullPng}
            disabled={isExporting}
          >
            <Download size={15} />
            <span>{isExporting ? strings.exporting : strings.exportAll}</span>
          </button>

          {/* Usage Stats */}
          <button
            type="button"
            className="btn-wuwa btn-ghost"
            onClick={onOpenStats}
            title={strings.statsBtnTip}
          >
            <BarChart3 size={15} />
            <span className="hide-sm">{strings.statsBtn}</span>
          </button>

          {/* Language Toggle */}
          <button
            type="button"
            className="btn-wuwa btn-ghost"
            onClick={() => onLanguageChange(language === 'zh' ? 'en' : 'zh')}
            title="Switch Language"
          >
            <Languages size={15} />
            <span>{language === 'zh' ? 'EN' : '中文'}</span>
          </button>

          {/* Clear All */}
          <button
            type="button"
            className="btn-wuwa btn-danger-ghost"
            onClick={handleClearClick}
            title={strings.clearAll}
          >
            <Trash2 size={15} />
            <span className="hide-sm">{strings.clearAll}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
