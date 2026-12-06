// GalviCare 0.5 QA browser/customer E2E static frontend host.
// Deploy ONLY to galvicare-0-5-qa. Never bind this Worker to Production D1.
import QA_HTML from './dist-qa/index.html';

const PHASE_B_BROWSER_PATCH=`(()=>{
  'use strict';
  const SIGNATURE='GalviCare Day 7 Phase B operating-founder critical-path presentation v1';
  const LABELS=new Map([
    ['Consulting Practice','Consulting / Coaching / Creative Entrepreneur'],
    ['Nonprofit','NFP / Academic Institution']
  ]);
  const CARE_COPY={
    green:'Why This Requires Attention: Routine care — no urgent escalation identified',
    yellow:'Why This Requires Attention: Needs attention — passive intervention / ~30-day reassessment',
    orange:'Why This Is Urgent: Material concern — active care recommended',
    red:'Why This Is Urgent: Urgent — prompt active / specialty care'
  };
  let scheduled=false;
  function relabel(){
    document.querySelectorAll('select option').forEach(option=>{
      const next=LABELS.get(String(option.textContent||'').trim());
      if(next)option.textContent=next;
    });
  }
  function canonicalBand(){
    const badge=document.querySelector('.day5-acuity-badge');
    const value=String(badge?.textContent||'').toLowerCase();
    return ['green','yellow','orange','red'].find(b=>value.includes(b))||'';
  }
  function alignFallbackUrgency(){
    const band=canonicalBand(),replacement=CARE_COPY[band];
    if(!replacement)return;
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode())){
      const parent=node.parentElement;
      if(!parent||parent.closest('script,style,textarea,input,select,option,code,pre'))continue;
      const value=String(node.nodeValue||'').trim();
      if(/^Why This Is Urgent:\s*(Immediate|Priority)\s*[—-]\s*Act within \d+ days\.?$/i.test(value)){
        node.nodeValue=node.nodeValue.replace(value,replacement);
        parent.dataset.day7CanonicalAcuity=band;
      }
    }
  }
  function apply(){scheduled=false;relabel();alignFallbackUrgency();}
  function schedule(){if(scheduled)return;scheduled=true;queueMicrotask(apply);}
  function install(){apply();new MutationObserver(schedule).observe(document.body,{subtree:true,childList:true});console.info(SIGNATURE,'active; labels changed without changing stored option values; urgency display follows server-owned Acuity');}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();`;

