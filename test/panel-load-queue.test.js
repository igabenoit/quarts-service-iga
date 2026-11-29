import test from 'node:test';
import assert from 'node:assert/strict';
import {createPanelLoadQueue} from '../public/panel-load-queue.js';

test('dossier panels load one at a time, skip stale employees and continue after failure',async()=>{
 const queue=createPanelLoadQueue(),events=[];let release,old=true,active=0,peak=0;
 const first=queue(()=>true,async()=>{active++;peak=Math.max(peak,active);events.push('first');await new Promise(r=>release=r);active--;},()=>assert.fail());
 await Promise.resolve();
 const skipped=queue(()=>old,()=>assert.fail('detached employee must not be loaded'),()=>assert.fail());
 const failed=queue(()=>true,()=>{events.push('failed');throw Error('expected');},()=>events.push('handled'));
 const last=queue(()=>true,()=>{active++;peak=Math.max(peak,active);events.push('last');active--;},()=>assert.fail());
 assert.deepEqual(events,['first']);old=false;release();await Promise.all([first,skipped,failed,last]);
 assert.equal(peak,1);assert.deepEqual(events,['first','failed','handled','last']);
});
