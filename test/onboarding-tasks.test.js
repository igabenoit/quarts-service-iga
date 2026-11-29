import test from 'node:test';
import assert from 'node:assert/strict';
import {onboardingTasks,onboardingTasksHTML} from '../public/onboarding-tasks.js';
test('embauche : répartit les étapes selon les parties réellement enregistrées',()=>{
 const items=[{kind:'tuac',directionReady:false},{kind:'retraite',directionReady:true},{kind:'renseignements',awaitingDirection:true,employeeSigned:true},{kind:'cheque'},{kind:'ethique',done:true}];
 const t=onboardingTasks(items);assert.deepEqual(t.mine.map(d=>d.kind),['tuac','renseignements']);assert.deepEqual(t.employee.map(d=>d.kind),['tuac','retraite','cheque']);
 assert.deepEqual(onboardingTasks([{kind:'tuac',directionReady:true}]).mine,[]);
 const html=onboardingTasksHTML(items,{catalog:{}},'service:44','direction');assert.match(html,/Compléter ma partie/);assert.match(html,/Finaliser ma partie/);assert.match(html,/key=service%3A44&amp;kind=tuac/);
 assert.equal(onboardingTasks([{kind:'tuac',awaitingDirection:true}],'gerant').mine.length,0);
});
