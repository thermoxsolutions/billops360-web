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
import { routeLabel, androidBridge, feedOf, addPrinter, updatePrinter, listPrinters } from './printers.js';
import {
  printClassic, printPage, usbBridge, netBridge, pluggedPrinters, printUsbCable, printNetwork
} from './native.js';
import { setting, settingBool } from './store.js';

const PREF_KEY = 'bo360.printer';

/* The service and characteristic almost every ESC/POS Bluetooth printer
   exposes. A handful use the second pair, so both are tried. */
/* Every write profile a cheap ESC/POS printer is likely to expose.
 *
 * There is no standard here. 18F0 is the closest thing to one; FF00 is
 * what most of the unbranded Chinese boards use; the 4953... pair is
 * Microchip's transparent serial service, which the Bluetooth-to-serial
 * modules inside a lot of handhelds ship with; E7810A71 is BlueCore;
 * FFE0 is the HM-10 module that turns up in the cheapest printers of
 * all. A printer whose profile is not listed cannot be paired at all -
 * it simply never appears in the chooser - so the list is long on
 * purpose. */
const PROFILES = [
  { service: 0x18f0, characteristic: 0x2af1 },
  { service: '000018f0-0000-1000-8000-00805f9b34fb',
    characteristic: '00002af1-0000-1000-8000-00805f9b34fb' },
  { service: '0000ff00-0000-1000-8000-00805f9b34fb',
    characteristic: '0000ff02-0000-1000-8000-00805f9b34fb' },
  { service: '0000ff00-0000-1000-8000-00805f9b34fb',
    characteristic: '0000ff01-0000-1000-8000-00805f9b34fb' },
  { service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    characteristic: '49535343-8841-43f4-a8d4-ecbe34729bb3' },
  { service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    characteristic: '49535343-aca3-481c-91ec-d85e28a60318' },
  { service: 'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    characteristic: 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f' },
  { service: '0000ffe0-0000-1000-8000-00805f9b34fb',
    characteristic: '0000ffe1-0000-1000-8000-00805f9b34fb' },
  { service: '0000fff0-0000-1000-8000-00805f9b34fb',
    characteristic: '0000fff2-0000-1000-8000-00805f9b34fb' },
  { service: '0000ae30-0000-1000-8000-00805f9b34fb',
    characteristic: '0000ae01-0000-1000-8000-00805f9b34fb' }
];

let device = null;
let characteristic = null;

/* ======================================================================
 * When a printer does not answer
 * ==================================================================== */

/** Why a job did not print, in a word a sentence can be chosen by. */
export class PrinterError extends Error {
  constructor(code, message) { super(message || code); this.name = 'PrinterError'; this.code = code; }
}

function codeOf(err) {
  if (err && err.code && typeof err.code === 'string') return err.code;
  const said = `${(err && err.name) || ''} ${(err && err.message) || ''}`;
  if (/switched off|bluetooth.*(off|disabled)|adapter/i.test(said)) return 'BT_OFF';
  if (/nearby devices|permission|SecurityError/i.test(said)) return 'NO_PERMISSION';
  if (/socket|timeout|timed out|broken pipe|read ret|GATT|disconnected|NetworkError|out of range|no longer in range|refused|service discovery|not connected|transferOut|device was/i
    .test(said)) return 'NOT_REACHED';
  return '';
}

/**
 * What to tell the person holding the phone.
 *
 * "read failed, socket might closed or timeout, read ret: -1" is Android
 * talking to a programmer. What it means at a counter is that the printer
 * is not connected.
 */
