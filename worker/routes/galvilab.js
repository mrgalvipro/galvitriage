import { GVError, context, failure, headers, success, requireRuntime, jsonBody, idempotencyKey, requireId, requireText, optionalText, hash, newId, now } from '../day5-common.js';
import { authorizedCustomerChart } from '../day5-customer-context-entry.js';
import { requireClinicianIdentity } from '../auth/operator-identity.js';
import { first, all } from '../repositories/care-repository.js';

const MAX_FILE=10*1024*1024, MAX_BODY=MAX_FILE+16384;
const CATEGORIES=['Financial and revenue','Sales and acquisition','Marketing and digital','Operations','Strategy and planning','Market intelligence','Legal and compliance','Product and service','Treatment progress','Other'];
const allowedTypes={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',csv:'text/csv',jpeg:'image/jpeg',jpg:'image/jpeg',png:'image/png'};
const denied=(message='GalviLab evidence is not available for this record.')=>new GVError('GV_AUTH_FORBIDDEN',message,403);
const missing=()=>new GVError('GV_NOT_FOUND','GalviLab record not found.',404);
const invalid=(message)=>new GVError('GV_REQ_SCHEMA',message,422);
const enabled=(env)=>env.GALVILAB_ENABLED==='true';
const scannerReady=(env)=>Boolean(env.GALVILAB_SCANNER?.fetch);
// QA may receive originals into private quarantine independently of scanner readiness.
// Production remains fail-closed without a real scanner. Never equate intake with clearance.
const quarantineIntake=(env)=>env.ENVIRONMENT==='qa'&&env.GALVILAB_QUARANTINE_INTAKE_ENABLED==='true';
const filesEnabled=(env)=>enabled(env)&&env.GALVILAB_UPLOAD_ENABLED==='true'&&Boolean(env.GALVILAB_FILES?.put&&env.GALVILAB_FILES?.head&&env.GALVILAB_FILES?.get)&&(scannerReady(env)||quarantineIntake(env));
function event(db,scope,id,type){return db.prepare('INSERT INTO gv1_galvilab_events(event_id,bmr_id,entity_id,event_type,actor_type,actor_id,created_at) VALUES(?,?,?,?,?,?,?)').bind(newId('gle'),scope.bmr_id,id,type,scope.role,scope.actor,now());}
function keyMismatch(row,fp){if(row.fingerprint!==fp)throw new GVError('GV_IDEMPOTENCY_REUSE_MISMATCH','Retry key was already used for different information.',409);}
async function sameBmr(db,table,column,id,bmr){if(!id)return null;requireId(column,id);const row=await first(db,`SELECT * FROM ${table} WHERE ${column}=? AND bmr_id=?`,id,bmr);if(!row)throw missing();return row;}
async function submission(db,scope,id){return await sameBmr(db,'gv1_galvilab_submissions','submission_id',id,scope.bmr_id);}
async function clinicianScope(request,env,id){
  requireId('bmr_id',id);const who=await requireClinicianIdentity(request,env);
  if(!['business_physician','galviclinician'].includes(who.role))throw denied();
  if(who.role!=='business_physician'){
    const ts=now();const grant=await first(env.DB,`SELECT 1 AS allowed FROM gv8_customer_360_grants WHERE operator_id=? AND journey_path='operating' AND record_id=? AND revoked_at IS NULL AND julianday(granted_at)<=julianday(?) AND (expires_at IS NULL OR julianday(expires_at)>julianday(?)) LIMIT 1`,who.operator_id,id,ts,ts);if(!grant)throw denied();
  }
  if(!await first(env.DB,'SELECT bmr_id FROM gv1_business_medical_records WHERE bmr_id=?',id))throw missing();
  return {bmr_id:id,role:who.role,actor:who.operator_id};
}
async function list(env,scope){
  const db=env.DB,id=scope.bmr_id;
  const [requests,submissions,files,reviews]=await Promise.all([
    all(db,`SELECT r.request_id,r.title,r.question,r.reporting_period,r.created_at,CASE WHEN EXISTS(SELECT 1 FROM gv1_galvilab_submissions s WHERE s.request_id=r.request_id) THEN 'submitted' ELSE 'requested' END AS status FROM gv1_galvilab_requests r WHERE bmr_id=? ORDER BY created_at DESC LIMIT 100`,id),
    all(db,`SELECT s.submission_id,s.request_id,s.rx_id,s.title,s.category,s.summary,s.source_ref,s.reporting_period,s.created_at,CASE WHEN EXISTS(SELECT 1 FROM gv1_galvilab_events e WHERE e.bmr_id=s.bmr_id AND e.entity_id=s.submission_id AND e.event_type='attachments_expected') THEN 1 ELSE 0 END AS attachments_expected FROM gv1_galvilab_submissions s WHERE s.bmr_id=? ORDER BY s.created_at DESC LIMIT 100`,id),
    all(db,`SELECT f.file_id,f.submission_id,f.original_name,f.media_type,f.byte_size,f.scan_state,f.created_at,CASE WHEN f.scan_state IN ('available','rejected') OR EXISTS(SELECT 1 FROM gv1_galvilab_events e WHERE e.bmr_id=s.bmr_id AND e.entity_id=f.file_id AND e.event_type='file_stored') THEN 1 ELSE 0 END AS stored FROM gv1_galvilab_files f JOIN gv1_galvilab_submissions s ON s.submission_id=f.submission_id WHERE s.bmr_id=? ORDER BY f.created_at DESC LIMIT 500`,id),
    all(db,`SELECT r.review_id,r.submission_id,r.decision,r.patient_summary,r.created_at,CASE WHEN r.evidence_id IS NOT NULL THEN 1 ELSE 0 END AS verified_observation${scope.role==='customer'?'':',r.metric,r.observed_value,r.unit,r.reporting_period,r.source_locator,r.evidence_id,r.file_id,r.claim_ref'} FROM gv1_galvilab_reviews r JOIN gv1_galvilab_submissions s ON s.submission_id=r.submission_id WHERE s.bmr_id=? ORDER BY r.created_at DESC,r.review_id DESC LIMIT 500`,id)
  ]);
  return {enabled:true,uploads_available:filesEnabled(env),scanner_available:scannerReady(env),categories:CATEGORIES,requests,submissions:submissions.map(s=>{const docs=files.filter(f=>f.submission_id===s.submission_id),history=reviews.filter(r=>r.submission_id===s.submission_id);return {...s,files:docs,reviews:history,status:(s.attachments_expected&&!docs.length)||docs.some(f=>!f.stored||f.scan_state==='rejected')?'action_required':docs.some(f=>f.scan_state==='quarantined')?'processing':history.length?(history[0].decision==='needs_information'?'additional_information_needed':'reviewed'):'awaiting_review',reassessment_required:history.some(r=>r.verified_observation===1)};})};
}
async function createRequest(env,scope,input,key){
  if(scope.role!=='business_physician')throw denied('Business Physician authorization is required to order evidence.');
  const title=requireText('title',input.title,160),question=requireText('question',input.question,2000),period=optionalText('reporting_period',input.reporting_period,120)||null;
  const audit=await sameBmr(env.DB,'gv1_galviaudit_orders','audit_order_id',input.audit_order_id,scope.bmr_id);
  const fp=await hash('galvilab-request',{title,question,period,audit:audit?.audit_order_id});const db=env.DB;
  const old=await first(db,'SELECT * FROM gv1_galvilab_requests WHERE bmr_id=? AND created_by=? AND idempotency_key=?',scope.bmr_id,scope.actor,key);if(old){keyMismatch(old,fp);return {request_id:old.request_id,replayed:true};}
  const id=newId('glr'),ts=now();await db.batch([db.prepare('INSERT INTO gv1_galvilab_requests(request_id,bmr_id,title,question,reporting_period,audit_order_id,created_by,created_at,idempotency_key,fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,scope.bmr_id,title,question,period,audit?.audit_order_id||null,scope.actor,ts,key,fp),event(db,scope,id,'requested')]);return {request_id:id};
}
async function createSubmission(env,scope,input,key){
  if(input.consent!==true)throw invalid('Confirm that you are authorized to share the evidence for business care.');
  if(input.bmr_id&&input.bmr_id!==scope.bmr_id)throw denied();
  const title=requireText('title',input.title,160),category=CATEGORIES.includes(input.category)?input.category:'Other',summary=optionalText('summary',input.summary,2000)||null,source=optionalText('source_ref',input.source_ref,300)||null,period=optionalText('reporting_period',input.reporting_period,120)||null;
  if(!summary&&input.expects_files!==true)throw invalid('Provide a short explanation or supporting file.');
  if(input.expects_files===true&&!filesEnabled(env))throw new GVError('GV_UPLOAD_UNAVAILABLE','Document upload is not available yet. You can still submit a written explanation.',503);
  const request=await sameBmr(env.DB,'gv1_galvilab_requests','request_id',input.request_id,scope.bmr_id);
  const rx=await sameBmr(env.DB,'gv1_galvirx','rx_id',input.rx_id,scope.bmr_id);if(rx&&scope.role==='customer'&&(!rx.customer_visible||rx.status!=='active'))throw missing();
  const claim=await sameBmr(env.DB,'gv1_evidence_items','evidence_id',input.clarification_ref,scope.bmr_id);
  const fp=await hash('galvilab-submit',{title,category,summary,source,period,request:request?.request_id,rx:rx?.rx_id,claim:claim?.evidence_id,expects_files:input.expects_files===true});const db=env.DB;
  const old=await first(db,'SELECT * FROM gv1_galvilab_submissions WHERE bmr_id=? AND actor_id=? AND idempotency_key=?',scope.bmr_id,scope.actor,key);if(old){keyMismatch(old,fp);return {submission_id:old.submission_id,replayed:true};}
  const id=newId('gls'),ts=now();const writes=[db.prepare('INSERT INTO gv1_galvilab_submissions(submission_id,bmr_id,request_id,rx_id,clarification_ref,title,category,summary,source_ref,reporting_period,actor_type,actor_id,consent_at,created_at,idempotency_key,fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,scope.bmr_id,request?.request_id||null,rx?.rx_id||null,claim?.evidence_id||null,title,category,summary,source,period,scope.role,scope.actor,ts,ts,key,fp),event(db,scope,id,'submitted')];if(input.expects_files===true)writes.push(event(db,scope,id,'attachments_expected'));await db.batch(writes);return {submission_id:id};
}
const starts=(data,seq)=>seq.every((x,i)=>data[i]===x);
// ZIP containers are only accepted when the expected OOXML package markers exist.
// No decompression on the Worker; an approved scanner must perform deeper validation.
function office(data,ext){
  if(!starts(data,[80,75,3,4]))return false;const v=new DataView(data.buffer,data.byteOffset,data.byteLength);let end=-1;
  for(let i=data.length-22;i>=Math.max(0,data.length-65557);i--)if(v.getUint32(i,true)===0x06054b50){end=i;break;}if(end<0)return false;
  const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),offset=v.getUint32(end+16,true);if(count<1||count>2000||offset+size>end||v.getUint16(end+4,true)||v.getUint16(end+6,true)||v.getUint16(end+8,true)!==count)return false;
  let p=offset,total=0;const names=new Set();for(let i=0;i<count;i++){
    if(p+46>offset+size||v.getUint32(p,true)!==0x02014b50)return false;const flags=v.getUint16(p+8,true),unpacked=v.getUint32(p+24,true),n=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true);if(flags&1||p+46+n+extra+comment>offset+size)return false;
    total+=unpacked;if(total>50*1024*1024)return false;const name=new TextDecoder().decode(data.subarray(p+46,p+46+n));if(name.includes('..')||name.startsWith('/')||name.includes('\\')||/vbaProject|\.exe$|\.js$|\.bin$/i.test(name)||names.has(name))return false;names.add(name);p+=46+n+extra+comment;
  }return p===offset+size&&names.has('[Content_Types].xml')&&names.has(ext==='docx'?'word/document.xml':'xl/workbook.xml');
}
export function validateFile(name,data){
  if(typeof name!=='string'||name.length>180||/[\x00-\x1f\x7f/\\:]/.test(name)||!data.length||data.length>MAX_FILE)throw invalid('Choose a valid file no larger than 10 MB.');
  const ext=name.split('.').at(-1).toLowerCase(),type=allowedTypes[ext];let ok=false;
  if(ext==='pdf')ok=starts(data,[37,80,68,70,45]);else if(ext==='png')ok=starts(data,[137,80,78,71,13,10,26,10]);else if(ext==='jpeg'||ext==='jpg')ok=starts(data,[255,216,255]);else if(ext==='docx'||ext==='xlsx')ok=office(data,ext);else if(ext==='csv'){try{const s=new TextDecoder('utf-8',{fatal:true}).decode(data);ok=!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s)&&!/^\s*<(!doctype|html|script|svg)/i.test(s);}catch{}}
  if(!type||!ok)throw invalid('The file content does not match an accepted document format.');return type;
}
async function boundedForm(request){
  if(!/^multipart\/form-data;\s*boundary=/i.test(request.headers.get('Content-Type')||''))throw invalid('Submit one file using the upload form.');
  const len=Number(request.headers.get('Content-Length')||0);if(len>MAX_BODY)throw invalid('File exceeds 10 MB.');
  if(!request.body)throw invalid('File is required.');const reader=request.body.getReader(),chunks=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>MAX_BODY){await reader.cancel();throw invalid('File exceeds 10 MB.');}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(n);let off=0;for(const chunk of chunks){bytes.set(chunk,off);off+=chunk.length;}
  let form;try{form=await new Response(bytes,{headers:{'Content-Type':request.headers.get('Content-Type')}}).formData();}catch{throw invalid('Invalid upload form.');}const file=form.get('file');if(!file||typeof file.arrayBuffer!=='function'||form.getAll('file').length!==1||[...form.keys()].length!==1)throw invalid('Upload exactly one file.');return file;
}
async function upload(request,env,scope,sid,key){
  if(!filesEnabled(env))throw new GVError('GV_UPLOAD_UNAVAILABLE','Secure document upload is not available yet.',503);
  const db=env.DB,s=await submission(db,scope,sid);if(s.actor_id!==scope.actor&&scope.role==='customer')throw denied();
  const file=await boundedForm(request),bytes=new Uint8Array(await file.arrayBuffer()),type=validateFile(file.name,bytes),sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  let row=await first(db,'SELECT * FROM gv1_galvilab_files WHERE submission_id=? AND idempotency_key=?',sid,key);
  if(row){if(row.sha256!==sha||row.original_name!==file.name||row.byte_size!==bytes.length)throw new GVError('GV_IDEMPOTENCY_REUSE_MISMATCH','Retry key belongs to a different file.',409);if(row.scan_state!=='quarantined')return {file_id:row.file_id,scan_state:row.scan_state,stored:true,replayed:true};}
  else {const fid=newId('glf'),objectKey=`galvilab/${env.ENVIRONMENT}/${fid}`;const result=await db.prepare(`INSERT INTO gv1_galvilab_files(file_id,submission_id,original_name,media_type,byte_size,sha256,object_key,scan_state,created_at,idempotency_key) SELECT ?,?,?,?,?,?,?,'quarantined',?,? WHERE (SELECT COUNT(*) FROM gv1_galvilab_files WHERE submission_id=?)<5 ON CONFLICT(submission_id,idempotency_key) DO NOTHING`).bind(fid,sid,file.name,type,bytes.length,sha,objectKey,now(),key,sid).run();row=await first(db,'SELECT * FROM gv1_galvilab_files WHERE submission_id=? AND idempotency_key=?',sid,key);if(!row)throw invalid('A submission supports at most five files.');if(row.sha256!==sha||row.original_name!==file.name)throw new GVError('GV_IDEMPOTENCY_REUSE_MISMATCH','Retry key belongs to a different file.',409);if(result.meta?.changes)await event(db,scope,row.file_id,'file_quarantined').run();}
  // The key is not exposed. An immutable object write and checksum bind the scan to this exact original.
  await env.GALVILAB_FILES.put(row.object_key,bytes,{onlyIf:{etagDoesNotMatch:'*'},customMetadata:{sha256:sha},httpMetadata:{contentType:type}});
  const stored=await env.GALVILAB_FILES.head(row.object_key);if(!stored||stored.size!==bytes.length||stored.customMetadata?.sha256!==sha)throw new GVError('GV_UPLOAD_UNAVAILABLE','Original file could not be confirmed.',503);
  await db.prepare(`INSERT INTO gv1_galvilab_events(event_id,bmr_id,entity_id,event_type,actor_type,actor_id,created_at) SELECT ?,?,?,'file_stored',?,?,? WHERE NOT EXISTS(SELECT 1 FROM gv1_galvilab_events WHERE bmr_id=? AND entity_id=? AND event_type='file_stored')`).bind(newId('gle'),scope.bmr_id,row.file_id,scope.role,scope.actor,now(),scope.bmr_id,row.file_id).run();
  // Without the private scanner the exact original is retained, but never served or used as verified evidence.
  if(!scannerReady(env))return {file_id:row.file_id,scan_state:'quarantined',stored:true};
  let result;try{const response=await env.GALVILAB_SCANNER.fetch('https://galvilab-scanner.internal/scan',{method:'POST',headers:{'Content-Type':type,'X-Galvi-SHA256':sha},body:bytes});if(response.ok)result=await response.json();}catch{}
  if(result?.sha256!==sha||!['clean','malicious'].includes(result?.verdict))return {file_id:row.file_id,scan_state:'quarantined',stored:true};
  const state=result.verdict==='clean'?'available':'rejected';await db.batch([db.prepare(`UPDATE gv1_galvilab_files SET scan_state=?,scan_at=? WHERE file_id=? AND scan_state='quarantined'`).bind(state,now(),row.file_id),event(db,scope,row.file_id,state==='available'?'file_cleared':'file_rejected')]);return {file_id:row.file_id,scan_state:state,stored:true};
}
async function download(env,scope,fid,ctx){
  requireId('file_id',fid);if(!env.GALVILAB_FILES?.get)throw missing();const db=env.DB,row=await first(db,`SELECT f.* FROM gv1_galvilab_files f JOIN gv1_galvilab_submissions s ON s.submission_id=f.submission_id WHERE f.file_id=? AND s.bmr_id=? AND f.scan_state='available'`,fid,scope.bmr_id);if(!row||!row.object_key.startsWith(`galvilab/${env.ENVIRONMENT}/`))throw missing();
  const object=await env.GALVILAB_FILES.get(row.object_key);if(!object||object.size!==row.byte_size||object.customMetadata?.sha256!==row.sha256)throw missing();await event(db,scope,row.file_id,'file_downloaded').run();const h=headers(ctx);h.set('Content-Type','application/octet-stream');h.set('Content-Disposition',`attachment; filename="evidence.${row.original_name.split('.').at(-1).toLowerCase()}"; filename*=UTF-8''${encodeURIComponent(row.original_name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`);h.set('X-Content-Type-Options','nosniff');h.set('Cache-Control','private, no-store');return new Response(object.body,{headers:h});
}
async function review(env,scope,sid,input,key){
  if(scope.role!=='business_physician')throw denied('Business Physician approval is required for verified observations.');
  const db=env.DB,s=await submission(db,scope,sid),decision=input.decision,verified=['supports','contradicts'].includes(decision);if(!verified&&!['inconclusive','needs_information'].includes(decision))throw invalid('Select a clinical evidence disposition.');
  const summary=requireText('patient_summary',input.patient_summary,2000),metric=optionalText('metric',input.metric,160)||null,value=optionalText('observed_value',input.observed_value,300)||null,unit=optionalText('unit',input.unit,80)||null,period=optionalText('reporting_period',input.reporting_period,120)||null,locator=optionalText('source_locator',input.source_locator,400)||null;
  const file=input.file_id?await first(db,`SELECT file_id FROM gv1_galvilab_files WHERE submission_id=? AND file_id=? AND scan_state='available'`,sid,input.file_id):null;if(input.file_id&&!file)throw missing();
  const claim=await sameBmr(db,'gv1_evidence_items','evidence_id',input.claim_ref||s.clarification_ref,scope.bmr_id);
  // A reported statement cannot acquire verified status merely because it was uploaded.
  if(verified&&(!file||!locator||!metric||!value||!period))throw invalid('Verified observations require a cleared original, source location, metric, value and reporting period.');
  const fp=await hash('galvilab-review',{decision,summary,metric,value,unit,period,locator,file:file?.file_id,claim:claim?.evidence_id});const old=await first(db,'SELECT * FROM gv1_galvilab_reviews WHERE submission_id=? AND idempotency_key=?',sid,key);if(old){keyMismatch(old,fp);return {review_id:old.review_id,evidence_id:old.evidence_id,replayed:true};}
  const rid=newId('glv'),eid=verified?newId('evi'):null,ts=now(),stmts=[];
  if(eid){const content={validation_status:'verified',payload:{metric,observed_value:value,unit,reporting_period:period,disposition:decision,patient_summary:summary},provenance:{submission_id:sid,file_id:file.file_id,claim_ref:claim?.evidence_id||null,source_locator:locator,reviewed_by:scope.actor,reviewed_at:ts}};
    stmts.push(db.prepare(`INSERT INTO gv1_evidence_items(evidence_id,bmr_id,evidence_type,source_product,source_reference,content_json,evidence_version,created_at,evidence_group_id,version_no,source_type,source_ref,value_type,value_text,status,consent_status,source_actor_type,source_actor_id,captured_at,content_hash,updated_at) VALUES(?,?,'galvilab_verified_observation','GalviLab',?,?,1,?,?,1,'galvilab_clinician_review',?,'text',?,'accepted','confirmed',?,?,?,?,?)`).bind(eid,scope.bmr_id,`galvilab:${rid}`,JSON.stringify(content),ts,`egrp_${rid}`,`galvilab:${rid}`,value,scope.role,scope.actor,ts,fp,ts));
    if(claim)stmts.push(db.prepare('INSERT INTO gv1_evidence_relationships(relationship_id,from_evidence_id,to_evidence_id,relationship_type,created_at,rationale) VALUES(?,?,?,?,?,?)').bind(newId('rel'),eid,claim.evidence_id,decision==='supports'?'supports':'contradicts',ts,summary));
  }
  stmts.push(db.prepare('INSERT INTO gv1_galvilab_reviews(review_id,submission_id,file_id,claim_ref,decision,metric,observed_value,unit,reporting_period,source_locator,patient_summary,reviewer_id,created_at,evidence_id,idempotency_key,fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(rid,sid,file?.file_id||null,claim?.evidence_id||null,decision,metric,value,unit,period,locator,summary,scope.actor,ts,eid,key,fp),event(db,scope,rid,eid?'verified_reassessment_required':'reviewed'));await db.batch(stmts);return {review_id:rid,evidence_id:eid,reassessment_required:Boolean(eid)};
}
export async function handleGalviLab(request,env,executionContext,kind){
  const path=new URL(request.url).pathname.replace(/\/+$/,'');const customer=kind==='customer';const prefix=customer?'/api/v1/galvilab/customer': '/api/v1/operator/galvilab';
  if(path!==prefix&&!path.startsWith(prefix+'/'))return null;
  const ctx=context(request,env);try{
    requireRuntime(env,ctx);if(ctx.origin&&!ctx.allowedOrigins.includes(ctx.origin))throw denied();if(request.method==='OPTIONS')return new Response(null,{status:204,headers:headers(ctx)});
    if(!enabled(env))throw new GVError('GV_NOT_FOUND','GalviLab is not enabled.',404);
    const segments=path.slice(prefix.length).split('/').filter(Boolean);let scope;
    if(customer){const identity=await authorizedCustomerChart(request,env,executionContext);scope={bmr_id:identity.bmr_id,role:'customer',actor:identity.principal_id};}
    else {if(!segments.length)throw missing();scope=await clinicianScope(request,env,segments.shift());}
    const [action,id,subaction]=segments;if(request.method==='GET'&&segments.length===0)return success(ctx,await list(env,scope));
    if(request.method==='POST'&&action==='requests'&&segments.length===1&&!customer)return success(ctx,await createRequest(env,scope,await jsonBody(request),idempotencyKey(request)),201,'created');
    if(request.method==='POST'&&action==='submissions'&&segments.length===1)return success(ctx,await createSubmission(env,scope,await jsonBody(request),idempotencyKey(request)),201,'created');
    if(request.method==='POST'&&action==='submissions'&&subaction==='files'&&segments.length===3)return success(ctx,await upload(request,env,scope,id,idempotencyKey(request)),201,'created');
    if(request.method==='POST'&&action==='submissions'&&subaction==='reviews'&&segments.length===3&&!customer)return success(ctx,await review(env,scope,id,await jsonBody(request),idempotencyKey(request)),201,'created');
    if(request.method==='GET'&&action==='files'&&segments.length===2)return await download(env,scope,id,ctx);
    throw missing();
  }catch(error){return failure(ctx,error);}
}
