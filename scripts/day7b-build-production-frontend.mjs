import { readFileSync, writeFileSync } from 'node:fs';

const PRESTRIPE = process.argv.includes('--prestripe');
const PROD_ENDPOINT = 'https://galvicare-0-5-production.mrgalvipro.workers.dev';

const defaults = {
  GALVISCORE_LIVE_PAYMENT_LINK: 'https://buy.stripe.com/14A00kbjycvpgoGfBY53O00',
  GALVISHOT_LIVE_PAYMENT_LINK: 'https://buy.stripe.com/bJe7sM5Ze9jdc8qgG253O01',
  GALVISIGHT_LIVE_PAYMENT_LINK: 'https://buy.stripe.com/00w14odrG1QLdcu9dA53O02',
  GALVIPATH_LIVE_PAYMENT_LINK: 'https://buy.stripe.com/eVq3cw3R63YT6O6ahE53O03'
};

const approved = {
  GALVISCORE_LIVE_PAYMENT_LINK: process.env.GALVISCORE_LIVE_PAYMENT_LINK || defaults.GALVISCORE_LIVE_PAYMENT_LINK,
  GALVISHOT_LIVE_PAYMENT_LINK: process.env.GALVISHOT_LIVE_PAYMENT_LINK || defaults.GALVISHOT_LIVE_PAYMENT_LINK,
  GALVISIGHT_LIVE_PAYMENT_LINK: process.env.GALVISIGHT_LIVE_PAYMENT_LINK || defaults.GALVISIGHT_LIVE_PAYMENT_LINK,
  GALVIPATH_LIVE_PAYMENT_LINK: process.env.GALVIPATH_LIVE_PAYMENT_LINK || defaults.GALVIPATH_LIVE_PAYMENT_LINK
};

const placeholders = {
  GALVISCORE_LIVE_PAYMENT_LINK: '__PENDING_APPROVED_LIVE_GALVISCORE__',
  GALVISHOT_LIVE_PAYMENT_LINK: '__PENDING_APPROVED_LIVE_GALVISHOT__',
  GALVISIGHT_LIVE_PAYMENT_LINK: '__PENDING_APPROVED_LIVE_GALVISIGHT__',
  GALVIPATH_LIVE_PAYMENT_LINK: '__PENDING_APPROVED_LIVE_GALVIPATH__'
};

if (!PRESTRIPE) {
  for (const [key, value] of Object.entries(approved)) {
    if (!/^https:\/\/buy\.stripe\.com\//.test(value) || value.includes('/test_')) {
      console.error(`BLOCKED — ${key} is not an approved-looking Stripe LIVE Payment Link.`);
      process.exit(2);
    }
  }
}

const links = PRESTRIPE ? placeholders : approved;
let html = readFileSync('index.html', 'utf8').replace(/\r\n/g, '\n');

const sourceEndpoint = /^const GALVICARE_INTAKE_ENDPOINT = '(?:https:\/\/galvicare-triage-intake\.mrgalvipro\.workers\.dev|https:\/\/galvicare-0-5-production\.mrgalvipro\.workers\.dev)';$/m;
const replacements = [
  [
    sourceEndpoint,
    `const GALVICARE_INTAKE_ENDPOINT = '${PROD_ENDPOINT}';`
  ],
  [
    "const GALVISCORE_STRIPE_PAYMENT_LINK = 'https://buy.stripe.com/test_bJe7sM5Ze9jdc8qgG253O01';",
    `const GALVISCORE_STRIPE_PAYMENT_LINK = '${links.GALVISCORE_LIVE_PAYMENT_LINK}';`,
    `const GALVISCORE_STRIPE_PAYMENT_LINK = '${defaults.GALVISCORE_LIVE_PAYMENT_LINK}';`
  ],
  [
    "PAYMENT_LINK: 'https://buy.stripe.com/test_00w14odrG1QLdcu9dA53O02'",
    `PAYMENT_LINK: '${links.GALVISHOT_LIVE_PAYMENT_LINK}'`,
    `PAYMENT_LINK: '${defaults.GALVISHOT_LIVE_PAYMENT_LINK}'`
  ],
  [
    "const GALVISIGHT_STRIPE_PAYMENT_LINK = 'https://buy.stripe.com/test_eVq3cw3R63YT6O6ahE53O03';",
    `const GALVISIGHT_STRIPE_PAYMENT_LINK = '${links.GALVISIGHT_LIVE_PAYMENT_LINK}';`,
    `const GALVISIGHT_STRIPE_PAYMENT_LINK = '${defaults.GALVISIGHT_LIVE_PAYMENT_LINK}';`
  ],
  [
    "const GALVIPATH_STRIPE_PAYMENT_LINK = 'https://buy.stripe.com/test_fZu14ofzO9jd8We1L853O05';",
    `const GALVIPATH_STRIPE_PAYMENT_LINK = '${links.GALVIPATH_LIVE_PAYMENT_LINK}';`,
    `const GALVIPATH_STRIPE_PAYMENT_LINK = '${defaults.GALVIPATH_LIVE_PAYMENT_LINK}';`
  ]
];

