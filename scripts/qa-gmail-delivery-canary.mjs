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
  if(count(`SELECT COUNT(*) n FROM gv1_founders WHERE lower(email)=${q(recipient)} OR founder_id=${q(founder)}`) || count(`SELECT COUNT(*) n FROM founders WHERE lower(email)=${q(recipient)}`) || count(`SELECT COUNT(*) n FROM gv1_customer_accounts WHERE email_normalized=${q(recipient)}`))throw Error('Existing identity or prior fixture: no email sent');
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
  sql(`INSERT INTO gv1_founders(founder_id,first_name,last_name,email,created_at,updated_at) VALUES(${q(founder)},'QA','Delivery Canary',${q(recipient)},${t},${t});
  INSERT INTO gv1_ventures(venture_id,venture_name,created_at,updated_at) VALUES(${q(venture)},'QA Delivery Canary',${t},${t});
  INSERT INTO gv1_founder_venture_roles(founder_id,venture_id,role_code,is_primary,created_at,updated_at) VALUES(${q(founder)},${q(venture)},'founder',1,${t},${t});
  INSERT INTO gv1_business_medical_records(bmr_id,venture_id,opened_at,created_at,updated_at) VALUES(${q(bmr)},${q(venture)},${t},${t},${t});
  INSERT INTO gv1_principal_contexts(context_id,founder_id,lifecycle_state,record_mode,venture_id,bmr_id,client_request_id,created_at,updated_at) VALUES(${q('ctx_'+fixture)},${q(founder)},'founder','principal_plus_venture',${q(venture)},${q(bmr)},${q(fixture)},${t},${t});
  INSERT INTO gv1_treatment_plans(treatment_plan_id,bmr_id,name,status,created_at,updated_at) VALUES(${q(plan)},${q(bmr)},'QA synthetic plan','active',${t},${t});
  INSERT INTO sessions(session_id,created_at,updated_at,last_seen_at,source) VALUES(${q(session)},${t},${t},${t},'qa_email_canary');
  INSERT INTO founders(founder_id,session_id,first_name,last_name,email,created_at,updated_at) VALUES(${q(founder)},${q(session)},'QA','Delivery Canary',${q(recipient)},${t},${t});
  INSERT INTO ventures(venture_id,session_id,founder_id,venture_name,created_at,updated_at) VALUES(${q(venture)},${q(session)},${q(founder)},'QA Delivery Canary',${t},${t});
  INSERT INTO entitlements(entitlement_id,session_id,product,entitlement_status,source,updated_at) VALUES(${q('ent_'+fixture)},${q(session)},'GalviShot','test_override','qa_email_canary',${t});`);
  const issued=await request('/api/v1/day7/clinician/business-medical-records/'+bmr+'/customer-access-invite',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json','Idempotency-Key':fixture},body:'{}'});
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
