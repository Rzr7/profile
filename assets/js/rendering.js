// Reduce the resolution only after sustained pressure. Loading a model,
// returning from the background or one slow frame shouldn't soften the site.
export function resolution(mobile){
  let quality=mobile?2.25:1.5;
  const ceiling=quality,floor=mobile?1.5:1;
  let slow=0,fast=0;
  return (width,height,dpr,dt)=>{
    const limit=Math.min(dpr,Math.sqrt(2350000/(width*height)));
    if(limit<=floor)return limit;
    slow=Math.max(0,slow+(dt>.026?dt:-dt*2));
    fast=Math.max(0,fast+(dt<.019?dt:-dt*4));
    if(slow>.85 && quality>floor){
      quality=Math.max(floor,Math.min(quality,limit)-.25);
      slow=fast=0;
    }else if(fast>3 && quality<Math.min(ceiling,limit)){
      quality=Math.min(ceiling,quality+.25);
      slow=fast=0;
    }
    return Math.min(limit,quality);
  };
}

// Keep the camera tied to native touch scrolling. Desktop wheels still
// benefit from damping between discrete notches.
export function cameraScroll(previous,current,dt,direct){
  if(direct)return current;
  const delta=(current-previous)*Math.exp(-dt*15);
  return Math.abs(delta)<.35?current:current-delta;
}

// A model can be built synchronously for a still or incrementally as the
// visitor approaches it. Never expose a partially assembled scene.
export function complete(steps){
  let result;
  do result=steps.next();while(!result.done);
  return result.value;
}

export async function prepare(steps,cancelled,budget,schedule=requestAnimationFrame){
  for(;;){
    const ts=await new Promise(resolve=>schedule(resolve));
    if(cancelled()){steps.return();return}
    const remaining=budget?budget(ts):4;
    if(remaining<=0)continue;
    const start=performance.now();
    try{
      do {
        const step=steps.next();
        if(step.done)return step.value;
      }while(performance.now()-start<remaining);
    }finally{
      if(budget)budget(ts,performance.now()-start);
    }
  }
}
