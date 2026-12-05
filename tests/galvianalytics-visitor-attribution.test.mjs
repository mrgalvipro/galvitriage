import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
import { visitorAttribution } from '../worker/domain/galvianalytics-visitor-attribution.js';

test('visitor attribution separates environments and counts each verified checkout once', async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/day1/0902_galvianalytics_visitor_attribution.sql',import.meta.url),'utf8'));
  db.exec(`
    CREATE TABLE payments(session_id TEXT,stripe_session_id TEXT,payment_status TEXT,paid_at TEXT);
    INSERT INTO gv_analytics_visitors VALUES ('a','2026-12-01'),('b','2026-12-02'),('old','2026-10-01');
    INSERT INTO gv_analytics_journeys VALUES ('journey-a','a'),('repeat-a','a'),('journey-b','b'),('journey-old','old');
    INSERT INTO payments VALUES
      ('journey-a','cs_live_unique','paid','2026-12-02'),
      ('repeat-a','cs_live_unique','paid','2026-12-02'),
      ('journey-a','cs_live_second','paid','2026-12-03'),
      ('journey-a','cs_live_conflict','paid','2026-12-03'),
      ('journey-old','cs_live_conflict','paid','2026-12-03'),
      ('journey-b','cs_test_only','paid','2026-12-03'),
      ('journey-b','cs_live_failed','failed','2026-12-03');
  `);
  const adapter={prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args)})})};
  const live=await visitorAttribution(adapter,'production','2026-12-05');
  assert.equal(live.visitors,2);
  assert.equal(live.paid_visitors,1);
  assert.equal(live.verified_checkouts,2);
  assert.equal(live.conversion_pct,50);
  const qa=await visitorAttribution(adapter,'qa','2026-12-05');
  assert.equal(qa.verified_checkouts,1);
  db.close();
});
