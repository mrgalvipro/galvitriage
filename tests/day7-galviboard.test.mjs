import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {commercialConversion} from '../worker/domain/day7-galviboard-enriched-service.js';
import {buildCustomerIntelligence, hasCustomer360Grant, operatingProductPayments, recordPreFounderTreatmentStart} from '../worker/day8-commercial-entry.js';
import {assertTagFreeCare} from '../scripts/assert-tag-free-care.mjs';
import {operatingFounderEvidence} from '../worker/domain/operating-founder-evidence.js';
const read=p=>fs.readFileSync(p,'utf8');

test('Pre-Founder start requires a prior physician plan and preserves the first attestation', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(`CREATE TABLE gv1_principal_contexts (context_id TEXT PRIMARY KEY,lifecycle_state,record_mode,venture_id,bmr_id);
      CREATE TABLE gv1_prefounder_care_events (event_id TEXT PRIMARY KEY,context_id,event_type,actor_type,created_at);
      INSERT INTO gv1_principal_contexts VALUES ('pf','pre_founder','principal_only',NULL,NULL);
      INSERT INTO gv1_prefounder_care_events VALUES ('ack','pf','customer_acknowledged','customer','2026-11-01T00:01:00Z');`);
    sqlite.exec(read('migrations/day8/0009_prefounder_confirmed_treatment_start.sql'));
    const db = {prepare: sql => ({bind: (...args) => ({
      first: async () => sqlite.prepare(sql).get(...args),
      run: async () => sqlite.prepare(sql).run(...args)
    })})};
    const start = time => recordPreFounderTreatmentStart(db,'pf','physician',time,'2026-11-02T00:00:00Z');
    const occurred = '2026-11-01T00:03:00.000Z';
    await assert.rejects(start(occurred), /prior|precede/);
    sqlite.exec("INSERT INTO gv1_prefounder_care_events VALUES ('plan','pf','physician_plan','business_physician','2026-11-01T00:02:00Z')");
    assert.equal((await start(occurred)).occurred_at,occurred);
    assert.equal((await start(occurred)).occurred_at,occurred);
    await assert.rejects(start('2026-11-01T00:04:00Z'), /already recorded/);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM gv8_prefounder_treatment_starts').get().n,1);
  } finally {
    sqlite.close();
  }
});

