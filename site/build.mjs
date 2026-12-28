/* Gathers what a browser is given into site/dist, and nothing else: the
   server's source, the tests and the Android project stay behind. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dist = path.join(here, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
for (const name of ['index.html', 'app.html', 'demo-app.html', 'sw.js', 'manifest.webmanifest', 'assets', 'demo']) {
  fs.cpSync(path.join(root, name), path.join(dist, name), {
    recursive: true, filter: (from) => from !== path.join(root, 'demo', 'build')
  });
}
fs.copyFileSync(path.join(here, '_headers'), path.join(dist, '_headers'));
fs.copyFileSync(path.join(here, 'moved.json'), path.join(dist, 'moved.json'));
const count = fs.readdirSync(dist, { recursive: true }).length;
console.log(`site/dist: ${count} files and folders`);
