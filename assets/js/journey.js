import * as T from '../vendor/three/three.module.min.js';
import { smooth, random } from './landscape.js?v=cfbde027c555';
import { flight, lens, tau, towerLead } from './flight.js?v=d3a8ce05fbc3';
import { fragments } from './fragments.js?v=6b96c9111972';
import { makeSky } from './sky.js?v=bb0a01ffeee9';
import { setVar } from './scroll.js?v=43d065ac1940';

// Tracer threads are helices in world space. A mote at eye level goes
// past the viewer just like a card, a tower column or a nail.
const vertex=`
  attribute vec4 grain;
  uniform float t,clock,density,strength;
  uniform vec3 startColor,endColor;
  varying vec4 tint;
  void main(){
    float z=grain.x*77.-58.;
    float spread=pow(grain.z,4.);
    float a=z*.18+grain.y*6.283+clock*.18;
    float r=2.+grain.w*.28+spread*10.;
    vec3 p=vec3(cos(a)*r,sin(a)*r*.77,z);
    p.x+=sin(clock*.26+z*.37);
    p.y+=cos(clock*.42+z*.41)*.53;
    vec4 v=modelViewMatrix*vec4(p,1.);
    float near=1./max(1.,-v.z);
    float wave=.62+.38*sin(grain.w*16.+clock*2.+z);
    vec3 c=mix(startColor,endColor,smoothstep(.22,.91,t+grain.w*.19));
    tint=vec4(mix(c,vec3(1.,.94,.72),grain.z*.86),strength*wave*(1.-smoothstep(10.,49.,-v.z)));
    gl_Position=projectionMatrix*v;
    gl_PointSize=density*min(26.,1.2+near*(5.+35.*pow(grain.w,7.)));
  }`;
const fragment=`
  varying vec4 tint;
  void main(){
    float r=2.*distance(gl_PointCoord,vec2(.5));
    gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(0.,1.,r)));
  }`;
const palette=[[0x61d6ff,0xff782e],[0xff952d,0xc17bff],[0xdf84ff,0xffdc5d],[0xfff587,0xff6224]];
// The eclipse line belongs just outside the far arch. The other lines
// sit in open sky, before the next scene rises into the foreground.
export const cues=[
  {start:.32,end:.67,share:.2},
  {start:.639,end:.756,share:.25},
  {start:.31,end:.65,share:.2},
  {start:.32,end:.68,share:.2}
];
// Z never animates. Group the additive tracers in one-unit slices so the
// GPU can skip everything behind the eye or past the shader's fade.
function tracers(geo,count){
  const rand=random(815),grains=new Float32Array(count*4);
  const offsets=new Uint16Array(78);
  const band=x=>Math.min(76,Math.floor(x*77));
  for(let i=0;i<count;i++){
    grains[4*i]=rand();
    grains[4*i+1]=i%3/3;
    grains[4*i+2]=rand();
    grains[4*i+3]=rand();
    offsets[band(grains[4*i])]++;
  }
  for(let i=1;i<offsets.length;i++)offsets[i]+=offsets[i-1];
  const order=new Uint16Array(count);
  for(let i=count-1;i>=0;i--)order[--offsets[band(grains[4*i])]]=i;
  geo.setIndex(new T.BufferAttribute(order,1));
  // The shader supplies positions. Only sorting needs a bounding sphere.
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,0,-19.5),43);
  geo.setAttribute('grain',new T.BufferAttribute(grains,4));
  const axis=new T.Vector3();
  return camera=>{
    axis.set(0,0,1).applyQuaternion(camera.quaternion);
    const eye=camera.position.dot(axis);
    // Include every possible X/Y excursion during sway and camera roll.
    const extra=13.3*Math.abs(axis.x)+10*Math.abs(axis.y)+.01;
    const start=Math.max(0,Math.floor(58+(eye-49-extra)/axis.z));
    const end=Math.min(77,Math.ceil(58+(eye+extra)/axis.z));
    geo.setDrawRange(offsets[start],offsets[end]-offsets[start]);
  };
}

