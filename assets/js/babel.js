import * as T from '../vendor/three/three.module.min.js';
import { random,smooth } from './landscape.js?v=cfbde027c555';
import { tiers } from './illustrations.js?v=08c81d9227c1';
import { approach, halo, mix } from './flight.js?v=d3a8ce05fbc3';
import { surface,textureMap,tile,turned,shard,flatShard,lighting } from './surfaces.js?v=2d6aee6d7273';
import { instances } from './buffers.js?v=18849951c44e';
import { course,bake,animateCourse,join } from './collapse.js?v=1e6b79c70b08';
import { cloudBanks } from './sky.js?v=bb0a01ffeee9';
import { animated } from './motion.js?v=703994e881af';

const tau=Math.PI*2;
const lit=color=>surface('marble',color,.003,{flatShading:true});
// Sizes of the eight drums measured at the spring of the arches.
const radii=[3.96,3.54,3.22,2.96,2.72,2.5,2.27,2.05];
const bridgeRadius=radii[4];
function texture(width,height,paint){
  const surface=typeof document==='undefined'?new OffscreenCanvas(width,height):document.createElement('canvas');
  surface.width=width;surface.height=height;
  paint(surface.getContext('2d'));
  const map=new T.CanvasTexture(surface);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function inscription(name,width,bridge,low){
  const w=Math.round(width*128/.332);
  const map=texture(w,bridge?256:128,c=>{
    c.save();
    const base=c.createLinearGradient(0,0,0,128);
    ['#946345','#e7c18a','#c79e68','#724634'].forEach((col,i)=>base.addColorStop(i/3,col));
    c.fillStyle=base;c.fillRect(0,0,w,128);
    for(const y of [5,121]){
      c.fillStyle='#7d4923';c.fillRect(0,y,w,2);
      for(let x=14;x<w;x+=32){
        c.fillStyle='#ffd38b';c.fillRect(x,y-1,4,4);
      }
    }
    const rand=random(721);
    for(let i=0;i<(low?800:5000);i++){
      c.fillStyle=rand()<.5?'#19091144':'#e0985533';c.fillRect(rand()*w,rand()*128,rand()*4,1);
    }
    c.translate(w*.5,0);
    c.textAlign='center';
    c.font='bold 127px monospace';
    c.fillStyle='#fff0c4';c.fillText(name,1,113);
    c.fillStyle='#20120f';c.fillText(name,0,110);
    for(const dir of [-1,1]){
      const x=dir*(c.measureText(name).width*.5+38);
      if(x+18>w/2 || x-18<-w/2)continue;
      c.fillStyle='#854527';c.beginPath();
      c.moveTo(x,42);c.lineTo(x+14,64);c.lineTo(x,86);c.lineTo(x-14,64);c.fill();
      c.fillRect(x+dir*27,62,dir*(w*.5-Math.abs(x)-44),4);
    }
    c.restore();
    if(!bridge)return;
    // The second half of the same stone's texture echoes the gallery floor.
    c.translate(0,128);c.scale(w/512,1);
    const stone=c.createLinearGradient(0,0,0,128);
    ['#67402c','#fcd995','#d8a56a','#975c3a'].forEach((col,i)=>stone.addColorStop(i/3,col));
    c.fillStyle=stone;c.fillRect(0,0,512,128);
    const grain=random(744);
    for(let i=0;i<(low?700:4200);i++){
      c.fillStyle=grain()<.5?'#b0734233':'#1008114d';c.fillRect(grain()*512,grain()*128,2,1);
    }
    for(const y of [8,120]){
      c.fillStyle='#aa6134';c.fillRect(0,y,512,1);
      for(let x=0;x<512;x+=8)c.fillRect(x,y-1,2,3);
    }
    c.translate(256,64);
    c.fillStyle='#894b27';
    for(const dir of [-1,1]){
      c.fillRect(dir*57,-1,dir*136,2);
      c.fillRect(dir*82,-7,dir*66,1);
      c.fillRect(dir*82,6,dir*66,1);
    }
    c.rotate(Math.PI/4);c.strokeStyle='#884323';c.lineWidth=2;
    c.strokeRect(-29,-29,58,58);c.strokeRect(-23,-23,46,46);
    c.fillStyle='#8c4527';c.fillRect(-20,-20,40,40);
    c.fillStyle='#ffe592';c.fillRect(-12,-12,24,24);
  });
  if(bridge)map.repeat.y=map.offset.y=.5;
  const material=surface('ashlar',0xf3e3c9,.004,{map,emissiveMap:map,emissive:0xb8a38e});
  material.name=name;
  return material;
}

function mesh(parent,geo,mat,y=0){
  const obj=new T.Mesh(geo,mat);obj.position.y=y;parent.add(obj);return obj;
}

// Sweep a continuous profile. Each row gives the radius, the distance along
// the axis and the material of the next strip (0 stone, 1 metal). Both
// materials share the very same vertices at the joint. Flute the shaft only.
function moulding(profile,segments,arch=false){
  const points=profile.map(([r,y])=>new T.Vector2(r,y));
  const g=new T.LatheGeometry(points,segments,arch?Math.PI/2:0,arch?Math.PI:tau);
  const groups=[[],[]],p=g.attributes.position;
  for(let i=0;i<=segments;i++){
    for(let j=0;j<profile.length;j++){
      const a=i*profile.length+j,b=a+profile.length;
      const [,,material=0,flutes]=profile[j];
      if(flutes){
        const k=1-.056*Math.cos(tau*flutes*i/segments);
        p.setXYZ(a,p.getX(a)*k,p.getY(a),p.getZ(a)*k);
      }
      if(i<segments && j<profile.length-1)groups[material].push(a,b,a+1,b,b+1,a+1);
    }
  }
  g.setIndex(groups[0].concat(groups[1]));
  g.addGroup(0,groups[0].length,0);
  if(groups[1].length)g.addGroup(groups[0].length,groups[1].length,1);
  g.computeVertexNormals();
  if(arch)g.rotateX(Math.PI/2);
  return g;
}

// Store a shared profile or placement in two adjacent RGBA texels.
// Each moving block has one row of four texels for its matrix.
function table(values,width=256){
  const height=Math.ceil(values.length/(width*4));
  const data=new Float32Array(height*width*4);
  data.set(values);
  const texture=new T.DataTexture(data,width,height,T.RGBAFormat,T.FloatType);
  texture.needsUpdate=true;
  return texture;
}

// Apply the same slope to both sides of each joint. Unwind the ramp
// before the first block breaks free.
function terraces(material,pitch,matrices,shape,bays){
  const vertex=T.ShaderChunk.project_vertex.replace('mvPosition = modelViewMatrix * mvPosition;',`
    shade=vec3(1.);
    if(pitch>0.){
      vec2 p = mvPosition.xz;
      float r = max(length(p), .05);
      float turn = atan(p.x, max(p.y, .001));
      float ramp = smoothstep(-1., 0., p.y / r);
      float lift = .30 * turn * ramp;
      // The projected right flank is in the lee of the sun. Fade the
      // contact shadow under each ledge as the drums come apart.
      float flank = smoothstep(.08, .84, p.x/r);
      float ledge = smoothstep(.22,.32,mvPosition.y)*(1.-smoothstep(.32,.36,mvPosition.y));
      shade = mix(vec3(1.), vec3(.20,.24,.31), pitch * flank)
               * (1.-.44*pitch*ledge);
      float batter = clamp(mvPosition.y, -.46, .46) * .16;
      mvPosition.xz -= pitch * batter * p / r;
      mvPosition.y += pitch * lift;
    }
    mvPosition = modelViewMatrix * (jointMatrix * mvPosition);
    `);
  lighting(material,shader=>{
    shader.uniforms.pitch=pitch;
    shader.uniforms.poses={value:matrices};
    shader.uniforms.profiles={value:shape};
    shader.uniforms.bays={value:bays};
    const varying='varying vec3 shade; varying float tint;\n';
    shader.fragmentShader=varying+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb*=tint;').replace('#include <opaque_fragment>',
      'outgoingLight *= shade;\n#include <opaque_fragment>');
    shader.vertexShader=varying+`
      attribute float joint;
      #ifndef USE_INSTANCING
        attribute vec2 corner;
        uniform highp sampler2D profiles,bays;
        vec4 lookup(highp sampler2D tex,int n){
          return texelFetch(tex,ivec2(n%256,n/256),0);
        }
      #endif
      uniform float pitch;
      uniform highp sampler2D poses;
    `+shader.vertexShader.replace('void main() {',`void main() {
      int id=int(joint);
      // Hidden blocks in a contiguous draw range need no profile,
      // normal or rotation lookups.
      vec4 origin=texelFetch(poses,ivec2(3,id),0);
      if(origin.w==0.){gl_Position=vec4(0.,0.,2.,1.);return;}
      #ifdef USE_INSTANCING
        tint=1.;
      #else
        vec4 bay=lookup(bays,2*int(corner.y));
        tint=bay.w;
        vec4 a=lookup(profiles,int(corner.x)*2);
        vec4 b=lookup(profiles,int(corner.x)*2+1);
        vec3 shift=lookup(bays,2*int(corner.y)+1).xyz;
        mat2 rotation=mat2(bay.x,-bay.y,bay.y,bay.x);
        vec3 position=a.xyz,normal=b.xyz;
        position.xz=rotation*position.xz;
        position+=shift;
        normal.xz=rotation*normal.xz;
        vec2 uv=vec2(a.w,b.w);
      #endif
      mat4 jointMatrix=mat4(texelFetch(poses,ivec2(0,id),0),texelFetch(poses,ivec2(1,id),0),
                            texelFetch(poses,ivec2(2,id),0),origin);
    `).replace('#include <defaultnormal_vertex>',T.ShaderChunk.defaultnormal_vertex.replace(
      'normalMatrix * transformedNormal','normalMatrix * mat3(jointMatrix) * transformedNormal'))
      .replace('#include <project_vertex>',vertex);
  });
}

