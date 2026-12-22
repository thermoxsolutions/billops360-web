/*************************************************************************
 * BillOps360 - catalog.js
 * -----------------------------------------------------------------------
 * Products + stock + suppliers, aur Customers + khata (udhaar).
 *************************************************************************/

import { api } from './api.js';
import { registerView, shortcut } from './app.js';
import { can, setting } from './store.js';
import {
  el, clear, input, select, textarea, field, table, money, qty as fmtQty,
  badge, toastOk, toastErr, modal, emptyState, spinner, debounce, round2,
  normalizeMobile, prettyMobile, fmtDateTime, todayStr, download
} from './core.js';
import { icon } from './icons.js';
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

  const search = input({ placeholder: 'Naam, SKU ya barcode' });
  const showInactive = el('input', { type: 'checkbox' });
  const body = el('div', { class: 'mt-4' });

  const tabsRow = el('div', { class: 'tabs' }, [
    mkTab('products', 'Products'),
    mkTab('lowstock', 'Low stock'),
    mkTab('ledger', 'Stock ledger'),
    mkTab('suppliers', 'Suppliers')
  ]);

  function mkTab(key, label) {
    return el('button', {
      class: `tab${tab === key ? ' is-on' : ''}`, text: label,
      onClick: () => { tab = key; redrawTabs(); draw(); }
    });
  }

  function redrawTabs() {
    clear(tabsRow).append(
      mkTab('products', 'Products'),
      mkTab('lowstock', 'Low stock'),
      mkTab('ledger', 'Stock ledger'),
      mkTab('suppliers', 'Suppliers')
    );
  }

  async function loadProducts() {
    const data = await api.request('products_list', {
      search: search.value.trim(),
      include_inactive: showInactive.checked,
      limit: 500
    });
    products = list(data, 'products');
    return products;
  }

  async function draw() {
    clear(body).appendChild(spinner());
    try {
      if (tab === 'products') await drawProducts();
      else if (tab === 'lowstock') await drawLowStock();
      else if (tab === 'ledger') await drawLedger();
      else await drawSuppliers();
    } catch (err) {
      clear(body).appendChild(emptyState('Load nahi ho paaya.', err.message));
    }
  }

  async function drawProducts() {
    await loadProducts();
    clear(body).appendChild(table([
      { label: 'Name', key: 'name', class: 'is-strong' },
      { label: 'SKU', get: (p) => p.sku || '\u2014' },
      { label: 'Category', get: (p) => p.category || '\u2014' },
      { label: 'HSN', get: (p) => p.hsn_code || '\u2014' },
      { label: 'MRP', get: (p) => money(p.mrp), align: 'right' },
      { label: 'Rate', get: (p) => money(p.selling_price), align: 'right', class: 'is-strong' },
      { label: 'GST', get: (p) => `${Number(p.gst_rate) || 0}%${
          p.tax_inclusive === true || p.tax_inclusive === 'true' ? ' incl' : ''}`, align: 'right' },
      { label: 'Stock', align: 'right', get: (p) => {
          const stock = Number(p.current_stock);
          const low = Number(p.low_stock_alert) || 0;
          if (!Number.isFinite(stock)) return '\u2014';
          const node = el('span', { text: `${fmtQty(stock)} ${p.unit || ''}` });
          if (stock <= 0) node.className = 'strong';
          return stock <= 0 ? badge('Khatam', 'err')
               : (low && stock <= low ? badge(`${fmtQty(stock)} ${p.unit || ''}`, 'warn') : node);
        } },
      { label: '', get: (p) => p.is_active === false || p.is_active === 'false'
          ? badge('Off', 'err') : '' }
    ], products, {
      empty: 'Abhi koi product nahi hai.',
      rowClick: (p) => productDialog(p, draw)
    }));
  }

  async function drawLowStock() {
    const data = await api.request('low_stock_list', {});
    const rows = list(data, 'products');
    clear(body).appendChild(table([
      { label: 'Name', key: 'name', class: 'is-strong' },
      { label: 'Stock', get: (p) => `${fmtQty(p.current_stock)} ${p.unit || ''}`, align: 'right' },
      { label: 'Alert par', get: (p) => fmtQty(p.low_stock_alert), align: 'right' },
      { label: 'Supplier', get: (p) => p.supplier_name || '\u2014' }
    ], rows, { empty: 'Sab stock theek hai.', rowClick: (p) => productDialog(p, draw) }));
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
      clear(out).appendChild(table([
        { label: 'Date', get: (r) => fmtDateTime(r.created_at) },
        { label: 'Product', get: (r) => r.product_name || r.product_id },
        { label: 'Type', get: (r) => badge(r.entry_type || r.type || '',
            /IN|PURCHASE/i.test(r.entry_type || r.type || '') ? 'ok' : 'warn') },
        { label: 'Qty', get: (r) => fmtQty(r.qty), align: 'right' },
        { label: 'Balance', get: (r) => fmtQty(r.balance_after), align: 'right' },
        { label: 'Ref', get: (r) => r.ref_id || '\u2014' },
        { label: 'Note', get: (r) => r.notes || r.reason || '' }
      ], list(data, 'entries'), { empty: 'Is range mein koi entry nahi.' }));
    }

    [from, to].forEach((n) => n.addEventListener('change', run));
    clear(body).append(
      el('div', { class: 'field-row' }, [field('From', from), field('To', to)]), out);
    await run();
  }

  async function drawSuppliers() {
    const data = await api.request('suppliers_list', {});
    clear(body).appendChild(table([
      { label: 'Name', key: 'name', class: 'is-strong' },
      { label: 'Mobile', get: (s) => prettyMobile(s.mobile) },
      { label: 'City', get: (s) => s.city || '\u2014' },
      { label: 'GSTIN', get: (s) => s.gstin || '\u2014' },
      { label: 'Balance', get: (s) => money(s.balance_due || s.opening_balance),
        align: 'right' }
    ], list(data, 'suppliers'), {
      empty: 'Koi supplier nahi.',
      rowClick: (s) => supplierDialog(s, draw)
    }));
  }

  search.addEventListener('input', debounce(() => { if (tab === 'products') draw(); }, 280));
  showInactive.addEventListener('change', () => { if (tab === 'products') draw(); });

  ctx.setActions([
    can('stock_in') ? el('button', {
      class: 'btn btn--sm', onClick: () => stockInDialog(draw)
    }, [icon('download', 15), 'Stock in']) : null,
    can('product_save') ? el('button', {
      class: 'btn btn--sm btn--primary', onClick: () => productDialog(null, draw)
    }, [icon('plus', 15), 'Naya product']) : null
  ]);

  shortcut('alt+n', () => { if (can('product_save')) productDialog(null, draw); }, 'Naya product');

  clear(mount).append(
    el('div', { class: 'card' }, [
      el('div', { class: 'row' }, [
        el('div', { style: 'flex:1 1 280px' }, [field('Search', search)]),
        el('label', { class: 'check' }, [showInactive, el('span', { text: 'Band products bhi' })])
      ])
    ]),
    tabsRow, body
  );
  await draw();
}

