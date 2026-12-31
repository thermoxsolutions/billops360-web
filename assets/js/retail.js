/*************************************************************************
 * TX360 - retail.js
 * -----------------------------------------------------------------------
 * Retail POS (billing screen) aur Bills list.
 *
 * Khaas baatein:
 *  - GST ka hisaab server karta hai; yahan jo dikh raha hai wo preview hai.
 *    Bill banne ke baad server ke numbers hi final mane jaate hain.
 *  - Bill banate waqt idempotency_key jaati hai, isliye net kat jaye to
 *    bhi duplicate bill nahi banta.
 *************************************************************************/

import { api, ApiError } from './api.js';
import { t as tr } from './i18n.js';
import { qrButton } from './payqr.js';
import * as localdb from './localdb.js';
import * as photos from './photos.js';
import { refresh as syncRefresh } from './sync.js';
import { registerView, shortcut } from './app.js';
import {
  can, canWrite, setting, settingBool, settingNum, whyNot, chargesGst, store
} from './store.js';
import {
  appendAll, el, clear, input, select, field, table, money, qty as fmtQty, round2,
  badge, toast, toastOk, toastErr, toastWarn, modal, confirmBox, pinBox,
  emptyState, spinner, debounce, normalizeMobile, prettyMobile,
  fmtDate, fmtDateTime, todayStr, takeFocus, isTouch, download
} from './core.js';
import { icon } from './icons.js';
import { openPrint, DUPLICATE } from './print.js';
import { shareBill } from './share-bill.js';
import { onGun, scanOnce, scanSupported } from './scan.js';
import { addByCode } from './catalog.js';
import { billLines, returnDialog } from './returns.js';
import { stepper, itemTile, applyTillView, viewToggle, cartSheet } from './till.js';
import { staffNames, riderPicker } from './people.js';

/* ======================================================================
 * Cart state
 * ==================================================================== */

const cart = {
  lines: [],
  customer: null,
  billDiscountType: 'NONE',
  billDiscountValue: 0,
  notes: '',
  heldId: '',
  /* Blank means "a plain sale", which is what a shop that never set up
     order types gets. Picking one adds its charges on the server. */
  orderType: '',
  delivery: { address: '', rider: '', mobile: '' }
};

function resetCart() {
  cart.lines = [];
  cart.customer = null;
  cart.billDiscountType = 'NONE';
  cart.billDiscountValue = 0;
  cart.notes = '';
  cart.orderType = '';
  cart.delivery = { address: '', rider: '', mobile: '' };
  cart.heldId = '';
}

/* The payment dialog closes before the server answers, so a refusal has
   to be able to put the sale back exactly as it was rather than leaving
   the cashier to key it in again from the customer's memory. */
let lastSale = null;

function rememberSale() {
  lastSale = JSON.parse(JSON.stringify({
    lines: cart.lines, customer: cart.customer,
    billDiscountType: cart.billDiscountType, billDiscountValue: cart.billDiscountValue,
    notes: cart.notes, orderType: cart.orderType, delivery: cart.delivery
  }));
}

function restoreSale() {
  if (!lastSale) return false;
  Object.assign(cart, JSON.parse(JSON.stringify(lastSale)), { heldId: '' });
  lastSale = null;
  return true;
}

function addToCart(product) {
  const existing = cart.lines.find((l) => l.product_id === product.product_id
                                       && l.discount_type === 'NONE' && !l.price_changed);
  if (existing) {
    existing.qty = round2(existing.qty + 1);
  } else {
    cart.lines.push({
      product_id: product.product_id,
      sku: product.sku || '',
      name: product.name,
      hsn_code: product.hsn_code || '',
      unit: product.unit || 'pcs',
      qty: 1,
      mrp: Number(product.mrp) || 0,
      rate: Number(product.selling_price) || 0,
      tax_inclusive: product.tax_inclusive === true || product.tax_inclusive === 'true',
      gst_rate: Number(product.gst_rate) || 0,
      cess_rate: Number(product.cess_rate) || 0,
      discount_type: 'NONE',
      discount_value: 0,
      source: 'RETAIL',
      _stock: Number(product.current_stock)
    });
  }
}

/* Client-side preview. Server ka computeBill_ hi asli source of truth hai. */
/* What the way of selling adds - the same sums the server does, off the
   same settings, or the customer is asked for one figure and handed a
   bill for another. */
function typeCharges() {
  const type = cart.orderType;
  const packs = type === 'TAKEAWAY' || type === 'DELIVERY';
  return round2((packs ? settingNum('dining.packaging_charge', 0) : 0)
              + (type === 'DELIVERY' ? settingNum('dining.delivery_charge', 0) : 0));
}

function previewTotals() {
  const gst = chargesGst();
  let gross = 0;
  let itemDisc = 0;
  let taxable = 0;
  let tax = 0;

  for (const line of cart.lines) {
    const lineGross = round2(line.qty * line.rate);
    let disc = 0;
    if (line.discount_type === 'PCT') disc = round2(lineGross * line.discount_value / 100);
    else if (line.discount_type === 'AMT') disc = Math.min(round2(line.discount_value), lineGross);
    gross = round2(gross + lineGross);
    itemDisc = round2(itemDisc + disc);

    const net = round2(lineGross - disc);
    const rate = gst ? Number(line.gst_rate) + Number(line.cess_rate || 0) : 0;
    const base = line.tax_inclusive && rate > 0 ? round2(net * 100 / (100 + rate)) : net;
    taxable = round2(taxable + base);
    tax = round2(tax + (line.tax_inclusive ? round2(net - base) : round2(base * rate / 100)));
  }

  let billDisc = 0;
  const afterItems = round2(gross - itemDisc);
  if (cart.billDiscountType === 'PCT') billDisc = round2(afterItems * cart.billDiscountValue / 100);
  else if (cart.billDiscountType === 'AMT') billDisc = Math.min(round2(cart.billDiscountValue), afterItems);

  /* Bill discount pro-rata lagta hai, isliye tax usi ratio mein ghat-ta hai. */
  const ratio = afterItems > 0 ? (afterItems - billDisc) / afterItems : 1;
  taxable = round2(taxable * ratio);
  tax = round2(tax * ratio);

  const charges = cart.lines.length ? typeCharges() : 0;
  const beforeRound = round2(taxable + tax + charges);
  const net = settingBool('tax.round_off', true) ? Math.round(beforeRound) : beforeRound;

  return {
    gross, itemDisc, billDisc, taxable, tax, charges,
    roundOff: round2(net - beforeRound),
    net: round2(net),
    count: cart.lines.length,
    units: round2(cart.lines.reduce((sum, l) => sum + Number(l.qty), 0))
  };
}

/* ======================================================================
 * POS view
 * ==================================================================== */

