// Other iOS browsers and embedded web views can also advertise Safari.
export function useFrameSwipe(userAgent){
  return userAgent.includes('(iPhone;') &&
    /\) Version\/[\d.]+ Mobile\/\S+ Safari\/[\d.]+$/.test(userAgent);
}

// On phones the chapter anchors are in normal flow. Only the opening
// sticks, and the camera uses its size, never its position. The desktop
// orb and deck are sticky, so keep reading their actual layout there.
export function scrollLayout(){
  const boxes=new Map();
  let scroll=0;
  const layout={
    width:0,height:0,pin:0,refresh:true,
    begin(y,dirty,root,chamber,home){
      scroll=y;
      layout.refresh=dirty || !layout.width || layout.width>760;
      if(layout.refresh){
        boxes.clear();
        layout.width=root.clientWidth;
        layout.height=chamber.clientHeight;
        layout.pin=home.offsetHeight-layout.height;
      }
    },
    rect(el){
      let box=boxes.get(el);
      if(!box){
        const {left,width,height,top,bottom}=el.getBoundingClientRect();
        box={left,width,height,start:top+scroll,end:bottom+scroll,top,bottom};
        boxes.set(el,box);
      }else{
        // Absolute coordinates avoid accumulating rounding errors on rewind.
        box.top=box.start-scroll;
        box.bottom=box.end-scroll;
      }
      return box;
    }
  };
  return layout;
}

// Avoid invalidating an entire section for a CSS variable that is already
// at its endpoint. These properties are owned exclusively by the camera.
const values=new WeakMap();
export function setVar(el,key,value){
  let last=values.get(el);
  if(!last){last=Object.create(null);values.set(el,last)}
  if(last[key]===value)return;
  last[key]=value;
  if(value===null)el.style.removeProperty(key);
  else el.style.setProperty(key,value);
}
