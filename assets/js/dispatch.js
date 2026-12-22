// Keep only the newest camera position while a frame is in flight. Under
// pressure, never replay a queue of old poses after a flick or a reversal.
export function frameQueue(send,display){
  let busy=false,latest;
  function submit(frame){
    if(busy){
      latest=frame;
      return;
    }
    busy=true;
    send(frame);
  }
  return {submit,finish(result){
    if(!busy)return;
    busy=false;
    if(latest){
      const next=latest;
      latest=null;
      submit(next);
    }
    display(result);
  }};
}

export function threadedStage(canvas,options,{display,wake,deckReady,recover}){
  let worker,timeout,atlas,ready=false,active=true;
  const queue=frameQueue(frame=>worker.postMessage(frame),display);
  function dispose(){
    if(!active)return;
    active=false;
    clearTimeout(timeout);
    worker?.terminate();
    atlas?.close();
  }
  function failed(reason){
    if(!active)return;
    dispose();
    recover(reason);
  }
  try{
    worker=new Worker(new URL('./stage-worker.js?v=13dbef8dec51',import.meta.url),{type:'module'});
    worker.onerror=event=>failed(event.message);
    worker.onmessageerror=()=>failed('Unreadable worker response');
    worker.onmessage=({data})=>{
      if(!active)return;
      switch(data.type){
        case 'ready':
          clearTimeout(timeout);
          ready=true;
          wake();
          break;
        case 'frame':queue.finish(data.result);break;
        case 'wake':wake();break;
        case 'atlas':
          atlas=data.image;
          deckReady?.(atlas);
          break;
        case 'failed':failed(data.message);break;
      }
    };
    const surface=canvas.transferControlToOffscreen();
    worker.postMessage({canvas:surface,options},[surface]);
    timeout=setTimeout(()=>failed('Worker startup timed out'),4000);
  }catch(error){
    dispose();
    throw error;
  }
  return {dispose,draw(frame){
    if(!ready || !active)return;
    try{queue.submit(frame)}
    catch(error){failed(error)}
  }};
}
