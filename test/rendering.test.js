import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import { createCanvas } from '@napi-rs/canvas';
import * as T from '../assets/vendor/three/three.module.min.js';
import { buildTower,masonry } from '../assets/js/babel.js';
import { noiseLattice } from '../assets/js/sky.js';
import { yardGeometry } from '../assets/js/plants.js';
import { geometryWorker } from '../assets/js/geometry.js';
import { frame,mix } from '../assets/js/flight.js';
import { landscape,smooth } from '../assets/js/landscape.js';
import { bake } from '../assets/js/collapse.js';
import { portalScene } from '../assets/js/portal.js';
import { buildField } from '../assets/js/chapters.js';
import { makeJourney,makeRoute } from '../assets/js/journey.js';
import { fragments } from '../assets/js/fragments.js';
import { spiral,buildSpiral } from '../assets/js/spiral.js';
import { complete } from '../assets/js/rendering.js';
import { unpack } from '../assets/js/buffers.js';
import { preloader } from '../assets/js/preload.js';
import { loadMap,lighting,surface } from '../assets/js/surfaces.js';
import { frameQueue,threadedStage } from '../assets/js/dispatch.js';

test('slow renders coalesce to the latest pose without losing elapsed time or the last reversal',()=>{
  const sent=[],shown=[];
  const queue=frameQueue(packet=>sent.push(packet.ts),result=>shown.push(result));
  for(const ts of [0,16,33,50])queue.submit({ts});
  assert.deepEqual(sent,[0]);
  queue.finish('up');
  assert.deepEqual(sent,[0,50]);
  queue.submit({ts:67});
  queue.finish('down');
  queue.finish('stop');
  assert.deepEqual(sent,[0,50,67]);
  assert.deepEqual(shown,['up','down','stop']);
});

test('worker ownership, atlas cleanup and fallback are each handled exactly once',t=>{
  let worker,awake=0,stopped=0,closed=0,recovered=0,deck;
  const posted=[],shown=[],surface={};
  globalThis.Worker=class {
    constructor(){worker=this}
    postMessage(...args){posted.push(args)}
    terminate(){stopped++}
  };
  t.after(()=>delete globalThis.Worker);
  const stage=threadedStage({transferControlToOffscreen:()=>surface},{mobile:true},{
    wake:()=>awake++,display:result=>shown.push(result),
    recover:()=>recovered++,deckReady:image=>deck=image
  });
  stage.draw({ts:0});
  assert.deepEqual(posted,[[{canvas:surface,options:{mobile:true}},[surface]]]);
  worker.onmessage({data:{type:'ready'}});
  assert.equal(awake,1);
  stage.draw({ts:16});
  assert.deepEqual(posted[1],[{ts:16}]);
  worker.onmessage({data:{type:'frame',result:{moving:true}}});
  const image={close:()=>closed++};
  worker.onmessage({data:{type:'atlas',image}});
  assert.equal(deck,image);
  worker.onmessage({data:{type:'failed',message:'context lost'}});
  worker.onerror({message:'later error'});
  worker.onmessage({data:{type:'frame',result:{}}});
  assert.deepEqual(shown,[{moving:true}]);
  assert.deepEqual([stopped,closed,recovered],[1,1,1]);
});

test('a render tick wakes queued builders once and releases them on disposal',()=>{
  let wakes=0;
  const loader=preloader({},null,()=>wakes++);
  const times=[];
  loader.schedule(ts=>times.push(ts));
  assert.equal(wakes,1);
  assert.deepEqual(times,[]);
  loader.advance(98);
  loader.advance(115);
  loader.schedule(ts=>times.push(ts));
  loader.dispose();
  assert.deepEqual(times,[98,undefined]);
});