/* Who may type over a price at the counter. The shop decides, in Bill
   settings; the server holds everyone to the same answer. */
function mayChangePrice() {
  const who = String(setting('invoice.price_change', 'OFF')).toUpperCase();
  if (who === 'ALL') return true;
  return who === 'MANAGER' && (store.role === 'OWNER' || store.role === 'MANAGER');
}

async function renderPos(mount) {
  staffNames().catch(() => {});
  let products = [];
  let categories = [];
  let activeCat = '';
  let searchTerm = '';

  const searchBox = input({ type: 'search', placeholder: tr('Search a product or scan a barcode...'),
                            autocomplete: 'off', enterkeyhint: 'done' });
  const grid = el('div', { class: 'pos__items' });
  const catsRow = el('div', { class: 'pos__cats' });
  const cartLines = el('div', { class: 'cart__lines' });
  const totalsBox = el('div', { class: 'cart__totals' });
  const actionsBox = el('div', { class: 'cart__actions' });
  const customerBtn = el('button', { class: 'btn btn--ghost cart__who', type: 'button' });

  const writable = canWrite() && can('bill_create');

  /* ---- product load ----
     Cache se turant paint, phir server se taaza data. Spinner tabhi dikhta
     hai jab pehli baar hai aur cache khali hai. */
  async function loadProducts() {
    const apply = (rows) => {
      products = Array.isArray(rows) ? rows : [];
      const set = new Set();
      for (const p of products) if (p.category && isLive(p)) set.add(p.category);
      categories = Array.from(set).sort();
      if (activeCat && categories.indexOf(activeCat) === -1) activeCat = '';
      drawCats();
      drawGrid();
    };

    /* The catalogue is on the device, so the counter is usable the moment
       it opens. */
    const held = localdb.rows('products');
    if (held.length) { apply(held); return; }

    clear(grid).appendChild(spinner(tr('Loading products...')));
    try {
      const data = await api.request('products_list', { limit: 2000 });
      await localdb.put('products', data);
      apply(localdb.rows('products'));
    } catch (err) {
      clear(grid).appendChild(emptyState(tr('Could not load.'), err.message));
    }
  }

  /** After a sale, stock moved. Pull the catalogue again, quietly. */
  async function refreshProducts() {
    if (await syncRefresh('products')) {
      products = localdb.rows('products');
      drawGrid();
    }
  }

  function isLive(p) {
    return !(p.is_active === false || p.is_active === 'false'
             || p.is_active === 0 || p.is_active === '0');
  }

  function drawCats() {
    clear(catsRow);
    if (!categories.length) return;
    const mk = (label, value) => el('button', {
      class: `chip${activeCat === value ? ' is-on' : ''}`, type: 'button',
      text: label,
      onClick: () => { activeCat = value; drawCats(); drawGrid(); grid.scrollTop = 0; }
    });
    catsRow.appendChild(mk(tr('All'), ''));
    for (const c of categories) catsRow.appendChild(mk(c, c));
  }

  function visibleProducts() {
    const term = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (!isLive(p)) return false;
      if (activeCat && p.category !== activeCat) return false;
      if (!term) return true;
      return String(p.name || '').toLowerCase().includes(term)
          || String(p.sku || '').toLowerCase().includes(term)
          || String(p.barcode || '').toLowerCase() === term;
    });
  }

  function onBill(productId) {
    return round2(cart.lines.reduce(
      (sum, l) => sum + (l.product_id === productId ? Number(l.qty) || 0 : 0), 0));
  }

  function sell(p) {
    const stock = Number(p.current_stock);
    if (Number.isFinite(stock) && stock <= onBill(p.product_id)
        && !settingBool('pos.allow_negative_stock', false)) {
      toastWarn(stock <= 0 ? tr('{name} is out of stock.', { name: p.name })
                           : tr('Only {n} of {name} left.', { n: fmtQty(stock), name: p.name }));
      return;
    }
    addToCart(p);
    drawCart();
    warnOnce(p, stock);
  }

  /* Said once for an item, not at every tap of it. */
  const warned = new Set();
  function warnOnce(p, stock) {
    if (warned.has(p.product_id)) return;
    const ends = String(p.expiry_date || '').slice(0, 10);
    if (settingBool('stock.track_batches', false) && ends && ends < todayStr()) {
      warned.add(p.product_id);
      toastErr(tr('{name} expired on {date}.', { name: p.name, date: fmtDate(ends) }));
      return;
    }
    const low = Number(p.low_stock_alert) || 0;
    const left = round2(stock - onBill(p.product_id));
    if (settingBool('pos.low_stock_warn', true) && Number.isFinite(stock) && low > 0 && left <= low && left > 0) {
      warned.add(p.product_id);
      toastWarn(tr('Only {n} of {name} left.', { n: fmtQty(left), name: p.name }));
    }
  }

  function takeOne(p) {
    /* The last line added is the one just tapped by mistake. */
    for (let i = cart.lines.length - 1; i >= 0; i -= 1) {
      if (cart.lines[i].product_id !== p.product_id) continue;
      cart.lines[i].qty = round2(cart.lines[i].qty - 1);
      if (cart.lines[i].qty <= 0) cart.lines.splice(i, 1);
      break;
    }
    drawCart();
  }

  function drawGrid() {
    const list = visibleProducts().slice(0, 300);
    const at = grid.scrollTop;
    clear(grid);
    applyTillView(grid);
    if (!list.length) {
      grid.appendChild(emptyState(tr('No products found.'),
        products.length ? tr('Try a different search or category.')
                        : tr('Add stock in the Products section first.')));
      return;
    }
    const pics = list.map((p) => photos.photoFor(p.product_id));
    const withPics = pics.some(Boolean);
    list.forEach((p, i) => {
      const stock = Number(p.current_stock);
      const low = Number(p.low_stock_alert) || 0;
      const known = Number.isFinite(stock);
      grid.appendChild(itemTile({
        name: p.name, price: p.selling_price, photo: pics[i], withPics,
        qty: onBill(p.product_id),
        out: known && stock <= 0,
        low: known && low > 0 && stock <= low && stock > 0,
        note: !known ? '' : stock <= 0 ? tr('Out of stock')
          : tr('{n} left', { n: `${fmtQty(stock)} ${p.unit || ''}`.trim() }),
        onAdd: () => sell(p), onLess: () => takeOne(p)
      }));
    });
    grid.scrollTop = at;
  }

  /* ---- cart ---- */
  function drawCart() {
    const at = cartLines.scrollTop;
    clear(cartLines);
    if (!cart.lines.length) {
      cartLines.appendChild(el('p', { class: 'cart__none',
                                      text: tr('Nothing on this bill yet. Tap an item to add it.') }));
    }

    cart.lines.forEach((line, index) => {
      const lineGross = round2(line.qty * line.rate);
      let disc = 0;
      if (line.discount_type === 'PCT') disc = round2(lineGross * line.discount_value / 100);
      else if (line.discount_type === 'AMT') disc = Math.min(line.discount_value, lineGross);

      cartLines.appendChild(el('div', { class: 'line' }, [
        el('div', { class: 'line__name', text: line.name }),
        el('div', { class: 'line__amt', text: money(round2(lineGross - disc)) }),
        el('button', { class: 'line__edit', type: 'button',
                       onClick: () => lineDialog(line, index, drawCart) }, [
          el('span', { class: line.price_changed ? 'line__rate is-changed' : 'line__rate',
                       text: `${money(line.rate)} / ${line.unit || 'pcs'}` }),
          disc ? el('span', { class: 'badge badge--ok', text: `-${money(disc)}` }) : null,
          el('span', { class: 'line__editword' }, [icon('edit', 13), tr('Edit')])
        ]),
        stepper({ qty: line.qty, name: line.name, onChange: (n) => {
          if (n <= 0) cart.lines.splice(index, 1);
          else line.qty = n;
          drawCart();
        } })
      ]));
    });
    cartLines.scrollTop = at;

    drawTotals();
    drawActions();
    drawGrid();
    clear(customerBtn).append(icon('user', 16), el('span', {
      text: cart.customer
        ? `${cart.customer.name}${cart.customer.mobile ? ' \u00B7 ' + prettyMobile(cart.customer.mobile) : ''}`
        : tr('Add customer')
    }));
  }

  function drawTotals() {
    const t = previewTotals();
    clear(totalsBox);
    if (!cart.lines.length) return;
    const row = (label, value, cls = '') =>
      el('div', { class: `total-row ${cls}` }, [
        el('span', { text: label }), el('span', { text: value })
      ]);

    /* Only what changes the figure. A plain sale has one number on it,
       not seven that say the same thing. */
    appendAll(totalsBox, [
      row(tr('{n} items', { n: fmtQty(t.units) }), money(t.gross)),
      t.itemDisc ? row(tr('Item discount'), `- ${money(t.itemDisc)}`) : null,
      t.billDisc ? row(tr('Bill discount'), `- ${money(t.billDisc)}`) : null,
      t.tax ? row(tr('GST'), money(t.tax)) : null,
      t.charges ? row(tr('Packing and delivery'), money(t.charges)) : null,
      t.roundOff ? row(tr('Round off'), money(t.roundOff)) : null,
      row(tr('To pay'), money(t.net), 'total-row--grand')
    ]);
  }

  function pay() {
    paymentDialog(previewTotals(), afterBill, () => drawCart());
  }

  function drawActions() {
    clear(actionsBox);
    const t = previewTotals();
    const hasItems = cart.lines.length > 0;
    const small = (label, name, onClick, disabled) => el('button', {
      class: 'act', type: 'button', disabled, onClick
    }, [icon(name, 18), el('span', { text: label })]);

    appendAll(actionsBox, [
      el('div', { class: 'acts' }, [
        small(tr('Discount'), 'percent', () => billDiscountDialog(drawCart), !hasItems),
        small(tr('Hold'), 'clock', holdBill, !hasItems || !writable),
        small(tr('Held bills'), 'list', resumeDialog, false),
        small(tr('Clear'), 'refresh', async () => {
          if (await confirmBox(tr('Empty the cart?'), { danger: true,
                                                        okLabel: tr('Yes, clear') })) {
            resetCart(); drawCart(); sheet.toggle(false);
          }
        }, !hasItems)
      ]),
      el('button', { class: 'btn btn--primary btn--lg', type: 'button',
                     disabled: !hasItems || !writable,
                     text: hasItems ? tr('Take payment \u00B7 {amount}', { amount: money(t.net) })
                                    : tr('Take payment'),
                     onClick: pay }),
      !writable ? el('p', { class: 'faint', text: whyNot('bill_create') }) : null
    ]);

    sheet.update({ count: fmtQty(t.units), total: t.net,
                   next: { label: tr('Take payment'), disabled: !hasItems || !writable,
                           onClick: pay } });
  }

  /**
   * Called twice for one sale: once the moment the cashier confirms, to
   * clear the counter so the next customer can start, and again when the
   * server's answer lands, to print it. Splitting it that way is what
   * takes the five to seven second wait out of the cashier's way.
   */
  async function afterBill(result) {
    if (!result || !result.bill) {              /* the first, empty call */
      resetCart();
      drawCart();
      sheet.toggle(false);
      return;
    }
    if (result.print && settingBool('pos.auto_print', true)) openPrint(result, { auto: true });
    refreshProducts();                          /* stock moved; catch up */
  }

  /* ---- hold / resume ---- */
  async function holdBill() {
    try {
      await api.request('bill_hold', {
        items: cart.lines,
        customer: cart.customer,
        bill_discount_type: cart.billDiscountType,
        bill_discount_value: cart.billDiscountValue,
        notes: cart.notes
      });
      toastOk(tr('Bill put on hold.'));
      resetCart();
      drawCart();
      sheet.toggle(false);
    } catch (err) {
      if (err instanceof ApiError && err.isQueued) {
        toastWarn(err.message); resetCart(); drawCart(); sheet.toggle(false);
      } else toastErr(err.message);
    }
  }

  async function resumeDialog() {
    let data = null;
    try { data = await api.request('bills_list', { status: 'HELD', limit: 50 }); }
    catch (err) { toastErr(err.message); return; }
    const held = (data && data.bills) || [];
    if (!held.length) { toastWarn(tr('There are no held bills.')); return; }

    const body = table([
      { label: tr('Bill'), get: (b) => b.invoice_no || b.bill_no || b.bill_id },
      { label: tr('Customer'), get: (b) => b.customer_name || tr('Walk-in') },
      { label: tr('Items'), get: (b) => b.items_count || '', align: 'right' },
      { label: tr('Amount'), get: (b) => money(b.net_amount), align: 'right' },
      { label: tr('Time'), get: (b) => fmtDateTime(b.created_at) }
    ], held, { rowClick: async (b) => {
      if (cart.lines.length
          && !(await confirmBox(tr('This replaces the bill you are on. Hold that one first if you need it.'),
                                { okLabel: tr('Replace it') }))) return;
      dialog.close(null);
      try {
        const full = await api.request('bill_resume', { bill_id: b.bill_id });
        const bill = full.bill || full;
        const items = full.items || [];
        cart.lines = items.map((it) => ({
          product_id: it.product_id, sku: it.sku, name: it.name,
          hsn_code: it.hsn_code, unit: it.unit, qty: Number(it.qty),
          mrp: Number(it.mrp), rate: Number(it.rate),
          tax_inclusive: it.tax_inclusive === true || it.tax_inclusive === 'true',
          gst_rate: Number(it.gst_rate), cess_rate: Number(it.cess_rate) || 0,
          discount_type: it.discount_type || 'NONE',
          discount_value: Number(it.discount_value) || 0,
          source: 'RETAIL'
        }));
        cart.customer = bill.customer_id
          ? { customer_id: bill.customer_id, name: bill.customer_name, mobile: bill.customer_mobile }
          : null;
        cart.billDiscountType = bill.bill_discount_type || 'NONE';
        cart.billDiscountValue = Number(bill.bill_discount_value) || 0;
        cart.heldId = bill.bill_id;
        drawCart();
        toastOk(tr('Held bill is back in the cart.'));
      } catch (err) { toastErr(err.message); }
    } });

    const dialog = modal({ title: tr('Held bills'), body, width: '720px' });
  }

  /* ---- events ---- */
  const doSearch = debounce(() => { searchTerm = searchBox.value; drawGrid(); grid.scrollTop = 0; }, 160);
  searchBox.addEventListener('input', doSearch);

  function clearSearch() {
    searchBox.value = '';
    searchTerm = '';
  }

  /* A code from a gun, from the camera or typed by hand: an exact match
     goes straight on the bill. */
  function byCode(code) {
    const term = String(code || '').trim().toLowerCase();
    if (!term) return;
    const live = products.filter(isLive);
    const hit = live.find((p) => String(p.barcode || '').toLowerCase() === term)
             || live.find((p) => String(p.sku || '').toLowerCase() === term);
    if (hit) { clearSearch(); sell(hit); return; }
    searchTerm = term;
    const list = visibleProducts();
    if (list.length === 1) { clearSearch(); sell(list[0]); return; }
    drawGrid();
    if (!list.length) {
      /* A pack nobody has entered yet, and a customer waiting. Whoever may
         add items adds it here, and it goes straight onto the bill. */
      if (can('product_save') && /^(\d{8}|\d{12,14})$/.test(term)) {
        clearSearch();
        addByCode(term, (item) => {
          products = localdb.rows('products');
          drawGrid();
          if (item) { const now = products.find((x) => x.product_id === item.product_id); if (now) sell(now); }
        }, { once: true });
        return;
      }
      toastWarn(tr('That barcode or SKU was not found.'));
    }
  }

  searchBox.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    byCode(searchBox.value);
    /* On a phone the keyboard has done its job; put it away so the list
       it found can be seen. */
    if (isTouch()) searchBox.blur();
  });
  onGun(grid, byCode);

  customerBtn.addEventListener('click', () => customerDialog(drawCart));

  shortcut('f2', () => searchBox.focus(), tr('Search a product'));
  shortcut('f4', () => { if (cart.lines.length) billDiscountDialog(drawCart); }, tr('Bill discount'));
  shortcut('f6', () => { if (cart.lines.length) holdBill(); }, tr('Hold the bill'));
  shortcut('f7', () => resumeDialog(), tr('Held bills'));
  shortcut('f8', () => { if (cart.lines.length && writable) pay(); }, tr('Take payment'));
  shortcut('f9', () => customerDialog(drawCart), tr('Add customer'));

  /* ---- how this sale is being made ----
     A shop that only sells over the counter never configured order types
     and sees nothing here. One that also does parcels and delivery gets a
     row of chips, and the server adds the right charges to the bill. */
  const typeRow = el('div', { class: 'pos__types' });
  let orderTypes = [];

  function drawTypes() {
    clear(typeRow);
    /* A table is served from Dining, not from here. */
    const offered = orderTypes.filter((x) => !x.needs_table);
    if (offered.length < 2) return;
    typeRow.appendChild(el('button', {
      class: `chip${cart.orderType === '' ? ' is-on' : ''}`, type: 'button', text: tr('Plain sale'),
      onClick: () => { cart.orderType = ''; drawTypes(); drawCart(); }
    }));
    for (const type of offered) {
      if (type.key === 'COUNTER') continue;       /* the same thing by another name */
      typeRow.appendChild(el('button', {
        class: `chip${cart.orderType === type.key ? ' is-on' : ''}`, type: 'button',
        text: tr(type.name),
        onClick: () => {
          cart.orderType = type.key;
          drawTypes();
          drawCart();
          if (type.needs_address && !cart.delivery.address) deliveryDialog();
        }
      }));
    }
    const picked = offered.find((x) => x.key === cart.orderType);
    if (picked && picked.needs_address) {
      typeRow.appendChild(el('button', {
        class: `chip ${cart.delivery.address ? '' : 'chip--need'}`, type: 'button',
        text: cart.delivery.address ? tr('Change address') : tr('Add address'),
        onClick: deliveryDialog
      }));
    }
  }

  async function deliveryDialog() {
    const addr = el('textarea', { class: 'input', rows: 3 });
    addr.value = cart.delivery.address;
    const rider = await riderPicker(cart.delivery.rider);
    modal({
      title: tr('Delivery details'), width: '440px',
      body: el('div', {}, [
        field(tr('Address'), addr, { hint: tr('Where the order has to reach.') }),
        rider.node
      ]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost', value: false },
        { label: tr('Save'), class: 'btn--primary', onClick: (close) => {
            if (!addr.value.trim()) { toastErr(tr('A delivery needs an address.')); return; }
            cart.delivery.address = addr.value.trim();
            cart.delivery.rider = rider.value();
            drawTypes();
            close(true);
          } }
      ]
    });
  }

  /* ---- layout ---- */
  const cartNode = el('aside', { class: 'cart' }, [
    el('div', { class: 'cart__head' }, [customerBtn]),
    cartLines, totalsBox, actionsBox
  ]);
  clear(mount).appendChild(el('div', { class: 'pos' }, [
    el('div', { class: 'pos__left' }, [
      typeRow,
      el('div', { class: 'pos__search' }, [
        el('div', { class: 'pos__search-row' }, [
          searchBox,
          scanSupported() ? el('button', { class: 'btn btn--ghost btn--icon', type: 'button',
            'aria-label': tr('Scan a barcode'), title: tr('Scan a barcode'),
            onClick: async () => { byCode(await scanOnce({ title: tr('Scan a barcode') })); }
          }, [icon('camera', 18)]) : null,
          viewToggle(grid, () => drawGrid())
        ])
      ]),
      catsRow,
      grid
    ]),
    cartNode
  ]));
  const sheet = cartSheet(cartNode, {
    title: () => tr('Bill \u00B7 {n} items', { n: fmtQty(cart.lines.reduce((n, l) => n + Number(l.qty), 0)) })
  });

  drawCart();
  await loadProducts();
  takeFocus(searchBox);

  const heldTypes = localdb.whole('order_types');
  orderTypes = (heldTypes && heldTypes.order_types) || [];
  drawTypes();
  if (!orderTypes.length && can('order_types')) {
    api.tryRequest('order_types', {}).then(async (data) => {
      if (!data) return;
      await localdb.put('order_types', data);
      orderTypes = data.order_types || [];
      drawTypes();
    });
  }
}

