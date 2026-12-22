import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { revisions } from '../tools/revisions.mjs';

test('the published page references the current scripts and styles',()=>{
  assert.deepEqual([...revisions().keys()],[], 'Refresh stale asset URLs with npm run revisions');
  const html=readFileSync('index.html','utf8');
  assert.match(html,/portfolio\.css\?v=[\da-f]{12}"/);
  assert.match(html,/main\.js\?v=[\da-f]{12}"/);
});

test('a scene change invalidates both browser and worker imports up to the page',()=>{
  const files=new Map();
  const read=file=>files.get(file)??readFileSync(file,'utf8');
  function refresh(){
    const changes=revisions(read);
    for(const [file,text] of changes)files.set(file,text);
    return changes;
  }
  refresh();
  const before=read('index.html');
  files.set('assets/js/babel.js',read('assets/js/babel.js')+'\n// updated scene');
  const changes=refresh();
  for(const name of ['chapters','geometry-worker','geometry','renderer','main']){
    assert.ok(changes.has('assets/js/'+name+'.js'),name);
  }
  assert.ok(!changes.has('assets/js/portal.js'));
  assert.notEqual(read('index.html'),before);
  assert.equal(refresh().size,0);
  assert.equal(revisions(file=>read(file).replaceAll('\r\n','\n')).size,0);
});
