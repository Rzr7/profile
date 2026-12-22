// One job per landmark. If a browser blocks module workers, fall back
// to the same generators on the page, spread across animation frames.
export function geometryWorker(low){
  let worker,disabled=false;
  const pending=new Map();
  const built=new Set();
  function finish(name,data){
    const job=pending.get(name);
    if(!job)return;
    pending.delete(name);
    clearTimeout(job.timeout);
    job.resolve(data);
    built.add(name);
    if(!pending.size && !disabled && (name==='yard' || built.has('tower') && built.has('spiral'))){
      // Release the worker heap while the visitor reads. A later meadow
      // request can use a fresh worker with the same cached modules.
      worker.terminate();
      worker=null;
    }
  }
  function stop(){
    disabled=true;
    worker?.terminate();
    for(const name of pending.keys())finish(name,null);
  }
  function request(name){
    if(disabled || typeof Worker==='undefined')return Promise.resolve(null);
    if(pending.has(name))return pending.get(name).promise;
    if(!worker){
      try{
        worker=new Worker(new URL('./geometry-worker.js?v=9f721021c99c',import.meta.url),{type:'module'});
        worker.onerror=stop;
        worker.onmessageerror=stop;
        worker.onmessage=({data})=>{
          if(data.error)console.warn('Using incremental geometry for '+data.name,data.error);
          finish(data.name,data.data);
        };
      }catch{stop();return Promise.resolve(null)}
    }
    const job={};
    job.promise=new Promise(resolve=>{job.resolve=resolve});
    job.timeout=setTimeout(stop,4000);
    pending.set(name,job);
    try{worker.postMessage({name,low})}catch{stop()}
    return job.promise;
  }
  return {request,dispose:stop};
}
