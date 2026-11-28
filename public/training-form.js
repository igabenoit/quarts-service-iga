import {trainingFormIssues,trainingRequiredFields} from './training-form-validation.js';
import {emailPaper} from './sst-email-paper.js';
import {emptyTrainingForm,FORM_SIGNERS} from './training-form-schema.js';
import {trainingTasks,topics} from './equipment-training-sheet.js';
for(const href of ['/incident-report.css','/training-form.css']){if(!document.querySelector('link[href="'+href+'"]')){const l=document.createElement('link');l.rel='stylesheet';l.href=href;document.head.append(l);}}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let dialog,ctx,model,prior,dirty=false,busy=false,requestId='',editing=true,lastAttempt='',showErrors=false;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
export function canLeaveForm(){return !busy&&(!dirty||confirm('Les dernières modifications ne sont pas enregistrées. Annulez pour revenir au formulaire et choisir « Enregistrer et reprendre plus tard ». Quitter quand même ?'));}
export function clearForm(){dialog?.close();dirty=false;}
function message(text,error=false){const el=dialog.querySelector('[data-tf-message]');el.textContent=text;el.setAttribute('role',error?'alert':'status');if(error)el.scrollIntoView({block:'center'});}
const field=(key,label,value,edit,type='text',multi=false)=>`<label class="ir-field"><span>${esc(label)}</span>${edit?(multi?`<textarea data-tf="${key}" maxlength="${key.startsWith('pointnote:')?1500:['note','immediate'].includes(key)?3000:6000}" rows="4">${esc(value)}</textarea>`:`<input data-tf="${key}" type="${type}" value="${esc(value)}" maxlength="${key==='reference'?1000:key==='version'?100:120}">`):`<div class="ir-value">${esc(value)||'—'}</div>`}</label>`;
function svg(strokes){return `<svg class="ir-signature-image" viewBox="0 0 1000 260" role="img" aria-label="Signature manuscrite">${strokes.map(s=>s.length===1?`<circle cx="${s[0][0]}" cy="${s[0][1]*.26}" r="3"/>`:`<polyline points="${s.map(([x,y])=>x+','+y*.26).join(' ')}" fill="none" stroke="#17302c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`;}
function formStateLabel(data){
 return data.status==='completed'?'Formation consignée et signée':data.date>today()?'Formation planifiée':'Brouillon à compléter';
}
function updateDateDisplay(){
 const planned=model.date>today();
 const draft=dialog.querySelector('[data-tf-save="draft"]');
 const finalize=dialog.querySelector('[data-tf-save="completed"]');
 const state=dialog.querySelector('[data-tf-state]');
 if(draft)draft.textContent='Enregistrer le brouillon';
 if(finalize)finalize.hidden=false;
 if(state)state.textContent=formStateLabel(model);
}
function legacyTrainingFormPaper(data,{equipment,employeeName,task,department,procedures=[],guides=[],referenceUrl},edit=false){
 const f=(key,label,type='text',multi=false)=>field(key,label,data[key],edit,type,multi);
 const p=procedures.find(x=>x.id===data.procedureId);
 const guide=[...guides,...procedures].find(g=>g.id===(data.guideRevision||data.procedureId));
 const choices=[['explained','Explications données'],['demonstrated','Démonstration faite par le formateur'],['practiced','Mise en pratique par l’employé'],['questions','Questions et compréhension vérifiées']];
 const results={unobserved:'Non observé',ok:'Maîtrisé / observé satisfaisant',review:'À revoir'};
 return `<div class="ir-document tf-document"><section class="ir-page"><h2 class="ir-document-title">Fiche de formation à un équipement</h2><p>IGA Extra Famille Benoit · <span data-tf-state>${formStateLabel(data)}</span></p>
 <h3 class="ir-band">1. Identification</h3><div class="ir-two ir-bordered">${field('equipment','Appareil',equipment.title,false)}${field('model','Fabricant et modèle',equipment.fields?.model,false)}${field('serial','Numéro de série',equipment.fields?.serial,false)}${field('department','Département / emplacement',department+' · '+(equipment.fields?.location||''),false)}
 ${edit?`<label class="ir-field"><span>Employé</span><select data-tf-person ${prior?'disabled':''}><option value="">Choisir un employé</option>${ctx.employees.map(e=>`<option value="${esc(e.key)}" ${e.key===model.employeeKey?'selected':''}>${esc(e.name)}</option>`).join('')}</select></label>`:field('employee','Employé',employeeName,false)}${field('task','Tâche couverte par cette fiche',task,false)}${f('date',data.status==='completed'?'Date de formation':'Date de formation (prévue ou réalisée)','date')}${f('trainer','Nom du formateur')}</div>
 <h3 class="ir-band">2. Formation donnée</h3><div class="ir-bordered"><div class="ir-cell">${choices.map(([k,label])=>`<label class="ir-check">${edit?`<input type="checkbox" data-tf="${k}" ${data[k]?'checked':''}>`:data[k]?'☑':'☐'} ${label}</label>`).join('')}</div>${f('reference','Document ou méthode réellement utilisé')}${f('version','Version / révision (si connue)')}${!edit&&data.content?f('content','Contenu enseigné, explications et démonstration','text',true):''}<div class="ir-cell"><p>Repères pour préparer le contenu (à adapter à la procédure de cet appareil) :</p>${guide?`<p><a href="${esc(referenceUrl?referenceUrl(guide.data.documentId):"/sst#file="+guide.data.documentId)}" target="_blank" rel="noopener">${esc(guide.data.title)}</a></p>`:''}<ul>${((guide&&guide.data.criteria.filter(c=>c.task===task).map(c=>c.text+' ('+c.reference+')'))||topics[task]||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div></div>
 <h3 class="ir-band">3. Observation pratique</h3><div class="ir-bordered"><div class="ir-cell"><p>La formation et les signatures ne valident pas automatiquement la pratique. Les points non observés restent indiqués comme tels.</p></div>${edit?`<label class="ir-field"><span>Fiche de référence ou procédure pour les critères pratiques</span><select data-tf="procedureId"><option value="">Aucune — observation pratique non évaluée</option>${procedures.map(x=>`<option value="${x.id}" ${data.procedureId===x.id?'selected':''}>${esc(x.data.title)} · ${esc(x.data.version)}</option>`).join('')}</select></label>`:field('procedure','Procédure des critères pratiques',p?p.data.title+' · '+p.data.version:'Aucune — observation pratique non évaluée',false)}<div class="ir-two">${f('observationDate','Date réelle d’observation','date')}${f('supervisor','Nom du superviseur')}</div>
 ${data.points.length?data.points.map((x,i)=>`<div class="ir-cell"><strong>${esc(x.text)}</strong><p>${esc(x.reference)}</p>${edit?`<label class="ir-field"><span>Résultat — point ${i+1}</span><select data-tf-point="${i}">${Object.entries(results).map(([k,v])=>`<option value="${k}" ${x.result===k?'selected':''}>${v}</option>`).join('')}</select></label>${field('pointnote:'+i,'Note sur ce point',x.note,true,'text',true)}`:`<p>${esc(results[x.result])}</p><p>${esc(x.note)}</p>`}</div>`).join(''):'<p class="ir-cell">Aucun critère approuvé sélectionné. Vous pouvez consigner la formation réellement donnée; l’évaluation pratique reste « À vérifier ».</p>'}${f('note','Observations complémentaires / limites','text',true)}</div></section>
 <section class="ir-page"><h3 class="ir-band">4. Mesures et suivi</h3><div class="ir-bordered">${f('immediate','Mesure immédiate / formation complémentaire','text',true)}<div class="ir-two">${f('owner','Responsable du suivi')}${f('dueDate','Échéance du suivi','date')}</div></div>
 <h3 class="ir-band">5. Confirmations et signatures</h3><div class="ir-bordered">${FORM_SIGNERS.map(([key,label])=>`<section class="ir-signer"><div class="ir-cell"><strong>${label}</strong>${edit?'<small class="tf-requirement tf-required">Signature obligatoire pour terminer · facultative pour un brouillon</small>':''}<p>${key==='employee'?'Je confirme avoir reçu la formation décrite et avoir eu la possibilité de poser mes questions. Ma signature ne signifie pas que je maîtrise une tâche non observée.':'Je confirme avoir donné la formation décrite. Les observations pratiques consignées correspondent à ce qui a réellement été observé par le superviseur identifié.'}</p></div><div class="ir-signature-meta"><div class="tf-name-${key}">${field(key+'Name','Nom',key==='employee'?employeeName:data.trainer,false)}</div>${f(key+'Date','Date de signature','date')}</div><div class="ir-signature" data-tf-signature="${key}">${edit?`<canvas width="800" height="208" aria-label="Signature manuscrite — ${label}"></canvas><div class="ir-pad-actions"><small>Signer au doigt, au stylet ou à la souris.</small><button type="button" class="ir-clear" data-tf-clear="${key}">Effacer la signature ${label.toLowerCase()}</button></div>`:data.signatures[key]?.length?svg(data.signatures[key]):'<div class="ir-signature-empty">Signature : ______________________________</div>'}</div></section>`).join('')}</div><p class="ir-note">Signatures manuscrites recueillies sur ce formulaire. Le compte qui enregistre la fiche est conservé séparément dans la chronologie.</p></section></div>`;
}
export function trainingFormPaper(data,options,edit=false){
 if(data.paper)return `<section class="ir-paper"><h2>Formation terminée — fiche papier signée</h2><p><strong>${esc(options.employeeName)}</strong> · ${esc(options.equipment.title)}</p><p>${esc(data.tasks.join(' · '))} · Formation du <strong>${esc(data.date)}</strong> · Formateur : ${esc(data.trainer)}</p><p>Signatures sur l’original : employé le ${esc(data.employeeDate)}, formateur le ${esc(data.trainerDate)}.</p><p><a href="${esc(options.referenceUrl?options.referenceUrl(data.paper.documentId):'/sst#file='+data.paper.documentId)}" target="_blank" rel="noopener">Ouvrir la fiche originale signée — ${esc(data.paper.name)}</a></p><p>Le document signé fait foi du contenu consigné. Le brouillon remplacé reste dans l’historique.</p></section>`;

 if(data.formStyle!=='checklist')return legacyTrainingFormPaper(data,options,edit);
 const {equipment,employeeName,task,department,guides=[],procedures=[],referenceUrl}=options;
 const guide=[...guides,...procedures].find(g=>g.id===(data.guideRevision||data.procedureId));
 const groups=[];for(const [i,p] of data.points.entries()){const key=p.text.trim().toLocaleLowerCase('fr').replace(/\s+/g,' ');let g=groups.find(g=>g.key===key);if(!g){g={key,text:p.text,indexes:[],tasks:[],references:[]};groups.push(g);}g.indexes.push(i);if(!g.tasks.includes(p.task))g.tasks.push(p.task);if(p.reference&&!g.references.includes(p.reference))g.references.push(p.reference);}
 const f=(key,label,type='text',multi=false)=>field(key,label,data[key],edit,type,multi);
 return `<div class="ir-document tf-document tf-simple"><section class="ir-page"><h2 class="ir-document-title">Formation à un équipement</h2><p><span data-tf-state>${formStateLabel(data)}</span></p>
 <div class="ir-two ir-bordered">${field('equipment','Appareil',equipment.title,false)}${field('task','Volets de la formation',(data.tasks||ctx.tasks||[task]).join(' · '),false)}${edit&&!prior&&!ctx.fixedAssignment?`<label class="ir-field"><span>Employé</span><select data-tf-person><option value="">Choisir un employé</option>${ctx.employees.map(e=>`<option value="${esc(e.key)}" ${e.key===model.employeeKey?'selected':''}>${esc(e.name)}</option>`).join('')}</select></label>`:field('employee','Employé',employeeName,false)}${field('department','Département',department,false)}${f('date','Date de formation','date')}${f('trainer','Formateur')}</div>
 <h3 class="ir-band">Formation transmise</h3><div class="ir-bordered">${guide?`<div class="ir-cell"><strong>Fiche de l’appareil</strong><p><a href="${esc(referenceUrl?referenceUrl(guide.data.documentId):'/sst#file='+guide.data.documentId)}" target="_blank" rel="noopener">${esc(data.reference||guide.data.title)}</a>${(data.version||guide.data.version)?' · '+esc(data.version||guide.data.version):''}</p></div>`:f('reference','Fiche de référence ou méthode utilisée')}${!edit&&data.content?f('content','Contenu consigné dans cette fiche','text',true):''}</div>
 <h3 class="ir-band">Points de formation</h3><div class="ir-bordered"><p class="ir-cell">Cochez chaque point transmis à l’employé et dont la compréhension a été vérifiée sur place.</p>${groups.map(g=>`<label class="ir-check tf-point">${edit?`<input type="checkbox" data-tf-point="${g.indexes[0]}" data-tf-points="${g.indexes.join(',')}" ${g.indexes.every(i=>data.points[i].result==='ok')?'checked':''}>`:g.indexes.every(i=>data.points[i].result==='ok')?'☑':'☐'}<span>${esc(g.text)}<small>${esc(g.tasks.join(' · '))}${g.references.length?' — '+esc(g.references.join(' · ')):''}</small></span></label>`).join('')||'<p class="ir-cell">Aucun point de formation associé à cette fiche de référence.</p>'}</div>
 <h3 class="ir-band">Signatures</h3><div class="ir-bordered tf-signers">${FORM_SIGNERS.map(([key,label])=>`<section class="ir-signer"><div class="ir-cell"><strong>${label}</strong><p>${key==='employee'?'Je confirme avoir reçu et compris la formation décrite et les points cochés.':'Je confirme avoir donné la formation décrite et vérifié la compréhension des points cochés.'}</p></div><div class="ir-signature-meta"><div class="tf-name-${key}">${field(key+'Name','Nom',key==='employee'?employeeName:data.trainer,false)}</div>${f(key+'Date','Date de signature','date')}</div><div class="ir-signature" data-tf-signature="${key}">${edit?`<canvas width="800" height="208" aria-label="Signature manuscrite — ${label}"></canvas><div class="ir-pad-actions"><button type="button" class="ir-clear" data-tf-clear="${key}">Effacer la signature</button></div>`:data.signatures[key]?.length?svg(data.signatures[key]):'<div class="ir-signature-empty">Signature : ______________________________</div>'}</div></section>`).join('')}</div></section></div>`;
}
function paper(edit){return trainingFormPaper(model,{...ctx,employeeName:ctx.employees.find(e=>e.key===model.employeeKey)?.name||'',task:ctx.task},edit);}
export function openTrainingForm(options){
 if(!canLeaveForm())return;
 ctx=options;prior=options.prior||null;model={...emptyTrainingForm(),...(prior?structuredClone(prior.data):{}),employeeKey:prior?.data.employeeKeys[0]||options.employeeKey||''};const unsigned=!prior||prior.data.status==='draft'&&!Object.values(prior.data.signatures||{}).some(s=>s.length);if(unsigned)model.formStyle='checklist';ctx.tasks=unsigned?(options.guide?.data.tasks||options.tasks||[options.task]):prior.data.tasks;model.tasks=[...ctx.tasks];if(unsigned&&options.guide){const previous=model.points;applyGuide();if(prior)model.points=model.points.map(p=>({...p,...previous.find(x=>x.id===p.id&&x.text===p.text&&x.task===p.task)}));}dirty=!!prior&&['formStyle','tasks','reference','version','guideRevision','procedureId','points'].some(k=>JSON.stringify(prior.data[k])!==JSON.stringify(model[k]));editing=prior?.data.status!=='completed';requestId=crypto.randomUUID();lastAttempt='';showErrors=false;
 if(!document.querySelector('link[href="/incident-report.css"]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/incident-report.css';document.head.append(l);}
 if(!document.querySelector('link[href="/training-form.css"]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/training-form.css';document.head.append(l);}
 if(!dialog){dialog=document.createElement('dialog');dialog.className='ir-dialog';dialog.setAttribute('aria-label','Formulaire de formation à un équipement');document.body.append(dialog);dialog.addEventListener('cancel',e=>{e.preventDefault();requestClose();});}
 render();dialog.showModal();
}
function applyGuide(){
 const guide=ctx.guide,previous=(model.procedureId===ctx.guide.id)?model.points:[];
 model.reference=guide.data.title;model.version=guide.data.version;
 if(guide.kind==='procedure')delete model.guideRevision;else model.guideRevision=guide.id;model.procedureId=guide.id;
 model.tasks=[...ctx.tasks];model.points=guide.data.criteria.filter(c=>ctx.tasks.includes(c.task)).map(c=>({...c,result:'unobserved',note:'',...previous.find(p=>p.id===c.id&&p.text===c.text&&p.task===c.task)}));
}
function render(){
 dialog.innerHTML=`<div class="ir-toolbar"><strong>Formation à un équipement</strong>${editing?'<button type="button" class="button primary" data-tf-save="draft">Enregistrer le brouillon</button><button type="button" class="button secondary" data-tf-save-close>Enregistrer et reprendre plus tard</button><button type="button" class="button primary" data-tf-save="completed">Terminer la formation</button>':model.paper?'':'<button type="button" class="button secondary" data-tf-correct>Corriger cette fiche</button>'}<details class="tf-tools"><summary>Autres actions</summary><div><button type="button" class="button primary" data-tf-email>Envoyer par courriel</button><button type="button" class="button secondary" data-tf-print>Imprimer / PDF</button>${prior&&ctx.onDelete?'<button type="button" class="quiet" data-tf-delete>Supprimer</button>':''}${prior&&!ctx.fixedAssignment?'<button type="button" class="button secondary" data-tf-new>Nouvelle formation</button>':''}</div></details><button type="button" class="quiet" data-tf-close>Fermer</button></div><p data-tf-message role="status">${prior?'Fiche enregistrée dans le registre.':'Nouveau formulaire — aucune information enregistrée pour le moment.'}</p>${prior?.data.status==='completed'&&editing?'<label class="ir-correction">Motif de la correction<input data-tf="correctionReason" maxlength="1000" value="'+esc(model.correctionReason||'')+'"></label>':''}${editing&&ctx.guide&&(ctx.guide.id!==(model.guideRevision||model.procedureId)||!model.reference)?'<button type="button" class="button secondary" data-tf-guide>Utiliser la fiche de référence actuelle</button>':''}${editing?'<section class="tf-help"><p>Les points transmis à cocher et les signatures. Vous pouvez enregistrer un brouillon et le reprendre plus tard.</p><p data-tf-progress aria-live="polite"></p></section><div data-tf-errors></div><section data-tf-leave hidden class="tf-leave"><h2>Conserver vos modifications ?</h2><p>Enregistrez un brouillon pour retrouver votre saisie dans « Brouillons en cours par employé ».</p><button type="button" class="button primary" data-tf-save-close>Enregistrer et fermer</button><button type="button" class="button secondary" data-tf-stay>Continuer à remplir</button><button type="button" class="quiet" data-tf-discard>Quitter sans enregistrer les modifications</button></section>':''}${paper(editing)}${editing?'<div class="tf-footer"><button type="button" class="button primary" data-tf-save-close>Enregistrer et reprendre plus tard</button><button type="button" class="button secondary" data-tf-save="completed">Terminer la formation</button></div>':''}`;
 if(editing){updateDateDisplay();updateRequirements();}
 dialog.oninput=e=>{const el=e.target,key=el.dataset.tf;
  if(!key&&!el.hasAttribute('data-tf-person')&&!el.hasAttribute('data-tf-point'))return;
  if(key==='correctionReason'){model.correctionReason=el.value;dirty=true;return;}
  const value=el.hasAttribute('data-tf-point')&&el.type==='checkbox'?(el.checked?'ok':'unobserved'):el.type==='checkbox'?el.checked:el.value;
  const old=el.hasAttribute('data-tf-person')?model.employeeKey:el.hasAttribute('data-tf-point')?model.points[Number(el.dataset.tfPoint)].result:key.startsWith('pointnote:')?model.points[Number(key.split(':')[1])].note:model[key];
  if(old===value)return;
  // Dates are completed along with signatures while the form is still a draft.
  // Native date pickers can emit an empty intermediate value: never erase ink here.
  if(el.type==='date'&&prior?.data.status!=='completed'){
   model[key]=value;model.status='draft';dirty=true;
   if(key==='date')updateDateDisplay();updateRequirements();
   message(key==='date'&&value>today()?'Formation prévue le '+value+'. Vous pouvez maintenant l’enregistrer.':'Date modifiée — vos signatures sont conservées.');return;
  }
  const had=Object.values(model.signatures).some(x=>x.length);
  if(had&&!confirm('Modifier le contenu signé exige de refaire les signatures. Continuer ?')){if(el.type==='checkbox')el.checked=el.hasAttribute('data-tf-point')?old==='ok':old;else el.value=old;return;}
  model.signatures={employee:[],trainer:[]};model.status='draft';dirty=true;
  if(el.hasAttribute('data-tf-person')){model.employeeKey=el.value;render();}
  else if(el.hasAttribute('data-tf-point'))for(const i of (el.dataset.tfPoints||el.dataset.tfPoint).split(',').map(Number))model.points[i].result=value;
  else if(key.startsWith('pointnote:'))model.points[Number(key.split(':')[1])].note=el.value;
  else model[key]=el.type==='checkbox'?el.checked:el.value;
  if(key==='procedureId'){const p=ctx.procedures.find(x=>x.id===model.procedureId);model.points=(p?.data.criteria||[]).filter(x=>x.task===ctx.task).map(x=>({...x,result:'unobserved',note:''}));render();}
  if(key==='trainer'){const el=dialog.querySelector('.tf-name-trainer .ir-value');if(el)el.textContent=model.trainer||'—';}
  if(key==='date')updateDateDisplay();
  redraw();updateRequirements();message(had?'Le contenu a changé : faites signer à nouveau cette version.':'Modifications à enregistrer.');
 };
 dialog.onclick=async e=>{const b=e.target.closest('button');if(!b||busy)return;const d=b.dataset;
  if('tfDelete'in d){busy=true;try{await ctx.onDelete(prior.id);}catch(err){message(err.message,true);}finally{busy=false;}return;}
  if('tfGuide'in d){
   if(Object.values(model.signatures).some(s=>s.length)&&!confirm('Changer la fiche de référence effacera les signatures de cette version. Continuer ?'))return;
   applyGuide();model.signatures={employee:[],trainer:[]};model.employeeDate='';model.trainerDate='';model.status='draft';dirty=true;render();return;
  }
  if('tfCorrect'in d){editing=true;render();return;}
  if('tfNew'in d){if(canLeaveForm()){const options={...ctx,prior:null,employeeKey:model.employeeKey};clearForm();openTrainingForm(options);}return;}
  if('tfClose'in d){requestClose();return;}
  if('tfStay'in d){dialog.querySelector('[data-tf-leave]').hidden=true;return;}
  if('tfDiscard'in d){clearForm();return;}
  if('tfSaveClose'in d){await save('draft',true);return;}
  if(d.tfFocus){focusField(d.tfFocus);return;}
  if(d.tfClear){model.signatures[d.tfClear]=[];dirty=true;redraw();updateRequirements();}
  if('tfPrint'in d||'tfEmail'in d){document.getElementById('sstPrint').innerHTML=(dirty||!prior?'<p class="ir-print-warning">Brouillon / modifications non enregistrées</p>':'')+paper(false);if('tfEmail'in d)emailPaper('Formation à un équipement');else window.print();}
  if(d.tfSave)await save(d.tfSave);
 };
 setupPads();
}
function draw(canvas,strokes){const c=canvas.getContext('2d');c.clearRect(0,0,800,208);c.lineWidth=2.8;c.strokeStyle=c.fillStyle='#17302c';c.lineCap=c.lineJoin='round';for(const stroke of strokes){c.beginPath();stroke.forEach(([x,y],i)=>i?c.lineTo(x*.8,y*.208):c.moveTo(x*.8,y*.208));if(stroke.length===1){c.arc(stroke[0][0]*.8,stroke[0][1]*.208,1.4,0,Math.PI*2);c.fill();}else c.stroke();}}
function redraw(){for(const canvas of dialog.querySelectorAll('canvas'))draw(canvas,model.signatures[canvas.closest('[data-tf-signature]').dataset.tfSignature]);}
function setupPads(){for(const canvas of dialog.querySelectorAll('canvas')){const key=canvas.closest('[data-tf-signature]').dataset.tfSignature;let pointer=null,stroke;
 const add=e=>{if(model.signatures[key].reduce((n,s)=>n+s.length,0)>=600)return;const r=canvas.getBoundingClientRect(),p=[Math.round(Math.max(0,Math.min(1000,(e.clientX-r.left)/r.width*1000))),Math.round(Math.max(0,Math.min(1000,(e.clientY-r.top)/r.height*1000)))];const last=stroke.at(-1);if(!last||Math.abs(last[0]-p[0])+Math.abs(last[1]-p[1])>3)stroke.push(p);draw(canvas,model.signatures[key]);};
 canvas.onpointerdown=e=>{if(busy||pointer!==null||e.button!==0)return;e.preventDefault();
  // Set both visible signature dates before the first stroke, without invalidating the other signer.
  for(const [signer] of FORM_SIGNERS)if(!model[signer+'Date']){model[signer+'Date']=today();dialog.querySelector('[data-tf="'+signer+'Date"]').value=model[signer+'Date'];}
if(model.signatures[key].length>=60||model.signatures[key].reduce((n,s)=>n+s.length,0)>=600){message('Effacez cette signature pour la reprendre.');return;}pointer=e.pointerId;canvas.setPointerCapture(pointer);stroke=[];model.signatures[key].push(stroke);add(e);dirty=true;updateRequirements();message('Signature saisie — enregistrez le formulaire.');};
 canvas.onpointermove=e=>{if(pointer===e.pointerId)add(e);};const end=e=>{if(pointer===e.pointerId){pointer=null;stroke=null;}};canvas.onpointerup=end;canvas.onpointercancel=end;
 }redraw();}
function control(key){return key.startsWith('point:')?dialog.querySelector('[data-tf-point="'+key.split(':')[1]+'"]'):key==='employeeKey'?dialog.querySelector('[data-tf-person]'):key.endsWith('Signature')?dialog.querySelector('[data-tf-signature="'+key.replace('Signature','')+'"] canvas'):dialog.querySelector('[data-tf="'+key+'"]');}
function focusField(key){const el=control(key);if(el){el.scrollIntoView({block:'center',behavior:'smooth'});el.focus();}}
function updateRequirements(){
 const required=new Set(trainingRequiredFields(model));
 for(const el of dialog.querySelectorAll('[data-tf], [data-tf-person]')){
  const key=el.hasAttribute('data-tf-person')?'employeeKey':el.dataset.tf;
  const label=el.closest('label');if(!label)continue;
  label.querySelector('.tf-requirement')?.remove();
  if(el.type==='checkbox'||key==='correctionReason')continue;
  label.insertAdjacentHTML('beforeend','<small class="tf-requirement '+(required.has(key)?'tf-required':'')+'">'+(key==='employeeKey'?'Obligatoire pour enregistrer':required.has(key)?'Pour terminer la formation':'Facultatif')+'</small>');
  el.setAttribute('aria-required',required.has(key)?'true':'false');
 }
 for(const canvas of dialog.querySelectorAll('canvas')){canvas.tabIndex=0;canvas.setAttribute('aria-required','true');}
 const pending=trainingFormIssues(model,'completed'),progress=dialog.querySelector('[data-tf-progress]');
 if(progress)progress.textContent=pending.length?pending.length+' élément(s) à compléter ou corriger pour terminer. Le brouillon peut être enregistré sans terminer la formation.':'Tout est prêt pour terminer la formation.';
 if(showErrors)displayIssues(pending,false);
}
function displayIssues(issues,focus=true){
 for(const el of dialog.querySelectorAll('[aria-invalid]')){el.removeAttribute('aria-invalid');el.removeAttribute('aria-describedby');}
 for(const el of dialog.querySelectorAll('.tf-field-error'))el.remove();
 const summary=dialog.querySelector('[data-tf-errors]');
 if(summary)summary.innerHTML=issues.length?'<section class="tf-error-summary" role="alert"><strong>'+issues.length+' point(s) à corriger</strong><ul>'+issues.map(x=>'<li><button type="button" data-tf-focus="'+esc(x.field)+'">'+esc(x.message)+'</button></li>').join('')+'</ul><p>Votre saisie reste dans le formulaire. Vous pouvez aussi enregistrer un brouillon.</p></section>':'';
 for(const [i,issue] of issues.entries()){
  const el=control(issue.field);if(!el)continue;
  el.setAttribute('aria-invalid','true');el.setAttribute('aria-describedby','tf-error-'+i);
  (el.closest('label')||el.parentElement).insertAdjacentHTML('beforeend','<small class="tf-field-error" id="tf-error-'+i+'">'+esc(issue.message)+'</small>');
 }
 if(focus&&issues.length)focusField(issues[0].field);
}
function requestClose(){
 if(busy)return;
 if(!dirty){clearForm();return;}
 const prompt=dialog.querySelector('[data-tf-leave]');if(prompt){prompt.hidden=false;prompt.scrollIntoView({block:'center'});prompt.querySelector('button')?.focus();}
}
async function save(status,closeAfter=false){
 if(busy)return;
 const issues=trainingFormIssues(model,status);
 if(prior?.data.status==='completed'&&!model.correctionReason?.trim())issues.push({field:'correctionReason',message:'Motif de la correction : expliquez le changement apporté à cette formation déjà terminée.'});
 if(issues.length){showErrors=status==='completed';message((status==='completed'?'Pour finaliser':'Pour enregistrer')+', corrigez les champs indiqués. Rien n’a été effacé.',true);displayIssues(issues);return;}
 showErrors=false;displayIssues([]);
 if(prior?.data.status===status&&!dirty){if(closeAfter)clearForm();else message(status==='completed'?'Ce formulaire est déjà finalisé.':'Ce brouillon est déjà enregistré. Vous pouvez le fermer et le reprendre plus tard.');return;}
 if(prior?.data.status==='draft'&&!model.correctionReason?.trim())model.correctionReason=status==='completed'?'Finalisation du brouillon':'Mise à jour du brouillon';
 busy=true;dialog.querySelectorAll('button,input,select,textarea').forEach(x=>x.disabled=true);
 try{const data={...model,status,employeeKeys:[model.employeeKey],tasks:model.formStyle==='checklist'?model.tasks:[ctx.task],enteredBy:ctx.actorName};delete data.employeeKey;delete data.correctionReason;
 const body={kind:'training_form',equipmentId:ctx.equipment.id,data,...(prior?{supersedes:prior.id,correctionReason:model.correctionReason}:{})};const fingerprint=JSON.stringify(body);if(lastAttempt&&lastAttempt!==fingerprint)requestId=crypto.randomUUID();lastAttempt=fingerprint;
 const entry=await ctx.save({id:requestId,...body});prior=entry.entry;model={...model,...structuredClone(prior.data),correctionReason:''};requestId=crypto.randomUUID();lastAttempt='';dirty=false;editing=status!=='completed';render();message(status==='completed'?'Formulaire finalisé — les deux signatures sont conservées.':model.date>today()?'Formation planifiée pour le '+model.date+'.':'Brouillon enregistré. Retrouvez-le dans « Brouillons en cours par employé » pour continuer plus tard.');if(closeAfter)clearForm();try{await ctx.onSaved(prior);}catch{message('Formulaire enregistré. Le tableau n’a pas pu être actualisé; rechargez-le après avoir fermé la fiche.');}
 }catch(e){if(e.fields)displayIssues(e.fields);message(e.message+' Le formulaire et les signatures restent disponibles; corrigez les champs indiqués puis réessayez.',true);}finally{busy=false;dialog.querySelectorAll('button,input,select,textarea').forEach(x=>x.disabled=false);const p=dialog.querySelector('[data-tf-person]');if(p&&prior)p.disabled=true;}
}
