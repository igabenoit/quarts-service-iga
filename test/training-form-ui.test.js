import {trainingFormIssues,trainingRequiredFields} from '../public/training-form-validation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {emptyTrainingForm,FORM_SIGNERS} from '../public/training-form-schema.js';
const source=(await readFile(new URL('../public/training-form.js',import.meta.url),'utf8')).replace(/^import .*;$/gm,'').replace(/export /g,'');
function fixture(){
 const status={textContent:'',setAttribute(){},scrollIntoView(){}};
 const dateField=()=>({value:'',setAttribute(){},scrollIntoView(){},focus(){},closest:()=>({insertAdjacentHTML(){}})});const dates={employeeDate:dateField(),trainerDate:dateField()};
 const pads=Object.fromEntries(['employee','trainer'].map(key=>[key,{setAttribute(){},scrollIntoView(){},focus(){},parentElement:{insertAdjacentHTML(){}},closest:()=>({dataset:{tfSignature:key},insertAdjacentHTML(){}}),getContext:()=>new Proxy({},{get:()=>()=>{}}),getBoundingClientRect:()=>({left:0,top:0,width:800,height:208}),setPointerCapture(){}}]));
 const dialog={innerHTML:'',querySelector:s=>s==='[data-tf-message]'?status:s.includes('employeeDate')?dates.employeeDate:s.includes('trainerDate')?dates.trainerDate:null,querySelectorAll:s=>s==='canvas'?Object.values(pads):[],showModal(){},close(){this.closed=true;},setAttribute(){},addEventListener(){}};
 const sandbox={trainingFormIssues,trainingRequiredFields,emptyTrainingForm,FORM_SIGNERS,topics:{},trainingTasks:[],structuredClone,crypto:{randomUUID:()=>Math.random().toString()},Intl,Date,confirm:()=>false,window:{addEventListener(){},print(){}},document:{querySelector:()=>true,createElement:()=>dialog,body:{append(){}}}};
 vm.createContext(sandbox);vm.runInContext(source,sandbox);
 sandbox.options={equipment:{id:'test',title:'Appareil fictif',fields:{}},employees:[{key:'test',name:'Employé fictif'}],employeeKey:'test',task:'Utilisation',department:'Test',procedures:[],actorName:'Test',save:async body=>({entry:{id:'saved',data:structuredClone(body.data)}}),onSaved:async()=>{}};
 vm.runInContext('openTrainingForm(options)',sandbox);
 const run=code=>vm.runInContext(code,sandbox);
 const stroke=key=>{const e={button:0,pointerId:1,clientX:10,clientY:10,preventDefault(){}};pads[key].onpointerdown(e);pads[key].onpointermove({...e,clientX:80});pads[key].onpointerup(e);};
 return {run,dialog,status,stroke,sandbox};
}
test('une date de formation future se conserve à la réouverture et sur la fiche imprimable',async()=>{
 const f=fixture();f.run("model.date='2099-04-23';dirty=true");await f.run("save('draft')");
 f.run('openTrainingForm({...options,prior})');
 const print=f.run('paper(false)');
 assert.equal(f.run('model.date'),'2099-04-23');assert.match(print,/Formation planifiée/);assert.match(print,/2099-04-23/);
 assert.doesNotMatch(print,/Formation consignée et signée/);
});
test('une nouvelle fiche utilise la révision publiée et laisse chaque point non observé',()=>{
 const f=fixture();
 const guide={id:'v2',kind:'guide',data:{tasks:['Utilisation','Nettoyage'],documentId:'pdf-v2',title:'Fiche corrigée fictive',version:'Révision 2',criteria:[
  {id:'1',task:'Utilisation',text:'Contrôle fictif à vérifier',reference:'p. 2'},
  {id:'2',task:'Nettoyage',text:'Autre tâche',reference:'p. 1'}]}};
 Object.assign(f.sandbox.options,{guide,guides:[guide],procedures:[guide]});
 f.run('openTrainingForm(options)');
 assert.equal(f.run('model.guideRevision'),'v2');
 assert.equal(f.run('model.points.length'),2);
 assert.equal(f.run('model.points[0].result'),'unobserved');
 assert.match(f.run('paper(false)'),/Fiche corrigée fictive/);
 assert.match(f.run('paper(false)'),/pdf-v2/);
 const old={id:'original',data:{...emptyTrainingForm(),employeeKeys:['test'],tasks:['Utilisation'],reference:'Ancienne fiche',status:'completed'}};
 f.sandbox.options.prior=old;f.run('openTrainingForm(options)');
 assert.equal(f.run('model.reference'),'Ancienne fiche');
 assert.doesNotMatch(f.run('paper(false)'),/Contrôle fictif à vérifier/);
});
test('touches, dates et champs inchangés préservent les deux signatures',()=>{
 const f=fixture();f.stroke('employee');f.stroke('trainer');
 assert.equal(f.run('model.signatures.employee.length'),1);assert.equal(f.run('model.signatures.trainer.length'),1);
 const before=f.run('JSON.stringify(model.signatures)');
 const value=f.run('model.employeeDate');
 f.dialog.oninput({target:{dataset:{tf:'employeeDate'},type:'date',value,hasAttribute:()=>false}});
 f.dialog.onclick({target:{closest:()=>null}});
 assert.equal(f.run('JSON.stringify(model.signatures)'),before);
 const changed={dataset:{tf:'trainer'},type:'text',value:'Modification refusée',hasAttribute:()=>false};f.dialog.oninput({target:changed});
 assert.equal(changed.value,'');assert.equal(f.run('JSON.stringify(model.signatures)'),before);
});
test('finalisation, erreurs et réouverture : signatures conservées et aucun brouillon',async()=>{
 const f=fixture();f.stroke('employee');f.stroke('trainer');
 await f.run("save('completed')");assert.match(f.status.textContent,/Pour finaliser/);assert.equal(f.run('model.signatures.employee.length'),1);
 f.run("Object.assign(model,{date:today(),trainer:'Formateur fictif',reference:'Méthode test',content:'Contenu test'})");
 f.sandbox.options.onSaved=async()=>{throw Error('refresh failed');};
 await f.run("save('completed')");assert.equal(f.run('model.status'),'completed');assert.equal(f.run('dirty'),false);
 assert.doesNotMatch(f.dialog.innerHTML,/Brouillon|brouillon/);assert.match(f.dialog.innerHTML,/Signature manuscrite/);assert.match(f.dialog.innerHTML,/Corriger cette fiche/);
 f.run('openTrainingForm({...options,prior})');assert.doesNotMatch(f.dialog.innerHTML,/Brouillon|brouillon/);
});

