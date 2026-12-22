import * as T from '../vendor/three/three.module.min.js';
import { complete,prepare,resolution } from './rendering.js?v=4c5a8b090fe6';
import { portalScene } from './portal.js?v=5280c1333093';
import { smooth } from './landscape.js?v=cfbde027c555';
import { frame,mix } from './flight.js?v=d3a8ce05fbc3';
import { makeJourney } from './journey.js?v=9e185f448828';
import { disposeMaps,warmMaps } from './surfaces.js?v=2d6aee6d7273';
import { preloader } from './preload.js?v=2f43e594b596';
import { geometryWorker } from './geometry.js?v=2e93f13f8523';

// The same scene graph, materials and camera on either thread. Nothing
// below reads layout or changes DOM state while submitting WebGL work.
export function createStage(canvas,{mobile,low,landmarks},wake,deckReady){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  // Three reads three driver logs synchronously on the first draw of each
  // program, even after compileAsync. Avoid those stalls on phones.
  renderer.debug.checkShaderErrors=!mobile;
  renderer.setClearColor(0,0);
  renderer.autoClear=false;
  const context=renderer.getContext();
  const discard=[context.DEPTH];
  const camera=new T.PerspectiveCamera(42,1,.012,5600);
  const slots=landmarks.map(id=>({id,scene:new T.Scene(),eye:camera.clone()}));
  const field=slots.find(slot=>slot.id==='field');
  const density=resolution(mobile);
  let disposed=false;
  const preload=preloader(renderer,camera,mobile?wake:null);
  warmMaps(map=>{
    const hidden=map.name==='duels'?()=>journey.passages[1].t===0 :
      ['meadow-turf','flowers','undergrowth'].includes(map.name)?()=>!field.pose?.visible:null;
    preload.texture(map,hidden);
    if(map.name==='duels' && !map.flipY)deckReady?.(map.image);
  });
  const geometry=geometryWorker(low);
  const journey=makeJourney(low,preload,geometry);
  let mouseX=0,mouseY=0;
  const cancelled=()=>disposed;
  const portal=new T.Group();
  slots[0].scene.add(portal);
  slots[0].update=portalScene(portal,low);
  // Start compiling while the poster and the valley backdrop load. A
  // gesture or a slow driver can always bypass the short startup window.
  const cover=slots[0].scene;
  let coverReady=!mobile;
  const coverStart=performance.now();
  if(mobile)preload.warm(cover,cover,()=>slots[0].pose.intro<1,()=>{coverReady=true});
  async function build(slot){
    slot.loading=true;
    const tower=slot.id==='languages';
    const job=tower?'tower':mobile && slot===field?'yard':null;
    const [models,packet]=await Promise.all([
      import('./chapters.js?v=43bec8fba257'),job?geometry.request(job):null
    ]);
    if(disposed)return;
    const root=new T.Group();
    slot.scene.add(root);
    const steps=tower ? models.buildTower(root,low,packet) :
      slot===field ? models.buildField(root,packet) : models.buildNetwork(root);
    const update=mobile || tower ? await prepare(steps,cancelled,preload.budget,preload.schedule) : complete(steps);
    if(disposed)return;
    slot.update=update;
    wake();
    if(slot.pose.visible)return;
    const pending=()=>!slot.pose.visible;
    if(tower){
      for(const child of root.children)if(child.geometry || child.children.length)preload.warm(child,slot.scene,pending);
    }else preload.warm(slot.scene,slot.scene,pending);
  }
  function draw({state,dt,ts,width,screenHeight,dpr,scenery,poses,stops}){
    if(mobile && state.scrolling)preload.swipe();
    preload.advance(ts);
    journey.sync(stops);
    for(let i=0;i<slots.length;i++){
      const slot=slots[i],pose=poses[i];
      slot.pose=pose;
      if(pose.load && !slot.loading)build(slot).catch(error=>{
        // Worker canvas support can be partial, for example lacking 2D
        // text metrics. Restart these scenes on the page rather than
        // leaving an empty landmark for the rest of the visit.
        if(typeof document==='undefined')throw error;
        console.warn(error);
      });
    }
    const moving=journey.active()||state.depart<1||slots.some(s=>s.pose.visible&&s.update);
    const pending=preload.pump(ts);
    if(!moving)return {moving:false,again:pending};
    let readyMask=0;
    if(!coverReady)coverReady=state.reveal>0 || state.scrolling || performance.now()-coverStart>250;
    const ratio=density(width,screenHeight,dpr,dt);
    const w=Math.round(width*ratio),h=Math.round(screenHeight*ratio);
    if(canvas.width!==w || canvas.height!==h)renderer.setSize(w,h,false);
    mouseX+=(state.px-mouseX)*(1-Math.exp(-dt*5));
    mouseY+=(state.py-mouseY)*(1-Math.exp(-dt*5));
    const args={...state,px:mouseX,py:mouseY,camera,dt};
    // Prepare the cameras and upload changing textures before clearing
    // the MSAA surface. A texture upload between the sky and the facade
    // can otherwise split the render pass on a tile-based GPU.
    for(let i=slots.length-1;i>=0;i--){
      const {id,update,pose,eye}=slots[i];
      slots[i].draw=false;
      const b=pose;
      const isPortal=id==='portal';
      const ready=!!update && (!isPortal || coverReady && scenery);
      if(ready)readyMask|=1<<i;
      if(!ready || b.width<=0 || b.height<=0 || (isPortal?state.depart>=.94:!pose.visible))continue;
      if(id==='network' && pose.exit>=.385)continue;
      if(isPortal && state.depart>=.85 && state.reveal>=.999)continue;
      slots[i].draw=true;
      eye.rotation.set(0,0,0);
      eye.aspect=b.width/b.height;
      update({...args,camera:eye,w:b.width,h:b.height,...pose});
      if(!isPortal){
        const {x,y,exit,scale}=pose;
        // Match the HTML figure, then change to a full-frame wide lens.
        const m=eye.projectionMatrix.elements;
        m[5]=mix(m[5]*b.height/screenHeight*scale,1.52,smooth(.13,.41,exit));
        m[0]=m[5]*screenHeight/width;
        frame(eye,x,y,width,screenHeight);
        update.cull?.(eye,exit,renderer);
      }
    }
    renderer.setViewport(0,0,w,h);
    renderer.clear();
    let depthUsed=journey.active() && journey.draw(renderer,args,ratio,width/screenHeight);
    // Farthest set first. The neighbouring world is visible directly
    // through the opening, including when stopped midway or rewinding.
    for(let i=slots.length-1;i>=0;i--){
      const {draw,id,pose,scene,eye}=slots[i];
      if(!draw)continue;
      if(id==='portal'){
        // Align the water and steps with the 100svh poster on a taller surface.
        const openingHeight=Math.round(pose.height*ratio);
        renderer.setViewport(0,h-openingHeight,w,openingHeight);
      }else if(depthUsed)renderer.clearDepth();
      depthUsed=true;
      renderer.render(scene,eye);
    }
    // The compositor only needs colour. The next frame clears depth
    // before its first draw, so mobile tiles need not store it.
    if(mobile)context.invalidateFramebuffer(context.FRAMEBUFFER,discard);
    return {moving:true,again:true,readyMask};
  }
  function dispose(){
    disposed=true;
    preload.dispose();
    geometry.dispose();
    journey.dispose();
    for(const slot of slots)slot.scene.traverse(item=>{
      item.geometry?.dispose();
      if(item.isInstancedMesh)item.dispose();
      const materials=Array.isArray(item.material)?item.material:[item.material];
      for(const m of materials){m?.map?.dispose();m?.alphaMap?.dispose();m?.dispose()}
    });
    disposeMaps();
    renderer.dispose();
  }
  return {draw,dispose};
}
