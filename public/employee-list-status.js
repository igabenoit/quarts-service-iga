export function employeeListStatus(employee,state){
 const onboarding=state.onboarding?.[employee.key],rows=state.assignments.filter(r=>r.employee_key===employee.key&&r.status!=='superseded'),missing=state.missing.filter(r=>r.employee_key===employee.key);
 const mine=[];
 if(employee.issue)mine.push('Vérifier les renseignements');
 if(onboarding&&!onboarding.invited&&!(onboarding.total>0&&onboarding.done===onboarding.total))mine.push('Préparer les documents');
 else if(onboarding?.needsDirection)mine.push('Compléter votre partie');
 if(missing.length)mine.push('Attribuer les documents manquants');
 const waiting=!!onboarding?.awaitsEmployee||rows.some(r=>['missing','draft'].includes(r.status));
 const pending=onboarding&&onboarding.total>onboarding.done||rows.some(r=>!['signed','filed'].includes(r.status));
 const tracked=!!(onboarding?.total||rows.length);
 return {mine,waiting,complete:tracked&&!pending&&!mine.length&&!waiting,unprepared:!tracked&&!mine.length};
}
