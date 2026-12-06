import day7Worker from './day7-entry.js';
import { prepareQaAccountContinuity } from './day9-galvicare-continuity.js';
import { GVError, context, failure, headers, requireRuntime, jsonBody, success, hash } from './day5-common.js';
import { activateCustomerAccess, loginCustomerAccess, requestCustomerPasswordReset, requestFirstCustomerAccount, firstCustomerAccountStatus, customerAccessReadiness } from './domain/day7-customer-access-service.js';

export const DAY7_CUSTOMER_ACCESS_RUNTIME='galvicare_1_0_returning_customer_access_v2';
const ACTIVATE='/api/v1/day7/customer-access/activate';
const LOGIN='/api/v1/day7/customer-access/login';
const RESET='/api/v1/day7/customer-access/forgot-password';
const READY='/api/v1/day7/customer-access/readiness';
const INVITE_SCOPE='day7:customer-access:invite';

function wrap(response){
  if(!response)return response;
  const h=new Headers(response.headers);h.set('X-Galvi-Day7-Customer-Access',DAY7_CUSTOMER_ACCESS_RUNTIME);
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers:h});
}

/*
 * P0-15 returning-customer recovery.
 *
 * The clinician invitation is intentionally one-time. After the first successful
 * activation, gv1_customer_login_invites.consumed_at is set. A browser retry, a
 * previously-open tab, or a second click therefore reaches activateCustomerAccess
 * with the same valid token and receives GV_CUSTOMER_ACCESS_INVITE_EXPIRED / 401.
 * That was the Human E2E defect: the browser remained in invitation mode even though
 * the canonical customer account/password had already been established.
 *
 * Recover only the narrow consumed-invite case while the original invitation is
 * still unrevoked and unexpired. The consumed token is never sufficient by itself:
 * resolve only its canonical principal, then reuse loginCustomerAccess so the stored
 * password verifier, lockout, Business-Physician queue scope, canonical BHR selection,
 * session issuance and audit rules remain authoritative. Missing/revoked/expired
 * invitations keep the original fail-closed response. No D1 repair is performed.
 */
async function recoverConsumedInvite(env,ctx,input,originalError){
  if(originalError?.code!=='GV_CUSTOMER_ACCESS_INVITE_EXPIRED')throw originalError;
  const raw=String(input?.invite_token||'').trim();
  if(!raw.startsWith('gva1_'))throw originalError;
  const inviteHash=await hash(INVITE_SCOPE,raw);
  const invite=await env.DB.prepare(`SELECT principal_id,bmr_id,consumed_at,revoked_at,expires_at FROM gv1_customer_login_invites WHERE invite_hash=? LIMIT 1`).bind(inviteHash).first();
  if(!invite?.consumed_at||invite.revoked_at||!invite.expires_at||Date.parse(invite.expires_at)<=Date.now())throw originalError;
  const principal=await env.DB.prepare(`SELECT email FROM gv1_founders WHERE founder_id=? LIMIT 1`).bind(invite.principal_id).first();
  if(!principal?.email)throw originalError;
  const data=await loginCustomerAccess(env,ctx,{email:principal.email,password:input?.password});
  if(data?.principal_id!==invite.principal_id||data?.bmr_id!==invite.bmr_id){
    throw new GVError('GV_CUSTOMER_ACCESS_SCOPE_MISMATCH','The returning GalviCare record no longer matches this invitation. Contact GalviCare support.',409);
  }
  return {...data,activation_replay:true,manual_repair:'NO'};
}

