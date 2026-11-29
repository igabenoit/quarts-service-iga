import test from 'node:test';
import assert from 'node:assert/strict';
import {employeeListStatus} from '../public/employee-list-status.js';
const employee={key:'service:1'},base={assignments:[],missing:[]};
test('liste : un dossier vide ne devient jamais complet',()=>{
 assert.equal(employeeListStatus(employee,base).complete,false);assert.equal(employeeListStatus(employee,base).unprepared,true);
 const s=employeeListStatus(employee,{...base,onboarding:{'service:1':{total:0,done:0}}});assert.deepEqual(s.mine,['Préparer les documents']);
});
test('liste : tâches direction et attente employé restent distinctes',()=>{
 const state={...base,onboarding:{'service:1':{invited:true,total:6,done:2,needsDirection:true,awaitsEmployee:true}}};
 assert.deepEqual(employeeListStatus(employee,state).mine,['Compléter votre partie']);assert.equal(employeeListStatus(employee,state).waiting,true);
 state.onboarding['service:1'].needsDirection=false;assert.deepEqual(employeeListStatus(employee,state).mine,[]);
 state.onboarding['service:1']={invited:true,total:6,done:6};assert.equal(employeeListStatus(employee,state).complete,true);
 state.missing=[{employee_key:'service:1'}];assert.equal(employeeListStatus(employee,state).complete,false);
});