export function printerTrouble(err, printer) {
  const name = (printer && printer.name) || '';
  switch (codeOf(err)) {
    case 'BT_OFF': return tr('Printer not connected: Bluetooth is switched off on this phone.');
    case 'NO_PERMISSION':
      return tr('Printer not connected: allow “Nearby devices” for TX360 in the phone’s settings.');
    case 'NOT_PAIRED':
      return tr('Printer not connected: pair it in the phone’s Bluetooth settings first.');
    case 'USB_GONE':
      return tr('Printer not connected: plug in its USB cable and switch the printer on.');
    case 'USB_DENIED':
      return tr('The phone asked to allow the USB printer and it was not allowed. Print again and tap OK.');
    case 'STOPPED':
      return tr('The printer stopped halfway. Check the paper and the lid, then print again.');
    case 'BAD_ADDRESS':
      return tr('That printer address is not right. It looks like 192.168.1.50:9100.');
    case 'NOT_REACHED':
      if (printer && printer.route === 'network') {
        return tr('Printer not connected: {name}. Check that it is on and that this phone is on the same Wi-Fi.',
                  { name: name || printer.address || '' });
      }
      return name ? tr('Printer not connected: {name}. Check that it is on and near.', { name })
                  : tr('Printer not connected. Check that it is on and near.');
    default: return (err && err.message) || tr('The printer did not take the job.');
  }
}

/* A printer that did not answer a moment ago will not answer now. Trying
   it again on every bill and every KOT is what made each of them wait; a
   job nobody pressed a button for is let go for a minute instead, and
   anything somebody does press for is always tried. */
const REST_MS = 60000;
const resting = new Map();
const keyOf = (prefs) => String((prefs && (prefs.id || prefs.address || prefs.device_name)) || 'only');

export function printerResting(printer) {
  return (resting.get(keyOf(printer || printerPrefs())) || 0) > Date.now();
}

async function tryPrinter(prefs, auto, job) {
  const key = keyOf(prefs);
  if (auto && (resting.get(key) || 0) > Date.now()) throw new PrinterError('NOT_REACHED');
  try {
    const out = await queued(() => {
      if (auto && (resting.get(key) || 0) > Date.now()) throw new PrinterError('NOT_REACHED');
      return job();
    });
    resting.delete(key);
    return out;
  } catch (err) {
    if (codeOf(err)) resting.set(key, Date.now() + REST_MS);
    throw err;
  }
}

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
  const near = printersNear();

  return new Promise((resolve) => {
    let width = '80mm';
    let mode = near.length ? 'near:0' : android ? 'builtin' : 'browser';
    let made = '';
    /* The printer that was picked, saved as one of this device's printers
       the first time it is needed and changed after that. */
    const keep = () => {
      const at = /^near:(\d+)$/.exec(mode);
      if (!at) return savePrinterPrefs({ mode, width });
      const it = near[Number(at[1])];
      const row = { name: it.name, route: it.route, address: it.address || '', usb_key: it.usb_key || '', width };
      made = (made ? updatePrinter(made, row) : addPrinter(row)).id;
      return savePrinterPrefs({ mode: 'browser', width });
    };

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
      ...near.map((it, i) => [`near:${i}`, it.name, routeLabel(it.route)]),
      ['builtin', tr('The printer built into this device'),
       tr('For a POS handheld or counter machine. Needs the RawBT app.')],
      ['bluetooth', tr('A Bluetooth thermal printer'),
       tr('Pairs the first time you print.')],
      ['browser', routeLabel('browser'),
       tr('Works with every printer this device already has, because it goes through the operating system\u2019s own driver. The only route on an iPhone or iPad.')]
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
            keep();
            try { await testPrint(made ? listed(made) || width : width); }
            catch (err) { toastErr(err.message); }
          } },
        { label: tr('Save'), class: 'btn btn--primary',
          onClick: (close) => {
            const next = keep();
            close(true);
            resolve(next);
          } }
      ]
    });
  });
}

/** Printers this phone can already reach: on its cable, then paired. */
function printersNear() {
  const out = pluggedPrinters().map((d) => ({ name: d.name, route: 'usb', usb_key: d.key }));
  let paired = [];
  try { paired = androidPrinters(); } catch (err) { paired = []; }
  return out.concat(paired.slice(0, 6).map((d) => ({ name: d.name, route: 'btclassic', address: d.address })));
}