for (const [from, to, canonical] of replacements) {
  const source = typeof from === 'string' && !html.includes(from) ? canonical : from;
  if (!source || !(typeof source === 'string' ? html.includes(source) : source.test(html))) {
    console.error(`BLOCKED — expected production patch anchor not found: ${String(from).slice(0, 90)}`);
    process.exit(3);
  }
  html = html.replace(source, to);
}

function replaceCustomerFlow(anchor, replacement) {
  if (html.split(anchor).length !== 2) {
    throw new Error(`Expected one production customer flow anchor: ${anchor}`);
  }
  html = html.replace(anchor, replacement);
}

replaceCustomerFlow(
  "if(!response.ok||!result.success)throw Object.assign(new Error(result.message||result.error||'Worker request failed'),{httpStatus:response.status,apiAction:result.action}); return result;",
  `const paidOutput = ['get_or_generate_galvisight', 'get_or_generate_galvipath'].includes(body.action);
  if (paidOutput && response.status === 402 && result.status === 'locked' && result.payment_required === true) {
    return result;
  }
  if(!response.ok||!result.success)throw Object.assign(new Error(result.message||result.error||'Worker request failed'),{httpStatus:response.status,apiAction:result.action}); return result;`
);

for (const [product, render] of [['Sight', 'showSight'], ['Path', 'showGalviPath']]) {
  replaceCustomerFlow(
    `function ${render}(){`,
    `function ${render}({ openCheckoutIfLocked = false } = {}){`
  );
  replaceCustomerFlow(
    `if(responseStatus==='locked'){\n          if(stateMessage) stateMessage.textContent='Galvi${product}`,
    `if(responseStatus==='locked'){\n          if(openCheckoutIfLocked){ showGalvi${product}Paywall(); return false; }\n          if(stateMessage) stateMessage.textContent='Galvi${product}`
  );
  const button = `el('continue-galvi${product.toLowerCase()}')?.addEventListener('click',`;
  replaceCustomerFlow(`${button}function(){`, `${button}async function(){`);
  replaceCustomerFlow(
    `        showGalvi${product}Paywall();\n      } finally {`,
    `        await ${render}({openCheckoutIfLocked:true});\n      } finally {`
  );
}

replaceCustomerFlow(
  '<button id="print-galvisight"',
  '<button id="galvisight-previous-output" class="secondary-button" type="button">Back to GalviShot™</button>\n        <button id="print-galvisight"'
);
replaceCustomerFlow(
  "el('galvisight-back-galvishot')?.addEventListener('click',requestResult);",
  "el('galvisight-back-galvishot')?.addEventListener('click',requestResult);\n    el('galvisight-previous-output')?.addEventListener('click',requestResult);"
);
replaceCustomerFlow('if(result.support_recommendation){', `const navigationRow=document.createElement('div');
      navigationRow.className='button-row';
      const previousOutput=document.createElement('button');
      previousOutput.type='button';
      previousOutput.className='secondary-button';
      previousOutput.textContent='Back to GalviSight™';
      previousOutput.addEventListener('click',()=>{ void showSight(); });
      navigationRow.appendChild(previousOutput);
      panel.appendChild(navigationRow);
      if(result.support_recommendation){`);

for (const file of ['day4-galvichart-browser.js', 'day5-customer-active-care.js']) {
  let adapter = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const base = "const BASE='https://galvivault-p0-day1-qa.mrgalvipro.workers.dev';";
  if (adapter.split(base).length !== 2) throw new Error(`Missing API anchor in ${file}`);
  adapter = adapter.replace(base, `const BASE='${PROD_ENDPOINT}';`);
  if (file === 'day4-galvichart-browser.js') {
    const bootstrap = 'await context();';
    if (adapter.split(bootstrap).length !== 4) throw new Error('Unexpected Chart bootstrap call sites');
    // Production resolves the record from the already-linked customer session.
    adapter = adapter.replaceAll(bootstrap, '');
  }
  if (html.split('</body>').length !== 2) throw new Error('Expected one customer script insertion point');
  html = html.replace('</body>', () => `<script>\n${adapter}\n</script>\n</body>`);
}

