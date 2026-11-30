const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function onboardingTasks(items,view='direction'){
 const pending=items.filter(d=>!d.done&&!d.original_id);
 const mine=pending.filter(d=>(d.awaitingDirection||(['renseignements','retraite','tuac'].includes(d.kind)&&!d.directionReady))&&(view==='direction'||!['retraite','tuac'].includes(d.kind)));
 const employee=pending.filter(d=>!d.employeeSigned&&!d.awaitingDirection);
 return {mine,employee};
}
export function onboardingTasksHTML(items,c,key,view){
 const {mine,employee}=onboardingTasks(items,view);
 const title=d=>esc(c.catalog?.[d.kind]||d.kind);
 return '<section aria-label="À faire par vous"><h4>À faire par vous'+(mine.length?' ('+mine.length+')':'')+'</h4>'+(mine.length?mine.map(d=>'<div class="row spread"><span>'+title(d)+(d.awaitingDirection?' · Employé déjà signé':' · Section employeur')+'</span><a class="button" href="/accueil-employe.html?sur-place#'+esc(new URLSearchParams({key,kind:d.kind}))+'">'+(d.awaitingDirection?'Finaliser ma partie':'Compléter ma partie')+'</a></div>').join(''):'<p>Rien à compléter de votre côté.</p>')+'</section>'+(employee.length?'<section aria-label="En attente de l’employé"><h4>En attente de l’employé ('+employee.length+')</h4>'+employee.map(d=>'<p>'+title(d)+' · '+(d.kind==='cheque'?'À fournir':'À remplir ou signer')+'</p>').join('')+'</section>':'');
}
