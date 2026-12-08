import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownWideNarrow, Search, X } from 'lucide-react';
import { CHARACTERS } from '../data/characters';
import { ELEMENT_META, t } from '../i18n';
import type { ElementType, LaneId, Language } from '../types';

interface CharacterPickerModalProps {
  isOpen: boolean;
  slot: LaneId;
  assignedCharacters: [string | null, string | null, string | null];
  language: Language;
  onSelect: (charId: string | null) => void;
  onClose: () => void;
}

const ELEMENTS: ElementType[] = [
  'spectro',
  'havoc',
  'glacio',
  'fusion',
  'electro',
  'aero',
];

export const CharacterPickerModal: React.FC<CharacterPickerModalProps> = ({
  isOpen,
  slot,
  assignedCharacters,
  language,
  onSelect,
  onClose,
}) => {
  const strings = t(language);
  const [query, setQuery] = useState('');
  const [elementFilter, setElementFilter] = useState<ElementType | 'all'>('all');
  const [newestFirst, setNewestFirst] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    requestAnimationFrame(() => searchRef.current?.focus());

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = CHARACTERS.filter((c) => {
      if (elementFilter !== 'all' && c.element !== elementFilter) return false;
      if (!q) return true;
      return (
        c.nameZh.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        ELEMENT_META[c.element].zh.includes(q) ||
        ELEMENT_META[c.element].en.toLowerCase().includes(q)
      );
    });
    return newestFirst
      ? [...list].sort((a, b) => b.releaseIndex - a.releaseIndex)
      : [...list].sort((a, b) => a.releaseIndex - b.releaseIndex);
  }, [query, elementFilter, newestFirst]);

  if (!isOpen) return null;

  const currentCharId = assignedCharacters[slot];

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="picker-modal"
        role="dialog"
        aria-modal="true"
        aria-label={strings.pickerTitle}
      >
        <div className="picker-header">
          <div className="picker-title-wrap">
            <span className="wuwa-diamond" aria-hidden="true" />
            <h2>
              {strings.pickerTitle} · {strings.slot(slot + 1)}
            </h2>
            <span className="picker-count">{strings.pickerCount(filtered.length)}</span>
          </div>

          <div className="picker-header-right">
            {currentCharId && (
              <button
                type="button"
                className="btn-wuwa btn-danger-ghost btn-sm"
                onClick={() => {
                  onSelect(null);
                  onClose();
                }}
              >
                {strings.clearSlot}
              </button>
            )}
            <button
              type="button"
              className="btn-wuwa btn-icon"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="picker-toolbar">
          <div className="picker-search-wrap">
            <Search size={15} className="picker-search-icon" />
            <input
              ref={searchRef}
              type="text"
              className="picker-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={strings.pickerSearch}
            />
            {query && (
              <button
                type="button"
                className="picker-search-clear"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <button
            type="button"
            className="btn-wuwa btn-ghost btn-sm"
            onClick={() => setNewestFirst((v) => !v)}
          >
            <ArrowDownWideNarrow size={14} />
            <span>{newestFirst ? strings.pickerNewest : strings.pickerClassic}</span>
          </button>
        </div>

        <div className="element-filter-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={elementFilter === 'all'}
            className={`elem-pill ${elementFilter === 'all' ? 'active' : ''}`}
            onClick={() => setElementFilter('all')}
          >
            {strings.pickerAll}
          </button>
          {ELEMENTS.map((el) => {
            const meta = ELEMENT_META[el];
            const active = elementFilter === el;
            return (
              <button
                key={el}
                type="button"
                role="tab"
                aria-selected={active}
                className={`elem-pill ${active ? 'active' : ''}`}
                style={{ '--elem-color': meta.color } as React.CSSProperties}
                onClick={() => setElementFilter(el)}
              >
                <img src={meta.icon} alt="" className="elem-pill-icon" />
                <span>{language === 'zh' ? meta.zh : meta.en}</span>
              </button>
            );
          })}
        </div>

        <div className="picker-grid">
          {filtered.map((char) => {
            const assignedSlot = assignedCharacters.indexOf(char.id);
            const isCurrent = assignedSlot === slot;
            const elem = ELEMENT_META[char.element];
            return (
              <button
                key={char.id}
                type="button"
                className={`char-card rarity-${char.rarity} ${isCurrent ? 'is-current' : ''} ${
                  assignedSlot !== -1 && !isCurrent ? 'is-other-slot' : ''
                }`}
                style={{ '--elem-color': elem.color } as React.CSSProperties}
                onClick={() => {
                  onSelect(char.id);
                  onClose();
                }}
              >
                <div className="char-avatar-frame">
                  <img
                    src={char.avatarUrl}
                    alt={language === 'zh' ? char.nameZh : char.nameEn}
                    loading="lazy"
                    decoding="async"
                  />
                  <img
                    src={char.elementIcon}
                    alt={language === 'zh' ? elem.zh : elem.en}
                    className="char-elem-badge"
                  />
                  {assignedSlot !== -1 && (
                    <span className="char-slot-badge">P{assignedSlot + 1}</span>
                  )}
                </div>
                <span className="char-card-name">
                  {language === 'zh' ? char.nameZh : char.nameEn}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
