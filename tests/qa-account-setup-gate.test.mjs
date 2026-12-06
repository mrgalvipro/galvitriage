import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const gateSource = html.slice(html.indexOf('async function requireQaAccountSetup'), html.indexOf('function displayResults'));

test('QA intake stays locked until the server verifies this intake', async () => {
  let active = false;
  let completed = false;
  let tick;
  let prepareStatus = 500;
  const send = {};
  const message = {};
  const panel = {
    querySelector: selector => selector === '[data-send]' ? send : message,
    scrollIntoView() {},
    remove() { this.removed = true; }
  };
  const form = { after() {}, classList: { add() {}, remove() {} } };
  const document = {
    hidden: false, getElementById: () => form, createElement: () => panel,
    addEventListener() {}, removeEventListener() {}
  };
  const fetch = async url => {
    if (url.endsWith('/account-setup-status')) return Response.json({ data: { activated: active } });
    if (url.endsWith('/account-setup-prepare')) {
      return prepareStatus === 500
        ? Response.json({ error: { message: 'Setup is unavailable.' } }, { status: 500 })
        : Response.json({ data: { activated: false } });
    }
    return Response.json({ data: { message: 'Setup email accepted.' } });
  };
  const waiting = vm.runInNewContext(gateSource + '\nrequireQaAccountSetup("gt_testintake");', {
    document, fetch, setInterval(fn) { tick = fn; return 1; }, clearInterval() {}
  }).then(() => { completed = true; });
  await new Promise(setImmediate);
  assert.match(panel.innerHTML, /Email me a setup link/);
  assert.doesNotMatch(panel.innerHTML, /Continue to GalviVitals/);
  await send.onclick();
  assert.equal(message.textContent, 'Setup is unavailable.');
  assert.equal(completed, false);
  prepareStatus = 200;
  await send.onclick();
  assert.equal(message.textContent, 'Setup email accepted.');
  await tick();
  assert.equal(completed, false);
  active = true;
  await tick();
  await waiting;
  assert.equal(panel.removed, true);
});


test('activation handoff restores only the verified intake and renders GalviVitals', async () => {
  const source = html.slice(html.indexOf('async function resumeQaActivatedIntake'), html.indexOf('function displayResults'));
  let active = false;
  const rendered = [];
  const sessionId = 'gt_testintake';
  const run = () => vm.runInNewContext(source + '\nresumeQaActivatedIntake(new URLSearchParams("onboarding=1"));', {
    URLSearchParams, GALVI_SUBMITTED_STORAGE_KEY: 'submitted',
    sessionStorage: { getItem: () => sessionId }, localStorage: { setItem() {} },
    isValidGalviCareSessionId: id => id === sessionId,
    fetch: async () => Response.json({ data: { activated: active } }),
    callGalviCareApi: async body => {
      assert.equal(body.action,'get_or_create_vitals');
      assert.equal(body.session_id,sessionId);
      return { session_id: sessionId, result: {product:'GalviVitals',score:54} };
    },
    persistSessionId() {}, cacheGalviScoreResult() {}, normalizeScoreResult: x => x,
    displayResults: result => rendered.push(result), markVitalsViewed() {}
  });
  assert.equal(await run(), false);
  assert.equal(rendered.length, 0);
  active = true;
  assert.equal(await run(), true);
  assert.equal(rendered[0].product,'GalviVitals');
});
