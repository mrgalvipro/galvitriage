(()=>{
'use strict';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
const fmt=v=>v===null||v===undefined?'Not instrumented':Number(v).toLocaleString();
const money=cents=>cents===null||cents===undefined?'Not instrumented':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(cents)/100);
const pct=v=>v===null||v===undefined?'Not instrumented':`${Number(v).toFixed(1)}%`;
let loadedForSession=false,loading=false;
async function api(path){const r=await fetch(path,{credentials:'include',cache:'no-store',headers:{Accept:'application/json'}});let p={};try{p=await r.json()}catch{}if(!r.ok||p?.success===false){const e=new Error(p?.error?.message||`Request failed (${r.status})`);e.status=r.status;throw e}return p.data;}
const DEFINITIONS={
  lifecycle_integrity_violations:'Canonical context rows whose lifecycle mode conflicts with the presence/absence of venture or BHR identifiers. This should remain zero.',
  paid_not_enrolled:'Stripe-verified paid treatment orders that have not reached a successful Systeme.io enrollment state.',
  enrollment_exceptions:'Paid treatment deliveries in pending-configuration, retry-required, or failed enrollment states.',
  completed_not_customer_confirmed:'Provider-completed treatment orders for which the returning customer has not yet confirmed completion in GalviCare.',
  reassessments_pending:'Treatment completion cases waiting for Business Physician reassessment.',
  lifecycle_reviews_pending:'Proposed lifecycle transitions awaiting governed Business Physician review.',
  clinic_reviews_pending:'Pre-Founder GalviClinic requests that do not yet have a Business Physician treatment plan.',
  active_pre_founders:'Legacy label for active principal-only Pre-Founder context rows. Use unique Pre-Founder principals for a people count.',
  active_prefounder_contexts:'Active principal-only Pre-Founder longitudinal context rows. Multiple contexts can belong to one principal.',
  unique_prefounder_principals:'Distinct people represented by active principal-only Pre-Founder contexts.',
  founder_readiness_measured:'Distinct Pre-Founder contexts with a canonical Founder Readiness GalviScore.',
  founder_shots:'Distinct contexts with an accepted governed FounderShot snapshot.',
  treatment_plans:'Business Physician treatment plans recorded for the represented population.',
  course_completions:'Provider-verified completion of the Scenario A Founder Readiness treatment where instrumented.',
  commercial_orders:'Canonical commercial treatment orders excluding canceled orders.',
  paid_orders:'Commercial treatment orders with Stripe-verified payment, excluding canceled/refunded orders.',
  verified_revenue_cents:'Verified treatment revenue recorded by canonical paid commercial orders; this is not accounting P&L.',
  checkout_to_paid_pct:'Paid orders divided by commercial orders.',
  paid_to_enrolled_pct:'Systeme-enrolled paid orders divided by paid orders.',
  enrolled_to_completed_pct:'Completed treatment orders divided by enrolled orders.',
  completed_to_return_confirmed_pct:'Customer-confirmed returns divided by provider-completed treatment orders.',
  business_health_memberships:'Currently active Business Health Membership records in GalviVault.',
  galvileague_memberships:'GalviLeague memberships are not yet projected into the GalviVault 1.0 executive dataset.',
  active_principal_contexts:'All active canonical principal contexts across lifecycle states.',
  canonical_bhrs:'Canonical venture Business Health Records currently stored in GalviVault.',
  active_studio_engagements:'GalviStudio engagements currently accepted, active, or waiting for evidence.',
  completed_studio_engagements:'GalviStudio engagements completed or closed.',
  studio_outcomes:'Current non-archived/non-superseded Studio outcomes.',
  validated_outcomes:'Studio outcomes whose evidence has passed the governed validation state.',
  operating_venture_contexts:'Active contexts that possess both a real venture and canonical BHR.',
  venture_transition_reviews_pending:'Proposed Pre-Founder → operating-Founder transition reviews awaiting governance.'
};
function metric(label,value,formatter=fmt,key=''){const def=DEFINITIONS[key]||DEFINITIONS[String(label).toLowerCase().replaceAll(' ','_')]||'';return `<div class="record metric-card"><strong>${esc(label)}</strong><br><span class="metric-value">${esc(formatter(value))}</span>${def?`<small>${esc(def)}</small>`:''}</div>`}
function stateBadge(state){return `<span class="qa">${esc(String(state||'unknown').replaceAll('_',' ').toUpperCase())}</span>`}
function attention(a={}){return `<section class="card"><h2>Executive Attention | Manage by Exception</h2><p>${stateBadge(a.overall_state)} &nbsp; Projection: <strong>${esc(a.projection_health||'unknown')}</strong></p><div class="grid">${metric('Lifecycle integrity violations',a.lifecycle_integrity_violations,fmt,'lifecycle_integrity_violations')}${metric('Paid but not enrolled',a.paid_not_enrolled,fmt,'paid_not_enrolled')}${metric('Enrollment exceptions',a.enrollment_exceptions,fmt,'enrollment_exceptions')}${metric('Completed, customer return not confirmed',a.completed_not_customer_confirmed,fmt,'completed_not_customer_confirmed')}${metric('Business Physician reassessments pending',a.reassessments_pending,fmt,'reassessments_pending')}${metric('Lifecycle reviews pending',a.lifecycle_reviews_pending,fmt,'lifecycle_reviews_pending')}${metric('GalviClinic reviews pending',a.clinic_reviews_pending,fmt,'clinic_reviews_pending')}</div><p class="small">${esc(a.decision_rule||'Healthy flows remain passive; work exceptions first.')}</p></section>`}
function stageDefinition(x){const defs={
  active_pre_founders:'All active canonical principal-only Pre-Founder context rows. This is not a unique-person or cohort count.',
  founder_readiness_scores:'Distinct Pre-Founder contexts with Founder Readiness measured.',founder_shots:'Distinct accepted FounderShot contexts.',prefounder_paths:'Distinct contexts with GalviPath completed.',clinic_requests:'Distinct contexts requesting GalviClinic review.',physician_plans:'Distinct contexts with Business Physician plan recorded.',customer_acknowledgements:'Distinct contexts where customer acknowledged the plan.',return_credentials:'Distinct Pre-Founder contexts linked to an active return account.',scenario_a_checkout_started:'Founder Readiness treatment orders that started checkout.',scenario_a_paid:'Founder Readiness treatment orders with verified payment.',scenario_a_enrolled:'Paid Founder Readiness orders successfully enrolled in Systeme.io.',scenario_a_course_completed:'Founder Readiness fulfillments with provider-verified completion.',scenario_a_customer_confirmed:'Completed Founder Readiness orders confirmed by the returning customer.',scenario_a_reassessment_pending:'Founder Readiness treatment cases currently pending Business Physician reassessment.',scenario_a_reassessed:'Founder Readiness cases reviewed/closed by the Business Physician.',scenario_a_remain_prefounder:'Reassessed cases that correctly remain principal-only Pre-Founder absent operating-venture evidence.'};return defs[x.key]||'';}
function treatmentTable(items=[]){if(!items.length)return '<p>No treatment-performance rows are available.</p>';return `<div class="table-wrap"><table><thead><tr><th>Treatment / Package</th><th>Type</th><th>Prescribed</th><th>Ordered</th><th>Paid</th><th>Enrolled</th><th>Completed</th><th>Customer Confirmed</th><th>Reassessed</th><th>Completion %</th></tr></thead><tbody>${items.map(x=>`<tr><td><strong>${esc(x.label)}</strong><br><small>${esc(x.code)}</small></td><td>${esc(String(x.kind||'').replaceAll('_',' '))}</td><td>${esc(fmt(x.prescribed))}</td><td>${esc(fmt(x.ordered))}</td><td>${esc(fmt(x.paid))}</td><td>${esc(fmt(x.enrolled))}</td><td>${esc(fmt(x.completed))}</td><td>${esc(fmt(x.customer_confirmed))}</td><td>${esc(fmt(x.reassessed))}</td><td>${esc(pct(x.enrolled_to_completed_pct))}</td></tr>`).join('')}</tbody></table></div><p class="small"><strong>How to read this:</strong> compare prescription, utilization/enrollment, completion, return, and reassessment. A low completion rate can indicate treatment-content friction, delivery friction, poor prescribing fit, or an external constraint; GalviBoard flags the pattern but does not decide the cause without evidence.</p>`}
function stewardship(d={}){const s=d.data_stewardship||{},p=d.scenario_a?.population_scope||{};return `<section class="card"><h2>Population & Data Stewardship</h2><div class="grid">${metric('Unique active Pre-Founder principals',s.unique_active_prefounder_principals,fmt,'unique_prefounder_principals')}${metric('Active Pre-Founder context rows',s.active_prefounder_context_rows,fmt,'active_prefounder_contexts')}${metric('Context rows beyond unique principals',s.context_rows_beyond_unique_principals)}</div><p><strong>Scenario A population:</strong> ${esc(p.population||'all canonical active principal-only Pre-Founder contexts')}</p><p><strong>Cohort filter:</strong> ${esc(p.cohort_filter||'not yet instrumented')} · <strong>Institution filter:</strong> ${esc(p.institution_filter||'not yet instrumented')}</p><p>${esc(s.interpretation||'')}</p><p class="small"><strong>Search-count warning:</strong> ${esc(s.search_warning||'Search cards are not a population denominator.')}</p><p class="small">${esc(d.scenario_a?.scope_note||'')}</p></section>`}
function scenario(s={}){const stages=(s.stages||[]).map((x,i)=>`<div class="record"><strong>${i+1}. ${esc(x.label)}</strong><br><span class="metric-value">${x.available?esc(fmt(x.value)):'Not instrumented'}</span>${stageDefinition(x)?`<small>${esc(stageDefinition(x))}</small>`:''}</div>`).join('');return `<section class="card"><h2>${esc(s.name||'Pre-Founder Board: Scenario A - Clinical + Commercial + Developmental + Longitudinal Loop')}</h2><p>${esc(s.purpose||'')}</p><div class="grid">${stages}</div><p class="small">${esc(s.note||'')}</p><p class="small"><strong>Guardrail:</strong> Pre-Founder remains principal-only until real operating-venture evidence supports Scenario C.</p><h3>FDI / GalviStudio Treatment Performance</h3><p>Visible counts distinguish what was prescribed from what customers actually ordered, enrolled in, completed, confirmed, and returned for reassessment.</p>${treatmentTable(s.treatment_performance||[])}</section>`}
function pillar(title,p={}){const rows=Object.entries(p.metrics||{}).map(([k,v])=>metric(k.replaceAll('_',' '),v,fmt,k)).join('');return `<section class="card"><h3>${esc(title)}</h3><p><strong>${esc(p.owner||'')}</strong></p><p>${esc(p.executive_question||'')}</p><div class="grid">${rows}</div></section>`}
function businessDev(p={}){const m=p.metrics||{};return `<section class="card"><h3>Business Development</h3><p><strong>${esc(p.owner||'GalviPro')}</strong></p><p>${esc(p.executive_question||'')}</p><div class="grid">${metric('Commercial orders',m.commercial_orders,fmt,'commercial_orders')}${metric('Paid orders',m.paid_orders,fmt,'paid_orders')}${metric('Stripe-verified revenue',m.verified_revenue_cents,money,'verified_revenue_cents')}${metric('Checkout → paid',m.checkout_to_paid_pct,pct,'checkout_to_paid_pct')}${metric('Paid → enrolled',m.paid_to_enrolled_pct,pct,'paid_to_enrolled_pct')}${metric('Enrolled → completed',m.enrolled_to_completed_pct,pct,'enrolled_to_completed_pct')}${metric('Completed → return confirmed',m.completed_to_return_confirmed_pct,pct,'completed_to_return_confirmed_pct')}${metric('Business Health Memberships',m.business_health_memberships,fmt,'business_health_memberships')}${metric('GalviLeague Memberships',m.galvileague_memberships,fmt,'galvileague_memberships')}</div></section>`}
function clinic(m={}){const cells=[['Recommendations',m.recommendations],['Treatment Plans',m.treatment_plans],['GalviRx',m.galvirx],['GalviAudit',m.galviaudit],['Referrals',m.referrals],['Check Ins',m.check_ins],['Milestones',m.milestones],['Reassessments',m.reassessments],['Treatment Events',m.treatment_events],['Outcomes',m.outcomes]];return `<section class="card"><h2>GalviClinic™ Operating Snapshot</h2><p>Current aggregate care activity. Open GalviClinic for patient-level action.</p><div class="grid">${cells.map(([k,v])=>metric(k,v)).join('')}</div><p class="small">${esc(m.scope_note||'')}</p></section>`}
function stack(g={}){const rows=[...(g.core||[]),...(g.commercial_and_delivery||[]),...(g.growth_and_experience||[])].map(x=>`<div class="record"><strong>${esc(x.system)}</strong><br><span>${esc(x.job)}</span><br><small>${esc(x.board_state||'')}</small></div>`).join('');const missing=(g.missing_for_scaled_executive_management||[]).map(x=>`<li><strong>${esc(x.capability)}:</strong> ${esc(x.why)} <em>(${esc(x.day7_action)})</em></li>`).join('');return `<section class="card"><h2>GalviStack™ | Executive Signal Architecture</h2><div class="grid">${rows}</div><h3>Not yet integrated into the 1.0 executive projection</h3><ul>${missing||'<li>None identified.</li>'}</ul></section>`}
function growth(d={}){
  const e=d.external_executive_metrics||{}, names={ga4:'Google Analytics 4',search_console:'Google Search Console',hubspot:'HubSpot',clarity:'Microsoft Clarity'};
  return '<section class="card analytics-panel"><h2>GalviAnalytics External Growth Intelligence</h2><div class="analytics-sources">'+Object.keys(names).map(k=>{
    const a=e[k]||{}, metrics=Object.entries(a.metrics||{});
    return '<article class="analytics-source"><h3>'+esc(names[k])+'</h3><span class="analytics-state">'+esc(a.state||'not_configured')+'</span><dl>'+metrics.map(([key,v])=>'<dt>'+esc(key.replaceAll('_',' '))+'</dt><dd>'+esc(v && typeof v==='object' ? Object.entries(v).filter(([,n])=>Number.isFinite(n)).map(([field,n])=>field.replace(/([a-z])([A-Z])/g,'$1 $2')+': '+fmt(n)).join(' · ') || 'Unavailable' : v??'Unavailable')+'</dd>').join('')+'</dl></article>';
  }).join('')+'</div><p class="small">Aggregate reporting only; identity linkage remains unverified.</p></section>';
}
function renderEnterpriseEDI(d){
 if(!d)return '<section class="card"><h2>Enterprise Decision Intelligence</h2><p>Evidence projection unavailable.</p></section>';
 const m=x=>esc(x.value===null?'Evidence pending':x.value+' '+x.unit);
 const thresholds=x=>x.safe===null?'Contract pending':esc(x.direction+' '+x.target+' '+x.unit)+' / safe '+esc(x.safe+' '+x.unit)+' / '+esc((x.direction==='>'?'<':'>')+' '+x.critical+' '+x.unit);
 const status=x=>'<strong style="color:'+({Optimal:'#087f5b',Safe:'#2563a6',Warning:'#946200',Critical:'#b91c1c'}[x.status]||'inherit')+'">'+esc(x.status)+'</strong>';
 const table=(title,headers,rows)=>'<section class="card"><h2>'+title+'</h2><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse"><thead><tr>'+headers.map(h=>'<th style="text-align:left;padding:8px;border-bottom:1px solid #aaa">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td style="padding:8px;border-bottom:1px solid #ddd;vertical-align:top">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></section>';
 const rows=d.rows||[];
 const metricRows=key=>rows.map(r=>{const x=r[key];return [esc(key==='business'?r.health:r.risk),esc(x.label),status(x),m(x),thresholds(x),esc(x.evidence_ref||x.missing_source||'—')];});
 return '<section class="card"><h2>Enterprise Decision Intelligence COE</h2><p>Scope: '+esc(d.scope)+' · Verified metric coverage: '+esc(d.coverage)+'/16 · '+esc(d.as_of)+'</p><p>'+esc(d.decision_gate)+'</p><p>'+esc(d.note)+'</p></section>'+
 table('GalviBoard Executive Scorecard | Business Health &amp; ERM Diagnostic',['Health / Risk','KPI','Status / value','Target / critical','KRI','Status / value','Diagnostic layer'],rows.map(r=>[esc(r.health+' / '+r.risk),esc(r.business.label),status(r.business)+' · '+m(r.business),thresholds(r.business),esc(r.enterprise.label),status(r.enterprise)+' · '+m(r.enterprise),esc(r.diagnostic.join(' / '))]))+
 table('GalviPro Business Health Index™ Scorecard',['Health pillar','KPI','Status','Current value','Target / critical','Evidence or missing input'],metricRows('business'))+
 table('GalviPro Enterprise Risk Index™ Scorecard',['Risk area','KRI','Status','Current value','Target / critical','Evidence or missing input'],metricRows('enterprise'))+
 table('Enterprise Risk Management (ERM) Scorecard | Governance &amp; Escalation',['Risk','Current flag','Owner','Warning SLA / action','Critical SLA / action'],rows.map(r=>[esc(r.risk),esc(r.severity),esc(r.owner),esc(r.warningSla+' · '+r.warningBody+' · '+r.warningAction),esc(r.criticalSla+' · '+r.criticalBody+' · '+r.criticalAction)]))+
 '<section class="card"><h3>Active risk flags</h3>'+((d.alerts||[]).map(a=>'<p><strong>'+esc(a.severity+' · '+a.risk)+'</strong> — '+esc(a.owner+' · '+a.sla+' · '+a.action)+'</p>').join('')||'<p>No verified threshold breaches. Unknown metrics require evidence; this does not certify safety.</p>')+'</section>';
}

function render(d={}){const p=d.four_pillars||{};return `${growth(d)}${attention(d.executive_attention)}${stewardship(d)}${scenario(d.scenario_a)}${clinic(d.clinic_metrics)}<section class="card"><h2>Four-Pillar GalviStudio Operating Model</h2><p>One executive view; four distinct management questions. GalviBoard is a read-only projection over GalviVault and does not become a second system of record.</p></section><div class="grid galviboard-pillars">${pillar('Founder Development',p.founder_development)}${pillar('Product Development',p.product_development)}${businessDev(p.business_development)}${pillar('Corporate Development',p.corporate_development)}</div>${stack(d.galvistack)}<section class="card"><h2>CBE / Institutional Readiness Boundary</h2><p>${esc(d.cbe_readiness?.current_1_0_use||'')}</p><p><strong>Cohort rule:</strong> ${esc(d.cbe_readiness?.cohort_rule||'')}</p><p><strong>Status:</strong> ${esc(d.cbe_readiness?.status||'')}</p><p class="small"><strong>Reporting rule:</strong> ${esc(d.reporting?.metric_contract||'Every executive metric needs a governed definition and scope.')}</p></section><p class="small">As of ${esc(d.as_of||'—')} · Source of truth: ${esc(d.source_of_truth||'—')} · Manual repair: ${esc(d.manual_repair||'NO')}</p>`}
function renderCommercialConversion(metric) {
  const host = $('#galviAnalyticsPhaseA');
  if (!host) return;
  const labels = {
    unavailable: 'Commercial data is unavailable.',
    no_mature_orders: 'No matured commercial orders in this window.',
    suppressed: 'Counts and rate are withheld for a small outcome group.'
  };
  const summary = metric?.state === 'available'
    ? `<strong>${esc(pct(metric.percent))}</strong> · ${esc(fmt(metric.progressed))} of ${esc(fmt(metric.eligible))} orders`
    : esc(labels[metric?.state] || labels.unavailable);
  host.innerHTML = `<div class="analytics-conversion">${metric?.state === 'available' ? `<div><span>Commercial conversion</span><strong>${esc(pct(metric.percent))}</strong></div><div><span>Progressed orders</span><strong>${esc(fmt(metric.progressed))}</strong></div><div><span>Eligible orders</span><strong>${esc(fmt(metric.eligible))}</strong></div>` : `<div><span>Reporting status</span><strong>${summary}</strong></div>`}</div>
    <p>Verified payment within 30 days of order creation. Includes orders created 30–60 days before the report time. A later reversal does not erase the original payment milestone.</p>
    <p class="small">GalviVault D1 · As of ${esc(metric?.as_of || 'Unavailable')} · Operational totals may include synthetic records. Public acquisition coverage is pending.</p>`;
}
async function load(){const host=$('#galviBoard');if(!host||loading)return;loading=true;renderCommercialConversion();renderCommandMetrics();host.innerHTML='<p>Loading GalviBoard executive signals from canonical GalviVault evidence…</p>';try{const d=await api('/api/v1/operator/galviboard');host.innerHTML=render(d);const edi=$('#enterpriseEDI');if(edi)edi.innerHTML=renderEnterpriseEDI(d.enterprise_edi);renderCommandMetrics(d);renderCommercialConversion(d.analytics_phase_a?.commercial_conversion);loadedForSession=true}catch(e){if(e.status===401){host.innerHTML='<p>Sign in through the GalviStudio Navigator as the Business Physician / Executive Director to load GalviBoard.</p>';loadedForSession=false}else host.innerHTML=`<p class="error">${esc(e.message)}</p>`}finally{loading=false}}
function installCustomer360() {
  const form = $('#customer360Lookup');
  const input = $('#customer360Context');
  const path = $('#customer360Path');
  const label = $('#customer360ContextLabel');
  const result = $('#customer360Record');
  if (!form || !input || !path || !label || !result) return;
  let selection = 0;

  function clear() {
    selection += 1;
    input.value = '';
    result.replaceChildren();
  }

  $('#customer360Clear').addEventListener('click', clear);
  path.addEventListener('change', () => {
    clear();
    label.textContent = path.value === 'operating' ? 'Business Medical Record ID' : 'Pre-Founder context ID';
  });
  window.addEventListener('pagehide', clear);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const current = ++selection;
    const contextId = input.value.trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(contextId)) {
      result.textContent = 'Enter a valid record ID for the selected journey.';
      return;
    }
    result.textContent = 'Loading authorized record…';
    try {
      const journey = path.value === 'operating' ? 'operating' : 'pre_founder';
      const record = await api('/api/v1/operator/galviboard/customer-360/' + journey + '/' + encodeURIComponent(contextId));
      if (current !== selection) return;
      if (!record) {
        result.textContent = 'Customer intelligence is unavailable for this record.';
        return;
      }
      const timeline = record.timeline.map(({label, occurred_at}) =>
        `<li><strong>${esc(label)}</strong><time>${esc(occurred_at)}</time></li>`).join('');
      const order = record.commercial;
      const fields = [
        ['Acquisition source', 'Unknown'], ['First-touch campaign', 'Unknown'],
        ['CRM status', ({skipped:'Delivery skipped', delivered:'Delivered', missing_email:'Missing email'})[record.crm_delivery_status] || (record.crm_delivery_status ? 'Delivery failed' : 'Evidence pending')], ['Latest milestone', record.timeline.at(-1)?.label || 'Unknown']
      ];
      const details = order ? [
        ['Recorded order', order.service_code], ['Order status', order.status],
        ['Verified treatment payment', order.paid_at], ['Fulfillment completed', order.completed_at]
      ] : [];
      const fieldGrid = entries => entries.map(([label, value]) =>
        `<div><dt>${esc(label)}</dt><dd>${esc(value || 'Unavailable')}</dd></div>`).join('');
      const cash = row => Number.isInteger(row.amount_cents) && /^[a-z]{3}$/i.test(row.currency || '')
        ? `${(row.amount_cents / 100).toFixed(2)} ${row.currency.toUpperCase()}` : 'Amount unavailable';
      const payments = (record.product_payments || []).map(row =>
        `<li><strong>${esc(row.product)}</strong><span>${esc(cash(row))} · ${esc(row.paid_at)}</span></li>`).join('');
      result.innerHTML = `
        <article class="ed-panel ed-record">
          <header><div><h2>${journey === 'operating' ? 'Operating Business' : 'Pre-Founder'}</h2><small>${esc(contextId)}</small></div>
            <span class="ed-chip">${esc(record.intent.status)}</span></header>
          <dl class="ed-meta">${fieldGrid(fields)}</dl>
          <section><h3>Customer Intent Intelligence</h3><p>${esc(record.intent.explanation)}</p>
            <small>${record.intent.observed_at ? esc(record.intent.observed_at) + ' · GalviVault D1' : 'Observed score unavailable. Public behavior collection is deferred.'}</small>
            <details><summary>Interactive Customer Intent Model</summary><p>Observed stages are read-only. Use the scenario model below to explore proposed signals.</p></details></section>
          <section><h3>Customer Journey Timeline</h3>
            ${timeline ? '<ol class="ed-timeline">' + timeline + '</ol>' : '<p>No eligible milestones recorded.</p>'}</section>
          <section><h3>Commercial Intelligence</h3>
            ${order ? '<dl class="ed-meta">' + fieldGrid(details) + '</dl>' : '<p>No linked commercial treatment order.</p>'}
            ${journey === 'operating' ? (payments ? '<h4>Verified GalviCare product payments</h4><ul class="ed-list">' + payments + '</ul>'
              : '<p>' + (record.product_payment_coverage === 'unavailable' ? 'Product payment source unavailable.' : 'No verified GalviCare product payment linked to this BMR.') + '</p>') : ''}</section>
          <section><h3>Recommended Next Action</h3><p>Review the case queue and confirm contact eligibility before follow-up.</p></section>
        </article>
      `;
    } catch {
      if (current === selection) result.textContent = 'This record could not be opened. Check the context ID and your authorized session.';
    }
  });
}
function renderDecisionQueue(attention) {
  const target = $('#edDecisionSignals');
  if (!target) return;

  const labels = {
    lifecycle_integrity_violations: 'Lifecycle integrity violations',
    paid_not_enrolled: 'Paid treatment awaiting enrollment',
    enrollment_exceptions: 'Enrollment exceptions',
    completed_not_customer_confirmed: 'Completed treatment awaiting customer confirmation',
    reassessments_pending: 'Business Physician reassessments',
    lifecycle_reviews_pending: 'Lifecycle reviews',
    clinic_reviews_pending: 'GalviClinic reviews'
  };
  if (!Array.isArray(attention?.decision_queue) || !Array.isArray(attention?.unavailable_signals)) {
    target.textContent = 'Decision evidence unavailable.';
    return;
  }

  const entries = attention.decision_queue.filter(item => Object.hasOwn(labels, item.key));
  const unavailable = attention.unavailable_signals.filter(item => Object.hasOwn(labels, item.key));
  const queue = entries.length
    ? '<ul class="ed-list">' + entries.map(item => `<li><strong>${esc(labels[item.key])}</strong><span>${esc(fmt(item.count))}</span></li>`).join('') + '</ul>'
    : unavailable.length ? '<p>No exceptions found in the available evidence.</p>' : '<p>No open exceptions.</p>';
  const coverage = unavailable.length
    ? '<p>Evidence unavailable for ' + unavailable.map(item => esc(labels[item.key])).join(', ') + '.</p>' : '';
  target.innerHTML = queue + coverage;
}

