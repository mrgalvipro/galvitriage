import { handleGalviLab } from './routes/galvilab.js';
import {productionEmailCanary} from './production-email-canary.js';
import productionWorker from './production-entry.js';
import canonicalWorker from './day2.js';
import clinicianWorker from './day8-entry.js';
import invitationWorker from './day8-day7-entry.js';
import customerWorker from './day7-customer-entry.js';
import customerAccessPage,{newUserPage} from './production-customer-access-page.js';
import { hash } from './day5-common.js';

const text = (value) => String(value ?? '').trim();
const enabled = (value) => text(value).toLowerCase() === 'true';

function productionBridgeEnabled(env) {
  return text(env?.ENVIRONMENT).toLowerCase() === 'production' &&
    text(env?.APP_ENV).toLowerCase() === 'production' &&
    enabled(env?.GALVIVAULT_DAY9_CONTINUITY_BRIDGE) &&
    !enabled(env?.FIXTURE_MODE);
}

function withHeaders(response, extraHeaders = {}) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function safeJson(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-GalviCare-Environment': 'production',
      ...extraHeaders
    }
  });
}

export function buildProductionCanonicalContinuityInput(payload = {}) {
  const legacySessionId = text(payload?.session?.session_id || payload?.session_id);
  const founder = payload?.founder && typeof payload.founder === 'object' ? payload.founder : {};
  const venture = payload?.venture && typeof payload.venture === 'object' ? payload.venture : {};
  if (!legacySessionId || !text(founder.email) || !text(venture.venture_name)) return null;

  return {
    client_session_key: `galvicare:${legacySessionId}`,
    source: 'galvicare',
    current_stage: 'GalviTriage',
    founder: {
      email: text(founder.email),
      first_name: text(founder.first_name) || undefined,
      last_name: text(founder.last_name) || undefined,
      phone: text(founder.phone) || undefined,
      consent_status: founder.consent === true ? 'approved' : 'missing'
    },
    venture: {
      venture_name: text(venture.venture_name),
      stage: text(venture.organization_stage || venture.stage) || undefined,
      website: text(venture.website) || undefined,
      industry: text(venture.industry) || undefined,
      revenue_range: text(venture.revenue_range) || undefined
    }
  };
}

async function attachCanonicalContinuity(env, ctx, payload) {
  const continuity = buildProductionCanonicalContinuityInput(payload);
  if (!continuity) {
    throw new Error('Production canonical continuity input is incomplete after successful GalviTriage submission.');
  }

  const legacySessionId = text(payload?.session?.session_id || payload?.session_id);
  const correlation = text(payload?.correlation_id || payload?.session?.correlation_id) || `prod-day9-${legacySessionId}`;
  const request = new Request('https://galvivault.internal/api/v1/sessions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': `prod-day9-galvicare-${legacySessionId}`,
      'X-Correlation-Id': correlation,
      'X-GalviVault-Actor-Id': 'galvicare_production_continuity_bridge',
      'X-GalviVault-Actor-Type': 'service'
    },
    body: JSON.stringify(continuity)
  });

  const response = await canonicalWorker.fetch(request, env, ctx);
  if (!response.ok) {
    let failure = {};
    try { failure = await response.clone().json(); } catch {}
    const code = text(failure?.error?.code || failure?.error_code || failure?.status || 'unknown');
    throw new Error(`Production canonical continuity rejected: ${code}`);
  }
  return response;
}

async function integrationReady(env) {
  if (!env?.DB || typeof env.DB.prepare !== 'function') return false;
  const migration = await env.DB.prepare("SELECT migration_id, name, environment FROM gv1_schema_migrations WHERE migration_id='0006' AND name='day8_operator_device_auth' AND environment='production' LIMIT 1").first();
  if (!migration) return false;
  const tables = await env.DB.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('gv8_operator_credentials','gv8_operator_invitations','gv8_auth_challenges','gv8_operator_sessions')").first();
  return Number(tables?.count || 0) === 4;
}