test('shared relief uses the exact colour texel and both forward neighbours only on matching maps',()=>{
  const material=surface('basalt');
  const other=surface('basalt',0xffffff,.01,{map:new T.Texture()});
  const compile=m=>{
    const shader={fragmentShader:T.ShaderLib.standard.fragmentShader};
    m.onBeforeCompile(shader);
    return shader.fragmentShader;
  };
  const edit=shader=>{shader.fragmentShader+='\n// custom lighting'};
  const base=compile(material);
  lighting(material,edit);
  lighting(other,edit);
  assert.equal(compile(material),base+'\n// custom lighting');
  assert.match(base,/dHdxy_fwd\(sampledDiffuseColor\.x\)/);
  assert.equal(base.match(/texture2D\( bumpMap,/g).length,2);
  assert.match(compile(other),/#include <bumpmap_pars_fragment>/);
  assert.notEqual(material.customProgramCacheKey(),other.customProgramCacheKey());
});

test('worker and incremental builders produce identical geometry and animation data',async t=>{
  // Exercise an actual cross-thread transfer with the browser worker entry.
  const source=new URL('../assets/js/geometry-worker.js',import.meta.url);
  const shim=`
    import { parentPort } from 'node:worker_threads';
    globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage(data,transfer)};
    await import('${source.href}');
    parentPort.on('message', data=>self.onmessage({data}));
  `;
  const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(shim)));
  t.after(()=>worker.terminate());
  for(const name of ['lattice','tower','spiral','yard']){
    worker.postMessage({name,low:true});
    const [{data,error}]=await once(worker,'message');
    assert.equal(error,undefined);
    if(name==='lattice')assert.deepEqual(data,noiseLattice());
    else if(name==='tower')assert.deepEqual(data,complete(masonry(true)));
    else if(name==='yard')assert.deepEqual(data,complete(yardGeometry()));
    else{
      const geo=unpack(data),reference=complete(buildSpiral(true));
      for(const [key,a] of Object.entries(geo.attributes)){
        assert.deepEqual(a.array,reference.attributes[key].array);
      }
      assert.deepEqual(geo.index.array,reference.index.array);
      assert.deepEqual(geo.userData,reference.userData);
    }
  }
});

test('blocked workers, errors and disposal unblock all builders',async t=>{
  t.after(()=>delete globalThis.Worker);
  globalThis.Worker=class {constructor(){throw Error('disabled')}};
  assert.equal(await geometryWorker(true).request('spiral'),null);
  let live;
  globalThis.Worker=class {
    constructor(){live=this}
    postMessage(){}
    terminate(){this.terminated=true}
  };
  for(const fail of [true,false]){
    const worker=geometryWorker(true);
    const first=worker.request('tower'),second=worker.request('spiral');
    assert.equal(worker.request('tower'),first);
    if(fail)live.onerror();else worker.dispose();
    assert.deepEqual(await Promise.all([first,second]),[null,null]);
    assert.ok(live.terminated);
  }
});

test('the meadow can start a fresh worker after earlier models release their heap',async t=>{
  t.after(()=>delete globalThis.Worker);
  const runs=[];
  globalThis.Worker=class {
    constructor(){runs.push(this)}
    postMessage({name}){queueMicrotask(()=>this.onmessage({data:{name,data:name}}))}
    terminate(){this.terminated=true}
  };
  const loader=geometryWorker(true);
  for(const name of ['lattice','spiral','tower'])assert.equal(await loader.request(name),name);
  assert.equal(runs.length,1);
  assert.ok(runs[0].terminated);
  assert.equal(await loader.request('yard'),'yard');
  assert.equal(runs.length,2);
  assert.ok(runs[1].terminated);
  loader.dispose();
});

