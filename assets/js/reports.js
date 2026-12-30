/*************************************************************************
 * TX360 - reports.js
 * -----------------------------------------------------------------------
 * Dashboard, GST summary, shift X/Z report, exports aur Claude report pack.
 *
 * The report pack comes in two modes:
 *   Mode 1 - anonymized JSON + Markdown that you paste into Claude yourself.
 *            It carries no names, mobiles, GSTINs or keys.
 *   Mode 2 - "Ask AI Analyst", which runs on the server with the API key.
 *************************************************************************/

import { api } from './api.js';
import { t as tr } from './i18n.js';
import * as localdb from './localdb.js';
import { registerView, go } from './app.js';
import { can, hasModule, settingBool, settingNum } from './store.js';
import {
  appendAll, el, clear, input, select, textarea, field, table, money, qty as fmtQty,
  badge, toastOk, toastErr, modal, emptyState, spinner, round2, download,
  copyText, fmtDate, fmtDateTime, todayStr, addDays
} from './core.js';
import { icon } from './icons.js';
import { drawChart } from './charts.js';
import {
  sparkline, hourBars, columnChart, propBars, trendChart, splitBar, ringChart, rushGrid, stepBars, deltaOf, deltaChip
} from './spark.js';
import { outputButtons, offerOutputs } from './outputs.js';
import { fromNode, leadColumn } from './papers.js';

function list(data, key) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data[key])) return data[key];
  return [];
}

/**
 * The windows a shopkeeper actually asks for, as chips.
 *
 * This used to be a full width dropdown that ate a whole row to hold one
 * word. Chips show every choice at once and are a single tap on a till
 * screen, where opening a native select is two.
 */
const PERIOD_CHIPS = [
  { key: 'TODAY', label: 'Today', against: 'yesterday',
    payload: () => ({ from: todayStr(), to: todayStr() }) },
  { key: 'YESTERDAY', label: 'Yesterday', against: 'the day before',
    payload: () => ({ from: addDays(todayStr(), -1), to: addDays(todayStr(), -1) }) },
  { key: '7D', label: '7 days', against: 'the previous week',
    payload: () => ({ range: '7D' }) },
  { key: '30D', label: '30 days', against: 'the previous month',
    payload: () => ({ range: '30D' }) },
  { key: 'FY', label: 'This year', against: 'last year',
    payload: () => ({ range: 'FY' }) }
];

function periodChips(onChange, initial = 'TODAY', dates = false) {
  let active = PERIOD_CHIPS.find((p) => p.key === initial) || PERIOD_CHIPS[0];
  const from = input({ type: 'date', value: addDays(todayStr(), -30), 'aria-label': tr('From') });
  const to = input({ type: 'date', value: todayStr(), 'aria-label': tr('To') });
  const pick = el('div', { class: 'field-row field-row--2 chips-dates', style: 'display:none' }, [from, to]);
  /* A month that is over, a festival, the days a manager was away: none of
     them is one of the five windows. */
  const own = { key: 'OWN', label: 'Pick dates', against: '',
                payload: () => ({ from: from.value, to: to.value }) };
  const row = el('div', { class: 'chips' }, PERIOD_CHIPS.concat(dates ? [own] : []).map((p) => el('button', {
    class: 'chip' + (p.key === active.key ? ' is-on' : ''), type: 'button',
    text: tr(p.label),
    onClick: (ev) => {
      active = p;
      for (const c of row.querySelectorAll('.chip')) c.classList.remove('is-on');
      ev.currentTarget.classList.add('is-on');
      pick.style.display = p === own ? '' : 'none';
      onChange(active.payload());
    }
  })));
  for (const d of [from, to]) {
    d.addEventListener('change', () => {
      if (!from.value || !to.value) return;
      if (from.value > to.value) { if (d === from) to.value = from.value; else from.value = to.value; }
      onChange(active.payload());
    });
  }
  const node = dates ? el('div', {}, [row, pick]) : row;
  return { node, key: () => active.key, payload: () => active.payload(), against: () => tr(active.against) };
}


/* ======================================================================
 * Dashboard
 * ==================================================================== */

