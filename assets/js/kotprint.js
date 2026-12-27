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

import { ls, toastErr, toastWarn } from './core.js';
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
  for (const kot of kots) await printKot(kot);
}

/** A ticket was cancelled here. A kitchen with no screen has to be told. */
export async function afterCancel(kot) {
  if (!kot || !kotOnPaper() || oneDevicePrintsAll() || !canPrintHere()) return;
  await printKot(kot, { cancelled: true });
}

/* ---- the one device that prints for all of them ---- */

let timer = null;
let busy = false;

async function round() {
  if (busy) return;
  busy = true;
  try {
    const saved = ls.get(STATION_KEY, null) || {};
    const got = await api.request('kot_print_take', { since: saved.since || '' },
                                  { allowQueue: false, retries: 0, quiet: true });
    for (const kot of got.kots || []) await printKot(kot);
    for (const kot of got.cancelled || []) await printKot(kot, { cancelled: true });
  } catch (err) {
    /* No signal: the tickets wait on the server and come out on the next
       round. Anything else is said once a round would be noise. */
    if (err && err.code === 'FORBIDDEN' && !toldOnce) {
      toldOnce = true;
      toastErr(tr('This person cannot print kitchen tickets, so this device is not printing them.'));
    }
  } finally {
    busy = false;
  }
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
}

/* An order taken on this very device need not wait for the next round. */
onApi('wrote', (ev) => {
  if (timer && ev && (ev.action === 'kot_create' || ev.action === 'kot_cancel')) round();
});

export default { kotOnPaper, isStation, setStation, afterSend, afterCancel, start, stop };
