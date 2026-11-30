import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {validateTrainingEntry} from '../equipment-training.js';
import {emptyTrainingForm} from '../public/training-form-schema.js';
import {trainingDraftGroups} from '../public/training-drafts.js';
import {assignmentForm} from '../training-portal.js';
function fixture(){
 const equipment={id:randomUUID(),kind:'equipment'},employee={key:'service:1',name:'Employé test'},document={id:randomUUID(),mime:'application/pdf',name:'Original signé.pdf',sha256:'abc'};
 const data={...emptyTrainingForm(),employeeKeys:[employee.key],tasks:['Utilisation'],date:'2026-08-16',trainer:'Formateur test',employeeDate:'2026-08-16',trainerDate:'2026-08-16',enteredBy:'Gestionnaire',points:[{id:'1',text:'Point original',result:'ok'}]};
 const prior={id:randomUUID(),kind:'training_form',created_at:'2026-11-01T12:00:00Z',equipment_id:equipment.id,data};
 const evidence={id:randomUUID(),kind:'evidence',created_at:'2026-11-02T12:00:00Z',equipment_id:equipment.id,data:{employeeKeys:data.employeeKeys,tasks:data.tasks,date:data.date,documentId:document.id}};
 const context={equipment,employees:[employee],entries:[prior,evidence],documents:[document]};
 const body={kind:'training_form',supersedes:prior.id,data:{...data,status:'completed',paperEvidenceId:evidence.id,paperVerified:true}};
 return {context,body,prior,evidence,document,employee};
}
test('fiche papier : conserve exactement le contenu original et remplace le brouillon',()=>{
 const {context,body,prior,document,employee}=fixture();body.data.points=[{id:'2',text:'Point ajouté',result:'ok'}];body.data.trainer='Remplacement non autorisé';
 const v=validateTrainingEntry(body,context);
 assert.equal(v.data.status,'completed');assert.equal(v.data.trainer,prior.data.trainer);assert.deepEqual(v.data.points,prior.data.points);assert.equal(v.data.content,'');assert.equal(v.data.paper.documentId,document.id);assert.deepEqual(v.data.signatures,{employee:[],trainer:[]});assert.equal(prior.data.status,'draft');
 const completed={id:randomUUID(),created_at:'2026-11-03T12:00:00Z',equipment_id:prior.equipment_id,supersedes:prior.id,...v};
 const entries=[...context.entries,completed];
 assert.equal(trainingDraftGroups({entries,employees:[employee],equipment:[context.equipment]}).length,0);
 assert.equal(assignmentForm(entries,{employee_key:employee.key,equipment_id:prior.equipment_id,task:'Utilisation'}).data.status,'completed');
 assert.equal(assignmentForm(entries,{employee_key:employee.key,equipment_id:prior.equipment_id,task:'Nettoyage'}),null);
});
for(const [name,change] of [
 ['signatures non vérifiées',f=>f.body.data.paperVerified=false],
 ['autre employé',f=>f.evidence.data.employeeKeys=['service:2']],
 ['autre équipement',f=>f.evidence.equipment_id=randomUUID()],
 ['autre tâche',f=>f.evidence.data.tasks=['Nettoyage']],
 ['autre date',f=>f.evidence.data.date='2026-08-17'],
 ['document archivé',f=>f.document.archived_at='2026-11-01'],
 ['preuve corrigée',f=>f.context.entries.push({supersedes:f.evidence.id})],
 ['pas de brouillon',f=>f.body.supersedes=randomUUID()],
 ['déjà terminée',f=>f.prior.data.status='completed'],
 ['signature future',f=>f.body.data.employeeDate='2099-01-01'],
 ['signature avant formation',f=>f.body.data.trainerDate='2026-08-15'],
 ['contenu non PDF',f=>f.document.mime='text/html']
])test('fiche papier refuse : '+name,()=>{const f=fixture();change(f);assert.throws(()=>validateTrainingEntry(f.body,f.context));});

