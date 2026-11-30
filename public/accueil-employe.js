import {employeeDossierUrl} from './employee-return.js';
import {buildPersonalInformation} from './accueil-renseignements.js';
import {configureTuacFields} from './tuac-phone.js';
import {renderEmployeeProgress} from './accueil-progress.js';
import {goServiceHTML} from './go-service-panel.js';
import {buildRetirement} from './accueil-retraite.js';
import {buildEmergency} from './accueil-urgence.js';
import {buildSst} from './accueil-sst.js';
import {buildGeneralSst} from './accueil-sst-general.js';
import {buildCheque} from './accueil-cheque.js';
import {sstWelcomeTitle,sstWelcomeSubtitle,sstWelcomeInstructions} from './onboarding-messages.js';
const token=location.hash.slice(1);
const onsite=new URLSearchParams(location.search).has('sur-place');
const localParams=new URLSearchParams(location.hash.slice(1));
const onsiteView=new URLSearchParams(location.search).get('vue')==='gerant'?'gerant':'direction';
const trainingReturn=new URLSearchParams(location.search).get('retour')==='formations';
const onsiteReturn=()=>trainingReturn?'/formations?volet=sst':employeeDossierUrl(localParams.get('key'),onsiteView);
const list=document.querySelector('#list'),editor=document.querySelector('#editor'),status=document.querySelector('#status');
let dirty=false;
editor.addEventListener('input',()=>{dirty=true;});
window.addEventListener('beforeunload',event=>{if(onsite&&dirty){event.preventDefault();event.returnValue='';}});
function saved(state){dirty=false;if(onsite){location.assign(onsiteReturn());return;}show(state);}
const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
async function call(action,body={}){
 const url=onsite?'/api/employee-files/onboarding/sur-place/'+action+'?'+new URLSearchParams({key:localParams.get('key'),view:onsiteView}):'/api/accueil-employe/'+action;
 if(onsite)body.kind=localParams.get('kind');
 const r=await fetch(url,{method:'POST',cache:'no-store',credentials:onsite?'same-origin':'omit',headers:{'Content-Type':'application/json','X-Employee-Files':'1',...(onsite?{}:{Authorization:'Bearer '+token})},body:JSON.stringify(body)});
 if(action==='lecture'&&r.ok)return r.blob();
 const result=await r.json();if(!r.ok){const error=Error(result.error);error.status=r.status;throw error;}return result;
}
function show(state){
 list.replaceChildren();editor.replaceChildren();
 if(onsite){
  document.querySelector('h1').textContent=state.employee;
  const back=node('a',trainingReturn?'← Retour au suivi SST':'← Retour au dossier de '+state.employee);back.href=onsiteReturn();back.onclick=event=>{if(dirty&&!confirm('Quitter sans enregistrer votre section?'))event.preventDefault();else dirty=false;};list.append(back);
  const d=state.documents[0];
  if(!d.done){openForm(state,d);return;}
  list.append(node('p',d.title+' · PDF signé et classé.'));
  const link=node('a','Ouvrir et imprimer le PDF signé');link.href='/lecture-pdf.html#'+new URLSearchParams({id:d.originalId,view:onsiteView,key:localParams.get('key')});list.append(link);return;
 }
 list.append(node('p','Échéance · '+String(state.due).slice(0,10)));
 const training=node('div');training.innerHTML=goServiceHTML(state.goService);list.append(training);
 if(state.documents.some(d=>['sst','sst_general'].includes(d.kind)&&!d.employeeSigned&&!d.done)){
  const reminder=node('div'),subtitle=node('p');reminder.className='banner';subtitle.append(node('strong',sstWelcomeSubtitle));reminder.append(node('strong',sstWelcomeTitle),subtitle,node('p',sstWelcomeInstructions));list.append(reminder);
 }
 renderEmployeeProgress(list,state,openForm);
}
function openForm(state,d){
 const form=node('form');form.className='panel';editor.replaceChildren(form);form.append(node('h2',d.title));
 if(d.kind==='cheque'){buildCheque(form,state,d,{token,status,reload:async()=>show(await call('state'))});editor.scrollIntoView();return;}
 if(d.kind==='tuac')form.append(node('p','Une seule signature remplit les trois fiches. Pour imprimer, chargez la feuille originale des TUAC et choisissez Lettre, recto, taille réelle (100 %).'));
 if(d.awaitingDirection){
  form.append(node('p','L’employé a signé sa partie. Ses renseignements et sa signature sont verrouillés; complétez uniquement votre section.'));
  const original=node('a','Voir la partie signée par l’employé');original.href='/lecture-pdf.html#'+new URLSearchParams({id:d.employeeOriginalId,view:onsiteView,key:localParams.get('key')});original.target='_blank';original.rel='noopener';form.append(original);
 }
 const fields=new Map(), labels={Emploi:'Date d’emploi',Signature:'Date de signature',Naissance:'Date de naissance',Indicatif:'Indicatif régional (3 chiffres)',Téléphone:'Téléphone (7 chiffres)',Rue:'Numéro et rue',Appartement:'Appartement (facultatif)'};
 if(['renseignements','retraite','tuac'].includes(d.kind)&&onsite){
  if(d.kind==='retraite')buildRetirement(form,d.draft,fields,true);
  else if(d.kind==='renseignements')buildPersonalInformation(form,d.draft,fields,true);
  else{const label=node('label','Date d’emploi · Direction seulement'),input=node('input');input.type='date';input.required=true;input.value=d.draft.Emploi||'';label.append(input);form.append(label);fields.set('Emploi',input);}
  const check=node('input');check.type='checkbox';const consent=node('label');consent.append(check,' J’ai pris connaissance de la politique de confidentialité.');
  const privacy=node('details');privacy.append(node('summary','Politique de confidentialité'),node('p',state.policy.text));form.append(privacy,consent);
  const save=node('button',d.awaitingDirection?'Finaliser et revenir au dossier':'Enregistrer et revenir au dossier');save.type='button';form.append(save);
  const next=node('p'),invitation=node('a','Choisir les documents à envoyer à cet employé');
  invitation.href='/dossiers-employes?vue=direction#dossiers/'+localParams.get('key');next.append(invitation);form.append(next);
  save.onclick=async()=>{
   if(!check.checked){status.textContent='Veuillez confirmer la lecture de la politique.';return;}
   if(!form.reportValidity())return;save.disabled=true;
   try{const result=await call(d.awaitingDirection?'finalize':'save',{kind:d.kind,version:d.version,policy:state.policy.id,answers:Object.fromEntries([...fields].map(([key,input])=>[key,input.value]))});saved(result);status.textContent=d.awaitingDirection?'Document finalisé. La partie signée de l’employé est conservée.':'Section direction enregistrée.';}catch(error){status.textContent=error.message;}finally{save.disabled=false;}
  };
  form.onsubmit=e=>e.preventDefault();return;
 }
 const personal=d.kind==='renseignements'?buildPersonalInformation(form,d.draft,fields,false):null;
 if(['sst','sst_general','ethique'].includes(d.kind)){
  const read=node('button',d.kind==='sst_general'?'Ouvrir le programme d’accueil SST (PDF remplissable)':d.kind==='sst'?'Ouvrir l’ancienne annexe SST (PDF remplissable)':'Télécharger le code d’éthique et lire les attestations (PDF, 52 pages)');read.type='button';
  read.onclick=async()=>{try{
   const blob=await call('lecture',{kind:d.kind}),url=URL.createObjectURL(blob),link=node('a');
   link.href=url;link.download=d.kind==='sst_general'?'Programme accueil général SST - 2026.pdf':d.kind==='sst'?'Annexe 11.1 - Accueil SST.pdf':'Code d’éthique et politiques - septembre 2025.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(error){status.textContent=error.message;}};
  form.append(read);
 }
 if(d.kind==='sst')buildSst(form,d.draft,fields,onsite);
 if(d.kind==='sst_general')buildGeneralSst(form,d.draft,fields,onsite,d.awaitingDirection);
 if(d.kind==='ethique'){
  const confirmations={Respect:'Page 40 · Je signe le registre de la politique de respect au travail.',Vente:'Page 51 · Je reconnais avoir été informé des obligations relatives à la vente aux mineurs décrites dans cette attestation.',Réception:'Page 52 · Je certifie avoir reçu le code d’éthique et les politiques et j’accepte les dispositions de l’accusé de réception.'};
  for(const key of d.fields){
   const label=node('label',confirmations[key]||(key==='Signature'?'Date de signature':key==='Poste'?'Titre du poste':key));
   const input=node('input');input.name=key;input.required=true;
   if(confirmations[key]){input.type='checkbox';input.checked=d.draft[key]==='yes';label.prepend(input);}
   else{input.type=key==='Signature'?'date':'text';input.maxLength=100;input.value=d.draft[key]||'';label.append(input);}
   fields.set(key,input);form.append(label);
  }
  form.append(node('p','Ta signature sera apposée aux trois emplacements de l’employé. Le nom et la signature du supérieur immédiat figurent déjà à la page 52.'));
 }
 const validateRetirement=d.kind==='retraite'?buildRetirement(form,d.draft,fields):null;
  const validateEmergency=d.kind==='urgence'?buildEmergency(form,d.draft,fields):null;
 if(!['renseignements','ethique','sst','sst_general'].includes(d.kind)&&!validateRetirement&&!validateEmergency)for(const key of d.fields){
  const label=node('label',key==='Emploi'&&d.kind==='tuac'?'Date d’emploi · Direction seulement':labels[key]||key),i=node('input');
  i.type=['Naissance','Emploi','Signature'].includes(key)?'date':key==='Courriel'?'email':'text';i.maxLength=200;i.required=true;i.value=d.draft[key]||'';
  if(d.kind==='tuac'&&key==='Emploi'){i.readOnly=true;i.required=false;i.setAttribute('aria-readonly','true');}else fields.set(key,i);
  label.append(i);form.append(label);
 }
 const prepareTuac=d.kind==='tuac'?configureTuacFields(fields):null;
 const policy=node('details');policy.append(node('summary','Politique de confidentialité'),node('p',state.policy.text));
 const check=node('input');check.type='checkbox';const label=node('label');label.append(check,' J’ai pris connaissance de la politique.');form.append(policy,label,node('h3','Signature'));
 const c=node('canvas');c.width=800;c.height=200;c.setAttribute('aria-label','Tracez votre signature');form.append(c);
 if(d.kind==='tuac')c.classList.add('tuac-signature');
 if(d.awaitingDirection)c.hidden=true;
 if(d.directionRequired&&!onsite)form.append(node('p','Votre signature confirme votre partie. La direction complétera les champs qui lui sont réservés; vos réponses et votre signature seront conservées.'));
 const ctx=c.getContext('2d');let strokes=[],line,active;
 const point=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height].map(v=>Math.max(0,Math.min(1,v)));};
 c.onpointerdown=e=>{if(active!=null)return;active=e.pointerId;c.setPointerCapture(active);line=[point(e)];strokes.push(line);ctx.beginPath();ctx.moveTo(line[0][0]*800,line[0][1]*200);};
 c.onpointermove=e=>{if(e.pointerId!==active)return;const p=point(e);line.push(p);ctx.lineTo(p[0]*800,p[1]*200);ctx.stroke();};
 c.onpointerup=c.onpointercancel=()=>{active=null;};
 const erase=node('button','Effacer la signature');erase.type='button';erase.onclick=()=>{ctx.clearRect(0,0,800,200);strokes=[];};form.append(erase);
 if(d.awaitingDirection)erase.hidden=true;
 let supervisorStrokes=[];
 if(onsite&&d.kind==='sst_general'){
  form.append(node('h3','Signature du responsable SST'));
  form.append(node('p','À tracer uniquement par la personne qui a réellement présenté l’accueil ou vérifié les tâches.'));
  const extra=node('canvas');extra.width=800;extra.height=200;extra.setAttribute('aria-label','Signature du responsable');form.append(extra);
  const painter=extra.getContext('2d');let activeSupervisor=null,supervisorLine;
  const scaled=e=>{const bounds=extra.getBoundingClientRect();return [(e.clientX-bounds.left)/bounds.width,(e.clientY-bounds.top)/bounds.height].map(v=>Math.min(1,Math.max(0,v)));};
  extra.onpointerdown=e=>{if(activeSupervisor!==null)return;activeSupervisor=e.pointerId;extra.setPointerCapture(e.pointerId);supervisorLine=[scaled(e)];supervisorStrokes.push(supervisorLine);painter.beginPath();painter.moveTo(supervisorLine[0][0]*800,supervisorLine[0][1]*200);};
  extra.onpointermove=e=>{if(e.pointerId!==activeSupervisor)return;const p=scaled(e);supervisorLine.push(p);painter.lineTo(p[0]*800,p[1]*200);painter.stroke();};
  extra.onpointerup=extra.onpointercancel=()=>{activeSupervisor=null;};
  const eraseSupervisor=node('button','Effacer la signature du responsable');eraseSupervisor.type='button';eraseSupervisor.onclick=()=>{painter.clearRect(0,0,800,200);supervisorStrokes=[];};form.append(eraseSupervisor);
 }
 for(const [action,title] of [['save','Enregistrer et reprendre plus tard'],[d.awaitingDirection?'finalize':'sign',d.awaitingDirection?'Finaliser le document':d.directionRequired?'Signer ma partie':'Signer et classer le PDF']]){
  const b=node('button',onsite?((action==='save'?'Enregistrer':'Finaliser')+(trainingReturn?' et revenir au suivi SST':' et revenir au dossier')):title);b.type='button';form.append(b);
  b.onclick=async()=>{if(!check.checked){status.textContent='Veuillez confirmer la lecture de la politique.';return;}prepareTuac?.();if(action!=='save'){validateRetirement?.();validateEmergency?.();if(!form.reportValidity())return;}
   b.disabled=true;try{const result=await call(action,{kind:d.kind,version:d.version,policy:state.policy.id,answers:Object.fromEntries([...fields].filter(([,i])=>!i.matches(':disabled')).map(([k,i])=>[k,i.type==='checkbox'?(i.checked?'yes':'no'):i.value])),strokes:action==='sign'?strokes:[],supervisorStrokes:action!=='save'?supervisorStrokes:[]});saved(result);status.textContent=action==='save'?'Brouillon enregistré.':result.documents.find(doc=>doc.kind===d.kind)?.awaitingDirection?'Votre partie est signée. La direction doit maintenant finaliser le document.':'Document finalisé et classé.';}catch(e){status.textContent=e.message;}finally{b.disabled=false;}};
 }
 form.onsubmit=e=>e.preventDefault();editor.scrollIntoView();
}
function showLoadError(error){
 status.textContent=error.message;
 if(onsite&&error.status===401){
  document.querySelector('h1').textContent=trainingReturn?'Formation SST de votre employé':'Dossier de votre employé';
  list.replaceChildren();editor.replaceChildren();
  status.textContent='Connectez-vous avec votre accès de gérant ou de direction pour ouvrir cette formation.';
  const login=node('a','Se connecter et ouvrir la formation');
  login.className='button';login.style.cssText='display:inline-block;padding:16px 20px;background:#195344;color:white;border-radius:8px;text-decoration:none;font-weight:bold';
  login.href='/connexion?returnTo='+encodeURIComponent(location.pathname+location.search+location.hash);
  list.append(login);
 }
}
call('state').then(show).catch(showLoadError);
