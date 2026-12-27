/*************************************************************************
 * TX360 - dining.js
 * -----------------------------------------------------------------------
 * Restaurant: table map, order lena, KOT bhejhna, KDS board aur settle.
 *
 * KOT aur settle dono idempotency_key ke saath jaate hain, isliye net
 * jhatka khaye to bhi duplicate KOT ya duplicate bill nahi banta.
 *************************************************************************/

import { api, ApiError, onApi } from './api.js';
import { t as tr } from './i18n.js';
import { qrButton } from './payqr.js';
import { refresh as syncRefresh } from './sync.js';
import { menuForType } from './order-types.js';
import * as localdb from './localdb.js';
import * as photos from './photos.js';
import { registerView, go } from './app.js';
import { can, whyNot, settingBool, settingNum, chargesGst } from './store.js';
import {
  appendAll, el, clear, input, select, field, table, money, qty as fmtQty, badge,
  toastOk, toastErr, toastWarn, modal, pinBox, emptyState, spinner, registerPanel,
  debounce, round2, humanDuration, fmtTime, normalizeMobile, prettyMobile, takeFocus
} from './core.js';
import { icon } from './icons.js';
import { openPrint, printKot } from './print.js';
import { afterSend, afterCancel } from './kotprint.js';
import { STATION_OPTIONS } from './consts.js';
import { stepper, itemTile, applyTillView, viewToggle, cartSheet } from './till.js';

function list(data, key) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data[key])) return data[key];
  return [];
}

function foodWord(type) {
  return { VEG: tr('Veg'), NONVEG: tr('Non-veg'), EGG: tr('Egg') }[type] || '';
}

/* ======================================================================
 * Dining floor
 * ==================================================================== */

async function renderDining(mount, params, ctx) {
  let tables = [];
  let sections = [];
  let activeSection = '';
  let timer = null;

  const sectionRow = el('div', { class: 'pos__cats', style: 'border-radius:11px' });
  const grid = el('div', { class: 'tables-grid mt-4' });
  const counts = el('div', { class: 'floorstats mb-3' });

  async function load() {
    const apply = (data) => {
      tables = list(data, 'tables');
      sections = (data && data.sections) || [];
      drawCounts((data && data.counts) || {});
      drawSections();
      drawGrid();
    };
    /* Which tables are seated changes minute to minute, so this still asks
       the server. But the map itself is on the device, so the room is drawn
       immediately and only the colours catch up. */
    if (!api.cache.peek('tables_list', {}) && localdb.has('tables')) {
      apply(localdb.whole('tables') || { tables: localdb.rows('tables') });
    }
    try {
      await api.swr('tables_list', {}, apply, { ttl: 20000 });
    } catch (err) {
      if (!tables.length) {
        clear(grid).appendChild(emptyState(tr('Could not load.'), err.message));
      }
    }
  }

  /* The state of the room on one line.
   *
   * These were four tall cards that ate most of a phone screen before a
   * single table appeared, and they left out the tables waiting to be
   * cleared entirely - so a shop could have six tables nobody was
   * counting. A strip of counts, colour-matched to the tiles below, says
   * the same thing in a fifth of the height. */
  function drawCounts(c) {
    appendAll(clear(counts), [
      statCard(tr('Free'), c.FREE || 0, 'FREE'),
      statCard(tr('Seated'), c.OCCUPIED || 0, 'OCCUPIED'),
      statCard(tr('KOT sent'), c.KOT_SENT || 0, 'KOT_SENT'),
      statCard(tr('Bill asked for'), c.BILL_REQUESTED || 0, 'BILL_REQUESTED'),
      statCard(tr('To clear'), c.CLEANING || 0, 'CLEANING')
    ]);
  }

  function statCard(label, value, status) {
    return el('div', { class: `floorstat floorstat--${status || 'FREE'}` }, [
      el('span', { class: 'floorstat__value', text: String(value) }),
      el('span', { class: 'floorstat__label', text: label })
    ]);
  }

  function drawSections() {
    clear(sectionRow);
    const mk = (label, value) => el('button', {
      class: `chip${activeSection === value ? ' is-on' : ''}`, text: label,
      onClick: () => { activeSection = value; drawSections(); drawGrid(); }
    });
    sectionRow.appendChild(mk(tr('All'), ''));
    for (const s of sections) sectionRow.appendChild(mk(s, s));
  }

  function drawGrid() {
    const visible = tables.filter((t) => !activeSection || t.section_name === activeSection);
    clear(grid);
    if (!visible.length) {
      grid.appendChild(emptyState(tr('There are no tables.'),
        can('table_save') ? tr('Add one with "New table" above.') : ''));
      return;
    }
    /* Two tables can be called A1 - one in AC, one in the AC Hall - and
       on the All view they sat side by side with nothing to tell them
       apart. A waiter sent to "A1" had to guess. Only the ambiguous ones
       get the section, so the common case stays uncluttered. */
    const nameCount = {};
    for (const t of visible) {
      nameCount[t.table_name] = (nameCount[t.table_name] || 0) + 1;
    }

    for (const t of visible) {
      const status = String(t.status || 'FREE');
      const sharesName = nameCount[t.table_name] > 1 && t.section_name;
      const busy = status !== 'FREE';
      const kots = Number(t.pending_kots) || 0;
      const owed = Number(t.open_amount) || 0;

      /* The tile is the floor plan. Standing at the table a waiter needs
         three things off it without tapping: who is sitting there, how
         many tickets the kitchen still has, and what the table owes. */
      const tile = el('div', { class: `tbl tbl--${status}` }, [
        el('button', { class: 'tbl__face', onClick: () => openTable(t) }, [
          el('div', { class: 'tbl__name', text: t.table_name }),
          sharesName
            ? el('div', { class: 'tbl__sec', text: t.section_name })
            : null,
          el('div', { class: 'tbl__meta',
                      text: busy ? tr('{n} guests', { n: t.guest_count || 0 })
                                 : tr('{n} seats', { n: t.capacity || 0 }) }),
          busy && owed > 0
            ? el('div', { class: 'tbl__amt', text: money(owed) })
            : null,
          busy && t.occupied_since
            ? el('div', { class: 'tbl__meta',
                          text: humanDuration((Date.now() - new Date(t.occupied_since)) / 60000) })
            : null
        ]),
        kots > 0
          ? el('span', { class: 'tbl__kots',
                         title: tr('{n} KOT with the kitchen', { n: kots }),
                         text: `${kots} KOT` })
          : null,
        /* Billing a table was only reachable by opening the order screen
           and hunting for the button. From the floor it is one tap. */
        busy && owed > 0 && can('dining_settle')
          ? el('button', { class: 'tbl__bill', text: tr('Bill'),
                           onClick: (ev) => { ev.stopPropagation(); billTable(t, ev.currentTarget); } })
          : null
      ]);
      grid.appendChild(tile);
    }
  }

  /* Bill a table straight from the floor plan. The settle screen needs the
     order's lines, which only the server has, so this fetches them and
     opens the same dialog the order screen uses - the waiter just never
     has to walk through the menu to reach it. */
  async function billTable(t, btn) {
    if (!can('dining_settle')) { toastErr(whyNot('dining_settle')); return; }
    const orderId = t.current_order_id;
    if (!orderId) { toastErr(tr('Nothing has been ordered on this table yet.')); return; }
    const was = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = tr('\u2026'); }
    try {
      /* The table goes with the id. This screen is often drawn from a
         cached floor plan, and a second round sent from another phone
         moves the order on without this copy hearing about it - the
         table is what the server can always resolve. */
      const state = await api.request('order_get',
                                      { order_id: orderId, table_id: t.table_id || '' });
      if (!state.open_lines || !state.open_lines.length) {
        toastErr(tr('Nothing left to bill on this table.'));
        return;
      }
      settleDialog(orderId, t, state.open_lines, () => load());
    } catch (err) {
      toastErr(err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = was; }
    }
  }

  async function openTable(t) {
    if (String(t.status) !== 'FREE') { orderScreen(t, load); return; }
    if (!can('kot_create')) { toastErr(whyNot('kot_create')); return; }
    const guests = await askGuests(t);
    if (guests === null) return;

    /* Marking the table occupied is a write, and a write costs five to
       nine seconds. The waiter was made to stand through all of it before
       the menu would even appear, with a party waiting to order. Nothing
       on the order screen needs the server to have agreed first: the menu
       is on the device and the table is the one that was just tapped. So
       the till opens now and the floor plan catches up behind it. */
    /* Guests are what the till shows in its sub-line; the status is left
       alone, because the order screen reads it to decide whether this is
       a fresh table or one with an order already running on it. */
    t.guest_count = guests;
    orderScreen(t, load);
    api.tryRequest('table_set_status',
      { table_id: t.table_id, status: 'OCCUPIED', guest_count: guests })
      .then(() => load())
      .catch(() => {});
  }

  /* Loaded once for the screen, so the buttons can be drawn immediately. */
  let screenTypes = [];

  function offTableButtons() {
    if (!can('kot_create')) return [];
    const usable = screenTypes.filter((x) => x.makes_kot && !x.needs_table);
    const fallback = [{ key: 'TAKEAWAY', name: 'Takeaway', makes_kot: true,
                        needs_table: false }];
    return (usable.length ? usable : fallback).map((type) => el('button', {
      class: 'btn btn--sm', text: tr(type.name),
      onClick: () => orderScreen({ table_id: '', table_name: tr(type.name),
                                   order_type: type.key }, load)
    }));
  }

  function drawActions() {
    ctx.setActions([
      el('button', { class: 'btn btn--sm', title: tr('Refresh'), onClick: load },
         [icon('refresh', 15)]),
      /* One button per way of selling that does not need a table, drawn from
         what the business actually switched on rather than hard-coded. */
      ...offTableButtons(),
      can('table_save') ? el('button', {
        class: 'btn btn--sm btn--primary', onClick: () => tableDialog(null, load)
      }, [icon('plus', 15), tr('New table')]) : null
    ]);
  }

  drawActions();

  appendAll(clear(mount), [counts, sectionRow, grid]);

  /* Off the device. Awaiting the server here held the whole table map
     behind a two-second round trip for a list of four words. */
  const heldTypes = localdb.whole('order_types');
  screenTypes = (heldTypes && heldTypes.order_types) || [];
  drawActions();
  if (!screenTypes.length && can('order_types')) {
    api.tryRequest('order_types', {}).then(async (types) => {
      if (!types) return;
      await localdb.put('order_types', types);
      screenTypes = types.order_types || [];
      drawActions();
    });
  }
  await load();

  timer = setInterval(() => { load().catch(() => {}); }, 30000);
  return () => clearInterval(timer);
}