async function renderDashboard(mount, params, ctx) {
  const body = el('div', { class: 'dash' });
  const stamp = el('span', { class: 'dash__stamp faint' });

  /* The comparison is only honest if it is named: "+18%" means nothing
     until the reader knows what it is +18% against, which is why the
     chips carry the name of the window before each one. */
  const controls = periodChips(() => load(), params.range || 'TODAY');

  async function load() {
    const query = controls.payload();
    if (!api.cache.peek('dashboard_summary', query)) clear(body).appendChild(spinner());
    try {
      /* The floor plan rides along in the same batch, so "right now"
         costs no extra round trip. */
      const live = hasModule('dining') && can('tables_list')
        ? api.tryRequest('tables_list', {})
        : Promise.resolve(null);
      await api.swr('dashboard_summary', query,
                    (data) => { live.then((l) => paint(data, l)); }, { ttl: 60000 });
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load the dashboard.'), err.message));
    }
  }

  function paint(data, live) {
    const t = data.totals || {};
    const cmp = data.compare || {};
    const alerts = data.alerts || {};
    const more = data.more || {};
    /* Null for anybody who is not to see what the shop earns and owes; the
       server leaves it out, this only follows. */
    const books = more.books || null;
    const stock = more.stock || {};
    const against = controls.against();

    clear(body);
    stamp.textContent = data.server_time
      ? tr('Updated {t}', { t: String(data.server_time).slice(11, 16) }) : '';

    /* ---- the five figures looked at first ---- */
    const days = data.revenue_trend || [];
    const trend = (days.length > 1 ? days : (data.lead_up || []).slice(-7)).map((p) => Number(p.net) || 0);
    const cards = [
      card(1, tr('Bills'), String(t.bills || 0), deltaChip(deltaOf(t.bills, cmp.bills), '')),
      card(2, tr('Average bill'), money(t.average), deltaChip(deltaOf(t.average, cmp.average), '')),
      books ? card(3, tr('Profit'), money(books.profit.net_profit), word(tr('after expenses')),
                   () => go('REPORTS', { report: 'report_profit_loss' }))
            : card(3, tr('GST payable'), money(t.gst_liability), deltaChip(deltaOf(t.gst_liability, cmp.gst_liability), '')),
      books ? card(4, tr('To collect'), money(books.khata_due),
                   word(tr('{n} customers on khata', { n: books.khata_customers || 0 })),
                   () => go('CUSTOMERS', { dues: '1' }))
            : card(4, tr('Discount given'), money(t.discount), deltaChip(deltaOf(t.discount, cmp.discount), '', true))
    ];
    body.appendChild(el('div', { class: 'hero' }, [
      el('div', { class: 'hero__main' }, [
        el('p', { class: 'hero__label', text: tr('Net sale') }),
        el('p', { class: 'hero__value', text: money(t.net) }),
        el('div', { class: 'hero__delta' },
           [deltaChip(deltaOf(t.net, cmp.net), against)].filter(Boolean)),
        trend.length > 1 ? el('div', { class: 'hero__spark' },
                              [sparkline(trend, { label: tr('Net sale') })]) : null
      ]),
      el('div', { class: 'cards' }, cards)
    ]));

    /* ---- what is happening on the floor this minute ---- */
    const strip = liveStrip(data, live, books);
    if (strip) body.appendChild(strip);

    /* ---- day by day ---- */
    const short = (d) => fmtDate(d).replace(/[\s-]\d{4}$/, '');
    const was = (cmp.trend || []).some((d) => Number(d.net) > 0) ? cmp.trend : [];
    const wide = days.length >= 6;
    const series = wide
      ? days.map((d, i) => ({ label: short(d.date), tip: fmtDate(d.date), value: d.net,
                              before: was[i] ? was[i].net : null }))
      : (data.lead_up || []).map((d) => ({ label: short(d.date), tip: fmtDate(d.date), value: d.net }));
    const mix = data.payment_mix || {};
    row([
      series.length > 1 ? panel(wide ? tr('Sales day by day') : tr('Last 14 days'),
        trendChart(series, { label: tr('Sales day by day'), now: tr('This period'),
                             before: tr('The period before'), empty: tr('No bills in this period yet.'), height: 256 }),
        more_(tr('Every day'), () => go('REPORTS', { report: 'report_sales_by_day' }))) : null,
      panel(tr('How it was paid'), ringChart([
        { label: tr('Cash'), value: mix.cash },
        { label: tr('UPI'), value: mix.upi },
        { label: tr('Card'), value: mix.card },
        { label: tr('Khata'), value: mix.credit }
      ], { label: tr('How it was paid'), empty: tr('No payments in this period yet.') }))
    ], 'wide');

    /* ---- what the owner would ask about ---- */
    body.appendChild(health(t, cmp, alerts, stock, books));

    /* ---- what kind of sale it was ---- */
    const src = data.by_source || {};
    const ot = data.order_types || {};
    const otRows = Object.keys(ot).map((k) => ({
      label: tr(k.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())),
      value: ot[k]
    }));
    /* What was rung up at the counter carries no order type. Left out, a
       grocery with three parcels read "takeaway 100%". */
    const typed = otRows.reduce((a, r) => a + (Number(r.value) || 0), 0);
    const plain = round2((Number(t.billed) || 0) - typed - (Number(src.PARKING) || 0));
    if (otRows.length && plain > 0) otRows.unshift({ label: tr('Counter'), value: plain });
    if (otRows.length && Number(src.PARKING) > 0) otRows.push({ label: tr('Parking'), value: src.PARKING });
    /* Order type is the finer cut and the one a restaurant actually
       runs on; the counter split is shown when there is no order type
       to show, so the panel is never empty for a shop with one counter. */
    const types = panel(otRows.length ? tr('Dine-in, takeaway, delivery') : tr('Where it came from'),
        propBars(otRows.length ? otRows : [
          { label: tr('Counter'), value: src.RETAIL },
          { label: tr('Restaurant'), value: src.DINING },
          { label: tr('Parking'), value: src.PARKING }
        ], { empty: tr('No sales in this period yet.'), kinds: true }));

    /* ---- when it is busy, and who is selling ---- */
    const staff = (books && books.staff) || [];
    /* One person selling everything is no comparison. */
    const crew = staff.length > 1;
    row([
      more.rush ? panel(tr('When the shop is busy'), rushGrid(more.rush, { empty: tr('No bills in this period yet.') }))
        : panel(tr('Sales by hour'), hourBars(data.hourly_sales, { empty: tr('No bills in this period yet.') })),
      crew ? panel(tr('Staff'), staffTable(staff),
        more_(tr('Full report'), () => go('REPORTS', { report: 'report_staff_sales' }))) : types
    ]);

    /* ---- earned, and owed ---- */
    if (books) {
      const p = books.profit;
      row([
        panel(tr('Profit and loss'), el('div', {}, [
          Number(p.net_profit) > 0 ? el('div', { class: 'went' }, [splitBar([
            { label: tr('Cost of goods sold'), value: p.cogs },
            { label: tr('Expenses'), value: p.expenses },
            { label: tr('Net profit'), value: p.net_profit }
          ], { format: money, kinds: true })]) : null,
          sums([
            [tr('Sales without tax'), p.sales],
            [tr('Cost of goods sold'), -p.cogs],
            [tr('Gross profit'), p.gross_profit, 'sub'],
            [tr('Expenses'), -p.expenses],
            [tr('Net profit'), p.net_profit, 'total']
          ]),
          Number(p.unknown_cost_lines) ? el('p', { class: 'faint dash__hint',
            text: tr('{n} sold items have no purchase price, so the real profit is lower. Add it in Products.',
                     { n: p.unknown_cost_lines }) }) : null
        ].filter(Boolean)), more_(tr('Full report'), () => go('REPORTS', { report: 'report_profit_loss' }))),
        panel(tr('Money owed'), el('div', {}, [books.khata_age && Number(books.khata_due) > 0
          ? el('div', { class: 'aged' }, [
              el('p', { class: 'aged__title', text: tr('Khata, by days since the last bill') }),
              stepBars([
                { label: tr('Up to 7 days'), value: books.khata_age.week, tone: 'ok' },
                { label: tr('8 to 30'), value: books.khata_age.month, tone: 'watch' },
                { label: tr('31 to 60'), value: books.khata_age.two, tone: 'late' },
                { label: tr('Over 60'), value: books.khata_age.older, tone: 'bad' }
              ])]) : null, el('div', { class: 'owedpair' }, [
          owed(tr('To collect'), money(books.khata_due),
            tr('{n} customers on khata', { n: books.khata_customers || 0 }), books.debtors,
            tr('Nobody owes you anything.'), () => go('CUSTOMERS', { dues: '1' })),
          owed(tr('To pay'), money(books.supplier_due), tr('to suppliers'), books.creditors,
            tr('Nothing is owed to a supplier.'),
            can('suppliers_list') ? () => go('PRODUCTS', { tab: 'suppliers' }) : null)
        ])].filter(Boolean)))
      ]);
    }

    /* ---- what sold ---- */
    const top = (data.top_items || []).slice(0, 8);
    const cats = more.categories || [];
    row([
      panel(tr('Best sellers'), top.length
        ? propBars(top.map((i) => ({ label: i.name, sub: '× ' + fmtQty(i.qty), value: Number(i.revenue) || 0 })))
        : nothing(tr('Nothing sold in this period yet.')),
        top.length ? more_(tr('All items'), () => go('REPORTS', { report: 'report_item_sales' })) : null),
      panel(tr('By category'), cats.length
        ? ringChart(cats.map((c) => ({ label: tr(c.name), value: c.net })), { label: tr('By category') })
        : nothing(tr('Nothing sold in this period yet.'))),
      crew ? types : null
    ]);

    /* ---- the last few bills, and the people behind them ---- */
    const cust = more.customers || {};
    const best = cust.top || [];
    const low = stock.low || [];
    const ending = stock.expiring || [];
    const recent = more.recent_bills || [];
    row([
      panel(tr('Latest bills'), recent.length
        ? el('div', { class: 'lines' }, recent.map((b) => line(
            b.customer_name || (b.table_name ? tr('Table {t}', { t: b.table_name }) : tr('Walk-in')),
            [b.invoice_no, String(b.bill_time).slice(0, 5),
             b.bill_status === 'VOID' ? tr('Void')
               : (b.paid_by || []).map((w) => tr(PAID_BY[w])).join(' + ')].filter(Boolean).join(' · '),
            money(b.net_amount), b.bill_status === 'VOID' ? 'is-off' : '',
            can('bill_get') ? () => import('./retail.js').then((m) => m.openBill(b.bill_id)) : null)))
        : nothing(tr('No bills in this period yet.')),
        can('bills_list') ? more_(tr('All bills'), () => go('BILLS')) : null),
      panel(tr('Customers'), el('div', {}, [
        splitBar([
          { label: tr('bills from new customers'), value: cust.new_bills },
          { label: tr('from regulars'), value: cust.repeat_bills },
          { label: tr('without a name'), value: cust.walk_in_bills }
        ]) || nothing(tr('No bills in this period yet.')),
        best.length ? el('div', { class: 'lines' }, best.map((c) => line(c.name || tr('No name'),
          tr('{n} bills', { n: c.bills }), money(c.net)))) : null
      ].filter(Boolean)), can('customers_list') ? more_(tr('All customers'), () => go('CUSTOMERS')) : null)
    ]);

    /* ---- what is running out ---- */
    row([
      low.length ? panel(tr('Running out'), el('div', { class: 'lines' }, low.map((x) => line(x.name,
        tr('Alert at {n}', { n: fmtQty(x.alert_at) }),
        `${fmtQty(x.stock)} ${x.unit || ''}`.trim(), Number(x.stock) <= 0 ? 'is-bad' : ''))),
        more_(tr('All low stock'), () => go('PRODUCTS', { tab: 'lowstock' }))) : null,
      ending.length ? panel(tr('Expiry'), el('div', { class: 'lines' }, ending.map((x) => line(x.name,
        x.expired ? tr('Expired {d}', { d: fmtDate(x.expiry_date) }) : tr('Expires {d}', { d: fmtDate(x.expiry_date) }),
        `${fmtQty(x.stock)} ${x.unit || ''}`.trim(), x.expired ? 'is-bad' : '')))) : null
    ]);
  }

  const PAID_BY = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card', KHATA: 'Khata' };

  function row(panels, shape = '') {
    const on = panels.filter(Boolean);
    if (on.length) body.appendChild(el('div', {
      class: `dash__row dash__row--${on.length}${shape && on.length > 1 ? ' dash__row--' + shape : ''}` }, on));
  }

  function more_(label, onClick) {
    return el('button', { class: 'panel__more', type: 'button', text: label, onClick });
  }

  function nothing(text) { return el('p', { class: 'muted ta-c pad-y', text }); }

  /** One row of a short list: a name, a word about it, a figure. */
  function line(name, detail, value, tone = '', onClick = null) {
    return el(onClick ? 'button' : 'div', {
      class: `line ${tone}`.trim(), type: onClick ? 'button' : null, onClick
    }, [
      el('span', { class: 'line__text' }, [
        el('span', { class: 'line__name', text: name }),
        detail ? el('span', { class: 'line__detail', text: detail }) : null
      ].filter(Boolean)),
      el('b', { class: 'line__value', text: value })
    ]);
  }

  function sums(rows) {
    return el('div', { class: 'sums' }, rows.map(([label, value, kind]) => el('div', {
      class: `sums__row${kind ? ` is-${kind}` : ''}${Number(value) < 0 && kind ? ' is-loss' : ''}`
    }, [el('span', { text: label }), el('b', { text: Number(value) < 0
      ? '\u2212 ' + money(Math.abs(Number(value))) : money(Math.abs(Number(value) || 0)) })])));
  }

  function owed(title, amount, words, people, empty, onClick) {
    const any = people && people.length;
    return el('div', { class: 'owed' }, [
      el('div', { class: 'owed__head' }, [
        el('span', { text: title }), any && onClick ? more_(tr('See all'), onClick) : null
      ]),
      el('p', { class: 'owed__sum' }, [el('b', { text: amount }),
        el('span', { class: 'faint', text: ' ' + (any ? words : '') })]),
      any ? el('div', { class: 'lines' }, people.map((x) => line(x.name || tr('No name'), '', money(x.balance))))
        : el('p', { class: 'faint', text: empty })
    ]);
  }

  /** The things done all day, one tap from the first screen. */
  function quickActions() {
    const all = [
      hasModule('retail') && can('bill_create') ? ['cart', tr('New bill'), () => go('RETAIL')] : null,
      hasModule('dining') && can('tables_list') ? ['dining', tr('Tables'), () => go('DINING')] : null,
      hasModule('parking') && can('parking_entry') ? ['parking', tr('Vehicle in'), () => go('PARKING')] : null,
      can('stock_in') ? ['box', tr('Add stock'), () => go('PRODUCTS', { open: 'stock_in' })] : null,
      can('khata_payment') ? ['people', tr('Take khata payment'), () => go('CUSTOMERS', { dues: '1' })] : null,
      can('shift_current') ? ['clock', tr('Day close'), () => go('SHIFT')] : null
    ].filter(Boolean);
    return all.length ? el('div', { class: 'quick' }, all.map(([ico, label, onClick], i) => el('button', {
      class: 'quick__one' + (i === 0 ? ' is-first' : ''), type: 'button', onClick
    }, [icon(ico, 18), el('span', { text: label })]))) : null;
  }

  /* ---- small pieces ---- */

  function word(text) { return el('span', { class: 'faint', text }); }

  /** One of the big figures. Those that lead somewhere are buttons. */
  function card(tone, label, value, foot, onClick = null) {
    return el(onClick ? 'button' : 'div', { class: `card5 card5--${tone}`, type: onClick ? 'button' : null, onClick }, [
      el('span', { class: 'card5__value', text: value }),
      el('span', { class: 'card5__label', text: label }),
      el('span', { class: 'card5__foot' }, [foot].filter(Boolean))
    ]);
  }

  /**
   * The questions an owner asks when he walks in, each as one figure. Red
   * and amber are kept for the ones that want something done, and those say
   * so in words too.
   */
  function health(t, cmp, alerts, stock, books) {
    const lowN = Number(alerts.low_stock) || 0, out = Number(stock.out_count) || 0;
    const ends = Number(stock.expiring_count) || 0, voids = Number(t.voids) || 0;
    const oldest = books ? Number(books.khata_oldest_days) || 0 : 0;
    const share = (n) => (Number(t.billed || t.net) > 0
      ? tr('{p}% of the sale', { p: round2((Number(n) || 0) * 100 / Number(t.billed || t.net)) }) : '');
    const shelf = () => go('PRODUCTS', { tab: 'lowstock' });
    const all = [
      [String(lowN), tr('Low on stock'), out ? 'bad' : lowN ? 'watch' : 'ok',
       out ? tr('{n} finished', { n: out }) : lowN ? tr('Order soon') : tr('All in stock'), lowN ? shelf : null],
      [String(ends), tr('Expiring in 30 days'), ends ? 'watch' : 'ok',
       ends ? tr('Sell these first') : tr('Nothing expiring'), ends ? shelf : null],
      books && Number(books.khata_due) > 0 ? [tr('{n} days', { n: oldest }), tr('Oldest khata'),
        oldest > 60 ? 'bad' : oldest > 30 ? 'watch' : 'ok', oldest > 30 ? tr('Remind them') : tr('Still fresh'),
        () => go('CUSTOMERS', { dues: '1' })] : null,
      [String(voids), tr('Void bills'), voids > (Number(cmp.voids) || 0) && voids > 2 ? 'watch' : '',
       tr('{n} before this', { n: Number(cmp.voids) || 0 }), null],
      [money(t.discount), tr('Discount given'), '', share(t.discount), null],
      [money(t.returns), tr('Returns'), '', share(t.returns), null],
      [money(t.gst_liability), tr('GST payable'), '', tr('to the government'), null],
      books ? [money(books.purchases.value), tr('Purchases'), '', tr('{n} entries', { n: books.purchases.entries || 0 }), null] : null
    ].filter(Boolean);
    return el('section', { class: 'panel' }, [
      el('header', { class: 'panel__head' }, [el('h3', { class: 'panel__title', text: tr('Shop health') })]),
      el('div', { class: 'panel__body' }, [el('div', { class: 'tiles' }, all.map(([value, label, tone, hint, onClick]) =>
        el(onClick ? 'button' : 'div', { class: `hp${tone ? ' hp--' + tone : ''}`, type: onClick ? 'button' : null, onClick }, [
          el('span', { class: 'hp__value', text: value }),
          el('span', { class: 'hp__label', text: label }),
          hint ? el('span', { class: 'hp__hint', text: hint }) : null
        ].filter(Boolean))))])
    ]);
  }

  /** Who sold what: bills beside money, so a few large bills show as such. */
  function staffTable(staff) {
    const topNet = Math.max(1, ...staff.map((x) => Number(x.net) || 0));
    const topBills = Math.max(1, ...staff.map((x) => Number(x.bills) || 0));
    const bar = (v, top, tone) => el('span', { class: 'crew__track' }, [
      el('span', { class: `crew__fill tone-${tone}`, style: `width:${Math.max(1, (Number(v) || 0) * 100 / top).toFixed(1)}%` })]);
    return el('div', { class: 'crew' }, [
      el('div', { class: 'crew__key' }, [
        el('span', {}, [el('i', { class: 'dot tone-1' }), tr('Sale')]),
        el('span', {}, [el('i', { class: 'dot tone-2' }), tr('Bills')])
      ]),
      ...staff.map((x) => el('div', { class: 'crew__one' }, [
        el('span', { class: 'crew__name', text: x.name }),
        el('span', { class: 'crew__bars' }, [bar(x.net, topNet, 1), bar(x.bills, topBills, 2)]),
        el('span', { class: 'crew__fig' }, [el('b', { text: money(x.net) }), el('span', { text: tr('{n} bills', { n: x.bills }) })])
      ]))
    ]);
  }

  function panel(title, content, action) {
    return el('section', { class: 'panel' }, [
      el('header', { class: 'panel__head' }, [
        el('h3', { class: 'panel__title', text: title }),
        action || null
      ]),
      el('div', { class: 'panel__body' }, [content])
    ]);
  }

  /**
   * The floor, right now.
   *
   * Everything above is history - even "today" is what has already been
   * rung up. This line is the only part of the screen about the minute
   * the owner is standing in, which is why it sits directly under the
   * headline rather than at the bottom with the charts.
   */
  function liveStrip(data, live, books) {
    const cells = [];
    const tables = (live && live.tables) || [];
    if (tables.length) {
      const busy = tables.filter((x) => String(x.status) !== 'FREE' &&
                                        String(x.status) !== 'CLEANING').length;
      const cleaning = tables.filter((x) => String(x.status) === 'CLEANING').length;
      const kots = tables.reduce((a, x) => a + (Number(x.pending_kots) || 0), 0);
      const onFloor = tables.reduce((a, x) => a + (Number(x.open_amount) || 0), 0);

      cells.push(liveCell(tr('Tables busy'), `${busy}/${tables.length}`, busy ? 'hot' : ''));
      if (kots) cells.push(liveCell(tr('KOTs pending'), String(kots), 'hot'));
      if (onFloor) cells.push(liveCell(tr('Running on tables'), money(onFloor), ''));
      if (cleaning) cells.push(liveCell(tr('To clear'), String(cleaning), 'warn'));
    }

    const parkedNow = Number((data.parking || {}).parked_now) || 0;
    const overstay = Number((data.parking || {}).overstay) || 0;
    if (parkedNow) cells.push(liveCell(tr('Vehicles inside'), String(parkedNow), ''));
    if (overstay) cells.push(liveCell(tr('Overstaying'), String(overstay), 'warn'));

    if (books && books.drawer) {
      cells.push(liveCell(tr('Cash in your drawer'), money(books.drawer.expected_cash), ''));
    }
    if (books && Number(books.stock_value)) {
      cells.push(liveCell(tr('Stock at cost'), money(books.stock_value), ''));
    }

    if (!cells.length) return null;
    return el('section', { class: 'live' }, [
      el('span', { class: 'live__tag' }, [
        el('span', { class: 'live__dot' }),
        el('span', { text: tr('Right now') })
      ]),
      el('div', { class: 'live__cells' }, cells)
    ]);
  }

  function liveCell(label, value, tone) {
    return el('div', { class: 'live__cell' + (tone ? ` is-${tone}` : '') }, [
      el('span', { class: 'live__value', text: value }),
      el('span', { class: 'live__label', text: label })
    ]);
  }

  ctx.setActions([
    el('button', { class: 'btn btn--sm', title: tr('Refresh'), onClick: () => load() },
       [icon('refresh', 15)])
  ]);

  appendAll(clear(mount), [quickActions(), el('div', { class: 'dash__bar' }, [controls.node, stamp]), body]);
  await load();

  /* Left open on the counter all day, so it keeps itself up to date while
     somebody can see it. */
  const tick = setInterval(() => {
    /* A month that is mostly over has nothing new to say every few minutes. */
    if (!document.hidden && controls.key() === 'TODAY') load();
  }, 5 * 60000);
  return () => clearInterval(tick);
}

