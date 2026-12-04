import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGalviBoard } from '../worker/domain/day7-galviboard-service.js';

async function attention({ lifecycle = 0, clinic = 0, missingQueue = false } = {}) {
  const DB = {
    prepare(sql) {
      assert.match(sql, /^SELECT\b/i);
      return { bind: () => ({
        all: async () => ({ results: [] }),
        first: async () => {
          if (missingQueue && sql.includes("gv1_care_reassessment_queue WHERE status='pending'")) {
            throw new Error('D1_ERROR: no such table: private_schema_detail');
          }
          if (sql.includes("WHERE (record_mode='principal_only'")) return { n: lifecycle };
          if (sql.includes('LEFT JOIN gv1_prefounder_care_events plan')) return { n: clinic };
          return { n: 0 };
        }
      }) };
    }
  };
  return (await buildGalviBoard({ DB }, { environment: 'qa' }, { role: 'business_physician' })).executive_attention;
}

test('the CEO queue prioritizes observed exceptions and reports missing evidence without D1 details', async () => {
  const result = await attention({ lifecycle: 2, clinic: 3, missingQueue: true });
  assert.equal(result.overall_state, 'critical');
  assert.equal(result.projection_health, 'degraded');
  assert.deepEqual(result.decision_queue, [
    { key: 'lifecycle_integrity_violations', severity: 'critical', count: 2 },
    { key: 'clinic_reviews_pending', severity: 'attention', count: 3 }
  ]);
  assert.deepEqual(result.unavailable_signals, [{ key: 'reassessments_pending', reason: 'schema_unavailable' }]);
  assert.equal(result.reassessments_pending, null);
});

test('missing evidence prevents a healthy state while verified zero counts clear the queue', async () => {
  const degraded = await attention({ missingQueue: true });
  assert.equal(degraded.overall_state, 'unknown');
  assert.deepEqual(degraded.decision_queue, []);
  const complete = await attention();
  assert.equal(complete.overall_state, 'healthy');
  assert.equal(complete.projection_health, 'available');
  assert.deepEqual(complete.unavailable_signals, []);
});