function renderGrowthModules(e = {}) {
  const count = value => Number.isFinite(value) && value >= 0 ? fmt(value) : 'Unavailable';
  const available = (provider, key) => count(provider?.state === 'available' ? provider.metrics?.[key] : null);
  const state = provider => (provider?.state || 'unavailable').replaceAll('_', ' ');
  const renderRows = (selector, caption, rows) => {
    const target = $(selector);
    if (target) target.innerHTML = '<p class="small">' + esc(caption) + '</p><ul class="ed-list">' +
      rows.map(([label, value]) => '<li><strong>' + esc(label) + '</strong><span>' + esc(value) + '</span></li>').join('') + '</ul>';
  };

  renderRows('#edAcquisitionMetrics', 'GA4 · 7 complete days (' + state(e.ga4) +
    '). Search Console · 7 days ending four days ago (' + state(e.search_console) + ').', [
    ['GA4 sessions', available(e.ga4, 'sessions')],
    ['GA4 total users', available(e.ga4, 'total_users')],
    ['GA4 engaged sessions', available(e.ga4, 'engaged_sessions')],
    ['Organic search clicks', available(e.search_console, 'clicks')],
    ['Organic search impressions', available(e.search_console, 'impressions')],
    ['HubSpot new contacts · last 7 days', available(e.hubspot, 'new_contacts_7d')],
    ['Customer first touch and channel conversion', 'Linked cohort evidence pending']
  ]);

  const clarity = e.clarity;
  const friction = clarity?.state === 'available' || clarity?.state === 'stale' ? clarity.metrics : null;
  const updated = clarity?.as_of ? ' · Snapshot ' + clarity.as_of : '';
  renderRows('#edFrictionMetrics', 'Clarity · preceding 24-hour snapshot (' + state(clarity) + ')' + updated, [
    ['Sessions with rage clicks', count(friction?.rage_clicks?.sessionsCount)],
    ['Sessions with dead clicks', count(friction?.dead_clicks?.sessionsCount)],
    ['Sessions with excessive scroll', count(friction?.excessive_scroll?.sessionsCount)],
    ['Sessions with quick backs', count(friction?.quickbacks?.sessionsCount)],
    ['Sessions with script errors', count(friction?.script_errors?.sessionsCount)]
  ]);
}

