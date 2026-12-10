/**
 * Cloudflare Worker backend for Resonance Score telemetry & D1 stats.
 * Static assets in ./dist are served directly by Cloudflare Assets without invoking this Worker;
 * only /api/* requests (and uncached 404s) reach fetch().
 */

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = unknown>(): Promise<{ success: boolean; meta?: { changes?: number } }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<Array<{ results: T[] }>>;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface Env {
  DB?: D1Database;
  ASSETS?: { fetch(req: Request): Promise<Response> };
}

type TrackEventName =
  | 'visit'
  | 'active_use'
  | 'export_full_png'
  | 'export_single_png'
  | 'export_json'
  | 'import_json'
  | 'auto_arrange'
  | 'load_preset';

const ALLOWED_EVENTS = new Set<TrackEventName>([
  'visit',
  'active_use',
  'export_full_png',
  'export_single_png',
  'export_json',
  'import_json',
  'auto_arrange',
  'load_preset',
]);

const LOGGED_EVENTS = new Set<TrackEventName>([
  'active_use',
  'export_full_png',
  'export_single_png',
  'export_json',
  'import_json',
  'auto_arrange',
]);

const BOT_UA_RE =
  /\b(curl|wget|python-requests|go-http-client|scrapy|httpclient|java\/|masscan|zgrab|censys|nmap|sqlmap|nikto|nuclei)\b/i;

const ALLOWED_PROD_ORIGINS = new Set([
  'https://phronono.xyz',
  'https://www.phronono.xyz',
  'https://wuwa.raqtpie.workers.dev',
]);

const MAX_EVENT_BODY_BYTES = 2048;
const STATS_CACHE_TTL_SECONDS = 30;
const RETENTION_VISITORS_DAYS = 45;
const RETENTION_EVENTS_ROWS = 400;

function isAllowedOriginUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (ALLOWED_PROD_ORIGINS.has(parsed.origin)) return true;
    // Allow local Wrangler / Vite development only on loopback hosts
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '[::1]')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isSameSiteBrowserRequest(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite === 'cross-site') {
    return false;
  }

  const origin = request.headers.get('origin');
  if (origin) {
    return isAllowedOriginUrl(origin);
  }

  const referer = request.headers.get('referer');
  if (referer) {
    return isAllowedOriginUrl(referer);
  }

  return false;
}

function getBeijingDate(offsetDays = 0): string {
  const ms = Date.now() + 8 * 3600_000 + offsetDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function getBeijingTimestamp(): string {
  const ms = Date.now() + 8 * 3600_000;
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
}

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

function sanitizeId(raw: unknown, maxLen = 48): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, maxLen);
}