test('merged courses retain every triangle and restore every instance on reverse scroll',t=>{
  globalThis.document={createElement:()=>createCanvas(1,1)};
  t.after(()=>delete globalThis.document);
  const root=new T.Group();
  const camera=new T.PerspectiveCamera(42,350/380,.012,5600);
  const packet=complete(masonry(true));
  const paint=complete(buildTower(root,true,packet));
  const shader={uniforms:{},vertexShader:'',fragmentShader:''};
  root.getObjectByName('sandstone').material[0].onBeforeCompile(shader);
  const poses=shader.uniforms.poses.value.image.data;
  const uploads=[];
  const renderer={initTexture(map){uploads.push(map.image.data.slice())}};
  for(const {key,corners} of packet.batches.output){
    if(!corners)continue;
    const g=root.getObjectByName(key).geometry;
    const {corner,joint}=g.attributes;
    assert.equal(joint.count,corner.count);
    for(let i=0;i<corner.count;i++){
      assert.equal(joint.getX(i),packet.batches.placement[corner.getY(i)*8+2]);
    }
  }
  const decks=root.children.filter(node=>node.isGroup);
  const view=new T.Matrix4(),frustum=new T.Frustum(),m=new T.Matrix4(),box=new T.Box3();
  function sample(exit){
    paint({camera,alignment:1,stack:true,px:0,py:0,now:1,dt:.016,w:350,exit});
    const p=camera.projectionMatrix.elements;
    p[5]=mix(p[5]*380/874,1.52,smooth(.13,.41,exit));
    p[0]=p[5]*874/402;
    frame(camera,201,402,402,874);
    paint.cull(camera,exit,renderer);
    assert.deepEqual(uploads.at(-1),poses);
    root.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    let tris=0,calls=0;
    root.traverseVisible(o=>{
      if(!o.isMesh)return;
      const g=o.geometry;
      const count=Array.isArray(o.material)?g.groups.reduce((n,part)=>n+part.count,0):(g.index??g.attributes.position).count;
      tris+=count/3*(o.isInstancedMesh?o.count:1);
      calls+=Array.isArray(o.material)?o.geometry.groups.length:1;
    });
    const roof=root.getObjectByName('Cross vaults');
    if(exit>.55)assert.ok(roof.count<roof.instanceMatrix.count);
    for(const row of roof.parent.children){
      if(!row.isInstancedMesh || row.count===row.instanceMatrix.count)continue;
      frustum.setFromProjectionMatrix(m.multiplyMatrices(view,row.matrixWorld));
      for(let i=row.count;i<row.instanceMatrix.count;i++){
        row.getMatrixAt(i,m);
        assert.equal(frustum.intersectsBox(box.copy(row.geometry.boundingBox).applyMatrix4(m)),false);
      }
    }
    // Every rejected block must lie entirely outside a clipping plane.
    const corners=Array.from({length:8},()=>new T.Vector3());
    for(const [i,{chunks,offset}] of packet.floors.entries()){
      if(!decks[i].visible)continue;
      frustum.setFromProjectionMatrix(m.multiplyMatrices(view,root.matrixWorld));
      chunks.forEach(({bounds},j)=>{
        m.fromArray(poses,16*(offset+j));
        if(m.elements[15])return;
        m.elements[15]=1;
        box.min.fromArray(bounds);
        box.max.fromArray(bounds,3);
        corners.forEach((v,k)=>v.set((k&1?box.min:box.max).x,(k&2?box.min:box.max).y,
          (k&4?box.min:box.max).z).applyMatrix4(m));
        assert.ok(frustum.planes.some(p=>corners.every(v=>p.distanceToPoint(v)<0)),'visible masonry was culled');
      });
    }
    for(const {key,ranges} of packet.batches.output){
      const mesh=root.getObjectByName(key),g=mesh.geometry;
      if(mesh.isInstancedMesh)assert.equal(mesh.instanceMatrix.version,0);
      else assert.equal(g.index.version,0);
      for(let j=0;j<ranges.length;j+=2){
        if(!poses[ranges[j]*16+15])continue;
        assert.ok(mesh.visible);
        const start=ranges[j+1];
        const end=ranges[j+3]??(mesh.isInstancedMesh?mesh.instanceMatrix.count:g.index.count);
        if(mesh.isInstancedMesh)assert.ok(end<=mesh.count);
        else assert.ok(g.groups.some(r=>r.start<=start && r.start+r.count>=end));
      }
    }
    return {tris,calls};
  }
  // Check culling while the decks are still aligning. Then let alignment
  // finish so both passes through .275 use the exact same camera and pose.
  sample(.275);
  paint({camera,alignment:1,stack:true,px:0,py:0,now:1,dt:2,w:350,exit:0});
  const matrices=()=>{
    const result=[poses.slice()];
    root.traverse(o=>{if(o.isInstancedMesh)result.push(o.instanceMatrix.array.slice())});
    return result;
  };
  const rest=sample(0),start=matrices();
  assert.equal(rest.tris,241986);
  assert.ok(rest.calls<=28);
  const enter=sample(.275),airborne=matrices();
  assert.ok(enter.tris<200000 && enter.calls<70);
  assert.ok(sample(.33).tris<170000);
  for(const exit of [.32,.39,.45,.51,.63,.69,.34])sample(exit);
  sample(.55);
  const visits=uploads.length;
  sample(.55);sample(.55001);
  assert.equal(uploads.length,visits);
  assert.deepEqual(sample(.275),enter);
  assert.deepEqual(matrices(),airborne);
  assert.deepEqual(sample(0),rest);
  assert.deepEqual(matrices(),start);
});

