/**
 * localdb.js - the copy of the business that lives on this device.
 *
 * Why this exists
 * ---------------
 * The backend runs on Google Apps Script. A request that does nothing at
 * all still takes about two seconds to come back; that is the platform's
 * floor, not something the server code can be tuned past. Measured on the
 * live deployment: health 2393ms, tables_list 2606ms, menu_list 2090ms.
 *
 * So an app that asks the server before it draws is an app that takes two
 * seconds to open a screen, forever. The only way a screen opens the
 * instant it is tapped is to not ask at all: keep the whole working set on
 * the device, read from it, and talk to the server in the background.
 *
 * That is also exactly what makes the app work with no network: the shop
 * carries on billing from this copy, and the queue catches up later.
 *
 * What is kept
 * ------------
 * The working set, not the history: the things a counter needs to take
 * money. Products, the menu, customers, tables, parking rates and passes,
 * settings, staff. Bills and reports stay on the server, because they grow
 * without limit and nobody needs last March at the till.
 */

import { idb } from './core.js';
import { emitApi } from './api.js';
import { CONFIG } from './config.js';

const STORE = CONFIG.LOCALDB_STORE || 'localdb';

/**
 * Every dataset the device keeps, and how to refresh it. `action` and
 * `payload` are what the server is asked; `pick` pulls the rows out of
 * whatever shape that action returns.
 */
export const DATASETS = {
  settings:        { action: 'settings_get',        payload: {},             whole: true },
  order_types:     { action: 'order_types',         payload: {},             whole: true },
  products:        { action: 'products_list',       payload: { limit: 2000 }, pick: 'products' },
  menu:            { action: 'menu_list',           payload: {},             pick: 'menu' },
  customers:       { action: 'customers_list',      payload: { limit: 2000 }, pick: 'customers' },
  tables:          { action: 'tables_list',         payload: {},             pick: 'tables' },
  suppliers:       { action: 'suppliers_list',      payload: {},             pick: 'suppliers' },
  parking_rates:   { action: 'parking_rates_list',  payload: {},             pick: 'rates' },
  staff:           { action: 'staff_list',          payload: {},             pick: 'staff' },
  reports_catalog: { action: 'reports_catalog',     payload: {},             pick: 'reports' },
  /* Today's bills only. History grows without limit and nobody needs last
     March at the till, but today's are what get reprinted, voided and
     checked against the drawer, so they belong on the device. */
  bills_today:     { action: 'bills_list',          payload: todayRange,     pick: 'bills' }
};

/**
 * Which stored dataset a write makes out of date.
 *
 * The screens read from this device copy, not from the server, so clearing
 * the HTTP cache after a write changed nothing they could see: a product
 * saved fine, the server had it, and the list went on showing what the
 * device held until the page was reloaded. That reads as the save being
 * slow, and the usual response is to press Save again.
 */
export const WRITE_TOUCHES = {
  product_save:        ['products'],
  product_set_status:  ['products'],
  stock_in:            ['products', 'suppliers'],
  stock_adjust:        ['products'],
  bill_create:         ['products', 'customers', 'bills_today'],
  bill_void:           ['products', 'customers', 'bills_today'],
  sales_return_create: ['products', 'bills_today', 'customers'],
  customer_save:       ['customers'],
  khata_payment:       ['customers'],
  supplier_save:       ['suppliers'],
  supplier_payment:    ['suppliers'],
  menu_item_save:      ['menu'],
  menu_set_sold_out:   ['menu'],
  table_save:          ['tables'],
  table_set_status:    ['tables'],
  table_merge:         ['tables'],
  table_transfer:      ['tables'],
  table_part_open:     ['tables'],
  kot_create:          ['tables'],
  kot_cancel:          ['tables'],
  delivery_cancel:     ['tables'],
  dining_settle:       ['tables', 'bills_today', 'customers'],
  parking_exit:        ['bills_today'],
  parking_rate_save:   ['parking_rates'],
  staff_create:        ['staff'],
  staff_update:        ['staff'],
  staff_set_status:    ['staff'],
  settings_update:     ['settings'],
  order_type_save:     ['order_types']
};

/** Rebuilt on each pull so a till left open overnight moves to the new day. */
function todayRange() {
  const d = new Date();
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: iso, to: iso, status: '', source: '', search: '', limit: 300 };
}

/* Held in memory so a read costs nothing. IndexedDB is the copy that
   survives a reload; memory is what the screens actually touch. */