// Stonework for the smaller row of paired Roman windows. This relief is
// baked at a fixed density per bay and wrapped onto the solid lower wall.
function windowPattern(bays,rand){
  const bricks=[];
  for(let j=0;j<8;j++)for(let x=j%2?-20:0;x<bays*240;x+=40){
    bricks.push([x,j*18,Math.floor(rand()*4)]);
  }
  return {bays,bricks,lit:Array.from({length:2*bays},()=>rand()<.16)};
}

function clerestory({bays,bricks,lit}){
  const w=bays*240;
  const map=texture(w,144,c=>{
    c.fillStyle='#8c6244';c.fillRect(0,0,w,144);
    for(const [x,y,tint] of bricks){
      c.fillStyle=['#e3bf84','#dab982','#edcc97','#cfad7a'][tint];
      c.fillRect(x,y,39,17);
    }
    function vault(x,y,r){
      c.beginPath();c.moveTo(x-r,125);c.lineTo(x-r,y);
      c.arc(x,y,r,Math.PI,0);c.lineTo(x+r,125);
    }
    for(let k=0;k<bays;k++){
      for(const [j,x] of [k*240+76,k*240+164].entries()){
        vault(x,61,35);
        c.strokeStyle='#9b683b';c.lineWidth=15;c.stroke();
        c.strokeStyle='#ffe2a1';c.lineWidth=10;c.stroke();
        c.fillStyle='#7c5035';c.fill();
        vault(x+4,62,30);
        const interior=c.createLinearGradient(0,60,0,125);
        interior.addColorStop(0,'#1b100f');interior.addColorStop(1,lit[k*2+j]?'#b4602a':'#503025');
        c.fillStyle=interior;c.fill();
        for(const u of [x-46,x+32]){
          c.fillStyle='#ffe7ac';c.fillRect(u,58,14,6);c.fillRect(u,118,14,7);
        }
      }
      c.fillStyle='#ffdf9a';c.fillRect(k*240+5,6,8,122);
      c.fillStyle='#805538';c.fillRect(k*240+17,6,5,122);
    }
    const shade=c.createLinearGradient(0,0,0,144);
    ['#422215cc','#66483312','#4b271200','#2f1e1688'].forEach((col,i)=>shade.addColorStop(i/3,col));
    c.fillStyle=shade;c.fillRect(0,0,w,144);
  });
  return surface('ashlar',0xffffff,.005,{map,roughness:.96});
}