/* ======================================================================
 * Reports
 * ==================================================================== */

/* Totals that no column carries a label for. Without these the tile
   would read "Cogs", which is neither English nor translatable. */
const TOTAL_LABELS = {
  sales: 'Sales', cogs: 'Cost of goods sold', gross_profit: 'Gross profit',
  expenses: 'Expenses', net_profit: 'Net profit', tax_collected: 'Tax collected',
  margin_pct: 'Margin %', balance_due: 'Outstanding', credit_limit: 'Limit',
  at_cost: 'Value at cost', at_retail: 'Value at retail',
  potential_profit: 'Potential profit', void_value: 'Value voided',
  discount_value: 'Discount given', discounted: 'Discounted bills',
  voids: 'Voids', closing: 'Closing cash', cash_in: 'Cash in',
  cash_out: 'Cash out', revenue: 'Revenue', tickets: 'Tickets',
  free: 'Free exits', overstay: 'Overstays', lost: 'Lost tickets',
  kots: 'KOTs', guests: 'Guests', cancelled: 'Cancelled', visits: 'Visits',
  entries: 'Entries', items: 'Lines', bills: 'Bills', net: 'Net',
  gross: 'Gross', taxable: 'Taxable', tax: 'Tax', discount: 'Discount',
  qty: 'Qty', stock: 'Stock', value: 'Purchase value', profit: 'Profit',
  cost: 'Cost', average: 'Avg bill', cash: 'Cash', upi: 'UPI',
  card: 'Card', credit: 'Credit', returns: 'Returns', cgst: 'CGST', sgst: 'SGST',
  igst: 'IGST', cess: 'Cess'
};
/* Which figure a report is opened for, in the order they are looked for. */
const LEAD_TOTALS = ['net_profit', 'net', 'revenue', 'closing', 'balance_due', 'at_cost', 'value',
                     'sales', 'void_value', 'kots'];

