import * as T from '../vendor/three/three.module.min.js';
import { random, smooth } from './landscape.js?v=cfbde027c555';
import { approach, halo } from './flight.js?v=d3a8ce05fbc3';
import { prop, paint } from './props.js?v=4e456a9f8dcf';
import { meadow } from './meadow.js?v=457a2554a6d1';
import { textureMap } from './surfaces.js?v=2d6aee6d7273';
export { buildTower } from './babel.js?v=68a9ba00667d';

const tau = 2 * Math.PI;
const unlit = color => new T.MeshBasicMaterial({color});
function studio(root,ground) {
  const sun=new T.DirectionalLight(0xffefd2,3.2);
  sun.position.set(-5,7,3);
  const edge=new T.DirectionalLight(0xff9a53,2.4);
  edge.position.set(1,2,-3);
  root.add(sun,edge,new T.HemisphereLight(0xfff8ec,ground,1.35));
}
// Span is measured at the centre of a square viewport.
function view(camera,span,distance,elevation){
  const height=span/Math.min(1,camera.aspect);
  camera.fov=T.MathUtils.radToDeg(2*Math.atan(height/(2*distance)));
  camera.position.set(0,distance*Math.sin(elevation),distance*Math.cos(elevation));
  camera.lookAt(0,0,0);
  camera.updateProjectionMatrix();
}

// Map short right-angle tracks directly onto the spherical shell. They
// rotate with the points, independently of the outer delivery orbits.
function circuit(globe){
  const rand=random(813);
  const path=[],indices=[];
  for(let i=0;i<176;i++){
    let theta=Math.floor(rand()*96)*tau/96,phi=Math.acos(2*rand()-1);
    const r=2.28+.07*rand();
    const project=()=>[r*Math.sin(phi)*Math.cos(theta),r*Math.cos(phi),r*Math.sin(phi)*Math.sin(theta)];
    path.push(...project());
    for(let k=0;k<8;k++){
      if(k<4 || k>5)theta+=tau/132;
      if(k>=4 && k<7)phi+=.029;
      const n=path.length/3;
      indices.push(n-1,n);
      path.push(...project());
    }
  }
  const traces=new T.LineSegments(new T.BufferGeometry().setIndex(indices).setAttribute('position',new T.Float32BufferAttribute(path,3)),
    new T.LineBasicMaterial({color:0x79d4ff,transparent:true,opacity:.26,depthWrite:false}));
  globe.add(traces);
  return traces;
}

// Combine the transmitter, split collectors and their contact strips in
// one geometry so all six can share a single draw call.
function transmitters(rings){
  const vertices=[],rgb=[],uv=[],tint=new T.Color();
  function component(g,color,x=0,y=0,z=0){
    const {position,uv:coord}=g.index?g.toNonIndexed().attributes:g.attributes;
    for(let i=0;i<position.count;i++){
      vertices.push(position.getX(i)+x,position.getY(i)+y,position.getZ(i)+z);
      tint.setHex(color).toArray(rgb,rgb.length);
      uv.push(coord.getX(i),coord.getY(i));
    }
  }
  component(new T.CylinderGeometry(.76,.89,1.26,8).rotateX(Math.PI/2),0x92c9ef);
  component(new T.TorusGeometry(.68,.16,6,16),0xffbd62,0,0,.68);
  component(new T.SphereGeometry(.52,10,7),0xff7c39,0,0,.74);
  component(new T.BoxGeometry(4,.145,.145),0xeab262);
  for(const s of [-1,1]){
    component(new T.BoxGeometry(1.39,1.24,.137),0x244776,s*1.83);
    for(let i=-2;i<=2;i++)component(new T.BoxGeometry(.046,1.24,.164),0x7ab5e9,1.83*s+i*.33);
    for(let i=-1;i<=1;i++)component(new T.BoxGeometry(1.39,.047,.165),0xacdcff,s*1.83,i*.55);
  }
  const geo=new T.BufferGeometry();
  for(const [key,data,size] of [['position',vertices,3],['color',rgb,3],['uv',uv,2]]){
    geo.setAttribute(key,new T.Float32BufferAttribute(data,size));
  }
  const satellites=new T.InstancedMesh(geo,new T.MeshBasicMaterial({vertexColors:true,map:textureMap('forged')}),6);
  satellites.frustumCulled=false;
  rings.add(satellites);
  return satellites;
}