test('helix clips complete strips and restores the original draw range',()=>{
  const geometry=complete(buildSpiral(true));
  const group=new T.Group(),move=spiral(group,geometry),mesh=group.children[0];
  const camera=new T.PerspectiveCamera(76,.46,.012,5600);
  const sample=(z,t)=>{
    camera.position.z=z;
    camera.updateMatrixWorld();
    move(1,t);
    group.updateMatrixWorld(true);
    mesh.onBeforeRender(null,null,camera);
    const {start,count}=geometry.drawRange;
    const project=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    const p=new T.Vector3();
    for(let i=0;i<geometry.index.count;i++){
      if(i>=start && i<start+count)continue;
      p.fromBufferAttribute(geometry.attributes.position,geometry.index.getX(i)).applyMatrix4(project);
      assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>=1);
    }
    return {start,count};
  };
  const initial=sample(14,.25);
  assert.ok(sample(-17,.6).start>initial.start);
  assert.deepEqual(sample(14,.25),initial);
});

test('flight animations update uniforms with immutable instance buffers',()=>{
  const world=fragments(false),eye=new T.PerspectiveCamera();
  const observed=new Set();
  for(let i=0;i<4;i++){
    const renderer={render(scene){
      scene.traverseVisible(o=>{
        if(!o.geometry?.attributes.seed)return;
        observed.add(o);
        assert.equal(o.instanceMatrix.version,0);
        assert.equal(o.geometry.attributes.seed.count,o.count);
        const shader={uniforms:{},vertexShader:o.material.vertexShader||T.ShaderLib.standard.vertexShader};
        o.material.onBeforeCompile(shader);
        assert.match(shader.vertexShader,/mat4 animatedPose=flightPose/);
        assert.equal(shader.uniforms.motionTime.value,time);
      });
    }};
    let time;
    for(time of [1,2,1])world.draw(renderer,eye,i,.55,time);
  }
  assert.equal(observed.size,6);
  world.dispose();
});

test('texture preparation flips once, falls back on decode errors and closes late bitmaps',t=>{
  globalThis.Image=class {};
  globalThis.createImageBitmap=()=>{};
  t.after(()=>{delete globalThis.Image;delete globalThis.createImageBitmap});
  let finish,reject,closed=0;
  const uploads=[];
  const image={src:'map.webp'};
  t.mock.method(T.ImageBitmapLoader.prototype,'load',function(url,done,progress,fail){
    assert.equal(this.options.imageOrientation,'flipY');
    assert.equal(this.options.premultiplyAlpha,'none');
    finish=done;
    reject=fail;
  });
  t.mock.method(T.ImageLoader.prototype,'load',(url,done)=>done(image));
  const open=()=>loadMap(image.src,map=>uploads.push(map.image));
  const bitmap={close(){closed++}};
  const first=open();
  assert.equal(first.image,null);
  finish(bitmap);
  assert.equal(first.flipY,false);
  assert.equal(first.version,1);
  first.dispose();
  first.dispose();
  assert.equal(closed,1);
  const fallback=open();
  reject();
  assert.equal(fallback.flipY,true);
  assert.equal(fallback.image,image);
  const late=open();
  late.dispose();
  finish(bitmap);
  assert.equal(closed,2);
  assert.deepEqual(uploads,[bitmap,image]);
});

test('preloading deduplicates textures and discards queued work on disposal',t=>{
  const frames=new Map();
  let id=0;
  globalThis.requestAnimationFrame=cb=>{frames.set(++id,cb);return id};
  globalThis.cancelAnimationFrame=key=>frames.delete(key);
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame});
  const tasks=[],map=new T.Texture({width:1,height:1});
  const loader=preloader({async compileAsync(){tasks.push('compile')},initTexture(){tasks.push('upload')}},{});
  const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({map,bumpMap:map}));
  loader.warm(mesh);loader.warm(mesh);loader.texture(map);
  for(const [index,cb] of frames){frames.delete(index);cb()}
  assert.deepEqual(tasks,['compile','upload']);
  loader.texture(new T.Texture({width:1,height:1}));
  loader.dispose();
  assert.equal(frames.size,0);
});

