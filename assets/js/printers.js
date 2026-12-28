/******************************************************************************
 * printers.js - more than one printer, and which job goes to which.
 * ---------------------------------------------------------------------------
 * A restaurant of any size has at least two: the bill printer at the
 * counter and the ticket printer in the kitchen. A busy one has a third at
 * the tandoor and a fourth behind the bar, and the whole point is that a
 * kitchen ticket comes out in the kitchen without anyone carrying it.
 *
 * What a browser can actually reach, honestly:
 *
 *   Bluetooth  - directly, over Web Bluetooth. Chrome on Android and on
 *                desktop. Each printer is paired once and remembered.
 *   USB        - directly, over WebUSB, same story.
 *   Network    - not directly. JavaScript cannot open a TCP socket, so a
 *                printer on the shop's wifi or LAN cannot be reached from
 *                a web page at all. The TX360 app opens it itself from
 *                version 1.3; in a browser it goes through RawBT, an Android app
 *                that does have the socket and takes jobs by intent. That
 *                is a real route, not a workaround, and it is the one most
 *                Indian POS setups already use.
 *   Dialog     - the browser's own print dialog, which always works and
 *                always looks worse, because the page is scaled to paper.
 *
 * Printers live on the device, not on the account: the counter machine and
 * the waiter's phone are in different rooms and plug into different things.
 *****************************************************************************/

import { ls } from './core.js';
import { FEED } from './escpos.js';
import { t as tr } from './i18n.js';
import { usbBridge, netBridge, pluggedPrinters } from './native.js';

const KEY = 'bo360.printers';

/* What a job is for. A shop maps each of these to one of its printers. */
export const JOB_KINDS = ['BILL', 'KITCHEN', 'TANDOOR', 'BAR', 'COUNTER', 'OTHER'];

export function jobKindLabel(kind) {
  const map = {
    BILL: tr('Bills and receipts'),
    KITCHEN: tr('Kitchen tickets'),
    TANDOOR: tr('Tandoor tickets'),
    BAR: tr('Bar tickets'),
    COUNTER: tr('Counter tickets'),
    OTHER: tr('Anything else')
  };
  return map[kind] || kind;
}

/**
 * What this particular device can actually reach a printer with.
 *
 * The answer differs more than anything else here. Chrome on Android
 * drives a thermal printer over Bluetooth or USB; Safari has never
 * shipped either, and WebKit lists Web Bluetooth as not under
 * consideration, so an iPhone cannot reach a thermal printer from a
 * browser at all. Offering a route that cannot work is worse than not
 * offering it: the shopkeeper picks it, nothing happens, and they
 * conclude the phone cannot print - when it can, through the route every
 * device has.
 */
export function deviceCan() {
  const nav = typeof navigator === 'undefined' ? {} : navigator;
  const ua = String(nav.userAgent || '');
  const apple = /iPhone|iPad|iPod/.test(ua)
    || (/Macintosh/.test(ua) && Number(nav.maxTouchPoints) > 1);
  return {
    bluetooth: !!nav.bluetooth,
    /* Only inside the Android app, where a native socket can be opened. */
    btclassic: !!androidBridge(),
    /* Chrome opens a cable itself; inside the app the app does. */
    usb: !!nav.usb || !!usbBridge(),
    /* A printer on the shop's Wi-Fi, opened directly. Only the app can. */
    network: !!netBridge(),
    /* RawBT is an Android app; there is no equivalent elsewhere. */
    rawbt: /Android/.test(ua),
    apple,
    /* The operating system's own printing. Always there, which is why
       every device can print at all. */
    browser: true
  };
}

/**
 * The route to offer first on this device.
 *
 * Straight to the printer where the browser allows it, because that is
 * instant and needs nothing installed; otherwise the operating system's
 * own printing, which is AirPrint on an iPhone and the built-in print
 * service on Android, and which reaches every printer the device is
 * already set up for.
 */
export function bestRoute() {
  const can = deviceCan();
  /* Inside the app this reaches every printer a phone is paired with,
     Classic and Low Energy alike, so it comes first. */
  if (usbBridge() && pluggedPrinters().some((d) => d.printer)) return 'usb';
  if (can.btclassic) return 'btclassic';
  if (can.bluetooth) return 'bluetooth';
  if (can.usb) return 'usb';
  return 'browser';
}

