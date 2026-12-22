import * as T from '../vendor/three/three.module.min.js';
import {modelBytes} from './buffers.js?v=18849951c44e';
import props from '../art/props.js?v=6159579ffadb';
import {surface} from './surfaces.js?v=2d6aee6d7273';

let nail;
// Indexed, Y-up, 0.1 mm units. Keep the original material colours per vertex.
export function prop(name){
  // Two flights translate the nail and add their own motion attributes.
  // Cache only the pristine closed mesh, leaving each copy independent.
  if(name==='nail' && nail)return nail.clone();
  const [count,encoded]=props[name];
  const bytes=modelBytes(encoded);
  const data=new DataView(bytes.buffer);
  const position=new Float32Array(count*3),color=new Float32Array(count*3);
  const tint=new T.Color();
  for(let i=0;i<count;i++){
    for(let j=0;j<3;j++)position[3*i+j]=data.getInt16(i*10+2*j,true)*.0001;
    tint.setHex(data.getUint32(i*10+6,true)).toArray(color,i*3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(position,3));
  geo.setAttribute('color',new T.BufferAttribute(color,3));
  geo.setIndex(new T.BufferAttribute(new Uint16Array(bytes.buffer,count*10),1));
  if(name==='nail')closeNailHead(geo);
  geo.computeVertexNormals();
  if(name==='nail')nail=geo.clone();
  return geo;
}

// The game omits the underside of the head. Join its two open loops
// using the existing vertices so the bevel and the bent shaft stay intact.
function closeNailHead(geo){
  const {position}=geo.attributes,indices=geo.index.array;
  const stride=position.count,edges=new Set();
  for(let i=0;i<indices.length;i+=3){
    for(let k=0;k<3;k++){
      const a=indices[i+k],b=indices[i+(k+1)%3];
      if(!edges.delete(b*stride+a))edges.add(a*stride+b);
    }
  }
  if(!edges.size)return;
  const next=new Map();
  for(const edge of edges)next.set(Math.floor(edge/stride),edge%stride);
  const loops=[];
  while(next.size){
    const ring=[];
    let i=next.keys().next().value;
    while(next.has(i)){
      ring.push(i);
      const j=next.get(i);
      next.delete(i);
      i=j;
    }
    if(i!==ring[0])throw new Error('Unclosed nail boundary');
    loops.push(ring);
  }
  if(loops.length!==2)throw new Error('Expected a nail rim and shaft');
  const project=ring=>ring.map(i=>new T.Vector2(position.getX(i),position.getZ(i)));
  if(!T.ShapeUtils.isClockWise(project(loops[0])))loops.reverse();
  const [rim,shaft]=loops.map(project);
  const vertices=loops.flat();
  // Counterclockwise triangles in XZ face down in the Y-up scene.
  const underside=T.ShapeUtils.triangulateShape(rim,[shaft]).flat().map(i=>vertices[i]);
  geo.setIndex([...indices,...underside]);
}

export const paint=()=>new T.MeshPhongMaterial({vertexColors:true,flatShading:true,shininess:26});

// Only the exit gate needs a UV projection. The hammer and nails keep
// the game's own palette and flat shading throughout the flight.
export function gate(){
  const raw=prop('gate'),g=raw.toNonIndexed();
  const {color,position}=g.attributes;
  const uv=[],groups=[[],[],[]],tint=new T.Color();
  g.computeVertexNormals();
  const n=new T.Vector3(),v=new T.Vector3();
  for(let i=0;i<position.count;i+=3){
    const hex=tint.fromBufferAttribute(color,i).getHex();
    const material=hex===0xce9b61||hex===0xa76d43 ? 1 :
      hex===0xad624c||hex===0xefe2c5 ? 2 : 0;
    n.fromBufferAttribute(g.attributes.normal,i);
    const top=Math.abs(n.y)>.71,side=!top&&Math.abs(n.x)>Math.abs(n.z);
    const lintel=material===1 && position.getY(i)>1.91;
    for(let j=i;j<i+3;j++){
      v.fromBufferAttribute(position,j);
      const u=(side?v.z:v.x)*1.75,w=(top?v.z:v.y)*1.75;
      if(lintel)uv.push(w,u);
      else uv.push(u,w);
      groups[material].push(j);
    }
  }
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(groups.flat());
  let first=0;
  groups.forEach((group,i)=>{
    g.addGroup(first,group.length,i);
    first+=group.length;
  });
  const materials=['forged','oak','hide'].map(name=>
    surface(name,0xffffff,.006,{vertexColors:true,flatShading:true}));
  return new T.Mesh(g,materials);
}