const NUMERIC = new Set(['money', 'qty', 'int', 'pct']);

function guessType(k) {
  if (/pct|percent/.test(k)) return 'pct';
  if (/count|bills|visits|entries|tickets|voids|items|kots|guests|cancelled|free|overstay|lost|discounted$/.test(k)) return 'int';
  if (/qty|stock$/.test(k)) return 'qty';
  return 'money';
}

function fmtCell(value, type) {
  if (value === true) return tr('Yes');
  if (value === '' || value === null || value === undefined || value === false) return '\u2014';
  if (type === 'money') return money(value);
  if (type === 'pct') return `${value}%`;
  if (type === 'qty') return fmtQty(value);
  if (type === 'date') return fmtDate(value);
  return String(value);
}

function rangeText(range) {
  if (!range || !range.from) return '';
  if (range.preset === 'SNAPSHOT') return tr('As on {date}', { date: fmtDate(range.to || range.from) });
  return range.from === range.to ? fmtDate(range.from)
                                 : `${fmtDate(range.from)} \u2013 ${fmtDate(range.to)}`;
}

/** The smaller tables some reports carry under the main one. */
function extraTables(data) {
  const out = [];
  const add = (title, cols, rows) => {
    if (!rows || !rows.length) return;
    out.push({ title: tr(title),
               cols: cols.map(([key, label, type]) => ({ key, label: tr(label), type: type || 'text' })),
               rows: rows.map((r) => cols.map(([key]) => (typeof key === 'function' ? key(r) : r[key]))) });
  };
  if (data.buckets) {
    add('By age', [['label', 'Bucket'], ['amount', 'Amount', 'money']], [
      { label: '0-30', amount: data.buckets.current }, { label: '31-60', amount: data.buckets.d31 },
      { label: '61-90', amount: data.buckets.d61 }, { label: '90+', amount: data.buckets.d90 }]);
  }
  add('Passes expiring soon', [['vehicle_no', 'Vehicle'], ['holder', 'Holder'], ['mobile', 'Mobile'],
    ['end_date', 'Ends', 'date'], ['days_left', 'Days left', 'int']], data.expiring_passes);
  add('By table', [['table', 'Table'], ['covers', 'Covers', 'int'], ['net', 'Net', 'money']], data.tables);
  add('Expenses by head', [['head', 'Head'], ['amount', 'Amount', 'money']], data.expense_heads);
  add('By GST rate', [[(r) => `${Number(r.gst_rate) || 0}%`, 'Rate'], ['taxable', 'Taxable', 'money'],
    ['cgst', 'CGST', 'money'], ['sgst', 'SGST', 'money'], ['igst', 'IGST', 'money']], data.by_rate);
  add('HSN / SAC summary', [[(r) => (r.hsn_code && r.hsn_code !== 'NA' ? r.hsn_code : tr('No HSN')), 'HSN'],
    [(r) => `${Number(r.gst_rate) || 0}%`, 'Rate'], ['qty', 'Qty', 'qty'],
    ['taxable_value', 'Taxable', 'money'], ['cgst_amount', 'CGST', 'money'],
    ['sgst_amount', 'SGST', 'money'], ['igst_amount', 'IGST', 'money'],
    ['total', 'Total', 'money']], data.hsn_summary);
  if (data.b2b && data.b2c && data.b2c.count !== undefined) {
    add('B2B vs B2C', [['type', 'Type'], ['count', 'Bills', 'int'], ['taxable', 'Taxable', 'money'],
      ['tax', 'Tax', 'money']], [Object.assign({ type: tr('B2B (with GSTIN)') }, data.b2b),
                                 Object.assign({ type: 'B2C' }, data.b2c)]);
  } else if (data.b2c) {
    add('B2C summary', [['bills', 'Bills', 'int'], ['taxable', 'Taxable', 'money'], ['cgst', 'CGST', 'money'],
      ['sgst', 'SGST', 'money'], ['igst', 'IGST', 'money'], ['net', 'Net', 'money']], [data.b2c]);
  }
  return out;
}

/** One report, as the sheet that is printed, saved and sent. */
function reportSheet(data, def) {
  const cols = data.columns || [];
  const totals = data.totals || {};
  const byKey = Object.fromEntries(cols.map((c) => [c.key, c]));
  const lead = LEAD_TOTALS.find((k) => typeof totals[k] === 'number');
  const pairs = Object.keys(totals).filter((k) => typeof totals[k] === 'number')
    .map((k) => ({ key: k, value: totals[k], strong: k === lead,
                   label: tr(TOTAL_LABELS[k] || (byKey[k] && byKey[k].label)
                             || k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())),
                   type: (byKey[k] && byKey[k].type) || guessType(k) }));
  const tables = [];
  if (cols.length && (data.rows || []).length) {
    tables.push({
      title: '',
      cols: cols.map((c) => ({ key: c.key, label: tr(c.label), type: c.type || 'text' })),
      rows: data.rows.map((r) => cols.map((c) => {
        const v = r[c.key];
        return v === true ? tr('Yes') : v === false || v === null || v === undefined ? '' : v;
      })),
      total: Object.keys(totals).length ? cols.map((c, i) => (i === 0 ? tr('Total')
        : typeof totals[c.key] === 'number' && NUMERIC.has(c.type) ? totals[c.key] : '')) : null
    });
  }
  const notes = [data.note, data.disclaimer];
  if (data.busiest_hour) notes.push(tr('Busiest hour: {hour}', { hour: data.busiest_hour }));
  if (data.avg_prep_minutes !== undefined) {
    notes.push(tr('Average kitchen prep: {n} minutes across {timed} timed KOTs, {late} over 20 minutes.',
      { n: data.avg_prep_minutes, timed: data.kots_timed, late: data.late_kots }));
  }
  return { title: tr(def.name), sub: [rangeText(data.range)].filter(Boolean),
           pairs, tables: tables.concat(extraTables(data)), notes: notes.filter(Boolean) };
}