test('choisir et compléter les dates après les deux signatures ne perd aucun tracé',async()=>{
 const f=fixture();f.stroke('employee');f.stroke('trainer');const before=f.run('JSON.stringify(model.signatures)');
 f.sandbox.confirm=()=>{throw Error('Un choix de date du brouillon ne doit pas demander de refaire les signatures');};
 for(const key of ['date','observationDate','dueDate','employeeDate','trainerDate'])for(const value of ['', '2026-11-06','2026-11-07']){
  f.dialog.oninput({target:{dataset:{tf:key},type:'date',value,hasAttribute:()=>false}});
  assert.equal(f.run('JSON.stringify(model.signatures)'),before);
  assert.equal(f.run('model.'+key),value);
 }
 f.run("Object.assign(model,{trainer:'Formateur test',content:'Contenu test',reference:'Source test'})");
 await f.run("save('draft')");
 f.dialog.oninput({target:{dataset:{tf:'date'},type:'date',value:'2026-11-06',hasAttribute:()=>false}});
 await f.run("save('completed')");assert.equal(f.run('model.status'),'completed');assert.equal(f.run('JSON.stringify(model.signatures)'),before);
});

test('enregistrer, fermer, reprendre et modifier un brouillon sans motif de correction',async()=>{
 const f=fixture();f.run("model.content='Explications commencées';dirty=true");
 await f.run("save('draft',true)");assert.equal(f.dialog.closed,true);assert.equal(f.run('dirty'),false);
 f.run('openTrainingForm({...options,prior})');assert.equal(f.run('model.content'),'Explications commencées');assert.doesNotMatch(f.dialog.innerHTML,/Motif de la correction/);
 f.run("model.content+=' puis complétées';dirty=true");await f.run("save('draft')");
 assert.equal(f.run('prior.data.content'),'Explications commencées puis complétées');assert.equal(f.run('dirty'),false);
});
test('échec réseau : la saisie reste ouverte; une nouvelle tentative identique conserve son identifiant',async()=>{
 const f=fixture(),calls=[];f.sandbox.options.save=async body=>{calls.push(structuredClone(body));throw Error('Connexion interrompue');};
 f.run("model.content='À conserver';dirty=true");await f.run("save('draft',true)");
 assert.equal(f.run('dirty'),true);assert.notEqual(f.dialog.closed,true);assert.equal(f.run('model.content'),'À conserver');
 await f.run("save('draft')");assert.equal(calls[0].id,calls[1].id);
 f.run("model.content='Texte corrigé';dirty=true");await f.run("save('draft')");assert.notEqual(calls[1].id,calls[2].id);
});

