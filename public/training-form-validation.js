// Shared by the form and the server: drafts need only an employee;
// completion requirements never prevent saving unfinished work.
export const trainingFieldLabels={employeeKey:'Employé',date:'Date de formation',trainer:'Nom du formateur',reference:'Document ou méthode utilisé',content:'Contenu enseigné',version:'Version / révision',observationDate:'Date réelle d’observation',supervisor:'Nom du superviseur',note:'Observations complémentaires',immediate:'Mesure immédiate',owner:'Responsable du suivi',dueDate:'Échéance du suivi',employeeDate:'Date de signature de l’employé',trainerDate:'Date de signature du formateur',employeeSignature:'Signature de l’employé',trainerSignature:'Signature du formateur',correctionReason:'Motif de la correction'};
export function trainingRequiredFields(data,status='completed'){
 const fields=['employeeKey'];
 if(status!=='completed')return fields;
 fields.push('date','trainer','reference','content','employeeSignature','employeeDate','trainerSignature','trainerDate');
 if(data.formStyle!=='checklist'&&(Array.isArray(data.points)?data.points:[]).some(p=>p.result!=='unobserved'))fields.push('observationDate','supervisor');
 if(data.formStyle!=='checklist'&&(Array.isArray(data.points)?data.points:[]).some(p=>p.result==='review'))fields.push('immediate','owner','dueDate');
 return fields;
}
export function trainingFormIssues(data,status='completed',today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())){
 const issues=[],add=(field,message)=>issues.push({field,message});
 const value=key=>key==='employeeKey'?(data.employeeKey||data.employeeKeys?.[0]):key.endsWith('Signature')?data.signatures?.[key.replace('Signature','')]?.length:data[key];
 for(const key of trainingRequiredFields(data,status))if(!value(key)||typeof value(key)==='string'&&!value(key).trim())add(key,`${trainingFieldLabels[key]} : ${key.endsWith('Signature')?'faites signer cette zone.':key==='employeeKey'?'choisissez la personne concernée.':'à remplir pour terminer la formation.'}`);
 const validDay=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
 for(const key of ['date','observationDate','dueDate','employeeDate','trainerDate']){
  const v=data[key];if(!v)continue;
  if(!validDay(v)){add(key,`${trainingFieldLabels[key]} : choisissez une date valide.`);continue;}
  if(status==='completed'&&key!=='dueDate'&&v>today)add(key,`${trainingFieldLabels[key]} : cette date est dans le futur. Enregistrez un brouillon pour la reprendre après la formation.`);
 }
 if(status==='completed'&&data.formStyle==='checklist')for(const [i,p] of (Array.isArray(data.points)?data.points:[]).entries())if(p.result!=='ok')add('point:'+i,'Cochez ce point après l’avoir transmis et vérifié avec l’employé, ou conservez un brouillon.');
 if(status==='completed')for(const key of ['employeeDate','trainerDate']){
  if(validDay(data[key])&&validDay(data.date)&&data[key]<data.date)add(key,`${trainingFieldLabels[key]} : la signature doit dater du jour de la formation ou d’un jour suivant.`);
  if(data.formStyle!=='checklist'&&(Array.isArray(data.points)?data.points:[]).some(p=>p.result!=='unobserved')&&validDay(data[key])&&validDay(data.observationDate)&&data[key]<data.observationDate)add(key,`${trainingFieldLabels[key]} : la signature doit suivre la date d’observation pratique.`);
 }
 for(const [key,max] of Object.entries({trainer:120,content:6000,reference:1000,version:100,supervisor:120,note:3000,immediate:3000,owner:120}))if(typeof data[key]==='string'&&data[key].length>max)add(key,`${trainingFieldLabels[key]} : limitez le texte à ${max} caractères (${data[key].length} actuellement).`);
 for(const [i,p] of (Array.isArray(data.points)?data.points:[]).entries())if(typeof p.note==='string'&&p.note.length>1500)add('pointnote:'+i,`Note du point ${i+1} : limitez le texte à 1500 caractères.`);
 return issues;
}
