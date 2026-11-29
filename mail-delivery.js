// Read-only provider checks: never sends or retries an email.
const cache=new Map();
let tail=Promise.resolve(),next=0;
export async function deliveryStatus(id,{fetchImpl=fetch,env=process.env}={}){
 if(!id||!env.RESEND_API_KEY)return {delivery:'unknown'};
 const saved=cache.get(id);if(saved&&saved.until>Date.now())return saved.value;
 const task=tail.catch(()=>{}).then(async()=>{
  if(fetchImpl===fetch){await new Promise(r=>setTimeout(r,Math.max(0,next-Date.now())));next=Date.now()+600;}
  let value={delivery:'unknown'};
  try{const r=await fetchImpl('https://api.resend.com/emails/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+env.RESEND_API_KEY},signal:AbortSignal.timeout(5000)});
   if(r.ok){const d=await r.json();if(d.id===id)value={delivery:['delivered','bounced','failed','suppressed','delivery_delayed','sent','opened','clicked','complained'].includes(d.last_event)?d.last_event:'unknown',deliveryCheckedAt:new Date().toISOString()};}
   else value={delivery:'unknown',deliveryUnavailable:r.status===401||r.status===403?'permission':'provider'};
  }catch{value={delivery:'unknown',deliveryUnavailable:'provider'};}
  if(cache.size>500)cache.delete(cache.keys().next().value);
  cache.set(id,{value,until:Date.now()+60000});return value;
 });tail=task;return task;
}
export async function withDelivery(mail,options){return {...mail,...await deliveryStatus(mail.provider_id||mail.provider_message_id,options)};}
