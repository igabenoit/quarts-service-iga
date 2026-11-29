import {deliveryLabel as providerDeliveryLabel} from './mail-delivery-label.js';
import {parseFollowUpEmails} from './onboarding-follow-up.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=value=>value?new Intl.DateTimeFormat('fr-CA',{dateStyle:'medium',timeZone:'America/Toronto'}).format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(value)?value+'T12:00:00Z':value)):'';
const timestamp=value=>value?new Intl.DateTimeFormat('fr-CA',{dateStyle:'long',timeStyle:'short',timeZone:'America/Toronto'}).format(new Date(value)):'';
const deliveryLabel=status=>status==='sent'?'Courriel transmis':status==='unavailable'?'Courriel non envoyé — service indisponible':'Envoi non confirmé';

export function onboardingDeliveryStatus(c){
 const last=c.lastDelivery,history=c.deliveryHistory||[],sent=last?.status==='sent';
 return '<section class="onboarding-delivery '+(sent?'success':last?'error':'neutral')+'" aria-label="État du courriel"><strong>'+esc(last?providerDeliveryLabel(last):c.invited_at?'Aucun courriel envoyé pour ce lien':'Aucun courriel envoyé')+'</strong>'+(last?'<p>Destinataire : <strong>'+esc(last.email)+'</strong><br>'+esc(timestamp(last.confirmed_at||last.created_at))+' (heure du Québec)</p><p>'+(sent?'Le suivi ci-dessus indique la réponse du fournisseur. Livré signifie accepté par le serveur destinataire, sans garantie de lecture.':last.status==='unavailable'?'Le service d’envoi est indisponible. Vous pouvez copier le lien pour le transmettre à l’employé.':'Le service d’envoi n’a pas confirmé cette tentative. Réessayez l’envoi ou transmettez le lien personnel.')+'</p>':'<p>'+(c.invited_at?'Le lien est prêt. Cliquez sur « Envoyer les documents par courriel » ou transmettez le lien vous-même.':'Remplissez les champs ci-dessous, puis cliquez sur « Envoyer les documents par courriel ».')+'</p>')+(history.length?'<details><summary>Historique des envois</summary><ul>'+history.map(d=>'<li><strong>'+esc(providerDeliveryLabel(d))+'</strong> · '+esc(d.email)+'<br>'+esc(timestamp(d.confirmed_at||d.created_at))+(d.provider_message_id?'<br>Référence de confirmation : <code>'+esc(d.provider_message_id)+'</code>':'')+'</li>').join('')+'</ul></details>':'')+'</section>';
}

export function onboardingForm(c){
 const documents=c.documents||[],defaults=c.defaultDocuments||[],kinds=[...new Set([...defaults,...documents.map(d=>d.kind)])];
 const disabled=c.canInvite===false?' disabled':'';
 const due=c.due||new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+7*86400000));
 return '<form data-invitation><fieldset><legend><strong>Documents à transmettre</strong></legend><p class="muted">Les '+defaults.length+' documents du parcours sont sélectionnés. Les signatures et les réponses déjà enregistrées sont conservées.</p>'+kinds.map(kind=>{
  const doc=documents.find(d=>d.kind===kind),done=doc?.done||doc?.original_id,assigned=doc?.invited;
  return '<label class="check"><input type="checkbox" name="doc" value="'+esc(kind)+'" checked'+(done||assigned?' disabled':'')+'><span>'+esc(c.catalog[kind])+(done?' <span class="badge ok">'+(kind==='cheque'?'Reçu':'Signé')+'</span>':assigned?' <span class="badge warn">À compléter</span>':c.invited_at?' <span class="badge warn">À ajouter à l’envoi</span>':'')+'</span></label>';
 }).join('')+'</fieldset><div class="form-grid"><div><label>Courriel de l’employé<input required type="email" name="email" autocomplete="off" value="'+esc(c.employeeEmail||c.employee_email||c.suggestedEmployeeEmail||'')+'"></label></div><div><label>Courriels des gestionnaires pour le suivi<input required type="text" inputmode="email" name="managerEmail" autocomplete="off" aria-describedby="managerEmailsHelp" value="'+esc(c.managerEmail||c.manager_email||'')+'"></label><small id="managerEmailsHelp">Séparez les adresses par une virgule ou un point-virgule. Adresses conservées pour les suivis que vous choisissez d’envoyer.</small></div><label>Échéance<input required type="date" name="due" value="'+esc(due)+'"></label><input type="hidden" name="days" value="3"><p>Aucun rappel automatique. Vous choisissez chaque envoi.</p></div>'+(c.emailReady?'':'<p class="muted">L’envoi par courriel est indisponible. Vous pouvez créer le lien et le transmettre vous-même.</p>')+'<div class="actions">'+(c.emailReady?'<button type="submit" name="delivery" value="email"'+disabled+'>Envoyer les documents par courriel</button>':'')+'<button type="submit" name="delivery" value="link" class="secondary"'+disabled+'>'+(c.invited_at?'Enregistrer et afficher le lien':'Créer le lien à transmettre')+'</button></div></form>';
}

