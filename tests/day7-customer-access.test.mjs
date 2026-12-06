import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');

test('returning customer access is additive, hashed, queue-scoped, and same-record only',()=>{
  const sql=read('migrations/day1/0700_day7_release_membership.sql');
  const svc=read('worker/domain/day7-customer-access-service.js');
  for(const table of ['gv1_customer_accounts','gv1_customer_login_invites','gv1_customer_login_sessions'])assert.match(sql,new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  assert.match(sql,/password_salt TEXT NOT NULL/);assert.match(sql,/password_hash TEXT NOT NULL/);assert.doesNotMatch(sql,/password TEXT|plaintext_password/i);
  for(const marker of ['PBKDF2','SHA-256','WORKER_PBKDF2_MAX_ITERATIONS=100000','PASSWORD_ITERATIONS=100000','PASSWORD_VERSION=2','MAX_FAILED_ATTEMPTS=5','membership_recommended','active_membership','membership_reassessment','GalviShot','legacy_session_id','manual_repair:\'NO\''])assert.ok(svc.includes(marker),marker);
  assert.match(svc,/Customer GalviChart access opens only when Business Physician care is waiting or Continuous Care is active/);
  assert.match(svc,/There is no current Business Physician update waiting\. Complete GalviTriage to begin a new care event/);
  assert.match(svc,/More than one Business Health Record has an active care item/);
  assert.doesNotMatch(svc,/localStorage|document\.|window\./);
});

test('Cloudflare Worker password KDF stays within the deployed runtime cap and is readiness-probed before Human E2E',()=>{
  const svc=read('worker/domain/day7-customer-access-service.js');
  assert.match(svc,/const WORKER_PBKDF2_MAX_ITERATIONS=100000/);
  assert.match(svc,/const PASSWORD_ITERATIONS=100000/);
  assert.doesNotMatch(svc,/^const PASSWORD_ITERATIONS=210000;/m);
  assert.match(svc,/passwordKdfSelfTest/);
  assert.match(svc,/const kdfRuntimeReady=await passwordKdfSelfTest\(\)/);
  assert.match(svc,/ready:tables\.length===3&&kdfRuntimeReady/);
  assert.match(svc,/kdf_runtime_ready:kdfRuntimeReady/);
  assert.match(svc,/worker_pbkdf2_max_iterations:WORKER_PBKDF2_MAX_ITERATIONS/);
  assert.match(svc,/password_kdf_version:PASSWORD_VERSION/);
  assert.match(svc,/encoded\.iterations,encoded\.version/);
});

test('customer access audit SQL has exact gv1_audit_log value arity',()=>{
  const svc=read('worker/domain/day7-customer-access-service.js');
  assert.match(svc,/VALUES \(\?,\?,\?,\?,NULL,NULL,\?,'day7-customer-access',\?,\?,\?,\?,\?,\?\)/);
  assert.doesNotMatch(svc,/VALUES \(\?,\?,\?,\?,NULL,NULL,\?,'day7-customer-access',\?,\?,\?,\?,\?,\?,\?\)/);
});

test('GalviCare QA exposes login beneath intake without turning login into a new GalviTriage event',()=>{
  const ui=read('qa-frontend-worker.js');
  for(const marker of ['Returning Patient? Log in to GalviCare','Log in & View GalviChart','customer-access/login','customer-access/activate','persistSessionId','GalviChartDay4.open','If no care item is waiting, begin a new GalviTriage visit below'])assert.ok(ui.includes(marker),marker);
  assert.match(ui,/input\[name="consent"\]/);
  assert.doesNotMatch(ui,/STRIPE_SECRET_KEY|HUBSPOT_PRIVATE_APP_TOKEN|password_hash|password_salt/);
});

test('returning patient invite hash is parsed without consuming the GalviTriage fragment marker',()=>{
  const ui=read('qa-frontend-worker.js');
  assert.match(ui,/match=raw\.match\(\/\(\?:\^\|&\)galviaccess=\(\[\^&\]\+\)\/\)/);
  assert.match(ui,/decodeURIComponent\(match\[1\]\)/);
  assert.doesNotMatch(ui,/new URLSearchParams\(raw\.replace\(\/\^galvitriage&\?\//);
});

test('customer activation is retry-safe and fail-closed across staged D1 commit with automatic compensation',()=>{
  const svc=read('worker/domain/day7-customer-access-service.js');
  for(const marker of [
    'resolveAccount','ensureActivationAccount','prepareSession','revokeUnreturnedSession',
    'GV_CUSTOMER_ACCOUNT_IDENTITY_CONFLICT','GV_CUSTOMER_ACCOUNT_LOOKUP_FAILED',
    'GV_CUSTOMER_ACCOUNT_BOOTSTRAP_FAILED','GV_CUSTOMER_PASSWORD_DERIVATION_FAILED',
    'GV_CUSTOMER_SESSION_LINEAGE_LOOKUP_FAILED','GV_CUSTOMER_ACTIVATION_PREPARE_FAILED',
    'GV_CUSTOMER_ACTIVATION_WRITE_FAILED','activation_session_commit','activation_finalize',
    'automatic_compensation','staged_fail_closed_session_then_atomic_credential_invite_audit_with_compensation'
  ])assert.ok(svc.includes(marker),marker);
  assert.match(svc,/await env\.DB\.prepare\(`INSERT INTO gv1_customer_accounts[\s\S]*?\.run\(\)/);
  assert.match(svc,/const raced=await resolveAccount/);
  assert.match(svc,/await env\.DB\.batch\(\[sessionState\.insert,sessionState\.audit\]\)/);
  assert.match(svc,/UPDATE gv1_customer_login_invites SET consumed_at=\?/);
  assert.match(svc,/const compensated=await revokeUnreturnedSession/);
  assert.match(svc,/Your invitation remains retryable/);
  assert.match(svc,/manual_repair:'NO'/);
  assert.doesNotMatch(svc,/if\(accountState\.insert\)statements\.push\(accountState\.insert\)/);
});

test('secure invitation establishes the verifier used by later plain-URL returning login even when the canonical account already exists',()=>{
  const svc=read('worker/domain/day7-customer-access-service.js');
  assert.match(svc,/if\(state\.account\)\{[\s\S]*?const credential=await encodePassword\(password\);[\s\S]*?credential_refresh:credential/);
  assert.match(svc,/UPDATE gv1_customer_accounts SET password_salt=\?,password_hash=\?,password_iterations=\?,password_version=\?/);
  assert.match(svc,/credential_established:true/);
  assert.match(svc,/const ok=await verifyPassword\(password,account\)/);
  assert.match(svc,/activation_write_contract:'staged_fail_closed_session_then_atomic_credential_invite_audit_with_compensation'/);
});

test('consumed invitation recovery requires password authentication and exact original principal/BMR scope',()=>{
  const wrapper=read('worker/day7-customer-entry.js');
  for(const marker of [
    'recoverConsumedInvite','GV_CUSTOMER_ACCESS_INVITE_EXPIRED','INVITE_SCOPE',
    'consumed_at','revoked_at','expires_at','loginCustomerAccess','activation_replay',
    'consumed_invite_authenticated_recovery',"manual_repair:'NO'"
  ])assert.ok(wrapper.includes(marker),marker);
  assert.match(wrapper,/if\(!invite\?\.consumed_at\|\|invite\.revoked_at\|\|!invite\.expires_at\|\|Date\.parse\(invite\.expires_at\)<=Date\.now\(\)\)throw originalError/);
  assert.match(wrapper,/loginCustomerAccess\(env,ctx,\{email:principal\.email,password:input\?\.password\}\)/);
  assert.match(wrapper,/data\?\.principal_id!==invite\.principal_id\|\|data\?\.bmr_id!==invite\.bmr_id/);
  assert.match(wrapper,/GV_CUSTOMER_ACCESS_SCOPE_MISMATCH/);
  assert.doesNotMatch(wrapper,/UPDATE gv1_customer_login_invites|UPDATE gv1_customer_accounts|DELETE FROM/);
});

test('Business Physician can issue a patient GalviChart update without activating Membership',()=>{
  const wrapper=read('worker/day8-day7-entry.js'),ui=read('clinician-portal/day7-customer-access.js');
  assert.match(wrapper,/requireClinicianIdentity/);assert.match(wrapper,/identity\.role!==\'business_physician\'/);assert.match(wrapper,/customer-access-invite/);assert.match(wrapper,/day8Day6Worker\.fetch/);
  assert.match(ui,/Send \/ Generate Patient Login Link/);assert.match(ui,/customer-access-invite/);assert.match(ui,/GalviVault stores only its hash/);
  assert.doesNotMatch(ui,/membership-payment-return|membership\/start|STRIPE_SECRET_KEY|api\.stripe\.com/);
});

test('clinician invite response exposes the canonical returning-patient login email only to the authenticated Business Physician workflow',()=>{
  const svc=read('worker/domain/day7-customer-access-service.js'),ui=read('clinician-portal/day7-customer-access.js'),wrapper=read('worker/day8-day7-entry.js');
  assert.match(svc,/const loginEmail=lower\(queue\.canonical\.email\)/);
  assert.match(svc,/GV_CUSTOMER_LOGIN_EMAIL_MISSING/);
  assert.match(svc,/login_email:loginEmail/);
  assert.match(svc,/email:loginEmail\.replace/);
  assert.match(ui,/Returning-patient login email:/);
  assert.match(ui,/data\.login_email/);
  assert.match(ui,/Copy Login Email/);
  assert.match(ui,/same canonical email shown above with the password created during first-login activation/);
  assert.match(wrapper,/requireClinicianIdentity/);
  assert.match(wrapper,/identity\.role!==\'business_physician\'/);
  assert.doesNotMatch(read('qa-frontend-worker.js'),/login_email/);
});

test('normal GalviTriage email is the canonical returning-login identity',()=>{
  const legacy=read('worker/worker.js'),bridge=read('worker/day3-customer-session.js'),svc=read('worker/domain/day7-customer-access-service.js');
  assert.match(legacy,/const email = normalizeFounderEmail\(safe\(payload, 'founder\.email'\)\)/);
  assert.match(legacy,/SELECT founder_id FROM founders[\s\S]*WHERE lower\(email\)=\?/);
  assert.match(bridge,/FROM founders WHERE session_id=\?/);
  assert.match(bridge,/const email = low\(legacyFounder\.email\)/);
  assert.match(bridge,/FROM gv1_founders WHERE lower\(email\)=\?/);
  assert.match(svc,/SELECT b\.bmr_id,b\.venture_id,b\.status,v\.venture_name,f\.founder_id,f\.email/);
  assert.match(svc,/const email=lower\(canonical\.email\)/);
  assert.match(svc,/email_normalized=\?/);
});

test('Day 7 production-target migration never hardcodes or rewrites a named Human-E2E patient identity',()=>{
  const migration=read('migrations/day1/0700_day7_release_membership.sql');
  assert.match(migration,/QA fixture-specific proof belongs in release evidence/);
  assert.match(migration,/manual_repair=NO/);
  assert.doesNotMatch(migration,/Maya Ellis|maya\.ellis|Brightline Growth Studio|bmr_0d72e878cc634917ae2ac8430a73331f/i);
  assert.doesNotMatch(migration,/UPDATE founders\s+SET email|UPDATE gv1_founders\s+SET email|UPDATE gv1_customer_accounts\s+SET email_normalized/i);
  assert.doesNotMatch(migration,/DELETE FROM|DROP TABLE|DROP COLUMN|ALTER TABLE .* RENAME/i);
});

test('Membership clinician surface is Care Plan only and loads the patient-access action',()=>{
  const ui=read('clinician-portal/day7-membership.js');
  assert.match(ui,/data-day7-membership-surface="care-plan-only"/);
  assert.match(ui,/\^Current Care\$/);
  assert.match(ui,/carePlanContext/);
  assert.match(ui,/ensureCustomerAccessScript/);
  assert.match(ui,/day7-customer-access\.js/);
  assert.doesNotMatch(ui,/treatmentForm=panel\.querySelector\('#treatment_event,#plan'\)/);
});

test('Gmail notification remains an optional non-blocking adapter',()=>{
  const svc=read('worker/domain/day7-customer-access-service.js');
  assert.match(svc,/const notification=await sendPatientAccessEmail/);
  assert.match(svc,/gmail_oauth_configured:gmailConfigured/);
});
test('customer and clinician runtime wrappers preserve inherited Day 7 and Day 8 implementations',()=>{
  const customer=read('worker/day7-customer-entry.js'),clinician=read('worker/day8-day7-entry.js');
  assert.match(customer,/import day7Worker from '.\/day7-entry\.js'/);assert.match(customer,/day7Worker\.fetch/);
  assert.match(clinician,/import day8Day6Worker from '.\/day8-day6-entry\.js'/);assert.match(clinician,/day8Day6Worker\.fetch/);
});


test('Gmail uses Worker-local OAuth credentials and reports acceptance, not delivery',async t=>{
  const {sendPatientAccessEmail}=await import('../worker/domain/gmail-patient-notification.js');
  const env={ENVIRONMENT:'qa',GMAIL_OAUTH_CLIENT_ID:'client',GMAIL_OAUTH_CLIENT_SECRET:'secret',GMAIL_OAUTH_REFRESH_TOKEN:'refresh'};
  const url='https://galvicare-0-5-qa.mrgalvipro.workers.dev/#galvitriage&galviaccess=gva1_fixture';
  const fetch=t.mock.method(globalThis,'fetch',async(endpoint,options)=>{
    if(endpoint==='https://oauth2.googleapis.com/token'){
      assert.equal(options.body.get('refresh_token'),'refresh');
      return Response.json({access_token:'temporary'});
    }
    assert.equal(endpoint,'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    assert.equal(options.headers.Authorization,'Bearer temporary');
    const raw=Buffer.from(JSON.parse(options.body).raw,'base64url').toString();
    assert.ok(raw.includes(url));assert.ok(raw.includes('To: qa@example.invalid'));
    return Response.json({id:'message-1'});
  });
  assert.equal((await sendPatientAccessEmail({ENVIRONMENT:'qa'},'qa@example.invalid',url)).status,'skipped_not_configured');
  assert.equal((await sendPatientAccessEmail({...env,ENVIRONMENT:'production'},'qa@example.invalid',url)).status,'invalid_activation_url');
  assert.equal((await sendPatientAccessEmail(env,'qa@example.invalid',url)).status,'accepted');
  assert.equal(fetch.mock.callCount(),2);
});

test('Gmail OAuth rejection fails safely without attempting mail or leaking credentials',async t=>{
  const {sendPatientAccessEmail}=await import('../worker/domain/gmail-patient-notification.js');
  const env={ENVIRONMENT:'production',GMAIL_OAUTH_CLIENT_ID:'client',GMAIL_OAUTH_CLIENT_SECRET:'private-secret',GMAIL_OAUTH_REFRESH_TOKEN:'private-refresh'};
  const url='https://www.galvipro.com/#galvitriage&galviaccess=gva1_fixture';
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({error_description:'private-secret'},{status:400}));
  const result=await sendPatientAccessEmail(env,'qa@example.invalid',url);
  assert.deepEqual(result,{provider:'gmail',attempted:true,status:'oauth_failed',provider_status:400});
  assert.equal(fetch.mock.callCount(),1);
  assert.doesNotMatch(JSON.stringify(result),/private/);
});

test('Gmail OAuth readiness confirms scope without email or secret disclosure',async t=>{
  const {probeGmailOAuth}=await import('../worker/domain/gmail-patient-notification.js');
  const env={ENVIRONMENT:'qa',GMAIL_OAUTH_CLIENT_ID:'client',GMAIL_OAUTH_CLIENT_SECRET:'secret',GMAIL_OAUTH_REFRESH_TOKEN:'refresh'};
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({access_token:'never-print-token',scope:'https://www.googleapis.com/auth/gmail.send'}));
  const result=await probeGmailOAuth(env);
  assert.deepEqual(result,{provider:'gmail',configured:true,oauth_ready:true,send_scope_confirmed:true,status:'oauth_accepted',provider_status:200});
  assert.equal(fetch.mock.callCount(),1);
  assert.doesNotMatch(JSON.stringify(result),/never-print|secret|refresh/);
  assert.match(read('worker/day8-day7-entry.js'),/requireClinicianIdentity\(request,env\);[\s\S]*?path===emailReadyPath/);
});

test('email invitation has precedence over legacy restoration and a dedicated fail-closed page',()=>{
  const ui=read('qa-frontend-worker.js'),root=read('index.html'),chart=read('day4-galvichart-browser.js');
  assert.ok(ui.includes("token.startsWith('gvn1_')?'/new-user':'/access'"));
  assert.ok(ui.includes("url.pathname === '/access' ? ACCESS_HTML"));
  assert.ok(ui.includes("if(window.__galviInviteNavigation||new URLSearchParams(location.hash.slice(1)).has('galviaccess'))return true"));
  assert.ok(ui.includes("if(window.__galviInviteNavigation||new URLSearchParams(location.hash.slice(1)).has('galviaccess'))return"));
  const page=ui.slice(ui.indexOf('const ACCESS_HTML'),ui.indexOf('const SECURITY_HEADERS'));
  assert.doesNotMatch(page,/localStorage|sessionStorage|galvireturn/);
  assert.match(page,/d\.principal_id!==a\.principal_id\|\|d\.bmr_id!==a\.bmr_id/);
  assert.match(page,/d\?\.activated!==true/);
  assert.match(page,/history\.replaceState/);
});

test('secure access refresh offers authenticated re-entry and rejects mismatched records',async()=>{
  const {runInNewContext}=await import('node:vm');
  const source=read('qa-frontend-worker.js').split('const ACCESS_HTML = `')[1].split('</script></body></html>`')[0].split('<script>')[1];
  function fixture(hash, mismatch=false){
    const calls=[],nodes={};
    function node(){return {hidden:false,value:'',textContent:'',children:[],appendChild(n){this.children.push(n)},replaceChildren(){this.children=[]},removeAttribute(){},addEventListener(_,fn){this.submit=fn},querySelector(){return nodes.button}}}
    for(const id of ['activate','status','chart','password','email','login-email','password-label','return-sign-in','button'])nodes[id]=node();
    nodes.email.value='qa@example.test';nodes.password.value='synthetic-password';
    runInNewContext(source,{URLSearchParams,location:{hash,pathname:'/access'},history:{replaceState(){calls.push('strip')}},document:{getElementById:id=>nodes[id],createElement:node},fetch:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return {ok:true,json:async()=>url.endsWith('/chart')?{success:true,status:'ok',data:{activated:true,principal_id:'p',bmr_id:mismatch?'other':'b',sections:{}}}:{success:true,data:{galvichart_open_allowed:true,principal_id:'p',bmr_id:'b',legacy_session_id:'s'}}}}});
    return {calls,nodes};
  }
  const fresh=fixture('#galviaccess=gva1_'+'a'.repeat(64));
  assert.equal(fresh.calls[0],'strip');await fresh.nodes.activate.submit({preventDefault(){}});
  assert.match(fresh.calls[1].url,/activate$/);assert.equal(fresh.nodes.activate.hidden,true);
  const refresh=fixture('');
  assert.equal(refresh.nodes['login-email'].hidden,false);assert.equal(refresh.calls.length,1);
  await refresh.nodes.activate.submit({preventDefault(){}});
  assert.match(refresh.calls[1].url,/login$/);assert.equal(refresh.nodes.activate.hidden,true);
  const wrong=fixture('',true);await wrong.nodes.activate.submit({preventDefault(){}});
  assert.match(wrong.nodes.status.textContent,/does not match/);assert.equal(wrong.nodes.chart.children.length,0);
});

test('secure access requests a reset without a password and returns to sign-in after redemption', async()=>{
  const {runInNewContext}=await import('node:vm');
  const source=read('qa-frontend-worker.js').split('const ACCESS_HTML = `')[1].split('</script></body></html>`')[0].split('<script>')[1];
  for(const reset of [false,true]){
    const calls=[], nodes={};
    for(const id of ['activate','status','chart','password','email','login-email','password-label','button','forgot-password','return-sign-in']){
      nodes[id]={value:'',hidden:false,removeAttribute(){},replaceChildren(){},
        addEventListener(_,fn){this.submit=fn},querySelector(){return nodes.button}};
    }
    const location={pathname:'/access',search:reset?'':'?forgot=1',hash:reset?'#galviaccess=gvp1_'+'a'.repeat(64):''};
    runInNewContext(source,{URLSearchParams,location,history:{replaceState(){}},
      document:{getElementById:id=>nodes[id]},
      fetch:async(url,options)=>{
        calls.push({url,body:JSON.parse(options.body)});
        return {ok:true,json:async()=>({success:true,data:reset?{password_reset:true}:{message:'Check your email.'}})};
      }});
    nodes.email.value='qa@example.test';
    nodes.password.value=reset?'a-new-test-password':'';
    await nodes.activate.submit({preventDefault(){}});
    assert.equal(calls.length,1);
    if(reset){
      assert.match(calls[0].url,/activate$/);
      assert.match(nodes.status.textContent,/Sign in with your new password/);
      assert.equal(nodes.password.value,'');
    }else{
      assert.match(calls[0].url,/forgot-password$/);
      assert.equal(calls[0].body.email,'qa@example.test');
      assert.equal('password' in calls[0].body,false);
    }
  }
});

test('QA New User Creation submits a password without opening a chart',async()=>{
  const {runInNewContext}=await import('node:vm');
  const page=read('qa-frontend-worker.js').split('const NEW_USER_HTML = `')[1].split('</script></body></html>`')[0];
  assert.match(page,/<h1>New User Creation<\/h1>/);
  assert.doesNotMatch(page,/Secure GalviChart access|\/day4\/chart/);
  const button={}, form={hidden:true,querySelector:()=>button}, password={value:'synthetic-password'};
  const status={},instructions={}, requests=[], saved={}, destinations=[];
  const nodes={'create':form,'new-password':password,'creation-status':status,'instructions':instructions};
  runInNewContext(page.split('<script>')[1],{
    URLSearchParams,location:{hash:'#galviaccess=gvn1_'+'a'.repeat(64),pathname:'/new-user',replace:url=>destinations.push(url)},
    sessionStorage:{setItem:(key,value)=>{saved[key]=value}},
    history:{replaceState(){}},document:{getElementById:id=>nodes[id]},
    fetch:async(url,options)=>{
      requests.push({url,body:JSON.parse(options.body)});
      return {ok:true,json:async()=>({data:{account_setup:true,legacy_session_id:'gt_testintake'}})};
    }
  });
  assert.equal(form.hidden,false);
  await form.onsubmit({preventDefault(){}});
  assert.match(requests[0].url,/customer-access\/activate$/);
  assert.equal(requests[0].body.replace_existing_password,false);
  assert.equal(requests.length,1);
  assert.equal(form.hidden,true);
  assert.match(status.textContent,/Opening your GalviVitals/);
  assert.equal(saved.galvicare_qa_activation_intake,'gt_testintake');
  assert.deepEqual(destinations,['/?onboarding=1']);
});

test('GalviTriage sign-in resumes GalviVitals before attempting a chart',async()=>{
  const {runInNewContext}=await import('node:vm');
  const ui=read('qa-frontend-worker.js');
  const source=ui.slice(ui.indexOf('  async function runLogin(w)'),ui.indexOf('  async function runActivate'));
  const paths=[],opened=[],stored={};
  const credentials={querySelector:selector=>({value:selector.includes('email')?'fixture@example.test':'fixture-password'})};
  const context={working:false,text:String,status(){},credentials,
    api:async(path,body)=>{
      assert.match(path,/customer-access\/login$/);
      assert.equal(body.resume_intake,true);
      return {resume_onboarding:true,legacy_session_id:'gt_testintake'};
    },
    openChart:async data=>opened.push(data),
    sessionStorage:{setItem:(key,value)=>{stored[key]=value}},location:{replace:path=>paths.push(path)}};
  await runInNewContext(source+'\nrunLogin(credentials);',context);
  assert.deepEqual(paths,['/?onboarding=1']);
  assert.equal(stored.galvicare_qa_activation_intake,'gt_testintake');
  assert.equal(opened.length,0);
});
