// The second source is written server-side by day3-customer-session.js after
// binding customer follow-up evidence to its canonical BMR.
export const operatingSessionLineage = `
  SELECT bmr_id, substr(client_session_key,11) AS legacy_session
  FROM gv1_assessment_sessions
  WHERE source='galvicare' AND client_session_key LIKE 'galvicare:%'
    AND length(client_session_key)>10
  UNION
  SELECT bmr_id, json_extract(content_json,'$.payload.legacy_session_id')
  FROM gv1_evidence_items
  WHERE evidence_type='customer_followup' AND source_product='GalviCare' AND bmr_id IS NOT NULL
    AND CASE WHEN json_valid(content_json) THEN
      json_extract(content_json,'$.provenance.source')='galvicare_day7d_clinical_followups'
      AND json_extract(content_json,'$.provenance.captured_server_side')=1
      AND json_extract(content_json,'$.provenance.customer_session_bound')=1
      AND length(json_extract(content_json,'$.payload.legacy_session_id'))>0
      AND source_reference='legacy_session:' || json_extract(content_json,'$.payload.legacy_session_id')
    ELSE 0 END
`;
