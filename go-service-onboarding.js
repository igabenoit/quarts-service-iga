import {createHash,randomUUID} from 'node:crypto';
import {campusItems,isGoService,campusMailHistory} from './campus-training.js';

const stableId=value=>{const h=createHash('sha256').update(value).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
const json=JSON.stringify;
// Reuse the existing tracker and its proofs. Never reset a completed assignment.
export function createGoServiceOnboarding({pool,sourcePool,directory,transaction}){
 async function summary(db,employee,dir,{ensure=true}={}){
  const key=employee.key;
  if(!pool||!/^((service|store):\d+)$/.test(key))return null;
  const [kind,id]=key.split(':');
  const hire=(await sourcePool.query('SELECT onboarding_new FROM '+(kind==='service'?'schedule_employees':'schedule_store_people')+' WHERE id=$1',[id])).rows[0];
  const onboarding=(await db.query('SELECT due::text AS due FROM onboarding_cases WHERE employee_key=$1',[key])).rows[0];
  const required=!!hire?.onboarding_new;
  // Serialize competing page loads for this employee; the existing assignment is authoritative.
  if(ensure&&required&&employee.active)await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['go-service:'+key]);
  let plans=(await db.query('SELECT id,department_id,items,due_date::text AS due_date FROM training_plans WHERE employee_key=$1 ORDER BY created_at,id',[key])).rows;
  if(ensure&&required&&employee.active&&!plans.some(p=>p.items.some(isGoService))){
   const department=dir.departments.find(d=>employee.departments.map(Number).includes(Number(d.id))&&(d.code==='service'||d.name.toLowerCase()==='service'))||dir.departments.find(d=>employee.departments.map(Number).includes(Number(d.id)));
   if(department){
    const listId=stableId('mandatory-go-service:'+department.id),itemId=stableId('mandatory-go-service-item:'+department.id);
    const items=campusItems([{id:itemId,title:'Formation GO Service',platform:'campus',url:'https://sobeys.csod.com/'}],dir,employee,department.id).map(i=>({...i,status:'todo',completedDate:'',trainer:'',note:''}));
    await db.query('INSERT INTO training_lists(id,department_id,title,items) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING',[listId,department.id,'Embauche obligatoire — GO Service',json(items)]);
    const result=await db.query("INSERT INTO training_plans(id,employee_key,employee_name,department_id,list_id,title,items,due_date) VALUES($1,$2,$3,$4,$5,$6,$7,COALESCE($8::date,(clock_timestamp() AT TIME ZONE 'America/Toronto')::date+7)) ON CONFLICT(employee_key,list_id) DO NOTHING RETURNING id,department_id,items,due_date::text AS due_date",[randomUUID(),key,employee.name,department.id,listId,'Embauche obligatoire — GO Service',json(items),onboarding?.due||null]);
    if(result.rows.length){const p=result.rows[0];plans.push(p);await db.query('INSERT INTO training_events(plan_id,action,actor,data) VALUES($1,$2,$3,$4)',[p.id,'assigned',json({kind:'system',name:'Parcours d’embauche'}),json({listId,required:true,reason:'GO Service obligatoire pour les nouvelles embauches',dueDate:p.due_date})]);}
   }
  }
  const rows=plans.flatMap(p=>p.items.filter(isGoService).map(i=>({planId:p.id,itemId:i.id,departmentId:Number(p.department_id),title:i.title,status:i.status,completedDate:i.completedDate||'',dueDate:p.due_date,guideUrl:'/campus-guide/go-service.html'+(/Rayon du Service/i.test(i.title)?'?rayon=service':''),url:'https://sobeys.csod.com/'})));
  return {required:required||rows.length>0,rows,complete:rows.length>0&&rows.every(i=>i.status==='done'),matriculePending:!/^\d{6}$/.test(employee.matricule||'')};
 }
 async function read(employee,{manager=false,canSend=false}={}){const dir=await directory();return await transaction(async db=>{const result=await summary(db,employee,dir);if(manager&&result){result.canSendCampus=canSend;for(const row of result.rows){const last=(await campusMailHistory(db,row.planId))[0];row.mail=last?{status:last.status,created_at:last.created_at,sent_at:last.sent_at,delivery:last.delivery,deliveryUnavailable:last.deliveryUnavailable}:null;}}return result;});}
 async function sync(employees,dir){
  if(!pool)return;
  const hires=(await sourcePool.query("SELECT 'store:'||id AS key FROM schedule_store_people WHERE onboarding_new AND service_employee_id IS NULL UNION ALL SELECT 'service:'||id FROM schedule_employees WHERE onboarding_new")).rows;
  await transaction(async db=>{
   const keys=new Set(hires.map(h=>h.key));
   for(const e of employees.filter(e=>e.active&&keys.has(e.key)))await summary(db,e,dir);
  });
 }
 return {summary,read,sync};
}