function askGuests(t) {
  return new Promise((resolve) => {
    const guests = input({ type: 'number', min: '1', class: 'input input--num input--big',
                           value: String(t.capacity || 2) });
    modal({
      title: `${t.table_name} \u00B7 ${tr('how many guests?')}`, width: '340px',
      body: el('div', {}, [field(tr('Guests'), guests)]),
      onClose: (v) => { if (v !== true) resolve(null); },
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost', onClick: (c) => { c(null); resolve(null); } },
        { label: tr('Start order'), class: 'btn--primary', onClick: (c) => {
            c(true); resolve(Number(guests.value) || 1);
          } }
      ]
    });
  });
}

/* ======================================================================
 * Order screen (menu + running order)
 * ==================================================================== */

async function orderScreen(t, onClose) {
  let menu = [];
  let menuTotal = 0;
  let categories = [];
  let activeCat = '';
  /* The floor plan calls it current_order_id, because that is what the
     table row holds; a takeaway handed in from elsewhere calls it
     order_id. Reading only one of the two meant a table that already had
     a KOT started a SECOND order for the next round - so a table served
     twice could not be settled in one go, and half the food stayed on the
     kitchen screen. */
  let orderId = t.current_order_id || t.order_id || '';
  let openLines = [];
  let owed = 0;
  let kots = [];
  let orderTypes = [];
  /* A table means dine-in. Anything else starts as whatever opened it. */
  let orderType = t.order_type || (t.table_id ? 'DINE_IN' : 'TAKEAWAY');
  const delivery = { name: '', address: '', rider: '', mobile: '' };
  const draft = [];

  const search = input({ placeholder: tr('Search the menu...') });
  const typeRow = el('div', { class: 'pos__types' });
  const catsRow = el('div', { class: 'pos__cats' });
  const grid = el('div', { class: 'pos__items' });
  const draftBox = el('div', { class: 'cart__lines' });
  const runningBox = el('div', { class: 'cart__lines' });
  const totalsBox = el('div', { class: 'cart__totals' });
  const actionsBox = el('div', { class: 'cart__actions' });

  /**
   * The order screen takes the whole screen, the way a till does.
   *
   * It used to be a dialog floating on the table map, which is why people
   * could not find how to bill: the Settle button was somewhere down the
   * right of a box, below the fold on a small screen. A till has one job at
   * a time and fills the screen with it, with a bar across the top that
   * says where you are and a bar across the bottom that says what you can
   * do next. That is what this is.
   */
  const runningTotal = el('span', { class: 'ordbar__amount', text: money(0) });
  const stepRow = el('div', { class: 'ordbar__steps' });

  /* What is going to the kitchen and what is already there, one after the
     other in one list. They were two boxes each scrolling on its own, and
     on a phone neither was tall enough to show the plus and minus. */
  const cartNode = el('aside', { class: 'cart' }, [
    el('div', { class: 'cart__scroll' }, [
      el('h3', { class: 'cart__part', text: tr('New KOT') }),
      draftBox,
      el('h3', { class: 'cart__part', text: t.table_id ? tr('Running on this table')
                                                       : tr('Running on this order') }),
      runningBox
    ]),
    totalsBox,
    actionsBox
  ]);

  const panel = el('div', { class: 'order-screen' }, [
    el('header', { class: 'ordbar' }, [
      el('button', {
        class: 'ordbar__back', title: tr('Back'),
        onClick: () => closePanel()
      }, [icon('chevron-left', 20)]),
      el('div', { class: 'ordbar__who' }, [
        el('span', { class: 'ordbar__name', text: t.table_name }),
        el('span', { class: 'ordbar__sub', id: 'ord-sub' })
      ]),
      stepRow,
      el('div', { class: 'spacer' }),
      el('div', { class: 'ordbar__total' }, [
        el('span', { class: 'ordbar__label', text: tr('Running total') }),
        runningTotal
      ])
    ]),
    el('div', { class: 'pos pos--order' }, [
      el('div', { class: 'pos__left' }, [
        typeRow,
        el('div', { class: 'pos__search' }, [
          el('div', { class: 'pos__search-row' }, [search, viewToggle(grid, () => drawMenu())])
        ]),
        /* Categories run down the side rather than across the top. On a
           menu of any real size a single row of chips either wraps into
           three lines or hides most of the menu behind a scroll nobody
           notices; a rail shows forty categories at once and keeps the
           same spot on screen for the whole shift, which is what makes a
           till learnable by muscle memory. */
        el('div', { class: 'pos__board' }, [catsRow, grid])
      ]),
      cartNode
    ])
  ]);
  const sheet = cartSheet(cartNode, { title: () => t.table_name });

  let unregister = () => {};
  function closePanel() {
    unregister();
    panel.remove();
    document.body.classList.remove('order-open');
    document.removeEventListener('keydown', onEsc);
    if (onClose) onClose();
  }

  function onEsc(ev) {
    if (ev.key === 'Escape' && !document.querySelector('.modal-overlay')) {
      ev.preventDefault();
      closePanel();
    }
  }

  document.body.appendChild(panel);
  document.body.classList.add('order-open');
  document.addEventListener('keydown', onEsc);
  /* So the back button, which changes the route, closes this too. */
  unregister = registerPanel(closePanel);

  /* Kept so the rest of this screen can still say `dialog.close(true)`. */
  const dialog = { close: closePanel };

  /**
   * Three steps, always on screen: pick items, send them to the kitchen,
   * take the money. Which one you are on is the question people were
   * actually asking when they said they could not find how to bill.
   */
  /* An order id minted here, so the first KOT does not have to come back
     before the screen knows what order it is looking at. The server takes
     the id it is given, which is what makes the optimistic draw safe. */
  function newOrderId() {
    const bytes = new Uint8Array(6);
    const crypto = globalThis.crypto;
    if (crypto && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let hex = '';
    for (const b of bytes) hex += b.toString(16).padStart(2, '0');
    return 'ORD-' + hex.toUpperCase();
  }

  /* Settle has to wait for the kitchen tickets to actually reach the server,
     because the bill is built from the lines stored there. */
  let kotInFlight = Promise.resolve();

  function drawSteps() {
    const hasDraft = draft.length > 0;
    const hasOrder = openLines.length > 0;
    const steps = [
      { n: 1, label: tr('Add items'), done: hasOrder || hasDraft, now: !hasDraft && !hasOrder },
      { n: 2, label: tr('Send to kitchen'), done: hasOrder, now: hasDraft },
      { n: 3, label: tr('Bill & settle'), done: false, now: hasOrder && !hasDraft }
    ];
    clear(stepRow);
    for (const step of steps) {
      stepRow.appendChild(el('span', {
        class: `ordstep${step.now ? ' is-now' : ''}${step.done ? ' is-done' : ''}`
      }, [
        el('span', { class: 'ordstep__n', text: step.done ? '\u2713' : String(step.n) }),
        el('span', { class: 'ordstep__label', text: step.label })
      ]));
    }
  }

  /**
   * The whole menu is fetched once, with every item's overrides, and the
   * order type is applied here. That makes switching between dine-in and
   * delivery instant instead of a round trip, and it means a handheld that
   * has lost signal can still take an order of any type from its cache.
   */
  let allItems = [];

  function applyType() {
    menu = menuForType(allItems, orderType);
    const set = new Set();
    for (const m of menu) if (m.category) set.add(m.category);
    categories = Array.from(set).sort();
    if (activeCat && !categories.includes(activeCat)) activeCat = '';
    drawCats();
    drawMenu();
  }

  /**
   * The menu comes off the device. It is pulled into the local copy at
   * sign-in and refreshed in the background, so opening a table does not
   * wait on a two-second round trip.
   */
  function loadMenu() {
    allItems = localdb.rows('menu');
    menuTotal = allItems.length;
    applyType();
    if (!allItems.length && !localdb.has('menu')) {
      clear(grid).appendChild(spinner(tr('Loading the menu...')));
      /* Nothing held yet: this is the very first run on this device. */
      api.tryRequest('menu_list', {}).then(async (data) => {
        if (!data) return;
        await localdb.put('menu', data);
        allItems = localdb.rows('menu');
        menuTotal = Number(data.total_items) || allItems.length;
        applyType();
      });
    }
  }

  /** After an import or an edit, pull the menu again and redraw. */
  async function refreshMenu() {
    await syncRefresh('menu');
    loadMenu();
  }

  async function loadOrder() {
    if (!orderId) { openLines = []; kots = []; drawRunning(); return; }
    const data = await api.tryRequest('order_get',
                                      { order_id: orderId, table_id: t.table_id || '' });
    if (!data) return;
    openLines = data.open_lines || [];
    kots = data.kots || [];
    drawRunning(data.preview);
  }

  /**
   * Switching the way an order is sold changes the prices and sometimes the
   * items themselves, so the menu is fetched again for the new type rather
   * than re-labelled. A table is always dine-in, so the row stays out of the
   * way there and only shows what it is.
   */
  function loadTypes() {
    const held = localdb.whole('order_types');
    orderTypes = (held && held.order_types) || [];
    if (!t.table_id && orderTypes.length
        && !orderTypes.some((x) => x.key === orderType)) {
      orderType = orderTypes[0].key;
    }
    drawTypes();
  }

  function drawTypes() {
    clear(typeRow);
    /* A table is dine-in, and the bar across the top already says so. */
    if (t.table_id) return;
    const usable = orderTypes.filter((x) => x.makes_kot);
    if (usable.length < 2) return;
    for (const type of usable) {
      typeRow.appendChild(el('button', {
        class: `chip${type.key === orderType ? ' is-on' : ''}`,
        text: tr(type.name),
        onClick: async () => {
          if (type.key === orderType) return;
          orderType = type.key;
          drawTypes();
          applyType();
          drawRunning(openLines.length ? localPreview(openLines) : null);
        }
      }));
    }
    const def = orderTypes.find((x) => x.key === orderType);
    /* Takeaway asks for a customer too. Only the address types offered any
       way of entering one, so a takeaway order carried no name at all and
       the screen that calls out the order had nothing to call. */
    if (def && (def.needs_address || def.needs_customer)) {
      const done = def.needs_address ? !!delivery.address : !!(delivery.name || delivery.mobile);
      typeRow.appendChild(el('button', {
        class: `chip ${done ? '' : 'chip--need'}`, type: 'button',
        text: done
          ? (delivery.name || tr('Change details'))
          : (def.needs_address ? tr('Add address') : tr('Add customer')),
        onClick: deliveryDialog
      }));
    }
  }

  function deliveryDialog() {
    const def = orderTypes.find((x) => x.key === orderType);
    const wantsAddress = !!(def && def.needs_address);

    /* The name was never asked for anywhere, yet the deliveries screen has
       always had a column for it - so every row read as a blank where the
       customer should be, and the only way to know whose order it was was
       to ring the number. */
    const custName = input({ value: delivery.name, autocomplete: 'name' });
    const mob = input({ value: delivery.mobile, inputmode: 'tel', autocomplete: 'tel' });
    const addr = el('textarea', { class: 'input', rows: 3 });
    addr.value = delivery.address;
    const rider = input({ value: delivery.rider });

    modal({
      title: wantsAddress ? tr('Delivery details') : tr('Customer'), width: '440px',
      body: el('div', {}, [
        field(tr('Customer name'), custName,
              { hint: tr('Shown on the ticket and when the order is called out.') }),
        field(tr('Customer mobile'), mob),
        wantsAddress ? field(tr('Address'), addr,
                             { hint: tr('Where the order has to reach.') }) : null,
        wantsAddress ? field(tr('Rider'), rider, { hint: tr('Optional.') }) : null
      ]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost', value: false },
        { label: tr('Save'), class: 'btn--primary', onClick: (close) => {
            if (wantsAddress && !addr.value.trim()) {
              toastErr(tr('A delivery needs an address.')); return;
            }
            if (def && def.needs_customer && !custName.value.trim() && !mob.value.trim()) {
              toastErr(tr('Enter a name or a mobile number.')); return;
            }
            delivery.name = custName.value.trim();
            delivery.mobile = mob.value.trim();
            delivery.address = wantsAddress ? addr.value.trim() : delivery.address;
            delivery.rider = wantsAddress ? rider.value.trim() : delivery.rider;
            drawTypes();
            close(true);
          } }
      ]
    });
  }

  function drawCats() {
    clear(catsRow);
    const live = menu.filter((m) => m.is_active !== false && m.is_active !== 'false');
    /* The count next to a category is the quickest way to see that a menu
       import worked, or that a whole section has gone sold out. */
    const mk = (label, value, n) => el('button', {
      class: `chip${activeCat === value ? ' is-on' : ''}`,
      onClick: () => { activeCat = value; drawCats(); drawMenu(); }
    }, [
      el('span', { class: 'chip__label', text: label }),
      el('span', { class: 'chip__n', text: String(n) })
    ]);
    catsRow.appendChild(mk(tr('All'), '', live.length));
    for (const c of categories) {
      catsRow.appendChild(mk(c, c, live.filter((m) => m.category === c).length));
    }
  }

  function drawMenu() {
    const term = search.value.trim().toLowerCase();
    const visible = menu.filter((m) => {
      if (m.is_active === false || m.is_active === 'false') return false;
      if (activeCat && m.category !== activeCat) return false;
      if (!term) return true;
      return String(m.name || '').toLowerCase().includes(term)
          || String(m.code || '').toLowerCase() === term;
    });

    const at = grid.scrollTop;
    clear(grid);
    applyTillView(grid);
    if (!visible.length) {
      grid.appendChild(emptyMenuState(term));
      return;
    }
    const shown = visible.slice(0, 300);
    const pics = shown.map((m) => photos.photoFor(m.product_id));
    const withPics = pics.some(Boolean);
    shown.forEach((m, i) => {
      const soldOut = m.is_sold_out === true || m.is_sold_out === 'true';
      const add = () => {
        if (soldOut) { toastWarn(tr('{name} is sold out.', { name: m.name })); return; }
        addDraft(m);
      };
      grid.appendChild(itemTile({
        name: m.name, price: m.price, photo: pics[i], withPics, out: soldOut,
        note: soldOut ? tr('Sold out') : '',
        /* A product from the shop shelf is marked VEG only because nobody
           was asked, and detergent has no business saying so. */
        meta: m.product_id && String(m.food_type || 'VEG') === 'VEG' ? '' : foodWord(m.food_type),
        qty: round2(draft.reduce((n, d) => n + (d.item_id === m.item_id ? d.qty : 0), 0)),
        onAdd: add,
        onLess: () => {
          for (let k = draft.length - 1; k >= 0; k -= 1) {
            if (draft[k].item_id !== m.item_id) continue;
            draft[k].qty = round2(draft[k].qty - 1);
            if (draft[k].qty <= 0) draft.splice(k, 1);
            break;
          }
          drawDraft();
        }
      }));
    });
    grid.scrollTop = at;
  }

  /**
   * Three different nothings, and each wants a different next step:
   * the search found nothing, this order type has nothing on it, or the
   * business has never built a menu. The last one is the one that made
   * Dining look broken, so it gets a button that fixes it.
   */
  function emptyMenuState(term) {
    if (term) {
      return emptyState(tr('Nothing matches "{term}".', { term }),
                        tr('Try a shorter word, or clear the search.'));
    }
    /* The way in used to be offered only while the menu was completely
       empty. One item was enough to hide it forever, so a kitchen that had
       added a single dish by hand could never bring the rest of the
       catalogue across and had no way to reach menu items at all. */
    const box = menuTotal > 0
      ? el('div', { class: 'empty' }, [
          el('p', { class: 'empty__title',
                    text: tr('Nothing on the menu for {type} yet.', { type: typeName(orderType) }) }),
          el('p', { class: 'empty__hint',
                    text: tr('Items added in Products & Stock come here by themselves. Anything from before that can be brought across now.') })
        ])
      : el('div', { class: 'empty' }, [
          el('p', { class: 'empty__title', text: tr('Your menu is empty.') }),
          el('p', { class: 'empty__hint',
                    text: tr('Anything you add in Products & Stock appears here by itself. Items from before this can be brought across in one go.') })
        ]);
    if (can('menu_import_products')) {
      box.appendChild(el('button', {
        class: 'btn btn--primary mt-3',
        onClick: async (ev) => {
          const btn = ev.currentTarget;
          btn.disabled = true;
          try {
            const res = await api.request('menu_import_products', {});
            toastOk(res && res.added_count
              ? tr('{n} items added to the menu.', { n: res.added_count })
              : tr('Nothing new to bring across.'));
            await refreshMenu();
          } catch (err) {
            toastErr(err.message);
            btn.disabled = false;
          }
        }
      }, [icon('download', 15), tr('Bring my products across')]));
    }
    if (can('product_save')) {
      /* This used to open a 'menu' tab on the catalogue screen. There has
         never been such a tab, so the button went nowhere. Products &
         Stock is where items are added now, and what is added there
         arrives here on its own. */
      box.appendChild(el('button', {
        class: 'btn mt-2', text: tr('Add an item'),
        onClick: () => go('PRODUCTS')
      }));
    }
    return box;
  }

  function typeName(key) {
    const found = (orderTypes || []).find((t) => t.key === key);
    return found ? tr(found.name) : tr('this order type');
  }

  function addDraft(m) {
    const variants = parseJson(m.variants_json, []);
    if (variants.length) { variantDialog(m, variants, pushDraft); return; }
    pushDraft({ item_id: m.item_id, code: m.code, name: m.name, qty: 1,
                price: Number(m.price) || 0, variant: '', addons: [], notes: '',
                gst_rate: Number(m.gst_rate) || 0, station: m.station || '' });
  }

  function pushDraft(line) {
    const same = draft.find((d) => d.item_id === line.item_id
                                && d.variant === line.variant && !d.notes && !line.notes);
    if (same) same.qty = round2(same.qty + line.qty);
    else draft.push(line);
    drawDraft();
  }

  function drawDraft() {
    clear(draftBox);
    if (!draft.length) {
      draftBox.appendChild(el('p', { class: 'cart__none',
        text: tr('Tap items from the menu, then send the KOT.') }));
    }
    draft.forEach((line, index) => {
      draftBox.appendChild(el('div', { class: 'line' }, [
        el('div', { class: 'line__name',
                    text: line.name + (line.variant ? ` (${line.variant})` : '') }),
        el('div', { class: 'line__amt', text: money(round2(line.qty * line.price)) }),
        el('button', { class: 'line__edit', type: 'button',
                       onClick: () => noteDialog(line, drawDraft) }, [
          line.notes ? el('span', { class: 'kot-line__note', text: line.notes }) : null,
          el('span', { class: 'line__editword' }, [icon('edit', 13),
            line.notes ? tr('Edit') : tr('Note for the kitchen')])
        ]),
        stepper({ qty: line.qty, name: line.name, onChange: (n) => {
          if (n <= 0) draft.splice(index, 1);
          else line.qty = n;
          drawDraft();
        } })
      ]));
    });
    /* The tiles carry how many of each are on the ticket. */
    if (allItems.length) drawMenu();
    /* Adding the first item is what moves you from "pick items" to "send
       to the kitchen", so the steps have to follow the draft too. */
    drawSteps();
    drawActions();
  }

  /* SENDING and QUEUED are states this screen invents while a ticket is in
     the air, so they need words of their own; everything else is the
     kitchen's own status and already reads properly. */
  function statusLabel(status) {
    if (status === 'SENDING') return tr('Sending');
    if (status === 'QUEUED') return tr('Waiting for network');
    return status;
  }

  function drawRunning(preview) {
    clear(runningBox);
    if (!openLines.length) {
      runningBox.appendChild(el('p', { class: 'cart__none', text: tr('No KOT sent yet.') }));
    }
    for (const line of openLines) {
      /* A part-cancelled line still shows what is actually left to pay for. */
      const left = line.remaining_qty === undefined ? Number(line.qty) || 0
                                                    : Number(line.remaining_qty) || 0;
      runningBox.appendChild(el('div', { class: `line${line.pending ? ' line--pending' : ''}` }, [
        el('div', { class: 'line__name', text: line.name }),
        el('div', { class: 'line__amt', text: money(round2(left * line.price)) }),
        el('div', { class: 'line__meta' }, [
          el('span', { text: `${fmtQty(left)} \u00D7 ${money(line.price)}` }),
          line.status ? badge(statusLabel(line.status),
                              line.status === 'READY' ? 'ok' : 'warn') : null
        ])
      ]));
    }

    clear(totalsBox);
    if (preview) {
      const row = (label, value, cls = '') => el('div', { class: `total-row ${cls}` }, [
        el('span', { text: label }), el('span', { text: value })
      ]);
      appendAll(totalsBox, [
        row(tr('Items'), money(preview.taxable_amount)),
        gstOf(preview) ? row(tr('GST'), money(gstOf(preview))) : null,
        Number(preview.service_charge_amount)
          ? row(tr('Service charge'), money(preview.service_charge_amount)) : null,
        Number(preview.packaging_charge)
          ? row(tr('Packing and delivery'), money(preview.packaging_charge)) : null,
        row(tr('Total'), money(preview.net_amount), 'total-row--grand')
      ]);
    }
    /* The bar across the top carries the same number, so it is visible
       whichever half of the screen someone is looking at. */
    owed = preview ? Number(preview.net_amount) || 0 : 0;
    runningTotal.textContent = money(owed);
    const sub = panel.querySelector('#ord-sub');
    if (sub) {
      const bits = [];
      if (orderType) bits.push(typeName(orderType));
      if (kots.length) bits.push(tr('{n} KOT', { n: kots.length }));
      if (Number(t.guest_count) > 0) bits.push(tr('{n} guests', { n: t.guest_count }));
      sub.textContent = bits.join('  \u00B7  ');
    }
    drawSteps();
    drawActions();
  }

  const localPreview = (lines) => localPreviewFor(lines, { orderType });

  function drawActions() {
    clear(actionsBox);
    const hasDraft = draft.length > 0;
    const hasOrder = openLines.length > 0;
    const canSettle = hasOrder && can('dining_settle');
    const settle = async (ev) => {
      /* The bill is assembled from the lines the server holds, so a
         ticket still in the air has to land first. It almost always
         already has. */
      const btn = ev && ev.currentTarget;
      if (openLines.some((line) => line.pending)) {
        if (btn) { btn.disabled = true; btn.textContent = tr('Finishing the KOT\u2026'); }
        await kotInFlight;
        if (btn) { btn.disabled = false; btn.textContent = tr('Settle / Bill'); }
        if (openLines.some((line) => line.status === 'QUEUED')) {
          toastErr(tr('This KOT has not reached the server yet. '
                    + 'Settle it once you are back online.'));
          return;
        }
      }
      settleDialog(orderId, Object.assign({}, t, { order_type: orderType }), openLines,
                   () => { dialog.close(true); }, delivery);
    };
    sheet.update({
      count: draft.length || openLines.length,
      total: hasDraft
        ? round2(draft.reduce((sum, d) => sum + d.qty * d.price, 0)) : owed,
      next: hasDraft
        ? { label: tr('Send KOT'), disabled: !can('kot_create'), onClick: sendKot }
        : { label: tr('Settle / Bill'), disabled: !canSettle, onClick: settle }
    });

    appendAll(actionsBox, [
      el('button', {
        class: 'btn btn--primary btn--lg', disabled: !hasDraft || !can('kot_create'),
        text: hasDraft ? tr('Send KOT ({n} items)', { n: draft.length }) : tr('Send KOT'),
        onClick: sendKot
      }),
      el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn', text: tr('KOT list'), disabled: !kots.length,
                       onClick: () => kotListDialog(kots, loadOrder) }),
        el('button', { class: 'btn btn--primary', text: tr('Settle / Bill'),
                       disabled: !canSettle, onClick: settle })
      ]),

      /* A greyed-out button with no reason next to it is the most common
         way an app looks broken. Say what is missing. */
      !canSettle ? el('p', { class: 'faint ta-c',
        text: !can('dining_settle') ? whyNot('dining_settle')
            : hasDraft ? tr('Send the KOT first, then settle.')
            : tr('Nothing ordered on this yet.') }) : null,

      /* A table seated by mistake, with nothing ordered, has to be
         releasable from here. Otherwise it stays red all evening. */
      (!hasOrder && !hasDraft && t.table_id && can('table_set_status'))
        ? el('button', {
            class: 'btn', text: tr('Free this table'),
            onClick: async () => {
              try {
                await api.request('table_set_status',
                  { table_id: t.table_id, status: 'FREE', guest_count: 0 });
                toastOk(tr('{name} is free again.', { name: t.table_name }));
                dialog.close(true);
              } catch (err) { toastErr(err.message); }
            }
          })
        : null
    ]);
  }

  async function sendKot() {
    if (!draft.length) return;
    const def = orderTypes.find((x) => x.key === orderType);
    if (def && def.needs_address && !delivery.address) {
      toastErr(tr('A delivery needs an address.'));
      deliveryDialog();
      return;
    }
    if (def && def.needs_customer && !delivery.name && !delivery.mobile) {
      toastErr(tr('Enter a name or a mobile number.'));
      deliveryDialog();
      return;
    }

    if (!orderId) orderId = newOrderId();
    const sending = draft.slice();
    const payload = {
      order_id: orderId,
      table_id: t.table_id || '',
      order_type: orderType,
      guest_count: t.guest_count || 0,
      delivery_address: delivery.address,
      delivery_rider: delivery.rider,
      delivery_mobile: delivery.mobile,
      customer_mobile: delivery.mobile,
      customer_name: delivery.name,
      items: sending.map((d) => ({
        item_id: d.item_id, code: d.code, qty: d.qty,
        variant: d.variant || '', addons: d.addons || [], notes: d.notes || ''
      }))
    };

    /* The screen moves now. Waiting on the network here is what made taking
       an order feel slow, and nothing on this screen needs the server's
       answer to be correct: the lines, the steps and the total are all
       things we already know. */
    const optimistic = sending.map((d) => ({
      item_id: d.item_id, name: d.name, qty: d.qty, remaining_qty: d.qty,
      price: d.price, gst_rate: d.gst_rate || 0, variant: d.variant || '',
      addons: d.addons || [], note: d.notes || '', station: d.station || '',
      status: 'SENDING', pending: true
    }));
    openLines = openLines.concat(optimistic);
    draft.length = 0;
    drawDraft();
    drawRunning(localPreview(openLines));
    sheet.toggle(false);

    const settled = api.request('kot_create', payload).then((result) => {
      orderId = result.order_id || (result.kot && result.kot.order_id) || orderId;
      const sent = (result.kots && result.kots[0]) || result.kot || {};
      toastOk(sent.order_token
        ? tr('KOT sent. Token {token}.', { token: sent.order_token })
        : tr('{no} sent to the kitchen.', { no: sent.kot_no || 'KOT' }));
      /* Printing waits for the real ticket, because the kitchen slip
         carries the KOT number and the server is the one that issues it. */
      afterSend(result.kots || (result.kot ? [result.kot] : [])).catch(() => {});
      if (result.open_lines) {
        openLines = result.open_lines;
        kots = result.all_kots || kots;
        drawRunning(result.preview);
      } else {
        return loadOrder();
      }
    }).catch((err) => {
      if (err instanceof ApiError && err.isQueued) {
        /* It is in the outbox, so the lines on screen are what will happen
           once there is signal. Leave them, just say so. */
        for (const line of openLines) if (line.pending) line.status = 'QUEUED';
        drawRunning(localPreview(openLines));
        toastWarn(err.message);
        return;
      }
      /* The server refused it, so the items never went to the kitchen.
         Put them back in the pad rather than leaving a ticket on screen
         that nobody is cooking. */
      openLines = openLines.filter((line) => !line.pending);
      for (const d of sending) draft.push(d);
      drawDraft();
      drawRunning(openLines.length ? localPreview(openLines) : null);
      toastErr(err.message);
    });

    kotInFlight = kotInFlight.then(() => settled).catch(() => {});
  }

  search.addEventListener('input', debounce(() => { drawMenu(); grid.scrollTop = 0; }, 180));

  loadTypes();
  loadMenu();
  await loadOrder();
  drawDraft();
  takeFocus(search);
}

