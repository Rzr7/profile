import * as T from '../vendor/three/three.module.min.js';
import { random,smooth } from './landscape.js?v=cfbde027c555';
import { prop,paint,gate } from './props.js?v=4e456a9f8dcf';
import { flatShard,surface,textureMap } from './surfaces.js?v=2d6aee6d7273';
import { spiral,buildSpiral } from './spiral.js?v=e9369cf5f4b3';
import { complete,prepare } from './rendering.js?v=4c5a8b090fe6';
import { animated } from './motion.js?v=703994e881af';
import { unpack } from './buffers.js?v=18849951c44e';
import { cards as faces,starX } from './deck.js?v=41219ec14c6b';
import { mix,tau } from './flight.js?v=d3a8ce05fbc3';

const basic=color=>new T.MeshBasicMaterial({color});
const lit=color=>surface('forged',color,.011);
const box=new T.BoxGeometry();
function mesh(group,geometry,material,x,y,z){
  const obj=new T.Mesh(geometry,material);
  obj.position.set(x,y,z);
  group.add(obj);
  return obj;
}

// All the props stay in world space. A seed fixes the position of each
// object for the return journey. Only the small independent drift uses time.
function batch(group,geometry,material,count,pose){
  const obj=new T.InstancedMesh(geometry,material,count);
  const local=new T.Object3D();
  obj.frustumCulled=false;
  group.add(obj);
  for(let i=0;i<count;i++){
    pose(local,i);
    local.updateMatrix();
    obj.setMatrixAt(i,local.matrix);
  }
}

function observatory(group,rand,_index,low,geometry){
  const coil=spiral(group,geometry);
  const stones=Array.from({length:104},()=>[rand()*tau,5.22+rand()*12,10-rand()*54,.095+rand()**3*.84]);
  const asteroids=animated(group,flatShard(low?1:2),surface('basalt',0x93534b,.072,{flatShading:true}),
    new Float32Array(stones.flat()),`
      float a=seed.x;
      vec3 p=vec3(sin(a)*seed.y,cos(a)*seed.y+.31*sin(a+motionTime*.4),seed.z);
      return pose(p,vec3(a,i+motionTime*.15,seed.w+motionTime*.04),
        seed.w*vec3(1.,1.+sin(i*613.2)*.55,1.));
    `);
  return (time,t)=>{
    coil(time,t);
    asteroids(time);
  };
}

function contour(w,h,r){
  const c=new T.Shape();
  c.moveTo(-w+r,-h);c.lineTo(w-r,-h);c.quadraticCurveTo(w,-h,w,-h+r);
  c.lineTo(w,h-r);c.quadraticCurveTo(w,h,w-r,h);c.lineTo(-w+r,h);
  c.quadraticCurveTo(-w,h,-w,h-r);c.lineTo(-w,-h+r);c.quadraticCurveTo(-w,-h,-w+r,-h);
  return c;
}

// The atlas includes transparent gutters for the protruding metal corners
// and synergy chips. Put the side wall just inside the 230 x 320 opaque
// panel, while the two printed faces cover the full 240 x 336 sprite.
function cardStock(){
  const wall=new T.ExtrudeGeometry(contour(.95,1.319,.09),{
    depth:.028,bevelEnabled:false,curveSegments:5
  });
  wall.center();
  const front=new T.PlaneGeometry(2,2.8).toNonIndexed().translate(0,0,.014);
  const rear=front.clone().rotateY(Math.PI);
  const geo=new T.BufferGeometry();
  const {start,count}=wall.groups[1];
  for(const key of ['position','normal']){
    const edge=wall.attributes[key].array.subarray(start*3,(start+count)*3);
    geo.setAttribute(key,new T.Float32BufferAttribute([
      ...front.attributes[key].array,...rear.attributes[key].array,...edge
    ],3));
  }
  return geo;
}

