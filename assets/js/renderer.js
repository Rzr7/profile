import { smooth,clamp } from './landscape.js?v=cfbde027c555';
import { cardLanding,phoneArrival,phoneCardFlight,flight,mix } from './flight.js?v=d3a8ce05fbc3';
import { makeRoute } from './journey.js?v=9e185f448828';
import { setVar } from './scroll.js?v=43d065ac1940';
import { createStage } from './stage.js?v=640b933e5fe1';
import { threadedStage } from './dispatch.js?v=cb9cc0cc8fa5';

export function createRenderer(failed,invalidate,renderNeeded,deckReady) {
  const stageSize=new ResizeObserver(invalidate);
  const slots=['portal','network','languages','cards','field'].map(id=>({
    id,el:id==='cards'?document.querySelector('.cards'):document.getElementById(id)
  }));
  // The card hand follows the same timeline, but lives entirely in the DOM.
  const scenes=slots.filter(slot=>slot.id!=='cards');
  const opening=slots[0].el.closest('#home');
  const titles=opening.querySelector('.titles'),invitation=opening.querySelector('.invitation');
  for(const slot of slots)slot.figure=slot.el.closest('.scene');
  const frontCard=document.getElementById('flip');
  const hand=frontCard.closest('.hand');
  const mobile=matchMedia('(pointer:coarse)').matches || document.documentElement.clientWidth<=760;
  const low=mobile || (navigator.hardwareConcurrency||6)<=4;
  const options={mobile,low,landmarks:scenes.map(slot=>slot.id)};
  const journey=makeRoute();
  const sections=[...document.querySelectorAll('.spread.reverse')].map(el=>({
    el,copy:el.querySelector('.copy'),disc:el.querySelector('.tower-disc')
  }));
  let width=0,height=0,screenHeight=0,rest=0;
  let stage,canvas,threaded,disposed=false,suspended=false,again=false;
  function display({moving,again:next,readyMask}){
    if(suspended || disposed)return;
    const restart=next && !again;
    again=next;
    if(threaded && restart)renderNeeded();
    const hidden=!moving;
    if(canvas.hidden!==hidden)canvas.hidden=hidden;
    if(!moving)return;
    for(const [i,slot] of scenes.entries()){
      const ready=!!(readyMask & (1<<i));
      if(slot.rendering===ready)continue;
      slot.rendering=ready;
      slot.el.parentElement.classList.toggle('rendering',ready);
    }
  }
  function recover(reason){
    if(disposed)return;
    console.warn('Using WebGL on the page.',reason);
    try{
      // Canvas transfer is irreversible. Install a fresh surface, keeping
      // the native scroll position, card selection and hammer state.
      deckReady?.(null);
      for(const slot of scenes){
        slot.rendering=false;
        slot.el.parentElement.classList.remove('rendering');
      }
      mount(false);
      invalidate();
    }catch(error){failed(error)}
  }
  function mount(useWorker){
    if(canvas){stageSize.unobserve(canvas);canvas.remove()}
    canvas=document.createElement('canvas');
    canvas.className='stage';
    canvas.setAttribute('aria-hidden','true');
    threaded=useWorker && mobile && typeof Worker==='function' &&
      typeof canvas.transferControlToOffscreen==='function';
    if(threaded){
      stage=threadedStage(canvas,options,{display,wake:renderNeeded,deckReady,recover});
    }else{
      canvas.addEventListener('webglcontextlost',()=>failed(Error('WebGL context lost')));
      stage=createStage(canvas,options,renderNeeded,deckReady);
    }
    document.body.append(canvas);
    stageSize.observe(canvas);
  }
  try{mount(true)}catch(error){
    if(!threaded)throw error;
    mount(false);
  }
  function hide(){
    suspended=true;
    canvas.hidden=true;
    for(const slot of slots){
      slot.rendering=false;
      slot.el.parentElement.classList.remove('rendering');
      slot.figure?.classList.remove('in-flight','landing');
    }
    for(const {copy,disc} of sections){
      setVar(copy,'--float',null);
      if(disc)setVar(disc,'--sun-size',null);
    }
  }

  function measure({width:w,height:h,rect,refresh}){
    width=w;height=h;
    if(refresh)screenHeight=canvas.clientHeight || h;
    for(const slot of slots){
      slot.bounds=rect(slot.el);
      if(slot.id==='cards' && refresh){
        const style=w>760?getComputedStyle(slot.el):null;
        // Offsets ignore the current rotation, hover and in-flight scale.
        slot.dock=w<=760 || style?.position==='sticky'?{
          top:w<=760?0:parseFloat(style.top),left:slot.bounds.left,height:slot.bounds.height,
          pivotX:frontCard.offsetLeft+frontCard.offsetWidth*.5,
          pivotY:frontCard.offsetTop+frontCard.offsetHeight*.5
        }:null;
      }
    }
    journey.measure(h,slots[2].bounds,rect);
    const rects=sections.map(({el})=>rect(el));
    for(const [index,{copy,disc}] of sections.entries()){
      const r=rects[index];
      const direction=smooth(.6,1.08,r.top/h)-smooth(.38,-.1,r.bottom/h);
      let lift=direction*h*.09;
      if(w>760 && disc){
        // Let the last paragraph clear the masonry before it crosses the
        // text column. Follow native scrolling so the copy never lags.
        const {bounds,lead,cue}=journey.passages[1];
        const {t}=flight(bounds.top,bounds.height,h,lead,cue);
        lift-=(lead+.065*h)*smooth(.06,.177,t);
      }
      setVar(copy,'--float',lift+'px');
      if(disc)setVar(disc,'--sun-size',1-direction*.14);
    }
  }
  function seek(depart,lag,intro){
    const w=width,h=height;
    journey.seek(lag);
    for(const [index,slot] of slots.entries()){
      const b=slot.bounds;
      if(index===0)continue;
      const {t:exit,distance}=journey.passages[index-1];
      const entry=index===1?depart:journey.passages[index-2].t;
      const tower=slot.id==='languages';
      const visible=exit<.7 && entry>.36 && (entry<1 || exit>0 || (b.top<screenHeight+h*.16 && b.bottom>-.16*h));
      // Decode the next flight during the preceding article. This keeps
      // the large card atlas out of the spiral and the turf out of the arch.
      if(mobile && index<journey.passages.length && visible && entry===1 && !exit)journey.warm(index);
      const readingBabel=mobile && slot.id==='field' && journey.passages[0].t===1;
      const nearby=b.top<h*(readingBabel?8.8:tower?5.4:3.5) && b.bottom>-h;
      if(slot.id!=='cards' && !slot.loading && (visible || nearby || entry>0 && entry<1)){
        slot.loading=true;
      }
      if(!visible && slot.pose && !slot.pose.visible && slot.pose.entry===entry && slot.pose.exit===exit)continue;
      const leave=tower ? smooth(.108,.27,exit) : smooth(.034,.256,exit);
      const gap=1-(index===1?smooth(.47,.79,entry):smooth(.655,.869,entry));
      const cx=b.left+b.width/2,cy=b.top+b.height/2;
      const homeY=cy+Math.max(distance+lag,0);
      // Pin the tower before easing the camera into the doorway, including
      // the frames where a quick wheel gesture is ahead of the camera.
      const pull=tower ? 1 : clamp(exit*18);
      const x=mix(cx,w*.5,leave+gap);
      // Pan to the column before settling vertically. Following the
      // incoming page too early would pull the object below the screen.
      const fall=1-smooth(index===1 ? .568 : .767,1,entry);
      let y=mix(mix(cy,homeY,pull),h*.52,leave+fall);
      let scale=index===1 ? smooth(.36,.72,entry) : .98*smooth(.41,.928,entry)+.02;
      if(w<=760 && entry<1){
        if(index===1){
          const rise=smooth(.59,.91,entry);
          y=h*(.52-.93*rise);
          scale*=1-.29*rise;
        }else if(slot.id!=='cards'){
          const arrival=phoneArrival(entry);
          y=h*arrival.y;
          scale=arrival.scale;
        }
      }
      const aboveScreen=w<=760 && entry<1 && y+b.height*scale*.9<0;
      slot.pose={x,y,entry,exit,visible:visible && scale>0 && !aboveScreen,offset:clamp((tower?y:cy)/h)-.5,scale};
      const figure=slot.figure;
      const caption=(1-smooth(.012,.103,exit))*smooth(.8,.98,entry);
      const following=((tower?distance+lag>0:exit>0) && exit<.103) || (w>760 && entry>.8 && entry<1);
      const dock=slot.dock;
      const landing=dock && entry>.605 && !exit && (entry<1 || w>760 && b.top>dock.top+.5);
      const approach=landing?(w<=760?phoneCardFlight:cardLanding)(entry,w,h,dock):null;
      const controls=w>760 && approach;
      setVar(figure,'--shift-x',(controls?controls.x:following?x-cx:0)+'px');
      setVar(figure,'--shift-y',(controls?controls.y:following?y-cy:0)+'px');
      setVar(figure,'--caption',caption);
      figure.classList.toggle('in-flight',caption<.16 || !!approach && (w<=760 || entry<.945));
      if(slot.id==='cards'){
        // Desktop pins the whole deck. On the phone only the hand flies;
        // its navigation stays under the article in normal document flow.
        figure.classList.toggle('landing',!!approach);
        if(approach){
          setVar(figure,'--dock-left',dock.left+'px');
          setVar(figure,'--dock-top',dock.top+'px');
          setVar(figure,'--dock-width',b.width+'px');
          setVar(figure,'--dock-height',b.height+'px');
          setVar(figure,'--pivot-x',dock.pivotX+'px');
          setVar(figure,'--pivot-y',dock.pivotY+'px');
        }
        const shown=entry>.605 && exit<.255 && (w>760 || exit>0);
        setVar(frontCard,'--landing-angle',(approach?.angle??0)+'deg');
        setVar(hand,'--hand-x',(approach?approach.x:shown?x-cx:0)+'px');
        setVar(hand,'--hand-y',(approach?approach.y:shown?y-cy:0)+'px');
        setVar(hand,'--hand-alpha',smooth(.605,.78,entry)*(1-smooth(.09,.255,exit)));
        setVar(hand,'--hand-scale',approach?.scale??(.16+.84*smooth(.60,.922,entry)));
        setVar(frontCard,'--deal',smooth(.02,.24,exit));
      }
    }
    slots[0].pose={intro};
    const titleOut=smooth(.25,.39,intro);
    const invite=smooth(.38,.54,intro);
    const through=smooth(.03,.24,depart);
    opening.classList.toggle('fading',intro>.26);
    setVar(opening,'--shore',1-smooth(.26,.41,intro));
    setVar(titles,'--controls',intro>.41?'hidden':'visible');
    setVar(titles,'--copy-visible',1-titleOut);
    setVar(titles,'--lift',-titleOut*h*.11+'px');
    setVar(invitation,'--welcome',invite*(1-through));
    setVar(invitation,'--drift',(1-invite-through)*h*.07+'px');
  }

  function draw(state,dt,ts){
    if(state.still || !width || !height){hide();return false}
    suspended=false;
    if(mobile && state.depart<1){
      rest=state.scrolling?0:rest+dt;
      // Start Bolt alongside the opening. Leave the tower's first GPU
      // work until the cover is nearly gone, or the reader has paused.
      slots[1].loading=true;
      if(rest>.3)journey.warm(0);
      if(rest>.95 || state.depart>.75)slots[2].loading=true;
    }
    const packet={
      state:{...state},dt,ts,width,screenHeight,dpr:devicePixelRatio,
      scenery:slots[0].el.parentElement.classList.contains('with-scenery'),
      poses:scenes.map(({pose,bounds,loading})=>({...pose,width:bounds.width,height:bounds.height,load:loading})),
      stops:journey.passages.map(({t,warmed})=>({t,warmed}))
    };
    if(threaded)stage.draw(packet);
    else display(stage.draw(packet));
    return again;
  }
  function dispose(){
    disposed=true;
    stageSize.disconnect();
    hide();
    stage.dispose();
    canvas.remove();
  }
  return {measure,seek,draw,hide,dispose};
}
