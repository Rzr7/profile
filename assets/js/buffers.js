import * as T from '../vendor/three/three.module.min.js';

// Decode directly into the typed buffer without creating an intermediate
// array of one-character strings in the middle of a flight.
export function modelBytes(encoded){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(encoded);
  const binary=atob(encoded),bytes=new Uint8Array(binary.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i);
  return bytes;
}

// Transfer the original typed arrays. Three's JSON format would expand
// each float into a JS number and lose the custom vertex attributes.
export function pack(geo){
  const attributes={};
  for(const [key,a] of Object.entries(geo.attributes)){
    attributes[key]={array:a.array,itemSize:a.itemSize,normalized:a.normalized};
  }
  geo.computeBoundingSphere();
  const {center,radius}=geo.boundingSphere;
  return {attributes,index:geo.index?.array,groups:geo.groups,type:geo.type,userData:geo.userData,
    bounds:[center.x,center.y,center.z,radius]};
}

export function unpack({attributes,index,groups,type,bounds,userData}){
  const geo=new T.BufferGeometry();
  geo.type=type;
  geo.userData=userData;
  for(const [key,a] of Object.entries(attributes)){
    geo.setAttribute(key,new T.BufferAttribute(a.array,a.itemSize,a.normalized));
  }
  if(index)geo.setIndex(new T.BufferAttribute(index,1));
  geo.groups=groups;
  geo.boundingSphere=new T.Sphere(new T.Vector3().fromArray(bounds),bounds[3]);
  return geo;
}

// Three uses this sphere for sorting even when custom culling is enabled.
// Avoid traversing every instance during the first visible frame.
export function packInstances(geo,matrices,colors){
  const geometry=pack(geo);
  const sphere=new T.Sphere(),part=new T.Sphere(),m=new T.Matrix4();
  for(let i=0;i<matrices.length;i+=16){
    m.fromArray(matrices,i);
    sphere.union(part.copy(geo.boundingSphere).applyMatrix4(m));
  }
  return {geometry,matrices,colors,extent:[...sphere.center.toArray(),sphere.radius]};
}

export function instances({geometry,matrices,colors,extent},material){
  const mesh=new T.InstancedMesh(unpack(geometry),material,0);
  mesh.boundingSphere=new T.Sphere(new T.Vector3().fromArray(extent),extent[3]);
  mesh.instanceMatrix=new T.InstancedBufferAttribute(matrices,16);
  mesh.count=matrices.length/16;
  if(colors)mesh.instanceColor=new T.InstancedBufferAttribute(colors,3);
  return mesh;
}

export function transfers(packet){
  const buffers=new Set();
  function visit(o){
    if(ArrayBuffer.isView(o))buffers.add(o.buffer);
    else if(o && typeof o==='object')for(const v of Object.values(o))visit(v);
  }
  visit(packet);
  return [...buffers];
}
