import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {normalizeDepartmentBudget} from '../public/department-budget.js';
const source=readFileSync(new URL('../public/departments.js',import.meta.url),'utf8');
const handler=source.slice(source.indexOf("$('#buildControl').onclick="),source.indexOf("$('#saveSummary').onclick="));
for(const failure of [null,'hours','budget'])test('all-department loader processes one department at a time: '+(failure||'success'),async()=>{
 const elements=new Map();const $=id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);};
 $('#controlScope').value='all';
 const keys=['fruits','boulangerie','viande','charcuterie','pam','poissonnerie','epicerie','cuisine','administration','service'];
 let active=0,peak=0,rendered=0,requests=0;const inFlight=new Map();
 const context=vm.createContext({$,normalizeDepartmentBudget,weekLocks:0,weekLoading:false,summaryDirty:new Set(),dirty:false,
 current:{weekStart:'2026-11-23'},meta:{departments:keys.map((key,i)=>({id:i+1,key,name:'Department '+i,active:true})).concat({id:11,active:false})},controlReports:[],
 withWeekLock:async fn=>fn(),invalidateControl:()=>{context.controlReports=[];},
 api:async path=>{
  const budget=path.includes('sales-forecasts'),id=Number(budget?path.split('department=')[1]:path.split('/')[3]);
  assert.ok([...inFlight.keys()].every(key=>key===id),'the next department must wait for both requests');
  inFlight.set(id,(inFlight.get(id)||0)+1);requests++;active++;peak=Math.max(peak,active);
  await new Promise(resolve=>setTimeout(resolve,budget?2:1));
  active--;inFlight.set(id,inFlight.get(id)-1);if(!inFlight.get(id))inFlight.delete(id);
  if(id===4&&failure===(budget?'budget':'hours'))throw Error('Test indisponible');
  return budget?{departmentBudget:{department:keys[id-1],hours:id*10}}:{department:{id},path};
 },
 renderSummaryTable:()=>rendered++,refreshSummaryPreview:()=>rendered++});
 vm.runInContext(handler,context);await $('#buildControl').onclick();
 assert.equal(peak,2,'hours and budget load together, departments remain sequential');
 assert.equal(requests,failure==='hours'?8:20);assert.equal(rendered,failure==='hours'?0:2);
 assert.equal(context.controlReports.length,failure==='hours'?0:10);
 assert.match($('#controlStatus').textContent,failure==='hours'?/pas été chargé/:/10 département/);
 if(failure!=='hours')for(const [i,report] of context.controlReports.entries()){
  assert.equal(report.budget.status,failure==='budget'&&i===3?'unavailable':'ready');
  assert.equal(report.budget.hours,failure==='budget'&&i===3?null:(i+1)*10);
 }
});
