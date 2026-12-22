// Generate seamless surface maps once, outside of the render loop.
// The height fields are lit with a grazing key so that even unlit shaders
// and very small props retain some of the fine relief after mipmapping.
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { random, smooth } from '../assets/js/landscape.js';
const rand=random(4138);
const table=Float32Array.from({length:65536},()=>rand()*2-1);
const wrap=(n,m)=>(n%m+m)%m;
const mix=(x,y,t)=>x+(y-x)*t;
const ease=t=>t*t*(3-2*t);
const tau=2*Math.PI;
function noise(x,y,n,m=n,seed=0){
  x*=n;y*=m;
  const i=Math.floor(x),j=Math.floor(y);
  const a=wrap(i,n),b=wrap(i+1,n),c=wrap(j,m),d=wrap(j+1,m);
  const h=(p,q)=>table[(p+q*241+seed*547)&65535];
  const u=ease(x-i);
  return mix(mix(h(a,c),h(b,c),u),mix(h(a,d),h(b,d),u),ease(y-j));
}
function fbm(x,y,n=4,m=n){
  let sum=0;
  for(let i=0;i<6;i++)sum+=noise(x,y,n<<i,m<<i,i)*.56**i;
  return sum;
}
function save(name,canvas,quality=86){
  writeFileSync(new URL('../assets/art/'+name+'.webp',import.meta.url),canvas.toBuffer('image/webp',quality));
}
function surface(name,fn,n=512){
  const canvas=createCanvas(n,n),ctx=canvas.getContext('2d');
  const data=ctx.createImageData(n,n),z=new Float32Array(n*n);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++)z[j*n+i]=fn(i/n,j/n,rand()-.5);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i;
    const shade=(z[j*n+wrap(i+1,n)]-z[j*n+wrap(i-1,n)]+z[wrap(j+1,n)*n+i]-z[wrap(j-1,n)*n+i])*.39;
    data.data.fill(z[k]+shade,k*4,k*4+3);data.data[k*4+3]=255;
  }
  ctx.putImageData(data,0,0);
  save(name,canvas);
}
function rock(x,y,g){
  const h=fbm(x,y,5),v=fbm(x+h*.04,y,8,4);
  const cracks=Math.abs(fbm(x+v*.061,y+h*.08,6,5));
  const ash=Math.abs(noise(x,y,70,114));
  return 177+h*39+v*21+g*35-74*smooth(.056,.002,cracks)-48*smooth(.76,.98,ash);
}
surface('basalt',rock);
surface('marble',(x,y,g)=>{
  const v=fbm(x,y,4,6);
  const thread=fbm(x+.078*v,y+.087*v,4,2);
  return 203+v*25+thread*26+g*19-62*smooth(.09,0,Math.abs(thread))+28*smooth(.05,0,Math.abs(thread-.12));
});
surface('ashlar',(x,y,g)=>{
  const p=fbm(x,y,12),u=(x+.004*p)*5,v=(y+.004*p)*10;
  const row=Math.floor(v),col=Math.floor(u+.5*row);
  const s=wrap(u+.5*row,1),t=wrap(v,1);
  const gap=Math.min(s*2,2-2*s,t,1-t);
  const shade=table[wrap(row,10)*5+wrap(col,5)]*24;
  const limestone=206+shade+27*p+14*fbm(x,y,6,30)+g*31-37*smooth(.6,.95,noise(x,y,153));
  return mix(79+g*24,limestone,smooth(.012,.065,gap))+(t<.12?23:-14)*smooth(.13,.04,gap);
});
surface('oak',(x,y,g)=>{
  const wave=fbm(x,y,5,2);
  const knots=Math.hypot(wrap(x+.24, .5)-.25,(wrap(y+.3,.5)-.25)*.46);
  const bend=.046*wave-.059*smooth(.14,.012,knots);
  const cut=x+bend;
  const grain=fbm(cut,y,24,3);
  const rings=.5+.5*Math.sin(tau*(cut*26+.55*grain));
  return 192+wave*26+grain*43+g*22-48*rings**7-112*smooth(.026,0,knots)+noise(cut,y,240,9)*26;
});
surface('forged',(x,y,g)=>{
  const dent=fbm(x,y,8), scratches=noise(x,y,14,230);
  return 209+dent*23+g*23+scratches*27-49*smooth(.69,.94,scratches)
    -77*smooth(.985,.999,Math.cos(tau*(x*6+y*3+fbm(x,y,4)*.03)))*smooth(.24,.75,dent);
});
surface('hide',(x,y,g)=>{
  const pores=noise(x,y,128),creases=fbm(x,y,9);
  return 187+pores*26+creases*31+g*31-58*smooth(.1,0,Math.abs(creases));
});
surface('loam',(x,y,g)=>{
  const packed=fbm(x,y,13,22);
  return rock(x,y,g)*.68+65+packed*47-45*smooth(.47,.78,noise(x,y,67,48));
});

