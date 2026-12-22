import {clamp,smooth} from './landscape.js?v=cfbde027c555';
import {DataTexture,LinearFilter} from '../vendor/three/three.module.min.js';

export const mix=(a,b,t)=>a+(b-a)*t;
export const tau=Math.PI*2;

// Keep nearby particles round even when the camera is inside a swarm.
export function halo(){
  const pixels=new Uint8Array(32*32*4);
  for(let y=0;y<32;y++)for(let x=0;x<32;x++){
    const r=Math.hypot(x-15.5,y-15.5)/15.5;
    pixels[4*(32*y+x)+1]=255*(.72*smooth(.67,.14,r)+.28*smooth(1,.08,r));
  }
  const map=new DataTexture(pixels,32,32);
  map.magFilter=map.minFilter=LinearFilter;
  map.needsUpdate=true;
  return map;
}

// The entrance and exit margins are measured in screen heights. All paths
// can be sampled backwards or from a deep link without playing a timeline.
export function flight(top,length,height,lead=0,cue){
  const distance=height*.79+lead-top;
  const total=length+height*.55+lead;
  if(!cue)return {t:clamp(distance/total),distance};
  // Spend the extra scroll inside the shot, without slowing the approach
  // to the door or moving the arrival at the next section.
  const extra=length*cue.share,base=total-extra;
  const span=(cue.end-cue.start)*base;
  const read=clamp((distance-cue.start*base)/(span+extra));
  const eased=mix(read,smooth(0,1,read),Math.min(1,span/extra));
  return {t:clamp((distance-extra*eased)/base),distance,read};
}

// The stationary destination is the centre of the front card in the
// sticky column. The incoming section's top still moves with native scroll.
export function cardLanding(entry,w,h,dock){
  const remaining=1-smooth(.655,.945,entry);
  return {
    x:(w*.5-dock.left-dock.pivotX)*remaining,
    y:(h*.52-dock.top-dock.pivotY)*remaining,
    angle:-24*remaining,
    scale:.16+.84*smooth(.6,.945,entry)
  };
}

// On phones the article comes before the interactive deck. Fly the card
// past the lens, then hand it to the document while both poses are offscreen.
// No scroll offset is subtracted from a natively scrolling parent.
export function phoneCardFlight(entry,w,h,dock){
  const rise=smooth(.724,.98,entry);
  return {
    x:w*.5-dock.left-dock.pivotX,
    y:mix(.52*h,-dock.height,rise)-dock.pivotY,
    angle:-24*(1-smooth(.62,.85,entry)),
    scale:.16+.84*smooth(.60,.90,entry)
  };
}

// On a phone the destination crosses the frame before the article.
// Let the middle of the spiral and the card swarm play on their own.
// Start at zero projected size, then catch the original path before exit.
export function phoneArrival(entry){
  const rise=smooth(.688,.977,entry);
  const approach=smooth(.58,.808,entry);
  const scale=(.98*smooth(.41,.928,entry)+.02)*(1-.29*rise);
  return {y:.52-.93*rise,scale:scale*approach};
}

// A tall crown reaches the header well before the next landscape enters.
// Start when the tower itself is framed. Keep the end of the flight fixed
// so the following chapter and its controls land in the same place.
export function towerLead(tower,passage,height){
  const centre=tower.top+tower.height/2;
  const target=Math.min(.54*height,Math.max(.465*height,110+tower.height*.5));
  return Math.max(0,target-centre+passage.top-.79*height);
}

// A long establishing shot, then a short macro move through the opening.
// Exponential approach keeps the apparent magnification change controlled.
export function approach(t,start,finish,distance,radius){
  const u=smooth(start,finish,t);
  return (distance+radius)*Math.pow(radius/(distance+radius),u)-radius*(1+.35*u);
}

export function lens(camera,angle){
  camera.fov=angle;
  camera.rotation.set(0,0,0);
  camera.updateProjectionMatrix();
}

export function frame(camera,x,y,width,height){
  const projection=camera.projectionMatrix;
  projection.elements[8]=1-2*x/width;
  projection.elements[9]=2*y/height-1;
  camera.projectionMatrixInverse.copy(projection).invert();
}
