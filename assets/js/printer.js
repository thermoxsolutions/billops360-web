/**
 * printer.js - getting a receipt out of the device in front of you.
 *
 * Three ways, because a shop is never only one of them:
 *
 *   browser    the print dialog. Works everywhere, needs a human to press
 *              a button, and is the only option on a desktop with a USB
 *              printer behind a driver.
 *   bluetooth  Web Bluetooth straight to a thermal printer. No dialog, no
 *              app, no driver. Chrome on Android and desktop, over HTTPS.
 *   builtin    the printer inside an Android POS or handheld. Those have
 *              no web API, so the bytes go through RawBT, the companion
 *              app these devices are usually sold with.
 *
 * Everything above this module hands over a canvas and says "print". The
 * choice of transport, the reconnects and the failures live here.
 */

import { ls, el, modal, toastOk, toastErr, toastWarn } from './core.js';
import { t as tr } from './i18n.js';
import { jobFromCanvas, chunk } from './escpos.js';

const PREF_KEY = 'bo360.printer';

/* The service and characteristic almost every ESC/POS Bluetooth printer
   exposes. A handful use the second pair, so both are tried. */
const PROFILES = [
  { service: 0x18f0, characteristic: 0x2af1 },
  { service: '000018f0-0000-1000-8000-00805f9b34fb',
    characteristic: '00002af1-0000-1000-8000-00805f9b34fb' },
  { service: '0000ff00-0000-1000-8000-00805f9b34fb',
    characteristic: '0000ff02-0000-1000-8000-00805f9b34fb' },
  { service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    characteristic: '49535343-8841-43f4-a8d4-ecbe34729bb3' }
];

let device = null;
let characteristic = null;

/**
 * Ask the two questions that decide whether a receipt comes out crisp,
 * once, the first time this device prints.
 *
 * The old default was the browser print dialog at 80 mm. On a handheld POS
 * with a 58 mm roll that means an 80 mm bitmap handed to Android's print
 * service, which scales it down to fit - and a scaled thermal receipt is
 * the grey, cramped, barely readable slip shops complain about. Nothing
 * ever told the shop to go and change it, so nobody did.
 *
 * Resolves once a choice is saved. Returns the saved preferences so the
 * caller can render at the right width before anything is drawn.
 */
export function printerSetupDone() {
  return !!ls.get(PREF_KEY, null);
}

export function ensurePrinterSetup() {
  const saved = ls.get(PREF_KEY, null);
  if (saved) return Promise.resolve(printerPrefs());

  /* A POS handheld is an Android device with a printer in it, so that is
     the route to offer first. Anything else is most likely a desktop
     where the print dialog is genuinely the right answer. */
  const android = /Android/i.test(navigator.userAgent || '');

  return new Promise((resolve) => {
    let width = '80mm';
    let mode = android ? 'builtin' : 'browser';

    const pick = (group, value, onPick) => (ev) => {
      for (const b of group.querySelectorAll('button')) b.classList.remove('is-on');
      ev.currentTarget.classList.add('is-on');
      onPick(value);
    };
    const widthRow = el('div', { class: 'pick-row' });
    const modeRow = el('div', { class: 'pick-row pick-row--stack' });

    for (const [value, label, help] of [
      ['58mm', tr('58 mm'), tr('The narrow roll, about 5.5 cm of print')],
      ['80mm', tr('80 mm'), tr('The wide roll, about 7.2 cm of print')]
    ]) {
      const b = el('button', { class: `pick${value === width ? ' is-on' : ''}` }, [
        el('span', { class: 'pick__big', text: label }),
        el('span', { class: 'pick__help', text: help })
      ]);
      b.addEventListener('click', pick(widthRow, value, (v) => { width = v; }));
      widthRow.appendChild(b);
    }

    for (const [value, label, help] of [
      ['builtin', tr('The printer built into this device'),
       tr('For a POS handheld or counter machine. Needs the RawBT app.')],
      ['bluetooth', tr('A Bluetooth thermal printer'),
       tr('Pairs the first time you print.')],
      ['browser', tr('The print dialog'),
       tr('Works anywhere, but the receipt is scaled to fit the page.')]
    ]) {
      const b = el('button', { class: `pick${value === mode ? ' is-on' : ''}` }, [
        el('span', { class: 'pick__big', text: label }),
        el('span', { class: 'pick__help', text: help })
      ]);
      b.addEventListener('click', pick(modeRow, value, (v) => { mode = v; }));
      modeRow.appendChild(b);
    }

    modal({
      title: tr('Set up this printer'),
      dismissable: false,
      width: '560px',
      body: el('div', {}, [
        el('p', { class: 'faint',
                  text: tr('Asked once, for this device only. You can change it later in Settings \u203A Printing.') }),
        el('h4', { class: 'mt-4', text: tr('What size is the paper?') }),
        widthRow,
        el('h4', { class: 'mt-4', text: tr('How should it print?') }),
        modeRow
      ]),
      actions: [
        /* Not calling close() leaves the dialog up, so the shop can try a
           width, look at the paper, and try the other one. */
        { label: tr('Print a test strip'), class: 'btn',
          onClick: async () => {
            savePrinterPrefs({ mode, width });
            try { await testPrint(width); }
            catch (err) { toastErr(err.message); }
          } },
        { label: tr('Save'), class: 'btn btn--primary',
          onClick: (close) => {
            const next = savePrinterPrefs({ mode, width });
            close(true);
            resolve(next);
          } }
      ]
    });
  });
}

