-- Access to individual GalviBoard records is independent of operator role.
-- A release owner or authorized D1 steward issues and revokes grants.
CREATE TABLE IF NOT EXISTS gv8_customer_360_grants (
  grant_id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  journey_path TEXT NOT NULL CHECK (journey_path IN ('pre_founder','operating')),
  record_id TEXT NOT NULL,
  grant_kind TEXT NOT NULL CHECK (grant_kind IN ('case_assignment','executive_grant')),
  granted_by TEXT NOT NULL,
  granted_at TEXT NOT NULL CHECK (julianday(granted_at) IS NOT NULL),
  expires_at TEXT CHECK (expires_at IS NULL OR (julianday(expires_at) IS NOT NULL AND julianday(expires_at) > julianday(granted_at))),
  revoked_at TEXT CHECK (revoked_at IS NULL OR julianday(revoked_at) IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_gv8_customer_360_grants_lookup
  ON gv8_customer_360_grants(operator_id, journey_path, record_id, revoked_at);
