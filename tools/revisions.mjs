import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

// GitHub Pages serves these files directly. A query on main.js alone does
// not carry over to its imports, dynamic chapters or the module worker.
const reference = /((?:\bfrom\s+|\bimport\s*(?:\(\s*)?|\bnew URL\(\s*|\b(?:src|href)=)['"])((?:assets\/(?:js|css)\/|\.\/|\.\.\/art\/)[\w.-]+\.(?:js|css))(?:\?v=[\da-f]+)?(?=['"])/g;

export function revisions(read = file => readFileSync(file, 'utf8')){
  const hashes = new Map(), changes = new Map(), visiting = new Set();
  function visit(file){
    if(hashes.has(file))return hashes.get(file);
    if(visiting.has(file))throw Error('Circular asset reference in '+file);
    visiting.add(file);
    const source = read(file);
    const updated = source.replace(reference, (_,prefix,path) => {
      const target = posix.join(posix.dirname(file),path);
      return prefix+path+'?v='+visit(target);
    });
    visiting.delete(file);
    if(source!==updated)changes.set(file,updated);
    // The same checkout may have LF or CRLF line endings.
    const hash = createHash('sha256').update(updated.replaceAll('\r\n','\n')).digest('hex').slice(0,12);
    hashes.set(file,hash);
    return hash;
  }
  visit('index.html');
  return changes;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  for(const [file,source] of revisions())writeFileSync(file,source);
}
