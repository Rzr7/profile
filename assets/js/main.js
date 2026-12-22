import { clamp, smooth } from './landscape.js?v=cfbde027c555';
import { babel, nailsPicture } from './illustrations.js?v=08c81d9227c1';
import { cards as deck, starX } from './deck.js?v=41219ec14c6b';
import { cameraScroll } from './rendering.js?v=4c5a8b090fe6';

import { scrollLayout, setVar, useFrameSwipe } from './scroll.js?v=43d065ac1940';

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const header = $('#site-header');
const menu = $('#menu');
const revealButton = $('#structure');
const chamber = $('.opening');
const home = $('#home');
const wire = $('.wire-sky');
const tower = $('.tower');
const results = $('.results');
const cards = $('.cards');
const buildTimes = $('.build-times');
const contact = $('#contact');
const lessons = $('.lessons');
const layout = scrollLayout();
const trace = $('#trace');
const align = $('#align');
const flip = $('#flip');
const hit = $('#hit');
const remaining = $('#remaining');
const noMotion = matchMedia('(prefers-reduced-motion: reduce)');
const portrait = matchMedia('(max-aspect-ratio: 11/10)');
const touch = matchMedia('(pointer: coarse)');
const entries = [...document.querySelectorAll('main > [id]')];
const links = [...header.querySelectorAll('nav a')];
const state = {
  px:0, py:0, reveal:0, progress:0, manual:null, trace:false, stack:null, nails:0,
  strike:0, now:0, portrait:portrait.matches, still:false
};
let scene, loading, swipe, elapsed=0, anim=0, last=0, dirty=true, touchedCard=false;
let active='', currentY=0, travel=0, openingEnd=0, transition=0, cameraY=scrollY;
const original = new Image();

// Keep a second paint layer for the part of the name that crosses into the
// blueprint. Only the original heading is selectable and announced.
const paint = document.createElement('div');
paint.className='blueprint';
paint.setAttribute('aria-hidden','true');
const inverse=$('.hero-copy').cloneNode(true);
const name=inverse.querySelector('h1');
const lettering=document.createElement('div');
lettering.className='lettering';
lettering.append(...name.childNodes);
name.replaceWith(lettering);
paint.append(inverse);
$('.titles').append(paint);

function toggleButton(button, flag, label){
  button.setAttribute('aria-pressed',String(flag));
  if(label)button.querySelector('span:last-child').textContent=label;
}