/* ======================================================================
 * Dialogs
 * ==================================================================== */

/**
 * Everything about one line, in one place: how many, at what price, and
 * what is off it. They were three different buttons on every line, and on
 * a phone three buttons on every line is most of the bill.
 */
function lineDialog(line, index, redraw) {
  const qtyBox = input({ type: 'number', step: 'any', min: '0', inputmode: 'decimal',
                         class: 'input input--num', value: String(line.qty) });
  const mayPrice = mayChangePrice();
  const price = input({ type: 'number', step: '0.01', min: '0', inputmode: 'decimal',
                        class: 'input input--num', value: String(line.rate) });
  const type = select([
    { value: 'NONE', label: tr('No discount') },
    { value: 'PCT', label: tr('Percent (%)') },
    { value: 'AMT', label: tr('Rupees (\u20B9)') }
  ], { value: line.discount_type });
  const value = input({ type: 'number', step: '0.01', min: '0', inputmode: 'decimal',
                        class: 'input input--num', value: String(line.discount_value || '') });
  value.addEventListener('input', () => {
    /* A figure typed with no kind chosen is rupees off, which is what a
       person at a counter means by it. */
    if (type.value === 'NONE' && Number(value.value) > 0) type.value = 'AMT';
  });

  modal({
    title: line.name, width: '420px',
    body: el('div', {}, [
      el('div', { class: 'field-row field-row--2' }, [
        field(tr('Quantity'), qtyBox),
        mayPrice
          ? field(tr('Price'), price, line.list_rate !== undefined && line.list_rate !== line.rate
              ? { hint: tr('Usual price {amount}', { amount: money(line.list_rate) }) } : {})
          : field(tr('Price'), input({ value: money(line.rate), readonly: true,
                                       class: 'input input--num' }))
      ]),
      el('div', { class: 'field-row field-row--2' }, [
        field(tr('Discount'), type), field(tr('How much'), value)
      ])
    ]),
    actions: [
      { label: tr('Remove'), class: 'btn--danger', onClick: (close) => {
          cart.lines.splice(index, 1); close(true); redraw();
        } },
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Done'), class: 'btn--primary', onClick: (close) => {
          const n = Number(qtyBox.value);
          if (!Number.isFinite(n) || n < 0) { toastErr(tr('Check the quantity.')); return; }
          if (mayPrice) {
            const p = Number(price.value);
            if (price.value === '' || !Number.isFinite(p) || p < 0) {
              toastErr(tr('Check the price.')); return;
            }
            if (round2(p) !== line.rate) {
              if (line.list_rate === undefined) line.list_rate = line.rate;
              line.rate = round2(p);
              line.price_changed = line.rate !== line.list_rate;
            }
          }
          line.discount_type = type.value;
          line.discount_value = type.value === 'NONE' ? 0 : Math.max(0, Number(value.value) || 0);
          if (n === 0) cart.lines.splice(index, 1);
          else line.qty = round2(n);
          close(true); redraw();
        } }
    ]
  });
}

