export const newUserPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>New User Creation | GalviCare</title>
<style>body{margin:0;background:#f5f5f3;color:#1c2936;font:16px system-ui}header{background:#7b1d20;color:white;text-align:center;padding:12px;font-weight:700}main{max-width:550px;margin:48px auto;background:white;padding:28px;border-radius:14px}label,input,button{display:block}input,button{font:inherit;padding:12px;box-sizing:border-box;width:100%;margin:8px 0 16px}button{background:#174a73;color:white;border:0;border-radius:6px}p{line-height:1.5}</style>
</head><body><header>GALVICARE — SECURE CUSTOMER ACCESS</header><main>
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
      const response=await fetch('/api/v1/day7/customer-access/activate',{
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
        sessionStorage.setItem('galvicare_activation_intake',sessionId);
        status.textContent='Opening your GalviVitals…';
        location.replace('/galvicare?onboarding=1');
        return;
      }
      status.textContent='Return to your GalviTriage tab. GalviVitals will open automatically.';
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  };
})();
</script></body></html>`;

const ACCESS_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GalviCare secure access</title><style>body{font:16px system-ui;background:#f5f5f3;color:#1c2936;margin:0}header{background:#7b1d20;color:white;text-align:center;padding:12px;font-weight:700}main{max-width:660px;margin:50px auto;background:white;padding:28px;border-radius:14px}input,button{font:inherit;padding:12px;box-sizing:border-box;width:100%;margin:8px 0}button{background:#174a73;color:white;border:0;border-radius:6px}p{line-height:1.5}section{border-top:1px solid #ddd;padding:12px 0}</style></head><body><header>GALVICARE — SECURE CUSTOMER ACCESS</header><main><h1>Secure GalviChart access</h1><p>Verify your Business Physician invitation or sign in to reopen your current care record. No previous browser session will be used.</p><form id="activate"><div id="login-email" hidden><label for="email">Email address</label><input id="email" type="email" autocomplete="username"></div><label id="password-label" for="password">Password (at least 12 characters for first-time access)</label><input id="password" type="password" autocomplete="current-password" minlength="12" required><button>Open my GalviChart update</button><a id="forgot-password" href="/access?forgot=1" hidden>Forgot password?</a></form><p id="status" role="status" aria-live="polite"></p><div id="chart"></div></main><script>
(()=>{const base=location.origin, form=document.getElementById('activate'),status=document.getElementById('status'),chart=document.getElementById('chart'),password=document.getElementById('password'),button=form.querySelector('button'),email=document.getElementById('email');let token=new URLSearchParams(location.hash.slice(1)).get('galviaccess')||'';
if(token.startsWith('gvn1_')){location.replace('/new-user#galviaccess='+encodeURIComponent(token));return;}
const inline=new URLSearchParams(location.search).get('inline')==='1'&&parent!==window;
let parentOrigin='';
if(inline){
  try{parentOrigin=new URL(document.referrer).origin;}catch{}
  if(!['https://galvipro.com','https://www.galvipro.com','https://mrgalvipro.github.io',location.origin].includes(parentOrigin))parentOrigin='';
  document.body.style.background='#f8fbff';
  document.querySelector('header').hidden=true;
  document.querySelector('main').style.margin='0 auto';
  document.querySelector('h1').textContent='Returning Business Owner';
  document.querySelector('main > p').textContent='Sign in to resume your GalviCare journey.';
  if(parentOrigin)new ResizeObserver(()=>parent.postMessage({type:'galvicare-access-height',height:document.querySelector('main').scrollHeight},parentOrigin)).observe(document.querySelector('main'));
}
const recovery=new URLSearchParams(location.search||'').get('forgot')==='1';
history.replaceState(null,'',location.pathname);
function loginMode(message){token='';document.getElementById('forgot-password').hidden=false;password.hidden=false;password.required=true;document.getElementById('login-email').hidden=false;email.required=true;password.removeAttribute('minlength');document.getElementById('password-label').textContent='Password';button.textContent='Sign in to GalviChart';status.textContent=message;}
if(!/^gv[anp]1_[a-f0-9]{64}$/.test(token))loginMode('Returning to GalviChart? Sign in with your established email and password. For first-time access, reopen your original invitation.');
if(recovery&&!token){
  password.hidden=true;password.required=false;document.getElementById('password-label').hidden=true;
  document.getElementById('forgot-password').textContent='Back to sign in';
  document.getElementById('forgot-password').href='/access';
  button.textContent='Email me a reset link';status.textContent='Enter your GalviCare account email.';
}
if(token.startsWith('gvp1_')||token.startsWith('gvn1_')){
  document.getElementById('password-label').textContent='New password (at least 12 characters)';
  password.autocomplete='new-password';button.textContent=token.startsWith('gvn1_')?'Create account':'Reset password';
}
async function post(path,body,headers={}){const r=await fetch(base+path,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});const p=await r.json();if(!r.ok||p.success!==true)throw Object.assign(Error(p.error?.message||'Unable to verify this record.'),{code:p.error?.code});return p;}
function append(parent,tag,value){const e=document.createElement(tag);e.textContent=value;parent.appendChild(e);return e;}
form.addEventListener('submit',async e=>{e.preventDefault();button.disabled=true;chart.replaceChildren();status.textContent=token?'Verifying your invitation…':'Signing in securely…';try{if(recovery&&!token&&password.hidden){const response=await post('/api/v1/day7/customer-access/forgot-password',{email:email.value});status.textContent=response.data.message;button.disabled=false;return;}const a=(await (token?post('/api/v1/day7/customer-access/activate',{invite_token:token,password:password.value}):post('/api/v1/day7/customer-access/login',{email:email.value,password:password.value,resume_intake:true}))).data;if(a.resume_onboarding===true&&/^gt_[A-Za-z0-9_-]{5,92}$/.test(a.legacy_session_id||'')){password.value='';if(parentOrigin){parent.postMessage({type:'galvicare-resume-intake',sessionId:a.legacy_session_id},parentOrigin);return;}sessionStorage.setItem('galvicare_activation_intake',a.legacy_session_id);location.replace('/galvicare?onboarding=1');return;}if(a.account_setup===true){password.value='';form.hidden=true;status.textContent='Account created. Return to your GalviCare tab to continue to GalviVitals.';return;}if(a.password_reset===true){password.value='';loginMode('Password reset. Sign in with your new password.');button.disabled=false;return;}if(a.galvichart_open_allowed!==true||!a.principal_id||!a.bmr_id||!a.legacy_session_id)throw Error('Invitation did not establish the expected record identity.');password.value='';const p=await post('/access/chart',{}, {'X-Galvi-Customer-Access':a.access_token}),d=p.data;if(p.status!=='ok'||d?.activated!==true||d.principal_id!==a.principal_id||d.bmr_id!==a.bmr_id)throw Error('Access verified, but the invited GalviChart is not ready or does not match. No other record was opened. Contact your Business Physician.');token='';form.hidden=true;status.textContent='Access verified — your invited GalviChart is open.';append(chart,'h2','Your Business Health Record');for(const [heading,values] of Object.entries(d.sections||{})){const section=append(chart,'section','');append(section,'h3',heading.replaceAll('_',' '));for(const [key,value] of Object.entries(values||{})){if(value!==null&&typeof value!=='object'&&value!=='')append(section,'p',key.replaceAll('_',' ')+': '+String(value));}}}catch(err){if(err.code==='GV_CUSTOMER_ACCESS_INVITE_EXPIRED')loginMode('This invitation cannot be reused. If you have already activated your account, sign in. Otherwise request a fresh invitation.');else status.textContent=err.message;password.value='';button.disabled=false;}});
})();</script></body></html>`;
export default ACCESS_HTML;
