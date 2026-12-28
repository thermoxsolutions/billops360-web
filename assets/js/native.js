/*************************************************************************
 * TX360 - native.js
 * -----------------------------------------------------------------------
 * What the Android app can do that a page inside it cannot.
 *
 * In an app, window.print() does nothing, a downloaded file goes nowhere
 * and there is no share sheet - and none of them says so. Everything that
 * prints a page, saves a file or sends one asks here first.
 *************************************************************************/

import { ls } from './core.js';

const parse = (text) => { try { return JSON.parse(text || '{}'); } catch (err) { return {}; } };

function printerBridge() {
  const bridge = typeof window === 'undefined' ? null : window.BillOpsBT;
  return bridge && typeof bridge.print === 'function' ? bridge : null;
}

/** The app's own hands, or null in a browser and in an app before 1.1. */
export function appBridge() {
  const app = typeof window === 'undefined' ? null : window.TX360App;
  return app && typeof app.shareFile === 'function' ? app : null;
}

export function insideApp() { return !!(printerBridge() || appBridge()); }

/** An app from before it could print without freezing, save or share. */
export function appIsOld() { return !!printerBridge() && !appBridge(); }

/** The app can follow TX360 to its own address from 1.2 on. Before that it
    hands any other address to the phone's browser. */
export function appCanMove() {
  const app = appBridge();
  return !!app && typeof app.version === 'function' && Number(parse(app.version()).app) >= 2;
}

export const APP_LINK = 'https://github.com/thermoxsolutions/billops360-web/releases/latest/download/TX360.apk';

async function base64Of(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** The page as it stands, to a printer. False when nothing here can. */
export function printPage(title) {
  const app = appBridge();
  if (app) { app.printPage(String(title || 'TX360')); return true; }
  if (insideApp()) return false;
  window.print();
  return true;
}

/** Which WhatsApp is on the phone, where that can be known. */
export function whatsappsHere() {
  const app = appBridge();
  if (!app) return null;
  const got = parse(app.whatsapps());
  return { whatsapp: !!got.whatsapp, business: !!got.business };
}

/**
 * Save a file on this device. Resolves to where it went:
 * 'downloads', 'browser' (the browser's own download), or '' if it could not.
 */
export async function saveFile(name, blob) {
  const app = appBridge();
  if (app) {
    const got = parse(app.saveFile(name, blob.type || 'application/octet-stream', await base64Of(blob)));
    if (!got.ok) throw new Error(got.message || '');
    return got.where || 'shared';
  }
  if (insideApp()) return '';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'browser';
}

/**
 * Send a file to somebody on WhatsApp.
 *
 * In the app it opens their chat with the file already in it. A browser
 * may only offer its share sheet, and may not put an Excel file on it at
 * all; then the file is saved and the chat opened beside it.
 *
 * @returns 'chat' | 'sheet' | 'saved' | 'cancelled'
 */
export async function sendFile(name, blob, { text = '', phone = '', via = '' } = {}) {
  const digits = String(phone || '').replace(/\D/g, '');
  const app = appBridge();
  if (app) {
    const got = parse(app.shareFile(name, blob.type, await base64Of(blob), text, via, digits));
    if (!got.ok) throw new Error(got.message || '');
    return via ? 'chat' : 'sheet';
  }
  const file = typeof File === 'function' ? new File([blob], name, { type: blob.type }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text, title: name });
      return 'sheet';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
    }
  }
  await saveFile(name, blob);
  if (via) openWhatsApp(digits, text);
  return 'saved';
}

export function openWhatsApp(digits, text) {
  const to = String(digits || '').replace(/\D/g, '');
  window.open(`https://wa.me/${to}?text=${encodeURIComponent(text || '')}`, '_blank', 'noopener');
}

/* ---- printing over Bluetooth Classic ---- */

