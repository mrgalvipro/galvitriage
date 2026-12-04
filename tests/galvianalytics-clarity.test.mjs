import test from 'node:test';
import assert from 'node:assert/strict';
import {clarityAggregate,externalExecutiveMetrics} from '../worker/domain/galvianalytics-external.js';
test('Clarity returns only aggregate numeric fields',()=>{assert.deepEqual(clarityAggregate([{metricName:'Traffic',information:[{totalSessionCount:'12',URL:'private',token:'private'}]},{metricName:'Rage Click Count',information:[{sessionsCount:'2',totalCount:'3'}]}]),{traffic:{totalSessionCount:12},rage_clicks:{sessionsCount:2,totalCount:3}})});
test('Clarity refuses ambiguous dimensional aggregation',()=>assert.throws(()=>clarityAggregate([{metricName:'Traffic',information:[{totalSessionCount:'2'},{totalSessionCount:'4'}]}])));
test('Unconfigured providers do not call external services',async()=>{const r=await externalExecutiveMetrics({ENVIRONMENT:'qa'});assert.equal(r.clarity.state,'not_configured');assert.equal(r.clarity.metrics,null)});
