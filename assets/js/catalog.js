/*************************************************************************
 * TX360 - catalog.js
 * -----------------------------------------------------------------------
 * Products + stock + suppliers, aur Customers + khata (udhaar).
 *************************************************************************/

import { api, onApi } from './api.js';
import * as photos from './photos.js';
import { t as tr } from './i18n.js';
import * as localdb from './localdb.js';
import { refresh as syncRefresh } from './sync.js';
import { registerView, shortcut } from './app.js';
import { can, settingBool } from './store.js';
import {
  appendAll, el, clear, input, select, textarea, field, table, money, qty as fmtQty,
  badge, toastOk, toastErr, toastWarn, modal, emptyState, spinner, debounce, round2,
  normalizeMobile, prettyMobile, fmtDateTime, todayStr, download
} from './core.js';
import { icon } from './icons.js';
import { onGun, scanOnce, scanSupported } from './scan.js';
import { printPaymentReceipt, printNode } from './print.js';
import { STATE_OPTIONS, UNIT_OPTIONS } from './consts.js';

const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];

function list(data, key) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data[key])) return data[key];
  return [];
}

/* ======================================================================
 * Products
 * ==================================================================== */

async function renderProducts(mount, params, ctx) {
  let products = [];
  let tab = params.tab || 'products';

  const search = input({ placeholder: tr('Name, SKU or barcode') });
  const showInactive = el('input', { type: 'checkbox' });
  const body = el('div', { class: 'mt-4' });

  const tabsRow = el('div', { class: 'tabs' }, [
    mkTab('products', tr('Products')),
    mkTab('lowstock', 'Low stock'),
    mkTab('ledger', tr('Stock ledger')),
    mkTab('suppliers', 'Suppliers')
  ]);

  function mkTab(key, label) {
    return el('button', {
      class: `tab${tab === key ? ' is-on' : ''}`, text: label,
      onClick: () => { tab = key; redrawTabs(); setActions(); draw(); }
    });
  }

  function redrawTabs() {
    appendAll(clear(tabsRow), [
      mkTab('products', tr('Products')),
      mkTab('lowstock', 'Low stock'),
      mkTab('ledger', tr('Stock ledger')),
      mkTab('suppliers', 'Suppliers')
    ]);
  }

  function productQuery() {
    return { search: search.value.trim(),
             include_inactive: showInactive.checked, limit: 500 };
  }

  /**
   * Read from the device, filter here, and never wait.
   *
   * Searching used to go back to the server because the cache was keyed on
   * the exact query, so every keystroke missed. The whole catalogue is on
   * the device now, so filtering is a loop over an array: a few hundred
   * rows is under a millisecond, against two seconds a round trip.
   */
  function loadProducts() {
    const { search, include_inactive: includeInactive } = productQuery();
    const term = String(search || '').trim().toLowerCase();
    products = localdb.rows('products').filter((p) => {
      /* A disabled product kept showing in the list. The flag comes back
         from SQLite as the string 'false' as often as the boolean, which
         every other screen already allows for - this one test did not, so
         disabling a product changed nothing anybody could see. */
      if (!includeInactive && (p.is_active === false || p.is_active === 'false'
          || p.is_active === 0 || p.is_active === '0')) return false;
      if (!term) return true;
      return String(p.name || '').toLowerCase().includes(term)
          || String(p.sku || '').toLowerCase().includes(term)
          || String(p.barcode || '').toLowerCase() === term
          || String(p.category || '').toLowerCase().includes(term);
    });
    return products;
  }

  function tabAction(name) {
    return name === 'lowstock' ? 'low_stock_list'
         : name === 'ledger' ? 'stock_ledger_list'
         : 'suppliers_list';
  }

  async function draw() {
    /* A spinner only when the device holds nothing yet. Once it has a
       copy there is nothing to wait for, so there is nothing to spin. */
    if (tab === 'products' && !localdb.has('products')) {
      clear(body).appendChild(spinner());
    } else if (tab !== 'products' && !api.cache.peek(tabAction(tab), {})) {
      clear(body).appendChild(spinner());
    }
    try {
      if (tab === 'products') await drawProducts();
      else if (tab === 'lowstock') await drawLowStock();
      else if (tab === 'ledger') await drawLedger();
      else await drawSuppliers();
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load.'), err.message));
    }
  }

  function drawProducts() {
    loadProducts();
    clear(body).appendChild(table([
      { label: '', get: (p) => {
          const src = photos.photoFor(p.product_id);
          return src ? el('img', { class: 'cell-thumb', src, alt: '', loading: 'lazy' })
                     : el('span', { class: 'cell-thumb cell-thumb--none' });
        } },
      { label: tr('Name'), key: 'name', class: 'is-strong' },
      { label: tr('SKU'), get: (p) => p.sku || '\u2014' },
      { label: tr('Category'), get: (p) => p.category || '\u2014' },
      { label: tr('HSN'), get: (p) => p.hsn_code || '\u2014' },
      { label: tr('MRP'), get: (p) => money(p.mrp), align: 'right' },
      { label: tr('Rate'), get: (p) => money(p.selling_price), align: 'right', class: 'is-strong' },
      { label: tr('GST'), get: (p) => `${Number(p.gst_rate) || 0}%${
          p.tax_inclusive === true || p.tax_inclusive === 'true' ? ' incl' : ''}`, align: 'right' },
      { label: tr('Stock'), align: 'right', get: (p) => {
          const stock = Number(p.current_stock);
          const low = Number(p.low_stock_alert) || 0;
          if (!Number.isFinite(stock)) return '\u2014';
          const node = el('span', { text: `${fmtQty(stock)} ${p.unit || ''}` });
          if (stock <= 0) node.className = 'strong';
          return stock <= 0 ? badge(tr('Out'), 'err')
               : (low && stock <= low ? badge(`${fmtQty(stock)} ${p.unit || ''}`, 'warn') : node);
        } },
      { label: '', get: (p) => p.is_active === false || p.is_active === 'false'
          ? badge(tr('Off'), 'err') : '' }
    ], products, {
      empty: tr('No products yet.'),
      rowClick: (p) => productDialog(p, draw)
    }));
  }

  async function drawLowStock() {
    const data = await api.request('low_stock_list', {});
    /* The server answers with low_stock and expiring. This asked for
       "products", which is a key it has never sent, so the list came
       back empty every time - while the dashboard, counting the same
       products its own way, said several were low. The shopkeeper was
       told to restock and then shown nothing to restock. */
    const rows = list(data, 'low_stock');
    const expiring = list(data, 'expiring');

    clear(body).appendChild(table([
      { label: tr('Name'), key: 'name', class: 'is-strong' },
      { label: tr('Stock'), get: (p) => `${fmtQty(p.current_stock)} ${p.unit || ''}`, align: 'right' },
      { label: tr('Alert at'), get: (p) => fmtQty(p.low_stock_alert), align: 'right' },
      { label: tr('Supplier'), get: (p) => p.supplier_name || '\u2014' }
    ], rows, { empty: tr('All stock levels are fine.'), rowClick: (p) => productDialog(p, draw) }));

    /* Worked out on every one of these calls and thrown away until now.
       Stock that has gone off is worse than stock that has run out. */
    if (expiring.length) {
      body.appendChild(el('h3', { class: 'mt-4', text: tr('Expiring soon') }));
      body.appendChild(table([
        { label: tr('Name'), key: 'name', class: 'is-strong' },
        { label: tr('Stock'), get: (p) => `${fmtQty(p.current_stock)} ${p.unit || ''}`, align: 'right' },
        { label: tr('Expiry'), get: (p) => p.expiry_date || '\u2014' },
        { label: tr('Status'), get: (p) => (p.expired ? tr('Expired') : tr('Expiring')) }
      ], expiring, { empty: '', rowClick: (p) => productDialog(p, draw) }));
    }
  }

  async function drawLedger() {
    const from = input({ type: 'date', value: todayStr() });
    const to = input({ type: 'date', value: todayStr() });
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('stock_ledger_list', {
        from: from.value, to: to.value, limit: 300
      });
      const named = new Map(localdb.rows('products').map((p) => [p.product_id, p.name]));
      clear(out).appendChild(table([
        { label: tr('Date'), get: (r) => fmtDateTime(r.at) },
        { label: tr('Product'), get: (r) => named.get(r.product_id) || r.sku || r.product_id, class: 'is-strong' },
        { label: tr('Type'), get: (r) => badge(String(r.type || '').replace(/_/g, ' '),
            Number(r.qty_in) > 0 ? 'ok' : 'warn') },
        { label: tr('Qty'), get: (r) => (Number(r.qty_in) > 0 ? `+${fmtQty(r.qty_in)}` : `-${fmtQty(r.qty_out)}`),
          align: 'right' },
        { label: tr('Balance'), get: (r) => fmtQty(r.balance_after), align: 'right' },
        { label: tr('Ref'), get: (r) => r.ref_id || '\u2014' },
        { label: tr('Note'), get: (r) => r.reason || '' }
      ], list(data, 'ledger'), { empty: tr('No entries in this range.') }));
    }

    [from, to].forEach((n) => n.addEventListener('change', run));
    appendAll(clear(body), [
      el('div', { class: 'field-row' }, [field(tr('From'), from), field(tr('To'), to)]), out]);
    await run();
  }

  async function drawSuppliers() {
    const data = await api.request('suppliers_list', {});
    appendAll(clear(body), [
      el('div', { class: 'grid grid--stats mb-3' }, [
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Owed to suppliers') }),
          el('p', { class: 'stat__value', text: money(data && data.total_payable) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Suppliers') }),
          el('p', { class: 'stat__value', text: String((data && data.count) || 0) })
        ])
      ]),
      table([
        { label: tr('Name'), key: 'name', class: 'is-strong' },
        { label: tr('Mobile'), get: (s) => prettyMobile(s.mobile) },
        { label: tr('City'), get: (s) => s.city || '\u2014' },
        { label: tr('GSTIN'), get: (s) => s.gstin || '\u2014' },
        /* This read balance_due, which belongs to a customer. A supplier
           keeps theirs in current_balance, so the column every purchase
           was supposed to move sat at zero forever. */
        { label: tr('Still owed'), get: (s) => money(s.current_balance),
          align: 'right', class: 'is-strong' }
      ], list(data, 'suppliers'), {
        empty: tr('No suppliers yet.'),
        rowClick: (s) => supplierSheet(s, draw)
      }),
      list(data, 'suppliers').length || !can('supplier_save') ? null
        : el('div', { class: 'mt-3', style: 'text-align:center' }, [
            el('p', { class: 'faint mb-3',
                      text: tr('Add the people you buy from, and every purchase and payment is kept against them.') }),
            el('button', { class: 'btn btn--primary', onClick: () => supplierDialog(null, draw) },
               [icon('plus', 15), tr('Add your first supplier')])
          ])
    ]);
  }

  search.addEventListener('input', debounce(() => { if (tab === 'products') draw(); }, 280));
  showInactive.addEventListener('change', () => { if (tab === 'products') draw(); });

  /* The buttons belong to the tab that is open. On the suppliers tab the
     only two on offer were Stock in and New product, and the dialog for a
     supplier could only be reached by clicking one that already existed -
     so there was no way at all to add the first. */
  function setActions() {
    if (tab === 'suppliers') {
      ctx.setActions([
        can('supplier_save') ? el('button', {
          class: 'btn btn--sm btn--primary', onClick: () => supplierDialog(null, draw)
        }, [icon('plus', 15), tr('New supplier')]) : null
      ]);
      return;
    }
    ctx.setActions([
      can('stock_in') ? el('button', {
        class: 'btn btn--sm', onClick: () => stockInDialog(draw)
      }, [icon('download', 15), 'Stock in']) : null,
      can('product_save') ? el('button', {
        class: 'btn btn--sm', onClick: () => scanToAdd(draw)
      }, [icon('camera', 15), tr('Scan to add')]) : null,
      can('product_save') ? el('button', {
        class: 'btn btn--sm btn--primary', onClick: () => productDialog(null, draw)
      }, [icon('plus', 15), tr('New product')]) : null
    ]);
  }
  setActions();

  shortcut('alt+n', () => { if (can('product_save')) productDialog(null, draw); }, tr('New product'));

  appendAll(clear(mount), [
    el('div', { class: 'card' }, [
      el('div', { class: 'row' }, [
        el('div', { style: 'flex:1 1 280px' }, [field(tr('Search'), search)]),
        el('label', { class: 'check' }, [showInactive, el('span', { text: tr('Include inactive') })])
      ])
    ]),
    tabsRow, body
  ]);
  await draw();
  onGun(body, (code) => {
    /* An item the shop has is found; one it does not have is offered to
       be added, which is what somebody scanning a new carton wants. */
    if (can('product_save') && isPack(code) && !ownItem(code)) { addByCode(code, draw); return; }
    search.value = code;
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  if (params.open === 'stock_in' && can('stock_in')) stockInDialog(draw);

  /* A write made from this screen changes the device's copy, and the screen
     has to be told. Disabling a product used to leave it sitting in the
     list, the same way a newly added one used to be missing from it. Named
     actions only, so an unrelated background pull does not set the whole
     screen redrawing. */
  const WATCHED = ['product_save', 'product_set_status', 'stock_in', 'stock_adjust',
                   'supplier_save', 'supplier_payment'];
  const offWrote = onApi('wrote', (ev) => {
    if (ev && ev.action && WATCHED.includes(ev.action)) draw().catch(() => {});
  });
  return () => { if (typeof offWrote === 'function') offWrote(); };
}

/* Every category, sub-category and brand this device has seen, so the
   product dialog can offer them back instead of asking for them again.
   Read from the device's own copy, so it costs nothing and is as current
   as the list on screen. */
function knownValues() {
  const cats = new Set(), subs = new Set(), brands = new Set();
  for (const row of localdb.rows('products')) {
    if (row.category) cats.add(String(row.category).trim());
    if (row.sub_category) subs.add(String(row.sub_category).trim());
    if (row.brand) brands.add(String(row.brand).trim());
  }
  const sorted = (set) => [...set].filter(Boolean).sort((a, b) => a.localeCompare(b));
  return { categories: sorted(cats), subCategories: sorted(subs), brands: sorted(brands) };
}

let listSeq = 0;
function withOptions(el_, values, tag) {
  if (!values || !values.length) return el_;
  const id = 'tx-list-' + tag + '-' + (++listSeq);
  const dl = document.createElement('datalist');
  dl.id = id;
  for (const value of values) {
    const opt = document.createElement('option');
    opt.value = value;
    dl.appendChild(opt);
  }
  el_.setAttribute('list', id);
  el_.setAttribute('autocomplete', 'off');
  /* A datalist is found by id anywhere in the document and draws nothing
     of its own, so it goes on the body. Putting it next to the input
     would not work: the input has not been placed yet when this runs.
     The ones from a previous dialog are cleared first so they do not
     pile up over an afternoon of edits. */
  dl.className = 'tx-vals';
  document.body.appendChild(dl);
  return el_;
}

/* ---- an item from its barcode ----
   The bars hold a number, not a name. The server knows many of the names;
   the price is always the shop's own to write. */

/** A number that a maker prints, rather than a word typed quickly. */
const isPack = (code) => /^(\d{8}|\d{12,14})$/.test(String(code || '').trim());

const bare = (v) => String(v || '').trim().toLowerCase().replace(/^0(?=\d{12}$)/, '');

function ownItem(code) {
  const rows = localdb.rows('products') || [];
  return rows.find((x) => x.barcode && bare(x.barcode) === bare(code)) || null;
}

/** What the server knows about a code. Never throws: a name is a help, not a condition. */
async function askName(code) {
  try { return await api.request('barcode_lookup', { code }); }
  catch (err) { return { failed: true }; }
}

/**
 * Scan, check the name, write the price, and on to the next one.
 * With no camera the same dialog takes a barcode gun, or typing.
 */
export async function scanToAdd(onSave) {
  let code = null;
  if (scanSupported()) code = await scanOnce({ title: tr('Scan the new item') });
  else code = await typeCode();
  if (code) addByCode(code, onSave);
}

function typeCode() {
  return new Promise((resolve) => {
    const box = input({ inputmode: 'numeric', autocomplete: 'off', placeholder: tr('Barcode') });
    const { close } = modal({
      title: tr('Scan the new item'), width: '420px',
      body: el('div', {}, [field(tr('Barcode'), box, {
        hint: tr('Scan it with a barcode scanner, or type the number under the bars.') })]),
      onClose: (v) => resolve(v || null),
      actions: [{ label: tr('Cancel'), class: 'btn--ghost' },
                { label: tr('Next'), class: 'btn--primary', onClick: () => { if (box.value.trim()) close(box.value.trim()); } }]
    });
    box.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && box.value.trim()) { ev.preventDefault(); close(box.value.trim()); }
    });
    setTimeout(() => box.focus(), 60);
  });
}