const CUSTOMER_ACCESS_PATCH=`(()=>{
  'use strict';
  const SIGNATURE='GalviCare Day 7 returning-patient GalviChart access v1';
  const BASE='https://galvivault-p0-day1-qa.mrgalvipro.workers.dev';
  const text=v=>String(v??'').trim();
  const esc=v=>String(v??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
  let working=false;
  function inviteToken(){try{const raw=text(location.hash).replace(/^#/,'');const match=raw.match(/(?:^|&)galviaccess=([^&]+)/);return text(match?.[1]?decodeURIComponent(match[1]):'');}catch{return''}}
  function cleanInvite(){try{const raw=text(location.hash).replace(/^#/,'');const pieces=raw.split('&').filter(x=>!x.startsWith('galviaccess='));history.replaceState(null,'',location.pathname+location.search+'#'+(pieces.join('&')||'galvitriage'));}catch{}}
  async function api(path,body){const r=await fetch(BASE+path,{method:'POST',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json','Cache-Control':'no-cache','X-Correlation-Id':'day7-return-'+crypto.randomUUID()},body:JSON.stringify(body||{})});let p={};try{p=await r.json()}catch{}if(!r.ok||p?.success===false){const e=new Error(p?.error?.message||'Unable to access your GalviCare record.');e.code=p?.error?.code||'';e.status=r.status;throw e}return p.data||{}}
  function persistLegacy(sid){if(typeof window.persistSessionId!=='function')throw new Error('GalviCare session continuity is unavailable.');window.persistSessionId(sid);localStorage.setItem('galvitriage_session_submitted','true');}
  async function openChart(data){persistLegacy(data.legacy_session_id);document.getElementById('assessmentForm')?.style.setProperty('display','none','important');for(let i=0;i<20&&!window.GalviChartDay4?.open;i++)await new Promise(r=>setTimeout(r,100));if(!window.GalviChartDay4?.open)throw new Error('GalviChart is not ready. Refresh and log in again.');await window.GalviChartDay4.open();
    const chart=document.getElementById('galvichart-day4');
    if(chart?.textContent.includes('Next step: complete_galvishot') && typeof window.showIntegratedGalviShotResult==='function'){
      const resume=document.createElement('button');
      resume.type='button';
      resume.textContent='Continue GalviShot in this QA journey';
      resume.onclick=async()=>{
        resume.disabled=true;
        try{await window.showIntegratedGalviShotResult();}
        finally{resume.disabled=false;}
      };
      chart.append(resume);
    }
    chart?.scrollIntoView({behavior:'smooth',block:'start'});}
  function installStyle(){if(document.getElementById('day7-returning-patient-style'))return;const s=document.createElement('style');s.id='day7-returning-patient-style';s.textContent='.day7-return-login{margin:16px auto 2px;text-align:center}.day7-return-login button{margin:0 auto}.day7-return-panel{display:none;max-width:520px;margin:14px auto 0;padding:14px;border:1px solid #dbe5ee;border-radius:12px;background:#f8fbff;text-align:left}.day7-return-panel.active{display:block}.day7-return-panel input{width:100%;box-sizing:border-box;margin:5px 0 10px}.day7-return-status{font-size:13px;line-height:1.45;color:#475569;margin-top:10px}.day7-return-status.error{color:#991b1b}.day7-return-intro{font-size:13px;color:#475569;line-height:1.45}';document.head.appendChild(s)}
  function ui(){const form=document.getElementById('assessmentForm'),about=form?.querySelector('.panel');if(!about||about.querySelector('[data-day7-return-login]'))return null;installStyle();const consent=[...about.querySelectorAll('label')].find(l=>l.querySelector('input[name="consent"]'));if(!consent)return null;const wrap=document.createElement('div');wrap.className='day7-return-login';wrap.dataset.day7ReturnLogin='1';wrap.innerHTML='<button type="button" class="secondary-button" data-day7-login-toggle>Returning Patient? Log in to GalviCare</button><div class="day7-return-panel" data-day7-login-panel><p class="day7-return-intro"><strong>Returning care access</strong><br>Log in to view the GalviChart update or treatment item your Business Physician has waiting. If no care item is waiting, begin a new GalviTriage visit below.</p><div data-day7-login-fields><label>Email<input type="email" autocomplete="username" data-day7-login-email></label><label>Password<input type="password" autocomplete="current-password" data-day7-login-password></label><button type="button" data-day7-login-submit>Log in & View GalviChart</button> <a href="/access?forgot=1">Forgot password?</a></div><div data-day7-activate-fields hidden><p class="day7-return-intro">Your Business Physician has shared a GalviChart update. If this is your first GalviCare login, create a password of at least 12 characters. Existing patients may continue from this secure invitation without resetting their password.</p><label>New password (first login only)<input type="password" autocomplete="new-password" minlength="12" data-day7-activate-password></label><button type="button" data-day7-activate-submit>Open My GalviChart Update</button></div><p class="day7-return-status" data-day7-return-status aria-live="polite"></p></div>';consent.insertAdjacentElement('afterend',wrap);return wrap}
  function status(w,message,error=false){const n=w?.querySelector('[data-day7-return-status]');if(n){n.textContent=message;n.classList.toggle('error',error)}}
  async function runLogin(w){if(working)return;working=true;const email=text(w.querySelector('[data-day7-login-email]')?.value),password=text(w.querySelector('[data-day7-login-password]')?.value);status(w,'Signing in to GalviCare…');try{const data=await api('/api/v1/day7/customer-access/login',{email,password,resume_intake:true});if(data.resume_onboarding===true){if(!/^gt_[A-Za-z0-9_-]{5,92}$/.test(data.legacy_session_id||''))throw Error('Unable to find your verified intake.');sessionStorage.setItem('galvicare_qa_activation_intake',data.legacy_session_id);status(w,'Opening your GalviVitals…');location.replace('/?onboarding=1');return;}status(w,'Your record is ready. Opening the same GalviChart…');await openChart(data)}catch(e){status(w,e.message,true)}finally{working=false}}
  async function runActivate(w,token){if(working)return;working=true;const password=text(w.querySelector('[data-day7-activate-password]')?.value);status(w,'Verifying your Business Physician update…');try{const data=await api('/api/v1/day7/customer-access/activate',{invite_token:token,password});cleanInvite();status(w,'Access verified. Opening your existing GalviChart…');await openChart(data)}catch(e){status(w,e.message,true)}finally{working=false}}
  function bind(){const w=ui();if(!w)return;const panel=w.querySelector('[data-day7-login-panel]'),token=inviteToken();w.querySelector('[data-day7-login-toggle]').onclick=()=>panel.classList.toggle('active');w.querySelector('[data-day7-login-submit]').onclick=()=>runLogin(w);w.querySelector('[data-day7-login-password]').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();runLogin(w)}});if(token.startsWith('gva1_')){panel.classList.add('active');w.querySelector('[data-day7-login-fields]').hidden=true;w.querySelector('[data-day7-activate-fields]').hidden=false;w.querySelector('[data-day7-activate-submit]').onclick=()=>runActivate(w,token);status(w,'A secure GalviChart update invitation was found.')}console.info(SIGNATURE,'active')}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();`;

