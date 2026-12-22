import { createStage } from './stage.js?v=640b933e5fe1';

// Draw immediately on the page's animation tick. A second requestAnimationFrame
// here would add a frame of latency and desynchronise the HTML card.
let stage,waiting=false;
function wake(){
  if(waiting)return;
  waiting=true;
  postMessage({type:'wake'});
}
function fail(error){
  postMessage({type:'failed',message:String(error)});
}
self.addEventListener('unhandledrejection',event=>fail(event.reason));
self.onmessage=({data})=>{
  try{
    if(data.canvas){
      const ctx=new OffscreenCanvas(2,2).getContext('2d');
      if(!ctx?.measureText || typeof createImageBitmap!=='function')throw Error('Missing worker canvas support');
      data.canvas.addEventListener('webglcontextlost',()=>fail('Lost worker context'));
      stage=createStage(data.canvas,data.options,wake,async atlas=>{
        // The worker keeps the original for uploads and restoring the scene.
        const image=await createImageBitmap(atlas);
        postMessage({type:'atlas',image},[image]);
      });
      postMessage({type:'ready'});
      return;
    }
    waiting=false;
    postMessage({type:'frame',result:stage.draw(data)});
  }catch(error){fail(error)}
};