async function handleTrackEvent(request: Request, env: Env): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ ok: false, reason: 'db_not_bound' }, 200);
  }

  const ua = request.headers.get('user-agent') ?? '';
  if (!ua || BOT_UA_RE.test(ua)) {
    return jsonResponse({ ok: true, ignored: 'bot' }, 200);
  }

  if (!isSameSiteBrowserRequest(request)) {
    return jsonResponse({ ok: false, ignored: 'origin' }, 403);
  }

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_EVENT_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'payload_too_large' }, 413);
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_body' }, 400);
  }
  if (!rawText || rawText.length > MAX_EVENT_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'payload_too_large' }, 413);
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_json' }, 400);
  }

  const event = body.event as TrackEventName;
  if (!ALLOWED_EVENTS.has(event)) {
    return jsonResponse({ ok: false, error: 'invalid_event' }, 400);
  }

  const today = getBeijingDate();
  const visitorId = sanitizeId(body.visitorId) || 'anon';
  const lang = body.lang === 'en' ? 'en' : 'zh';
  const device = body.device === 'mobile' ? 'mobile' : 'desktop';
  const cfCountry = (request as Request & { cf?: { country?: string } }).cf?.country;
  const country =
    typeof cfCountry === 'string' && /^[A-Z]{2}$/.test(cfCountry) ? cfCountry : 'LOCAL';
  const detail =
    typeof body.detail === 'string' ? body.detail.replace(/[\r\n\t]/g, ' ').slice(0, 80) : '';
  const characters = Array.isArray(body.characters)
    ? body.characters
        .filter((c): c is string => typeof c === 'string' && /^[0-9]{3,6}$/.test(c))
        .slice(0, 3)
    : [];

  const upsertDaily = env.DB.prepare(
    'INSERT INTO daily_stats (date, metric, count) VALUES (?, ?, 1) ON CONFLICT(date, metric) DO UPDATE SET count = count + 1'
  );
  const upsertDim = env.DB.prepare(
    'INSERT INTO dimension_stats (dimension, key, count) VALUES (?, ?, 1) ON CONFLICT(dimension, key) DO UPDATE SET count = count + 1'
  );

  const stmts: D1PreparedStatement[] = [upsertDaily.bind(today, event)];

  if (event === 'visit') {
    const visRes = await env.DB.prepare(
      'INSERT OR IGNORE INTO daily_visitors (date, visitor_id) VALUES (?, ?)'
    )
      .bind(today, visitorId)
      .run();

    if ((visRes.meta?.changes ?? 0) > 0) {
      stmts.push(upsertDaily.bind(today, 'uv'));
      stmts.push(upsertDim.bind('country', country));
      stmts.push(upsertDim.bind('device', device));
      stmts.push(upsertDim.bind('lang', lang));
    }
  }

  if (
    characters.length > 0 &&
    (event === 'export_full_png' || event === 'export_single_png' || event === 'export_json')
  ) {
    for (const cid of new Set(characters)) {
      stmts.push(upsertDim.bind('character', cid));
    }
  }

  if (LOGGED_EVENTS.has(event)) {
    stmts.push(
      env.DB.prepare(
        'INSERT INTO events_log (created_at, event, country, device, lang, detail) VALUES (?, ?, ?, ?, ?, ?)'
      ).bind(getBeijingTimestamp(), event, country, device, lang, detail)
    );
  }

  await env.DB.batch(stmts);

  // Periodically prune old daily_visitors (>45d) and events_log (>400 rows)
  if (Math.random() < 0.05) {
    const cutoffDate = getBeijingDate(-RETENTION_VISITORS_DAYS);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM daily_visitors WHERE date < ?').bind(cutoffDate),
      env.DB.prepare(
        `DELETE FROM events_log WHERE id < COALESCE((SELECT id FROM events_log ORDER BY id DESC LIMIT 1 OFFSET ${RETENTION_EVENTS_ROWS}), 0)`
      ),
    ]);
  }

  return jsonResponse({ ok: true });
}

