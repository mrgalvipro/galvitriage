/* GalviCare 1.0 customer-facing Pre-Founder pathway adapter.
 * Day 7 P1 unified-front-door + closed-loop release remediation:
 * - one GalviTriage URL branches by lifecycle state, never by a QA query flag;
 * - normal customer email creates/reuses one canonical principal-only context;
 * - no fake venture/BHR is created for an Idea-stage customer;
 * - Founder Readiness continues through Shot -> Chart -> Sight -> Path -> Clinic ->
 *   Business Physician response -> customer acknowledgement -> Monitoring -> reassessment;
 * - human_e2e remains an optional QA operator-control visibility switch only.
 */
(()=>{
'use strict';
const SIGNATURE='Day 1 customer Pre-Founder pathway adapter.';
const IDEA_STAGE='Idea';
const API='https://galvivault-p0-day1-qa.mrgalvipro.workers.dev';
const HUMAN_KEY='galvicare_human_e2e_active_v1';
const PATHWAY_ID='prefounder-customer-pathway';
const READINESS_ID='day7-prefounder-readiness-input';
const RESULT_ID='day7-prefounder-readiness-result';
const SESSION_KEY='galvicare_prefounder_customer_session_v1';
const LEGACY_SESSION_KEYS=['galvicare_session_id','galvitriage_session_id','galvicare_day1_qa_session_id'];
const INTAKE_FIELDS=['first_name','last_name','email','phone','venture_name','website','organization_stage','organization_type','industry','team_size','revenue_range','highest_impact_area','biggest_challenge','one_30_day_problem','growth_blocker','feels_broken','keeps_up_at_night'];
const READINESS=[
 ['clarity','How clear are you about the problem or opportunity you want to pursue?'],
 ['runway','How prepared are you financially to explore or begin building?'],
 ['time','How much protected time can you consistently devote to becoming a founder?'],
 ['capability','How prepared are your current skills for the work required to start and operate a venture?'],
 ['network','How strong is the network you can draw on for customers, mentors, partners, and expertise?'],
 ['domain_knowledge','How well do you understand the domain in which you want to build?'],
 ['opportunity_evidence','How much real-world evidence do you have that this opportunity matters?'],
 ['decision_confidence','How confident are you in deciding what to test or do next?'],
 ['leadership_readiness','How ready are you to lead through ambiguity, learning, and accountability?'],
 ['operating_willingness','How willing are you to do the sustained operating work required after the idea stage?']
];
const text=v=>String(v??'').trim();
const esc=v=>text(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot',"'":'&#39;'}[c]));
const input=n=>document.getElementById('assessmentForm')?.querySelector(`[name="${n}"]`);
const labelize=v=>text(v).replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
const newKey=p=>`${p}.${crypto.randomUUID?.()||Date.now()}`.slice(0,180);
let submitting=false,tracked=false;

function qaDiagnostic(){try{const explicit=new URLSearchParams(location.search).get('human_e2e')==='1';if(explicit)sessionStorage.setItem(HUMAN_KEY,'1');const active=explicit||sessionStorage.getItem(HUMAN_KEY)==='1';document.documentElement.dataset.galvicareHumanE2e=active?'true':'false';return active}catch{return false}}
function idea(){return text(input('organization_stage')?.value)===IDEA_STAGE}
function session(){try{return JSON.parse(sessionStorage.getItem(SESSION_KEY)||'{}')}catch{return{}}}
function saveSession(value){sessionStorage.setItem(SESSION_KEY,JSON.stringify(value||{}));return value}
function clearSession(){sessionStorage.removeItem(SESSION_KEY)}
function liveSession(){const s=session();if(!s?.token||!s?.context_id)return false;const expiry=Date.parse(s.expires_at||'');return !Number.isFinite(expiry)||expiry>Date.now()}
function suppressLegacyRestore(){if(!liveSession())return false;for(const key of LEGACY_SESSION_KEYS){try{localStorage.removeItem(key);sessionStorage.removeItem(key)}catch{}}return true}
function ventureField(on){const v=input('venture_name');if(!v)return;v.required=!on;v.setAttribute('aria-required',on?'false':'true');v.placeholder=on?'Optional: name your idea if you already have one':''}
function legacyBusiness(on){const q=document.getElementById('scoreQuestions');if(q){q.classList.toggle('hidden',!on);q.querySelectorAll('input,select,textarea').forEach(x=>x.required=on)}for(const n of ['industry','team_size','revenue_range']){const x=input(n);if(x)x.required=on}}
function pathway(stage){let p=document.getElementById(PATHWAY_ID);if(p)return p;p=document.createElement('section');p.id=PATHWAY_ID;p.className='inclusions hidden';p.setAttribute('data-galvicare-pathway','pre_founder');p.innerHTML='<p class="eyebrow">GALVICARE™ | PRE-FOUNDER PATHWAY</p><h3>You Have an Idea. Here’s What Comes Next.</h3><p>You do not need to already have a company to begin. GalviCare™ can meet you at the idea stage and help you understand what comes next.</p><h4>What is a Founder?</h4><p>A founder is the person who takes responsibility for turning a business idea into a real company by validating an opportunity, shaping an offer, assembling resources, and beginning to operate.</p><h4>Your Pre-Founder Pathway</h4><p>Because you selected <strong>Idea</strong>, GalviCare™ treats you as preparing to become a founder rather than pretending a business already exists.</p><p><strong>Where this leads:</strong> the GalviStudio™ Founder Development Institute and SPUR™ Pre-Founder pathway develop the knowledge, decisions, and evidence needed to move from an idea toward an operating venture.</p>';stage.insertAdjacentElement('afterend',p);return p}
function readinessPanel(){const old=document.getElementById('scoreQuestions');if(!old)return null;let p=document.getElementById(READINESS_ID);if(p)return p;p=document.createElement('section');p.id=READINESS_ID;p.className='panel hidden';p.innerHTML='<p class="eyebrow">GALVIVITALS™ | FOUNDER READINESS</p><h2>Founder Readiness Signals</h2><p class="small">No real venture exists yet, so GalviCare™ measures readiness to become and operate as a founder rather than calculating fake Business Health.</p>';READINESS.forEach(([key,q],i)=>{const l=document.createElement('label');l.textContent=`${i+1}. ${q}`;const scale=document.createElement('div');scale.className='scale';for(let n=1;n<=5;n++){const x=document.createElement('label');x.innerHTML=`<input type="radio" name="fr_${key}" value="${n}"> ${n}`;scale.appendChild(x)}p.append(l,scale)});old.insertAdjacentElement('beforebegin',p);return p}
function dimensions(){const d={};for(const [k] of READINESS){const x=document.querySelector(`input[name="fr_${k}"]:checked`);if(!x)throw new Error('Complete all Founder Readiness signals before continuing.');d[k]=Math.round(((Number(x.value)-1)/4)*100)}return d}
function customerIdentity(){const email=text(input('email')?.value).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Enter a valid customer email.');return{email,first_name:text(input('first_name')?.value),last_name:text(input('last_name')?.value)}}
function presentingContext(){return{highest_impact_area:text(input('highest_impact_area')?.value),biggest_challenge:text(input('biggest_challenge')?.value),one_30_day_problem:text(input('one_30_day_problem')?.value),growth_blocker:text(input('growth_blocker')?.value),feels_broken:text(input('feels_broken')?.value),keeps_up_at_night:text(input('keeps_up_at_night')?.value)}}
function intakeSnapshot(){const fields={};for(const name of INTAKE_FIELDS){const x=input(name);if(x)fields[name]=text(x.value)}const readiness={};for(const [key] of READINESS){const x=document.querySelector(`input[name="fr_${key}"]:checked`);if(x)readiness[key]=text(x.value)}return{fields,readiness,consent:!!input('consent')?.checked}}
function restoreIntake(snapshot={},projectionData=null){const fields={...(snapshot?.fields||{})},principal=projectionData?.principal||{},presenting=projectionData?.presenting_context||{};if(!text(fields.first_name))fields.first_name=text(principal.first_name);if(!text(fields.last_name))fields.last_name=text(principal.last_name);if(!text(fields.email))fields.email=text(principal.email);for(const [name,value] of Object.entries(presenting)){if(INTAKE_FIELDS.includes(name)&&!text(fields[name]))fields[name]=text(value)}fields.organization_stage=IDEA_STAGE;for(const name of INTAKE_FIELDS){const x=input(name);if(x&&Object.prototype.hasOwnProperty.call(fields,name))x.value=fields[name]??''}const consent=input('consent');if(consent)consent.checked=snapshot?.consent!==false;const scores=projectionData?.vitals?.dimension_scores||projectionData?.score?.dimension_scores||{},saved=snapshot?.readiness||{};for(const [key] of READINESS){let value=text(saved[key]);const numeric=Number(scores[key]);if(!value&&Number.isFinite(numeric))value=String(Math.max(1,Math.min(5,Math.round(numeric/25)+1)));if(['1','2','3','4','5'].includes(value)){const radio=document.querySelector(`input[name="fr_${key}"][value="${value}"]`);if(radio)radio.checked=true}}}
function status(msg,bad=false){let x=document.getElementById('day7-p02-status');if(!x){x=document.createElement('div');x.id='day7-p02-status';x.className='inclusions';document.getElementById(READINESS_ID)?.appendChild(x)}x.textContent=msg;x.style.background=bad?'#fef2f2':'#ecfdf5';x.style.color=bad?'#991b1b':'#166534'}
function hideLegacyOutputs(){['result','galviscore-paywall','galviscore-followup','galviscore-result','galviscore-repair'].forEach(id=>{const n=document.getElementById(id);if(n){n.classList.add('hidden');if(id==='result')n.style.display='none'}})}
function authHeaders(extra={}){const s=session();if(!s.token)throw new Error('Your Pre-Founder care session expired. Start GalviTriage again.');return{'X-Galvi-Day3-Session':s.token,...extra}}
async function api(path,{method='GET',body,key,headers={}}={}){const h={Accept:'application/json','Cache-Control':'no-cache','X-Correlation-Id':`d7pf-browser-${crypto.randomUUID?.()||Date.now()}`,...headers};if(key)h['Idempotency-Key']=key;if(body!==undefined)h['Content-Type']='application/json';const r=await fetch(API+path,{method,cache:'no-store',headers:h,...(body!==undefined?{body:JSON.stringify(body)}:{})});let p={};try{p=await r.json()}catch{}if(!r.ok||p?.success===false){const e=new Error(p?.error?.message||`Pre-Founder request failed (${r.status}).`);e.code=p?.error?.code||'GV_DAY7_PREFOUNDER_FAILED';throw e}return p}
function bars(values={}){return Object.entries(values).map(([k,v])=>`<div class="category-row"><div class="category-label"><strong>${labelize(k)}</strong><span>${Number(v)||0}/100</span></div><div class="category-bar"><div class="category-fill" style="width:${Math.max(0,Math.min(100,Number(v)||0))}%"></div></div></div>`).join('')}
function acuityCopy(score){const value=Number(score?.acuity_score),band=labelize(score?.acuity_band||'baseline'),base=`${Number.isFinite(value)?value:'—'}/100 · ${band}`;return value===0&&text(score?.acuity_band).toLowerCase()==='green'?`${base} — No urgent care trigger identified from your current intake. Acuity measures urgency, not Founder Readiness.`:base}
function aiBlock(ai){if(!ai?.projection)return '<div class="inclusions"><strong>GalviGuide™ interpretation:</strong> temporarily unavailable. Your deterministic Founder Readiness result remains canonical.</div>';const p=ai.projection,lis=a=>(Array.isArray(a)?a:[]).map(x=>`<li>${esc(x)}</li>`).join('');const source=ai.generation_source==='openai_governed'?'AI-assisted · evidence-bound':'Approved fallback · evidence-bound';return `<section class="inclusions"><p class="eyebrow">GALVIGUIDE™ | FOUNDER READINESS INTERPRETATION</p><h3>What Your Readiness Signals Mean</h3><p>${esc(p.summary)}</p><h4>Strengths to build on</h4><ul>${lis(p.strengths)}</ul><h4>Where to focus next</h4><ul>${lis(p.focus_areas)}</ul><p><strong>Your next move:</strong> ${esc(p.next_step)}</p><p class="small">${esc(p.confidence_note)}</p><p class="small"><strong>${esc(source)}</strong></p></section>`}
function eventBy(projection,type){return (projection?.events||[]).find(x=>x.event_type===type)}
function journeyCopy(projection){const next=projection?.next_step||'galvishot_completed',plan=eventBy(projection,'physician_plan')?.payload||{};let html='<hr><p class="eyebrow">GALVICARE™ | PRE-FOUNDER CLOSED LOOP</p><h2>Continue Your GalviCare Journey</h2><p class="small">Your record remains principal-only unless and until a real venture exists. GalviCare will not fabricate a company or Business Health Record to advance the journey.</p>';
  if(eventBy(projection,'galvishot_completed'))html+='<section class="inclusions"><h3>GalviShot™ | Founder Readiness Findings</h3><p>Your readiness findings are now attached to the same canonical principal record. Continue to GalviChart to view the evolving record.</p></section>';
  if(eventBy(projection,'galvichart_activated'))html+='<section class="inclusions"><h3>GalviChart™ | Pre-Founder Record</h3><p>Your Founder Readiness, evidence lineage, GalviGuide interpretation, care events, and future Business Physician decisions remain on one longitudinal principal record.</p></section>';
  if(eventBy(projection,'galvisight_completed'))html+='<section class="inclusions"><h3>GalviSight™ | Evidence Interpretation</h3><p>GalviSight interprets what supports or limits confidence in your readiness without pretending that an operating business exists.</p></section>';
  if(eventBy(projection,'galvipath_completed'))html+='<section class="inclusions"><h3>GalviPath™ | Recommended Care</h3><p>Your current route is Founder Development Institute / SPUR™ Pre-Founder, with GalviClinic available for Business Physician review when judgment or an individualized treatment decision is needed.</p></section>';
  if(eventBy(projection,'clinic_booking_requested'))html+='<section class="inclusions"><h3>GalviClinic™ | Business Physician Review</h3><p>Your Clinic request is attached to this same principal record. After the Business Physician records the care response, refresh this page to continue.</p></section>';
  if(plan.response)html+=`<section class="inclusions"><h3>Business Physician Response</h3><p>${esc(plan.response)}</p><h4>Treatment Plan</h4><p>${esc(plan.treatment_plan)}</p><p><strong>Prescribed intervention:</strong> ${esc(plan.intervention_code||'SPUR Pre-Founder')}</p><p><strong>Monitoring:</strong> ${esc(plan.monitoring_plan||'Reassessment after intervention.')}</p></section>`;
  if(eventBy(projection,'customer_acknowledged'))html+='<section class="inclusions"><strong>Patient acknowledgement recorded.</strong> Your acknowledgement does not author or alter the Business Physician decision.</section>';
  if(eventBy(projection,'monitoring_checkin'))html+='<section class="inclusions"><strong>Continuous Care check-in recorded.</strong> The outcome is linked to the same principal record.</section>';
  if(eventBy(projection,'reassessment_requested'))html+='<section class="inclusions"><strong>Closed loop reached.</strong> Your monitoring outcome has been queued for the next governed GalviEngine/GalviCare reassessment.</section>';
  const buttons={galvishot_completed:['Continue to GalviShot™','galvishot_completed'],galvichart_activated:['Activate / View GalviChart™','galvichart_activated'],galvisight_completed:['Continue to GalviSight™','galvisight_completed'],galvipath_completed:['Continue to GalviPath™','galvipath_completed'],clinic_booking_requested:['Continue to GalviClinic™','clinic_booking_requested'],customer_acknowledged:['Acknowledge Business Physician Plan','customer_acknowledged'],reassessment_requested:['Request Reassessment','reassessment_requested']};
  if(buttons[next]){const [label,type]=buttons[next];html+=`<div class="button-row"><button type="button" data-pf-event="${type}">${label}</button></div>`}
  if(next==='awaiting_business_physician')html+='<section class="inclusions"><strong>Awaiting Business Physician Review.</strong> Your GalviClinic request is now in the clinician review queue. The Business Physician will review this same principal record and record the treatment decision from the authorized workspace.</section><div class="button-row"><button type="button" data-pf-refresh="1">Refresh Business Physician Response</button></div>';
  if(next==='monitoring_checkin')html+='<section class="inclusions"><label for="pf-monitoring">What changed after the prescribed care?</label><textarea id="pf-monitoring" placeholder="Describe the outcome, evidence, progress, or remaining concern."></textarea><div class="button-row"><button type="button" data-pf-monitor="1">Submit Continuous Care Check-In</button></div></section>';
  if(qaDiagnostic()&&eventBy(projection,'clinic_booking_requested')&&!eventBy(projection,'physician_plan'))html+='<details class="inclusions" data-human-e2e-control="business-physician"><summary><strong>QA Human E2E — Business Physician control</strong></summary><p class="small">This control is QA-only and appears only when Human E2E mode is explicitly enabled. The preferred release test uses the separate authenticated Business Physician workspace.</p><label for="pf-physician-response">Business Physician response</label><textarea id="pf-physician-response">Founder Readiness review completed. Proceed with bounded capability development before creating or scaling a venture.</textarea><label for="pf-treatment-plan">Treatment Plan</label><textarea id="pf-treatment-plan">Complete the prescribed Founder Readiness Sprint, then begin the Founder Development Institute / SPUR Pre-Founder program, gather opportunity evidence, and return for reassessment before venture creation.</textarea><div class="button-row"><button type="button" data-pf-physician="1">Record Business Physician Response</button></div></details>';
  return html;
}
function bindJourney(r){r.querySelectorAll('[data-pf-event]').forEach(b=>b.onclick=()=>advance(b.dataset.pfEvent));const refresh=r.querySelector('[data-pf-refresh]');if(refresh)refresh.onclick=refreshProjection;const monitor=r.querySelector('[data-pf-monitor]');if(monitor)monitor.onclick=submitMonitoring;const physician=r.querySelector('[data-pf-physician]');if(physician)physician.onclick=qaPhysicianPlan}
async function projection(){const s=session();return (await api(`/api/v1/day7/prefounder/projection?context_id=${encodeURIComponent(s.context_id)}`,{headers:authHeaders()})).data}
function render({principal,context,vitals,score,ai,projection:proj}){hideLegacyOutputs();document.getElementById(RESULT_ID)?.remove();const r=document.createElement('section');r.id=RESULT_ID;r.className='galvicare-card';r.innerHTML=`<p class="eyebrow">GALVICARE 1.0 | FOUNDER READINESS</p><h2>GalviVitals™ | Founder Readiness Vitals</h2><div class="score-hero">${vitals?.overall_score??'—'}<small>/100</small></div><p>Clinical Confidence: <strong>${vitals?.clinical_confidence??'—'}%</strong></p>${bars(vitals?.dimension_scores||{})}<h2>GalviScore™ | Founder Readiness</h2><div class="score-hero">${score?.overall_score??'—'}<small>/100</small></div><p><strong>Subtype:</strong> ${labelize(score?.score_type||'founder_readiness')}</p><p><strong>Acuity:</strong> ${esc(acuityCopy(score))}</p>${aiBlock(ai)}<hr><p class="eyebrow">GALVISTUDIO™ | FOUNDER DEVELOPMENT</p><h2>SPUR™ Pre-Founder Route</h2><p><strong>Six-stage pathway:</strong> Discern → Discover → Prepare → Validate → Build → Steward</p><p><strong>Next action:</strong> Founder Development Institute / SPUR Pre-Founder pathway. A venture/BHR is created only when a real venture exists.</p><details class="inclusions"><summary><strong>Canonical release evidence</strong></summary><p><strong>Principal:</strong> ${esc(principal?.founder_id)}</p><p><strong>Context:</strong> ${esc(context?.context_id)}</p><p><strong>Venture / BHR:</strong> ${context?.venture_id??'null'} / ${context?.bmr_id??'null'}</p><p><strong>record_mode:</strong> ${esc(context?.record_mode||'principal_only')} · manual_repair=NO</p></details>${journeyCopy(proj)}`;(document.getElementById('assessmentForm')||document.querySelector('form'))?.insertAdjacentElement('afterend',r);bindJourney(r);r.scrollIntoView({behavior:'smooth'})}
const productionReturnAccess = false;

function mountFounderReturn(inputForm) {
  if (!productionReturnAccess || !inputForm || document.getElementById('founder-return-access')) return;
  const panel = document.createElement('details');
  panel.id = 'founder-return-access';
  panel.className = 'inclusions';
  panel.innerHTML = '<summary>Returning Pre-Founder? Sign in to your Founder record</summary>'
    + '<form><label>Email <input name="email" type="email" autocomplete="username" required></label>'
    + '<label>Password <input name="password" type="password" autocomplete="current-password" maxlength="128" required></label>'
    + '<button type="submit">Sign in and view GalviChart</button><p role="status"></p></form>'
    + '<details><summary>Forgot your Pre-Founder password?</summary>'
    + '<p>For Founder return access, open your original signed-in Founder tab and choose Refresh Return Password.</p>'
    + '<p>For help restoring your Pre-Founder record, <a href="mailto:galvipro@gmail.com?subject=GalviChart%20access%20help">contact GalviCare support</a>. Do not send your password.</p></details>';
  function installStyle(){if(document.getElementById('day7-returning-patient-style'))return;const s=document.createElement('style');s.id='day7-returning-patient-style';s.textContent='.day7-return-login{margin:16px auto 2px;text-align:center}.day7-return-login button{margin:0 auto}.day7-return-panel{display:none;max-width:520px;margin:14px auto 0;padding:14px;border:1px solid #dbe5ee;border-radius:12px;background:#f8fbff;text-align:left}.day7-return-panel.active{display:block}.day7-return-panel input{width:100%;box-sizing:border-box;margin:5px 0 10px}.day7-return-status{font-size:13px;line-height:1.45;color:#475569;margin-top:10px}.day7-return-status.day7-return-error{color:#991b1b;display:block}.day7-return-intro{font-size:13px;color:#475569;line-height:1.45}';document.head.appendChild(s)}
  installStyle();
  const operating=document.createElement('div');
  operating.className='day7-return-login';
  operating.dataset.day7ReturnLogin='1';
  operating.innerHTML='<button type="button" class="secondary-button" data-day7-login-toggle aria-expanded="false">Returning Patient? Log in to GalviCare</button>'
    + '<div class="day7-return-panel" data-day7-login-panel><p class="day7-return-intro"><strong>Returning care access</strong><br>Log in to view the GalviChart update or treatment item your Business Physician has waiting. If no care item is waiting, begin a new GalviTriage visit below.</p>'
    + '<div data-day7-login-fields><label>Email<input type="email" autocomplete="username" data-day7-login-email></label>'
    + '<label>Password<input type="password" autocomplete="current-password" data-day7-login-password></label>'
    + '<button type="button" data-day7-login-submit>Log in &amp; View GalviChart</button> <a href="https://galvicare-0-5-production.mrgalvipro.workers.dev/access?forgot=1" target="_blank" rel="noopener noreferrer">Forgot password?</a></div>'
    + '<p class="day7-return-status" data-day7-return-status aria-live="polite"></p><div data-day7-return-chart></div></div>';
  const about=inputForm.querySelector('.panel');
  const consent=[...(about?.querySelectorAll('label')||[])].find(label=>label.querySelector('input[name="consent"]'));
  if(consent)consent.insertAdjacentElement('afterend',operating);
  else inputForm.prepend(operating);
  const toggle=operating.querySelector('[data-day7-login-toggle]');
  const loginPanel=operating.querySelector('[data-day7-login-panel]');
  const email=operating.querySelector('[data-day7-login-email]');
  const password=operating.querySelector('[data-day7-login-password]');
  const signIn=operating.querySelector('[data-day7-login-submit]');
  const status=operating.querySelector('[data-day7-return-status]');
  toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(loginPanel.classList.toggle('active')));
  async function runOperatingLogin(){
    if(signIn.disabled)return;
    signIn.disabled=true;
    status.classList.remove('day7-return-error');
    status.textContent='Signing in to GalviCare…';
    try{
      const result=await api('/api/v1/day7/customer-access/login',{method:'POST',body:{email:email.value,password:password.value,resume_intake:true}});
      const data=result.data;
      password.value='';
      if(data?.resume_onboarding===true&&isValidGalviCareSessionId(data.legacy_session_id)){
        sessionStorage.setItem('galvicare_activation_intake',data.legacy_session_id);
        location.replace(location.pathname+'?onboarding=1');
        return;
      }
      if(data?.galvichart_open_allowed!==true||!data.access_token)throw Error('Your GalviCare record is unavailable.');
      const response=await fetch(GALVICARE_INTAKE_ENDPOINT+'/access/chart',{
        method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-Galvi-Customer-Access':data.access_token},body:'{}'
      });
      const chart=(await response.json()).data;
      if(!response.ok||chart?.activated!==true||chart.principal_id!==data.principal_id||chart.bmr_id!==data.bmr_id)
        throw Error('Your GalviChart is unavailable.');
      const view=operating.querySelector('[data-day7-return-chart]');
      view.replaceChildren();
      const append=(root,tag,value)=>{const node=document.createElement(tag);node.textContent=value;root.append(node);return node;};
      append(view,'h2','Your Business Health Record');
      for(const [heading,values] of Object.entries(chart.sections||{})){
        const section=append(view,'section','');
        append(section,'h3',heading);
        for(const [label,value] of Object.entries(values||{})){
          if(value!==null&&typeof value!=='object')append(section,'p',label+': '+String(value));
        }
      }
      operating.querySelector('[data-day7-login-fields]').hidden=true;
      status.textContent='Your GalviChart is open.';
    }catch(error){
      status.classList.add('day7-return-error');
      status.textContent=error.message;
    }finally{signIn.disabled=false;}
  }
  signIn.onclick=runOperatingLogin;
  password.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();void runOperatingLogin();}});
  inputForm.before(panel);
  const form = panel.querySelector('form');
  const button = form.querySelector('button');
  const message = form.querySelector('[role="status"]');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = 'Signing in…';
    try {
      const {data} = await api('/api/v1/day7/prefounder/login', {
        method: 'POST',
        body: {email: form.elements.email.value, password: form.elements.password.value}
      });
      saveSession({token: data.access_token, expires_at: data.expires_at, context_id: data.context_id,
        founder_id: data.principal_id, event_keys: {}});
      if (!await resumeExisting()) throw new Error('Your Founder record could not be restored.');
      message.textContent = 'Your existing Founder record is open.';
    } catch (error) {
      message.textContent = error.message;
    } finally {
      form.elements.password.value = '';
      button.disabled = false;
    }
  });
}

