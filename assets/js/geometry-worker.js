import { pack,transfers } from './buffers.js?v=18849951c44e';
import { complete } from './rendering.js?v=4c5a8b090fe6';
import { noiseLattice } from './sky.js?v=bb0a01ffeee9';
import { masonry } from './babel.js?v=68a9ba00667d';
import { buildSpiral } from './spiral.js?v=e9369cf5f4b3';

const jobs={
  lattice:noiseLattice,
  tower:low=>complete(masonry(low)),
  spiral:low=>pack(complete(buildSpiral(low))),
  yard:async ()=>complete((await import('./plants.js?v=816554ab2977')).yardGeometry())
};
self.onmessage=async ({data:{name,low}})=>{
  try{
    const data=await jobs[name](low);
    self.postMessage({name,data},transfers(data));
  }catch(error){
    self.postMessage({name,error:String(error)});
  }
};