function billDiscountDialog(redraw) {
  const type = select([
    { value: 'NONE', label: tr('No discount') },
    { value: 'PCT', label: tr('Percent (%)') },
    { value: 'AMT', label: tr('Rupees (\u20B9)') }
  ], { value: cart.billDiscountType });
  const value = input({ type: 'number', step: '0.01', min: '0', class: 'input input--num',
                        value: String(cart.billDiscountValue || '') });
  const limit = Number(setting('pos.discount_needs_pin_above', 100));

  modal({
    title: tr('Bill discount'),
    body: el('div', {}, [
      field(tr('Type'), type),
      field(tr('Value'), value),
      limit > 0 && limit < 100
        ? el('p', { class: 'faint', text: tr('A manager PIN is asked for discounts above {pct}%.', { pct: limit }) })
        : null
    ]),
    width: '380px',
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Apply'), class: 'btn--primary', onClick: (close) => {
          cart.billDiscountType = type.value;
          cart.billDiscountValue = type.value === 'NONE' ? 0 : Number(value.value) || 0;
          close(true); redraw();
        } }
    ]
  });
}

function customerDialog(redraw) {
  const search = input({ placeholder: tr('Search by name or mobile') });
  const results = el('div', { class: 'stack--tight mt-3' });

  const draw = (list) => {
    clear(results);
    if (!list.length) {
      results.appendChild(el('p', { class: 'faint', text: tr('No customers found.') }));
      return;
    }
    for (const c of list.slice(0, 25)) {
      results.appendChild(el('button', {
        class: 'btn btn--ghost btn--block', style: 'justify-content:space-between',
        onClick: () => {
          cart.customer = { customer_id: c.customer_id, name: c.name, mobile: c.mobile,
                            gstin: c.gstin, state_code: c.state_code };
          dialog.close(true); redraw();
        }
      }, [
        el('span', { text: c.name }),
        el('span', { class: 'faint',
                     text: [prettyMobile(c.mobile),
                            Number(c.balance_due) ? `Due ${money(c.balance_due)}` : '']
                            .filter(Boolean).join(' \u00B7 ') })
      ]));
    }
  };

  const run = debounce(async () => {
    const data = await api.tryRequest('customers_list', { search: search.value.trim(), limit: 25 });
    draw((data && data.customers) || []);
  }, 220);
  search.addEventListener('input', run);

  const newName = input({ placeholder: tr('New customer\'s name') });
  const newMobile = input({ type: 'tel', placeholder: '98765 43210' });

  const body = el('div', {}, [
    field(tr('Find a customer'), search),
    results,
    el('hr', { style: 'border:0;border-top:1px solid var(--border);margin:16px 0' }),
    el('p', { class: 'field__label', text: tr('Or just use a name without saving') }),
    el('div', { class: 'field-row' }, [
      field(tr('Name'), newName), field(tr('Mobile'), newMobile)
    ])
  ]);

  const dialog = modal({
    title: tr('Customer'), body, width: '560px',
    actions: [
      { label: tr('Keep as walk-in'), class: 'btn--ghost', onClick: (close) => {
          cart.customer = null; close(true); redraw();
        } },
      { label: tr('Apply'), class: 'btn--primary', onClick: (close) => {
          const name = newName.value.trim();
          const mobile = normalizeMobile(newMobile.value);
          if (!name && !mobile) { close(null); return; }
          if (newMobile.value.trim() && !mobile) {
            toastErr(tr('That mobile number does not look right.')); return;
          }
          cart.customer = { name: name || 'Walk-in', mobile };
          close(true); redraw();
        } }
    ]
  });
  run();
}

