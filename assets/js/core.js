/*************************************************************************
 * TX360 - core.js
 * -----------------------------------------------------------------------
 * DOM helpers, Indian formatting, toast/modal, IndexedDB wrapper.
 * Isme koi API call nahi hoti - ye poore app ka neev hai.
 *************************************************************************/

import { CONFIG } from './config.js';
import { t as tr } from './i18n.js';

/* ======================================================================
 * 1. DOM helpers
 * ==================================================================== */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Whether this is worked with a finger rather than a mouse. */
export function isTouch() {
  return typeof window !== 'undefined' && !!window.matchMedia
    && window.matchMedia('(pointer: coarse)').matches;
}

/**
 * Put the caret somewhere to save a click - where that is what it does.
 *
 * On a computer a ready caret costs nothing. On a phone it opens the
 * keyboard, and the keyboard is half the screen: the billing screen came
 * up with its items crushed into what was left, and every dialog with
 * its own buttons on top of its own fields, before anybody had asked to
 * type anything. A phone waits to be tapped.
 */
export function takeFocus(node) {
  if (node && !isTouch()) node.focus();
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const key of Object.keys(attrs)) {
    const val = attrs[key];
    if (val === null || val === undefined || val === false) continue;
    if (key === 'class') node.className = val;
    else if (key === 'text') node.textContent = val;
    else if (key === 'html') node.innerHTML = val;
    else if (key === 'dataset') Object.assign(node.dataset, val);
    else if (key.startsWith('on') && typeof val === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (val === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(val));
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(typeof child === 'string' || typeof child === 'number'
      ? document.createTextNode(String(child))
      : child);
  }
  return node;
}

/**
 * Element.append() null ko "null" string bana kar page par chhaap deta hai.
 * Ye wrapper falsy children chup-chaap chhod deta hai, bilkul el() ki tarah,
 * taaki conditional UI likhna safe rahe.
 */
export function appendAll(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(typeof child === 'string' || typeof child === 'number'
      ? document.createTextNode(String(child))
      : child);
  }
  return parent;
}

export function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function on(node, event, selector, handler) {
  node.addEventListener(event, (ev) => {
    const target = ev.target.closest(selector);
    if (target && node.contains(target)) handler(ev, target);
  });
}

/* ======================================================================
 * 2. Indian formatting
 * ==================================================================== */

const inrFormatter = new Intl.NumberFormat(CONFIG.LOCALE, {
  style: 'currency', currency: CONFIG.CURRENCY,
  minimumFractionDigits: 2, maximumFractionDigits: 2
});

const numFormatter = new Intl.NumberFormat(CONFIG.LOCALE, {
  minimumFractionDigits: 0, maximumFractionDigits: 3
});

export function money(value) {
  const n = Number(value);
  return inrFormatter.format(Number.isFinite(n) ? n : 0);
}

export function qty(value) {
  const n = Number(value);
  return numFormatter.format(Number.isFinite(n) ? n : 0);
}

export function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function pct(value, total) {
  const t = Number(total);
  if (!t) return '0%';
  return Math.round((Number(value) / t) * 100) + '%';
}

/* Mobile ko +91XXXXXXXXXX banata hai; galat ho to khali string */
export function normalizeMobile(input) {
  let s = String(input || '').replace(/[^\d+]/g, '');
  if (s.startsWith('+91')) s = s.slice(3);
  else if (s.startsWith('91') && s.length === 12) s = s.slice(2);
  else if (s.startsWith('0') && s.length === 11) s = s.slice(1);
  s = s.replace(/\D/g, '');
  if (!/^[6-9]\d{9}$/.test(s)) return '';
  return CONFIG.COUNTRY_CODE + s;
}

export function prettyMobile(value) {
  const s = String(value || '');
  const m = s.match(/^\+91(\d{5})(\d{5})$/);
  return m ? `+91 ${m[1]} ${m[2]}` : s;
}

