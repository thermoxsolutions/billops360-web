/*************************************************************************
 * TX360 - cache.js
 * -----------------------------------------------------------------------
 * Stale-while-revalidate.
 *
 * Apps Script har request par lagbhag ek second leta hai, chahe kaam kitna
 * bhi chhota ho. Isliye screen ko khali spinner dikhane ke bajay pichhli
 * baar ka data turant paint karte hain, aur peeche se taaza data laakar
 * chupchaap badal dete hain.
 *
 * Do parat:
 *   memory  - turant, page reload tak
 *   IndexedDB - reload ke baad bhi, isliye subah app kholte hi screen bhari
 *               hui dikhti hai
 *
 * Paisa aur stock purana dikhna theek nahi, isliye:
 *   - har cached screen revalidate hoti hi hai
 *   - koi bhi write hone par us se judi entries turant hata di jaati hain
 *************************************************************************/

import { CONFIG } from './config.js';
import { idb } from './core.js';
import { ROUTES } from './routes.js';

const MEM = new Map();
const MAX_MEM = 120;
const DEFAULT_TTL_MS = 5 * 60 * 1000;

/* Kaunsi write kis read ko purana kar deti hai. */
const INVALIDATES = {
  bill_create: ['bills_list', 'dashboard_summary', 'gst_summary', 'products_list',
                'low_stock_list', 'stock_ledger_list', 'customers_list', 'shift_current'],
  bill_hold: ['bills_list'],
  bill_void: ['bills_list', 'bill_get', 'dashboard_summary', 'gst_summary', 'products_list',
              'customers_list', 'shift_current'],
  sales_return_create: ['bills_list', 'bill_get', 'products_list', 'sales_returns_list',
                        'dashboard_summary', 'gst_summary', 'stock_ledger_list',
                        'customers_list', 'khata_statement', 'shift_current'],
  product_save: ['products_list', 'low_stock_list'],
  product_set_status: ['products_list', 'low_stock_list'],
  stock_in: ['products_list', 'low_stock_list', 'stock_ledger_list', 'suppliers_list'],
  stock_adjust: ['products_list', 'low_stock_list', 'stock_ledger_list'],
  supplier_save: ['suppliers_list'],
  supplier_payment: ['suppliers_list', 'supplier_statement'],
  customer_save: ['customers_list'],
  khata_payment: ['customers_list', 'khata_statement', 'dashboard_summary', 'shift_current'],
  table_save: ['tables_list'],
  table_set_status: ['tables_list'],
  table_merge: ['tables_list'],
  table_transfer: ['tables_list'],
  table_part_open: ['tables_list'],
  delivery_set_status: ['delivery_list', 'kds_feed', 'kot_list', 'order_get'],
  delivery_take: ['delivery_list', 'kds_feed', 'order_get'],
  delivery_done: ['delivery_list', 'kds_feed', 'order_get'],
  delivery_cancel: ['delivery_list', 'kds_feed', 'kot_list', 'order_get', 'tables_list'],
  menu_item_save: ['menu_list'],
  menu_set_sold_out: ['menu_list'],
  kot_create: ['tables_list', 'kds_feed', 'kot_list', 'order_get', 'delivery_list'],
  kot_set_status: ['kds_feed', 'kot_list', 'order_get', 'delivery_list'],
  kot_cancel: ['kds_feed', 'kot_list', 'order_get', 'tables_list', 'delivery_list'],
  dining_settle: ['tables_list', 'bills_list', 'dashboard_summary', 'order_get',
                  'kds_feed', 'shift_current', 'delivery_list'],
  parking_entry: ['parking_live_list', 'parking_slot_grid', 'dashboard_summary'],
  parking_exit: ['parking_live_list', 'parking_slot_grid', 'dashboard_summary',
                 'bills_list', 'shift_current'],
  parking_rate_save: ['parking_rates_list', 'parking_slot_grid'],
  parking_pass_save: ['parking_passes_list'],
  /* A bill reply carries the print block - the design, the terms, the
     footer, the UPI QR - worked out from the settings as they were when
     it was fetched. Change a setting and reprint, and the device was
     handing the printer the old copy, so the change looked like it had
     not been saved at all. */
  settings_update: ['settings_get', 'bills_list', 'bill_get', 'order_get'],
  staff_create: ['staff_list', 'staff_names'],
  staff_update: ['staff_list', 'staff_names'],
  staff_set_status: ['staff_list', 'staff_names'],
  shift_open: ['shift_current'],
  shift_close: ['shift_current', 'z_report_list'],
  shift_expense: ['shift_current'],
  token_redeem: ['billing_status', 'settings_get'],
  ticket_create: ['ticket_list']
};

export function cacheKey(action, payload) {
  const body = payload && Object.keys(payload).length
    ? JSON.stringify(payload, Object.keys(payload).sort())
    : '';
  return `${action}|${body}`;
}

function memPut(key, entry) {
  MEM.set(key, entry);
  if (MEM.size > MAX_MEM) {
    const oldest = MEM.keys().next().value;
    MEM.delete(oldest);
  }
}

/** Sirf memory se - bilkul turant, koi await nahi. */
export function peek(action, payload) {
  const hit = MEM.get(cacheKey(action, payload));
  return hit ? hit.data : undefined;
}

export async function read(action, payload, ttlMs = DEFAULT_TTL_MS) {
  const key = cacheKey(action, payload);
  const hot = MEM.get(key);
  if (hot) {
    return { data: hot.data, age: Date.now() - hot.at, fresh: Date.now() - hot.at < ttlMs };
  }
  try {
    const cold = await idb.get(CONFIG.CACHE_STORE, key);
    if (cold && cold.data !== undefined) {
      memPut(key, { data: cold.data, at: cold.at });
      return { data: cold.data, age: Date.now() - cold.at, fresh: Date.now() - cold.at < ttlMs };
    }
  } catch (err) { /* IndexedDB band ho to memory se hi kaam chalega */ }
  return null;
}

export async function write(action, payload, data) {
  const key = cacheKey(action, payload);
  const at = Date.now();
  memPut(key, { data, at });
  try { await idb.put(CONFIG.CACHE_STORE, { key, data, at }); }
  catch (err) { /* quota ya private mode - memory kaafi hai */ }
  return data;
}

/** Ek action ki saari cached entries hata deta hai (payload chahe kuch bhi ho). */
export async function dropAction(action) {
  const prefix = action + '|';
  for (const key of Array.from(MEM.keys())) {
    if (key.indexOf(prefix) === 0) MEM.delete(key);
  }
  try {
    const all = await idb.all(CONFIG.CACHE_STORE);
    await Promise.all(all
      .filter((row) => String(row.key).indexOf(prefix) === 0)
      .map((row) => idb.del(CONFIG.CACHE_STORE, row.key)));
  } catch (err) { /* ignore */ }
}

/** Write hone ke baad jo reads purane pad gaye, unhe hata dete hain. */
export async function invalidateFor(action) {
  const targets = INVALIDATES[action];
  if (targets) {
    await Promise.all(targets.map(dropAction));
    return targets.length;
  }
  /* Anjaan write - ehtiyaat ke taur par sab hata dete hain */
  const route = ROUTES[action];
  if (route && route.write) {
    await clearAll();
    return -1;
  }
  return 0;
}

export async function clearAll() {
  MEM.clear();
  try { await idb.clear(CONFIG.CACHE_STORE); } catch (err) { /* ignore */ }
}

export default { read, write, peek, dropAction, invalidateFor, clearAll, cacheKey };