function mobileStage(serial=false){
  const viewport=new T.Vector4(0,0,905,1967),scissor=new T.Vector4(1,2,3,4);
  const scene=new T.Scene(),group=new T.Group(),light=new T.DirectionalLight();
  scene.add(group,light,new T.Mesh());
  group.visible=false;
  for(let i=0;i<8;i++)group.add(new T.Mesh());
  group.children[1].visible=false;
  group.children[2].layers.set(4);
  const draws=[];
  let clipped=false,wakes=0;
  const renderer={
    async compileAsync(){},
    getScissorTest:()=>clipped,setScissorTest(value){clipped=value},
    getViewport:v=>v.copy(viewport),setViewport:(...v)=>v[0].isVector4?viewport.copy(v[0]):viewport.set(...v),
    getScissor:v=>v.copy(scissor),setScissor:(...v)=>v[0].isVector4?scissor.copy(v[0]):scissor.set(...v),
    render(world,eye){
      const objects=[];
      world.traverseVisible(node=>{
        if(node.layers.test(eye.layers) && node.isMesh && !node.frustumCulled)objects.push(node.id);
      });
      draws.push({objects,lit:light.layers.test(eye.layers),clipped,viewport:viewport.toArray(),scissor:scissor.toArray()});
    }
  };
  if(serial)renderer.extensions={has:()=>false};
  const loader=preloader(renderer,new T.PerspectiveCamera(),()=>wakes++);
  const snapshot=()=>{
    const nodes=[];
    scene.traverse(node=>nodes.push([node.id,node.layers.mask,node.visible,node.frustumCulled]));
    return {nodes,clipped,viewport:viewport.toArray(),scissor:scissor.toArray()};
  };
  return {scene,group,renderer,loader,draws,snapshot,wakes:()=>wakes};
}

test('mobile staging warms original geometry a few draws per frame and leaves the visible scene intact',async t=>{
  const {scene,group,loader,draws,snapshot,wakes}=mobileStage();
  t.mock.method(performance,'now',()=>100);
  const initial=snapshot();
  loader.swipe();
  const ready=[];
  loader.warm(group,scene,()=>true,()=>ready.push(draws.length));
  loader.pump();
  assert.equal(draws.length,0);
  await Promise.resolve();
  for(let i=0;i<8;i++){
    loader.pump();
    await Promise.resolve();
    assert.deepEqual(snapshot(),initial);
  }
  assert.equal(wakes(),6);
  assert.deepEqual(draws.map(d=>d.objects.length),[3,3,2]);
  assert.deepEqual(draws.flatMap(d=>d.objects),group.children.map(n=>n.id));
  assert.deepEqual(ready,[3]);
  for(const draw of draws){
    assert.ok(draw.clipped && draw.lit);
    assert.deepEqual(draw.viewport,[0,0,1,1]);
    assert.deepEqual(draw.scissor,[0,0,1,1]);
  }
});

test('the opening waits for every warm draw even if the last batch compiles first',async ()=>{
  const {scene,group,renderer,loader,draws}=mobileStage();
  const pending=[],ready=[];
  renderer.compileAsync=()=>new Promise(resolve=>pending.push(resolve));
  loader.warm(group,scene,()=>true,()=>ready.push(draws.length));
  assert.equal(loader.pump(),true);
  assert.equal(loader.pump(),false);
  assert.equal(pending.length,2);
  for(const resolve of pending.reverse()){
    resolve();
    await Promise.resolve();
    loader.pump();
  }
  assert.deepEqual(draws.map(draw=>draw.objects.length),[2,6]);
  assert.deepEqual(ready,[2]);
  loader.dispose();
});

test('a swipe starts each serial shader before its first draw',async t=>{
  t.mock.method(performance,'now',()=>100);
  const {scene,group,renderer,loader,draws}=mobileStage(true);
  const pending=[];
  renderer.compileAsync=part=>new Promise(resolve=>{
    assert.equal(part.children.length,1);
    pending.push(resolve);
  });
  let hidden=true;
  loader.swipe();
  loader.warm(group,scene,()=>hidden);
  for(let i=0;i<group.children.length;i++)loader.pump(i);
  assert.equal(draws.length,0);
  assert.equal(pending.length,group.children.length);
  pending.shift()();
  await Promise.resolve();
  loader.pump(12);
  assert.equal(draws.length,1);
  hidden=false;
  pending.forEach(resolve=>resolve());
  await Promise.resolve();
  assert.equal(loader.pump(13),false);
  assert.equal(draws.length,1);
  loader.dispose();
});

test('preparation stops on arrival, on disposal and after an unsuccessful warm draw',async t=>{
  t.mock.method(console,'warn',()=>{});
  for(const event of ['arrival','dispose','error']){
    const {scene,group,renderer,loader,draws,snapshot}=mobileStage();
    let pending=true,ready=false;
    const initial=snapshot();
    loader.warm(group,scene,()=>pending,()=>{ready=true});
    loader.pump();
    if(event==='dispose')loader.dispose();
    await Promise.resolve();
    if(event==='arrival')pending=false;
    if(event==='error')renderer.render=()=>{throw Error('interrupted')};
    for(let i=0;i<8;i++){
      loader.pump();
      await Promise.resolve();
    }
    assert.equal(loader.pump(),false);
    assert.deepEqual(snapshot(),initial);
    assert.equal(ready,false);
    assert.equal(draws.length,0);
  }
});

