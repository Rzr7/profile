import * as T from '../vendor/three/three.module.min.js';

const library=new Map();
let onReady;
export function warmMaps(upload){onReady=upload}
// Prepare the final pixel orientation asynchronously. Passing an HTML
// image to WebGL can force a synchronous conversion during a swipe.
export function loadMap(url,ready){
  const map=new T.Texture();
  if(typeof Image==='undefined' && typeof createImageBitmap==='undefined')return map;
  let disposed=false;
  map.addEventListener('dispose',()=>{
    if(!disposed)map.image?.close?.();
    disposed=true;
  });
  function upload(image){
    if(disposed){image.close?.();return}
    map.image=image;
    map.needsUpdate=true;
    ready?.(map);
  }
  const fallback=()=>{
    if(disposed)return;
    // A worker has no HTMLImageElement. Retry through the page renderer
    // if this browser cannot decode an asset in the worker.
    if(typeof Image==='undefined')throw Error('Worker image decode failed');
    new T.ImageLoader().load(url,upload);
  };
  if(typeof createImageBitmap==='function'){
    new T.ImageBitmapLoader().setOptions({imageOrientation:'flipY',premultiplyAlpha:'none'})
      .load(url,image=>{
        map.flipY=false; // ImageBitmap already uses WebGL's bottom-left origin.
        upload(image);
      },undefined,fallback);
  }else fallback();
  return map;
}

// One mip chain per surface, shared across chapters. Coordinates belong to
// the meshes, so the grain follows each fragment when it separates.
export function textureMap(name){
  if(library.has(name))return library.get(name);
  const ext=['undergrowth','flowers','duel-star'].includes(name)?'.png':'.webp';
  const source=new URL('../art/'+name+ext,import.meta.url);
  const map=loadMap(source.href,onReady);
  map.name=name;
  if(name!=='duel-star')map.wrapS=map.wrapT=T.RepeatWrapping;
  map.anisotropy=4;
  // The card shader samples display colours directly. Standard materials
  // expect the illustrated folio to be decoded into linear light first.
  if(['folio','duel-frame','meadow-turf','flowers'].includes(name))map.colorSpace=T.SRGBColorSpace;
  library.set(name,map);
  return map;
}

export function disposeMaps(){
  onReady=undefined;
  for(const map of library.values())map.dispose();
  library.clear();
}

export function surface(name,color=0xffffff,relief=.006,options={}){
  const map=textureMap(name);
  const metal=name==='forged';
  const material=new T.MeshStandardMaterial({
    color,map,bumpMap:map,bumpScale:relief,
    roughness:metal ? .38 : .81,metalness:metal ? .34 : 0,...options
  });
  if(material.map===material.bumpMap)material.onBeforeCompile=sharedHeight;
  return material;
}

// For one texture and one UV transform the centre of Three's forward
// difference is already in sampledDiffuseColor. Keep both neighbour
// lookups, their derivatives and anisotropic filtering exactly as before.
const bump=T.ShaderChunk.bumpmap_pars_fragment
  .replace('dHdxy_fwd()','dHdxy_fwd(float centre)')
  .replace('texture2D( bumpMap, vBumpMapUv ).x','centre');
const normal=T.ShaderChunk.normal_fragment_maps.replace('dHdxy_fwd()','dHdxy_fwd(sampledDiffuseColor.x)');
function sharedHeight(shader){
  if(!shader.fragmentShader)return;
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <bumpmap_pars_fragment>',bump)
    .replace('#include <normal_fragment_maps>',normal);
}

// Keep the base shader and its cache identity when a scene adds its own
// lighting. Gallery materials can be shared by multiple rows of arches.
export function lighting(material,edit){
  const shared=material.map && material.map===material.bumpMap;
  material.onBeforeCompile=shader=>{
    if(shared)sharedHeight(shader);
    edit(shader);
  };
  const key=String(edit)+(shared?' shared-height':'');
  material.customProgramCacheKey=()=>key;
}

export function tile(geo,x,y=x){
  const uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*x,uv.getY(i)*y);
  return geo;
}

// Break up the silhouette as well as the surface. Displace equal vertices
// identically, including those duplicated along a texture seam.
export function shard(detail=2){
  const g=new T.IcosahedronGeometry(1,detail);
  const pos=g.attributes.position;
  for(let j=0;j<pos.count;j++){
    const x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j);
    const s=1+.17*Math.sin(6*x+3*y)*Math.cos(5*z)-.08*Math.sin(15*y+2*z);
    pos.setXYZ(j,x*s+.12*y,Math.min(.83,y*s),z*s);
  }
  g.computeVertexNormals();
  return tile(g,3,1.5);
}

// Flat materials derive the face normal from screen derivatives. Share
// identical corners, but never weld across the UV seam. The drifting
// stones with smooth materials still use the original per-face normals.
export function flatShard(detail){
  const g=shard(detail);
  const {position,uv}=g.attributes;
  const vertices=[],coords=[],index=[],seen=new Map();
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    const u=uv.getX(i),v=uv.getY(i);
    const key=[x,y,z,u,v].join(',');
    if(!seen.has(key)){
      seen.set(key,seen.size);
      vertices.push(x,y,z);
      coords.push(u,v);
    }
    index.push(seen.get(key));
  }
  g.setIndex(index);
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  g.deleteAttribute('normal');
  return g;
}

// Revolve a moulding from a list of [radius, elevation] control points.
export function turned(profile,segments=32,flutes=0){
  const g=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments);
  if(flutes){
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const s=1-.064*Math.cos(flutes*Math.atan2(p.getX(i),p.getZ(i)));
      p.setXYZ(i,p.getX(i)*s,p.getY(i),p.getZ(i)*s);
    }
    g.computeVertexNormals();
  }
  return g;
}