function blocks(items){
  const batch=new T.InstancedMesh(new T.BoxGeometry(),undefined,items.length);
  const local=new T.Object3D();
  items.forEach(([a,r,y,w,h,d,color,lean=0],i)=>{
    local.rotation.set(0,a,lean,'YXZ');
    local.position.set(r*Math.sin(a),y,r*Math.cos(a));
    local.scale.set(w,h,d);local.updateMatrix();
    batch.setMatrixAt(i,local.matrix);
    batch.setColorAt(i,new T.Color(color));
  });
  return batch;
}
function arcade(r,stone,rand,i,layer,low){
  const closeUp=i===4;
  const pair=!closeUp && i!==1 && i!==5;
  const n=layer.arches*(pair?2:1);
  const half=r*Math.tan(Math.PI/n);
  const opening=(pair?.68:.71)*half;
  const floor=-.065,soffit=.321,spring=pair?.17:.124,rise=pair?.104:.15;
  const arch=new T.Shape();
  arch.moveTo(-half,0);arch.lineTo(-opening,0);
  arch.absellipse(0,spring-floor,opening,rise,Math.PI,0,true);
  arch.lineTo(opening,0);arch.lineTo(half,0);
  arch.lineTo(half,soffit-floor);arch.lineTo(-half,soffit-floor);arch.closePath();
  const geometry=tile(new T.ExtrudeGeometry(arch,{depth:.208,bevelSize:.004,bevelThickness:.006,
    bevelEnabled:closeUp||!low,bevelSegments:closeUp&&!low?2:1,curveSegments:closeUp?10:low?4:6}),1.55);
  const trimMaterials=['marble','metal'];
  const shaftGeometry=closeUp ? moulding([
    [.052,-.034],[.052,-.026,1],[.047,-.021,1],[.047,-.016,1],[.039,-.012],
    [.036,-.006,0,8],[.033,.072,0,8],[.037,.078,1],[.041,.081,1],[.041,.086],
    [.038,.088],[.045,.098],[.058,.103,1],[.059,.108,1],[.059,.112]
  ],low?24:48) : moulding([[.048,-.04],[.048,-.018],[.032,-.01],[.027,spring-.05],[.046,spring-.03],[.046,spring-.01]],low?6:10);
  const shafts=new T.InstancedMesh(shaftGeometry,undefined,n);
  // The archivolt follows the opening in the plane of the arch, including
  // its spring points. Its ends rest on the square tops of the columns.
  const rim=closeUp ? moulding([
    [.054,-.008],[.054,.031,1],[.051,.039,1],[.045,.039,1],[.043,.032],
    [.039,.033],[.012,.033],[.008,.038,1],[.002,.038,1],[-.002,.032],
    [-.002,-.008],[.054,-.008]
  ].map(([d,z,m])=>[opening+d,z,m]),low?24:48,true)
    : moulding([[opening+.036,-.005],[opening+.036,.016],[opening+.028,.025],[opening,.025],[opening,-.005]],low?8:12,true);
  rim.scale(1,rise/opening,1).translate(0,spring-floor,.208);
  const surrounds=new T.InstancedMesh(rim,undefined,n);
  const arches=new T.InstancedMesh(geometry,undefined,n);
  const local=new T.Object3D();
  const trim=[];
  for(let j=0;j<n;j++){
    const a=tau*(j+(pair?.5:0))/n,b=a+Math.PI/n;
    local.rotation.y=a;
    local.position.set((r-.208)*Math.sin(a),floor,(r-.208)*Math.cos(a));
    local.updateMatrix();
    arches.setMatrixAt(j,local.matrix);
    surrounds.setMatrixAt(j,local.matrix);
    local.rotation.y=b;
    local.position.set((r+.055)*Math.sin(b),0,(r+.055)*Math.cos(b));
    local.updateMatrix();shafts.setMatrixAt(j,local.matrix);
    arches.setColorAt(j,new T.Color().setScalar(.69+rand()*.31));
    if(!closeUp){
      trim.push([b,r+.05,spring-.008,.105,.024,.135,0xeecc98],
        [b,r+.047,-.045,.112,.046,.138,0xd3a16a],
        [a,r+.025,.296,.043,.052,.044,i<6?0xf9ddab:0xe79554]);
      continue;
    }
    trim.push([b,r+.055,spring-.006,half*.6,.016,.143,0xffd18a],
      [b,r+.055,spring-.018,half*.49,.009,.127,0xd39862],
      [b,r+.012,(spring+soffit)/2,half*.22,soffit-spring,.075,0xf3bd93],
      [b,r+.055,-.049,.129,.033,.128,0xffd294],
      [b,r+.035,-.075,.141,.02,.184,0xe8b573],
      [a,r+.038,.299,.061,.053,.064,0xffdc9f],
      [a,r+.073,.299,.036,.036,.008,0x85431f,Math.PI/4],
      [a,r+.079,.299,.027,.027,.009,0xffc859,Math.PI/4],
      [a,r+.084,.299,.016,.016,.011,0x813522,Math.PI/4],
      [a,r+.089,.299,.007,.007,.013,0xffe6a1,Math.PI/4]);
    for(let k=-4;k<=4;k++){
      const bearing=a+k*tau/(9*n);
      trim.push([bearing,r+.158,.418,.023,.023,.01,0x904321,Math.PI/4],
        [bearing,r+.165,.418,.012,.012,.006,0xffd580,Math.PI/4]);
    }
  }
  // Strong full-height piers divide the long facade into bays. Leave the
  // centre panel uninterrupted and keep the two bridge entrances clear.
  for(let j=0;j<layer.arches;j++){
    const a=tau*(j+.5)/layer.arches;
    if(Math.cos(a)>Math.cos(layer.sector/2)+1e-5 || (closeUp && Math.cos(a)<-.92))continue;
    const d=j%3===1?.147:.082;
    trim.push([a,r+.052,-.245,d,.34,.116,i<6?0xeac292:0xbd6642],
      [a,r+.084,-.382,d+.021,.06,.147,i<6?0xc5915f:0xd08651]);
    if(j%3===1 && !closeUp)trim.push([a,r+.088,.126,.127,.397,.09,i<6?0xe0b17b:0xbd6541]);
  }
  layer.attach(arches,'arcade',stone);
  layer.attach(surrounds,'arcade',trimMaterials);
  layer.attach(shafts,'arcade',trimMaterials);
  layer.attach(blocks(trim),'trim','detail');
}