function offerFounderReturnSetup(projectionData) {
  if (!productionReturnAccess || !eventBy(projectionData, 'customer_acknowledged')) return;
  const result = document.getElementById(RESULT_ID);
  if (!result || result.querySelector('[data-founder-return-setup]')) return;
  const box = document.createElement('section');
  box.className = 'inclusions';
  box.dataset.founderReturnSetup = '';
  box.innerHTML = '<h3>Save Return Access</h3><label>Return password (12+ characters) '
    + '<input type="password" minlength="12" maxlength="128" autocomplete="new-password"></label>'
    + '<button type="button">Save Return Access</button> '
    + '<button type="button" data-refresh-password>Refresh Return Password</button><p role="status"></p>';
  result.append(box);
  const password = box.querySelector('input');
  const button = box.querySelector('button');
  const refresh = box.querySelector('[data-refresh-password]');
  const message = box.querySelector('[role="status"]');
  async function save(refreshPassword) {
    if (!password.value || !password.reportValidity()) return;
    button.disabled = true;
    refresh.disabled = true;
    try {
      await api('/api/v1/day7/prefounder/account/setup', {
        method: 'POST', headers: authHeaders(),
        body: {context_id: session().context_id, password: password.value, refresh_password: refreshPassword}
      });
      password.closest('label').hidden = true;
      button.hidden = true;
      refresh.hidden = true;
      message.textContent = refreshPassword
        ? 'Return password refreshed. Use your new password in Returning Patient sign-in.'
        : 'Return access saved. Use Returning Patient sign-in to reopen this record.';
    } catch (error) {
      message.textContent = error.message;
    } finally {
      password.value = '';
      button.disabled = false;
      refresh.disabled = false;
    }
  }
  button.addEventListener('click', () => save(false));
  refresh.addEventListener('click', () => save(true));
}

