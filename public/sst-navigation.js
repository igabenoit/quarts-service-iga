export const sstGroups=[
 {label:'Accueil',icon:'AC',items:[['dashboard','Accueil']]},
 {label:'Formations',icon:'FO',items:[['equipment_training','Formations aux appareils'],['training','Accueil SST et autres formations'],['employees','Dossiers des employés']]},
 {label:'Incidents et soins',icon:'IS',items:[['incident','Incidents et enquêtes'],['first_aid','Premiers soins']]},
 {label:'Inspections et suivis',icon:'SU',items:[['inspection_grid','Faire une inspection'],['action','Correctifs à suivre'],['supervision','Supervision'],['inspection','Visites et rapports']]},
 {label:'Documents et équipements',icon:'DO',items:[['documents','Trouver un document'],['equipment','Fiches des appareils'],['document','Références'],['prevention','Programme de prévention'],['task_analysis','Analyse des tâches'],['sobeys','Ressources Sobeys']]},
 {label:'Comité et historique',icon:'CH',extra:true,items:[['meeting','Comité et rencontres'],['journal','Historique']]}
];
export const sstGroup=view=>sstGroups.find(g=>g.items.some(([key])=>key===view))||sstGroups[0];
export function sstNavigation(view){
 const selected=sstGroup(view);
 const button=g=>`<button type="button" class="${g===selected?'active':''}" ${g===selected?'aria-current="page"':''} data-view="${g.items[0][0]}"><span class="nav-icon">${g.icon}</span>${g.label}</button>`;
 return sstGroups.filter(g=>!g.extra).map(button).join('')+`<details class="sst-more" ${selected.extra?'open':''}><summary>Autres dossiers</summary>${sstGroups.filter(g=>g.extra).map(button).join('')}</details>`;
}
export function sstSubnavigation(view){
 const group=sstGroup(view);if(group.items.length<2)return '';
 return group.items.map(([key,label])=>`<button type="button" class="${view===key?'active':''}" ${view===key?'aria-current="page"':''} data-view="${key}">${label}</button>`).join('');
}