function setMenu(flag){
  root.classList.toggle('nav-open',flag);
  menu.setAttribute('aria-expanded',String(flag));
}
menu.addEventListener('click',event=>{
  const opening=menu.getAttribute('aria-expanded')!=='true';
  setMenu(opening);
  if(opening && !event.detail)links[0].focus();
});
$('.explore').addEventListener('click',event=>{
  if(state.still || !scene || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
  event.preventDefault();
  window.scrollTo({top:transition*.77,behavior:'smooth'});
});
document.addEventListener('click',event=>{
  if(!menu.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && root.classList.contains('nav-open')){setMenu(false);menu.focus()}
});
header.addEventListener('focusout',e=>{if(!header.contains(e.relatedTarget))setMenu(false)});

function renderNeeded(){
  if(!anim && !document.hidden)anim=requestAnimationFrame(frame);
}
function invalidate(){
  dirty=true;
  renderNeeded();
}
function viewport(y){
  // The opening and chapter lengths use svh. Keep the camera on that
  // same rail while the browser controls expand or collapse.
  layout.begin(y,dirty,root,chamber,home);
  const {height,width:screenWidth,pin,rect:bounds}=layout;
  const narrow=screenWidth<=760;
  const half=height*.5;
  const jump=Math.abs(currentY-y)>height*.7;
  if(currentY!==y)state.manual=null;
  currentY=y;
  let next='home';
  for(const section of entries)if(bounds(section).top<=half)next=section.id;
  const bars=bounds(results);
  const cardRect=bounds(cards);
  const turn=narrow ? cardRect.top+cardRect.height*.5<height*.41 :
    bounds(lessons).top<.51*height;
  const rect=bounds(tower);
  const end=bounds(contact).bottom;
  if(scene && !state.still)scene.measure(layout);

  // Write only after all layout reads, including the WebGL anchors.
  if(next!==active){
    active=next;
    for(const a of links){
      if(a.hash==='#'+active || (active==='nails' && a.hash==='#games' && !a.closest('.subnav')))a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    }
    if(active!=='home')state.manual=null;
  }
  header.classList.toggle('scrolled',currentY>height*.16);
  travel=screenWidth+height*.36+55;
  openingEnd=height+pin;
  transition=pin*.68;
  state.progress=pin>0 ? clamp(currentY/(transition*.5)):0;
  if(jump || state.still || !scene)cameraY=currentY;
  if(jump)state.reveal=state.still || !scene ? 0 : smooth(.02,.84,state.progress);
  state.portrait=portrait.matches;
  const width=state.still?1:smooth(1.02,.68,bars.top/height);
  setVar(buildTimes,'--build',width);
  setVar(cards,'--arrival',state.still?1:smooth(1,.32,cardRect.top/height));
  if(!touchedCard && !state.still) {
    if(flip.getAttribute('aria-pressed')!==String(turn))showCard(turn);
  }
  const centre=(rect.top+rect.height*.5)/height;
  state.alignment=smooth(1.02,narrow ? .56 : .66,centre);
  if(state.stack===null)updateTower(state.still || state.alignment>.94);
  setVar(contact,'--rise',smooth(0,.78,(end-height)/height));
}

function frame(ts){
  anim=0;
  swipe?.(ts);
  const dt=Math.max(.001, Math.min(.055, (ts-last)*.001||.016));
  last=ts;
  if(!state.still)elapsed+=dt;
  state.now=elapsed;
  if(state.nails===9)setVar(remaining,'--reward',smooth(1.13,1.51,elapsed-state.strike));
  const y=scrollY;
  state.scrolling=y!==currentY;
  const measured=dirty || state.scrolling;
  if(measured){viewport(y);dirty=false}
  // Smooth wheel notches only on the camera rail. Text, the scrollbar,
  // anchor navigation and keyboard paging stay under browser control.
  if(scene && !state.still && (measured || currentY!==cameraY)){
    cameraY=cameraScroll(cameraY,currentY,dt,touch.matches);
    state.depart=clamp((cameraY-transition)/(openingEnd-transition));
    scene.seek(state.depart,currentY-cameraY,clamp(cameraY/transition));
  }
  const target=state.still || !scene ? 0 : (state.manual ?? smooth(.02,.84,state.progress));
  state.reveal=state.still ? 0 : state.reveal+(target-state.reveal)*(1-Math.exp(-dt*7));
  if(Math.abs(target-state.reveal)<.001)state.reveal=target;
  if(currentY<openingEnd){
    const shift=(1-state.reveal)*travel-32;
    setVar(wire,'--edge',shift+'px');
    setVar(paint,'--edge',shift+'px');
    root.classList.toggle('xray',state.reveal>.54);
    const pressed=target>.5;
    if(revealButton.getAttribute('aria-pressed')!==String(pressed)){
      toggleButton(revealButton,pressed,pressed?'Back to surface':'Reveal structure');
    }
  } else root.classList.toggle('xray',false);
  let moving=false;
  try {moving=scene?.draw(state,dt,ts)} catch(error){failed(error)}
  // Read native scroll once per animation frame, including the text
  // between scenes. Only a sleeping loop needs a scroll event to wake it.
  if(state.scrolling || (!state.still&&(moving || currentY!==cameraY)) || state.reveal!==target)renderNeeded();
  else if(!anim)window.addEventListener('scroll',renderNeeded,{passive:true,once:true});
}

function illustration(el,art){
  el.style.setProperty('--still','url("data:image/svg+xml,'+encodeURIComponent(art)+'")');
}
function updateTower(on){
  if(tower.dataset.aligned===String(on))return;
  tower.dataset.aligned=String(on);
  toggleButton(align,on,on?'Separate layers':'Align the tower');
  if(!tower.classList.contains('rendering'))illustration(tower,babel(on));
}
revealButton.onclick=()=>{state.manual=revealButton.getAttribute('aria-pressed')==='true'?0:1;renderNeeded()};
$('.logo').addEventListener('click',event=>{
  if(currentY===0 && scene && !state.still){
    event.preventDefault();
    revealButton.click();
  }
});
trace.onclick=()=>{
  state.trace=!state.trace;
  toggleButton(trace,state.trace,state.trace?'Show all patches':'Trace a patch');
  $('.orb').classList.toggle('traced',state.trace);
  renderNeeded();
};
align.onclick=()=>{
  state.stack=align.getAttribute('aria-pressed')!=='true';
  updateTower(state.stack);renderNeeded();
};
let cardIndex=0,atlas;
// Rasterize just the active 480 × 672 cell from the already decoded
// WebGL atlas. The HTML card otherwise uploads all eight on first paint.
function printCard(button){
  if(!atlas)return;
  const face=button.querySelector('.face');
  const canvas=face.querySelector('canvas') || document.createElement('canvas');
  const w=atlas.width/4,h=atlas.height/2;
  canvas.width=w;
  canvas.height=h;
  const ctx=canvas.getContext('2d');
  if(!ctx){
    canvas.remove();
    face.style.removeProperty('background-image');
    return;
  }
  ctx.setTransform(1,0,0,-1,0,h);
  ctx.drawImage(atlas,cardIndex%4*w,cardIndex<4?h:0,w,h,0,0,w,h);
  if(!canvas.parentNode)face.append(canvas);
  face.style.backgroundImage='none';
}
function setAtlas(image){
  atlas=image;
  if(image){printCard(flip);return}
  flip.querySelector('.face canvas')?.remove();
  flip.querySelector('.face').style.removeProperty('background-image');
}
const flipAction=$('#flip-action');
function showCard(reverse){
  const card=deck[cardIndex];
  const price={5:100,3:200,1:300}[card.stars];
  flip.style.setProperty('--card-x',cardIndex%4*100/3+'%');
  flip.style.setProperty('--card-y',cardIndex<4?'0%':'100%');
  flip.style.setProperty('--price-y',(5-card.stars)*25+'%');
  flip.style.setProperty('--star-x',starX(card)*100/240+'%');
  toggleButton(flip,reverse);
  flipAction.textContent=reverse?'Flip back':'Flip card';
  $('#card-status').textContent=reverse?'Defeat. Tutorial complete.':
    `${card.name}. Card ${cardIndex+1} of ${deck.length}. Level ${card.level} of ${card.stars}. ${card.synergies.join(' and ')}. ${card.lines.join(' ').replaceAll('*','').replace(/\.?$/,'.')} ${price} gold.`;
}
let flyingCard,arrival;
function settleDeal(){
  arrival?.cancel();
  flyingCard?.remove();
  flyingCard=arrival=null;
}
function deal(step){
  touchedCard=true;
  const animate=!state.still && !!flip.animate;
  const start=animate && getComputedStyle(flip).transform;
  settleDeal();
  if(animate){
    // Freeze the old card, including a flip in progress. Only the original
    // button stays interactive and owns the focus and live announcement.
    flyingCard=flip.cloneNode(true);
    printCard(flyingCard); // Cloning a canvas doesn't copy its pixels.
    flyingCard.removeAttribute('id');
    flyingCard.removeAttribute('aria-describedby');
    flyingCard.setAttribute('aria-hidden','true');
    flyingCard.inert=true;
    flyingCard.style.pointerEvents='none';
    flyingCard.querySelector('.card-turn').style.transform=getComputedStyle(flip.querySelector('.card-turn')).transform;
    flip.before(flyingCard);
  }
  cardIndex=(cardIndex+step+deck.length)%deck.length;
  printCard(flip);
  showCard(false);
  if(!animate)return;
  const turn=flip.querySelector('.card-turn');
  for(const el of [flip,turn])for(const a of el.getAnimations())a.finish();
  const {left,right,width}=flip.getBoundingClientRect();
  const offscreen=dir=>dir*((dir<0?right:innerWidth-left)+width);
  const old=flyingCard;
  const out=old.animate([
    {transform:start},
    {transform:`translate(${-step*38}%, -12%) rotate(${-step*17}deg) scale(1.06)`,offset:.4},
    {transform:`translate(${offscreen(-step)}px, 30%) rotate(${-step*56}deg) scale(.85)`}
  ],{duration:420,easing:'cubic-bezier(.44,0,.8,.54)',fill:'forwards'});
  out.onfinish=()=>{
    old.remove();
    if(flyingCard===old)flyingCard=null;
  };
  arrival=flip.animate([
    {transform:`translate(${offscreen(step)}px,-42%) rotate(${step*39}deg) scale(.75)`,easing:'cubic-bezier(.14,.6,.18,1)'},
    {transform:`translate(${-step*4}%, 1%) rotate(${-7-step*3}deg) scale(1.02)`,offset:.76,easing:'ease-out'},
    {transform:getComputedStyle(flip).transform}
  ],{duration:620,delay:95,fill:'backwards'});
}
flip.onclick=flipAction.onclick=()=>{touchedCard=true;showCard(flip.getAttribute('aria-pressed')!=='true')};
$('#prev-card').onclick=()=>deal(-1);
$('#next-card').onclick=()=>deal(1);
cards.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();deal(e.key==='ArrowLeft'?-1:1);
  }
});
showCard(false);
flip.disabled=false;
function hammer(){
  if(state.nails>0 && !state.still && elapsed-state.strike<.53)return;
  state.nails=(state.nails+1)%10;
  state.strike=state.still || !scene ? -Infinity : elapsed;
  hit.firstElementChild.textContent=state.nails===9?'Reset nails':'Hammer a nail';
  hit.lastElementChild.textContent=state.nails+' / 9';
  $('.hammer').classList.toggle('completed',state.nails===9);
  remaining.textContent=state.nails===9?'999,999,991 to go.':'';
  if(state.nails===9)setVar(remaining,'--reward',0);
  if(!$('.hammer').classList.contains('rendering'))illustration($('.hammer'),nailsPicture(state.nails));
  renderNeeded();
}
hit.onclick=hammer;
$('.hammer').addEventListener('click',e=>{if(!e.target.closest('button'))hammer()});