function renderCommandMetrics(data) {
  renderGrowthModules(data?.external_executive_metrics);
  renderDecisionQueue(data?.executive_attention);
  const target = $('#edCommandMetrics');
  if (!target) return;
  const metrics = data?.four_pillars?.business_development?.metrics || {};
  const tiles = [
    ['Website visitors', 'Deferred'], ['High-intent Searchers', 'Deferred'],
    ['Qualified leads', 'Evidence pending'], ['Verified treatment orders', fmt(metrics.paid_orders)],
    ['Verified treatment revenue', money(metrics.verified_revenue_cents)],
    ['Visitor-to-paid conversion', 'Deferred']
  ];
  target.innerHTML = tiles.map(([label, value]) =>
    `<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('');
}

function installDecisionModules() {
  const host = $('#edModules');
  if (!host) return;
  const list = rows => '<ul class="ed-list">' + rows.map(([label, value]) =>
    `<li><strong>${esc(label)}</strong><span>${esc(value)}</span></li>`).join('') + '</ul>';
  const card = (id, title, caption, body) => `<section id="${id}" class="card ed-panel">
    <h2>${title}</h2><p class="small">${caption}</p>${body}</section>`;
  const signals = [
    ['180 seconds of active diagnostic reading', 20], ['75% scroll depth', 15],
    ['Approved copy or share', 15], ['Return within seven days', 20],
    ['Public service exploration', 20], ['Diagnostic CTA action', 30]
  ];
  const inputGroup = (id, inputs) => `<form id="${id}" class="ed-assumptions ed-scenario">${inputs.map(
    ([label, value, max, min, step, unit]) => `<label class="ed-control" data-unit="${unit}"><span>${label}</span>
      <input type="range" aria-label="${label}" min="${min}" max="${max}" step="${step}" value="${value}">
      <input class="ed-value" type="number" aria-label="${label} exact value" required min="${min}" max="${max}" step="${step}" value="${value}">
    </label>`
  ).join('')}<output class="ed-scenario-results" aria-live="polite"></output></form>`;
  host.innerHTML = [
    card('edFramework', 'E2E Customer Conversion Performance Framework', 'Cohort evidence is pending. Stages can be parallel or inapplicable.', list([
      ['Website visitors and engaged readers', 'Deferred'], ['Probable Searchers', 'Deferred'],
      ['GalviTriage started and accepted', 'Cohort pending'], ['Qualified CRM leads', 'Evidence pending'],
      ['Verified payment', 'See D1 commercial card'], ['Confirmed treatment start', 'Evidence pending'], ['Retained care', 'Cohort pending']
    ])),
    card('edIntent', 'Proposed Searcher Intent Score', 'Interactive Customer Intent Model · simulation only', `<form id="edScore" class="ed-assumptions">
      ${signals.map(([label, weight]) => `<label class="ed-signal"><input type="checkbox" value="${weight}"><span>${label}</span><strong>+${weight}</strong></label>`).join('')}
      <meter min="0" max="120" value="0" aria-label="Simulated score"></meter><output aria-live="polite"></output>
      <p class="small">Browser 0–34 · Searcher 35–74 · Buyer 75+. Scenario inputs are never saved to a customer record.</p></form>`),
    card('edAcquisition', 'Customer Acquisition & Attribution Intelligence', 'Aggregate reporting.', '<div id="edAcquisitionMetrics" aria-live="polite"></div>'),
    card('edFriction', 'Customer Conversion & Friction Intelligence', 'Aggregate friction reporting.', '<div id="edFrictionMetrics" aria-live="polite"></div>'),
    card('edResource', 'Strategic Resource Allocation Simulator', 'Scenario assumptions only.', inputGroup('edResourceForm', [
      ['Campaign investment', 1000, 10000, 0, 10, '$'], ['Acquisition cost per customer', 50, 500, 1, 1, '$'],
      ['Revenue per acquired customer', 200, 2000, 0, 1, '$'], ['Gross margin', 60, 100, 0, 1, '%']
    ])),
    card('edDecision', 'CEO Decision Intelligence Queue', 'Open exceptions from GalviVault.', '<div id="edDecisionSignals" aria-live="polite"></div>'),
    card('edCalculator', 'GalviAnalytics Conversion Optimization Calculator', 'Scenario assumptions only. Traffic and initial customer revenue are held constant.', inputGroup('edCalcForm', [
      ['Monthly website visitors', 1000, 20000, 0, 1, ''], ['Current paid conversion', 2, 20, 0, 0.1, '%'],
      ['Proposed paid conversion', 4, 20, 0, 0.1, '%'], ['Initial customer revenue', 100, 2000, 0, 1, '$']
    ]))
  ].join('');

  const intent = $('#edScore');
  const updateIntent = () => {
    const score = Array.from(intent.querySelectorAll('input:checked')).reduce((sum, input) => sum + Number(input.value), 0);
    intent.querySelector('meter').value = score;
    intent.querySelector('output').textContent = `${score} / 120 · ${score >= 75 ? 'Buyer' : score >= 35 ? 'Searcher' : 'Browser'}`;
  };
  intent.addEventListener('input', updateIntent);
  intent.addEventListener('submit', event => event.preventDefault());
  updateIntent();

  const dollars = value => money(Math.round(value * 100));
  const resource = ([spend, cac, value, margin]) => {

    const customers = spend / cac;
    const revenue = customers * value;
    const gross = revenue * margin / 100;
    return [['New customers', customers.toFixed(1)], ['Estimated revenue', dollars(revenue)], ['Gross profit', dollars(gross)], ['Contribution after acquisition', dollars(gross - spend)]];
  };
  const calculator = ([visitors, current, target, value]) => {
    const baseline = visitors * current * value / 100;
    const scenario = visitors * target * value / 100;
    const delta = scenario - baseline;
    return [['Current monthly revenue', dollars(baseline)], ['Optimized monthly revenue', dollars(scenario)], ['Monthly revenue change', dollars(delta)], ['Annual revenue change', dollars(delta * 12)]];
  };
  for (const [id, calculate] of [['edResourceForm', resource], ['edCalcForm', calculator]]) {
    const form = $('#' + id);
    const update = () => {
      const values = Array.from(form.querySelectorAll('.ed-value'), input => input.valueAsNumber);
      const output = form.querySelector('output');
      if (!form.checkValidity() || !values.every(Number.isFinite)) { output.textContent = 'Enter valid scenario assumptions.'; return; }
      output.innerHTML = calculate(values).map(([label, value]) => `<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('');
    };
    form.addEventListener('input', event => {
      const row = event.target.closest('.ed-control');
      if (row && event.target.validity.valid) {
        const partner = row.querySelector(event.target.type === 'range' ? '.ed-value' : 'input[type=range]');
        partner.value = event.target.value;
      }
      update();
    });
    form.addEventListener('submit', event => event.preventDefault());
    update();
  }
}

function install(){installCustomer360();installDecisionModules();renderCommandMetrics();const host=$('#galviBoard');if(!host)return;$('#refreshGalviBoard')?.addEventListener('click',load);$('#printGalviBoard')?.addEventListener('click',()=>window.print());load();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
