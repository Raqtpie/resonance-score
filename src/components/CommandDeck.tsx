import React from 'react';
import { HelpCircle, Plus, X } from 'lucide-react';
import { CHARACTER_MAP } from '../data/characters';
import { SKILL_TEMPLATES } from '../data/skills';
import { ELEMENT_META, getRoleDisplay, getRoleTone, t } from '../i18n';
import type { LaneId, Language, SkillType } from '../types';

interface CommandDeckProps {
  language: Language;
  characters: [string | null, string | null, string | null];
  roles: [string, string, string];
  activeLane: LaneId;
  onOpenPicker: (slot: LaneId) => void;
  onClearSlot: (slot: LaneId) => void;
  onQuickAddSkill: (type: SkillType) => void;
}

export const CommandDeck: React.FC<CommandDeckProps> = ({
  language,
  characters,
  roles,
  activeLane,
  onOpenPicker,
  onClearSlot,
  onQuickAddSkill,
}) => {
  const strings = t(language);
  const [guideOpen, setGuideOpen] = React.useState(false);

  return (
    <section className="command-deck" aria-label="Control Deck">
      {/* 1. Resonator Squad */}
      <div className="hud-panel panel-squad">
        <div className="panel-head">
          <div className="panel-title-wrap">
            <span className="wuwa-diamond" aria-hidden="true" />
            <h2 className="panel-title">{strings.teamSection}</h2>
          </div>
          <span className="panel-hint">{strings.teamHint}</span>
        </div>

        <div className="squad-slots">
          {([0, 1, 2] as LaneId[]).map((slot) => {
            const charId = characters[slot];
            const char = charId ? CHARACTER_MAP[charId] : null;
            const elem = char ? ELEMENT_META[char.element] : null;
            const isTargetLane = activeLane === slot;

            return (
              <div
                key={slot}
                className={`squad-slot ${char ? 'filled' : 'empty'} ${
                  isTargetLane ? 'is-active-lane' : ''
                }`}
                style={
                  elem
                    ? ({
                        '--elem-color': elem.color,
                        '--elem-glow': elem.glow,
                      } as React.CSSProperties)
                    : undefined
                }
              >
                <button
                  type="button"
                  className="squad-slot-btn"
                  onClick={() => onOpenPicker(slot)}
                  aria-label={
                    char
                      ? `${strings.slot(slot + 1)}: ${language === 'zh' ? char.nameZh : char.nameEn}`
                      : strings.slot(slot + 1)
                  }
                >
                  <span className={`slot-role-mini tone-${getRoleTone(roles[slot])}`}>
                    {getRoleDisplay(roles[slot], language)}
                  </span>
                  {char ? (
                    <>
                      <img
                        src={char.avatarUrl}
                        alt={language === 'zh' ? char.nameZh : char.nameEn}
                        className="slot-avatar"
                      />
                      <img src={char.elementIcon} alt="" className="slot-elem-icon" />
                      <span className="slot-name">
                        {language === 'zh' ? char.shortNameZh : char.shortNameEn}
                      </span>
                    </>
                  ) : (
                    <div className="slot-empty-inner">
                      <Plus size={18} />
                      <span>{strings.slot(slot + 1)}</span>
                    </div>
                  )}
                </button>
                {char && (
                  <button
                    type="button"
                    className="slot-clear-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClearSlot(slot);
                    }}
                    title={strings.clearSlot}
                    aria-label={`${strings.clearSlot} ${slot + 1}`}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Skill Modules (clean spacious panel — no link mode clutter) */}
      <div className="hud-panel panel-skills">
        <div className="panel-head">
          <div className="panel-title-wrap">
            <span className="wuwa-diamond cyan" aria-hidden="true" />
            <h2 className="panel-title">{strings.skillsSection}</h2>
            <span className="panel-hint">{strings.skillsHint}</span>
          </div>
          <button
            type="button"
            className={`btn-help-pill ${guideOpen ? 'active' : ''}`}
            onClick={() => setGuideOpen((v) => !v)}
            title={strings.quickGuideTitle}
          >
            <HelpCircle size={13} />
            <span>{strings.quickGuideTitle}</span>
          </button>
        </div>

        <div className="skill-repo-grid">
          {SKILL_TEMPLATES.map((sk) => {
            const icon = language === 'zh' ? sk.iconZh : sk.iconEn;
            const label = language === 'zh' ? sk.labelZh : sk.labelEn;
            return (
              <button
                key={sk.type}
                type="button"
                className="skill-module-card"
                draggable
                style={
                  {
                    '--skill-color': sk.color,
                    '--skill-bg': sk.accentBg,
                  } as React.CSSProperties
                }
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-resonance-skill', sk.type);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onQuickAddSkill(sk.type)}
              >
                {icon && <span className="skill-module-badge">{icon}</span>}
                <span className="skill-module-name">{label}</span>
              </button>
            );
          })}
        </div>

        {guideOpen && (
          <div className="guide-drawer">
            <ul>
              {strings.guideItems.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
};
