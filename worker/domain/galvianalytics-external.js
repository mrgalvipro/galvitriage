// Read-only external aggregates. Never return provider payloads, contacts, identifiers or tokens.
const clean=v=>String(v??'').trim();
const metric=v=>Number.isFinite(Number(v))&&v!==null&&v!==''?Number(v):null;
async function request(url,token,body){
  const r=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw Object.assign(new Error('provider_error'),{httpStatus:r.status});
  return r.json();
}
async function source(config,fn,diagnostic){
  if(!config)return {state:'not_configured',metrics:null};
  try{return {state:'available',metrics:await fn()};}catch(error){
    if(diagnostic)diagnostic.http_status=Number.isInteger(error?.httpStatus)?error.httpStatus:null;
    return {state:'unavailable',metrics:null};
  }
}
// Provider quota is 10 requests/day/project. A D1 lease limits each environment
// to one refresh per six hours; no token or provider payload is persisted.
export function clarityAggregate(payload){
  if(!Array.isArray(payload))throw Error('invalid_clarity_response');
  const out={};
  const names={'traffic':'traffic','deadclickcount':'dead_clicks','rageclickcount':'rage_clicks','excessivescroll':'excessive_scroll','quickbackclick':'quickbacks','scripterrorcount':'script_errors','errorclickcount':'error_clicks','scrolldepth':'scroll_depth','engagementtime':'engagement_time'};
  for(const entry of payload){
    const key=names[clean(entry?.metricName).toLowerCase().replace(/[^a-z]/g,'')];
    if(!key||!Array.isArray(entry.information)||entry.information.length!==1)continue;
    const row=entry.information[0],values={};
    for(const field of ['totalSessionCount','totalBotSessionCount','distantUserCount','PagesPerSessionPercentage','sessionsCount','sessionsWithMetricPercentage','totalCount','averageCount','averageScrollDepth','averageEngagementTime']){
      const n=metric(row?.[field]);if(n!==null&&n>=0)values[field]=n;
    }
    if(Object.keys(values).length)out[key]=values;
  }
  if(!Object.keys(out).length)throw Error('unrecognized_clarity_metrics');
  return out;
}
async function claritySnapshot(env,now){
  const token=clean(env.GALVIANALYTICS_CLARITY_API_TOKEN);
  if(!token)return {state:'not_configured',metrics:null};
  try{
    const db=env.DB,ts=now.toISOString(),next=new Date(now.getTime()+21600000).toISOString();
    await db.prepare("INSERT OR IGNORE INTO gv_analytics_clarity_cache(id,next_refresh_at) VALUES('aggregate','1970-01-01T00:00:00.000Z')").run();
    const claim=await db.prepare("UPDATE gv_analytics_clarity_cache SET next_refresh_at=? WHERE id='aggregate' AND next_refresh_at<=?").bind(next,ts).run();
    if(claim.meta.changes===1){
      try{
        const data=await request('https://www.clarity.ms/export-data/api/v1/project-live-insights?numOfDays=1',token);
        const metrics=clarityAggregate(data);
        await db.prepare("UPDATE gv_analytics_clarity_cache SET metrics_json=?,as_of=?,status='available' WHERE id='aggregate'").bind(JSON.stringify(metrics),ts).run();
      }catch{await db.prepare("UPDATE gv_analytics_clarity_cache SET status='unavailable' WHERE id='aggregate'").run();}
    }
    const row=await db.prepare("SELECT metrics_json,as_of,status FROM gv_analytics_clarity_cache WHERE id='aggregate'").first();
    return {state:row?.status==='available'?'available':row?.metrics_json?'stale':'unavailable',metrics:row?.metrics_json?JSON.parse(row.metrics_json):null,as_of:row?.as_of||null,window:'previous_24_hours'};
  }catch{return {state:'cache_not_ready',metrics:null};}
}
const googleTokens = new WeakMap();

function googleReportingCredentials(env) {
  const clientId = clean(env.GALVIANALYTICS_GOOGLE_CLIENT_ID);
  const clientSecret = clean(env.GALVIANALYTICS_GOOGLE_CLIENT_SECRET);
  const refreshToken = clean(env.GALVIANALYTICS_GOOGLE_REFRESH_TOKEN);
  return clientId && clientSecret && refreshToken ? { clientId, clientSecret, refreshToken } : null;
}

