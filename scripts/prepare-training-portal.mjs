import pg from 'pg';
import {schedulePoolConfig,verifyPreviewDatabase} from '../schedule-database.js';
import {usePreparedSchema} from '../preview-schema.js';
import {trainingPortalSchemaSQL} from '../training-portal.js';

export async function prepareTrainingPortal(client){
  await client.query('BEGIN');
  try{
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('quart-service:training-portal',0))");
    await client.query(trainingPortalSchemaSQL);
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}
}

if(process.env.VERCEL&&['production','preview'].includes(process.env.VERCEL_ENV)){
  const client=new pg.Client(schedulePoolConfig(process.env));
  try{
    await client.connect();
    await verifyPreviewDatabase(client,process.env);
    await usePreparedSchema(client,process.env);
    await prepareTrainingPortal(client);
    console.log('Portail des formations : tables privées prêtes.');
  }catch(error){console.error('Préparation du portail impossible.',error.code||error.name);process.exitCode=1;}
  finally{await client.end();}
}
