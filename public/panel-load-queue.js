// A dossier used to open five independent requests at once, each requiring
// several database connections. Keep the queue across employee navigation.
export function createPanelLoadQueue(){
 let tail=Promise.resolve();
 return (isCurrent,load,onError)=>{
  const result=tail.then(async()=>{if(!isCurrent())return;try{return await load();}catch(error){if(isCurrent())return onError(error);}});
  tail=result.catch(()=>{});
  return result;
 };
}
