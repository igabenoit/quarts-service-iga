export const trainingPortalSchemaSQL=`CREATE TABLE IF NOT EXISTS sst_training_rules(
 id UUID PRIMARY KEY,equipment_id UUID NOT NULL REFERENCES sst_records,department_id BIGINT NOT NULL REFERENCES schedule_leave_departments,
 task TEXT NOT NULL,due_days INTEGER NOT NULL CHECK(due_days BETWEEN 1 AND 365),reminder_days INTEGER NOT NULL CHECK(reminder_days BETWEEN 1 AND 90),
 manager_email TEXT NOT NULL DEFAULT '',active BOOLEAN NOT NULL DEFAULT true,version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(equipment_id,department_id,task));
 CREATE TABLE IF NOT EXISTS sst_training_assignments(
 id UUID PRIMARY KEY,rule_id UUID NOT NULL REFERENCES sst_training_rules,employee_key TEXT NOT NULL,
 assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),due DATE NOT NULL,employee_email TEXT NOT NULL DEFAULT '',
 generation INTEGER NOT NULL DEFAULT 1,token_until TIMESTAMPTZ,mail_sequence INTEGER NOT NULL DEFAULT 0,
 next_mail_at TIMESTAMPTZ NOT NULL DEFAULT now(),last_mail_at TIMESTAMPTZ,mail_error TEXT NOT NULL DEFAULT '',
 UNIQUE(rule_id,employee_key));`;
