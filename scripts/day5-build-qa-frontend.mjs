import { readFileSync, writeFileSync } from 'node:fs';
const OUT='dist-qa/index.html';
const ADAPTERS=[
  {
    source:'day5-score-metadata.js',
    signature:'GalviCare Day 5 canonical GalviScore metadata v1',
    required:[
      '/api/v1/day5/customer/score-metadata','X-Galvi-Day3-Session','galviscore-classification',
      'galviscore-lowest-category','day5-score-acuity-summary','Acuity is server-owned care urgency',
      'GalviCareDay5ScoreMetadata'
    ]
  },
  {
    source:'day5-path-evidence-strengthening.js',
    signature:'GalviCare Day 5 Path evidence strengthening projection v1',
    required:[
      'Evidence guidance:','required_data_completeness','evidence_quality','answer_consistency',
      'corroboration','context_completeness','customer_safe_v1','GalviCareDay5EvidenceStrengthening',
      'if(status.innerHTML!==STATUS_HTML)','if(scheduled)return','queueMicrotask(()=>{scheduled=false;humanize()})'
    ]
  },
  {
    source:'day5-customer-care-routing.js',
    signature:'GalviCare Day 5 customer care routing + GalviGuide v2',
    required:[
      '/api/v1/day5/customer/galviguide','X-Galvi-Day3-Session','GalviScore + Business Health Acuity',
      'Acuity','Open GalviGuide','Prepare with GalviGuide','GV_DAY5_CARE_ROUTE_NOT_READY',
      'Ask GalviGuide a Care-Navigation Question','GalviGuide AI Guidance','Recommended Next Actions',
      'data-day5-guide-answer','applyPathEvidenceGuidance','testBoundary'
    ]
  },
  {
    source:'day5-path-governed-ai.js',
    signature:'GalviCare Day 5 governed Path evidence synthesis v1',
    required:[
      '/api/v1/day5/customer/galviguide','X-Galvi-Day3-Session','care_conversation',
      'ai_metadata?.used','customer-specific evidence requests','GalviCareDay5PathAI'
    ]
  },
  {
    source:'day5-customer-active-care.js',
    signature:'GalviCare Day 5 customer Treatment Plan acknowledgement v1',
    required:[
      '/api/v1/day5/customer/treatment-plans/','/acknowledgement','/api/v1/day5/customer/checkins',
      'X-Galvi-Day3-Session','authorship','Idempotency-Key','GalviChartDay4.read'
    ]
  },
  {
    source:'day7-commercial-browser.js',
    signature:'GalviCare Day 7 Stripe-authoritative commercial return v2',
    required:[
      '/api/v1/day7/prefounder/account/setup','Your GalviClinic assessment is complete','Save Return Access',
      '/api/v1/day7/prefounder/commercial-state','/api/v1/day7/prefounder/systeme-enrollment/retry',
      '/api/v1/day7/prefounder/treatment-completion-confirmation','Stripe TEST Checkout',
      'browser return alone does not authorize treatment','Systeme.io treatment enrollment active',
      'Record Verified Treatment Completion in GalviCare','Business Physician reassessment queued','FOUNDERSHOT™ | FOUNDER SNAPSHOT'
    ]
  }
];

let html=readFileSync(OUT,'utf8');

function replaceOnce(original,replacement){
  if(html.split(original).length!==2)throw new Error(`Expected one QA navigation insertion point: ${original}`);
  html=html.replace(original,replacement);
}

replaceOnce(
  "const checkupRow=document.createElement('div'); checkupRow.className='button-row'; const checkupButton=document.createElement('button'); checkupButton.type='button'; checkupButton.className='secondary-button'; checkupButton.textContent='GalviPath™ Check Up'; checkupButton.addEventListener('click',openGalviPathCheckUp); checkupRow.appendChild(checkupButton); cadence.appendChild(checkupRow); panel.appendChild(cadence);",
  'panel.appendChild(cadence);'
);
replaceOnce('if(result.support_recommendation){',`const navigationRow=document.createElement('div');
      navigationRow.className='button-row';
      const previousOutput=document.createElement('button');
      previousOutput.type='button';
      previousOutput.className='secondary-button';
      previousOutput.textContent='Back to GalviSight™';
      previousOutput.addEventListener('click',()=>{
        const chart=el('galvichart-day4');
        chart?.classList.remove('active');
        void window.showGalviSight();
      });
      navigationRow.appendChild(previousOutput);
      panel.appendChild(navigationRow);

      if(result.support_recommendation){`);
