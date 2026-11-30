import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryStatus} from '../mail-delivery.js';
import {deliveryLabel,mailKind} from '../public/mail-delivery-label.js';
test('delivery evidence distinguishes acceptance, delivery, rejection and unavailable tracking without sending',async()=>{
 for(const event of ['sent','delivered','bounced','failed','suppressed','delivery_delayed']){
  const id='test-'+event;let calls=0;
  const result=await deliveryStatus(id,{env:{RESEND_API_KEY:'fictitious'},fetchImpl:async(url,options)=>{calls++;assert.equal(options.method,undefined);assert.ok(url.endsWith(id));return {ok:true,json:async()=>({id,last_event:event})};}});
  assert.equal(result.delivery,event);assert.equal(calls,1);
 }
 const denied=await deliveryStatus('test-denied',{env:{RESEND_API_KEY:'fictitious'},fetchImpl:async()=>({ok:false,status:403})});
 assert.equal(denied.delivery,'unknown');assert.match(deliveryLabel(denied),/accès au suivi/);
 assert.match(deliveryLabel({status:'sent'}),/non confirmée/);
 assert.match(deliveryLabel({delivery:'bounced'}),/Rejeté/);
 assert.match(mailKind({kind:'test'}),/aucun envoi à l’employé/);
 assert.equal(deliveryLabel(null),'Aucun envoi à l’employé');
});
