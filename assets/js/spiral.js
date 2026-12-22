import * as T from '../vendor/three/three.module.min.js';
import { smooth } from './landscape.js?v=cfbde027c555';
import { tau } from './flight.js?v=d3a8ce05fbc3';
import { textureMap } from './surfaces.js?v=2d6aee6d7273';

// The section is authored across the helix, in the radial / face plane.
// Follow the rolled lip, two raised mouldings, the light channel, then
// the slightly convex enamel. The reverse side has its own central keel.
const shoulder=[
  [1,.012],[.984,.106],[.94,.163],[.872,.192],[.845,.191],
  [.817,.153],[.791,.137],[.753,.163],[.713,.25],[.677,.269],
  [.644,.254],[.61,.193],[.573,.168],[.536,.186],[.413,.246],[.22,.304]
];
function mirror(points){return points.slice().reverse().map(([x,y])=>[-x,y])}
const back=[[-.95,-.094],[-.81,-.166],[-.67,-.175],[-.48,-.224],[-.18,-.316]];
const shell=[...shoulder,[0,.331],...mirror(shoulder),...back,[0,-.34],...mirror(back)];
// Two thin, leaf-shaped fillets open away from the casting, then rejoin it.
const fillet=[[1,0],[.79,.396],[.2,.82],[-.38,.68],[-.83,.32],[-1,0],[-.25,-.61],[.51,-.39]];

const turns=5.28;
function centre(u,p){
  const a=u*tau*turns;
  const r=3.67+.47*Math.sin(.71*a+.5)+.23*Math.sin(1.82*a)-.54*u;
  return p.set(r*Math.cos(a)+.21*Math.sin(.41*a),-r*Math.sin(a)+.28*Math.cos(.58*a),12.8-51.2*u);
}