function parseJson(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch (err) { return fallback; }
}

function variantDialog(m, variants, onPick) {
  const body = el('div', { class: 'stack--tight' },
    variants.map((v) => el('button', {
      class: 'btn btn--ghost btn--block', style: 'justify-content:space-between',
      onClick: () => {
        dialog.close(true);
        onPick({ item_id: m.item_id, code: m.code, name: m.name, qty: 1,
                 price: Number(v.price) || 0, variant: v.name, addons: [], notes: '',
                 gst_rate: Number(m.gst_rate) || 0, station: m.station || '' });
      }
    }, [el('span', { text: v.name }), el('span', { text: money(v.price) })])));
  const dialog = modal({ title: m.name, body, width: '380px' });
}

function noteDialog(line, redraw) {
  const note = input({ value: line.notes || '', placeholder: tr('For example: less spicy, Jain') });
  const quick = [tr('Less spicy'), tr('More spicy'), tr('Jain'), tr('No onion'),
                 tr('Extra hot'), tr('Parcel')];
  modal({
    title: `Note \u00B7 ${line.name}`, width: '420px',
    body: el('div', {}, [
      field(tr('Note'), note),
      el('div', { class: 'btn-row' }, quick.map((q) =>
        el('button', { class: 'btn btn--sm', type: 'button', text: q,
                       onClick: () => { note.value = note.value ? `${note.value}, ${q}` : q; } })))
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: (close) => {
          line.notes = note.value.trim(); close(true); redraw();
        } }
    ]
  });
}