export function addByCode(raw, onSave, { once = false } = {}) {
  const code = String(raw || '').trim();
  const mine = ownItem(code);
  if (mine) {
    toastWarn(tr('{name} is already in your items.', { name: mine.name }));
    productDialog(mine, onSave);
    return;
  }
  productDialog(null, onSave, { code, inHand: once, again: once ? null : () => scanToAdd(onSave) });
}

export function productDialog(existing, onSave, scan = {}) {
  const p = existing || {};
  const name = input({ value: p.name || '', required: true });
  const sku = input({ value: p.sku || '' });
  const barcode = input({ value: p.barcode || scan.code || '' });
  /* Pick what is already in use, or type something new. Asking somebody
     to retype "Stationery" on every product is how a catalogue ends up
     with Stationery, stationery and Stationary all at once, and then no
     grouping works. A datalist is the native control for exactly this:
     it suggests, it does not restrain. */
  /* Clear the lists left by the last dialog before building this one's. */
  for (const stale of document.querySelectorAll('datalist.tx-vals')) stale.remove();
  const known = knownValues();
  const category = withOptions(input({ value: p.category || '' }), known.categories, 'cat');
  const subCategory = withOptions(input({ value: p.sub_category || '' }),
                                  known.subCategories, 'sub');
  const brand = withOptions(input({ value: p.brand || '' }), known.brands, 'brand');
  const unit = select(UNIT_OPTIONS, { value: p.unit || 'pcs' });
  const hsn = input({ value: p.hsn_code || '' });
  const mrp = input({ type: 'number', step: '0.01', class: 'input input--num', value: p.mrp || '' });
  const purchase = input({ type: 'number', step: '0.01', class: 'input input--num',
                           value: p.purchase_price || '' });
  const selling = input({ type: 'number', step: '0.01', class: 'input input--num',
                          value: p.selling_price || '', required: true });
  const gst = select(GST_RATES.map((r) => ({ value: r, label: `${r}%` })),
                     { value: p.gst_rate !== undefined ? p.gst_rate : 0 });
  const cess = input({ type: 'number', step: '0.01', class: 'input input--num',
                       value: p.cess_rate || '' });
  const inclusive = el('input', { type: 'checkbox' });
  inclusive.checked = p.tax_inclusive === true || p.tax_inclusive === 'true'
    || (!existing && settingBool('tax.inclusive_default', false));
  /* Added in the middle of a sale, the pack is on the counter: at nothing
     in stock the bill would refuse the very item it was added for. */
  const opening = input({ type: 'number', step: '0.001', class: 'input input--num',
                          value: existing ? '' : scan.inHand ? '1' : '0' });
  const lowAlert = input({ type: 'number', step: '0.001', class: 'input input--num',
                           value: p.low_stock_alert || '' });
  const notes = textarea({ value: p.notes || '' });
  const tracks = settingBool('stock.track_batches', false);
  const batchNo = input({ value: p.batch_no || '', maxlength: 40 });
  const expiry = input({ type: 'date', value: String(p.expiry_date || '').slice(0, 10) });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const told = el('div', { class: 'banner', role: 'status', style: 'display:none' });
  const say = (text, tone) => {
    told.className = 'banner' + (tone ? ' banner--' + tone : '');
    told.textContent = text; told.style.display = text ? 'block' : 'none';
  };

  /* Fill what is empty, and nothing that somebody has already written. */
  let looked = '';
  async function lookUp(code) {
    if (existing || !isPack(code) || looked === code) return;
    looked = code;
    say(tr('Looking for the name'));
    const got = await askName(code);
    if (barcode.value.trim() !== code) return;
    if (got.product) {
      say(tr('{name} is already in your items.', { name: got.product.name }), 'warn');
      return;
    }
    const g = got.guess || {};
    if (g.found) {
      if (!name.value.trim()) name.value = g.name;
      if (!brand.value.trim() && g.brand) brand.value = g.brand;
      if (g.unit && UNIT_OPTIONS.some((u) => (u.value || u) === g.unit)) unit.value = g.unit;
      if (!hsn.value.trim() && g.hsn_code) hsn.value = g.hsn_code;
      const rate = g.gst_rate === null || g.gst_rate === undefined ? '' : String(g.gst_rate);
      const gave = rate !== '' && gst.value === '0' && [...gst.options].some((o) => o.value === rate);
      if (gave) gst.value = rate;
      say(gave ? tr('Name found. Check the name and the GST, then write your price.')
               : tr('Name found. Check it, then write your price and the GST.'), 'info');
      selling.focus();
    } else {
      say(got.failed || g.busy
        ? tr('The name could not be looked up now. Write it yourself.')
        : tr('Nobody has written this name yet. Write it once, and it is there next time.'));
      if (!name.value.trim()) name.focus();
    }
  }
  barcode.addEventListener('change', () => lookUp(barcode.value.trim()));
  const camBtn = scanSupported() ? el('button', {
    class: 'btn btn--icon', type: 'button', 'aria-label': tr('Scan a barcode'), title: tr('Scan a barcode'),
    onClick: async () => {
      const code = await scanOnce({ title: tr('Scan a barcode') });
      if (code) { barcode.value = code; lookUp(code); }
    }
  }, [icon('camera', 18)]) : null;

  const F = {
    name: field(tr('Product name'), name),
    sku: field(tr('SKU'), sku),
    barcode: field(tr('Barcode'), camBtn ? el('div', { class: 'with-btn' }, [barcode, camBtn]) : barcode),
    unit: field(tr('Unit'), unit),
    category: field(tr('Category'), category), sub: field(tr('Sub-category'), subCategory),
    brand: field(tr('Brand'), brand), hsn: field(tr('HSN / SAC'), hsn),
    mrp: field(tr('MRP'), mrp), purchase: field(tr('Purchase rate'), purchase),
    selling: field(tr('Selling rate'), selling),
    gst: field(tr('GST'), gst), cess: field(tr('Cess %'), cess),
    opening: existing ? el('span') : field(tr('Opening stock'), opening),
    low: field(tr('Low stock alert'), lowAlert, { hint: tr('Warn at this level or below') }),
    notes: field(tr('Notes'), notes)
  };
  const taxIn = el('label', { class: 'check' }, [
    inclusive, el('span', { text: tr('Rate already includes GST (tax-inclusive)') })
  ]);
  const batchRow = tracks ? el('div', { class: 'field-row' }, [
    field(tr('Batch number'), batchNo),
    field(tr('Expiry date'), expiry, { hint: tr('Both print on the bill. Stock in changes them to the new batch.') })
  ]) : null;
  const row = (list, cls = '') => el('div', { class: 'field-row' + cls }, list);

  /* Scanning a carton, only what differs from pack to pack is asked: the
     price, the tax and how many. The rest is one tap away. */
  const more = scan.code ? el('details', { class: 'more-fields' }, [
    el('summary', { text: tr('More details') })
  ]) : null;
  const body = more ? el('div', {}, [
    error, told, F.name,
    el('div', { class: 'pair' }, [F.selling, F.mrp, F.purchase, F.opening]),
    F.gst, taxIn, batchRow, more
  ]) : el('div', {}, [
    error, told, F.name,
    row([F.sku, F.barcode, F.unit]),
    row([F.category, F.sub, F.brand]),
    row([F.hsn]),
    row([F.mrp, F.purchase, F.selling]),
    row([F.gst, F.cess]),
    taxIn,
    row([F.opening, F.low], ' mt-3'),
    batchRow,
    F.notes
  ]);
  if (more) {
    appendAll(more, [
      row([F.barcode, F.unit, F.sku]), row([F.category, F.sub, F.brand]),
      row([F.hsn, F.cess, F.low]), F.notes
    ]);
  }

  const actions = [{ label: tr('Cancel'), class: 'btn--ghost' }];

  if (existing && can('product_set_status')) {
    const isOn = !(p.is_active === false || p.is_active === 'false');
    actions.push({
      label: isOn ? tr('Disable') : tr('Enable'), class: 'btn--ghost',
      onClick: async (close) => {
        try {
          const sres = await api.request('product_set_status', {
            product_id: p.product_id, is_active: !isOn, reason: tr('Toggled from the catalogue')
          });
          /* On the device at once, so the row changes under the hand that
             pressed the button rather than on the next page reload. */
          try {
            const row = (sres && sres.product) || Object.assign({}, p, { is_active: !isOn });
            await localdb.upsert('products', row, 'product_id');
          } catch (e) { /* the pull behind this will carry it */ }
          toastOk(isOn ? tr('Product disabled.') : tr('Product enabled.'));
          close(true); onSave();
        } catch (err) { toastErr(err.message); }
      }
    });
  }

  const save = async (close, after) => {
      if (!name.value.trim()) { showErr(error, tr('Enter a name.')); return; }
      if (!selling.value) { showErr(error, tr('Enter a selling rate.')); return; }
      const payload = {
        product_id: p.product_id || '',
        name: name.value.trim(), sku: sku.value.trim(), barcode: barcode.value.trim(),
        category: category.value.trim(), sub_category: subCategory.value.trim(),
        brand: brand.value.trim(),
        unit: unit.value, hsn_code: hsn.value.trim(),
        mrp: Number(mrp.value) || 0,
        purchase_price: Number(purchase.value) || 0,
        selling_price: Number(selling.value) || 0,
        gst_rate: Number(gst.value) || 0,
        cess_rate: Number(cess.value) || 0,
        tax_inclusive: inclusive.checked,
        low_stock_alert: Number(lowAlert.value) || 0,
        notes: notes.value.trim(),
        is_active: true
      };
      if (tracks) {
        payload.batch_no = batchNo.value.trim();
        payload.expiry_date = expiry.value;
      }
      if (!existing) payload.opening_stock = Number(opening.value) || 0;
      try {
        const res = await api.request('product_save', payload);
        /* Put the row on the device before the screen redraws, so it is
           simply there. Waiting for the catch-up pull to come back is what
           made adding a product feel like it had not worked. */
        if (res && res.product) {
          try { await localdb.upsert('products', res.product, 'product_id'); } catch (e) { /* the pull will carry it */ }
        }
        const savedId = (res && res.product && res.product.product_id) || p.product_id;
        if (savedId && (pendingPhoto || photoCleared)) {
          try {
            if (pendingPhoto) {
              await api.request('photo_save', { product_id: savedId,
                                                data: pendingPhoto.data, mime: pendingPhoto.mime });
              await photos.adopt(savedId, pendingPhoto);
            } else {
              await photos.remove(savedId);
            }
          } catch (err) {
            /* The product itself is saved; say what did not happen rather
               than letting a failed picture look like a failed save. */
            toastErr(tr('Saved, but the picture did not: {why}', { why: err.message }));
          }
        }
        toastOk(existing ? tr('Product updated.') : tr('Product added.'));
        close(true); onSave(res && res.product);
        if (after) after();
      } catch (err) { showErr(error, err.message); }
  };
  if (scan.again) {
    actions.push({ label: tr('Save'), class: '', onClick: (close) => save(close) });
    actions.push({ label: tr('Save and scan next'), class: 'btn--primary', onClick: (close) => save(close, scan.again) });
  } else {
    actions.push({ label: tr('Save'), class: 'btn--primary', onClick: (close) => save(close) });
  }

  /* The picture. Chosen here, shrunk on this device, and only then sent -
     a camera photo is two or three megabytes and has no business
     travelling or being stored at that size. For a product that does not
     exist yet the file is held until the save has given it an id. */
  let pendingPhoto = null;
  let photoCleared = false;
  const picker = el('input', { type: 'file', accept: 'image/*', style: 'display:none' });
  const shot = el('img', { class: 'photo-pick__img', alt: '' });
  const empty = el('div', { class: 'photo-pick__empty' }, [icon('image', 22)]);
  const sizeNote = el('p', { class: 'photo-pick__note' });

  function showPhoto(src, note) {
    if (src) { shot.src = src; shot.style.display = 'block'; empty.style.display = 'none'; }
    else { shot.removeAttribute('src'); shot.style.display = 'none'; empty.style.display = 'flex'; }
    sizeNote.textContent = note || '';
    removeBtn.style.display = src ? '' : 'none';
    pickBtn.textContent = src ? tr('Change picture') : tr('Add a picture');
  }

  const pickBtn = el('button', { class: 'btn btn--sm', type: 'button',
                                 onClick: () => picker.click() });
  const removeBtn = el('button', {
    class: 'btn btn--sm btn--ghost', type: 'button', text: tr('Remove'),
    onClick: () => { pendingPhoto = null; photoCleared = true; showPhoto(null); }
  });

  picker.addEventListener('change', async () => {
    const file = picker.files && picker.files[0];
    picker.value = '';
    if (!file) return;
    try {
      const small = await photos.shrink(file);
      pendingPhoto = small;
      photoCleared = false;
      showPhoto('data:' + small.mime + ';base64,' + small.data,
                tr('{kb} KB after shrinking', { kb: Math.max(1, Math.round(small.bytes / 1024)) }));
    } catch (err) { toastErr(err.message); }
  });

  appendAll(more || body, [
    el('div', { class: 'photo-pick' }, [
      el('div', { class: 'photo-pick__frame' }, [shot, empty]),
      el('div', { class: 'photo-pick__side' }, [
        el('p', { class: 'photo-pick__title', text: tr('Picture') }),
        el('p', { class: 'photo-pick__help',
                  text: tr('Helps anyone find this on the billing screen. Shrunk on this phone before it is sent.') }),
        el('div', { class: 'btn-row' }, [pickBtn, removeBtn]),
        sizeNote, picker
      ])
    ])
  ]);

  showPhoto(existing ? photos.photoFor(p.product_id) : null);

  modal({ title: existing ? 'Product edit' : tr('New product'), body, width: '680px', actions });
  if (scan.code) lookUp(scan.code);
}

