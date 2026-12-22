import * as T from '../vendor/three/three.module.min.js';
import { framing, focal, landscape, random, smooth, stepLocation, worldPoint } from './landscape.js?v=cfbde027c555';
import { approach, halo, mix } from './flight.js?v=d3a8ce05fbc3';

const vertex = `
  attribute vec2 part;
  attribute vec3 pigment;
  uniform float t, open;
  varying vec3 vColor;
  varying float ghost;
  varying vec3 wall;
  void main() {
    vec3 p=position;
    wall=p;
    vColor=pigment;
    ghost=1.;
    if (part.x==1.) {
      p.y+=sin(part.y+t*.46)*8.-open*part.y*3.;
      p.x+=sin(part.y*2.+t*.32)*4.;
    }
    if (part.x==2.) {
      float f=smoothstep(.06,.68,open+part.y*.32);
      p.y+=f*f*(140.+part.y*65.);
      p.x+=f*f*sin(part.y*10.)*64.;
      ghost=1.-f;
    }
    if (part.x==3.) {
      // Distance along the cloth is zero at the collar in every pose.
      float u=max(part.y-p.x,0.);
      p.y+=sin(t*3.-u*.18)*u*.075;
    }
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const fragment = `
  varying vec3 vColor;
  varying float ghost;
  uniform float open, fade, enter;
  varying vec3 wall;
  uniform bool grid;
  void main() {
    vec3 col=grid ? vec3(.32,.76,1.) : mix(vColor,vec3(.025,.079,.13),open);
    float aperture=1.;
    if(wall.z<3.1 && abs(wall.x+5.)<39. && abs(wall.y-132.)<131.) aperture=1.-enter;
    gl_FragColor=vec4(col,(grid ? (.8*open) : ghost)*fade*aperture);
  }`;
const tau = Math.PI*2;
// One coloured line buffer per layer. Store the gate frames from far
// to near so the camera can pass them by trimming the draw range.
function paths(lines){
  const vertices=[],colors=[],indices=[];
  for(const [points,color,alpha] of lines){
    const rgb=new T.Color(color);
    for(let i=0;i<points.length;i++){
      const n=vertices.length/3;
      if(i)indices.push(n-1,n);
      vertices.push(...points[i]);
      colors.push(rgb.r,rgb.g,rgb.b,alpha);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  geo.setIndex(indices);
  return new T.LineSegments(geo,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthTest:false}));
}

export function portalScene(scene,lite=false) {
  const verts=[],colors=[],part=[],edges=[],edgeMotion=[];
  const faces=[],lines=[];
  let collarX;
  const rand=random(121);
  for(const {group,points,color} of landscape()){
    const step = group.startsWith('step');
    const motion=group.startsWith('chip') ? [1, Number(group.slice(4))] :
      step ? [2,Number(group.slice(4))/25] : group==='scarf' ? [3,0] : [0,0];
    const rgb = new T.Color(color).convertLinearToSRGB().toArray();
    const corners=points.map(worldPoint);
    if(group==='scarf'){
      // The first cloth segment starts on the neck. Use its actual
      // world coordinate for both the filled mesh and its outline.
      collarX ??= corners[0][0];
      motion[1]=collarX;
    }
    // The fill and the wireframe have different step motion. Reuse
    // corners within each polygon without joining neighbouring faces.
    const start=verts.length/3,edge=edges.length/3;
    const outline=step || Math.abs(points[1][0]-points[0][0])>12 || motion[0]===1;
    for(let i=0;i<corners.length;i++){
      verts.push(...corners[i]);
      colors.push(...rgb);
      part.push(...motion);
      if(i>=2)faces.push(start,start+i-1,start+i);
      if(outline){
        edges.push(...corners[i]);
        if(step)edgeMotion.push(0,0);
        else edgeMotion.push(...motion);
        lines.push(edge+i,edge+(i+1)%corners.length);
      }
    }
  }
  const time={value:0}, open={value:0},fade={value:1},enter={value:0};
  function shape(positions,parts,grid){
    const geo=new T.BufferGeometry();
    geo.setIndex(grid?lines:faces);
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('part',new T.Float32BufferAttribute(parts,2));
    geo.setAttribute('pigment',new T.Float32BufferAttribute(grid?new Float32Array(positions.length):colors,3));
    const mat=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
      uniforms:{open,t:time,fade,enter,grid:{value:grid}},transparent:true,side:T.DoubleSide,
      depthWrite:false,depthTest:false,forceSinglePass:true});
    const mesh=grid?new T.LineSegments(geo,mat):new T.Mesh(geo,mat);
    mesh.renderOrder=grid?4:3;
    scene.add(mesh);
    return mesh;
  }
  const gate=shape(verts,part,false);
  const skeleton=shape(edges,edgeMotion,true);
  const thresholds=paths(Array.from({length:15},(_,j)=>{
    const i=14-j,z=4-i*37;
    return [[[-45,0,z],[35,0,z],[35,264,z],[-45,264,z],[-45,0,z]],
      i%3?0x69ddff:0xff9741,i%3?.55:1];
  }));
  thresholds.renderOrder=2;
  scene.add(thresholds);
  // When the steps lose their mass, the grid stays in place. Each droplet
  // has an authored point on a step so scrubbing backwards rebuilds it.
  const residue=[],velocity=[];
  for(let i=0;i<(lite?720:1900);i++){
    const step=stepLocation(i%26);
    residue.push(...worldPoint([step.x+(rand()*2-1)*step.width,step.y,step.z]));
    velocity.push((rand()-.5)*230,120+rand()*380,rand());
  }
  const particles=new T.BufferGeometry();
  particles.setAttribute('position',new T.Float32BufferAttribute(residue,3));
  particles.setAttribute('velocity',new T.Float32BufferAttribute(velocity,3));
  const drops=new T.Points(particles,new T.ShaderMaterial({
    uniforms:{open,t:time},transparent:true,depthWrite:false,depthTest:false,
    vertexShader:`
      attribute vec3 velocity;
      uniform float open,t;
      varying float strength;
      void main(){
        float s=smoothstep(.02+velocity.z*.24,.94,open);
        vec3 p=position;
        p.y+=s*s*velocity.y;
        p.x+=s*velocity.x+s*16.*sin(p.y*.025+t);
        strength=sin(s*3.14159);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=1.+3.*velocity.z*strength;
      }`,
    fragmentShader:`
      varying float strength;
      void main(){
        if(distance(gl_PointCoord,vec2(.5))>.48)discard;
        gl_FragColor=vec4(1.,.79,.44,strength);
      }`
  }));
  drops.renderOrder=6;scene.add(drops);
  const orbit=new T.Group();
  orbit.position.set(0,174,0);
  scene.add(orbit);
  const globe=new T.LineSegments(new T.WireframeGeometry(new T.SphereGeometry(278,32,20)),
    new T.LineBasicMaterial({color:0x74d6ff,transparent:true,depthTest:false}));
  globe.rotation.z=.36;
  orbit.add(globe);
  const arcs=paths(Array.from({length:5},(_,i)=>{
    const angle=.12+i*.103,c=Math.cos(angle),s=Math.sin(angle);
    const points=Array.from({length:181},(_,j)=>{
      const a=tau*j/180,x=(336+40*i)*Math.cos(a),y=Math.sin(a)*(51+13*i);
      return [c*x-s*y,s*x+c*y,Math.sin(a)*84];
    });
    return [points,i===1?0xffab53:0x73ddff,i===1?.96:.61];
  }));
  orbit.add(arcs);
  // The grid recedes into the sea behind the gate.
  const floor=new T.GridHelper(3100,60,0x68bbff,0x3e97ce);
  floor.position.set(0,-322,-820);
  floor.material.transparent=true;
  floor.material.depthTest=floor.material.depthWrite=false;
  scene.add(floor);
  const dust=[];
  for(let j=0;j<(lite?550:1750);j++){
    const x=(rand()-.5)*1220;
    dust.push(x,(rand()-.35)*820,(rand()-.5)*550);
  }
  const cloud=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(dust,3)),
    new T.PointsMaterial({color:0xffe6b2,size:5,alphaMap:halo(),transparent:true,opacity:.66,depthTest:false,depthWrite:false}));
  cloud.renderOrder=5;
  scene.add(cloud);

  const ripples=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    uniforms:{t:time,open,origin:{value:new T.Vector2()},stretch:{value:new T.Vector2()}},
    vertexShader:`varying vec2 coord;
    uniform vec2 origin,stretch;
    void main(){
      // Only rasterize the water below the horizon. Keep a small margin
      // for MSAA and let the existing fragment test define the exact edge.
      coord=vec2(uv.x,uv.y*clamp(origin.y-112./stretch.y+.005,0.,1.));
      gl_Position=vec4(coord*2.-1.,0.,1.);
    }`,
    fragmentShader:`uniform float t,open;
    uniform vec2 origin,stretch;
    varying vec2 coord;
    void main(){
      vec2 uv=(coord-origin)*stretch;
      float d=-uv.y-112.;
      if(d<0.) discard;
      float row=floor(85.*log(1.+d/10.));
      float phase=fract(sin(row*37.31)*1282.)*31.;
      float flash=sin(uv.x/(4.+d*.075)+phase+t*1.35);
      float strength=smoothstep(.84,1.,flash)*smoothstep(.2,.87,sin(phase*4.+t))*(1.-open);
      gl_FragColor=vec4(1.,.845,.54,strength*.46*exp(-abs(uv.x)*.004)*exp(-d*.005));
    }`
  }));
  ripples.renderOrder=1; ripples.frustumCulled=false;scene.add(ripples);
  return ({camera,w,h,now,progress,reveal,px,py,portrait,intro=0,depart=0})=>{
    const f=framing(portrait);
    const scale=f.scale/1000;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(.5/(scale*focal)));
    camera.aspect=Math.min(w/h,f.aspect);
    camera.updateProjectionMatrix();
    const steer=smooth(0,.37,depart);
    camera.projectionMatrix.elements[8]=(1-f.anchor*2)*(1-steer);
    camera.projectionMatrix.elements[9]=mix(f.base*2-1,.04,steer);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const advance=progress*142+smooth(.4,1,intro)*(portrait?72:105);
    const z=approach(depart,.04,.65,focal-advance,99)-smooth(.58,.94,depart)*505;
    enter.value=smooth(.03,.24,depart);
    fade.value=1-smooth(.52,.67,depart);
    camera.position.set(mix(px*8,-5,steer),mix(py*-6+progress*64,132,steer),z);
    camera.rotation.set(progress*.046*(1-steer),0,progress*.05+Math.sin(Math.PI*depart)*.28);
    const frames=T.MathUtils.clamp(14-Math.floor((4-z)/37),0,15);
    thresholds.material.opacity=enter.value*(1-smooth(.49,.69,depart));
    thresholds.visible=frames>0 && thresholds.material.opacity>0;
    thresholds.geometry.setDrawRange(0,frames*8);
    const effect=smooth(0,1,reveal);
    open.value=effect;
    ripples.visible=effect<.995;
    time.value=now;
    gate.visible=fade.value>0;
    skeleton.visible=effect>.01 && gate.visible;
    drops.visible=effect>.02&&effect<.94;
    globe.material.opacity=effect*.36*(1-smooth(.08,.38,depart));
    globe.rotation.y=now*.055+progress;
    floor.material.opacity=effect*.48*(1-smooth(.1,.45,depart));
    floor.visible=effect>.005 && depart<.45;
    orbit.visible=effect>.005 && depart<.42;
    globe.visible=globe.material.opacity>0;
    arcs.material.opacity=effect*(1-smooth(.08,.42,depart));
    orbit.rotation.z=Math.sin(now*.24)*.09;
    cloud.rotation.z=now*.026+progress*.21;
    cloud.position.y=effect*95;
    cloud.material.opacity=(.39+effect*.41)*(1-smooth(.5,.85,depart));
    cloud.visible=cloud.material.opacity>0;
    ripples.material.uniforms.origin.value.set(f.anchor,1-f.base);
    ripples.material.uniforms.stretch.value.set(camera.aspect/scale,1/scale);
  };
}
