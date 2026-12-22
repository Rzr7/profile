import { copyFileSync, mkdirSync } from 'node:fs';

const bundles = {
  three: ['build/three.module.min.js', 'build/three.core.min.js'],
  '@fontsource-variable/inter-tight': ['files/inter-tight-latin-wght-normal.woff2'],
  '@fontsource/ibm-plex-mono': ['files/ibm-plex-mono-latin-400-normal.woff2'],
};

for (const [name, files] of Object.entries(bundles)) {
  const dir = 'assets/vendor/' + name.split('/').pop();
  mkdirSync(dir, {recursive: true});
  for (const file of [...files, 'LICENSE']) {
    copyFileSync('node_modules/' + name + '/' + file, dir + '/' + file.split('/').pop());
  }
}