export function printerPrefs() {
  const saved = ls.get(PREF_KEY, null);
  return Object.assign({ mode: 'browser', width: '80mm', device_name: '',
                         cut: true, text_scale: 1 },
                       saved || {});
}

export function savePrinterPrefs(patch) {
  const next = Object.assign(printerPrefs(), patch || {});
  ls.set(PREF_KEY, next);
  return next;
}

export function bluetoothSupported() {
  return typeof navigator !== 'undefined'
    && !!navigator.bluetooth
    && typeof navigator.bluetooth.requestDevice === 'function';
}

/**
 * RawBT is an Android app that owns the built-in or USB printer and takes
 * jobs over a URL scheme. There is no way to ask whether it is installed,
 * so this reports whether we are even on a device where it could be.
 */
export function builtInLikely() {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');
}

export function connectedPrinterName() {
  return device && device.gatt && device.gatt.connected ? (device.name || tr('Printer')) : '';
}

/**
 * Ask the person to pick a printer. The browser shows its own chooser, so
 * this can only run from a click; calling it in the background throws.
 */
export async function connectBluetooth() {
  if (!bluetoothSupported()) {
    throw new Error(tr('This browser cannot talk to Bluetooth printers. Chrome on Android or a desktop Chrome can.'));
  }
  const picked = await navigator.bluetooth.requestDevice({
    filters: PROFILES.filter((p) => typeof p.service === 'number')
      .map((p) => ({ services: [p.service] })),
    optionalServices: PROFILES.map((p) => p.service)
  }).catch((err) => {
    if (err && err.name === 'NotFoundError') {
      throw new Error(tr('No printer was chosen.'));
    }
    throw err;
  });

  device = picked;
  device.addEventListener('gattserverdisconnected', () => {
    characteristic = null;
    toastWarn(tr('The printer disconnected.'));
  });

  characteristic = await findCharacteristic(device);
  savePrinterPrefs({ mode: 'bluetooth', device_name: device.name || '' });
  return device.name || tr('Printer');
}

async function findCharacteristic(dev) {
  const server = await dev.gatt.connect();
  let lastError = null;
  for (const profile of PROFILES) {
    try {
      const service = await server.getPrimaryService(profile.service);
      const ch = await service.getCharacteristic(profile.characteristic);
      return ch;
    } catch (err) {
      lastError = err;
    }
  }
  /* Nothing matched the known profiles. Rather than give up, take the
     first writable characteristic the printer offers. */
  try {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      const chars = await service.getCharacteristics();
      for (const ch of chars) {
        if (ch.properties.write || ch.properties.writeWithoutResponse) return ch;
      }
    }
  } catch (err) {
    lastError = err;
  }
  throw new Error(tr('That device does not look like a receipt printer.')
    + (lastError && lastError.message ? ` (${lastError.message})` : ''));
}