test('a warm draw keeps full instance bounds and restores ranges and callbacks even on failure',t=>{
  t.mock.method(console,'warn',()=>{});
  for(const fail of [true,false]){
    const {scene,group,renderer,loader}=mobileStage(true);
    const geo=new T.BoxGeometry();
    const arches=new T.InstancedMesh(geo,geo.groups.map(()=>new T.MeshBasicMaterial()),10);
    for(let i=0;i<arches.count;i++)arches.setMatrixAt(i,new T.Matrix4().makeTranslation(0,0,-i*10));
    const coil=new T.Mesh(new T.PlaneGeometry(1,1,16,16));
    coil.geometry.setDrawRange(6,270);
    const move=coil.onBeforeRender=()=>coil.geometry.setDrawRange(0,0);
    group.clear().add(arches,coil);
    const before=geo.groups.map(g=>g.count),draws=[];
    renderer.render=()=>{
      if(arches.layers.isEnabled(31)){
        draws.push([arches.count,geo.groups.map(g=>g.count)]);
      }else{
        coil.onBeforeRender();
        draws.push([coil.geometry.drawRange.start,coil.geometry.drawRange.count]);
      }
      if(fail)throw Error('interrupted');
    };
    loader.warm(group,scene,()=>true);
    assert.equal(draws.length,0);
    loader.pump();
    assert.equal(draws.length,1);
    loader.pump();
    assert.deepEqual(draws,fail?[[1,before.map(()=>3)]]:[[1,before.map(()=>3)],[6,3]]);
    assert.equal(arches.count,10);
    assert.deepEqual(geo.groups.map(g=>g.count),before);
    assert.ok(arches.boundingSphere.containsPoint(new T.Vector3(0,0,-90)));
    assert.equal(coil.onBeforeRender,move);
    assert.deepEqual(coil.geometry.drawRange,{start:6,count:270});
  }
});

test('a swipe temporarily shortens the frame budget for building models',t=>{
  const clock=t.mock.method(performance,'now',()=>100);
  const loader=preloader({},{});
  assert.equal(loader.budget(),4);
  loader.swipe();
  assert.equal(loader.budget(),1.5);
  clock.mock.mockImplementation(()=>160);
  loader.swipe();
  clock.mock.mockImplementation(()=>190);
  assert.equal(loader.budget(),1.5);
  clock.mock.mockImplementation(()=>270);
  assert.equal(loader.budget(),4);
  loader.dispose();
});

test('model assembly and texture staging share one budget across callbacks in a swipe',t=>{
  let now=100;
  t.mock.method(performance,'now',()=>now);
  let uploaded=0;
  const loader=preloader({initTexture(){uploaded++}},null,()=>{});
  loader.swipe();
  loader.texture(new T.Texture({width:8,height:8}));
  assert.equal(loader.budget(97),1.5);
  now++;
  assert.equal(loader.budget(97,1),.5);
  now++;
  loader.budget(97,1);
  assert.equal(loader.pump(97),true);
  assert.equal(uploaded,0);
  assert.equal(loader.pump(114),false);
  assert.equal(uploaded,1);
  loader.dispose();
});

test('portal triangles and outlines reuse corners without changing the polygon order',()=>{
  const root=new T.Group();
  portalScene(root,true);
  const [fill,wire]=root.children.filter(o=>o.geometry?.attributes.part).map(o=>o.geometry);
  let tri=0,line=0,base=0,edge=0;
  for(const {group,points} of landscape()){
    const n=points.length;
    for(let i=2;i<n;i++){
      assert.deepEqual(Array.from(fill.index.array.subarray(tri,tri+3)),[base,base+i-1,base+i]);
      tri+=3;
    }
    base+=n;
    if(group.startsWith('chip') || group.startsWith('step') || Math.abs(points[1][0]-points[0][0])>12){
      for(let i=0;i<n;i++){
        assert.equal(wire.index.getX(line++),edge+i);
        assert.equal(wire.index.getX(line++),edge+(i+1)%n);
      }
      edge+=n;
    }
  }
  assert.equal(tri,fill.index.count);
  assert.equal(line,wire.index.count);
  assert.equal(base,fill.attributes.position.count);
  assert.equal(edge,wire.attributes.position.count);
});

