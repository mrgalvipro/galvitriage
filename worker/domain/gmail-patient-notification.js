const clean = value => String(value ?? '').trim();
const EMAIL = /^[^\s@<>;,\r\n]+@[^\s@<>;,\r\n]+\.[^\s@<>;,\r\n]+$/;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

export function gmailConfigured(env) {
  return ['qa','production'].includes(env.ENVIRONMENT) &&
    ['GMAIL_OAUTH_CLIENT_ID','GMAIL_OAUTH_CLIENT_SECRET','GMAIL_OAUTH_REFRESH_TOKEN'].every(key => Boolean(clean(env[key])));
}
// No send, no patient data, and no token or provider response is ever returned.
export async function probeGmailOAuth(env) {
  const base={provider:'gmail',configured:gmailConfigured(env),oauth_ready:false,send_scope_confirmed:false};
  if(!base.configured)return {...base,status:'not_configured'};
  try {
    const response=await fetch(TOKEN_URL,{method:'POST',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
      client_id:clean(env.GMAIL_OAUTH_CLIENT_ID),client_secret:clean(env.GMAIL_OAUTH_CLIENT_SECRET),
      refresh_token:clean(env.GMAIL_OAUTH_REFRESH_TOKEN),grant_type:'refresh_token'
    })});
    if(!response.ok){
      const allowedErrors=new Set(['invalid_grant','invalid_client','unauthorized_client','invalid_scope','invalid_request','unsupported_grant_type','access_denied','temporarily_unavailable']);
      let category='unknown';
      try {const body=await response.json(); if(allowedErrors.has(body?.error))category=body.error;}catch{}
      return {...base,status:'oauth_rejected',provider_status:response.status,provider_error:category};
    }
    const token=await response.json();
    if(typeof token?.access_token!=='string'||!token.access_token)return {...base,status:'oauth_unconfirmed'};
    const allowed=new Set(['https://www.googleapis.com/auth/gmail.send','https://www.googleapis.com/auth/gmail.compose','https://www.googleapis.com/auth/gmail.modify','https://mail.google.com/']);
    const scope=clean(token.scope).split(/\s+/);
    return {...base,oauth_ready:true,send_scope_confirmed:scope.some(value=>allowed.has(value)),status:'oauth_accepted',provider_status:response.status};
  }catch{return {...base,status:'oauth_unavailable'};}
}
function encodeRaw(message) {
  const bytes = new TextEncoder().encode(message);
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
export async function sendPatientAccessEmail(env, email, activationUrl) {
  const result = {provider:'gmail',attempted:false,status:'skipped_not_configured'};
  if (!gmailConfigured(env)) return result;
  if (!EMAIL.test(email)) return {...result,status:'invalid_recipient'};
  let url;
  try { url = new URL(activationUrl); } catch { return {...result,status:'invalid_activation_url'}; }
  const allowed = env.ENVIRONMENT === 'qa'
    ? ['galvicare-0-5-qa.mrgalvipro.workers.dev']
    : ['www.galvipro.com','galvipro.com','galvicare-0-5-production.mrgalvipro.workers.dev'];
  if (url.protocol !== 'https:' || !allowed.includes(url.hostname) || url.username || url.password || url.port || !/(?:^|&)galviaccess=gv[anp]1_[a-zA-Z0-9]+$/.test(url.hash.slice(1))) return {...result,status:'invalid_activation_url'};
  const setup=/(?:^|&)galviaccess=gvn1_/.test(url.hash.slice(1));
  const reset=/(?:^|&)galviaccess=gvp1_/.test(url.hash.slice(1));
  const sender=clean(env.GMAIL_FROM_EMAIL);
  if (sender && !EMAIL.test(sender)) return {...result,status:'invalid_sender'};
  const signal = AbortSignal.timeout(10000);
  try {
    const tokenResponse = await fetch(TOKEN_URL,{method:'POST',signal,headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
      client_id:clean(env.GMAIL_OAUTH_CLIENT_ID),client_secret:clean(env.GMAIL_OAUTH_CLIENT_SECRET),
      refresh_token:clean(env.GMAIL_OAUTH_REFRESH_TOKEN),grant_type:'refresh_token'
    })});
    if (!tokenResponse.ok) return {...result,attempted:true,status:'oauth_failed',provider_status:tokenResponse.status};
    const {access_token}=await tokenResponse.json();
    if (typeof access_token!=='string'||!access_token) return {...result,attempted:true,status:'oauth_failed'};
    const raw=encodeRaw([
      ...(sender ? ['From: GalviCare <'+sender+'>'] : []),
      'To: '+email,
      setup ? 'Subject: Set up your GalviCare account' : reset ? 'Subject: Reset your GalviChart password' : 'Subject: Verify your GalviCare access',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      '', setup ? 'You requested a GalviCare account during GalviTriage.' : reset ? 'A password reset was requested for your GalviChart account.' : 'Your Business Physician has made an update available in GalviCare.',
      setup ? 'Use this one-time link to verify your email and enter your existing password or create one:' : reset ? 'Use this one-time link to choose a new password:' : 'Use this one-time link to securely access your existing GalviChart:',
      '', url.href, '', setup ? 'This link expires in 30 minutes. If you did not request it, disregard this email.' : reset ? 'This link expires in 30 minutes. If you did not request a reset, disregard this email.' : 'This invitation expires in 24 hours. If you did not expect it, disregard this email.',
      '', 'GalviCare | Know Your Business Health'
    ].join('\r\n'));
    const response=await fetch(SEND_URL,{method:'POST',signal,headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json'},body:JSON.stringify({raw})});
    if(!response.ok) return {...result,attempted:true,status:'send_failed',provider_status:response.status};
    const message=await response.json();
    return {...result,attempted:true,status:typeof message?.id==='string'&&message.id?'accepted':'send_unconfirmed',provider_status:response.status};
  } catch { return {...result,attempted:true,status:signal.aborted?'timeout':'provider_error'}; }
}
