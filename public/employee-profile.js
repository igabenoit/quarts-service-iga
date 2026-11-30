import {completedDocuments,completedDocumentsHTML} from './completed-documents.js';
import {onboardingDeliveryStatus} from './employee-onboarding.js';
import {campusMailStatusHTML} from './campus-mail-status.js';
const names={documents:'Documents',formations:'Formations',courriels:'Courriels'};
export function mountEmployeeProfile(root,key,view,{receivedDocuments=[],signedPdfUrl}={}){
 root.profileListeners?.abort();
 const controller=new AbortController();root.profileListeners=controller;
 const listen=(name,fn)=>root.addEventListener(name,fn,{signal:controller.signal});
 const header=root.firstElementChild,children=[...root.children].slice(1),nav=document.createElement('div'),panels={};
 const storageKey='employee-section:'+view+':'+key;
 nav.className='employee-profile-tabs';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Sections du dossier employé');
 for(const [id,title] of Object.entries(names)){
  const button=document.createElement('button');button.type='button';button.id='employee-tab-'+id;button.textContent=title;button.setAttribute('role','tab');button.setAttribute('aria-controls','employee-section-'+id);button.dataset.section=id;nav.append(button);
  const panel=document.createElement('section');panel.id='employee-section-'+id;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);panels[id]=panel;
 }
 header.after(nav);root.append(...Object.values(panels));
 for(const child of children){const section=child.dataset.profileSection||'documents';panels[section].append(child);}
 const onboarding=root.querySelector('#onboardingPanel'),completed=root.querySelector('#completedDocuments');
 if(onboarding)panels.documents.prepend(onboarding);
 if(completed){completed.open=false;panels.documents.append(completed);}
 const mailIntro=document.createElement('p');mailIntro.className='muted';mailIntro.textContent='Choisissez chaque envoi. Les tests et les courriels aux employés restent distincts; la livraison est vérifiée auprès du fournisseur.';panels.courriels.prepend(mailIntro);
 const welcome=document.createElement('section'),campus=document.createElement('section');welcome.className=campus.className='panel';welcome.innerHTML='<h3>Documents d’embauche</h3><p>Le suivi sera disponible après le chargement des documents.</p>';campus.innerHTML='<h3>Go Service</h3><p>Le suivi sera disponible après le chargement des formations.</p>';
 if(view==='direction')panels.courriels.prepend(welcome);
 if(view!=='employe'&&view!=='sst')panels.courriels.append(campus);
 if(view==='employe'||view==='sst')mailIntro.textContent='Les courriels sont gérés par les responsables autorisés du dossier.';
 function select(id,focus=false){if(!names[id])id='documents';for(const b of nav.children){const active=b.dataset.section===id;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;panels[b.dataset.section].hidden=!active;if(active&&focus)b.focus();}try{sessionStorage.setItem(storageKey,id);}catch{}}
 nav.onclick=e=>{const b=e.target.closest('button[data-section]');if(b)select(b.dataset.section);};
 nav.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const keys=Object.keys(names),i=keys.indexOf(e.target.dataset.section);select(keys[e.key==='Home'?0:e.key==='End'?keys.length-1:(i+(e.key==='ArrowRight'?1:-1)+keys.length)%keys.length],true);};
 listen('employee-onboarding-loaded',e=>{if(e.detail.key!==key)return;const completed=root.querySelector('#completedDocuments');if(completed){const rows=completedDocuments(receivedDocuments,e.detail.data);completed.hidden=!rows.length;completed.innerHTML=completedDocumentsHTML(rows,signedPdfUrl);}welcome.innerHTML='<h3>Documents d’embauche</h3>'+onboardingDeliveryStatus(e.detail.data)+'<button type="button">Préparer ou envoyer les documents</button>';welcome.querySelector('button').onclick=()=>{select('documents');root.querySelector('#onboardingPanel')?.scrollIntoView({block:'start'});};});
 listen('employee-go-loaded',e=>{if(e.detail.key!==key)return;const data=e.detail.data;campus.innerHTML='<h3>Go Service</h3>'+(data.rows||[]).map(row=>campusMailStatusHTML(row.mail)+`<a class="button secondary" href="/formations?volet=campus&amp;departement=${encodeURIComponent(row.departmentId)}&amp;parcours=${encodeURIComponent(row.planId)}">${data.canSendCampus?'Préparer un envoi ou consulter les livraisons':'Consulter le suivi'}</a>`).join('');if(!data.rows?.length)campus.innerHTML+='<p>Aucune formation Go Service attribuée.</p>';});
 const newHire=root.querySelector('#newHire');if(newHire)newHire.addEventListener('click',()=>select('documents'),true);
 let selected='documents';try{selected=sessionStorage.getItem(storageKey)||selected;}catch{}select(selected);
 return {select};
}