function kotListDialog(kots, onChange) {
  const body = el('div', { class: 'stack' }, kots.map((k) => el('div', { class: 'card' }, [
    el('div', { class: 'row', style: 'justify-content:space-between' }, [
      el('strong', { text: k.kot_no || tr('KOT') }),
      badge(k.status, k.status === 'READY' ? 'ok' : (k.status === 'CANCELLED' ? 'err' : 'warn'))
    ]),
    el('p', { class: 'faint', text: `${k.station || ''} \u00B7 ${fmtTime(k.placed_at || k.created_at)}` }),
    el('div', { class: 'mt-3' }, (k.items || []).map((i) =>
      el('div', { class: 'kot-line' }, [
        el('span', { class: 'kot-line__qty', text: fmtQty(i.qty) }),
        el('span', { text: i.name }),
        (i.note || i.notes) ? el('span', { class: 'kot-line__note', text: i.note || i.notes }) : null
      ]))),
    el('div', { class: 'btn-row mt-3' }, [
      el('button', { class: 'btn btn--sm',
                     onClick: () => printKot(k, { cancelled: k.status === 'CANCELLED' }) },
         [icon('print', 14), tr('Print KOT')]),
      can('kot_cancel') && k.status !== 'CANCELLED' ? el('button', {
        class: 'btn btn--sm btn--danger', text: tr('Cancel KOT'),
        onClick: async () => {
          const pin = await pinBox(tr('Manager PIN to cancel this KOT'));
          if (!pin) return;
          try {
            const done = await api.request('kot_cancel', {
              kot_id: k.kot_id, manager_pin: pin, reason: tr('Cancelled from the floor') });
            afterCancel(done && done.kot).catch(() => {});
            toastOk(tr('KOT cancelled.'));
            dialog.close(true); onChange();
          } catch (err) { toastErr(err.message); }
        }
      }) : null
    ])
  ])));
  const dialog = modal({ title: tr('KOT history'), body, width: '620px' });
}