// Brass tooling on dark hide. The same compass appears on the flying pages.
function tooling(c,ink,radius){
  c.save();
  c.scale(radius/100,radius/100);c.strokeStyle=c.fillStyle=ink;
  const circle=(r,w)=>{c.lineWidth=w;c.beginPath();c.arc(0,0,r,0,tau);c.stroke()};
  for(const r of [99,96,81,78,40,36,19,14])circle(r,r===81?2:.76);
  for(let i=0;i<96;i++){
    c.rotate(tau/96);
    c.fillRect(-.46,85,.92,i%6?4:9);
    if(i%12===0){
      c.beginPath();c.moveTo(0,79);c.lineTo(13,31);c.lineTo(0,19);c.lineTo(-13,31);c.closePath();c.stroke();
      c.beginPath();c.moveTo(0,73);c.lineTo(8,32);c.lineTo(0,24);c.fill();
    }
  }
  c.rotate(Math.PI/4);c.fillRect(-6,-6,12,12);c.restore();
}
// Keep the paper and leather grain independent of the surface list.
const grain=random(409800746);
for(const page of [false,true]){
  const canvas=createCanvas(384,576),c=canvas.getContext('2d');
  const ink=page?'#784a34':'#e6b56c';
  const base=c.createRadialGradient(192,288,48,192,288,340);
  base.addColorStop(0,page?'#fff5cf':'#4c294b');base.addColorStop(1,page?'#c88044':'#160f24');
  c.fillStyle=base;c.fillRect(0,0,384,576);
  for(let i=0;i<45000;i++){
    c.fillStyle=grain()<.5?'#24070d25':'#ffce861e';
    c.fillRect(384*grain(),576*grain(),grain()*4,grain()*2);
  }
  c.strokeStyle=ink;
  for(const k of [14,21,32]){
    c.lineWidth=k===21?4:1;c.beginPath();c.roundRect(k,k,384-k*2,576-k*2,26);c.stroke();
  }
  c.translate(192,288);tooling(c,ink,page?103:147);
  for(let side=0;side<2;side++){
    c.rotate(Math.PI);
    if(page){
      c.fillStyle=ink;
      for(let y=128;y<236;y+=12)for(let x=-129;x<124;x+=grain()*14+5){
        c.fillRect(x,y,4+grain()*11,2);c.fillRect(x,y-grain()*6,1.5,8);
      }
    }else{
      for(const x of [-110,110]){
        c.save();c.translate(x,203);tooling(c,ink,39);c.restore();
      }
      c.lineWidth=2;c.strokeRect(-42,168,84,54);
      c.save();c.translate(0,195);c.rotate(Math.PI/4);c.strokeRect(-28,-28,56,56);
      c.fillStyle=ink;c.fillRect(-9,-9,18,18);c.restore();
    }
  }
  save(page?'folio':'compass',canvas,91);
}
