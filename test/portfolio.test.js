import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas,loadImage } from '@napi-rs/canvas';
import { cards,starX } from '../assets/js/deck.js';
import { BufferGeometry, Float32BufferAttribute, Color, Group, Matrix4, Mesh, PerspectiveCamera, Raycaster, Vector3 } from '../assets/vendor/three/three.module.min.js';
import { landscape, framing, worldPoint } from '../assets/js/landscape.js';
import { portalScene } from '../assets/js/portal.js';
import { buildField, buildTower, buildNetwork } from '../assets/js/chapters.js';
import { buildYard } from '../assets/js/plants.js';
import { complete } from '../assets/js/rendering.js';
import meshes from '../assets/art/plants.js';
import yard from '../assets/art/yard.js';
import { babel, nailsPicture, tiers } from '../assets/js/illustrations.js';
import { prop,gate,paint } from '../assets/js/props.js';
import originals from '../assets/art/props.js';
import { buildSpiral } from '../assets/js/spiral.js';
import { makeJourney, makeRoute, cues } from '../assets/js/journey.js';
import { flatShard,shard } from '../assets/js/surfaces.js';
import { cardLanding, phoneArrival, phoneCardFlight, flight, towerLead } from '../assets/js/flight.js';

const html = readFileSync('index.html', 'utf8');
const css = readFileSync('assets/css/portfolio.css','utf8');

test('HTML has valid internal links, a four-project archive and social-only contact',()=>{
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const [,id] of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(id),id);
  assert.equal(html.split('id="archive"')[1].match(/<details>/g).length,4);
  assert.doesNotMatch(html,/webdibz|codex|claude/i);
  assert.doesNotMatch(html,/<form|mailto:|[\w.-]+@[\w.-]+\.[a-z]+/i);
  const links=[...html.split('<footer')[1].matchAll(/href="(https:[^"]+)"/g)];
  assert.deepEqual(links.map(link=>link[1]),['https://www.linkedin.com/in/nikita-popov-link/','https://github.com/Rzr7']);
  for(const id of ['work','ai','games','nails','archive','contact']){
    assert.ok(html.split('</nav>')[0].includes('href="#'+id+'"'));
  }
});

test('each local resource exists and offline illustrations are up to date',()=>{
  for(const [,src] of html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g))assert.ok(existsSync(decodeURI(src.split('?')[0])),src);
  for(const [,src] of css.matchAll(/url\(([^)]+)\)/g))assert.ok(existsSync(join('assets/css',src)),src);
  for(const [name,svg] of [['babel',babel()],['hammer',nailsPicture()]]){
    assert.equal(readFileSync('assets/art/'+name+'.svg','utf8'),svg);
  }
  for(const tier of tiers)assert.ok(babel().includes(tier));
  assert.equal(tiers.length,8);
  for(const mobile of ['SWIFT','KOTLIN'])assert.ok(tiers.includes(mobile));
  assert.notEqual(babel(false),babel(true));
  assert.equal(new Set(Array.from({length:10},(_,i)=>nailsPicture(i))).size,10);
});