async function queryStatsPayload(env: Env): Promise<Record<string, unknown>> {
  if (!env.DB) {
    return {
      available: false,
      reason: 'db_not_bound',
    };
  }

  const today = getBeijingDate();
  const startDate = getBeijingDate(-13); // last 14 days inclusive

  const [totalsRes, dailyRes, dimsRes, recentRes] = await Promise.all([
    env.DB.prepare(
      'SELECT metric, SUM(count) as total FROM daily_stats GROUP BY metric'
    ).all<{ metric: string; total: number }>(),
    env.DB.prepare(
      'SELECT date, metric, count FROM daily_stats WHERE date >= ? ORDER BY date ASC'
    )
      .bind(startDate)
      .all<{ date: string; metric: string; count: number }>(),
    env.DB.prepare(
      'SELECT dimension, key, count FROM dimension_stats ORDER BY count DESC'
    ).all<{ dimension: string; key: string; count: number }>(),
    env.DB.prepare(
      'SELECT id, created_at, event, country, device, lang, detail FROM events_log ORDER BY id DESC LIMIT 30'
    ).all<{
      id: number;
      created_at: string;
      event: string;
      country: string;
      device: string;
      lang: string;
      detail: string;
    }>(),
  ]);

  const totalsMap = new Map<string, number>();
  for (const r of totalsRes.results) {
    totalsMap.set(r.metric, Number(r.total) || 0);
  }

  const dailyMap = new Map<string, Record<string, number>>();
  for (let offset = -13; offset <= 0; offset++) {
    dailyMap.set(getBeijingDate(offset), {});
  }
  for (const r of dailyRes.results) {
    const bucket = dailyMap.get(r.date) ?? {};
    bucket[r.metric] = Number(r.count) || 0;
    dailyMap.set(r.date, bucket);
  }

  const daily = Array.from(dailyMap.entries()).map(([date, m]) => ({
    date,
    visits: m.visit ?? 0,
    uv: m.uv ?? 0,
    active: m.active_use ?? 0,
    exports:
      (m.export_full_png ?? 0) +
      (m.export_single_png ?? 0) +
      (m.export_json ?? 0),
  }));

  const todayBucket = dailyMap.get(today) ?? {};

  const countries: Array<{ key: string; count: number }> = [];
  const devices: Array<{ key: string; count: number }> = [];
  const languages: Array<{ key: string; count: number }> = [];
  const topCharacters: Array<{ key: string; count: number }> = [];

  for (const d of dimsRes.results) {
    const item = { key: d.key, count: Number(d.count) || 0 };
    if (d.dimension === 'country' && countries.length < 10) countries.push(item);
    else if (d.dimension === 'device') devices.push(item);
    else if (d.dimension === 'lang') languages.push(item);
    else if (d.dimension === 'character' && topCharacters.length < 9) topCharacters.push(item);
  }

  const fullPng = totalsMap.get('export_full_png') ?? 0;
  const singlePng = totalsMap.get('export_single_png') ?? 0;
  const exportJson = totalsMap.get('export_json') ?? 0;

  return {
    available: true,
    todayDate: today,
    summary: {
      totalVisits: totalsMap.get('visit') ?? 0,
      totalUv: totalsMap.get('uv') ?? 0,
      totalActive: totalsMap.get('active_use') ?? 0,
      totalExports: fullPng + singlePng + exportJson,
      totalImports: totalsMap.get('import_json') ?? 0,
      totalAutoArrange: totalsMap.get('auto_arrange') ?? 0,
      todayVisits: todayBucket.visit ?? 0,
      todayUv: todayBucket.uv ?? 0,
      todayActive: todayBucket.active_use ?? 0,
      todayExports:
        (todayBucket.export_full_png ?? 0) +
        (todayBucket.export_single_png ?? 0) +
        (todayBucket.export_json ?? 0),
      exportsBreakdown: {
        fullPng,
        singlePng,
        json: exportJson,
      },
    },
    daily,
    countries,
    devices,
    languages,
    topCharacters,
    recentEvents: recentRes.results,
  };
}

async function handleGetStats(
  request: Request,
  env: Env,
  ctx?: ExecutionContext
): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ available: false, reason: 'db_not_bound' });
  }

  // Edge cache /api/stats for 30s to shield D1 from read bursts or rapid refresh spam
  const url = new URL(request.url);
  const cacheKey = new Request(`${url.origin}/api/stats`, { method: 'GET' });
  const cache = (caches as unknown as { default?: Cache }).default;

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const body = await hit.text();
        return new Response(body, {
          status: 200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
            'x-stats-cache': 'HIT',
          },
        });
      }
    } catch {
      // fallback cleanly if Cache API unavailable
    }
  }

  const payload = await queryStatsPayload(env);
  const bodyJson = JSON.stringify(payload);

  if (cache && ctx) {
    try {
      const toCache = new Response(bodyJson, {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': `public, max-age=${STATS_CACHE_TTL_SECONDS}`,
        },
      });
      ctx.waitUntil(cache.put(cacheKey, toCache));
    } catch {
      // ignore cache put errors
    }
  }

  return new Response(bodyJson, {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-stats-cache': 'MISS',
    },
  });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/event' && request.method === 'POST') {
      return handleTrackEvent(request, env);
    }

    if (url.pathname === '/api/stats' && request.method === 'GET') {
      return handleGetStats(request, env, ctx);
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse({ ok: true, dbBound: Boolean(env.DB) });
    }

    // Any non-asset path (including scanner probes) falls straight to 404
    return new Response('Not Found', { status: 404 });
  },
};
