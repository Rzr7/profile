import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { Group, PerspectiveCamera } from '../assets/vendor/three/three.module.min.js';
import { cameraScroll, resolution, prepare } from '../assets/js/rendering.js';
import { buildTower } from '../assets/js/babel.js';
import { fragments } from '../assets/js/fragments.js';
import { scrollLayout,setVar } from '../assets/js/scroll.js';

test('phone swipes reuse measured boxes until the page changes, including reverse and overscroll',()=>{
  const layout=scrollLayout();
  let y=0,shift=0,reads=0;
  const root={clientWidth:402},opening={clientHeight:774},home={offsetHeight:2694};
  const anchors=Array.from({length:20},(_,i)=>({
    getBoundingClientRect(){
      reads++;
      const top=117.5+i*629+shift-y;
      return {top,bottom:top+400,width:350,left:26,height:400};
    }
  }));
  function sample(scroll,dirty=false){
    y=scroll;
    layout.begin(y,dirty,root,opening,home);
    anchors.forEach((node,i)=>{
      const b=layout.rect(node);
      assert.equal(b.top,117.5+i*629+shift-scroll);
      assert.equal(b.bottom,b.top+400);
      assert.equal(layout.rect(node),b);
    });
  }
  sample(0,true);
  for(let i=0;i<120;i++)sample(i*73.25);
  for(let i=119;i>=0;i--)sample(i*73.25);
  sample(-32);
  assert.equal(reads,20);
  shift=240;
  sample(112.25,true);
  assert.equal(reads,40);
  root.clientWidth=874;
  opening.clientHeight=360;
  sample(380,true);
  assert.equal(layout.pin,2334);
  sample(480);
  assert.equal(reads,80);
});

test('camera CSS values are written only on change and restored after a reset',()=>{
  const writes=[];
  const el={style:{setProperty:(name,value)=>writes.push([name,value]),removeProperty:name=>writes.push([name])}};
  for(const value of [0,0,.5,1,1,null,null,1])setVar(el,'--voice',value);
  assert.deepEqual(writes.map(r=>r[1]),[0,.5,1,undefined,1]);
});

test('phone resolution withstands spikes and recovers after a sustained slowdown',()=>{
  const ratio=resolution(true);
  const sample=dt=>ratio(402,874,3,dt);
  assert.equal(sample(1/60),2.25);
  for(let i=0;i<8;i++)assert.equal(sample(.055),2.25);
  for(let i=0;i<150;i++)assert.ok(sample(.04)>=1.5);
  assert.equal(sample(.04),1.5);
  for(let i=0;i<660;i++)sample(1/60);
  assert.equal(sample(1/60),2.25);
  assert.equal(ratio(874,402,2,.016),2);
  assert.equal(ratio(402,874,1,.016),1);
  assert.ok(ratio(1024,1366,3,.016)**2*1024*1366<=2350001);
});

test('touch tracking stays on the page even when direction or frame time changes',()=>{
  let y=0;
  for(const next of [12,45.5,750,654,320,0]){
    for(const dt of [1/120,1/60,.045]){
      assert.equal(cameraScroll(y,next,dt,true),next);
    }
    y=next;
  }
  const wheel=cameraScroll(100,300,1/60,false);
  assert.ok(wheel>100 && wheel<300);
  assert.equal(cameraScroll(300.1,300,1/60,false),300);
});

test('mobile models build in stages and keep the full camera journey',t=>{
  globalThis.document={createElement:()=>createCanvas(1,1)};
  t.after(()=>delete globalThis.document);
  const run=steps=>{
    let result,count=0;
    do {result=steps.next();count++}while(!result.done);
    assert.ok(count>8);
    return result.value;
  };
  const root=new Group();
  const paint=run(buildTower(root,true));
  const camera=new PerspectiveCamera(42,.84,.012,5600);
  for(const exit of [0,.28,.54,.67,.28,0]){
    paint({camera,alignment:1,stack:true,px:0,py:0,now:1,dt:.016,w:350,exit});
    paint.cull(camera,exit);
    let triangles=0;
    root.traverseVisible(obj=>{
      if(!obj.isMesh)return;
      const g=obj.geometry;
      const count=Array.isArray(obj.material)?g.groups.reduce((n,p)=>n+p.count,0):(g.index??g.attributes.position).count;
      triangles+=count/3*(obj.isInstancedMesh?obj.count:1);
    });
    assert.ok(triangles>0 && triangles<300000);
    assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
  }
});

test('a disposed renderer cancels pending geometry work',async t=>{
  globalThis.requestAnimationFrame=cb=>queueMicrotask(cb);
  t.after(()=>delete globalThis.requestAnimationFrame);
  function* model(){yield;return 42}
  assert.equal(await prepare(model(),()=>false),42);
  assert.equal(await prepare(model(),()=>true),undefined);
});

test('mobile flight draws the spiral only once assembly finishes',async t=>{
  globalThis.requestAnimationFrame=cb=>queueMicrotask(cb);
  t.after(()=>delete globalThis.requestAnimationFrame);
  const debris=fragments(true);
  t.after(()=>debris.dispose());
  const camera=new PerspectiveCamera();
  let draws=0;
  const renderer={render:()=>draws++};
  debris.warm(0);
  debris.draw(renderer,camera,0,.52,1);
  assert.equal(draws,0);
  await new Promise(resolve=>setImmediate(resolve));
  debris.draw(renderer,camera,0,.52,2);
  assert.equal(draws,1);
});