/* ======================================================================
 * Settle
 * ==================================================================== */

/**
 * The exact same arithmetic the server does for an open order, run here so
 * the screen can move the instant something happens instead of seconds
 * later. The server's figure still overwrites this one whenever it lands,
 * so this is never the version that ends up on a bill - it is only ever
 * what is shown while the real one is on its way.
 *
 * Charges can be overridden, because the settle screen lets a cashier
 * change the packaging, the tip and the service charge before taking the
 * money, and the figure in the Cash box has to follow what they changed.
 */
function gstOf(preview) {
  return round2((Number(preview.cgst_amount) || 0) + (Number(preview.sgst_amount) || 0)
              + (Number(preview.igst_amount) || 0));
}

/* What each way of ordering adds, as the server has it: a table pays the
   service charge and never the packing, a parcel the other way round, and
   a delivery pays for the trip as well. */
function chargesFor(orderType) {
  const type = orderType || 'DINE_IN';
  const packs = type === 'TAKEAWAY' || type === 'DELIVERY';
  return {
    service: type === 'DINE_IN' && settingBool('dining.service_charge_enabled', false)
      ? settingNum('dining.service_charge_pct', 0) : 0,
    packaging: packs ? settingNum('dining.packaging_charge', 0) : 0,
    delivery: type === 'DELIVERY' ? settingNum('dining.delivery_charge', 0) : 0
  };
}