function restoreIllustrations(){
  illustration(tower,babel(state.stack??(state.still || state.alignment>.94)));
  illustration($('.hammer'),nailsPicture(state.nails));
}
function failed(error){
  const before=bookmark();
  if(error)console.warn('Showing the illustrated version.',error);
  if(atlas)setAtlas(null);
  scene?.dispose();
  scene=null;
  restoreIllustrations();
  state.reveal=0;
  state.manual=null;
  setVar(wire,'--edge',null);
  setVar(paint,'--edge',null);
  root.classList.remove('live','xray');
  root.classList.add('unavailable');
  chamber.classList.remove('with-scenery');
  restorePosition(before);
  invalidate();
}
function preload(){
  const src=new URL('../art/valley'+(portrait.matches?'-mobile':'')+'.webp',import.meta.url).href;
  if(original.src===src && original.naturalWidth){
    if(!state.still)chamber.classList.add('with-scenery');
    return;
  }
  chamber.classList.remove('with-scenery');
  original.onload=()=>{if(scene && !state.still){chamber.classList.add('with-scenery');invalidate()}};
  original.onerror=()=>{if(scene)failed(Error('Opening image failed to load'))};
  original.src=src;
}
async function start(){
  if(loading || scene)return;
  loading=true;
  try {
    const {createRenderer}=await import('./renderer.js?v=ab48fad9c7f6');
    if(state.still)return;
    scene=createRenderer(failed,invalidate,renderNeeded,setAtlas);
    if(!swipe && useFrameSwipe(navigator.userAgent)){
      import('./swipe.js?v=4095defa2236').then(({swipeDriver})=>{
        swipe=swipeDriver(renderNeeded,()=>scene && !state.still && !root.classList.contains('nav-open'));
      }).catch(error=>console.warn('Using native scrolling',error));
    }
    root.classList.add('live');
    preload();invalidate();
  } catch(error){failed(error)}
  finally{loading=false}
}
// The film has longer transitions and a different reading layout. Anchor
// the switch to the current chapter, including halfway through a flight.
function bookmark(){
  const y=innerHeight*.45;
  const sections=[...document.querySelectorAll('main > *')];
  const el=sections.find(el=>el.getBoundingClientRect().bottom>y) || contact;
  const b=el.getBoundingClientRect();
  return {el,t:clamp((y-b.top)/b.height),y};
}
function restorePosition(before){
  const {el,t,y}=before;
  if(el===home){if(scrollY>0)scrollTo({top:0,behavior:'instant'});return}
  const b=el.getBoundingClientRect();
  scrollBy({top:b.top+b.height*t-y,behavior:'instant'});
}
function setMotion(on){
  const before=bookmark();
  state.still=!on;
  root.classList.toggle('still',!on);
  state.manual=null;
  if(on){
    root.classList.remove('unavailable');
    if(scene && original.naturalWidth)chamber.classList.add('with-scenery');
    else start();
  } else {
    settleDeal();
    state.strike=-Infinity;
    chamber.classList.remove('with-scenery');
    scene?.hide();
    restoreIllustrations();
  }
  restorePosition(before);
  invalidate();
}
noMotion.addEventListener('change',()=>setMotion(!noMotion.matches));
portrait.addEventListener('change',()=>{if(scene)preload();invalidate()});
window.addEventListener('resize',()=>{
  if(root.classList.contains('nav-open'))setMenu(false);
  // The address bar can send resize events throughout a swipe. Observe
  // the actual svh/lvh boxes instead of invalidating on every one.
  if(layout.width>760 || innerWidth!==layout.width)invalidate();
});
window.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch'||state.still)return;
  state.px=e.clientX/innerWidth-.5;
  state.py=e.clientY/innerHeight-.5;
},{passive:true});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){cancelAnimationFrame(anim);anim=0}
  else invalidate();
});
document.querySelectorAll('details').forEach(el=>el.addEventListener('toggle',invalidate));
const sizes=new ResizeObserver(invalidate);
for(const el of [document.body,chamber,...entries])sizes.observe(el);
document.fonts.ready.then(invalidate);
root.classList.add('ready');
setMotion(!noMotion.matches);