test('the tower shares only identical corners, keeping separate normals, UVs and placements',()=>{
  const g=new T.PlaneGeometry().toNonIndexed();
  const mesh=new T.InstancedMesh(g,new T.MeshBasicMaterial(),2);
  const batches=[{batch:mesh,ids:[0,1],material:'stone'}];
  const build=()=>complete(bake([{chunks:[{angle:0},{angle:1}],batches}]));
  const shared=build().output[0];
  assert.equal(shared.corners.length/2,8);
  assert.deepEqual(Array.from(shared.index),[0,1,2,1,3,2,4,5,6,5,7,6]);
  g.attributes.normal.setZ(3,-1);
  assert.equal(build().output[0].corners.length/2,10);
  g.attributes.uv.setX(5,.25);
  assert.equal(build().output[0].corners.length/2,12);
});

test('mobile bitmap strips precede warm draws and finish on a jump even with no spare budget',()=>{
  for(const jump of [false,true]){
    const {renderer,loader,scene,group,draws}=mobileStage(true);
    const map=new T.Texture({width:1920,height:1344});
    map.flipY=false;
    map.needsUpdate=true;
    const offsets=[],copies=[],binding={},props={};
    let hidden=true,allocated=0,mips=0,bound=false;
    renderer.properties={get:()=>props};
    renderer.initTexture=texture=>{
      assert.equal(texture,map);
      assert.equal(texture.source.dataReady,false);
      props.__webglTexture=binding;
      allocated++;
    };
    renderer.state={activeTexture(){},bindTexture(target,handle){assert.equal(handle,binding);bound=true},
      unbindTexture(){bound=false}};
    renderer.getContext=()=>({
      pixelStorei(key,value){offsets.push(value)},
      texSubImage2D(target,level,x,y,width,height,format,type,image){
        assert.ok(bound);
        assert.equal(image,map.image);
        assert.equal(offsets.at(-1),y);
        assert.equal(width,image.width);
        assert.equal(y,copies.reduce((sum,h)=>sum+h,0));
        copies.push(height);
      },
      generateMipmap(){mips++}
    });
    loader.warm(group,scene,()=>true);
    loader.texture(map,()=>hidden);
    loader.texture(map);
    loader.pump(0);
    assert.ok(map.source.dataReady);
    loader.pump(1);
    loader.budget(2,20);
    hidden=!jump;
    loader.pump(2);
    assert.equal(copies.length,jump?2:1);
    assert.equal(mips,jump?1:0);
    for(let i=3;i<15 && !mips;i++)loader.pump(i);
    assert.equal(allocated,1);
    assert.equal(mips,1);
    assert.equal(draws.length,0);
    assert.equal(copies.reduce((sum,h)=>sum+h,0),map.image.height);
    if(!jump)assert.ok(copies.every(h=>h*map.image.width<=320000));
    assert.equal(offsets.at(-1),0);
    assert.equal(bound,false);
    loader.pump(20);
    assert.equal(draws.length,1);
    loader.dispose();
  }
});

test('textures needed immediately and HTML images keep the standard upload path',()=>{
  const {loader,renderer}=mobileStage(true);
  const props={},calls=[];
  renderer.properties={get:()=>props};
  renderer.initTexture=map=>calls.push(map.source.dataReady);
  const bitmap=new T.Texture({width:1920,height:1344});
  bitmap.flipY=false;
  bitmap.needsUpdate=true;
  const image=new T.Texture({width:1920,height:1344});
  image.needsUpdate=true;
  loader.texture(bitmap,()=>false);
  loader.texture(image,()=>true);
  loader.pump(1);loader.pump(2);
  assert.deepEqual(calls,[true,true]);
  const late=bitmap.clone();
  loader.texture(late,()=>true);
  props.__version=late.version;
  loader.pump(3);
  assert.equal(calls.length,2);
  loader.dispose();
});