export default {async fetch(request,env,executionContext){
  const url=new URL(request.url),path=url.pathname.replace(/\/+$/,'')||'/';
  if(!path.startsWith('/api/v1/day7/customer-access/'))return day7Worker.fetch(request,env,executionContext);
  const ctx=context(request,env);
  try{
    requireRuntime(env,ctx);
    if(ctx.origin&&!ctx.allowedOrigins.includes(ctx.origin))throw new GVError('GV_CORS_DENIED','The request origin is not allowed.',403);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:headers(ctx)});
    if(path===READY&&request.method==='GET')return wrap(success(ctx,await customerAccessReadiness(env),200,'ok',{manual_repair:'NO'}));
    if(ctx.environment==='qa'&&request.method==='POST'){
      if(path==='/api/v1/day7/customer-access/account-setup-status')
        return wrap(success(ctx,await firstCustomerAccountStatus(env,await jsonBody(request)),200,'ok'));
      if(path==='/api/v1/day7/customer-access/account-setup-prepare'){
        const input=await jsonBody(request);
        if(!await prepareQaAccountContinuity(env,executionContext,input?.session_id))
          throw new GVError('GV_LINEAGE_REQUIRED','GalviCare needs a submitted GalviTriage with a business and email address before account setup.',409);
        return wrap(success(ctx,await firstCustomerAccountStatus(env,input),200,'ok'));
      }
      if(path==='/api/v1/day7/customer-access/account-setup'){
        const input=await jsonBody(request);
        if(typeof input?.session_id!=='string'||!/^gt_[A-Za-z0-9_-]{5,92}$/.test(input.session_id))
          throw new GVError('GV_REQ_BODY_INVALID','A GalviTriage submission is required to request a setup email.',400);
        let result;
        if(env.GALVICHART_RESET_MAIL){
          const delivery=await env.GALVICHART_RESET_MAIL.fetch('https://galvivault-day8-qa.mrgalvipro.workers.dev/api/v1/internal/qa/account-setup-mail',{
            method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:input?.session_id})
          });
          if(!delivery.ok)throw new GVError('GV_EMAIL_UNAVAILABLE','QA account setup email is temporarily unavailable. Try again.',503);
          result=(await delivery.json()).data;
        }else{
          result=await requestFirstCustomerAccount(env,input);
        }
        const messages={
          accepted:'The email provider accepted your setup message. Check your inbox and spam folder, then return to this tab after creating your password.',
          recent_request:'A setup request is already in progress or was recently sent. Check your inbox and spam folder, or retry in five minutes.',
          already_active:'Your account is active. GalviVitals will open automatically.'
        };
        const message=messages[result?.status];
        if(!message)throw new GVError('GV_EMAIL_UNAVAILABLE','A setup email could not be sent. Confirm the email on your GalviTriage submission and try again.',503);
        return wrap(success(ctx,{message},202,'accepted'));
      }
    }
    if(path===RESET&&request.method==='POST'){
      const input=await jsonBody(request);
      const delivery=(async()=>{
        if(ctx.environment==='qa'&&env.GALVICHART_RESET_MAIL){
          const response=await env.GALVICHART_RESET_MAIL.fetch('https://galvivault-day8-qa.mrgalvipro.workers.dev/api/v1/internal/qa/password-reset-mail',{
            method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:input?.email})
          });
          if(response.status!==204)throw new Error('QA mail worker rejected the recovery request');
          return;
        }
        await requestCustomerPasswordReset(env,input);
      })().catch(()=>console.warn('GalviCare password recovery request could not be completed'));
      if(executionContext?.waitUntil)executionContext.waitUntil(delivery);
      else await delivery;
      return wrap(success(ctx,{message:'If this email is eligible, a password reset link will arrive shortly.'},202,'accepted'));
    }
    if(path===ACTIVATE&&request.method==='POST'){
      const input=await jsonBody(request);
      let data,recovered=false;
      try{data=await activateCustomerAccess(env,ctx,input);}
      catch(error){data=await recoverConsumedInvite(env,ctx,input,error);recovered=true;}
      return wrap(success(ctx,data,recovered?200:201,recovered?'ok':'created',{manual_repair:'NO',customer_access:recovered?'consumed_invite_authenticated_recovery':'invite_to_existing_bhr',activation_replay:recovered}));
    }
    if(path===LOGIN&&request.method==='POST'){
      const data=await loginCustomerAccess(env,ctx,await jsonBody(request));
      return wrap(success(ctx,data,200,'ok',{manual_repair:'NO',customer_access:'physician_queue_only'}));
    }
    throw new GVError('GV_NOT_FOUND','Returning-customer access route was not found.',404);
  }catch(error){return wrap(failure(ctx,error));}
}};