export function prettyVehicle(value) {
  const s = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = s.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/);
  return m ? `${m[1]} ${m[2]} ${m[3]} ${m[4]}`.replace(/\s+/g, ' ').trim() : s;
}

export function isVehicleNo(value) {
  const s = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.length < 5 || s.length > 11) return false;
  return /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(s)
      || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(s);
}

export function todayStr(date = new Date()) {
  const d = new Date(date);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CONFIG.TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00+05:30`);
  d.setDate(d.getDate() + days);
  return todayStr(d);
}

/**
 * Dates and times follow the chosen language, so a Hindi screen does not
 * suddenly read "22 Dec". Money stays in the Indian format either way,
 * because that is how an Indian invoice is read in any language.
 */
function dateLocale() {
  try {
    return document.documentElement.lang === 'hi' ? 'hi-IN' : CONFIG.LOCALE;
  } catch (err) {
    return CONFIG.LOCALE;
  }
}

/** A time from the server. It writes India's clock with no zone on it, and a
    phone set to another zone read that as its own: five and a half hours
    out on every bill, and a table that had just sat down shown for hours. */
export function asDate(value) {
  return new Date(typeof value === 'string' && /^\d{4}-\d\d-\d\d[T ][\d:.]+$/.test(value)
    ? `${value.replace(' ', 'T')}+05:30` : value);
}

/**
 * The rows of the HSN table a bill should carry.
 *
 * A shop with no GSTIN charges no tax, but its items still have a rate on
 * them, and the bill printed that rate and an amount of tax nobody had been
 * charged. Where no tax was taken, only a coded, zero rated item is left
 * with anything to say.
 */
export function hsnRows(bill, rows) {
  const list = Array.isArray(rows) ? rows : [];
  const tax = (o) => ['cgst', 'sgst', 'igst', 'cess']
    .reduce((sum, k) => sum + (Number(o[k + '_amount'] !== undefined ? o[k + '_amount'] : o[k]) || 0), 0);
  const taken = tax(bill || {}) + list.reduce((sum, h) => sum + (Number(h.tax) || tax(h)), 0);
  return list.filter((h) => taken > 0
    || (h.hsn_code && h.hsn_code !== 'NA' && !Number(h.gst_rate !== undefined ? h.gst_rate : h.rate)));
}

export function fmtDate(value) {
  if (!value) return '';
  const d = asDate(value);
  if (isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat(dateLocale(), {
    timeZone: CONFIG.TIMEZONE, day: '2-digit', month: 'short', year: 'numeric'
  }).format(d);
}

export function fmtTime(value) {
  if (!value) return '';
  const d = asDate(value);
  if (isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat(dateLocale(), {
    timeZone: CONFIG.TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: true
  }).format(d);
}

export function fmtDateTime(value) {
  if (!value) return '';
  const d = asDate(value);
  if (isNaN(d.getTime())) return String(value);
  return `${fmtDate(d)}, ${fmtTime(d)}`;
}

/* A short duration, such as "2 h 15 m" */
export function humanDuration(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  const mins = m % 60;
  const out = [];
  if (days) out.push(`${days}d`);
  if (hours) out.push(`${hours}h`);
  if (mins || !out.length) out.push(`${mins}m`);
  return out.join(' ');
}

/* ======================================================================
 * 3. Misc helpers
 * ==================================================================== */

export function uuid() {
  if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function debounce(fn, wait = 250) {
  let timer = null;
  return function debounced(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function download(filename, content, mime = 'application/octet-stream') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  /* A page inside the Android app has nowhere to put a download, and says
     nothing about it. The app saves it instead. */
  const app = typeof window !== 'undefined' && window.TX360App;
  if (app && typeof app.saveFile === 'function') {
    const reader = new FileReader();
    reader.onload = () => app.saveFile(filename, blob.type || mime,
                                       String(reader.result).split(',')[1] || '');
    reader.readAsDataURL(blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    const ta = el('textarea', { style: 'position:fixed;opacity:0' });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/* ======================================================================
 * 4. Toast
 * ==================================================================== */

function toastHost() {
  let host = $('#toast-host');
  if (!host) {
    host = el('div', { id: 'toast-host', class: 'toast-host', role: 'status',
                       'aria-live': 'polite' });
    document.body.appendChild(host);
  }
  return host;
}

export function toast(message, kind = 'info', ms = 3800, action = null) {
  const node = el('div', { class: `toast toast--${kind}` }, [
    el('span', { class: 'toast__dot' }),
    el('span', { class: 'toast__msg', text: message }),
    action ? el('button', { class: 'toast__act', type: 'button', text: action.label,
                            onClick: () => action.onClick() }) : null
  ]);
  /* The same thing said twice is one thing. Three tickets failing on one
     printer used to stack the same sentence three deep over the screen. */
  for (const old of toastHost().children) {
    if (old.querySelector('.toast__msg')
        && old.querySelector('.toast__msg').textContent === String(message)) old.remove();
  }
  toastHost().appendChild(node);
  requestAnimationFrame(() => node.classList.add('is-in'));
  const kill = () => {
    node.classList.remove('is-in');
    setTimeout(() => node.remove(), 250);
  };
  const timer = setTimeout(kill, ms);
  node.addEventListener('click', () => { clearTimeout(timer); kill(); });
  return kill;
}

/**
 * Put a button out of action while something is happening, and restore its
 * own label afterwards.
 *
 * Lived in auth.js, so every other screen that reached for it got
 * "busy is not defined" the moment somebody pressed the button - which is
 * exactly what the Add-a-phone and printer buttons did. It belongs here,
 * with the rest of the shared furniture.
 */
export function busy(button, isBusy, labelWhenBusy) {
  if (!button) return;
  if (isBusy) {
    button.dataset.label = button.textContent;
    button.textContent = labelWhenBusy || tr('Just a moment\u2026');
    button.disabled = true;
  } else {
    if (button.dataset.label) button.textContent = button.dataset.label;
    button.disabled = false;
  }
}

export const toastOk = (m) => toast(m, 'ok');
export const toastErr = (m) => toast(m, 'err', 5200);
export const toastWarn = (m, ms = 4600) => toast(m, 'warn', ms);

/* ======================================================================
 * 5. Modal / confirm / prompt
 * ==================================================================== */

let openModals = 0;

/**
 * Every open dialog, newest last. On a handheld the system back button is
 * how people close things, and a route change used to leave the dialog
 * sitting on top of the screen it had moved to.
 */
const modalStack = [];

/** Anything full-screen that is not a dialog registers here to be closed. */
const panelStack = [];
export function registerPanel(close) {
  panelStack.push(close);
  return () => {
    const at = panelStack.indexOf(close);
    if (at > -1) panelStack.splice(at, 1);
  };
}

/** Close every open dialog and panel. The router calls this per route. */
export function closeAllModals() {
  while (modalStack.length) {
    const close = modalStack.pop();
    try { close(undefined); } catch (err) { /* already gone */ }
  }
  while (panelStack.length) {
    const close = panelStack.pop();
    try { close(); } catch (err) { /* already gone */ }
  }
}

export function modal({ title, body, actions = [], width = '520px', onClose = null,
                        dismissable = true }) {
  const overlay = el('div', { class: 'modal-overlay' });
  const box = el('div', { class: 'modal', style: `max-width:${width}`, role: 'dialog',
                          'aria-modal': 'true', 'aria-label': title || 'Dialog' });

  const close = (result) => {
    overlay.classList.remove('is-in');
    setTimeout(() => overlay.remove(), 180);
    openModals = Math.max(0, openModals - 1);
    document.body.classList.toggle('modal-open', openModals > 0);
    document.removeEventListener('keydown', onKey);
    const at = modalStack.indexOf(close);
    if (at > -1) modalStack.splice(at, 1);
    if (typeof onClose === 'function') onClose(result);
  };

  const onKey = (ev) => {
    /* One dialog a press: the one on top, not the one it was opened from. */
    if (ev.key === 'Escape' && dismissable && modalStack[modalStack.length - 1] === close) {
      ev.preventDefault(); close(null);
    }
  };

  const head = el('div', { class: 'modal__head' }, [
    el('h2', { class: 'modal__title', text: title || '' }),
    dismissable ? el('button', { class: 'icon-btn', 'aria-label': tr('Close'),
                                 onClick: () => close(null), html: '&times;' }) : null
  ]);

  const content = el('div', { class: 'modal__body' });
  if (typeof body === 'string') content.innerHTML = body;
  else if (body) content.appendChild(body);

  const foot = el('div', { class: 'modal__foot' });
  for (const action of actions) {
    foot.appendChild(el('button', {
      class: `btn ${action.class || 'btn--ghost'}`,
      text: action.label,
      onClick: () => { if (action.onClick) action.onClick(close); else close(action.value); }
    }));
  }

  box.append(head, content, actions.length ? foot : el('div'));
  overlay.appendChild(box);
  if (dismissable) {
    overlay.addEventListener('click', (ev) => { if (ev.target === overlay) close(null); });
  }
  document.body.appendChild(overlay);
  openModals += 1;
  modalStack.push(close);
  document.body.classList.add('modal-open');
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => {
    overlay.classList.add('is-in');
    const fields = box.querySelectorAll('input,select,textarea');
    /* ...unless the answer is likely in the list under the box. */
    if (isTouch() && (fields.length !== 1 || fields[0].type === 'search')) {
      /* Focus still has to come inside the dialog, or a screen reader is
         left reading the page underneath. A question with one box - a
         PIN, a reason - is the exception: the keyboard is the answer. */
      box.setAttribute('tabindex', '-1');
      box.focus({ preventScroll: true });
      return;
    }
    const focusable = fields[0] || box.querySelector('button:not(.icon-btn)');
    if (focusable) focusable.focus();
  });

  return { close, box, content };
}

export function confirmBox(message, { title = tr('Are you sure?'), okLabel = tr('Yes'),
                                      cancelLabel = tr('No'), danger = false } = {}) {
  return new Promise((resolve) => {
    modal({
      title,
      body: el('p', { class: 'modal__text', text: message }),
      onClose: (value) => resolve(value === true),
      actions: [
        { label: cancelLabel, class: 'btn--ghost', value: false },
        { label: okLabel, class: danger ? 'btn--danger' : 'btn--primary', value: true }
      ]
    });
  });
}

export function promptBox(message, { title = 'Input', value = '', type = 'text',
                                     placeholder = '', okLabel = tr('OK'),
                                     required = true, inputmode = null } = {}) {
  return new Promise((resolve) => {
    const input = el('input', { class: 'input', type, value, placeholder, inputmode });
    const err = el('p', { class: 'field__err', text: '' });
    const body = el('div', {}, [
      el('p', { class: 'modal__text', text: message }), input, err
    ]);
    const dialog = modal({
      title, body,
      onClose: (v) => resolve(v === undefined ? null : v),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost', onClick: (close) => close(null) },
        { label: okLabel, class: 'btn--primary', onClick: (close) => {
            const v = input.value.trim();
            if (required && !v) { err.textContent = tr('This field is required.'); input.focus(); return; }
            close(v);
          } }
      ]
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        const v = input.value.trim();
        if (required && !v) { err.textContent = tr('This field is required.'); return; }
        dialog.close(v);
      }
    });
  });
}

/* Manager PIN maangne ke liye - void / cancel jaise kaamon mein */
export function pinBox(message = tr('Enter the manager PIN')) {
  return promptBox(message, { title: tr('Manager PIN'), type: 'password', inputmode: 'numeric',
                              placeholder: tr('4-6 digits'), okLabel: tr('Confirm') });
}

/* ======================================================================
 * 6. IndexedDB (offline queue + cache)
 * ==================================================================== */

let dbPromise = null;

/**
 * Some browsers have no usable IndexedDB: private windows, a few older
 * Android WebViews, a device low on storage. The app still has to bill.
 * So a missing database is not an error here, it simply means no disk
 * cache and no offline queue; everything else carries on in memory.
 */
/* How long to wait for the browser's database before giving up on it.
   An open request is supposed to answer with success, error or blocked.
   Sometimes it answers with none of them - a delete still pending, another
   tab holding an old version, private browsing, a device low on storage -
   and then it simply never fires. Boot waits on this, so with no deadline
   the app sits on "Loading your business..." for ever, showing no error
   and offering the shopkeeper nothing to do about it. Three seconds is far
   longer than a healthy open takes and far shorter than a shift. */
const DB_OPEN_TIMEOUT_MS = 3000;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    /* Falling back to memory costs this device its offline copy until the
       next reload. Hanging costs it the whole app. */
    const timer = setTimeout(() => finish(null), DB_OPEN_TIMEOUT_MS);

    let req;
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) { finish(null); return; }
      req = indexedDB.open(CONFIG.QUEUE_DB_NAME, CONFIG.QUEUE_DB_VERSION);
    } catch (err) {
      finish(null);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CONFIG.QUEUE_STORE)) {
        const store = db.createObjectStore(CONFIG.QUEUE_STORE, { keyPath: 'id' });
        store.createIndex('created_at', 'created_at');
      }
      if (!db.objectStoreNames.contains(CONFIG.CACHE_STORE)) {
        db.createObjectStore(CONFIG.CACHE_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(CONFIG.LOCALDB_STORE)) {
        db.createObjectStore(CONFIG.LOCALDB_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => finish(req.result);
    req.onerror = () => finish(null);
    req.onblocked = () => finish(null);
  });
  return dbPromise;
}

/* Tests need to ask for the database more than once, with a different
   indexedDB in place each time. Nothing in the app calls this. */
export function __resetDbForTests() { dbPromise = null; }

/** True when this browser gave us a working database. */
export async function hasLocalDb() {
  return (await openDb()) !== null;
}

function tx(storeName, mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    if (!db) { resolve(undefined); return; }
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    let result;
    try { result = fn(store); } catch (err) { reject(err); return; }
    transaction.oncomplete = () => resolve(result && result.result !== undefined
      ? result.result : result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  }));
}

/**
 * A stand-in for the database when the browser will not give us one.
 *
 * This matters more than it looks. The offline queue tells the person
 * their bill is saved and will be sent later. If the write went nowhere,
 * that message is a lie and the sale is gone. Holding it in memory at
 * least keeps the promise for as long as the tab is open, and the sync
 * screen says plainly that this browser cannot keep it past a reload.
 */
const fallback = new Map();

function fallbackStore(name) {
  if (!fallback.has(name)) fallback.set(name, new Map());
  return fallback.get(name);
}

/**
 * Every method keeps its promised shape whether or not there is a real
 * database: a list is an empty list, a count is a number, a lookup is
 * undefined. A caller that sorts or iterates must not have to know.
 */
export const idb = {
  async put(storeName, value) {
    const db = await openDb();
    if (!db) { fallbackStore(storeName).set(value.key || value.id, value); return value; }
    await tx(storeName, 'readwrite', (store) => store.put(value));
    return value;
  },
  async get(storeName, key) {
    const db = await openDb();
    if (!db) return fallbackStore(storeName).get(key);
    return tx(storeName, 'readonly', (store) => store.get(key));
  },
  async all(storeName) {
    const db = await openDb();
    if (!db) return [...fallbackStore(storeName).values()];
    const rows = await tx(storeName, 'readonly', (store) => store.getAll());
    return Array.isArray(rows) ? rows : [];
  },
  async del(storeName, key) {
    const db = await openDb();
    if (!db) { fallbackStore(storeName).delete(key); return undefined; }
    return tx(storeName, 'readwrite', (store) => store.delete(key));
  },
  async clear(storeName) {
    const db = await openDb();
    if (!db) { fallbackStore(storeName).clear(); return undefined; }
    return tx(storeName, 'readwrite', (store) => store.clear());
  },
  async count(storeName) {
    const db = await openDb();
    if (!db) return fallbackStore(storeName).size;
    const n = await tx(storeName, 'readonly', (store) => store.count());
    return typeof n === 'number' ? n : 0;
  }
};

/* A safe wrapper around localStorage: it does not throw in private mode. */
export const ls = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (err) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (err) { return false; }
  },
  del(key) {
    try { localStorage.removeItem(key); return true; } catch (err) { return false; }
  }
};

/* ======================================================================
 * 7. Chhote UI building blocks
 * ==================================================================== */

export function spinner(label = tr('Loading...')) {
  return el('div', { class: 'loading' }, [
    el('div', { class: 'spinner', 'aria-hidden': 'true' }),
    el('p', { class: 'loading__text', text: label })
  ]);
}

export function emptyState(title, hint = '', action = null) {
  const node = el('div', { class: 'empty' }, [
    el('p', { class: 'empty__title', text: title }),
    hint ? el('p', { class: 'empty__hint', text: hint }) : null
  ]);
  if (action) node.appendChild(action);
  return node;
}

export function badge(text, kind = 'neutral') {
  return el('span', { class: `badge badge--${kind}`, text });
}

export function statTile(label, value, sub = '') {
  return el('div', { class: 'stat' }, [
    el('p', { class: 'stat__label', text: label }),
    el('p', { class: 'stat__value', text: value }),
    sub ? el('p', { class: 'stat__sub', text: sub }) : null
  ]);
}

export function table(columns, rows, { empty = tr('No records found.'),
                                       rowClick = null } = {}) {
  if (!rows || !rows.length) return emptyState(empty);
  const thead = el('thead', {}, [
    el('tr', {}, columns.map((c) =>
      el('th', { class: c.align === 'right' ? 'ta-r' : (c.align === 'center' ? 'ta-c' : ''),
                 text: c.label })))
  ]);
  const tbody = el('tbody');
  rows.forEach((row, index) => {
    const tr = el('tr', rowClick ? { class: 'is-clickable', tabindex: '0',
                                     onClick: () => rowClick(row, index) } : {});
    for (const col of columns) {
      const raw = typeof col.get === 'function' ? col.get(row, index) : row[col.key];
      const cell = el('td', {
        class: [col.align === 'right' ? 'ta-r' : (col.align === 'center' ? 'ta-c' : ''),
                col.class || ''].filter(Boolean).join(' ')
      });
      /* On a phone the table turns into one card per row, and each cell
         then has to say which column it is - a bare "₹441" under a name
         tells nobody whether that is the price or the day's takings.
         The stylesheet reads this back out, so the markup stays a real
         table on a desk, where a table is the right shape. */
      cell.dataset.label = col.label || '';
      if (col.primary) cell.classList.add('td--primary');
      if (raw instanceof Node) cell.appendChild(raw);
      else cell.textContent = raw === null || raw === undefined ? '' : String(raw);
      tr.appendChild(cell);
    }
    tbody.appendChild(tr);
  });
  return el('div', { class: 'table-wrap' }, [el('table', { class: 'table' }, [thead, tbody])]);
}

export function field(label, control, { hint = '', error = '' } = {}) {
  return el('label', { class: 'field' }, [
    el('span', { class: 'field__label', text: label }),
    control,
    hint ? el('span', { class: 'field__hint', text: hint }) : null,
    el('span', { class: 'field__err', text: error })
  ]);
}

export function input(attrs = {}) {
  return el('input', Object.assign({ class: 'input', type: 'text' }, attrs));
}

export function select(options, attrs = {}) {
  const node = el('select', Object.assign({ class: 'input' }, attrs));
  for (const opt of options) {
    node.appendChild(el('option', {
      value: opt.value,
      selected: attrs.value !== undefined && String(attrs.value) === String(opt.value)
    }, opt.label));
  }
  return node;
}

export function textarea(attrs = {}) {
  return el('textarea', Object.assign({ class: 'input input--area', rows: '3' }, attrs));
}
