import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../clinician-portal/day7-galviboard.js', import.meta.url), 'utf8');

test('growth cards show only approved aggregates and label cached or absent evidence', () => {
  const nodes = Object.fromEntries(['#edAcquisitionMetrics', '#edFrictionMetrics'].map(id => [id, {}]));
  const document = { readyState: 'loading', addEventListener() {}, querySelector: id => nodes[id] };
  const code = source.replace(/\}\)\(\);\s*$/, 'globalThis.renderGrowth = renderGrowthModules;\n})();');
  const context = vm.createContext({ document });
  vm.runInContext(code, context);
  context.renderGrowth({
    ga4: { state: 'available', metrics: { sessions: 0, total_users: 5, ignored: 'private' } },
    search_console: { state: 'not_configured', metrics: { clicks: 99 } },
    hubspot: { state: 'available', metrics: { new_contacts_7d: 8 } },
    clarity: { state: 'stale', as_of: '2026-09-19T10:00:00Z', metrics: { rage_clicks: { sessionsCount: 3, totalCount: 9, website: 'private' } } }
  });
  const acquisition = nodes['#edAcquisitionMetrics'];
  const friction = nodes['#edFrictionMetrics'];
  assert.match(acquisition.innerHTML, /GA4 sessions<\/strong><span>0/);
  assert.match(acquisition.innerHTML, /Organic search clicks<\/strong><span>Unavailable/);
  assert.match(acquisition.innerHTML, /last 7 days<\/strong><span>8/);
  assert.match(acquisition.innerHTML, /Linked cohort evidence pending/);
  assert.match(friction.innerHTML, /stale.*2026-09-19/);
  assert.match(friction.innerHTML, /Sessions with rage clicks<\/strong><span>3/);
  assert.doesNotMatch(acquisition.innerHTML + friction.innerHTML, /private|99/);
  context.renderGrowth();
  assert.match(acquisition.innerHTML, /GA4 sessions<\/strong><span>Unavailable/);
  assert.match(friction.innerHTML, /Sessions with rage clicks<\/strong><span>Unavailable/);
});
