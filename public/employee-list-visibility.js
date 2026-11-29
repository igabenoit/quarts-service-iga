export function isTestEmployee(employee){
 return employee.isTest===true||/(?:^|\s|\()(?:test|fictif|fictive)(?:\s|\)|$)/i.test(employee.name||'')||/^jo\s+blo$/i.test(employee.name||'');
}
export function employeeInView(employee,view='active'){
 const removed=employee.removedFromList&&!employee.active;
 if(view==='removed')return !!removed;
 if(removed)return false;
 if(view==='all')return true;
 if(view==='tests')return isTestEmployee(employee);
 if(view==='inactive')return !employee.active&&!isTestEmployee(employee);
 return !!employee.active&&!isTestEmployee(employee);
}
