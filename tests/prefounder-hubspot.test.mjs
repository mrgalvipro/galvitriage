import assert from 'node:assert/strict';
import test from 'node:test';
import { syncPreFounderContact } from '../worker/domain/prefounder-hubspot.js';

const data = {
  principal: { email: ' Synthetic@Example.test ', first_name: 'Synthetic', last_name: 'Founder' },
  context: { context_id: 'ctx_synthetic' },
  customer_session: { token: 'never-send' }
};
const qa = { environment: 'qa', correlation: 'test-correlation' };
const settings = { HUBSPOT_QA_ENABLED: 'true', HUBSPOT_QA_PRIVATE_APP_TOKEN: 'qa-token' };

function database(rows) {
  return { prepare: (sql) => {
    assert.match(sql, /INSERT INTO gv1_adapter_deliveries/);
    return { bind: (...values) => ({ run: async () => rows.push(values) }) };
  } };
}

test('QA never falls back to production credentials', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected CRM call'));
  const rows = [];
  const env = { DB: database(rows), HUBSPOT_ENABLED: 'true', HUBSPOT_PRIVATE_APP_TOKEN: 'production-token' };
  await syncPreFounderContact(env, qa, data);
  assert.equal(rows.length, 0);
  await syncPreFounderContact({ ...env, HUBSPOT_QA_ENABLED: 'true' }, qa, data);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(rows[0][1], 'failed');
  assert.equal(rows[0][9], 'missing_credential');
});

test('reconciles an email conflict to one contact and records the verified ID', async (t) => {
  const calls = [];
  const rows = [];
  const responses = [new Response(null, { status: 404 }), new Response(null, { status: 409 }), Response.json({ id: '12345' })];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, options]);
    return responses.shift();
  });
  await syncPreFounderContact({ ...settings, DB: database(rows) }, qa, data);
  assert.deepEqual(calls.map(([, options]) => options.method ?? 'GET'), ['GET', 'POST', 'PATCH']);
  assert.match(calls[0][0], /synthetic%40example\.test\?idProperty=email$/);
  assert.deepEqual(JSON.parse(calls[2][1].body), {
    properties: { email: 'synthetic@example.test', firstname: 'Synthetic', lastname: 'Founder' }
  });
  assert.equal(calls[2][1].headers.Authorization, 'Bearer qa-token');
  assert.equal(rows[0][1], 'delivered');
  assert.equal(rows[0][2], 'ctx_synthetic');
  assert.equal(rows[0][3], '12345');
  assert.doesNotMatch(JSON.stringify(rows), /Synthetic@|never-send|qa-token/i);
});

test('records a safe failure without creating a contact on authorization failure', async (t) => {
  const rows = [];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'private data' }, { status: 403 }));
  await syncPreFounderContact({ ...settings, DB: database(rows) }, qa, data);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(rows[0][1], 'failed');
  assert.equal(rows[0][3], null);
  assert.equal(rows[0][9], 'hubspot_http_403');
  assert.doesNotMatch(JSON.stringify(rows), /private data/);
});