export async function renderOnboardingPanel(panel,key,{view,signedPdfUrl,consolidated=false}){
 clearTimeout(panel.refreshTimer);
 const url='/api/employee-files/onboarding',params='?'+new URLSearchParams({key,view});
 async function request(operation,body){
  const r=await fetch(url+(operation?'/'+operation:'')+params,{method:operation?'POST':'GET',cache:'no-store',headers:{'Content-Type':'application/json','X-Employee-Files':'1'},...(operation?{body:JSON.stringify(body||{})}:{})});
  const result=await r.json();if(!r.ok)throw Error(result.error||'Opération impossible.');return result;
 }
 const c=await request();
 if(!panel.isConnected)return;
 panel.dispatchEvent(new CustomEvent('employee-onboarding-loaded',{bubbles:true,detail:{key,data:c}}));
 panel.className='panel onboarding-panel';
 panel.innerHTML='<h3>Documents d’embauche</h3>'+(c.blockingReason?'<p role="alert">'+esc(c.blockingReason)+'</p>':'')+'<p data-feedback role="status" aria-live="polite"></p>';
 const feedback=()=>panel.querySelector('[data-feedback]');
 async function change(operation,body){
  clearTimeout(panel.refreshTimer);
  const buttonStates=[...panel.querySelectorAll('button')].map(b=>[b,b.disabled]);
  for(const [b] of buttonStates)b.disabled=true;
  feedback().dataset.state='pending';feedback().setAttribute('role','status');
  feedback().textContent=(operation==='invite'&&body?.delivery==='email')||operation==='send'?'Envoi en cours…':'Enregistrement…';
  try{
   const result=await request(operation,body);
   await renderOnboardingPanel(panel,key,{view,signedPdfUrl,consolidated});
   if(!panel.isConnected)return;
   if(result.delivery){
    feedback().textContent=result.delivery.status==='sent'?'Courriel transmis au service d’envoi pour '+result.delivery.email+'.':result.delivery.status==='failed'?'Le courriel n’a pas pu être confirmé. Les documents sont prêts : réessayez l’envoi ou copiez le lien.':'Courriel indisponible. Copiez le lien pour le transmettre à l’employé.';
    feedback().dataset.state=result.delivery.status==='sent'?'success':'error';
    if(result.delivery.status!=='sent')feedback().setAttribute('role','alert');
   }
   if(result.path){
    const block=document.createElement('div');block.className='onboarding-link';
    block.innerHTML='<label>Lien personnel de l’employé<input readonly aria-label="Lien personnel de l’employé"></label><button class="secondary" type="button">Copier le lien</button>';
    const input=block.querySelector('input');input.value=new URL(result.path,location.origin).href;
    block.querySelector('button').onclick=async()=>{try{await navigator.clipboard.writeText(input.value);feedback().textContent='Lien copié.';}catch{input.select();feedback().textContent='Le lien est sélectionné. Utilisez Ctrl+C pour le copier.';}};
    panel.append(block);
    if(!result.delivery)feedback().textContent='Lien prêt. Aucun courriel n’a été envoyé par cette action. Transmettez ce lien personnel à l’employé.';
   }
  }catch(error){
   feedback().textContent=error.message;feedback().dataset.state='error';feedback().setAttribute('role','alert');
   for(const [b,disabled] of buttonStates)b.disabled=disabled;
  }
 }
 if(!c.eligible){
  const p=document.createElement('p');p.textContent=c.canStart?'À faire : préparer les documents d’embauche.':c.blockingReason||'Cette fiche ne permet pas de préparer les documents.';panel.append(p);
  if(c.canStart){const b=document.createElement('button');b.textContent='Préparer les documents d’embauche';b.onclick=()=>change('start');panel.append(b);}
  return;
 }
 const items=c.documents.filter(d=>d.invited||d.done||d.original_id||(c.defaultDocuments||[]).includes(d.kind)),done=items.filter(d=>d.done||d.original_id).length;
 const additions=(c.defaultDocuments||[]).filter(kind=>!items.some(d=>d.kind===kind));
 if(c.eligible){
  const status=document.createElement('div');status.className='onboarding-status';
  status.innerHTML='<p><strong>'+done+' complété(s)</strong> · '+(items.length-done)+' à compléter'+(c.due?' · Échéance : '+esc(date(c.due)):'')+'</p><p><strong>Prochaine étape :</strong> '+(c.completed_at?'Dossier complété.':items.some(d=>d.awaitingDirection)?'Finaliser les documents signés par l’employé.':!c.invited_at?'Compléter votre partie, puis préparer l’envoi.':['renseignements','retraite','tuac'].some(kind=>{const d=c.documents.find(d=>d.kind===kind);return d&&!d.done&&!d.original_id;})?'Compléter votre partie avec les boutons ci-dessous.':'En attente des documents de l’employé.')+'</p><progress max="'+Math.max(1,items.length)+'" value="'+done+'" aria-label="Documents finalisés"></progress>'+items.filter(d=>!d.done&&!d.original_id).map(d=>'<div class="row spread"><span>'+esc(c.catalog[d.kind])+'</span>'+(d.original_id?'<a href="'+esc(signedPdfUrl(d.original_id))+'" target="_blank" rel="noopener">'+(d.kind==='cheque'?'Voir le spécimen':d.kind==='ethique'?'Voir / imprimer les signatures':'PDF signé')+'</a>':d.done?'<span class="badge ok">'+(d.kind==='cheque'?'Reçu':'Signé')+' · accès réservé</span>':d.awaitingDirection?'<span class="badge warn">Signé par l’employé · À finaliser par la direction</span><a href="/accueil-employe.html?sur-place#'+esc(new URLSearchParams({key,kind:d.kind}))+'">Finaliser ma partie</a><a target="_blank" rel="noopener" href="'+esc(signedPdfUrl(d.employeeOriginalId))+'">Partie employé signée</a>':'<span class="badge warn">'+(d.kind==='cheque'?'À fournir par l’employé':'À remplir par l’employé')+'</span>')+'</div>').join('')+(!consolidated&&done?'<details><summary>Voir les '+done+' documents complétés</summary>'+items.filter(d=>d.done||d.original_id).map(d=>'<div class="row spread"><span>'+esc(c.catalog[d.kind])+'</span>'+(d.original_id?'<a href="'+esc(signedPdfUrl(d.original_id))+'" target="_blank" rel="noopener">'+(d.kind==='cheque'?'Voir le spécimen':d.kind==='ethique'?'Voir / imprimer les signatures':'PDF signé')+'</a>':d.done?'<span class="badge ok">'+(d.kind==='cheque'?'Reçu':'Signé')+' · accès réservé</span>':d.awaitingDirection?'<span class="badge warn">Signé par l’employé · À finaliser par la direction</span><a href="/accueil-employe.html?sur-place#'+esc(new URLSearchParams({key,kind:d.kind}))+'">Finaliser ma partie</a><a target="_blank" rel="noopener" href="'+esc(signedPdfUrl(d.employeeOriginalId))+'">Partie employé signée</a>':'<span class="badge warn">'+(d.kind==='cheque'?'À fournir par l’employé':'À remplir par l’employé')+'</span>')+'</div>').join('')+'</details>':'');panel.append(status);
  if(additions.length){
   const available=document.createElement('div');available.className='onboarding-additions';
   available.innerHTML=additions.map(kind=>'<div class="row spread"><strong>'+esc(c.catalog[kind])+'</strong><span class="badge warn">À ajouter à l’envoi</span></div>').join('')+'<p>Ces documents sont sélectionnés ci-dessous. Enregistrez pour les ajouter au lien personnel existant, ou choisissez l’envoi par courriel.</p>';status.append(available);
  }
  if(c.invited_at&&!c.completed_at){
   const actions=document.createElement('details');actions.innerHTML='<summary>Gérer le lien d’accès</summary>';actions.className='actions';
   actions.innerHTML+= (c.active?'<button class="secondary" data-op="revoke">Révoquer le lien</button>':'<p>Lien révoqué</p>')+'<button class="secondary" data-op="renew">Créer un nouveau lien</button>';panel.append(actions);
   for(const button of actions.querySelectorAll('[data-op]')){button.disabled=c.canInvite===false;button.onclick=()=>change(button.dataset.op);}
  }
 }
 const personal=c.documents.find(d=>d.kind==='renseignements');
 if(!personal?.done&&!personal?.original_id&&!personal?.awaitingDirection){
  const preparation=document.createElement('p'),link=document.createElement('a');
  link.className='button secondary';link.textContent='Compléter la section employeur';
  link.href='/accueil-employe.html?sur-place#'+new URLSearchParams({key,kind:'renseignements'});
  preparation.append(link);panel.append(preparation);
 }
 const retirement=c.documents.find(d=>d.kind==='retraite');
 if(!retirement?.done&&!retirement?.original_id&&!retirement?.awaitingDirection){
  const preparation=document.createElement('p'),link=document.createElement('a');link.className='button secondary';link.textContent='Régime de retraite · Compléter la section direction';
  link.href='/accueil-employe.html?sur-place#'+new URLSearchParams({key,kind:'retraite'});
  preparation.append(link);panel.append(preparation);
 }
 const tuac=c.documents.find(d=>d.kind==='tuac');
 if(!tuac?.done&&!tuac?.original_id&&!tuac?.awaitingDirection&&view==='direction'){
  const preparation=document.createElement('p'),link=document.createElement('a');link.className='button secondary';link.textContent='TUAC · Compléter la date d’emploi';
  link.href='/accueil-employe.html?sur-place#'+new URLSearchParams({key,kind:'tuac'});preparation.append(link);panel.append(preparation);
 }
 const formHost=document.createElement('details');
 
 formHost.innerHTML='<summary>'+ (c.completed_at?'Consulter les options d’envoi':c.invited_at?'Préparer un envoi ou modifier les documents':'Préparer l’envoi à l’employé')+'</summary>'+onboardingForm(c);panel.append(formHost);
 const form=formHost.querySelector('form');
 if(c.trialPolicy){
  form.elements.email.readOnly=true;form.elements.managerEmail.readOnly=true;
  const policy=document.createElement('details');policy.innerHTML='<summary>Politique de l’essai</summary><pre>'+esc(c.trialPolicy)+'</pre>';
  const consent=document.createElement('label');consent.className='check';consent.innerHTML='<input type="checkbox" required name="approvedPolicy" value="'+esc(c.policyId)+'"> J’approuve cette politique pour la fiche fictive et ces deux destinataires.';
  form.querySelector('.actions').before(policy,consent);
 }
 form.onsubmit=event=>{
  event.preventDefault();const data=new FormData(form),documents=[...form.querySelectorAll('[name="doc"]:checked')].map(input=>input.value);
  try{parseFollowUpEmails(data.get('managerEmail'));}catch(error){feedback().textContent=error.message;feedback().dataset.state='error';feedback().setAttribute('role','alert');form.elements.managerEmail.focus();return;}
  if(!documents.length){feedback().textContent='Sélectionnez au moins un document.';return;}
  change('invite',{...Object.fromEntries(data),documents,days:Number(data.get('days')),delivery:event.submitter?.value||'link'});
 };
 // Never discard an edited invitation or the personal link during a refresh.
 let dirty=false;form.oninput=()=>{dirty=true;};
 if(c.invited_at&&!c.completed_at)panel.refreshTimer=setTimeout(()=>{if(panel.isConnected&&!dirty&&!panel.querySelector('.onboarding-link'))renderOnboardingPanel(panel,key,{view,signedPdfUrl,consolidated}).catch(()=>{});},30000);
}
