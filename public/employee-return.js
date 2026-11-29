export function employeeDossierUrl(key,view='direction'){
 const role=['direction','gerant','employe','sst'].includes(view)?view:'direction';
 return /^(service|store):\d+$/.test(key||'')?'/dossiers-employes?vue='+role+'#dossiers/'+key:'/dossiers-employes?vue='+role;
}
export function collapseEmployeeSection(panel,title){
 const details=document.createElement('details'),summary=document.createElement('summary');
 details.className='panel employee-section';summary.textContent=title;details.append(summary);panel.before(details);details.append(panel);
 return details;
}