function windows(illumination){
  const map=texture(384,128,c=>{
    c.fillStyle='#211613';c.fillRect(0,0,384,128);
    for(let i=0;i<6;i++){
      const x=i*64+32;
      if(!illumination[i])continue;
      const flame=c.createRadialGradient(x,93,0,x,93,64);
      flame.addColorStop(0,'#ffec8b');flame.addColorStop(.21,'#ff7b26');
      flame.addColorStop(1,'#b52f1000');
      c.fillStyle=flame;c.fillRect(x-64,28,128,100);
      c.fillStyle='#501920';c.fillRect(x-17,58,34,4);
      for(const dx of [-13,-6,6,13])c.fillRect(x+dx,58,2,68);
      c.fillStyle='#ffea86';c.fillRect(x-2,83,4,22);
      c.fillStyle='#300f19';c.fillRect(x-16,108,32,5);
    }
  });
  return new T.MeshBasicMaterial({map});
}

// The last storeys are still under construction. Adjacent arches share
// radial cuts, and the exposed tops step down in short courses of brick.
function summit(layer,rand){
  const n=layer.arches*2,angle=tau/n,r=1.98,depth=.105;
  const half=Math.tan(angle/2)*r;
  const arch=new T.Shape();
  arch.moveTo(-half,0);arch.lineTo(-.084,0);
  arch.absarc(0,.176,.084,Math.PI,0,true);
  arch.lineTo(.084,0);arch.lineTo(half,0);
  arch.lineTo(half,.312);arch.lineTo(-half,.312);arch.closePath();
  const g=tile(new T.ExtrudeGeometry(arch,{depth,bevelEnabled:false,curveSegments:5}),2.6);
  const position=g.attributes.position;
  for(let k=0;k<position.count;k++){
    position.setX(k,position.getX(k)*(r-depth+position.getZ(k))/r);
  }
  g.computeVertexNormals();
  const spans=[],bricks=[];
  const height=[2,2,1,2,2,3,3,2,2,1,0,1,1,1,0,0,0,1,1,2,2,1,1,1,0,0,0,1,0,1,0,0,1,1,2,3,2,1,1,0,0,1];
  for(let j=0;j<n;j++){
    const a=angle*(j+.5);
    const rows=height[j];
    for(let k=0;k<rows;k++){
      const y=.462+k*.307,outer=r-.035*k;
      spans.push({a,y,outer});
      bricks.push([a,outer-.066,y+.306,half*2+.004,.025,.225,0xde8749],
        [a+angle/2,outer,y+.154,.042,.308,.065,0xe89a58]);
    }
    const y=.462+rows*.307;
    for(let b=-1;b<=1;b++){
      const h=.032*Math.floor(rand()*5+.8);
      if(h)bricks.push([a+b*angle/3,r-.075-rows*.035,y+h/2,.095,h,.155,rand()<.5?0xc36936:0xe69651]);
    }
    if(rows && rows>height[(j+n-1)%n]){
      bricks.push([a-angle*.38,r-.126,y+.09,.07,.19,.152,0xad4f29]);
    }
  }
  const walls=new T.InstancedMesh(g,undefined,spans.length);
  const local=new T.Object3D();
  spans.forEach(({a,y,outer},index)=>{
    local.rotation.y=a;
    local.position.set((outer-depth)*Math.sin(a),y,(outer-depth)*Math.cos(a));
    local.scale.x=outer/r;local.updateMatrix();
    walls.setMatrixAt(index,local.matrix);
    walls.setColorAt(index,new T.Color().setScalar(.67+.33*rand()));
  });
  layer.attach(walls,'summit','red');
  layer.attach(blocks(bricks),'summit','detail');
}

// Both the paving and the vault follow the spacing of the lanterns. Shade
// in the gallery's local coordinates so light stays put as the drum turns.
function lamplight(deck,reach){
  const vertex=T.ShaderChunk.project_vertex.replace('mvPosition = modelViewMatrix',
    'galleryPoint = mvPosition.xyz;\nmvPosition = modelViewMatrix');
  const fragment=`
    float x=abs(galleryPoint.x);
    float dz=abs(mod(galleryPoint.z,spacing)-spacing*.5);
    vec3 lamp=vec3(x-.177,galleryPoint.y-.118,dz);
    float pool=1./(1.+110.*dot(lamp,lamp));
    float rays=pow(abs(sin((galleryPoint.z+galleryPoint.x*.6)*3.*PI/spacing)),6.);
    // The openings carry reflected violet light from the approaching sky.
    vec3 sky=mix(vec3(.065,.045,.06),vec3(.19,.13,.27),rays);
    vec3 warmth=vec3(2.59,1.19,.33)*pool;
    float base=length(vec2(x-.235,abs(mod(galleryPoint.z,spacing/3.)-spacing/6.)));
    float contact=mix(.53,1.,smoothstep(.049,.119,base)+smoothstep(-.062,-.026,galleryPoint.y));
    outgoingLight=(outgoingLight*.25+diffuseColor.rgb*(sky+warmth))*min(1.,contact);
    #include <opaque_fragment>`;
  for(const part of deck.children)for(const m of [part.material].flat()){
    if(!m.isMeshStandardMaterial)continue;
    lighting(m,shader=>{
      shader.uniforms.spacing={value:2*reach/3};
      const varying='varying vec3 galleryPoint;\n';
      shader.vertexShader=varying+shader.vertexShader.replace('#include <project_vertex>',vertex);
      shader.fragmentShader=varying+'uniform float spacing;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',fragment);
    });
  }
}

