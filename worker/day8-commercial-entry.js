import { handleGalviLab } from './routes/galvilab.js';
import { requestCustomerPasswordReset, requestFirstCustomerAccount } from './domain/day7-customer-access-service.js';
import { gmailConfigured } from './domain/gmail-patient-notification.js';
import day8Worker from './day8-day7-entry.js';
import { GVError, context, failure, headers, jsonBody, requireRuntime, success } from './day5-common.js';
import { requireClinicianIdentity } from './auth/operator-identity.js';
import { generateFounderShot, pendingReassessments } from './domain/day7-commercial-care-service.js';
import { recordPreFounderCommercialReassessment } from './domain/day7-commercial-reassessment-service.js';
import { applyLifecycleReview, latestFounderShot, pendingLifecycleReviews } from './domain/day7-lifecycle-service.js';
import { buildGalviBoard } from './domain/day7-galviboard-enriched-service.js';
import { operatingSessionLineage } from './domain/operating-session-lineage.js';
import { operatingFounderEvidence } from './domain/operating-founder-evidence.js';

export const DAY8_COMMERCIAL_RUNTIME='galvivault_day8_commercial_foundershot_v1';
const SHOT=/^\/api\/v1\/operator\/principal-contexts\/([^/]+)\/founder-shot$/;
const CHART=/^\/api\/v1\/operator\/principal-contexts\/([^/]+)\/chart$/;
const CUSTOMER_360=/^\/api\/v1\/operator\/galviboard\/customer-360\/(pre_founder|operating)\/([A-Za-z0-9_-]{1,128})$/;
const OPERATING_FOUNDER_SHOT=/^\/api\/v1\/operator\/business-medical-records\/([A-Za-z0-9_-]{1,128})\/founder-shot$/;
const PREFOUNDER_START=/^\/api\/v1\/operator\/principal-contexts\/([A-Za-z0-9_-]{1,128})\/treatment-start$/;
const APPLY=/^\/api\/v1\/operator\/lifecycle-reviews\/([^/]+)\/apply$/;
const COMMERCIAL_REASSESS=/^\/api\/v1\/operator\/commercial-reassessments\/([^/]+)$/;
const REASSESS='/api/v1/operator/commercial-reassessment-queue';
const LIFECYCLE='/api/v1/operator/lifecycle-review-queue';
const GALVIBOARD='/api/v1/operator/galviboard';
const first=(db,sql,...p)=>db.prepare(sql).bind(...p).first();
const parse=(v,f={})=>{try{return typeof v==='object'&&v!==null?v:JSON.parse(v||'')}catch{return f}};
function wrap(response){const h=new Headers(response.headers);h.set('X-Galvi-Day8-Commercial',DAY8_COMMERCIAL_RUNTIME);return new Response(response.body,{status:response.status,statusText:response.statusText,headers:h});}
async function commercialForContext(env,contextId){const order=await first(env.DB,'SELECT * FROM gv1_commercial_care_orders WHERE context_id=? ORDER BY created_at DESC LIMIT 1',contextId);if(!order)return{order:null,queue:null};const queue=await first(env.DB,'SELECT queue_id,status,reason_code,source_completion_ref,created_at,customer_confirmed_at,reviewed_at,physician_decision_json FROM gv1_care_reassessment_queue WHERE order_id=?',order.order_id);return{order:{...order,required_completion_keys:parse(order.required_completion_keys_json,[]),completed_completion_keys:parse(order.completed_completion_keys_json,[])},queue:queue?{...queue,physician_decision:parse(queue.physician_decision_json,null)}:null};}
export function buildCustomerIntelligence(chart, order, operatingRecord = null, treatmentStartedAt = null, productPayments = []) {
  const payment = productPayments[0];
  const buyer = order?.status === 'checkout_started' || Boolean(order?.paid_at || payment);
  const events = [
    ['Business Health Record opened', operatingRecord?.opened_at],
    ['Clinic review requested', chart.clinic?.requested_at],
    ['Confirmed treatment started', treatmentStartedAt],
    ['Commercial order recorded', order?.created_at],
    ['Verified payment recorded', order?.paid_at],
    ...productPayments.map(({product, paid_at}) => [product + ' payment verified', paid_at]),
    ['Fulfillment completed', order?.completed_at],
    ['Customer confirmed fulfillment', order?.customer_confirmed_at]
  ];
  return {
    source: 'galvivault_d1',
    intent: {
      status: buyer ? 'Buyer' : 'Unknown',
      observed_at: buyer ? (payment?.paid_at ?? order?.paid_at ?? order?.created_at ?? null) : null,
      explanation: buyer
        ? 'First-party checkout or verified payment evidence.'
        : 'No eligible first-party intent evidence recorded.'
    },
    timeline: events.filter(([, timestamp]) => Boolean(timestamp))
      .map(([label, occurred_at]) => ({ label, occurred_at }))
      .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)),
    product_payments: productPayments,
    commercial: order ? {
      service_code: order.service_code,
      status: order.status,
      paid_at: order.paid_at ?? null,
      completed_at: order.completed_at ?? null
    } : null
  };
}

