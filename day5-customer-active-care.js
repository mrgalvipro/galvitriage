/* GalviCare 1.0 Day 5 customer active-care adapter.
 * H19 critical path: customer acknowledges the Business Physician-authored Treatment Plan,
 * then submits one idempotent scheduled check-in. The browser never supplies BMR identity,
 * role authority, D1 access, OpenAI access, or treatment authorship.
 *
 * H02/H17-H19 runtime remediation:
 * - the Chart observer reacts only to a real Chart activation/rebuild, never to this adapter's
 *   own Active Care DOM writes; this permanently removes the customer-bootstrap/Chart read loop;
 * - Active Care projection is fingerprinted so unchanged canonical state is a DOM no-op;
 * - View GalviChart is reattached to Shot, Sight and Path customer surfaces if another renderer
 *   replaces the original button row, while entitlement remains server-authoritative;
 * - H19 accepts the canonical active-care section from the supported Chart response envelopes
 *   and performs one bounded reread when a newly persisted plan is not visible on the first read.
 */
(()=>{
  'use strict';
  const SIGNATURE='GalviCare Day 5 customer Treatment Plan acknowledgement v1.1';
  const BASE='https://galvivault-p0-day1-qa.mrgalvipro.workers.dev';
  const SESSION_HEADER='X-Galvi-Day3-Session';
  const text=(value)=>String(value??'').trim();
  const byId=(id)=>document.getElementById(id);
  const esc=(value)=>String(value??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const session=()=>typeof window.getStoredSessionId==='function'?text(window.getStoredSessionId()):text(localStorage.getItem('galvicare_session_id')||localStorage.getItem('galvishot_session_id'));
  let rendering=false,chartWasActive=false,lastActiveFingerprint='',boundedRereadPending=false;

  function stableKey(kind,planId){
    const storageKey=`galvicare_day5_h19_${kind}_${planId}`;
    let key=localStorage.getItem(storageKey);
    if(!key){key=`d5-${kind}-${crypto.randomUUID()}`;localStorage.setItem(storageKey,key)}
    return key;
  }

  async function api(path,{body={},key}={}){
    const sid=session();if(!sid)throw new Error('Your authenticated GalviCare session is required.');
    const response=await fetch(BASE+path,{method:'POST',cache:'no-store',headers:{
      'Accept':'application/json','Content-Type':'application/json','Cache-Control':'no-cache',
      [SESSION_HEADER]:sid,'X-Correlation-Id':`day5-browser-${crypto.randomUUID()}`,
      ...(key?{'Idempotency-Key':key}:{})
    },body:JSON.stringify(body)});
    let payload={};try{payload=await response.json()}catch{}
    if(!response.ok||payload?.success===false){const error=new Error(payload?.error?.message||`Day 5 customer care request failed (${response.status}).`);error.code=payload?.error?.code||'GV_DAY5_CUSTOMER_FAILED';throw error}
    return payload;
  }

  function activeCareFromChart(chart){
    return chart?.data?.sections?.active_care||chart?.data?.active_care||chart?.sections?.active_care||chart?.active_care||null;
  }
  function currentPlan(active){return Array.isArray(active?.treatment_plans)?active.treatment_plans[0]||null:null}
  function alreadyAcknowledged(active,planId){return (active?.acknowledgements||[]).some((row)=>text(row?.treatment_plan_id)===text(planId)&&row?.event_type==='customer_acknowledged')}
  function checkinCount(active,planId){return (active?.checkins||[]).filter((row)=>text(row?.treatment_plan_id)===text(planId)&&row.due_context==='scheduled').length}
  function activeFingerprint(plan,ack,checks){return JSON.stringify([text(plan?.treatment_plan_id),Number(plan?.version_no||1),text(plan?.status),text(plan?.name),text(plan?.objective||plan?.clinical_priority),Boolean(ack),Number(checks||0),plan.follow_up_at,plan.monitoring_plan?.cadence]);}

  function chartTargets(){
    return [
      byId('galvishot-result'),
      byId('galvisight-result-panel')||byId('galvisight-handoff'),
      byId('galvipath-result-panel')||byId('galvipath-result')
    ].filter((node,index,array)=>node&&array.indexOf(node)===index);
  }
  function ensureChartButtons(){
    if(typeof window.GalviChartDay4?.open!=='function')return;
    for(const host of chartTargets()){
      if(host.querySelector('[data-day4-chart-button]'))continue;
      const container=host.querySelector('.button-row')||host;
      const button=document.createElement('button');button.type='button';button.className='secondary-button';button.dataset.day4ChartButton='true';button.textContent='View GalviChart™';
      button.addEventListener('click',()=>window.GalviChartDay4.open());container.appendChild(button);
    }
  }

  async function refresh(){
    if(rendering||!window.GalviChartDay4?.read)return;
    const host=byId('galvichart-day4');if(!host?.classList.contains('active'))return;
    rendering=true;
    try{
      let chart=await window.GalviChartDay4.read();let active=activeCareFromChart(chart),plan=currentPlan(active);
      if(!plan&&!boundedRereadPending){
        boundedRereadPending=true;
        await new Promise(resolve=>setTimeout(resolve,350));
        chart=await window.GalviChartDay4.read();active=activeCareFromChart(chart);plan=currentPlan(active);
      }
      if(plan)boundedRereadPending=false;
      let node=byId('galvichart-day5-active-care');
      if(!plan){if(node)node.remove();lastActiveFingerprint='';return}
      const ack=alreadyAcknowledged(active,plan.treatment_plan_id),checks=checkinCount(active,plan.treatment_plan_id),fingerprint=activeFingerprint(plan,ack,checks)+JSON.stringify(active.galvirx||[]);
      if(!node){node=document.createElement('section');node.id='galvichart-day5-active-care';node.className='gchart-section';host.appendChild(node)}
      if(lastActiveFingerprint===fingerprint&&node.dataset.day5ActiveFingerprint===fingerprint)return;
      node.dataset.day5ActiveFingerprint=fingerprint;
      const followUp=new Date(plan.follow_up_at||'');
      const followUpLabel=Number.isNaN(followUp.valueOf())?'':new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZoneName:undefined}).format(followUp);
      const cadence=text(plan.monitoring_plan?.cadence);
      node.innerHTML=`<h3>Active Care</h3><p><strong>${esc(plan.name||'Treatment Plan')}</strong> · ${esc(plan.status||'active')} · v${esc(plan.version_no||1)}</p><p>${esc(plan.objective||plan.clinical_priority||'Follow your Business Physician-approved care plan.')}</p>${followUpLabel?`<p><strong>Follow-up</strong> ${esc(followUpLabel)} (your local time)</p>`:''}${cadence?`<p><strong>Check-in cadence</strong> ${esc(cadence)}</p>`:''}<p class="gchart-muted">Acknowledgement is separate from Treatment Plan authorship. Your Business Physician remains the treatment author.</p><div data-day5-status>${ack?'Treatment Plan acknowledged.':'Please acknowledge that you received this Treatment Plan.'}${checks?` Scheduled check-ins recorded: ${checks}.`:''}</div>${ack?'':`<button type="button" data-day5-ack>Acknowledge Treatment Plan</button>`}<label for="day5-checkin-summary">Scheduled check-in</label><textarea id="day5-checkin-summary" maxlength="1000" placeholder="Share progress, blockers, or new evidence since your Treatment Plan was issued."></textarea><button type="button" data-day5-checkin>Submit scheduled check-in</button>`;
      const prescriptions=(active.galvirx||[]).filter(rx=>rx.treatment_plan_id===plan.treatment_plan_id);
      for(const rx of prescriptions){
        const form=document.createElement('form');
        form.innerHTML=`<h4>GalviRx · ${esc(rx.intervention_code)}</h4><p>${esc(rx.instructions)}</p><p><strong>Expected evidence</strong> ${esc(rx.expected_evidence||'Share the evidence requested by your Business Physician.')}</p>${rx.cadence?`<p><strong>Evidence cadence</strong> ${esc(rx.cadence)}</p>`:''}<label>Source or report reference <input name="source" maxlength="300" required></label><label>Reporting period <input name="period" maxlength="120" required></label><label>Evidence summary <textarea name="summary" maxlength="2000" required></textarea></label><button>Submit evidence</button><p role="status"></p>`;
        let pending;
        form.onsubmit=async event=>{
          event.preventDefault();
          const body=Object.fromEntries(new FormData(form)),payload=JSON.stringify(body);
          if(pending?.payload!==payload)pending={payload,key:`d5-rx-${crypto.randomUUID()}`};
          const button=form.querySelector('button'),status=form.querySelector('[role=status]');
          button.disabled=true;
          try{
            await api(`/api/v1/day5/customer/galvirx/${encodeURIComponent(rx.rx_id)}/evidence`,{body,key:pending.key});
            form.reset();
            pending=null;
            status.textContent='Evidence submitted for Business Physician review.';
          }catch(error){status.textContent=error.message}
          finally{button.disabled=false}
        };
        const labButton=document.createElement('button');labButton.type='button';labButton.textContent='Submit supporting evidence to GalviLab™';labButton.hidden=!window.GalviLab;
        labButton.onclick=()=>window.GalviLab?.open({rx_id:rx.rx_id,title:rx.intervention_code||'Treatment progress',source_ref:form.elements.source.value,reporting_period:form.elements.period.value,summary:form.elements.summary.value});
        form.append(labButton);node.appendChild(form);
      }
      lastActiveFingerprint=fingerprint;
      const status=node.querySelector('[data-day5-status]');
      node.querySelector('[data-day5-ack]')?.addEventListener('click',async(event)=>{
        const button=event.currentTarget;button.disabled=true;status.textContent='Saving acknowledgement…';
        try{await api(`/api/v1/day5/customer/treatment-plans/${encodeURIComponent(plan.treatment_plan_id)}/acknowledgement`,{key:stableKey('ack',plan.treatment_plan_id)});status.textContent='Treatment Plan acknowledged. Your Business Physician remains the author.';lastActiveFingerprint='';boundedRereadPending=false;await window.GalviChartDay4.open();setTimeout(()=>refresh().catch(()=>{}),0)}
        catch(error){status.textContent=`${error.code||'GV_DAY5_ACK'}: ${error.message}`;button.disabled=false}
      });
      let checkinAttempt;
      node.querySelector('[data-day5-checkin]')?.addEventListener('click',async(event)=>{
        const button=event.currentTarget,summary=text(byId('day5-checkin-summary')?.value);button.disabled=true;status.textContent='Saving scheduled check-in…';
        if(checkinAttempt?.summary!==summary)checkinAttempt={summary,key:`d5-checkin-${crypto.randomUUID()}`};
        try{await api('/api/v1/day5/customer/checkins',{key:checkinAttempt.key,body:{treatment_plan_id:plan.treatment_plan_id,due_context:'scheduled',responses:{summary:summary||'Scheduled Business Health check-in submitted.'},adherence_state:'reported'}});checkinAttempt=null;status.textContent='Scheduled check-in saved to the same Business Health Record.';lastActiveFingerprint='';boundedRereadPending=false;await window.GalviChartDay4.open();setTimeout(()=>refresh().catch(()=>{}),0)}
        catch(error){status.textContent=`${error.code||'GV_DAY5_CHECKIN'}: ${error.message}`;button.disabled=false}
      });
    }catch(error){console.warn(SIGNATURE,error?.code||'',error?.message||error)}finally{rendering=false}
  }

  function install(){
    ensureChartButtons();
    window.addEventListener('galvilab:ready',()=>{const active=byId('galvichart-day5-active-care');if(active)for(const b of active.querySelectorAll('button'))if(b.textContent==='Submit supporting evidence to GalviLab™')b.hidden=false;});
    const observer=new MutationObserver((mutations)=>{
      ensureChartButtons();
      const chart=byId('galvichart-day4'),active=Boolean(chart?.classList.contains('active'));
      const chartRebuilt=Boolean(chart&&mutations.some(mutation=>mutation.type==='childList'&&mutation.target===chart));
      const needsActiveCare=active&&!byId('galvichart-day5-active-care');
      if(active&&(!chartWasActive||(chartRebuilt&&needsActiveCare)))queueMicrotask(()=>refresh().catch(()=>{}));
      chartWasActive=active;
    });
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
    document.addEventListener('click',(event)=>{if(event.target?.closest?.('[data-day4-chart-button]')){boundedRereadPending=false;setTimeout(()=>refresh().catch(()=>{}),400)}});
    chartWasActive=Boolean(byId('galvichart-day4')?.classList.contains('active'));
    if(chartWasActive)refresh().catch(()=>{});
    window.GalviCareDay5Customer=Object.freeze({refresh,ensureChartButtons,signature:SIGNATURE});
    console.info(SIGNATURE,'active');
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
