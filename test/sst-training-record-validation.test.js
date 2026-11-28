import test from 'node:test';
import assert from 'node:assert/strict';
import {trainingRecordIssues} from '../public/sst-training-record-validation.js';
test('dossier incomplet : le brouillon ne requiert pas les informations de réalisation',()=>{
 const data={kind:'training',title:'À compléter',status:'draft',fields:{},details:'Notes à conserver'};
 assert.deepEqual(trainingRecordIssues(data,'2026-11-28'),[]);
 assert.deepEqual(trainingRecordIssues({...data,status:'done'},'2026-11-28').map(x=>x.field),['recordEmployee','recordDate','field-trainer','field-verification']);
});
test('titre et dates : chaque omission ou erreur désigne son champ',()=>{
 const issues=trainingRecordIssues({kind:'training',title:'',status:'draft',eventDate:'2026-02-30',dueDate:'invalid',fields:{}},'2026-11-28');
 assert.deepEqual(issues.map(x=>x.field),['recordTitle','recordDate','recordDue']);
});