async function rerender(){const p=await projection(),s=session();restoreIntake(s.intake_snapshot,p);render({principal:p.principal,context:p.context,vitals:p.vitals,score:p.score,ai:p.ai||s.ai,projection:p});offerFounderReturnSetup(p);return p}
async function resumeExisting(){if(!liveSession())return false;suppressLegacyRestore();const before=session();restoreIntake(before.intake_snapshot);const stage=input('organization_stage');if(stage&&text(stage.value)!==IDEA_STAGE){stage.value=IDEA_STAGE;stage.dispatchEvent(new Event('change',{bubbles:true}))}try{const p=await projection(),s=session();restoreIntake(s.intake_snapshot,p);render({principal:p.principal,context:p.context,vitals:p.vitals,score:p.score,ai:p.ai||s.ai,projection:p});offerFounderReturnSetup(p);status('Canonical Pre-Founder record restored with submitted intake.');return true}catch(e){if(e?.code==='GV_AUTH_REQUIRED'){clearSession();status('Your Pre-Founder care session expired. Start GalviTriage again.',true);return false}status(`${e.code?e.code+': ':''}${e.message}`,true);return false}}
async function careEvent(eventType,payload={}){const s=session(),key=s.event_keys?.[eventType]||newKey(`d7pf.${eventType}`);s.event_keys={...(s.event_keys||{}),[eventType]:key};saveSession(s);await api('/api/v1/day7/prefounder/care-events',{method:'POST',key,headers:authHeaders(),body:{context_id:s.context_id,event_type:eventType,payload}});return rerender()}
async function advance(type){try{status(`Recording ${labelize(type)}…`);const s=session(),payload={source:'same_galvitriage_customer_journey'};if(type==='clinic_booking_requested')payload.presenting_context=s.presenting_context||presentingContext();await careEvent(type,payload);if(type==='clinic_booking_requested'){const url=typeof GALVICLINIC_FALLBACK_URL!=='undefined'?GALVICLINIC_FALLBACK_URL:'';if(url)window.open(url,'_blank','noopener')}}catch(e){status(`${e.code?e.code+': ':''}${e.message}`,true)}}
async function refreshProjection(){try{status('Refreshing Business Physician response…');await rerender();status('Canonical Pre-Founder record refreshed.')}catch(e){status(`${e.code?e.code+': ':''}${e.message}`,true)}}
async function submitMonitoring(){try{const value=text(document.getElementById('pf-monitoring')?.value);if(!value)throw new Error('Describe what changed before submitting the check-in.');await careEvent('monitoring_checkin',{outcome:value,evidence_source:'customer_report'});status('Continuous Care check-in recorded.')}catch(e){status(`${e.code?e.code+': ':''}${e.message}`,true)}}
async function qaPhysicianPlan(){try{const s=session(),response=text(document.getElementById('pf-physician-response')?.value),treatment=text(document.getElementById('pf-treatment-plan')?.value);const key=s.event_keys?.physician_plan||newKey('d7pf.physician-plan');s.event_keys={...(s.event_keys||{}),physician_plan:key};saveSession(s);await api('/api/v1/day7/prefounder/qa-physician-plan',{method:'POST',key,headers:{'X-Galvi-Role':'business_physician','X-Galvi-Actor-Id':'op_mrgalvipro_qa'},body:{context_id:s.context_id,response,treatment_plan:treatment,intervention_code:'spur_pathway',monitoring_plan:'Complete the Founder Readiness prerequisite sprint and SPUR Pre-Founder intervention, submit outcome evidence, and return to GalviCare for reassessment.'}});await rerender();status('QA Business Physician response recorded on the same principal-only record.')}catch(e){status(`${e.code?e.code+': ':''}${e.message}`,true)}}
function reportReadinessSubmission(contextId){
  if(!/^ctx_[a-z0-9]+$/i.test(String(contextId||'')))return;
  try{
    if(typeof markTriageSubmitted==='function'){
      markTriageSubmitted({session_id:contextId,journey_step:'triage_submitted',organization_stage:'idea'});
    }
  }catch{
    // Analytics must never interrupt the Founder Readiness journey.
  }
}

