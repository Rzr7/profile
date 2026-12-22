import * as T from '../vendor/three/three.module.min.js';
import {modelBytes,packInstances,instances} from './buffers.js?v=18849951c44e';
import meshes from '../art/plants.js?v=278a084c77ee';
import yard from '../art/yard.js?v=205208803ab1';
import {textureMap} from './surfaces.js?v=2d6aee6d7273';

// MeadowPalette slots retain the original LOD, face normals, UVs and pigments.
// Normalize at the root used by PrepareTurf so instances take heights in metres.
function plantGeometry(slot){
  const [,count,encoded]=meshes[slot];
  const bytes=modelBytes(encoded);
  const data=new DataView(bytes.buffer);
  const position=new Float32Array(count*3),normal=new Int8Array(count*3);
  const uv=slot<9 && new Uint16Array(count*2);
  const pigment=slot>=9 && new Uint8Array(count*3);
  for(let i=0;i<count;i++){
    const at=i*13;
    for(let k=0;k<3;k++){
      position[i*3+k]=data.getInt16(at+k*2,true)*.0001;
      normal[i*3+k]=data.getInt8(at+6+k);
      if(slot>=9)pigment[i*3+k]=bytes[at+9+k];
    }
    if(slot<9){
      uv[i*2]=data.getUint16(at+9,true);
      uv[i*2+1]=data.getUint16(at+11,true);
    }
  }
  const geometry=new T.BufferGeometry();
  const p=new T.BufferAttribute(position,3);
  geometry.setAttribute('position',p);
  geometry.setAttribute('normal',new T.BufferAttribute(normal,3,true));
  if(uv)geometry.setAttribute('uv',new T.BufferAttribute(uv,2,true));
  if(pigment)geometry.setAttribute('pigment',new T.BufferAttribute(pigment,3,true));
  geometry.setIndex(new T.BufferAttribute(new Uint16Array(bytes.buffer.slice(count*13)),1));
  const bounds=new T.Box3().setFromBufferAttribute(p);
  const height=bounds.max.y-bounds.min.y;
  const pivot=slot<9?bounds.getCenter(new T.Vector3()):new T.Vector3();
  for(let i=0;i<count;i++){
    let x=(p.getX(i)-pivot.x)/height,z=(p.getZ(i)-pivot.z)/height;
    let y=(p.getY(i)-bounds.min.y)/height;
    if(slot===5){
      // The game's cutout shader fans the three strips away from the stem.
      const lean=.16+.31*y;
      const u=x,v=z;
      x=(.76*u+(u*u-v*v)*lean)*1.05;
      z=(.76*v-2*u*v*lean)*1.05;
      y-=.12;
    }
    p.setXYZ(i,x,y,z);
  }
  return geometry;
}