test('the opening introduces Tallinn inline and leads straight to Bolt',()=>{
  const opening=html.split('id="home"')[1].split('</section>')[0];
  assert.match(opening,/class="hero-copy"[\s\S]+Tallinn, Estonia/);
  assert.match(opening,/class="explore" href="#work"/);
  assert.doesNotMatch(html,/#tallinn|id="tallinn"|where I’m from/);
});

test('phone arrivals clear the expensive middle of the flight and meet the original exit',()=>{
  assert.equal(phoneArrival(.58).scale,0);
  assert.ok(phoneArrival(.69).scale>0);
  assert.ok(phoneArrival(.81).scale>.5);
  assert.ok(Math.abs(phoneArrival(1).scale-.71)<1e-8);
  assert.ok(phoneArrival(1).y<-.4);
});

test('phone card stays centred independently of native page motion and clears the viewport before handoff',()=>{
  for(const [w,h] of [[320,568],[402,874],[430,932]]){
    const dock={left:24,height:w-48,pivotX:w*.29,pivotY:w*.43};
    let previous;
    for(let i=605;i<=1000;i++){
      const entry=i/1000;
      const p=phoneCardFlight(entry,w,h,dock);
      assert.deepEqual(p,phoneCardFlight(entry,w,h,{...dock,top:h*(1-entry)}));
      assert.ok(Math.abs(p.x+dock.left+dock.pivotX-w*.5)<1e-6);
      if(previous){
        assert.ok(p.y<=previous.y && p.y>previous.y-7);
        assert.ok(p.scale>=previous.scale && p.angle>=previous.angle);
      }
      previous=p;
    }
    assert.ok(previous.y+dock.height<0);
    assert.equal(previous.scale,1);
  }
});

test('flat stone batches reuse vertices without changing a triangle or texture coordinate',()=>{
  for(const detail of [1,2]){
    const original=shard(detail),indexed=flatShard(detail);
    assert.ok(indexed.attributes.position.count<original.attributes.position.count*.3);
    const expanded=indexed.toNonIndexed();
    for(const key of ['position','uv'])assert.deepEqual(expanded.attributes[key].array,original.attributes[key].array);
  }
});

test('Babel starts before the crown reaches the header and still lands on the same scroll position',()=>{
  for(const [height,scene,landscape] of [
    [846,{top:5231,height:539},{top:5913,height:2115}],
    [844,{top:6010,height:352},{top:6500,height:1857}],
    [720,{top:5370,height:504},{top:6060,height:1800}]
  ]){
    const lead=towerLead(scene,landscape,height);
    const start=landscape.top-height*.79-lead;
    assert.ok(lead>0 && scene.top-start>68);
    const at=y=>flight(landscape.top-y,landscape.height,height,lead);
    assert.ok(at(start).t<1e-10);
    assert.ok(at(start+100).t>.02);
    assert.ok(Math.abs(at(landscape.top+landscape.height-.24*height).t-1)<1e-10);
    assert.ok(Math.abs(towerLead({...scene,top:scene.top-start},
      {...landscape,top:landscape.top-start},height)-lead)<1e-8);
  }
});

test('narration adds reading time without reversing the flight or delaying the tower breakup',()=>{
  assert.equal(html.match(/class="narration"/g).length,cues.length);
  for(const height of [660,844])for(const [i,cue] of cues.entries()){
    const length=height*(i===1?3.34:2.35);
    const lead=i===1?height*.16:0;
    const before=length*(1-cue.share);
    const start=height*.79+lead;
    const total=length+height*.55+lead;
    let t=-1,readable=0;
    for(let y=0;y<total;y++){
      const step=flight(start-y,length,height,lead,cue);
      assert.ok(step.t>t);
      if(step.read>.19 && step.read<.8)readable++;
      if(step.read===0)assert.ok(Math.abs(step.t-flight(start-y,before,height,lead).t)<1e-8);
      if(step.read===1)assert.ok(Math.abs(step.t-flight(start-y+length-before,before,height,lead).t)<1e-8);
      t=step.t;
    }
    assert.ok(readable>height*.7);
    assert.equal(flight(start-total-1,length,height,lead,cue).t,1);
  }
});

test('Duel Legends flies to the sticky card centre without overshooting or reversing',()=>{
  for(const [w,h,dock] of [
    [941,674,{left:477.5,top:153.75,pivotX:117.5,pivotY:171.5}],
    [1106,899,{left:561.656,top:238.84,pivotX:137.5,pivotY:202}],
    [1920,1080,{left:1005,top:173,pivotX:238,pivotY:348}]
  ]){
    const sample=t=>cardLanding(t,w,h,dock);
    let last=sample(.605);
    assert.ok(Math.abs(dock.left+dock.pivotX+last.x-w*.5)<1e-6);
    assert.ok(Math.abs(dock.top+dock.pivotY+last.y-h*.52)<1e-6);
    for(let i=606;i<=1000;i++){
      const pose=sample(i/1000);
      for(const axis of ['x','y','angle']){
        assert.ok(Math.abs(pose[axis])<=Math.abs(last[axis]));
        assert.ok(pose[axis]*last[axis]>=0);
      }
      assert.ok(pose.scale>=last.scale && pose.scale<=1);
      last=pose;
    }
    assert.deepEqual(sample(.945),last);
    assert.equal(Math.abs(last.x)+Math.abs(last.y)+Math.abs(last.angle),0);
    assert.equal(last.scale,1);
  }
});

test('both spiral meshes close the tips and keep the full camera rail clear',()=>{
  for(const low of [false,true]){
    const geometry=complete(buildSpiral(low));
    const {position,normal,uv}=geometry.attributes;
    for(const attr of Object.values(geometry.attributes))assert.ok(attr.array.every(Number.isFinite));
    // The lateral and vertical camera offsets peak below 1.21 combined.
    for(let i=0;i<position.count;i++){
      assert.ok(Math.hypot(position.getX(i),position.getY(i))>1.3);
      assert.ok(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))>.99);
    }
    assert.equal(uv.getX(0),0);
    assert.equal(uv.getX(uv.count-1),1);
    // Each oriented triangle edge must meet exactly one opposite edge.
    const edges=new Set(),indices=geometry.index.array;
    for(let i=0;i<indices.length;i+=3){
      for(let j=0;j<3;j++){
        const a=indices[i+j],b=indices[i+(j+1)%3];
        assert.ok(a<position.count && a!==b);
        const key=a*position.count+b;
        assert.ok(!edges.has(key));
        edges.add(key);
      }
    }
    for(const key of edges){
      const a=Math.floor(key/position.count),b=key%position.count;
      assert.ok(edges.has(b*position.count+a));
    }
    geometry.dispose();
  }
});