test('the approach only skips pebbles entirely behind the opaque turf and keeps buffers static',()=>{
  const root=new T.Group(),update=complete(buildField(root)),camera=new T.PerspectiveCamera();
  let stones,ground;
  root.traverse(o=>{
    if(o.instanceMatrix?.count===164)stones=o;
    if(o.material?.map?.name==='meadow-turf')ground=o;
  });
  const matrix=new T.Matrix4(),v=new T.Vector3(),eye=new T.Vector3();
  const ray=new T.Raycaster(),p=stones.geometry.attributes.position;
  const versions=()=>[stones.instanceMatrix.version,stones.instanceColor.version];
  const initial=versions();
  function sample(offset,exit){
    update({camera,px:0,py:0,offset,exit,nails:0,now:1});
    update.cull(camera);
    root.updateMatrixWorld(true);
    eye.copy(camera.position);
    for(let i=stones.count;i<stones.instanceMatrix.count;i++){
      stones.getMatrixAt(i,matrix);
      matrix.premultiply(stones.matrixWorld);
      for(let j=0;j<p.count;j++){
        v.fromBufferAttribute(p,j).applyMatrix4(matrix).sub(eye);
        ray.far=v.length();
        ray.set(eye,v.normalize());
        assert.ok(ray.intersectObject(ground).length,'missing cover for pebble '+i);
      }
    }
    assert.deepEqual(versions(),initial);
    return stones.count;
  }
  const front=sample(0,0);
  assert.ok(front<stones.instanceMatrix.count*.8);
  assert.equal(sample(-.5,.05),front);
  assert.equal(sample(.5,.05),front);
  assert.equal(sample(0,.35),stones.instanceMatrix.count);
  assert.equal(sample(0,0),front);
});

test('depth rejects hidden sky only behind opaque props, including after rewind',()=>{
  const journey=makeJourney(false);
  const camera=new T.PerspectiveCamera();
  let draws=[];
  const renderer={render(scene){
    const obj=scene.children[0];
    if(obj.isPoints)draws.push('tracers');
    else if(obj.isMesh){
      assert.equal(obj.material.depthTest,true);
      assert.equal(obj.material.depthWrite,false);
      draws.push(obj.material.blending===T.NoBlending?'solid sky':'fading sky');
    }else{
      draws.push('props');
      scene.traverseVisible(node=>{
        for(const m of [node.material].flat())if(m?.map)m.map.image={width:1,height:1};
      });
    }
  }};
  function draw(index,t){
    draws=[];
    journey.sync([0,1,2,3].map(i=>({t:index===i?t:0,warmed:true})));
    journey.draw(renderer,{camera,now:1,px:0,py:0},2,402/874);
    return draws;
  }
  for(const i of [0,3]){
    assert.deepEqual(draw(i,.56),['solid sky','props','tracers']); // still loading textures
    assert.deepEqual(draw(i,.56),['props','solid sky','tracers']);
    assert.deepEqual(draw(i,.71),['props','fading sky','tracers']);
    assert.deepEqual(draw(i,.82),['fading sky','props','tracers']);
    assert.deepEqual(draw(i,.56),['props','solid sky','tracers']);
    assert.deepEqual(draw(i,.28),['fading sky','props','tracers']);
  }
  assert.deepEqual(draw(1,.52),['props','solid sky','tracers']);
  assert.deepEqual(draw(2,.52),['solid sky','props','tracers']);
  journey.dispose();
});

test('tracer slices retain every mote between the eye and the far fade on rewind',t=>{
  globalThis.document={querySelectorAll:()=>[{}]};
  t.after(()=>delete globalThis.document);
  const camera=new T.PerspectiveCamera(),point=new T.Vector3();
  for(const low of [true,false]){
    const journey=makeJourney(low),route=makeRoute();
    const total=low?3300:7850;
    let geo;
    const renderer={render(scene){
      if(scene.children[0].isPoints)geo=scene.children[0].geometry;
    }};
    function pose(t){
      route.measure(874,null,()=>({height:2000,top:874*.79-t*(2000+874*.55)}));
      route.seek();
      journey.sync(route.passages);
      journey.draw(renderer,{camera,now:4,px:.5,py:-.5},2.25,402/874);
      camera.updateMatrixWorld();
      const {start,count}=geo.drawRange;
      assert.ok(count>0 && count<total*.72);
      assert.equal(geo.index.count,total);
      // The depth is affine in X/Y. Check all four corners of the
      // maximum motion envelope, including the camera's pitch and yaw.
      for(let i=0;i<total;i++){
        if(i>=start && i<start+count)continue;
        const z=geo.attributes.grain.getX(geo.index.getX(i))*77-58;
        for(const x of [-13.3,13.3])for(const y of [-10,10]){
          const depth=-point.set(x,y,z).applyMatrix4(camera.matrixWorldInverse).z;
          assert.ok(depth<0 || depth>=49);
        }
      }
      return [start,count];
    }
    const stops=[.13,.37,.45,.57,.72,.92];
    const draws=stops.map(pose);
    assert.equal(new Set(geo.index.array).size,total);
    assert.deepEqual(stops.reverse().map(pose).reverse(),draws);
    journey.dispose();
  }
});
