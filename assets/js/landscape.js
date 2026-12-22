// Coordinates are authored in the projection of the camera at rest.
// Keep the same perspective for the WebGL mesh and the still render.
export const focal = 1100;
export const clamp = x => Math.max(0, Math.min(1, x));
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export function random(seed) {
  return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
}

export function framing(portrait) {
  return portrait
    ? {anchor: .635, base: .72, scale: .61, aspect: 1.14}
    : {anchor: .692, base: .598, scale: 1, aspect: 2.45};
}

export function worldPoint([x, y, z]) {
  const k = 1 - z / focal;
  return [x * k, -y * k, z];
}

export function stepLocation(i) {
  // A low, receding flight. The near steps grow with perspective.
  const t = i / 24;
  const depth = 1 / (1 - .788 * t);
  const x = -6 - 162 * (depth - 1);
  const y = (depth - 1) * 112;
  return {x, y, z: (1 - 1 / depth) * focal, width: 42 * depth, depth};
}

export function landscape() {
  const rand = random(991), faces = [];
  let group = 'stone';
  function poly(color, z, ...xy) {
    const points = [];
    for (let j = 0; j < xy.length; j += 2) {
      points.push([xy[j], xy[j + 1], Array.isArray(z) ? z[j/2] : z]);
    }
    faces.push({color, points, group});
  }
  function rect(color,z,x,y,w,h) {
    poly(color,z,x,y,x+w,y,x+w,y+h,x,y+h);
  }

  // Chips of volcanic stone, each a small faceted polyhedron.
  for (let i=0; i<114; i++) {
    const a=rand()*Math.PI*2, r=120+rand()*266;
    const x=Math.cos(a)*r, y=Math.sin(a)*r*.69-171;
    if (Math.abs(x)<120 || (x<-290 && y<-62)) continue;
    const s=(1+Math.pow(rand(),5)*16)*(x<0?.65:1), z=(rand()-.5)*410;
    group='chip'+i;
    poly('#382522',z,x-s*.6,y-s,x+s*.53,y-s*.45,x+s*.62,y+s*.63,x,y+s*.8,x-s*.83,y+s*.2);
    poly('#120f14',z+1,x-s*.6,y-s,x+s*.16,y-s*.26,x,y+s*.8,x-s*.83,y+s*.2);
    poly('#79402b',z+2,x-s*.6,y-s,x+s*.53,y-s*.45,x+s*.16,y-s*.26);
  }

  group='stone';
  // A basalt gate. The top and the short return face catch the sunset.
  poly('#4b2824', [0,-54,-54,0], 80,-344,116,-362,116,-16,80,0);
  poly('#875141',[0,-54,-54,0],-90,-344,-52,-362,116,-362,80,-344);
  for(let i=0;i<58;i++){
    const d=rand()*35, y=-344-d*.5;
    poly(['#61352a','#301d20','#502722','#a75131'][i%4],-d,80+d,y,80+d+rand()*1.7,y-.6,80+d+.1,-d*.445);
  }
  rect('#151317',0,-90,-344,170,344);
  for(let i=0;i<160;i++) {
    const x=-89+rand()*167, t=-344+rand()*50;
    rect(['#24191a','#1c1719','#110f13','#22191a'][i%4],.1,x,t,.25+rand()*1.6,rand()*-t);
  }
  // Sunlit reveal and the incandescent threshold.
  rect('#4e241d',1,-45,-264,80,264);
  poly('#9f3c1f',2,-45,-264,-22,-274,-22,-10,-45,0);
  for (let i=0;i<60;i++) {
    const y=i*4.4-264;
    const k=i/60;
    const r=Math.floor(255-13*k),g=Math.floor(70+161*Math.sqrt(k)),b=Math.floor(16+167*k);
    rect('#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join(''),2,-44,y,78,4.6);
  }
  rect('#ffc882',3,-45,-264,1.3,264);
  rect('#ffb15e',3,-45,-264,80,1.3);
  rect('#ec7136',3,79,-344,1,344);
  rect('#ffe5a0',3,-90,-345,170,1);
  for(let j=0;j<12;j++){
    const d=2+j*1.35;
    rect('#321b19',3,-45-d,-264-d,.6,264+d);
    rect('#321b19',3,35+d,-264-d,.6,264+d);
    rect('#321b19',3,-45-d,-264-d,80+2*d,.6);
  }

  for(let i=0;i<26;i++){
    group='step'+i;
    const {x,y,z,width:w,depth:k}=stepLocation(i);
    const h=k*3.2, f=k*5.25, d=k*11.9;
    const far=z-14/k;
    const l=x-w,r=x+w;
    poly('#17151a',z,l,y,r,y,r,y+f,l,y+f);
    poly('#593125',[z,far,far,z],r,y,r+d,y-h,r+d,y+f-h,r,y+f);
    poly(i<5?'#ffcf85':'#e48552',[far,far,z,z],l+d+1,y-h,r+d,y-h,r,y,l,y);
    poly('#ffdda1',z+.1,l,y,l+2*w,y,l+2*w,y+.44*k,l,y+.44*k);
    for(let n=0;n<10;n++){
      const u=l+rand()*w*1.83;
      rect(n%2?'#2c1e1d':'#100f14',z+.2,u,y+rand()*(f-.3*k),rand()*6*k,k*.25);
    }
  }

  // A single windblown traveller as a deliberately small scale reference.
  const s=stepLocation(19);
  const person=(color,...coords)=>poly(color,s.z+1,...coords.map((v,i)=>i%2?s.y-3+v*1.16:s.x+v*1.16-68));
  group='traveller';
  const coat='#0f1115';
  person(coat,-8,-57,-3,-60,4,-60,7,-54,6,-48,2,-44,-6,-45,-9,-50);
  person(coat,-7,-43,3,-47,10,-41,12,-26,10,-24,7,-34,6,-26,10,-12,-12,-13,-10,-28,-14,-21,-15,-24,-12,-38);
  person(coat,-8,-16,7,-16,6,-4,10,0,3,0,-1,-12,-6,-1,-12,-1);
  person('#412222',6,-43,10,-41,12,-26,9,-33);
  person('#85251b',-5,-48,6,-47,6,-43,-8,-42);
  group='scarf';
  for(let i=0;i<26;i++){
    const p=t=>[-4-t*3.34,-46.8-4*Math.sin(t*.35)-t*.1];
    const [x,y]=p(i),[u,v]=p(i+1);
    const width=t=>4.8-t*.14;
    person('#ef3317',x,y,u,v,u,v+width(i+1),x,y+width(i));
  }
  return faces;
}
