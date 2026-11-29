import {randomUUID} from 'node:crypto';
import {assignmentForm} from './training-portal.js';
import {isTestEmployee} from './public/employee-list-visibility.js';
import {normalizeEmail} from './employee-contacts.js';
import {tuacSender} from './tuac-reminders.js';
import {withDelivery} from './mail-delivery.js';

const root='https://quartservice.igabenoit.com';
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const scope=(a,id)=>a.admin||a.manager?.departments?.map(Number).includes(Number(id));
const allowed=a=>{if(!a.manager||!['direction','gerant'].includes(a.view))fail('Accès réservé à la gestion.',403);};
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export function sstOverview({employees,departments,hires,docs,assignments,entries,equipment}){
 const rows=[];
 for(const e of employees.filter(e=>e.active&&!isTestEmployee(e))){
  const doc=docs.find(d=>d.employee_key===e.key&&d.kind==='sst_general')||docs.find(d=>d.employee_key===e.key&&d.kind==='sst');
  if(doc||hires.some(h=>h.key===e.key))for(const departmentId of e.departments){
   if(!departments.some(d=>Number(d.id)===Number(departmentId)&&d.active!==false))continue;
   const kind=doc?.kind||'sst_general';
   rows.push({id:'accueil:'+e.key+':'+departmentId,employeeKey:e.key,name:e.name,departmentId:Number(departmentId),title:'Accueil général SST',type:'accueil',done:!!doc?.original_id,
    status:doc?.original_id?'Terminée':doc?.employee_signed?'À finaliser par le responsable':'À compléter avec l’employé',due:doc?.due||'',
    href:'/accueil-employe.html?sur-place&retour=formations&vue=gerant#'+new URLSearchParams({key:e.key,kind})});
  }
  for(const a of assignments.filter(a=>a.employee_key===e.key&&a.active&&e.departments.map(Number).includes(Number(a.department_id)))){
   const eq=equipment.find(eq=>eq.id===a.equipment_id);if(!eq)continue;
   const form=assignmentForm(entries,a),done=form?.data.status==='completed';
   rows.push({id:a.id,employeeKey:e.key,name:e.name,departmentId:Number(a.department_id),title:eq.title+' — '+a.task,type:'machine',done,
    status:done?'Terminée':form?.data.signatures?.trainer?.length?'En attente de la signature de l’employé':'À compléter avec le formateur',due:a.due,
    href:'/sst?formation='+encodeURIComponent(a.id)+'#equipment_training'});
  }
 }
 return rows.sort((a,b)=>Number(a.done)-Number(b.done)||a.name.localeCompare(b.name,'fr')||a.title.localeCompare(b.title,'fr'));
}
export async function readSstOverview(pool,sourcePool,directory){
 const dir=await directory();
 const [hires,docs,assignments,entries,equipment]=await Promise.all([
  sourcePool.query("SELECT 'store:'||id AS key FROM schedule_store_people WHERE onboarding_new AND service_employee_id IS NULL UNION ALL SELECT 'service:'||id FROM schedule_employees WHERE onboarding_new"),
  pool.query("SELECT d.employee_key,d.kind,d.original_id,d.draft#>>'{_workflow,employeeOriginalId}' AS employee_signed,c.due::text AS due FROM onboarding_docs d JOIN onboarding_cases c USING(employee_key) WHERE d.kind IN ('sst_general','sst')"),
  sourcePool.query('SELECT a.id,a.employee_key,a.due::text AS due,r.equipment_id,r.department_id,r.task,r.active FROM sst_training_assignments a JOIN sst_training_rules r ON r.id=a.rule_id'),
  sourcePool.query('SELECT * FROM sst_visible_training_entries ORDER BY created_at,id'),
  sourcePool.query("SELECT id,title FROM sst_records WHERE kind='equipment' AND archived_at IS NULL")
 ]);
 return {departments:dir.departments,rows:sstOverview({...dir,hires:hires.rows,docs:docs.rows,assignments:assignments.rows,entries:entries.rows,equipment:equipment.rows})};
}
async function recipients(pool,sourcePool,dep){
 const saved=(await pool.query('SELECT recipients FROM training_settings WHERE department_id=$1',[dep])).rows[0];
 if(saved?.recipients?.length)return [...new Set(saved.recipients.map(normalizeEmail).filter(Boolean))];
 const d=(await sourcePool.query('SELECT recipient FROM schedule_leave_departments WHERE id=$1 AND active',[dep])).rows[0];
 return normalizeEmail(d?.recipient)?[normalizeEmail(d.recipient)]:[];
}
export function sstFollowupPayload(department,rows,to,reminder=false){
 return {from:tuacSender(),to,subject:(reminder?'Rappel SST':'Formations SST à compléter')+' — '+department.name,
  text:'Bonjour,\n\nVoici les formations SST qui restent à compléter dans votre département :\n\n'+rows.filter(r=>!r.done).map(r=>r.name+' — '+r.title+'\n'+r.status+(r.due?' · Échéance : '+r.due:'')+'\n'+root+r.href).join('\n\n')+'\n\nVue d’ensemble du département :\n'+root+'/formations?volet=sst&departement='+department.id+'\n\nConnectez-vous avec votre accès de gérant. Les rappels cessent lorsque les formations sont terminées ou que le suivi est arrêté.\n\nIGA Famille Benoit'};
}
async function schedules(db){
 return (await db.query("SELECT DISTINCT ON (data->>'departmentId') id,action,data,created_at FROM training_events WHERE action IN ('sst.followup.started','sst.followup.stopped') ORDER BY data->>'departmentId',id DESC")).rows;
}
export function installSstFollowup(app,{pool,sourcePool,auth,origin,wrap,transaction,directory}){
 const base='/api/employee-files/formations/sst';
 const read=()=>readSstOverview(pool,sourcePool,directory);
 app.get(base,auth,wrap(async(req,res)=>{
  allowed(req.ef);const data=await read(),deps=data.departments.filter(d=>d.active!==false&&scope(req.ef,d.id));
  const followups=await schedules(pool);
  const settings=await Promise.all(deps.map(async d=>({departmentId:Number(d.id),recipients:await recipients(pool,sourcePool,d.id),followup:followups.find(s=>Number(s.data.departmentId)===Number(d.id))||null})));
  const mail=(await pool.query("SELECT id,department_id,status,sent_at,created_at,provider_id,payload->'to' AS recipients,payload->>'subject' AS subject FROM training_mail WHERE dedupe LIKE 'sst-followup:%' ORDER BY created_at DESC LIMIT 100")).rows.filter(m=>scope(req.ef,m.department_id)).slice(0,20);
  for(let i=0;i<Math.min(mail.length,3);i++)mail[i]=await withDelivery(mail[i]);
  res.json({departments:deps,rows:data.rows.filter(r=>deps.some(d=>Number(d.id)===r.departmentId)),settings,mail,canManage:req.ef.admin});
 }));
 app.post(base+'/preview',auth,origin,wrap(async(req,res)=>{
  allowed(req.ef);const dep=Number(req.body.departmentId);if(!scope(req.ef,dep))fail('Département inaccessible.',403);
  const data=await read(),department=data.departments.find(d=>Number(d.id)===dep&&d.active!==false),rows=data.rows.filter(r=>r.departmentId===dep&&!r.done);
  if(!department||!rows.length)fail('Aucune formation à communiquer pour ce département.');
  const to=await recipients(pool,sourcePool,dep);if(!to.length)fail('Configurez le courriel du gérant dans les réglages des formations.');
  res.json({payload:sstFollowupPayload(department,rows,to),count:rows.length});
 }));
 app.post(base+'/send',auth,origin,wrap(async(req,res)=>{
  allowed(req.ef);const b=req.body,dep=Number(b.departmentId),days=Number(b.reminderDays);
  if(!scope(req.ef,dep))fail('Département inaccessible.',403);
  if(!uuid(b.requestId)||!Number.isInteger(days)||days<1||days>90||!Array.isArray(b.recipients))fail('Vérifiez le délai et les destinataires.');
  if(!process.env.RESEND_API_KEY)fail('Service courriel indisponible.',503);
  const data=await read(),department=data.departments.find(d=>Number(d.id)===dep&&d.active!==false),rows=data.rows.filter(r=>r.departmentId===dep&&!r.done);
  if(!department||!rows.length)fail('Aucune formation à communiquer.');
  await transaction(async db=>{
   await db.query('SELECT pg_advisory_xact_lock(835109)');
   const old=(await db.query('SELECT department_id,dedupe FROM training_mail WHERE id=$1',[b.requestId])).rows[0];
   if(old){if(Number(old.department_id)!==dep||old.dedupe!=='sst-followup:'+b.requestId+':0')fail('Référence déjà utilisée.',409);return;}
   const to=await recipients(db,sourcePool,dep);if(!to.length||JSON.stringify(to)!==JSON.stringify(b.recipients))fail('Les destinataires ont changé. Rouvrez l’aperçu.',409);
   await db.query("UPDATE training_mail SET status='cancelled' WHERE department_id=$1 AND dedupe LIKE 'sst-followup:%' AND status='pending'",[dep]);
   await db.query('INSERT INTO training_mail(id,dedupe,department_id,payload) VALUES($1,$2,$3,$4)',[b.requestId,'sst-followup:'+b.requestId+':0',dep,JSON.stringify(sstFollowupPayload(department,rows,to))]);
   await db.query('INSERT INTO training_events(action,actor,data) VALUES($1,$2,$3)',['sst.followup.started',JSON.stringify(req.ef.audit),JSON.stringify({departmentId:dep,requestId:b.requestId,days,recipients:to})]);
  });res.json({queued:true});
 }));
 app.post(base+'/stop',auth,origin,wrap(async(req,res)=>{
  allowed(req.ef);const dep=Number(req.body.departmentId);if(!scope(req.ef,dep))fail('Département inaccessible.',403);
  await transaction(async db=>{await db.query('SELECT pg_advisory_xact_lock(835109)');await db.query('INSERT INTO training_events(action,actor,data) VALUES($1,$2,$3)',['sst.followup.stopped',JSON.stringify(req.ef.audit),JSON.stringify({departmentId:dep})]);await db.query("UPDATE training_mail SET status='cancelled' WHERE department_id=$1 AND dedupe LIKE 'sst-followup:%' AND status='pending'",[dep]);});res.json({ok:true});
 }));
}

