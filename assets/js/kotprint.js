/*************************************************************************
 * TX360 - kotprint.js
 * -----------------------------------------------------------------------
 * Getting the kitchen its paper.
 *
 * A kitchen screen is one way to run a kitchen and a printed ticket is the
 * other, and a shop with no screen has only the second. There are two
 * places the ticket can come out:
 *
 *   on the phone that takes the order   - one phone, one printer in reach
 *   on one device, for every order      - waiters with phones on the floor,
 *                                         and a printer in the kitchen that
 *                                         only the counter machine reaches
 *
 * The shop picks which in Settings. Whichever it is, the ticket goes to
 * the printer this device calls its kitchen printer, which is a different
 * one from the printer its bills come out of.
 *************************************************************************/

import { ls, el, clear, toastErr, toastWarn } from './core.js';
import { t as tr } from './i18n.js';
import { api, onApi } from './api.js';
import { can, hasModule, isLoggedIn, settingBool, setting } from './store.js';
import { hasPrinters } from './printers.js';
import { printerSetupDone } from './printer.js';
import { printKot } from './print.js';

const STATION_KEY = 'tx360.kot_station';
const EVERY_MS = 8000;

export function kotOnPaper() {
  return settingBool('dining.auto_print_kot', true);
}

function oneDevicePrintsAll() {
  return String(setting('dining.kot_print_from', 'SENDER')) === 'STATION';
}

/** Whether this device has been told it is the one that prints them all. */
export function isStation() {
  return !!(ls.get(STATION_KEY, null) || {}).on;
}

export function setStation(on) {
  if (on) ls.set(STATION_KEY, { on: true, since: new Date().toISOString() });
  else ls.del(STATION_KEY);
  start();
}

/* A phone that has never been given a printer opens Android's print
   screen instead, in the middle of taking an order, every time. */
function canPrintHere() {
  return hasPrinters() || printerSetupDone();
}

/* Said once on each device, not every time the app opens: a shop that
   works from the kitchen screen has no printer to add. */
const TOLD_KEY = 'tx360.kot_no_printer_told';

/** The order just went from this device. Print it here, if here is where. */
export async function afterSend(kots) {
  if (!kotOnPaper() || oneDevicePrintsAll()) return;
  if (!canPrintHere()) {
    if (!ls.get(TOLD_KEY, false)) {
      ls.set(TOLD_KEY, true);
      toastWarn(tr('The KOT was sent but not printed: no printer is set up on this device. Add one in Settings, Printers.'));
    }
    return;
  }
  for (const kot of kots) await printKot(kot, { auto: true });
}

/** A ticket was cancelled here. A kitchen with no screen has to be told. */
export async function afterCancel(kot) {
  if (!kot || !kotOnPaper() || oneDevicePrintsAll() || !canPrintHere()) return;
  await printKot(kot, { cancelled: true, auto: true });
}

/* ---- the one device that prints for all of them ---- */

let timer = null;
let busy = false;
let told = false;

/* Tickets this device has taken and the printer has not printed yet.
 *
 * Taking one marks it printed on the server, so that two counters never
 * print it twice. If the printer was off at that moment the ticket was
 * then on nobody's list at all, and the kitchen never heard about the
 * food. They wait here instead, through a reload, until paper comes out. */
const WAITING_KEY = 'tx360.kot_waiting';
const waiting = () => ls.get(WAITING_KEY, null) || [];

function showWaiting(list) {
  let bar = document.getElementById('kot-waiting');
  if (!list.length) { if (bar) bar.remove(); return; }
  const main = document.querySelector('.main');
  if (!main) return;
  if (!bar) {
    bar = el('div', { id: 'kot-waiting', class: 'banner banner--err kotwait' });
    main.prepend(bar);
  }
  clear(bar).append(
    el('span', { class: 'banner__text', text: list.length === 1
      ? tr('{no} has not printed: the kitchen printer is not connected.', { no: list[0].kot.kot_no })
      : tr('{n} KOTs have not printed: the kitchen printer is not connected.', { n: list.length }) }),
    el('button', { class: 'btn btn--sm', type: 'button', text: tr('Print again'),
                   onClick: () => printWaiting(false) })
  );
}

let printing = false;
async function printWaiting(auto) {
  if (printing) return;
  printing = true;
  try {
    let list = waiting();
    while (list.length) {
      const how = await printKot(list[0].kot, { cancelled: !!list[0].cancelled, auto });
      if (how === 'failed') break;
      list = waiting().slice(1);
      ls.set(WAITING_KEY, list);
    }
    showWaiting(waiting());
  } finally { printing = false; }
}

async function round() {
  if (busy) return;
  busy = true;
  try {
    const saved = ls.get(STATION_KEY, null) || {};
    const got = await api.request('kot_print_take', { since: saved.since || '' },
                                  { allowQueue: false, retries: 0, quiet: true });
    const fresh = (got.kots || []).map((kot) => ({ kot }))
      .concat((got.cancelled || []).map((kot) => ({ kot, cancelled: true })));
    if (fresh.length) ls.set(WAITING_KEY, waiting().concat(fresh).slice(-60));
  } catch (err) {
    /* No signal: the tickets wait on the server and come out on the next
       round. Anything else is said once; a message a round would be noise. */
    if (err && err.code === 'FORBIDDEN' && !told) {
      told = true;
      toastErr(tr('This person cannot print kitchen tickets, so this device is not printing them.'));
    }
  } finally {
    busy = false;
  }
  if (waiting().length) await printWaiting(true);
}

export function start() {
  stop();
  if (!isStation() || !isLoggedIn() || !hasModule('dining') || !can('kot_print_take')) return;
  round();
  timer = setInterval(round, EVERY_MS);
}

export function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  showWaiting([]);
}

/* An order taken on this very device need not wait for the next round. */
onApi('wrote', (ev) => {
  if (timer && ev && (ev.action === 'kot_create' || ev.action === 'kot_cancel')) round();
});

export default { kotOnPaper, isStation, setStation, afterSend, afterCancel, start, stop };
