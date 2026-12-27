/**
 * Builds the demo: the engine (the handlers, for a browser worker) and a
 * shop with a month behind it.
 *
 *   node demo/build/build.cjs
 *
 * Run it after anything in backend/ changes, or the demo goes on showing
 * the version before. The esbuild that comes with wrangler makes the file
 * smaller; without it the demo still works, only heavier.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const order = JSON.parse(read('backend', 'load-order.json')).handlers;
const DEMO = { email: 'owner@demo.tx360', password: 'Demo-Shop-1' };

const source = [
  read('demo', 'build', 'engine-head.js'),
  read('cloudflare', 'src', 'appsscript-shims.js')
    .replace(/^export function/gm, 'function').replace(/^export \{[^}]*\};?/gm, ''),
  ...order.map((f) => read('backend', f)),
  `const DEMO = ${JSON.stringify(DEMO)};`,
  read('demo', 'build', 'engine-tail.js')
].join('\n');

let small = source;
for (const from of [ROOT, path.join(ROOT, 'cloudflare'), process.env.ESBUILD_FROM || ROOT]) {
  try {
    const esbuild = require(require.resolve('esbuild', { paths: [from] }));
    small = esbuild.transformSync(source, { minifyWhitespace: true, minifySyntax: false, target: 'es2019', legalComments: 'none' }).code;
    break;
  } catch (err) { /* the next place, or the plain file */ }
}
const mark = crypto.createHash('sha256').update(source).digest('hex').slice(0, 16);
if (process.argv.includes('--check')) {
  const have = (read('demo', 'engine.js').match(/^\/\* made from (\w+) \*\//) || [])[1];
  if (have !== mark) { console.error('DEMO CHECK FAILED: backend/ has changed since the demo was built. Run node demo/build/build.cjs'); process.exit(1); }
  console.log('DEMO CHECK PASSED');
  process.exit(0);
}
fs.writeFileSync(path.join(ROOT, 'demo', 'engine.js'), `/* made from ${mark} */\n${small}`);

/* The shop. Made with the same handlers it will be run by. */
const seed = read('demo', 'build', 'seed.js');
const ctx = vm.createContext({ console, btoa, atob, TextEncoder, TextDecoder, crypto: globalThis.crypto, setTimeout, clearTimeout });
vm.runInContext(source + '\n' + seed + '\nglobalThis.__out = makeShop();', ctx, { filename: 'demo-engine' });
fs.writeFileSync(path.join(ROOT, 'demo', 'shop.json'), ctx.__out);
const kb = (f) => Math.round(fs.statSync(path.join(ROOT, 'demo', f)).size / 1024) + ' KB';
console.log('engine.js', kb('engine.js'), ' shop.json', kb('shop.json'));