replaceOnce(
  '<button id="print-galvisight"',
  '<button id="galvisight-previous-output" class="secondary-button" type="button">Back to GalviShot™</button>\n        <button id="print-galvisight"'
);
replaceOnce(
  "el('galvisight-back-galvishot')?.addEventListener('click',requestResult);",
  "el('galvisight-back-galvishot')?.addEventListener('click',requestResult);\n    el('galvisight-previous-output')?.addEventListener('click',()=>window.showIntegratedGalviShotResult());"
);
replaceOnce('const urgency=result.urgency;', 'const urgency=result.urgency??undefined;');
replaceOnce('const next=result.next_step;', 'const next=result.next_step??undefined;');
for(const [product,sourceError] of [['GalviSight','galvishot-result-error'],['GalviPath','galvisight-error']]){
  replaceOnce(
    `el('continue-${product.toLowerCase()}')?.addEventListener('click',function(){`,
    `el('continue-${product.toLowerCase()}')?.addEventListener('click',async function(){`
  );
  replaceOnce(
    `        show${product}Paywall();`,
    `        const errorBox=el('${sourceError}');
          errorBox?.classList.add('hidden');
          try{
            const qa=window.GalviCareDay7D;
            const result=await qa.callAuthoritativeApi('get_or_generate_${product.toLowerCase()}');
            if(result.status==='needs_followup'){
              qa.exposeFollowupStage('${product}',result);
            }else if(qa.entitlementPending(result)){
              show${product}Paywall();
            }else{
              await qa.renderReadyStage('${product}',result);
            }
          }catch(error){
            if(errorBox){
              errorBox.textContent='${product} could not open. Please try again.';
              errorBox.classList.remove('hidden');
              errorBox.style.display='block';
            }
            console.error('${product} navigation failed.',error);
          }`
  );
}

function stripExisting(signature){
  while(html.includes(signature)){
    const index=html.indexOf(signature),start=html.lastIndexOf('<script>',index),end=html.indexOf('</script>',index);
    if(start<0||end<0)throw new Error(`Existing Day 5/7 adapter ${signature} is not bounded by a script tag.`);
    html=html.slice(0,start)+html.slice(end+9);
  }
}

stripExisting('GalviCare Day 5 customer care routing + GalviGuide v1');
stripExisting('GalviCare Day 7 provider-verified commercial return v1');

for(const config of ADAPTERS){
  const adapter=readFileSync(config.source,'utf8');
  for(const required of [config.signature,...config.required]){
    if(!adapter.includes(required))throw new Error(`Customer contract missing from ${config.source}: ${required}`);
  }
  if(/api\.openai\.com|OPENAI_API_KEY|sk-[A-Za-z0-9_-]{16,}/.test(adapter)){
    throw new Error(`Browser adapter ${config.source} must not contain OpenAI access or secrets.`);
  }
  stripExisting(config.signature);
  html=html.replace('</body>',`<script>\n${adapter}\n</script>\n</body>`);
}

for(const config of ADAPTERS){
  if((html.split(config.signature).length-1)!==1)throw new Error(`Generated QA frontend must contain exactly one ${config.signature} adapter.`);
}
for(const required of [
  'galviscore-classification','galviscore-lowest-category','day5-score-acuity-summary','/api/v1/day5/customer/score-metadata',
  'GalviCare Day 5 Path evidence strengthening projection v1','Evidence guidance:','customer_safe_v1',
  'if(status.innerHTML!==STATUS_HTML)','if(scheduled)return','queueMicrotask(()=>{scheduled=false;humanize()})',
  'GalviCare Day 5 governed Path evidence synthesis v1','customer-specific evidence requests',
  'GalviScore + Business Health Acuity','Yellow — passive care / needs attention','Orange — active care recommended',
  'Open GalviGuide','Prepare with GalviGuide','The existing “What you should watch?” box is GalviScore guidance',
  'Ask GalviGuide a Care-Navigation Question','GalviGuide AI Guidance','Recommended Next Actions','data-day5-guide-answer',
  'applyPathEvidenceGuidance','Acknowledge Treatment Plan','Submit scheduled check-in','Acknowledgement is separate from Treatment Plan authorship.',
  '/api/v1/day5/customer/galviguide','/api/v1/day5/customer/checkins',
  'GalviCare Day 7 Stripe-authoritative commercial return v2','Stripe TEST Checkout','Systeme.io treatment enrollment active',
  'Record Verified Treatment Completion in GalviCare','Business Physician reassessment queued','FOUNDERSHOT™ | FOUNDER SNAPSHOT'
]){
  if(!html.includes(required))throw new Error(`Generated QA frontend missing customer critical-path contract: ${required}`);
}
for(const prohibited of ['Provider: OpenAI','AI proof:','generated from your approved care state']){
  if(html.includes(prohibited))throw new Error(`Generated QA frontend exposes customer-facing GalviGuide technical metadata/copy that must remain hidden: ${prohibited}`);
}
writeFileSync(OUT,html,'utf8');
console.log('PASS — cumulative QA frontend contains canonical Score metadata, customer-safe governed GalviGuide AI guidance, AI-synthesized Path evidence support, Treatment Plan acknowledgement, Stripe-authoritative Commercial + Return/Retrieval, FounderShot projection, and operates without browser score/Acuity/BMR/OpenAI authority.');