// Uses the existing scheduled mail worker and outbox. Only a manual send arms a cycle.
export async function prepareSstFollowups(pool,sourcePool,{directory,now=new Date()}={}){
 const active=(await schedules(pool)).filter(s=>s.action==='sst.followup.started');if(!active.length)return;
 if(!directory){const {sstDirectory}=await import('./sst.js');directory=()=>sstDirectory(sourcePool);}
 const data=await readSstOverview(pool,sourcePool,directory);
 for(const schedule of active){
  const {departmentId:dep,requestId,days,recipients:to}=schedule.data;
  const department=data.departments.find(d=>Number(d.id)===Number(dep)&&d.active!==false),rows=data.rows.filter(r=>r.departmentId===Number(dep)&&!r.done);
  if(!department||!rows.length){
   await pool.query("UPDATE training_mail SET status='cancelled' WHERE department_id=$1 AND dedupe LIKE $2 AND status='pending'",[dep,'sst-followup:'+requestId+':%']);
   await pool.query("INSERT INTO training_events(action,actor,data) SELECT 'sst.followup.stopped',$1,$2 WHERE NOT EXISTS(SELECT 1 FROM training_events WHERE id>$3 AND action IN ('sst.followup.started','sst.followup.stopped') AND data->>'departmentId'=$4)",[JSON.stringify({kind:'system',name:'Suivi terminé'}),JSON.stringify({departmentId:dep,reason:'completed'}),schedule.id,String(dep)]);continue;
  }
  // Never follow a changed recipient silently. A fresh manual send is required.
  if(JSON.stringify(await recipients(pool,sourcePool,dep))!==JSON.stringify(to)){
   await pool.query("UPDATE training_mail SET status='cancelled' WHERE department_id=$1 AND dedupe LIKE $2 AND status='pending'",[dep,'sst-followup:'+requestId+':%']);
   await pool.query("INSERT INTO training_events(action,actor,data) SELECT 'sst.followup.stopped',$1,$2 WHERE NOT EXISTS(SELECT 1 FROM training_events WHERE id>$3 AND action IN ('sst.followup.started','sst.followup.stopped') AND data->>'departmentId'=$4)",[JSON.stringify({kind:'system',name:'Destinataires modifiés'}),JSON.stringify({departmentId:dep,reason:'recipients_changed'}),schedule.id,String(dep)]);continue;
  }
  const initial=(await pool.query('SELECT status,sent_at FROM training_mail WHERE id=$1',[requestId])).rows[0];
  await pool.query("UPDATE training_mail SET payload=CASE WHEN id=$4 THEN $2::jsonb ELSE $5::jsonb END WHERE department_id=$1 AND dedupe LIKE $3 AND status='pending'",[dep,JSON.stringify(sstFollowupPayload(department,rows,to)), 'sst-followup:'+requestId+':%',requestId,JSON.stringify(sstFollowupPayload(department,rows,to,true))]);
  if(initial?.status!=='sent'||!initial.sent_at)continue;
  const slot=Math.floor((now-new Date(initial.sent_at))/(Number(days)*86400000));if(!Number.isFinite(slot)||slot<1)continue;
  const recent=(await pool.query("SELECT max(sent_at) AS last_sent FROM training_mail WHERE dedupe LIKE $1 AND status='sent'",['sst-followup:'+requestId+':%'])).rows[0]?.last_sent;
  if(recent&&now-new Date(recent)<Number(days)*86400000)continue;
  await pool.query(`INSERT INTO training_mail(id,dedupe,department_id,payload)
   SELECT $1,$2,$3,$4 WHERE NOT EXISTS(SELECT 1 FROM training_events WHERE id>$5 AND action IN ('sst.followup.started','sst.followup.stopped') AND data->>'departmentId'=$6)
   ON CONFLICT(dedupe) DO NOTHING`,[randomUUID(),'sst-followup:'+requestId+':'+slot,dep,JSON.stringify(sstFollowupPayload(department,rows,to,true)),schedule.id,String(dep)]);
 }
}