const mem = new Map();
let hydrated = false;

function key(name) { return 'ds:' + name; }

/** Load everything off the device into memory. Called once at boot. */
export async function hydrate() {
  if (hydrated) return true;
  try {
    const rows = await idb.all(STORE);
    for (const row of rows) {
      if (row && typeof row.key === 'string' && row.key.startsWith('ds:')) {
        mem.set(row.key.slice(3), row);
      }
    }
  } catch (err) {
    /* No database on this browser. Everything still works, it is just
       fetched fresh each session instead of being remembered. */
  }
  hydrated = true;
  emitApi('localdb:ready', { datasets: mem.size });
  return true;
}

/**
 * The rows of one dataset, straight from memory. Returns [] rather than
 * null so a screen can render without checking first.
 */
export function rows(name) {
  const entry = mem.get(name);
  return entry && Array.isArray(entry.rows) ? entry.rows : [];
}

/** The whole stored payload, for datasets that are not a list. */
export function whole(name) {
  const entry = mem.get(name);
  return entry ? entry.data : null;
}

/** When this dataset was last refreshed from the server, or 0. */
export function fetchedAt(name) {
  const entry = mem.get(name);
  return entry ? Number(entry.fetched_at) || 0 : 0;
}

export function has(name) {
  return mem.has(name);
}

/** True once the device holds enough to run a counter without a network. */
export function isPrimed() {
  return has('settings') && (has('products') || has('menu'));
}

/** Store one dataset. Memory first so the next read is instant. */
export async function put(name, payload) {
  const def = DATASETS[name] || {};
  const entry = {
    key: key(name),
    name,
    fetched_at: Date.now(),
    rows: def.whole ? [] : extractRows(payload, def.pick),
    data: def.whole ? payload : null,
    count: def.whole ? 1 : extractRows(payload, def.pick).length
  };
  mem.set(name, entry);
  try { await idb.put(STORE, entry); } catch (err) { /* memory only */ }
  emitApi('localdb:changed', { name, count: entry.count });
  return entry;
}

function extractRows(payload, pick) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  if (pick && Array.isArray(payload[pick])) return payload[pick];
  /* Fall back to the first array in the response, which covers actions
     whose list is named something this file does not know about. */
  for (const value of Object.values(payload)) {
    if (Array.isArray(value)) return value;
  }
  return [];
}

/**
 * Change one row in place, without waiting for a sync.
 *
 * This is what makes a save feel immediate: the server call is still made,
 * but the list on screen updates the moment it returns rather than after a
 * full refresh of everything.
 */
export async function upsert(name, row, idField) {
  const entry = mem.get(name);
  if (!entry || !Array.isArray(entry.rows)) return;
  const id = String(row[idField] || '');
  if (!id) return;
  const at = entry.rows.findIndex((r) => String(r[idField] || '') === id);
  if (at > -1) entry.rows[at] = Object.assign({}, entry.rows[at], row);
  else entry.rows.unshift(row);
  entry.count = entry.rows.length;
  mem.set(name, entry);
  try { await idb.put(STORE, entry); } catch (err) { /* memory only */ }
  emitApi('localdb:changed', { name, count: entry.count });
}

export async function removeRow(name, id, idField) {
  const entry = mem.get(name);
  if (!entry || !Array.isArray(entry.rows)) return;
  entry.rows = entry.rows.filter((r) => String(r[idField] || '') !== String(id));
  entry.count = entry.rows.length;
  mem.set(name, entry);
  try { await idb.put(STORE, entry); } catch (err) { /* memory only */ }
  emitApi('localdb:changed', { name, count: entry.count });
}

/** Everything the device is holding, for the sync screen to show. */
export function summary() {
  const out = [];
  for (const name of Object.keys(DATASETS)) {
    const entry = mem.get(name);
    out.push({
      name,
      count: entry ? entry.count : 0,
      fetched_at: entry ? entry.fetched_at : 0,
      held: !!entry
    });
  }
  return out;
}

/** Wipe the local copy. Used on sign-out, so a shared till leaks nothing. */
export async function clearAll() {
  mem.clear();
  hydrated = false;
  try { await idb.clear(STORE); } catch (err) { /* nothing stored */ }
  emitApi('localdb:changed', { name: '*', count: 0 });
}

export default {
  DATASETS, hydrate, rows, whole, fetchedAt, has, isPrimed, put, upsert,
  removeRow, summary, clearAll
};
