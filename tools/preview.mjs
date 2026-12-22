// Local test routes share the production HTML. No test flags are shipped to the app.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
  '.woff2':'font/woff2','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    const [,mode='',file='']=path.match(/^\/(?:(no-js|no-3d|slow)\/)?(.*)$/) || [];
    const name=resolve(file||'index.html');
    const type=types[extname(name)];
    if(!type || !(name===resolve('index.html') || name.startsWith(resolve('assets')+sep)))throw Error();
    if(mode==='no-js')res.setHeader('Content-Security-Policy',"script-src 'none'");
    if(mode==='no-3d' && file==='assets/js/renderer.js')throw Error();
    if(mode==='slow' && file==='assets/js/renderer.js')await delay(4000);
    const data=await readFile(name);
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});
    res.end(data);
  }catch{res.writeHead(404);res.end()}
});
server.listen(8120,'127.0.0.1',()=>console.log('Preview at http://127.0.0.1:8120/'));