// Use the shop artwork on both sides of the transition. The final star
// pulses on a 1.5 s cycle just as in CardLevelStarController.
function deck(group,rand,index,low){
  const count=low?40:76;
  const seeds=new Float32Array(count*4);
  const geo=cardStock();
  const cells=new Float32Array(count*4);
  for(let i=0;i<count;i++){
    const face=i%faces.length;
    const k=(i+rand())/count;
    seeds.set([(index===1?-15:7)-k*(index===1?32:53),
      k*9.5+Math.PI*(i%2)+(rand()-.5)*1.75,2.86+rand()**2*9,rand()-.5],i*4);
    cells.set([face%4*.25,face<4?.5:0,starX(faces[face])/240,.33+rand()**1.5*1.16],i*4);
  }
  geo.setAttribute('cell',new T.InstancedBufferAttribute(cells,4));
  const map=textureMap('duels');
  const size={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{cardSize:size,atlas:{value:map},back:{value:textureMap('duel-reverse')},
      star:{value:textureMap('duel-star')},pulse:{value:1}},
    vertexShader:`
      attribute vec4 cell;
      uniform float cardSize;
      varying vec3 coord;
      varying vec2 local;
      varying float glint,dim,side;
      void main(){
        vec4 v=modelViewMatrix*instanceMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*v;
        vec3 n=normalize(mat3(modelViewMatrix*instanceMatrix)*normal);
        glint=dot(n,normalize(vec3(.4,.7,1.)));
        side=normal.z;
        local=vec2(position.x*.5,position.y/2.8)+.5;
        coord=cell.xyz;
        dim=1.-.7*smoothstep(7.,32.,-v.z);
      }`,
    fragmentShader:`
      uniform sampler2D atlas,back,star;
      uniform float pulse;
      varying vec3 coord;
      varying vec2 local;
      varying float glint,dim,side;
      void main(){
        vec2 face=clamp(local,.002,.998);
        vec4 tex;
        if(abs(side)<.99){
          tex=vec4(vec3(.19,.20,.25)*(.81+.49*glint),1.);
        }else if(side<0.){
          tex=texture2D(back,vec2(1.-face.x,face.y));
        }else{
          tex=texture2D(atlas,coord.xy+face*vec2(.25,.5));
          // The atlas already includes the lit star. Tint only the original
          // sprite's silhouette, keeping the ribbon and nearby stars intact.
          vec2 uv=(face-vec2(coord.z,1.-148./336.))*vec2(240.,336.)/21.+.5;
          vec2 dx=dFdx(uv),dy=dFdy(uv);
          vec2 footprint=abs(dx)+abs(dy);
          if(all(lessThan(abs(uv-.5),vec2(.5)))){
            // Exclude the faint sprite shadow. Stop pulsing when the
            // projected star is too small to resolve its five points.
            float mask=smoothstep(.24,.9,textureGrad(star,uv,dx,dy).a);
            float detail=1.-smoothstep(.20,.60,max(footprint.x,footprint.y));
            tex.rgb=mix(tex.rgb,vec3(129.,145.,177.)/255.,mask*detail*(1.-pulse));
          }
        }
        if(tex.a<.5)discard;
        float shine=pow(max(0.,1.-abs(local.y-.39*local.x+glint*3.-2.)),12.);
        gl_FragColor=vec4(tex.rgb*dim+vec3(.17,.18,.22)*shine,1.);
      }`
  });
  const move=animated(group,geo,material,seeds,`
    float spin=seed.y+.34*sin(motionTime*.23+i)+phase*1.73;
    float tilt=seed.w;
    vec3 p=vec3(seed.z*cos(spin)*1.31,seed.z*sin(spin),seed.x);
    vec3 rot=vec3(tilt+.24*cos(i+motionTime*.36),
      tilt*1.38+sin(i+motionTime*.29)*.87+(gl_InstanceID%5==0?3.14159265:0.),
      tilt*1.72+.35*cos(spin));
    return pose(p,rot,vec3(cardSize*cell.w));
  `);
  return (time,t)=>{
    const arrival=index===1?smooth(.33,.52,t):smooth(.163,.308,t);
    const departure=index===1?smooth(.746,.89,t):smooth(.53,.85,t);
    size.value=arrival*(1-departure);
    move(time,t,size.value>0);
  };
}

