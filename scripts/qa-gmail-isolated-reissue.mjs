// QA-only, single authorized delivery to a synthetic record. Enroll a fixture physician
// using the existing invitation flow, then revoke the fixture's access.
import { randomBytes, createHash, randomUUID, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const config=JSON.parse(readFileSync('wrangler.day8.json','utf8'));
if(config.name!=='galvivault-day8-qa'||config.vars.ENVIRONMENT!=='qa'||config.d1_databases.find(x=>x.binding==='DB')?.database_name!=='galvivault-0-5-qa')throw Error('QA target mismatch');
const base='https://galvivault-day8-qa.mrgalvipro.workers.dev';
const suffix=randomUUID().replaceAll('-',''), id='op_qa_gmail_probe_'+suffix, cred='cred_qa_gmail_probe_'+suffix,email='gmail-probe+'+suffix+'@example.invalid';
const invite=randomBytes(32).toString('base64url'), hash=createHash('sha256').update(invite).digest('base64url');
const now=new Date().toISOString(),expiry=new Date(Date.now()+300000).toISOString();
const quote=v=>"'"+String(v).replaceAll("'","''")+"'";
function sql(statement) {
  const r=spawnSync('npx',['--yes','wrangler@4.120.0','d1','execute','DB','--remote','--config','wrangler.day8.json','--command',statement,'--json'],{encoding:'utf8'});
  if(r.status!==0) throw Error('QA fixture D1 operation failed');
  return JSON.parse(r.stdout);
}
async function request(path,options={}) {return fetch(base+path,{...options,signal:AbortSignal.timeout(15000),redirect:'error'});}
const recipient='kblack723@yahoo.com', fixture='qa_delivery_20261204', founder='fnd_'+fixture, venture='ven_'+fixture, bmr='bmr_'+fixture, session='gt_'+fixture, plan='tp_'+fixture;
const q=quote, t=q(now);
function count(statement){return Number(sql(statement)[0].results[0].n);}
let cookie='';
try {
  if(count(`SELECT COUNT(*) n FROM gv1_founders WHERE founder_id=${q(founder)} AND lower(email)=${q(recipient)} AND first_name='QA' AND last_name='Delivery Canary'`)!==1 || count(`SELECT COUNT(*) n FROM gv1_customer_accounts WHERE principal_id=${q(founder)} OR email_normalized=${q(recipient)}`)!==0 || count(`SELECT COUNT(*) n FROM gv1_customer_login_invites WHERE bmr_id=${q(bmr)} AND revoked_at IS NOT NULL AND consumed_at IS NULL AND client_request_id=${q(fixture)}`)!==1 || count(`SELECT COUNT(*) n FROM gv1_customer_login_invites WHERE bmr_id=${q(bmr)} AND client_request_id='qa_delivery_20261204_retry'`)!==0)throw Error('Fixture identity or previous invitation state mismatch; no email sent');
  const frontend='https://galvicare-0-5-qa.mrgalvipro.workers.dev';
  for(let n=0;n<30;n++){const r=await fetch(frontend+'/access',{cache:'no-store'});if(r.ok&&(await r.text()).includes('No previous browser session will be used.'))break;if(n===29)throw Error('Isolated QA frontend not deployed');await new Promise(r=>setTimeout(r,5000));}
  const denied=await request('/api/v1/day7/clinician/gmail-oauth-readiness');
  if(denied.status!==401)throw Error('Unauthenticated OAuth probe must fail closed');
  sql(`INSERT INTO gv8_operator_invitations(invitation_hash,operator_id,email_normalized,display_name,role,expires_at,used_at,created_at,created_by) VALUES(${[hash,id,email,'QA Gmail OAuth canary','business_physician',expiry].map(quote).join(',')},NULL,${quote(now)},'qa_email_canary')`);
  const keys=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const enrollment=await request('/api/v1/operator/auth/enroll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,enrollment_token:invite,credential_id:cred,public_jwk:await webcrypto.subtle.exportKey('jwk',keys.publicKey)})});
  if(enrollment.status!==201)throw Error('QA fixture enrollment failed: HTTP '+enrollment.status);
  cookie=(enrollment.headers.get('set-cookie')||'').split(';')[0];
  if(!cookie.startsWith('gv8_session='))throw Error('QA fixture session missing');
  const response=await request('/api/v1/day7/clinician/gmail-oauth-readiness',{headers:{Cookie:cookie}});
  if(!response.ok)throw Error('Authenticated QA Gmail probe failed: HTTP '+response.status);
  const data=(await response.json()).data;
  const result={configured:data?.configured===true,oauth_ready:data?.oauth_ready===true,send_scope_confirmed:data?.send_scope_confirmed===true,status:data?.status,provider_status:data?.provider_status,provider_error:data?.provider_error,email_sent:false};
  console.log(JSON.stringify(result));
  if(!result.configured||!result.oauth_ready||!result.send_scope_confirmed)throw Error('Gmail OAuth or Gmail sending scope not verified');
  // These are explicitly synthetic QA-only test projection records, not actual customer consent or clinical advice.
  sql(`INSERT OR IGNORE INTO gv1_consent_events(consent_id,founder_id,bmr_id,purpose,policy_version,status,actor_type,actor_id,effective_at,recorded_at,client_request_id,source,metadata_json) VALUES('consent_qa_delivery_fixture',${q(founder)},${q(bmr)},'care_processing','qa_fixture_only','granted','qa_fixture','qa_email_canary',${t},${t},'consent_qa_delivery_fixture','qa_synthetic_fixture','{"synthetic":true}');
  INSERT OR IGNORE INTO gv1_day3_ai_generations(generation_id,context_id,founder_id,bmr_id,task,request_fingerprint,provider,prompt_version,schema_version,rules_version,protocol_version,evidence_bundle_hash,deterministic_context_hash,validation_status,approval_status,customer_projection,correlation_id,created_at,completed_at) VALUES('gen_qa_delivery_fixture',${q('ctx_'+fixture)},${q(founder)},${q(bmr)},'explain_findings','qa_delivery_fixture_projection','qa_synthetic_fixture','qa_fixture','qa_fixture','qa_fixture','qa_fixture','qa_fixture','qa_fixture','accepted','not_required',1,'qa_delivery_fixture',${t},${t});
  INSERT OR IGNORE INTO gv1_day3_governed_artifacts(artifact_id,generation_id,context_id,founder_id,bmr_id,task,product,artifact_json,generation_source,validation_status,approval_status,customer_projection,request_fingerprint,prompt_version,schema_version,rules_version,protocol_version,created_at) VALUES('art_qa_delivery_fixture','gen_qa_delivery_fixture',${q('ctx_'+fixture)},${q(founder)},${q(bmr)},'explain_findings','GalviShot','{"findings":[{"statement":"Synthetic QA chart — not a business diagnosis or actual care recommendation"}]}','clinician','accepted','not_required',1,'qa_delivery_fixture_projection','qa_fixture','qa_fixture','qa_fixture','qa_fixture',${t});`);
  const projected=await fetch('https://galvivault-p0-day1-qa.mrgalvipro.workers.dev/api/v1/day4/chart',{method:'POST',headers:{'Content-Type':'application/json','X-Galvi-Day3-Session':session},body:'{}'});
  const projection=await projected.json(),d=projection?.data;
  console.log(JSON.stringify({chart_http:projected.status,chart_activated:d?.activated===true,same_record:d?.principal_id===founder&&d?.bmr_id===bmr}));
  if(!projected.ok||projection.status!=='ok'||d?.activated!==true||d?.principal_id!==founder||d?.bmr_id!==bmr)throw Error('Synthetic chart projection preflight failed; no email sent');
  const issued=await request('/api/v1/day7/clinician/business-medical-records/'+bmr+'/customer-access-invite',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json','Idempotency-Key':'qa_delivery_20261204_retry'},body:'{}'});
  const body=await issued.json(); const n=body?.data?.notification;
  console.log(JSON.stringify({invite_http:issued.status,notification_status:n?.status,provider_status:n?.provider_status,expires_at:body?.data?.expires_at,error_code:body?.error?.code}));
  if(issued.status!==201||n?.status!=='accepted')throw Error('Actual Gmail delivery not accepted; do not retry blindly');
  console.log('Gmail accepted one real invitation; recipient must redeem from inbox. No activation URL logged.');
}finally{
  if(cookie)try{await request('/api/v1/operator/auth/logout',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:'{}'});}catch{}
  const ts=quote(new Date().toISOString());
  sql(`UPDATE gv8_operator_sessions SET revoked_at=${ts} WHERE operator_id=${quote(id)} AND credential_id=${quote(cred)} AND revoked_at IS NULL; UPDATE gv8_operator_credentials SET status='disabled',updated_at=${ts} WHERE operator_id=${quote(id)} AND credential_id=${quote(cred)}; UPDATE gv8_operator_invitations SET expires_at=${ts} WHERE invitation_hash=${quote(hash)} AND operator_id=${quote(id)}`);
  console.log('QA operator canary revoked; synthetic customer fixture retained for recipient activation.');
}
