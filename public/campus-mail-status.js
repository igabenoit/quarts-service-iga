const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={pending:'En attente d’envoi',sending:'Envoi en cours',sent:'Envoi confirmé',review:'Envoi à vérifier'};
export function campusMailStatusHTML(mail){
 const when=mail?.sent_at||mail?.created_at;
 const date=when?new Intl.DateTimeFormat('fr-CA',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Toronto'}).format(new Date(when)):'';
 return `<p class="campus-mail-status" role="status"><strong>Courriel à l’employé : ${esc(mail?(labels[mail.status]||'Envoi à vérifier'):'Aucun envoi enregistré')}</strong>${date?' · '+esc(date):''}</p>`;
}
