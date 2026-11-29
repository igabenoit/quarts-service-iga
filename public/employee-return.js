export function employeeDossierUrl(key){
 return /^(service|store):\d+$/.test(key||'')?'/dossiers-employes?vue=direction#dossiers/'+key:'/dossiers-employes?vue=direction';
}
export function collapseEmployeeSection(panel,title){
 const details=document.createElement('details'),summary=document.createElement('summary');
 details.className='panel employee-section';summary.textContent=title;details.append(summary);panel.before(details);details.append(panel);
 return details;
}