export function routeLabel(route) {
  const map = {
    bluetooth: tr('Bluetooth'),
    btclassic: tr('Bluetooth (paired in Android)'),
    usb: tr('USB cable'),
    network: netBridge() ? tr('Wi-Fi or LAN') : tr('Network printer, through RawBT'),
    builtin: tr('The printer in this device'),
    browser: tr('Any printer, through this device')
  };
  return map[route] || route;
}

/**
 * Whether this is the Android app rather than a browser.
 *
 * The app is the same shop, loaded from the same place and signed into
 * the same account. The one thing it adds is a way to reach a Bluetooth
 * Classic printer, which no browser can: Web Bluetooth speaks Low Energy
 * alone, and a great many thermal printers - the Woosim WSP-R241 among
 * them - speak only Classic. That bridge is what this looks for.
 */
export function androidBridge() {
  const bridge = typeof window === 'undefined' ? null : window.BillOpsBT;
  if (!bridge || typeof bridge.print !== 'function') return null;
  return bridge;
}

/**
 * Every printer this device knows about.
 *
 * Each one is { id, name, route, width, cut, text_scale, density, address }.
 * `address` is only used by the network route - RawBT needs the printer's
 * IP and port, because it is the one actually opening the socket.
 */
export function listPrinters() {
  const saved = ls.get(KEY, null);
  if (saved && Array.isArray(saved.printers)) return saved.printers;
  return [];
}

/** How much blank paper a printer leaves under a slip, in lines. */
export function feedOf(printer) {
  const n = printer && printer.feed;
  return n === undefined || n === null || n === '' || !(Number(n) >= 0) ? FEED : Math.min(10, Number(n));
}

/** Which printer each kind of job goes to: { BILL: 'p1', KITCHEN: 'p2' }. */
export function routing() {
  const saved = ls.get(KEY, null);
  return (saved && saved.routing) || {};
}

function save(printers, route) {
  ls.set(KEY, { printers: printers, routing: route });
}

export function addPrinter(printer) {
  const printers = listPrinters();
  const id = printer.id || ('P' + Date.now().toString(36)
                            + Math.floor(Math.random() * 1e4).toString(36));
  const next = Object.assign({
    id,
    name: tr('Printer'),
    route: 'browser',
    width: '80mm',
    cut: true,
    text_scale: 1,
    density: 'normal',
    address: ''
  }, printer, { id });
  printers.push(next);

  /* The first printer a shop adds becomes the one everything goes to, so
     adding one printer and walking away produces a working till rather
     than a till that prints nowhere. */
  const route = routing();
  if (printers.length === 1) {
    for (const kind of JOB_KINDS) route[kind] = id;
  }
  save(printers, route);
  return next;
}

export function updatePrinter(id, patch) {
  const printers = listPrinters().map(
    (p) => (p.id === id ? Object.assign({}, p, patch, { id }) : p));
  save(printers, routing());
  return printers.find((p) => p.id === id) || null;
}

export function removePrinter(id) {
  const printers = listPrinters().filter((p) => p.id !== id);
  const route = routing();
  /* A job pointed at a printer that is gone has to go somewhere, or it
     silently stops printing. Fall back to whatever is left. */
  const fallback = printers.length ? printers[0].id : '';
  for (const kind of Object.keys(route)) {
    if (route[kind] === id) {
      if (fallback) route[kind] = fallback;
      else delete route[kind];
    }
  }
  save(printers, route);
}

export function setRoute(kind, printerId) {
  const route = routing();
  route[kind] = printerId;
  save(listPrinters(), route);
}

/**
 * The printer a job should go to.
 *
 * Falls back rather than failing: a station nobody has set up prints on
 * whatever the kitchen prints on, and if there are no printers at all the
 * caller gets null and uses the browser dialog. A shop that has not
 * finished setting up should still be able to take money.
 */
export function printerFor(kind) {
  const printers = listPrinters();
  if (!printers.length) return null;
  const route = routing();
  const byId = (id) => printers.find((p) => p.id === id) || null;
  return byId(route[kind])
      || byId(route[kind === 'BILL' ? 'COUNTER' : 'KITCHEN'])
      || byId(route.BILL)
      || printers[0];
}

/** Which job kind a KOT station maps to. */
export function kindForStation(station) {
  const s = String(station || '').toUpperCase();
  if (JOB_KINDS.indexOf(s) > -1 && s !== 'BILL') return s;
  return 'KITCHEN';
}

export function hasPrinters() {
  return listPrinters().length > 0;
}

export default {
  listPrinters, addPrinter, updatePrinter, removePrinter,
  routing, setRoute, printerFor, kindForStation, hasPrinters,
  JOB_KINDS, jobKindLabel, routeLabel
};
