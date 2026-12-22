// Generate the scenic plates, static fallback, sharing preview and grain tile.
// All scenery comes from geometry and seeded noise, with no external assets.
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { random, landscape, framing, clamp, smooth } from '../assets/js/landscape.js';
const directory = 'assets/art/';
mkdirSync(directory,{recursive:true});
const rand=random(6252);
const table=Float32Array.from({length:65536},()=>rand()-.5);
function noise(x,y) {
  const xi=Math.floor(x),yi=Math.floor(y);
  const a=xi+yi*1697,fx=x-xi,fy=y-yi;
  const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
  return ((1-u)*table[a&65535]+u*table[(a+1)&65535])*(1-v)+v*((1-u)*table[(a+1697)&65535]+u*table[(a+1698)&65535]);
}
function fbm(x,y,m=7) {
  let n=0,f=1;
  for(let i=0;i<m;i++){n+=noise(x,y)*f;x=x*2.08+179;y=y*2.08+51;f*=.54}
  return n;
}
const mix=(a,b,t)=>a.map((v,i)=>v*(1-t)+b[i]*t);
const tile=createCanvas(112,112),g=tile.getContext('2d'),noisePixels=g.createImageData(112,112);
for(let i=0;i<noisePixels.data.length;i+=4){
  const value=rand()*255;
  noisePixels.data.set([value,value,value,255],i);
}
g.putImageData(noisePixels,0,0);
writeFileSync(directory+'dust.png',tile.toBuffer('image/png'));