async function googleReportingToken(env, credentials) {
  if (!credentials) return {token:clean(env.GALVIANALYTICS_GOOGLE_ACCESS_TOKEN),diagnostic:{state:'static_token',scopes:null}};

  const cached = googleTokens.get(env);
  if (cached && cached.expiresAt > Date.now()) return cached.result;
  if (cached?.pending) return cached.pending;

  const exchange = async () => {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
        refresh_token: credentials.refreshToken,
        grant_type: 'refresh_token'
      }),
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) {
      const payload=await response.json().catch(()=>null);
      const known=['invalid_grant','invalid_client','invalid_scope','unauthorized_client','access_denied'];
      throw Object.assign(new Error('google_reporting_authorization_failed'),{diagnostic:{state:'rejected',http_status:response.status,error:known.includes(payload?.error)?payload.error:'other'}});
    }

    const result = await response.json();
    const token = clean(result.access_token);
    if (!token) throw new Error('google_reporting_token_missing');

    const expiresIn = Number(result.expires_in);
    const cacheMs = Number.isFinite(expiresIn) ? Math.max(0, expiresIn - 60) * 1000 : 0;
    const scopes=typeof result.scope==='string'?result.scope.split(/\s+/):null;
    const diagnostic={state:'refreshed',scopes:scopes&&{ga4:scopes.includes('https://www.googleapis.com/auth/analytics.readonly'),search_console:scopes.includes('https://www.googleapis.com/auth/webmasters.readonly')}};
    googleTokens.set(env, { result:{token,diagnostic}, expiresAt: Date.now() + cacheMs });
    return {token,diagnostic};
  };

  const pending = exchange().catch(error => {
    googleTokens.delete(env);
    throw error;
  });
  googleTokens.set(env, { pending });
  return pending;
}

export async function externalExecutiveMetrics(env,now=new Date()){
  const as_of=now.toISOString(),date=d=>new Date(now.getTime()-d*86400000).toISOString().slice(0,10);
  const property=clean(env.GALVIANALYTICS_GA4_PROPERTY_ID),site=clean(env.GALVIANALYTICS_SEARCH_CONSOLE_SITE),hub=clean(env.HUBSPOT_PRIVATE_APP_TOKEN);
  const credentials = googleReportingCredentials(env);
  const googleConfigured = Boolean(credentials || clean(env.GALVIANALYTICS_GOOGLE_ACCESS_TOKEN));
  const ga4Configured = googleConfigured && /^\d+$/.test(property);
  const searchConsoleConfigured = googleConfigured && Boolean(site);
  const googleToken = ga4Configured || searchConsoleConfigured
    ? googleReportingToken(env, credentials)
    : null;
  const ga4Diagnostic={},searchDiagnostic={};
  const [ga4,search_console,hubspot,clarity]=await Promise.all([
    source(ga4Configured,async()=>{
      const report = {
        dateRanges: [{startDate:date(7),endDate:date(1)}],
        metrics: [{name:'sessions'},{name:'totalUsers'},{name:'engagedSessions'}]
      };
      if (env.ENVIRONMENT === 'production' && property === '400860736') {
        report.dimensionFilter = {filter:{fieldName:'streamId',stringFilter:{matchType:'EXACT',value:'5958778085'}}};
      }
      const p=await request('https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport',(await googleToken).token,report);
      const v=p.rows?.[0]?.metricValues||[];return {sessions:metric(v[0]?.value),total_users:metric(v[1]?.value),engaged_sessions:metric(v[2]?.value)};
    },ga4Diagnostic),
    source(searchConsoleConfigured,async()=>{
      const p=await request('https://searchconsole.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(site)+'/searchAnalytics/query',(await googleToken).token,{startDate:date(10),endDate:date(4),rowLimit:1});
      const r=p.rows?.[0];return {clicks:metric(r?.clicks),impressions:metric(r?.impressions),ctr:metric(r?.ctr),position:metric(r?.position)};
    },searchDiagnostic),
    source(hub,async()=>{
      const p=await request('https://api.hubapi.com/crm/v3/objects/contacts/search',hub,{limit:1,properties:[],filterGroups:[{filters:[{propertyName:'createdate',operator:'GTE',value:String(now.getTime()-7*86400000)}]}]});
      return {new_contacts_7d:metric(p.total)};
    }),
    claritySnapshot(env,now)
  ]);
  const reporting={as_of,environment:env.ENVIRONMENT,ga4,search_console,hubspot,clarity,identity_linkage:{state:'not_integrated'},coverage:'aggregate_only_no_personal_data'};
  if(env.ENVIRONMENT==='production'){
    const oauth=googleToken?await googleToken.then(result=>result.diagnostic,error=>error?.diagnostic||{state:'failed'}):{state:'not_configured'};
    reporting.google_diagnostic={oauth,ga4:{state:ga4.state,...ga4Diagnostic},search_console:{state:search_console.state,...searchDiagnostic}};
  }
  return reporting;
}

