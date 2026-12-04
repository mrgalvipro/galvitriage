import page from './production-customer-access-page.js';
import {probeGmailOAuth,sendPatientAccessEmail} from './domain/gmail-patient-notification.js';
import {requireClinicianIdentity} from './auth/operator-identity.js';
const root='/access/canary', id='production-email-canary-v1', principal='synthetic-release-principal', bmr='synthetic-release-bhr';
const now=()=>new Date().toISOString(), random=p=>p+crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function passwordHash(password,salt){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:100000},k,256));}
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const response=(data,status=200)=>new Response(JSON.stringify(status<400?{success:true,status:'ok',data}:{success:false,error:{code:'CANARY_DENIED',message:'Controlled verification unavailable or credentials invalid.'}}),{status,headers:{...headers,'Content-Type':'application/json'}});
const sessionData=token=>({access_token:token,principal_id:principal,bmr_id:bmr,legacy_session_id:'synthetic-release-session',galvichart_open_allowed:true});
export async function productionEmailCanary(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(env.ENVIRONMENT!=='production'||!path.startsWith(root))return response(null,404);
 if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return response(null,403);
 if(path===root&&request.method==='GET')return new Response(page.replace('GALVICARE — SECURE CUSTOMER ACCESS','GALVICARE — CONTROLLED PRODUCTION TEST ONLY').replaceAll('/api/v1/day7/customer-access/',root+'/').replaceAll("'/access/chart'","'"+root+"/chart'").replace('<div id="login-email" hidden>','<div id="invite-recovery" hidden><label for="invite-link">First-time access: paste the complete invitation link from your email</label><input id="invite-link" type="text" autocomplete="off" spellcheck="false"><button type="button" id="use-invite">Use invitation link</button></div><div id="login-email" hidden>').replace("form.querySelector('button')","form.querySelector('button:not([type=button])')").replace("history.replaceState(null,'',location.pathname);","").replace("token='';document.getElementById('login-email').hidden=false;","token='';document.getElementById('invite-recovery').hidden=false;document.getElementById('login-email').hidden=false;").replace("async function post(path,body,headers={})",`document.getElementById('use-invite').addEventListener('click',()=>{const field=document.getElementById('invite-link');try{const u=new URL(field.value.trim().replace(/\\s+/g,''));const t=new URLSearchParams(u.hash.slice(1)).get('galviaccess');if(u.origin!==location.origin||u.pathname!==location.pathname||!/^gva1_[a-f0-9]{64}$/.test(t))throw Error();token=t;field.value='';document.getElementById('invite-recovery').hidden=true;document.getElementById('login-email').hidden=true;email.required=false;password.minLength=12;password.autocomplete='new-password';document.getElementById('password-label').textContent='Create a new production test password (at least 12 characters)';button.textContent='Open my GalviChart update';status.textContent='Invitation loaded. Create your production test password.';}catch{status.textContent='Paste the complete production invitation link from your email.';}});if(token){password.autocomplete='new-password';document.getElementById('password-label').textContent='Create a new production test password (at least 12 characters)';}async function post(path,body,headers={})`).replace("password.value='';const p=await post","password.value='';history.replaceState(null,'',location.pathname);const p=await post"),{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
 if(request.method!=='POST')return response(null,405);
 const db=env.DB,first=(sql,...args)=>db.prepare(sql).bind(...args).first(),run=(sql,...args)=>db.prepare(sql).bind(...args).run();
 try{
  if(path===root+'/issue'){
   let identity;try{identity=await requireClinicianIdentity(request,env)}catch{return response(null,401)}
   if(identity.role!=='business_physician')return response(null,403);
   const r=await first('SELECT recipient,expires_at,issued_at FROM gv_release_email_canary WHERE id=?',id);
   if(!r||r.issued_at||r.expires_at<=now())return response(null,409);
   if(await first('SELECT 1 FROM gv1_founders WHERE lower(email)=lower(?)',r.recipient)||await first('SELECT 1 FROM gv1_customer_accounts WHERE email_normalized=lower(?)',r.recipient)||await first('SELECT 1 FROM founders WHERE lower(email)=lower(?)',r.recipient))return response(null,409);
   const readiness=await probeGmailOAuth(env);if(!readiness.oauth_ready||!readiness.send_scope_confirmed)return response(null,503);
   const token=random('gva1_'),claim=await run('UPDATE gv_release_email_canary SET invite_hash=?,issued_at=? WHERE id=? AND issued_at IS NULL AND expires_at>?',await digest(token),now(),id,now());
   if(claim.meta.changes!==1)return response(null,409);
   const n=await sendPatientAccessEmail(env,r.recipient,url.origin+root+'#galviaccess='+token);
   await run('UPDATE gv_release_email_canary SET delivery_status=? WHERE id=?',n.status,id);
   return response({notification:n,synthetic:true},n.status==='accepted'?201:503);
  }
  const r=await first('SELECT * FROM gv_release_email_canary WHERE id=?',id);
  if(!r||!r.issued_at||r.expires_at<=now()||r.delivery_status!=='accepted')return response(null,401);
  if(path===root+'/chart'){
   const token=request.headers.get('X-Galvi-Customer-Access')||'';
   if(!/^gvs1_[a-f0-9]{64}$/.test(token)||await digest(token)!==r.session_hash)return response(null,401);
   return response({activated:true,principal_id:principal,bmr_id:bmr,sections:{overview:{status:'Synthetic production release canary — not a real customer or diagnosis'},care_plan:{status:'Not applicable — no commercial entitlement'},evidence:{scope:'Email invitation, password verification and isolated chart only'}}});
  }
  if(![root+'/activate',root+'/login'].includes(path))return response(null,404);
  if(r.failed_attempts>=5)return response(null,429);
  const body=await request.json(),password=typeof body.password==='string'?body.password:'';
  if(password.length<12||password.length>128)return response(null,422);
  const token=random('gvs1_'),sessionHash=await digest(token);
  if(path===root+'/activate'){
   if(r.consumed_at||typeof body.invite_token!=='string'||!/^gva1_[a-f0-9]{64}$/.test(body.invite_token)||await digest(body.invite_token)!==r.invite_hash)return response(null,401);
   const salt=random('salt_'),hash=await passwordHash(password,salt);
   const result=await run('UPDATE gv_release_email_canary SET consumed_at=?,password_salt=?,password_hash=?,session_hash=?,failed_attempts=0 WHERE id=? AND consumed_at IS NULL AND expires_at>?',now(),salt,hash,sessionHash,id,now());
   if(result.meta.changes!==1)return response(null,409);
  }else{
   if(!r.consumed_at||typeof body.email!=='string'||body.email.trim().toLowerCase()!==r.recipient.toLowerCase())return response(null,401);
   if(await passwordHash(password,r.password_salt)!==r.password_hash){await run('UPDATE gv_release_email_canary SET failed_attempts=failed_attempts+1 WHERE id=?',id);return response(null,401);}
   const result=await run('UPDATE gv_release_email_canary SET session_hash=?,failed_attempts=0 WHERE id=? AND expires_at>? AND failed_attempts<5',sessionHash,id,now());if(result.meta.changes!==1)return response(null,401);
  }
  return response(sessionData(token));
 }catch{return response(null,503)}
}
