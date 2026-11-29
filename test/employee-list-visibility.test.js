import test from 'node:test';
import assert from 'node:assert/strict';
import {employeeInView,isTestEmployee} from '../public/employee-list-visibility.js';
test('liste : actifs réels par défaut, autres fiches accessibles sur choix explicite',()=>{
 const active={name:'Alice Martin',active:true},inactive={...active,active:false},fake={name:'Camille Essai TUAC (fictif)',active:true};
 assert.equal(employeeInView(active),true);assert.equal(employeeInView(inactive),false);assert.equal(employeeInView(fake),false);
 assert.equal(employeeInView(inactive,'inactive'),true);assert.equal(employeeInView(fake,'tests'),true);assert.equal(employeeInView(fake,'all'),true);
 assert.equal(isTestEmployee({name:'Baptiste Testard'}),false);
 const removed={...inactive,removedFromList:true};assert.equal(employeeInView(removed,'all'),false);assert.equal(employeeInView(removed,'removed'),true);
 assert.equal(employeeInView({...active,removedFromList:true}),true);
});
