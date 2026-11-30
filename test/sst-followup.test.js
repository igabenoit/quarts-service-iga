import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
import {trainingSchemaSQL} from '../training-tracker.js';
import {sstOverview,installSstFollowup,prepareSstFollowups,sstFollowupPayload} from '../sst-followup.js';

test('every active new hire has mandatory welcome SST without a machine rule, invitation or dossier',()=>{
 const employees=[1,2,3].map(n=>({key:'store:'+n,name:'Employé '+n,active:true,departments:[n]}));
 const rows=sstOverview({employees,departments:[1,2,3].map(id=>({id,active:true})),hires:employees.map(e=>({key:e.key})),docs:[],assignments:[],entries:[],equipment:[]});
 assert.equal(rows.length,3);assert.ok(rows.every(r=>r.type==='accueil'&&!r.done));
 const payload=sstFollowupPayload({id:1,name:'Service'},[{...rows[0],name:'Nom <script>alert(1)</script>'}],['manager@example.invalid']);
 assert.match(payload.html,/ACCUEIL SST/);assert.ok(!payload.html.includes('<script>'));assert.match(payload.html,/Compléter la formation/);
});

test('SST overview retains unsigned manager part, excludes inactive/test/out-of-department assignments',()=>{
 const data={employees:[{key:'service:1',name:'A',active:true,departments:[1]},{key:'service:2',name:'Test employé',active:true,departments:[1]},{key:'service:3',name:'Inactive',active:false,departments:[1]}],departments:[{id:1}],hires:[{key:'service:1'},{key:'service:2'},{key:'service:3'}],docs:[{employee_key:'service:1',kind:'sst_general',employee_signed:'signed'}],assignments:[{id:'a',employee_key:'service:1',equipment_id:'eq',department_id:1,task:'Usage',active:true},{id:'other',employee_key:'service:1',equipment_id:'eq',department_id:2,task:'Usage',active:true}],equipment:[{id:'eq',title:'Machine'}],entries:[]};
 const rows=sstOverview(data);assert.equal(rows.length,2);assert.equal(rows[0].done,false);assert.match(rows[0].status,/responsable/);assert.match(rows[1].href,/formation=a/);
 data.docs[0].original_id='final';assert.equal(sstOverview(data).find(r=>r.type==='accueil').done,true);
});

