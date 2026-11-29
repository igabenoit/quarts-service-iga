import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {employeeDossierUrl} from '../public/employee-return.js';
const source=(await readFile(new URL('../public/employee-profile.js',import.meta.url),'utf8')).replace(/^import .*;$/gm,'').replace('export function','function');
class Element extends EventTarget{
 constructor(){super();this.children=[];this.dataset={};this.attributes={};}
 append(...nodes){for(const n of nodes){if(n.parent)n.parent.children=n.parent.children.filter(c=>c!==n);n.parent=this;this.children.push(n);}}
 prepend(n){this.append(n);this.children.unshift(this.children.pop());}
 after(n){this.parent.append(n);}
 get firstElementChild(){return this.children[0];}
 setAttribute(k,v){this.attributes[k]=v;}
 querySelector(){return null;}
 focus(){this.focused=true;}
}
test('fiche : regroupement, onglet mémorisé par employé et anciens écouteurs retirés',()=>{
 const storage=new Map(),root=new Element(),header=new Element(),doc=new Element(),training=new Element(),mail=new Element();
 training.dataset.profileSection='formations';mail.dataset.profileSection='courriels';root.append(header,doc,training,mail);
 const context={AbortController,document:{createElement:()=>new Element()},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}};vm.createContext(context);vm.runInContext(source,context);
 const first=context.mountEmployeeProfile(root,'service:36','direction');
 assert.equal(doc.parent.id,'employee-section-documents');assert.equal(training.parent.id,'employee-section-formations');assert.equal(mail.parent.id,'employee-section-courriels');
 first.select('formations');assert.equal(training.parent.hidden,false);assert.equal(doc.parent.hidden,true);
 const previous=root.profileListeners;root.children=[];root.append(new Element());context.mountEmployeeProfile(root,'service:36','direction');
 assert.equal(previous.signal.aborted,true);assert.equal(root.children.find(n=>n.id==='employee-section-formations').hidden,false);
 root.children=[];root.append(new Element());context.mountEmployeeProfile(root,'store:1','direction');assert.equal(root.children.find(n=>n.id==='employee-section-documents').hidden,false);
});
test('retour ciblé : conserve le rôle et refuse une destination arbitraire',()=>{
 assert.equal(employeeDossierUrl('service:36','gerant'),'/dossiers-employes?vue=gerant#dossiers/service:36');
 assert.equal(employeeDossierUrl('https://example.org','bad'),'/dossiers-employes?vue=direction');
});