test('Operating Business founder evidence requires an active grant and unambiguous session lineage', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(read('migrations/day8/0008_customer_360_grants.sql'));
    sqlite.exec(`
      CREATE TABLE gv1_assessment_sessions (session_id,bmr_id,source,client_session_key,started_at);
      CREATE TABLE gv1_evidence_items (bmr_id,evidence_type,source_product,source_reference,content_json);
      CREATE TABLE gv1_founder_snapshots (bmr_id,snapshot_json,lifecycle_assessment_json,validation_status,version_no,created_at);
      INSERT INTO gv1_founder_snapshots VALUES ('bmr','{"founder_identity":"Local founder"}','{"classification":"operating"}','accepted',1,'2026-10-01');
      INSERT INTO gv1_founder_snapshots VALUES ('other-bmr','{"founder_identity":"Other founder"}','{}','accepted',2,'2026-10-02');
      CREATE TABLE day7d_context_evidence (session_id,product,evidence_key,raw_value,updated_at);
      CREATE TABLE clinical_followups (session_id,product,followup_id,question_text,answer,updated_at);
      CREATE TABLE day7d_observations (session_id,observation_id,observation_type,statement,rules_version,updated_at);
      INSERT INTO gv1_assessment_sessions VALUES ('s1','bmr','galvicare','galvicare:legacy','2026-10-01');
      INSERT INTO gv8_customer_360_grants VALUES ('g1','assigned','operating','bmr','case_assignment','owner','2026-10-01',NULL,NULL);
      INSERT INTO day7d_context_evidence VALUES ('legacy','GalviTriage','biggest_challenge','Revenue','2026-10-01');
      INSERT INTO day7d_context_evidence VALUES ('other','GalviTriage','biggest_challenge','Wrong record','2026-10-01');
      INSERT INTO clinical_followups VALUES ('legacy','GalviShot','f1','What changed?','New evidence','2026-10-02');
      INSERT INTO day7d_observations VALUES ('legacy','o1','divergence','Cash needs review','v1','2026-10-02');
    `);
    const db = {prepare: sql => ({bind: (...args) => ({
      first: async () => sqlite.prepare(sql).get(...args),
      all: async () => ({results: sqlite.prepare(sql).all(...args)})
    })})};
    const get = operator => operatingFounderEvidence(db,'bmr',operator,'2026-11-01');
    assert.equal((await get('unassigned')).status,'no_authorized_link');
    const evidence = await get('assigned');
    assert.equal(evidence.founder_snapshot.snapshot.founder_identity,'Local founder');
    assert.equal(evidence.founder_snapshot.lifecycle_assessment.classification,'operating');
    assert.equal(evidence.context.length,1);
    assert.equal(evidence.context[0].value,'Revenue');
    assert.equal(evidence.clarifications[0].answer,'New evidence');
    assert.equal(evidence.observations[0].observation_type,'divergence');
    sqlite.exec("INSERT INTO gv1_assessment_sessions VALUES ('s2','other-bmr','galvicare','galvicare:legacy','2026-10-02')");
    assert.equal((await get('assigned')).status,'no_authorized_link');
    sqlite.exec("DELETE FROM gv1_assessment_sessions");
    sqlite.prepare("INSERT INTO gv1_evidence_items VALUES ('bmr','customer_followup','GalviCare','legacy_session:legacy',?)").run(
      JSON.stringify({payload:{legacy_session_id:'legacy'},provenance:{
        source:'galvicare_day7d_clinical_followups',captured_server_side:true,customer_session_bound:true
      }})
    );
    assert.equal((await get('assigned')).clarifications[0].answer,'New evidence');
  } finally {
    sqlite.close();
  }
});

test('Operating Business product payments require exact canonical session lineage and provider evidence', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(`
      CREATE TABLE gv1_assessment_sessions (bmr_id, source, client_session_key);
      CREATE TABLE gv1_evidence_items (bmr_id,evidence_type,source_product,source_reference,content_json);
      CREATE TABLE payments (payment_id, session_id, product, paid_at, amount_cents, currency, payment_status, stripe_session_id);
      INSERT INTO gv1_assessment_sessions VALUES ('owner','galvicare','galvicare:s1'), ('owner','galvicare','galvicare:s1'), ('other','galvicare','galvicare:s2');
      INSERT INTO payments VALUES
        ('p1','s1','GalviShot','2026-09-02',5500,'usd','paid','provider-1'),
        ('p2','s1','GalviPath','2026-09-03',6600,'usd','paid',NULL),
        ('p3','s1','GalviSight','2026-09-03',7700,'usd','unpaid','provider-3'),
        ('p4','s2','GalviScore','2026-09-04',8800,'usd','paid','provider-4');
    `);
    const db = {prepare: sql => ({bind: (...args) => ({
      all: async () => ({results: sqlite.prepare(sql).all(...args).map(row => ({...row}))})
    })})};
    const payments = await operatingProductPayments(db,'owner');
    assert.deepEqual(payments, [{product:'GalviShot',paid_at:'2026-09-02',amount_cents:5500,currency:'usd'}]);
    const record = buildCustomerIntelligence({}, null, null, null, payments);
    assert.equal(record.intent.status,'Buyer');
    assert.equal(record.commercial,null);
    assert.deepEqual(await operatingProductPayments(db,'unlinked'),[]);
  } finally {
    sqlite.close();
  }
});