function showErr(node, message) {
  node.textContent = message;
  node.style.display = message ? 'block' : 'none';
}

function stockInDialog(onSave) {
  const rows = [];
  const tracks = settingBool('stock.track_batches', false);
  const rowsBox = el('div', { class: 'stack--tight' });
  const supplier = select([{ value: '', label: tr('Supplier (optional)') }]);
  const paid = input({ type: 'number', step: '0.01', class: 'input input--num', value: '' });
  const notes = input({ placeholder: tr('Bill no or note') });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const totalBox = el('div', { class: 'total-row total-row--grand' });

  api.tryRequest('suppliers_list', {}).then((data) => {
    for (const s of list(data, 'suppliers')) {
      supplier.appendChild(el('option', { value: s.supplier_id }, s.name));
    }
  });

  let products = [];
  api.tryRequest('products_list', { limit: 500 }).then((data) => {
    products = list(data, 'products');
    addRow();
  });

  function recalc() {
    const total = rows.reduce((sum, r) =>
      sum + (Number(r.qty.value) || 0) * (Number(r.rate.value) || 0), 0);
    appendAll(clear(totalBox), [
      el('span', { text: tr('Total') }), el('span', { text: money(round2(total)) })]);
  }

  function addRow() {
    const productSel = select(
      [{ value: '', label: tr('Choose a product') }]
        .concat(products.map((p) => ({ value: p.product_id, label: p.name }))));
    const qtyIn = input({ type: 'number', step: '0.001', class: 'input input--num',
                          placeholder: tr('Qty') });
    const rateIn = input({ type: 'number', step: '0.01', class: 'input input--num',
                           placeholder: tr('Rate') });
    productSel.addEventListener('change', () => {
      const p = products.find((x) => x.product_id === productSel.value);
      if (p && !rateIn.value) rateIn.value = String(p.purchase_price || '');
    });
    [qtyIn, rateIn].forEach((n) => n.addEventListener('input', recalc));

    const batchIn = input({ placeholder: tr('Batch number'), maxlength: 40 });
    const expiryIn = input({ type: 'date', title: tr('Expiry date'), 'aria-label': tr('Expiry date') });

    const entry = { product: productSel, qty: qtyIn, rate: rateIn, batch: batchIn, expiry: expiryIn };
    rows.push(entry);
    const node = el('div', { class: 'row row--tight' }, [
      el('div', { style: 'flex:2 1 200px' }, [productSel]),
      el('div', { style: 'flex:0 0 90px' }, [qtyIn]),
      el('div', { style: 'flex:0 0 110px' }, [rateIn]),
      tracks ? el('div', { style: 'flex:1 1 120px' }, [batchIn]) : null,
      tracks ? el('label', { class: 'faint', style: 'flex:1 1 150px' }, [tr('Expiry date'), expiryIn]) : null,
      el('button', { class: 'btn btn--quiet btn--sm', text: '\u00D7', type: 'button',
                     onClick: () => {
                       const i = rows.indexOf(entry);
                       if (i > -1) rows.splice(i, 1);
                       node.remove(); recalc();
                     } })
    ]);
    rowsBox.appendChild(node);
  }

  const body = el('div', {}, [
    error,
    field(tr('Supplier'), supplier),
    el('p', { class: 'field__label', text: tr('Items') }),
    rowsBox,
    el('button', { class: 'btn btn--sm mt-3', type: 'button', text: tr('+ Another item'),
                   onClick: addRow }),
    totalBox,
    el('div', { class: 'field-row mt-3' }, [
      field(tr('Paid amount'), paid, { hint: tr('The rest goes to the supplier\'s account') }),
      field(tr('Note'), notes)
    ])
  ]);

  modal({
    title: tr('Stock in (purchase)'), body, width: '640px',
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          const items = rows
            .filter((r) => r.product.value && Number(r.qty.value) > 0)
            .map((r) => ({
              product_id: r.product.value,
              qty: Number(r.qty.value),
              rate: Number(r.rate.value) || 0,
              batch_no: tracks ? r.batch.value.trim() : '',
              expiry_date: tracks ? r.expiry.value : ''
            }));
          if (!items.length) { showErr(error, tr('Add at least one item.')); return; }
          try {
            await api.request('stock_in', {
              supplier_id: supplier.value,
              items,
              amount_paid: Number(paid.value) || 0,
              notes: notes.value.trim()
            });
            toastOk(tr('Stock added.'));
            close(true); onSave();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

function supplierDialog(existing, onSave) {
  const s = existing || {};
  const name = input({ value: s.name || '' });
  const mobile = input({ type: 'tel', value: s.mobile || '' });
  const email = input({ type: 'email', value: s.email || '' });
  const gstin = input({ value: s.gstin || '', style: 'text-transform:uppercase' });
  const stateCode = select([{ value: '', label: tr('State') }].concat(STATE_OPTIONS),
                           { value: s.state_code || '' });
  const city = input({ value: s.city || '' });
  const address = input({ value: s.address || '' });
  const opening = input({ type: 'number', step: '0.01', class: 'input input--num',
                          value: existing ? '' : '0' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: existing ? 'Supplier edit' : tr('New supplier'),
    width: '560px',
    body: el('div', {}, [
      error,
      field(tr('Name'), name),
      el('div', { class: 'field-row' }, [field(tr('Mobile'), mobile), field(tr('Email'), email)]),
      el('div', { class: 'field-row' }, [field(tr('GSTIN'), gstin), field(tr('State'), stateCode)]),
      el('div', { class: 'field-row' }, [field(tr('City'), city), field(tr('Address'), address)]),
      existing ? el('span') : field(tr('Opening balance'), opening,
                                    { hint: tr('Money already owed') })
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          if (!name.value.trim()) { showErr(error, tr('Enter a name.')); return; }
          if (!mobile.value.trim()) {
            showErr(error, tr('A mobile number is needed. It is how this customer is told apart from another of the same name.'));
            mobile.focus();
            return;
          }
          const mob = normalizeMobile(mobile.value);
          if (!mob) { showErr(error, tr('That mobile does not look right.')); mobile.focus(); return; }
          try {
            const sres = await api.request('supplier_save', {
              supplier_id: s.supplier_id || '',
              name: name.value.trim(), mobile: mob, email: email.value.trim(),
              gstin: gstin.value.trim().toUpperCase(), state_code: stateCode.value,
              city: city.value.trim(), address: address.value.trim(),
              opening_balance: existing ? undefined : (Number(opening.value) || 0),
              is_active: true
            });
            if (sres && sres.supplier) {
              try { await localdb.upsert('suppliers', sres.supplier, 'supplier_id'); } catch (e) { /* the pull will carry it */ }
            }
            toastOk(tr('Supplier saved.'));
            close(true); onSave();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

/* ======================================================================
 * Customers & khata
 * ==================================================================== */

async function renderCustomers(mount, params, ctx) {
  const search = input({ placeholder: tr('Name or mobile') });
  const duesOnly = el('input', { type: 'checkbox' });
  duesOnly.checked = params.dues === '1';
  const body = el('div', { class: 'mt-4' });
  const stats = el('div', { class: 'grid grid--stats mb-3' });

  function draw() {
    /* Filtered on the device, so typing a name is instant instead of a
       round trip per keystroke. */
    if (!localdb.has('customers')) clear(body).appendChild(spinner());
    const paint = () => {
      const term = search.value.trim().toLowerCase();
      const rows = localdb.rows('customers').filter((c) => {
        if (duesOnly.checked && !(Number(c.balance_due) > 0)) return false;
        if (!term) return true;
        return String(c.name || '').toLowerCase().includes(term)
            || String(c.mobile || '').includes(term)
            || String(c.city || '').toLowerCase().includes(term)
            || String(c.gstin || '').toLowerCase().includes(term);
      });
      const totalDue = rows.reduce((sum, c) => sum + (Number(c.balance_due) || 0), 0);

      appendAll(clear(stats), [
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Customers') }),
          el('p', { class: 'stat__value', text: String(rows.length) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Total credit') }),
          el('p', { class: 'stat__value', text: money(totalDue) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('With dues') }),
          el('p', { class: 'stat__value',
                    text: String(rows.filter((c) => Number(c.balance_due) > 0).length) })
        ])
      ]);

      clear(body).appendChild(table([
        { label: tr('Name'), key: 'name', class: 'is-strong' },
        { label: tr('Mobile'), get: (c) => prettyMobile(c.mobile) },
        { label: tr('City'), get: (c) => c.city || '\u2014' },
        { label: tr('GSTIN'), get: (c) => c.gstin || '\u2014' },
        { label: tr('Business'), get: (c) => money(c.total_business), align: 'right' },
        { label: tr('Credit'), align: 'right', get: (c) => {
            const due = Number(c.balance_due) || 0;
            return due > 0 ? badge(money(due), 'warn') : money(0);
          } }
      ], rows, {
        empty: tr('No customers found.'),
        rowClick: (c) => customerSheet(c, draw)
      }));
    };

    paint();
  }

  search.addEventListener('input', debounce(draw, 120));
  duesOnly.addEventListener('change', draw);

  ctx.setActions([
    can('customer_save') ? el('button', {
      class: 'btn btn--sm btn--primary', onClick: () => customerDialog(null, draw)
    }, [icon('plus', 15), tr('New customer')]) : null
  ]);

  appendAll(clear(mount), [
    el('div', { class: 'card' }, [
      el('div', { class: 'row' }, [
        el('div', { style: 'flex:1 1 280px' }, [field(tr('Search'), search)]),
        el('label', { class: 'check' }, [duesOnly, el('span', { text: tr('Only with dues') })])
      ])
    ]),
    stats, body
  ]);
  draw();
}

async function customerSheet(customer, onChange) {
  const body = el('div', {}, [spinner()]);
  const dialog = modal({ title: customer.name, body, width: '760px' });

  try {
    const data = await api.request('khata_statement', { customer_id: customer.customer_id });
    /* This asked for 'entries'. The server has never sent a field by that
       name, so the statement under every customer was blank from the day
       it shipped - which is also why nobody could see that payments were
       not being recorded at all. */
    const entries = list(data, 'ledger');
    const due = Number((data && data.balance_due) !== undefined
      ? data.balance_due : customer.balance_due) || 0;

    appendAll(clear(body), [
      el('div', { class: 'grid grid--stats mb-3' }, [
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Credit outstanding') }),
          el('p', { class: 'stat__value', text: money(due) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Credit limit') }),
          el('p', { class: 'stat__value', text: money(customer.credit_limit) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Total business') }),
          el('p', { class: 'stat__value', text: money(customer.total_business) })
        ])
      ]),
      el('div', { class: 'btn-row mb-3' }, [
        can('khata_payment') && due > 0 ? el('button', {
          class: 'btn btn--primary btn--sm', text: tr('Take payment'),
          onClick: () => paymentDialog(customer, due, () => { dialog.close(true); onChange(); })
        }) : null,
        /* A customer who asks to see their hisaab wants to take it away
           with them, which until now meant a photograph of a screen. */
        el('button', {
          class: 'btn btn--sm',
          onClick: () => printNode(dialog.content,
            tr('Statement \u00b7 {name}', { name: customer.name }))
        }, [icon('print', 15), tr('Print the statement')]),
        can('customer_save') ? el('button', {
          class: 'btn btn--sm', text: tr('Edit'),
          onClick: () => { dialog.close(null); customerDialog(customer, onChange); }
        }) : null
      ]),
      ledgerTable(entries)
    ]);
  } catch (err) {
    clear(body).appendChild(emptyState(tr('Could not load the statement.'), err.message));
  }
}

/* A running account reads the same whichever way the money went: what was
   taken on, what was handed over, and what is left after each line. */
function ledgerTable(entries) {
  return table([
    { label: tr('Date'), get: (e) => fmtDateTime(e.at) },
    { label: tr('Type'), get: (e) => badge(
        e.kind === 'PAYMENT' ? tr('Payment') : (e.kind === 'PURCHASE' ? tr('Purchase') : tr('Bill')),
        e.kind === 'PAYMENT' ? 'ok' : 'warn') },
    { label: tr('Ref'), get: (e) => e.ref || '\u2014' },
    { label: tr('Note'), get: (e) => e.note || '' },
    { label: tr('Owed'), get: (e) => e.kind === 'PAYMENT' ? '' : money(e.amount), align: 'right' },
    { label: tr('Paid'), get: (e) => e.kind === 'PAYMENT' ? money(e.amount) : '', align: 'right' },
    { label: tr('Balance'), get: (e) => money(e.balance), align: 'right', class: 'is-strong' }
  ], entries, { empty: tr('Nothing on this account yet.') });
}

/* What a supplier has sent, what has been paid, and what is still owed.
   Until this existed the balance only ever grew: there was no screen, and
   no action on the server, for paying any of it off. */
async function supplierSheet(supplier, onChange) {
  const body = el('div', {}, [spinner()]);
  const dialog = modal({ title: supplier.name, body, width: '760px' });
  try {
    const data = await api.request('supplier_statement', { supplier_id: supplier.supplier_id });
    const due = Number(data && data.balance_due) || 0;
    appendAll(clear(body), [
      el('div', { class: 'grid grid--stats mb-3' }, [
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Still owed') }),
          el('p', { class: 'stat__value', text: money(due) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Bought from them') }),
          el('p', { class: 'stat__value', text: money(data && data.total_purchases) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Opening balance') }),
          el('p', { class: 'stat__value', text: money(data && data.opening_balance) })
        ])
      ]),
      el('div', { class: 'btn-row mb-3' }, [
        can('supplier_payment') && due > 0 ? el('button', {
          class: 'btn btn--primary btn--sm', text: tr('Pay this supplier'),
          onClick: () => supplierPaymentDialog(supplier, due,
            () => { dialog.close(true); onChange(); })
        }) : null,
        el('button', {
          class: 'btn btn--sm',
          onClick: () => printNode(dialog.content,
            tr('Statement \u00b7 {name}', { name: supplier.name }))
        }, [icon('print', 15), tr('Print the statement')]),
        can('supplier_save') ? el('button', {
          class: 'btn btn--sm', text: tr('Edit'),
          onClick: () => { dialog.close(null); supplierDialog(supplier, onChange); }
        }) : null
      ]),
      ledgerTable(list(data, 'ledger'))
    ]);
  } catch (err) {
    clear(body).appendChild(el('div', { class: 'banner banner--err', text: err.message }));
  }
}

function supplierPaymentDialog(supplier, due, onDone) {
  const amount = input({ type: 'number', step: '0.01', class: 'input input--num input--big',
                         value: String(due) });
  const mode = select([
    { value: 'CASH', label: tr('Cash') },
    { value: 'UPI', label: tr('UPI') },
    { value: 'BANK', label: tr('Bank transfer') },
    { value: 'CARD', label: tr('Card') }
  ]);
  const notes = input({ value: '' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: tr('Pay \u00b7 {name}', { name: supplier.name }), width: '420px',
    body: el('div', {}, [
      error,
      el('p', { class: 'modal__text', text: tr('Still owed: {amount}', { amount: money(due) }) }),
      field(tr('Amount'), amount), field(tr('Mode'), mode), field(tr('Note'), notes)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save payment'), class: 'btn--primary', onClick: async (close) => {
          const amt = Number(amount.value);
          if (!Number.isFinite(amt) || amt <= 0) { showErr(error, tr('Enter an amount.')); return; }
          try {
            await api.request('supplier_payment', {
              supplier_id: supplier.supplier_id, amount: round2(amt),
              mode: mode.value, notes: notes.value.trim()
            });
            toastOk(tr('Payment saved.'));
            close(true); onDone();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

function paymentDialog(customer, due, onDone) {
  const amount = input({ type: 'number', step: '0.01', class: 'input input--num input--big',
                         value: String(due) });
  const mode = select([
    { value: 'CASH', label: tr('Cash') },
    { value: 'UPI', label: tr('UPI') },
    { value: 'CARD', label: tr('Card') },
    { value: 'BANK', label: tr('Bank transfer') }
  ]);
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: tr('Payment \u00b7 {name}', { name: customer.name }), width: '420px',
    body: el('div', {}, [
      error,
      el('p', { class: 'modal__text', text: tr('Credit outstanding: {amount}', { amount: money(due) }) }),
      field(tr('Amount'), amount), field(tr('Mode'), mode)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save payment'), class: 'btn--primary', onClick: async (close) => {
          const amt = Number(amount.value);
          if (!Number.isFinite(amt) || amt <= 0) { showErr(error, tr('Enter an amount.')); return; }
          try {
            const res = await api.request('khata_payment', {
              customer_id: customer.customer_id, amount: round2(amt), mode: mode.value
            });
            toastOk(tr('Payment saved.'));
            close(true);
            /* The server has always built this receipt and the screen
               used to drop it. Somebody handing over five thousand
               rupees against a running account expects a slip. */
            if (res && res.receipt) printPaymentReceipt(res.receipt);
            onDone();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

function customerDialog(existing, onSave) {
  const c = existing || {};
  const name = input({ value: c.name || '' });
  /* The server requires this and always has - it is how a customer is
     told apart from another of the same name, and how a reminder ever
     reaches them. The form used to treat it as optional, so adding a
     customer without one failed with a message about a 10-digit number
     and no clue which field it meant. */
  const mobile = input({ type: 'tel', value: c.mobile || '', required: 'required' });
  const email = input({ type: 'email', value: c.email || '' });
  const gstin = input({ value: c.gstin || '', style: 'text-transform:uppercase' });
  const stateCode = select([{ value: '', label: tr('State') }].concat(STATE_OPTIONS),
                           { value: c.state_code || '' });
  const address = input({ value: c.address || '' });
  const creditLimit = input({ type: 'number', step: '0.01', class: 'input input--num',
                              value: c.credit_limit || '' });
  const openingDue = input({ type: 'number', step: '0.01', class: 'input input--num',
                             value: existing ? '' : '0' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  gstin.addEventListener('blur', () => {
    const v = gstin.value.trim().toUpperCase();
    gstin.value = v;
    if (/^\d{2}/.test(v) && !stateCode.value) stateCode.value = v.slice(0, 2);
  });

  modal({
    title: existing ? tr('Edit customer') : tr('New customer'), width: '560px',
    body: el('div', {}, [
      error,
      field(tr('Name'), name),
      el('div', { class: 'field-row' }, [field(tr('Mobile'), mobile), field(tr('Email'), email)]),
      el('div', { class: 'field-row' }, [
        field(tr('GSTIN'), gstin, { hint: tr('For B2B invoices') }),
        field(tr('State'), stateCode, { hint: tr('Another state means IGST applies') })
      ]),
      field(tr('Address'), address),
      el('div', { class: 'field-row' }, [
        field(tr('Credit limit'), creditLimit, { hint: tr('Block credit above this') }),
        existing ? el('span') : field(tr('Opening due'), openingDue)
      ])
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          if (!name.value.trim()) { showErr(error, tr('Enter a name.')); return; }
          if (!mobile.value.trim()) {
            showErr(error, tr('A mobile number is needed. It is how this customer is told apart from another of the same name.'));
            mobile.focus();
            return;
          }
          const mob = normalizeMobile(mobile.value);
          if (!mob) { showErr(error, tr('That mobile does not look right.')); mobile.focus(); return; }
          try {
            await api.request('customer_save', {
              customer_id: c.customer_id || '',
              name: name.value.trim(), mobile: mob, email: email.value.trim(),
              gstin: gstin.value.trim().toUpperCase(), state_code: stateCode.value,
              address: address.value.trim(),
              credit_limit: Number(creditLimit.value) || 0,
              opening_due: existing ? undefined : (Number(openingDue.value) || 0),
              is_active: true
            });
            toastOk(tr('Customer saved.'));
            close(true); onSave();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

/* ======================================================================
 * Register
 * ==================================================================== */

export function install() {
  /* The title is a key, not a sentence: app.js puts it through the
     translator when it draws the header. Wrapping it here would hand
     tr() a function and print one. */
  registerView('PRODUCTS', {
    title: 'Products & Stock', guard: 'products_list', render: renderProducts
  });
  registerView('CUSTOMERS', {
    title: 'Customers & Credit', guard: 'customers_list', render: renderCustomers
  });
}

export default { install };