test('SST manual first send, scoped preview, retry idempotency, delayed reminder, automatic stop',async()=>{
 const db=new PGlite();await db.exec(trainingSchemaSQL+`CREATE TABLE onboarding_cases(employee_key text PRIMARY KEY,due date);CREATE TABLE onboarding_docs(employee_key text,kind text,original_id uuid,draft jsonb);INSERT INTO onboarding_cases VALUES('service:1','2026-12-01');INSERT INTO onboarding_docs VALUES('service:1','sst_general',NULL,'{}');INSERT INTO training_settings(department_id,recipients) VALUES(1,'["manager@example.invalid"]');`);
 const pool={query:(q,p)=>db.query(q,p)},dir={departments:[{id:1,name:'Service',active:true},{id:2,name:'Autre',active:true}],employees:[{key:'service:1',name:'Sara',active:true,departments:[1]}]},directory=async()=>dir;
 const sourcePool={query:async q=>({rows:q.includes('onboarding_new')?[{key:'service:1'}]:[]})};
 const app=express();app.use(express.json());
 const auth=(req,res,next)=>{if(!req.get('x-role'))return res.sendStatus(401);req.ef={admin:false,view:'gerant',manager:{departments:[req.get('x-role')==='other'?2:1]},audit:{name:'Gérant'}};next();};
 const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){res.status(e.status||500).json({error:e.message});}};
 installSstFollowup(app,{pool,sourcePool,auth,origin:(req,res,next)=>req.get('x-employee-files')==='1'?next():res.sendStatus(403),wrap,transaction:fn=>db.transaction(fn),directory});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port+'/api/employee-files/formations/sst';
 const call=(path,body,role='manager')=>fetch(url+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','x-role':role,'x-employee-files':'1'},body:body?JSON.stringify(body):undefined});
 const previous=process.env.RESEND_API_KEY;process.env.RESEND_API_KEY='synthetic';
 try{
  await prepareSstFollowups(pool,sourcePool,{directory});assert.equal((await db.query('SELECT * FROM training_mail')).rows.length,0);
  assert.equal((await call('/preview',{departmentId:1},'other')).status,403);
  assert.equal((await (await call('',null,'other')).json()).rows.length,0);
  const preview=await (await call('/preview',{departmentId:1})).json();assert.match(preview.payload.text,/accueil-employe/);
  const b={departmentId:1,requestId:randomUUID(),reminderDays:7,recipients:preview.payload.to};
  assert.equal((await call('/send',{...b,recipients:['changed@example.invalid']})).status,409);
  assert.equal((await call('/send',b)).status,200);assert.equal((await call('/send',b)).status,200);assert.equal((await db.query('SELECT * FROM training_mail')).rows.length,1);
  await prepareSstFollowups(pool,sourcePool,{directory,now:new Date('2027-01-01')});assert.equal((await db.query('SELECT * FROM training_mail')).rows.length,1,'no reminder before initial confirmed');
  await db.query("UPDATE training_mail SET status='sent',sent_at='2026-11-01T00:00:00Z' WHERE id=$1",[b.requestId]);
  await prepareSstFollowups(pool,sourcePool,{directory,now:new Date('2026-11-07')});assert.equal((await db.query('SELECT * FROM training_mail')).rows.length,1);
  await prepareSstFollowups(pool,sourcePool,{directory,now:new Date('2026-11-08')});await prepareSstFollowups(pool,sourcePool,{directory,now:new Date('2026-11-08')});assert.equal((await db.query('SELECT * FROM training_mail')).rows.length,2);
  await db.query('UPDATE onboarding_docs SET original_id=$1',[randomUUID()]);await prepareSstFollowups(pool,sourcePool,{directory,now:new Date('2026-11-15')});
  assert.equal((await db.query("SELECT * FROM training_mail WHERE status='pending'")).rows.length,0);
  assert.equal((await db.query('SELECT action FROM training_events ORDER BY id DESC LIMIT 1')).rows[0].action,'sst.followup.stopped');
  await db.query('UPDATE onboarding_docs SET original_id=NULL');await prepareSstFollowups(pool,sourcePool,{directory,now:new Date('2026-11-22')});assert.equal((await db.query('SELECT * FROM training_mail')).rows.length,2,'no automatic restart for new work');
  assert.equal((await call('/send',{...b,requestId:randomUUID()})).status,200);assert.equal((await call('/stop',{departmentId:1})).status,200);assert.equal((await db.query("SELECT * FROM training_mail WHERE status='pending'")).rows.length,0);
  dir.employees.push({key:'service:2',name:'Autre collègue',active:true,departments:[1]});
  await db.exec("INSERT INTO onboarding_cases VALUES('service:2','2026-12-01');INSERT INTO onboarding_docs VALUES('service:2','sst_general',NULL,'{}');");
  const one={...b,requestId:randomUUID(),employeeKey:'service:1'},two={...b,requestId:randomUUID(),employeeKey:'service:2'};
  const individual=await (await call('/preview',{departmentId:1,employeeKey:'service:1'})).json();assert.match(individual.payload.html,/Sara/);assert.ok(!individual.payload.html.includes('Autre collègue'));
  assert.equal((await call('/preview',{departmentId:1,employeeKey:'store:999'})).status,400);
  assert.equal((await call('/send',one)).status,200);assert.equal((await call('/send',two)).status,200);
  assert.equal((await db.query("SELECT * FROM training_mail WHERE status='pending'")).rows.length,2,'independent follow-ups for two employees');
  const copy=await (await call('/mail/'+one.requestId)).json();assert.equal(copy.payload.html,individual.payload.html);assert.equal((await call('/mail/'+one.requestId,null,'other')).status,404);
  assert.equal((await call('/stop',{departmentId:1,employeeKey:'service:1'})).status,200);
  assert.equal((await db.query('SELECT status FROM training_mail WHERE id=$1',[two.requestId])).rows[0].status,'pending','stopping one employee does not stop the other');
  await db.query("UPDATE onboarding_docs SET original_id=$1 WHERE employee_key='service:2'",[randomUUID()]);await prepareSstFollowups(pool,sourcePool,{directory});
  assert.equal((await db.query('SELECT status FROM training_mail WHERE id=$1',[two.requestId])).rows[0].status,'cancelled');
 }finally{if(previous===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=previous;await new Promise(r=>server.close(r));await db.close();}
});