function render(portrait){
  const spec=framing(portrait), h=portrait?1900:1440,w=Math.round(spec.aspect*h);
  const cx=w*spec.anchor,cy=spec.base*h,k=h*spec.scale/1000;
  const canvas=createCanvas(w,h),c=canvas.getContext('2d');
  const img=c.createImageData(w,h),data=img.data;
  const Y=112,r=278, sun=-174;
  const grain=()=>3.8*(rand()+rand()-1);
  function put(i,color,value=0){
    data[i]=color[0]+value;data[i+1]=color[1]+value;data[i+2]=color[2]+value;data[i+3]=255;
  }
  for(let j=0;j<h;j++) {
    const y=(j-cy)/k;
    if(y>=Y)break;
    const t=j/h;
    for(let i=0;i<w;i++){
      const x=(i-cx)/k, d=Math.hypot(x,y-sun), n=fbm(x*.0014,y*.014,5);
      const clouds=smooth(.19,.62,n)*smooth(-500,-135,y);
      const sky=mix([223,223,215],[255,234,201],smooth(.002,.56,t));
      const haze=Math.exp(-Math.abs(d-r)/210);
      let color=mix(sky,[255,172,111],haze*.57+smooth(-65,125,y)*.43);
      if(d<r){
        color=mix([245,53,24],[255,122,41],smooth(-440,5,y));
        color=mix(color,[255,212,117],smooth(-68,115,y)*.94);
        if(d>r-1.6)color=mix(color,[255,169,94],.6);
      }
      color=mix(color,[255,242,215],clouds*(d<r?.065:.33));
      put(4*(j*w+i),color,grain()+n*5);
    }
  }
  // Each ridge has a distinct silhouette, eroded gullies and atmospheric scattering.
  const peaks=[
    [[238,144,106],[255,188,128]],
    [[211,114,80],[250,162,100]],
    [[169,80,61],[233,124,80]],
    [[100,51,50],[190,88,58]],
    [[56,35,39],[138,63,45]],
    [[29,26,34],[89,42,37]],
  ];
  for(let l=0;l<peaks.length;l++){
    const heights=new Float32Array(w);
    for(let i=0;i<w;i++){
      const x=(i-cx)/k, side=x>0?1:0;
      const far=smooth(36+l*54,370+l*66,Math.abs(x));
      const n=fbm(x*.0051,14.61*l+1.9,8);
      let ht=22+(5-l)*4+(81+n*142+side*52)*far;
      ht+=85*Math.exp(-(((x+362+l*110)/112)**2))*far;
      ht+=86*Math.exp(-(((x-345-l*65)/170)**2))*far;
      ht*=1-smooth(175,483,-x)*(.66-.19*smooth(820,1200,-x));
      ht*=1-.1*l;
      heights[i]=Y-ht+l*6;
    }
    for(let i=0;i<w;i++){
      const x=(i-cx)/k;
      for(let j=Math.max(0,Math.floor(cy+heights[i]*k));j<Math.ceil(cy+Y*k);j++){
        let y=(j-cy)/k,d=y-heights[i],sx=x>=0?1:-1;
        const nv=fbm(x*.066+y*sx*.045,y*.019+l*58,5);
        const ridge=heights[Math.floor(Math.min(w-1,Math.max(0,i-(18+d*.35)*sx)))]-heights[i];
        const shade=clamp(ridge*.021+nv*.5+.14)*.65;
        const wash=clamp(d/152)*(.58-l*.051);
        const col=mix(mix(peaks[l][0],peaks[l][1],shade),[255,160,91],wash);
        put((j*w+i)*4,col,grain()+nv*9);
      }
    }
  }
  // Reflection with anisotropic ripples that stretch toward the camera.
  for(let j=Math.ceil(cy+Y*k);j<h;j++) {
    const y=(j-cy)/k,v=(y-Y),f=clamp(v/300);
    for (let i=0;i<w;i++) {
      const x=(i-cx)/k;
      const u=1/(.4+f*2.6);
      const q=fbm(x*.021*u,Math.log(v+5)*68,5);
      const p=fbm(x*.005*u,Math.log(v+12)*31,4);
      const gx=x+q*80+p*36;
      const row=Math.min(Math.floor(cy+Y*k)-2,Math.max(0,Math.floor(j-2*v*k+q*k*(v+85)*1.02)));
      const col=Math.max(0,Math.min(w-1,Math.round(cx+gx*k)));
      const ix=(row*w+col)*4;
      const glint=Math.exp(-Math.pow(gx/(160+f*46),2));
      const dark=clamp(smooth(.04,1,f)*.9+smooth(0,.63,q+p*.24)*.68);
      let color=mix([data[ix],data[ix+1],data[ix+2]],[233,103,64],.24);
      color=mix(color,[255,176,77],glint*.71);
      color=mix(color,[22,21,29],dark);
      const light=smooth(.23,.52,-q+.35*p)*glint;
      color=mix(color,[255,224,153],light);
      put(4*(j*w+i),color,grain()+p*18);
    }
  }
  c.putImageData(img,0,0);
  c.save();
  c.translate(cx,cy);c.scale(k,k);
  function path(points,col,line=0) {
    c.beginPath();for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    if(line){c.lineWidth=line;c.strokeStyle=col;c.stroke()}
    else {c.closePath();c.fillStyle=col;c.fill()}
  }
  // Fine cloud ribbons over the disc.
  for(let i=0;i<175;i++){
    const x=rand()*860-470,y=rand()*160-166;
    const dx=rand()**3*160,hh=.25+rand()**3*1.35;
    c.globalAlpha=rand()*.32;
    path([x,y,x+dx*.7,y-hh,x+dx,y,x+dx*.35,y+hh/3],'#ffe8bd');
  }
  c.globalAlpha=1;
  // A tiny migrating flock.
  for(let i=0;i<16;i++){
    const a=rand(),x=-357+a*188,y=-238-a*62+rand()*43,s=1.6+rand()*5.2;
    const d=(rand()-.5)*s;
    path([x-s,y-s*.48+d,x-s*.29,y-s*.37,x,y,x+s*.47,y-s*.64,x+s,y-s*.62-d,x+s*.4,y-s*.44,x,y+s*.29,x-s*.32,y-s*.18],'#3a2925');
  }
  // Near shore.
  for(let side of [-1,1]){
    for(let x=0;x<1800;x+=.55){
      const offset=side<0?(portrait?203:755):(portrait?163:344);
      const p=smooth(offset,offset+320,x);
      const n=fbm(x*.008,13+side*40);
      const y=375-p*145+n*p*128+fbm(x*.033,2+side)*p*40+(1-p)*158;
      c.fillStyle='#16151a';c.fillRect(x*side,y,1,680);
    }
  }
  const shade=c.createLinearGradient(0,180,0,440);
  shade.addColorStop(0,'rgba(8,10,19,0)');shade.addColorStop(1,'rgba(8,9,16,.69)');
  c.fillStyle=shade;c.fillRect(-2400,180,4800,480);
  const suffix=portrait?'-mobile':'';
  writeFileSync(directory+'valley'+suffix+'.webp',canvas.toBuffer('image/webp',84));
  c.lineJoin='round';
  for (const {color,points} of landscape()){
    c.beginPath();for (let [x,y] of points)c.lineTo(x,y);c.closePath();
    c.fillStyle=color;c.fill();c.strokeStyle=color;c.lineWidth=.4;c.stroke();
  }
  c.restore();
  writeFileSync(directory+'arrival'+suffix+'.webp',canvas.toBuffer('image/webp',86));
  if(!portrait){
    const og=createCanvas(1200,630),ctx=og.getContext('2d');
    ctx.drawImage(canvas,(1200-w*630/h)*spec.anchor,0,w*630/h,630);
    GlobalFonts.registerFromPath('assets/vendor/inter-tight/inter-tight-latin-wght-normal.woff2','Inter Tight');
    ctx.fillStyle='#111114';ctx.font='bold 124px "Inter Tight",Arial';ctx.letterSpacing='-5px';
    ctx.fillText('NIKITA',72,210);ctx.fillText('POPOV',72,310);
    ctx.letterSpacing='0px';ctx.font='26px "Inter Tight",Arial';
    ctx.fillText('AI Native Software Engineer',77,359);
    writeFileSync(directory+'share.jpg',og.toBuffer('image/jpeg',92));
  }
}
render(false);
render(true);