function paymentDialog(totals, onDone, onRestore) {
  /* The dialog closes before the server answers, so this records whether
     it is still on screen; after it has gone, a refusal has to speak
     through a toast instead of the dialog's error line. */
  let closed = false, saving = null;
  const net = totals.net;
  const cash = input({ type: 'number', step: '0.01', class: 'input input--num input--big',
                       value: String(net) });
  const upi = input({ type: 'number', step: '0.01', class: 'input input--num', value: '' });
  const card = input({ type: 'number', step: '0.01', class: 'input input--num', value: '' });
  const credit = input({ type: 'number', step: '0.01', class: 'input input--num', value: '' });
  const notes = input({ placeholder: tr('Note (optional)') });
  const summary = el('div', { class: 'ticket-box' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  const num = (node) => {
    const v = Number(node.value);
    return Number.isFinite(v) && v > 0 ? round2(v) : 0;
  };

  function recalc() {
    const paid = round2(num(cash) + num(upi) + num(card) + num(credit));
    const digital = round2(num(upi) + num(card) + num(credit));
    const change = round2(Math.max(0, paid - net));
    const short = round2(Math.max(0, net - paid));
    appendAll(clear(summary), [
      el('div', { class: 'total-row' }, [el('span', { text: tr('Bill') }),
                                         el('span', { text: money(net) })]),
      el('div', { class: 'total-row' }, [el('span', { text: tr('Received') }),
                                         el('span', { text: money(paid) })]),
      el('div', { class: 'total-row total-row--grand' }, [
        el('span', { text: short > 0 ? tr('Remaining') : tr('Change to give') }),
        el('span', { text: money(short > 0 ? short : change) })
      ])
    ]);
    if (digital > net + 0.01) {
      error.textContent = tr('UPI, card and credit together cannot exceed the bill.');
      error.style.display = 'block';
    } else if (short > 0.01 && !num(credit) && !cart.customer) {
      error.textContent = tr('The amount is short. Credit needs a customer to be chosen.');
      error.style.display = 'block';
    } else {
      error.style.display = 'none';
    }
  }

  [cash, upi, card, credit].forEach((node) => node.addEventListener('input', recalc));

  /* Notes a shopkeeper is actually handed, rounded up from the bill. */
  const quick = el('div', { class: 'pay__quick' },
    [net, Math.ceil(net / 50) * 50, Math.ceil(net / 100) * 100, Math.ceil(net / 500) * 500]
      .filter((v, i, arr) => v > 0 && arr.indexOf(v) === i)
      .map((v) => el('button', { class: 'chip chip--pick', text: money(v), type: 'button',
                                 onClick: () => { cash.value = String(v); recalc(); } })));

  /*
   * One tap for the usual bill.
   *
   * Nearly every bill is paid one way. The screen used to open with
   * four number fields and ask the shopkeeper to type into one of
   * them, which on a phone means the keyboard covers the dialog and
   * the figure everyone is looking at - what to collect - was at the
   * very bottom, below a note field. So: the amount first and large,
   * then three buttons that settle the whole bill in one tap, and the
   * splitting put away behind a line nobody has to open.
   */
  const modes = el('div', { class: 'pay__modes' });
  let mode = 'CASH';

  function setMode(which) {
    mode = which;
    cash.value = which === 'CASH' ? String(net) : '';
    upi.value = which === 'UPI' ? String(net) : '';
    card.value = which === 'CARD' ? String(net) : '';
    paintModes();
    paintQuick();
    recalc();
  }

  /* The notes row belongs to cash, and goes away once the split is
     open - the amounts are being typed by then. Kept out of recalc(),
     which runs before these exist. */
  function paintQuick() {
    quick.hidden = mode !== 'CASH' || !more.hidden;
  }

  function paintModes() {
    clear(modes);
    for (const [key, label] of [['CASH', tr('Cash')], ['UPI', tr('UPI')], ['CARD', tr('Card')]]) {
      modes.appendChild(el('button', {
        class: `pay__mode${mode === key ? ' is-on' : ''}`, type: 'button', text: label,
        onClick: () => setMode(key)
      }));
    }
  }
  paintModes();

  const more = el('div', { class: 'pay__more', hidden: 'hidden' }, [
    el('div', { class: 'field-row' }, [
      field(tr('Cash'), cash), field(tr('UPI'), upi), field(tr('Card'), card)
    ]),
    field(tr('Credit (on account)'), credit, {
      hint: cart.customer ? tr('Into {name}\'s account', { name: cart.customer.name })
                          : tr('A customer must be chosen')
    }),
    /* The customer scans what is still owed, not the whole bill, so a
       part-cash part-UPI split lands on the right figure. */
    qrButton({
      amountFn: () => {
        const paid = round2(num(cash) + num(upi) + num(card) + num(credit));
        const left = round2(net - paid);
        return left > 0 ? left : net;
      },
      noteFn: () => (cart.customer && cart.customer.name) || '',
      onPaid: (amount) => {
        upi.value = round2((Number(upi.value) || 0) + amount);
        recalc();
      }
    }),
    field(tr('Note'), notes)
  ]);

  const moreToggle = el('button', {
    class: 'pay__split', type: 'button', text: tr('Split it, or pay on account'),
    onClick: () => {
      const open = !more.hidden;
      more.hidden = open;
      moreToggle.textContent = open ? tr('Split it, or pay on account') : tr('Hide the split');
      paintQuick();
    }
  });

  const body = el('div', { class: 'pay' }, [
    el('div', { class: 'pay__head' }, [
      el('p', { class: 'pay__label', text: tr('To collect') }),
      el('p', { class: 'pay__amount', text: money(net) })
    ]),
    error,
    modes,
    quick,
    summary,
    moreToggle,
    more
  ]);

  const dialog = modal({
    title: tr('Payment'), body, width: '560px',
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Create bill'), class: 'btn--primary', onClick: async (close) => {
          const payments = { cash: num(cash), upi: num(upi), card: num(card), credit: num(credit) };
          const paid = round2(payments.cash + payments.upi + payments.card + payments.credit);
          if (paid < net - 0.01) {
            error.textContent = tr('The amount does not cover the bill. Add credit or correct the amount.');
            error.style.display = 'block';
            return;
          }
          if (payments.credit > 0 && !cart.customer) {
            error.textContent = tr('A customer must be chosen for credit.');
            error.style.display = 'block';
            return;
          }

          const payload = {
            items: JSON.parse(JSON.stringify(cart.lines)),
            customer: cart.customer,
            payments,
            bill_discount_type: cart.billDiscountType,
            bill_discount_value: cart.billDiscountValue,
            notes: notes.value.trim()
          };
          if (cart.orderType) {
            payload.order_type = cart.orderType;
            payload.delivery_address = cart.delivery.address;
            payload.delivery_rider = cart.delivery.rider;
          }

          try {
            /* The counter moves on now. Saving a bill takes the server
               five to seven seconds, and a cashier with a queue spent all
               of it watching a dialog that had nothing left to say: the
               money is counted, the change is worked out, the sale is
               over. The invoice number and the printed receipt still come
               from the server, and they arrive a moment later; what does
               not have to wait is the next customer. */
            rememberSale();
            const pending = api.request('bill_create', payload);
            close(true);
            closed = true;
            saving = toastOk(tr('Saving the bill\u2026'));
            onDone({});                       /* clears the cart right away */
            const result = await pending;
            saving();
            toast(tr('Bill created: {no}', { no: (result.bill && (result.bill.invoice_no || result.bill.bill_no)) || '' }),
                  'ok', 8000, result.print ? { label: 'WhatsApp', onClick: () => shareBill(result) } : null);
            onDone(result);                   /* prints once it has landed */
            return;
          } catch (err) {
            if (saving) saving();
            if (err instanceof ApiError && err.code === 'FORBIDDEN'
                && /pin/i.test(err.message || '')) {
              const pin = await pinBox(tr('This discount needs a manager PIN'));
              if (!pin) return;
              try {
                const result = await api.request('bill_create',
                  Object.assign({}, payload, { manager_pin: pin }));
                close(true);
                toastOk(tr('Bill created.'));
                onDone(result);
              } catch (err2) {
                error.textContent = err2.message; error.style.display = 'block';
              }
              return;
            }
            if (err instanceof ApiError && err.isQueued) {
              close(true); toastWarn(err.message); onDone({});
              return;
            }
            /* The dialog is already closed and the cart already cleared,
               so an error has nowhere to be shown except a toast, and the
               cashier has to be able to put the sale back. */
            if (closed) {
              toastErr(tr('That bill did not save: {why}', { why: err.message }));
              if (restoreSale() && typeof onRestore === 'function') onRestore();
              return;
            }
            error.textContent = err.message;
            error.style.display = 'block';
          }
        } }
    ]
  });

  /* The way this shop is usually paid, already chosen. */
  const usual = setting('pos.default_payment', 'CASH');
  if (usual === 'UPI' || usual === 'CARD') setMode(usual);
  paintQuick();
  recalc();
  /* The keyboard no longer opens by itself. On a phone it used to
     cover the dialog the moment it appeared, and the usual bill is now
     settled with one tap on Cash, which needs no typing at all. */
  void dialog;
}