test('Customer 360 requires an active grant for the exact operator, path and record', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(read('migrations/day8/0008_customer_360_grants.sql'));
    const db = {prepare: sql => ({bind: (...params) => ({
      first: async () => sqlite.prepare(sql).get(...params)
    })})};
    const insert = sqlite.prepare('INSERT INTO gv8_customer_360_grants VALUES (?,?,?,?,?,?,?,?,?)');
    insert.run('g1','assigned','operating','record','case_assignment','owner','2026-10-01',null,null);
    insert.run('g2','exec','operating','record','executive_grant','owner','2026-10-01','2026-11-01',null);
    insert.run('g3','revoked','operating','record','case_assignment','owner','2026-10-01',null,'2026-10-02');
    const check = (op,path,key) => hasCustomer360Grant(db,op,path,key,'2026-11-01T00:00:00Z');
    assert.equal(await check('assigned','operating','record'),true);
    assert.equal(await check('assigned','pre_founder','record'),false);
    assert.equal(await check('assigned','operating','other'),false);
    assert.equal(await check('exec','operating','record'),false);
    assert.equal(await check('revoked','operating','record'),false);
    assert.equal(await check('unassigned','operating','record'),false);
  } finally {
    sqlite.close();
  }
});

test('Operating Business Customer 360 shows only confirmed D1 milestones and approved commercial fields', () => {
  const opened_at = '2026-10-20T00:00:00Z';
  const created_at = '2026-10-21T00:00:00Z';
  const record = buildCustomerIntelligence({}, null, {opened_at});
  assert.equal(record.intent.status, 'Unknown');
  assert.equal(record.commercial, null);
  assert.deepEqual(record.timeline.map(event => event.label), ['Business Health Record opened']);
  const checkout = buildCustomerIntelligence({}, {
    created_at, status: 'checkout_started', service_code: 'synthetic',
    purchaser_email_normalized: 'fixture@example.invalid'
  }, {opened_at});
  assert.equal(checkout.intent.status, 'Buyer');
  assert.equal(checkout.commercial.paid_at, null);
  assert.doesNotMatch(JSON.stringify(checkout), /example\.invalid/);
  assert.deepEqual(checkout.timeline.map(event => event.label),
    ['Business Health Record opened', 'Commercial order recorded']);
});

test('commercial conversion uses mature D1 orders and withholds small cells', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec('CREATE TABLE gv1_commercial_care_orders (created_at TEXT, paid_at TEXT)');
    const db = {prepare: sql => ({bind: (...params) => ({
      all: async () => ({results: sqlite.prepare(sql).all(...params)})
    })})};
    const asOf = '2026-12-02T00:00:00Z';
    const measure = () => commercialConversion(db, asOf);
    assert.equal((await measure()).state, 'no_mature_orders');
    const insert = sqlite.prepare('INSERT INTO gv1_commercial_care_orders VALUES (?, ?)');
    for (let i = 0; i < 10; i++) insert.run('2026-10-20', '2026-11-19');
    assert.equal((await measure()).state, 'suppressed');
    for (let i = 0; i < 8; i++) insert.run('2026-10-20', null);
    insert.run('2026-10-20', '2026-11-20'); // Late.
    insert.run('2026-10-20', '2026-10-19'); // Earlier than the order.
    insert.run('2026-11-29', '2026-11-30'); // Immature.
    insert.run('2026-09-01', '2026-09-05'); // Outside selected cohort.
    const {eligible, progressed, percent} = await measure();
    assert.deepEqual({eligible, progressed, percent}, {eligible: 20, progressed: 10, percent: 50});
    sqlite.exec('DROP TABLE gv1_commercial_care_orders');
    assert.equal((await measure()).state, 'unavailable');
  } finally {
    sqlite.close();
  }
});

test('care build rejects marketing analytics transports in shared documents', () => {
  assert.doesNotThrow(() => assertTagFreeCare(read('index.html')));
  for (const transport of ['www.googletagmanager.com/gtm.js', 'www.clarity.ms/tag/x', 'window.dataLayer.push({})']) {
    assert.throws(() => assertTagFreeCare(transport), /Marketing analytics transport/);
  }
});

