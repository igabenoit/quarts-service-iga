// Test process only: real PostgreSQL engine on disk, with pg's Pool interface.
// Never imported by the application; no production database or provider credentials.
import {EventEmitter} from 'node:events';
import pg from 'pg';
import {PGlite} from '@electric-sql/pglite';
if(!process.env.TEST_STARTUP_DB||process.env.NODE_ENV!=='test')throw Error('Isolated test environment required');
const invitationMessages=[];let emailFailure=false;
if(process.env.TEST_ONBOARDING_EMAIL==='yes'){
 process.env.RESEND_API_KEY='fiction-only';process.env.RESEND_FROM_EMAIL='rh@example.invalid';process.env.PUBLIC_BASE_URL='https://portail.example.invalid';
 const actualFetch=globalThis.fetch;
 globalThis.fetch=async(url,options)=>{
  if(url!=='https://api.resend.com/emails')return actualFetch(url,options);
  invitationMessages.push({payload:JSON.parse(options.body),id:options.headers['Idempotency-Key']});
  return new Response(JSON.stringify(emailFailure?{message:'Simulated failure'}:{id:'fixture-mail-'+options.headers['Idempotency-Key']}),{status:emailFailure?503:200});
 };
}
let primary,employeeVaultPool;
class TestPool extends EventEmitter{
  constructor(options={}){super();const vault=options.connectionString==='postgres://employee-files.test/test';if(!vault)primary=this;else employeeVaultPool=this;this.db=new PGlite(process.env.TEST_STARTUP_DB+(vault?'-employee-vault':''));this.ready=vault?this.db.exec(options.options==='-c search_path=employee_files_single_trial'?'SET search_path=employee_files_single_trial':'SET search_path=employee_files_private'):Promise.resolve();this.waiting=Promise.resolve();this.failSchema=vault&&process.env.TEST_EMPLOYEE_SCHEMA_FAILURE==='yes';}
  async connect(){
    const previous=this.waiting;let unlock;
    this.waiting=new Promise(resolve=>unlock=resolve);await previous;
    let released=false;
    return {query:async(sql,args)=>{
      await this.ready;
      if(typeof sql==='object'){args=sql.values;sql=sql.text;}
      if(this.failSchema&&sql.includes('CREATE TABLE IF NOT EXISTS employee_file_grants'))throw Error('Simulated unavailable vault schema');
      const result=args?await this.db.query(sql,args):(await this.db.exec(sql)).at(-1)||{rows:[]};
      return {...result,rowCount:result.rows.length||result.affectedRows||0};
    },release(){if(!released){released=true;unlock();}}};
  }
  async query(sql,args){const client=await this.connect();try{return await client.query(sql,args);}finally{client.release();}}
  async end(){await this.waiting;await this.db.close();}
}
pg.Pool=TestPool;
await import('../start.js');

process.on("message",async m=>{try{if(m.trainingMail){const {trainingPortal}=await import('../server.js');const messages=[];await trainingPortal.deliver({site:'https://portail.example.invalid',send:async(payload,id)=>messages.push({payload,id})});process.send({id:m.id,result:messages});return;}if(m.invitationMessages){
 if(typeof m.fail==='boolean')emailFailure=m.fail;
 process.send({id:m.id,result:invitationMessages.splice(0)});return;
}if(m.onboardingMail){
 const {sendPending}=await import('../onboarding/mail.js');
 const messages=[];
 if(m.advance)await employeeVaultPool.query("UPDATE onboarding_cases SET reminder_at=now()-interval '1 minute'");
 await sendPending(employeeVaultPool,{site:'https://portail.example.invalid',directionEmail:m.directionEmail,send:async(payload,id)=>{if(m.failMail)throw Error('Simulated notification failure');messages.push({payload,id});}});
 process.send({id:m.id,result:messages});return;
}const result=await (m.vault?employeeVaultPool:primary).query(m.sql,m.args);process.send({id:m.id,result});}catch(e){process.send({id:m.id,error:e.message});}});