function localPreviewFor(lines, over) {
  const o = over || {};
  const usual = chargesFor(o.orderType);
  const gst = chargesGst();
  let taxable = 0, cgst = 0, sgst = 0;
  for (const L of lines) {
    const addonUnit = (L.addons || [])
      .reduce((sum, a) => sum + (Number(a.price) || 0), 0);
    const rate = round2((Number(L.price) || 0) + addonUnit);
    const qtyLeft = L.remaining_qty === undefined ? Number(L.qty) || 0
                                                  : Number(L.remaining_qty) || 0;
    const net = round2(qtyLeft * rate);
    const tax = gst ? round2(net * (Number(L.gst_rate) || 0) / 100) : 0;
    const half = round2(tax / 2);
    taxable = round2(taxable + net);
    cgst = round2(cgst + half);
    sgst = round2(sgst + round2(tax - half));
  }
  const pct = o.servicePct !== undefined ? Number(o.servicePct) || 0 : usual.service;
  const service = pct > 0 ? round2(taxable * pct / 100) : 0;
  const packaging = round2((o.packaging !== undefined ? Number(o.packaging) || 0
                                                      : usual.packaging) + usual.delivery);
  const tip = round2(Number(o.tip) || 0);
  const before = round2(taxable + cgst + sgst + service + packaging + tip);
  const net = settingBool('tax.round_off', true) ? Math.round(before) : before;
  return {
    taxable_amount: taxable, cgst_amount: cgst, sgst_amount: sgst, igst_amount: 0,
    service_charge_amount: service, packaging_charge: packaging, tip_amount: tip,
    round_off: round2(net - before), net_amount: net
  };
}