export function* buildNetwork(root) {
  const rings=new T.Group();
  root.add(rings);
  const rand=random(72);
  const points=new Float32Array(6200*3);
  for(let i=0;i<6200;i++){
    if(i && i%2048===0)yield;
    const a=rand()*tau, b=Math.acos(2*rand()-1);
    const r=2.28+.11*Math.sin(12*a+8*b)*Math.cos(6*b)+rand()*.1;
    const radial=r*Math.sin(b);
    points[3*i]=radial*Math.cos(a);
    points[3*i+1]=r*Math.cos(b);
    points[3*i+2]=radial*Math.sin(a);
  }
  const globe=new T.Points(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(points,3)),
    new T.PointsMaterial({color:0x8cddff,size:.044,alphaMap:halo(),opacity:.66,transparent:true,depthWrite:false}));
  rings.add(globe);
  yield;
  const traces=circuit(globe);
  yield;
  const relays=transmitters(rings);
  // Bake each orbit's orientation once. The traced path has its own
  // opacity, while the other 23 circles share one indexed line buffer.
  const paths=[[],[]],routes=[];
  const dots=new T.InstancedMesh(new T.SphereGeometry(1,12,8),unlit(0xa6e9ff),18);
  dots.frustumCulled=false;
  rings.add(dots);
  for(let i=0;i<24;i++){
    if(i%8===0)yield;
    const q=new T.Quaternion().setFromEuler(new T.Euler(.34+.68*rand(),.5*rand()-.25,i*tau/24));
    const r=2.34+rand()*.55;
    const orbit=new T.EllipseCurve(0,0,r,r,0,tau);
    for(const p of orbit.getPoints(144))paths[i?1:0].push(new T.Vector3(p.x,p.y,0).applyQuaternion(q));
    let trail;
    if(i%4===0){
      trail=new T.Line(new T.BufferGeometry().setFromPoints(Array.from({length:22},(_,j)=>orbit.getPoint(j/320))),
        new T.LineBasicMaterial({color:0xff7c39,transparent:true}));
      rings.add(trail);
    }
    routes.push({q,r,trail,speed:.28+rand()*.7});
  }
  const lines=paths.map((points,i)=>{
    const g=new T.BufferGeometry().setFromPoints(points),indices=[];
    for(let k=1;k<points.length;k++)if(k%145)indices.push(k-1,k);
    g.setIndex(indices);
    const material=new T.LineBasicMaterial({color:i?0x78cdff:0xff844a,transparent:true,depthWrite:false});
    rings.add(new T.LineSegments(g,material));
    return material;
  });
  const marker=new T.Object3D();
  const axis=new T.Vector3(0,0,1);
  let focus=0;
  return ({camera,now,px,py,offset,trace,dt,depart=1,exit=0})=>{
    view(camera,6.9,12,0);
    const formed=smooth(.24,.63,depart);
    const dive=smooth(.16,.62,exit);
    const handoff=1-smooth(.22,.385,exit);
    rings.visible=handoff>0;
    camera.position.z=12+27*(1-formed)-17*dive;
    camera.rotation.z=.55*Math.sin(dive*Math.PI);
    rings.scale.setScalar(.78+.22*formed);
    focus+=(Number(trace)-focus)*(1-Math.exp(-7*dt));
    globe.rotation.y=now*.14;
    globe.material.opacity=(.58-.42*focus)*formed*handoff;
    traces.material.opacity=globe.material.opacity*.44;
    rings.rotation.set(py*.6+offset,px*.7,offset*1.6+now*.026);
    if(!rings.visible)return;
    const alpha=formed*handoff;
    lines[0].opacity=alpha*.75;
    lines[1].opacity=alpha*(.26*(1-focus*.93)+.32*dive);
    let dot=0;
    routes.forEach(({q,r,trail,speed},i)=>{
      const angle=now*speed+i*7.1;
      marker.position.set(Math.cos(angle)*r,Math.sin(angle)*r,0).applyQuaternion(q);
      if(trail){
        const active=i===0;
        marker.rotation.set(.44*Math.cos(angle),.47*Math.sin(angle),angle+i*tau/24);
        marker.scale.setScalar(alpha*(active?(.065+.065*focus)*.94:.037*(1-focus)*1.28));
        marker.updateMatrix();
        relays.setMatrixAt(i/4,marker.matrix);
        trail.quaternion.setFromAxisAngle(axis,angle-.4).premultiply(q);
        trail.material.opacity=alpha*(active?1:.64*(1-focus));
      }else{
        marker.quaternion.copy(q);
        marker.scale.setScalar(alpha*.037*(1-focus));
        marker.updateMatrix();
        dots.setMatrixAt(dot++,marker.matrix);
      }
    });
    dots.instanceMatrix.needsUpdate=relays.instanceMatrix.needsUpdate=true;
  };
}