// Layout stays on the page. A frame only needs the four camera positions
// and which passages have come close enough to prepare.
export function makeRoute(){
  let height;
  const passages=[...document.querySelectorAll('.passage')].map((el,i)=>({
    el,caption:el.firstElementChild,t:0,cue:el.firstElementChild?cues[i]:null
  }));
  function warm(index){passages[index].warmed=true}
  function measure(h,tower,rect=el=>el.getBoundingClientRect()){
    height=h;
    for(const [index,pass] of passages.entries()){
      const b=rect(pass.el);
      pass.bounds=b;
      pass.lead=index===1 && tower ? towerLead(tower,b,h) : 0;
      if(b.top<3.6*h && b.bottom>0)warm(index);
    }
  }
  function seek(lag=0){
    for(const pass of passages){
      const {top,height:length}=pass.bounds;
      Object.assign(pass,flight(top+lag,length,height,pass.lead,pass.cue));
      if(pass.cue){
        const fadeIn=smooth(0,.19,pass.read),fadeOut=smooth(.8,1,pass.read);
        setVar(pass.caption,'--voice',fadeIn-fadeOut);
        setVar(pass.caption.firstElementChild,'--drift',(1-fadeIn-fadeOut)*28+'px');
      }
    }
  }
  return {passages,measure,seek,warm};
}

export function makeJourney(low,preload,geometry){
  const sky=makeSky(preload,low,geometry),debris=fragments(low,preload,geometry);
  const passages=palette.map(colors=>({t:0,colors:colors.map(hex=>new T.Color(hex).convertLinearToSRGB())}));
  const geo=new T.BufferGeometry();
  const selectTracers=tracers(geo,low?3300:7850);
  const values={t:0,clock:0,density:1,strength:1,startColor:null,endColor:null};
  const u=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]));
  const mat=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
    uniforms:u,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  const cloud=new T.Points(geo,mat);
  cloud.frustumCulled=false;
  const scene=new T.Scene();
  scene.add(cloud);
  let current=-1,drawn=false;
  function sync(stops){
    current=-1;
    for(let i=0;i<stops.length;i++){
      const {t,warmed}=stops[i];
      passages[i].t=t;
      if(warmed)warm(i);
      if(t>0 && t<1)current=i;
    }
  }
  function warm(index){
    const pass=passages[index];
    if(pass.warmed)return;
    pass.warmed=true;
    if(!drawn){
      [u.startColor.value,u.endColor.value]=pass.colors;
      preload?.warm(scene,scene,()=>!drawn);
    }
    sky.warm(index,()=>pass.t===0);
    debris.warm(index);
  }
  function draw(renderer,{camera,now,px,py},ratio,aspect=camera.aspect){
    if(current<0)return;
    const {t,colors}=passages[current];
    const travel=smooth(.28,.92,t);
    const bend=Math.sin(tau*travel);
    const roll=[.24,-.25,.31,-.17][current]*bend;
    camera.aspect=aspect;
    lens(camera,58+12*Math.sin(travel*Math.PI)+(aspect<.8?13:0));
    camera.position.set(.56*bend+px*.83,.36*Math.sin(travel*tau*2)-py*.65,14-58*travel);
    camera.rotation.set(.035*bend,-.047*bend,roll);
    // At full opacity the solids can reject sky fragments at the far
    // plane. Retain the back-to-front order during both crossfades.
    const skyLast=debris.solid(current,t);
    if(!skyLast)sky.draw(renderer,camera,current,t,now,px,py,roll);
    const depthUsed=debris.draw(renderer,camera,current,t,now);
    if(skyLast)sky.draw(renderer,camera,current,t,now,px,py,roll);
    u.t.value=t;u.clock.value=now;
    u.strength.value=smooth(.096,.35,t)*(1-smooth(.79,.997,t));
    u.density.value=ratio;
    u.startColor.value=colors[0];u.endColor.value=colors[1];
    if(u.strength.value>0){
      drawn=true;
      selectTracers(camera);
      renderer.render(scene,camera);
    }
    return depthUsed;
  }
  return {passages,active:()=>current>=0,sync,draw,dispose(){
    mat.dispose();geo.dispose();debris.dispose();sky.dispose();
  }};
}
