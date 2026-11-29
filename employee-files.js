import {workflowState} from './onboarding/workflow.js';
import {onboardingTasks} from './public/onboarding-tasks.js';
import {installEmployeeAttachments} from './employee-attachments.js';
import {originalName,installDocumentUploads,installDocumentUploadSchema} from './document-uploads.js';
import {sendPrivateBytes} from './private-response.js';
import {installEmployeeDiscipline} from './employee-discipline.js';
import {installTuacPostings} from './tuac-postings.js';
import {installScheduleEmail} from './schedule-email.js';
import {installTrainingTracker} from './training-tracker.js';
import {createGoServiceOnboarding} from './go-service-onboarding.js';
import {saveDirectionSignature} from './onboarding/ethics-source.js';
import {ethicsSignatureExcerpt} from './onboarding/ethics-print.js';
import {tuacPrintCopy} from './onboarding/tuac-print.js';
import {generalSstPrintCopy} from './onboarding/sst-general-print.js';
import {letterDuplexCopy} from './onboarding/letter-print.js';
import {installSingleTrial} from './onboarding/single-trial.js';
import {installOnboarding,onboardingTitle} from './onboarding/routes.js';
import express from 'express';
import {randomUUID,createHash} from 'node:crypto';
import {jsPDF} from 'jspdf';
import {sstFileMime,sstDirectory} from './sst.js';
import {registerRows,effective,observationResult,isPractical} from './public/equipment-training-model.js';

const BASE='/api/employee-files',CATEGORIES=['general','sst','rh','payroll','medical'];
const LABELS={general:'Dossier général',sst:'Santé et sécurité',rh:'Ressources humaines',payroll:'Paie',medical:'Dossier médical'};
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const str=(v,max=2000)=>typeof v==='string'?v.trim().slice(0,max):'';
const hash=v=>createHash('sha256').update(v).digest('hex');
const json=v=>JSON.stringify(v);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const date=v=>{if(!v)return null;if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v)fail('Date invalide.');return v;};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const day=v=>v?new Date(v).toISOString().slice(0,10):null;
const intersects=(a,b)=>a.some(x=>b.includes(Number(x)));
const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){if(!e.status)console.error(JSON.stringify({event:'employee_files_error',code:e.code||e.name,at:String(e.stack||'').split('\n').slice(1,3)}));res.status(e.status||500).json({error:e.status?e.message:'Impossible de traiter le dossier. Réessayez sans fermer votre brouillon.'});}};

export const privacyBaseline={
  "status": "EFVP révisée le 14 novembre 2026 — constats techniques des 13 et 14 novembre; décisions organisationnelles et contractuelles restant à consigner.",
  "responsible": "Marc-André Benoit, copropriétaire et directeur général, responsable indiqué dans la politique publiée. Marc-Andre.benoit@sobeys.com · 450-773-7582. Consigner la consultation du responsable, toute délégation et la décision sur les risques résiduels.",
  "purpose": "Préparer les embauches, attribuer les documents nécessaires, conserver les pièces signées, permettre leur mise à jour et suivre les démarches SST. Le projet d’onglet Mesures disciplinaires doit préciser sa finalité, les champs nécessaires, les lecteurs autorisés et la durée de conservation avant sa mise en service.",
  "data": "Identifiant interne, matricule de paie, nom, poste, départements, documents attribués, réponses, signatures, provenance, échéances et historique. L’accueil TUAC recueille les coordonnées, la date de naissance, les renseignements d’emploi et la signature; son contenu peut révéler une affiliation syndicale. Les pièces SST peuvent contenir des renseignements sensibles. Les courriels proviennent des renseignements fournis.",
  "roles": "L’employé accède à son dossier. Les gérants accèdent au périmètre de leurs départements selon leurs permissions, avec un suivi limité pour les pièces réservées. Les responsabilités RH, paie, médicales et SST sont attribuées explicitement. La direction gère les accès. Vérifier les droits d’un compte révoqué et le refus entre deux départements lors des essais fictifs.",
  "providers": "Vercel héberge l’application. Supabase héberge la base du personnel et le coffre RH dans deux projets distincts. Resend traite les courriels d’accueil, leurs adresses, les liens de reprise et les événements de livraison. Google Calendar intervient dans la synchronisation des horaires autorisée par l’utilisateur. Render est l’ancien hébergeur; vérifier les copies et anciennes pièces encore conservées. GitHub héberge le code : le contrôle de l’historique accessible n’a confirmé aucun dossier d’employé ni secret actif; compléter la revue des images et artefacts.",
  "hosting": "Le domaine quartservice.igabenoit.com utilise Vercel. Les fonctions index et api/periodic du déploiement vérifié sont en yul1 (Montréal). La base quart-service-production et le coffre Dossiers employés IGA Extra Famille Benoit sont en ca-central-1 (Canada Central); le coffre utilise le schéma employee_files_private. La liaison TLS au coffre a été vérifiée lors du diagnostic antérieur en production. L’emplacement des journaux, sauvegardes, services de soutien et sous-traitants doit être documenté séparément, y compris les traitements hors Québec. La restauration du coffre RH et de ses pièces reste à démontrer.",
  "retention": "Établir pour chaque catégorie le besoin, le délai, le point de départ, les obligations applicables et les suspensions en cas de litige. Les PDF signés ne sont pas purgés automatiquement. Relever les durées des journaux, des courriels et des sauvegardes auprès des fournisseurs. La fin d’emploi ne déclenche pas à elle seule la suppression du dossier.",
  "destruction": "Documenter qui autorise et exécute la destruction, le traitement des copies téléchargées, des anciennes données Render et des sauvegardes, et la preuve de réalisation. Les originaux, les politiques et leurs confirmations sont historisés. Définir une procédure compatible avec l’intégrité des pièces et les obligations de conservation, puis vérifier son résultat.",
  "security": "HTTPS et contrôles d’accès serveur aux dossiers et originaux. Le coffre privé compte 14 tables : aucune lecture directe effective par les rôles clients anon et authenticated lors du contrôle. La sécurité repose aussi sur les rôles serveur et leur périmètre. Les réponses RH authentifiées prévoient private, no-store; vérifier les réponses réelles d’une session fictive. La direction utilise les clés d’accès; les autres parcours conservent leurs modes de connexion. Le lien d’accueil est un accès à protéger et à révoquer s’il est divulgué. Vérifier le chemin de recherche de la fonction signalée par le conseiller Supabase.",
  "operations": "Les liens individuels d’accueil et le formulaire TUAC sont actifs. Resend est configuré en production; les rappels contiennent le lien individuel et les avis renvoient au portail. Les essais de fichiers précédents ont utilisé des dossiers fictifs en préversion. Confirmer un dépôt fictif via le domaine de production, sa relecture en base et une restauration isolée avec comparaison SHA-256. Les contrôles automatisés ne constituent pas une approbation de l’EFVP.",
  "confirmation": "Consigner l’EFVP du projet de développement/refonte (article 3.3) et l’analyse préalable des traitements hors Québec visés à l’article 17, ainsi que les ententes applicables, dont celles visées à l’article 18.3. Vérifier en priorité le contrat Vercel pour l’affiliation syndicale révélée par le TUAC déjà actif et les autres catégories sensibles : son avenant public comporte une restriction à leur sujet. Documenter la nécessité des champs, les droits, la conservation, la restauration du coffre, les lieux des copies et journaux, et la décision du responsable. Cette révision corrige les faits d’hébergement et ne constate aucune validation juridique encore absente du dossier.",
  "sources": [
    "https://www.legisquebec.gouv.qc.ca/fr/document/lc/P-39.1",
    "https://www.cai.gouv.qc.ca/uploads/pdfs/CAI_GU_EFVP.pdf",
    "https://vercel.com/legal/dpa",
    "https://supabase.com/docs/guides/platform/backups",
    "https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable",
    "https://www.cai.gouv.qc.ca/protection-renseignements-personnels/information-entreprises-privees/incidents-confidentialite-mesures-securite-entreprises"
  ]
};

