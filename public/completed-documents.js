const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function completedDocuments(received=[],onboarding={}){
 const rows=[],ids=new Set();
 for(const d of received){if(!d.originalId||ids.has(d.originalId))continue;ids.add(d.originalId);rows.push({id:d.originalId,kind:d.kind,title:d.title});}
 for(const d of onboarding.documents||[]){
  if(!d.done&&!d.original_id)continue;
  if(d.original_id?ids.has(d.original_id):rows.some(r=>r.kind===d.kind))continue;
  if(d.original_id)ids.add(d.original_id);
  rows.push({id:d.original_id,kind:d.kind,title:onboarding.catalog?.[d.kind]||d.kind});
 }
 return rows;
}
export function completedDocumentsHTML(rows,url){
 return '<summary>Documents complétés ('+rows.length+')</summary>'+rows.map(d=>'<p><strong>'+esc(d.title)+'</strong> · '+(d.id?'<a href="'+esc(url(d.id))+'" target="_blank" rel="noopener">'+(d.kind==='cheque'?'Voir le spécimen':'Ouvrir le document')+'</a>':'<span class="badge ok">Complété · accès réservé</span>')+'</p>').join('');
}
