/*************************************************************************
 * TX360 - shopdata.js
 * -----------------------------------------------------------------------
 * Everything one shop has in its database, for the owner of the platform,
 * without writing a line of SQL.
 *
 * Choose the shop, say why, and look: what was sold and how it was paid,
 * what does not add up, and every table underneath with a search over it.
 * It only ever reads. The reason and what was opened are written in the
 * platform's audit log and in the shop's own, and passwords and PINs do
 * not come here at all.
 *************************************************************************/

import { api } from './api.js';
import { t as tr } from './i18n.js';
import {
  appendAll, el, clear, input, select, field, table, money, badge, toastErr, modal,
  emptyState, spinner, fmtDate, fmtDateTime, todayStr, addDays, debounce, prettyMobile
} from './core.js';
import { icon } from './icons.js';

const PAGE = 50;

/* What to put in front of somebody first. The rest is one tap away, on
   the row itself. */
const FIRST = {
  bills: ['invoice_no', 'bill_date', 'bill_time', 'customer_name', 'bill_status', 'source', 'net_amount', 'paid_cash', 'paid_upi', 'user_name'],
  bill_items: ['name', 'qty', 'rate', 'discount_amount', 'gst_rate', 'line_total', 'batch_no', 'returned_qty'],
  returns: ['credit_note_no', 'return_date', 'invoice_no', 'net_amount', 'refund_mode', 'reason', 'user_name'],
  products: ['name', 'sku', 'category', 'selling_price', 'gst_rate', 'current_stock', 'low_stock_alert', 'batch_no', 'expiry_date', 'is_active'],
  stock: ['at', 'sku', 'type', 'qty_in', 'qty_out', 'balance_after', 'ref_id', 'reason'],
  customers: ['name', 'mobile', 'balance_due', 'credit_limit', 'total_business', 'last_bill_at'],
  suppliers: ['name', 'mobile', 'current_balance', 'total_purchases', 'is_active'],
  payments: ['at', 'party_type', 'party_name', 'direction', 'amount', 'mode', 'ref_no'],
  kot: ['kot_no', 'placed_at', 'table_name', 'order_type', 'station', 'status', 'waiter_name'],
  menu: ['name', 'category', 'price', 'gst_rate', 'station', 'is_active', 'is_sold_out'],
  tables: ['table_name', 'section_name', 'capacity', 'status'],
  parking: ['ticket_no', 'vehicle_no', 'vehicle_type', 'entry_at', 'exit_at', 'status', 'net_amount'],
  shifts: ['shift_date', 'entry_type', 'user_name', 'status', 'opening_cash', 'cash_sales', 'total_sales', 'variance'],
  whatsapp: ['at', 'mode', 'template_code', 'status', 'error_text'],
  audit: ['at', 'user_name', 'action', 'entity', 'entity_id', 'old_value', 'new_value', 'reason'],
  settings: ['setting_key', 'setting_value', 'updated_at'],
  staff: ['full_name', 'role', 'status', 'email', 'mobile', 'last_login_at', 'failed_attempts'],
  checkouts: ['created_at', 'plan_name', 'amount_inr', 'provider', 'status', 'payment_id', 'paid_at'],
  tickets: ['created_at', 'subject', 'status', 'message', 'admin_reply']
};
const MONEY = /(amount|price|balance_due|current_balance|opening_balance|total_|_total|paid_(cash|upi|card|credit)|credit_limit|_sales|cash$|variance|^rate$|^mrp$)/;
const NOT_MONEY = /(display|_type|_mode|_value|_id)$/;