function settleDialog(orderId, t, openLines, onDone, known) {
  /* Set once the dialog has been taken off screen, so a refusal arriving
     afterwards knows to speak through a toast instead of an error line
     nobody can see. */
  let closed = false;
  const mode = select([
    { value: 'FULL', label: tr('Whole bill') },
    { value: 'ITEMS', label: tr('Split by item') },
    { value: 'EQUAL', label: tr('Split equally') }
  ]);
  const equalParts = input({ type: 'number', min: '2', class: 'input input--num', value: '2' });
  const kind = t.order_type || 'DINE_IN';
  const usual = chargesFor(kind);
  const packs = kind === 'TAKEAWAY' || kind === 'DELIVERY';
  const scPct = input({ type: 'number', step: '0.01', class: 'input input--num',
                        inputmode: 'decimal', value: String(usual.service || '') });
  const packaging = input({ type: 'number', step: '0.01', class: 'input input--num',
                            inputmode: 'decimal', value: String(usual.packaging || '') });
  const tip = input({ type: 'number', step: '0.01', class: 'input input--num',
                      inputmode: 'decimal', value: '' });
  const moneyBox = () => input({ type: 'number', step: '0.01', inputmode: 'decimal',
                                 class: 'input input--num' });
  const cash = moneyBox();
  const upi = moneyBox();
  const card = moneyBox();
  const val = (node) => Number(node.value) || 0;

  /* What the table owes, worked out the same way the running total is and
     the same way the server will. */
  function dueNow() {
    return localPreviewFor(pickedLines(), {
      orderType: kind, packaging: val(packaging), tip: val(tip), servicePct: val(scPct)
    }).net_amount;
  }

  /* One tap for the usual table: the whole of it, one way. The boxes are
     there for the table that splits. */
  let pays = 'CASH';
  const amount = el('p', { class: 'pay__amount' });
  const modes = el('div', { class: 'pay__modes' });
  function drawPay() {
    const due = dueNow();
    amount.textContent = money(due);
    if (pays !== 'SPLIT') {
      cash.value = pays === 'CASH' ? String(due) : '';
      upi.value = pays === 'UPI' ? String(due) : '';
      card.value = pays === 'CARD' ? String(due) : '';
    }
    clear(modes);
    for (const [key, label] of [['CASH', tr('Cash')], ['UPI', tr('UPI')], ['CARD', tr('Card')]]) {
      modes.appendChild(el('button', {
        class: `pay__mode${pays === key ? ' is-on' : ''}`, type: 'button', text: label,
        onClick: () => { pays = key; drawPay(); }
      }));
    }
  }
  for (const node of [cash, upi, card]) {
    node.addEventListener('input', () => { pays = 'SPLIT'; drawPay(); });
  }
  /* Whoever was named when the order was taken. These boxes started empty
     every time, so a takeaway that already knew the customer asked the
     cashier to type the same name again - and a bill went out with nobody
     on it whenever they did not. */
  const custName = input({ placeholder: tr('Name (optional)'),
                           value: (known && known.name) || (t && t.customer_name) || '' });
  const custMobile = input({ type: 'tel', placeholder: tr('Mobile (optional)'),
                             value: (known && known.mobile) || (t && t.customer_mobile) || '' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  const itemsBox = el('div', { class: 'stack--tight' });
  const picks = new Map();

  for (const line of openLines) {
    const max = Number(line.qty) || 0;
    const qtyIn = input({ type: 'number', min: '0', max: String(max), step: '0.001',
                          class: 'input input--num', value: '0' });
    picks.set(line, qtyIn);
    itemsBox.appendChild(el('div', { class: 'row row--tight' }, [
      el('div', { style: 'flex:1 1 auto' }, [
        el('div', { class: 'strong', text: line.name }),
        el('div', { class: 'faint', text: `${fmtQty(max)} \u00D7 ${money(line.price)}` })
      ]),
      el('div', { style: 'flex:0 0 90px' }, [qtyIn])
    ]));
  }

  const itemsWrap = el('div', { style: 'display:none' }, [
    el('p', { class: 'field__label', text: tr('Which items go on this bill?') }), itemsBox
  ]);
  const equalWrap = el('div', { style: 'display:none' }, [
    field(tr('How many splits'), equalParts, { hint: tr('Splits the bill into equal parts') })
  ]);

  /* The lines this bill is for: all of them, or the ones picked out when
     one person is paying for their own. */
  function pickedLines() {
    if (mode.value === 'EQUAL') {
      const parts = Math.max(1, Math.round(Number(equalParts.value) || 1));
      return openLines.map((line) => {
        const left = line.remaining_qty === undefined ? Number(line.qty) || 0
                                                      : Number(line.remaining_qty) || 0;
        const share = round2(left / parts);
        return Object.assign({}, line, { qty: share, remaining_qty: share });
      });
    }
    if (mode.value !== 'ITEMS') return openLines;
    const out = [];
    for (const [line, node] of picks.entries()) {
      const q = Number(node.value) || 0;
      if (q > 0) out.push(Object.assign({}, line, { qty: q, remaining_qty: q }));
    }
    return out;
  }

  mode.addEventListener('change', () => {
    itemsWrap.style.display = mode.value === 'ITEMS' ? 'block' : 'none';
    equalWrap.style.display = mode.value === 'EQUAL' ? 'block' : 'none';
    drawPay();
  });

  /* Anything that moves the amount due moves what is being asked for. */
  for (const node of [packaging, tip, scPct, equalParts].concat(Array.from(picks.values()))) {
    node.addEventListener('input', drawPay);
  }

  const more = el('div', { class: 'pay__more', hidden: 'hidden' }, [
    el('div', { class: 'field-row field-row--3' }, [
      field(tr('Cash'), cash), field(tr('UPI'), upi), field(tr('Card'), card)
    ]),
    field(tr('How to settle'), mode),
    itemsWrap, equalWrap,
    el('div', { class: 'field-row field-row--2' }, [
      packs ? field(tr('Packaging'), packaging) : field(tr('Service charge %'), scPct),
      field(tr('Tip'), tip)
    ])
  ]);
  const moreToggle = el('button', {
    class: 'pay__split', type: 'button', text: tr('Split, tip and charges'),
    onClick: () => {
      more.hidden = !more.hidden;
      moreToggle.textContent = more.hidden ? tr('Split, tip and charges') : tr('Hide these');
    }
  });

  const body = el('div', { class: 'pay' }, [
    el('div', { class: 'pay__head' }, [
      el('p', { class: 'pay__label', text: tr('To collect') }), amount
    ]),
    error,
    modes,
    /* Show the customer a code for exactly what is left to pay, so they
       cannot scan the wrong figure. Confirming it fills the UPI box. */
    qrButton({
      amountFn: () => {
        const left = round2(dueNow() - val(cash) - val(upi) - val(card));
        return left > 0 ? left : dueNow();
      },
      noteFn: () => t.table_name || '',
      onPaid: (paid) => {
        if (paid >= dueNow()) { pays = 'UPI'; drawPay(); return; }
        pays = 'SPLIT';
        upi.value = String(round2(val(upi) + paid));
        cash.value = String(Math.max(0, round2(dueNow() - val(upi) - val(card))));
        drawPay();
      }
    }),
    el('div', { class: 'field-row field-row--2 mt-3' }, [
      field(tr('Customer name'), custName), field(tr('Mobile'), custMobile)
    ]),
    moreToggle,
    more
  ]);
  drawPay();

  modal({
    title: tr('Settle \u00B7 {name}', { name: t.table_name }), body, width: '560px',
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Create bill'), class: 'btn--primary', onClick: async (close) => {
          const payload = {
            order_id: orderId,
            table_id: (t && t.table_id) || '',
            service_charge_enabled: val(scPct) > 0,
            service_charge_pct: val(scPct),
            packaging_charge: val(packaging),
            tip_amount: val(tip),
            payments: { cash: val(cash), upi: val(upi), card: val(card) }
          };
          const short = round2(dueNow() - val(cash) - val(upi) - val(card));
          if (short > 0.01) {
            showErr(error, tr('{amount} is still to be paid.', { amount: money(short) }));
            return;
          }

          const mob = custMobile.value.trim() ? normalizeMobile(custMobile.value) : '';
          if (custName.value.trim() || mob) {
            payload.customer = { name: custName.value.trim(), mobile: mob };
          }

          if (mode.value === 'ITEMS') {
            const items = [];
            for (const [line, node] of picks.entries()) {
              const q = Number(node.value) || 0;
              if (q > 0) items.push({ key: line.key, qty: q });
            }
            if (!items.length) { showErr(error, tr('Choose at least one item.')); return; }
            payload.items = items;
          } else if (mode.value === 'EQUAL') {
            const parts = Number(equalParts.value) || 0;
            if (parts < 2) { showErr(error, tr('At least 2 parts are needed.')); return; }
            payload.equal_split = { parts, paying_parts: 1 };
          }

          try {
            /* The same reasoning as the retail counter: settling a table
               takes the server the better part of half a minute, and the
               waiter stood through all of it holding the customer's cash.
               The money is counted and the table is done; the invoice
               number and the receipt arrive a moment later and the floor
               plan catches up then. */
            const pending = api.request('dining_settle', payload);
            closed = true;
            close(true);
            toastOk(tr('Settling the table\u2026'));
            onDone();
            const result = await pending;
            toastOk(tr('Bill created: {no}', { no: (result.bill && result.bill.invoice_no) || '' }));
            if (settingBool('pos.auto_print', true)) openPrint(result);
            onDone();
            return;
          } catch (err) {
            if (err instanceof ApiError && err.isQueued) {
              if (!closed) close(true);
              toastWarn(err.message); onDone(); return;
            }
            /* Already off screen, so the only place left to say it is a
               toast - and the table is still open, so it can be settled
               again. */
            if (closed) {
              toastErr(tr('That table did not settle: {why}', { why: err.message }));
              onDone();
              return;
            }
            showErr(error, err.message);
          }
        } }
    ]
  });
}

function showErr(node, message) {
  node.textContent = message;
  node.style.display = message ? 'block' : 'none';
}

/* ======================================================================
 * Table master
 * ==================================================================== */