// A radial reference prevents the frame from flipping at changes of
// curvature. Carry the profile and both fillets in that same frame.
export function* buildSpiral(low){
  const steps=low?634:1056;
  const profiles=[shell,fillet,fillet];
  const stride=profiles.reduce((sum,p)=>sum+p.length,0);
  const count=(steps-1)*stride+2*profiles.length;
  const position=new Float32Array(count*3);
  const uv=new Float32Array(count*2);
  const part=new Int8Array(count);
  const Index=count>65535?Uint32Array:Uint16Array;
  const index=new Index((steps-1)*stride*6);
  const point=new T.Vector3(),tangent=new T.Vector3(),radial=new T.Vector3();
  const face=new T.Vector3(),temp=new T.Vector3(),across=new T.Vector3();
  const prior=[];
  let vertex=0,idx=0;
  for(let i=0;i<=steps;i++){
    if(i && i%64===0)yield;
    const u=i/steps,a=tau*turns*u;
    centre(u,point);
    centre(u+.0001,tangent).sub(centre(u-.0001,temp)).normalize();
    radial.set(Math.cos(a),-Math.sin(a),0);
    radial.addScaledVector(tangent,-radial.dot(tangent)).normalize();
    // Cant the inner rim towards the viewer as we approach each turn.
    const roll=.48+.38*Math.sin(1.41*a)+.17*Math.cos(2.84*a);
    across.copy(radial).applyAxisAngle(tangent,roll);
    face.crossVectors(tangent,across);
    const taper=Math.sqrt(smooth(0,.036,u)*smooth(1,.943,u));
    const flare=.5-.5*Math.cos(a*3.);
    const size=taper*(.586+.095*Math.sin(a*1.7)+.106*flare);
    for(const [k,profile] of profiles.entries()){
      const n=profile.length,sign=k===1?1:-1;
      const lift=.5+.5*Math.sin(2.43*a+sign*1.4);
      const width=.054+.112*lift;
      const start=vertex,prev=prior[k];
      prior[k]=start;
      // All three pieces end at single, closed tips. No open tube ends.
      const tip=i===0||i===steps;
      for(let j=0;j<n;j++){
        const [x,y]=profile[j];
        const w=k?sign*(.758+.88*lift)+width*x:x;
        const h=k ? .064+.28*lift+.34*Math.cos(2.43*a+sign*1.4)*lift+width*y:
          y*(1+.19*Math.cos(a*3.1));
        if(!tip||j===0){
          temp.copy(point).addScaledVector(across,w*size).addScaledVector(face,h*size);
          temp.toArray(position,vertex*3);
          uv[2*vertex]=u;uv[2*vertex+1]=x;
          part[vertex++]=k?sign:0;
        }
        if(!i)continue;
        const next=(j+1)%n;
        if(i===1){
          index[idx++]=prev;index[idx++]=start+next;index[idx++]=start+j;
        }else{
          index[idx++]=prev+j;index[idx++]=prev+next;index[idx++]=tip?start:start+next;
          if(!tip){
            index[idx++]=prev+j;index[idx++]=start+next;index[idx++]=start+j;
          }
        }
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(position,3));
  geo.setAttribute('uv',new T.BufferAttribute(uv,2));
  geo.setAttribute('fillet',new T.BufferAttribute(part,1));
  geo.setIndex(new T.BufferAttribute(index,1));
  yield;
  geo.computeVertexNormals();
  yield;
  // Indices follow the helix. Save the exact bounds of each strip,
  // including both fillets and the triangles crossing a strip boundary.
  const span=stride*6*12;
  const boxes=new Float32Array(Math.ceil(index.length/span)*6);
  const box=new T.Box3(),v=new T.Vector3();
  for(let start=0;start<index.length;start+=span){
    box.makeEmpty();
    const end=Math.min(start+span,index.length);
    // The sweep stores neighbouring sections contiguously. Visit each
    // vertex once per strip instead of revisiting it for every triangle.
    let first=count,last=0;
    for(let i=start;i<end;i++){
      first=Math.min(first,index[i]);
      last=Math.max(last,index[i]);
    }
    for(let i=first;i<=last;i++)box.expandByPoint(v.fromArray(position,i*3));
    box.expandByScalar(.001);
    box.min.toArray(boxes,start/span*6);
    box.max.toArray(boxes,start/span*6+3);
  }
  geo.userData.strips={span,boxes};
  return geo;
}

// Engraved veins follow the surface coordinates through the twists.
// Their subpixel detail fades to a plain enamel reflection in the distance.
const vertexShader=`
  attribute float fillet;
  varying vec2 coord;
  varying vec3 eye,n;
  varying float edge;
  void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    coord=uv;edge=fillet;
    eye=-p.xyz;
    n=normalMatrix*normal;
    gl_Position=projectionMatrix*p;
  }
`;
const fragmentShader=`
  uniform sampler2D patina;
  uniform float clock,flight,opacity;
  varying vec2 coord;
  varying vec3 eye,n;
  varying float edge;
  float line(float d,float w,float aa){
    return 1.-smoothstep(w,w+aa,abs(d));
  }
  void main(){
    float u=coord.x,x=coord.y,r=abs(x);
    float aa=clamp(fwidth(x)*.68,.003,.19);
    float side=abs(edge);
    float v=u*132.;
    vec2 sampleAt=vec2(v*.41,x*.54);
    float grain=texture2D(patina,sampleAt).r;
    float fine=texture2D(patina,sampleAt*vec2(.52,4.7)).r;
    vec3 V=normalize(eye);
    vec3 N=normalize(n+(grain-.6)*.083*vec3(.39,.8,-.4));
    vec3 R=reflect(-V,N);
    float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.);
    float sun=max(0.,dot(R,normalize(vec3(-.44,.41,-.8))));
    float sky=.5+R.y*.5;
    float rim=exp(-abs(R.y-.15)*9.);
    float glint=pow(sun,38.)+.73*pow(max(0.,dot(R,normalize(vec3(.71,.63,.36)))),22.);
    float lit=.5+.5*dot(N,normalize(vec3(-.56,.74,.45)));
    // Hammered gold reflecting the bright horizon and dark hills below.
    vec3 alloy=mix(vec3(.175,.062,.047),vec3(1.,.58,.216),.33*sky+.52*lit);
    alloy+=vec3(.53,.43,.28)*(rim+pow(sky,5.));
    alloy*=.73+.33*grain+.21*fine;
    alloy+=vec3(1.,.84,.51)*(glint*1.35+.32*fresnel);
    alloy*=1.-.52*line(r-.795,.023,aa)*(1.-side);
    // Flowing gilded tracery in deep blue vitreous enamel.
    vec3 colour=alloy;
    if(side<1. && r<.525+aa){
      float phase=u*6.283185*52.;
      float wave=.32*sin(phase);
      float etched=max(line(x-wave,.015,aa),line(x+wave,.015,aa));
      etched=max(etched,line(r-.452-.046*cos(phase*2.),.012,aa));
      float star=abs(fract(u*52.+.25)-.5);
      float diamond=star*2.7+r*.74;
      etched=max(etched,1.-smoothstep(.082,.086+aa,diamond));
      etched*=1.-smoothstep(.066,.24,aa);
      vec3 glaze=mix(vec3(.025,.064,.125),vec3(.045,.337,.393),.28*sky+.56*lit);
      glaze*=.53+.47*grain+.35*fine;
      glaze+=vec3(.27,.53,.69)*(.38*rim+.58*fresnel+.84*glint);
      float bezel=smoothstep(.525-aa,.525+aa,r);
      colour=mix(glaze,alloy,max(side,max(bezel,etched*.92)));
    }
    float lap=fract(u*4.4-clock*.14-flight*3.1);
    float energy=pow(lap,8.)+exp(-90.*lap);
    vec3 glow=mix(vec3(.38,.93,1.),vec3(1.,.79,.32),smoothstep(.14,.79,u));
    float groove=line(r-.573,.031,aa);
    colour+=glow*(.86+energy)*(mix(groove,.28*line(x,.09,aa),side));
    colour+=glow*energy*.37*exp(-abs(r-.55)*4.);
    colour+=vec3(.43,.285,.097)*line(r-.93,.016,aa);
    colour=mix(colour,vec3(.77,.397,.23),smoothstep(11.,52.,eye.z)*.36);
    gl_FragColor=vec4(colour,opacity);
  }
`;

export function spiral(group,geometry){
  const uniforms={
    patina:{value:textureMap('forged')},clock:{value:0},flight:{value:0},opacity:{value:1}
  };
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true});
  const coil=new T.Mesh(geometry,material);
  group.add(coil);
  const {span,boxes}=geometry.userData.strips;
  const clip=new T.Matrix4(),frustum=new T.Frustum(),bounds=new T.Box3();
  function visible(i){
    bounds.min.fromArray(boxes,i*6);
    bounds.max.fromArray(boxes,i*6+3);
    return frustum.intersectsBox(bounds);
  }
  coil.onBeforeRender=(_renderer,_scene,camera)=>{
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(coil.matrixWorld);
    frustum.setFromProjectionMatrix(clip);
    let first=0,end=boxes.length/6;
    while(first<end && !visible(first))first++;
    while(first<end && !visible(end-1))end--;
    geometry.setDrawRange(first*span,(end-first)*span);
  };
  return (time,t)=>{
    uniforms.clock.value=time;
    uniforms.flight.value=t;
    coil.rotation.z=.51+t*2.16+.11*Math.sin(time*.49);
  };
}
