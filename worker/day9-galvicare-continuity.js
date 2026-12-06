import day7dWorker from './day7d-engine.js';
import day2Worker from './day2.js';

const text = (value) => String(value ?? '').trim();
const enabled = (value) => text(value).toLowerCase() === 'true';

function isDay9BridgeEnabled(env) {
  return text(env?.ENVIRONMENT).toLowerCase() === 'qa' &&
    enabled(env?.GALVIVAULT_DAY9_CONTINUITY_BRIDGE);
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

export function buildDay9CanonicalContinuityInput(payload = {}) {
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

export function isLegacyFounderSessionCollision(status, body) {
  if (Number(status) !== 500) return false;
  const message = `${text(body?.error)} ${text(body?.message)} ${text(body?.detail)}`;
  return /UNIQUE constraint failed:\s*founders\.founder_id/i.test(message);
}

function safeJson(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      ...extraHeaders
    }
  });
}

async function attachCanonicalContinuity(env, ctx, payload) {
  const continuity = buildDay9CanonicalContinuityInput(payload);
  if (!continuity) {
    throw new Error('Day 9 canonical continuity input is incomplete after a successful GalviTriage submission.');
  }

  const legacySessionId = text(payload?.session?.session_id || payload?.session_id);
  const correlation = text(payload?.correlation_id || payload?.session?.correlation_id) || `day9-${legacySessionId}`;
  const request = new Request('https://galvivault.internal/api/v1/sessions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': `day9-galvicare-${legacySessionId}`,
      'X-Correlation-Id': correlation,
      'X-GalviVault-Actor-Id': 'galvicare_day9_continuity_bridge',
      'X-GalviVault-Actor-Type': 'service'
    },
    body: JSON.stringify(continuity)
  });

  const response = await day2Worker.fetch(request, env, ctx);
  if (!response.ok) {
    let failure = {};
    try { failure = await response.clone().json(); } catch {}
    const code = text(failure?.error?.code || failure?.error_code || failure?.status || 'unknown');
    throw new Error(`Day 9 canonical continuity rejected: ${code}`);
  }
  return response;
}

export async function prepareQaAccountContinuity(env, ctx, sessionId) {
  if (env.ENVIRONMENT !== 'qa' || typeof sessionId !== 'string' || !/^gt_[A-Za-z0-9_-]{5,92}$/.test(sessionId)) return false;
  const db = env.DB;
  const bound = await db.prepare(`SELECT bmr_id FROM gv1_assessment_sessions
    WHERE source='galvicare' AND client_session_key=?`).bind(`galvicare:${sessionId}`).first();
  if (bound?.bmr_id) return true;
  const intake = await db.prepare(`SELECT f.email,f.first_name,f.last_name,f.consent_status,
    v.venture_name,v.stage,v.industry,v.revenue_range
    FROM sessions s JOIN ventures v ON v.session_id=s.session_id
    JOIN founders f ON f.founder_id=v.founder_id
    WHERE s.session_id=? ORDER BY v.updated_at DESC,v.created_at DESC LIMIT 1`).bind(sessionId).first();
  if (!intake?.email || !intake?.venture_name || !['accepted','granted','approved'].includes(text(intake.consent_status).toLowerCase())) return false;
  await attachCanonicalContinuity(env, ctx, {
    session_id: sessionId,
    founder: {email:intake.email,first_name:intake.first_name,last_name:intake.last_name,consent:true},
    venture: intake
  });
  return true;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return day7dWorker.fetch(request, env, ctx);

    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/api') {
      return day7dWorker.fetch(request, env, ctx);
    }

    let payload;
    try { payload = await request.clone().json(); }
    catch { return day7dWorker.fetch(request, env, ctx); }

    const action = text(payload?.action);
    const bridgeEnabled = isDay9BridgeEnabled(env);
    const runtimeHeaders = bridgeEnabled
      ? { 'X-GalviVault-Day9-Continuity-Runtime': 'active' }
      : {};

    if (action === 'health_check') {
      const response = await day7dWorker.fetch(request, env, ctx);
      return bridgeEnabled ? withHeaders(response, runtimeHeaders) : response;
    }

    if (action !== 'submit_triage') {
      return day7dWorker.fetch(request, env, ctx);
    }

    const galviCareResponse = await day7dWorker.fetch(request, env, ctx);
    if (!galviCareResponse.ok) {
      let body = {};
      try { body = await galviCareResponse.clone().json(); } catch {}
      if (isLegacyFounderSessionCollision(galviCareResponse.status, body)) {
        return safeJson({
          success: false,
          status: 'conflict',
          error_code: 'GALVICARE_SESSION_IDENTITY_CONFLICT',
          message: 'This browser session is already bound to a different founder identity. Start a fresh GalviCare session and resubmit; no canonical Day 9 continuity record was created.'
        }, 409, { ...runtimeHeaders, 'X-GalviVault-Day9-Continuity': 'fresh-session-required' });
      }
      return bridgeEnabled ? withHeaders(galviCareResponse, runtimeHeaders) : galviCareResponse;
    }

    if (!bridgeEnabled) return galviCareResponse;
    if (!env?.DB) {
      return safeJson({
        success: false,
        status: 'error',
        error_code: 'DAY9_CANONICAL_CONTINUITY_UNAVAILABLE',
        message: 'GalviCare submission succeeded, but the QA canonical continuity bridge is unavailable.'
      }, 503, { ...runtimeHeaders, 'X-GalviVault-Day9-Continuity': 'unavailable' });
    }

    try {
      await attachCanonicalContinuity(env, ctx, payload);
    } catch (error) {
      console.error('Day 9 GalviCare canonical continuity bridge', error?.message || error);
      return safeJson({
        success: false,
        status: 'error',
        error_code: 'DAY9_CANONICAL_CONTINUITY_FAILED',
        message: 'GalviCare submission could not be attached to the canonical QA Business Health Record. The run stopped safely.'
      }, 500, { ...runtimeHeaders, 'X-GalviVault-Day9-Continuity': 'failed' });
    }

    return withHeaders(galviCareResponse, {
      ...runtimeHeaders,
      'X-GalviVault-Day9-Continuity': 'attached'
    });
  }
};