import {runsInWebProcess} from './scheduled-work.js';
import {needsSchema} from './preview-schema.js';
import {employeeRequestSecurity} from './employee-request-security.js';
import {ownsDepartment,isScoped} from './manager-access.js';
import {beginUndo} from "./undo.js";
import {installLeaveArchive} from './leave-archive.js';
import {installLeaveAccess} from './leave-access.js';
import {installDepartments} from './leave-departments.js';
import {installNotifications} from './leave-notifications.js';
import {installFormMail} from './leave-form-mail.js';
import {installApprovalMail} from './leave-approval-mail.js';
import {installEmployeeNotices} from './leave-employee-notices.js';
import {installLeaveAcknowledgements} from './leave-acknowledgements.js';
import {installAvailability} from './availability.js';
import {installContacts} from './employee-contacts.js';
import {normalizeLeave, earliestLeaveDate, addDays, isDate, leaveStatistics, uncoveredLeavePeriods, LATE_MESSAGE} from './leave-rules.js';
import {applyApprovedLeave} from './leave-schedule.js';

export async function approvedLeave(pool, weekStart, storeId=null) {
  const result = await pool.query(`SELECT employee_id, COALESCE(effective_periods, periods) AS periods FROM schedule_leave_requests
    WHERE status='approved' AND is_test=FALSE AND archived_at IS NULL AND first_date<=$2 AND last_date>=$1 AND department_id=(SELECT id FROM schedule_leave_departments WHERE code='service')`+(storeId?' AND employee_id IN(SELECT id FROM schedule_employees WHERE store_id=$3)':''), [weekStart,addDays(weekStart,6),...(storeId?[storeId]:[])]);
  return result.rows;
}
export async function installLeave(app, pool, {requireManager,sameOrigin,employeeIdentity,readDossierEmails}) {
  if (needsSchema(pool)) await pool.query(`CREATE TABLE IF NOT EXISTS schedule_leave_requests (
    id BIGSERIAL PRIMARY KEY, submission_key UUID NOT NULL UNIQUE,
    employee_id BIGINT REFERENCES schedule_employees(id), employee_name TEXT NOT NULL,
    email TEXT NOT NULL, reason TEXT NOT NULL, periods JSONB NOT NULL,
    first_date DATE NOT NULL, last_date DATE NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending','approved','refused','cancelled','late','conditional')),
    is_test BOOLEAN NOT NULL DEFAULT FALSE,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    decided_at TIMESTAMPTZ, decision_note TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1
  );
  DO $$ BEGIN
    IF EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='schedule_leave_requests'::regclass AND conname='schedule_leave_requests_status_check' AND pg_get_constraintdef(oid) NOT LIKE '%conditional%') THEN
      ALTER TABLE schedule_leave_requests DROP CONSTRAINT schedule_leave_requests_status_check;
      ALTER TABLE schedule_leave_requests ADD CONSTRAINT schedule_leave_requests_status_check CHECK(status IN ('pending','approved','refused','cancelled','late','conditional'));
    END IF;
  END $$;
  ALTER TABLE schedule_leave_requests ADD COLUMN IF NOT EXISTS effective_periods JSONB;
  CREATE INDEX IF NOT EXISTS schedule_leave_dates_idx ON schedule_leave_requests(first_date,last_date);
  CREATE TABLE IF NOT EXISTS schedule_leave_events (
    id BIGSERIAL PRIMARY KEY, request_id BIGINT NOT NULL REFERENCES schedule_leave_requests(id),
    status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
  );`);
  app.use('/api/leave',(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  await installLeaveArchive(app,pool,{requireManager,sameOrigin});
  const departments=await installDepartments(app,pool,{requireManager,sameOrigin});
  const {requireStaff:requireStoreStaff}=await installLeaveAccess(app,pool,{sameOrigin,employeeIdentity});
  const requireLeaveStaff=requireStoreStaff;
  await installLeaveAcknowledgements(app,pool,{sameOrigin});
  const mail=await installNotifications(app,pool,{requireManager,sameOrigin});
  await installFormMail(app,pool,{requireManager,sameOrigin});
  const approvalMail=await installApprovalMail(pool);
  const employeeNotices=await installEmployeeNotices(pool);
  await installContacts(app,pool,{requireManager,sameOrigin,readDossierEmails});
  const availabilityMail=await installAvailability(app,pool,{requireManager,sameOrigin,requireStaff:requireStoreStaff});
  async function staff(request,response,next) {
    try {
      if (!/^[A-Za-z0-9_-]{43}$/.test(request.params.token)) return response.status(404).json({error:'Lien invalide.'});
      const link = await pool.query('SELECT 1 FROM schedule_employee_links WHERE token=$1 AND employee_id=$2',[request.params.token,request.employee.service_employee_id]);
      if (!link.rowCount)return response.status(404).json({error:'Lien invalide.'});
      return next();
    } catch {response.status(500).json({error:'Impossible de vérifier l’accès.'});}
  }
  const noStore=(_req,res,next)=>{res.set('Cache-Control','no-store');next();};
  app.use('/api/leave', noStore);
  const ownRequest=employeeRequestSecurity(pool);
  if (needsSchema(pool)) await pool.query('ALTER TABLE schedule_leave_requests ADD COLUMN IF NOT EXISTS person_id BIGINT');
  const formInfo = (test,store=false) => async (_req,res)=>{
    try {
      const clock = (await pool.query('SELECT clock_timestamp() AS now')).rows[0].now;
      const people = store ? [] : test ? [{id:null,name:'Employé test'}] : (await pool.query('SELECT id,name FROM schedule_employees WHERE active=TRUE ORDER BY name')).rows;
      res.set('Cache-Control','no-store').json({departments:(await departments.list()).filter(d=>d.active).map(d=>({id:d.id,name:d.name,isService:d.code==='service'})),nameEntry:store?'manual':'list',employees:people,earliest:earliestLeaveDate(clock),isTest:test,timeZone:'America/Toronto'});
    } catch {res.status(500).json({error:'Impossible de charger le formulaire.'});}
  };
  app.get('/api/public-schedules/:token/leave-form',requireStoreStaff,staff,ownRequest,formInfo(false));
  app.get('/api/leave/test-form',requireManager,formInfo(true));
  app.get('/api/leave/form',requireLeaveStaff,ownRequest,formInfo(false,true));
  const submit = (isTest,store=false) => async (req,res)=>{
    const client = await pool.connect();
    try {
      const b=req.body||{};
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(b.submissionKey||'')) return res.status(400).json({error:'Veuillez actualiser le formulaire.'});
      const now=(await client.query('SELECT clock_timestamp() AS now')).rows[0].now;
      let leave;
      try {leave=normalizeLeave(b,now);} catch(error) {return res.status(400).json({error:error.message});}
      const employeeId=isTest?null:req.requestPerson.serviceEmployeeId;
      if (!isTest && !store && (!Number.isSafeInteger(employeeId)||employeeId<=0)) return res.status(400).json({error:'Sélectionnez votre nom.'});
      const name=typeof b.employeeName==='string'?b.employeeName.trim():'';
      if(store&&(name.length<2||name.length>100))return res.status(400).json({error:'Indiquez votre prénom et votre nom (2 à 100 caractères).'});
      const employee=store?{rows:[{name}],rowCount:1}:isTest?{rows:[{name:'Employé test'}],rowCount:1}:await client.query('SELECT name FROM schedule_employees WHERE id=$1 AND active=TRUE',[employeeId]);
      if (!employee.rowCount) return res.status(400).json({error:'Employé introuvable ou inactif.'});
      if((store||isTest&&b.departmentId)&&(!Number.isSafeInteger(Number(b.departmentId))||Number(b.departmentId)<=0))return res.status(400).json({error:'Sélectionnez un département actif.'});
      const department=store||isTest&&b.departmentId?(await client.query('SELECT * FROM schedule_leave_departments WHERE id=$1 AND active=TRUE',[b.departmentId])).rows[0]:(await client.query("SELECT * FROM schedule_leave_departments WHERE code='service' AND active=TRUE")).rows[0];
      if(!department)return res.status(400).json({error:'Sélectionnez un département actif.'});
      await client.query('BEGIN');
      if(store){
        await client.query('SELECT pg_advisory_xact_lock(8675310)');
        const recent=await client.query("SELECT count(*)::int AS count FROM schedule_leave_requests WHERE lower(email)=lower($1) AND is_test=FALSE AND submitted_at>clock_timestamp()-interval '1 hour' AND submission_key<>$2",[leave.email,b.submissionKey]);
        if(recent.rows[0].count>=10){await client.query('ROLLBACK');return res.status(429).json({error:'Plusieurs demandes ont déjà été reçues pour ce courriel. Réessayez plus tard ou contactez la gérante.'});}
      }
      const saved=await client.query(`INSERT INTO schedule_leave_requests
        (submission_key,employee_id,employee_name,email,reason,periods,first_date,last_date,status,is_test,submitted_at,department_id,department_name,person_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT (submission_key) DO NOTHING RETURNING *`,
        [b.submissionKey,employeeId,employee.rows[0].name,leave.email,leave.reason,JSON.stringify(leave.periods),leave.periods[0].date,leave.periods.at(-1).date,leave.late?'late':'pending',isTest,now,department.id,department.name,isTest?null:req.requestPerson.personId]);
      const row=saved.rows[0]||(await client.query('SELECT * FROM schedule_leave_requests WHERE submission_key=$1',[b.submissionKey])).rows[0];
      if ((!isTest&&String(row.person_id)!==String(req.requestPerson.personId))||String(row.department_id)!==String(department.id)||row.employee_name!==employee.rows[0].name||(!store&&String(row.employee_id)!==String(employeeId))||row.is_test!==isTest||row.email!==leave.email||row.reason!==leave.reason||JSON.stringify(row.periods.map(p=>[p.date,p.startMinute,p.endMinute,p.allDay]))!==JSON.stringify(leave.periods.map(p=>[p.date,p.startMinute,p.endMinute,p.allDay]))) {
        await client.query('ROLLBACK'); return res.status(409).json({error:'Cette tentative a déjà été enregistrée avec un autre contenu. Actualisez le formulaire.'});
      }
      if(saved.rowCount) await client.query('INSERT INTO schedule_leave_events (request_id,status) VALUES ($1,$2)',[row.id,row.status]);
      if(saved.rowCount)await mail.queue(client,row.id);
      if(saved.rowCount&&row.status==='late')await employeeNotices.queue(client,row.id,'late');
      await client.query('COMMIT');
      if (runsInWebProcess()) mail.run().catch(()=>{});
      if (runsInWebProcess()) employeeNotices.run().catch(()=>{});
      res.set('Cache-Control','no-store').status(row.status==='late'?422:201).json({id:row.id,submittedAt:row.submitted_at,status:row.status,isTest,
        message:row.status==='late'?LATE_MESSAGE+' Un avis de retard est en attente d’envoi à votre adresse courriel.':'Votre demande a été reçue. Elle doit être approuvée par votre gérante.'});
    } catch(error) {
      await client.query('ROLLBACK').catch(()=>{}); console.error('Leave submission failed',error.code||'unknown');
      res.status(500).json({error:'L’envoi n’a pas pu être confirmé. Réessayez sans fermer le formulaire.'});
    } finally {client.release();}
  };
  app.post('/api/public-schedules/:token/leave-requests',sameOrigin,requireStoreStaff,staff,ownRequest,submit(false));
  app.post('/api/leave/submit',requireLeaveStaff,sameOrigin,ownRequest,submit(false,true));
  app.post('/api/leave/test-requests',requireManager,sameOrigin,submit(true));
  app.get('/api/leave/requests',requireManager,async(req,res)=>{
    try {
      const test=req.query.test==='true';
      const start=req.query.start||'2000-01-01',end=req.query.end||'2099-12-31';
      if(!isDate(start)||!isDate(end)||end<start)return res.status(400).json({error:'Période invalide.'});
      const rows=(await pool.query(`SELECT r.*,m.status AS notification_status,m.error AS notification_error,
        a.status AS confirmation_status,a.error AS confirmation_error,a.last_attempt_at AS confirmation_attempt_at,COALESCE(ack.items,'[]'::jsonb) AS acknowledgements,
        ln.status AS late_notice_status,ln.error AS late_notice_error,rn.status AS refusal_notice_status,rn.error AS refusal_notice_error,cn.status AS conditional_notice_status,cn.error AS conditional_notice_error
        FROM schedule_leave_requests r LEFT JOIN schedule_leave_mail m ON m.request_id=r.id
        LEFT JOIN LATERAL (SELECT status,error,last_attempt_at FROM schedule_leave_approval_mail WHERE request_id=r.id ORDER BY request_version DESC LIMIT 1) a ON TRUE
        LEFT JOIN schedule_leave_employee_notices ln ON ln.request_id=r.id AND ln.kind='late'
        LEFT JOIN LATERAL (SELECT status,error FROM schedule_leave_employee_notices WHERE request_id=r.id AND kind='refused' ORDER BY request_version DESC LIMIT 1) rn ON TRUE
        LEFT JOIN LATERAL (SELECT status,error FROM schedule_leave_employee_notices WHERE request_id=r.id AND kind='conditional' ORDER BY request_version DESC LIMIT 1) cn ON TRUE
        LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('kind',kind,'version',request_version,'acknowledgedAt',acknowledged_at) ORDER BY request_version DESC) AS items FROM schedule_leave_acknowledgements WHERE request_id=r.id) ack ON TRUE
        WHERE is_test=$1 AND (r.archived_at IS NOT NULL)=$4
        AND first_date<=$3 AND last_date>=$2 ORDER BY submitted_at DESC,r.id DESC`,[test,start,end,req.query.archived==='true'])).rows.filter(r=>ownsDepartment(req,r.department_id)&&r.periods.some(p=>p.date>=start&&p.date<=end)&&(!req.query.department||String(r.department_id)===req.query.department));
      const events=(await pool.query(`SELECT e.* FROM schedule_leave_events e JOIN schedule_leave_requests r ON r.id=e.request_id
        WHERE r.is_test=$1 AND r.first_date<=$3 AND r.last_date>=$2 ORDER BY e.created_at,e.id`,[test,start,end])).rows;
      res.json({requests:rows.map(r=>({...r,submission_key:undefined,events:events.filter(e=>e.request_id===r.id)})),statistics:leaveStatistics(rows)});
    } catch {res.status(500).json({error:'Impossible de charger les demandes.'});}
  });
  app.get('/api/leave/week/:weekStart',requireManager,async(req,res)=>{
    if(!isDate(req.params.weekStart))return res.status(400).json({error:'Semaine invalide.'});
    try {res.json({leaves:await approvedLeave(pool,req.params.weekStart,req.storeId)});}catch{res.status(500).json({error:'Impossible de charger les congés approuvés.'});}
  });
  app.patch('/api/leave/requests/:id',requireManager,sameOrigin,async(req,res)=>{
    const client=await pool.connect();
    try {
      const b=req.body||{};let note=typeof b.note==='string'?b.note.trim():'';
      if(!['approved','refused','cancelled','conditional'].includes(b.status)||!Number.isSafeInteger(b.version)||note.length>1000) return res.status(400).json({error:'Décision invalide.'});
      if(b.status!=='approved'&&!note)return res.status(400).json({error:b.status==='conditional'?'Précisez les conditions à transmettre à l’employé.':'Précisez la raison de votre décision.'});
      await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(8675309)');
      await beginUndo(client,b.status==='approved'?'Approuver un congé':b.status==='conditional'?'Accorder un congé sous conditions':b.status==='cancelled'?'Annuler un congé':'Refuser un congé',null,req);
      const row=(await client.query('SELECT * FROM schedule_leave_requests WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];
      if(!row){await client.query('ROLLBACK');return res.status(404).json({error:'Demande introuvable.'});}
      if(!ownsDepartment(req,row.department_id)){await client.query('ROLLBACK');return res.status(403).json({error:'Ce département ne fait pas partie de vos accès.'});}
      if(row.archived_at){await client.query('ROLLBACK');return res.status(409).json({error:'Cette demande est archivée.'});}
      if(row.version!==b.version){await client.query('ROLLBACK');return res.status(409).json({error:'Cette demande a changé. Actualisez le suivi.'});}
      if(!((['pending','conditional'].includes(row.status)&&['approved','refused','cancelled','conditional'].includes(b.status))||(row.status==='late'&&['approved','refused','conditional'].includes(b.status))||(row.status==='approved'&&['approved','cancelled'].includes(b.status)))){await client.query('ROLLBACK');return res.status(400).json({error:'Cette demande ne permet plus cette décision. Actualisez le suivi pour consulter son statut.'});}
      if(row.status==='conditional'&&b.status==='approved'&&b.conditionsConfirmed!==true){await client.query('ROLLBACK');return res.status(400).json({error:'Confirmez que les conditions sont remplies ou levées avant de confirmer le congé.'});}
      const correction=row.status==='approved'&&b.status==='approved';
      const previousPeriods=row.effective_periods??row.periods;
      if(correction&&(!note||b.periods===undefined)){await client.query('ROLLBACK');return res.status(400).json({error:'Modifiez les journées ou les heures et indiquez la raison de la correction.'});}
      let periodsChanged=false;
      if(b.periods!==undefined){
        if(!['approved','conditional'].includes(b.status)){await client.query('ROLLBACK');return res.status(400).json({error:'Modifiez les dates lors de l’approbation ou de l’accord sous conditions.'});}
        let periods;
        try{periods=normalizeLeave({email:row.email,reason:row.reason,periods:b.periods},new Date()).periods;}
        catch(error){await client.query('ROLLBACK');return res.status(400).json({error:error.message});}
        if(JSON.stringify(periods.map(p=>[p.date,p.startMinute,p.endMinute,p.allDay]))!==JSON.stringify(row.periods.map(p=>[p.date,p.startMinute,p.endMinute,p.allDay]))){
          periodsChanged=true;
          const describe=items=>items.map(p=>`${p.date} — ${p.allDay?'journée complète':`${String(Math.floor(p.startMinute/60)).padStart(2,'0')}:${String(p.startMinute%60).padStart(2,'0')} à ${String(Math.floor(p.endMinute/60)).padStart(2,'0')}:${String(p.endMinute%60).padStart(2,'0')}`}`).join('; ');
          await client.query('INSERT INTO schedule_leave_events (request_id,status,note) VALUES ($1,$2,$3)',[row.id,row.status,`Périodes modifiées par la gestion. Avant : ${describe(row.periods)}. Après : ${describe(periods)}.`]);
          row.periods=periods;row.first_date=periods[0].date;row.last_date=periods.at(-1).date;
          await client.query('UPDATE schedule_leave_requests SET periods=$1::jsonb,first_date=$2,last_date=$3,effective_periods=NULL WHERE id=$4',[JSON.stringify(periods),row.first_date,row.last_date,row.id]);
        }
      }
      if(correction&&!periodsChanged){await client.query('ROLLBACK');return res.status(400).json({error:'Aucune journée ni heure modifiée. Pour retirer le congé, utilisez « Annuler la demande ».'});}
      if(correction)note='Correction du congé approuvé : '+note;
      if(b.status==='approved'&&!row.is_test){
        const dept=(await client.query('SELECT code FROM schedule_leave_departments WHERE id=$1',[row.department_id])).rows[0];
        if(!row.employee_id&&dept?.code==='service'){
          const linked=(await client.query('SELECT id FROM schedule_employees WHERE id=$1 AND active=TRUE',[Number.isSafeInteger(b.employeeId)?b.employeeId:null])).rows[0];
          if(!linked){await client.query('ROLLBACK');return res.status(400).json({error:'Pour un congé au Service, reliez le nom déclaré à un employé de l’horaire avant d’approuver.'});}
          row.employee_id=linked.id;
          await client.query('UPDATE schedule_leave_requests SET employee_id=$1 WHERE id=$2',[linked.id,row.id]);
        }
        const other=(await client.query(`SELECT COALESCE(effective_periods, periods) AS periods FROM schedule_leave_requests WHERE employee_id=$1 AND status='approved' AND is_test=FALSE AND archived_at IS NULL AND first_date<=$3 AND last_date>=$2 AND id<>$4`,[row.employee_id,row.first_date,row.last_date,row.id])).rows;
        const effective=uncoveredLeavePeriods(row.periods,other.flatMap(o=>o.periods));
        if(!effective.length){await client.query('ROLLBACK');return res.status(409).json({error:'Toutes les périodes de cette demande sont déjà approuvées. Aucun changement à l’horaire.'});}
        await client.query('UPDATE schedule_leave_requests SET effective_periods=$1::jsonb WHERE id=$2',[JSON.stringify(effective),row.id]);
        if(JSON.stringify(effective)!==JSON.stringify(row.periods)){
          await client.query('INSERT INTO schedule_leave_events (request_id,status,note) VALUES ($1,$2,$3)',[row.id,'approved','Les périodes déjà approuvées restent dans leur demande initiale. Seules les périodes supplémentaires sont ajoutées par cette approbation.']);
        }
      }
      await client.query(`UPDATE schedule_leave_requests SET status=$1,decision_note=$2,decided_at=clock_timestamp(),version=version+1 WHERE id=$3`,[b.status,note,row.id]);
      await client.query('INSERT INTO schedule_leave_events (request_id,status,note) VALUES ($1,$2,$3)',[row.id,b.status,note]);
      if(row.status==='conditional'&&b.status==='approved')await client.query('INSERT INTO schedule_leave_events (request_id,status,note) VALUES ($1,$2,$3)',[row.id,'approved','Validation finale : la gestion confirme que les conditions sont remplies ou levées.']);
      const changes=['approved','cancelled'].includes(b.status)&&!row.is_test?await applyApprovedLeave(client,{requestId:row.id,previousPeriods:correction?previousPeriods:[]}):{released:[],adjusted:[]};
      if(b.status==='approved')await approvalMail.queue(client,row.id);
      if(['refused','conditional'].includes(b.status))await employeeNotices.queue(client,row.id,b.status);
      await client.query('COMMIT');
      if (runsInWebProcess()) approvalMail.run().catch(()=>{});
      if (runsInWebProcess()) employeeNotices.run().catch(()=>{});
      res.json({ok:true,corrected:correction,releasedShifts:changes.released.length,adjustedShifts:changes.adjusted.length,confirmationQueued:['approved','refused','conditional'].includes(b.status)});
    } catch(error){await client.query('ROLLBACK').catch(()=>{});res.status(500).json({error:'Impossible d’enregistrer la décision.'});}finally{client.release();}
  });
  app.post('/api/leave/requests/:id/late-notice',requireManager,sameOrigin,async(req,res)=>{
    if(!Number.isSafeInteger(req.body?.version))return res.status(400).json({error:'Actualisez la demande.'});
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      const row=(await client.query('SELECT * FROM schedule_leave_requests WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];
      if(!row||row.archived_at||row.status!=='late'||row.version!==req.body.version){await client.query('ROLLBACK');return res.status(409).json({error:'La demande a changé. Actualisez le suivi.'});}
      const queued=await employeeNotices.queue(client,row.id,'late');
      await client.query('COMMIT');if (runsInWebProcess()) employeeNotices.run().catch(()=>{});
      res.json({ok:true,queued});
    }catch{await client.query('ROLLBACK').catch(()=>{});res.status(500).json({error:'Impossible de préparer l’avis de retard.'});}finally{client.release();}
  });
  app.post('/api/leave/week/:weekStart/apply',requireManager,sameOrigin,async(req,res)=>{
    const weekStart=req.params.weekStart;
    if(!isDate(weekStart)||new Date(`${weekStart}T12:00:00Z`).getUTCDay()!==1)return res.status(400).json({error:'Semaine invalide.'});
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(8675309)');
      await beginUndo(client,'Appliquer les congés approuvés',weekStart,req);
      const changes=await applyApprovedLeave(client,{weekStart,store:req.storeId});
      await client.query('COMMIT');res.json({ok:true,releasedShifts:changes.released.length,adjustedShifts:changes.adjusted.length});
    }catch{await client.query('ROLLBACK').catch(()=>{});res.status(500).json({error:'Impossible d’appliquer les congés. Aucun changement enregistré.'});}
    finally{client.release();}
  });
  app.get('/h/:token/conges',(_req,res)=>res.set({'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}).sendFile('conges.html',{root:'public'}));
  return {requireStaff:requireStoreStaff, periodic:{
    leave_manager:mail.run,leave_approval:approvalMail.run,leave_notice:employeeNotices.run,availability:availabilityMail.run
  }};
}