test('fiche simple : cases décochées, saisie rapide, reprise et impression fidèles',async()=>{
 const f=fixture();const guide={id:'simple-guide',data:{tasks:['Utilisation'],documentId:'pdf',title:'Fiche appareil',version:'1',criteria:[{id:'1',task:'Utilisation',text:'Point à transmettre',reference:'p. 1'}]}};
 Object.assign(f.sandbox.options,{guide,guides:[guide],procedures:[guide]});f.run('openTrainingForm(options)');
 assert.match(f.dialog.innerHTML,/type="checkbox" data-tf-point="0"/);
 assert.doesNotMatch(f.dialog.innerHTML,/select data-tf-point|Note sur ce point|Mesures et suivi|Date réelle d’observation|Nom du superviseur/);
 assert.equal(f.run('model.points[0].result'),'unobserved');
 f.dialog.oninput({target:{dataset:{tfPoint:'0'},type:'checkbox',checked:true,value:'on',hasAttribute:k=>k==='data-tf-point'}});
 assert.equal(f.run('model.points[0].result'),'ok');
 await f.run("save('draft')");f.run('openTrainingForm({...options,prior})');
 assert.match(f.run('paper(false)'),/☑/);assert.equal(f.run('model.formStyle'),'checklist');
 assert.ok(!trainingRequiredFields(f.run('model')).includes('supervisor'));
});

test('une machine : plusieurs volets, un point commun coché une fois et une seule paire de signatures',async()=>{
 const f=fixture();const guide={id:'multi',data:{tasks:['Utilisation','Nettoyage','Produit déplacé ou coincé'],documentId:'pdf',title:'Guide complet',version:'1',criteria:[{id:'1',task:'Utilisation',text:'Arrêter la machine',reference:'p. 1'},{id:'2',task:'Nettoyage',text:'Arrêter la machine',reference:'p. 2'},{id:'3',task:'Produit déplacé ou coincé',text:'Arrêter la machine',reference:'p. 3'}]}};
 Object.assign(f.sandbox.options,{guide,guides:[guide],procedures:[guide]});f.run('openTrainingForm(options)');
 assert.equal((f.dialog.innerHTML.match(/Arrêter la machine/g)||[]).length,1);
 assert.equal((f.dialog.innerHTML.match(/<canvas/g)||[]).length,2);
 f.dialog.oninput({target:{dataset:{tfPoint:'0',tfPoints:'0,1,2'},type:'checkbox',checked:true,value:'on',hasAttribute:k=>k==='data-tf-point'}});
 assert.ok(f.run("model.points.every(p=>p.result==='ok')"));await f.run("save('draft')");
 assert.equal(f.run('prior.data.tasks.length'),3);f.run('openTrainingForm({...options,prior})');assert.match(f.run('paper(false)'),/Utilisation · Nettoyage · Produit déplacé ou coincé/);
});

test('une procédure appareil fournit le document, les points et les volets sans ressaisie',async()=>{
 const f=fixture(),procedure={id:'knives-procedure',kind:'procedure',data:{tasks:['Utilisation','Nettoyage'],documentId:'knives-pdf',title:'Couteaux — fiche appareil',version:'Juillet 2023',criteria:[{id:'1',task:'Utilisation',text:'Point existant',reference:'p. 1'},{id:'2',task:'Nettoyage',text:'Nettoyer',reference:'p. 1'}]}};
 const prior={id:'draft',data:{...emptyTrainingForm(),formStyle:'checklist',tasks:['Utilisation'],employeeKeys:['test'],procedureId:procedure.id,points:[{...procedure.data.criteria[0],result:'ok',note:''}]}};
 Object.assign(f.sandbox.options,{prior,guide:procedure,guides:[procedure],procedures:[procedure]});f.run('openTrainingForm(options)');
 assert.equal(f.run('model.reference'),procedure.data.title);assert.equal(f.run('model.guideRevision'),undefined);assert.equal(f.run('model.points[0].result'),'ok');assert.equal(f.run('model.points[1].result'),'unobserved');assert.equal(f.run('dirty'),true);
 assert.match(f.run('paper(false)'),/knives-pdf/);assert.match(f.run('paper(false)'),/Couteaux — fiche appareil/);
 await f.run("save('draft')");assert.equal(f.run('prior.data.procedureId'),procedure.id);assert.equal(f.run('prior.data.tasks.length'),2);
});
