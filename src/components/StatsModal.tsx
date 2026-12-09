import React, { useCallback, useEffect, useState } from 'react';
import { Activity, BarChart3, Download, Globe2, RefreshCw, Sparkles, Users, X } from 'lucide-react';
import { CHARACTER_MAP } from '../data/characters';
import { ELEMENT_META, t } from '../i18n';
import type { Language } from '../types';
import { fetchTelemetryStats, type TelemetryStats } from '../utils/analytics';

interface StatsModalProps {
  isOpen: boolean;
  language: Language;
  onClose: () => void;
}

const EVENT_LABELS: Record<string, { zh: string; en: string; tone: string }> = {
  active_use: { zh: '开始排轴', en: 'Active Build', tone: 'cyan' },
  export_full_png: { zh: '导出完整轴图', en: 'Export Full PNG', tone: 'gold' },
  export_single_png: { zh: '导出单轴图', en: 'Export Single PNG', tone: 'gold' },
  export_json: { zh: '导出 JSON', en: 'Export JSON', tone: 'silver' },
  import_json: { zh: '导入 JSON', en: 'Import JSON', tone: 'silver' },
  auto_arrange: { zh: '自动整理', en: 'Auto Tidy', tone: 'cyan' },
};

export const StatsModal: React.FC<StatsModalProps> = ({
  isOpen,
  language,
  onClose,
}) => {
  const strings = t(language);
  const [stats, setStats] = useState<TelemetryStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTelemetryStats();
      if (!data.available) {
        setError(strings.statsDbPending);
        setStats(null);
      } else {
        setStats(data);
      }
    } catch {
      setError(strings.statsUnavailable);
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, [strings.statsDbPending, strings.statsUnavailable]);

  useEffect(() => {
    if (!isOpen) return;
    void load();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, load, onClose]);

  if (!isOpen) return null;

  const maxDailyVisits = stats
    ? Math.max(1, ...stats.daily.map((d) => Math.max(d.visits, d.active, d.exports)))
    : 1;

  const activeRate =
    stats && stats.summary.totalVisits > 0
      ? Math.round((stats.summary.totalActive / stats.summary.totalVisits) * 100)
      : 0;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="stats-modal"
        role="dialog"
        aria-modal="true"
        aria-label={strings.statsTitle}
      >
        <div className="picker-header">
          <div className="picker-title-wrap">
            <span className="wuwa-diamond cyan" aria-hidden="true" />
            <h2>{strings.statsTitle}</h2>
            <span className="stats-subtitle-badge">{strings.statsSubtitle}</span>
          </div>

          <div className="picker-header-right">
            <button
              type="button"
              className="btn-wuwa btn-ghost btn-sm"
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw size={13} className={loading ? 'spin' : ''} />
              <span>{strings.statsRefresh}</span>
            </button>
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

        <div className="stats-body">
          {loading && !stats ? (
            <div className="stats-empty">{strings.statsLoading}</div>
          ) : error ? (
            <div className="stats-empty is-warn">{error}</div>
          ) : stats ? (
            <>
              {/* Top 4 KPI Cards */}
              <div className="stats-kpi-grid">
                <div className="stats-kpi-card">
                  <div className="kpi-head">
                    <Users size={14} />
                    <span>{strings.statsVisits}</span>
                  </div>
                  <div className="kpi-main">{stats.summary.totalVisits}</div>
                  <div className="kpi-sub">
                    {strings.statsToday}: <strong>{stats.summary.todayVisits}</strong> · UV{' '}
                    <strong>{stats.summary.totalUv}</strong> ({strings.statsToday} {stats.summary.todayUv})
                  </div>
                </div>

                <div className="stats-kpi-card tone-cyan">
                  <div className="kpi-head">
                    <Activity size={14} />
                    <span>{strings.statsActiveUse}</span>
                  </div>
                  <div className="kpi-main">{stats.summary.totalActive}</div>
                  <div className="kpi-sub">
                    {strings.statsToday}: <strong>{stats.summary.todayActive}</strong> ·{' '}
                    {strings.statsEngagement} <strong>{activeRate}%</strong>
                  </div>
                </div>

                <div className="stats-kpi-card tone-gold">
                  <div className="kpi-head">
                    <Download size={14} />
                    <span>{strings.statsExports}</span>
                  </div>
                  <div className="kpi-main">{stats.summary.totalExports}</div>
                  <div className="kpi-sub">
                    {strings.statsToday}: <strong>{stats.summary.todayExports}</strong> · PNG{' '}
                    <strong>
                      {stats.summary.exportsBreakdown.fullPng +
                        stats.summary.exportsBreakdown.singlePng}
                    </strong>{' '}
                    / JSON <strong>{stats.summary.exportsBreakdown.json}</strong>
                  </div>
                </div>

                <div className="stats-kpi-card tone-violet">
                  <div className="kpi-head">
                    <Sparkles size={14} />
                    <span>{strings.statsTools}</span>
                  </div>
                  <div className="kpi-main">
                    {stats.summary.totalAutoArrange + stats.summary.totalImports}
                  </div>
                  <div className="kpi-sub">
                    {strings.autoArrange} <strong>{stats.summary.totalAutoArrange}</strong> ·{' '}
                    {strings.importJson} <strong>{stats.summary.totalImports}</strong>
                  </div>
                </div>
              </div>

              {/* 14-Day Trend Bar Chart */}
              <div className="stats-panel">
                <div className="stats-panel-head">
                  <div className="stats-panel-title">
                    <BarChart3 size={14} />
                    <span>{strings.statsTrend14d}</span>
                  </div>
                  <div className="stats-legend-inline">
                    <span className="dot-visit">{strings.statsVisitsShort}</span>
                    <span className="dot-active">{strings.statsActiveShort}</span>
                    <span className="dot-export">{strings.statsExportShort}</span>
                  </div>
                </div>

                <div className="stats-chart">
                  {stats.daily.map((d) => {
                    const vh = Math.round((d.visits / maxDailyVisits) * 100);
                    const ah = Math.round((d.active / maxDailyVisits) * 100);
                    const eh = Math.round((d.exports / maxDailyVisits) * 100);
                    const labelDate = d.date.slice(5);
                    return (
                      <div
                        key={d.date}
                        className="chart-day-col"
                        title={`${d.date}: ${d.visits} visits / ${d.active} active / ${d.exports} exports`}
                      >
                        <div className="chart-bars">
                          <span className="bar bar-visit" style={{ height: `${Math.max(d.visits > 0 ? 6 : 2, vh)}%` }} />
                          <span className="bar bar-active" style={{ height: `${Math.max(d.active > 0 ? 6 : 2, ah)}%` }} />
                          <span className="bar bar-export" style={{ height: `${Math.max(d.exports > 0 ? 6 : 2, eh)}%` }} />
                        </div>
                        <span className="chart-day-label">{labelDate}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Grid: Regions + Top Exported Characters + Recent Actions */}
              <div className="stats-bottom-grid">
                <div className="stats-panel">
                  <div className="stats-panel-head">
                    <div className="stats-panel-title">
                      <Globe2 size={14} />
                      <span>{strings.statsRegionsAndChars}</span>
                    </div>
                  </div>

                  <div className="stats-chips-group">
                    <div className="stats-mini-label">{strings.statsCountries}</div>
                    <div className="stats-tag-list">
                      {stats.countries.length === 0 ? (
                        <span className="stats-muted">—</span>
                      ) : (
                        stats.countries.map((c) => (
                          <span key={c.key} className="stats-tag">
                            <span>{c.key}</span>
                            <strong>{c.count}</strong>
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="stats-chips-group">
                    <div className="stats-mini-label">{strings.statsTopChars}</div>
                    <div className="stats-tag-list">
                      {stats.topCharacters.length === 0 ? (
                        <span className="stats-muted">{strings.statsNoExportsYet}</span>
                      ) : (
                        stats.topCharacters.map((c) => {
                          const ch = CHARACTER_MAP[c.key];
                          if (!ch) return null;
                          return (
                            <span
                              key={c.key}
                              className="stats-char-tag"
                              style={{ '--elem-color': ELEMENT_META[ch.element].color } as React.CSSProperties}
                            >
                              <img src={ch.avatarUrl} alt="" />
                              <span>{language === 'zh' ? ch.shortNameZh : ch.shortNameEn}</span>
                              <strong>{c.count}</strong>
                            </span>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                <div className="stats-panel">
                  <div className="stats-panel-head">
                    <div className="stats-panel-title">
                      <Activity size={14} />
                      <span>{strings.statsRecentFeed}</span>
                    </div>
                  </div>

                  <div className="stats-feed-list">
                    {stats.recentEvents.length === 0 ? (
                      <div className="stats-muted">{strings.statsNoEventsYet}</div>
                    ) : (
                      stats.recentEvents.map((ev) => {
                        const meta = EVENT_LABELS[ev.event] ?? {
                          zh: ev.event,
                          en: ev.event,
                          tone: 'silver',
                        };
                        return (
                          <div key={ev.id} className="stats-feed-row">
                            <span className={`feed-badge tone-${meta.tone}`}>
                              {language === 'zh' ? meta.zh : meta.en}
                            </span>
                            <span className="feed-detail">{ev.detail || '—'}</span>
                            <span className="feed-meta">
                              {ev.country} · {ev.created_at.slice(5, 16)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
