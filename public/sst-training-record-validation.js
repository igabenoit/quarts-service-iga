export function trainingRecordIssues(data,today){
 if(data.kind!=='training'||data.fields?.welcomeForm)return [];
 const issues=[],add=(field,message)=>issues.push({field,message});
 if(!data.title?.trim())add('recordTitle','Titre : donnez un nom à la formation.');
 for(const [key,field,label] of [['eventDate','recordDate','Date de formation'],['dueDate','recordDue','Échéance du suivi']]){const v=data[key];if(v&&(!/^20\d\d-\d\d-\d\d$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v))add(field,label+' : choisissez une date valide.');}
 if(data.status==='done'){
  if(!data.employeeKey)add('recordEmployee','Employé : choisissez la personne qui a reçu la formation.');
  if(!data.eventDate)add('recordDate','Date : indiquez quand la formation a eu lieu.');
  else if(data.eventDate>today)add('recordDate','Date : une formation réalisée ne peut pas être datée dans le futur. Enregistrez un brouillon si elle est prévue.');
  if(!data.fields?.trainer?.trim())add('field-trainer','Formateur : indiquez qui a donné la formation.');
  if(!data.fields?.verification?.trim())add('field-verification','Vérification : décrivez comment la compréhension ou la compétence a été vérifiée.');
 }
 return issues;
}