const heading = (column) => {
  const words = column.replace(/_/g, ' ').replace(/\binr\b/, '').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function shown(column, value) {
  if (value === '' || value === null || value === undefined) return '\u2014';
  if (value === true || value === 'true' || value === 'TRUE') return tr('Yes');
  if (value === false || value === 'false' || value === 'FALSE') return tr('No');
  if (/(_at|^at)$/.test(column)) return fmtDateTime(value);
  if (/(_date)$/.test(column)) return fmtDate(value);
  if (/mobile/.test(column)) return prettyMobile(value);
  if (MONEY.test(column) && !NOT_MONEY.test(column) && Number.isFinite(Number(value))) return money(value);
  const s = String(value);
  return s.length > 90 ? `${s.slice(0, 88)}\u2026` : s;
}

/* The reason belongs to the visit, not to the click: asked once for each
   shop and sent with everything read there. */
const visits = new Map();

export async function drawShopData(host, { tenantId = '', enterShop } = {}) {
  const shops = ((await api.request('admin_tenants_list', { search: '', filter: '' })).tenants || [])
    .slice().sort((a, b) => String(a.business_name).localeCompare(String(b.business_name)));

  const out = el('div', { class: 'mt-3' });
  const find = input({ type: 'search', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'false',
                       placeholder: tr('Shop name, ID, owner, mobile or email') });
  const menu = el('div', { class: 'shoppick__menu', role: 'listbox' });
  menu.hidden = true;

  const matches = () => {
    const q = find.value.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return shops.filter((s) => !q
      || [s.business_name, s.tenant_id, s.owner_name, s.owner_email, s.city]
        .some((v) => String(v || '').toLowerCase().includes(q))
      || (digits.length > 3 && String(s.owner_mobile || '').replace(/\D/g, '').includes(digits)));
  };
  function open(on) {
    menu.hidden = !on;
    find.setAttribute('aria-expanded', String(on));
    if (!on) return;
    clear(menu);
    const found = matches().slice(0, 40);
    if (!found.length) menu.appendChild(el('p', { class: 'faint p-3', text: tr('No shop matches that.') }));
    for (const s of found) {
      menu.appendChild(el('button', {
        class: 'shoppick__row', type: 'button', role: 'option',
        /* Before the box loses the focus, which closes the list. */
        onMousedown: (ev) => ev.preventDefault(),
        onClick: () => choose(s)
      }, [
        el('span', { class: 'shoppick__main' }, [
          el('strong', { text: s.business_name || s.tenant_id }),
          el('span', { class: 'faint', text: [s.tenant_id, s.owner_name, s.city].filter(Boolean).join(' \u00B7 ') })
        ]),
        badge(s.status, s.can_write === false ? 'err' : String(s.status) === 'ACTIVE' ? 'ok' : 'info')
      ]));
    }
  }
  find.addEventListener('focus', () => { find.select(); open(true); });
  find.addEventListener('input', () => open(true));
  find.addEventListener('blur', () => setTimeout(() => open(false), 120));
  find.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { open(false); return; }
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    const found = matches();
    if (found.length) choose(found[0]);
  });

  function choose(shop) {
    find.value = shop.business_name || shop.tenant_id;
    open(false);
    find.blur();
    const reason = visits.get(shop.tenant_id);
    if (reason) showShop(out, shop, reason, enterShop);
    else askWhy(out, shop, (why) => { visits.set(shop.tenant_id, why); showShop(out, shop, why, enterShop); });
  }

  appendAll(clear(host), [
    el('div', { class: 'card' }, [
      field(tr('Which shop?'), el('div', { class: 'shoppick' }, [find, menu]),
            { hint: tr('{n} shops. Type a few letters, or choose from the list.', { n: shops.length }) })
    ]),
    out
  ]);
  if (!shops.length) clear(out).appendChild(emptyState(tr('No shops yet.')));

  const wanted = tenantId && shops.find((s) => s.tenant_id === tenantId);
  if (wanted) choose(wanted);
}

function askWhy(out, shop, onReason) {
  const why = input({ placeholder: tr('Or write it here') });
  const start = (text) => {
    if (String(text).trim().length < 5) { toastErr(tr('Please give the reason in a little detail.')); return; }
    onReason(String(text).trim());
  };
  why.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); start(why.value); } });
  appendAll(clear(out), [el('div', { class: 'card' }, [
    el('div', { class: 'card__head' }, [
      el('span', { class: 'card__title', text: tr('Why are you opening {name}?', { name: shop.business_name }) })]),
    el('p', { class: 'muted mb-3', text: tr('The shop can see this in its audit log. You can look at everything and change nothing.') }),
    el('div', { class: 'chips' }, [
      ['Customer reported a report problem', tr('Report problem')],
      ['Customer reported a bill or print problem', tr('Bill or print problem')],
      ['Customer reported a stock problem', tr('Stock problem')],
      ['Customer reported a sign-in problem', tr('Sign-in problem')],
      ['Customer asked for help with setup', tr('Help with setup')]
    ].map(([text, label]) => el('button', { class: 'chip', type: 'button', text: label, onClick: () => start(text) }))),
    el('div', { class: 'row mt-3' }, [
      el('div', { style: 'flex:1 1 220px' }, [why]),
      el('button', { class: 'btn btn--primary', type: 'button', text: tr('Open'), onClick: () => start(why.value) })
    ])
  ])]);
}

