CREATE TABLE IF NOT EXISTS gv_analytics_visitors (
  visitor_hash TEXT PRIMARY KEY,
  first_seen_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gv_analytics_first_seen ON gv_analytics_visitors(first_seen_at);
CREATE TABLE IF NOT EXISTS gv_analytics_journeys (
  session_id TEXT PRIMARY KEY,
  visitor_hash TEXT NOT NULL REFERENCES gv_analytics_visitors(visitor_hash)
);
CREATE INDEX IF NOT EXISTS idx_gv_analytics_journey_visitor ON gv_analytics_journeys(visitor_hash);
