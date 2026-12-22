import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swipeDriver } from '../assets/js/swipe.js';
import { useFrameSwipe } from '../assets/js/scroll.js';

const safari='Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

test('only iPhone Safari gets frame-driven scrolling by default',()=>{
  assert.equal(useFrameSwipe(safari),true);
  assert.equal(useFrameSwipe(safari.replace('Version/26.0','Version/18.6.1')),true);
  for(const ua of [
    safari.replace('iPhone;', 'iPad;'),
    safari.replace('Version/26.0','CriOS/135.0.0.0'),
    safari.replace('Version/26.0','FxiOS/132.0'),
    safari.replace('Version/26.0','Version/26.0 EdgiOS/130.0'),
    safari.replace(' Version/26.0','').replace(' Safari/604.1',''),
    safari+' [FBAN/FBIOS]',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
    'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
    ''
  ])assert.equal(useFrameSwipe(ua),false,ua);
});

function setup(t){
  let time=0,active=true;
  const writes=[];
  const win=Object.assign(new EventTarget(),{
    scrollTo({top,behavior}){
      assert.equal(behavior,'instant');
      globalThis.scrollY=top;
      writes.push(top);
    },
    visualViewport:{scale:1}
  });
  const doc=Object.assign(new EventTarget(),{
    documentElement:{scrollHeight:6800},getSelection:()=>null
  });
  Object.assign(globalThis,{window:win,document:doc,innerWidth:402,innerHeight:800,scrollY:200});
  t.mock.method(performance,'now',()=>time);
  t.after(()=>{
    for(const key of ['window','document','innerWidth','innerHeight','scrollY'])delete globalThis[key];
  });
  let wakes=0;
  const tick=swipeDriver(()=>wakes++,()=>active);
  const event=(type,ms,y,x=110,count=1,cancelable=true)=>{
    time=ms;
    const e=new Event('touch'+type,{cancelable});
    Object.defineProperty(e,'timeStamp',{value:ms});
    e.touches=Array.from({length:count},(_,identifier)=>({identifier,clientX:x,clientY:y}));
    win.dispatchEvent(e);
    return e.defaultPrevented;
  };
  return {writes,tick,event,wakes:()=>wakes,disable:()=>{active=false}};
}

test('multiple touch samples become a single page update and a pause cancels inertia',t=>{
  const {event,tick,writes,wakes}=setup(t);
  assert.equal(event('start',0,600),false);
  assert.equal(event('move',10,590),true);
  assert.equal(event('move',20,560),true);
  assert.deepEqual(writes,[]);
  tick(25);
  tick(30);
  assert.deepEqual(writes,[240]);
  event('move',40,580);
  tick(42);
  assert.equal(scrollY,220);
  event('end',200,0,110,0);
  const before=wakes();
  tick(214);
  assert.equal(scrollY,220);
  assert.equal(wakes(),before);
  tick(230);
  assert.deepEqual(writes,[240,220,220]);
});

test('release distance uses elapsed time, stops at both ends and yields to a tap',t=>{
  const {event,tick}=setup(t);
  const flick=(time,dy)=>{
    event('start',time,500);
    event('move',time+60,500-dy);
    tick(time+60);
    event('end',time+61,0,110,0);
  };
  flick(0,120);
  for(let i=1;i<=30;i++){
    const previous=scrollY;
    tick(61+i*10);
    assert.ok(scrollY>previous);
  }
  const first=scrollY;
  assert.ok(first>320);
  event('start',371,600);
  event('end',390,600,110,0);
  tick(415);
  assert.equal(scrollY,first);
  globalThis.scrollY=200;
  flick(500,120);
  tick(861);
  assert.ok(Math.abs(scrollY-first)<1e-8);
  globalThis.scrollY=5990;
  flick(1000,120);
  tick(1080);
  assert.equal(scrollY,6000);
  tick(1100);
  assert.equal(scrollY,6000);
  flick(1200,-6200);
  tick(1300);
  assert.equal(scrollY,0);
  tick(1320);
  assert.equal(scrollY,0);
});

test('browser handles edges, taps, horizontal gestures, zoom and cancelled touches',t=>{
  const {event,tick,writes,disable}=setup(t);
  event('start',0,200,5);
  assert.equal(event('move',10,140,5),false);
  event('start',15,240);
  assert.equal(event('move',25,227,280),false);
  event('start',30,250);
  assert.equal(event('move',40,210,110,2),false);
  event('start',50,250);
  assert.equal(event('move',60,210,110,1,false),false);
  event('start',70,250);
  event('move',80,120);
  event('cancel',90,110);
  tick(100);
  window.visualViewport.scale=2;
  event('start',110,250);
  assert.equal(event('move',120,180),false);
  window.visualViewport.scale=1;
  globalThis.scrollY=0;
  event('start',130,250);
  assert.equal(event('move',140,300),false);
  event('start',150,300);
  event('move',160,200);
  disable();
  tick(170);
  assert.deepEqual(writes,[]);
});

test('selection, open navigation, and reduced motion leave the gesture with the browser',t=>{
  const {event,tick,writes,disable}=setup(t);
  document.getSelection=()=>({isCollapsed:false});
  event('start',0,600);
  assert.equal(event('move',16,530),false);
  document.getSelection=()=>null;
  event('start',50,500);
  assert.equal(event('move',66,400),true);
  tick(67);
  event('end',68,0,110,0);
  disable();
  tick(83);
  event('start',100,500);
  assert.equal(event('move',116,400),false);
  assert.deepEqual(writes,[300]);
});
