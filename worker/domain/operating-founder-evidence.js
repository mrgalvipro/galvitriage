import { operatingSessionLineage } from './operating-session-lineage.js';

const CONTEXT_KEYS = [
  'highest_impact_area', 'biggest_challenge', 'one_30_day_problem',
  'growth_blocker', 'feels_broken', 'keeps_up_at_night'
];

export async function operatingFounderEvidence(db, bmrId, operatorId, asOf) {
  const source = await db.prepare(`
    WITH lineage AS (${operatingSessionLineage})
    SELECT s.legacy_session AS source_session
    FROM lineage s
    WHERE s.bmr_id=?
      AND NOT EXISTS (SELECT 1 FROM lineage other
        WHERE other.legacy_session=s.legacy_session AND other.bmr_id<>s.bmr_id)
      AND EXISTS (SELECT 1 FROM gv8_customer_360_grants g
        WHERE g.operator_id=? AND g.journey_path='operating' AND g.record_id=s.bmr_id
          AND g.revoked_at IS NULL AND julianday(g.granted_at)<=julianday(?)
          AND (g.expires_at IS NULL OR julianday(g.expires_at)>julianday(?)))
    ORDER BY (SELECT MAX(julianday(updated_at)) FROM day7d_context_evidence
      WHERE session_id=s.legacy_session) DESC,s.legacy_session LIMIT 1
  `).bind(bmrId,operatorId,asOf,asOf).first();
  if (!source?.source_session) return {status:'no_authorized_link'};
  const read = async (sql, ...params) => (await db.prepare(sql).bind(source.source_session,...params).all()).results || [];
  const [context, clarifications, observations, savedSnapshot] = await Promise.all([
    read(`SELECT evidence_key,substr(raw_value,1,700) AS value,updated_at
      FROM day7d_context_evidence WHERE session_id=? AND product='GalviTriage'
        AND evidence_key IN (${CONTEXT_KEYS.map(() => '?').join(',')})
      ORDER BY evidence_key`, ...CONTEXT_KEYS),
    read(`SELECT product,substr(question_text,1,350) AS question,substr(answer,1,700) AS answer,updated_at
      FROM clinical_followups WHERE session_id=? AND product IN ('GalviScore','GalviShot','GalviSight')
        AND trim(coalesce(answer,''))<>'' AND answer<>?
      ORDER BY julianday(updated_at) DESC,followup_id LIMIT 12`, 'Skipped for now — no additional evidence supplied.'),
    read(`SELECT observation_type,substr(statement,1,700) AS statement,rules_version,updated_at
      FROM day7d_observations WHERE session_id=? AND observation_type IN ('alignment','divergence')
      ORDER BY julianday(updated_at) DESC,observation_id LIMIT 8`),
    db.prepare(`SELECT snapshot_json,lifecycle_assessment_json FROM gv1_founder_snapshots
      WHERE bmr_id=? AND validation_status IN ('accepted','needs_review')
      ORDER BY version_no DESC,created_at DESC LIMIT 1`).bind(bmrId).first()
  ]);
  const parse = value => { try { return JSON.parse(value); } catch { return null; } };
  const founder_snapshot = savedSnapshot && {
    snapshot:parse(savedSnapshot.snapshot_json),
    lifecycle_assessment:parse(savedSnapshot.lifecycle_assessment_json)
  };
  return {status:'available', context, clarifications, observations, founder_snapshot};
}
