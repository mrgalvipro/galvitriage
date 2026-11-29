// Day 5 H9-H22 recovery and same-record clinician continuity gate.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
test('Day 8 files exist and public GalviCare remains separate',()=>{for(const p of ['worker/day8-entry.js','worker/auth/operator-identity.js','worker/routes/operator-auth.js','worker/routes/operator-workspace.js','worker/domain/day5-artifact-review-service.js','clinician-portal/index.html','clinician-portal/app.js','clinician-portal/day5-chart-bridge.js','clinician-portal/day7-membership.js','clinician-portal/styles.css','wrangler.day8.json','migrations/day8/0006_operator_device_auth.sql','migrations/day8/0007_second_galviclinician_invitation.sql'])assert.ok(fs.existsSync(p),p);assert.ok(!read('worker/day8-entry.js').includes("'./worker.js'"));});
test('Worker-native identity fails closed and legacy headers are replaced only after session validation',()=>{const a=read('worker/routes/operator-auth.js'),s=read('worker/auth/operator-identity.js');assert.match(a,/gv8_operator_sessions/);assert.match(a,/crypto\.subtle\.verify/);assert.match(a,/ECDSA/);assert.match(a,/P-256/);assert.match(a,/HttpOnly; Secure; SameSite=Strict/);assert.match(s,/resolveClinicianSession/);assert.match(s,/h\.delete\('X-Galvi-Role'\)/);assert.doesNotMatch(a,/Cf-Access-Jwt-Assertion|CF_ACCESS_/);});
test('enrollment stores public credentials and no plaintext password or reusable enrollment secret',()=>{const a=read('worker/routes/operator-auth.js'),m=read('migrations/day8/0006_operator_device_auth.sql');assert.match(a,/BUSINESS_PHYSICIAN_ENROLLMENT_HASH/);assert.match(a,/public_jwk/);assert.match(m,/public_jwk TEXT NOT NULL/);assert.match(m,/session_hash TEXT PRIMARY KEY/);assert.doesNotMatch(m,/password/i);assert.doesNotMatch(read('wrangler.day8.json'),/Q-mochwq2ZzOcdJdhtM0GZkHl52gUoOT/);});
test('Business Physician QA device recovery consumes one rotated bootstrap code, disables prior device, and revokes prior sessions',()=>{const a=read('worker/routes/operator-auth.js'),w=JSON.parse(read('wrangler.day8.json'));assert.match(a,/bootstrapUse/);assert.match(a,/deviceReplaced/);assert.match(a,/status='disabled'/);assert.match(a,/UPDATE gv8_operator_sessions SET revoked_at/);assert.match(a,/qa_business_physician_bootstrap/);assert.match(a,/enrollment_code_consumed:true/);assert.match(a,/one-time code has already been used/);assert.ok(String(w.vars.BUSINESS_PHYSICIAN_ENROLLMENT_HASH||'').length>=40);assert.doesNotMatch(JSON.stringify(w),/gvr1_/);});
test('H9 operator lookup is bounded and can resolve the customer by founder, venture, canonical BHR, or GalviCare session',()=>{const s=read('worker/routes/operator-workspace.js');assert.match(s,/q\.length<3/);assert.match(s,/Math\.min\(raw,25\)/);assert.match(s,/gv1_business_medical_records/);assert.match(s,/LEFT JOIN gv1_assessment_sessions s ON s\.bmr_id=b\.bmr_id/);assert.match(s,/lower\(b\.bmr_id\) LIKE/);assert.match(s,/lower\(coalesce\(b\.current_session_id,''\)\) LIKE/);assert.match(s,/lower\(coalesce\(s\.session_id,''\)\) LIKE/);assert.match(s,/query_scope:'customer_founder_venture_bmr_or_session'/);assert.match(s,/getReasoning/);assert.match(s,/getCare/);});
test('H9 portal makes customer-record lookup distinct from Business Physician sign-in identity',()=>{const h=read('clinician-portal/index.html');assert.match(h,/Customer founder, venture, BHR, or GalviCare session/);assert.match(h,/not the Business Physician sign-in email/);assert.match(h,/canonical BHR ID, or GalviCare session ID/);assert.match(h,/Open customer record/);});
test('H10 clinician Chart consumes accepted governed GalviShot Sight Path artifacts without AI regeneration on read',()=>{const s=read('worker/routes/operator-workspace.js');for(const marker of ['acceptedArtifactReviewCandidates','canonicalGalviChart','gv1_day3_governed_artifacts',"validation_status='accepted'","customer_projection=1","projection:'galvichart_shared_clinician_v1'",'read_only:true','ai_called_on_read:false','galvichart','ai_review_candidates'])assert.ok(s.includes(marker),marker);assert.doesNotMatch(s,/api\.openai\.com|OPENAI_API_KEY/);});
test('H10 governed AI findings are review-only on GET and become canonical only when physician submits a finding decision',()=>{const svc=read('worker/domain/day5-artifact-review-service.js'),route=read('worker/routes/care.js');assert.match(svc,/acceptedArtifactReviewCandidates/);assert.match(svc,/review_candidate:true/);assert.match(svc,/confirmation_status:'needs_review'/);assert.match(svc,/source_type:'openai_governed'/);assert.match(svc,/materializeAcceptedFindingCandidate/);assert.match(svc,/INSERT OR IGNORE INTO gv1_findings/);const readSection=svc.slice(svc.indexOf('export async function acceptedArtifactReviewCandidates'),svc.indexOf('export async function materializeAcceptedFindingCandidate'));assert.doesNotMatch(readSection,/INSERT|UPDATE|DELETE/i);assert.match(route,/materializeAcceptedFindingCandidate/);assert.match(route,/path==='\/api\/v1\/finding-decisions'/);});
test('Business Physician uses same GalviChart visual language only when explicitly selected; protected clinician controls remain separate',()=>{const h=read('clinician-portal/index.html'),b=read('clinician-portal/day7-membership.js');assert.doesNotMatch(h,/src="\.\/day5-chart-bridge\.js"/);assert.match(h,/src="\.\/day7-membership\.js"/);for(const marker of ['GALVICHART™ | BUSINESS HEALTH RECORD','What GalviCare Understands Right Now','Overview','Business Health','Timeline','Care Plan','Evidence','Documents','GalviClinic','History','GalviScore','Business Health Acuity','Clinical Confidence'])assert.ok(b.includes(marker),marker);assert.match(b,/data-shared-galvichart/);assert.match(b,/queueMicrotask\(installTab\)/);assert.match(b,/closest\('\[data-shared-galvichart\]'\)[\s\S]*renderShared\(\)/);assert.doesNotMatch(b,/autoRender/);assert.doesNotMatch(b,/provider_response_id|prompt_version|schema_version|OPENAI_API_KEY|api\.openai\.com/);});
test('Business Physician recommends Membership but cannot charge or activate it from clinician UI',()=>{const ui=read('clinician-portal/day7-membership.js'),bridge=read('worker/day8-day6-entry.js');assert.match(ui,/Recommend Business Health Membership/);assert.match(ui,/membership\/recommend/);assert.match(ui,/customer—not the clinician—accepts the commercial offer/);assert.doesNotMatch(ui,/Start Business Health Membership/);assert.match(bridge,/recommendMembership/);assert.match(bridge,/commercial_event:'membership_recommended'/);});
test('portal uses non-extractable device private key, secure session cookie, and protected mutations',()=>{const s=read('clinician-portal/app.js');assert.match(s,/indexedDB/);assert.match(s,/importKey\('pkcs8'.*false/);assert.match(s,/credentials:'include'/);assert.match(s,/cache:'no-store'/);assert.match(s,/Idempotency-Key/);assert.match(s,/status===409/);assert.doesNotMatch(s,/localStorage|sessionStorage/);});
test('E2E-11 treatment create validates same-BMR FK lineage and defers FK enforcement for the atomic batch',()=>{const s=read('worker/day8-entry.js');assert.match(s,/preflightTreatmentPlanFk/);assert.match(s,/gv1_assessment_sessions/);assert.match(s,/session\.bmr_id!==bmrId/);assert.match(s,/gv1_recommendations/);assert.match(s,/gv1_findings/);assert.match(s,/PRAGMA defer_foreign_keys = ON/);assert.match(s,/path==='\/api\/v1\/treatment-plans'/);});
test('E2E-17 clinician role cannot invoke Business Physician-only governance or transition routes',()=>{const s=read('worker/day8-entry.js');assert.match(s,/identity\.role!=='business_physician'/);assert.match(s,/path==='\/api\/v1\/governance\/confirmations'/);assert.match(s,/transitions/);assert.match(s,/physicianOnly/);assert.match(s,/GV_AUTH_FORBIDDEN/);assert.match(s,/Business Physician authorization is required/);});
test('Day 5 active-care routes preserve real clinician role instead of upgrading GalviClinician to operator',()=>{const s=read('worker/day8-entry.js');assert.match(s,/asDay5CareHeaders/);assert.match(s,/galviclinician/);assert.match(s,/activeCarePath/);assert.match(s,/finding-decisions/);assert.match(s,/galviaudit-orders/);assert.match(s,/referrals/);assert.match(s,/reassessments/);});
test('Business Physician portal binds plan to current Clinic brief and canonical Score Shot Sight Path versions',()=>{const s=read('clinician-portal/app.js');assert.match(s,/clinic-brief/);assert.match(s,/brief_fingerprint/);assert.match(s,/source_versions/);assert.match(s,/clinical_priority/);assert.match(s,/target_metrics/);assert.match(s,/monitoring_plan/);assert.match(s,/escalation_triggers/);});
test('Business Physician portal exposes Rx Audit referral reassessment and returned-result actions',()=>{const s=read('clinician-portal/app.js');for(const marker of ['/api/v1/galvirx','/api/v1/galviaudit-orders','/api/v1/referrals','/api/v1/reassessments','/result','/outcome'])assert.ok(s.includes(marker),marker);});
test('second GalviClinician provisioning is additive and invitation-only',()=>{const m=read('migrations/day8/0007_second_galviclinician_invitation.sql'),sql=m.replace(/--.*$/gm,'');assert.match(m,/op_galviclinician_qa_01/);assert.match(m,/role,/);assert.match(m,/'clinician'/);assert.match(m,/gv8_operator_invitations/);assert.doesNotMatch(sql,/password/i);});
test('QA config is isolated and no Zero Trust prerequisite remains',()=>{const w=JSON.parse(read('wrangler.day8.json'));assert.equal(w.name,'galvivault-day8-qa');assert.equal(w.vars.ENVIRONMENT,'qa');assert.equal(w.vars.MIN_SCHEMA_VERSION,'0006');assert.equal(w.d1_databases[0].database_name,'galvivault-0-5-qa');assert.ok(!JSON.stringify(w).includes('production'));assert.ok(!JSON.stringify(w).includes('CF_ACCESS_'));});

test('H11/H12 clinician decision and recommendation controls remain contained within the viewport',()=>{const s=read('clinician-portal/styles.css');for(const marker of ['*{box-sizing:border-box}','html,body{max-width:100%;overflow-x:hidden}','input,textarea,select{width:100%;max-width:100%;min-width:0}','overflow-wrap:anywhere','form.action{','overflow:hidden'])assert.ok(s.includes(marker),marker);});

test('H12 legacy BMR recommendation write can establish one canonical GalviClinic active-care session without read-side identity creation',()=>{const s=read('worker/day8-entry.js');for(const marker of ['ensureActiveCareSession','galviclinic_day5_continuity','gv1_founder_venture_roles','INSERT OR IGNORE INTO gv1_assessment_sessions','galviclinic_active_care_session_started','day5_active_care_session_bridge','UPDATE gv1_business_medical_records SET current_session_id='])assert.ok(s.includes(marker),marker);assert.match(s,/request\.method==='POST'.*path==='\/api\/v1\/recommendations'.*path==='\/api\/v1\/treatment-plans'/s);const bridge=s.slice(s.indexOf('async function ensureActiveCareSession'),s.indexOf('async function preflightTreatmentPlanFk'));assert.doesNotMatch(bridge,/INSERT[^\n]+gv1_business_medical_records|INSERT[^\n]+gv1_founders|INSERT[^\n]+gv1_ventures/);});
test('Clinic queue discovers a booked operating record, deduplicates it and preserves Pre-Founder review',async()=>{
  const { DatabaseSync }=await import('node:sqlite');
  const { handleOperatorWorkspace }=await import('../worker/routes/operator-workspace.js');
  const db=new DatabaseSync(':memory:');
  try{
    db.exec(`
      CREATE TABLE gv1_principal_contexts(context_id,founder_id,lifecycle_state,record_mode,created_at,updated_at,venture_id,bmr_id,status);
      CREATE TABLE gv1_founders(founder_id,first_name,last_name,email);
      CREATE TABLE gv1_prefounder_care_events(context_id,event_type,event_id,payload_json,created_at);
      CREATE TABLE gv1_day2_intake_results(result_id,context_id,result_type,payload_json,record_version,created_at);
      CREATE TABLE gv1_audit_log(audit_id,entity_type,entity_id,operation,actor_type,source,reason_code,safe_change_json,correlation_id,environment,occurred_at,created_at);
      CREATE TABLE gv1_business_medical_records(bmr_id,venture_id,status);
      CREATE TABLE gv1_ventures(venture_id,venture_name);
      CREATE TABLE gv1_treatment_plans(bmr_id,status,created_at);
      INSERT INTO gv1_founders VALUES ('founder','QA','Founder','qa@example.test');
      INSERT INTO gv1_ventures VALUES ('venture','QA Venture');
      INSERT INTO gv1_business_medical_records VALUES ('bmr','venture','open');
      INSERT INTO gv1_principal_contexts VALUES
        ('smb','founder','operating_founder','venture_linked','2026-01-01','2026-01-01','venture','bmr','active'),
        ('idea','founder','pre_founder','principal_only','2026-01-01','2026-01-01',NULL,NULL,'active');
      INSERT INTO gv1_prefounder_care_events VALUES ('idea','clinic_booking_requested','pref','{}','2026-01-03');
      INSERT INTO gv1_audit_log VALUES
        ('a','galvichart','smb','append','customer','galvicare-1.0-day4','schedule_galviclinic','{}','c','qa','2026-01-01','2026-01-01'),
        ('b','galvichart','smb','append','customer','galvicare-1.0-day4','schedule_galviclinic','{}','c','qa','2026-01-02','2026-01-02');
    `);
    const env={DB:{prepare(sql){const stmt=db.prepare(sql);return {bind:(...values)=>({
      all:async()=>({results:stmt.all(...values)}),first:async()=>stmt.get(...values),run:async()=>stmt.run(...values)
    })}}}};
    const ctx={environment:'qa',correlation:'qa',origin:'',allowedOrigins:[]};
    const identity={role:'business_physician',operator_id:'physician-a'};
    const call=async(path,options,actor=identity)=>(await handleOperatorWorkspace(
      new Request('https://qa.example.test'+path,options),env,ctx,path,actor
    )).json();
    const queue='/api/v1/operator/clinic-queue';
    let response=await call(queue);
    assert.deepEqual(response.data.items.map(x=>x.context_id),['smb','idea']);
    assert.equal(response.data.items[0].bmr_id,'bmr');
    db.exec("INSERT INTO gv1_treatment_plans VALUES ('bmr','active','2026-01-04')");
    response=await call(queue);
    assert.deepEqual(response.data.items.map(x=>x.context_id),['idea']);
    const recent='/api/v1/operator/recent-clinic-records';
    const visit={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'bmr',id:'bmr'})};
    await call(recent,visit);
    await call(recent,visit);
    assert.deepEqual((await call(recent)).data.items,[{kind:'bmr',id:'bmr',label:'QA Venture'}]);
    assert.deepEqual((await call(recent,undefined,{...identity,operator_id:'physician-b'})).data.items,[]);
    await assert.rejects(call(recent,undefined,{...identity,role:'clinician'}),{code:'GV_AUTH_FORBIDDEN'});
  }finally{db.close();}
});

test('QA handoff uses the authenticated adapter and leaves shared booking behavior intact',()=>{
  const baseline=read('index.html'),qa=read('day5-customer-care-routing.js'),chart=read('day4-galvichart-browser.js');
  assert.doesNotMatch(baseline,/requestClinic/);
  assert.match(qa,/document\.addEventListener\('click',openGalviClinicHandoff,true\)/);
  assert.match(qa,/await chart\.requestClinic\(\)[\s\S]*booking\.location\.replace/);
  assert.match(qa,/#book-galviclinic,#galvipath-book-galviclinic,#galvichart-book-galviclinic/);
  assert.match(chart,/clinicHandoffEnabled[\s\S]*button\.id='galvichart-book-galviclinic'/);
  const request=chart.slice(chart.indexOf('async requestClinic()'),chart.indexOf('      checkIn,'));
  assert.match(request,/await context\(\)/);
  assert.match(request,/schedule_galviclinic/);
  assert.doesNotMatch(request,/bmr_id|context_id/);
});