test('all four flights cross the scene and rewind to the same camera pose',t=>{
  let scroll=0;
  const passes=[0,1,2,3].map(i=>({getBoundingClientRect:()=>({height:1460,top:2000*i+700-scroll})}));
  assert.equal(html.match(/class="passage /g).length,passes.length);
  globalThis.document={
    querySelectorAll:()=>passes,
    createElementNS:()=>({addEventListener(){},removeEventListener(){}})
  };
  t.after(()=>delete globalThis.document);
  const journey=makeJourney(false),route=makeRoute();
  const eye=new PerspectiveCamera();
  function sample(y){
    scroll=y;
    route.measure(600);
    route.seek();
    journey.sync(route.passages);
    const draws=[];
    journey.draw({render(scene){
      scene.traverseVisible(node=>{
        if(node.isInstancedMesh)assert.ok(node.instanceMatrix.array.every(Number.isFinite));
      });
      draws.push(eye.position.toArray());
    }},{camera:eye,now:1,px:0,py:0},1,900/600);
    return draws;
  }
  for(let i=0;i<4;i++){
    const points=[.1,.37,.57,.72,.92].map(t=>2000*i+226+t*1790);
    const forward=points.map(sample);
    const z=forward.map(draws=>draws[0][2]);
    assert.ok(z[0]>10 && z.at(-1)<-40);
    assert.ok(z.every((v,i)=>!i || v<z[i-1]));
    assert.deepEqual(points.reverse().map(sample).reverse(),forward);
  }
  assert.deepEqual(sample(8300),[]);
  assert.equal(journey.active(),false);
  journey.dispose();
});

test('exported game meshes have valid indices and a complete vertex palette',()=>{
  for(const name of ['hammer','gate','nail']){
    const model=prop(name);
    assert.equal(model.attributes.position.count,model.attributes.color.count);
    assert.ok(model.attributes.position.array.every(Number.isFinite));
    assert.ok(model.index.array.every(i=>i<model.attributes.position.count));
    assert.ok(model.index.count>=76*3);
  }
  assert.ok(existsSync('assets/art/duels.webp'));
});

test('the shop and flight share eight complete card faces and matching frames',async()=>{
  assert.equal(cards.length,8);
  assert.equal(new Set(cards.map(card=>card.name)).size,cards.length);
  const mask=await loadImage('assets/art/duel-star.png');
  const starMask=createCanvas(21,21).getContext('2d');
  starMask.drawImage(mask,0,0,21,21);
  const alpha=(x,y)=>starMask.getImageData(x,y,1,1).data[3];
  assert.ok(alpha(10,10)>230);
  for(const x of [1,19])for(const y of [1,19])assert.ok(alpha(x,y)<60);
  const [atlas,reverse,frame,prices]=await Promise.all(
    ['duels','duel-reverse','duel-frame','duel-prices'].map(name=>loadImage('assets/art/'+name+'.webp')));
  const w=atlas.width/4,h=atlas.height/2;
  assert.equal(w/h,240/336);
  for(const image of [reverse,frame])assert.deepEqual([image.width,image.height],[w,h]);
  const c=createCanvas(atlas.width,atlas.height).getContext('2d');
  c.drawImage(atlas,0,0);
  const pixel=(x,y)=>c.getImageData(x,y,1,1).data;
  for(const [i,card] of cards.entries()){
    assert.ok(card.level<=card.stars && card.level>0);
    const x=i%4*w,y=Math.floor(i/4)*h;
    const [r,g,b,a]=pixel(x+w*.5,y+h*.88);
    assert.equal(a,255,card.name);
    assert.ok(card.stars===5?b>g&&g>r:card.stars===3?b>r&&r>g:r>g&&g>b,card.name);
    const star=pixel(x+starX(card)*w/240,y+148*h/336);
    assert.ok(star[0]>180 && star[1]>100,card.name);
  }
  c.clearRect(0,0,w,h);c.drawImage(frame,0,0);
  assert.equal(pixel(w/2,h/2)[3],0,'the camera must see through the vacant slot');
  c.clearRect(0,0,w,h);c.drawImage(prices,0,0);
  for(let i=0;i<3;i++)assert.ok(pixel(prices.width*.395,prices.height*(i+.5)/3)[3]>200);
});

test('the hammer and nails retain all original faces, vertices and flat shading',()=>{
  const root=new Group();
  complete(buildField(root));
  const indexBytes=({array})=>Buffer.from(array.buffer,array.byteOffset,array.byteLength);
  for(const name of ['hammer','nail']){
    const [count,encoded]=originals[name];
    const file=Buffer.from(encoded,'base64');
    const geo=prop(name);
    const original=file.subarray(count*10);
    const web=indexBytes(geo.index);
    assert.ok(web.subarray(0,original.length).equals(original));
    assert.equal(web.length,original.length+(name==='nail'?10*3*2:0));
    const {position,color}=geo.attributes;
    assert.equal(position.count,count);
    for(let i=0;i<count;i++){
      assert.equal(new Color().fromBufferAttribute(color,i).getHex(),file.readUInt32LE(i*10+6));
      for(let j=0;j<3;j++){
        assert.equal(position.array[i*3+j],Math.fround(file.readInt16LE(i*10+j*2)*.0001));
      }
    }
    const matches=[];
    root.traverse(obj=>{
      if(obj.geometry?.index && indexBytes(obj.geometry.index).equals(web))matches.push(obj);
    });
    assert.equal(matches.length,1);
    const {material,geometry}=matches[0];
    assert.deepEqual(geometry.attributes.color.array,color.array);
    assert.ok(material.isMeshPhongMaterial && material.flatShading && material.vertexColors);
    assert.equal(material.map,null);
    assert.equal(material.shininess,26);
  }
});

test('the nail is watertight and the underside is visible from every direction below the rim',()=>{
  const nail=new Mesh(prop('nail'),paint());
  const faces=nail.geometry.index.array;
  const edges=new Set();
  for(let i=0;i<faces.length;i+=3){
    for(let j=0;j<3;j++){
      const key=faces[i+j]+'-'+faces[i+(j+1)%3];
      assert.ok(!edges.has(key),'duplicate directed edge '+key);
      edges.add(key);
    }
  }
  for(const key of edges)assert.ok(edges.has(key.split('-').reverse().join('-')),'open edge '+key);
  for(let i=0;i<36;i++){
    const angle=Math.PI*i/18;
    const eye=new Vector3(.019*Math.cos(angle),-.03,.019*Math.sin(angle));
    const ray=new Raycaster(eye,new Vector3(0,1,0));
    const [hit]=ray.intersectObject(nail);
    assert.ok(hit && Math.abs(hit.point.y+.008)<1e-6,'missing underside at angle '+angle);
    assert.ok(hit.face.normal.y<-.999);
  }
});

test('surface maps are local and every triangle in the teleporter has a material and UVs',()=>{
  for(const name of ['ashlar','basalt','marble','compass','folio','forged','hide','loam','oak','meadow-turf']){
    const file=readFileSync('assets/art/'+name+'.webp');
    assert.equal(file.toString('ascii',8,12),'WEBP');
  }
  const {geometry,material}=gate();
  assert.equal(geometry.attributes.uv.count,geometry.attributes.position.count);
  assert.ok(geometry.attributes.uv.array.every(Number.isFinite));
  assert.deepEqual(material.map(m=>m.map.name),['forged','oak','hide']);
  let first=0;
  for(const {start,count,materialIndex} of geometry.groups){
    assert.equal(start,first);
    assert.ok(count && count%3===0 && material[materialIndex].bumpMap);
    first+=count;
  }
  assert.equal(first,prop('gate').index.count);
});

test('Billion Nails renders the meadow palette with the game pigments and clear nail positions',()=>{
  const island=new Group();
  const wind=complete(buildYard(island));
  wind(2.5);
  const counts=new Map();
  for(const [slot,x,z,h] of yard.plants){
    assert.ok(x**6+z**6<=2.5**6 && h>0);
    assert.ok(Math.hypot(x-1.5*Math.round(x/1.5),z-1.5*Math.round(z/1.5))>.319);
    const [name]=meshes[slot];
    counts.set(name,(counts.get(name)??0)+1);
  }
  assert.deepEqual(new Set(meshes.filter(Boolean).map(([name])=>name)),new Set(counts.keys()));
  for(const name of ['Grass_01_LOD0','Grass_02_LOD0','Grass_03_LOD0','Grass_05-1_LOD1',
    'Flower_01_LOD0','Flower_03_LOD0','Flower_04_LOD1','MeadowSage','WildRose']){
    assert.ok(counts.has(name),name);
  }
  for(const batch of island.children){
    const {geometry:g,material:m}=batch;
    assert.equal(batch.count,counts.get(g.name));
    counts.delete(g.name);
    assert.ok(g.index.array.every(v=>v<g.attributes.position.count));
    assert.ok(batch.instanceMatrix.array.every(Number.isFinite));
    if(!m.defines.LIT_FLOWER){
      const phase=g.attributes.breeze;
      assert.equal(phase.count,batch.count);
      const wind=m.uniforms.wind.value;
      for(let i=0;i<batch.count;i++){
        const a=batch.instanceMatrix.array;
        const p=(yard.centre[0]+a[16*i+12])*.94+(yard.centre[1]-a[16*i+14])*.46;
        const sway=Math.sin(p*2.3-2.5*2.1)+.4*Math.sin(p*5.2-2.5*3.4);
        const result=wind.x*phase.getX(i)+wind.y*phase.getY(i)+wind.z*phase.getZ(i)+wind.w*phase.getW(i);
        assert.ok(Math.abs(sway-result)<1e-5);
      }
    }
    if(m.defines.PIGMENT)assert.ok(g.attributes.pigment.array.some(v=>v>0));
    if(m.defines.CUTOUT || m.defines.BLOOM || m.defines.LIT_FLOWER){
      assert.equal(m.uniforms.atlas.value.name,m.defines.CUTOUT?'undergrowth':'flowers');
      assert.ok(existsSync('assets/art/'+m.uniforms.atlas.value.name+'.png'));
    }
  }
  assert.equal(counts.size,0);
});

test('meadow rows leave the draw only after every swaying tip passes the lens',()=>{
  const island=new Group(),wind=complete(buildYard(island));
  const sample=z=>{
    wind(2.5,z);
    let count=0;
    for(const batch of island.children){
      count+=batch.count;
      assert.equal(batch.visible,batch.count>0);
      const positions=batch.geometry.attributes.position,m=batch.instanceMatrix.array;
      for(let i=batch.count;i<batch.instanceMatrix.count;i++){
        const start=i*16;
        for(let j=0;j<positions.count;j++){
          const depth=m[start+14]+m[start+2]*positions.getX(j)+m[start+10]*positions.getZ(j);
          const sway=.07*1.4*Math.abs(m[start+5]*positions.getY(j));
          assert.ok(depth-sway>z);
        }
      }
    }
    return count;
  };
  const all=sample(Infinity);
  assert.ok(sample(0)<all);
  assert.equal(sample(-5),0);
  assert.equal(sample(Infinity),all);
});

const camera = new PerspectiveCamera(42,1,.1,5600);
const rest = {camera,dt:.05,px:0,py:0,now:1,offset:0,progress:0,reveal:0};
test('the scarf starts on the collar and its strips share a continuous edge',()=>{
  const faces=landscape(),cloth=faces.filter(f=>f.group==='scarf');
  const collar=faces.filter(f=>f.group==='traveller').at(-1).points;
  for(const [x,y,z] of [cloth[0].points[0],cloth[0].points[3]]){
    assert.ok(x>=Math.min(...collar.map(p=>p[0])) && x<=Math.max(...collar.map(p=>p[0])));
    assert.ok(y>=Math.min(...collar.map(p=>p[1])) && y<=Math.max(...collar.map(p=>p[1])));
    assert.equal(z,collar[0][2]);
  }
  for(let i=1;i<cloth.length;i++){
    assert.deepEqual(cloth[i].points[0],cloth[i-1].points[1]);
    assert.deepEqual(cloth[i].points[3],cloth[i-1].points[2]);
  }
  const scene=new Group();
  portalScene(scene);
  const {part,position}=scene.children.find(o=>o.geometry?.attributes.part).geometry.attributes;
  const vertices=Array.from({length:part.count},(_,i)=>i).filter(i=>part.getX(i)===3);
  const anchor=Math.max(...vertices.map(i=>position.getX(i)));
  assert.ok(vertices.length>0 && vertices.every(i=>part.getY(i)===anchor));
});

test('Three.js projects each authored vertex onto its still illustration at rest',()=>{
  const portal=portalScene(new Group());
  for(const [w,h,portrait] of [[1440,900,false],[360,780,true],[768,1024,true]]){
    const f=framing(portrait);
    portal({...rest,w,h,portrait});
    camera.updateMatrixWorld();
    for(const face of landscape()){
      for(const point of face.points){
        const p=new Vector3(...worldPoint(point)).project(camera);
        assert.ok(Math.abs((p.x+1)*w/2-(f.anchor*w+point[0]*h*f.scale/1000))<.001);
        assert.ok(Math.abs((1-p.y)*h/2-(f.base*h+point[1]*h*f.scale/1000))<.001);
      }
    }
  }
});

test('all tower inscriptions align, separate, then align again on a manual override',()=>{
  const root=new Group();
  globalThis.document={createElement:()=>createCanvas(1024,128)};
  let paint;
  try {paint=complete(buildTower(root))} finally {delete globalThis.document}
  const layers=root.children.filter(obj=>obj.isGroup);
  assert.equal(layers.length,tiers.length);
  for(const [alignment,stack,aligned] of [[1,null,true],[0,null,false],[0,true,true],[1,false,false]]){
    for(let i=0;i<60;i++)paint({...rest,alignment,stack});
    assert.equal(layers.every(deck=>Math.abs(deck.rotation.y)<.001),aligned);
  }
});

// Reconstruct one rigid block from the actual GPU attributes for CPU ray tests.
function masonryTables(root){
  const shader={uniforms:{},vertexShader:'',fragmentShader:''};
  root.getObjectByName('sandstone').material[0].onBeforeCompile(shader);
  const {poses,profiles,bays}=shader.uniforms;
  const joints=poses.value.image.data,p=profiles.value.image.data,b=bays.value.image.data;
  const id=(g,i)=>b[g.attributes.corner.getY(i)*8+2];
  function block(name,which){
    const g=root.getObjectByName(name).geometry;
    const points=[];
    for(const i of g.index.array){
      if(id(g,i)!==which)continue;
      const a=g.attributes.corner.getX(i)*8,k=g.attributes.corner.getY(i)*8;
      points.push(b[k]*p[a]+b[k+1]*p[a+2]+b[k+4],p[a+1]+b[k+5],
        -b[k+1]*p[a]+b[k]*p[a+2]+b[k+6]);
    }
    assert.ok(points.length && points.every(Number.isFinite));
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(points,3));
    return new Mesh(geometry);
  }
  return {id,joints,b,block};
}

test('each inscription is the face of a solid block that moves with its arch',()=>{
  const root=new Group();
  globalThis.document={createElement:()=>createCanvas(1024,128)};
  let paint;
  try {paint=complete(buildTower(root))} finally {delete globalThis.document}
  const {id,joints,b,block}=masonryTables(root);
  const ids=tiers.map((name,i)=>{
    const face=root.getObjectByName('letters'+i);
    assert.equal(face.material[0].name,name);
    const joint=id(face.geometry,0);
    assert.ok(face.geometry.index.array.every(k=>id(face.geometry,k)===joint));
    const stone=i<6?'sandstone':'brick';
    const arches=root.getObjectByName(stone).geometry;
    const shared=arches.index.array.some(k=>{
      const bay=arches.attributes.corner.getY(k);
      return id(arches,k)===joint && b[8*bay+3]<1;
    });
    assert.ok(shared,name+' must share a rigid transform with its arch');
    const outside=new Raycaster(new Vector3(0,-.246,4.2),new Vector3(0,0,-1));
    const inside=new Raycaster(new Vector3(0,-.246,0),new Vector3(0,0,1));
    const [front]=outside.intersectObject(block('letters'+i,joint));
    const [back]=inside.intersectObject(block(stone,joint));
    assert.ok(front.point.z-back.point.z>.4,name+' is too thin');
    return joint;
  });
  assert.equal(new Set(ids).size,tiers.length);
  for(const exit of [.18,.233,.26,.305,.212,0]){
    paint({...rest,alignment:1,stack:null,exit});
    paint.cull(camera,exit);
    for(const joint of ids)assert.ok(joints.subarray(16*joint,16*joint+16).every(Number.isFinite));
  }
});

test('gallery arches sit on their capitals and four pairs of lanterns line the passage',()=>{
  const root=new Group();
  globalThis.document={createElement:()=>createCanvas(1024,128)};
  try {complete(buildTower(root))} finally {delete globalThis.document}
  const gallery=root.children.filter(o=>o.isGroup)[4].children.find(o=>o.isGroup);
  const parts=gallery.children.filter(o=>o.isInstancedMesh);
  const cap=parts.find(o=>o.geometry.type==='BoxGeometry');
  const [shaft,rib]=parts.filter(o=>Array.isArray(o.material));
  const lamps=parts.find(o=>o.material.isMeshBasicMaterial && o.geometry.type==='LatheGeometry');
  assert.equal(lamps.count,8);
  assert.equal(shaft.count,cap.count);
  assert.equal(cap.count,rib.count*2);
  function bounds(mesh,id){
    const m=new Matrix4();
    mesh.getMatrixAt(id,m);
    mesh.geometry.computeBoundingBox();
    return mesh.geometry.boundingBox.clone().applyMatrix4(m);
  }
  for(let i=0;i<cap.count;i++){
    const top=bounds(cap,i),base=bounds(shaft,i),arch=bounds(rib,Math.floor(i/2));
    assert.ok(Math.abs(arch.min.y-top.max.y)<1e-6);
    assert.ok(top.intersectsBox(base));
    assert.ok(top.min.z<arch.min.z && top.max.z>arch.max.z);
    assert.ok(top.min.x<(i%2?arch.min.x:arch.max.x) && top.max.x>(i%2?arch.min.x:arch.max.x));
  }
  for(let j=0;j<lamps.count;j++){
    const arch=bounds(rib,3*Math.floor(j/2));
    const lamp=bounds(lamps,j);
    assert.ok(lamp.min.z>arch.min.z && lamp.max.z<arch.max.z);
  }
});

test('only the final strike lifts and dissolves the hammer, then reset restores it',()=>{
  const root=new Group(),update=complete(buildField(root));
  const hammer=root.getObjectByName('hammer');
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <opaque_fragment>'};
  hammer.material.onBeforeCompile(shader);
  const at=(nails,time)=>update({...rest,now:time,nails,strike:0});
  const dissolve=shader.uniforms.dissolve;
  at(0,0);
  const initial=hammer.position.clone(),orientation=hammer.quaternion.clone();
  for(let n=1;n<9;n++){
    at(n,1.6);
    assert.ok(hammer.visible);
    assert.equal(dissolve.value,0);
  }
  at(9,.25);
  assert.ok(hammer.position.distanceTo(new Vector3(-1.5,.19,-1.5))<1e-6);
  const nails=root.children.find(x=>x.isGroup).children.find(x=>x.count===9);
  const sunk=nails.instanceMatrix.array.slice();
  let height=hammer.position.y,amount=0;
  for(const time of [.4,.51,.62,.8,1,1.2,1.38]){
    at(9,time);
    assert.ok(hammer.position.y>height);
    assert.ok(dissolve.value>=amount);
    assert.equal(hammer.visible,time<1.38);
    if(time===.62 || time===1)assert.ok(dissolve.value>0 && dissolve.value<1);
    assert.deepEqual(nails.instanceMatrix.array,sunk);
    height=hammer.position.y;
    amount=dissolve.value;
  }
  assert.equal(amount,1);
  at(9,8);
  assert.equal(hammer.visible,false);
  at(0,0);
  assert.ok(hammer.visible);
  assert.deepEqual(hammer.position,initial);
  assert.equal(dissolve.value,0);
  assert.ok(hammer.quaternion.equals(orientation));
});

test('chapter camera resets and driven nails persist when coming back from a different scene',()=>{
  const root=new Group(),hammer=complete(buildField(root)),orb=complete(buildNetwork(new Group()));
  const head=root.children.find(x=>x.isGroup).children.find(x=>x.count===9);
  camera.aspect=1;
  for(let n=0;n<=9;n++){
    hammer({...rest,nails:n,strike:0});
    assert.equal(camera.projectionMatrix.elements[8],0);
    const version=head.instanceMatrix.version;
    const original=head.instanceMatrix.array.slice();
    const sunk=Array.from({length:9},(_,i)=>original[i*16+13]).filter(y=>y<.2);
    assert.equal(sunk.length,n);
    orb({...rest,trace:true});
    hammer({...rest,nails:n,strike:0});
    assert.deepEqual(head.instanceMatrix.array,original);
    assert.equal(head.instanceMatrix.version,version);
  }
});


test('all eight courses spin apart and rewind every piece to its original pose',()=>{
  const root=new Group();
  globalThis.document={createElement:()=>createCanvas(1024,128)};
  let paint;
  try {paint=complete(buildTower(root))} finally {delete globalThis.document}
  const decks=root.children.filter(obj=>obj.isGroup);
  const {id,joints}=masonryTables(root);
  const aligned={...rest,alignment:1,stack:null};
  for(let i=0;i<60;i++)paint(aligned);
  const seek=exit=>{
    paint({...aligned,exit});
    paint.cull(camera,exit);
    return joints.slice();
  };
  const start=seek(0),airborne=seek(.27);
  assert.ok(airborne.every(Number.isFinite));
  decks.forEach((deck,i)=>{
    assert.ok(deck.rotation.y*(i%2?-1:1)>Math.PI);
    const k=16*id(root.getObjectByName('letters'+i).geometry,0);
    assert.notDeepEqual(airborne.slice(k,k+15),start.slice(k,k+15));
  });
  seek(.58);
  assert.deepEqual(decks.map(o=>o.visible),decks.map((_,i)=>i===4));
  assert.deepEqual(seek(.27),airborne);
  assert.deepEqual(seek(0),start);
  assert.ok(decks.every(o=>o.visible));
});

test('the camera crosses both arches even if the tower was separated',()=>{
  const root=new Group();
  globalThis.document={createElement:()=>createCanvas(1024,128)};
  let paint;
  try {paint=complete(buildTower(root))} finally {delete globalThis.document}
  const eye=new PerspectiveCamera(42,1,.012,5600);
  const track=[];
  let z=Infinity;
  for(let i=0;i<=69;i++){
    const exit=i*.01;
    paint({...rest,camera:eye,stack:false,alignment:0,px:.5,py:-.5,exit});
    if(i===0)assert.ok(eye.position.z>16);
    if(i>=34){
      track.push(eye.position.clone());
      assert.ok(Math.abs(eye.position.y-.425)<.001);
      assert.ok(eye.position.z<=z);
      z=eye.position.z;
    }
  }
  assert.ok(z<-3);
  root.updateMatrixWorld(true);
  const floor=root.children.filter(obj=>obj.isGroup)[4];
  const {id,block}=masonryTables(root);
  const near=id(root.getObjectByName('letters4').geometry,0);
  const portals=[near,near+5].map(joint=>{
    const mesh=block('sandstone',joint);
    mesh.matrixWorld.copy(floor.matrixWorld);
    return mesh;
  });
  // Test across the full width of the moving eye, beyond both facades.
  const margin=eye.near*4; // Include the tilted near plane on ultrawide displays.
  const extent=Math.max(...track.map(p=>Math.abs(p.x)))+margin;
  for(const x of [-extent,0,extent])for(const y of [.425-margin,.425,.425+margin]){
    const ray=new Raycaster(new Vector3(x,y,track[0].z),new Vector3(0,0,-1),0,track[0].z-z);
    assert.equal(ray.intersectObjects([floor,...portals]).filter(hit=>hit.object.isMesh).length,0);
  }
  for(const [i,p] of track.entries()){
    if(i<3)continue;
    const step=p.distanceTo(track[i-1]);
    assert.ok(step>.17 && step<.27,'camera stalled or jumped at '+(i+34));
  }
});

test('each cross vault closes along its diagonals and spans exactly one bay',()=>{
  const root=new Group();
  globalThis.document={createElement:()=>createCanvas(1024,128)};
  try {complete(buildTower(root))} finally {delete globalThis.document}
  const roof=root.getObjectByName('Cross vaults');
  const rib=roof.parent.children.find(o=>o.geometry?.type==='LatheGeometry' && o.count===roof.count+1);
  const a=new Matrix4(),b=new Matrix4();
  roof.geometry.computeBoundingBox();
  for(let i=0;i<roof.count;i++){
    roof.getMatrixAt(i,a);
    const box=roof.geometry.boundingBox.clone().applyMatrix4(a);
    rib.getMatrixAt(i,b);
    // Both rows run from the distant exit back to the entrance.
    assert.ok(Math.abs(box.min.z-b.elements[14])<1e-6);
    rib.getMatrixAt(i+1,b);
    assert.ok(Math.abs(box.max.z-b.elements[14])<1e-6);
  }
  // With the normals split along the fold, each diagonal vertex occurs
  // on two panels. Only the four outer arches may have unpaired vertices.
  const p=roof.geometry.attributes.position;
  const {max}=roof.geometry.boundingBox;
  const seam=new Map();
  for(let i=0;i<p.count;i++){
    const v=new Vector3().fromBufferAttribute(p,i);
    if(Math.abs(v.x)===max.x || Math.abs(v.z)===max.z)continue;
    const key=v.toArray().map(n=>Math.round(n*1e6)).join();
    seam.set(key,(seam.get(key)??0)+1);
  }
  assert.ok(seam.size>0);
  for(const n of seam.values())assert.ok(n===2 || n===4);
});

test('the opening, sphere and field cameras move past the far surface',()=>{
  const eye=new PerspectiveCamera();
  const args={...rest,camera:eye,progress:1,reveal:1,portrait:false,w:1280,h:780};
  const intro=portalScene(new Group());
  intro({...args,depart:0});
  assert.ok(eye.position.z>900);
  intro({...args,depart:.9});
  assert.ok(eye.position.z<0);
  assert.equal(eye.position.x,-5);
  for(const setup of [buildNetwork,buildField]){
    const update=complete(setup(new Group()));
    update({...args,exit:0,trace:false,nails:0,strike:0});
    assert.ok(eye.position.z>10);
    update({...args,exit:.67,trace:false,nails:0,strike:0});
    assert.ok(eye.position.z<-3);
  }
});
