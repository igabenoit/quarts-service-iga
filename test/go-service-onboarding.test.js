import test from 'node:test';
import assert from 'node:assert/strict';
import {liveAppFixture} from './live-app-fixture.mjs';
import {goServiceHTML} from '../public/go-service-panel.js';
import {campusMailStatusHTML} from '../public/campus-mail-status.js';
import {randomUUID} from 'node:crypto';

test('GO Service obligatoire : attribution, ancien parcours conservé, guide, lien employé et accès limités',{timeout:120000},async()=>{
 const f=await liveAppFixture({employeeVault:true});
 try{
  const must=(r,code=200)=>{assert.equal(r.status,code,JSON.stringify(r.body));return r.body;};
  const cookie=(await f.call('POST','/api/login',{body:{code:'audit-admin-test'}})).cookie,headers={Origin:f.base,'X-Employee-Files':'1'};
  const admin=(method,path,body)=>f.call(method,'/api/employee-files/'+path,{cookie,headers,body});
  const deps=must(await f.call('GET','/api/departments/meta',{cookie})).departments,dep=deps.find(d=>d.key==='boulangerie');
  for(const [name,code] of [['GO nouvelle',''],['GO existante','887762']])must(await f.call('POST','/api/departments/people',{cookie,body:{name,employeeCode:code,group:'regular',active:true,departments:[dep.id],availability:{}}}));
  const people=(await f.query("SELECT id,name FROM schedule_store_people WHERE name LIKE 'GO %'")).rows;
  const key='store:'+people.find(p=>p.name==='GO nouvelle').id,oldKey='store:'+people.find(p=>p.name==='GO existante').id;
  await f.query("UPDATE schedule_store_people SET onboarding_new=false WHERE name LIKE 'GO %'");
  await f.query('INSERT INTO onboarding_cases(employee_key) VALUES($1)',[key],{vault:true});
  const existingCase=must(await admin('GET','go-service/'+key));
  assert.equal(existingCase.required,false);assert.equal(existingCase.rows.length,0,'des documents administratifs seuls ne font pas une nouvelle embauche');
  const list=must(await admin('POST','formations/lists',{departmentId:dep.id,title:'Ancien GO Service',items:[{title:'Formation GO Service',platform:'campus'}]}));
  must(await admin('POST','formations/assign',{listId:list.id,employeeKeys:[oldKey],dueDate:'2026-11-01'}));
  const oldPlan=must(await admin('GET','formations')).plans.find(p=>p.employee_key===oldKey);
  must(await admin('POST','formations/plans/'+oldPlan.id,{version:oldPlan.version,itemId:oldPlan.items[0].id,status:'done',completedDate:'2026-11-01',trainer:'Gérant fictif',note:'Preuve existante conservée'}));
  const before=must(await admin('GET','formations/plans/'+oldPlan.id));
  await f.query("UPDATE schedule_store_people SET onboarding_new=true WHERE name LIKE 'GO %'");
  must(await admin('GET','state'));
  const first=must(await admin('GET','go-service/'+key));
  assert.equal(first.required,true);assert.equal(first.complete,false);assert.equal(first.matriculePending,true);assert.equal(first.rows.length,1);assert.equal(first.rows[0].title,'Formation GO Service');
  assert.match(goServiceHTML(first),/OBLIGATOIRE/);assert.match(goServiceHTML(first),/Comment me connecter/);assert.doesNotMatch(goServiceHTML(first),/Suivi, accès/);
  assert.match(goServiceHTML(first,{manager:true}),/action=courriel/);assert.match(goServiceHTML(first,{manager:true}),/Aucun envoi/);assert.doesNotMatch(goServiceHTML(first),/Envoyer la procédure/);
  for(const result of await Promise.all([admin('GET','state'),admin('GET','go-service/'+key),admin('GET','state')]))must(result);
  const after=must(await admin('GET','formations'));assert.equal(after.plans.filter(p=>p.employee_key===key).length,1);assert.equal(after.plans.filter(p=>p.employee_key===oldKey).length,1);
  assert.deepEqual(must(await admin('GET','formations/plans/'+oldPlan.id)),before,'aucune modification du parcours terminé ni de son historique');
  assert.equal(must(await admin('GET','go-service/'+oldKey)).complete,true);
  must(await f.call('GET','/api/employee-files/go-service/'+key),401);
  const otherDep=deps.find(d=>d.key!=='service'&&d.id!==dep.id);
  must(await f.call('POST','/api/departments/people',{cookie,body:{name:'Autre gérant GO',employeeCode:'887763',group:'regular',active:true,departments:[otherDep.id],availability:{}}}));
  const managerPerson=(await f.query("SELECT id FROM schedule_store_people WHERE name='Autre gérant GO'")).rows[0];
  const manager=must(await f.call('POST','/api/manager-accounts',{cookie,headers,body:{name:'Autre gérant GO',login:'go.other',password:'Fiction-only-password-123',departments:[otherDep.id],personId:Number(managerPerson.id),active:true}}));assert.ok(manager);
  const other=(await f.call('POST','/api/manager-login',{body:{login:'go.other',password:'Fiction-only-password-123'}})).cookie;
  must(await f.call('GET','/api/employee-files/go-service/'+key+'?view=gerant',{cookie:other}),404);
  must(await admin('POST','policy?view=direction',{text:'Politique fictive GO Service. '.repeat(20),confirmed:true}),201);
  must(await admin('GET','onboarding?key='+key+'&view=direction'));
  const invitation=must(await admin('POST','onboarding/invite?key='+key+'&view=direction',{documents:['tuac'],email:'employee@example.invalid',managerEmail:'manager@example.invalid',due:'2030-01-01',days:3}));
  const token=invitation.path.split('#')[1],employee=()=>f.call('POST','/api/accueil-employe/state',{headers:{...headers,Authorization:'Bearer '+token},body:{}});
  let welcome=must(await employee());assert.equal(welcome.goService.rows[0].planId,first.rows[0].planId);assert.equal(welcome.goService.complete,false);assert.equal(welcome.documents.length,1);
  assert.doesNotMatch(JSON.stringify(welcome.goService),/887762|fictitious-campus-test|GO existante/);
  const p=must(await admin('GET','formations/plans/'+first.rows[0].planId)).plan;
  must(await admin('POST','formations/plans/'+p.id,{version:p.version,itemId:p.items[0].id,status:'done',completedDate:'2026-11-29',trainer:'Gérant fictif'}));
  welcome=must(await employee());assert.equal(welcome.goService.complete,true);
  must(await admin('POST','onboarding/revoke?key='+key+'&view=direction',{}));must(await employee(),404);
  assert.equal((await f.query('SELECT count(*)::int AS n FROM training_mail',[],{vault:true})).rows[0].n,0,'aucun courriel déclenché par la consultation ou l’attribution automatique');
  for(const [planId,action,status] of [[p.id,'campus.email.queued','sent'],[p.id,'campus.test.queued','pending'],[oldPlan.id,'campus.email.queued','review']]){
   const mailId=randomUUID();await f.query("INSERT INTO training_mail(id,dedupe,department_id,payload,status,sent_at) VALUES($1,$2,$3,$4,$5,CASE WHEN $5='sent' THEN clock_timestamp() END)",[mailId,'fictitious:'+mailId,dep.id,JSON.stringify({to:['employee@example.invalid'],password:'SECRET-NEVER-IN-STATUS'}),status],{vault:true});
   await f.query('INSERT INTO training_events(plan_id,action,actor,data) VALUES($1,$2,$3,$4)',[planId,action,JSON.stringify({name:'Test fictif'}),JSON.stringify({mailId})],{vault:true});
  }
  const mailPlan=must(await admin('GET','formations/plans/'+p.id));assert.equal(mailPlan.mail.length,2);assert.equal(mailPlan.mail.find(m=>m.kind==='employee').status,'sent');assert.equal(mailPlan.mail.find(m=>m.kind==='test').status,'pending');assert.doesNotMatch(JSON.stringify(mailPlan.mail),/SECRET/);
  const mailCard=must(await admin('GET','go-service/'+key));assert.equal(mailCard.rows[0].mail.status,'sent');assert.match(goServiceHTML(mailCard,{manager:true}),/livraison non confirmée/);assert.doesNotMatch(JSON.stringify(mailCard),/SECRET|employee@example/);
  assert.match(campusMailStatusHTML({status:'pending',created_at:'2026-11-29T12:00:00Z'}),/En attente d’envoi/);assert.doesNotMatch(campusMailStatusHTML({status:'pending'}),/livraison non confirmée/);
  const guide=must(await f.call('GET','/campus-guide/go-service.html'));assert.match(guide,/Évaluation|évaluation finale/);assert.match(guide,/sobeys.csod.com/);
  await f.stop();await f.start();const adminAgain=(await f.call('POST','/api/login',{body:{code:'audit-admin-test'}})).cookie;
  assert.equal(must(await f.call('GET','/api/employee-files/go-service/'+key,{cookie:adminAgain})).complete,true);
 }finally{await f.close();}
});
