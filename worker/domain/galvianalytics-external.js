// Read-only external aggregates. Never return provider payloads, contacts, identifiers or tokens.
const clean=v=>String(v??'').trim();
const metric=v=>Number.isFinite(Number(v))&&v!==null&&v!==''?Number(v):null;
async function request(url,token,body){
  const r=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw new Error('provider_error');
  return r.json();
}
async function source(config,fn){
  if(!config)return {state:'not_configured',metrics:null};
  try{return {state:'available',metrics:await fn()};}catch{return {state:'unavailable',metrics:null};}
}
export async function externalExecutiveMetrics(env,now=new Date()){
  const as_of=now.toISOString(),date=d=>new Date(now.getTime()-d*86400000).toISOString().slice(0,10);
  const gaToken=clean(env.GALVIANALYTICS_GOOGLE_ACCESS_TOKEN),property=clean(env.GALVIANALYTICS_GA4_PROPERTY_ID),site=clean(env.GALVIANALYTICS_SEARCH_CONSOLE_SITE),hub=clean(env.HUBSPOT_PRIVATE_APP_TOKEN);
  const [ga4,search_console,hubspot]=await Promise.all([
    source(gaToken&&/^\d+$/.test(property),async()=>{
      const p=await request('https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport',gaToken,{dateRanges:[{startDate:date(7),endDate:date(1)}],metrics:[{name:'sessions'},{name:'totalUsers'},{name:'engagedSessions'}]});
      const v=p.rows?.[0]?.metricValues||[];return {sessions:metric(v[0]?.value),total_users:metric(v[1]?.value),engaged_sessions:metric(v[2]?.value)};
    }),
    source(gaToken&&site,async()=>{
      const p=await request('https://searchconsole.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(site)+'/searchAnalytics/query',gaToken,{startDate:date(10),endDate:date(4),rowLimit:1});
      const r=p.rows?.[0];return {clicks:metric(r?.clicks),impressions:metric(r?.impressions),ctr:metric(r?.ctr),position:metric(r?.position)};
    }),
    source(hub,async()=>{
      const p=await request('https://api.hubapi.com/crm/v3/objects/contacts/search',hub,{limit:1,properties:[],filterGroups:[{filters:[{propertyName:'createdate',operator:'GTE',value:String(now.getTime()-7*86400000)}]}]});
      return {new_contacts_7d:metric(p.total)};
    })
  ]);
  return {as_of,environment:env.ENVIRONMENT,ga4,search_console,hubspot,clarity:{state:'not_integrated',metrics:null},identity_linkage:{state:'not_integrated'},coverage:'aggregate_only_no_personal_data'};
}
