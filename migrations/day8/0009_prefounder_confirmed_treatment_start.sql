CREATE TABLE IF NOT EXISTS gv8_prefounder_treatment_starts (
  context_id TEXT PRIMARY KEY REFERENCES gv1_principal_contexts(context_id),
  physician_plan_event_id TEXT NOT NULL REFERENCES gv1_prefounder_care_events(event_id),
  occurred_at TEXT NOT NULL CHECK (julianday(occurred_at) IS NOT NULL),
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL CHECK (julianday(recorded_at) IS NOT NULL)
);
