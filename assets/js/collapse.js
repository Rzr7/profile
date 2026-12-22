import * as T from '../vendor/three/three.module.min.js';
import { random, smooth } from './landscape.js?v=cfbde027c555';
import { packInstances } from './buffers.js?v=18849951c44e';
import { tau } from './flight.js?v=d3a8ce05fbc3';

// A closed piece of an annular wall. The outside has its own UV rectangle
// for lettering or windows. The cut faces use the stone's physical scale.
function wallBlock(top,bottom,height,inner,span,decorated){
  const steps=Math.ceil(108*span/tau);
  const positions=[],uv=[],indices=[];
  function quad(a,b,c,d,w,h,u=0){
    const n=positions.length/3;
    positions.push(...a,...b,...c,...d);
    uv.push(u,0,u+w,0,u+w,h,u,h);
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  const rows=[];
  for(let i=0;i<=steps;i++){
    const a=span*(i/steps-.5);
    const point=(r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];
    rows.push([point(bottom,-height/2),point(top,height/2),point(inner,height/2),point(inner,-height/2)]);
  }
  for(let i=0;i<steps;i++){
    const [a,b]=rows[i],[c,d]=rows[i+1];
    quad(a,c,d,b,1/steps,1,i/steps);
  }
  const front=indices.length;
  for(let i=0;i<steps;i++){
    const [a,b,c,d]=rows[i],[e,f,g,h]=rows[i+1];
    const width=span/steps;
    quad(b,f,g,c,top*width,top-inner,i*top*width);
    quad(c,g,h,d,inner*width,height,i*inner*width);
    quad(d,h,e,a,bottom*width,bottom-inner,i*bottom*width);
  }
  const [a,b,c,d]=rows[0],[e,f,g,h]=rows[steps];
  quad(d,a,b,c,bottom-inner,height);
  quad(e,h,g,f,bottom-inner,height);
  const gBlock=new T.BufferGeometry();
  gBlock.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  gBlock.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  gBlock.setIndex(indices);
  if(decorated){
    gBlock.addGroup(0,front,0);
    gBlock.addGroup(front,indices.length-front,1);
  }
  gBlock.computeVertexNormals();
  return gBlock;
}

// Static parts sharing a material keep their own UVs and hard edges.
export function join(strips){
  const merged=new T.BufferGeometry();
  const indices=[];
  let offset=0;
  for(const geo of strips){
    for(const i of geo.index.array)indices.push(i+offset);
    offset+=geo.attributes.position.count;
  }
  for(const name of ['position','normal','uv']){
    const size=strips[0].attributes[name].itemSize;
    const values=new Float32Array(offset*size);
    let at=0;
    for(const geo of strips){
      const array=geo.attributes[name].array;
      values.set(array,at);at+=array.length;
    }
    merged.setAttribute(name,new T.BufferAttribute(values,size));
  }
  merged.setIndex(indices);
  return merged;
}

export function course(level,radius,stone){
  const count=[8,12,11,10,10,9,8,7][level];
  const arches=count*(level===0?5:3);
  const bridge=level===4;
  const sector=tau/count;
  const seam=-sector/2;
  const rand=random(813+level);
  const direction=level%2 ? -1 : 1;
  const vertical=level>4 ? 1 : -1;
  const chunks=[];
  const boxes=[];
  const batches=[];
  const local=new T.Matrix4();

  function chunk(angle,r,loose=false){
    const index=chunks.length;
    const x=r*Math.sin(angle),z=r*Math.cos(angle);
    // At the last moment the sides of the gallery break away, leaving
    // the two opposing arches and their bridge suspended in the sky.
    const fixed=bridge && (index===0 || index===count/2);
    boxes.push(new T.Box3());
    chunks.push({
      angle,x,z,fixed,
      start:bridge ? .216+rand()*.018 : .098+(7-level)*.006+rand()*.04-(loose ? .024 : 0),
      speed:(loose?12:7)+rand()*5,
      rise:bridge ? 5*(rand()-.5) : vertical*(2.6+rand()*5),
      turn:direction*(.6+rand()*1.6),
      pitch:(rand()-.5)*(loose?15:3.1),
      roll:(rand()-.5)*(loose?17:3.6)
    });
    return index;
  }
  for(let j=0;j<count;j++)chunk(seam+(j+.5)*sector,radius*.66);

  function attach(batch,kind,material,sectors){
    const ids=new Uint16Array(batch.count);
    const base=new T.Matrix4(),bounds=new T.Box3();
    batch.geometry.computeBoundingBox();
    for(let i=0;i<batch.count;i++){
      batch.getMatrixAt(i,base);
      const x=base.elements[12],z=base.elements[14];
      const angle=Math.atan2(x,z);
      // Round the bearing consistently for columns centred on a cut. Both
      // ends of the bridge keep their outer columns and their capitals.
      const bearing=(angle-seam+tau)/sector;
      const next=Math.floor(bearing+1e-6)%count;
      const prev=Math.floor(bearing-1e-6)%count;
      const nearest=chunks[prev].fixed?prev:next;
      // Only the steps, battlements and rocks can break free individually.
      const loose=!bridge && ((kind==='trim' && (base.elements[13]>.49 || Math.hypot(x,z)>radius+.18)) ||
        (kind==='rocks' && i%3===0));
      const id=loose ? chunk(angle,Math.hypot(x,z),true) : sectors?.[i] ?? nearest;
      ids[i]=id;
      boxes[id].union(bounds.copy(batch.geometry.boundingBox).applyMatrix4(base));
    }
    batches.push({batch,ids,material});
  }

  const pieces=Array.from({length:count},(_,i)=>i);
  // Keep the short lintel above each gallery entrance on the arch.
  // A full-depth slab here would project into the open side bays.
  const inside=bridge?radius-.5:radius*.51;
  function ring(top,height,y,material,bottom=top,{letters,windows,inner=inside}={}){
    const geo=wallBlock(top,bottom,height,inner,sector,!!(letters || windows));
    function place(ids,mat){
      const batch=new T.InstancedMesh(geo,undefined,ids.length);
      ids.forEach((id,j)=>{
        local.makeRotationY(id*sector).setPosition(0,y,0);
        batch.setMatrixAt(j,local);
      });
      attach(batch,'ring',mat,ids);
    }
    if(letters){
      place([0],[letters,stone]);
      place(pieces.slice(1),[material,stone]);
    }else if(windows){
      // The gallery is open at both ends. Each of its flanks takes its
      // own windows with it when the masonry separates.
      place(pieces.filter(id=>!chunks[id].fixed),[windows,stone]);
    }else place(pieces,material);
  }

  function finish(){
    boxes.forEach((box,i)=>{
      chunks[i].bounds=[...box.min.toArray(),...box.max.toArray()];
    });
    return {chunks,batches,bridge,sector,arches};
  }
  return {arches,sector,ring,attach,finish};
}

// Bake one indexed buffer per finish in the geometry worker. The small
// joint index keeps all the surfaces of a block together when it breaks
// free. Repeated boxes and rocks keep their original instancing.
export function* bake(floors){
  const parts=new Map(),output=[];
  const shape=[],placement=[],order=[];
  let offset=0;
  for(const [level,floor] of floors.entries()){
    floor.offset=offset;
    // The bridge stays in frame longest. Keep its two open ends first,
    // so the flight can skip whole floors without rewriting any buffers.
    for(const piece of floor.chunks){
      order.push(piece.fixed?-2:floor.bridge?-1:Math.abs(4-level)+Math.cos(piece.angle));
    }
    for(const {batch,ids,material} of floor.batches){
      const geo=batch.geometry;
      const groups=Array.isArray(material)?geo.groups:[{start:0,count:(geo.index||geo.attributes.position).count}];
      for(const {start,count,materialIndex} of groups){
        let key=Array.isArray(material)?material[materialIndex]:material;
        if(key==='letters')key+=level;
        if(key==='marble' && level>=6)key='terra';
        if(!parts.has(key))parts.set(key,[]);
        parts.get(key).push({batch,ids,offset,start,count});
      }
    }
    offset+=floor.chunks.length;
    if(offset>256)throw new RangeError('Tower joint indices exceed one byte');
    delete floor.batches;
  }
  for(const [key,list] of parts){
    yield;
    if(key==='detail'||key==='basalt'||key==='red'){
      const count=list.reduce((n,item)=>n+item.ids.length,0);
      const matrices=new Float32Array(count*16),colors=new Float32Array(count*3),joint=new Uint8Array(count);
      const items=[];
      for(const {batch,ids,offset} of list){
        for(let i=0;i<ids.length;i++)items.push({batch,i,id:offset+ids[i]});
      }
      items.sort((a,b)=>order[a.id]-order[b.id]);
      const m=new T.Matrix4(),color=new T.Color(),ranges=[];
      items.forEach(({batch,i,id},at)=>{
        if(joint[at-1]!==id)ranges.push(id,at);
        joint[at]=id;
        batch.getMatrixAt(i,m);
        batch.getColorAt(i,color);
        m.toArray(matrices,16*at);color.toArray(colors,3*at);
      });
      output.push({key,joint,ranges,...packInstances(list[0].batch.geometry,matrices,colors)});
    }else{
      const profile=yield* combine(list,shape,placement);
      output.push({key,...profile});
    }
  }
  return {output,shape:new Float32Array(shape),placement:new Float32Array(placement)};
}

// Every bay in a ring shares the same profile. Store its vertices once
// and rotate them around the vertical axis using the bay's placement.
// One extra byte lets the GPU fetch the pose immediately, without
// waiting for the placement texture or reading it for a hidden block.
function* combine(list,shape,placement){
  const spans=[];
  let vertices=0,indices=0,lastYield=shape.length;
  for(const {batch,ids,offset,start,count} of list){
    // Keep the main-thread fallback interruptible on large profiles.
    if(shape.length-lastYield>=8192){yield;lastYield=shape.length}
    const geometry=batch.geometry,g=geometry.attributes;
    const faces=[],seen=new Map(),positions=new Map();
    const m=batch.instanceMatrix.array;

    const base=shape.length/8;
    for(let n=start;n<start+count;n++){
      const i=geometry.index?geometry.index.getX(n):n;
      if(!seen.has(i)){
        // Extrusions repeat corners per triangle and the ring builder
        // repeats them per quad. Only share a complete matching vertex
        // within this profile, preserving UV seams and sharp normals.
        const x=g.position.getX(i),y=g.position.getY(i),z=g.position.getZ(i);
        const nx=g.normal.getX(i),ny=g.normal.getY(i),nz=g.normal.getZ(i);
        const u=g.uv.getX(i),v=g.uv.getY(i);
        const key=x+y+z;
        let bucket=positions.get(key);
        if(!bucket)positions.set(key,bucket=[]);
        let at=bucket.find(k=>shape[k]===x && shape[k+1]===y && shape[k+2]===z && shape[k+3]===u &&
          shape[k+4]===nx && shape[k+5]===ny && shape[k+6]===nz && shape[k+7]===v);
        if(at===undefined){
          at=shape.length;
          bucket.push(at);
          shape.push(x,y,z,u,nx,ny,nz,v);
        }
        seen.set(i,at/8-base);
      }
      faces.push(seen.get(i));
    }
    const size=shape.length/8-base;
    for(let i=0;i<ids.length;i++){
      const slot=placement.length/8,joint=offset+ids[i],at=16*i;
      placement.push(m[at],m[at+8],joint,batch.instanceColor?.getX(i)??1,
                     m[at+12],m[at+13],m[at+14],1);
      spans.push({joint,slot,base,size,faces});
      vertices+=size;
      indices+=faces.length;
    }
  }
  spans.sort((a,b)=>a.joint-b.joint);
  const corners=new Uint16Array(vertices*2);
  const joints=new Uint8Array(vertices);
  const index=vertices>=65535?new Uint32Array(indices):new Uint16Array(indices);
  const ranges=[];
  let at=0,k=0,last=-1;
  lastYield=0;
  for(const {joint,slot,base,size,faces} of spans){
    if(at-lastYield>=16384){yield;lastYield=at}
    if(joint!==last)ranges.push(joint,k);
    last=joint;
    joints.fill(joint,at,at+size);
    for(const f of faces)index[k++]=at+f;
    for(let j=0;j<size;j++){
      corners[2*at]=base+j;
      corners[2*at+1]=slot;
      at++;
    }
  }
  return {corners,joints,index,ranges};
}

export function animateCourse(deck,{chunks,offset,bridge}){
  const pivot=new T.Object3D();
  const poses=chunks.map(p=>({...p,back:new T.Matrix4().makeTranslation(-p.x,0,-p.z),matrix:new T.Matrix4()}));
  // Until the first joint opens, only the parent deck moves.
  const start=Math.min(...chunks.map(piece=>piece.start));
  let last=0;
  function move(exit){
    const t=exit<start?0:Math.min(.46,exit);
    if(t===last)return;
    last=t;
    deck.visible=bridge || t<.46;
    for(const piece of poses){
      if(piece.fixed)continue;
      const u=smooth(piece.start,bridge ? .372 : .433,t);
      if(!u){piece.matrix.identity();continue}
      const {x,z,angle,turn,pitch,roll,speed,rise}=piece;
      const thrown=u*speed;
      const a=bridge?Math.sign(x)*Math.PI*.5:angle+turn*.42*u;
      pivot.position.set(x+Math.sin(a)*thrown,rise*u-1.6*u*u,z+Math.cos(a)*thrown);
      pivot.rotation.set(pitch*u,turn*u,roll*u);
      pivot.scale.setScalar(1-.999*smooth(.34,.459,t));
      pivot.updateMatrix();
      piece.matrix.multiplyMatrices(pivot.matrix,piece.back);
    }
  }
  const bounds=new T.Box3(),frustum=new T.Frustum(),local=new T.Matrix4();
  function write(texture,visible,view){
    if(!deck.visible){
      visible.fill(0,offset,offset+poses.length);
      texture.fill(0,offset*16,(offset+poses.length)*16);
      return;
    }
    if(view){
      deck.updateWorldMatrix(false,false);
      frustum.setFromProjectionMatrix(local.multiplyMatrices(view,deck.matrixWorld));
    }else deck.updateMatrix();
    for(let i=0;i<poses.length;i++){
      const piece=poses[i];
      let shown=true;
      if(view){
        bounds.min.fromArray(piece.bounds);
        bounds.max.fromArray(piece.bounds,3);
        bounds.applyMatrix4(piece.matrix).expandByScalar(.001);
        shown=frustum.intersectsBox(bounds);
      }
      const id=i+offset;
      visible[id]=Number(shown);
      local.multiplyMatrices(deck.matrix,piece.matrix).toArray(texture,id*16);
      texture[id*16+15]=Number(shown);
    }
  }
  return {move,write};
}