test('GalviBoard 1.0 files exist and parse',()=>{
  for(const p of ['worker/domain/day7-galviboard-service.js','worker/day8-commercial-entry.js','clinician-portal/day7-galviboard.js','clinician-portal/galviboard.html']) assert.ok(fs.existsSync(p),p);
  for(const p of ['worker/domain/day7-galviboard-service.js','worker/day8-commercial-entry.js','clinician-portal/day7-galviboard.js']){
    const r=spawnSync(process.execPath,['--check',p],{encoding:'utf8'});assert.equal(r.status,0,`${p}: ${r.stderr}`);
  }
});

test('GalviBoard is Business Physician protected and read-only over GalviVault',()=>{
  const entry=read('worker/day8-commercial-entry.js'),svc=read('worker/domain/day7-galviboard-service.js');
  assert.match(entry,/GALVIBOARD='\/api\/v1\/operator\/galviboard'/);
  assert.match(entry,/requireClinicianIdentity/);
  assert.match(entry,/identity\.role!=='business_physician'/);
  assert.match(entry,/buildGalviBoard/);
  assert.match(entry,/read_only:true/);
  assert.match(svc,/source_of_truth:'galvivault_d1'/);
  assert.match(svc,/read_only:true/);
  assert.match(svc,/ai_called_on_read:false/);
  assert.doesNotMatch(svc,/\bINSERT\b|\bUPDATE\b|\bDELETE\b/i);
});

test('GalviBoard preserves the Pre-Founder to Scenario C lifecycle gate',()=>{
  const svc=read('worker/domain/day7-galviboard-service.js');
  assert.match(svc,/lifecycle_state='pre_founder'/);
  assert.match(svc,/record_mode='principal_only'/);
  assert.match(svc,/venture_id IS NULL/);
  assert.match(svc,/bmr_id IS NULL/);
  assert.match(svc,/Still Pre-Founder absent venture evidence/);
  assert.match(svc,/scenario_c_requires_governed_venture_evidence:true/);
});

test('GalviBoard represents the decisive Scenario A commercial-developmental loop',()=>{
  const svc=read('worker/domain/day7-galviboard-service.js');
  for(const marker of ['Founder Readiness measured','FounderShot recorded','GalviPath completed','GalviClinic requested','Business Physician Treatment Plan','Customer acknowledged plan','Return credentials established','Stripe TEST Checkout started','Stripe-verified paid','Systeme.io enrolled','Founder Readiness course completed','Customer completion confirmed','Business Physician reassessment pending','Business Physician reassessed']) assert.ok(svc.includes(marker),marker);
  for(const table of ['gv1_commercial_care_orders','gv1_commercial_order_delivery','gv1_systeme_course_fulfillments','gv1_care_reassessment_queue','gv1_founder_snapshots']) assert.ok(svc.includes(table),table);
});

test('GalviBoard exposes four-pillar executive management and honest instrumentation boundaries',()=>{
  const svc=read('worker/domain/day7-galviboard-service.js'),ui=read('clinician-portal/day7-galviboard.js'),html=read('clinician-portal/galviboard.html');
  for(const marker of ['founder_development','product_development','business_development','corporate_development','manage by exception','external_metrics_not_yet_ingested','not_yet_projected_into_galvivault_1_0']) assert.ok((svc+' '+ui+' '+html).toLowerCase().includes(marker.toLowerCase()),marker);
  assert.match(svc,/HubSpot/);assert.match(svc,/GA4/);assert.match(svc,/Microsoft Clarity/);assert.match(svc,/Stripe/);assert.match(svc,/Systeme\.io/);
  assert.match(html,/Mr\. GalviPro's GalviBoard/);assert.match(html,/read-only projection over canonical GalviVault evidence/);
});
