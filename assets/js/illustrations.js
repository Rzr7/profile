export const tiers=['TYPESCRIPT','SWIFT','KOTLIN','PYTHON','JAVA','PHP','SQL','GO'];

function svg(contents){
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">'+contents+'</svg>';
}

export function babel(aligned=true){
  let out=`<defs>
    <linearGradient id="stone"><stop stop-color="#b77547"/><stop offset=".23" stop-color="#f8d698"/><stop offset=".55" stop-color="#e4b574"/><stop offset=".88" stop-color="#845130"/><stop offset="1" stop-color="#ae7d51"/></linearGradient>
    <linearGradient id="clay"><stop stop-color="#ad552a"/><stop offset=".3" stop-color="#f29555"/><stop offset="1" stop-color="#773e2c"/></linearGradient>
    <linearGradient id="shade"><stop stop-color="#67331c" stop-opacity=".1"/><stop offset=".55" stop-color="#582311" stop-opacity="0"/><stop offset=".88" stop-color="#291926" stop-opacity=".55"/></linearGradient>
    <linearGradient id="mist" x2="0" y2="1"><stop stop-color="#fffdec"/><stop offset=".7" stop-color="#b5d5ce"/><stop offset="1" stop-color="#719b9b" stop-opacity=".2"/></linearGradient>
    <path id="cloud" fill="url(#mist)" d="M0 39Q8 31 30 31Q39 9 58 22Q84-15 110 17Q136 3 143 28Q168 22 188 42Q101 50 0 39Z"/>
    <path id="arch" fill="#331e19" stroke="#ffe2aa" stroke-width="1.5" d="M-6 0v-12a6 6 0 0 1 12 0V0Z"/>
    <g id="bay"><use href="#arch"/><path stroke="#975f38" stroke-width="2" d="M8 0v-21"/><path stroke="#ffe0a2" d="M7 0v-20m-7 0v4"/></g>
    <g id="pair"><use href="#arch" transform="translate(-4 0) scale(.5 .73)"/><use href="#arch" transform="translate(4 0) scale(.5 .73)"/></g>
    <g id="ruin"><path fill="#cd6b38" stroke="#934722" d="M-10 2v-27h20v27Z"/><use href="#arch" y="-2"/><path stroke="#e3924c" stroke-width="3" d="M-10 -23h19"/></g>
  </defs><use href="#cloud" x="13" y="146"/>`;
  tiers.forEach((name,i)=>{
    const r=[241,216,197,181,166,153,139,125][i];
    const x=300+(aligned?0:(i%2?34:-34)),y=535-i*(aligned?54:58);
    const count=Math.floor(r/11);
    out+='<g transform="translate('+x+' '+y+') skewY('+(aligned?-6:-2)+')">';
    if(i===tiers.length-1){
      [1,2,3,2,1,1,2,2,1,2,3,3,2].forEach((rows,col)=>{
        for(let k=0;k<rows;k++)out+='<use href="#ruin" x="'+((col-6)*18)+'" y="'+(-40-k*23)+'"/>';
      });
    }
    out+=`<path fill="url(#${i<6?'stone':'clay'})" d="M${8-r} -40H${r-8}L${r} 12Q0 41 ${-r} 12Z"/>`;
    for(let j=-count;j<=count;j++){
      const angle=j*1.48/count,dx=Math.round((r-5)*Math.sin(angle)),dy=Math.round(13*Math.cos(angle));
      const scale=((r-5)*1.48/count/16*Math.cos(angle)).toFixed(2);
      out+=`<g transform="translate(${dx} ${dy-14}) scale(${scale} 1)"><use href="#bay"/>`;
      if(Math.abs(dx)>Math.max(33,name.length*6+13))out+='<use href="#pair" y="20"/>';
      out+='</g>';
    }
    out+=`<path fill="url(#shade)" d="M${8-r} -40H${r-8}L${r} 12Q0 41 ${-r} 12Z"/>
      <path d="M${-r} -12Q0 14 ${r} -12M${6-r} -38Q0 -13 ${r-6} -38M${-r} 10Q0 39 ${r} 10" stroke="#96582f" stroke-width="5" fill="none"/>
      <path d="M${-r} -13Q0 13 ${r} -13M${6-r} -39Q0 -14 ${r-6} -39M${-r} 9Q0 38 ${r} 9" stroke="#f8d59a" stroke-width="3" fill="none"/>
      <text font-size="17" font-weight="bold" font-family="monospace" text-anchor="middle" fill="#291b19" y="17">${name}</text></g>`;
  });
  return svg(out+'<use href="#cloud" transform="translate(380 121) scale(1.1 1.3)"/>');
}

export function nailsPicture(count=0){
  let out='<path fill="#713e2b" d="M34 338l266-126 266 126v89L300 568 34 427z"/>'+
    '<path fill="#a36435" d="M34 338l266 121v109L34 427z"/>'+
    '<path fill="#5a7f34" d="M34 317l266-125 266 125v41L300 492 34 358z"/>'+
    '<path fill="#a1bf56" d="M34 317l266-125 266 125-266 131z"/>';
  for(const i of [8,7,6,1,0,5,2,3,4]){
    const cell=[4,3,6,7,8,5,2,1,0][i],col=cell%3,row=Math.floor(cell/3);
    const x=300+(col-row)*91,y=228+(col+row)*44;
    out+='<g transform="translate('+x+' '+y+')"><ellipse rx="23" ry="9" fill="#597733"/>';
    if(i>=count)out+='<path stroke="#454b5c" stroke-width="12" fill="none" d="M0 0v-62l13 -34"/>'+
      '<path stroke="#d3d5d9" stroke-width="4" fill="none" d="M-4 0v-62l13 -34"/>';
    out+='<ellipse cx="'+(i<count?0:13)+'" cy="'+(i<count?-3:-96)+'" rx="20" ry="8" fill="#bbc6ca" stroke="#454b5c" stroke-width="5"/></g>';
  }
  if(count<9)out+='<g transform="translate(258 104) rotate(-17)"><path d="M0 0H224" stroke="#af612e" stroke-width="34"/><path d="M164 0h66" stroke="#60321d" stroke-width="44"/><path fill="#525869" d="M-39 -58h78V54h-78z"/><path fill="#c6d4d7" d="M-50 42h100v25h-100zM-47 -78h94v20h-94z"/></g>';
  return svg(out);
}
