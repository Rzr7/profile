import { writeFile } from 'node:fs/promises';
import { babel, nailsPicture } from '../assets/js/illustrations.js';

await writeFile('assets/art/babel.svg', babel());
await writeFile('assets/art/hammer.svg', nailsPicture());
