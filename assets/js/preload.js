import {Group,PerspectiveCamera,Vector4} from '../vendor/three/three.module.min.js';

// compileAsync links the program but doesn't visit the vertex buffers or
// vertex array objects. Exercise the real draw path on the same framebuffer
// (same colour space, lights and MSAA) just before the visible frame clears it.
function rehearsal(renderer){
  const eye=new PerspectiveCamera(55,1,.01,5600);
  const viewport=new Vector4(),scissor=new Vector4();
  eye.position.z=20;
  eye.layers.set(31);
  const skipAnimation=()=>{};
  return (scene,nodes,lights)=>{
    const clipped=renderer.getScissorTest();
    renderer.getViewport(viewport);
    renderer.getScissor(scissor);
    const hidden=[],selected=[],ranges=[];
    try{
      // Keep objects in their original hierarchy. A private camera layer
      // selects just this batch, including meshes hidden until a later cue.
      for(const node of [...lights,...nodes]){
        for(let parent=node;parent;parent=parent.parent){
          if(!parent.visible){hidden.push(parent);parent.visible=true}
        }
        selected.push([node,node.layers.mask,node.frustumCulled,node.onBeforeRender]);
        node.onBeforeRender=skipAnimation;
        node.layers.enable(31);
        node.frustumCulled=false;
      }
      // A one-pixel viewport still runs the vertex shader for every
      // instance. Bind the real buffers but submit one primitive per draw.
      for(const node of nodes){
        const g=node.geometry;
        if(node.isInstancedMesh){
          // Three caches a sphere even for sorting a non-culled mesh.
          // Compute it for the full set before limiting the warm draw.
          if(!node.boundingSphere)node.computeBoundingSphere();
          ranges.push([node,node.count]);
          node.count=Math.min(node.count,1);
        }
        if(Array.isArray(node.material)){
          for(const group of g.groups){
            ranges.push([group,group.count]);
            group.count=Math.min(group.count,3);
          }
        }else{
          ranges.push([g.drawRange,g.drawRange.count]);
          g.drawRange.count=Math.min(g.drawRange.count,node.isPoints?1:node.isLine?2:3);
        }
      }
      renderer.setViewport(0,0,1,1);
      renderer.setScissor(0,0,1,1);
      renderer.setScissorTest(true);
      renderer.render(scene,eye);
    }finally{
      for(let i=ranges.length-1;i>=0;i--){
        const [range,count]=ranges[i];
        range.count=count;
      }
      for(const [node,mask,cull,animate] of selected){
        node.onBeforeRender=animate;
        node.layers.mask=mask;
        node.frustumCulled=cull;
      }
      for(const node of hidden)node.visible=false;
      renderer.setScissorTest(clipped);
      renderer.setScissor(scissor);
      renderer.setViewport(viewport);
    }
  };
}

