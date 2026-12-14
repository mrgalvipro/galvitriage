import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { handleGalviLab, validateFile } from '../worker/routes/galvilab.js';

const migration=readFileSync(new URL('../migrations/day1/0902_galvilab_intake.sql',import.meta.url),'utf8');
const sha=x=>createHash('sha256').update(x).digest('base64url');
const scope='/api/v1/operator/galvilab/bmr_one';
const bytes=new Uint8Array([37,80,68,70,45,49,46,55,10]); // Synthetic header only; scanner stub is test-only.
function fixture(){
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE gv1_business_medical_records(bmr_id TEXT PRIMARY KEY);
  CREATE TABLE gv1_galvirx(rx_id TEXT PRIMARY KEY,bmr_id TEXT,customer_visible INTEGER,status TEXT);
  CREATE TABLE gv1_galviaudit_orders(audit_order_id TEXT PRIMARY KEY,bmr_id TEXT);
  CREATE TABLE gv1_evidence_items(evidence_id TEXT PRIMARY KEY,bmr_id,evidence_type,source_product,source_reference,content_json,evidence_version,created_at,evidence_group_id,version_no,source_type,source_ref,value_type,value_text,status,consent_status,source_actor_type,source_actor_id,captured_at,content_hash,updated_at);
  CREATE TABLE gv1_evidence_relationships(relationship_id PRIMARY KEY,from_evidence_id,to_evidence_id,relationship_type,created_at,rationale);
  CREATE TABLE gv8_operator_credentials(credential_id PRIMARY KEY,operator_id,email_normalized,display_name,role,status);
  CREATE TABLE gv8_operator_sessions(session_hash PRIMARY KEY,operator_id,credential_id,expires_at,revoked_at);
  CREATE TABLE gv8_customer_360_grants(operator_id,journey_path,record_id,revoked_at,granted_at,expires_at);
  INSERT INTO gv1_business_medical_records VALUES('bmr_one'),('bmr_two');
  INSERT INTO gv1_galvirx VALUES('rx_one','bmr_one',1,'active'),('rx_two','bmr_two',1,'active');
  INSERT INTO gv1_evidence_items(evidence_id,bmr_id,status) VALUES('evi_claim','bmr_one','accepted'),('evi_other','bmr_two','accepted');
  INSERT INTO gv8_operator_credentials VALUES('cred_one','physician_one','p@example.test','Physician','business_physician','active'),('cred_two','clinician_two','c@example.test','Clinician','galviclinician','active');
  INSERT INTO gv8_operator_sessions VALUES('${sha('doctor-token')}','physician_one','cred_one','2099-01-01',NULL),('${sha('clinician-token')}','clinician_two','cred_two','2099-01-01',NULL);
  INSERT INTO gv8_customer_360_grants VALUES('clinician_two','operating','bmr_one',NULL,'2020-01-01',NULL);`);
  sqlite.exec(migration);sqlite.exec(migration);
  const db={prepare(sql){const stmt=sqlite.prepare(sql);return {bind(...args){return {first:async()=>stmt.get(...args)||null,all:async()=>({results:stmt.all(...args)}),run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})};}};},async batch(stmts){sqlite.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.run());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
  const objects=new Map(),bucket={async put(key,body,opt){if(objects.has(key))return null;objects.set(key,{size:body.length,customMetadata:opt.customMetadata,bytes:body.slice()});return {};},async head(key){return objects.get(key)||null;},async get(key){const found=objects.get(key);return found?{...found,body:found.bytes}:null;}};
  const env={ENVIRONMENT:'qa',ALLOWED_ORIGINS:'https://qa.example.test',DB:db,GALVILAB_ENABLED:'true',GALVILAB_UPLOAD_ENABLED:'true',GALVILAB_FILES:bucket,GALVILAB_SCANNER:{fetch:async(u,r)=>Response.json({sha256:r.headers['X-Galvi-SHA256'],verdict:'clean'})}};
  async function call(path=scope,{method='GET',data,key='test-key',token='doctor-token',origin='https://qa.example.test',kind='clinician'}={}){
    const h={Origin:origin,'Idempotency-Key':key};if(token)h.Cookie='gv8_session='+token;let body=data;if(data&&!(data instanceof FormData)){h['Content-Type']='application/json';body=JSON.stringify(data);}
    const resp=await handleGalviLab(new Request('https://qa.example.test'+path,{method,headers:h,body}),env,{},kind);const content=resp.headers.get('Content-Type');return {status:resp.status,headers:resp.headers,data:content?.includes('json')?await resp.json():await resp.arrayBuffer()};
  }
  return {sqlite,env,objects,call};
}
function multipart(name='report.pdf',data=bytes){const fd=new FormData();fd.append('file',new Blob([data]),name);return fd;}
const submission={title:'Sales performance',category:'Sales and acquisition',summary:'Reported growth',source_ref:'Sales report',reporting_period:'Last week',consent:true,rx_id:'rx_one'};

test('GalviLab disabled, origin denied and spoofed clinician/customer access fail closed',async()=>{
  const {env,call}=fixture();assert.equal((await call(scope,{token:null})).status,401);assert.equal((await call(scope,{origin:'https://evil.example'})).status,403);
  assert.equal((await call('/api/v1/operator/galvilab/bmr_two',{token:'clinician-token'})).status,403);
  assert.equal((await call('/api/v1/galvilab/customer',{kind:'customer',token:null})).status,401);env.GALVILAB_ENABLED='false';assert.equal((await call(scope)).status,404);
});
test('request, submission and Rx/claim lineage are scoped and idempotent',async()=>{
  const {call,sqlite}=fixture();const q=await call(scope+'/requests',{method:'POST',data:{title:'Sales report',question:'Confirm reported growth'},key:'request-key'});assert.equal(q.status,201);const rid=q.data.data.request_id;
  const data={...submission,request_id:rid,clarification_ref:'evi_claim'};
  const a=await call(scope+'/submissions',{method:'POST',data,key:'submit-key'});assert.equal(a.status,201);const b=await call(scope+'/submissions',{method:'POST',data,key:'submit-key'});assert.equal(a.data.data.submission_id,b.data.data.submission_id);
  assert.equal((await call(scope+'/submissions',{method:'POST',data:{...data,title:'Different'},key:'submit-key'})).status,409);
  assert.equal((await call(scope+'/submissions',{method:'POST',data:{...data,rx_id:'rx_two'},key:'cross-rx'})).status,404);
  assert.equal((await call(scope+'/submissions',{method:'POST',data:{...data,clarification_ref:'evi_other'},key:'cross-claim'})).status,404);
  const l=await call();assert.equal(l.data.data.requests[0].status,'submitted');assert.equal(l.data.data.submissions[0].status,'awaiting_review');assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM gv1_evidence_items').get().n,2);
});
test('file signature validation and scanner absence fail closed; no uploaded document is silently verified',async()=>{
  const {env,call,objects}=fixture();assert.equal(validateFile('report.pdf',bytes),'application/pdf');assert.throws(()=>validateFile('report.png',bytes));assert.throws(()=>validateFile('script.exe',bytes));assert.throws(()=>validateFile('../report.pdf',bytes));
  const s=await call(scope+'/submissions',{method:'POST',data:submission,key:'s-key'}),id=s.data.data.submission_id;env.GALVILAB_SCANNER=null;
  assert.equal((await call(scope+'/submissions/'+id+'/files',{method:'POST',data:multipart(),key:'file-key'})).status,503);assert.equal(objects.size,0);assert.equal((await call()).data.data.uploads_available,false);
});
test('private original, quarantine and verification are governed, idempotent, and record-scoped',async()=>{
  const {env,call,sqlite,objects}=fixture();const s=await call(scope+'/submissions',{method:'POST',data:{...submission,clarification_ref:'evi_claim'},key:'s-key'}),id=s.data.data.submission_id;
  env.GALVILAB_SCANNER.fetch=async()=>new Response(null,{status:503});const file=await call(scope+'/submissions/'+id+'/files',{method:'POST',data:multipart(),key:'file-key'});assert.equal(file.status,201);assert.equal(file.data.data.scan_state,'quarantined');const fid=file.data.data.file_id;assert.equal((await call(scope+'/files/'+fid)).status,404);
  env.GALVILAB_SCANNER.fetch=async(u,r)=>Response.json({sha256:r.headers['X-Galvi-SHA256'],verdict:'clean'});const retried=await call(scope+'/submissions/'+id+'/files',{method:'POST',data:multipart(),key:'file-key'});assert.equal(retried.data.data.file_id,fid);assert.equal(retried.data.data.scan_state,'available');assert.equal(objects.size,1);
  const download=await call(scope+'/files/'+fid);assert.equal(download.status,200);assert.deepEqual(new Uint8Array(download.data),bytes);assert.match(download.headers.get('Content-Disposition'),/^attachment/);assert.equal(download.headers.get('Cache-Control'),'private, no-store');assert.equal((await call('/api/v1/operator/galvilab/bmr_two/files/'+fid)).status,404);
  const review={decision:'supports',file_id:fid,claim_ref:'evi_claim',metric:'Units sold',observed_value:'203',unit:'units',reporting_period:'Last week',source_locator:'Page 1',patient_summary:'Report supports the documented count.'};
  assert.equal((await call(scope+'/submissions/'+id+'/reviews',{method:'POST',data:{...review,file_id:''},key:'bad-review'})).status,422);
  assert.equal((await call(scope+'/submissions/'+id+'/reviews',{method:'POST',data:review,key:'forbidden-review',token:'clinician-token'})).status,403);
  const accepted=await call(scope+'/submissions/'+id+'/reviews',{method:'POST',data:review,key:'review-key'});assert.equal(accepted.status,201,JSON.stringify(accepted.data));assert.equal(accepted.data.data.reassessment_required,true);const ev=sqlite.prepare('SELECT content_json,status FROM gv1_evidence_items WHERE evidence_id=?').get(accepted.data.data.evidence_id);assert.equal(ev.status,'accepted');assert.equal(JSON.parse(ev.content_json).validation_status,'verified');assert.equal(sqlite.prepare('SELECT relationship_type FROM gv1_evidence_relationships').get().relationship_type,'supports');
  assert.equal((await call(scope+'/submissions/'+id+'/reviews',{method:'POST',data:review,key:'review-key'})).data.data.evidence_id,accepted.data.data.evidence_id);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM gv1_galvilab_reviews').get().n,1);
  assert.throws(()=>sqlite.exec("UPDATE gv1_galvilab_reviews SET decision='contradicts'"));const l=await call();assert.equal(l.data.data.submissions[0].status,'reviewed');assert.equal(JSON.stringify(l.data).includes('object_key'),false);
});
