// Move the real document on the animation tick so the HTML and WebGL
// cameras use the same measured scrollY.
export function swipeDriver(wake,enabled){
  let finger,top,limit,velocity=0,last,coast,dirty=false;
  const decay=340; // ms for the release speed to fall by a factor of e
  function cancel(){
    finger=coast=undefined;
    dirty=false;
    velocity=0;
  }
  function start(e){
    cancel();
    if(e.touches.length!==1 || !enabled() || e.defaultPrevented ||
      window.visualViewport?.scale>1 || document.getSelection()?.isCollapsed===false)return;
    const {identifier,clientX:x,clientY:y}=e.touches[0];
    // Leave edge navigation and overscroll gestures to the browser.
    if(x<24 || x>innerWidth-24)return;
    top=scrollY;
    limit=Math.max(0,document.documentElement.scrollHeight-innerHeight);
    if(top<0 || top>limit)return;
    finger={identifier,x,y,drag:false};
    last=e.timeStamp;
  }
  function move(e){
    if(!finger)return;
    if(!e.cancelable || e.defaultPrevented || e.touches.length!==1 || !enabled())return cancel();
    const {identifier,clientX:x,clientY:y}=e.touches[0];
    if(finger.identifier!==identifier)return cancel();
    const dy=finger.y-y;
    if(!finger.drag){
      if(Math.abs(x-finger.x)>=Math.abs(dy) || (dy<0 && top<=0) || (dy>0 && top>=limit))return cancel();
      finger.drag=true;
    }
    e.preventDefault();
    const dt=Math.max(1,e.timeStamp-last);
    const speed=Math.max(-6,Math.min(6,dy/dt));
    if(dt>90 || velocity*speed<0)velocity=0;
    velocity+=(speed-velocity)*(1-Math.exp(-dt/32));
    last=e.timeStamp;
    finger.y=y;
    top=Math.min(limit,Math.max(0,top+dy));
    dirty=true;
    wake();
  }
  function end(e){
    if(!finger?.drag || e.touches.length)return cancel();
    finger=undefined;
    if(e.timeStamp-last>65)velocity=0;
    coast=performance.now();
    wake();
  }
  const passive={passive:true};
  window.addEventListener('touchstart',start,passive);
  window.addEventListener('touchmove',move,{passive:false});
  window.addEventListener('touchend',end,passive);
  for(const name of ['touchcancel','wheel','keydown','hashchange','pagehide','orientationchange']){
    window.addEventListener(name,cancel,passive);
  }
  document.addEventListener('visibilitychange',cancel);
  return ts=>{
    if(!dirty && coast===undefined)return;
    if(!enabled())return cancel();
    if(coast!==undefined){
      // Integrate an exponential over the elapsed interval. Dropping a
      // callback does not change the distance travelled by a flick.
      const factor=Math.exp(-Math.max(0,ts-coast)/decay);
      coast=Math.max(coast,ts);
      top+=velocity*decay*(1-factor);
      velocity*=factor;
      if(top<=0 || top>=limit || Math.abs(velocity)<.02)cancel();
      else wake();
    }
    dirty=false;
    window.scrollTo({top:Math.min(limit,Math.max(0,top)),behavior:'instant'});
  };
}