// Compile against the lights of the actual scene. Upload decoded maps in
// separate frames, including maps only referenced by a custom uniform.
export function preloader(renderer,camera,wake){
  const submit=wake && rehearsal(renderer);
  const serial=submit && renderer.extensions?.has('KHR_parallel_shader_compile')===false;
  const seen=new WeakSet(),queue=[];
  // Use the display timestamp even in workers without a separate animation
  // clock. Generators resume after the visible draw with its remaining budget.
  const builders=[];
  const schedule=wake?resolve=>{
    if(stopped){resolve();return}
    builders.push(resolve);
    wake();
  }:undefined;
  function advance(ts){
    if(builders.length)for(const resume of builders.splice(0))resume(ts);
  }
  let frame=0,stopped=false,scrollUntil=0;
  function swipe(){scrollUntil=performance.now()+85}
  // Geometry generators and uploads can be independent rAF callbacks.
  // They share a timestamp and must not each spend a full frame budget.
  let stamp,spent=0;
  function budget(ts,cost=0){
    const limit=performance.now()<scrollUntil?1.5:4;
    if(ts===undefined)return limit;
    if(ts!==stamp){stamp=ts;spent=0}
    spent+=cost;
    return limit-spent;
  }
  function enqueue(task,first=false){
    if(stopped)return;
    if(first)queue.unshift(task);
    else queue.push(task);
    if(wake)wake();
    else if(!frame)frame=requestAnimationFrame(run);
  }
  function run(){
    frame=0;
    const task=queue.shift();
    try{task()}catch(error){console.warn('WebGL preloading skipped',error)}
    if(queue.length && !wake && !frame)frame=requestAnimationFrame(run);
  }
  // Large bitmaps are already decoded in WebGL row order. Write strips
  // only while the scene is hidden, finishing early on an anchor jump.
  let upload;
  function texture(map,hidden){
    if(stopped || !map?.isTexture || map.isRenderTargetTexture || seen.has(map))return;
    if(!map.image)return; // loadMap calls texture() again after decoding.
    seen.add(map);
    const {width,height}=map.image;
    if(!submit || !hidden || width*height<1000000 || map.flipY || !map.generateMipmaps){
      enqueue(()=>renderer.initTexture(map));
      return;
    }
    // Run before any queued warm draw that would otherwise upload the
    // entire bitmap implicitly. A direct jump may have already drawn it.
    enqueue(()=>{
      const properties=renderer.properties?.get(map);
      if(!properties || !hidden())return renderer.initTexture(map);
      if(properties.__version===map.version)return;
      // Three allocates storage with the original colour space and sampler.
      // If the renderer doesn't expose its handle, use its normal upload.
      map.source.dataReady=false;
      try{renderer.initTexture(map)}
      finally{map.source.dataReady=true}
      const handle=properties.__webglTexture;
      if(!handle){
        map.needsUpdate=true;
        renderer.initTexture(map);
        return;
      }
      const rows=Math.ceil(height/Math.ceil(width*height/320000));
      upload={map,hidden,handle,y:0,rows};
    },true);
  }
  function strip(offscreen){
    const {map,handle,y,rows}=upload;
    const {width,height}=map.image;
    const end=offscreen?Math.min(height,y+rows):height;
    // The renderer owns this context. Restoring the default unpack offset
    // avoids a synchronous getParameter round trip for every strip.
    const gl=renderer.getContext();
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(gl.TEXTURE_2D,handle,gl.TEXTURE0);
    try{
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS,y);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,y,width,end-y,gl.RGBA,gl.UNSIGNED_BYTE,map.image);
      upload.y=end;
      if(end===height){
        gl.generateMipmap(gl.TEXTURE_2D);
        upload=null;
      }
    }catch(error){
      upload=null;
      map.needsUpdate=true;
      console.warn('Using full texture upload',error);
    }finally{
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS,0);
      renderer.state.unbindTexture();
    }
  }
  function stage(object,scene,needed,onReady){
    if(stopped || !submit || !needed?.())return;
    const lights=[],meshes=[];
    scene.traverseVisible(node=>{if(node.isLight)lights.push(node)});
    object.traverse(node=>{if(node.geometry && node.material)meshes.push(node)});
    // Schedule one small batch at a time so decoded textures and other
    // pending programs can run between batches, even during a fast swipe.
    // The meadow has a different program for almost every mesh. Give
    // small sets a narrower batch than the repeated arches and orbits.
    const size=serial?1:object===scene && meshes.length<=18?2:6;
    let first=0,remaining=meshes.length;
    function next(){
      if(!needed())return;
      const swiping=performance.now()<scrollUntil;
      const end=first+(swiping?Math.ceil(size/2):size);
      const batch=meshes.slice(first,end);
      first=end;
      const draw=()=>{
        if(!needed())return;
        submit(scene,batch,lights);
        // Asynchronous batches can finish out of order. Keep the poster
        // until every batch in the opening scene has completed its draw.
        if(onReady){
          remaining-=batch.length;
          if(!remaining)onReady();
        }
      };
      // Without KHR_parallel_shader_compile, binding a just-linked program
      // can stall a swipe. Let the driver start linking in an earlier tick.
      // The cover can keep using the direct path while the poster is up.
      if(serial && !swiping)draw();
      else{
        // compileAsync still generates shader sources on the calling thread.
        // Traverse a bounded subset against the real lights. Leave the
        // parent links intact for culling, sorting and the following draw.
        const subset=new Group();
        subset.children=batch;
        renderer.compileAsync(subset,camera,scene)
          .then(()=>{if(needed())enqueue(draw)})
          .catch(error=>console.warn('Shader preloading skipped',error));
      }
      if(first<meshes.length)enqueue(next);
    }
    if(meshes.length)next();
    else onReady?.();
  }
  function warm(object,scene=object,needed,onReady){
    if(stopped || seen.has(object))return;
    seen.add(object);
    enqueue(()=>{
      if(needed && !needed())return;
      if(submit && needed){stage(object,scene,needed,onReady);return}
      renderer.compileAsync(object,camera,scene)
        .catch(error=>console.warn('Shader preloading skipped',error));
    });
    object.traverse(node=>{
      if(!node.material)return;
      for(const m of Array.isArray(node.material)?node.material:[node.material]){
        if(seen.has(m))continue;
        seen.add(m);
        texture(m.map);texture(m.alphaMap);texture(m.bumpMap);texture(m.emissiveMap);
        if(m.uniforms)for(const u of Object.values(m.uniforms))texture(u.value);
      }
    });
  }
  function pump(ts){
    if(!wake || (!upload && !queue.length))return false;
    const wait=!upload || upload.hidden();
    if(wait && budget(ts)<=0)return true;
    const start=performance.now();
    if(upload)strip(wait);
    else run();
    budget(ts,performance.now()-start);
    return !!upload || queue.length>0;
  }
  return {warm,texture,swipe,budget,pump,schedule,advance,dispose(){
    stopped=true;
    advance();
    if(frame)cancelAnimationFrame(frame);
    upload=null;
    queue.length=0;
  }};
}
