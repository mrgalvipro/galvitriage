
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const panel=html.slice(html.indexOf("  const operating=document.createElement('div');"),html.indexOf('  inputForm.before(panel);'));
const adapter=readFileSync(new URL('../day1-prefounder-customer.js',import.meta.url),'utf8');
test('production login uses the approved inline panel and places it beneath consent',()=>{
  assert.match(panel,/Returning Patient\? Log in to GalviCare/);
  assert.match(panel,/class="day7-return-panel"/);
  assert.match(panel,/consent\.insertAdjacentElement\('afterend',operating\)/);
  assert.doesNotMatch(panel,/<iframe|access\?inline/);
  assert.ok(adapter.includes(panel), 'Workers asset and public GalviTriage must use identical login code');
});
test('production sign-in POST resumes the verified GalviVitals intake',async()=>{
  const source=panel.slice(panel.indexOf('  async function runOperatingLogin'),panel.indexOf('  signIn.onclick'));
  const input={email:{value:'fixture@example.invalid'},password:{value:'fixture-password'}};
  const calls=[],destinations=[],storage={};
  const context={...input,signIn:{disabled:false},status:{classList:{add(){},remove(){}}},isValidGalviCareSessionId:id=>id==='gt_fixture',
    api:async(path,options)=>{calls.push({path,options});return {data:{resume_onboarding:true,legacy_session_id:'gt_fixture'}}},
    sessionStorage:{setItem:(key,value)=>{storage[key]=value}},location:{pathname:'/galvitriage/',replace:href=>destinations.push(href)},
    fetch:()=>{throw Error('A pre-payment resume must not open GalviChart');}};
  await vm.runInNewContext(source+'\nrunOperatingLogin();',context);
  assert.equal(calls[0].path,'/api/v1/day7/customer-access/login');
  assert.equal(calls[0].options.method,'POST');
  assert.equal(calls[0].options.body.resume_intake,true);
  assert.equal(storage.galvicare_activation_intake,'gt_fixture');
  assert.deepEqual(destinations,['/galvitriage/?onboarding=1']);
});

test('failed sign-in uses a visible, panel-specific error style',()=>{
  assert.match(panel,/status\.classList\.add\('day7-return-error'\)/);
  assert.doesNotMatch(panel,/status\.classList\.add\('error'\)/);
});