/* ======================================================================
 * Bills list
 * ==================================================================== */

async function renderBills(mount, params, ctx) {
  const from = input({ type: 'date', value: params.from || todayStr() });
  const to = input({ type: 'date', value: params.to || todayStr() });
  const status = select([
    { value: '', label: tr('All statuses') },
    { value: 'COMPLETED', label: tr('Completed') },
    { value: 'HELD', label: tr('Hold') },
    { value: 'VOID', label: tr('Void') }
  ], { value: params.status || '' });
  const source = select([
    { value: '', label: tr('All counters') },
    { value: 'RETAIL', label: tr('Retail') },
    { value: 'DINING', label: tr('Dining') },
    { value: 'PARKING', label: tr('Parking') }
  ], { value: params.source || '' });
  const search = input({ placeholder: tr('Bill no / customer / mobile') });

  const listBox = el('div', { class: 'mt-4' });
  const statsBox = el('div', { class: 'grid grid--stats mb-3' });

  async function load() {
    const query = {
      from: from.value, to: to.value, status: status.value,
      source: source.value, search: search.value.trim(), limit: 300
    };
    /* Today's bills are on the device, so the screen opens at once for the
       range a till actually uses. Any other range is history and comes
       from the server, which is where history belongs. */
    const isToday = query.from === todayStr() && query.to === todayStr()
                    && !query.search && !query.status && !query.source;
    const cached = api.cache.peek('bills_list', query);
    const canPaintLocally = !cached && isToday && localdb.has('bills_today');
    const paint = (data) => {
      const bills = (data && data.bills) || [];
      const totals = (data && data.totals) || {};
      const givenBack = bills.reduce((s, b) => round2(s + (Number(b.returned_amount) || 0)), 0);

      appendAll(clear(statsBox), [
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Bills') }),
          el('p', { class: 'stat__value', text: String(bills.length) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Net sale') }),
          el('p', { class: 'stat__value',
                    text: money(totals.net || bills.reduce((s, b) =>
                      s + (String(b.bill_status) === 'COMPLETED' ? Number(b.net_amount) || 0 : 0), 0)) })
        ]),
        el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Void') }),
          el('p', { class: 'stat__value',
                    text: String(bills.filter((b) => b.bill_status === 'VOID').length) })
        ]),
        givenBack ? el('div', { class: 'stat' }, [
          el('p', { class: 'stat__label', text: tr('Returned') }),
          el('p', { class: 'stat__value', text: money(givenBack) })
        ]) : null
      ]);

      clear(listBox).appendChild(table([
        { label: tr('Bill no'), get: (b) => b.invoice_no || b.bill_no || b.bill_id, class: 'is-strong' },
        { label: tr('Date'), get: (b) => fmtDateTime(b.created_at) },
        { label: tr('Customer'), get: (b) => b.customer_name || tr('Walk-in') },
        { label: tr('Source'), get: (b) => badge(b.source || 'RETAIL', 'info') },
        { label: tr('Status'), get: (b) => billBadge(b) },
        { label: tr('Net'), get: (b) => money(b.net_amount), align: 'right', class: 'is-strong' }
      ], bills, {
        empty: tr('No bills in this range.'),
        rowClick: (b) => openBill(b.bill_id, load)
      }));
    };

    if (canPaintLocally) {
      const held = localdb.rows('bills_today');
      paint({ bills: held, totals: held.reduce((acc, b) => {
        acc.bills = (acc.bills || 0) + 1;
        if (b.bill_status === 'COMPLETED') acc.net = (acc.net || 0) + (Number(b.net_amount) || 0);
        return acc;
      }, { bills: 0, net: 0 }) });
    } else if (!cached) {
      clear(listBox).appendChild(spinner());
    }

    try {
      await api.swr('bills_list', query, paint, { ttl: 30000 });
    } catch (err) {
      clear(listBox).appendChild(emptyState(tr('Could not load bills.'), err.message));
    }
  }

  [from, to, status, source].forEach((n) => n.addEventListener('change', load));
  search.addEventListener('input', debounce(load, 300));

  async function saveCsv() {
    try {
      const data = await api.request('export_csv',
        { table: 'Retail_Bills', from: from.value, to: to.value });
      if (!data.csv || !Number(data.rows)) { toastErr(tr('No data in this range.')); return; }
      download(data.filename || 'bills.csv', data.csv, 'text/csv;charset=utf-8');
      toastOk(tr('CSV downloaded.'));
    } catch (err) { toastErr(err.message); }
  }

  ctx.setActions([
    can('export_csv') ? el('button', { class: 'btn btn--sm', onClick: saveCsv },
                           [icon('download', 15), 'CSV']) : null
  ]);

  appendAll(clear(mount), [
    el('div', { class: 'card' }, [
      el('div', { class: 'field-row field-row--filters' }, [
        field(tr('From'), from), field(tr('To'), to),
        field(tr('Status'), status), field(tr('Counter'), source), field(tr('Search'), search)
      ])
    ]),
    el('div', { class: 'mt-4' }, [statsBox, listBox])
  ]);

  await load();
}

