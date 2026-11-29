import {needsSchema} from './preview-schema.js';
export async function installLeaveArchive(app,pool,{requireManager,sameOrigin}){
 if (needsSchema(pool)) await pool.query('ALTER TABLE schedule_leave_requests ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ');
 app.post('/api/leave/requests/:id/archive',requireManager,sameOrigin,async(req,res)=>{
 const {version,restore=false}=req.body||{};
 if(!/^\d+$/.test(req.params.id)||!Number.isSafeInteger(version)||typeof restore!=='boolean')return res.status(400).json({error:'Actualisez la demande.'});
 const client=await pool.connect();try{
 await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(8675309)');
 const row=(await client.query('SELECT id,status,version,archived_at FROM schedule_leave_requests WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];
 if(!row||row.version!==version||Boolean(row.archived_at)!==restore){await client.query('ROLLBACK');return res.status(409).json({error:'La demande a changé. Actualisez le suivi.'});}
 if(row.status==='approved'){await client.query('ROLLBACK');return res.status(409).json({error:'Ce congé est approuvé et peut affecter l’horaire. Utilisez son action d’annulation avant de le retirer.'});}
 if(!restore)for(const table of ['schedule_leave_mail','schedule_leave_employee_notices','schedule_leave_approval_mail']){
   await client.query(`UPDATE ${table} SET status='cancelled',error='Demande retirée sans avis par la gestion' WHERE request_id=$1 AND status IN ('pending','error','sending','review')`,[row.id]);
 }
 await client.query('UPDATE schedule_leave_requests SET archived_at=CASE WHEN $2 THEN NULL ELSE clock_timestamp() END,version=version+1 WHERE id=$1',[row.id,restore]);
 await client.query('INSERT INTO schedule_leave_events(request_id,status,note) VALUES($1,$2,$3)',[row.id,row.status,restore?'Demande restaurée par la gestion, sans avis.':'Demande retirée du suivi par la gestion, sans refus ni avis.']);
 await client.query('COMMIT');res.json({ok:true,archived:!restore});
 }catch{await client.query('ROLLBACK');res.status(500).json({error:'Impossible de mettre à jour la demande.'});}finally{client.release();}
 });
 app.get('/api/leave/reset-preview',requireManager,async(_req,res)=>{
 const rows=(await pool.query('SELECT id,is_test,status FROM schedule_leave_requests WHERE archived_at IS NULL ORDER BY id')).rows;
 res.set('Cache-Control','no-store').json({ids:rows.map(r=>String(r.id)),total:rows.length,real:rows.filter(r=>!r.is_test).length,tests:rows.filter(r=>r.is_test).length,allowed:rows.every(r=>r.is_test||!['pending','approved','conditional'].includes(r.status))});
 });
 app.post('/api/leave/reset',requireManager,sameOrigin,async(req,res)=>{
 const ids=req.body?.ids;
 if(!Array.isArray(ids)||!ids.length||ids.length>10000||ids.some(id=>!/^\d+$/.test(String(id))))return res.status(400).json({error:'Liste de demandes invalide.'});
 const client=await pool.connect();try{
 await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(8675309)');
 const rows=(await client.query('SELECT id,is_test,status FROM schedule_leave_requests WHERE id=ANY($1::bigint[]) AND archived_at IS NULL FOR UPDATE',[ids])).rows;
 if(rows.some(r=>!r.is_test&&['pending','approved','conditional'].includes(r.status))){await client.query('ROLLBACK');return res.status(409).json({error:'Une demande réelle est encore en attente, sous conditions ou approuvée. Traitez-la avant la remise à zéro.'});}
 await client.query('UPDATE schedule_leave_requests SET archived_at=clock_timestamp() WHERE id=ANY($1::bigint[]) AND archived_at IS NULL',[ids]);
 await client.query('COMMIT');res.json({ok:true,archived:rows.length});
 }catch{await client.query('ROLLBACK');res.status(500).json({error:'Impossible de remettre les statistiques à zéro.'});}finally{client.release();}
 });
}
