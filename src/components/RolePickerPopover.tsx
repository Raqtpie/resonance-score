import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { ROLE_PRESETS, getRoleDisplay, t } from '../i18n';
import type { Language } from '../types';

interface RolePickerPopoverProps {
  anchorRect: DOMRect | null;
  currentRole: string;
  language: Language;
  onSelect: (role: string) => void;
  onClose: () => void;
}

export const RolePickerPopover: React.FC<RolePickerPopoverProps> = ({
  anchorRect,
  currentRole,
  language,
  onSelect,
  onClose,
}) => {
  const strings = t(language);
  const popRef = useRef<HTMLDivElement>(null);
  const [customVal, setCustomVal] = useState(currentRole);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    setCustomVal(currentRole);
  }, [currentRole, anchorRect]);

  useLayoutEffect(() => {
    if (!anchorRect) {
      setPos(null);
      return;
    }
    const popW = 224;
    const popH = 128;
    const left = Math.max(10, Math.min(window.innerWidth - popW - 10, anchorRect.left));
    const fitsBelow = anchorRect.bottom + 8 + popH <= window.innerHeight - 10;
    const top = fitsBelow
      ? anchorRect.bottom + 8
      : Math.max(10, anchorRect.top - popH - 8);
    setPos({ left, top });
  }, [anchorRect]);

  useEffect(() => {
    if (!anchorRect) return;
    const onMouseDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [anchorRect, onClose]);

  if (!anchorRect || !pos) return null;

  const commitCustom = () => {
    const trimmed = customVal.trim();
    if (trimmed) {
      onSelect(trimmed);
      onClose();
    }
  };

  return createPortal(
    <div
      ref={popRef}
      className="role-popover"
      role="dialog"
      aria-label={strings.rolePickerTitle}
      data-export-ignore="true"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="role-popover-head">
        <span>{strings.rolePickerTitle}</span>
        <button
          type="button"
          className="conn-popover-close"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={13} />
        </button>
      </div>

      <div className="role-preset-grid">
        {ROLE_PRESETS.map((preset) => {
          const val = language === 'zh' ? preset.zh : preset.en;
          const active =
            getRoleDisplay(currentRole, language) === val ||
            currentRole === preset.zh ||
            currentRole === preset.en;
          return (
            <button
              key={preset.zh}
              type="button"
              className={`role-preset-btn tone-${preset.tone} ${active ? 'active' : ''}`}
              onClick={() => {
                onSelect(preset.zh);
                onClose();
              }}
            >
              {val}
            </button>
          );
        })}
      </div>

      <div className="role-custom-row">
        <input
          type="text"
          className="conn-note-input"
          value={customVal}
          maxLength={12}
          onChange={(e) => setCustomVal(e.target.value)}
          placeholder={strings.roleCustomPlaceholder}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitCustom();
          }}
        />
        <button
          type="button"
          className="role-custom-confirm"
          onClick={commitCustom}
          aria-label="Apply"
        >
          <Check size={13} />
        </button>
      </div>
    </div>,
    document.body
  );
};
