/**
 * Printers and scanners, as a shop plugs them in.
 *
 * A stand-in for each thing the Android app and Chrome offer - a cable, a
 * printer on the Wi-Fi, a gun that types - and the real code driven through
 * it. What can only be known with a printer on the counter is not claimed
 * here: this holds that the right bytes go down the right wire, that they go
 * once, and that whatever goes wrong is said in words a shop can act on.
 */
import { JSDOM } from 'jsdom';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const js = pathToFileURL(path.join(here, '..', 'assets', 'js')).href;
const dom = new JSDOM('<!doctype html><body><div id="root"></div></body>', {
  url: 'https://tx360.thermoxsolutions.in/', pretendToBeVisual: true });
const { window } = dom;
Object.assign(global, { window, document: window.document, location: window.location,
  localStorage: window.localStorage, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event,
  requestAnimationFrame: (fn) => setTimeout(fn, 0),
  getComputedStyle: window.getComputedStyle.bind(window),
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
window.matchMedia = global.matchMedia;

let pass = 0, fail = 0;
const check = (name, ok, extra) => {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* Chrome's side of a USB printer. */
const sent = [];
let plugged = true, failNext = 0;
const mkUsb = (vid, pid, serial) => ({
  vendorId: vid, productId: pid, serialNumber: serial, productName: 'TX102', opened: false,
  configuration: { interfaces: [{ interfaceNumber: 0, alternates: [{ interfaceClass: 7,
    endpoints: [{ direction: 'out', type: 'bulk', endpointNumber: 2 }] }] }] },
  async open() { this.opened = true; }, async close() { this.opened = false; },
  async claimInterface() {}, async selectConfiguration() {},
  async transferOut(ep, part) {
    if (failNext) { failNext--; throw new Error('The transfer was cancelled: device was disconnected'); }
    sent.push({ serial, ep, n: part.length });
  }
});
const counter = mkUsb(1155, 22339, 'A1');
const kitchen = mkUsb(1155, 22339, 'B2');
const nav = { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/140', language: 'en-IN',
  usb: { getDevices: async () => (plugged ? [counter, kitchen] : []), requestDevice: async () => counter, addEventListener() {} } };
Object.defineProperty(global, 'navigator', { value: nav, configurable: true, writable: true });

const printer = await import(`${js}/printer.js`);
const printers = await import(`${js}/printers.js`);
const native = await import(`${js}/native.js`);
const scan = await import(`${js}/scan.js`);
const BYTES = new Uint8Array(9000).fill(65);
const says = async (job, p) => { try { await job(); return ''; } catch (err) { return printer.printerTrouble(err, p); } };

console.log('\n=== a USB printer in Chrome ===');
{
  const p = { id: 'P1', name: 'Kitchen', route: 'usb', width: '80mm', usb: { vid: 1155, pid: 22339, serial: 'B2' } };
  await printer.printBytes(BYTES, { printer: p });
  check('it prints after the page was loaded again, with nobody choosing it', sent.length === 3, sent);
  check('on the printer it was, not its twin at the counter', sent.every((s) => s.serial === 'B2'), sent);
  check('all of the job', sent.reduce((a, s) => a + s.n, 0) === 9000);
  sent.length = 0; failNext = 1;
  await printer.printBytes(BYTES, { printer: p });
  check('switched off and on between two bills, it still prints once', sent.reduce((a, s) => a + s.n, 0) === 9000, sent);
  plugged = false; kitchen.opened = false; sent.length = 0;
  check('with the cable out it says to plug it in', /plug in its USB cable/.test(await says(() => printer.printBytes(BYTES, { printer: p }), p)));
}

console.log('\n=== inside the app ===');
delete nav.usb;
const jobs = [];
let cable = [{ key: '1155:22339:0', name: 'TX101', printer: true, allowed: true }];
let reply = () => ({ ok: true });
const later = (id, what) => { setTimeout(() => window.__txPrinted(id, what), 5); return '{"ok":true}'; };
window.BillOpsBT = { print: () => '{"ok":true}', devices: () => JSON.stringify({ ok: true, devices: [{ name: 'BT-58', address: '00:11' }] }), version: () => '{}' };
window.TX360App = { shareFile() {}, version: () => '{"ok":true,"app":3}' };
window.TX360Usb = { devices: () => JSON.stringify({ ok: true, devices: cable }),
  allow: (key, id) => later(id, { ok: true }),
  printAsync: (key, b64, id) => { jobs.push({ wire: 'usb', key, n: atob(b64).length }); return later(id, reply()); } };
window.TX360Net = { printAsync: (host, port, b64, id) => { jobs.push({ wire: 'net', host, port, n: atob(b64).length }); return later(id, reply()); },
  find: (id) => later(id, { ok: true, printers: ['192.168.1.50:9100'] }) };
{
  const can = printers.deviceCan();
  check('the app says it can do a cable and Wi-Fi', can.usb && can.network && can.btclassic, can);
  check('a printer on the cable is what it offers first', printers.bestRoute() === 'usb');
  check('Wi-Fi no longer mentions RawBT', !/RawBT/.test(printers.routeLabel('network')), printers.routeLabel('network'));

  const u = { id: 'P2', name: 'Counter', route: 'usb', width: '58mm', usb_key: '1155:22339:0' };
  await printer.printBytes(BYTES, { printer: u });
  check('a cable job goes down the cable, whole', jobs.length === 1 && jobs[0].wire === 'usb' && jobs[0].n === 9000, jobs);
  cable = [{ key: '1155:22339:1', name: 'TX101', printer: true }];
  await printer.printBytes(BYTES, { printer: u });
  check('put in another socket, the only printer there is still found', jobs[1] && jobs[1].key === '1155:22339:1', jobs[1]);
  cable = [];
  check('unplugged, it says so', /plug in its USB cable/.test(await says(() => printer.printBytes(BYTES, { printer: u }), u)));
  cable = [{ key: '1155:22339:0', name: 'TX101', printer: true }];
  reply = () => ({ ok: false, code: 'USB_DENIED' });
  check('not allowed, it says what to tap', /tap OK/.test(await says(() => printer.printBytes(BYTES, { printer: u }), u)));
  reply = () => ({ ok: false, code: 'STOPPED' });
  check('out of paper halfway, it says to check the paper', /Check the paper/.test(await says(() => printer.printBytes(BYTES, { printer: u }), u)));

  reply = () => ({ ok: true }); jobs.length = 0;
  const n = { id: 'P3', name: 'Kitchen', route: 'network', width: '80mm', address: '192.168.1.50:9100' };
  await printer.printBytes(BYTES, { printer: n });
  check('a Wi-Fi job goes straight to its address', jobs[0].host === '192.168.1.50' && jobs[0].port === 9100 && jobs[0].n === 9000, jobs);
  await printer.printBytes(BYTES, { printer: { ...n, address: '192.168.1.51' } });
  check('an address without a port gets the usual one', jobs[1].port === 9100, jobs[1]);
  check('a wrong address is called wrong', /192\.168\.1\.50:9100/.test(await says(() => printer.printBytes(BYTES, { printer: { ...n, address: 'kitchen' } }), n)));
  reply = () => ({ ok: false, code: 'NOT_REACHED' });
  check('one that is off names the Wi-Fi as the thing to check', /same Wi-Fi/.test(await says(() => printer.printBytes(BYTES, { printer: n }), n)));
  check('printers on the network can be looked for', (await native.findNetworkPrinters()).printers[0] === '192.168.1.50:9100');
  reply = () => ({ ok: true });

  let heard = '';
  const off = native.onCable((w) => { heard = w; });
  window.__txUsb('in'); off(); window.__txUsb('out');
  check('the page hears a cable go in, and stops listening when told', heard === 'in', heard);
}
delete window.TX360Usb; delete window.TX360Net;
check('an older app does not claim either', !printers.deviceCan().usb && !printers.deviceCan().network);

console.log('\n=== a scanner ===');
{
  const root = document.querySelector('#root');
  const node = document.createElement('div'); root.append(node);
  const phone = document.createElement('input'); phone.type = 'tel'; root.append(phone);
  const got = []; scan.onGun(node, (c) => got.push(c));
  const type = async (text, gap, { into = null, end = 'Enter' } = {}) => {
    if (into) into.focus(); else if (document.activeElement) document.activeElement.blur();
    const at = () => into || document.body;
    for (const key of [...text]) {
      at().dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      if (into) into.value += key;
      if (gap) await wait(gap);
    }
    if (end) return at().dispatchEvent(new window.KeyboardEvent('keydown', { key: end, bubbles: true, cancelable: true }));
    return true;
  };
  await type('8901030865278', 2);
  check('a USB gun adds the item with nothing selected', got[0] === '8901030865278', got);
  await type('8901030865279', 25);
  check('so does a slower wireless one', got[1] === '8901030865279', got);
  await type('8901030865280', 2, { end: 'Tab' });
  check('and one that ends in Tab', got[2] === '8901030865280', got);
  await type('8901030865281', 2, { end: '' }); await wait(330);
  check('and one that ends in nothing', got[3] === '8901030865281', got);
  phone.value = '98765';
  const passed = await type('8901030865282', 2, { into: phone });
  check('scanned into a phone number box, it still goes on the bill', got[4] === '8901030865282', got);
  check('and the box has back what it had', phone.value === '98765' && passed === false, phone.value);
  phone.value = '';
  await type('987654', 90, { into: phone });
  check('a number typed by hand stays where it was typed', got.length === 5 && phone.value === '987654', [got.length, phone.value]);
  const dialog = document.createElement('div'); dialog.className = 'modal-overlay'; root.append(dialog);
  await type('8901030865283', 2);
  check('behind an open dialog nothing is added', got.length === 5, got);
  dialog.remove(); node.remove();
  await type('8901030865284', 2);
  check('and a screen that has gone no longer listens', got.length === 5, got);
}

console.log(`\n  DEVICES: PASSED ${pass}  FAILED ${fail}`);
process.exit(fail ? 1 : 0);
