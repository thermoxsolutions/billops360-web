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
 *                a web page at all. It goes through RawBT, an Android app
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
import { t as tr } from './i18n.js';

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

export function routeLabel(route) {
  const map = {
    bluetooth: tr('Bluetooth'),
    usb: tr('USB'),
    network: tr('Network printer, through RawBT'),
    builtin: tr('The printer in this device'),
    browser: tr('Any printer, through this device')
  };
  return map[route] || route;
}

/**
 * Every printer this device knows about.
 *
 * Each one is { id, name, route, width, cut, text_scale, address }.
 * `address` is only used by the network route - RawBT needs the printer's
 * IP and port, because it is the one actually opening the socket.
 */
export function listPrinters() {
  const saved = ls.get(KEY, null);
  if (saved && Array.isArray(saved.printers)) return saved.printers;
  return [];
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
