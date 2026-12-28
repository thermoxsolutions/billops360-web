/*************************************************************************
 * TX360 - moving.js
 * -----------------------------------------------------------------------
 * From the old address to TX360's own.
 *
 * A browser keeps what a shop has saved - who is signed in, which phones
 * are on the account, which printer is whose - under the address it was
 * saved at. Sending people to a new address and nothing more would sign
 * every counter out and lose every printer, and a bill taken with no
 * signal would be left behind where nobody opens again.
 *
 * So nobody leaves while a bill is still waiting to be sent, and what the
 * device holds goes along. It is locked here with a key made for the
 * purpose; the server keeps the locked box for two minutes and gives it
 * out once; the key travels in the part of the address no server is sent.
 *************************************************************************/

import { CONFIG } from './config.js';
import { queueSize, flushQueue } from './api.js';
import { insideApp, appCanMove } from './native.js';

const OLD_HOST = 'thermoxsolutions.github.io';
const NEW_HOME = 'https://tx360.thermoxsolutions.in/';
const NEW_HOST = 'tx360.thermoxsolutions.in';
const OURS = /^(bo360|tx360)\./;
const STAYS = new Set(['tx360.asked_update']);

const at = () => (typeof location === 'undefined' ? '' : location.hostname);
const demo = () => typeof window !== 'undefined' && !!window.TX360Demo;

export const onOldAddress = () => at() === OLD_HOST && !demo();
const handedOver = () => at() === NEW_HOST && !demo()
  && /^#move=([\w-]{20,64})\.([\w-]{20,64})$/.exec(location.hash);

/** Whether this load has anything to do with the move at all. */
export const concerned = () => onOldAddress() || !!handedOver();

/* ---- small things ---- */

const b64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (text) => Uint8Array.from(
  atob(String(text).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function ask(url, options, ms = 6000) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try {
    const res = await fetch(url, Object.assign({ signal: stop.signal, cache: 'no-store' }, options));
    return res.ok ? await res.json() : null;
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
const post = (path, body) => ask(CONFIG.API_BASE_URL + path, { method: 'POST', body: JSON.stringify(body) });

/** The new address says for itself whether it is open. */
export async function newAddressOpen() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const said = await ask(NEW_HOME + 'moved.json', {}, 4000);
  return !!(said && said.open === true);
}

/** Where an app from before the move is fetched from. */
export const NEW_APP_PAGE = NEW_HOME + 'app.html';

/* ---- leaving ---- */

async function leave() {
  if (insideApp() && !appCanMove()) return false;
  if (!(await newAddressOpen())) return false;

  if (await queueSize()) {
    const left = await flushQueue({ quiet: true });
    if (left.pending) return false;
  }

  const held = {};
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (OURS.test(key) && !STAYS.has(key)) held[key] = localStorage.getItem(key);
    }
  } catch (err) { /* nothing saved, nothing to carry */ }

  if (!Object.keys(held).length || !(crypto && crypto.subtle)) {
    location.replace(NEW_HOME);
    return true;
  }

  const raw = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const shut = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(held))));
  const kept = await post('__move/put', { box: b64(iv) + '.' + b64(shut) });
  if (!kept || !kept.ok || !kept.id) return false;

  location.replace(NEW_HOME + '#move=' + kept.id + '.' + b64(raw));
  return true;
}

/* ---- arriving ---- */

async function arrive(found) {
  /* Out of the address bar and the history first, whatever happens next. */
  window.history.replaceState(null, '', location.pathname);

  /* Only from the old address, and only onto a device where nobody is
     signed in: a link made by somebody else must not be able to put this
     counter into their shop. */
  let from = '';
  try { from = new URL(document.referrer).hostname; } catch (err) { from = ''; }
  if (from !== OLD_HOST) return false;
  if (localStorage.getItem(CONFIG.SESSION_KEY)) return false;

  const got = await post('__move/take', { id: found[1] });
  if (!got || !got.ok || !got.box) return false;
  let held;
  try {
    const [iv, shut] = String(got.box).split('.').map(unb64);
    const key = await crypto.subtle.importKey('raw', unb64(found[2]), 'AES-GCM', false, ['decrypt']);
    held = JSON.parse(new TextDecoder().decode(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, shut)));
  } catch (err) {
    return false;
  }
  for (const name of Object.keys(held)) {
    if (!OURS.test(name) || STAYS.has(name)) continue;
    if (localStorage.getItem(name) === null) localStorage.setItem(name, String(held[name]));
  }
  /* Half the app read these when it loaded, a moment too early. */
  location.reload();
  return true;
}

/** True when this page is on its way somewhere and must not start. */
export async function moveAlong() {
  try {
    const found = handedOver();
    if (found) return await arrive(found);
    if (onOldAddress()) return await leave();
  } catch (err) { /* staying put is always safe */ }
  return false;
}