// Intersect the longitudinal and transverse vaults along their diagonals.
// Every panel is a strip between one arch and the shared curved seam.
// Keeping separate normals at the seam leaves a crisp masonry fold.
function groinVault(radius,half){
  const pos=[],uv=[],index=[],steps=32;
  for(const across of [false,true])for(const side of [-1,1]){
    for(let i=0;i<=steps;i++){
      const a=Math.PI*(i/steps-.5),s=Math.sin(a);
      const n=pos.length/3;
      for(const d of [Math.abs(s)*side,side]){
        pos.push(radius*(across?d:s),radius*.66*Math.cos(a),half*(across?s:d));
        uv.push(i/steps*1.6,d*.47);
      }
      if(i===steps)break;
      const forward=(side>0)!==across;
      if(i>0)index.push(n,forward?n+2:n+1,forward?n+1:n+2);
      if(i<steps-1)index.push(n+1,forward?n+2:n+3,forward?n+3:n+2);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function vault(deck,end,reach,seat,count){
  const bays=count-1,half=reach/bays,radius=.25;
  const ceiling=surface('ashlar',0xd39a68,.006);
  const frames=surface('marble',0xe8c08f,.005);
  const matrix=new T.Matrix4();
  function betweenColumns(geo,material,y,x=0){
    const row=new T.InstancedMesh(geo,material,x?bays*2:bays);
    for(let i=0;i<row.count;i++){
      const bay=bays-1-(x?Math.floor(i/2):i);
      row.setMatrixAt(i,matrix.makeTranslation(i%2?-x:x,y,reach-(2*bay+1)*half));
    }
    deck.add(row);
    return row;
  }
  const vaults=betweenColumns(groinVault(radius,half),ceiling,seat);
  vaults.name='Cross vaults';
  const rim=moulding([[.26,-.026],[.26,.026],[.224,.026],[.218,.023],[.218,-.023],[.224,-.026],[.26,-.026]],32,true);
  rim.clearGroups();
  betweenColumns(tile(rim.scale(half/radius,.66,1).rotateY(Math.PI/2),5),frames,seat,.24);
  // Stop the sill exactly at the squared plinth below each round column.
  betweenColumns(tile(new T.BoxGeometry(.061,.023,half*2-.09),1,3),frames,-.052,.235);
  const returns=new T.CylinderGeometry(radius,radius,end-reach,48,1,true,Math.PI/2,Math.PI);
  returns.rotateX(Math.PI/2).scale(1,.66,1);
  const inner=ceiling.clone();inner.side=T.BackSide;
  tile(returns,1.6,.28);
  for(const side of [-1,1])mesh(deck,returns,inner,seat).position.z=side*(end+reach)/2;
}

// Store the far door first. As the eye crosses a bay, only the end of
// the instance range changes. Use the complete box of each moulding so
// the nearest projecting edge remains visible until it leaves the lens.
function galleryVisibility(deck){
  const rows=[],matrix=new T.Matrix4(),frustum=new T.Frustum();
  for(const row of deck.children){
    if(!row.isInstancedMesh || row.count<5)continue;
    row.computeBoundingSphere();
    row.geometry.computeBoundingBox();
    const boxes=[];
    for(let i=0;i<row.count;i++){
      row.getMatrixAt(i,matrix);
      boxes.push(row.geometry.boundingBox.clone().applyMatrix4(matrix));
    }
    rows.push({row,boxes});
  }
  return view=>{
    if(view){
      deck.updateWorldMatrix(true,false);
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(view,deck.matrixWorld));
    }
    for(const {row,boxes} of rows){
      let end=boxes.length;
      while(view && end && !frustum.intersectsBox(boxes[end-1]))end--;
      row.count=end;
      row.visible=end>0;
    }
  };
}

// Dimensions are driven by the two arch faces. Use world distances here
// to keep the lamps round and the fluted shafts circular at any radius.
function* gallery(deck,arches,low){
  const rand=random(132);
  const end=bridgeRadius-.155,reach=end-.158,archCount=10;
  const floor=texture(768,768,c=>{
    c.fillStyle='#563829';c.fillRect(0,0,768,768);
    for(let i=0;i<8;i++){
      for(let j=0;j<=6;j++){
        const x=j*128-(i%2)*64,y=i*96;
        c.fillStyle=['#bd8b5e','#c5986b','#be9365','#b18458'][Math.floor(rand()*4)];
        c.fillRect(x,y,126,94);
        c.fillStyle='#ffe2a475';c.fillRect(x+1,y+1,125,2);c.fillRect(x+1,y+1,2,94);
      }
    }
    for(const dir of [-1,1]){
      c.save();c.translate(384,0);c.scale(dir,1);
      c.fillStyle='#623a28';c.fillRect(147,0,53,768);
      for(const x of [133,151,195,212]){
        c.fillStyle='#5e3827';c.fillRect(x,0,4,768);
        c.fillStyle='#f6cc82';c.fillRect(x+2,0,3,768);
      }
      for(let i=0;i<16;i++){
        c.save();c.translate(174,i*48);c.rotate(Math.PI/4);
        c.strokeStyle='#f1c280';c.lineWidth=3;c.strokeRect(-15,-15,30,30);
        c.fillStyle='#bd7148';c.fillRect(-8,-8,16,16);c.restore();
      }
      c.restore();
    }
    for(let i=0;i<4;i++){
      c.save();c.translate(384,i*192+48);c.rotate(Math.PI/4);
      c.strokeStyle='#6b412d';c.lineWidth=3;c.strokeRect(-26,-26,52,52);
      c.fillStyle='#81472b';c.fillRect(-20,-20,40,40);
      c.fillStyle='#ffdc8d';c.fillRect(-10,-10,20,20);c.restore();
    }
    for(let i=0;i<(low?2000:15000);i++){
      c.fillStyle=rand()<.5?'#12051033':'#ffce8b35';
      c.fillRect(rand()*768,rand()*768,rand()*6,rand()*3);
    }
  });
  yield;
  floor.wrapT=T.RepeatWrapping;floor.repeat.y=6;
  mesh(deck,tile(new T.BoxGeometry(.61,.083,2*end),1,6),surface('ashlar',0xb28359,.005),-.104);
  const paving=mesh(deck,new T.PlaneGeometry(.61,2*end),new T.MeshStandardMaterial({
    map:floor,bumpMap:textureMap('marble'),bumpScale:.006,roughness:.65}),-.062);
  paving.rotation.x=-Math.PI*.5;
  const limestone=surface('marble',0xf3cb98,.003);
  const gilded=surface('forged',0xd59244,.0012);
  const shaft=moulding([
    [.041,-.062],[.041,-.056,1],[.043,-.054,1],[.043,-.05,1],[.037,-.048],
    [.036,-.044],[.03,-.034],[.03,-.031,1],[.032,-.03,1],[.033,-.027,1],
    [.03,-.024,1],[.025,-.023],[.024,-.019,0,12],[.021,.094,0,12],
    [.023,.099,1],[.026,.101,1],[.026,.105,1],[.023,.107],
    [.024,.111],[.03,.12],[.04,.126],[.041,.128,1],[.043,.13,1],[.043,.134]
  ],low?24:48);
  function arcadeRow(g,mat,sides,x=0,y=0,z=0,stride=1,coloured=false){
    const row=new T.InstancedMesh(g,mat,Math.ceil(archCount/stride)*sides);
    const m=new T.Matrix4();
    for(let i=0;i<row.count;i++){
      const n=archCount-1-Math.floor(i/sides)*stride;
      row.setMatrixAt(i,m.makeTranslation(i%2?-x:x,y,reach-n*2*reach/(archCount-1)+z));
      if(coloured)row.setColorAt(i,new T.Color(n<archCount/2?0xffce6f:0xff9b54));
    }
    deck.add(row);
    return row;
  }
  const columnX=.235,seat=.142;
  arcadeRow(shaft,[limestone,gilded],2,columnX);
  arcadeRow(new T.BoxGeometry(.091,.009,.091),limestone,2,columnX,seat-.0045);
  const rib=moulding([
    [.265,-.025],[.265,.025],[.247,.025,1],[.246,.028,1],[.24,.028,1],[.239,.025],
    [.216,.025,1],[.214,.03,1],[.205,.03,1],[.204,.028,1],[.204,-.028,1],
    [.205,-.03,1],[.214,-.03,1],[.216,-.025],[.239,-.025,1],[.24,-.028,1],
    [.246,-.028,1],[.247,-.025],[.265,-.025]
  ],low?32:64,true);
  arcadeRow(tile(rib.scale(1,.66,1),8),[limestone,gilded],1,0,seat);
  arcadeRow(new T.BoxGeometry(.038,.054,.072),limestone,1,0,seat+.148);
  arcadeRow(new T.BoxGeometry(.091,.009,.091),limestone,2,columnX,-.058);
  // Return the arch moulding down the inner face of each entrance.
  const opening=.71*bridgeRadius*Math.tan(Math.PI/arches);
  const reveal=moulding([[opening+.043,-.021],[opening+.043,.021],[opening+.034,.021,1],
    [opening+.029,.025],[opening,.025],[opening,-.025],[opening+.043,-.021]],40,true);
  reveal.scale(1,.15/opening,1);
  const innerRims=new T.InstancedMesh(reveal,[limestone,gilded],2);
  const jambs=new T.InstancedMesh(new T.BoxGeometry(.043,.19,.05),limestone,4);
  const m=new T.Matrix4();
  for(let i=0;i<2;i++){
    const z=(i?-1:1)*(bridgeRadius-.22);
    innerRims.setMatrixAt(i,m.makeTranslation(0,.124,z));
    for(let j=0;j<2;j++)jambs.setMatrixAt(i*2+j,m.makeTranslation((j?-1:1)*(opening+.0215),.029,z));
  }
  deck.add(innerRims,jambs);
  const diamond=new T.BoxGeometry(.018,.018,.075).rotateZ(Math.PI/4);
  arcadeRow(diamond,gilded,1,0,seat+.148);
  yield;
  vault(deck,end,reach,seat,archCount);
  const glow=new T.MeshBasicMaterial({transparent:true,opacity:.37,depthWrite:false,alphaMap:halo(),blending:T.AdditiveBlending});
  const glass=new T.MeshBasicMaterial({map:texture(512,128,c=>{
    const flame=c.createLinearGradient(0,0,0,128);
    ['#ae5420','#fff289','#fffad1','#ffd469','#c67335'].forEach((col,i)=>flame.addColorStop(i*.25,col));
    c.fillStyle=flame;c.fillRect(0,0,512,128);
    for(let i=0;i<8;i++){
      c.fillStyle='#633237';c.fillRect(64*i,0,4,128);
      c.save();c.translate(64*i+34,64);c.rotate(Math.PI/4);c.lineWidth=3;
      c.strokeStyle='#923c23';c.strokeRect(-15,-15,30,30);c.restore();
    }
  })});
  // Hang a single pair from every third rib, including both entrances.
  const lamp=(geometry,material,y)=>arcadeRow(geometry,material,2,.177,y,0,3,material!==gilded);
  const frame=[new T.CylinderGeometry(.002,.003,.091,6).translate(0,.054,0)];
  for(const y of [-.022,.013])frame.push(new T.CylinderGeometry(.018,.019,.005,8).translate(0,y,0));
  for(const y of [-.012,.003])frame.push(new T.TorusGeometry(.016,.00085,4,8).rotateX(Math.PI/2).translate(0,y,0));
  lamp(join(frame),gilded,.118);
  lamp(turned([[.001,-.034],[.014,-.023],[.017,.009],[.008,.021],[.001,.031]],8),glass,.118);
  lamp(new T.PlaneGeometry(.131,.131),glow,.118);
  lamplight(deck,reach);
  const sparks=[];
  for(let i=0;i<270;i++)sparks.push((rand()-.5)*.54,rand()*.32-.055,(rand()*2-1)*reach);
  const motes=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(sparks,3)),
    new T.PointsMaterial({color:0xffcc79,size:.004,alphaMap:halo(),transparent:true,opacity:.65,depthWrite:false}));
  deck.add(motes);
  return motes;
}