// The empty opponent slot opens directly into the next landscape. Its
// metal brackets are the same four sprites used on the matching card.
function frameCard(group){
  const frame=new T.Group();
  group.add(frame);
  const border=contour(1.626,2.273,.175);
  border.holes.push(contour(1.552,2.199,.145));
  mesh(frame,new T.ExtrudeGeometry(border,{bevelSize:.017,bevelThickness:.024,
    bevelSegments:3,depth:.11}),lit(0x697189),0,0,0);
  const bevel=contour(1.58,2.227,.137);
  bevel.holes.push(contour(1.564,2.211,.125));
  mesh(frame,new T.ExtrudeGeometry(bevel,{bevelEnabled:false,depth:.126}),basic(0x91bdee),0,0,.013);
  const brackets=new T.MeshBasicMaterial({map:textureMap('duel-frame'),alphaTest:.08,side:T.DoubleSide});
  mesh(frame,new T.PlaneGeometry(3.4,4.76),brackets,0,0,.145);
  return (_time,t)=>{
    const focus=smooth(.08,.33,t);
    frame.position.set(1.55*(1-focus),.21*(1-focus),4);
    frame.rotation.z=-.22+.25*focus;
    frame.scale.setScalar(mix(.9,1.18,focus));
  };
}

function nails(group,rand,index,low){
  const count=low?128:248;
  const seeds=new Float32Array(count*4);
  for(let i=0;i<count;i++){
    const z=(index===2?-13:12)-rand()*48,x=2.3+rand()**1.5*17;
    seeds.set([i%2?x:-x,z,2.75+rand()**2*9,rand()-.5],4*i);
  }
  const nail=prop('nail').translate(0,.62,0);
  const move=animated(group,nail,paint(),seeds,`
    bool flip=${index===3?'gl_InstanceID%5<2':'false'};
    float tilt=flip?3.14159265+seed.w*.36:seed.w*.35+.046*cos(i+motionTime);
    return pose(vec3(seed.x,flip?6.1:-4.4,seed.y),vec3(0.,i,tilt),
      max(.000001,seed.z*phase)*vec3(1.7,1.,1.7));
  `);
  return (time,t)=>{
    const size=index===2?smooth(.44,.67,t):1;
    move(time,size,size>0);
  };
}

function crossing(group,rand){
  const frame=gate();
  frame.position.set(0,-4.47,-32);
  group.add(frame);
  frame.scale.setScalar(4.4);
  const steps=surface('oak',0xc9834d,.074), gold=lit(0xffcf72);
  const plank=new T.BoxGeometry(6.7,.28,1.52);
  // Align the grain along the length of the planks.
  const uv=plank.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getY(i)*.27,uv.getX(i)*3.8);
  batch(group,plank,steps,20,(p,j)=>{
    p.position.set(0,-4.57-.13*j,-32+j*1.68);
  });
  batch(group,box,gold,20,(p,j)=>{
    p.position.set(0,-4.42-.13*j,-31.27+j*1.68);
    p.scale.set(6.7,.041,.087);
  });
  batch(group,new T.CylinderGeometry(.095,.12,.064,8),lit(0x667380),80,(p,i)=>{
    const j=i>>2;
    p.position.set(i%2?-3.12:3.12,-4.42-.13*j,-32+j*1.68+(i%4<2?-.48:.48));
  });
  const badge=mesh(group,new T.PlaneGeometry(.247,.197),basic(0x482524),.765*4.4,-4.47+1.08*4.4,-32+4.4*.245);
  badge.scale.setScalar(4.4);
  const medallion=mesh(group,new T.CircleGeometry(.405,48),basic(0xffffff),badge.position.x,badge.position.y,badge.position.z+.008);
  medallion.material.map=textureMap('compass');
  const pages=Array.from({length:112},()=>[rand()*tau,2.05+9*rand(),-17-rand()*33,.28+rand()*.54]);
  const sheet=new T.PlaneGeometry(1,1.33,6,2);
  const xy=sheet.getAttribute('position');
  for(let i=0;i<xy.count;i++)xy.setZ(i,xy.getX(i)**2*.67);
  sheet.computeVertexNormals();
  const ivory=new T.MeshStandardMaterial({map:textureMap('folio'),side:T.DoubleSide,
    bumpMap:textureMap('hide'),bumpScale:.013,roughness:.95});
  return animated(group,sheet,ivory,new Float32Array(pages.flat()),`
    float a=seed.x,b=a+motionTime*.12+phase*2.1;
    return pose(vec3(seed.y*cos(b),seed.y*sin(b),seed.z),
      vec3(a+motionTime*.33,a+motionTime*.44,b),vec3(seed.w));
  `);
}