const GROUP_ICON = { Sales: 'chart', Stock: 'box', Customers: 'people', Operations: 'dining',
                     'Tax & control': 'receipt', 'More': 'gear' };

async function renderReports(mount, params, ctx) {
  /* The list of reports never changes during a shift, so it is held on
     the device and the screen opens at once. */
  let catalogue = localdb.rows('reports_catalog');
  if (!catalogue.length) {
    clear(mount).appendChild(spinner());
    try {
      const got = await api.request('reports_catalog', {});
      catalogue = (got && got.reports) || [];
      if (catalogue.length) await localdb.put('reports_catalog', got);
    } catch (err) {
      clear(mount).appendChild(emptyState(tr('Could not load.'), err.message));
      return undefined;
    }
  }
  /* Only what this person may open. A name that answers "not allowed" is
     worse than no name. */
  const all = catalogue.filter((r) => can(r.key));
  if (can('gst_summary')) {
    all.push({ key: 'gst_summary', name: 'GST summary', group: 'Tax & control', chart: 'none',
               description: 'Tax collected by rate and by HSN, for your return.' });
  }
  const own = [
    ['audit', 'audit_logs_list', 'Audit log', 'Who changed what, and when.', 'shield', drawAudit],
    ['export', 'export_csv', 'Export & backup', 'Take your data out whenever you want.', 'download', drawExport],
    ['ai', 'ask_ai_analyst', 'AI analyst', 'Ask a question about your sales in plain words.', 'chat', drawAi],
    ['pack', 'report_pack', 'Claude report pack', 'An anonymised summary to paste into Claude.', 'list', drawPack]
  ].filter(([, action]) => can(action));
  for (const [key, , name, description, ico, draw] of own) {
    all.push({ key, name, description, group: 'More', icon: ico, draw });
  }
  if (!all.length) {
    clear(mount).appendChild(emptyState(tr('No reports available.')));
    return undefined;
  }

  const groups = [];
  for (const r of all) {
    let g = groups.find((x) => x.name === r.group);
    if (!g) { g = { name: r.group, items: [] }; groups.push(g); }
    g.items.push(r);
  }

  /* On a phone the names are one screen and the report another, the way
     Settings is. Twenty names wrapped into a cloud above every report
     meant scrolling past all of them to read a single figure. */
  const narrow = () => (typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(max-width: 920px)').matches : false);
  const asked = { gst: 'gst_summary', library: '' }[params.tab] !== undefined
    ? { gst: 'gst_summary', library: '' }[params.tab] : (params.tab || params.report || '');
  let active = all.find((r) => r.key === asked) || (narrow() ? null : all[0]);

  const listBox = el('aside', { class: 'set-list rep-list' });
  const pane = el('section', { class: 'set-pane rep-pane' });
  const layout = el('div', { class: 'set-layout rep-layout' }, [
    el('div', { class: 'set-side' }, [listBox]),
    el('div', { class: 'set-panecol' }, [
      el('button', { class: 'set-back', type: 'button', onClick: () => showList() },
         [icon('chevron-left', 16), el('span', { text: tr('All reports') })]),
      pane
    ])
  ]);
  let listAt = 0;
  const scroller = () => mount.closest('.view') || mount;
  function showList() { layout.classList.remove('is-pane'); scroller().scrollTop = listAt; }
  function open(r) {
    if (!layout.classList.contains('is-pane')) listAt = scroller().scrollTop;
    active = r;
    drawList();
    if (narrow()) { layout.classList.add('is-pane'); scroller().scrollTop = 0; }
    draw();
  }

  function drawList() {
    clear(listBox);
    for (const g of groups) {
      listBox.appendChild(el('p', { class: 'set-group', text: tr(g.name) }));
      for (const r of g.items) {
        listBox.appendChild(el('button', {
          class: `set-item${active && r.key === active.key ? ' is-active' : ''}`, type: 'button',
          onClick: () => open(r)
        }, [
          el('span', { class: 'set-item__ico' }, [icon(r.icon || GROUP_ICON[r.group] || 'chart', 18)]),
          el('span', { class: 'set-item__text' }, [
            el('span', { class: 'set-item__name', text: tr(r.name) }),
            el('span', { class: 'set-item__blurb', text: tr(r.description) })
          ]),
          el('span', { class: 'set-item__go' }, [icon('chevron-right', 16)])
        ]));
      }
    }
  }

  let turn = 0;
  const controls = periodChips(() => run(), '30D', true);
  const body = el('div', { class: 'mt-4' });       /* the four odd ones draw in here */
  let out = null;

  async function draw() {
    if (!active) return;
    turn += 1;
    const head = el('div', { class: 'rep-head' }, [
      el('h3', { text: tr(active.name) }), el('p', { class: 'faint', text: tr(active.description) })
    ]);
    if (active.draw) {
      clear(pane).append(head, clear(body));
      body.appendChild(spinner());
      try { await active.draw(); }
      catch (err) { clear(body).appendChild(emptyState(tr('Could not load.'), err.message)); }
      return;
    }
    out = el('div', { class: 'mt-3' });
    clear(pane).append(head, controls.node, out);
    const on = controls.node.querySelector('.chip.is-on');
    if (on) on.parentNode.scrollLeft = on.offsetLeft - (on.parentNode.clientWidth - on.offsetWidth) / 2;
    await run();
  }

  async function run() {
    const mine = ++turn;
    const def = active;
    clear(out).appendChild(spinner());
    try {
      const data = await api.request(def.key, controls.payload());
      if (mine === turn) paint(data, def);
    } catch (err) {
      if (mine === turn) clear(out).appendChild(emptyState(tr('Could not load.'), err.message));
    }
  }

  function paint(data, def) {
    const doc = reportSheet(data, def);
    const nodes = [outputButtons(() => doc)];

    /* The figure the report is for, large; the rest beside it. */
    const lead = doc.pairs.find((p) => p.strong);
    const rest = doc.pairs.filter((p) => p !== lead && Number(p.value)).slice(0, narrow() ? 6 : 8);
    if (lead || rest.length) {
      nodes.push(el('div', { class: 'rep-figures' }, [
        lead ? el('div', { class: 'rep-lead' }, [
          el('p', { class: 'rep-lead__label', text: lead.label }),
          el('p', { class: 'rep-lead__value', text: fmtCell(lead.value, lead.type) }),
          el('p', { class: 'rep-lead__when', text: doc.sub[0] || '' })
        ]) : null,
        rest.length ? el('div', { class: 'rep-rest' }, rest.map((p) => el('div', { class: 'mini' }, [
          el('p', { class: 'mini__label', text: p.label }),
          el('p', { class: 'mini__value', text: fmtCell(p.value, p.type) })
        ]))) : null
      ]));
    }

    /* A picture of the rows before the rows themselves: thirty days of
       sales is a shape long before it is thirty numbers. */
    const chartNode = reportChart(data, def);
    if (chartNode) {
      nodes.push(el('section', { class: 'panel mb-3' }, [el('div', { class: 'panel__body' }, [chartNode])]));
    }
    if (data.note) {
      nodes.push(el('div', { class: 'banner banner--info' }, [el('span', { class: 'banner__text', text: data.note })]));
    }
    if (data.disclaimer) {
      nodes.push(el('div', { class: 'banner banner--warn' }, [el('span', { class: 'banner__text', text: data.disclaimer })]));
    }
    if (!doc.tables.length) nodes.push(emptyState(tr('No data for this range.')));
    for (const t of doc.tables) {
      if (t.title) nodes.push(el('h4', { class: 'rep-sub', text: t.title }));
      nodes.push(narrow() && t.cols.length > 3 ? rowList(t) : wideTable(t));
    }
    for (const n of doc.notes.filter((x) => x !== data.note && x !== data.disclaimer)) {
      nodes.push(el('p', { class: 'faint mt-3', text: n }));
    }
    clear(out).append(...nodes);
  }

  function wideTable(t) {
    return table(t.cols.map((c, i) => ({
      label: c.label, align: NUMERIC.has(c.type) ? 'right' : 'left',
      class: i === 0 ? 'is-strong' : '', get: (r) => fmtCell(r[i], c.type)
    })), t.total ? t.rows.concat([t.total]) : t.rows, { empty: '' });
  }

  /* On a phone: what the row is and what it came to, on one line, with the
     rest of it in small print underneath. A row used to be a card of
     thirteen lines, and a month of sales four hundred lines long. */
  function rowList(t) {
    const lead = leadColumn(t.cols);
    const box = el('div', { class: 'rrows' });
    const row = (r, total) => el('div', { class: `rrow${total ? ' rrow--total' : ''}` }, [
      el('div', { class: 'rrow__main' }, [
        el('span', { class: 'rrow__name', text: fmtCell(r[0], t.cols[0].type) }),
        el('span', { class: 'rrow__more', text: t.cols.map((c, i) => (i === 0 || i === lead || r[i] === ''
          || (NUMERIC.has(c.type) && !Number(r[i])) ? '' : `${c.label} ${fmtCell(r[i], c.type)}`))
          .filter(Boolean).join('  \u00B7  ') })
      ]),
      lead > 0 ? el('span', { class: 'rrow__lead', text: fmtCell(r[lead], t.cols[lead].type) }) : null
    ]);
    const PAGE = 40;
    let shown = 0;
    const more = el('button', { class: 'btn btn--block mt-3', type: 'button', onClick: () => page() });
    function page() {
      more.remove();
      for (const r of t.rows.slice(shown, shown + PAGE)) box.appendChild(row(r));
      shown += PAGE;
      if (shown < t.rows.length) {
        more.textContent = tr('Show {n} more', { n: t.rows.length - shown });
        box.appendChild(more);
      } else if (t.total) box.appendChild(row(t.total, true));
    }
    page();
    return box;
  }

  /**
   * Draw the rows the way the report says they should be drawn.
   *
   * The shape comes from the catalogue, not from guessing at the
   * columns: sales by hour carries its hours as text labels, so a
   * guess could not tell them from item names and sorted them biggest
   * first, which destroys the one thing that report is for. A report
   * that declares nothing gets no chart rather than a wrong one.
   */
  function reportChart(data, def) {
    const kind = (def && def.chart) || data.chart;
    if (!kind || kind === 'none') return null;

    const cols = data.columns || [];
    const rows = (data.rows || []).filter(Boolean);
    if (rows.length < 2) return null;

    /* The money column the report leads with, never a unit cost or an
       MRP - those are prices, not amounts earned. */
    const value = cols.find((c) => c.key === 'net')
               || cols.find((c) => c.type === 'money' && !/cost|rate|mrp|price/i.test(c.key))
               || cols.find((c) => c.type === 'money');
    const labelCol = cols.find((c) => c.type === 'date')
                  || cols.find((c) => !c.type || c.type === 'text');
    if (!value || !labelCol) return null;

    const labelOf = (r) => labelCol.type === 'date'
      ? String(fmtCell(r[labelCol.key], 'date')).replace(/ \d{4}$/, '')
      : String(r[labelCol.key] === undefined ? '' : r[labelCol.key]);

    if (kind === 'series') {
      /* The report's own order is the story; it is not sorted here. */
      if (rows.length > 370) return null;
      return columnChart(rows.map((r) => ({
        label: labelOf(r), value: Number(r[value.key]) || 0,
        tip: `${labelOf(r)} - ${money(r[value.key])}`
      })), { note: false });
    }

    const ranked = rows
      .map((r) => ({ label: labelOf(r), value: Number(r[value.key]) || 0 }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
    if (ranked.length < 2) return null;
    return propBars(ranked);
  }

  /* ---- Claude report pack (Mode 1) ---- */
  async function drawPack() {
    const controls = periodChips(() => run(), '30D');
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner(tr('Building the pack...')));
      const data = await api.request('report_pack', controls.payload());
      const markdown = data.markdown || '';
      const prompt = data.claude_prompt || '';
      const excluded = ((data.pack || {}).meta || {}).excluded || [];

      const preview = textarea({ rows: '16', readonly: true });
      preview.value = markdown;

      appendAll(clear(out), [
        el('div', { class: 'banner banner--ok' }, [
          el('span', { class: 'banner__text',
                       text: tr('This pack is anonymised -') + (excluded.length
                         ? tr('{list} are not counted here.', { list: excluded.join(', ') })
                         : tr('personal details are not included.')) })
        ]),
        el('div', { class: 'btn-row mb-3' }, [
          el('button', { class: 'btn btn--primary btn--sm', text: tr('Copy markdown'),
                         onClick: async () => {
                           await copyText(markdown);
                           toastOk(tr('Copied - now paste it into Claude.'));
                         } }),
          el('button', { class: 'btn btn--sm', text: tr('Copy CFO prompt'),
                         onClick: async () => {
                           await copyText(prompt + '\n\n' + markdown);
                           toastOk(tr('Prompt and data copied.'));
                         } }),
          el('button', { class: 'btn btn--sm',
                         onClick: () => download(data.filename || 'report-pack.json',
                                                 JSON.stringify(data.pack, null, 2),
                                                 'application/json') },
             [icon('download', 15), 'JSON download']),
          el('button', { class: 'btn btn--sm',
                         onClick: () => download((data.filename || 'report-pack')
                                                   .replace(/\.json$/, '') + '.md',
                                                 markdown, 'text/markdown') },
             [icon('download', 15), 'Markdown download'])
        ]),
        el('div', { class: 'card' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('Preview') })
          ]),
          preview
        ])
      ]);
    }

    appendAll(clear(body), [controls.node, out]);
    await run();
  }

  /* ---- AI analyst (Mode 2) ---- */
  function drawAi() {
    const question = textarea({ rows: '3',
      placeholder: tr('For example: what made the most profit this month?') });
    const answer = el('div', { class: 'mt-3' });
    const samples = [
      tr('How has the sales trend been over the last 30 days?'),
      tr('Which items are making the most profit?'),
      tr('What should I do to reduce outstanding credit?'),
      tr('Which day and time is the busiest?')
    ];

    async function ask() {
      const q = question.value.trim();
      if (!q) { toastErr(tr('Please write a question.')); return; }
      clear(answer).appendChild(spinner(tr('Thinking...')));
      try {
        const data = await api.request('ask_ai_analyst', { question: q }, { retries: 0 });
        clear(answer).appendChild(el('div', { class: 'card' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('Answer') }),
            el('span', { class: 'card__hint', text: data.model || '' })
          ]),
          el('div', { style: 'white-space:pre-wrap;line-height:1.6',
                      text: data.answer || data.text || '' })
        ]));
      } catch (err) {
        clear(answer).appendChild(el('div', { class: 'banner banner--err' }, [
          el('span', { class: 'banner__text', text: err.message })
        ]));
      }
    }

    appendAll(clear(body), [
      el('div', { class: 'card' }, [
        el('p', { class: 'muted mb-3',
                  text: tr('This runs on your anonymised, aggregated data. Customer names, mobiles and GSTINs are never sent.') }),
        field(tr('Your question'), question),
        el('div', { class: 'btn-row' }, samples.map((s) =>
          el('button', { class: 'chip', type: 'button', text: s,
                         onClick: () => { question.value = s; } }))),
        el('button', { class: 'btn btn--primary mt-3', text: tr('Ask'), onClick: ask })
      ]),
      answer
    ]);
  }

  /* ---- Audit log ---- */
  async function drawAudit() {
    const moduleSel = select([
      { value: '', label: tr('All modules') },
      { value: 'AUTH', label: tr('Auth') }, { value: 'POS', label: tr('POS') },
      { value: 'DINING', label: tr('Dining') }, { value: 'PARKING', label: tr('Parking') },
      { value: 'STOCK', label: tr('Stock') }, { value: 'SETTINGS', label: tr('Settings') },
      { value: 'STAFF', label: tr('Staff') }
    ]);
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('audit_logs_list',
                                     { module: moduleSel.value, limit: 300 });
      clear(out).appendChild(table([
        { label: tr('Time'), get: (r) => fmtDateTime(r.at) },
        { label: tr('User'), get: (r) => r.user_name || r.user_id || '\u2014' },
        { label: tr('Module'), get: (r) => badge(r.module || '', 'info') },
        { label: tr('Action'), get: (r) => r.action || '' },
        { label: tr('Entity'), get: (r) => `${r.entity || ''} ${r.entity_id || ''}`.trim() },
        { label: tr('Detail'), get: (r) => r.new_value || r.reason || '' }
      ], list(data, 'logs'), { empty: tr('No audit entries.') }));
    }

    moduleSel.addEventListener('change', run);
    appendAll(clear(body), [el('div', { class: 'card' }, [field(tr('Module'), moduleSel)]), out]);
    await run();
  }

  /* ---- Export ---- */
  function drawExport() {
    const tableSel = select([
      { value: 'Retail_Bills', label: tr('Bills') },
      { value: 'Bill_Items', label: tr('Bill items') },
      { value: 'Products_Inventory', label: tr('Products') },
      { value: 'Customers_Khata', label: tr('Customers') },
      { value: 'Stock_Ledger', label: tr('Stock ledger') },
      { value: 'Party_Payments', label: tr('Khata payments') },
      { value: 'Parking_Tickets', label: tr('Parking tickets') },
      { value: 'Audit_Logs', label: tr('Audit logs') }
    ]);
    const from = input({ type: 'date', value: addDays(todayStr(), -30) });
    const to = input({ type: 'date', value: todayStr() });

    appendAll(clear(body), [
      el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('CSV export') })
        ]),
        el('div', { class: 'field-row' }, [
          field(tr('Table'), tableSel), field(tr('From'), from), field(tr('To'), to)
        ]),
        el('button', { class: 'btn btn--primary mt-3',
                       onClick: () => exportCsv(tableSel.value,
                                                { from: from.value, to: to.value }) },
           [icon('download', 15), 'CSV download'])
      ]),
      el('div', { class: 'card mt-4' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('Full data (JSON)') })
        ]),
        el('p', { class: 'muted mb-3',
                  text: tr('All your business data in one JSON file. It is your data - take it whenever you like, no lock-in.') }),
        el('div', { class: 'btn-row' }, [
          can('export_tenant_json') ? el('button', {
            class: 'btn btn--primary', onClick: exportJson
          }, [icon('download', 15), 'Full JSON export']) : null,
          can('backup_now') ? el('button', {
            class: 'btn', text: tr('Back up now'), onClick: async () => {
              try {
                const data = await api.request('backup_now', {});
                /* There is no Drive folder behind this, so the copy
                   travels back with the answer and is saved here. */
                if (data && data.export) {
                  download(data.file_name || `tx360-backup-${todayStr()}.json`,
                           JSON.stringify(data.export, null, 2), 'application/json');
                  toastOk(tr('Backup saved to this device.'));
                  return;
                }
                toastOk(data && data.file_name
                  ? tr('Backup created: {file}', { file: data.file_name })
                  : tr('Backup created.'));
              } catch (err) { toastErr(err.message); }
            }
          }) : null
        ])
      ])
    ]);
  }

  async function exportCsv(tableName, range) {
    try {
      const data = await api.request('export_csv',
        Object.assign({ table: tableName }, range || {}));
      const csv = data.csv || data.content || '';
      if (!csv) { toastErr(tr('No data in this range.')); return; }
      download(data.filename || `${tableName}.csv`, csv, 'text/csv;charset=utf-8');
      toastOk(tr('CSV downloaded.'));
    } catch (err) { toastErr(err.message); }
  }

  async function exportJson() {
    toastOk(tr('Building the export, this can take a moment...'));
    try {
      const data = await api.request('export_tenant_json', {}, { retries: 0 });
      if (!data.export) {
        /* Left out of the answer only when it was too big to carry and
           there is a filed copy to fetch instead. */
        if (data.download_url) { window.open(data.download_url, '_blank', 'noopener'); return; }
        toastErr(tr('The export could not be prepared.'));
        return;
      }
      download(data.filename || `tx360-export-${todayStr()}.json`,
               JSON.stringify(data.export, null, 2), 'application/json');
      toastOk(tr('Export downloaded.'));
    } catch (err) { toastErr(err.message); }
  }

  drawList();
  clear(mount).appendChild(layout);
  if (active && narrow()) layout.classList.add('is-pane');
  await draw();
  return undefined;
}

