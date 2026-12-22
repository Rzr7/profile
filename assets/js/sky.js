import * as T from '../vendor/three/three.module.min.js';
import { smooth } from './landscape.js?v=cfbde027c555';
import { loadMap } from './surfaces.js?v=2d6aee6d7273';

const vertex=`
  varying vec2 uv0,p,light,q;
  uniform float t,aspect,roll;
  uniform vec2 drift;
  void main(){
    // Clip only fully transparent rows, keeping the fade in screen UVs.
    float bottom=max(0.,(t-.725)*2.56-.075);
    float top=min(1.,.345+2.42*t);
    uv0=vec2(uv.x,mix(bottom,top,uv.y));
    // These are affine screen coordinates. Interpolate them over the
    // two triangles instead of rotating and offsetting every fragment.
    p=(uv0-.5)*vec2(aspect,1.);
    p=mat2(cos(roll),-sin(roll),sin(roll),cos(roll))*p+drift;
    light=p-vec2(.055*cos(t*5.),.047+.036*sin(t*7.));
    q=vec2(p.x/max(3.05,aspect*1.28),p.y+.105)*(1.13-.27*t)+.5;
    gl_Position=vec4(uv0*2.-1.,1.,1.);
  }`;

const noise=`
  float hash(vec2 p){
    vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  #ifdef SKY_LATTICE
    uniform sampler2D lattice;
  #endif
  float noise(vec2 p){
    vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
    #ifdef SKY_LATTICE
      return texture2D(lattice,(i+u+vec2(64.5,128.5))/vec2(128.,512.)).r;
    #else
      return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
        mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);
    #endif
  }
  float veil(vec2 p){
    return noise(p)*.52+noise(p*2.15)*.27+noise(p*4.43)*.14+noise(p*9.38)*.07;
  }
`;

// A billowing edge, a flat underside, and streaks of mist lit from
// above-left. Sample towards the sun for self-shadowing in the folds.
const cumulus=`
  varying vec2 uv0;
  uniform float clock, alpha, seed;
  ${noise}
  float density(vec2 p){
    vec2 q=p*vec2(1.,1.24);
    float d=.38-length(q-vec2(.13,.01));
    d=max(d,.27-length(q-vec2(-.26,-.04)));
    d=max(d,.21-length(q-vec2(-.57,-.14)));
    d=max(d,.26-length(q-vec2(.5,-.05)));
    d=max(d,.20-length(q-vec2(.74,-.155)));
    d=max(d,.137-length((q+vec2(.04,.205))*vec2(.119,1.)));
    float billows=veil(q*6.+vec2(seed-clock*.014,seed+clock*.033));
    d+=.36*(billows-.5)+.086*(noise(p*53.)-.5);
    float base=veil(p*vec2(3.2,24.)+seed);
    return min(d,.355+q.y+.22*(base-.5));
  }
  void main(){
    vec2 p=(uv0-.5)*vec2(3.1,1.16);
    float d=density(p);
    float opacity=smoothstep(-.084,.097,d);
    float tail=1.-smoothstep(.0,.19,abs(p.y+.247));
    if(tail>opacity){
      float mist=veil(p*vec2(3.,27.)-vec2(clock*.013,seed));
      opacity=max(opacity,tail*smoothstep(.35,.76,mist));
    }
    opacity*=1.-smoothstep(1.02,1.51,abs(p.x));
    if(opacity==0.){gl_FragColor=vec4(0.);return;}
    float rim=clamp(.5+(d-density(p+vec2(-.065,.083)))*3.1+p.y*.85,0.,1.);
    vec3 col=mix(vec3(.215,.407,.442),vec3(.69,.844,.815),smoothstep(.04,.58,rim));
    col=mix(col,vec3(1.,.992,.886),smoothstep(.47,.95,rim));
    col+=.048*(hash(gl_FragCoord.xy)-.5);
    gl_FragColor=vec4(col,alpha*opacity);
  }`;

