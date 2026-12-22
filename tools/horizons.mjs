// Transparent foregrounds between the chapters. Mist hides the lower edge
// so the camera can move the foothills independently of the sky.
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { random,smooth } from '../assets/js/landscape.js';
const w=2200,h=680;
const worlds={
  dawn:['#d1724b','#b05043','#793c39','#57313b','#2d2736'],
  eclipse:['#bc6580','#87416b','#562450','#32193d','#130e21'],
  meadow:['#e1aa7f','#c37e63','#747249','#354d38','#142c29'],
  paper:['#c7c594','#b1b685','#90966b','#7e8558','#545943']
};
for(const [world,tones] of Object.entries(worlds)){
  const rand=random(817+world.charCodeAt(0));
  const canvas=createCanvas(w,h),c=canvas.getContext('2d');
  const field=Array.from({length:4096},()=>rand()-.5);
  function noise(x){
    const j=Math.floor(x);
    return field[j%4096]+(field[(j+1)%4096]-field[j%4096])*(x-j);
  }
  function ridge(x,seed){
    let n=0,f=.004,k=1;
    for(let i=0;i<8;i++){n+=noise(f*x+seed)*k;f*=2.07;k*=.54}
    return n;
  }
  const forest=world==='meadow'||world==='paper';
  const night=world==='eclipse';
  function tree(x,y,size){
    c.beginPath();
    c.moveTo(x,y-size);
    for(const dir of [1,-1]){
      for(let j=1;j<=7;j++){
        c.lineTo(x+dir*(.8+rand())*size*j/39,y-size+size*j/7);
        c.lineTo(x+dir*size*j/80,y-size+size*j/8.4);
      }
      c.lineTo(x,y+3);
      c.moveTo(x,y-size);
    }
    c.fill();
  }
  for(const [i,tone] of tones.entries()){
    c.fillStyle=tone;
    const heights=[];
    const near=night?1:.72;
    for(let x=0;x<w;x++){
      const side=Math.abs(x/w-.51)*2;
      const spread=smooth(.08,.98,side);
      const n=ridge(x,11*world.length+83*i);
      const spires=night?Math.max(0,noise(x*.011+101*i))**1.3*240:0;
      const y=380+i*32-(90+(forest?56:164)*spread)*(n+.24)-near*spread*174-spires;
      heights.push(y);
      c.fillRect(x,y,1,h);
      if(forest&&i>=1&&rand()>.42)tree(x,y+1,(.2+rand())*(2+i*i*2.7)*(.36+spread));
    }
    if(!forest)for(let x=1;x<w;x++){
      const y=heights[x];
      const slope=Math.min(1,Math.max(0,(heights[Math.min(x+15,w-1)]-y)*Math.sign(w/2-x)*.06));
      const len=(9+rand()*74)*slope;
      c.strokeStyle=night?'#ffc19b3d':'#ffd78b46';
      c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.sign(w/2-x)*len*.6,y+len);c.stroke();
    }
    if(night && i===2){
      for(const x of [115,326,587,823,1385,1404,1640,1908,2060]){
        const y=heights[x]-60-rand()*157;
        const width=7+rand()*24;
        c.fillRect(x,y,width,heights[x]-y+25);
        c.fillStyle='#ffae8066';c.fillRect(x+(x<w/2?width-3:0),y,3,111);c.fillStyle=tone;
      }
    }
    const fog=c.createLinearGradient(0,305+i*26,0,500+i*22);
    const color=night?'#c279ea':forest?'#ffffdd':'#ffd6a2';
    fog.addColorStop(0,color+'00');fog.addColorStop(1,color+'b5');
    c.fillStyle=fog;c.fillRect(0,0,w,h);
  }
  c.globalCompositeOperation='destination-in';
  const veil=c.createLinearGradient(0,0,0,h);
  veil.addColorStop(0,'#0000');veil.addColorStop(.21,'#000');
  veil.addColorStop(.61,'#000');veil.addColorStop(.95,'#0000');
  c.fillStyle=veil;c.fillRect(0,0,w,h);
  c.globalCompositeOperation='source-over';
  c.strokeStyle=night?'#271832':'#362837';
  for(let i=0;i<24;i++){
    const t=rand(),x=717+t*312,y=162+t*115+rand()*72,r=2+rand()*6;
    c.beginPath();c.moveTo(x-r,y-r*.56);c.quadraticCurveTo(x-r*.38,y-r*.42,x,y);
    c.quadraticCurveTo(x+r*.26,y-r*.46,x+r,y-r*.68);c.stroke();
  }
  writeFileSync('assets/art/'+world+'.webp',canvas.toBuffer('image/webp',89));
}