function productDialog(existing, onSave) {
  const p = existing || {};
  const name = input({ value: p.name || '', required: true });
  const sku = input({ value: p.sku || '' });
  const barcode = input({ value: p.barcode || '' });
  const category = input({ value: p.category || '' });
  const brand = input({ value: p.brand || '' });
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
    || (!existing && String(setting('tax.price_includes_tax', 'false')) === 'true');
  const opening = input({ type: 'number', step: '0.001', class: 'input input--num',
                          value: existing ? '' : '0' });
  const lowAlert = input({ type: 'number', step: '0.001', class: 'input input--num',
                           value: p.low_stock_alert || '' });
  const notes = textarea({ value: p.notes || '' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  const body = el('div', {}, [
    error,
    field('Product ka naam', name),
    el('div', { class: 'field-row' }, [
      field('SKU', sku), field('Barcode', barcode), field('Unit', unit)
    ]),
    el('div', { class: 'field-row' }, [
      field('Category', category), field('Brand', brand), field('HSN / SAC', hsn)
    ]),
    el('div', { class: 'field-row' }, [
      field('MRP', mrp), field('Purchase rate', purchase), field('Selling rate', selling)
    ]),
    el('div', { class: 'field-row' }, [
      field('GST', gst), field('Cess %', cess)
    ]),
    el('label', { class: 'check' }, [
      inclusive, el('span', { text: 'Rate mein GST already shaamil hai (tax-inclusive)' })
    ]),
    el('div', { class: 'field-row mt-3' }, [
      existing ? el('span') : field('Opening stock', opening),
      field('Low stock alert', lowAlert, { hint: 'Itna ya kam hone par warning' })
    ]),
    field('Notes', notes)
  ]);

  const actions = [{ label: 'Cancel', class: 'btn--ghost' }];

  if (existing && can('product_set_status')) {
    const isOn = !(p.is_active === false || p.is_active === 'false');
    actions.push({
      label: isOn ? 'Band kijiye' : 'Chalu kijiye', class: 'btn--ghost',
      onClick: async (close) => {
        try {
          await api.request('product_set_status', {
            product_id: p.product_id, is_active: !isOn, reason: 'Catalog se toggle'
          });
          toastOk(isOn ? 'Product band ho gaya.' : 'Product chalu ho gaya.');
          close(true); onSave();
        } catch (err) { toastErr(err.message); }
      }
    });
  }

  actions.push({
    label: 'Save', class: 'btn--primary',
    onClick: async (close) => {
      if (!name.value.trim()) { showErr(error, 'Naam daaliye.'); return; }
      if (!selling.value) { showErr(error, 'Selling rate daaliye.'); return; }
      const payload = {
        product_id: p.product_id || '',
        name: name.value.trim(), sku: sku.value.trim(), barcode: barcode.value.trim(),
        category: category.value.trim(), brand: brand.value.trim(),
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
      if (!existing) payload.opening_stock = Number(opening.value) || 0;
      try {
        await api.request('product_save', payload);
        toastOk(existing ? 'Product update ho gaya.' : 'Product add ho gaya.');
        close(true); onSave();
      } catch (err) { showErr(error, err.message); }
    }
  });

  modal({ title: existing ? 'Product edit' : 'Naya product', body, width: '680px', actions });
}

function showErr(node, message) {
  node.textContent = message;
  node.style.display = message ? 'block' : 'none';
}

function stockInDialog(onSave) {
  const rows = [];
  const rowsBox = el('div', { class: 'stack--tight' });
  const supplier = select([{ value: '', label: 'Supplier (optional)' }]);
  const paid = input({ type: 'number', step: '0.01', class: 'input input--num', value: '' });
  const notes = input({ placeholder: 'Bill no ya note' });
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
    clear(totalBox).append(
      el('span', { text: 'Total' }), el('span', { text: money(round2(total)) }));
  }

  function addRow() {
    const productSel = select(
      [{ value: '', label: 'Product chuniye' }]
        .concat(products.map((p) => ({ value: p.product_id, label: p.name }))));
    const qtyIn = input({ type: 'number', step: '0.001', class: 'input input--num',
                          placeholder: 'Qty' });
    const rateIn = input({ type: 'number', step: '0.01', class: 'input input--num',
                           placeholder: 'Rate' });
    productSel.addEventListener('change', () => {
      const p = products.find((x) => x.product_id === productSel.value);
      if (p && !rateIn.value) rateIn.value = String(p.purchase_price || '');
    });
    [qtyIn, rateIn].forEach((n) => n.addEventListener('input', recalc));

    const entry = { product: productSel, qty: qtyIn, rate: rateIn };
    rows.push(entry);
    const node = el('div', { class: 'row row--tight' }, [
      el('div', { style: 'flex:2 1 200px' }, [productSel]),
      el('div', { style: 'flex:0 0 90px' }, [qtyIn]),
      el('div', { style: 'flex:0 0 110px' }, [rateIn]),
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
    field('Supplier', supplier),
    el('p', { class: 'field__label', text: 'Items' }),
    rowsBox,
    el('button', { class: 'btn btn--sm mt-3', type: 'button', text: '+ Aur item',
                   onClick: addRow }),
    totalBox,
    el('div', { class: 'field-row mt-3' }, [
      field('Paid amount', paid, { hint: 'Baaki supplier ke khate mein jayega' }),
      field('Note', notes)
    ])
  ]);

  modal({
    title: 'Stock in (purchase)', body, width: '640px',
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Save', class: 'btn--primary', onClick: async (close) => {
          const items = rows
            .filter((r) => r.product.value && Number(r.qty.value) > 0)
            .map((r) => ({
              product_id: r.product.value,
              qty: Number(r.qty.value),
              rate: Number(r.rate.value) || 0
            }));
          if (!items.length) { showErr(error, 'Kam se kam ek item daaliye.'); return; }
          try {
            await api.request('stock_in', {
              supplier_id: supplier.value,
              items,
              amount_paid: Number(paid.value) || 0,
              notes: notes.value.trim()
            });
            toastOk('Stock add ho gaya.');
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
  const stateCode = select([{ value: '', label: 'State' }].concat(STATE_OPTIONS),
                           { value: s.state_code || '' });
  const city = input({ value: s.city || '' });
  const address = input({ value: s.address || '' });
  const opening = input({ type: 'number', step: '0.01', class: 'input input--num',
                          value: existing ? '' : '0' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: existing ? 'Supplier edit' : 'Naya supplier',
    width: '560px',
    body: el('div', {}, [
      error,
      field('Naam', name),
      el('div', { class: 'field-row' }, [field('Mobile', mobile), field('Email', email)]),
      el('div', { class: 'field-row' }, [field('GSTIN', gstin), field('State', stateCode)]),
      el('div', { class: 'field-row' }, [field('City', city), field('Address', address)]),
      existing ? el('span') : field('Opening balance', opening,
                                    { hint: 'Jo paisa pehle se dena hai' })
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Save', class: 'btn--primary', onClick: async (close) => {
          if (!name.value.trim()) { showErr(error, 'Naam daaliye.'); return; }
          const mob = mobile.value.trim() ? normalizeMobile(mobile.value) : '';
          if (mobile.value.trim() && !mob) { showErr(error, 'Mobile sahi nahi lag raha.'); return; }
          try {
            await api.request('supplier_save', {
              supplier_id: s.supplier_id || '',
              name: name.value.trim(), mobile: mob, email: email.value.trim(),
              gstin: gstin.value.trim().toUpperCase(), state_code: stateCode.value,
              city: city.value.trim(), address: address.value.trim(),
              opening_balance: existing ? undefined : (Number(opening.value) || 0),
              is_active: true
            });
            toastOk('Supplier save ho gaya.');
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
  const search = input({ placeholder: 'Naam ya mobile' });
  const duesOnly = el('input', { type: 'checkbox' });
  duesOnly.checked = params.dues === '1';
  const body = el('div', { class: 'mt-4' });
  const stats = el('div', { class: 'grid grid--stats mb-3' });

  async function draw() {
    clear(body).appendChild(spinner());
    try {
      const data = await api.request('customers_list', {
        search: search.value.trim(), dues_only: duesOnly.checked, limit: 400
      });
      const rows = list(data, 'customers');
      const totalDue = rows.reduce((sum, c) => sum + (Number(c.balance_due) || 0), 0);

      clear(stats).append(
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: 'Customers' }),
          el('p', { class: 'stat__value', text: String(rows.length) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: 'Kul udhaar' }),
          el('p', { class: 'stat__value', text: money(totalDue) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: 'Udhaar wale' }),
          el('p', { class: 'stat__value',
                    text: String(rows.filter((c) => Number(c.balance_due) > 0).length) })
        ])
      );

      clear(body).appendChild(table([
        { label: 'Naam', key: 'name', class: 'is-strong' },
        { label: 'Mobile', get: (c) => prettyMobile(c.mobile) },
        { label: 'City', get: (c) => c.city || '\u2014' },
        { label: 'GSTIN', get: (c) => c.gstin || '\u2014' },
        { label: 'Business', get: (c) => money(c.total_business), align: 'right' },
        { label: 'Udhaar', align: 'right', get: (c) => {
            const due = Number(c.balance_due) || 0;
            return due > 0 ? badge(money(due), 'warn') : money(0);
          } }
      ], rows, {
        empty: 'Koi customer nahi mila.',
        rowClick: (c) => customerSheet(c, draw)
      }));
    } catch (err) {
      clear(body).appendChild(emptyState('Load nahi ho paaya.', err.message));
    }
  }

  search.addEventListener('input', debounce(draw, 280));
  duesOnly.addEventListener('change', draw);

  ctx.setActions([
    can('customer_save') ? el('button', {
      class: 'btn btn--sm btn--primary', onClick: () => customerDialog(null, draw)
    }, [icon('plus', 15), 'Naya customer']) : null
  ]);

  clear(mount).append(
    el('div', { class: 'card' }, [
      el('div', { class: 'row' }, [
        el('div', { style: 'flex:1 1 280px' }, [field('Search', search)]),
        el('label', { class: 'check' }, [duesOnly, el('span', { text: 'Sirf udhaar wale' })])
      ])
    ]),
    stats, body
  );
  await draw();
}

async function customerSheet(customer, onChange) {
  const body = el('div', {}, [spinner()]);
  const dialog = modal({ title: customer.name, body, width: '760px' });

  try {
    const data = await api.request('khata_statement', { customer_id: customer.customer_id });
    const entries = list(data, 'entries');
    const due = Number((data && data.balance_due) !== undefined
      ? data.balance_due : customer.balance_due) || 0;

    clear(body).append(
      el('div', { class: 'grid grid--stats mb-3' }, [
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: 'Udhaar baaki' }),
          el('p', { class: 'stat__value', text: money(due) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: 'Credit limit' }),
          el('p', { class: 'stat__value', text: money(customer.credit_limit) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: 'Kul business' }),
          el('p', { class: 'stat__value', text: money(customer.total_business) })
        ])
      ]),
      el('div', { class: 'btn-row mb-3' }, [
        can('khata_payment') && due > 0 ? el('button', {
          class: 'btn btn--primary btn--sm', text: 'Payment lijiye',
          onClick: () => paymentDialog(customer, due, () => { dialog.close(true); onChange(); })
        }) : null,
        can('customer_save') ? el('button', {
          class: 'btn btn--sm', text: 'Edit',
          onClick: () => { dialog.close(null); customerDialog(customer, onChange); }
        }) : null
      ]),
      table([
        { label: 'Date', get: (e) => fmtDateTime(e.created_at) },
        { label: 'Type', get: (e) => badge(e.entry_type || e.type || '',
            /PAYMENT|CREDIT_NOTE/i.test(e.entry_type || e.type || '') ? 'ok' : 'warn') },
        { label: 'Ref', get: (e) => e.ref_id || '\u2014' },
        { label: 'Debit', get: (e) => Number(e.debit) ? money(e.debit) : '', align: 'right' },
        { label: 'Credit', get: (e) => Number(e.credit) ? money(e.credit) : '', align: 'right' },
        { label: 'Balance', get: (e) => money(e.balance_after), align: 'right', class: 'is-strong' }
      ], entries, { empty: 'Koi khata entry nahi.' })
    );
  } catch (err) {
    clear(body).appendChild(emptyState('Statement load nahi hua.', err.message));
  }
}

function paymentDialog(customer, due, onDone) {
  const amount = input({ type: 'number', step: '0.01', class: 'input input--num input--big',
                         value: String(due) });
  const mode = select([
    { value: 'CASH', label: 'Cash' },
    { value: 'UPI', label: 'UPI' },
    { value: 'CARD', label: 'Card' },
    { value: 'BANK', label: 'Bank transfer' }
  ]);
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: `Payment \u00B7 ${customer.name}`, width: '420px',
    body: el('div', {}, [
      error,
      el('p', { class: 'modal__text', text: `Baaki udhaar: ${money(due)}` }),
      field('Amount', amount), field('Mode', mode)
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Payment save', class: 'btn--primary', onClick: async (close) => {
          const amt = Number(amount.value);
          if (!Number.isFinite(amt) || amt <= 0) { showErr(error, 'Amount daaliye.'); return; }
          try {
            await api.request('khata_payment', {
              customer_id: customer.customer_id, amount: round2(amt), mode: mode.value
            });
            toastOk('Payment save ho gaya.');
            close(true); onDone();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

function customerDialog(existing, onSave) {
  const c = existing || {};
  const name = input({ value: c.name || '' });
  const mobile = input({ type: 'tel', value: c.mobile || '' });
  const email = input({ type: 'email', value: c.email || '' });
  const gstin = input({ value: c.gstin || '', style: 'text-transform:uppercase' });
  const stateCode = select([{ value: '', label: 'State' }].concat(STATE_OPTIONS),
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
    title: existing ? 'Customer edit' : 'Naya customer', width: '560px',
    body: el('div', {}, [
      error,
      field('Naam', name),
      el('div', { class: 'field-row' }, [field('Mobile', mobile), field('Email', email)]),
      el('div', { class: 'field-row' }, [
        field('GSTIN', gstin, { hint: 'B2B invoice ke liye' }),
        field('State', stateCode, { hint: 'Dusre state ka ho to IGST lagega' })
      ]),
      field('Address', address),
      el('div', { class: 'field-row' }, [
        field('Credit limit', creditLimit, { hint: 'Itne se zyada udhaar par rok' }),
        existing ? el('span') : field('Opening due', openingDue)
      ])
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Save', class: 'btn--primary', onClick: async (close) => {
          if (!name.value.trim()) { showErr(error, 'Naam daaliye.'); return; }
          const mob = mobile.value.trim() ? normalizeMobile(mobile.value) : '';
          if (mobile.value.trim() && !mob) { showErr(error, 'Mobile sahi nahi lag raha.'); return; }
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
            toastOk('Customer save ho gaya.');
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
  registerView('PRODUCTS', {
    title: 'Products & Stock', guard: 'products_list', render: renderProducts
  });
  registerView('CUSTOMERS', {
    title: 'Customers & Khata', guard: 'customers_list', render: renderCustomers
  });
}

export default { install };