// A returning-care invitation must never load the legacy intake/session-restoration scripts.
const INVITE_REDIRECT = `<script>(()=>{const p=new URLSearchParams(location.hash.slice(1));if(p.has('galviaccess')){window.__galviInviteNavigation=true;document.documentElement.style.visibility='hidden';const token=p.get('galviaccess')||'';location.replace((token.startsWith('gvn1_')?'/new-user':'/access')+'#galviaccess='+encodeURIComponent(token));}})();</script>`;
const NEW_USER_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>New User Creation | GalviCare</title>
<style>body{margin:0;background:#f5f5f3;color:#1c2936;font:16px system-ui}header{background:#7b1d20;color:white;text-align:center;padding:12px;font-weight:700}main{max-width:550px;margin:48px auto;background:white;padding:28px;border-radius:14px}label,input,button{display:block}input,button{font:inherit;padding:12px;box-sizing:border-box;width:100%;margin:8px 0 16px}button{background:#174a73;color:white;border:0;border-radius:6px}p{line-height:1.5}</style>
</head><body><header>GALVICARE QA / TEST ENVIRONMENT — NO LIVE PAYMENTS</header><main>
<h1>New User Creation</h1>
<p id="instructions">Create your GalviCare password to finish account activation and continue to GalviVitals.</p>
<form id="create" hidden>
<label for="new-password">New password (at least 12 characters)</label>
<input id="new-password" type="password" autocomplete="new-password" minlength="12" required>
<button>Create account</button>
</form>
<p id="creation-status" role="status" aria-live="polite"></p></main>
<script>
(()=>{
  const token=new URLSearchParams(location.hash.slice(1)).get('galviaccess')||'';
  history.replaceState(null,'',location.pathname);
  const form=document.getElementById('create');
  const password=document.getElementById('new-password');
  const button=form.querySelector('button');
  const status=document.getElementById('creation-status');
  const instructions=document.getElementById('instructions');
  if(!/^gvn1_[a-f0-9]{64}$/.test(token)){
    status.textContent='Open the setup link from your email, or request a fresh link in your GalviTriage tab.';
    return;
  }
  let replacePassword=false;
  form.hidden=false;
  form.onsubmit=async event=>{
    event.preventDefault();
    button.disabled=true;
    status.textContent='Activating your account…';
    try{
      const response=await fetch('https://galvivault-p0-day1-qa.mrgalvipro.workers.dev/api/v1/day7/customer-access/activate',{
        method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({invite_token:token,password:password.value,replace_existing_password:replacePassword})
      });
      const payload=await response.json();
      if(payload.error?.code==='GV_CUSTOMER_SETUP_EXISTING_ACCOUNT'){
        replacePassword=true;
        instructions.textContent='An account already exists for this email. You can replace its password using this verified link. This signs out any existing GalviCare sessions.';
        button.textContent='Replace password and activate';
        status.textContent='Confirm the password replacement to continue.';
        return;
      }
      if(!response.ok||payload.data?.account_setup!==true)throw Error(payload.error?.message||'Account activation failed. Request a fresh setup link if needed.');
      password.value='';
      form.hidden=true;
      instructions.textContent='Your GalviCare account is active.';
      const sessionId=payload.data.legacy_session_id;
      if(/^gt_[A-Za-z0-9_-]{5,92}$/.test(sessionId||'')){
        sessionStorage.setItem('galvicare_qa_activation_intake',sessionId);
        status.textContent='Opening your GalviVitals…';
        location.replace('/?onboarding=1');
        return;
      }
      status.textContent='Return to your GalviTriage tab. GalviVitals will open automatically.';
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  };
})();
</script></body></html>`;

const ACCESS_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GalviCare secure access</title><style>body{font:16px system-ui;background:#f5f5f3;color:#1c2936;margin:0}header{background:#7b1d20;color:white;text-align:center;padding:12px;font-weight:700}main{max-width:660px;margin:50px auto;background:white;padding:28px;border-radius:14px}input,button{font:inherit;padding:12px;box-sizing:border-box;width:100%;margin:8px 0}button{background:#174a73;color:white;border:0;border-radius:6px}p{line-height:1.5}section{border-top:1px solid #ddd;padding:12px 0}</style></head><body><header>GALVICARE QA / TEST ENVIRONMENT — NO LIVE PAYMENTS</header><main><h1>Secure GalviChart access</h1><p>Verify your Business Physician invitation or sign in to reopen your current care record. No previous browser session will be used.</p><form id="activate"><div id="login-email" hidden><label for="email">Email address</label><input id="email" type="email" autocomplete="username"></div><label id="password-label" for="password">Password (at least 12 characters for first-time access)</label><input id="password" type="password" autocomplete="current-password" minlength="12" required><button>Open my GalviChart update</button><a id="forgot-password" href="/access?forgot=1" hidden>Forgot password?</a></form><p><a id="return-sign-in" href="/access">Sign in with an existing QA account</a></p><p id="status" role="status" aria-live="polite"></p><div id="chart"></div></main><script>
(()=>{const base='https://galvivault-p0-day1-qa.mrgalvipro.workers.dev', form=document.getElementById('activate'),status=document.getElementById('status'),chart=document.getElementById('chart'),password=document.getElementById('password'),button=form.querySelector('button'),email=document.getElementById('email');let token=new URLSearchParams(location.hash.slice(1)).get('galviaccess')||'';
if(token.startsWith('gvn1_')){location.replace('/new-user#galviaccess='+encodeURIComponent(token));return;}
const recovery=new URLSearchParams(location.search||'').get('forgot')==='1';
history.replaceState(null,'',location.pathname);
function loginMode(message){token='';const forgot=document.getElementById('forgot-password');if(forgot)forgot.hidden=false;password.hidden=false;password.required=true;document.getElementById('return-sign-in').hidden=true;document.getElementById('login-email').hidden=false;email.required=true;password.removeAttribute('minlength');document.getElementById('password-label').textContent='Password';button.textContent='Sign in to GalviChart';status.textContent=message;}
if(!/^gv[anp]1_[a-f0-9]{64}$/.test(token))loginMode('Returning to GalviChart? Sign in with your established email and password. For first-time access, reopen your original invitation.');
if(recovery&&!token){
  password.hidden=true;password.required=false;document.getElementById('password-label').hidden=true;
  document.getElementById('forgot-password').textContent='Back to sign in';
  document.getElementById('forgot-password').href='/access';
  button.textContent='Email me a reset link';status.textContent='Enter your GalviCare account email.';
}
if(token.startsWith('gvp1_')||token.startsWith('gvn1_')){
  document.getElementById('password-label').textContent='New password (at least 12 characters)';
  password.autocomplete='new-password';button.textContent=token.startsWith('gvn1_')?'Verify account':'Reset password';
  if(token.startsWith('gvn1_')){
    document.getElementById('password-label').textContent='Enter your existing password, or create one if this is your first login';
    document.getElementById('forgot-password').hidden=false;
  }
}
async function post(path,body,headers={}){const r=await fetch(base+path,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});const p=await r.json();if(!r.ok||p.success!==true)throw Object.assign(Error(p.error?.message||'Unable to verify this record.'),{code:p.error?.code});return p;}
function append(parent,tag,value){const e=document.createElement(tag);e.textContent=value;parent.appendChild(e);return e;}
form.addEventListener('submit',async e=>{e.preventDefault();button.disabled=true;chart.replaceChildren();status.textContent=token?'Verifying your invitation…':'Signing in securely…';try{if(recovery&&!token&&password.hidden){const response=await post('/api/v1/day7/customer-access/forgot-password',{email:email.value});status.textContent=response.data.message;button.disabled=false;return;}const a=(await (token?post('/api/v1/day7/customer-access/activate',{invite_token:token,password:password.value}):post('/api/v1/day7/customer-access/login',{email:email.value,password:password.value}))).data;if(a.account_setup===true){password.value='';form.hidden=true;status.textContent='Account activated. Return to your GalviTriage tab. GalviVitals will open automatically.';return;}if(a.password_reset===true){password.value='';loginMode('Password reset. Sign in with your new password.');button.disabled=false;return;}if(a.galvichart_open_allowed!==true||!a.principal_id||!a.bmr_id||!a.legacy_session_id)throw Error('Invitation did not establish the expected record identity.');password.value='';if(token)loginMode('Access verified. Checking your GalviChart…');const p=await post('/api/v1/day4/chart',{}, {'X-Galvi-Day3-Session':a.legacy_session_id}),d=p.data;if(p.status==='locked'&&d?.activated===false&&d.reason==='galvishot_result_required'){loginMode('Access verified. Complete GalviShot in your existing QA journey, then sign in to open GalviChart.');button.disabled=false;return;}if(p.status!=='ok'||d?.activated!==true||d.principal_id!==a.principal_id||d.bmr_id!==a.bmr_id)throw Error('Access verified, but the invited GalviChart is not ready or does not match. No other record was opened. Contact your Business Physician.');token='';form.hidden=true;document.getElementById('return-sign-in').hidden=true;status.textContent='Access verified — your invited GalviChart is open.';append(chart,'h2','Your Business Health Record');for(const [heading,values] of Object.entries(d.sections||{})){const section=append(chart,'section','');append(section,'h3',heading.replaceAll('_',' '));for(const [key,value] of Object.entries(values||{})){if(value!==null&&typeof value!=='object'&&value!=='')append(section,'p',key.replaceAll('_',' ')+': '+String(value));}}}catch(err){if(err.code==='GV_CUSTOMER_ACCESS_INVITE_EXPIRED')loginMode('This invitation cannot be reused. If you have already activated your account, sign in. Otherwise request a fresh invitation.');else status.textContent=err.message;password.value='';button.disabled=false;}});
})();</script></body></html>`;

const SECURITY_HEADERS = Object.freeze({
  'Content-Type': 'text/html; charset=UTF-8',
  'Cache-Control': 'no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://buy.stripe.com"
});

const QA_RUNTIME_HTML=QA_HTML.replace(/<head[^>]*>/i,m=>m+INVITE_REDIRECT).replace('async function routeGalviCareOnLoad(){',"async function routeGalviCareOnLoad(){if(window.__galviInviteNavigation||new URLSearchParams(location.hash.slice(1)).has('galviaccess'))return true;").replace('if(returnToken)exchangeSecureReturn',"if(window.__galviInviteNavigation||new URLSearchParams(location.hash.slice(1)).has('galviaccess'))return; if(returnToken)exchangeSecureReturn").replace('</body>',`<script>${PHASE_B_BROWSER_PATCH}</script><script>${CUSTOMER_ACCESS_PATCH}</script></body>`);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({
        success: true,
        service: 'GalviCare 0.5 QA Frontend',
        environment: 'qa',
        stripe_mode: 'test',
        api: 'https://galvicare-triage-intake.mrgalvipro.workers.dev/api',
        build: 'day7d-cumulative-customer-intelligence-v3',
        release_id: String(env?.DAY7D_FRONTEND_RELEASE_ID || ''),
        day7_phase_b_patch: 'operating-founder-score-acuity-picklist-v1',
        returning_customer_access: 'business-physician-queue-only-v1'
      }, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    return new Response(request.method === 'HEAD' ? null : (url.pathname === '/new-user' ? NEW_USER_HTML : url.pathname === '/access' ? ACCESS_HTML : QA_RUNTIME_HTML), { status: 200, headers: SECURITY_HEADERS });
  }
};