/* One live connection per printer, because a kitchen printer and a bill
   printer are two different machines and a shop prints to both within
   seconds of each other. Keyed by the printer's own id. */
const links = new Map();

export function rememberBluetooth(printerId, dev, ch) {
  links.set(printerId, { device: dev, characteristic: ch });
}

async function ensureConnected(printerId) {
  if (printerId && links.has(printerId)) {
    const held = links.get(printerId);
    if (held.characteristic && held.device && held.device.gatt
        && held.device.gatt.connected) {
      return held.characteristic;
    }
    if (held.device) {
      held.characteristic = await findCharacteristic(held.device);
      return held.characteristic;
    }
  }
  if (characteristic && device && device.gatt && device.gatt.connected) return characteristic;
  if (!device) {
    throw new Error(tr('That printer is not connected. Open Settings \u203A Printers and connect it.'));
  }
  characteristic = await findCharacteristic(device);
  return characteristic;
}

/**
 * A USB thermal printer, over WebUSB.
 *
 * Same bytes as Bluetooth - it is the same ESC/POS - but the browser hands
 * them to an interface rather than a characteristic. Chrome only; Safari
 * has no WebUSB at all, which is worth saying out loud rather than
 * failing quietly on an iPad.
 */
const usbLinks = new Map();

export function usbSupported() {
  return typeof navigator !== 'undefined' && !!navigator.usb;
}

export async function connectUsb() {
  if (!usbSupported()) {
    throw new Error(tr('This browser cannot talk to USB printers. Chrome can; Safari cannot.'));
  }
  const dev = await navigator.usb.requestDevice({ filters: [{ classCode: 7 }] })
    .catch((err) => {
      if (err && err.name === 'NotFoundError') throw new Error(tr('No printer was chosen.'));
      throw err;
    });
  await dev.open();
  if (dev.configuration === null) await dev.selectConfiguration(1);
  /* Printer class is 7; find the interface that actually accepts bulk
     output, because a device can expose several and only one prints. */
  let iface = null;
  let endpoint = null;
  for (const i of dev.configuration.interfaces) {
    for (const alt of i.alternates) {
      if (alt.interfaceClass !== 7) continue;
      const out = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
      if (out) { iface = i.interfaceNumber; endpoint = out.endpointNumber; break; }
    }
    if (iface !== null) break;
  }
  if (iface === null) {
    throw new Error(tr('That USB device does not look like a printer.'));
  }
  await dev.claimInterface(iface);
  return { device: dev, iface, endpoint,
           name: dev.productName || tr('USB printer') };
}

export function rememberUsb(printerId, link) {
  usbLinks.set(printerId, link);
}

async function writeUsb(bytes, printerId) {
  const link = printerId && usbLinks.get(printerId);
  if (!link) {
    throw new Error(tr('That printer is not connected. Open Settings \u203A Printers and connect it.'));
  }
  for (const part of chunk(bytes, 4096)) {
    await link.device.transferOut(link.endpoint, part);
  }
}

async function writeBytes(bytes, printerId) {
  const ch = await ensureConnected(printerId);
  /* Many printers lose data if the writes arrive faster than they can
     feed paper, so each chunk waits for the last one. */
  for (const part of chunk(bytes, 180)) {
    if (ch.writeValueWithoutResponse) await ch.writeValueWithoutResponse(part);
    else await ch.writeValue(part);
    await new Promise((r) => setTimeout(r, 12));
  }
}

/** Hand a job to RawBT on Android, which owns the built-in printer. */
function sendToBuiltIn(bytes, address) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const base64 = btoa(binary);
  /* The intent form is what RawBT documents, and Chrome on Android hands
     it straight to the app. Nothing navigates away from the page.
     With an address, RawBT opens that network printer instead of the one
     it is set to - which is how one phone drives the kitchen printer and
     the counter printer at the same time. */
  const target = String(address || '').trim();
  const url = 'intent:base64,' + encodeURIComponent(base64)
    + '#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter'
    + (target ? ';S.target=' + encodeURIComponent(target) : '')
    + ';end;';
  const frame = document.createElement('iframe');
  frame.style.display = 'none';
  frame.src = url;
  document.body.appendChild(frame);
  setTimeout(() => frame.remove(), 4000);
}

