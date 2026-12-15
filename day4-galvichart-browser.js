/* GalviCare 1.0 Day 4 GalviChart customer projection adapter.
 * Critical-path purpose:
 * - GalviShot server-verified entitlement/result activates Explorer GalviChart.
 * - Chart is a read-only browser projection of canonical GalviVault state.
 * - Browser never unlocks from URL/localStorage and never calls OpenAI/D1 directly.
 * - Day 3 clarification/evidence/governed intelligence remains upstream and intact.
 * - Refresh/return re-resolves canonical identity from the authenticated session before
 *   every Chart open; cached browser context is never authoritative.
 * - Normal customer commands omit raw context/BHR identifiers so the Worker resolves the
 *   same founder/BHR server-side and rejects explicit cross-record tampering independently.
 * - An activated Chart automatically receives an opaque secure-return URL fragment; a
 *   fresh browser/device exchanges that server-verified grant, restores the existing
 *   GalviCare session and opens the same Chart without re-submitting GalviTriage.
 */
(()=>{
  'use strict';
  const SIGNATURE='GalviCare Day 4 GalviChart customer projection v1';
  const RETURN_SIGNATURE='GalviCare Day 4 server-authoritative return and command context v1';
  const SECURE_RETURN_SIGNATURE='GalviCare Day 4 secure cross-device return v1';
  const BASE='https://galvivault-p0-day1-qa.mrgalvipro.workers.dev';
  const SESSION_HEADER='X-Galvi-Day3-Session';
  const STORE='galvicare_day3_customer_bridge_v2';
  const OPEN_STORE='galvicare_day4_chart_open_v1';
  const RETURN_FRAGMENT_KEY='galvireturn';
  const RETURN_TOKEN_RE=/^gvr1_[a-f0-9]{64}$/;
  const q=(selector)=>document.querySelector(selector);
  const byId=(id)=>document.getElementById(id);
  const text=(value)=>String(value??'').trim();
  const session=()=>typeof window.getStoredSessionId==='function'?text(window.getStoredSessionId()):text(localStorage.getItem('galvicare_session_id')||localStorage.getItem('galvishot_session_id'));
  const bridge=()=>{try{return JSON.parse(localStorage.getItem(STORE)||'{}')}catch{return{}}};
  const score=()=>{try{return typeof window.getCachedGalviScoreResult==='function'?(window.getCachedGalviScoreResult()||{}):JSON.parse(localStorage.getItem('galviscore_last_result')||'{}')}catch{return{}}};
  let returnIssuePromise=null;
  let returnExchangePromise=null;
  let secureReturnState=null;
  let lockedChartSession='',lastLockedRecheck='',chartReadSequence=0,lastRenderedRead=0;

  async function api(path,{body,key,omitSession=false}={}){
    const sid=omitSession?'':session();
    const headers={
      'Accept':'application/json',
      'Cache-Control':'no-cache',
      'Content-Type':'application/json',
      'X-Correlation-Id':'day4-browser-'+crypto.randomUUID()
    };
    if(sid)headers[SESSION_HEADER]=sid;
    if(key)headers['Idempotency-Key']=key;
    const response=await fetch(BASE+path,{method:'POST',headers,body:JSON.stringify(body||{})});
    let payload={};
    try{payload=await response.json()}catch{payload={success:false,error:{code:'NON_JSON',message:'Non-JSON GalviChart response'}}}
    if(!response.ok||payload?.success===false){
      const error=new Error(payload?.error?.message||payload?.message||('GalviChart request failed ('+response.status+')'));
      error.code=payload?.error?.code||'GV_DAY4_BROWSER_REQUEST_FAILED';
      error.status=response.status;
      error.payload=payload;
      throw error;
    }
    return payload;
  }

  async function context(){
    const sid=session();
    if(!sid)throw Object.assign(new Error('Your GalviCare session is required to open GalviChart.'),{code:'GV_DAY4_SESSION_REQUIRED'});

    // Never trust the cached bridge as record authority. Every normal open/command first
    // resolves the authenticated session through the existing server-side bootstrap.
    const current=bridge();
    const legacy=score();
    const response=await api('/api/v1/day3/customer-bootstrap',{body:{
      legacy_session_id:sid,
      visible_score:legacy?.galviscore_score??legacy?.score,
      visible_confidence:legacy?.galviscore_confidence??legacy?.confidence??null,
      classification:legacy?.galviscore_classification||legacy?.classification||''
    }});
    const data=response?.data||{};
    if(!data.context_id||!data.bmr_id)throw Object.assign(new Error('Canonical Business Health Record is not available for GalviChart.'),{code:'GV_DAY4_CONTEXT_MISSING'});
    const next={...current,legacy_session_id:sid,session_id:sid,context_id:data.context_id,principal_id:data.principal_id,bmr_id:data.bmr_id,venture_id:data.venture_id,record_mode:data.record_mode};
    localStorage.setItem(STORE,JSON.stringify(next));
    return next;
  }

  function returnTokenFromLocation(){
    try{
      const raw=text(location.hash).replace(/^#/,'');
      if(!raw)return '';
      const params=new URLSearchParams(raw.replace(/^galvitriage\?/,'galvitriage&'));
      const token=text(params.get(RETURN_FRAGMENT_KEY)).toLowerCase();
      return RETURN_TOKEN_RE.test(token)?token:'';
    }catch{return''}
  }

  function installReturnUrl(token){
    if(!RETURN_TOKEN_RE.test(text(token).toLowerCase()))return '';
    const url=new URL(location.href);
    url.hash=`galvitriage&${RETURN_FRAGMENT_KEY}=${encodeURIComponent(text(token).toLowerCase())}`;
    history.replaceState(null,'',url.pathname+url.search+url.hash);
    return url.href;
  }

  function persistRecoveredSession(sessionId){
    const sid=text(sessionId);
    if(typeof window.persistSessionId==='function')return window.persistSessionId(sid);
    if(!/^gt_[A-Za-z0-9_-]{5,92}$/.test(sid))throw new Error('Recovered GalviCare session is invalid.');
    ['galvicare_session_id','galvitriage_session_id','galvicare_day1_qa_session_id'].forEach((key)=>localStorage.setItem(key,sid));
    return sid;
  }

  function hideInitialJourneyForReturn(){
    try{if(typeof window.hideGalviCareCustomerStates==='function'){window.hideGalviCareCustomerStates();return}}catch{}
    for(const id of ['assessmentForm','result','galviscore-paywall','galviscore-result','galvishot-paywall','galvishot-result','galvisight-paywall','galvisight-handoff','galvipath-paywall','galvipath-result']){
      const node=byId(id);if(node)node.style.display='none';
    }
  }

  function installStyle(){
    if(byId('day4-galvichart-style'))return;
    const style=document.createElement('style');
    style.id='day4-galvichart-style';
    style.textContent=`
      #galvichart-day4{display:none;background:#fff;padding:26px;border-radius:14px;box-shadow:0 1px 8px rgba(0,0,0,.08);margin:20px 0}
      #galvichart-day4.active{display:block}
      .gchart-eyebrow{letter-spacing:.12em;text-transform:uppercase;font-weight:800;color:#174a73;font-size:12px;margin:0 0 7px}
      .gchart-status{padding:11px 13px;border:1px solid #dbe5ee;background:#f8fbff;border-radius:10px;color:#334155;margin:12px 0;line-height:1.45}
      .gchart-return{padding:11px 13px;border:1px solid #c9dfcf;background:#f5fbf6;border-radius:10px;color:#244c31;margin:12px 0;line-height:1.45}
      .gchart-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:13px;margin-top:16px}
      .gchart-section{border:1px solid #dbe5ee;border-radius:12px;padding:15px;background:#fbfdff;min-width:0}
      .gchart-section h3{margin:0 0 9px;color:#0f2f47;font-size:17px}
      .gchart-kv{margin:7px 0;line-height:1.45;overflow-wrap:anywhere}
      .gchart-list{padding-left:20px;margin:8px 0;line-height:1.5}
      .gchart-muted{color:#64748b;font-size:13px}
      .gchart-error{border:1px solid #f0c7c7;background:#fff7f7;color:#7f1d1d;border-radius:10px;padding:12px;margin:12px 0}
      .gchart-locked{border:1px solid #f0d8ad;background:#fff8ed;color:#7c4a12;border-radius:10px;padding:12px;margin:12px 0}
      html.day4-secure-return-pending #assessmentForm,html.day4-secure-return-pending #result,html.day4-secure-return-pending #galviscore-paywall,html.day4-secure-return-pending #galviscore-result,html.day4-secure-return-pending #galvishot-paywall,html.day4-secure-return-pending #galvishot-result,html.day4-secure-return-pending #galvisight-paywall,html.day4-secure-return-pending #galvisight-handoff,html.day4-secure-return-pending #galvipath-paywall,html.day4-secure-return-pending #galvipath-result{display:none!important}
      @media(max-width:640px){#galvichart-day4{padding:18px 14px}.gchart-grid{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);
  }

  function addText(parent,tag,value,className){
    const node=document.createElement(tag);
    if(className)node.className=className;
    node.textContent=text(value);
    parent.appendChild(node);
    return node;
  }

  function section(host,title){
    const node=document.createElement('section');
    node.className='gchart-section';
    addText(node,'h3',title);
    host.appendChild(node);
    return node;
  }

  function kv(node,label,value){
    if(value===undefined||value===null||value==='')return;
    const p=document.createElement('p');p.className='gchart-kv';
    const strong=document.createElement('strong');strong.textContent=label+': ';
    p.appendChild(strong);p.appendChild(document.createTextNode(typeof value==='object'?JSON.stringify(value):String(value)));
    node.appendChild(p);
  }

  function list(node,items,formatter=(item)=>String(item)){
    const values=Array.isArray(items)?items:[];
    if(!values.length){addText(node,'p','No additional record entries are available yet.','gchart-muted');return}
    const ul=document.createElement('ul');ul.className='gchart-list';
    values.slice(0,12).forEach((item)=>{const li=document.createElement('li');li.textContent=formatter(item);ul.appendChild(li)});
    node.appendChild(ul);
  }

  function host(){
    installStyle();
    let node=byId('galvichart-day4');
    if(node)return node;
    node=document.createElement('section');
    node.id='galvichart-day4';
    node.setAttribute('aria-live','polite');
    const wrap=q('.wrap')||document.body;
    wrap.appendChild(node);
    return node;
  }

  function renderLocked(payload){
    lockedChartSession=session();
    const node=host();node.innerHTML='';node.classList.add('active');
    addText(node,'div','GALVICHART™ | BUSINESS HEALTH RECORD','gchart-eyebrow');
    addText(node,'h2','Your GalviChart is not activated yet');
    addText(node,'div','GalviChart Explorer activates only after GalviShot entitlement and an accepted GalviShot result are verified by the server.','gchart-locked');
    const next=payload?.data?.next_action;
    if(next)addText(node,'p','Next step: '+next,'gchart-muted');
    node.scrollIntoView({behavior:'smooth',block:'start'});
  }

  function renderReturnGuidance(expiresAt=''){
    const node=host();if(!node.classList.contains('active'))return;
    let card=node.querySelector('[data-day4-secure-return]');
    if(!card){card=document.createElement('div');card.dataset.day4SecureReturn='1';card.className='gchart-return';(node.querySelector('.gchart-status')||node.querySelector('h2'))?.insertAdjacentElement('afterend',card)}
    const expiry=expiresAt?new Date(expiresAt):null;
    const until=expiry&&!Number.isNaN(expiry.getTime())?` through ${expiry.toLocaleDateString()}`:'';
    card.textContent=`Secure return is ready${until}. Bookmark or copy this page address to reopen this same Business Health Record on another supported browser or device. No new GalviTriage is required. Treat this return link as private access to your record.`;
  }

  function renderChart(payload){
    lockedChartSession='';
    const data=payload?.data||{},sections=data.sections||{},node=host();
    node.innerHTML='';node.classList.add('active');
    addText(node,'div','GALVICHART™ | BUSINESS HEALTH RECORD','gchart-eyebrow');
    addText(node,'h2','Your Business Health Record');
    addText(node,'p','A secure, progressively complete view of the same GalviVault record that supports your GalviCare journey.','gchart-status');
    addText(node,'p',`Chart state: ${text(data.chart_state)||'Explorer'} • Projection ${text(data.projection_version).slice(0,12)}`,'gchart-muted');

    const grid=document.createElement('div');grid.className='gchart-grid';node.appendChild(grid);

    const overview=section(grid,'Overview'),ov=sections.overview||{};
    kv(overview,'Current GalviScore',ov.current_score);
    kv(overview,'Health status',ov.health_status);
    kv(overview,'Clinical Confidence',ov.clinical_confidence);
    kv(overview,'Last checkup',ov.last_checkup);
    kv(overview,'Next action',ov.next_action);
    if(ov.top_finding)kv(overview,'Top finding',ov.top_finding?.statement||ov.top_finding?.title||ov.top_finding);

    const health=section(grid,'Health'),hl=sections.health||{};
    kv(health,'Dimensions',hl.dimensions);
    kv(health,'Clinical Confidence',hl.clinical_confidence);
    list(health,hl.findings,(item)=>text(item?.statement||item?.title||item?.finding_code||item));

    const timeline=section(grid,'Timeline');
    list(timeline,sections.timeline,(item)=>`${text(item?.event_name||item?.event_type)}${item?.version?` v${item.version}`:''} — ${text(item?.occurred_at)}`);

    const care=section(grid,'Care Plan'),cp=sections.care_plan||{};
    kv(care,'Status',cp.status);
    if(cp.recommendation)kv(care,'Recommended path',cp.recommendation?.objective||cp.recommendation);

    const evidence=section(grid,'Evidence'),ev=sections.evidence||{};
    kv(evidence,'Supporting evidence',ev.supporting_count);
    kv(evidence,'Contradictory evidence',ev.contradictory_count);
    list(evidence,ev.lineage,(item)=>`${text(item?.product)} • ${text(item?.relationship)} • ${text(item?.evidence_id)}`);

    const documents=section(grid,'Documents'),docs=sections.documents||{};
    kv(documents,'Status',docs.status);
    list(documents,docs.items,(item)=>text(item?.title||item?.name||item));

    const clinic=section(grid,'GalviClinic'),gc=sections.galviclinic||{};
    kv(clinic,'Status',gc.status);
    if(gc.booking_url&&window.GalviCareDay5Routing?.clinicHandoffEnabled){
      const button=document.createElement('button');
      button.type='button';
      button.className='cta-link';
      button.id='galvichart-book-galviclinic';
      button.textContent='Book GalviClinic™';
      const status=document.createElement('p');
      status.id='galvichart-clinic-booking-status';
      status.setAttribute('role','status');
      clinic.append(button,status);
    }else if(gc.booking_url){
      const a=document.createElement('a');a.href=gc.booking_url;a.target='_blank';a.rel='noopener';a.className='cta-link';a.textContent='Book GalviClinic™';clinic.appendChild(a);
    }

    const history=section(grid,'History'),hs=sections.history||{};
    kv(history,'Active projection',hs.active_projection_version?text(hs.active_projection_version).slice(0,16):null);
    list(history,[...(hs.result_versions||[]),...(hs.intelligence_versions||[]),...(hs.command_events||[])],(item)=>{
      if(item.product)return `${item.product} v${item.version||1} — ${text(item.created_at)}`;
      if(item.type)return `${item.type} v${item.version||1} — ${text(item.created_at)}`;
      return `${text(item.event)} — ${text(item.occurred_at)}`;
    });

    localStorage.setItem(OPEN_STORE,'1');
    window.dispatchEvent(new CustomEvent('galvicare:day4-chart-rendered',{detail:payload}));
    if(data.activated===true)void renderGalviLab(node);
    node.scrollIntoView({behavior:'smooth',block:'start'});
  }

  // GalviLab uses the same authenticated Chart session and never sends a BMR ID.
  async function labAPI(path='',{method='GET',body,key,binary=false}={}){
    const h={Accept:'application/json',[SESSION_HEADER]:session(),'X-Correlation-Id':'gl-'+crypto.randomUUID()};
    if(key)h['Idempotency-Key']=key;if(body&&!(body instanceof FormData)){h['Content-Type']='application/json';body=JSON.stringify(body);}
    const r=await fetch(BASE+'/api/v1/galvilab/customer'+path,{method,headers:h,body,cache:'no-store'});
    if(binary&&r.ok)return r.blob();const p=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(p.error?.message||'GalviLab is unavailable.'),{status:r.status});return p.data;
  }
  // Local-only attachment staging. Choosing or removing a file never creates a submission.
  function createGalviLabAttachmentQueue(form){
    const picker=form.elements.files;
    if(!picker)return null;
    const add=form.querySelector('[data-lab-add-files]'),list=form.querySelector('[data-lab-file-list]'),count=form.querySelector('[data-lab-file-count]'),feedback=form.querySelector('[data-lab-file-feedback]');
    let files=[],locked=false,autoTitle='';
    const identity=f=>JSON.stringify([f.name,f.size,f.lastModified]);
    const valid=f=>f.size>0&&f.size<=10485760&&/\.(pdf|docx|xlsx|csv|jpe?g|png)$/i.test(f.name);
    function updateTitle(){
      const title=form.elements.title;
      if(!title.value.trim()||title.value===autoTitle){autoTitle=files[0]?.name.slice(0,160)||'';title.value=autoTitle;}
    }
    function render(){
      count.textContent=`${files.length} of 5 files attached`;
      list.replaceChildren();list.hidden=!files.length;
      add.disabled=locked||files.length>=5;picker.disabled=add.disabled;
      for(const [index,file] of files.entries()){
        const item=document.createElement('li'),name=document.createElement('span'),remove=document.createElement('button');
        name.textContent=`${file.name} (${file.size<1024?`${file.size} B`:`${(file.size/1024).toFixed(1)} KB`}) `;name.style.overflowWrap='anywhere';
        remove.type='button';remove.textContent='Remove';remove.setAttribute('aria-label',`Remove ${file.name}`);remove.disabled=locked;
        remove.onclick=()=>{if(locked)return;files.splice(index,1);feedback.textContent='';updateTitle();render();};
        item.append(name,remove);list.append(item);
      }
    }
    add.onclick=()=>{if(!locked&&files.length<5)picker.click();};
    picker.onchange=()=>{
      const chosen=Array.from(picker.files||[]);picker.value='';
      if(locked)return;
      const issues=[];
      for(const file of chosen){
        if(!valid(file)){issues.push(`${file.name}: unsupported, empty or larger than 10 MB`);continue;}
        if(files.some(existing=>identity(existing)===identity(file))){issues.push(`${file.name}: already attached`);continue;}
        if(files.length>=5){issues.push(`${file.name}: five-file limit reached`);continue;}
        files.push(file);
      }
      feedback.textContent=issues.length?`Not added: ${issues.join('; ')}.`:'';
      updateTitle();render();
    };
    render();
    return {getFiles:()=>files.slice(),setLocked(value){locked=Boolean(value);render();}};
  }
  let labEpoch=0;
  async function renderGalviLab(node){
    const epoch=++labEpoch;let data;try{data=await labAPI();}catch{return;}if(epoch!==labEpoch||!node.isConnected||!node.querySelector('.gchart-grid'))return;
    const prev=node.querySelector('#galvichart-galvilab');if(prev)prev.remove();const card=document.createElement('section');card.id='galvichart-galvilab';card.className='gchart-section';node.append(card);
    const heading=document.createElement('h3');heading.textContent='GalviLab™';card.append(heading);addText(card,'p','Securely share supporting business evidence with your Business Physician.');
    const open=document.createElement('button');open.type='button';open.textContent='Submit to GalviLab™';card.append(open);
    const requests=document.createElement('div');card.append(requests);if(data.requests.length)addText(requests,'h4','Requested evidence');
    for(const r of data.requests){const row=document.createElement('div');addText(row,'p',`${r.title} · ${r.status}`);addText(row,'p',r.question);const b=document.createElement('button');b.type='button';b.textContent='Respond';b.onclick=()=>showForm({request_id:r.request_id,title:r.title,reporting_period:r.reporting_period});row.append(b);requests.append(row);}
    const results=document.createElement('div');card.append(results);addText(results,'h4','Submission history');if(!data.submissions.length)addText(results,'p','No evidence submitted yet.');
    const states={awaiting_review:'Awaiting review',processing:'Received — security check pending',reviewed:'Reviewed',additional_information_needed:'Additional information needed',action_required:'Action required'};
    for(const s of data.submissions){const row=document.createElement('div');addText(row,'p',`${s.title} · ${new Date(s.created_at).toLocaleDateString()} · ${states[s.status]||s.status}`);for(const f of s.files){const item=document.createElement('p');item.textContent=`${f.original_name} · ${!f.stored?'Upload incomplete — retry':f.scan_state==='available'?'Available':f.scan_state==='quarantined'?'Received — security check pending':'Action required'}`;if(f.scan_state==='available'){const a=document.createElement('button');a.type='button';a.textContent='Download original';a.onclick=async()=>{try{const blob=await labAPI('/files/'+encodeURIComponent(f.file_id),{binary:true});const link=document.createElement('a');const url=URL.createObjectURL(blob);link.href=url;link.download=f.original_name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){item.append(document.createTextNode(' '+e.message));}};item.append(' ',a);}row.append(item);}for(const review of s.reviews)addText(row,'p',review.patient_summary);if(s.reassessment_required)addText(row,'p','A verified observation has been added to your record for Business Physician reassessment. Your current assessment remains in effect until reviewed.');results.append(row);}
    function showForm(prefill={}){const current=card.querySelector('form');if(current?.dataset.labSubmitting==='true')return;current?.remove();const form=document.createElement('form');form.innerHTML=`<label>Evidence title<input name="title" maxlength="160" required></label><label>Category<select name="category"></select></label><label>What would you like us to understand?<textarea name="summary" maxlength="2000"></textarea></label><label>Source or report reference<input name="source_ref" maxlength="300"></label><label>Reporting period<input name="reporting_period" maxlength="120"></label>${data.uploads_available?'<div data-lab-attachments><p>Supporting files (up to 5 files, 10 MB each)</p><button type="button" data-lab-add-files>Add supporting files</button><input type="file" name="files" accept=".pdf,.docx,.xlsx,.csv,.jpg,.jpeg,.png" multiple hidden><p data-lab-file-count aria-live="polite">0 of 5 files attached</p><ul data-lab-file-list hidden></ul><p data-lab-file-feedback aria-live="polite"></p></div><p>PDF, DOCX, XLSX, CSV, JPG/JPEG and PNG. Originals are securely stored; downloading and clinical review of files require security clearance.</p>':'<p>Document upload is not yet available. You can submit written evidence now.</p>'}<label><input type="checkbox" name="consent" required> I am authorized to share this information for business care.</label><button type="submit">Submit evidence</button><p role="status" aria-live="polite"></p>`;
      for(const c of data.categories){const o=document.createElement('option');o.value=o.textContent=c;form.elements.category.append(o);}for(const field of ['title','reporting_period','summary','source_ref'])if(prefill[field])form.elements[field].value=prefill[field];form.elements.category.value=prefill.rx_id?'Treatment progress':'Other';card.insertBefore(form,requests);form.elements.title.focus();let draft=null;const attachments=createGalviLabAttachmentQueue(form);
      form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button[type=submit]'),status=form.querySelector('[role=status]'),files=attachments?.getFiles()||[];if(b.disabled)return;if(files.length>5||files.some(f=>f.size<1||f.size>10485760||!/(\.pdf|\.docx|\.xlsx|\.csv|\.jpe?g|\.png)$/i.test(f.name))){status.textContent='Choose up to five non-empty PDF, DOCX, XLSX, CSV, JPG/JPEG or PNG files, 10 MB each.';return;}
        const payload={title:form.elements.title.value,category:form.elements.category.value,summary:form.elements.summary.value,source_ref:form.elements.source_ref.value,reporting_period:form.elements.reporting_period.value,consent:form.elements.consent.checked,expects_files:files.length>0,...(prefill.request_id?{request_id:prefill.request_id}:{}),...(prefill.rx_id?{rx_id:prefill.rx_id}:{})};
        if(!payload.summary.trim()&&!files.length){status.textContent='Add an explanation or supporting file.';return;}const signature=JSON.stringify([payload,files.map(f=>[f.name,f.size,f.lastModified])]);if(draft&&draft.signature!==signature&&draft.id){status.textContent='Retry the original submission or close the form and begin a new submission.';return;}if(!draft||draft.signature!==signature)draft={signature,key:'gl-'+crypto.randomUUID(),fileKeys:files.map(()=> 'gl-'+crypto.randomUUID())};b.disabled=true;form.dataset.labSubmitting='true';attachments?.setLocked(true);status.textContent='Submitting evidence securely…';
        try{if(!draft.id)draft.id=(await labAPI('/submissions',{method:'POST',body:payload,key:draft.key})).submission_id;for(let i=0;i<files.length;i++){status.textContent=`Uploading file ${i+1} of ${files.length}…`;const fd=new FormData();fd.append('file',files[i]);const result=await labAPI('/submissions/'+draft.id+'/files',{method:'POST',body:fd,key:draft.fileKeys[i]});if(!result.stored)throw new Error('Original storage could not be confirmed. Retry this submission.');}form.remove();await renderGalviLab(node);}catch(err){status.textContent=err.message;}finally{b.disabled=false;form.dataset.labSubmitting='false';attachments?.setLocked(Boolean(draft?.id));}};
    }
    open.onclick=()=>showForm();window.GalviLab=Object.freeze({open:prefill=>{if(!card.isConnected)return false;showForm(prefill);card.scrollIntoView({behavior:'smooth',block:'start'});return true;}});window.dispatchEvent(new Event('galvilab:ready'));
  }

  function renderError(error){
    lockedChartSession='';
    const node=host();node.innerHTML='';node.classList.add('active');
    addText(node,'div','GALVICHART™ | BUSINESS HEALTH RECORD','gchart-eyebrow');
    addText(node,'h2','GalviChart could not be opened');
    addText(node,'div',`${text(error?.code||'GV_DAY4_ERROR')} ${text(error?.message||error)}`,'gchart-error');
  }

  async function issueSecureReturn(chartPayload){
    if(chartPayload?.success!==true||chartPayload?.status!=='ok'||chartPayload?.data?.activated!==true||!session())return null;
    const existingToken=returnTokenFromLocation();
    if(existingToken){renderReturnGuidance(secureReturnState?.expires_at||'');return secureReturnState||{return_url:location.href}}
    if(returnIssuePromise)return returnIssuePromise;
    returnIssuePromise=(async()=>{
      const issued=await api('/api/v1/day4/secure-return/issue',{body:{}});
      const data=issued?.data||{},chart=chartPayload.data||{};
      if(!RETURN_TOKEN_RE.test(text(data.return_token).toLowerCase()))throw new Error('Secure return token was not issued.');
      if(data.principal_id!==chart.principal_id||data.context_id!==chart.context_id||data.bmr_id!==chart.bmr_id)throw new Error('Secure return record continuity verification failed.');
      const returnUrl=installReturnUrl(data.return_token);
      secureReturnState={...data,return_url:returnUrl,same_record_verified:true};
      renderReturnGuidance(data.expires_at);
      console.info(SECURE_RETURN_SIGNATURE,'ready');
      return secureReturnState;
    })();
    try{return await returnIssuePromise}finally{returnIssuePromise=null}
  }

  async function exchangeSecureReturn(token){
    const candidate=text(token).toLowerCase();
    if(!RETURN_TOKEN_RE.test(candidate))return false;
    if(returnExchangePromise)return returnExchangePromise;
    returnExchangePromise=(async()=>{
      document.documentElement.classList.add('day4-secure-return-pending');
      try{
        const exchanged=await api('/api/v1/day4/secure-return/exchange',{body:{return_token:candidate},omitSession:true});
        const data=exchanged?.data||{};
        if(data.same_record_verified!==true||!data.legacy_session_id||!data.principal_id||!data.context_id||!data.bmr_id)throw new Error('Secure return did not verify the existing Business Health Record.');
        const sid=persistRecoveredSession(data.legacy_session_id);
        localStorage.setItem('galvitriage_session_submitted','true');
        const current=bridge();
        localStorage.setItem(STORE,JSON.stringify({...current,legacy_session_id:sid,session_id:sid,principal_id:data.principal_id,context_id:data.context_id,bmr_id:data.bmr_id}));
        localStorage.setItem(OPEN_STORE,'1');
        secureReturnState={...data,return_url:location.href,same_record_verified:true};
        hideInitialJourneyForReturn();
        const chart=await api('/api/v1/day4/chart',{body:{}});
        if(chart?.success!==true||chart?.status!=='ok'||chart?.data?.principal_id!==data.principal_id||chart?.data?.context_id!==data.context_id||chart?.data?.bmr_id!==data.bmr_id)throw new Error('Recovered GalviChart did not match the secure return record.');
        renderChart(chart);
        renderReturnGuidance(data.expires_at);
        document.documentElement.classList.remove('day4-secure-return-pending');
        console.info(SECURE_RETURN_SIGNATURE,'restored same record');
        return true;
      }catch(error){
        document.documentElement.classList.remove('day4-secure-return-pending');
        renderError(error);
        return false;
      }
    })();
    try{return await returnExchangePromise}finally{returnExchangePromise=null}
  }

  function chartReadDecision(payload,ref,sid,readNo,render){
    if(!sid||session()!==sid||readNo<lastRenderedRead)return 'ignore';
    if(payload?.success===true&&payload?.status==='ok'&&payload?.data?.activated===true){
      const d=payload.data;
      if(d.context_id!==ref.context_id||d.bmr_id!==ref.bmr_id||d.principal_id!==ref.principal_id)return 'invalid';
      if(render)return 'render';
      if(lockedChartSession===sid&&byId('galvichart-day4')?.querySelector('.gchart-locked'))return 'reconcile';
      return 'ignore';
    }
    if(payload?.status==='locked'&&payload?.data?.activated===false)return render?'locked':'ignore';
    return render?'invalid':'ignore';
  }

  function queueLockedReconciliation(){
    const sid=session(),generation=text(byId('galvishot-findings')?.dataset?.day3GovernedGeneration);
    if(!sid||lockedChartSession!==sid||!generation)return;
    const key=sid+'|'+generation;if(lastLockedRecheck===key)return;lastLockedRecheck=key;
    // One recheck per accepted generation; the browser marker triggers a read, never an unlock.
    queueMicrotask(()=>{if(session()===sid&&lockedChartSession===sid)void readCurrentChart({render:false}).catch(()=>{});});
  }

  async function readCurrentChart({render=true}={}){
    const sid=session(),readNo=++chartReadSequence,ref=await context();
    if(session()!==sid)throw new Error('GalviCare session changed while opening GalviChart.');
    // Deliberately omit context_id for normal customer reads. The authenticated session is
    // the authority; the Worker resolves the canonical context and validates any explicit
    // IDs only for tamper/negative tests.
    const payload=await api('/api/v1/day4/chart',{body:{}});
    const decision=chartReadDecision(payload,ref,sid,readNo,render);
    if(decision==='invalid')throw new Error('GalviChart response did not match the authorized record.');
    if(decision==='locked'){lastRenderedRead=readNo;renderLocked(payload);queueLockedReconciliation();}
    if(decision==='render'||decision==='reconcile'){
      lastRenderedRead=readNo;renderChart(payload);
      if(decision==='reconcile')void issueSecureReturn(payload).catch(()=>{});
    }
    return payload;
  }

  async function openChart(){
    const buttonTargets=document.querySelectorAll('[data-day4-chart-button]');
    buttonTargets.forEach((button)=>{button.disabled=true;button.textContent='Opening GalviChart…'});
    try{const payload=await readCurrentChart({render:true});await issueSecureReturn(payload)}
    catch(error){renderError(error)}
    finally{buttonTargets.forEach((button)=>{button.disabled=false;button.textContent='View GalviChart™'})}
  }

  async function submitCommand(command,payload={},idempotencyKey=''){
    const normalized=text(command).toLowerCase();
    if(!normalized)throw Object.assign(new Error('A GalviChart command is required.'),{code:'GV_DAY4_COMMAND_REQUIRED'});
    await context();
    const key=text(idempotencyKey)||`day4-${normalized}-${crypto.randomUUID()}`;
    // Do not send context_id/bmr_id for the normal customer path. The Worker resolves the
    // record from the authenticated session, preventing stale browser IDs and arbitrary
    // record selection from becoming customer-facing machinery.
    const result=await api('/api/v1/day4/chart/command',{body:{command:normalized,payload:payload&&typeof payload==='object'&&!Array.isArray(payload)?payload:{}},key});
    const chart=await readCurrentChart({render:true});
    await issueSecureReturn(chart);
    return Object.freeze({result,chart,idempotency_key:key});
  }

  async function checkIn(summary='Business Health check-in',idempotencyKey=''){
    const safeSummary=text(summary).slice(0,1000)||'Business Health check-in';
    return submitCommand('submit_check_in',{check_in_type:'customer_check_in',summary:safeSummary},idempotencyKey);
  }

  function addButton(container){
    if(!container||container.querySelector('[data-day4-chart-button]'))return;
    const button=document.createElement('button');
    button.type='button';button.className='secondary-button';button.dataset.day4ChartButton='true';button.textContent='View GalviChart™';
    button.addEventListener('click',openChart);
    container.appendChild(button);
  }

  function install(){
    installStyle();
    const returnToken=returnTokenFromLocation();
    if(returnToken)document.documentElement.classList.add('day4-secure-return-pending');

    const shot=byId('galvishot-result');
    const path=byId('galvipath-result')||byId('galvipath-result-panel');
    addButton(shot?.querySelector('.button-row')||shot);
    addButton(path?.querySelector('.button-row')||path);
    const observer=new MutationObserver(()=>{
      const s=byId('galvishot-result'),p=byId('galvipath-result')||byId('galvipath-result-panel');
      addButton(s?.querySelector('.button-row')||s);addButton(p?.querySelector('.button-row')||p);
      queueLockedReconciliation();
    });
    observer.observe(document.body,{subtree:true,childList:true});

    window.GalviChartDay4=Object.freeze({
      open:openChart,
      read:()=>readCurrentChart({render:false}),
      command:submitCommand,
      async requestClinic(){
        await context();
        const key='day4-clinic-'+crypto.randomUUID();
        const response=await api('/api/v1/day4/chart/command',{body:{command:'schedule_galviclinic'},key});
        return response.data;
      },
      checkIn,
      secureReturn:()=>secureReturnState?Object.freeze({...secureReturnState}):null,
      returnUrl:()=>returnTokenFromLocation()?location.href:'',
      signature:SIGNATURE,
      returnSignature:RETURN_SIGNATURE,
      secureReturnSignature:SECURE_RETURN_SIGNATURE
    });

    if(returnToken)exchangeSecureReturn(returnToken).catch(()=>{});
    else if(localStorage.getItem(OPEN_STORE)==='1'&&session())openChart().catch(()=>{});
    console.info(RETURN_SIGNATURE,'active');
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