function tableDialog(existing, onSave) {
  const t = existing || {};
  const name = input({ value: t.table_name || '' });
  const section = input({ value: t.section_name || '' });
  const capacity = input({ type: 'number', min: '1', class: 'input input--num',
                           value: t.capacity || '4' });
  const sortOrder = input({ type: 'number', class: 'input input--num', value: t.sort_order || '' });
  const notes = input({ value: t.notes || '' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: existing ? 'Table edit' : tr('New table'), width: '480px',
    body: el('div', {}, [
      error,
      field(tr('Table name / number'), name),
      el('div', { class: 'field-row' }, [
        field(tr('Section'), section, { hint: tr('For example: AC, Garden, Terrace') }),
        field(tr('Capacity'), capacity)
      ]),
      el('div', { class: 'field-row' }, [field(tr('Sort order'), sortOrder), field(tr('Note'), notes)])
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          if (!name.value.trim()) { showErr(error, tr('Enter the table name.')); return; }
          try {
            await api.request('table_save', {
              table_id: t.table_id || '',
              table_name: name.value.trim(),
              section_name: section.value.trim(),
              capacity: Number(capacity.value) || 4,
              sort_order: Number(sortOrder.value) || 0,
              notes: notes.value.trim(),
              is_active: true
            });
            toastOk(tr('Table saved.'));
            close(true); onSave();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

/* ======================================================================
 * KDS - kitchen display
 * ==================================================================== */

async function renderKds(mount, params, ctx) {
  let station = params.station || '';
  let timer = null;

  const board = el('div', { class: 'kds mt-4' });
  const counts = el('div', { class: 'grid grid--stats mb-3' });
  const stationRow = el('div', { class: 'pos__cats', style: 'border-radius:11px' });

  function drawStations() {
    clear(stationRow);
    const mk = (label, value) => el('button', {
      class: `chip${station === value ? ' is-on' : ''}`, text: label,
      onClick: () => { station = value; drawStations(); load(); }
    });
    stationRow.appendChild(mk(tr('All stations'), ''));
    for (const s of STATION_OPTIONS) stationRow.appendChild(mk(s.label, s.value));
  }

  async function load() {
    try {
      const data = await api.request('kds_feed', { station, since_minutes: 240 },
                                     { quiet: true });
      const tickets = (data && data.tickets) || [];
      const c = (data && data.counts) || {};

      appendAll(clear(counts), [
        statTile(tr('New'), c.NEW || 0),
        statTile(tr('Being made'), c.PREPARING || 0),
        statTile(tr('Ready'), c.READY || 0),
        statTile(tr('Late, over 20 min'), tickets.filter((t) => t.is_late).length)
      ]);

      clear(board);
      if (!tickets.length) {
        board.appendChild(emptyState(tr('No orders right now.'),
                                     tr('A new KOT will appear here immediately.')));
        return;
      }
      for (const k of tickets) board.appendChild(ticketCard(k, load));
    } catch (err) {
      clear(board).appendChild(emptyState(tr('Could not load the KDS.'), err.message));
    }
  }

  function statTile(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', text: String(value) })
    ]);
  }

  ctx.setActions([
    el('button', { class: 'btn btn--sm', onClick: load }, [icon('refresh', 15), tr('Refresh')])
  ]);

  drawStations();
  appendAll(clear(mount), [counts, stationRow, board]);
  await load();

  timer = setInterval(() => { load().catch(() => {}); }, 12000);

  /* A bill paid at the counter clears the kitchen's tickets at once,
     rather than up to twelve seconds later. On this device the counter
     and the kitchen screen are often the same screen. */
  const offWrote = onApi('wrote', (ev) => {
    if (ev && ev.action
        && ['dining_settle', 'kot_cancel', 'kot_create', 'bill_void'].includes(ev.action)) {
      load().catch(() => {});
    }
  });

  return () => { clearInterval(timer); if (typeof offWrote === 'function') offWrote(); };
}

function ticketCard(k, onChange) {
  const status = String(k.status || 'NEW');
  const next = status === 'NEW' ? 'PREPARING' : (status === 'PREPARING' ? 'READY' : '');
  const nextLabel = status === 'NEW' ? tr('Start cooking')
                  : (status === 'PREPARING' ? tr('Mark ready') : tr('Served'));

  return el('div', { class: `kot-card is-${status}${k.is_late ? ' is-late' : ''}` }, [
    el('div', { class: 'kot-card__head' }, [
      el('span', { class: 'kot-card__no', text: k.kot_no || '' }),
      el('span', { class: 'faint', text: k.table_name || k.order_type || '' }),
      el('span', { class: 'kot-card__age',
                   text: humanDuration(k.waiting_minutes || 0) })
    ]),
    el('div', { class: 'kot-card__body' }, (k.items || []).map((i) =>
      el('div', {}, [
        el('div', { class: 'kot-line' }, [
          el('span', { class: 'kot-line__qty', text: fmtQty(i.qty) }),
          el('span', { text: i.name + (i.variant ? ` (${i.variant})` : '') })
        ]),
        (i.note || i.notes) ? el('div', { class: 'kot-line__note', text: `** ${i.note || i.notes}` }) : null
      ]))),
    el('div', { class: 'kot-card__foot' }, [
      next && can('kot_set_status') ? el('button', {
        class: 'btn btn--primary btn--sm btn--block', text: nextLabel,
        onClick: async () => {
          try {
            await api.request('kot_set_status', { kot_id: k.kot_id, status: next });
            onChange();
          } catch (err) { toastErr(err.message); }
        }
      }) : el('span', { class: 'faint', text: tr('Ready') }),
      el('button', { class: 'btn btn--sm', title: tr('Print'), onClick: () => printKot(k) },
         [icon('print', 14)])
    ])
  ]);
}

/* ======================================================================
 * Register
 * ==================================================================== */

/* ======================================================================
 * Deliveries - the rider's screen
 * ----------------------------------------------------------------------
 * One list, big rows, three things on each: where it goes, who it is for,
 * and the one button that is next. A rider is holding a phone in one hand
 * and a bag in the other, usually outside, often in the dark.
 * ==================================================================== */

async function renderDeliveries(mount, params, ctx) {
  const list = el('div', { class: 'stack' });
  /* Four numbers a rider glances at, not four cards they scroll past. */
  const counts = el('div', { class: 'deliv-counts' });
  const onlyMine = el('input', { type: 'checkbox', class: 'switch__input' });
  onlyMine.checked = ctx.role === 'DELIVERY';

  const head = el('div', { class: 'btn-row mb-3' }, [
    el('label', { class: 'check' }, [
      onlyMine, el('span', { text: tr('Only mine') })
    ]),
    el('button', { class: 'btn', text: tr('Refresh'), onClick: () => load() })
  ]);
  mount.append(counts, head, list);
  onlyMine.addEventListener('change', () => load());

  let timer = null;
  await load();
  /* The kitchen marks things ready while the rider is out; the list has
     to notice without being asked. */
  timer = setInterval(() => load().catch(() => {}), 20000);

  async function load() {
    let data;
    try {
      data = await api.request('delivery_list', { mine_only: onlyMine.checked });
    } catch (err) {
      clear(list).appendChild(el('p', { class: 'banner banner--err', text: err.message }));
      return;
    }
    const c = data.counts || {};
    clear(counts).append(
      stat(tr('Cooking'), c.COOKING || 0),
      stat(tr('Ready to pick up'), c.READY || 0),
      stat(tr('Out for delivery'), c.OUT || 0),
      stat(tr('Delivered'), c.DELIVERED || 0)
    );

    clear(list);
    /* Every other screen reads its rows through a helper that tolerates
       an answer without them. This one went straight for .length, so a
       reply of any other shape - an older server, a partial failure, a
       cached answer - took the screen out with a type error instead of
       showing an empty day. */
    const orders = Array.isArray(data.orders) ? data.orders : [];
    if (!orders.length) {
      list.appendChild(emptyState(tr('No deliveries today.'),
        tr('Orders with an address on them show up here.')));
      return;
    }
    for (const o of orders) list.appendChild(row(o, data.me));
  }

  function stat(label, n) {
    return el('div', { class: `deliv-count${n ? ' is-live' : ''}` }, [
      el('span', { class: 'deliv-count__n', text: String(n) }),
      el('span', { class: 'deliv-count__label', text: label })
    ]);
  }

  function row(o, me) {
    const ready = o.status === 'READY';
    const out = o.status === 'OUT';
    const done = o.status === 'DELIVERED';
    const mine = o.rider && o.rider === me;

    const act = done
      ? el('span', { class: 'badge badge--ok', text: tr('Delivered') })
      : out
        ? el('button', { class: 'btn btn--primary btn--lg',
                         text: mine ? tr('Delivered') : tr('Mark delivered'),
                         onClick: (ev) => move(ev, 'delivery_done', o) })
        : el('button', { class: 'btn btn--primary btn--lg', text: tr('Pick up'),
                         disabled: !ready,
                         title: ready ? '' : tr('The kitchen has not finished it yet.'),
                         onClick: (ev) => move(ev, 'delivery_take', o) });

    return el('div', { class: `deliv${done ? ' deliv--done' : ''}` }, [
      el('div', { class: 'deliv__main' }, [
        el('div', { class: 'deliv__top' }, [
          el('span', { class: 'deliv__token',
                       text: o.order_token || o.kot_no || '' }),
          badge(stageWord(o.status), done ? 'ok' : out ? 'warn' : ready ? 'ok' : 'muted'),
          o.rider ? el('span', { class: 'deliv__rider',
                                 text: tr('with {name}', { name: o.rider }) }) : null
        ]),
        el('div', { class: 'deliv__addr', text: o.address || tr('No address on this order') }),
        el('div', { class: 'deliv__meta', text: [
          o.customer_name, prettyMobile(o.customer_mobile),
          o.item_count === 1 ? tr('1 item') : tr('{n} items', { n: o.item_count }),
          money(o.amount)
        ].filter(Boolean).join('  \u00B7  ') })
      ]),
      el('div', { class: 'deliv__act' }, [
        o.customer_mobile
          ? el('a', { class: 'btn', href: `tel:${o.customer_mobile}`, text: tr('Call') })
          : null,
        act
      ])
    ]);
  }

  function stageWord(status) {
    if (status === 'DELIVERED') return tr('Delivered');
    if (status === 'OUT') return tr('Out for delivery');
    if (status === 'READY') return tr('Ready to pick up');
    return tr('Cooking');
  }

  async function move(ev, action, o) {
    const btn = ev.currentTarget;
    const was = btn.textContent;
    btn.disabled = true;
    btn.textContent = tr('\u2026');
    try {
      const res = await api.request(action, { kot_id: o.kot_id });
      toastOk(res && res.message ? res.message : tr('Done.'));
      await load();
    } catch (err) {
      toastErr(err.message);
      btn.disabled = false;
      btn.textContent = was;
    }
  }

  return () => { if (timer) clearInterval(timer); };
}

export function install() {
  registerView('DINING', {
    title: 'Dining', subtitle: 'Table map', guard: 'tables_list', render: renderDining
  });
  registerView('KDS', {
    title: 'Kitchen display', guard: 'kds_feed', render: renderKds
  });
  registerView('DELIVERIES', {
    title: 'Deliveries', subtitle: 'Orders going out',
    guard: 'delivery_list', render: renderDeliveries
  });
}

/* Exported so the amount a table owes can be checked directly. It is the
   figure the Cash box opens on and the one the running total shows, and
   it has to agree with what the server computes or a cashier is told a
   correct payment is short. */
export { localPreviewFor };

export default { install };
