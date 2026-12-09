-- Resonance Score D1 telemetry schema
CREATE TABLE IF NOT EXISTS daily_stats (
  date TEXT NOT NULL,
  metric TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (date, metric)
);

CREATE TABLE IF NOT EXISTS daily_visitors (
  date TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  PRIMARY KEY (date, visitor_id)
);

CREATE TABLE IF NOT EXISTS dimension_stats (
  dimension TEXT NOT NULL,
  key TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dimension, key)
);

CREATE TABLE IF NOT EXISTS events_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  event TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'XX',
  device TEXT NOT NULL DEFAULT 'desktop',
  lang TEXT NOT NULL DEFAULT 'zh',
  detail TEXT NOT NULL DEFAULT ''
);
