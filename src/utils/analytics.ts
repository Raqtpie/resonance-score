import type { Language } from '../types';

export type TrackEventName =
  | 'visit'
  | 'active_use'
  | 'export_full_png'
  | 'export_single_png'
  | 'export_json'
  | 'import_json'
  | 'auto_arrange'
  | 'load_preset';

export interface TelemetryStats {
  available: boolean;
  todayDate: string;
  summary: {
    totalVisits: number;
    totalUv: number;
    totalActive: number;
    totalExports: number;
    totalImports: number;
    totalAutoArrange: number;
    todayVisits: number;
    todayUv: number;
    todayActive: number;
    todayExports: number;
    exportsBreakdown: {
      fullPng: number;
      singlePng: number;
      json: number;
    };
  };
  daily: Array<{
    date: string;
    visits: number;
    uv: number;
    active: number;
    exports: number;
  }>;
  countries: Array<{ key: string; count: number }>;
  devices: Array<{ key: string; count: number }>;
  languages: Array<{ key: string; count: number }>;
  topCharacters: Array<{ key: string; count: number }>;
  recentEvents: Array<{
    id: number;
    created_at: string;
    event: string;
    country: string;
    device: string;
    lang: string;
    detail: string;
  }>;
}

const VISITOR_ID_KEY = 'rs-anon-visitor-id';
const SESSION_VISIT_SENT_KEY = 'rs-session-visit-sent';
const SESSION_ACTIVE_SENT_KEY = 'rs-session-active-sent';

function randomToken(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function getVisitorId(): string {
  try {
    let id = localStorage.getItem(VISITOR_ID_KEY);
    if (!id) {
      id = `v_${randomToken()}`;
      localStorage.setItem(VISITOR_ID_KEY, id);
    }
    return id;
  } catch {
    return 'v_anon';
  }
}

function getDeviceType(): 'mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  return window.innerWidth <= 820 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)
    ? 'mobile'
    : 'desktop';
}

export function trackEvent(
  event: TrackEventName,
  opts: {
    lang: Language;
    detail?: string;
    characters?: Array<string | null>;
  }
): void {
  try {
    const cleanChars = (opts.characters ?? []).filter((c): c is string => Boolean(c));
    const payload = JSON.stringify({
      event,
      visitorId: getVisitorId(),
      lang: opts.lang,
      device: getDeviceType(),
      detail: opts.detail ?? '',
      characters: cleanChars,
    });

    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/event', blob);
      if (sent) return;
    }

    void fetch('/api/event', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // ignore telemetry network errors silently
    });
  } catch {
    // ignore telemetry errors silently
  }
}

export function trackSessionVisit(lang: Language): void {
  try {
    if (sessionStorage.getItem(SESSION_VISIT_SENT_KEY)) return;
    sessionStorage.setItem(SESSION_VISIT_SENT_KEY, '1');
  } catch {
    // proceed even if sessionStorage blocked
  }
  trackEvent('visit', { lang });
}

export function trackSessionActiveUse(
  lang: Language,
  detail: string,
  characters?: Array<string | null>
): void {
  try {
    if (sessionStorage.getItem(SESSION_ACTIVE_SENT_KEY)) return;
    sessionStorage.setItem(SESSION_ACTIVE_SENT_KEY, '1');
  } catch {
    // proceed
  }
  trackEvent('active_use', { lang, detail, characters });
}

export async function fetchTelemetryStats(): Promise<TelemetryStats> {
  const res = await fetch('/api/stats', {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new Error('Telemetry backend unavailable');
  }
  return (await res.json()) as TelemetryStats;
}
