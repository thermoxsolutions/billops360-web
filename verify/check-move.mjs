/* The move from the old address to TX360's own: what goes along, what
   stops it, and what a stranger's link cannot do. */
import { JSDOM } from 'jsdom';

let pass = 0, fail = 0;
const check = (name, ok, extra) => {
  if (ok) { pass += 1; console.log('  PASS  ' + name); }
  else { fail += 1; console.log('  FAIL  ' + name + (extra === undefined ? '' : ' -> ' + JSON.stringify(extra))); }
};

const boxes = new Map();
let open = true;
let reachable = true;
const asked = [];
const answer = (body) => ({ ok: true, json: async () => body });
async function server(url, options = {}) {
  asked.push(url);
  if (!reachable) throw new TypeError('Failed to fetch');
  if (url.endsWith('moved.json')) return answer({ open });
  const body = JSON.parse(options.body || '{}');
  if (url.endsWith('__move/put')) { const id = 'a'.repeat(39) + boxes.size; boxes.set(id, body.box); return answer({ ok: true, id }); }
  if (url.endsWith('__move/take')) { const box = boxes.get(body.id); boxes.delete(body.id); return answer(box ? { ok: true, box } : { ok: false }); }
  return answer({ ok: true, code: 'OK', data: {} });
}

let load = 0;
async function browser({ url, saved = {}, referrer = '', app = null }) {
  const dom = new JSDOM('<!doctype html><body><div id="app"></div></body>', { url, referrer: referrer || undefined });
  const went = { to: '', reloaded: false };
  const real = dom.window.location;
  const where = { hostname: real.hostname, pathname: real.pathname, hash: real.hash, href: real.href, search: '',
                  origin: real.origin, protocol: 'https:',
                  replace: (to) => { went.to = to; }, reload: () => { went.reloaded = true; } };
  const win = dom.window;
  const history = { replaceState: (a, b, to) => { went.cleaned = to; } };
  const fakeWindow = new Proxy(win, { get: (t, k) => {
    if (k === 'history') return history;
    if (k === 'TX360App' || k === 'BillOpsBT') return app && app[k];
    const v = t[k];
    return typeof v === 'function' ? v.bind(t) : v;
  } });
  for (const k of Object.keys(saved)) win.localStorage.setItem(k, saved[k]);
  Object.assign(globalThis, { window: fakeWindow, document: win.document, location: where,
                              localStorage: win.localStorage, fetch: server });
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: 'x' }, configurable: true });
  load += 1;
  const mod = await import(`../assets/js/moving.js?load=${load}`);
  return { mod, went, storage: win.localStorage };
}

const OLD = 'https://thermoxsolutions.github.io/billops360-web/';
const saved = { 'bo360.session': '{"token":"TNT-1~abc"}', 'bo360.device': '"phone"', 'bo360.printers': '[{"n":"काउंटर"}]',
                'tx360.last_email': 'a@b.in', 'tx360.asked_update': '5', 'somebody.elses': 'x' };

console.log('\n=== leaving ===');
const gone = await browser({ url: OLD + '#/bills', saved });
check('the old address knows it is the old address', gone.mod.concerned());
check('and leaves', await gone.mod.moveAlong() === true);
const link = /^https:\/\/tx360\.thermoxsolutions\.in\/#move=([\w-]+)\.([\w-]+)$/.exec(gone.went.to);
check('to the new one, with something to collect', !!link, gone.went.to);
const box = [...boxes.values()][0] || '';
check('what the server holds cannot be read', box && !/TNT-1|session|phone/.test(Buffer.from(box.split('.')[1], 'base64url').toString('latin1')));

console.log('\n=== arriving ===');
const there = await browser({ url: gone.went.to, referrer: OLD });
check('the new address sees that something is waiting', there.mod.concerned());
check('it takes it and starts afresh', await there.mod.moveAlong() === true && there.went.reloaded);
check('the key is out of the address bar', there.went.cleaned === '/');
check('nobody has to sign in again', there.storage.getItem('bo360.session') === saved['bo360.session']);
check('the printers came, in any language', there.storage.getItem('bo360.printers') === saved['bo360.printers']);
check('a reminder that belongs to the old address stayed', there.storage.getItem('tx360.asked_update') === null);
check('and nothing that is not ours came', there.storage.getItem('somebody.elses') === null);
check('the same link works once', await (await browser({ url: gone.went.to, referrer: OLD })).mod.moveAlong() === false);

console.log('\n=== what a link from somebody else can do ===');
await gone.mod.moveAlong();
const again = gone.went.to;
const stranger = await browser({ url: again, referrer: 'https://evil.example/' });
check('nothing, from any other page', await stranger.mod.moveAlong() === false && stranger.storage.length === 0);
const signedIn = await browser({ url: again, referrer: OLD, saved: { 'bo360.session': '"mine"' } });
check('nothing, where somebody is signed in', await signedIn.mod.moveAlong() === false
  && signedIn.storage.getItem('bo360.session') === '"mine"');

console.log('\n=== staying ===');
open = false;
const early = await browser({ url: OLD, saved });
check('nobody is sent to an address that is not open yet', await early.mod.moveAlong() === false && !early.went.to);
open = true; reachable = false;
const dark = await browser({ url: OLD, saved });
check('nobody is sent anywhere with no signal', await dark.mod.moveAlong() === false && !dark.went.to);
reachable = true;
const oldApp = await browser({ url: OLD, saved, app: { BillOpsBT: { print() {} },
  TX360App: { shareFile() {}, version: () => '{"ok":true,"app":1}' } } });
check('the app from before stays, as it would open the phone\'s browser', await oldApp.mod.moveAlong() === false && !oldApp.went.to);
const newApp = await browser({ url: OLD, saved, app: { BillOpsBT: { print() {} },
  TX360App: { shareFile() {}, version: () => '{"ok":true,"app":2}' } } });
check('the new app goes', await newApp.mod.moveAlong() === true && !!newApp.went.to);
const fresh = await browser({ url: OLD });
check('a device with nothing saved simply goes', await fresh.mod.moveAlong() === true && fresh.went.to === 'https://tx360.thermoxsolutions.in/');
const normal = await browser({ url: 'https://tx360.thermoxsolutions.in/#/bills', saved });
check('an ordinary day on the new address has nothing to do with any of it', normal.mod.concerned() === false);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