function billBadge(b) {
  const back = Number(b.returned_amount) || 0;
  if (b.bill_status === 'COMPLETED' && back > 0) {
    return badge(back >= Number(b.net_amount) ? tr('Returned') : tr('Part returned'), 'warn');
  }
  const word = { COMPLETED: tr('Completed'), VOID: tr('Void'), HELD: tr('Hold') }[b.bill_status];
  return badge(word || b.bill_status, b.bill_status === 'COMPLETED' ? 'ok'
    : (b.bill_status === 'VOID' ? 'err' : 'warn'));
}

async function openBill(billId, onChange) {
  let data;
  try {
    data = await api.request('bill_get', { bill_id: billId });
  } catch (err) { toastErr(err.message); return; }

  const bill = data.bill || data;
  const items = data.items || [];
  const taxed = ['cgst_amount', 'sgst_amount', 'igst_amount'].some((k) => Number(bill[k]) > 0);

  const body = el('div', {}, [
    el('div', { class: 'row', style: 'justify-content:space-between' }, [
      el('div', {}, [
        el('h3', { text: bill.invoice_no || bill.bill_no || bill.bill_id }),
        el('p', { class: 'faint', text: fmtDateTime(bill.created_at) })
      ]),
      billBadge(bill)
    ]),
    el('p', { class: 'mt-3 muted',
              text: `${bill.customer_name || tr('Walk-in')}${bill.customer_mobile ? ' \u00B7 ' + prettyMobile(bill.customer_mobile) : ''}` }),
    billLines(items, taxed),
    el('div', { class: 'cart__totals mt-3' }, [
      taxed ? el('div', { class: 'total-row' }, [el('span', { text: tr('Taxable') }),
                                                 el('span', { text: money(bill.taxable_amount) })]) : null,
      Number(bill.cgst_amount) ? el('div', { class: 'total-row' }, [
        el('span', { text: tr('CGST') }), el('span', { text: money(bill.cgst_amount) })]) : null,
      Number(bill.sgst_amount) ? el('div', { class: 'total-row' }, [
        el('span', { text: tr('SGST') }), el('span', { text: money(bill.sgst_amount) })]) : null,
      Number(bill.igst_amount) ? el('div', { class: 'total-row' }, [
        el('span', { text: tr('IGST') }), el('span', { text: money(bill.igst_amount) })]) : el('span'),
      el('div', { class: 'total-row total-row--grand' }, [
        el('span', { text: tr('Net') }), el('span', { text: money(bill.net_amount) })])
    ]),
    (data.returns || []).length ? el('div', { class: 'banner banner--warn mt-3' }, [
      el('span', { class: 'banner__text', text: tr('Returned: {list}', {
        list: data.returns.map((x) => `${x.credit_note_no} ${money(x.net_amount)}`).join(', ') }) })
    ]) : null
  ]);

  /* This said Disable, which is not a thing a bill does. It is the
     button that shuts the dialog. */
  const actions = [{ label: tr('Close'), class: 'btn--ghost' }];

  if (data.print) {
    actions.unshift({ label: tr('Print'), class: 'btn--primary',
                      onClick: () => openPrint(data, { drawer: false }) });
    /* Other papers, offered rather than assumed. A shop reprints an old
       bill for two reasons - the customer lost the slip, or an accountant
       wants it on a sheet - and those want different paper. */
    body.appendChild(el('div', { class: 'chips mt-3' },
      [['58mm', tr('58 mm')], ['80mm', tr('80 mm')], ['A4', tr('A4 sheet')]].map(([size, label]) =>
        el('button', { class: 'chip', type: 'button', text: label,
                       onClick: () => openPrint(data, { size, copies: 1, drawer: false }) }))
        .concat(el('button', { class: 'chip', type: 'button', text: tr('Duplicate copy'),
                               onClick: () => openPrint(data, { copy: DUPLICATE, drawer: false }) }))));
    actions.unshift({ label: 'WhatsApp', class: 'btn--ghost', onClick: () => shareBill(data) });
  }

  if (bill.bill_status === 'COMPLETED' && can('sales_return_create')
      && (Number(bill.returned_amount) || 0) < Number(bill.net_amount)) {
    actions.unshift({ label: tr('Return items'), class: 'btn--ghost',
                      onClick: (close) => { close(true); returnDialog(bill.bill_id, onChange); } });
  }

  if (bill.bill_status === 'COMPLETED' && can('bill_void') && !Number(bill.returned_amount)) {
    actions.unshift({
      label: tr('Void'), class: 'btn--danger',
      onClick: async (close) => {
        const reason = await promptReason();
        if (!reason) return;
        const pin = await pinBox(tr('Manager PIN to void this bill'));
        if (!pin) return;
        try {
          await api.request('bill_void', { bill_id: bill.bill_id, reason, manager_pin: pin });
          toastOk(tr('Bill voided.'));
          close(true);
          if (onChange) onChange();
        } catch (err) { toastErr(err.message); }
      }
    });
  }

  modal({ title: tr('Bill'), body, width: '720px', actions });
}

function promptReason() {
  return new Promise((resolve) => {
    const reason = input({ placeholder: tr('Write the reason (it goes into the audit log)') });
    modal({
      title: tr('Reason'), width: '420px',
      body: el('div', {}, [field(tr('Reason'), reason)]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost', onClick: (c) => { c(null); resolve(''); } },
        { label: tr('Continue'), class: 'btn--primary', onClick: (c) => {
            const v = reason.value.trim();
            if (v.length < 3) { toastErr(tr('Please add a little detail.')); return; }
            c(true); resolve(v);
          } }
      ]
    });
  });
}

/* ======================================================================
 * Register
 * ==================================================================== */

export function install() {
  registerView('RETAIL', {
    title: 'Billing',
    subtitle: 'Press F1 for shortcuts',
    guard: 'bill_create',
    flush: true,
    render: renderPos
  });

  registerView('BILLS', {
    title: 'Bills',
    guard: 'bills_list',
    render: renderBills
  });
}

export { openBill, promptReason };
export default { install };
