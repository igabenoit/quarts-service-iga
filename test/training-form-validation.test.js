import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyTrainingForm} from '../public/training-form-schema.js';
import {trainingFormIssues,trainingRequiredFields} from '../public/training-form-validation.js';
const draft=()=>({...emptyTrainingForm(),employeeKey:'store:1'});
test('un brouillon incomplet accepte les textes, les dates prévues et les signatures absentes',()=>{
 assert.deepEqual(trainingFormIssues({...draft(),content:'En cours',date:'2099-04-23'},'draft'),[]);
 assert.deepEqual(trainingRequiredFields(draft(),'draft'),['employeeKey']);
 assert.equal(trainingFormIssues({...draft(),employeeKey:''},'draft')[0].field,'employeeKey');
});
test('la finalisation présente toutes les omissions et les obligations conditionnelles',()=>{
 const data={...draft(),points:[{result:'review'}]};
 const fields=trainingFormIssues(data,'completed').map(x=>x.field);
 for(const key of ['date','trainer','reference','employeeSignature','trainerSignature','employeeDate','trainerDate','supervisor','observationDate','immediate','owner','dueDate'])assert.ok(fields.includes(key),key);
 assert.ok(!trainingRequiredFields(draft()).includes('supervisor'));
});
test('les dates et les textes trop longs désignent précisément le champ à corriger',()=>{
 const data={...draft(),date:'2026-11-06',employeeDate:'2026-11-05',trainerDate:'2099-01-01',observationDate:'2026-02-30',note:'x'.repeat(3001)};
 const errors=trainingFormIssues(data,'completed','2026-11-28');
 assert.ok(errors.some(e=>e.field==='employeeDate'&&e.message.includes('jour de la formation')));
 assert.ok(errors.some(e=>e.field==='trainerDate'&&e.message.includes('futur')));
 assert.ok(errors.some(e=>e.field==='observationDate'&&e.message.includes('valide')));
 assert.ok(errors.some(e=>e.field==='note'&&e.message.includes('3000')));
});

test('une formation avec points cochés et signatures se termine sans description',()=>{
 const data={...draft(),formStyle:'checklist',date:'2026-11-28',trainer:'Formateur',reference:'Fiche appareil',content:'',employeeDate:'2026-11-28',trainerDate:'2026-11-28',signatures:{employee:[[[1,1],[2,2]]],trainer:[[[1,1],[2,2]]]},points:[{result:'ok'}]};
 assert.deepEqual(trainingFormIssues(data,'completed','2026-11-28'),[]);
 assert.ok(!trainingRequiredFields(data).includes('content'));
});
