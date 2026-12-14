-- GalviLab 1.0A: additive intake, immutable original references and review lineage.
CREATE TABLE IF NOT EXISTS gv1_galvilab_requests (
  request_id TEXT PRIMARY KEY, bmr_id TEXT NOT NULL REFERENCES gv1_business_medical_records(bmr_id),
  title TEXT NOT NULL, question TEXT NOT NULL, reporting_period TEXT, audit_order_id TEXT REFERENCES gv1_galviaudit_orders(audit_order_id),
  created_by TEXT NOT NULL, created_at TEXT NOT NULL, idempotency_key TEXT NOT NULL, fingerprint TEXT NOT NULL,
  UNIQUE(bmr_id,created_by,idempotency_key)
);
CREATE TABLE IF NOT EXISTS gv1_galvilab_submissions (
  submission_id TEXT PRIMARY KEY, bmr_id TEXT NOT NULL REFERENCES gv1_business_medical_records(bmr_id),
  request_id TEXT REFERENCES gv1_galvilab_requests(request_id), rx_id TEXT REFERENCES gv1_galvirx(rx_id),
  clarification_ref TEXT REFERENCES gv1_evidence_items(evidence_id), title TEXT NOT NULL, category TEXT NOT NULL,
  summary TEXT, source_ref TEXT, reporting_period TEXT, actor_type TEXT NOT NULL, actor_id TEXT NOT NULL,
  consent_at TEXT NOT NULL, created_at TEXT NOT NULL, idempotency_key TEXT NOT NULL, fingerprint TEXT NOT NULL,
  UNIQUE(bmr_id,actor_id,idempotency_key)
);
CREATE TABLE IF NOT EXISTS gv1_galvilab_files (
  file_id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES gv1_galvilab_submissions(submission_id),
  original_name TEXT NOT NULL, media_type TEXT NOT NULL, byte_size INTEGER NOT NULL CHECK(byte_size BETWEEN 1 AND 10485760),
  sha256 TEXT NOT NULL, object_key TEXT NOT NULL UNIQUE, scan_state TEXT NOT NULL CHECK(scan_state IN ('quarantined','available','rejected')),
  created_at TEXT NOT NULL, scan_at TEXT, idempotency_key TEXT NOT NULL, UNIQUE(submission_id,idempotency_key)
);
CREATE TABLE IF NOT EXISTS gv1_galvilab_reviews (
  review_id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES gv1_galvilab_submissions(submission_id),
  file_id TEXT REFERENCES gv1_galvilab_files(file_id), claim_ref TEXT REFERENCES gv1_evidence_items(evidence_id),
  decision TEXT NOT NULL CHECK(decision IN ('supports','contradicts','inconclusive','needs_information')),
  metric TEXT, observed_value TEXT, unit TEXT, reporting_period TEXT, source_locator TEXT,
  patient_summary TEXT NOT NULL, reviewer_id TEXT NOT NULL, created_at TEXT NOT NULL,
  evidence_id TEXT REFERENCES gv1_evidence_items(evidence_id), idempotency_key TEXT NOT NULL, fingerprint TEXT NOT NULL,
  UNIQUE(submission_id,idempotency_key)
);
CREATE TABLE IF NOT EXISTS gv1_galvilab_events (
  event_id TEXT PRIMARY KEY, bmr_id TEXT NOT NULL REFERENCES gv1_business_medical_records(bmr_id),
  entity_id TEXT NOT NULL, event_type TEXT NOT NULL, actor_type TEXT NOT NULL, actor_id TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_galvilab_requests_bmr ON gv1_galvilab_requests(bmr_id,created_at);
CREATE INDEX IF NOT EXISTS idx_galvilab_submissions_bmr ON gv1_galvilab_submissions(bmr_id,created_at);
CREATE INDEX IF NOT EXISTS idx_galvilab_reviews_submission ON gv1_galvilab_reviews(submission_id,created_at);
CREATE INDEX IF NOT EXISTS idx_galvilab_events_bmr ON gv1_galvilab_events(bmr_id,created_at);
CREATE TRIGGER IF NOT EXISTS trg_galvilab_reviews_immutable BEFORE UPDATE ON gv1_galvilab_reviews BEGIN SELECT RAISE(ABORT,'GalviLab reviews are append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_galvilab_events_immutable BEFORE UPDATE ON gv1_galvilab_events BEGIN SELECT RAISE(ABORT,'GalviLab events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_galvilab_reviews_no_delete BEFORE DELETE ON gv1_galvilab_reviews BEGIN SELECT RAISE(ABORT,'GalviLab reviews are append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_galvilab_events_no_delete BEFORE DELETE ON gv1_galvilab_events BEGIN SELECT RAISE(ABORT,'GalviLab events are append-only'); END;