// Put the banks either side of the wall so its outline cuts through the
// mist. Depth testing and the scene camera handle occlusion and parallax.
export function cloudBanks(root){
  const plane=new T.PlaneGeometry(1,1);
  const banks=[
    [2.67,2.29,1.86,3.98,1.56,.95],
    [-3.34,1.31,-.85,3.4,1.19,.87],
    [-3.14,-1.75,2.78,2.82,.54,.56]
  ].map(([x,y,z,w,h,opacity],i)=>{
    const uniforms={clock:{value:0},alpha:{value:0},seed:{value:i*37.17}};
    const mesh=new T.Mesh(plane,new T.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,
      vertexShader:`varying vec2 uv0;
        void main(){
          uv0=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:cumulus
    }));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,1);
    root.add(mesh);
    return {mesh,uniforms,x,opacity};
  });
  return (time,exit,gap)=>{
    const fade=(1-smooth(.015,.149,exit))*(1-.65*gap);
    banks.forEach(({mesh,uniforms,x,opacity},i)=>{
      mesh.visible=fade>0;
      mesh.position.x=x+.158*Math.sin(time*.13+i*2)+Math.sign(x)*exit*6;
      uniforms.clock.value=time;
      uniforms.alpha.value=opacity*fade;
    });
  };
}

const fragment=`
  varying vec2 uv0,p,light,q;
  uniform sampler2D hills;
  uniform vec3 zenith, horizon, air, sun;
  uniform float t, eclipse, haze, fade, clock;

  ${noise}
  void main(){
    float size=.073+.174*smoothstep(.33,.9,t);
    float d=length(light);
    float grain=hash(gl_FragCoord.xy)-.5;

    // Beyond the shoreline the reflection fully covers the hills. Take
    // derivatives before diverging so mip selection at the edge is stable.
    vec2 dx=dFdx(q),dy=dFdy(q);
    float lake=max(0.,-p.y-.155);
    vec4 mountains=vec4(0.);
    if(lake<.115)mountains=textureGrad(hills,q,dx,dy);
    vec3 col=mountains.rgb;
    if(lake<.115 && mountains.a<1.){
      // High cirrus clouds and shafts of light from behind the disc.
      vec2 high=p*vec2(2.8,15.)*(1.15-.48*t)+vec2(clock*.013,19.-t);
      float fog=veil(high);
      // Only the thin rim needs both sky and sun.
      if(d>size-.002){
        float shaft=noise(light/max(d,.00001)*26.+clock*.031);
        float a=clamp(.07+1.23*abs(p.y+.03)+.22*abs(p.x),0.,1.);
        col=mix(horizon,zenith,smoothstep(.02,.84,a));
        col=mix(col,air,.36*smoothstep(.38,.93,fog)*smoothstep(-.09,.36,p.y));
        col+=air*(.34+.32*shaft)*exp(-4.9*max(0.,d-size));
        col+=vec3(1.,.51,.19)*exp(-42.*abs(d-size))*.88;
        col+=vec3(1.,.91,.54)*exp(-198.*abs(d-size));
      }
      if(d<size){
        vec3 disc=mix(sun,vec3(.99,.48,.21),.55*clamp(light.y/size,0.,1.)*(1.-eclipse));
        disc+=.14*air*(.3+fog)*smoothstep(.85,1.,d/size);
        col=mix(col,disc,1.-smoothstep(size-.002,size,d));
      }
      col+=vec3(1.,.86,.64)*.23*smoothstep(.5,.91,fog)*exp(-10.*abs(p.y-.05));
      col=mix(col,mountains.rgb,mountains.a);
    }
    // A reflected sky, broken into long horizontal strokes below the peaks.
    if(lake>0.){
      float streak=noise(vec2(p.x*24.,log(1.+lake*18.)*164.-t*22.-clock*.36));
      vec3 water=mix(horizon,zenith,.52+lake*1.25);
      water+=air*(.18+.86*streak*streak)*exp(-abs(light.x+streak*.09-.05)*9.);
      water+=.06*streak;
      col=mix(col,water,smoothstep(0.,.115,lake));
    }
    col=mix(col,horizon,.31*exp(-abs(p.y+.147)*21.));
    float vignette=smoothstep(.25,1.04,length((uv0-.5)*vec2(1.37,1.15)));
    col*=1.-vignette*.75;
    col+=.037*grain+haze*vec3(1.,.66,.35)*exp(-d*5.);
    float shoreline=smoothstep(-.04,.22,uv0.y+.03-(t-.725)*2.56);
    float departure=1.-smoothstep(.07,.34,uv0.y-2.42*t);
    gl_FragColor=vec4(col,fade*shoreline*departure);
  }`;

const palettes=[
  ['dawn',0x050e2a,0xff7840,0xffbc5b,0xfffec1],
  ['eclipse',0x13092e,0x923998,0xff9358,0x1e0f2a],
  ['meadow',0x30214f,0xffb354,0xffdf83,0xfffbc3],
  ['paper',0x392239,0xffb477,0xffc475,0xff5523]
];

// One shared grid for the four skies. Store just the hash at integer
// coordinates. Filtering interpolates the same four neighbours per octave,
// leaving the drift, reflections and screen-space grain live at full size.
export function noiseLattice(){
  const data=new Uint8Array(128*512);
  // Mirror the shader's float precision for the lattice hash.
  const f=Math.fround,fract=x=>x-Math.floor(x);
  const sx=f(.1031),sy=f(.1030),sz=f(.0973),k=f(33.33);
  for(let i=0;i<data.length;i++){
    const x=i%128-64,y=Math.floor(i/128)-128;
    const a=fract(f(x*sx)),b=fract(f(y*sy)),c=fract(f(x*sz));
    const ab=f(a*f(b+k)),bc=f(b*f(c+k)),ca=f(c*f(a+k));
    const d=f(f(ab+bc)+ca);
    const sum=f(f(a+d)+f(b+d));
    data[i]=Math.round(255*fract(f(sum*f(c+d))));
  }
  return data;
}

function noiseGrid(data=noiseLattice()){
  const map=new T.DataTexture(data,128,512,T.RedFormat);
  map.minFilter=map.magFilter=T.LinearFilter;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

// Sky textures use display space, like the CSS colours on either side.
export function makeSky(preload,low,worker){
  let lattice;
  // Request the integer samples before the first sky is needed. A deep
  // link can still generate them immediately if the worker has not run.
  if(low && worker)worker.request('lattice').then(data=>{lattice=data});
  const scene=new T.Scene();
  const values={aspect:1,t:0,fade:0,clock:0,haze:0,eclipse:0,roll:0,
    drift:new T.Vector2(),zenith:null,horizon:null,air:null,sun:null,hills:null,lattice:null};
  const u=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]));
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    defines:low?{SKY_LATTICE:1}:{},
    vertexShader:vertex,fragmentShader:fragment,uniforms:u,transparent:true,depthWrite:false
  }));
  sky.frustumCulled=false;
  scene.add(sky);
  const worlds=palettes.map(([name,...colors])=>({
    url:new URL('../art/'+name+'.webp',import.meta.url).href,
    colors:colors.map(x=>new T.Color(x).convertLinearToSRGB())
  }));
  let drawn=false;
  function warm(index,hidden){
    const world=worlds[index];
    if(world && !world.map){
      if(low && !u.lattice.value)u.lattice.value=noiseGrid(lattice??undefined);
      world.map=loadMap(world.url,map=>preload?.texture(map,hidden));
      if(!drawn){
        [u.zenith.value,u.horizon.value,u.air.value,u.sun.value]=world.colors;
        u.hills.value=world.map;
        preload?.warm(scene,scene,()=>!drawn);
      }
    }
  }
  function draw(renderer,camera,index,t,now,px,py,roll){
    if(t<=.055 || t>=.981)return;
    const world=worlds[index];
    warm(index);
    u.hills.value=world.map;
    [u.zenith.value,u.horizon.value,u.air.value,u.sun.value]=world.colors;
    u.aspect.value=camera.aspect;
    u.t.value=t;u.clock.value=now;
    u.roll.value=roll*.54;
    u.drift.value.set(px*.044+.055*Math.sin(t*7.),py*.026+.042*Math.cos(t*9.));
    u.haze.value=.17*Math.exp(-Math.abs(t-.66)*15.);
    u.fade.value=smooth(.055,.327,t)*(1-smooth(.73,.981,t));
    // Both vertical ramps are 1 across the whole viewport in this span.
    sky.material.blending=t>=.385 && t<=.65?T.NoBlending:T.NormalBlending;
    u.eclipse.value=index===1?1:0;
    drawn=true;
    renderer.render(scene,camera);
  }
  return {draw,warm,dispose(){
    for(const world of worlds)world.map?.dispose();
    u.lattice.value?.dispose();
    sky.geometry.dispose();sky.material.dispose();
  }};
}
