import test from 'node:test';
import assert from 'node:assert/strict';
import {completedDocuments,completedDocumentsHTML} from '../public/completed-documents.js';
test('documents complétés : fusion par original, conservation des pièces uniques et des accès réservés',()=>{
 const rows=completedDocuments([{originalId:'a',kind:'tuac',title:'TUAC'},{originalId:'a',kind:'tuac',title:'Doublon'},{originalId:'b',kind:'urgence',title:'Urgence'}],{catalog:{tuac:'TUAC',retraite:'Retraite',ethique:'Éthique'},documents:[{original_id:'a',kind:'tuac',done:true},{kind:'urgence',done:true},{original_id:'c',kind:'retraite',done:true},{kind:'ethique',done:true},{kind:'cheque'}]});
 assert.deepEqual(rows.map(r=>r.id),['a','b','c',undefined]);
 const html=completedDocumentsHTML(rows,id=>'/pdf/'+id);assert.equal((html.match(/href=/g)||[]).length,3);assert.match(html,/accès réservé/);assert.doesNotMatch(html,/Doublon/);
});
