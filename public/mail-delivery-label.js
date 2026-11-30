export function deliveryLabel(mail){
 if(!mail)return 'Aucun envoi à l’employé';
 const labels={delivered:'Livré au serveur du destinataire',bounced:'Rejeté par le serveur du destinataire',failed:'Échec de livraison',suppressed:'Envoi bloqué par le service courriel',delivery_delayed:'Livraison retardée',opened:'Livré — ouverture signalée',clicked:'Livré — clic signalé',complained:'Signalé comme indésirable'};
 if(labels[mail.delivery])return labels[mail.delivery];
 if(mail.deliveryUnavailable==='permission')return 'Livraison non vérifiable — accès au suivi fournisseur requis';
 return {pending:'En attente d’envoi',sending:'Envoi en cours',sent:'Accepté par le service — livraison non confirmée',review:'Envoi à vérifier',failed:'Envoi non confirmé',unavailable:'Service indisponible'}[mail.status]||'Livraison non confirmée';
}
export function mailKind(mail){return mail.kind==='test'?'TEST — aucun envoi à l’employé':mail.kind==='employee'?'ENVOI À L’EMPLOYÉ':'SUIVI AUX GESTIONNAIRES';}