function listed(id) { return listPrinters().find((p) => p.id === id) || null; }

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
export async function connectBluetooth(opts = {}) {
  if (!bluetoothSupported()) {
    throw new Error(tr('This browser cannot talk to Bluetooth printers. Chrome on Android or a desktop Chrome can.'));
  }
  /* The chooser filtered on the one profile that happened to be written
     as a number, so a printer advertising any of the others never
     appeared and looked unsupported. It filters on all of them now, and
     `showAll` drops the filter entirely for a printer that advertises
     nothing recognisable - which plenty of the cheapest ones do. The
     person picks it by name; the services are still requested, so
     whichever one it turns out to speak can be used afterwards. */
  const services = [...new Set(PROFILES.map((p) => p.service))];
  const request = opts.showAll
    ? { acceptAllDevices: true, optionalServices: services }
    : { filters: services.map((service) => ({ services: [service] })),
        optionalServices: services };

  const picked = await navigator.bluetooth.requestDevice(request).catch((err) => {
    if (err && err.name === 'NotFoundError') {
      /* An empty chooser on a phone almost always means one of three
         things, and none of them is obvious from "nothing found".
         Android will not let a browser scan for Bluetooth devices at all
         unless Location is switched on - the permission is about scanning,
         not about where the shop is - and a printer only advertises while
         it is in pairing mode. The third is the one nothing can fix: a
         printer that speaks only Bluetooth Classic is invisible to every
         browser, because Web Bluetooth reaches Low Energy alone. */
      throw new Error(opts.showAll
        ? tr('No printer found. On Android, Location has to be switched on for any browser to scan for Bluetooth - it is what the scan permission is called, nothing to do with your shop. Then hold the printer\u2019s FEED button until its light flashes, and search again. If it still does not appear but does show in the phone\u2019s own Bluetooth settings, the printer speaks only Bluetooth Classic, which no browser can reach.')
        : tr('No printer was chosen. If yours was not listed, tap \u201cMy printer is not listed\u201d.'));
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
     first writable characteristic the printer offers.
     This can only see services that were named up front: Web Bluetooth
     hides anything not listed in optionalServices, and there is no way
     to ask for "all". So a printer using a profile nobody has published
     is invisible here however it is searched for. */
  const seen = [];
  try {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      seen.push(service.uuid);
      const chars = await service.getCharacteristics();
      for (const ch of chars) {
        if (ch.properties.write || ch.properties.writeWithoutResponse) return ch;
      }
    }
  } catch (err) {
    lastError = err;
  }

  /* Say what was actually there. A shopkeeper cannot debug a profile,
     but they can read a line off the screen and send it on, and that one
     line is all it takes to add their printer. */
  throw new Error(
    tr('Connected to {name}, but it offers nothing to print to.',
       { name: dev.name || tr('the printer') })
    + ' '
    + (seen.length
        ? tr('It offers: {list}. Send that line on and this printer can be added.',
             { list: seen.join(', ') })
        : tr('Its Bluetooth profile is not one this app knows. In desktop Chrome, open chrome://bluetooth-internals, find this printer, and send on the service IDs it lists.'))
  );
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

/* A cable pulled out takes its connection with it. */
if (typeof navigator !== 'undefined' && navigator.usb && navigator.usb.addEventListener) {
  navigator.usb.addEventListener('disconnect', (ev) => {
    for (const [id, link] of usbLinks) if (link.device === ev.device) usbLinks.delete(id);
  });
}

export async function connectUsb(opts = {}) {
  if (!usbSupported()) {
    throw new Error(tr('This browser cannot talk to USB printers. Chrome can; Safari cannot.'));
  }
  /* Class 7 is the printer class, and plenty of thermal printers do not
     use it: the cheap ones present a vendor-specific interface (0xFF)
     instead, so filtering on 7 alone left them out of the chooser
     entirely and they looked unsupported. `showAll` drops the filter for
     anything stranger still. */
  /* WebUSB has no acceptAllDevices; an empty filter list is how it is
     asked to show everything. */
  const request = opts.showAll
    ? { filters: [] }
    : { filters: [{ classCode: 7 }, { classCode: 0xFF }] };
  const dev = await navigator.usb.requestDevice(request)
    .catch((err) => {
      if (err && err.name === 'NotFoundError') {
        throw new Error(opts.showAll
          ? tr('No printer was chosen.')
          : tr('No printer was chosen. If yours was not listed, tap \u201cMy printer is not listed\u201d.'));
      }
      throw err;
    });

  return openUsb(dev);
}

async function openUsb(dev) {
  /* The one failure a shopkeeper will actually hit.
   *
   * On Windows a printer with its driver installed is owned by usbprint.sys,
   * and on Linux by usblp; the browser is then refused the device and says
   * only "Access denied", which explains nothing and offers nothing. The
   * driver is not the problem to solve - it is what makes the printer work
   * everywhere else - so say what is happening and point at the route that
   * uses that very driver. */
  try {
    await dev.open();
  } catch (err) {
    const denied = err && (err.name === 'SecurityError' || /access denied|denied/i.test(err.message || ''));
    if (denied) {
      throw new Error(tr('Windows is already using this printer through its own driver, so the browser is not allowed to open it directly. Choose "Any printer, through this device" as the connection instead - that goes through the same driver and works with every printer this computer has.'));
    }
    throw err;
  }

  if (dev.configuration === null) await dev.selectConfiguration(1);
  /* Find the interface that actually accepts bulk output, because a
     device can expose several and only one prints. The printer class is
     preferred; a vendor-specific interface is taken when there is no
     class 7 at all, which is how the unbranded boards present. */
  let iface = null;
  let endpoint = null;
  for (const wanted of [7, 0xFF, null]) {
    for (const i of dev.configuration.interfaces) {
      for (const alt of i.alternates) {
        if (wanted !== null && alt.interfaceClass !== wanted) continue;
        const out = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
        if (out) { iface = i.interfaceNumber; endpoint = out.endpointNumber; break; }
      }
      if (iface !== null) break;
    }
    if (iface !== null) break;
  }
  if (iface === null) {
    throw new Error(tr('That USB device has nothing to print to. Pick the printer itself, not a hub or an adapter.'));
  }
  await dev.claimInterface(iface);
  return { device: dev, iface, endpoint,
           name: dev.productName || tr('USB printer') };
}

export function rememberUsb(printerId, link) {
  usbLinks.set(printerId, link);
}

/**
 * The open connection to a USB printer, made again if it has to be.
 *
 * Chrome remembers which printers it was allowed, and forgets every open
 * connection when the page is loaded again. This only ever used the open
 * one, so a USB printer worked until the next refresh and then said it was
 * not connected until somebody went back to Settings and chose it again.
 */
async function usbLinkFor(printer) {
  const id = printer && printer.id;
  const held = id && usbLinks.get(id);
  if (held && held.device.opened) return held;
  const known = usbSupported() && navigator.usb.getDevices ? await navigator.usb.getDevices() : [];
  const was = (printer && printer.usb) || null;
  const same = was ? known.filter((d) => d.vendorId === was.vid && d.productId === was.pid) : known;
  const dev = (was && same.find((d) => d.serialNumber === was.serial)) || same[0];
  if (!dev) throw new PrinterError(known.length || was ? 'USB_GONE' : '',
    tr('That printer is not connected. Open Settings \u203A Printers and connect it.'));
  const link = await openUsb(dev);
  if (id) usbLinks.set(id, link);
  return link;
}

/** What to remember a USB printer by, so it can be found again. */
export function usbIdentity(link) {
  return { vid: link.device.vendorId, pid: link.device.productId, serial: link.device.serialNumber || '' };
}

function base64Of(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function mustBeOk(answer) {
  if (!answer.ok) {
    throw new PrinterError(answer.code || codeOf({ message: answer.message }) || 'NOT_REACHED', answer.message);
  }
}

async function writeUsb(bytes, printer) {
  if (usbBridge()) {
    /* The one it was set up with, or the only one there is. */
    const here = pluggedPrinters();
    const key = (printer && printer.usb_key) || '';
    const at = here.find((d) => d.key === key) || (!key || here.length === 1 ? here[0] : null);
    if (!at) throw new PrinterError('USB_GONE');
    mustBeOk(await printUsbCable(at.key, base64Of(bytes)));
    return;
  }
  const parts = chunk(bytes, 4096);
  for (let i = 0; i < parts.length; i++) {
    const link = await usbLinkFor(printer);
    try {
      await link.device.transferOut(link.endpoint, parts[i]);
    } catch (err) {
      if (printer && printer.id) usbLinks.delete(printer.id);
      /* Nothing has been printed yet, so it can be opened afresh and sent
         again. Later than that the start of the slip would come out twice. */
      if (i) throw new PrinterError('STOPPED', err && err.message);
      try { await link.device.close(); } catch (gone) { /* the cable is out */ }
      const again = await usbLinkFor(printer);
      await again.device.transferOut(again.endpoint, parts[i]);
    }
  }
}

/** To a printer on the shop's network: by the app itself, or through RawBT. */
async function writeNetwork(bytes, address) {
  if (!netBridge()) { sendToBuiltIn(bytes, address); return; }
  const at = /^\s*([\d.]+)\s*(?::\s*(\d+))?\s*$/.exec(String(address || ''));
  if (!at) throw new PrinterError('BAD_ADDRESS');
  mustBeOk(await printNetwork(at[1], Number(at[2]) || 9100, base64Of(bytes)));
}

async function writeBytes(bytes, printerId) {
  const ch = await ensureConnected(printerId);

  /* Bluetooth Low Energy carries 20 bytes per packet unless the two ends
     negotiate more, and the browser will not say what was negotiated. A
     180 byte write therefore relied on a larger packet having been agreed
     - on the links where it had not, the tail of every write was dropped,
     and the receipt came off the roll in pieces with gaps through it.
     20 bytes always fits. */
  const MTU_SAFE = 20;

  /* A bill is a bitmap, and at 80 mm that is around 40 kB - two thousand
     packets. Waiting for an acknowledgement on each one costs a radio
     round trip, and at a 7.5 ms connection interval the counter would
     stand there for a quarter of a minute per customer. So the packets
     go out unacknowledged, which is what the radio is good at, and the
     pacing is done by pausing every tenth one instead.
     That pause is the part that was missing. The old code sent as fast
     as the queue would take it and the printer, which feeds paper far
     slower than it receives, simply lost what it could not hold - which
     is what came out as a print full of gaps. */
  const fast = !ch.properties || ch.properties.writeWithoutResponse;
  const write = fast && ch.writeValueWithoutResponse
    ? (b) => ch.writeValueWithoutResponse(b)
    : ch.writeValueWithResponse
      ? (b) => ch.writeValueWithResponse(b)
      : (b) => ch.writeValue(b);

  const parts = chunk(bytes, MTU_SAFE);
  for (let i = 0; i < parts.length; i++) {
    await write(parts[i]);
    /* An acknowledged write already waited for the printer. */
    if (fast && i % 10 === 9) await new Promise((r) => setTimeout(r, 8));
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

/**
 * Send a finished ESC/POS job down whichever wire this printer uses.
 *
 * Split out of printCanvas so a job built as characters can take the
 * same road as one built from a bitmap. Everything after the bytes exist
 * is identical; only the making of them differs.
 */
/* One job at a time, whatever asks.
 *
 * An order for the kitchen, the tandoor and the bar fires three prints
 * in the same breath, and nothing held them apart. Two writes to the
 * same Bluetooth characteristic at once fail outright - the browser
 * answers "GATT operation already in progress" - and two jobs sharing a
 * printer interleave their bytes, so what comes off the roll is two
 * tickets shuffled together. Both read, from the kitchen, as printing
 * being slow and unreliable.
 *
 * Every job now waits for the one before it. A job that fails does not
 * take the queue down with it; the next still runs. */
let printChain = Promise.resolve();

export function queued(job) {
  const run = printChain.then(job, job);
  /* The chain itself must never reject, or every later job inherits it. */
  printChain = run.then(() => undefined, () => undefined);
  return run;
}

/**
 * Hand a job to the Android app's Bluetooth Classic socket.
 *
 * The bytes are the same ESC/POS every other printer gets; only the wire
 * is different. Base64 because a JavaScript bridge carries strings, not
 * byte arrays.
 */
async function writeAndroid(bytes, address) {
  const bridge = androidBridge();
  if (!bridge) {
    throw new Error(tr('This printer needs the TX360 Android app.'));
  }
  if (!address) {
    throw new Error(tr('That printer has no address. Open Settings \u203A Printers and choose it again.'));
  }
  mustBeOk(await printClassic(address, base64Of(bytes)));
}

/** The printers Android has already been paired with. */
export function androidPrinters() {
  const bridge = androidBridge();
  if (!bridge || typeof bridge.devices !== 'function') return [];
  const answer = JSON.parse(bridge.devices() || '{}');
  if (!answer.ok) throw new Error(answer.message || tr('Could not read the paired printers.'));
  return answer.devices || [];
}

export async function printBytes(bytes, { printer = null, auto = false } = {}) {
  const prefs = printer || printerPrefs();
  const route = prefs.route || prefs.mode;
  lastPrint = { bytes: bytes.length, mode: route, paper: prefs.width,
                printer: prefs.name || '', text: true,
                at: new Date().toISOString() };

  if (route === 'btclassic') {
    await tryPrinter(prefs, auto, () => writeAndroid(bytes, prefs.address || ''));
    return 'btclassic';
  }
  if (route === 'bluetooth') {
    await tryPrinter(prefs, auto, () => writeBytes(bytes, prefs.id || null));
    return 'bluetooth';
  }
  if (route === 'usb') {
    await tryPrinter(prefs, auto, () => writeUsb(bytes, prefs));
    return 'usb';
  }
  if (route === 'network') {
    await tryPrinter(prefs, auto, () => writeNetwork(bytes, prefs.address || ''));
    return 'network';
  }
  if (route === 'builtin') { sendToBuiltIn(bytes, ''); return 'builtin'; }
  /* The dialog and the device's own printer take a page, not commands,
     so a text job has nowhere to go on those routes. */
  throw new Error(tr('This connection cannot take printer commands.'));
}

export async function printCanvas(canvas, { drawer = false, cut, onBrowser,
                                            printer = null, auto = false } = {}) {
  /* A named printer wins; otherwise this device's single setup, which is
     what a counter with one printer has. */
  const prefs = printer || printerPrefs();
  const bytes = jobFromCanvas(canvas, {
    cut: cut === undefined ? prefs.cut !== false : cut,
    density: prefs.density,
    feedLines: feedOf(prefs),
    drawer
  });
  lastPrint = { dots: canvas.width, rows: canvas.height,
                mode: prefs.route || prefs.mode, paper: prefs.width,
                printer: prefs.name || '', at: new Date().toISOString() };

  const route = prefs.route || prefs.mode;

  if (route === 'btclassic') {
    await tryPrinter(prefs, auto, () => writeAndroid(bytes, prefs.address || ''));
    return 'btclassic';
  }
  if (route === 'bluetooth') {
    await tryPrinter(prefs, auto, () => writeBytes(bytes, prefs.id || null));
    return 'bluetooth';
  }
  if (route === 'usb') {
    await tryPrinter(prefs, auto, () => writeUsb(bytes, prefs));
    return 'usb';
  }
  if (route === 'network') {
    await tryPrinter(prefs, auto, () => writeNetwork(bytes, prefs.address || ''));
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

  /* A phone cannot be printed from behind its own back.
   *
   * This used to write the receipt into a hidden iframe and call print()
   * on it. On a desktop that opens the dialog; on iOS Safari the call is
   * ignored outright, and on some Android browsers a zero-sized frame is
   * skipped - so on a phone the button did nothing at all, with no error
   * to explain it, and printing from a phone looked impossible.
   *
   * On a touch device the receipt is put on the screen instead, with
   * Print and Share on it. Print runs on the page itself, which every
   * browser honours, and hands the job to Android's print service or to
   * AirPrint - so it reaches any Wi-Fi or Bluetooth printer the phone is
   * already set up for, or saves a PDF. Share hands the slip to the
   * share sheet, for WhatsApp or a printer app. */
  const onTouch = typeof matchMedia === 'function'
    && matchMedia('(pointer: coarse)').matches;
  if (onTouch) return slipOverlay(canvas, widthMm);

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
      /* Fall back to the thing that always works rather than telling the
         shopkeeper to go and find Ctrl+P. */
      frame.remove();
      slipOverlay(canvas, widthMm);
      return;
    }
    setTimeout(() => frame.remove(), 60000);
  };
  const img = doc.images[0];
  if (img && !img.complete) img.onload = () => setTimeout(fire, 60);
  else setTimeout(fire, 120);
}

/**
 * The receipt, on the screen, with the two things a phone can do with it.
 *
 * Printing runs on this page rather than a frame, so the rule below hides
 * everything except the slip for the duration. @page inside @media print
 * is what tells the driver the paper is a roll and not A4.
 */
function slipOverlay(canvas, widthMm) {
  const url = canvas.toDataURL('image/png');

  const style = document.createElement('style');
  style.textContent = `
    @media print {
      body > *:not(.slip) { display: none !important; }
      .slip { position: static !important; background: #fff !important; padding: 0 !important; }
      .slip__bar { display: none !important; }
      .slip__paper { width: ${widthMm}mm !important; margin: 0 !important; box-shadow: none !important; }
      @page { size: ${widthMm}mm auto; margin: 0; }
    }`;

  const img = el('img', { class: 'slip__paper', src: url, alt: tr('Receipt') });

  const printBtn = el('button', { class: 'btn btn--primary', text: tr('Print') });
  printBtn.addEventListener('click', () => {
    if (!printPage(tr('Receipt'))) import('./outputs.js').then((m) => m.updateDialog()).catch(() => {});
  });

  const bar = el('div', { class: 'slip__bar' }, [
    el('button', { class: 'btn', text: tr('Close'),
                   onClick: () => { overlay.remove(); style.remove(); } }),
    printBtn
  ]);

  /* Only offered when the device can actually do it, so there is never a
     button that does nothing. */
  if (navigator.canShare) {
    const shareBtn = el('button', { class: 'btn', text: tr('Share') });
    shareBtn.addEventListener('click', async () => {
      try {
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
        const file = new File([blob], 'receipt.png', { type: 'image/png' });
        if (!navigator.canShare({ files: [file] })) {
          toastErr(tr('This device cannot share the receipt.'));
          return;
        }
        await navigator.share({ files: [file], title: tr('Receipt') });
      } catch (err) {
        if (err && err.name !== 'AbortError') toastErr(err.message);
      }
    });
    bar.insertBefore(shareBtn, printBtn);
  }

  const overlay = el('div', { class: 'slip' }, [bar, img]);
  document.head.appendChild(style);
  document.body.appendChild(overlay);
  return overlay;
}

/**
 * Whole sheets, on the screen and straight to the print dialog.
 *
 * Shown rather than hidden: a phone will not print a page it is not
 * showing, and seeing the sheet is how somebody knows it is the right one.
 */
export function printPages(canvases, title) {
  const wide = canvases[0].width > canvases[0].height;
  const style = document.createElement('style');
  style.textContent = `
    @media print {
      body > *:not(.slip) { display: none !important; }
      html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
      .slip { position: static !important; display: block !important; background: #fff !important;
              padding: 0 !important; overflow: visible !important; }
      .slip__bar { display: none !important; }
      .slip__page { width: 100% !important; margin: 0 !important; box-shadow: none !important;
                    page-break-after: always; break-after: page; }
      .slip__page:last-child { page-break-after: auto; break-after: auto; }
      @page { size: A4 ${wide ? 'landscape' : 'portrait'}; margin: 0; }
    }`;
  const close = () => { overlay.remove(); style.remove(); };
  const go = () => {
    if (!printPage(title)) import('./outputs.js').then((m) => m.updateDialog()).catch(() => {});
  };
  const overlay = el('div', { class: 'slip slip--pages' }, [
    el('div', { class: 'slip__bar' }, [
      el('button', { class: 'btn', text: tr('Close'), onClick: close }),
      el('button', { class: 'btn btn--primary', text: tr('Print'), onClick: go })
    ]),
    ...canvases.map((c) => el('img', { class: 'slip__page', alt: title,
                                       src: c.toDataURL('image/jpeg', 0.9) }))
  ]);
  document.head.appendChild(style);
  document.body.appendChild(overlay);
  const images = [...overlay.querySelectorAll('img')];
  Promise.all(images.map((i) => (i.decode ? i.decode().catch(() => {}) : null)))
    .then(() => setTimeout(go, 80));
  return overlay;
}

/**
 * A strip that proves the paper, the width and the connection all work.
 *
 * It takes the printer, not just a width. Rendering at one printer's
 * paper and then sending through whatever the device default happened to
 * be is how an 80 mm roll ended up with a 58 mm column printed down the
 * middle of it: the two were resolved separately and nothing checked
 * that they agreed. The slip also says which printer it went to and at
 * what width, because that is the one question a narrow printout raises
 * and there was no way to answer it.
 */
export async function testPrint(printerOrWidth) {
  const printer = printerOrWidth && typeof printerOrWidth === 'object'
    ? printerOrWidth
    : null;
  const width = printer ? printer.width
    : (typeof printerOrWidth === 'string' ? printerOrWidth : printerPrefs().width);
  const paper = String(width) === '58mm' ? '58mm' : '80mm';
  const { openPrint } = await import('./print.js');
  return openPrint({
    bill: {
      invoice_no: 'TEST/0001', bill_date: new Date().toISOString().slice(0, 10),
      bill_time: new Date().toTimeString().slice(0, 8),
      gross_amount: 100, taxable_amount: 95.24, cgst_amount: 2.38, sgst_amount: 2.38,
      net_amount: 100, paid_cash: 100, customer_name: tr('Test print')
    },
    items: [
      { name: tr('Paper set to {p}', { p: paper === '58mm' ? '58 mm' : '80 mm' }),
        qty: 1, unit: 'pcs', rate: 100, line_total: 100 },
      { name: (printer && printer.name) || tr('This device'),
        qty: 1, unit: 'pcs', rate: 0, line_total: 0 }
    ],
    /* The test slip used to carry nothing but the paper width, so it
       proved the printer worked and said nothing about whether the
       shop's own settings reach the paper - which is exactly what has
       been going wrong. It now carries them: the UPI QR, the terms and
       the footer line, read from the settings as they stand. No QR on
       this slip means the setting is not saved, and that is worth
       knowing in one tap rather than after a customer is waiting. */
    print: { business: { name: setting('biz.name', '') || tr('Printer test') },
             upi_id: setting('invoice.upi_id', ''),
             show_upi_qr: settingBool('invoice.show_upi_qr', false),
             terms: setting('invoice.terms', ''),
             footer_note: setting('invoice.footer_note', ''),
             amount_in_words: tr('If this line reaches the edge of the paper, the width is right.') }
  }, { printer, size: paper, drawer: false });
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
