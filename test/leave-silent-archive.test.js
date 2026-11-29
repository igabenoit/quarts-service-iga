import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {installLeaveArchive} from '../leave-archive.js';
test('retrait silencieux récupérable : conserve la décision, annule les avis, protège un congé approuvé',async()=>{
 const db=new PGlite();
 const pool={query:(sql,args)=>db.query(sql,args),release(){}};pool.connect=async()=>pool;
 try{
 await db.exec(`CREATE TABLE schedule_leave_requests(id bigint PRIMARY KEY,status text,version int,archived_at timestamptz);
 CREATE TABLE schedule_leave_events(request_id bigint,status text,note text);
 CREATE TABLE schedule_leave_mail(request_id bigint,status text,error text);
 CREATE TABLE schedule_leave_employee_notices(request_id bigint,status text,error text);
 CREATE TABLE schedule_leave_approval_mail(request_id bigint,status text,error text);
 INSERT INTO schedule_leave_requests VALUES(65,'late',1,NULL),(66,'approved',1,NULL);
 INSERT INTO schedule_leave_employee_notices VALUES(65,'pending',''),(65,'sent','');
 INSERT INTO schedule_leave_mail VALUES(65,'pending','');`);
 const routes=new Map(),guard=()=>{},app={get(){},post:(path,...handlers)=>routes.set(path,handlers)};
 await installLeaveArchive(app,pool,{requireManager:guard,sameOrigin:guard});
 const handlers=routes.get('/api/leave/requests/:id/archive');assert.equal(handlers[0],guard);assert.equal(handlers[1],guard);
 const call=async(id,body)=>{const res={code:200,status(code){this.code=code;return this;},json(body){this.body=body;return this;}};await handlers.at(-1)({params:{id:String(id)},body},res);return res;};
 assert.equal((await call(65,{version:1})).code,200);
 let r=(await db.query('SELECT * FROM schedule_leave_requests WHERE id=65')).rows[0];assert.ok(r.archived_at);assert.equal(r.status,'late');assert.equal(r.version,2);
 assert.deepEqual((await db.query('SELECT status FROM schedule_leave_employee_notices ORDER BY status')).rows.map(r=>r.status),['cancelled','sent']);
 assert.equal((await call(65,{version:1,restore:true})).code,409);
 assert.equal((await call(65,{version:2,restore:true})).code,200);
 r=(await db.query('SELECT * FROM schedule_leave_requests WHERE id=65')).rows[0];assert.equal(r.archived_at,null);assert.equal(r.status,'late');
 assert.equal((await db.query("SELECT count(*)::int AS n FROM schedule_leave_mail WHERE status='pending'")).rows[0].n,0);
 assert.equal((await call(66,{version:1})).code,409);
 }finally{await db.close();}
});