async function enrichChart(request,env,executionContext,path){const m=path.match(CHART);if(request.method!=='GET'||!m)return null;const downstream=await day8Worker.fetch(request,env,executionContext);if(!downstream.ok)return downstream;const body=await downstream.clone().json().catch(()=>null);if(!body?.success)return downstream;const contextId=decodeURIComponent(m[1]),founder_snapshot=await latestFounderShot(env,contextId),commercial=await commercialForContext(env,contextId);return new Response(JSON.stringify({...body,data:{...body.data,chart:{...body.data.chart,founder_snapshot,commercial}}}),{status:downstream.status,headers:downstream.headers});}

async function preFounderTreatmentStart(db,id) {
  return first(db,'SELECT occurred_at FROM gv8_prefounder_treatment_starts WHERE context_id=?',id);
}

export async function recordPreFounderTreatmentStart(db,id,operatorId,occurredAt,asOf) {
  const occurred = typeof occurredAt === 'string' ? Date.parse(occurredAt) : NaN;
  if (!Number.isFinite(occurred) || occurred > Date.parse(asOf)) {
    throw new GVError('GV_REQ_SCHEMA','Enter a valid treatment start time in the past.',422);
  }
  const plan = await first(db,`SELECT p.event_id,p.created_at FROM gv1_prefounder_care_events p
    JOIN gv1_principal_contexts c ON c.context_id=p.context_id
    WHERE p.context_id=? AND p.event_type='physician_plan' AND p.actor_type='business_physician'
      AND c.lifecycle_state='pre_founder' AND c.record_mode='principal_only'
      AND c.venture_id IS NULL AND c.bmr_id IS NULL
    ORDER BY julianday(p.created_at),p.event_id LIMIT 1`,id);
  if (!plan || occurred < Date.parse(plan.created_at)) {
    throw new GVError('GV_SCOPE_MISMATCH','A recorded physician plan must precede the confirmed treatment start.',409);
  }
  const normalized = new Date(occurred).toISOString();
  await db.prepare(`INSERT INTO gv8_prefounder_treatment_starts
    (context_id,physician_plan_event_id,occurred_at,recorded_by,recorded_at) VALUES (?,?,?,?,?)
    ON CONFLICT(context_id) DO NOTHING`).bind(id,plan.event_id,normalized,operatorId,asOf).run();
  const saved = await preFounderTreatmentStart(db,id);
  if (saved?.occurred_at !== normalized) {
    throw new GVError('GV_SCOPE_MISMATCH','A first treatment start is already recorded.',409);
  }
  return saved;
}

export async function hasCustomer360Grant(db, operatorId, path, recordId, asOf) {
  return Boolean(await first(db, `SELECT 1 AS allowed FROM gv8_customer_360_grants
    WHERE operator_id=? AND journey_path=? AND record_id=? AND revoked_at IS NULL
      AND julianday(granted_at) <= julianday(?)
      AND (expires_at IS NULL OR julianday(expires_at) > julianday(?))
    LIMIT 1`, operatorId, path, recordId, asOf, asOf));
}

export async function operatingProductPayments(db, recordId) {
  const {results} = await db.prepare(`WITH lineage AS (${operatingSessionLineage})
    SELECT p.product, p.paid_at, p.amount_cents, p.currency
    FROM payments p
    WHERE p.payment_status='paid' AND p.paid_at IS NOT NULL AND p.stripe_session_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM lineage s
        WHERE s.bmr_id=? AND s.legacy_session=p.session_id
          AND NOT EXISTS (SELECT 1 FROM lineage other
            WHERE other.legacy_session=s.legacy_session AND other.bmr_id<>s.bmr_id))
      AND p.product IN ('GalviScore','GalviShot','GalviSight','GalviPath')
    ORDER BY julianday(p.paid_at) DESC,p.payment_id LIMIT 20`).bind(recordId).all();
  return results || [];
}

