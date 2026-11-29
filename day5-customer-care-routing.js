/* GalviCare 1.0 Day 5 customer care-routing + governed GalviGuide adapter.
 * Preserve H02-H05; add user-invoked server-side GalviGuide AI only.
 * Browser never calls OpenAI, recomputes Score/Acuity, or acquires treatment authority.
 */
(()=>{
'use strict';
const SIGNATURE='GalviCare Day 5 customer care routing + GalviGuide v2';
const INSTALL_KEY='__galvicareDay5RoutingInstalled';
const BASE='https://galvivault-p0-day1-qa.mrgalvipro.workers.dev',SESSION_HEADER='X-Galvi-Day3-Session';
const FOLLOWUP_PANELS=['galviscore-followup','galvishot-followup','galvisight-followup','galvipath-followup'];
const CARE_NAVIGATION_SCOPE='Ask about your results, priorities, evidence to collect, what changed as new information was added, your next GalviCare™ step, or how to follow your approved care plan. GalviGuide™ can explain and navigate your Business Health record; treatment decisions and licensed advice stay with your Business Physician or qualified professional.';
const BRANDS=['GalviPrises','GalviTriage','GalviVitals','GalviScore','GalviShot','GalviSight','GalviPath','GalviGuide','GalviClinic','GalviChart','GalviVault','GalviAudit','GalviRx','GalviLab','GalviEngine','GalviStudio','GalviPro','GalviCare','GalviFund','GalviLight','GalviLetter'];
const BRAND_RE=new RegExp(`\\b(${BRANDS.join('|')})(?!™)\\b`,'g');
const text=v=>String(v??'').trim(),byId=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const session=()=>typeof window.getStoredSessionId==='function'?text(window.getStoredSessionId()):text(localStorage.getItem('galvicare_session_id')||localStorage.getItem('galvishot_session_id'));
let cached=null,inFlight=null,retryTimer=null,retryCount=0,lastGuideResult=null,lastStageKey='',refreshQueued=false;

function trademarkTextNode(node){
  if(!node||node.nodeType!==Node.TEXT_NODE||!node.nodeValue)return false;
  const parent=node.parentElement;
  if(!parent||parent.closest('script,style,noscript,textarea,input,select,option,code,pre'))return false;
  const next=node.nodeValue.replace(BRAND_RE,'$1™');
  if(next===node.nodeValue)return false;
  node.nodeValue=next;return true;
}
function trademarkTree(root){
  if(!root)return false;
  if(root.nodeType===Node.TEXT_NODE)return trademarkTextNode(root);
  if(root.nodeType!==Node.ELEMENT_NODE&&root.nodeType!==Node.DOCUMENT_FRAGMENT_NODE&&root.nodeType!==Node.DOCUMENT_NODE)return false;
  let changed=false;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let node;while((node=walker.nextNode()))if(trademarkTextNode(node))changed=true;
  return changed;
}
function installTrademarking(){
  trademarkTree(document.body);
  const observer=new MutationObserver(mutations=>{
    for(const mutation of mutations){
      if(mutation.type==='characterData')trademarkTextNode(mutation.target);
      for(const node of mutation.addedNodes||[])trademarkTree(node);
    }
  });
  observer.observe(document.body,{subtree:true,childList:true,characterData:true});
}

function installStyle(){if(byId('day5-care-routing-style'))return;const s=document.createElement('style');s.id='day5-care-routing-style';s.textContent='.day5-care-route{border:1px solid #d9e3ea;background:#fbfdff;border-radius:14px;padding:16px;margin:18px 0}.day5-acuity-badge{display:inline-flex;border:1px solid;border-radius:999px;padding:6px 10px;font-weight:800}.day5-acuity-green{background:#ecfdf5;color:#166534}.day5-acuity-yellow{background:#fef9c3;color:#713f12}.day5-acuity-orange{background:#ffedd5;color:#9a3412}.day5-acuity-red{background:#fee2e2;color:#991b1b}.day5-route-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:12px 0}.day5-route-cell,.day5-guide-response{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px}.day5-guide-response[data-ai-generated="true"]{border:2px solid #174a73}.day5-guide-answer-label{font-weight:800;margin:0 0 8px}.day5-guide-answer-text{white-space:pre-wrap;line-height:1.55}.day5-guide-box{border-left:4px solid #174a73;background:#f8fafc;border-radius:10px;padding:12px;margin-top:12px}.day5-guide-compose{display:grid;gap:8px;margin:12px 0}.day5-guide-compose textarea{width:100%;min-height:78px;box-sizing:border-box}.day5-route-muted{color:#4b5563;font-size:13px;line-height:1.5}.day5-path-ai-evidence{margin:8px 0;line-height:1.5;color:#334155}';document.head.appendChild(s)}
async function api(intent='explain_route',message='',productStage=''){const sid=session();if(!sid)throw new Error('Your authenticated GalviCare session is required.');const body={intent};if(text(message))body.message=text(message).slice(0,1200);if(text(productStage))body.product_stage=text(productStage);const r=await fetch(`${BASE}/api/v1/day5/customer/galviguide`,{method:'POST',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json','Cache-Control':'no-cache',[SESSION_HEADER]:sid,'X-Correlation-Id':`day5-guide-${crypto.randomUUID()}`},body:JSON.stringify(body)});let p={};try{p=await r.json()}catch{}if(!r.ok||p?.success===false){const e=new Error(p?.error?.message||`GalviGuide request failed (${r.status}).`);e.code=p?.error?.code||'GV_GUIDE_FAILED';e.status=r.status;e.payload=p;throw e}return p?.data||{}}
const bandLabel=b=>({green:'Green — routine',yellow:'Yellow — passive care / needs attention',orange:'Orange — active care recommended',red:'Red — urgent / specialty escalation'})[text(b).toLowerCase()]||text(b)||'Unavailable';
const careLabel=v=>({passive_monitoring:'Passive monitoring',passive_intervention:'Passive intervention',active_care_recommended:'Active care recommended',urgent_active_specialty_referral:'Urgent active / specialty referral'})[text(v)]||text(v).replaceAll('_',' ')||'Care route unavailable';
const supportLabel=v=>({self_guided:'Self-guided + GalviGuide available',galviguide:'GalviGuide',galviclinic:'GalviClinic / Business Physician',qualified_referral:'Qualified referral / specialty care'})[text(v)]||text(v).replaceAll('_',' ')||'—';
const isPath=id=>id==='galvipath-result'||id==='galvipath-result-panel';
const stageForHost=id=>({
  'galviscore-result':'GalviScore',
  'galvishot-result':'GalviShot',
  'galvisight-result-panel':'GalviSight',
  'galvisight-handoff':'GalviSight',
  'galvipath-result-panel':'GalviPath',
  'galvipath-result':'GalviPath'
})[id]||'GalviPath';
function actionCopy(r,id){if(r.referral_required)return'Continue the governed GalviPath™ and specialty/referral route. GalviGuide™ remains bounded and cannot provide the licensed conclusion.';if(r.clinic_recommended)return isPath(id)?'Your Acuity supports active care. Continue to GalviClinic™ for Business Physician review.':'Continue through the existing GalviShot™ → GalviSight™ → GalviPath™ Sequence; GalviClinic™ becomes the active care destination after GalviPath™.';if(text(r.acuity_band).toLowerCase()==='yellow')return isPath(id)?'This is a passive-care route. Use GalviGuide™ for navigation and reminders while you continue monitoring.':'Continue through the existing GalviShot™ → GalviSight™ → GalviPath™ Sequence. The current route remains passive; GalviGuide™ can explain and navigate without forcing active care.';return'Continue the governed GalviCare™ journey and monitor the evidence. GalviGuide™ can explain the route without changing the score or treatment.'}
function markup(r,id){const b=text(r.acuity_band).toLowerCase(),detail=`day5-guide-detail-${id}`,intent=r.clinic_recommended?'clinic_prep':'supportive_explanation',stage=stageForHost(id);return `<section class="day5-care-route" data-day5-care-routing="${esc(id)}"><p class="eyebrow">GALVICARE 1.0 | CARE ROUTING</p><h3>GalviScore + Business Health Acuity</h3><p><strong>GalviScore:</strong> ${r.overall_score==null?'—':esc(r.overall_score)}/100</p><p><span class="day5-acuity-badge day5-acuity-${esc(b||'green')}">Acuity ${r.acuity_score==null?'—':esc(r.acuity_score)}/100 · ${esc(bandLabel(b))}</span></p><p class="day5-route-muted"><strong>Important:</strong> GalviScore measures current Business Health; Acuity measures how urgently care should escalate. The existing “What you should watch?” box is GalviScore guidance; this Care Routing panel is the GalviGuide/GalviPath routing layer. This route is server-owned and is not recomputed by the browser.</p><div class="day5-route-grid"><div class="day5-route-cell"><strong>Disposition</strong><br>${esc(careLabel(r.disposition))}</div><div class="day5-route-cell"><strong>Recommended Support</strong><br>${esc(supportLabel(r.support_level))}</div><div class="day5-route-cell"><strong>Clinical Confidence</strong><br>${r.clinical_confidence==null?'—':`${esc(r.clinical_confidence)}%`}</div></div><p><strong>Next Step:</strong> ${esc(actionCopy(r,id))}</p><button type="button" class="secondary-button" data-day5-guide-open="${esc(detail)}" data-day5-guide-intent="${esc(intent)}">${r.clinic_recommended?'Prepare with GalviGuide':'Open GalviGuide'}</button><div id="${esc(detail)}" class="day5-guide-box hidden" aria-live="polite" data-day5-guide-stage="${esc(stage)}"><h4>GalviGuide — Governed Virtual GalviClinician</h4><p class="day5-route-muted"><strong>What you can ask:</strong> ${esc(CARE_NAVIGATION_SCOPE)}</p><div class="day5-guide-compose"><label><strong>Ask GalviGuide a Care-Navigation Question</strong><textarea maxlength="1200" data-day5-guide-input placeholder="What should I focus on next, and what evidence should I collect?"></textarea></label><button type="button" class="secondary-button" data-day5-guide-send>Ask GalviGuide</button><p data-day5-guide-status class="day5-route-muted"></p></div><div class="day5-guide-response" data-day5-guide-answer data-ai-generated="false"><p class="day5-guide-answer-label" data-day5-guide-answer-label>GalviGuide Guidance Will Appear Here</p><div class="day5-guide-answer-text" data-day5-guide-response>Ask GalviGuide to receive customer-specific, evidence-aware guidance from your approved care state.</div></div><p class="day5-guide-answer-label" data-day5-guide-actions-label hidden>Recommended Next Actions</p><ul data-day5-guide-actions class="hidden"></ul><p data-day5-guide-escalation class="day5-route-muted hidden"></p></div></section>`}
function pathEvidenceSection(){const host=byId('galvipath-result-panel')||byId('galvipath-result');if(!host)return null;return [...host.querySelectorAll('.galvipath-detail-section')].find(section=>text(section.querySelector('h3')?.textContent).toLowerCase()==='evidence to strengthen your care plan')||null}
function applyPathEvidenceGuidance(d){if(d?.ai_metadata?.used!==true)return false;const section=pathEvidenceSection();if(!section)return false;const source=Array.isArray(d?.next_actions)?d.next_actions:[];const items=source.map(text).filter(Boolean).filter(item=>!/^book\s+galviclinic|schedule\s+(a\s+)?galviclinic|galviclinic\s+appointment/i.test(item)).slice(0,5);if(!items.length)return false;let list=section.querySelector('ul,ol');if(!list){list=document.createElement('ul');section.appendChild(list)}list.replaceChildren(...items.map(item=>{const li=document.createElement('li');li.textContent=item;return li}));let status=section.querySelector('.day4-customer-evidence-status');if(!status){status=document.createElement('p');status.className='day4-customer-evidence-status';section.appendChild(status)}status.classList.add('day5-path-ai-evidence');status.textContent='GalviGuide synthesized the current governed evidence needs into plain-language requests for this care plan.';section.dataset.day5AiEvidence='1';return true}
function renderGuide(panel,d){const answer=panel.querySelector('[data-day5-guide-answer]'),label=panel.querySelector('[data-day5-guide-answer-label]'),response=panel.querySelector('[data-day5-guide-response]'),actionsLabel=panel.querySelector('[data-day5-guide-actions-label]'),actions=panel.querySelector('[data-day5-guide-actions]'),escalation=panel.querySelector('[data-day5-guide-escalation]'),meta=d?.ai_metadata||{},used=meta.used===true,fallback=meta.fallback===true;const guidance=text(d?.care_conversation)||text(d?.supportive_explanation)||text(d?.reminder)||'GalviGuide guidance is unavailable.';if(label)label.textContent=used?'GalviGuide AI Guidance':fallback?'GalviGuide Governed Guidance':'GalviGuide Governed Navigation';if(response)response.textContent=guidance;if(answer)answer.dataset.aiGenerated=used?'true':'false';if(actions){actions.replaceChildren();for(const item of Array.isArray(d?.next_actions)?d.next_actions:[]){if(!text(item))continue;const li=document.createElement('li');li.textContent=text(item);actions.appendChild(li)}const has=Boolean(actions.children.length);actions.classList.toggle('hidden',!has);if(actionsLabel)actionsLabel.hidden=!has}if(escalation){const v=text(d?.escalation);escalation.textContent=v?`Escalation: ${v}`:'';escalation.classList.toggle('hidden',!v)}panel.dataset.day5GuideLoaded='1';panel.dataset.day5GuideAiUsed=used?'1':'0';panel.dataset.day5GuideProvider=text(meta.provider)||'none';panel.dataset.day5GuideResponseId=text(meta.provider_response_id)||''}
async function requestGuide(panel,intent,message='',options={}){const status=panel.querySelector('[data-day5-guide-status]'),send=panel.querySelector('[data-day5-guide-send]'),stage=text(panel.dataset.day5GuideStage)||'GalviPath';if(status)status.textContent='GalviGuide is reviewing the approved care state…';if(send)send.disabled=true;try{const d=await api(intent,message,stage);lastGuideResult=d;renderGuide(panel,d);if(options.syncPathEvidence)applyPathEvidenceGuidance(d);if(status)status.textContent=d?.ai_metadata?.used===true?`GalviGuide AI guidance is ready using your ${stage} care context.`:d?.ai_metadata?.fallback?'GalviGuide governed guidance is ready below.':'GalviGuide navigation guidance is ready below.';return d}catch(e){if(status)status.textContent=e?.code==='GV_GUIDE_BOUNDARY'?'That question needs Business Physician or qualified professional judgment. Try asking about your results, priorities, evidence, next step, or approved care plan.':(e?.message||'GalviGuide is temporarily unavailable.');throw e}finally{if(send)send.disabled=false}}
function bind(panel){const open=panel?.querySelector('[data-day5-guide-open]');open?.addEventListener('click',e=>{const detail=byId(e.currentTarget.dataset.day5GuideOpen);if(!detail)return;detail.classList.toggle('hidden');if(!detail.classList.contains('hidden')&&detail.dataset.day5GuideLoaded!=='1'){const hostId=text(panel.dataset.day5CareRouting);if(isPath(hostId))requestGuide(detail,'care_conversation','What evidence should I collect to strengthen my current GalviPath care plan and prepare for the next care decision?',{syncPathEvidence:true}).catch(()=>{});else requestGuide(detail,e.currentTarget.dataset.day5GuideIntent||'supportive_explanation').catch(()=>{})}});const detail=open?byId(open.dataset.day5GuideOpen):null;detail?.querySelector('[data-day5-guide-send]')?.addEventListener('click',()=>{const input=detail.querySelector('[data-day5-guide-input]'),message=text(input?.value);if(!message){detail.querySelector('[data-day5-guide-status]').textContent='Enter a care-navigation question first.';return}requestGuide(detail,'care_conversation',message).then(()=>{if(input)input.value=''}).catch(()=>{})})}
function visible(n){if(!n||!n.isConnected)return false;for(let c=n;c&&c.nodeType===1;c=c.parentElement){if(c.hidden||c.classList?.contains('hidden'))return false;const s=getComputedStyle(c);if(s.display==='none'||s.visibility==='hidden')return false}return n.getClientRects().length>0}
function followupActive(){return FOLLOWUP_PANELS.some(id=>{const p=byId(id);return visible(p)&&Boolean(p.querySelector('textarea,[data-question-id],[data-question-code]'))})}
function firstVisibleHost(...ids){const hosts=ids.map(byId).filter(h=>h?.isConnected);return hosts.find(visible)||hosts[0]||null}
function stageHosts(){return [byId('galviscore-result'),byId('galvishot-result'),firstVisibleHost('galvisight-result-panel','galvisight-handoff'),firstVisibleHost('galvipath-result-panel','galvipath-result')].filter((h,i,a)=>h?.isConnected&&a.indexOf(h)===i)}
function resultReady(){return !followupActive()&&stageHosts().some(visible)}
function visibleStageKey(){return stageHosts().filter(visible).map(h=>h.id).join('|')}
function routeFingerprint(r){return JSON.stringify([text(r?.source_result_id),Number(r?.source_record_version||0),r?.overall_score??null,r?.acuity_score??null,text(r?.acuity_band),r?.clinical_confidence??null,text(r?.disposition),text(r?.support_level),Boolean(r?.clinic_recommended),Boolean(r?.referral_required)])}
function insertPanelSafely(host,panel){if(!host?.isConnected||!panel)return false;const row=host.querySelector('.button-row');if(row?.isConnected&&host.contains(row)){try{row.insertAdjacentElement('beforebegin',panel);return true}catch(error){if(error?.name!=='NotFoundError')throw error}}if(host.isConnected){host.appendChild(panel);return true}return false}
function render(r){if(followupActive())return;installStyle();const fp=routeFingerprint(r);for(const host of stageHosts()){if(!visible(host))continue;const id=host.id,existing=host.querySelector(`[data-day5-care-routing="${id}"]`);if(existing?.dataset?.day5CareFingerprint===fp)continue;if(existing)existing.remove();const holder=document.createElement('div');holder.innerHTML=markup(r,id);const panel=holder.firstElementChild;if(!panel)continue;panel.dataset.day5CareFingerprint=fp;if(insertPanelSafely(host,panel))bind(panel)}}
/* P0-01 readiness recovery: canonical bootstrap may finish after the visible GalviScore
 * surface. Keep retrying fail-closed 404/409 readiness responses with bounded backoff;
 * never convert them into browser-owned state or a terminal retry exhaustion. */
let missingIdentitySession='',cacheSession='';
function scheduleRetry(){if(followupActive()||retryTimer||!resultReady())return;retryCount++;const delay=Math.min(10000,750*Math.pow(2,Math.min(retryCount-1,4)));retryTimer=setTimeout(()=>{retryTimer=null;if(followupActive()){cached=null;return}refresh(true).catch(()=>{})},delay)}
function refreshCanonicalScoreMetadata(){try{const pending=window.GalviCareDay5ScoreMetadata?.refresh?.(true);if(pending?.catch)pending.catch(()=>{})}catch{}}
function settleUi(){return new Promise(resolve=>{const raf=window.requestAnimationFrame||((callback)=>setTimeout(callback,16));raf(()=>raf(resolve))})}
async function refresh(force=false){const sid=session();if(cacheSession!==sid){cacheSession=sid;cached=null;}if(!sid||missingIdentitySession===sid)return null;if(followupActive()){cached=null;return null}if(inFlight)return inFlight;if(cached&&!force){render(cached);return cached}inFlight=(async()=>{await settleUi();if(followupActive()||!resultReady()){cached=null;return null}let route;
try{route=await api('explain_route')}
catch(error){
  if(error.code!=='GV_DAY5_CANONICAL_IDENTITY_MISSING')throw error;
  try{
    await window.GalviCareDay3GovernedAI.ensureCanonicalContext();
    if(session()!==sid)return null;
    route=await api('explain_route');
  }catch(recoveryError){
    missingIdentitySession=sid;
    throw recoveryError;
  }
}
if(session()!==sid||followupActive()){cached=null;return null}cached=route;retryCount=0;refreshCanonicalScoreMetadata();lastStageKey=visibleStageKey();render(route);return route})();try{return await inFlight}catch(e){if(missingIdentitySession!==sid&&!followupActive()&&(e?.code==='GV_DAY5_CARE_ROUTE_NOT_READY'||e?.status===404||e?.status===409))scheduleRetry();else if(!followupActive())console.warn(SIGNATURE,e?.code||'',e?.message||e);throw e}finally{inFlight=null}}
function queueStageRefresh(force=false){
  if(followupActive()){cached=null;return}
  const key=visibleStageKey();
  if(!key)return;
  if(key!==lastStageKey){lastStageKey=key;cached=null;retryCount=0}
  if(cacheSession===session()&&cached&&!force){render(cached);return}
  if(refreshQueued)return;
  refreshQueued=true;
  queueMicrotask(()=>{refreshQueued=false;refresh(force).catch(()=>{})});
}
async function openGalviClinicHandoff(event){
      const button=event.target.closest('#book-galviclinic,#galvipath-book-galviclinic,#galvichart-book-galviclinic');
      if(!button)return;
      event.preventDefault();
      event.stopPropagation();
      if(typeof window.fireGalviEvent==='function'){try{window.fireGalviEvent('clinic_booking_clicked',{product:'galviclinic',session_id:session(),stage:'GalviClinic Handoff'});}catch{}}
      const statusByButton={
        'book-galviclinic':'galvishot-result-error',
        'galvipath-book-galviclinic':'galvipath-error',
        'galvichart-book-galviclinic':'galvichart-clinic-booking-status'
      };
      const target=byId(statusByButton[button.id]);
      button.disabled=true;
      const booking=window.open('about:blank','_blank');
      if(booking)booking.opener=null;
      try{
        const chart=window.GalviChartDay4;
        if(!chart?.requestClinic)throw new Error('GalviClinic is still loading. Please retry.');
        const request=await chart.requestClinic();
        const url=new URL(request.booking_url);
        if(url.protocol!=='https:')throw new Error('The booking link is unavailable.');
        if(target){
          target.textContent='Your GalviClinic review request was sent. Choose an appointment in the scheduler.';
          target.classList.remove('hidden');
          if(!booking||booking.closed){
            const link=document.createElement('a');
            link.href=url.href;link.target='_blank';link.rel='noopener';link.textContent='Open the scheduler';
            target.append(' ',link);
          }
        }
        if(booking&&!booking.closed)booking.location.replace(url.href);
      }catch(error){
        booking?.close();
        if(target){
          target.textContent=error.message||'Could not send your GalviClinic review request. Please retry.';
          target.classList.remove('hidden');
        }
      }finally{button.disabled=false;}
    }
function install(){
  if(window[INSTALL_KEY]){console.info(SIGNATURE,'singleton already active');return}
  window[INSTALL_KEY]=true;
  document.addEventListener('click',openGalviClinicHandoff,true);
  installStyle();installTrademarking();
  const observer=new MutationObserver(()=>queueStageRefresh(false));
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style']});
  window.addEventListener('pageshow',event=>{if(event.persisted){cached=null;lastStageKey='';queueStageRefresh(false)}});
  for(const event of ['hashchange','popstate'])window.addEventListener(event,()=>{cached=null;lastStageKey='';queueStageRefresh(false)});
  for(const event of ['online','focus'])window.addEventListener(event,()=>queueStageRefresh(false));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueStageRefresh(false)});
  if(resultReady())queueStageRefresh(false);
  window.GalviCareDay5Routing=Object.freeze({refresh,getRoute:()=>refresh(true),explain:()=>api('explain_route'),supportive:()=>api('supportive_explanation'),reminder:()=>api('reminder'),requestEvidence:()=>api('request_evidence'),clinicPrep:()=>api('clinic_prep'),conversation:message=>api('care_conversation',message),clinicHandoffEnabled:true,testBoundary:()=>api('change_score'),lastGuide:()=>lastGuideResult,applyPathEvidenceGuidance,stageForHost,trademarkTree,signature:SIGNATURE});console.info(SIGNATURE,'active')
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();

/* Day 7 Business Health Membership customer conversion adapter.
 * Clinical decision -> commercial offer -> server-verified paid activation.
 * Browser holds no Stripe secret and cannot activate Membership itself.
 */
(()=>{
'use strict';
const BASE='https://galvivault-p0-day1-qa.mrgalvipro.workers.dev',SESSION_HEADER='X-Galvi-Day3-Session',SIGNATURE='Day 7 Business Health Membership customer conversion v1';
const text=v=>String(v??'').trim(),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const session=()=>typeof window.getStoredSessionId==='function'?text(window.getStoredSessionId()):text(localStorage.getItem('galvicare_session_id')||localStorage.getItem('galvishot_session_id'));
let busy=false,last='';
function key(kind,id='current'){const k=`galvicare_day7_membership_${kind}_${id}`;let v=localStorage.getItem(k);if(!v){v=`d7-membership-${kind}-${crypto.randomUUID()}`;localStorage.setItem(k,v)}return v}
async function call(path,{method='GET',body,idempotency}={}){const sid=session();if(!sid)throw Object.assign(new Error('Your authenticated GalviCare session is required.'),{status:401});const r=await fetch(BASE+path,{method,cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json','Cache-Control':'no-cache',[SESSION_HEADER]:sid,'X-Correlation-Id':`day7-membership-${crypto.randomUUID()}`,...(idempotency?{'Idempotency-Key':idempotency}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});let p={};try{p=await r.json()}catch{}if(!r.ok||p?.success===false)throw Object.assign(new Error(p?.error?.message||`Membership request failed (${r.status}).`),{status:r.status,code:p?.error?.code});return p?.data||{}}
function host(){const h=document.getElementById('galvichart-day4');return h?.classList.contains('active')?h:null}
function checkout(base,offerId){try{const u=new URL(text(base));u.searchParams.set('client_reference_id',offerId);return u.toString()}catch{return''}}
async function render(){const h=host();if(!h||busy||!session())return;busy=true;try{let d;try{d=await call('/api/v1/day7/customer/membership-offer')}catch(e){if([404,409].includes(Number(e.status))){document.getElementById('galvichart-day7-membership-offer')?.remove();last='';return}throw e}const offer=d.offer,m=d.membership,fp=JSON.stringify([text(m?.membership_id),text(m?.status),text(offer?.offer_id),text(offer?.status),Boolean(offer?.checkout_configured)]);let n=document.getElementById('galvichart-day7-membership-offer');if(fp===last&&n)return;last=fp;if(!n){n=document.createElement('section');n.id='galvichart-day7-membership-offer';n.className='gchart-section';h.appendChild(n)}if(m?.status==='active'){n.innerHTML=`<h3>Business Health Membership™</h3><p><strong>Continuous Care is active.</strong></p><p>Your paid Membership remains bound to this Business Health Record and Business Physician Treatment Plan.</p><p class="gchart-muted">Revenue conversion event: membership_started</p>`;return}if(!offer){n.remove();last='';return}n.innerHTML=`<h3>Business Health Membership™</h3><p><strong>Your Business Physician recommends Continuous Care.</strong></p><p>Continue your Treatment Plan with ongoing Business Health check-ins, monitoring, care-plan management, reassessment, and navigation.</p><p class="gchart-muted">Clinical decision and purchase are separate. Your Business Physician recommends the care relationship; you decide whether to enroll.</p>${offer.checkout_configured?'<button type="button" data-membership-continue>Review Membership & Continue</button>':'<p class="gchart-muted"><strong>Enrollment checkout is not configured for this environment.</strong> No Membership has been activated or charged.</p>'}<p data-membership-status class="gchart-muted"></p>`;if(!offer.checkout_configured)return;const status=n.querySelector('[data-membership-status]');n.querySelector('[data-membership-continue]')?.addEventListener('click',async()=>{try{status.textContent='Preparing the secure Membership offer…';const p=await call('/api/v1/day7/customer/membership-offer',{method:'POST',body:{},idempotency:key('offered',offer.offer_id)}),o=p.offer||offer,url=checkout(o.checkout_url,o.offer_id||offer.offer_id);if(!url)throw new Error('Approved Membership checkout is unavailable. No charge or activation occurred.');status.textContent='Opening secure checkout…';location.assign(url)}catch(e){status.textContent=e.message}})}catch(e){console.warn(SIGNATURE,e.code||'',e.message||e)}finally{busy=false}}
async function paidReturn(){const u=new URL(location.href),mode=text(u.searchParams.get('paid')).toLowerCase(),product=text(u.searchParams.get('product')).toLowerCase();if(mode!=='membership_success'&&product!=='business_health_membership')return;const sid=text(u.searchParams.get('stripe_session_id')||u.searchParams.get('session_id'));if(!sid.startsWith('cs_'))return;try{await call('/api/v1/day7/customer/membership-payment-return',{method:'POST',body:{stripe_session_id:sid},idempotency:key('paid',sid)});for(const p of ['paid','product','stripe_session_id','session_id'])u.searchParams.delete(p);history.replaceState({},'',u.toString());last='';setTimeout(render,0)}catch(e){console.warn(SIGNATURE,'paid-return',e.code||'',e.message||e)}}
function install(){paidReturn();let lastHost=null,lastSession='';
const onChartChange=()=>{
  const chart=host(),sid=chart?session():'';
  if(chart===lastHost&&sid===lastSession)return;
  lastHost=chart;lastSession=sid;
  if(chart&&sid)void render();
};
new MutationObserver(onChartChange).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
window.addEventListener('focus',()=>{if(host())void render()});document.addEventListener('click',e=>{if(e.target?.closest?.('[data-day4-chart-button]'))setTimeout(render,450)},true);setTimeout(render,750);console.info(SIGNATURE,'active')}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