test('HTTP : fiche papier finalisée, relecture, rejeu et brouillon remplacé',async()=>{
 const {liveAppFixture}=await import('./live-app-fixture.mjs');const f=await liveAppFixture({employeeVault:true});
 try{
  const login=await f.call('POST','/api/login',{body:{code:'audit-admin-test'}}),cookie=login.cookie,headers={Origin:f.base,'X-SST-Request':'1'};
  const call=(method,path,body)=>f.call(method,'/api/sst/'+path,{cookie,headers,body});
  const meta=(await f.call('GET','/api/departments/meta',{cookie})).body,dept=meta.departments.find(d=>d.key==='boulangerie');
  const person=await f.call('POST','/api/departments/people',{cookie,body:{name:'Papier Test',group:'regular',active:true,departments:[dept.id],availability:{},employeeCode:'992211'}});assert.equal(person.status,200);
  const dir=(await call('GET','equipment-training')).body,worker=dir.employees.find(x=>x.name==='Papier Test');
  const eq=await call('POST','records',{kind:'equipment',title:'Équipement papier fictif',status:'open',departmentId:dept.id,fields:{model:'Test'}});assert.equal(eq.status,200);
  const equipmentId=eq.body.id,date='2026-01-01',data={...emptyTrainingForm(),employeeKeys:[worker.key],tasks:['Utilisation'],enteredBy:'Gestionnaire',date,trainer:'Formateur',employeeDate:date,trainerDate:date};
  const draft=await call('POST','equipment-training/entries',{id:randomUUID(),equipmentId,kind:'training_form',data});assert.equal(draft.status,201,JSON.stringify(draft.body));
  const upload=await fetch(f.base+'/api/sst/documents?recordId='+equipmentId,{method:'POST',headers:{cookie,...headers,'Content-Type':'application/octet-stream','X-Filename':'Fiche-signee-test.pdf'},body:Buffer.from('%PDF-1.4\nTest isolé\n%%EOF')});assert.equal(upload.status,201);const doc=await upload.json();
  const proof=await call('POST','equipment-training/entries',{id:randomUUID(),equipmentId,kind:'evidence',data:{employeeKeys:[worker.key],tasks:['Utilisation'],enteredBy:'Gestionnaire',date,documentId:doc.id,module:'Utilisation',provenance:'Test'}});assert.equal(proof.status,201);
  const body={id:randomUUID(),equipmentId,kind:'training_form',supersedes:draft.body.entry.id,data:{...data,status:'completed',paperEvidenceId:proof.body.entry.id,paperVerified:true}};
  const result=await call('POST','equipment-training/entries',body);assert.equal(result.status,201,JSON.stringify(result.body));assert.equal(result.body.entry.data.paper.documentId,doc.id);
  assert.equal((await call('POST','equipment-training/entries',body)).status,200);
  const register=(await call('GET','equipment-training')).body;assert.equal(trainingDraftGroups(register).length,0);assert.equal(register.entries.find(e=>e.id===draft.body.entry.id).data.status,'draft');
  const reference=await call('GET','training-portal/references/'+doc.id);assert.equal(reference.status,200);
  const dossier=await f.call('GET','/api/employee-files/training?view=direction',{cookie});assert.equal(dossier.status,200);const row=dossier.body.rows.find(r=>r.employeeKey===worker.key);assert.equal(row.status,'Terminée');assert.equal(row.date,date);assert.equal(row.formId,result.body.entry.id);assert.equal(row.proofs[0].documentId,doc.id);
  const employee=(await f.call('POST','/api/employee-portal/access',{body:{code:'992211'}})).cookie;assert.ok(employee);
  const own=await f.call('GET','/api/employee-files/training?view=employe',{cookie:employee});assert.equal(own.status,200);assert.equal(own.body.rows.length,1);
  const path='/api/employee-files/training/'+result.body.entry.id+'/documents/'+doc.id+'?view=employe';assert.equal((await f.call('GET',path,{cookie:employee})).status,200);assert.equal((await f.call('GET',path)).status,401);
  assert.equal((await f.call('GET',path.replace(doc.id,randomUUID()),{cookie:employee})).status,404);
  const detail=await f.call('GET','/api/employee-files/training/forms/'+result.body.entry.id+'?view=employe',{cookie:employee});assert.equal(detail.status,200);assert.equal(detail.body.data.paper.documentId,doc.id);

 }finally{await f.stop();}
});