export async function installEmployeeFiles(app,sourcePool,{managerAccess,employeePortal,sstService,syncTraining=async()=>{},vaultPool=null,trialPool=null,storageStatus={ready:false}}){
 const pool=vaultPool;
 if(pool && !process.env.VERCEL)await pool.query(`CREATE TABLE IF NOT EXISTS employee_file_grants(account_id BIGINT NOT NULL ,role TEXT NOT NULL,departments JSONB NOT NULL DEFAULT '[]',all_departments BOOLEAN NOT NULL DEFAULT FALSE,actor JSONB NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(account_id,role));
 CREATE TABLE IF NOT EXISTS employee_file_templates(id UUID PRIMARY KEY,family_id UUID NOT NULL,version INTEGER NOT NULL,title TEXT NOT NULL,category TEXT NOT NULL,body TEXT NOT NULL,fields JSONB NOT NULL,departments JSONB NOT NULL,jobs JSONB NOT NULL,manager_assignable BOOLEAN NOT NULL,published BOOLEAN NOT NULL,actor JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),UNIQUE(family_id,version));
 CREATE TABLE IF NOT EXISTS employee_file_assignments(id UUID PRIMARY KEY,employee_key TEXT NOT NULL,template_id UUID NOT NULL REFERENCES employee_file_templates(id),workflow TEXT NOT NULL,due_date DATE,status TEXT NOT NULL DEFAULT 'missing',draft JSONB NOT NULL DEFAULT '{}',version INTEGER NOT NULL DEFAULT 1,actor JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
 CREATE TABLE IF NOT EXISTS employee_file_originals(id UUID PRIMARY KEY,employee_key TEXT NOT NULL,category TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,sha256 TEXT NOT NULL,data BYTEA,sst_document_id UUID ,provenance TEXT NOT NULL,document_date DATE,signature_kind TEXT NOT NULL,actor JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),CHECK((data IS NULL)<>(sst_document_id IS NULL)),UNIQUE(employee_key,category,sha256));
 CREATE TABLE IF NOT EXISTS employee_file_links(id UUID PRIMARY KEY,assignment_id UUID NOT NULL REFERENCES employee_file_assignments(id),original_id UUID NOT NULL REFERENCES employee_file_originals(id),reason TEXT NOT NULL DEFAULT '',actor JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
 CREATE TABLE IF NOT EXISTS employee_file_events(id BIGSERIAL PRIMARY KEY,assignment_id UUID REFERENCES employee_file_assignments(id),action TEXT NOT NULL,actor JSONB NOT NULL,data JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
 CREATE TABLE IF NOT EXISTS employee_file_campaigns(id UUID PRIMARY KEY,title TEXT NOT NULL,selection JSONB NOT NULL,actor JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
 CREATE TABLE IF NOT EXISTS employee_file_privacy(id BIGSERIAL PRIMARY KEY,data JSONB NOT NULL,actor JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
 CREATE TABLE IF NOT EXISTS employee_file_policies(id BIGSERIAL PRIMARY KEY,text TEXT NOT NULL,actor JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
 CREATE TABLE IF NOT EXISTS employee_file_acknowledgements(person_id BIGINT NOT NULL ,policy_id BIGINT NOT NULL REFERENCES employee_file_policies(id),actor JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(person_id,policy_id));
 CREATE TABLE IF NOT EXISTS employee_file_privacy_incidents(id UUID PRIMARY KEY,data JSONB NOT NULL,actor JSONB NOT NULL,supersedes UUID UNIQUE REFERENCES employee_file_privacy_incidents(id),created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
 CREATE INDEX IF NOT EXISTS employee_file_employee ON employee_file_assignments(employee_key);
 CREATE OR REPLACE FUNCTION employee_file_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Employee file history is append-only'; END $$;`);
 if(pool && !process.env.VERCEL)for(const table of ['employee_file_originals','employee_file_links','employee_file_events','employee_file_templates','employee_file_privacy','employee_file_campaigns','employee_file_policies','employee_file_acknowledgements','employee_file_privacy_incidents'])await pool.query(`DROP TRIGGER IF EXISTS employee_file_immutable_trigger ON ${table}; CREATE TRIGGER employee_file_immutable_trigger BEFORE UPDATE OR DELETE ON ${table} FOR EACH ROW EXECUTE FUNCTION employee_file_immutable();`);
 if(pool && !process.env.VERCEL)await installDocumentUploadSchema(pool);
 if(pool && !process.env.VERCEL && !storageStatus.synthetic)await pool.query(`REVOKE ALL ON SCHEMA employee_files_private FROM PUBLIC; DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON SCHEMA employee_files_private FROM anon; END IF; IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON SCHEMA employee_files_private FROM authenticated; END IF; END $$;`);
 // Mount only after schema initialization succeeds, so startup can safely retry
 // in consultation-only mode without leaving a partially initialized router.
 const trialReminders=trialPool ? await installSingleTrial(app,trialPool,{managerAccess,wrap,date}) : undefined;
 app.use(BASE,(req,res,next)=>{if(pool||req.method==='GET'&&req.path.startsWith('/training/')||req.path==='/direction-signature'||['/state','/policy','/privacy','/training','/legacy','/access','/reconcile'].includes(req.path)&&(['GET'].includes(req.method)||req.path==='/reconcile'))return next();res.status(503).json({error:storageStatus.message||'Connectez le coffre documentaire canadien avant toute saisie.'});});
 const transaction=async fn=>{const db=await pool.connect();try{await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(835109)');const r=await fn(db);await db.query('COMMIT');return r;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}};
 const event=(db,a,action,data,id=null)=>db.query('INSERT INTO employee_file_events(assignment_id,action,actor,data) VALUES($1,$2,$3,$4)',[id,action,json(a.audit),json(data)]);
 async function directory(){
  const db=sourcePool;
  const dir=await sstDirectory(db),people=(await db.query('SELECT id,service_employee_id,portal_person_id,employee_code,active FROM schedule_store_people')).rows;
  const root=p=>{const seen=new Set();while(p?.portal_person_id&&!seen.has(String(p.id))){seen.add(String(p.id));p=people.find(x=>String(x.id)===String(p.portal_person_id));}return p;};
  const codes=new Map();
  for(const e of dir.employees){const candidates=people.filter(p=>e.key==='service:'+p.service_employee_id||e.key==='store:'+p.id).map(root).filter(Boolean),roots=[...new Map(candidates.map(p=>[String(p.id),p])).values()];e.personId=roots.length===1?Number(roots[0].id):null;e.matricule=roots.length===1?roots[0].employee_code:null;e.issue=roots.length>1?'Plusieurs fiches correspondent : rapprochement à vérifier':!/^\d{6}$/.test(e.matricule||'')?'Matricule manquant : à attribuer dans la liste du personnel':'';if(e.matricule)codes.set(e.matricule,[...(codes.get(e.matricule)||[]),e]);}
  for(const matches of codes.values())if(matches.length>1)for(const e of matches)e.issue='Matricule ambigu : plusieurs fiches correspondent';
  return dir;
 }
 const identity=async req=>{
  const mode=req.query.view||'gestion';let manager=null,employee=null;
  if(mode!=='employe')manager=await managerAccess.identity(req);
  if(!manager)employee=await employeePortal.identity(req);
  if(!manager&&!employee)fail('Connectez-vous avec votre accès habituel.',401);
  const grants=pool&&manager?.kind==='account'?(await pool.query('SELECT role,departments,all_departments FROM employee_file_grants WHERE account_id=$1',[manager.id])).rows:[];
  const admin=manager?.kind==='admin',views=manager?['gerant',...(admin||grants.some(g=>['rh','payroll','medical'].includes(g.role))?['direction']:[]),...(admin||grants.some(g=>g.role==='sst')?['sst']:[])]:['employe'];
  const view=mode==='gestion'?(views.includes('direction')?'direction':views[0]):mode;if(!views.includes(view))fail('Cette vue n’est pas autorisée pour ce compte.',403);
  return {view,views,admin,manager,employee,grants,audit:manager?{kind:manager.kind,id:manager.id||null,name:manager.name}:{kind:'employee',id:Number(employee.id),name:employee.name}};
 };
 const auth=async(req,res,next)=>{try{req.ef=await identity(req);res.set({'Cache-Control':'no-store, private','Pragma':'no-cache'});if(req.ef.view==='employe'&&!['/state','/policy-ack'].some(p=>req.path===BASE+p)){const p=await publishedPolicy();if(!p&&req.method!=='GET')fail('La politique de confidentialité doit être approuvée avant la saisie dans votre dossier.',428);if(p&&!(await pool.query('SELECT person_id FROM employee_file_acknowledgements WHERE person_id=$1 AND policy_id=$2',[req.ef.employee.id,p.id])).rows.length)fail('Prenez connaissance de la politique de confidentialité avant de poursuivre.',428);}next();}catch(e){res.status(e.status||503).json({error:e.status?e.message:'Accès temporairement indisponible.'});}};
 const origin=(req,res,next)=>{if(req.get('origin')!==`${req.protocol}://${req.get('host')}`||req.get('x-employee-files')!=='1')return res.status(403).json({error:'Rechargez le portail avant de réessayer.'});next();};
 const scope=(g,e)=>g.all_departments||intersects(g.departments,e.departments);
 const visible=(a,e)=>a.view==='employe'?e.personId===Number(a.employee.id)&&e.active:a.admin?true:a.view==='gerant'?intersects(a.manager.departments,e.departments):a.grants.some(g=>(a.view==='sst'?g.role==='sst':['rh','payroll','medical'].includes(g.role))&&scope(g,e));
 const content=(a,e,category,{onboardingKind}={})=>{
  if(category==='payroll')return onboardingKind==='cheque'&&visible(a,e)&&a.view==='direction'&&(a.admin||a.grants.some(g=>g.role==='payroll'&&scope(g,e)));
  if(!visible(a,e))return false;
  if(category==='medical')return a.view==='employe'||a.view==='direction'&&(a.admin||a.grants.some(g=>g.role==='medical'&&scope(g,e)));
  if(a.view==='employe')return true;if(a.view==='sst')return category==='sst';if(a.view==='gerant')return ['general','sst'].includes(category);if(a.admin)return true;
  return a.grants.some(g=>scope(g,e)&&(g.role===category||(g.role==='rh'&&['general','rh','sst'].includes(category))));
 };
 const templateAllowed=(a,t,e)=>a.view!=='employe'&&a.view!=='sst'&&content(a,e,t.category)&&(a.view!=='gerant'||t.manager_assignable&&['general','sst'].includes(t.category));
 const person=(a,dir,key)=>{const e=dir.employees.find(e=>e.key===key);if(!e||!visible(a,e))fail('Dossier inaccessible.',404);return e;};
 const manage=a=>{if(!a.admin||a.view!=='direction')fail('Cette opération est réservée à la direction.',403);};
 const templates=async(db=pool)=>(await db.query('SELECT * FROM employee_file_templates ORDER BY created_at DESC')).rows;
 const latest=rows=>rows.filter(t=>!rows.some(n=>n.family_id===t.family_id&&n.version>t.version));
 const applies=(t,e)=>(!t.departments.length||intersects(t.departments,e.departments))&&(!t.jobs.length||t.jobs.some(j=>j.toLocaleLowerCase('fr-CA')===(e.jobTitle||'').toLocaleLowerCase('fr-CA')));
 const publicEmployee=e=>({key:e.key,name:e.name,active:e.active,removedFromList:!!e.removedFromList,departments:e.departments,jobTitle:e.jobTitle,source:e.source,matriculeStatus:e.issue||'Rapproché par matricule',issue:e.issue});
 async function assignment(a,id,dir,db=pool,needsContent=true){if(!uuid(id))fail('Document inaccessible.',404);const row=(await db.query('SELECT a.*,a.due_date::text AS due_date,t.title,t.category,t.body,t.fields,t.family_id,t.version AS template_version FROM employee_file_assignments a JOIN employee_file_templates t ON t.id=a.template_id WHERE a.id=$1',[id])).rows[0];if(!row)fail('Document inaccessible.',404);const e=person(a,dir,row.employee_key);if(a.view==='sst'&&row.category!=='sst'||needsContent&&!content(a,e,row.category))fail('Seul le statut de cette pièce est accessible.',403);return {row,e};}
 async function originals(id,db=pool){return (await db.query('SELECT l.id AS link_id,l.reason,l.created_at AS linked_at,o.id,o.name,o.mime,o.size,o.sha256,o.provenance,o.document_date::text AS document_date,o.signature_kind,o.actor,o.created_at,o.sst_document_id FROM employee_file_links l JOIN employee_file_originals o ON o.id=l.original_id WHERE l.assignment_id=$1 ORDER BY l.created_at,l.id',[id])).rows;}
 async function state(a){
  const dir=await directory(),employees=dir.employees.filter(e=>visible(a,e)),byKey=new Map(employees.map(e=>[e.key,e]));
  if(pool&&a.view!=='sst')await goService.sync(employees,dir);
  const receivedDocuments=[];
  if(trialPool && a.admin && a.view==='direction'){
   const owner=process.env.EMPLOYEE_TRIAL_DIRECTORY_KEY;
   if(byKey.has(owner)){
    const signed=await trialPool.query("SELECT kind,original_id FROM onboarding_docs WHERE employee_key='trial:unique' AND original_id IS NOT NULL");
    for(const doc of signed.rows)receivedDocuments.push({key:owner,title:onboardingTitle(doc.kind),originalId:doc.original_id});
   }
  }
  if(!pool)return {receivedDocuments,storage:storageStatus,view:a.view,views:a.views,identity:a.audit,canManage:a.admin&&a.view==='direction',invitationsEnabled:false,sensitiveCollectionEnabled:false,policyVersion:null,policyAcknowledged:true,employees:employees.map(publicEmployee),departments:dir.departments.filter(d=>a.admin||employees.some(e=>e.departments.includes(d.id))),assignments:[],missing:[],templates:[],exceptions:a.view==='direction'?employees.filter(e=>e.issue).map(publicEmployee):[]};
  const removals=(await pool.query("SELECT DISTINCT ON (data->>'employeeKey') data->>'employeeKey' AS key,action FROM employee_file_events WHERE action IN ('employee.list.removed','employee.list.restored') AND data->>'employeeKey'=ANY($1::text[]) ORDER BY data->>'employeeKey',id DESC",[employees.map(e=>e.key)])).rows;
  for(const row of removals){const employee=byKey.get(row.key);if(employee)employee.removedFromList=row.action==='employee.list.removed';}
  const allTemplates=await templates(),rows=(await pool.query('SELECT a.id,a.employee_key,a.template_id,a.workflow,a.due_date,a.status,a.version FROM employee_file_assignments a ORDER BY a.created_at DESC')).rows;
  const assignments=rows.filter(r=>byKey.has(r.employee_key)).flatMap(r=>{const t=allTemplates.find(t=>t.id===r.template_id),e=byKey.get(r.employee_key);if(a.view==='sst'&&t.category!=='sst')return [];const access=content(a,e,t.category);return [{...r,title:access?t.title:LABELS[t.category],category:t.category,access,template_id:access?r.template_id:null,due_date:day(r.due_date)}];});
  const selectedTemplates=latest(allTemplates).filter(t=>employees.some(e=>templateAllowed(a,t,e))||a.admin&&a.view==='direction').map(t=>({...t,actor:undefined}));
  const published=latest(allTemplates).filter(t=>t.published);
  const missing=employees.flatMap(e=>published.filter(t=>applies(t,e)&&(!assignments.some(a=>a.employee_key===e.key&&allTemplates.find(t=>t.id===a.template_id)?.family_id===t.family_id))&&(a.view!=='sst'||t.category==='sst')).filter(t=>content(a,e,t.category)).map(t=>({employee_key:e.key,template_id:t.id,title:t.title,category:t.category,canAssign:templateAllowed(a,t,e)})));
  const deps=dir.departments.filter(d=>a.admin||employees.some(e=>e.departments.includes(d.id)));
  const policy=await publishedPolicy(),policyAcknowledged=a.view!=='employe'||!policy||!!(await pool.query('SELECT person_id FROM employee_file_acknowledgements WHERE person_id=$1 AND policy_id=$2',[a.employee.id,policy.id])).rows.length;
  const onboarding={};
  if(['gerant','direction'].includes(a.view)){
   const hires=(await sourcePool.query("SELECT 'store:'||id AS key FROM schedule_store_people WHERE onboarding_new AND service_employee_id IS NULL UNION ALL SELECT 'service:'||id FROM schedule_employees WHERE onboarding_new")).rows;
   for(const h of hires)if(byKey.has(h.key))onboarding[h.key]={invited:null,total:0,done:0};
   const cases=(await pool.query('SELECT c.employee_key,c.invited_at,c.activity,c.due,c.completed_at,d.kind,d.original_id,d.draft FROM onboarding_cases c LEFT JOIN onboarding_docs d USING(employee_key)')).rows;
   for(const r of cases){
    if(!byKey.has(r.employee_key))continue;
    const entry=onboarding[r.employee_key]??={total:0,done:0};entry.invited=r.invited_at;
    if(r.kind){
     const task=onboardingTasks([{kind:r.kind,original_id:r.original_id,...workflowState(r)}],a.view);
     entry.needsDirection=!!entry.needsDirection||task.mine.length>0;
     entry.awaitsEmployee=!!entry.awaitsEmployee||task.employee.length>0;
     entry.total++;
     if(r.original_id){
      entry.done++;
      if(content(a,byKey.get(r.employee_key),r.kind==='cheque'?'payroll':r.kind==='urgence'?'medical':'rh',{onboardingKind:r.kind}))receivedDocuments.push({key:r.employee_key,title:onboardingTitle(r.kind),originalId:r.original_id,...(r.kind==='cheque'?{kind:'cheque'}:{})});
     }
    }
   }
  }
  return {receivedDocuments,onboarding,storage:storageStatus,view:a.view,views:a.views,identity:a.audit,canManage:a.admin&&a.view==='direction',invitationsEnabled:false,sensitiveCollectionEnabled:false,policyVersion:policy?.id||null,policyAcknowledged,employees:employees.map(publicEmployee),departments:deps,assignments,missing,templates:selectedTemplates,exceptions:a.view==='direction'?employees.filter(e=>e.issue).map(publicEmployee):[]};
 }
 app.post(BASE+'/employees/:key/list-visibility',auth,origin,wrap(async(req,res)=>{
  manage(req.ef);if(!pool)fail('Stockage des dossiers indisponible.',503);
  const employee=person(req.ef,await directory(),req.params.key),body=req.body||{};
  if(typeof body.removed!=='boolean'||body.confirmed!==true)fail('Confirmez le retrait ou la restauration.');
  if(body.removed&&employee.active)fail('Seul un employé inactif peut être supprimé de la liste.',409);
  await event(pool,req.ef,body.removed?'employee.list.removed':'employee.list.restored',{employeeKey:employee.key});
  res.json({ok:true,removed:body.removed});
 }));
 app.post(BASE+'/direction-signature',auth,origin,wrap(async(req,res)=>{
  manage(req.ef);
  await saveDirectionSignature(req.body?.strokes,req.ef.audit);
  res.json({ok:true});
 }));
 const goService=createGoServiceOnboarding({pool,sourcePool,directory,transaction});
 const reminders=await installOnboarding(app,{pool,sourcePool,auth,origin,wrap,transaction,directory,person,content,saveOriginal,publishedPolicy,date,synthetic:storageStatus.synthetic,event,goService});
 await installEmployeeDiscipline(app,{pool,auth,origin,wrap,transaction,directory,person,event,date});
 await installTuacPostings(app,{pool,auth,origin,wrap,transaction,directory});
 await installTrainingTracker(app,{pool,sourcePool,auth,origin,wrap,transaction,directory,date});
 app.get(BASE+'/go-service/:key',auth,wrap(async(req,res)=>{
  const e=person(req.ef,await directory(),req.params.key);
  if(!content(req.ef,e,'general'))fail('Formation inaccessible.',403);
  res.json(await goService.read(e,{manager:req.ef.view!=='employe',canSend:req.ef.admin&&req.ef.view==='direction'}));
 }));
 installEmployeeAttachments(app,{pool,auth,origin,wrap,transaction,directory,person,saveOriginal,event});
 installScheduleEmail(app,{pool,sourcePool,auth,origin,wrap,transaction,directory});
 app.get(BASE+'/state',auth,wrap(async(req,res)=>res.json(await state(req.ef))));
 app.post(BASE+'/invitations',auth,origin,(_req,res)=>res.status(409).json({error:'Les invitations réelles sont désactivées. Aucun message n’a été envoyé.'}));
 app.get(BASE+'/assignments/:id',auth,wrap(async(req,res)=>{const {row}=await assignment(req.ef,req.params.id,await directory());const history=(await pool.query('SELECT action,actor,created_at,data FROM employee_file_events WHERE assignment_id=$1 ORDER BY id',[row.id])).rows;res.json({assignment:row,originals:await originals(row.id),history});}));
 app.post(BASE+'/templates',auth,origin,wrap(async(req,res)=>{manage(req.ef);const b=req.body||{},title=str(b.title,180),body=str(b.body,12000),fields=b.fields;
  if(['payroll','medical'].includes(b.category)&&b.published===true)fail('La collecte bancaire, fiscale et médicale reste désactivée. Conservez ce modèle en brouillon.',409);
  if(!title||!CATEGORIES.includes(b.category)||!Array.isArray(fields)||fields.length>40||fields.some(f=>!str(f.label,160)||!['text','textarea','date','checkbox'].includes(f.type)||typeof f.required!=='boolean'))fail('Vérifiez le titre, la catégorie et les champs du modèle.');
  const dir=await directory(),deps=Array.isArray(b.departments)?[...new Set(b.departments.map(Number))]:[];if(deps.some(id=>!dir.departments.some(d=>d.id===id)))fail('Département inconnu.');
  const result=await transaction(async db=>{const prior=b.previousId?(await templates(db)).find(t=>t.id===b.previousId):null;if(b.previousId&&!prior)fail('Version précédente introuvable.');if(prior&&(await templates(db)).some(t=>t.family_id===prior.family_id&&t.version>prior.version))fail('Une nouvelle version existe déjà.',409);
   const id=randomUUID();await db.query('INSERT INTO employee_file_templates(id,family_id,version,title,category,body,fields,departments,jobs,manager_assignable,published,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',[id,prior?.family_id||id,(prior?.version||0)+1,title,b.category,body,json(fields.map((f,i)=>({id:'f'+i,label:str(f.label,160),type:f.type,required:f.required}))),json(deps),json(Array.isArray(b.jobs)?b.jobs.map(j=>str(j,100)).filter(Boolean).slice(0,30):[]),b.managerAssignable===true&&['general','sst'].includes(b.category),b.published===true,json(req.ef.audit)]);await event(db,req.ef,'template.created',{id,title,category:b.category});return id;});res.status(201).json({id:result});
 }));
 async function selection(a,b,db=pool){const dir=await directory(),all=await templates(db),selected=all.filter(t=>Array.isArray(b.templateIds)&&b.templateIds.includes(t.id));if(!selected.length||selected.length!==(new Set(b.templateIds)).size||selected.some(t=>!t.published||!latest(all).includes(t)))fail('Choisissez des modèles publiés à jour.');
  const keys=Array.isArray(b.employeeKeys)?[...new Set(b.employeeKeys)]:[];if(!keys.length||keys.length>1000)fail('Sélectionnez les destinataires.');
  const due=date(b.dueDate),workflow=['new','update'].includes(b.workflow)?b.workflow:'update',items=[],excluded=[];
  const existing=(await db.query('SELECT a.id,a.employee_key,t.family_id,a.status FROM employee_file_assignments a JOIN employee_file_templates t ON t.id=a.template_id')).rows;
  for(const key of keys){const e=person(a,dir,key);if(!e.active||e.issue){excluded.push({key,name:e.name,reason:e.issue||'Employé inactif'});continue;}for(const t of selected){if(!templateAllowed(a,t,e))fail('Un document ou destinataire dépasse vos autorisations.',403);if(!applies(t,e)){excluded.push({key,name:e.name,title:t.title,reason:'Modèle non applicable au poste ou département'});continue;}const prior=existing.find(r=>r.employee_key===key&&r.family_id===t.family_id&&r.status!=='superseded');if(prior){excluded.push({key,name:e.name,title:t.title,reason:'Déjà au dossier : '+prior.status});continue;}items.push({employeeKey:key,name:e.name,templateId:t.id,title:t.title,dueDate:due,workflow});}}
  const token=hash(json({items,excluded,actor:a.audit,view:a.view}));return {items,excluded,token,invitationsEnabled:false};}
 app.post(BASE+'/campaigns/preview',auth,origin,wrap(async(req,res)=>res.json(await selection(req.ef,req.body||{}))));
 app.post(BASE+'/campaigns',auth,origin,wrap(async(req,res)=>{const result=await transaction(async db=>{const preview=await selection(req.ef,req.body||{},db);if(preview.token!==req.body.token)fail('La sélection a changé. Refaites l’aperçu.',409);if(!preview.items.length)fail('Aucun document à attribuer.');const id=randomUUID();for(const item of preview.items){const aid=randomUUID();await db.query('INSERT INTO employee_file_assignments(id,employee_key,template_id,workflow,due_date,actor) VALUES($1,$2,$3,$4,$5,$6)',[aid,item.employeeKey,item.templateId,item.workflow,item.dueDate,json(req.ef.audit)]);await event(db,req.ef,'assigned',{campaignId:id,templateId:item.templateId},aid);}await db.query('INSERT INTO employee_file_campaigns(id,title,selection,actor) VALUES($1,$2,$3,$4)',[id,str(req.body.title,180)||'Mise à jour des dossiers',json(preview),json(req.ef.audit)]);return {id,assigned:preview.items.length,sent:0};});res.status(201).json(result);}));
 app.post(BASE+'/assignments/:id/draft',auth,origin,wrap(async(req,res)=>{const dir=await directory();const result=await transaction(async db=>{const {row}=await assignment(req.ef,req.params.id,dir,db);if(req.ef.view!=='employe')fail('Seul l’employé remplit son formulaire.',403);if(!['missing','draft'].includes(row.status))fail('Ce document est déjà finalisé. Demandez une nouvelle version.',409);if(row.version!==req.body.version)fail('Le brouillon a changé. Rechargez-le.',409);const answers=validateAnswers(row.fields,req.body.answers,false);await db.query("UPDATE employee_file_assignments SET draft=$1,status='draft',version=version+1,updated_at=clock_timestamp() WHERE id=$2",[json(answers),row.id]);await event(db,req.ef,'draft.saved',{answers},row.id);return {version:row.version+1};});res.json(result);}));
 function validateAnswers(fields,answers,required){if(!answers||typeof answers!=='object'||Array.isArray(answers))fail('Réponses invalides.');const result={};for(const f of fields){const v=f.type==='checkbox'?answers[f.id]===true:str(answers[f.id],6000);if(required&&f.required&&!v)fail('Complétez : '+f.label);if(f.type==='date'&&v)date(v);result[f.id]=v;}return result;}
 async function saveOriginal(db,a,e,category,bytes,metadata){
  const sha=hash(bytes),prior=(await db.query('SELECT * FROM employee_file_originals WHERE employee_key=$1 AND category=$2 AND sha256=$3',[e.key,category,sha])).rows[0];if(prior)return prior;
  const id=randomUUID();let sstId=metadata.sstId||null;

  return (await db.query('INSERT INTO employee_file_originals(id,employee_key,category,name,mime,size,sha256,data,sst_document_id,provenance,document_date,signature_kind,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id,name,mime,size,sha256,created_at',[id,e.key,category,metadata.name,metadata.mime,bytes.length,sha,sstId?null:bytes,sstId,metadata.provenance,metadata.documentDate,metadata.signatureKind,json(a.audit)])).rows[0];
 }
 async function link(db,a,row,original,reason,status){await db.query('INSERT INTO employee_file_links(id,assignment_id,original_id,reason,actor) VALUES($1,$2,$3,$4,$5)',[randomUUID(),row.id,original.id,reason,json(a.audit)]);await db.query('UPDATE employee_file_assignments SET status=$1,version=version+1,updated_at=clock_timestamp() WHERE id=$2',[status,row.id]);await event(db,a,'original.linked',{originalId:original.id,sha256:original.sha256,reason,status},row.id);}
 app.post(BASE+'/assignments/:id/sign',auth,origin,wrap(async(req,res)=>{const dir=await directory();const result=await transaction(async db=>{const {row,e}=await assignment(req.ef,req.params.id,dir,db);if(req.ef.view!=='employe')fail('La signature doit être confirmée par l’employé connecté.',403);if(!['missing','draft'].includes(row.status)||row.version!==req.body.version)fail('Ce document a changé ou est déjà signé.',409);if(req.body.confirmed!==true||str(req.body.name,180)!==e.name)fail('Confirmez votre texte et saisissez votre nom tel qu’affiché.');const answers=validateAnswers(row.fields,req.body.answers,true),stamp=(await db.query('SELECT clock_timestamp() AS now')).rows[0].now;
   const pdf=new jsPDF(),lines=[row.title,'IGA Extra Famille Benoit',e.name,'Modèle · version '+row.template_version,'',row.body,'',...row.fields.flatMap(f=>[f.label,String(answers[f.id]===true?'Oui':answers[f.id]===false?'Non':answers[f.id]),'']),'Confirmation personnelle : '+e.name,'Je confirme avoir relu et approuvé les renseignements ci-dessus.','Horodatage serveur (UTC) : '+new Date(stamp).toISOString(),'Identifiant de la fiche : '+row.id];let y=18;pdf.setFontSize(11);for(const line of lines){for(const part of pdf.splitTextToSize(line,175)){if(y>276){pdf.addPage();y=18;}pdf.text(part,18,y);y+=6;}}const bytes=Buffer.from(pdf.output('arraybuffer'));
   const original=await saveOriginal(db,req.ef,e,row.category,bytes,{name:row.title+'.pdf',mime:'application/pdf',provenance:'Formulaire confirmé personnellement dans le portail',documentDate:today(),signatureKind:'portal_confirmation'});await db.query('UPDATE employee_file_assignments SET draft=$1 WHERE id=$2',[json(answers),row.id]);await link(db,req.ef,row,original,'Confirmation personnelle','signed');await event(db,req.ef,'signed',{answers,templateId:row.template_id,confirmedText:'Je confirme avoir relu et approuvé les renseignements ci-dessus.',serverTimestamp:stamp,originalId:original.id},row.id);return {id:original.id};});res.status(201).json(result);}));
 function originalOptions(req) {
   const documentDate=date(req.query.documentDate),provenance=str(req.query.provenance);
   if(documentDate && documentDate>today()) fail('La date du document ne peut pas être future.');
   if(!provenance) fail('Indiquez la provenance de la pièce.');
   return {documentDate,provenance,reason:str(req.query.reason),version:Number(req.query.version),signed:req.query.signed==='true'};
 }
 async function authorizeOriginal(db,req) {
   return assignment(req.ef,req.params.id,await directory(),db);
 }
 async function fileOriginal(db,req,{row,e},bytes,name,metadata) {
   if(row.version!==metadata.version) fail('Ce dossier a changé. Rechargez-le.',409);
   const prior=await originals(row.id,db);
   if(prior.length && !metadata.reason) fail('Indiquez le motif de la nouvelle pièce; l’original reste conservé.');
   const original=await saveOriginal(db,req.ef,e,row.category,bytes,{name,mime:sstFileMime(bytes,name),
     documentDate:metadata.documentDate,provenance:metadata.provenance,signatureKind:metadata.signed?'paper_declared':'supporting'});
   await link(db,req.ef,row,original,metadata.reason,'review');
   return original.id;
 }
 const originalPath=BASE+'/assignments/:id/originals';
 if(pool) installDocumentUploads(app,{path:originalPath,auth,origin,wrap,transaction,pool,
   owner:req=>JSON.stringify([req.ef.audit.kind,req.ef.audit.id,req.ef.view]),target:req=>req.params.id,
   options:originalOptions,authorize:authorizeOriginal,save:fileOriginal});
 app.post(originalPath,auth,origin,express.raw({type:'application/octet-stream',limit:'12mb'}),wrap(async(req,res)=>{
   const bytes=req.body;
   if(!Buffer.isBuffer(bytes)||!bytes.length) fail('Choisissez un fichier non vide.');
   const name=originalName(req,'');
   const metadata=originalOptions(req);
   const id=await transaction(async db=>fileOriginal(db,req,await authorizeOriginal(db,req),bytes,name,metadata));
   res.status(201).json({id});
 }));
 app.post(BASE+'/assignments/:id/review',auth,origin,wrap(async(req,res)=>{const dir=await directory();await transaction(async db=>{const {row}=await assignment(req.ef,req.params.id,dir,db);if(['employe','sst'].includes(req.ef.view))fail('Révision réservée au responsable autorisé.',403);if(row.version!==req.body.version)fail('La fiche a changé.',409);const reason=str(req.body.reason);if(!reason||!['filed','review'].includes(req.body.status)||!(await originals(row.id,db)).length)fail('Indiquez le résultat et le motif de la vérification.');await db.query('UPDATE employee_file_assignments SET status=$1,version=version+1,updated_at=clock_timestamp() WHERE id=$2',[req.body.status,row.id]);await event(db,req.ef,'reviewed',{status:req.body.status,reason},row.id);});res.json({ok:true});}));
 app.post(BASE+'/assignments/:id/renew',auth,origin,wrap(async(req,res)=>{const dir=await directory();const id=await transaction(async db=>{const {row,e}=await assignment(req.ef,req.params.id,dir,db);const ts=await templates(db),t=latest(ts).find(t=>t.family_id===row.family_id);if(!t?.published||!templateAllowed(req.ef,t,e))fail('Nouvelle attribution non autorisée.',403);if(row.version!==req.body.version||row.status==='superseded')fail('La fiche a changé.',409);const reason=str(req.body.reason);if(!reason)fail('Indiquez le motif de la mise à jour.');const id=randomUUID();await db.query('INSERT INTO employee_file_assignments(id,employee_key,template_id,workflow,due_date,actor) VALUES($1,$2,$3,$4,$5,$6)',[id,e.key,t.id,'update',date(req.body.dueDate),json(req.ef.audit)]);await db.query("UPDATE employee_file_assignments SET status='superseded',version=version+1 WHERE id=$1",[row.id]);await event(db,req.ef,'renewed',{newAssignmentId:id,reason},row.id);await event(db,req.ef,'assigned',{previousAssignmentId:row.id,reason},id);return id;});res.status(201).json({id});}));
 async function originalAccess(a,id){if(!uuid(id))fail('Pièce inaccessible.',404);const o=(await pool.query('SELECT * FROM employee_file_originals WHERE id=$1',[id])).rows[0];if(!o)fail('Pièce inaccessible.',404);const e=person(a,await directory(),o.employee_key);const onboardingKind=(await pool.query("SELECT kind FROM onboarding_docs WHERE original_id=$1 OR draft#>>'{_workflow,employeeOriginalId}'=$1::text",[id])).rows[0]?.kind;if(!content(a,e,o.category,{onboardingKind}))fail('Pièce inaccessible.',403);if(!(await pool.query("SELECT id FROM employee_file_links WHERE original_id=$1 UNION ALL SELECT original_id FROM onboarding_docs WHERE original_id=$1 OR draft#>>'{_workflow,employeeOriginalId}'=$1::text",[id])).rows.length)fail('Pièce inaccessible.',404);return o;}
 app.get(BASE+'/originals/:id',auth,wrap(async(req,res)=>{
  const o=await originalAccess(req.ef,req.params.id);
  let data=o.sst_document_id?(await sourcePool.query('SELECT data FROM sst_documents WHERE id=$1',[o.sst_document_id])).rows[0]?.data:o.data;
  if(!data)fail('Original indisponible.',404);
  const kind=(await pool.query("SELECT kind FROM onboarding_docs WHERE original_id=$1 OR draft#>>'{_workflow,employeeOriginalId}'=$1::text",[o.id])).rows[0]?.kind;
  let name=o.name;
  if(req.query.print){
   const render=req.query.print==='tuac-original'&&kind==='tuac'?tuacPrintCopy:
    req.query.print==='letter-duplex'&&kind==='urgence'?letterDuplexCopy:
    req.query.print==='sst-duplex'&&kind==='sst_general'?generalSstPrintCopy:null;
   if(!render)fail('Copie d’impression indisponible pour ce document.',400);
   try{data=await render(data);}catch(error){fail(error.message,422);}
   name=kind==='tuac'?'Adhésion TUAC 500 - Impression feuille originale.pdf':onboardingTitle(kind)+' - Impression recto verso.pdf';
  }
  if(req.query.pages){
   if(req.query.pages!=='signatures'||kind!=='ethique')fail('Extrait de signatures indisponible pour ce document.',400);
   data=await ethicsSignatureExcerpt(data);name='Code d’éthique - Pages de signature.pdf';
  }
  await event(pool,req.ef,'original.read',{originalId:o.id,...(req.query.pages?{pages:'signatures'}:{}),...(req.query.print?{print:req.query.print}:{})});
  res.set({'Content-Type':o.mime,'Content-Disposition':`${req.query.download?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`,'Content-Security-Policy':"sandbox; default-src 'none'; frame-ancestors 'self'",'X-Content-Type-Options':'nosniff','X-Frame-Options':'SAMEORIGIN',...(kind?{'X-Onboarding-Kind':kind}:{})});
  await sendPrivateBytes(res,data);
 }));
 app.get(BASE+'/legacy',auth,wrap(async(req,res)=>{manage(req.ef);const dir=await directory(),rows=(await sourcePool.query("SELECT d.id,d.name,d.created_at,r.id AS record_id,r.title,r.employee_key,r.event_date FROM sst_documents d JOIN sst_records r ON r.id=d.record_id WHERE r.kind='training' AND r.employee_key IS NOT NULL AND r.archived_at IS NULL AND d.archived_at IS NULL ORDER BY d.created_at DESC")).rows;res.json({candidates:rows.filter(r=>dir.employees.some(e=>e.key===r.employee_key)).map(r=>({...r,event_date:day(r.event_date)}))});}));
 app.post(BASE+'/assignments/:id/link-sst',auth,origin,wrap(async(req,res)=>{manage(req.ef);const dir=await directory();await transaction(async db=>{const {row,e}=await assignment(req.ef,req.params.id,dir,db);if(row.category!=='sst'||row.version!==req.body.version||!uuid(req.body.documentId)||req.body.confirmed!==true)fail('Confirmez la classification SST et la version de la fiche.');const d=(await sourcePool.query("SELECT d.*,r.event_date FROM sst_documents d JOIN sst_records r ON r.id=d.record_id WHERE d.id=$1 AND r.employee_key=$2 AND r.kind='training' AND d.archived_at IS NULL AND r.archived_at IS NULL",[req.body.documentId,e.key])).rows[0];if(!d)fail('Original SST introuvable pour cet employé.',404);const original=await saveOriginal(db,req.ef,e,'sst',Buffer.from(d.data),{sstId:d.id,name:d.name,mime:d.mime,documentDate:day(d.event_date),provenance:'Original du portail SST · '+d.id,signatureKind:'legacy_unverified'});await link(db,req.ef,row,original,'Pièce existante reliée, signature à examiner','review');});res.json({ok:true});}));
 async function trainingData(a){
  const dir=await directory(),allowed=dir.employees.filter(e=>visible(a,e)&&content(a,e,'sst'));
  const entries=JSON.parse(json((await sourcePool.query('SELECT * FROM sst_visible_training_entries ORDER BY created_at,id')).rows));
  const equipment=(await sourcePool.query("SELECT id,title,department_id FROM sst_records WHERE kind='equipment'")).rows;
  return {allowed,entries,equipment,departments:dir.departments};
 }
 app.get(BASE+'/training',auth,wrap(async(req,res)=>{
  await syncTraining();
  const {allowed,entries,equipment}=await trainingData(req.ef),live=effective(entries);
  const rows=registerRows(entries).filter(r=>allowed.some(e=>e.key===r.employeeKey)).map(r=>({...r,equipment:equipment.find(e=>e.id===r.equipmentId)?.title||'Équipement'}));
  for(const form of live.filter(e=>e.kind==='training_form'))for(const employeeKey of form.data.employeeKeys)for(const task of form.data.tasks){
   if(!allowed.some(e=>e.key===employeeKey))continue;
   let row=rows.find(r=>r.employeeKey===employeeKey&&r.equipmentId===form.equipment_id&&r.task===task);
   if(!row){row={employeeKey,equipmentId:form.equipment_id,equipment:equipment.find(e=>e.id===form.equipment_id)?.title||'Équipement',task,result:'À vérifier'};rows.push(row);}
   row.form=form;
  }
  const assignments=(await sourcePool.query('SELECT a.*,r.task,r.equipment_id,r.department_id,r.active AS rule_active FROM sst_training_assignments a JOIN sst_training_rules r ON r.id=a.rule_id')).rows;
  for(const a of assignments){const employee=allowed.find(e=>e.key===a.employee_key);if(!employee||!a.rule_active||!employee.active||!employee.departments.includes(Number(a.department_id)))continue;if(!rows.some(r=>r.employeeKey===a.employee_key&&r.equipmentId===a.equipment_id&&r.task===a.task))rows.push({employeeKey:a.employee_key,equipmentId:a.equipment_id,equipment:equipment.find(e=>e.id===a.equipment_id)?.title||'Équipement',task:a.task,result:'À vérifier'});}
  const documents=(await sourcePool.query('SELECT id,name FROM sst_visible_documents WHERE archived_at IS NULL')).rows;
  res.json({rows:rows.filter(r=>!req.query.employeeKey||r.employeeKey===req.query.employeeKey).map(r=>{
   const f=r.form,d=f?.data,session=r.sessions?.filter(e=>e.kind==='session').at(-1),attended=session?.data.attendance?.some(a=>a.employeeKey===r.employeeKey&&a.status==='confirmed'),proofs=live.filter(e=>e.kind==='evidence'&&e.equipment_id===r.equipmentId&&e.data.employeeKeys.includes(r.employeeKey)&&e.data.tasks.includes(r.task));
   const links=proofs.map(e=>({entryId:e.id,documentId:e.data.documentId}));if(d?.paper)links.push({entryId:f.id,documentId:d.paper.documentId});
   const unique=[...new Map(links.map(p=>[p.documentId,p])).values()].filter(p=>documents.some(x=>x.id===p.documentId));
   return {employeeKey:r.employeeKey,equipmentId:r.equipmentId,equipment:r.equipment,task:r.task,result:f&&isPractical(f)?observationResult(f):r.result,date:d?.date||session?.data.date||'',status:d?.status==='completed'?'Terminée':d?.date>today()?'Planifiée':f?'Brouillon':session?(attended?'Donnée':'Présence à confirmer'):'À commencer',formId:f?.id||null,documents:unique.length,proofs:unique.map(p=>({...p,name:documents.find(x=>x.id===p.documentId).name}))};
  })});
 }));
 app.get(BASE+'/training/forms/:id',auth,wrap(async(req,res)=>{
  const {allowed,entries,equipment,departments}=await trainingData(req.ef),form=effective(entries).find(e=>e.id===req.params.id&&e.kind==='training_form');
  const employee=form&&allowed.find(e=>form.data.employeeKeys.includes(e.key));if(!employee)fail('Formation inaccessible.',404);
  const device=equipment.find(e=>e.id===form.equipment_id)||{title:'Équipement'},guides=entries.filter(e=>['guide','procedure'].includes(e.kind)&&e.equipment_id===form.equipment_id&&e.id===(form.data.guideRevision||form.data.procedureId));
  res.json({data:form.data,equipment:device,employeeName:employee.name,task:form.data.tasks.join(' · '),department:departments.find(d=>Number(d.id)===Number(device.department_id))?.name||'',guides,entryId:form.id});
 }));
 app.get(BASE+'/training/:entryId/documents/:documentId',auth,wrap(async(req,res)=>{
  if(!uuid(req.params.entryId)||!uuid(req.params.documentId))fail('Preuve de formation inaccessible.',404);
  const {allowed,entries}=await trainingData(req.ef),entry=entries.find(e=>e.id===req.params.entryId);
  if(!entry||!entry.data.employeeKeys.some(k=>allowed.some(e=>e.key===k))||!(entry.kind==='evidence'&&entry.data.documentId===req.params.documentId||entry.kind==='training_form'&&(entry.data.paper?.documentId===req.params.documentId||entries.some(g=>['guide','procedure'].includes(g.kind)&&g.equipment_id===entry.equipment_id&&g.id===(entry.data.guideRevision||entry.data.procedureId)&&g.data.documentId===req.params.documentId))))fail('Preuve de formation inaccessible.',404);
  const doc=(await sourcePool.query('SELECT name,mime,data FROM sst_visible_documents WHERE id=$1 AND archived_at IS NULL',[req.params.documentId])).rows[0];if(!doc)fail('Document introuvable.',404);
  res.set('X-Content-Type-Options','nosniff').type(doc.mime).send(Buffer.from(doc.data));
 }));
 app.get(BASE+'/access',auth,wrap(async(req,res)=>{manage(req.ef);const accounts=(await sourcePool.query('SELECT id,name,active FROM schedule_manager_accounts ORDER BY name')).rows,grants=pool?(await pool.query('SELECT account_id,role,departments,all_departments,updated_at FROM employee_file_grants')).rows:[];res.json({accounts,grants});}));
 app.post(BASE+'/access',auth,origin,wrap(async(req,res)=>{manage(req.ef);const b=req.body||{},dir=await directory();if(!['rh','payroll','medical','sst'].includes(b.role)||!Number.isSafeInteger(b.accountId)||!Array.isArray(b.departments)||b.departments.some(id=>!dir.departments.some(d=>d.id===id))||typeof b.allDepartments!=='boolean'||typeof b.revoke!=='boolean')fail('Vérifiez le rôle et son périmètre.');if(!b.revoke&&!b.allDepartments&&!b.departments.length)fail('Choisissez les départements autorisés.');if(!(await sourcePool.query('SELECT id FROM schedule_manager_accounts WHERE id=$1 AND active',[b.accountId])).rows.length)fail('Compte actif introuvable.');await transaction(async db=>{if(b.revoke)await db.query('DELETE FROM employee_file_grants WHERE account_id=$1 AND role=$2',[b.accountId,b.role]);else await db.query('INSERT INTO employee_file_grants(account_id,role,departments,all_departments,actor) VALUES($1,$2,$3,$4,$5) ON CONFLICT(account_id,role) DO UPDATE SET departments=EXCLUDED.departments,all_departments=EXCLUDED.all_departments,actor=EXCLUDED.actor,updated_at=clock_timestamp()',[b.accountId,b.role,json(b.departments),b.allDepartments,json(req.ef.audit)]);await event(db,req.ef,'access.changed',b);});res.json({ok:true});}));
 app.post(BASE+'/reconcile',auth,origin,wrap(async(req,res)=>{manage(req.ef);const dir=await directory(),rows=req.body?.rows;if(!Array.isArray(rows)||rows.length>1000)fail('Maximum : 1 000 lignes.');const counts=new Map();for(const r of rows)counts.set(r.matricule,(counts.get(r.matricule)||0)+1);const result=rows.map((r,i)=>{const m=typeof r.matricule==='string'?r.matricule:'',matches=dir.employees.filter(e=>e.matricule===m);let issue=!/^\d{6}$/.test(m)?'Matricule manquant ou invalide':counts.get(m)>1?'Matricule en double dans le fichier':matches.length!==1?'Matricule absent ou ambigu dans le personnel':matches[0].issue;if(!issue&&str(r.nom)&&str(r.nom).normalize('NFC').toLocaleLowerCase('fr-CA')!==matches[0].name.normalize('NFC').toLocaleLowerCase('fr-CA'))issue='Le nom diffère : vérification par la direction';return {line:i+2,name:str(r.nom,180),employeeKey:issue?null:matches[0].key,matchedName:issue?'':matches[0].name,status:issue?'À corriger':'Rapproché',issue:issue||''};});res.json({rows:result,changed:0});}));
 app.get(BASE+'/privacy',auth,wrap(async(req,res)=>{manage(req.ef);const r=pool?(await pool.query('SELECT * FROM employee_file_privacy ORDER BY id DESC LIMIT 1')).rows[0]:null;res.json({baseline:privacyBaseline,review:r||null});}));
 app.post(BASE+'/privacy',auth,origin,wrap(async(req,res)=>{manage(req.ef);const data={};for(const k of ['responsible','hosting','retention','destruction','security','confirmation'])data[k]=str(req.body?.[k],10000);await pool.query('INSERT INTO employee_file_privacy(data,actor) VALUES($1,$2)',[json(data),json(req.ef.audit)]);res.json({ok:true});}));
 app.get(BASE+'/export',auth,wrap(async(req,res)=>{const a=req.ef,s=await state(a),key=req.query.employeeKey;if(key&&!s.employees.some(e=>e.key===key))fail('Employé inaccessible.',404);const rows=s.assignments.filter(r=>!key||r.employee_key===key),documents=[];for(const r of rows){if(!r.access){documents.push(r);continue;}const {row}=await assignment(a,r.id,await directory());documents.push({...row,originals:await originals(r.id)});}await event(pool,a,'export.created',{employeeKey:key||null,count:rows.length});res.attachment('Dossiers-employes-'+today()+'.json').json({format:'iga-employee-files-v1',exportedAt:new Date().toISOString(),view:a.view,employees:s.employees.filter(e=>!key||e.key===key),documents});}));
 const responsible={name:'Marc-André Benoit',title:'Copropriétaire, directeur général',email:'Marc-Andre.benoit@sobeys.com',phone:'450-773-7582'};
 const policyDraft=`IGA Extra Famille Benoit utilise ce portail pour organiser l’embauche, la mise à jour des dossiers et le suivi des documents SST.

Renseignements utilisés : nom, matricule, poste, départements, documents attribués, réponses nécessaires aux formulaires, copies confirmées ou signées, provenance, échéances et historique des opérations. Le matricule sert aussi de code d’accès : gardez-le confidentiel.

Accès : chaque employé consulte son dossier. Les gérants voient leurs départements et seulement le statut des pièces RH réservées. Les autres responsabilités sont attribuées explicitement. La collecte bancaire, fiscale et médicale est désactivée pendant la préparation des accès renforcés.

Les champs obligatoires servent à la démarche indiquée dans chaque document. Pour demander une solution de remplacement, poser une question, accéder à vos renseignements ou demander leur rectification, communiquez avec la personne responsable indiquée ci-dessous. Les demandes et les plaintes sont traitées par cette personne. Toute utilisation facultative exige une information et, lorsque requis, un consentement distinct; la prise de connaissance de cette politique n’est pas un consentement général.

Lorsque vous remplissez un formulaire d’accueil, vos réponses passent par le portail Quart service hébergé chez Vercel. Ses fonctions sont configurées à Montréal. Le répertoire du personnel utilise une base Supabase distincte du coffre RH. Tous deux sont dans la région Canada Central. Le coffre conserve vos brouillons et les PDF signés; la connexion au coffre est chiffrée. Resend traite les adresses courriel, le contenu des messages et les événements de livraison pour les rappels et l’avis final. Le rappel contient votre lien individuel. Les courriels renvoient au portail sans joindre votre document personnel. Les données nécessaires à ces envois peuvent être traitées aux États-Unis. Certains renseignements techniques liés au portail, au soutien ou aux sauvegardes peuvent aussi être traités hors Québec. Vous pouvez demander des précisions au responsable aux coordonnées ci-dessous. La durée de conservation propre à chaque catégorie et les procédures de destruction restent à documenter; les originaux sont historisés.

Le portail utilise des témoins de session nécessaires à l’authentification. Aucun traceur publicitaire ni service d’IA ne reçoit les documents dans ce module. Le parcours d’accueil utilise des liens individuels à garder confidentiels.

Cette version est préparatoire. Le responsable doit confirmer les renseignements d’hébergement, de conservation, de sécurité et les modalités d’exercice des droits avant de publier une politique approuvée.`;
 async function publishedPolicy(db=pool){if(!db)return null;return (await db.query('SELECT id,text,created_at FROM employee_file_policies ORDER BY id DESC LIMIT 1')).rows[0]||null;}
 app.get(BASE+'/policy',wrap(async(_req,res)=>{const p=await publishedPolicy();res.set('Cache-Control','no-store').json({published:!!p,version:p?.id||null,text:p?.text||policyDraft,responsible});}));
 app.post(BASE+'/policy',auth,origin,wrap(async(req,res)=>{manage(req.ef);const text=str(req.body?.text,20000);if(text.length<300||req.body.confirmed!==true)fail('Validez la politique avec la personne responsable avant publication.');const row=(await pool.query('INSERT INTO employee_file_policies(text,actor) VALUES($1,$2) RETURNING id',[text,json(req.ef.audit)])).rows[0];await event(pool,req.ef,'policy.published',{policyId:row.id});res.status(201).json({id:row.id});}));
 app.post(BASE+'/policy-ack',auth,origin,wrap(async(req,res)=>{if(req.ef.view!=='employe')fail('Confirmation personnelle requise.',403);const p=await publishedPolicy();if(!p||String(req.body?.policyId)!==String(p.id)||req.body?.confirmed!==true)fail('Relisez la version actuelle de la politique.');await pool.query('INSERT INTO employee_file_acknowledgements(person_id,policy_id,actor) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[req.ef.employee.id,p.id,json(req.ef.audit)]);res.json({ok:true});}));
 app.get(BASE+'/privacy-incidents',auth,wrap(async(req,res)=>{manage(req.ef);const all=(await pool.query('SELECT * FROM employee_file_privacy_incidents ORDER BY created_at DESC')).rows;res.json({incidents:all.filter(i=>!all.some(n=>n.supersedes===i.id)),history:all});}));
 app.post(BASE+'/privacy-incidents',auth,origin,wrap(async(req,res)=>{manage(req.ef);const b=req.body||{},data={};for(const key of ['title','occurred','discovered','information','circumstances','peopleCount','assessment','measures','caiNotice','peopleNotice','publicNotice','reason'])data[key]=str(b[key],6000);if(['title','discovered','information','circumstances','assessment','measures'].some(k=>!data[k])||!['À évaluer','Oui','Non'].includes(b.risk))fail('Complétez les renseignements nécessaires à l’évaluation de l’incident.');data.risk=b.risk;const id=await transaction(async db=>{if(b.supersedes){if(!uuid(b.supersedes)||!data.reason)fail('Indiquez le motif de la correction.');if(!(await db.query('SELECT id FROM employee_file_privacy_incidents WHERE id=$1',[b.supersedes])).rows.length)fail('Incident introuvable.',404);if((await db.query('SELECT id FROM employee_file_privacy_incidents WHERE supersedes=$1',[b.supersedes])).rows.length)fail('Une révision existe déjà.',409);}const id=randomUUID();await db.query('INSERT INTO employee_file_privacy_incidents(id,data,actor,supersedes) VALUES($1,$2,$3,$4)',[id,json(data),json(req.ef.audit),b.supersedes||null]);return id;});res.status(201).json({id});}));
 if(pool)sstService.registerEmployeeFiles({
  async list(){
   const dir=await directory(),rows=(await pool.query("SELECT id,employee_key,name,mime,size,sha256,document_date,created_at FROM employee_file_originals WHERE category='sst' AND sst_document_id IS NULL AND EXISTS(SELECT 1 FROM employee_file_links l WHERE l.original_id=employee_file_originals.id) ORDER BY created_at DESC")).rows;
   return {records:rows.map(o=>({id:o.id,kind:'document',title:o.name,status:'progress',employee_key:o.employee_key,employee_name:dir.employees.find(e=>e.key===o.employee_key)?.name||'',department_id:dir.employees.find(e=>e.key===o.employee_key)?.departments[0]||null,event_date:day(o.document_date),due_date:null,owner:'',details:'Original partagé avec le dossier employé. Sa présence ne valide pas une compétence.',fields:{employeeFileOriginalId:o.id},version:1,created_at:o.created_at,updated_at:o.created_at,archived_at:null})),documents:rows.map(o=>({...o,record_id:o.id,version:1,archived_at:null}))};
  },
  async read(id){const o=(await pool.query("SELECT id,name,mime,size,sha256,data,created_at FROM employee_file_originals WHERE id=$1 AND category='sst' AND sst_document_id IS NULL AND EXISTS(SELECT 1 FROM employee_file_links l WHERE l.original_id=employee_file_originals.id)",[id])).rows[0];return o||null;}
 });

 return reminders || trialReminders;
}
