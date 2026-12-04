import operatorWorker from './day8-day7-entry.js';
import operatorReportingWorker from './day8-commercial-entry.js';
import { productionGovernedSight } from './day3-galvicare-1-0.js';
import day7aWorker from './worker.js';
import galviVaultWorker from './day5-entry.js';
import founderWorker from './day7-customer-entry.js';
import founderReturnWorker from './day7-commercial-entry.js';
import founderShotWorker from './day8-commercial-entry.js';

const PRODUCTION_ORIGINS = new Set([
  'https://www.galvipro.com',
  'https://galvipro.com',
  'https://mrgalvipro.github.io',
  'https://galvicare-0-5-production.mrgalvipro.workers.dev'
]);
const PRIMARY_PRODUCTION_ORIGIN = 'https://www.galvipro.com';
const DAY7B_RUNTIME_MARKER = 'day7b-production-isolation-v4';
const HUBSPOT_ADAPTER_MARKER = 'production-hubspot-upsert-v2';

function requestOrigin(request) {
  return String(request.headers.get('Origin') || '').trim();
}
function isAllowedOrigin(origin) {
  return !origin || PRODUCTION_ORIGINS.has(origin);
}
function productionEnv(env = {}, request = null) {
  const origin = request ? requestOrigin(request) : '';
  return {
    ...env,
    ENVIRONMENT: 'production',
    APP_ENV: 'production',
    RELEASE_BRANCH: 'main',
    GALVIVAULT_NAME: 'galvivault-0-5-production',
    HUBSPOT_ENABLED: 'true',
    FIXTURE_MODE: 'false',
    API_VERSION: 'v1',
    MIN_SCHEMA_VERSION: '0005',
    ALLOWED_ORIGINS: Array.from(PRODUCTION_ORIGINS).join(','),
    ALLOWED_ORIGIN: isAllowedOrigin(origin) && origin ? origin : PRIMARY_PRODUCTION_ORIGIN
  };
}
function corsHeaders(request) {
  const origin = requestOrigin(request);
  if (!origin || !PRODUCTION_ORIGINS.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key, X-Correlation-Id, X-Galvi-Role, X-Galvi-Actor-Id, X-GalviVault-Actor-Id, X-GalviVault-Actor-Type, Cache-Control, X-Galvi-Day3-Session',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}
function commonHeaders(request) {
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-GalviCare-Environment': 'production',
    'X-GalviCare-Runtime-Marker': DAY7B_RUNTIME_MARKER,
    ...corsHeaders(request)
  };
}
function json(request, body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...commonHeaders(request) }
  });
}
function forbiddenOrigin(request) {
  return !isAllowedOrigin(requestOrigin(request));
}
async function parseApiPayload(request) {
  if (request.method !== 'POST' || new URL(request.url).pathname !== '/api') return null;
  try { return await request.clone().json(); } catch { return null; }
}
function textAt(object, path, fallback = '') {
  const value = path.split('.').reduce((current, key) => current?.[key], object);
  return String(value ?? fallback).trim();
}
function hubspotProperties(payload) {
  const properties = {
    email: textAt(payload, 'founder.email'),
    firstname: textAt(payload, 'founder.first_name'),
    lastname: textAt(payload, 'founder.last_name'),
    phone: textAt(payload, 'founder.phone'),
    company: textAt(payload, 'venture.venture_name'),
    website: textAt(payload, 'venture.website')
  };
  return Object.fromEntries(Object.entries(properties).filter(([, value]) => value !== ''));
}
async function hubspotFetch(env, path, options = {}) {
  const token = String(env?.HUBSPOT_PRIVATE_APP_TOKEN || '').trim();
  if (!token) throw new Error('HUBSPOT_PRIVATE_APP_TOKEN is missing');
  const response = await fetch(`https://api.hubapi.com${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
  if (!response.ok) {
    const error = new Error(`HubSpot request failed (${response.status})`);
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body;
}
async function upsertHubSpotContact(env, payload) {
  if (String(env?.HUBSPOT_ENABLED || '').toLowerCase() !== 'true') {
    return { attempted: false, success: false, status: 'disabled', adapter: HUBSPOT_ADAPTER_MARKER };
  }
  const properties = hubspotProperties(payload);
  if (!properties.email) {
    return { attempted: false, success: false, status: 'missing_email', adapter: HUBSPOT_ADAPTER_MARKER };
  }
  const search = await hubspotFetch(env, '/crm/v3/objects/contacts/search', {
    method: 'POST',
    body: JSON.stringify({
      filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: properties.email }] }],
      properties: ['email'],
      limit: 1
    })
  });
  if (Array.isArray(search.results) && search.results.length > 0) {
    const contactId = search.results[0].id;
    const contact = await hubspotFetch(env, `/crm/v3/objects/contacts/${encodeURIComponent(contactId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ properties })
    });
    return { attempted: true, success: true, status: 'updated', contact_id: contact.id, adapter: HUBSPOT_ADAPTER_MARKER };
  }
  const contact = await hubspotFetch(env, '/crm/v3/objects/contacts', {
    method: 'POST',
    body: JSON.stringify({ properties })
  });
  return { attempted: true, success: true, status: 'created', contact_id: contact.id, adapter: HUBSPOT_ADAPTER_MARKER };
}
async function delegateGalviVault(request, env, ctx, worker = galviVaultWorker) {
  const response = await worker.fetch(request, productionEnv(env, request), ctx);
  const headers = new Headers(response.headers);
  headers.delete('Access-Control-Allow-Origin');
  headers.delete('Access-Control-Allow-Credentials');
  headers.delete('Access-Control-Allow-Headers');
  headers.delete('Access-Control-Allow-Methods');
  headers.delete('Access-Control-Max-Age');
  for (const [key, value] of Object.entries(commonHeaders(request))) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function delegate(request, env, ctx, payload = null) {
  const response = await day7aWorker.fetch(request, productionEnv(env, request), ctx);
  let responseBody = null;
  const contentType = String(response.headers.get('Content-Type') || '');
  if (payload?.action === 'submit_triage' && response.ok && contentType.includes('application/json')) {
    try {
      responseBody = await response.clone().json();
      let hubspot;
      try {
        hubspot = await upsertHubSpotContact(productionEnv(env, request), payload);
      } catch (error) {
        console.error('Production HubSpot synchronization failed', error?.body || error);
        hubspot = {
          attempted: true,
          success: false,
          status: 'failed',
          error: error?.message || String(error),
          http_status: error?.status || null,
          details: error?.body || null,
          adapter: HUBSPOT_ADAPTER_MARKER
        };
      }
      responseBody = { ...responseBody, hubspot };
    } catch (error) {
      console.error('Unable to enrich submit_triage response', error);
    }
  }
  const headers = new Headers(response.headers);
  headers.delete('Access-Control-Allow-Origin');
  headers.delete('Access-Control-Allow-Credentials');
  headers.delete('Access-Control-Allow-Headers');
  headers.delete('Access-Control-Allow-Methods');
  headers.delete('Access-Control-Max-Age');
  for (const [key, value] of Object.entries(commonHeaders(request))) headers.set(key, value);
  return new Response(responseBody ? JSON.stringify(responseBody) : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
export default {
  async fetch(request, env, ctx) {
    const pathname = new URL(request.url).pathname;
    if (request.method === 'OPTIONS') {
      if (forbiddenOrigin(request)) return json(request, { success: false, status: 'forbidden_origin' }, 403);
      return new Response(null, { status: 204, headers: commonHeaders(request) });
    }
    if (forbiddenOrigin(request)) return json(request, { success: false, status: 'forbidden_origin' }, 403);
    if (request.method === 'POST' && pathname.replace(/\/+$/, '') === '/api/v1/day3/sight') {
      const sessionId = request.headers.get('X-Galvi-Day3-Session')?.trim();
      if (!sessionId) return json(request, { success: false, error: { code: 'GV_AUTH_REQUIRED' } }, 401);
      const chartUrl = new URL('/api/v1/day4/chart', request.url);
      const chartRequest = new Request(chartUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Galvi-Day3-Session': sessionId },
        body: '{}'
      });
      const chart = await delegateGalviVault(chartRequest, env, ctx);
      const record = (await chart.json().catch(() => null))?.data;
      if (!chart.ok || !record?.activated || !record.principal_id || !record.context_id) {
        return json(request, { success: false, error: { code: 'GV_AUTH_FORBIDDEN' } }, 403);
      }
      const paid = await env.DB.prepare(`SELECT 1 AS entitled WHERE
        EXISTS (SELECT 1 FROM entitlements WHERE session_id=? AND product='GalviSight'
          AND lower(entitlement_status) IN ('active','paid','granted'))
        OR EXISTS (SELECT 1 FROM payments WHERE session_id=? AND product='GalviSight'
          AND lower(payment_status) IN ('paid','succeeded','complete'))`).bind(sessionId, sessionId).first();
      if (!paid?.entitled) return json(request, { success: false, status: 'locked', payment_required: true }, 402);
      return productionGovernedSight(request, productionEnv(env, request), {
        founderId: record.principal_id,
        contextId: record.context_id
      });
    }
    const operatorFounderPath = pathname.match(/^\/api\/v1\/operator\/principal-contexts\/[^/]+\/(founder-shot|chart)\/?$/);
    if ((request.method === 'POST' && operatorFounderPath?.[1] === 'founder-shot') ||
        (request.method === 'GET' && operatorFounderPath?.[1] === 'chart')) {
      return delegateGalviVault(request, env, ctx, founderShotWorker);
    }
    const founderPath = pathname.replace(/\/+$/, '');
    if (request.method === 'POST' && (
      founderPath === '/api/v1/day7/prefounder/account/setup' ||
      founderPath === '/api/v1/day7/prefounder/login'
    )) {
      return delegateGalviVault(request, env, ctx, founderReturnWorker);
    }
    const founderProjection = request.method === 'GET' && founderPath === '/api/v1/day7/prefounder/projection';
    const founderCareEvent = request.method === 'POST' && founderPath === '/api/v1/day7/prefounder/care-events';
    if (request.method === 'POST' && founderPath === '/api/v1/day7/prefounder/bootstrap') {
      return delegateGalviVault(request, env, ctx, founderWorker);
    }
    if (founderProjection || founderCareEvent || (request.method === 'POST' && founderPath === '/api/v1/day7/prefounder/readiness-interpretation')) {
      if (!request.headers.get('X-Galvi-Day3-Session')?.trim()) {
        return json(request, { success: false, error: { code: 'GV_AUTH_REQUIRED', message: 'An authenticated Founder session is required.' } }, 401);
      }
      return delegateGalviVault(request, env, ctx, founderWorker);
    }
    if (request.method === 'GET' && pathname === '/operator') {
      return Response.redirect(new URL('/operator/', request.url), 308);
    }
    if (['GET', 'HEAD'].includes(request.method) && pathname.startsWith('/operator/')) {
      const assetUrl = new URL(request.url);
      assetUrl.pathname = pathname.slice('/operator'.length);
      const asset = await operatorWorker.fetch(new Request(assetUrl, request), productionEnv(env, request), ctx);
      if ([301,302,303,307,308].includes(asset.status) && asset.headers.get('Location')) {
        const target = new URL(asset.headers.get('Location'), assetUrl);
        if (target.origin === assetUrl.origin && target.pathname.startsWith('/') && !target.pathname.startsWith('/operator/')) {
          target.pathname = '/operator' + target.pathname;
          return Response.redirect(target, asset.status);
        }
      }
      if (request.method !== 'GET' || !asset.ok || !asset.headers.get('Content-Type')?.startsWith('text/html')) {
        return asset;
      }
      const title = ['/galviboard.html','/galviboard'].includes(assetUrl.pathname)
        ? 'GalviBoard™ | Production'
        : 'GalviStudio Production Operator Workspace';
      return new HTMLRewriter()
        .on('title', { element: element => element.setInnerContent(title) })
        .on('header .qa', { element: element => element.setInnerContent('PRODUCTION') })
        .transform(asset);
    }
    if (request.method === 'GET' && (pathname === '/api/v1/operator/galviboard' ||
      pathname === '/api/v1/operator/commercial-reassessment-queue' ||
      /^\/api\/v1\/operator\/galviboard\/customer-360\/(pre_founder|operating)\/[A-Za-z0-9_-]{1,128}$/.test(pathname))) {
      return delegateGalviVault(request, env, ctx, operatorReportingWorker);
    }
    if (pathname.startsWith('/api/v1/operator/') || pathname.startsWith('/api/v1/day7/clinician/')) {
      return delegateGalviVault(request, env, ctx, operatorWorker);
    }
    if (pathname === '/ready' || pathname.startsWith('/api/v1/')) return delegateGalviVault(request, env, ctx);
    if (request.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      return json(request, {
        success: true,
        service: 'GalviCare 0.5 Worker',
        environment: 'production',
        release_branch: 'main',
        galvivault: 'galvivault-0-5-production',
        runtime_marker: DAY7B_RUNTIME_MARKER,
        day7a_runtime_marker: 'day7a-payment-products-v1',
        allowed_origins: Array.from(PRODUCTION_ORIGINS),
        hubspot_enabled: true,
        hubspot_credential_present: Boolean(String(env?.HUBSPOT_PRIVATE_APP_TOKEN || '').trim()),
        hubspot_adapter: HUBSPOT_ADAPTER_MARKER,
        fixture_mode: false,
        stripe_mode: /^(?:sk|rk)_live_/.test(String(env?.STRIPE_SECRET_KEY || '').trim()) ? 'live' : 'unverified',
        api_version: 'v1',
        required_schema_version: '0005',
        db_bound: Boolean(env?.DB)
      });
    }
    const payload = await parseApiPayload(request);
    const action = String(payload?.action || '').trim();
    if (action === 'health_check') {
      return json(request, {
        success: true,
        action,
        environment: 'production',
        release_branch: 'main',
        galvivault: 'galvivault-0-5-production',
        runtime_marker: DAY7B_RUNTIME_MARKER,
        day7a_runtime_marker: 'day7a-payment-products-v1',
        allowed_origins: Array.from(PRODUCTION_ORIGINS),
        hubspot_enabled: true,
        hubspot_credential_present: Boolean(String(env?.HUBSPOT_PRIVATE_APP_TOKEN || '').trim()),
        hubspot_adapter: HUBSPOT_ADAPTER_MARKER,
        fixture_mode: false,
        api_version: 'v1',
        required_schema_version: '0005',
        db_bound: Boolean(env?.DB)
      });
    }
    const intakeStage = String(payload?.venture?.organization_stage || '').trim().toLowerCase();
    if (action === 'submit_triage' && intakeStage === 'idea') {
      return json(request, {
        success: false,
        action,
        error: { code: 'GV_FOUNDER_READINESS_REQUIRED' },
        message: 'Idea-stage assessments must use Founder Readiness.'
      }, 422);
    }
    if (action === 'get_fixture_result' || action === 'grant_test_override') {
      return json(request, { success: false, action, status: 'not_found', message: 'QA-only capability is unavailable in production.' }, 404);
    }
    return delegate(request, env, ctx, payload);
  }
};