function isClinicianApi(pathname) {
  return pathname.startsWith('/api/v1/operator/');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const bridgeEnabled = productionBridgeEnabled(env);
    const runtimeHeaders = bridgeEnabled
      ? {
          'X-GalviVault-Day9-Continuity-Runtime': 'active',
          'X-GalviVault-Production-Integration': 'day9-production-v1'
        }
      : {};

    // GalviLab uses the existing production session and clinician identity authority.
    if (bridgeEnabled && /^\/api\/v1\/(galvilab\/customer|operator\/galvilab)(?:\/|$)/.test(url.pathname)) {
      const kind=url.pathname.startsWith('/api/v1/operator/')?'clinician':'customer';
      const labEnv={...env,ALLOWED_ORIGINS:[env.ALLOWED_ORIGINS,env.ALLOWED_ORIGIN,'https://galvicare-0-5-production.mrgalvipro.workers.dev'].filter(Boolean).join(',')};
      return withHeaders(await handleGalviLab(request,labEnv,ctx,kind),runtimeHeaders);
    }
    if (bridgeEnabled && url.pathname === '/galvicare' && ['GET','HEAD'].includes(request.method) && env.ASSETS) {
      return withHeaders(await env.ASSETS.fetch(request),runtimeHeaders);
    }
    if (bridgeEnabled && (url.pathname === '/access/canary' || url.pathname.startsWith('/access/canary/'))) return productionEmailCanary(request,env);
    if (bridgeEnabled && ['/access','/new-user'].includes(url.pathname) && ['GET','HEAD'].includes(request.method)) {
      const inline=url.pathname==='/access'&&url.searchParams.get('inline')==='1';
      return new Response(request.method === 'HEAD' ? null : url.pathname==='/new-user'?newUserPage:customerAccessPage, {headers:{
        'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':inline?'strict-origin':'no-referrer',
        'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
        'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors "+(inline?"'self' https://mrgalvipro.github.io https://galvipro.com https://www.galvipro.com":"'none'")+"; base-uri 'none'; form-action 'none'",
        ...runtimeHeaders
      }});
    }
    const customerOrigins=['https://www.galvipro.com','https://galvipro.com','https://mrgalvipro.github.io'];
    const browserOrigin=request.headers.get('Origin');
    const customerOrigin=customerOrigins.includes(browserOrigin)?browserOrigin:null;
    const browserCors=customerOrigin?{'Access-Control-Allow-Origin':customerOrigin,'Vary':'Origin'}:{};
    if(bridgeEnabled&&url.pathname==='/access/chart'&&request.method==='OPTIONS'&&customerOrigin)
      return new Response(null,{status:204,headers:{...browserCors,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Galvi-Customer-Access'}});
    if (bridgeEnabled && url.pathname === '/access/chart' && request.method === 'POST') {
      const origin=request.headers.get('Origin');
      if(origin && origin!==url.origin&&!customerOrigin) return safeJson({success:false},403,runtimeHeaders);
      const chartHeaders={...runtimeHeaders,...browserCors};
      const token=request.headers.get('X-Galvi-Customer-Access')||'';
      if(!/^gvs1_[a-f0-9]{64}$/.test(token)) return safeJson({success:false,error:{code:'GV_AUTH_REQUIRED',message:'Sign in again.'}},401,chartHeaders);
      const key=await hash('day7:customer-access:session',token);
      const session=await env.DB.prepare("SELECT s.principal_id,s.bmr_id,s.legacy_session_id FROM gv1_customer_login_sessions s JOIN gv1_customer_accounts a ON a.account_id=s.account_id AND a.principal_id=s.principal_id WHERE s.session_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND a.status='active'").bind(key,new Date().toISOString()).first();
      if(!session) return safeJson({success:false,error:{code:'GV_AUTH_REQUIRED',message:'Sign in again.'}},401,chartHeaders);
      const req=new Request(url.origin+'/api/v1/day4/chart',{method:'POST',headers:{'Content-Type':'application/json','X-Galvi-Day3-Session':session.legacy_session_id},body:'{}'});
      const response=await customerWorker.fetch(req,{...env,ALLOWED_ORIGIN:url.origin,ALLOWED_ORIGINS:url.origin},ctx);
      const payload=await response.json();
      if(!response.ok||payload?.data?.activated!==true||payload?.data?.principal_id!==session.principal_id||payload?.data?.bmr_id!==session.bmr_id) return safeJson({success:false,error:{code:'GV_AUTH_FORBIDDEN',message:'Record unavailable.'}},403,chartHeaders);
      return safeJson(payload,200,chartHeaders);
    }
    if (bridgeEnabled && ['/api/v1/day7/customer-access/login','/api/v1/day7/customer-access/activate','/api/v1/day7/customer-access/readiness','/api/v1/day7/customer-access/forgot-password','/api/v1/day7/customer-access/account-setup','/api/v1/day7/customer-access/account-setup-status'].includes(url.pathname)) {
      const origin=request.headers.get('Origin');
      const setupOrigin=/\/(account-setup(?:-status)?|login)$/.test(url.pathname)&&customerOrigin;
      if(origin && origin!==url.origin && !setupOrigin) return safeJson({success:false,error:{code:'GV_CORS_DENIED',message:'Origin denied.'}},403,runtimeHeaders);
      const allowedOrigin=setupOrigin?origin:url.origin;
      const scopedEnv={...env,ALLOWED_ORIGIN:allowedOrigin,ALLOWED_ORIGINS:allowedOrigin};
      return withHeaders(await customerWorker.fetch(request,scopedEnv,ctx),runtimeHeaders);
    }

    if (bridgeEnabled && url.pathname.startsWith('/api/v1/day7/clinician/')) return withHeaders(await invitationWorker.fetch(request,env,ctx),runtimeHeaders);

    if (bridgeEnabled && request.method === 'GET' && (url.pathname === '/api/v1/operator/galviboard' ||
      url.pathname === '/api/v1/operator/commercial-reassessment-queue' ||
      /^\/api\/v1\/operator\/galviboard\/customer-360\/(pre_founder|operating)\/[A-Za-z0-9_-]{1,128}$/.test(url.pathname))) return withHeaders(await productionWorker.fetch(request,env,ctx),runtimeHeaders);

    if (url.pathname === '/ready' && bridgeEnabled) {
      let ready = false;
      try { ready = await integrationReady(env); } catch {}
      if (!ready) {
        return safeJson({
          success: false,
          status: 'unavailable',
          environment: 'production',
          service: 'galvicare-galvivault-production-integration',
          error_code: 'PRODUCTION_GALVIVAULT_INTEGRATION_NOT_READY',
          message: 'Production GalviVault integration schema is not ready.'
        }, 503, { ...runtimeHeaders, 'X-GalviVault-Production-Schema': 'not-ready' });
      }
      return safeJson({
        success: true,
        status: 'ready',
        environment: 'production',
        service: 'galvicare-galvivault-production-integration',
        required_schema_version: '0006',
        db_bound: true
      }, 200, { ...runtimeHeaders, 'X-GalviVault-Production-Schema': '0006' });
    }

    if (isClinicianApi(url.pathname)) {
      const response = await clinicianWorker.fetch(request, env, ctx);
      return bridgeEnabled ? withHeaders(response, runtimeHeaders) : response;
    }

    if (request.method !== 'POST' || url.pathname !== '/api') {
      const response = await productionWorker.fetch(request, env, ctx);
      return bridgeEnabled ? withHeaders(response, runtimeHeaders) : response;
    }

    let payload;
    try { payload = await request.clone().json(); }
    catch {
      const response = await productionWorker.fetch(request, env, ctx);
      return bridgeEnabled ? withHeaders(response, runtimeHeaders) : response;
    }

    const action = text(payload?.action);
    const galviCareResponse = await productionWorker.fetch(request, env, ctx);

    if (action !== 'submit_triage' || !galviCareResponse.ok || !bridgeEnabled) {
      return bridgeEnabled ? withHeaders(galviCareResponse, runtimeHeaders) : galviCareResponse;
    }

    if (!env?.DB) {
      return safeJson({
        success: false,
        status: 'error',
        error_code: 'PRODUCTION_CANONICAL_CONTINUITY_UNAVAILABLE',
        message: 'GalviCare submission succeeded, but canonical Business Health Record continuity is unavailable. The request stopped safely.'
      }, 503, { ...runtimeHeaders, 'X-GalviVault-Day9-Continuity': 'unavailable' });
    }

    try {
      await attachCanonicalContinuity(env, ctx, payload);
    } catch (error) {
      console.error('Production GalviCare canonical continuity bridge', error?.message || error);
      return safeJson({
        success: false,
        status: 'error',
        error_code: 'PRODUCTION_CANONICAL_CONTINUITY_FAILED',
        message: 'GalviCare submission could not be attached to the canonical Business Health Record. The request stopped safely.'
      }, 500, { ...runtimeHeaders, 'X-GalviVault-Day9-Continuity': 'failed' });
    }

    return withHeaders(galviCareResponse, {
      ...runtimeHeaders,
      'X-GalviVault-Day9-Continuity': 'attached'
    });
  }
};