function showShop(out, shop, reason, enterShop) {
  const from = input({ type: 'date', value: addDays(todayStr(), -30) });
  const to = input({ type: 'date', value: todayStr() });
  const top = el('div');
  const what = select([{ value: 'bills', label: tr('Bills') }], { value: 'bills' });
  const search = input({ type: 'search', placeholder: tr('Search in this list') });
  const rowsBox = el('div', { class: 'mt-3' });
  let turn = 0;
  let lists = [];

  const stat = (label, value) => el('div', { class: 'stat' }, [
    el('p', { class: 'stat__label', text: label }), el('p', { class: 'stat__value', text: String(value) })]);

  async function drawTop() {
    clear(top).appendChild(spinner());
    let data;
    try {
      data = await api.request('admin_shop_open', { tenant_id: shop.tenant_id, reason, from: from.value, to: to.value });
    } catch (err) {
      clear(top).appendChild(emptyState(tr('Could not load.'), err.message));
      return;
    }
    const t = data.tenant || shop;
    const s = data.sale || {};
    lists = data.tables || [];
    const keep = what.value;
    clear(what);
    for (const x of lists) {
      what.appendChild(el('option', { value: x.key, selected: x.key === keep }, `${tr(x.label)} (${x.count})`));
    }
    what.value = keep;

    const wrong = (data.checks || []).filter((c) => c.count > 0);
    appendAll(clear(top), [
      el('div', { class: 'card mb-3' }, [
        el('div', { class: 'row', style: 'justify-content:space-between' }, [
          el('div', {}, [
            el('h3', { text: t.business_name }),
            el('p', { class: 'faint', text: [t.tenant_id, t.business_type, t.city].filter(Boolean).join(' \u00B7 ') }),
            el('p', { class: 'muted', text: [t.owner_name, t.owner_mobile ? prettyMobile(t.owner_mobile) : '', t.owner_email]
              .filter(Boolean).join(' \u00B7 ') }),
            el('p', { class: 'faint', text: tr('Plan {plan}, valid till {date}. Last used {when}.', {
              plan: t.plan_code || '\u2014', date: t.valid_until ? fmtDate(t.valid_until) : '\u2014',
              when: t.last_activity_at ? fmtDateTime(t.last_activity_at) : '\u2014' }) })
          ]),
          el('button', { class: 'btn btn--sm btn--primary', type: 'button', text: tr('Open its reports and screens'),
                         onClick: async (ev) => {
                           const btn = ev.currentTarget;
                           btn.disabled = true;
                           try { await enterShop(t, reason); }
                           catch (err) { toastErr(err.message); btn.disabled = false; }
                         } })
        ])
      ]),
      el('div', { class: 'grid grid--stats mb-3' }, [
        stat(tr('Bills'), s.completed || 0), stat(tr('Sale'), money(s.net)),
        stat(tr('Returned'), money(s.returns)), stat(tr('Sale after returns'), money(s.after_returns)),
        stat(tr('GST'), money(s.tax)), stat(tr('Discount'), money(s.discount)),
        stat(tr('Cash'), money(s.cash)), stat(tr('UPI'), money(s.upi)),
        stat(tr('Card'), money(s.card)), stat(tr('Credit'), money(s.credit)),
        stat(tr('Cancelled bills'), s.void_count || 0), stat(tr('Bills on hold'), s.held || 0)
      ]),
      el('div', { class: 'card mb-3' }, [
        el('div', { class: 'card__head' }, [el('span', { class: 'card__title', text: tr('Does it add up?') }),
          badge(wrong.length ? tr('{n} to look at', { n: wrong.length }) : tr('All fine'), wrong.length ? 'warn' : 'ok')]),
        ...(data.checks || []).map((c) => el('div', { class: 'check-row' }, [
          el('span', { class: `check-row__dot${c.count ? ' is-off' : ''}`, 'aria-hidden': 'true' }),
          el('div', {}, [
            el('span', { text: `${tr(c.label)}: ${c.count}` }),
            c.examples.length ? el('p', { class: 'faint', text: c.examples.join('; ') }) : null
          ])
        ])),
        el('p', { class: 'faint mt-3',
                  text: tr('Reports leave out cancelled bills and bills on hold, and take a return off the day it came back.') })
      ])
    ]);
  }

  function details(row, columns, key) {
    const box = el('div', {}, [el('dl', { class: 'facts' }, columns
      .filter((c) => row[c] !== '' && row[c] !== null && row[c] !== undefined)
      .flatMap((c) => [el('dt', { text: heading(c) }), el('dd', { text: longForm(c, row[c]) })]))]);
    if (key === 'bills') {
      const lines = el('div', { class: 'mb-3' }, [spinner()]);
      box.prepend(lines);
      api.request('admin_shop_data', { tenant_id: shop.tenant_id, reason, table: 'bill_items', bill_id: row.bill_id, limit: 200 })
        .then((d) => { clear(lines).appendChild(sheet('bill_items', d.columns, d.rows)); })
        .catch((err) => { clear(lines).appendChild(emptyState(tr('Could not load.'), err.message)); });
    }
    modal({ title: String(row.invoice_no || row.name || row.full_name || row.setting_key || tr('Details')),
            body: box, width: '760px', actions: [{ label: tr('Close'), class: 'btn--ghost' }] });
  }

  function longForm(column, value) {
    const short = shown(column, value);
    return short.endsWith('\u2026') ? String(value) : short;
  }

  function sheet(key, columns, rows, click) {
    const wanted = (FIRST[key] || []).filter((c) => columns.includes(c));
    const cols = wanted.length ? wanted : columns.slice(0, 8);
    return table(cols.map((c, i) => ({
      label: heading(c), class: i === 0 ? 'is-strong' : '',
      align: MONEY.test(c) && !NOT_MONEY.test(c) ? 'right' : '',
      get: (r) => (c === 'bill_status' || c === 'status'
        ? badge(String(r[c] || '\u2014'), /VOID|FAIL|CANCEL|LOCK/.test(String(r[c])) ? 'err'
          : /HELD|PEND|OPEN/.test(String(r[c])) ? 'warn' : 'ok')
        : shown(c, r[c]))
    })), rows, { empty: tr('Nothing here.'), rowClick: click });
  }

  async function drawRows() {
    const mine = ++turn;
    const key = what.value;
    const ask = (skip) => api.request('admin_shop_data', {
      tenant_id: shop.tenant_id, reason, table: key, search: search.value.trim(),
      from: from.value, to: to.value, skip, limit: PAGE
    });
    clear(rowsBox).appendChild(spinner());
    try {
      const first = await ask(0);
      if (mine !== turn) return;
      let held = first.rows;
      const list = el('div');
      const foot = el('div', { class: 'mt-3', style: 'text-align:center' });
      const paint = (more) => {
        clear(list).appendChild(sheet(key, first.columns, held, (r) => details(r, first.columns, key)));
        clear(foot);
        foot.appendChild(el('p', { class: 'faint', text: tr('{n} of {all} shown', { n: held.length, all: first.count }) }));
        if (more) {
          foot.appendChild(el('button', { class: 'btn btn--sm', type: 'button', text: tr('Show more'), onClick: async (ev) => {
            ev.currentTarget.disabled = true;
            try {
              const next = await ask(held.length);
              if (mine !== turn) return;
              held = held.concat(next.rows);
              paint(next.more);
            } catch (err) { toastErr(err.message); paint(true); }
          } }));
        }
      };
      paint(first.more);
      const def = lists.find((x) => x.key === key);
      appendAll(clear(rowsBox), [
        first.range ? el('p', { class: 'faint mb-3', text: tr('From {from} to {to}', { from: fmtDate(first.range.from), to: fmtDate(first.range.to) }) })
          : def ? el('p', { class: 'faint mb-3', text: tr('Everything in this list, whatever the dates above say.') }) : null,
        list, foot]);
    } catch (err) {
      if (mine === turn) clear(rowsBox).appendChild(emptyState(tr('Could not load.'), err.message));
    }
  }

  const both = () => { drawTop(); drawRows(); };
  from.addEventListener('change', both);
  to.addEventListener('change', both);
  what.addEventListener('change', () => { search.value = ''; drawRows(); });
  search.addEventListener('input', debounce(drawRows, 350));

  appendAll(clear(out), [
    el('div', { class: 'card mb-3' }, [
      el('div', { class: 'field-row field-row--filters' }, [
        field(tr('From'), from), field(tr('To'), to)
      ]),
      el('button', { class: 'btn btn--sm', type: 'button', onClick: both }, [icon('refresh', 15), tr('Refresh')])
    ]),
    top,
    el('div', { class: 'card' }, [
      el('div', { class: 'field-row field-row--filters' }, [
        field(tr('What to look at'), what), field(tr('Search'), search)]),
      rowsBox
    ])
  ]);
  both();
}

export default { drawShopData };