import {needsSchema} from './preview-schema.js';
import {runsInWebProcess} from './scheduled-work.js';
import {randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {validateTrainingEntry,kindDraftReason} from './equipment-training.js';
import {normalizeEmail} from './employee-contacts.js';
import {localDay,effective} from './public/equipment-training-model.js';

const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/i.test(v);
const base='/api/sst/training-portal';
const today=()=>localDay(new Date());
const tokenFor=(a,secret)=>a.id+'.'+createHmac('sha256',secret).update('sst-training/'+a.id+'/'+a.generation).digest('base64url');
export function assignmentForm(entries,a){return effective(entries).filter(e=>e.kind==='training_form'&&e.equipment_id===a.equipment_id&&e.data.employeeKeys.includes(a.employee_key)&&e.data.tasks.includes(a.task)).at(-1)||null;}

export async function installTrainingPortal(app,pool,{identity,service,readDossierEmails=async()=>[],secret=process.env.SESSION_SECRET,send,site=process.env.PUBLIC_BASE_URL||process.env.RENDER_EXTERNAL_URL}){
 const {origin,route,directory}=service;
 if(needsSchema(pool))await pool.query(trainingPortalSchemaSQL);
 const auth=async(req,res,next)=>{try{const who=await identity(req);if(!who)return res.status(401).json({error:'Connectez-vous avec votre compte de gestion.'});req.trainingActor=who;res.set('Cache-Control','no-store');next();}catch{res.status(503).json({error:'Accès temporairement indisponible.'});}};
 const allows=(who,dept)=>who.kind==='admin'||who.departments?.includes(Number(dept));
 const readEntries=async(db=pool)=>(await db.query('SELECT * FROM sst_visible_training_entries ORDER BY created_at,id')).rows;
 const readAssignments=async(db=pool)=>(await db.query(`SELECT a.*,a.due::text AS due,r.equipment_id,r.department_id,r.task,r.reminder_days,r.manager_email,r.active
 FROM sst_training_assignments a JOIN sst_training_rules r ON r.id=a.rule_id ORDER BY a.due,a.assigned_at`)).rows;
 async function available(db=pool){return (await db.query("SELECT * FROM sst_records WHERE kind='equipment' AND archived_at IS NULL ORDER BY title")).rows;}
 async function currentPeople(){
  const dir=await directory();
  const people=(await pool.query(`SELECT 'store:'||p.id::text AS key,p.onboarding_new,COALESCE(NULLIF(c.email,''),p.email) AS email FROM schedule_store_people p LEFT JOIN schedule_employee_contacts c ON c.employee_id=p.service_employee_id
   UNION ALL SELECT 'service:'||e.id::text,e.onboarding_new,COALESCE(c.email,'') FROM schedule_employees e LEFT JOIN schedule_employee_contacts c ON c.employee_id=e.id`)).rows;
  const dossier=new Map((await readDossierEmails(dir.employees.map(e=>e.key))).map(r=>[r.employee_key,normalizeEmail(r.employee_email)]));
  return {...dir,employees:dir.employees.map(e=>{const p=people.find(p=>p.key===e.key);return {...e,...p,email:dossier.get(e.key)||normalizeEmail(p?.email)};})};
 }
 // Reconciliation also runs without a browser open. A unique constraint makes retries safe.
 async function sync(){
  const dir=await currentPeople(),equipment=await available(),rules=(await pool.query('SELECT * FROM sst_training_rules WHERE active')).rows;
  for(const a of (await readAssignments()).filter(a=>!a.employee_email&&a.active)){
   const p=dir.employees.find(p=>p.key===a.employee_key&&p.active&&p.departments.includes(Number(a.department_id)));
   if(p?.email)await pool.query(`UPDATE sst_training_assignments SET employee_email=$2,generation=generation+1,token_until=NULL,mail_sequence=0,next_mail_at=now(),mail_error='' WHERE id=$1 AND employee_email=''`,[a.id,p.email]);
  }
  for(const r of rules){if(!equipment.some(e=>e.id===r.equipment_id))continue;
   for(const p of dir.employees.filter(p=>p.active&&p.onboarding_new&&p.departments.includes(Number(r.department_id)))){
    await pool.query(`INSERT INTO sst_training_assignments(id,rule_id,employee_key,due,employee_email)
     VALUES($1,$2,$3,($4::date+$5::int),$6) ON CONFLICT(rule_id,employee_key) DO NOTHING`,[randomUUID(),r.id,p.key,today(),r.due_days,normalizeEmail(p.email)]);
   }
  }
 }
 async function getAssignment(id,who,db=pool){
  const a=(await readAssignments(db)).find(a=>a.id===id);
  if(!a||!allows(who,a.department_id))fail('Formation introuvable.',404);
  const dir=await directory(),p=dir.employees.find(p=>p.key===a.employee_key);
  if(!p||!p.active||!p.departments.includes(Number(a.department_id))||!a.active)fail('Affectation inactive ou département modifié.',409);
  return {a,p,dir};
 }
 async function context(a,dir,db=pool){
  const equipment=(await available(db)).find(e=>e.id===a.equipment_id);if(!equipment)fail('Équipement archivé ou indisponible.',409);
  const entries=await readEntries(db),documents=(await db.query('SELECT id,record_id,name,archived_at FROM sst_visible_documents')).rows;
  return {equipment,entries,documents,employees:dir.employees};
 }
 app.get(base,auth,route(async(req,res)=>{
  await sync();const dir=await currentPeople(),who=req.trainingActor,equipment=(await available()).filter(e=>allows(who,e.department_id));
  const ids=new Set(equipment.map(e=>e.id)),all=await readEntries();
  const employees=dir.employees.filter(p=>p.departments.some(d=>allows(who,d))).map(({email,onboarding_new,...p})=>({...p,newWorker:onboarding_new}));
  const assignments=(await readAssignments()).filter(a=>allows(who,a.department_id)&&(who.kind==='admin'||dir.employees.some(p=>p.key===a.employee_key&&p.departments.includes(Number(a.department_id))))).map(a=>{
   const p=dir.employees.find(p=>p.key===a.employee_key),form=assignmentForm(all,a),inactive=!a.active||!ids.has(a.equipment_id)||!p?.active||!p.departments.includes(Number(a.department_id));
   return {...a,status:inactive?'inactive':form?.data.status==='completed'?'completed':form?.data.date>today()?'planned':a.due<today()?'overdue':form?'progress':'assigned',formId:form?.id||null,token_until:undefined,generation:undefined};
  });
  const guides=all.filter(e=>ids.has(e.equipment_id)&&['guide','procedure'].includes(e.kind));
  res.json({actor:who,employees,equipment,departments:dir.departments.filter(d=>allows(who,d.id)),assignments,guides,
   rules:(await pool.query('SELECT * FROM sst_training_rules ORDER BY task')).rows.filter(r=>allows(who,r.department_id)),
   mailReady:!!(site&&secret&&(send||process.env.RESEND_API_KEY)),
   forms:effective(all).filter(e=>ids.has(e.equipment_id)&&e.kind==='training_form'&&e.data.employeeKeys.every(k=>employees.some(p=>p.key===k))).map(e=>({id:e.id,equipment_id:e.equipment_id,employeeKey:e.data.employeeKeys[0],task:e.data.tasks.join(' · '),status:e.data.status,date:e.data.date,paperDocumentId:e.data.paper?.documentId||null}))});
 }));
 app.post(base+'/rules',auth,origin,route(async(req,res)=>{
  if(req.trainingActor.kind!=='admin')fail('La direction configure les formations obligatoires.',403);
  const b=req.body,eq=(await available()).find(e=>e.id===b.equipmentId),dir=await directory();
  if(!eq||!Number.isSafeInteger(b.departmentId)||!dir.departments.some(d=>Number(d.id)===b.departmentId)||typeof b.task!=='string'||!b.task.trim()||b.task.length>180||!Number.isInteger(b.dueDays)||b.dueDays<1||b.dueDays>365||!Number.isInteger(b.reminderDays)||b.reminderDays<1||b.reminderDays>90||typeof b.active!=='boolean'||(b.managerEmail&&!normalizeEmail(b.managerEmail)))fail('Vérifiez la formation, le département, les délais et le courriel.');
  if(Number(eq.department_id)!==b.departmentId)fail('Choisissez le département de la fiche équipement.');
  const entries=await readEntries();if(!entries.some(e=>e.equipment_id===eq.id&&['guide','procedure'].includes(e.kind)&&e.data.tasks.includes(b.task)))fail('Ajoutez une fiche de référence pour cette tâche avant de la rendre obligatoire.');
  const db=await pool.connect();try{await db.query('BEGIN');
   const existing=(await db.query('SELECT * FROM sst_training_rules WHERE equipment_id=$1 AND department_id=$2 AND task=$3 FOR UPDATE',[eq.id,b.departmentId,b.task])).rows[0];
   if(existing&&existing.version!==b.version)fail('La règle a changé. Actualisez le portail.',409);
   const id=existing?.id||randomUUID();
   if(existing)await db.query('UPDATE sst_training_rules SET due_days=$2,reminder_days=$3,manager_email=$4,active=$5,version=version+1 WHERE id=$1',[id,b.dueDays,b.reminderDays,normalizeEmail(b.managerEmail),b.active]);
   else await db.query('INSERT INTO sst_training_rules(id,equipment_id,department_id,task,due_days,reminder_days,manager_email,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,eq.id,b.departmentId,b.task,b.dueDays,b.reminderDays,normalizeEmail(b.managerEmail),b.active]);
   await db.query('INSERT INTO sst_events(record_id,actor,action,after_value) VALUES($1,$2,$3,$4)',[eq.id,req.trainingActor.name,'training_rule.saved',JSON.stringify({id,...b})]);await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  await sync();res.json({ok:true});
 }));
 app.get(base+'/references/:id',auth,route(async(req,res)=>{
  if(!uuid(req.params.id))fail('Document introuvable.',404);
  const equipment=await available(),entries=await readEntries();
  if(!entries.some(e=>(['guide','procedure'].includes(e.kind)&&e.data.documentId===req.params.id||e.kind==='training_form'&&e.data.status==='completed'&&e.data.paper?.documentId===req.params.id)&&equipment.some(q=>q.id===e.equipment_id&&allows(req.trainingActor,q.department_id))))fail('Document introuvable.',404);
  const doc=(await pool.query('SELECT name,mime,data FROM sst_visible_documents WHERE id=$1 AND archived_at IS NULL',[req.params.id])).rows[0];
  if(!doc)fail('Document introuvable.',404);
  res.set('X-Content-Type-Options','nosniff').type(doc.mime).send(Buffer.from(doc.data));
 }));
 app.get(base+'/assignments/:id',auth,route(async(req,res)=>{
  const {a,p,dir}=await getAssignment(req.params.id,req.trainingActor),c=await context(a,dir);
  const guides=c.entries.filter(e=>e.equipment_id===a.equipment_id&&['guide','procedure'].includes(e.kind)&&e.data.tasks.includes(a.task)&&c.documents.some(d=>d.id===e.data.documentId&&!d.archived_at));
  res.json({assignment:a,employee:p,equipment:c.equipment,guides,prior:assignmentForm(c.entries,a),department:dir.departments.find(d=>Number(d.id)===Number(a.department_id))?.name,actorName:req.trainingActor.name});
 }));
 app.post(base+'/assignments/:id/form',auth,origin,route(async(req,res)=>{
  const {a,dir}=await getAssignment(req.params.id,req.trainingActor),b=req.body;
  const db=await pool.connect();try{await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(835107)');const c=await context(a,dir,db);
   if(!uuid(b.id)||b.equipmentId!==a.equipment_id||b.kind!=='training_form'||!isDeepStrictEqual(b.data?.employeeKeys,[a.employee_key])||!(Array.isArray(b.data?.tasks)&&b.data.tasks.includes(a.task)&&(b.data.formStyle==='checklist'||b.data.tasks.length===1)))fail('Le formulaire doit correspondre à cette affectation.');
   const v=validateTrainingEntry(b,c),duplicate=c.entries.find(e=>e.id===b.id);
   if(duplicate){if(!isDeepStrictEqual(duplicate.data,v.data)||duplicate.equipment_id!==a.equipment_id)fail('Identifiant déjà utilisé.',409);await db.query('COMMIT');return res.json({entry:duplicate});}
   const prior=assignmentForm(c.entries,a);
   if((prior?.id||null)!==(b.supersedes||null))fail('Le formulaire a changé. Rechargez-le.',409);
   const reason=prior?kindDraftReason(prior,b,v):'';
   if(prior){
    const clean=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!['signatures','status','enteredBy',...(prior.data.status==='draft'?['date','observationDate','dueDate','employeeDate','trainerDate']:[])].includes(k)));
    if(!isDeepStrictEqual(clean(prior.data),clean(v.data)))for(const key of ['employee','trainer'])if(v.data.signatures[key].length&&isDeepStrictEqual(v.data.signatures[key],prior.data.signatures[key]))fail('Le contenu a changé : recueillez de nouvelles signatures.');
   }
   const entry=(await db.query('INSERT INTO sst_training_entries(id,equipment_id,kind,data,actor,supersedes,correction_reason) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[b.id,a.equipment_id,v.kind,JSON.stringify(v.data),JSON.stringify(req.trainingActor),prior?.id||null,reason])).rows[0];
   await db.query('INSERT INTO sst_events(record_id,actor,action,after_value) VALUES($1,$2,$3,$4)',[a.equipment_id,req.trainingActor.name,'training_portal.saved',JSON.stringify({assignmentId:a.id,entryId:entry.id})]);
   await db.query('COMMIT');res.status(201).json({entry});
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 }));
 app.post(base+'/assignments/:id/contact',auth,origin,route(async(req,res)=>{
  const {a}=await getAssignment(req.params.id,req.trainingActor),email=normalizeEmail(req.body.email);if(!email)fail('Adresse courriel invalide.');
  await pool.query('UPDATE sst_training_assignments SET employee_email=$2,generation=generation+1,token_until=NULL,next_mail_at=now(),mail_sequence=0 WHERE id=$1',[a.id,email]);
  res.json({ok:true});
 }));
 // Tokens only expose a single employee's assigned training, never the store register.
 async function employeeAccess(req){
  const token=req.get('X-Training-Token')||'';if(!secret||token.length>160)fail('Lien invalide ou expiré.',401);
  const id=token.split('.')[0];if(!uuid(id))fail('Lien invalide ou expiré.',401);
  const a=(await readAssignments()).find(a=>a.id===id);if(!a||!a.token_until||new Date(a.token_until)<new Date())fail('Lien invalide ou expiré.',401);
  const expected=tokenFor(a,secret);if(Buffer.byteLength(token)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(token),Buffer.from(expected)))fail('Lien invalide ou expiré.',401);
  return getAssignment(id,{kind:'admin'});
 }
 app.get('/api/training-invitation',route(async(req,res)=>{
  res.set('Cache-Control','no-store');const {a,p,dir}=await employeeAccess(req),c=await context(a,dir),form=assignmentForm(c.entries,a);
  res.json({id:a.id,title:c.equipment.title,task:a.task,employeeName:p.name,due:a.due,form:form?{id:form.id,data:form.data}:null});
 }));
 app.post('/api/training-invitation/sign',origin,route(async(req,res)=>{
  const {a,dir}=await employeeAccess(req),db=await pool.connect();try{await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(835107)');const current=(await db.query('SELECT generation,token_until FROM sst_training_assignments WHERE id=$1 FOR UPDATE',[a.id])).rows[0];if(current.generation!==a.generation||!current.token_until||new Date(current.token_until)<new Date())fail('Lien invalide ou expiré.',401);const c=await context(a,dir,db),prior=assignmentForm(c.entries,a);
   if(!prior||prior.id!==req.body.version||prior.data.status==='completed')fail('Le formulaire a changé. Rechargez la page.',409);
   if(!prior.data.signatures.trainer?.length)fail('Le formateur doit d’abord compléter et signer la fiche.');
   const data={...prior.data,status:'completed',employeeDate:today(),signatures:{...prior.data.signatures,employee:req.body.signature}};
   const v=validateTrainingEntry({kind:'training_form',data,supersedes:prior.id},c),id=randomUUID();
   await db.query('INSERT INTO sst_training_entries(id,equipment_id,kind,data,actor,supersedes,correction_reason) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,a.equipment_id,v.kind,JSON.stringify(v.data),JSON.stringify({kind:'employee-link',name:a.employee_key}),prior.id,'Signature du travailleur par son lien individuel']);
   await db.query('INSERT INTO sst_events(record_id,actor,action,after_value) VALUES($1,$2,$3,$4)',[a.equipment_id,a.employee_key,'training_portal.signed',JSON.stringify({assignmentId:a.id,entryId:id})]);await db.query('COMMIT');res.json({ok:true});
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 }));
 async function deliver({send:sender=send,site:siteUrl=site}={}){
  if(!siteUrl||!secret||(!sender&&!process.env.RESEND_API_KEY))return;
  const dir=await directory(),equipment=await available();
  const db=await pool.connect();try{await db.query('BEGIN');
   const rows=(await db.query(`SELECT a.*,a.due::text AS due,r.equipment_id,r.department_id,r.task,r.manager_email,r.reminder_days,r.active FROM sst_training_assignments a JOIN sst_training_rules r ON r.id=a.rule_id
    WHERE r.active AND a.employee_email<>'' AND a.next_mail_at<=now() ORDER BY a.next_mail_at LIMIT 20 FOR UPDATE OF a SKIP LOCKED`)).rows;
   const entries=await readEntries(db);
   for(const a of rows){const p=dir.employees.find(p=>p.key===a.employee_key);if(!p?.active||!p.departments.includes(Number(a.department_id))||!equipment.some(e=>e.id===a.equipment_id)||assignmentForm(entries,a)?.data.status==='completed'){await db.query("UPDATE sst_training_assignments SET next_mail_at=now()+interval '1 day' WHERE id=$1",[a.id]);continue;}
    const token=tokenFor(a,secret),root=new URL(siteUrl).origin,link=root+'/formation-sst.html#'+token;
    const payload={from:process.env.RESEND_FROM_EMAIL||process.env.RESEND_FROM||process.env.EMAIL_FROM,to:[a.employee_email],subject:a.mail_sequence?'Rappel : formation SST à compléter':'Votre formation SST',text:'Une formation vous est attribuée. Échéance : '+a.due+'. Consultez votre fiche : '+link+'\nLa formation pratique se réalise avec votre formateur.'};
    try{const sendOne=async(payload,id)=>{if(sender)return sender(payload,id);const r=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':id},body:JSON.stringify(payload)});if(!r.ok)throw Error('Courriel non livré');};
     await sendOne(payload,'sst-'+a.id+'-'+a.generation+'-'+a.mail_sequence);
     if(a.manager_email&&a.due<today())await sendOne({...payload,to:[a.manager_email],subject:'Formations SST : suivi requis',text:'Une formation de votre département est en retard. Consultez le portail : '+root+'/sst#equipment_training'},'sst-manager-'+a.id+'-'+a.generation+'-'+a.mail_sequence);
     await db.query(`UPDATE sst_training_assignments SET token_until=now()+interval '30 days',last_mail_at=now(),mail_error='',mail_sequence=mail_sequence+1,next_mail_at=CASE WHEN mail_sequence=0 THEN GREATEST(due::timestamp+interval '1 day',now()+interval '1 day') ELSE now()+$2::int*interval '1 day' END WHERE id=$1`,[a.id,a.reminder_days]);
    }catch{await db.query("UPDATE sst_training_assignments SET mail_error='Envoi à réessayer',next_mail_at=now()+interval '1 hour' WHERE id=$1",[a.id]);}
   }await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 }
 let busy=false;
 const tick=async()=>{if(busy)return;busy=true;try{await sync();await deliver();}finally{busy=false;}};
 const timer=runsInWebProcess()?setInterval(()=>tick().catch(()=>console.error('Synchronisation du portail formations indisponible')),60000):null;timer?.unref();
 return {sync,deliver,tick,stop:()=>clearInterval(timer)};
}