/**
 * Print a canvas. Returns the transport that actually took it, so a caller
 * can tell the person what happened rather than guess.
 */
/* What was last sent to a printer, so a shop on the phone to support can
   be asked "what did it say?" rather than guessed at. */
let lastPrint = null;
export function lastPrintInfo() { return lastPrint; }

export async function printCanvas(canvas, { drawer = false, cut, onBrowser,
                                            printer = null } = {}) {
  /* A named printer wins; otherwise this device's single setup, which is
     what a counter with one printer has. */
  const prefs = printer || printerPrefs();
  const bytes = jobFromCanvas(canvas, {
    cut: cut === undefined ? prefs.cut !== false : cut,
    drawer
  });
  lastPrint = { dots: canvas.width, rows: canvas.height,
                mode: prefs.route || prefs.mode, paper: prefs.width,
                printer: prefs.name || '', at: new Date().toISOString() };

  const route = prefs.route || prefs.mode;

  if (route === 'bluetooth') {
    await writeBytes(bytes, prefs.id || null);
    return 'bluetooth';
  }
  if (route === 'usb') {
    await writeUsb(bytes, prefs.id || null);
    return 'usb';
  }
  if (route === 'network') {
    /* RawBT holds the socket; a browser cannot. The address tells it
       which printer on the shop's network to open. */
    sendToBuiltIn(bytes, prefs.address || '');
    return 'network';
  }
  if (route === 'builtin') {
    sendToBuiltIn(bytes, '');
    return 'builtin';
  }
  if (typeof onBrowser === 'function') { onBrowser(); return 'browser'; }
  printCanvasViaDialog(canvas);
  return 'browser';
}

/**
 * The fallback: drop the bitmap into a page sized to the paper and open
 * the print dialog. Same pixels, different road out.
 */
export function printCanvasViaDialog(canvas) {
  const widthMm = canvas.width <= 384 ? 58 : 80;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8">
    <style>
      @page { size: ${widthMm}mm auto; margin: 0; }
      html,body { margin:0; padding:0; background:#fff; }
      img { display:block; width:${widthMm}mm; }
    </style></head>
    <body><img src="${canvas.toDataURL('image/png')}"></body></html>`);
  doc.close();
  const fire = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch (err) {
      toastErr(tr('Could not open the print dialog. Use the browser\'s print (Ctrl+P) instead.'));
    }
    setTimeout(() => frame.remove(), 60000);
  };
  const img = doc.images[0];
  if (img && !img.complete) img.onload = () => setTimeout(fire, 60);
  else setTimeout(fire, 120);
}

/** A strip that proves the paper, the width and the connection all work. */
export async function testPrint(width = printerPrefs().width) {
  const { billCanvas } = await import('./receipt-canvas.js');
  const canvas = billCanvas({
    bill: {
      invoice_no: 'TEST/0001', bill_date: new Date().toISOString().slice(0, 10),
      bill_time: new Date().toTimeString().slice(0, 8),
      gross_amount: 100, taxable_amount: 95.24, cgst_amount: 2.38, sgst_amount: 2.38,
      net_amount: 100, paid_cash: 100, customer_name: tr('Test print')
    },
    items: [{ name: tr('Test item'), qty: 1, unit: 'pcs', rate: 100, line_total: 100 }],
    print: { business: { name: tr('Printer test') },
             amount_in_words: tr('If you can read this, printing works.') }
  }, width);
  const how = await printCanvas(canvas, { cut: true });
  toastOk(how === 'browser' ? tr('Sent to the print dialog.') : tr('Sent to the printer.'));
  return how;
}

export function disconnectPrinter() {
  try { if (device && device.gatt && device.gatt.connected) device.gatt.disconnect(); }
  catch (err) { /* already gone */ }
  device = null;
  characteristic = null;
}

export default {
  printerPrefs, savePrinterPrefs, bluetoothSupported, builtInLikely,
  connectBluetooth, connectedPrinterName, printCanvas, printCanvasViaDialog,
  testPrint, disconnectPrinter
};
