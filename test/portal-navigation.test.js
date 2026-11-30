import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createPanelLoadQueue} from '../public/panel-load-queue.js';

const employeeSource=(await readFile(new URL('../public/employee-files.js',import.meta.url),'utf8')).replace(/^import .*;$/gm,'').replace(/^await load\(\);$/m,'');
function employeeFixture(){
 const nodes=new Map(),listeners={};
 const node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',addEventListener(){},open:false});return nodes.get(id);};
 const ctx={URLSearchParams,createPanelLoadQueue,location:{search:'',hash:''},document:{querySelector:node},window:{addEventListener:(event,fn)=>listeners[event]=fn},fetch:null};
 vm.createContext(ctx);vm.runInContext(employeeSource,ctx);return {ctx,run:s=>vm.runInContext(s,ctx),node};
}
test('attribution en groupe : sans modèle publié, aucun formulaire ni destinataire',()=>{
 const f=employeeFixture();f.run("state={employees:[],templates:[{published:false}],canManage:true};campaign()");
 const html=f.node('#content').innerHTML;assert.match(html,/Envoi massif/);assert.match(html,/Aucun modèle publié/);assert.doesNotMatch(html,/<form|name="people"/);assert.match(html,/#formulaires/);
});
test('navigation : une réponse de la section précédente ne remplace pas le nouvel écran',async()=>{
 const f=employeeFixture();let finish;
 f.ctx.fetch=()=>new Promise(resolve=>finish=resolve);
 const pending=f.run("api('training')");f.run('renderEpoch++');
 finish({ok:true,json:async()=>({rows:[]})});
 await assert.rejects(pending,e=>e.stale===true);
 f.ctx.fetch=async()=>({ok:true,json:async()=>({rows:[]})});assert.deepEqual(await f.run("api('training')"),{rows:[]});
});
test('un double clic n’envoie qu’une écriture; un échec permet une reprise',async()=>{
 const f=employeeFixture();let count=0,finish;f.ctx.save=()=>{count++;return new Promise(resolve=>finish=resolve);};
 f.run('handler=action(save)');const first=f.run('handler()');await f.run('handler()');assert.equal(count,1);finish();await first;
 f.ctx.save=()=>Promise.reject(Error('Échec fictif'));f.run('handler=action(save)');await f.run('handler()');assert.equal(f.node('#notice').textContent,'Échec fictif');
});
test('le dossier regroupe les volets d’une seule fiche sans répéter la preuve signée',()=>{
 const f=employeeFixture();f.ctx.rows=['Utilisation','Nettoyage','Produit déplacé ou coincé'].map(task=>({employeeKey:'store:1',equipmentId:'machine',equipment:'Machine fictive',task,formId:'fiche',status:'Terminée',date:'2026-11-28',result:'À vérifier',proofs:[{entryId:'fiche',documentId:'pdf',name:'Original signé.pdf'}]}));
 const html=f.run('trainingRowsHTML(rows)');assert.equal((html.match(/data-training-form=/g)||[]).length,1);assert.equal((html.match(/Original signé.pdf/g)||[]).length,1);assert.match(html,/Utilisation · Nettoyage · Produit déplacé ou coincé/);assert.doesNotMatch(html,/À vérifier/);
});
const portalSource=(await readFile(new URL('../public/training-portal.js',import.meta.url),'utf8')).replace(/^import .*;$/gm,'').replace(/export /g,'');
test('les filtres du registre restent dans le registre; les fiches papier participent au suivi',()=>{
 const root={innerHTML:'',querySelector(){return {focus(){}};}};
 const ctx={document:{},Date,register:{},rootFixture:root};vm.createContext(ctx);vm.runInContext(portalSource,ctx);
 vm.runInContext("root=rootFixture;state={assignments:[],forms:[{id:'signed',employeeKey:'store:1',equipment_id:'eq',status:'completed',date:'2026-11-14',task:'Utilisation',paperDocumentId:'pdf'},{id:'future',employeeKey:'store:1',equipment_id:'eq2',status:'draft',date:'2099-01-01',task:'Nettoyage'}],equipment:[{id:'eq',title:'Machine fictive',department_id:1},{id:'eq2',title:'Autre machine',department_id:1}],employees:[{key:'store:1',name:'Camille fictive'}],departments:[{id:1,name:'Charcuterie'}],actor:{kind:'admin'},guides:[],rules:[],mailReady:true};draw();",ctx);
 assert.match(root.innerHTML,/Catalogue et obligations/);
 assert.match(root.innerHTML,/Définissez les tâches obligatoires/);
 assert.doesNotMatch(root.innerHTML,/data-section="workers"/);
 // Exercise the retained legacy renderer explicitly, independently of the admin landing page.
 vm.runInContext("section='workers';draw()",ctx);
 assert.match(root.innerHTML,/1<\/strong><span>Terminées/);
 root.innerHTML='REGISTRE';root.onchange({target:{dataset:{filter:'department'},value:'1',closest:()=>null}});assert.equal(root.innerHTML,'REGISTRE');
 vm.runInContext("status='completed';draw()",ctx);assert.match(root.innerHTML,/references\/pdf/);assert.match(root.innerHTML,/dossiers-employes#dossiers\/store:1/);
 assert.doesNotMatch(root.innerHTML,/Aucune formation dans cette sélection/);
 vm.runInContext("status='planned';draw()",ctx);assert.match(root.innerHTML,/Autre machine/);assert.doesNotMatch(root.innerHTML,/references\/pdf/);
});