async function customer360(env, identity, path, recordId) {
  const asOf = new Date().toISOString();
  if (!await hasCustomer360Grant(env.DB, identity.operator_id, path, recordId, asOf)) {
    throw new GVError('GV_NOT_FOUND', 'Record unavailable.', 404);
  }
  const operating = path === 'operating';
  const record = operating
    ? await first(env.DB, 'SELECT opened_at FROM gv1_business_medical_records WHERE bmr_id=?', recordId)
    : await first(env.DB, `SELECT context_id FROM gv1_principal_contexts
        WHERE context_id=? AND lifecycle_state='pre_founder' AND record_mode='principal_only'
          AND venture_id IS NULL AND bmr_id IS NULL`, recordId);
  if (!record) throw new GVError('GV_NOT_FOUND', 'Record unavailable.', 404);

  const order = await first(env.DB, `SELECT service_code,status,created_at,paid_at,completed_at,customer_confirmed_at
    FROM gv1_commercial_care_orders WHERE ${operating ? 'bmr_id' : 'context_id'}=?
    ORDER BY created_at DESC,order_id DESC LIMIT 1`, recordId);
  const clinic = operating ? null : await first(env.DB, `SELECT created_at AS requested_at
    FROM gv1_prefounder_care_events WHERE context_id=? AND event_type='clinic_booking_requested'
    ORDER BY created_at LIMIT 1`, recordId);

  const started = operating ? await first(env.DB, `SELECT occurred_at
    FROM gv1_treatment_events WHERE bmr_id=? AND event_type='treatment_started'
      AND actor_type='business_physician' AND julianday(occurred_at) <= julianday(?)
    ORDER BY julianday(occurred_at),treatment_event_id LIMIT 1`, recordId, asOf) : await preFounderTreatmentStart(env.DB,recordId);
  let crmDelivery = null;
  if (operating) {
    try {
      crmDelivery = await first(env.DB,`WITH lineage AS (${operatingSessionLineage})
        SELECT t.status FROM integration_trace t
        WHERE t.integration='hubspot' AND t.event_name='contact_upsert'
          AND EXISTS (SELECT 1 FROM lineage s WHERE s.bmr_id=? AND s.legacy_session=t.session_id
            AND NOT EXISTS (SELECT 1 FROM lineage other
              WHERE other.legacy_session=s.legacy_session AND other.bmr_id<>s.bmr_id))
        ORDER BY (t.status='delivered') DESC,t.created_at DESC LIMIT 1`,recordId);
    } catch {
      crmDelivery = null;
    }
  }
  let productPayments = [];
  let productPaymentCoverage = operating ? 'available' : 'not_applicable';
  if (operating) {
    try {
      productPayments = await operatingProductPayments(env.DB, recordId);
    } catch {
      productPaymentCoverage = 'unavailable';
    }
  }
  return {
    ...buildCustomerIntelligence({clinic}, order, operating ? record : null, started?.occurred_at, productPayments),
    product_payment_coverage: productPaymentCoverage,
    crm_delivery_status: crmDelivery?.status || null
  };
}
export default {async fetch(request,env,executionContext){
  const url=new URL(request.url),path=url.pathname.replace(/\/+$/,'')||'/',ctx=context(request,env),shot=path.match(SHOT),apply=path.match(APPLY),commercialReassess=path.match(COMMERCIAL_REASSESS);
  try{
    requireRuntime(env,ctx);
    const lab=await handleGalviLab(request,env,executionContext,'clinician');if(lab)return lab;
    if(path==='/api/v1/internal/qa/password-reset-mail'||path==='/api/v1/internal/qa/account-setup-mail'){
      if(ctx.environment!=='qa'||request.method!=='POST'||ctx.origin)throw new GVError('GV_NOT_FOUND','Route unavailable.',404);
      if(!gmailConfigured(env))throw new GVError('GV_EMAIL_UNAVAILABLE','QA mail delivery is unavailable.',503);
      const input=await jsonBody(request);
      if(path.endsWith('/account-setup-mail')){
        if(!input?.session_id)return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
        return wrap(success(ctx,await requestFirstCustomerAccount(env,input),200,'ok'));
      }
      await requestCustomerPasswordReset(env,input);
      return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
    }
    if(request.method==='OPTIONS'&&path.startsWith('/api/v1/operator/'))return new Response(null,{status:204,headers:headers(ctx)});
    if(shot||apply||commercialReassess||path===REASSESS||path===LIFECYCLE||path===GALVIBOARD){const identity=await requireClinicianIdentity(request,env);if(identity.role!=='business_physician')throw new GVError('GV_AUTH_FORBIDDEN','Business Physician authorization is required.',403);
      if(path===GALVIBOARD&&request.method==='GET')return wrap(success(ctx,await buildGalviBoard(env,ctx,identity),200,'ok',{projection:'galviboard_1_0',read_only:true,source_of_truth:'galvivault_d1'}));
      if(shot&&request.method==='POST')return wrap(success(ctx,await generateFounderShot(env,ctx,decodeURIComponent(shot[1]),{role:'business_physician',id:identity.operator_id}),201,'created',{artifact:'FounderShot',ai_governance:'proposal_not_transition'}));
      if(path===REASSESS&&request.method==='GET')return wrap(success(ctx,await pendingReassessments(env),200,'ok',{queue:'commercial_treatment_reassessment'}));
      if(commercialReassess&&request.method==='POST'){const data=await recordPreFounderCommercialReassessment(env,ctx,request,identity,decodeURIComponent(commercialReassess[1]),await jsonBody(request));return wrap(success(ctx,data,200,data.idempotent_replay?'no_change':'ok',{idempotent_replay:!!data.idempotent_replay,scenario:'A',canonical_transition:'none',scenario_c:'separate_governed_lifecycle_review_required',manual_repair:'NO'}));}
      if(path===LIFECYCLE&&request.method==='GET')return wrap(success(ctx,await pendingLifecycleReviews(env),200,'ok',{queue:'founder_lifecycle_review'}));
      if(apply&&request.method==='POST')return wrap(success(ctx,await applyLifecycleReview(env,ctx,identity,decodeURIComponent(apply[1]),await jsonBody(request)),200,'ok',{canonical_transition:'business_physician_confirmed'}));
    }
    const startMatch = path.match(PREFOUNDER_START);
    if (request.method === 'POST' && startMatch) {
      const identity = await requireClinicianIdentity(request,env), asOf=new Date().toISOString();
      if (identity.role!=='business_physician' || request.headers.get('Origin')!==url.origin ||
          !await hasCustomer360Grant(env.DB,identity.operator_id,'pre_founder',startMatch[1],asOf)) {
        throw new GVError('GV_NOT_FOUND','Record unavailable.',404);
      }
      const body = await jsonBody(request);
      return wrap(success(ctx,await recordPreFounderTreatmentStart(env.DB,startMatch[1],identity.operator_id,body.occurred_at,asOf)));
    }
    const founderShotMatch = path.match(OPERATING_FOUNDER_SHOT);
    if (request.method === 'POST' && founderShotMatch) {
      const identity = await requireClinicianIdentity(request, env);
      if (identity.role !== 'business_physician' || request.headers.get('Origin') !== url.origin ||
          !await hasCustomer360Grant(env.DB,identity.operator_id,'operating',founderShotMatch[1],new Date().toISOString())) {
        throw new GVError('GV_NOT_FOUND','Record unavailable.',404);
      }
      const {results} = await env.DB.prepare(`SELECT context_id FROM gv1_principal_contexts
        WHERE bmr_id=? AND status='active' AND record_mode='principal_plus_venture' LIMIT 2`).bind(founderShotMatch[1]).all();
      if (results?.length !== 1) throw new GVError('GV_SCOPE_MISMATCH','A single active Operating Business context is required.',409);
      const evidence = await operatingFounderEvidence(env.DB,founderShotMatch[1],identity.operator_id,new Date().toISOString());
      if (evidence.status !== 'available' || !(evidence.context.length || evidence.clarifications.length || evidence.observations.length)) {
        throw new GVError('GV_SCOPE_MISMATCH','Linked Founder Development evidence is required.',409);
      }
      const shot = await generateFounderShot(env,ctx,results[0].context_id,{role:'business_physician',id:identity.operator_id});
      return wrap(success(ctx,{snapshot:shot.snapshot, lifecycle_assessment:shot.lifecycle_assessment, validation_status:shot.validation_status,version_no:shot.version_no},201,'created'));
    }
    const recordMatch = path.match(CUSTOMER_360);
    if (request.method === 'GET' && recordMatch) {
      const identity = await requireClinicianIdentity(request, env);
      const response = success(ctx, await customer360(env, identity, recordMatch[1], recordMatch[2]));
      response.headers.set('Cache-Control', 'private, no-store');
      return wrap(response);
    }
    const enriched=await enrichChart(request,env,executionContext,path);if(enriched)return wrap(enriched);
    return wrap(await day8Worker.fetch(request,env,executionContext));
  }catch(error){return wrap(failure(ctx,error));}
}};
