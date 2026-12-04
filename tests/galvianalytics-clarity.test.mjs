import test from 'node:test';
import assert from 'node:assert/strict';
import {clarityAggregate,externalExecutiveMetrics} from '../worker/domain/galvianalytics-external.js';
test('Clarity returns only aggregate numeric fields',()=>{assert.deepEqual(clarityAggregate([{metricName:'Traffic',information:[{totalSessionCount:'12',URL:'private',token:'private'}]},{metricName:'Rage Click Count',information:[{sessionsCount:'2',totalCount:'3'}]}]),{traffic:{totalSessionCount:12},rage_clicks:{sessionsCount:2,totalCount:3}})});
test('Clarity refuses ambiguous dimensional aggregation',()=>assert.throws(()=>clarityAggregate([{metricName:'Traffic',information:[{totalSessionCount:'2'},{totalSessionCount:'4'}]}])));
test('Unconfigured providers do not call external services',async()=>{const r=await externalExecutiveMetrics({ENVIRONMENT:'qa'});assert.equal(r.clarity.state,'not_configured');assert.equal(r.clarity.metrics,null)});

test('one refresh authorizes both providers and is reused', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, options]);
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({access_token:'fresh',expires_in:3600});
    assert.equal(options.headers.Authorization, 'Bearer fresh');
    if (url.includes('runReport')) return Response.json({rows:[{metricValues:[{value:'9'}]}]});
    return Response.json({rows:[{clicks:5}]});
  });
  const env = {ENVIRONMENT:'qa',GALVIANALYTICS_GOOGLE_CLIENT_ID:'id',GALVIANALYTICS_GOOGLE_CLIENT_SECRET:'secret',GALVIANALYTICS_GOOGLE_REFRESH_TOKEN:'refresh',GALVIANALYTICS_GA4_PROPERTY_ID:'123',GALVIANALYTICS_SEARCH_CONSOLE_SITE:'sc-domain:example.com'};
  const [a,b] = await Promise.all([externalExecutiveMetrics(env),externalExecutiveMetrics(env)]);
  const oauth = calls.filter(([url]) => url === 'https://oauth2.googleapis.com/token');
  assert.equal(oauth.length, 1);
  assert.equal(oauth[0][1].body.get('grant_type'),'refresh_token');
  assert.equal(a.ga4.metrics.sessions,9);
  assert.equal(b.search_console.metrics.clicks,5);
  assert.equal(a.identity_linkage.state,'not_integrated');
});

test('refresh errors stay isolated and allow retry', async (t) => {
  let oauthCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      oauthCalls++;
      return oauthCalls === 1 ? new Response(null,{status:400}) : Response.json({access_token:'fresh',expires_in:3600});
    }
    if (url.includes('hubapi')) return Response.json({total:8});
    return Response.json({rows:[{clicks:5}]});
  });
  const env = {ENVIRONMENT:'qa',GALVIANALYTICS_GOOGLE_CLIENT_ID:'id',GALVIANALYTICS_GOOGLE_CLIENT_SECRET:'secret',GALVIANALYTICS_GOOGLE_REFRESH_TOKEN:'refresh',GALVIANALYTICS_SEARCH_CONSOLE_SITE:'sc-domain:example.com',HUBSPOT_PRIVATE_APP_TOKEN:'hub'};
  const first = await externalExecutiveMetrics(env);
  assert.equal(first.search_console.state,'unavailable');
  assert.equal(first.hubspot.metrics.new_contacts_7d,8);
  assert.equal(first.ga4.state,'not_configured');
  assert.equal((await externalExecutiveMetrics(env)).search_console.state,'available');
  assert.equal(oauthCalls,2);
});

