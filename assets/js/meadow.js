import * as T from '../vendor/three/three.module.min.js';
import {random} from './landscape.js?v=cfbde027c555';
import {surface,flatShard,textureMap} from './surfaces.js?v=2d6aee6d7273';
import {buildYard} from './plants.js?v=816554ab2977';
import {halo,tau} from './flight.js?v=d3a8ce05fbc3';

// From the approach, the turf hides part of the rock face. Test once
// against the entire range of eye positions, then use a static prefix of
// the instance buffer. Outside this box the full island is always drawn.
const approach=new T.Box3(new T.Vector3(-11,6.95,9.3),new T.Vector3(-2.5,9.2,14.4));

function behindTurf({center,radius}){
  // Project the bounding box onto y=0. Each extremum occurs at a corner
  // of the eye box and of the pebble box. Inset the sixth-power rim by
  // .03 to stay inside the straight chords of the tessellated surface.
  const r=radius+.002;
  if(center.y+r>=0)return false;
  const {min,max}=approach;
  const near=-center.y-r,far=-center.y+r;
  for(const t of [near/(near+max.y),far/(far+min.y)]){
    const x=Math.max((1-t)*(center.x+r)+t*max.x,(1-t)*(r-center.x)-t*min.x);
    const z=Math.max((1-t)*(center.z+r)+t*max.z,(1-t)*(r-center.z)-t*min.z);
    if(x**6+z**6>2.51**6)return false;
  }
  return true;
}

// A cross section through an island. Each stratum shares the same uneven
// boundary with the next, including the overhang formed by the roots.
function earth(base){
  const rand=random(981);
  const surfaceRows=[
    [2.54,0,0xaccd54],[2.58,-.095,0x96bf39],[2.57,-.19,0x68852c],
    [2.48,-.258,0x4d5425],[2.44,-.33,0x53311e],[2.52,-.54,0xae6441],
    [2.34,-.88,0x85482a],[2.24,-1.02,0xc37840],[2.13,-1.25,0x8e4727],
    [1.84,-1.48,0x603329],[1.41,-1.72,0x4a2c2d],[0,-1.79,0x412328]
  ];
  const steps=96,pos=[],uv=[],colors=[],index=[],tint=new T.Color();
  // Sample the perimeter by angle. Normalising in the sixth power gives
  // a rounded square without stretching triangles at the middle of a side.
  const edge=a=>Math.hypot(Math.cos(a)**3,Math.sin(a)**3)**(-1/3);
  for(const [j,[size,height,color]] of surfaceRows.entries()){
    for(let i=0;i<steps;i++){
      const a=i/steps*tau;
      const rough=Math.min(1,-height*2.7);
      const r=size?size+rough*(.07*Math.sin(a*14)+.13*(rand()-.5)):0;
      pos.push(r*edge(a)*Math.cos(a),height+rough*(.13*Math.sin(a*9+height)+.14*(rand()-.5)),r*edge(a)*Math.sin(a));
      tint.setHex(color).multiplyScalar(.72+.46*rand()).toArray(colors,colors.length);
      uv.push(i*8/steps,-height*.65);
      if(j){
        const k=(j-1)*(steps+1)+i;
        index.push(k,k+1,k+steps+1,k+1,k+steps+2,k+steps+1);
      }
    }
    const start=j*(steps+1)*3;
    pos.push(...pos.slice(start,start+3));colors.push(...colors.slice(start,start+3));uv.push(8,-height*.65);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);geo.computeVertexNormals();
  const soil=surface('loam',0xffffff,.07,{vertexColors:true,flatShading:true,side:T.DoubleSide});
  base.add(new T.Mesh(geo,soil));
  // Cap the rim using the same profile.
  const path=new T.Shape();
  for(let i=0;i<=steps;i++)path[i?'lineTo':'moveTo'](pos[i*3],-pos[i*3+2]);
  const ground=new T.ShapeGeometry(path);
  const coords=ground.attributes.uv;
  for(let i=0;i<coords.count;i++)coords.setXY(i,.5+coords.getX(i)/5.5,.5+coords.getY(i)/5.5);
  const top=new T.Mesh(ground,new T.MeshStandardMaterial({map:textureMap('meadow-turf'),roughness:.925}));
  top.rotation.x=-Math.PI*.5;
  base.add(top);
  const pebbles=new T.InstancedMesh(flatShard(),surface('basalt',0xffffff,.017,{flatShading:true}),164);
  const p=new T.Object3D();
  pebbles.geometry.computeBoundingSphere();
  const bound=new T.Sphere(),eye=new T.Vector3();
  let front=0,back=pebbles.count;
  for(let i=0;i<pebbles.count;i++){
    const a=rand()*tau,h=rand()*1.34+.23;
    const r=2.41-.67*h*h*h/3;
    const s=.044+.29*rand()**2;
    p.position.set(r*edge(a)*Math.cos(a),-h,r*edge(a)*Math.sin(a));
    p.scale.set(s,s*(.42+.54*rand()),s*1.12);
    p.rotation.set(rand(),rand()*tau,rand());p.updateMatrix();
    bound.copy(pebbles.geometry.boundingSphere).applyMatrix4(p.matrix);
    const slot=behindTurf(bound)?--back:front++;
    pebbles.setMatrixAt(slot,p.matrix);
    pebbles.setColorAt(slot,tint.setHex(h<.38?0x83862c:i%3===0?0xc57946:0x814226));
  }
  base.add(pebbles);
  pebbles.computeBoundingSphere();
  return camera=>{
    base.worldToLocal(eye.copy(camera.position));
    pebbles.count=approach.containsPoint(eye)?front:pebbles.instanceMatrix.count;
  };
}

export function* meadow(base,packet){
  const cull=earth(base);
  const wind=yield* buildYard(base,packet);
  const p=new T.Object3D();
  const occlusion=new T.InstancedMesh(new T.PlaneGeometry(1,1),
    new T.MeshBasicMaterial({color:0x231828,alphaMap:halo(),transparent:true,opacity:.8,depthWrite:false}),9);
  base.add(occlusion);
  p.rotation.set(-Math.PI/2,0,-.55);
  for(let j=0;j<9;j++){
    p.scale.set(1.13,.53,1);p.position.set((j%3-1)*1.5+.17,.006,(Math.floor(j/3)-1)*1.5-.09);
    p.updateMatrix();occlusion.setMatrixAt(j,p.matrix);
  }
  return {wind,cull};
}
