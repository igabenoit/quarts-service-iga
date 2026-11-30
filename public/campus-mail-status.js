import {deliveryLabel,mailKind} from './mail-delivery-label.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function campusMailStatusHTML(mail){
 const when=mail?.sent_at||mail?.created_at;
 const date=when?new Intl.DateTimeFormat('fr-CA',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Toronto'}).format(new Date(when)):'';
 return `<p class="campus-mail-status" role="status"><strong>${esc(mail?.kind?mailKind(mail):'Courriel à l’employé')} : ${esc(deliveryLabel(mail))}</strong>${date?' · '+esc(date):''}</p>`;
}