/* ======================================================================
 * Shift / day close
 * ==================================================================== */

async function renderShift(mount, params, ctx) {
  const body = el('div');

  async function draw() {
    clear(body).appendChild(spinner());
    /* The past-Z list does not depend on the shift that is open now, so
       it is asked for alongside it rather than after it. Waiting for one
       round trip to finish before starting the next made this the slowest
       screen in the app. tryRequest never rejects, so starting it here
       and awaiting it later leaves nothing unhandled. */
    const zPending = api.tryRequest('z_report_list',
      { from: addDays(todayStr(), -30), to: todayStr() });
    let current;
    try {
      current = await api.request('shift_current', {});
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load the shift.'), err.message));
      return;
    }

    const shift = current.shift || (current.shift_id ? current : null);

    if (!shift || !shift.shift_id || String(shift.status) === 'CLOSED') {
      appendAll(clear(body), [
        el('div', { class: 'card' }, [
          el('h3', { text: tr('No shift is open') }),
          el('p', { class: 'muted mt-3',
                    text: tr('To start the day, enter the opening cash and open a shift. That is what makes the X/Z report and cash variance come out right.') }),
          can('shift_open') ? el('button', {
            class: 'btn btn--primary mt-3', text: tr('Open shift'),
            onClick: openShiftDialog
          }) : null
        ]),
        await zList(zPending)
      ]);
      return;
    }

    const x = await api.tryRequest('shift_x_report', { shift_id: shift.shift_id });
    const d = (x && x.display) || {};
    const t = (x && x.totals) || {};

    appendAll(clear(body), [
      el('div', { class: 'card mb-3' }, [
        el('div', { class: 'row', style: 'justify-content:space-between' }, [
          el('div', {}, [
            el('h3', { text: tr('Shift is open \u00B7 {counter}', { counter: shift.counter_id || tr('Counter') }) }),
            el('p', { class: 'faint', text: tr('Opened: {time}', { time: fmtDateTime(shift.opened_at) }) })
          ]),
          badge('OPEN', 'ok')
        ])
      ]),
      el('div', { class: 'grid grid--stats mb-3' }, [
        statTile(tr('Opening cash'), d.opening || money(x && x.opening_cash)),
        statTile(tr('Cash sale'), d.cash || money(t.cash)),
        statTile(tr('UPI'), d.upi || money(t.upi)),
        statTile(tr('Card'), d.card || money(t.card)),
        statTile(tr('Credit'), d.credit || money(t.credit)),
        statTile(tr('Expenses'), d.expenses || money(t.expense_total)),
        Number(t.refund_cash) ? statTile(tr('Cash refunds'), money(t.refund_cash)) : null,
        statTile(tr('Should be in the drawer'), d.expected || money(x && x.expected_cash)),
        statTile(tr('Net sale'), d.net || money(t.net))
      ]),
      el('div', { class: 'btn-row mb-3' }, [
        can('shift_expense') ? el('button', {
          class: 'btn', text: tr('Expense / cash entry'), onClick: () => expenseDialog(shift, draw)
        }) : null,
        el('button', { class: 'btn', onClick: () => offerOutputs(shiftSheet(tr('X report'), shift, x)) },
           [icon('print', 15), tr('Print the X report')]),
        can('shift_close') ? el('button', {
          class: 'btn btn--danger', text: tr('Close shift (Z report)'),
          onClick: () => closeShiftDialog(shift, x, draw)
        }) : null
      ]),
      await zList(zPending)
    ]);
  }

  /** A shift's figures, as the sheet that goes in the folder. */
  function shiftSheet(title, shift, x) {
    const t = (x && x.totals) || {};
    const closed = x && x.shift && x.shift.physical_cash !== undefined && x.shift.physical_cash !== '';
    const line = (label, value, strong) => ({ label, value: Number(value) || 0, type: 'money', strong });
    const expected = closed ? x.shift.expected_cash : x && x.expected_cash;
    return {
      title,
      sub: [`${shift.counter_id || tr('Counter')} \u00B7 ${shift.user_name || ''}`.replace(/ \u00B7 $/, ''),
            tr('Opened: {time}', { time: fmtDateTime(shift.opened_at) })],
      pairs: [
        { label: tr('Bills'), value: Number(t.bills_count) || 0, type: 'int' },
        line(tr('Opening cash'), shift.opening_cash),
        line(tr('Cash sale'), t.cash), line(tr('UPI'), t.upi), line(tr('Card'), t.card),
        line(tr('Credit'), t.credit), line(tr('Expenses'), t.expense_total),
        Number(t.refund_cash) ? line(tr('Cash refunds'), t.refund_cash) : null,
        line(tr('Should be in the drawer'), expected),
        closed ? line(tr('Counted'), x.shift.physical_cash) : null,
        closed ? line(tr('Difference'), x.variance) : null,
        line(tr('Net sale'), t.net, true)
      ].filter(Boolean),
      tables: [{
        title: tr('Expenses'),
        cols: [{ label: tr('Head'), type: 'text' }, { label: tr('Amount'), type: 'money', key: 'amount' }],
        rows: (Array.isArray(t.expenses) ? t.expenses : [])
          .map((e) => [e.expense_head || e.head || '', Number(e.expense_amount || e.amount) || 0])
      }].filter((tb) => tb.rows.length),
      notes: []
    };
  }

  function statTile(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', style: 'font-size:1.28rem', text: value })
    ]);
  }

  async function zList(pending) {
    const data = await (pending || api.tryRequest('z_report_list',
                                      { from: addDays(todayStr(), -30), to: todayStr() }));
    return el('div', { class: 'card' }, [
      el('div', { class: 'card__head' }, [
        el('span', { class: 'card__title', text: tr('Past Z reports') })
      ]),
      table([
        { label: tr('Date'), get: (z) => fmtDate(z.shift_date) },
        { label: tr('Counter'), get: (z) => z.counter_id || '\u2014' },
        { label: tr('Bills'), get: (z) => z.bills_count, align: 'right' },
        { label: tr('Net'), get: (z) => money(z.total_sales), align: 'right' },
        { label: tr('Expected cash'), get: (z) => money(z.expected_cash), align: 'right' },
        { label: tr('Actual cash'), get: (z) => money(z.physical_cash), align: 'right' },
        { label: tr('Variance'), align: 'right', get: (z) => {
            const v = Number(z.variance) || 0;
            return v === 0 ? money(0) : badge(money(v), v < 0 ? 'err' : 'warn');
          } }
      ], list(data, 'reports'), { empty: tr('No Z reports yet.') })
    ]);
  }

  function openShiftDialog() {
    const cash = input({ type: 'number', step: '0.01', class: 'input input--num input--big',
                         value: '0' });
    const counter = input({ value: 'COUNTER-1' });
    const notes = input({ placeholder: tr('Note (optional)') });
    modal({
      title: tr('Open shift'), width: '420px',
      body: el('div', {}, [
        field(tr('Opening cash (in the drawer)'), cash),
        field(tr('Counter'), counter), field(tr('Note'), notes)
      ]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost' },
        { label: tr('Open'), class: 'btn--primary', onClick: async (close) => {
            try {
              await api.request('shift_open', {
                opening_cash: Number(cash.value) || 0,
                counter_id: counter.value.trim(),
                notes: notes.value.trim()
              });
              toastOk(tr('Shift opened.'));
              close(true); draw();
            } catch (err) { toastErr(err.message); }
          } }
      ]
    });
  }

  function expenseDialog(shift, onDone) {
    const type = select([
      { value: 'EXPENSE', label: tr('Expense (cash out)') },
      { value: 'CASH_IN', label: tr('Cash put in') },
      { value: 'CASH_OUT', label: tr('Cash taken out') }
    ]);
    const head = input({ placeholder: tr('For example: tea, auto, electricity') });
    const amount = input({ type: 'number', step: '0.01', class: 'input input--num' });
    const note = input({ placeholder: tr('Note') });
    modal({
      title: tr('Cash entry'), width: '460px',
      body: el('div', {}, [
        field(tr('Type'), type), field(tr('Head'), head),
        field(tr('Amount'), amount), field(tr('Note'), note)
      ]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost' },
        { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
            if (!(Number(amount.value) > 0)) { toastErr(tr('Enter an amount.')); return; }
            try {
              await api.request('shift_expense', {
                entry_type: type.value,
                expense_head: head.value.trim(),
                expense_amount: Number(amount.value),
                expense_note: note.value.trim()
              });
              toastOk(tr('Entry saved.'));
              close(true); onDone();
            } catch (err) { toastErr(err.message); }
          } }
      ]
    });
  }

  /**
   * The Z report, shown and printable.
   *
   * A shift that closes without producing anything to hold is a shift
   * nobody can file. This is the sheet that goes in the folder.
   */
  function zReportDialog(z, shift) {
    const d = (z && z.display) || {};
    const t = (z && z.totals) || {};
    const row = (label, value, strong) => el('div', {
      class: 'row', style: 'justify-content:space-between'
    }, [el('span', { text: label }), el(strong ? 'strong' : 'span', { text: value })]);

    const sheet = el('div', {}, [
      el('h3', { text: tr('Z report \u00b7 {counter}',
                          { counter: shift.counter_id || tr('Counter') }) }),
      el('p', { class: 'faint', text: tr('Closed: {time}', { time: fmtDateTime(new Date()) }) }),
      el('div', { class: 'mt-3' }, [
        row(tr('Opening cash'), d.opening || money(z && z.shift && z.shift.opening_cash)),
        row(tr('Cash sale'), d.cash || money(t.cash)),
        row(tr('UPI'), d.upi || money(t.upi)),
        row(tr('Card'), d.card || money(t.card)),
        row(tr('Credit'), d.credit || money(t.credit)),
        row(tr('Expenses'), d.expenses || money(t.expense_total)),
        Number(t.refund_cash) ? row(tr('Cash refunds'), money(t.refund_cash)) : null,
        row(tr('Bills'), String(t.bills_count === undefined ? '' : t.bills_count)),
        row(tr('Should be in the drawer'),
            d.expected || money(z && z.shift && z.shift.expected_cash)),
        row(tr('Counted'), money(z && z.shift && z.shift.physical_cash)),
        row(tr('Difference'), money(z && z.variance), true),
        row(tr('Net sale'), d.net || money(t.net), true)
      ])
    ]);

    modal({
      title: tr('Z report'), width: '480px',
      body: sheet,
      actions: [
        { label: tr('Done'), class: 'btn--ghost' },
        { label: tr('Print or send'), class: 'btn--primary',
          onClick: () => offerOutputs(shiftSheet(tr('Z report'), shift, z)) }
      ]
    });
  }

  function closeShiftDialog(shift, x, onDone) {
    const expected = Number((x && x.expected_cash) || 0);
    const physical = input({ type: 'number', step: '0.01',
                             class: 'input input--num input--big',
                             /* Counted, not agreed to: a shop that insists gets an empty box. */
                             value: settingBool('shift.require_physical_count', true) ? '' : String(expected) });
    const reason = input({ placeholder: tr('Reason for the difference (required if there is one)') });
    const notes = input({ placeholder: tr('Note') });
    const varianceBox = el('p', { class: 'faint' });

    function recalc() {
      if (physical.value === '') { varianceBox.textContent = tr('Count the drawer and write what is in it.'); return; }
      const v = round2((Number(physical.value) || 0) - expected);
      varianceBox.textContent = v === 0
        ? tr('The cash matches exactly.')
        : (v < 0 ? tr('{amount} short.', { amount: money(Math.abs(v)) }) : tr('{amount} over.', { amount: money(v) }));
    }
    physical.addEventListener('input', recalc);
    recalc();

    modal({
      title: tr('Close shift'), width: '480px',
      body: el('div', {}, [
        el('p', { class: 'modal__text',
                  text: tr('Should be in the drawer: {amount}', { amount: money(expected) }) }),
        field(tr('Actual cash after counting'), physical),
        varianceBox,
        field(tr('Variance reason'), reason),
        field(tr('Note'), notes)
      ]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost' },
        { label: tr('Close and make Z report'), class: 'btn--danger', onClick: async (close) => {
            if (physical.value === '') {
              toastErr(tr('Count the drawer and write what is in it.')); physical.focus(); return;
            }
            const v = round2((Number(physical.value) || 0) - expected);
            if (Math.abs(v) > settingNum('shift.variance_reason_above', 0) && !reason.value.trim()) {
              toastErr(tr('If there is a difference, a reason is required.')); return;
            }
            try {
              const z = await api.request('shift_close', {
                shift_id: shift.shift_id,
                physical_cash: Number(physical.value) || 0,
                variance_reason: reason.value.trim(),
                notes: notes.value.trim()
              });
              toastOk(tr('Shift closed, Z report created.'));
              close(true);
              /* The Z report is the day's cash statement and the thing
                 that gets filed. The server has always sent the whole
                 of it back and the screen used to drop it on the
                 floor, leaving nothing to print or even look at. */
              zReportDialog(z, shift);
              onDone();
            } catch (err) { toastErr(err.message); }
          } }
      ]
    });
  }

  clear(mount).appendChild(body);
  await draw();
}

/* ======================================================================
 * Register
 * ==================================================================== */

export function install() {
  registerView('DASHBOARD', {
    title: 'Dashboard', guard: 'dashboard_summary', render: renderDashboard
  });
  registerView('REPORTS', {
    title: 'Reports', guard: 'gst_summary', render: renderReports
  });
  registerView('SHIFT', {
    title: 'Shift / Day close', guard: 'shift_current', render: renderShift
  });
}

export default { install };