async function submit(e){if(submitting||!idea())return;e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();submitting=true;try{const identity=customerIdentity(),dims=dimensions(),presenting=presentingContext(),snapshot=intakeSnapshot();status('Creating your canonical Pre-Founder record and Founder Readiness result…');clearSession();const bootstrapKey=newKey('d7pf.bootstrap');const br=await api('/api/v1/day7/prefounder/bootstrap',{method:'POST',key:bootstrapKey,body:{...identity,dimensions:dims,presenting_context:presenting,consent:true}}),b=br.data;saveSession({token:b.customer_session.token,expires_at:b.customer_session.expires_at,context_id:b.context.context_id,founder_id:b.principal.founder_id,bootstrap_key:bootstrapKey,presenting_context:presenting,intake_snapshot:snapshot,event_keys:{}});suppressLegacyRestore();reportReadinessSubmission(b.context.context_id);const aiKey=newKey('d7pf.ai'),ar=await api('/api/v1/day7/prefounder/readiness-interpretation',{method:'POST',key:aiKey,headers:authHeaders(),body:{context_id:b.context.context_id}}),ai=ar.data;const s=session();s.ai=ai;s.ai_key=aiKey;saveSession(s);const proj=await projection();restoreIntake(s.intake_snapshot,proj);render({principal:b.principal,context:b.context,vitals:b.vitals,score:b.score,ai,projection:proj});status(ai?.generation_source==='openai_governed'?'Founder Readiness complete; governed GalviGuide interpretation accepted. Continue the full GalviCare journey below.':'Founder Readiness complete; deterministic truth preserved with approved AI fallback. Continue the full GalviCare journey below.')}catch(err){console.error(SIGNATURE,err);status(`${err.code?err.code+': ':''}${err.message||err}`,true)}finally{submitting=false}}
function update(stage,p){const on=idea();p.classList.toggle('hidden',!on);p.setAttribute('aria-hidden',on?'false':'true');document.body.dataset.galvicareLifecycle=on?'pre_founder':'operating_venture';ventureField(on);const rp=readinessPanel();rp?.classList.toggle('hidden',!on);legacyBusiness(!on);if(on)suppressLegacyRestore();else{document.getElementById(RESULT_ID)?.remove();clearSession()}window.dispatchEvent(new CustomEvent('galvicare:lifecycle-change',{detail:{lifecycle:on?'pre_founder':'operating_venture',qa_human_e2e:qaDiagnostic()}}));if(on&&!tracked){tracked=true;try{if(typeof trackGalviEvent==='function')trackGalviEvent('prefounder_pathway_viewed',{journey_step:'prefounder_pathway',organization_stage:IDEA_STAGE})}catch{}}}
function mount(){qaDiagnostic();const restoring=liveSession();if(restoring)suppressLegacyRestore();const stage=input('organization_stage');if(!stage)return;mountFounderReturn(document.getElementById('assessmentForm'));if(restoring&&text(stage.value)!==IDEA_STAGE)stage.value=IDEA_STAGE;const p=pathway(stage);readinessPanel();if(restoring)restoreIntake(session().intake_snapshot);update(stage,p);stage.addEventListener('change',()=>update(stage,p));(document.getElementById('assessmentForm')||document.querySelector('form'))?.addEventListener('submit',submit,true);for(const ev of ['pageshow','hashchange'])window.addEventListener(ev,()=>{if(liveSession()){restoreIntake(session().intake_snapshot);if(text(stage.value)!==IDEA_STAGE)stage.value=IDEA_STAGE}update(stage,p);if(liveSession()&&!document.getElementById(RESULT_ID))setTimeout(resumeExisting,25)});if(restoring)setTimeout(resumeExisting,50);console.info(SIGNATURE,'canonical lifecycle routing + normal-email Pre-Founder closed loop active')}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