// Only geometry and placement data cross the worker boundary. Text and
// hand-painted textures use the same local fonts and canvas as before.
export function* masonry(low){
  const rand=random(1967);
  const facade={windows:Array.from({length:6},()=>rand()>=.84),
    pairs:windowPattern(3,rand),wide:windowPattern(5,rand)};
  const layers=[];
  for(const i of tiers.keys()){
    yield;
    const r=radii[i],stone=i>=6?'brick':'sandstone';
    const layer=course(i,r,stone);
    const {ring}=layer;
    ring(r-.23,.386,.128,stone,r-.23,{windows:'glow'});
    ring(r+.04,.332,-.246,i?'pairs':'wide',r+.04,{letters:'letters'});
    ring(r+.072,.034,-.429,'limestone',r+.117);
    ring(r+.101,.015,-.0725,'limestone');
    ring(r+.009,.041,.3415,i===4?'bronze':stone,r+.051);
    ring(r+.115,.021,.3725,'limestone');
    ring(r+.156,.07,.418,'cornice');
    ring(r+.163,.015,.4605,'limestone');
    ring(r+.101,.02,-.09,stone,r+.091,{inner:r+.037});
    ring(r+.12,.012,-.103,'limestone',r+.127,{inner:r+.04});
    ring(r+.125,.024,-.4,stone,r+.064,{inner:r+.038});
    arcade(r,stone,rand,i,layer,low);
    if(i===tiers.length-1)summit(layer,rand);
    if(i===0){
      ring(r+.17,.13,-.511,stone,r+.034);
      ring(r+.032,.053,-.6,'limestone');
    }
    layers.push(layer);
  }
  yield;

  // Rough shards hang below the lowest course of masonry. The smallest
  // ones drift independently beside the tower, echoing the opening gate.
  const rock=flatShard(low?1:2);
  const basalt=new T.InstancedMesh(rock,undefined,155);
  const body=new T.Object3D();
  for(let j=0;j<basalt.count;j++){
    const a=rand()*tau;
    let r=2.1+Math.sqrt(rand())*1.93;
    const d=.075+rand()*.34;
    const support=Math.cos(a)>.77 && r>3.32;
    if(support)r=Math.min(r,3.98-d);
    body.position.set(r*Math.sin(a),-.565,r*Math.cos(a));
    body.rotation.set(.21*rand(),rand()*tau,rand()*.29);
    body.scale.set(d,d*(1.52-r*.24),d);
    body.updateMatrix();basalt.setMatrixAt(j,body.matrix);
    basalt.setColorAt(j,new T.Color([0xaa673e,0x794427,0xdd9756][j%3]));
  }
  layers[0].attach(basalt,'rocks','basalt');
  const stones=Array.from({length:66},()=>({
    az:rand()*tau,y:rand()*6.8-3.1,r:rand(),size:.013+rand()**4*.098
  }));
  const floors=layers.map(layer=>layer.finish());
  const batches=yield* bake(floors);
  return {floors,batches,facade,stones};
}