const jobs = new Map();
let nextJob = 1;
if (typeof window !== 'undefined') {
  window.__txPrinted = (id, answer) => {
    const done = jobs.get(String(id));
    jobs.delete(String(id));
    if (done) done(answer || {});
  };
}

/** Bytes to a paired printer. Resolves to { ok, code, message }. */
export function printClassic(address, base64) {
  const bridge = printerBridge();
  if (typeof bridge.printAsync === 'function') {
    return new Promise((resolve) => {
      const id = String(nextJob++);
      const limit = setTimeout(() => {
        jobs.delete(id);
        resolve({ ok: false, code: 'NOT_REACHED', message: 'timeout' });
      }, 30000);
      jobs.set(id, (answer) => { clearTimeout(limit); resolve(answer); });
      bridge.printAsync(address, base64, id);
    });
  }
  /* The old app holds the page still until it is done. Let the screen
     finish what it was showing first, so it is at least not half drawn. */
  return new Promise((resolve) => {
    const go = () => resolve(parse(bridge.print(address, base64)));
    requestAnimationFrame(() => setTimeout(go, 60));
  });
}

/**
 * Something handed to the app that answers later, through __txPrinted.
 * The wait is long enough for a person to read Android's own question.
 */
function later(start, wait) {
  return new Promise((resolve) => {
    const id = String(nextJob++);
    const limit = setTimeout(() => {
      jobs.delete(id);
      resolve({ ok: false, code: 'NOT_REACHED', message: 'timeout' });
    }, wait);
    jobs.set(id, (answer) => { clearTimeout(limit); resolve(answer); });
    const said = parse(start(id));
    if (said.ok === false) { clearTimeout(limit); jobs.delete(id); resolve(said); }
  });
}

/* ---- printers on a cable and on the shop's network, from app 1.3 ---- */

export function usbBridge() {
  const b = typeof window === 'undefined' ? null : window.TX360Usb;
  return b && typeof b.printAsync === 'function' ? b : null;
}

export function netBridge() {
  const b = typeof window === 'undefined' ? null : window.TX360Net;
  return b && typeof b.printAsync === 'function' ? b : null;
}

/** What is plugged into this phone that could print: [{ key, name, printer, allowed }]. */
export function pluggedPrinters() {
  const b = usbBridge();
  const got = b ? parse(b.devices()) : {};
  /* A real printer before a board that only might be one. */
  return (got.devices || []).slice().sort((x, y) => Number(!!y.printer) - Number(!!x.printer));
}

export function allowUsb(key) { return later((id) => usbBridge().allow(key, id), 75000); }

export function printUsbCable(key, base64) {
  return later((id) => usbBridge().printAsync(key, base64, id), 90000);
}

export function printNetwork(host, port, base64) {
  return later((id) => netBridge().printAsync(host, port, base64, id), 40000);
}

/** Printers answering on this Wi-Fi: { ok, printers: ['192.168.1.50:9100'] }. */
export function findNetworkPrinters() { return later((id) => netBridge().find(id), 30000); }

/** Told 'in' or 'out' when something is plugged in or pulled out. */
const cableHeard = new Set();
if (typeof window !== 'undefined') {
  window.__txUsb = (what) => { for (const fn of [...cableHeard]) fn(what); };
}
export function onCable(fn) { cableHeard.add(fn); return () => cableHeard.delete(fn); }

/** An app that is here but has never heard of USB and Wi-Fi printers. */
export function appLacksCables() { return insideApp() && !usbBridge(); }

/** Said once a week, not every time: the app wants updating. */
export function shouldAskToUpdate(behind = false) {
  if (!appIsOld() && !behind) return false;
  const last = Number(ls.get('tx360.asked_update', 0)) || 0;
  if (Date.now() - last < 7 * 864e5) return false;
  ls.set('tx360.asked_update', Date.now());
  return true;
}

export default { appBridge, insideApp, appIsOld, printPage, saveFile, sendFile, printClassic };