export function fragments(low,preload,worker){
  const scene=new T.Scene();
  const sun=new T.DirectionalLight(0xffe4bc,2.4);
  const rim=new T.DirectionalLight(0xffa45a,4.7);
  sun.position.set(-5,7,3);rim.position.set(3,3,-7);
  scene.add(sun,rim,new T.HemisphereLight(0xffebdd,0x8a78ac,1.04));
  const groups=new Map();
  let disposed=false;
  const appear=[.16,.33,.06,.22];
  // The card shader discards the gutters and always writes alpha 1.
  // Duel also has a translucent frame, which needs the sky behind it.
  function solid(index,t){
    if(index===1)return true;
    if(index===2 || t<appear[index]+.19 || t>.746)return false;
    const world=groups.get(index);
    if(!world)return false;
    for(const m of world.materials)if(m.map && !m.map.image)return false;
    return true;
  }
  function* assemble(index,packet){
    const group=new T.Group(),rand=random(329+index);
    const geometry=packet?unpack(packet):index===0?(yield* buildSpiral(low)):null;
    const builders=[[observatory],[deck],[deck,frameCard,nails],[nails,crossing]][index];
    const motions=[];
    for(const make of builders){
      yield;
      motions.push(make(group,rand,index,low,geometry));
    }
    const materials=new Set();
    group.traverse(o=>{
      if(!o.material)return;
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(!m.uniforms?.pulse)m.transparent=true;
        materials.add(m);
      }
    });
    group.visible=false;
    scene.add(group);
    const world={group,motions,materials,drawn:false};
    groups.set(index,world);
    preload?.warm(group,scene,()=>!world.drawn);
  }
  function warm(index){
    if(groups.has(index))return;
    groups.set(index,null);
    if(worker || (low && typeof requestAnimationFrame==='function')){
      const task=index===0 && worker?worker.request('spiral'):Promise.resolve(null);
      task.then(data=>!disposed && prepare(assemble(index,data),()=>disposed,preload?.budget,preload?.schedule)).catch(console.warn);
    }else complete(assemble(index));
  }
  function draw(renderer,camera,index,t,now){
    warm(index);
    const world=groups.get(index);
    if(!world)return;
    const {group,motions,materials}=world;
    const opacity=smooth(appear[index],appear[index]+.19,t)*(1-smooth(.746,.89,t));
    if(opacity<.001)return;
    world.drawn=true;
    group.visible=true;
    for(const pose of motions)pose(now,t);
    for(const m of materials){
      if(m.uniforms?.pulse)m.uniforms.pulse.value=.75+.25*Math.cos(now*tau/1.5);
      else {
        m.opacity=opacity;
        if(m.uniforms?.opacity)m.uniforms.opacity.value=opacity;
      }
    }
    renderer.render(scene,camera);
    group.visible=false;
    return true;
  }
  function dispose(){
    disposed=true;
    scene.traverse(o=>{
      o.geometry?.dispose();
      for(const m of Array.isArray(o.material)?o.material:[o.material])m?.dispose();
      if(o.isInstancedMesh)o.dispose();
    });
  }
  return {draw,solid,warm,dispose};
}