export function* buildTower(root,low=false,packet){
  const {floors,batches,facade,stones}=packet || (yield* masonry(low));
  const sun=new T.DirectionalLight(0xffefd0,4.4);
  const edge=new T.DirectionalLight(0xff9556,3.1);
  sun.position.set(-6,4,3.1);edge.position.set(1,3,-4);
  const ambient=new T.HemisphereLight(0xd2e5e9,0xa35e45,.72);
  root.add(sun,edge,ambient);
  const sandstone=surface('ashlar',0xffdfad,.009);
  const brick=surface('ashlar',0xd58554,.008);
  const limestone=lit(0xf9dbac),bronze=surface('forged',0xb27745,.002);
  const cornice=surface('marble',0xe0b57f,.002);
  const glow=windows(facade.windows),pairs=clerestory(facade.pairs),wide=clerestory(facade.wide);
  const interior=new T.Group();
  const decks=[],scatter=[];
  const materials={
    sandstone,brick,limestone,bronze,cornice,glow,pairs,wide,detail:lit(0xffffff),
    marble:surface('marble',0xffdda1,.003),terra:surface('marble',0xef985d,.003),
    metal:surface('forged',0xd88a40,.001),red:surface('ashlar',0xe98246,.008),
    basalt:surface('basalt',0xffffff,.083,{flatShading:true})
  };
  let motes,bridgeMap;
  for(const [i,floor] of floors.entries()){
    yield;
    const deck=new T.Group();
    root.add(deck);
    const letters=inscription(tiers[i],(radii[i]+.04)*floor.sector,i===4,low);
    if(i===4){
      yield;
      deck.add(interior);
      motes=yield* gallery(interior,floor.arches,low);
      bridgeMap=letters.map;
    }
    materials['letters'+i]=letters;
    scatter.push(animateCourse(deck,floor));
    decks.push(deck);
  }
  yield;
  const clipGallery=galleryVisibility(interior);
  const clouds=cloudBanks(root);
  const pitch={value:1};
  const visible=new Uint8Array(floors.reduce((n,f)=>n+f.chunks.length,0)).fill(1);
  const matrices=table(new Float32Array(visible.length*16),4);
  const shape=table(batches.shape),bays=table(batches.placement);
  // Compile the facade as one set. Texture and buffer uploads are
  // spread across frames by the preloader.
  const facadeMesh=new T.Object3D();
  root.add(facadeMesh);
  const surfaces=[];
  const previous=visible.slice();
  for(const item of batches.output){
    const material=materials[item.key];
    terraces(material,pitch,matrices,shape,bays);
    let mesh;
    if(item.joint){
      mesh=instances(item,material);
      mesh.geometry.setAttribute('joint',new T.InstancedBufferAttribute(item.joint,1));
    }else{
      const geo=new T.BufferGeometry();
      geo.setAttribute('corner',new T.BufferAttribute(item.corners,2));
      geo.setAttribute('joint',new T.BufferAttribute(item.joints,1));
      geo.setIndex(new T.BufferAttribute(item.index,1));
      geo.addGroup(0,item.index.length,0);
      geo.boundingSphere=new T.Sphere(new T.Vector3(),6);
      mesh=new T.Mesh(geo,[material]);
    }
    mesh.frustumCulled=false;
    mesh.name=item.key;
    mesh.matrixAutoUpdate=false;
    facadeMesh.add(mesh);
    surfaces.push({mesh,ranges:item.ranges});
  }
  surfaces[0].mesh.geometry.addEventListener('dispose',()=>{
    matrices.dispose();shape.dispose();bays.dispose();
  });
  const seeds=new Float32Array(stones.flatMap(({az,y,r,size})=>[az,y,r,size]));
  const debris=animated(root,shard(low?1:2),surface('basalt',0xa34e25,.014),seeds,`
    float a=seed.x+motionTime*.081+phase;
    float radius=3.35-seed.y*.295+seed.z*.89;
    vec3 p=vec3(radius*sin(a),seed.y+sin(a*7.+motionTime*.52)*.19,radius*cos(a));
    float size=seed.w*(cos(a)>.28 && abs(p.x)<1.9?.09:1.);
    return pose(p,vec3(motionTime*.36+seed.x,seed.x,motionTime*.24-seed.y),vec3(size));
  `);
  let gathered=0,settled=false,aligned=false;
  const paint=({camera,alignment,stack,px,py,now,dt,offset=0,w=640,exit=0})=>{
    const goal=stack===null?alignment:Number(stack);
    gathered+=(goal-gathered)*(1-Math.exp(-dt*7.4));
    if(Math.abs(goal-gathered)<.00001)gathered=goal;
    const level=smooth(.018,.335,exit);
    const gap=(1-gathered)*(1-level);
    // Pointer movement rotates the parent. Aligned decks retain the
    // same local transforms until separation or the start of the dive.
    aligned=gap===0 && exit===0;
    if(!aligned)settled=false;
    pitch.value=(1-smooth(0,.084,exit))*(1-.83*gap);
    clouds(now,exit,gap);
    sun.position.x=-6+smooth(.13,.33,exit);
    ambient.intensity=.72+.48*smooth(.13,.33,exit);
    const angle=.026+py*.056+.21*gap+.105*smooth(.08,-.56,offset);
    const distance=24-gap*6;
    const span=Math.max(w<420?10:10.35,9.24/camera.aspect)+3.6*gap;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(span/(2*distance)));
    camera.position.set(0,distance*Math.sin(angle),distance*Math.cos(angle));
    camera.lookAt(0,0,0);
    // Match the dolly speed at the handoff, before the near doorway.
    // A cubic carries that velocity into a nearly constant-speed crossing.
    const handoff=.36,finish=.69;
    const dive=t=>bridgeRadius+approach(t,.142,.495,distance-bridgeRadius,.52);
    const u=smooth(handoff,finish,exit);
    const start=dive(handoff),travel=-bridgeRadius-.74-start;
    const v=(exit-handoff)/(finish-handoff);
    const slope=(dive(handoff+.0001)-dive(handoff-.0001))*(finish-handoff)/.0002;
    const z=exit<handoff ? dive(exit) : start+v*travel+(slope-travel)*v*(1-v)**2;
    camera.position.y=mix(camera.position.y,.425,level);
    camera.position.z=mix(camera.position.z,z,smooth(.09,.239,exit));
    const sway=Math.sin(u*tau);
    camera.position.x=.016*sway;
    camera.rotation.x=camera.rotation.x*(1-level)+.074*Math.sin(u*Math.PI);
    camera.rotation.z=.21*Math.sin(Math.PI*level)+.023*sway;
    camera.updateProjectionMatrix();
    root.rotation.y=(px*.15+.018*Math.sin(now*.33))*(1-level);
    root.rotation.z=gap*.1;
    root.position.y=.38*gap+(.24*smooth(.08,-.56,offset)-.08)*(1-level);
    const spread=smooth(.024,.225,exit);
    if(!settled)decks.forEach((deck,i)=>{
      const dir=i%2?-1:1;
      // The gallery makes exactly one revolution, locking both arches
      // onto the viewing axis before the camera reaches the opening.
      const turn=i===4 ? smooth(.029,.29,exit) :
        smooth(.013+(7-i)*.004,.394,exit)*(1.02+i*.083);
      deck.position.y=(i-3.5)*(.91+.246*gap)-.09+(i-4)*spread*.282;
      deck.position.x=dir*gap*(.33+.18*Math.sin(now+i));
      deck.rotation.y=dir*(tau*turn+gap*(1.11+i*.32+Math.sin(now*.63+i)*.76));
      // Change the engraving only while its face points away from the viewer.
      if(i===4)bridgeMap.offset.y=deck.rotation.y>Math.PI?0:.5;
      deck.rotation.z=dir*(.055*gap+(i===4?0:.19*spread));
      scatter[i].move(exit);
    });
    debris(now,gap);
    glow.color.setScalar(.92+.08*Math.sin(now*3));
    motes.position.y=Math.sin(now*.86)*.025;
    // The drum obscures the bridge until the radial cuts separate.
    interior.visible=exit>.19;
    motes.visible=exit>.24;
  };
  const view=new T.Matrix4();
  let inGallery=false;
  paint.cull=(camera,exit,renderer)=>{
    if(settled)return;
    settled=aligned;
    if(exit>=.1){
      camera.updateMatrixWorld();
      root.updateWorldMatrix(true,false);
      view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    }
    clipGallery(exit>=.335?view:null);
    for(const course of scatter)course.write(matrices.image.data,visible,exit>=.1?view:null);
    const changed=visible.some((v,i)=>previous[i]!==v);
    // Once the last moving floor has left, the remaining bridge is
    // fixed. Only a change of visible blocks can alter the pose texture.
    if(exit<.46 || !inGallery || changed){
      matrices.needsUpdate=true;
      renderer?.initTexture(matrices);
    }
    inGallery=exit>=.46;
    if(!changed)return;
    previous.set(visible);
    for(const {mesh,ranges} of surfaces){
      if(mesh.isInstancedMesh){
        let last=ranges.length;
        while(last && !visible[ranges[last-2]])last-=2;
        mesh.count=ranges[last+1]??mesh.instanceMatrix.count;
        mesh.visible=mesh.count>0;
        continue;
      }
      // Never re-upload the index buffer while flying through the tower.
      // Split only at large gaps. The vertex shader skips shorter gaps.
      const g=mesh.geometry;
      g.clearGroups();
      let first=0,end=0;
      for(let j=0;j<ranges.length;j+=2){
        if(!visible[ranges[j]])continue;
        const start=ranges[j+1];
        if(!end || start-end>=1500*3){
          if(end)g.addGroup(first,end-first,0);
          first=start;
        }
        end=ranges[j+3]??g.index.count;
      }
      if(end)g.addGroup(first,end-first,0);
      mesh.visible=end>0;
    }
  };
  return paint;
}