// MeadowBlades.shader, evaluated at the close-up distance used on the site.
// Unity's positive Z points away from the viewer, Three's points towards it.
const vertex=`
  uniform vec4 wind;
  uniform vec3 localSun;
  attribute vec4 breeze;
  attribute float rootWarmth;
  uniform vec2 centre;
  uniform sampler2D atlas;
  attribute vec3 pigment;
  varying vec2 tex;
  varying vec3 tint;
  void main(){
    // Meadow instances only rotate about Y and use uniform scale.
    mat2 axes=mat2(instanceMatrix[0].xz,instanceMatrix[2].xz);
    vec3 p=instanceMatrix[3].xyz;
    p.xz+=axes*position.xz;
    p.y+=instanceMatrix[1].y*position.y;
    vec2 root=centre+instanceMatrix[3].xz*vec2(1.,-1.);
    float tip=position.y;
    #ifdef CUTOUT
      tip+=.12;
    #endif
    tip=clamp(tip,0.,1.);
    #ifndef LIT_FLOWER
      float sway=dot(breeze,wind);
      p.xz+=vec2(.18,-.07)*sway*(p.y-instanceMatrix[3].y)*tip;
    #endif
    // All plants share the same rigid island. Transform the light once
    // for the whole field and leave the instanced normals in local space.
    vec3 n;
    n.xz=axes*normal.xz;
    n.y=instanceMatrix[1].y*normal.y;
    float facing=dot(normalize(n),localSun);
    tex=uv;
    #ifdef PIGMENT
      tint=pigment*(.84+.36*facing);
    #elif defined(LIT_FLOWER)
      tint=texture2D(atlas,uv).rgb*(.5+max(0.,facing));
    #elif defined(BLOOM)
      vec3 petal=texture2D(atlas,uv).rgb;
      vec2 landscape=root+18.*sin(.055*root.yx+.4);
      vec3 summer=mix(vec3(1.,.70,.24),vec3(.63,.39,.91),smoothstep(0.,1.,landscape.x/30.));
      summer=mix(summer,vec3(.99,.16,.065),smoothstep(0.,1.,-landscape.y/30.));
      vec3 bloom=mix(petal,summer,.57+.25*sin(dot(landscape,vec2(.51,.21))));
      float light=(.73+.31*facing)*mix(.55,1.,smoothstep(0.,.82,tip));
      tint=light*(petal.r>.72?bloom:petal*vec3(.39,.34,.28));
    #else
      float warmth=rootWarmth+.18*cos(dot(centre+p.xz*vec2(1.,-1.),vec2(-5.3,6.7)));
      tint=mix(vec3(.05,.115,.022),mix(vec3(.085,.19,.018),vec3(.29,.365,.055),warmth),tip);
      #ifndef CUTOUT
        tint*=.84+.36*facing;
      #endif
    #endif
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const fragment=`
  uniform sampler2D atlas;
  varying vec2 tex;
  varying vec3 tint;
  void main(){
    #ifdef CUTOUT
      if(texture2D(atlas,tex).a<.43)discard;
    #endif
    gl_FragColor=vec4(tint,1.);
    #include <colorspace_fragment>
  }`;

// The transferable part has no texture or DOM dependencies. The same
// generator runs incrementally when module workers are unavailable.
export function* yardGeometry(){
  const local=new T.Object3D(),groups=[];
  const [cx,cz]=yard.centre;
  for(let slot=0;slot<meshes.length;slot++){
    if(!meshes[slot])continue;
    const roots=yard.plants.filter(([id])=>id===slot);
    if(!roots.length)continue;
    yield;
    const kind=slot<3?'BLADE':slot<5?'LIT_FLOWER':slot===5?'CUTOUT':slot<9?'BLOOM':'PIGMENT';
    const geo=plantGeometry(slot);
    // Maximal extent towards -Z, including peak wind at the tip. Use
    // the same bound at every yaw so no plant disappears mid-sway.
    const pos=geo.attributes.position;
    let reach=0;
    for(let i=0;i<pos.count;i++){
      reach=Math.max(reach,Math.hypot(pos.getX(i),pos.getZ(i))+.07*1.4*Math.abs(pos.getY(i)));
    }
    const edge=plant=>plant[2]-reach*plant[3];
    roots.sort((a,b)=>edge(a)-edge(b));
    const depths=Float32Array.from(roots,edge);
    const matrices=new Float32Array(roots.length*16);
    const warmth=kind==='BLADE'||kind==='CUTOUT'?new Float32Array(roots.length):null;
    const breeze=kind==='LIT_FLOWER'?null:new Float32Array(roots.length*4);
    roots.forEach(([,x,z,height,yaw],i)=>{
      local.position.set(x,slot===5?-.002:-.004,z);
      local.rotation.y=yaw;local.scale.setScalar(height);local.updateMatrix();
      local.matrix.toArray(matrices,16*i);
      const phase=(cx+x)*.94+(cz-z)*.46;
      if(breeze){
        breeze[4*i]=Math.sin(phase*2.3);
        breeze[4*i+1]=Math.cos(phase*2.3);
        breeze[4*i+2]=.4*Math.sin(phase*5.2);
        breeze[4*i+3]=.4*Math.cos(phase*5.2);
      }
      if(warmth)warmth[i]=.5+.32*Math.sin(phase*2.7);
    });
    groups.push({slot,kind,breeze,warmth,depths,batch:packInstances(geo,matrices)});
  }
  return groups;
}

export function* buildYard(base,packet){
  const wind={value:new T.Vector4(1,0,1,0)},centre={value:new T.Vector2(...yard.centre)};
  const sunlight=new T.Vector3(-5,7,3).normalize();
  const localSun={value:sunlight.clone()},inverse=new T.Quaternion();
  const materials=new Map(),rows=[];
  for(const {slot,kind,breeze,warmth,depths,batch:data} of packet || (yield* yardGeometry())){
    yield;
    if(!materials.has(kind)){
      const atlas=slot===5?textureMap('undergrowth'):slot>=3&&slot<9?textureMap('flowers'):null;
      const mat=new T.ShaderMaterial({
        defines:{[kind]:1},vertexShader:vertex,fragmentShader:fragment,
        uniforms:{wind,centre,localSun,atlas:{value:atlas}}
      });
      materials.set(kind,mat);
    }
    const batch=instances(data,materials.get(kind));
    batch.geometry.name=meshes[slot][0];
    if(breeze)batch.geometry.setAttribute('breeze',new T.InstancedBufferAttribute(breeze,4));
    if(warmth)batch.geometry.setAttribute('rootWarmth',new T.InstancedBufferAttribute(warmth,1));
    base.add(batch);
    rows.push({batch,depths});
  }
  let previous=Infinity;
  return (now,cameraZ=Infinity)=>{
    // Once the camera is level, entire rows can pass behind the eye.
    // Rewind with the same immutable buffers, including large jumps.
    if(cameraZ!==previous){
      previous=cameraZ;
      for(const {batch,depths} of rows){
        let lo=0,hi=depths.length;
        while(lo<hi){
          const mid=(lo+hi)>>1;
          if(depths[mid]<=cameraZ+.001)lo=mid+1;
          else hi=mid;
        }
        batch.count=lo;
        batch.visible=lo>0;
      }
    }
    localSun.value.copy(sunlight).applyQuaternion(base.getWorldQuaternion(inverse).invert());
    wind.value.set(Math.cos(now*2.1),-Math.sin(now*2.1),Math.cos(now*3.4),-Math.sin(now*3.4));
  };
}