replaceCustomerFlow(
  "el('galvisight-interpretation').textContent=result.interpretation||'';",
  `el('galvisight-interpretation').textContent=result.interpretation||'';
            const sightSession = sessionId();
            void fetch(GALVICARE_INTAKE_ENDPOINT + '/api/v1/day3/sight', {
              method: 'POST',
              headers: {'Content-Type':'application/json','X-Galvi-Day3-Session':sightSession},
              body: '{}'
            }).then(async response => {
              if (!response.ok) return;
              const evidence = (await response.json())?.data?.content;
              if (typeof evidence?.summary !== 'string' || !evidence.summary.trim()) return;
              if (getStoredSessionId() !== sightSession || sight.classList.contains('hidden')) return;
              el('galvisight-interpretation').textContent = evidence.summary;
            }).catch(() => {});
  `
);

const founderBrowser = readFileSync('day1-prefounder-customer.js', 'utf8');
const readinessQuestions = founderBrowser.match(/^const READINESS=\[[\s\S]*?^\];/m)?.[0];
if (!readinessQuestions) throw new Error('Founder Readiness questions missing from customer adapter');
const founderIntake = `<script>
(() => {
  ${readinessQuestions}
  const form = document.getElementById('assessmentForm');
  const stage = form?.elements.namedItem('organization_stage');
  const businessSignals = document.getElementById('scoreQuestions');
  if (!stage || !businessSignals) return;
  const panel = document.createElement('section');
  panel.className = 'panel';
  const title = document.createElement('h2');
  title.textContent = 'Founder Readiness Signals';
  const questions = document.createElement('ol');
  for (const [,question] of READINESS) {
    const prompt = document.createElement('li');
    prompt.textContent = question;
    questions.appendChild(prompt);
  }
  panel.append(title, questions);
  businessSignals.before(panel);
  const update = () => {
    const isIdea = stage.value === 'Idea';
    panel.hidden = !isIdea;
    businessSignals.classList.toggle('hidden', isIdea);
  };
  stage.addEventListener('change', update);
  update();
})();
</script>
`;
replaceCustomerFlow('</body>', founderIntake + '</body>');

const founderCompletion = `<script>
(async () => {
  let session;
  try {
    session = JSON.parse(sessionStorage.getItem('galvicare_prefounder_customer_session_v1') || '{}');
  } catch {
    return;
  }
  if (!session.token || !session.context_id) return;
  const url = new URL('/api/v1/day7/prefounder/projection', '${PROD_ENDPOINT}');
  url.searchParams.set('context_id', session.context_id);
  try {
    const response = await fetch(url, {headers: {'X-Galvi-Day3-Session': session.token}, cache: 'no-store'});
    if (!response.ok) return;
    const projection = (await response.json())?.data;
    if (projection?.context?.context_id !== session.context_id || projection.next_step !== 'assessment_complete') return;
    const form = document.getElementById('assessmentForm');
    if (!form) return;
    const section = document.createElement('section');
    section.className = 'galvicare-card';
    section.setAttribute('role', 'status');
    const heading = document.createElement('h2');
    heading.textContent = 'Your GalviClinic assessment is complete';
    const detail = document.createElement('p');
    detail.textContent = 'Your Business Physician plan and acknowledgement are saved on your Founder record.';
    section.append(heading, detail);
    form.insertAdjacentElement('beforebegin', section);
  } catch {
    // Leave the existing screen in place if authenticated status is unavailable.
  }
})();
</script>
`;
replaceCustomerFlow('</body>', founderCompletion + '</body>');

html = html.replace('</head>', `<style id="day7b-production-hardening">\n[id$="-qa-override"], #qa-ribbon, .qa-ribbon, [data-qa-only="true"] { display:none !important; }\n</style>\n</head>`);

if (html.includes('buy.stripe.com/test_')) {
  console.error('BLOCKED — TEST Stripe Payment Link remains in generated Production artifact.');
  process.exit(4);
}
if (html.includes("const GALVICARE_INTAKE_ENDPOINT = 'https://galvicare-triage-intake.mrgalvipro.workers.dev';")) {
  console.error('BLOCKED — QA Worker endpoint remains in generated Production artifact.');
  process.exit(4);
}
if (!html.includes(PROD_ENDPOINT)) {
  console.error('BLOCKED — Production Worker endpoint missing from generated artifact.');
  process.exit(4);
}

if (!PRESTRIPE) {
  for (const [key, value] of Object.entries(approved)) {
    if (!html.includes(value)) {
      console.error(`BLOCKED — ${key} missing from generated Production artifact.`);
      process.exit(4);
    }
  }
}

const output = PRESTRIPE ? 'index.production.prestripe.html' : 'index.production.html';
writeFileSync(output, html.replace(/[ \t]+$/gm, ''), 'utf8');
console.log(PRESTRIPE
  ? `PASS — ${output} generated with Production Worker, QA controls hidden, TEST Stripe links removed, and four explicit LIVE-link placeholders.`
  : `PASS — ${output} generated with Production Worker, four approved Stripe LIVE links, and QA UI controls hidden.`);