// Attach the dissolve to the model so the flecks turn with the hammer.
// The remaining surface keeps its regular lighting and writes solid depth.
function hammerFinish(material){
  const dissolve={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.dissolve=dissolve;
    shader.vertexShader='varying vec3 hammerPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n hammerPoint=position;');
    shader.fragmentShader='varying vec3 hammerPoint;\nuniform float dissolve;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        if(dissolve>0.){
          vec3 grain=fract(floor(hammerPoint*68.)*vec3(.1031,.1030,.0973));
          grain+=dot(grain,grain.yzx+33.33);
          float fleck=fract((grain.x+grain.y)*grain.z);
          float edge=.085+hammerPoint.y+.38*hammerPoint.x+.29*fleck-1.14*dissolve;
          if(edge<0.) discard;
          outgoingLight=mix(vec3(2.4,.91,.16),outgoingLight,smoothstep(0.,.12,edge));
        }
        #include <opaque_fragment>
      `);
  };
  return dissolve;
}

export function* buildField(root,packet){
  studio(root,0xc0ad85);
  const rand=random(721);
  const base=new T.Group();
  root.add(base);
  base.position.y=-1;
  const island=new T.Group();
  base.add(island);
  const {wind,cull}=yield* meadow(island,packet);
  yield;
  const temp=new T.Object3D();
  const nailsMesh=new T.InstancedMesh(prop('nail'),paint(),9);
  nailsMesh.frustumCulled=false;
  base.add(nailsMesh);
  const spots=[4,3,6,7,8,5,2,1,0].map((n,i)=>({
    x:(n%3-1)*1.5,z:(Math.floor(n/3)-1)*1.5,bend:(i%2?-1:1)*(.18+.28*rand())
  }));
  let lastCount=-1,lastDepth=-1;
  function pose(i,depth){
    const {x,z,bend}=spots[i];
    temp.position.set(x,1.31-depth*1.15,z);
    temp.rotation.set(0,bend<0?Math.PI:0,-bend*.22*(1-depth));
    temp.scale.set(5.2,2.4,5.2);
    temp.updateMatrix();
    nailsMesh.setMatrixAt(i,temp.matrix);
  }
  // The strike face of the exported hammer is at x=.22, y=.7.
  const model=prop('hammer').translate(-.22,-.7,0).rotateZ(-Math.PI/2).rotateY(Math.PI);
  const hammer=new T.Mesh(model,paint());
  hammer.name='hammer';
  const dissolve=hammerFinish(hammer.material);
  hammer.scale.setScalar(3.55);
  base.add(hammer);
  const chips=new T.InstancedMesh(new T.BoxGeometry(.055,.17,.055),unlit(0xffc634),16);
  const aisle=new T.Vector3();
  base.add(chips);
  chips.frustumCulled=false;
  const update=({camera,px,py,now,offset,nails,strike,exit=0})=>{
    const arrival=smooth(.82,.13,offset);
    const level=smooth(.04,.31,exit);
    view(camera,7.15+2.3*arrival,16,.47+py*.22);
    root.position.y=-1.05*(1-arrival)*(1-level);
    base.rotation.y=(.54+px*.5+offset*.62)*(1-level);
    const distance=approach(exit,.09,.63,16,5)-smooth(.38,.62,exit)*3;
    camera.position.lerp(aisle.set(.73,-.22,distance),level);
    camera.rotation.x*=1-level;
    wind(now,level===1?camera.position.z:Infinity);
    camera.rotation.z=-.115*Math.sin(level*Math.PI);
    const t=nails ? now-strike : 2;
    const down=smooth(.13,.25,t);
    const last=nails===spots.length;
    const flight=last?smooth(.25,1.52,t):0;
    const lift=last ? .45*smooth(.25,.58,t)+.55*flight : smooth(.25,.55,t);
    const travel=last?0:smooth(.36,.84,t);
    const from=spots[Math.max(0,nails-1)],to=spots[nails%9];
    const x=T.MathUtils.lerp(from.x,to.x,travel),z=T.MathUtils.lerp(from.z,to.z,travel);
    const up=1-down+lift;
    const y=.19+(1-down)*1.16+up*(1.12+.11*Math.sin(now*2))+lift*1.16;
    hammer.position.set(x+up*.13+.72*flight,y+3.45*flight,z+.56*flight);
    const tilt=up*(.34+Math.sin(now*1.25)*.056)+.24*Math.sin(smooth(0,.15,t)*Math.PI);
    hammer.rotation.set(0,-.57*flight,tilt+.4*flight);
    dissolve.value=last?smooth(.51,1.38,t):0;
    hammer.visible=dissolve.value<1;
    if(nails!==lastCount || down!==lastDepth){
      for(let i=0;i<spots.length;i++)pose(i,i<nails-1?1:i===nails-1?down:0);
      nailsMesh.instanceMatrix.needsUpdate=true;
      lastCount=nails;
      lastDepth=down;
    }
    const burst=(t-.2)*2.1;
    chips.visible=burst>0&&burst<1;
    if(chips.visible){
      for(let j=0;j<chips.count;j++){
        const a=tau*j/chips.count;
        temp.position.set(from.x+burst*Math.sin(a),.18+burst*(4.4-4.3*burst),from.z+burst*Math.cos(a));
        temp.rotation.set(a,burst*7,a+burst);
        temp.scale.setScalar(1-burst);
        temp.updateMatrix();chips.setMatrixAt(j,temp.matrix);
      }
      temp.scale.setScalar(1);
      chips.instanceMatrix.needsUpdate=true;
    }
  };
  update.cull=cull;
  return update;
}
