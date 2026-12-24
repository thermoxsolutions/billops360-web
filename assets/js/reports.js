/*************************************************************************
 * BillOps360 - reports.js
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
import { can } from './store.js';
import {
  appendAll, el, clear, input, select, textarea, field, table, money, qty as fmtQty,
  badge, toastOk, toastErr, modal, emptyState, spinner, round2, download,
  copyText, fmtDate, fmtDateTime, todayStr, addDays
} from './core.js';
import { icon } from './icons.js';
import { drawChart } from './charts.js';
import { printNode } from './print.js';

function list(data, key) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data[key])) return data[key];
  return [];
}

function rangeControls(onChange, initial = 'TODAY') {
  const preset = select([
    { value: 'TODAY', label: tr('Today') },
    { value: '7D', label: tr('Last 7 days') },
    { value: '30D', label: tr('Last 30 days') },
    { value: 'FY', label: tr('This financial year') },
    { value: 'CUSTOM', label: tr('Custom') }
  ], { value: initial });
  const from = input({ type: 'date', value: todayStr() });
  const to = input({ type: 'date', value: todayStr() });
  const customWrap = el('div', { class: 'field-row', style: 'display:none' }, [
    field(tr('From'), from), field(tr('To'), to)
  ]);

  preset.addEventListener('change', () => {
    customWrap.style.display = preset.value === 'CUSTOM' ? 'grid' : 'none';
    if (preset.value !== 'CUSTOM') onChange(payload());
  });
  [from, to].forEach((n) => n.addEventListener('change', () => onChange(payload())));

  function payload() {
    if (preset.value === 'CUSTOM') return { from: from.value, to: to.value };
    if (preset.value === 'TODAY') return { from: todayStr(), to: todayStr() };
    return { range: preset.value };
  }

  return {
    node: el('div', {}, [field(tr('Period'), preset), customWrap]),
    payload
  };
}

/* ======================================================================
 * Dashboard
 * ==================================================================== */

async function renderDashboard(mount, params, ctx) {
  const cleanups = [];
  const stats = el('div', { class: 'grid grid--stats mb-3' });
  const charts = el('div', { class: 'grid grid--2' });
  const extra = el('div', { class: 'mt-4' });

  const controls = rangeControls((payload) => load(payload), params.range || 'TODAY');

  async function load(payload) {
    const query = payload || { from: todayStr(), to: todayStr() };
    if (!api.cache.peek('dashboard_summary', query)) {
      clear(stats).appendChild(spinner());
    }
    try {
      await api.swr('dashboard_summary', query, (data) => paint(data), { ttl: 60000 });
    } catch (err) {
      clear(stats).appendChild(emptyState(tr('Could not load the dashboard.'), err.message));
    }
  }

  async function paint(data) {
    clear(charts);
    clear(extra);
    for (const fn of cleanups.splice(0)) fn();

    const t = data.totals || {};
    const d = data.totals_display || {};

    appendAll(clear(stats), [
      stat('Net sale', d.net || money(t.net), `${t.bills || 0} bills`),
      stat('Taxable', d.taxable || money(t.taxable), tr('Before GST')),
      stat('GST liability', d.gst || money(t.gst_liability), tr('Payable to government')),
      stat('Average bill', d.average || money(t.average),
           t.discount ? `Discount ${money(t.discount)}` : ''),
      stat(tr('Credit outstanding'), d.khata_due || money((data.alerts || {}).khata_due),
           tr('Owed by customers')),
      stat('Void bills', String(t.voids || 0),
           (data.alerts || {}).low_stock ? `${data.alerts.low_stock} low stock` : '')
    ]);

    /* Revenue trend */
    const trend = data.revenue_trend || [];
    if (trend.length) {
      const box = chartCard('Revenue trend', 'chart-box');
      charts.appendChild(box.card);
      cleanups.push(await drawChart(box.body, {
        type: 'line',
        labels: trend.map((p) => fmtDate(p.date || p.label).replace(/ \d{4}$/, '')),
        datasets: [{ label: tr('Net sale'), data: trend.map((p) => Number(p.net || p.value) || 0) }]
      }));
    }

    /* Payment mix */
    const mix = data.payment_mix || {};
    const mixLabels = Object.keys(mix).filter((k) => Number(mix[k]));
    if (mixLabels.length) {
      const box = chartCard('Payment mix', 'chart-box');
      charts.appendChild(box.card);
      cleanups.push(await drawChart(box.body, {
        type: 'doughnut',
        labels: mixLabels.map((k) => k.toUpperCase()),
        datasets: [{ label: tr('Amount'), data: mixLabels.map((k) => Number(mix[k]) || 0) }]
      }));
    }

    /* By source */
    const bySource = data.by_source || {};
    const srcLabels = Object.keys(bySource).filter((k) => Number(bySource[k]));
    if (srcLabels.length > 1) {
      const box = chartCard('Counter wise', 'chart-box chart-box--sm');
      charts.appendChild(box.card);
      cleanups.push(await drawChart(box.body, {
        type: 'bar',
        labels: srcLabels,
        datasets: [{ label: tr('Net'), data: srcLabels.map((k) => Number(bySource[k]) || 0) }]
      }));
    }

    /* Parking hourly */
    const hourly = (data.parking || {}).hourly_entries;
    if (hourly && hourly.length) {
      const box = chartCard(tr('Parking - check-ins by hour'), 'chart-box chart-box--sm');
      charts.appendChild(box.card);
      cleanups.push(await drawChart(box.body, {
        type: 'bar',
        labels: hourly.map((h) => `${h.hour !== undefined ? h.hour : h.label}:00`),
        datasets: [{ label: tr('Vehicles'), data: hourly.map((h) => Number(h.count) || 0) }],
        formatter: (v) => String(Math.round(v))
      }));
    }

    /* Top items */
    const top = data.top_items || [];
    if (top.length) {
      extra.appendChild(el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('Best sellers') })
        ]),
        table([
          { label: tr('Item'), get: (i) => i.name },
          { label: tr('Qty'), get: (i) => fmtQty(i.qty), align: 'right' },
          { label: tr('Sale'), get: (i) => money(i.amount || i.net), align: 'right',
            class: 'is-strong' }
        ], top)
      ]));
    }

    /* Alerts */
    const alerts = data.alerts || {};
    if (Number(alerts.low_stock)) {
      extra.insertBefore(el('div', { class: 'banner banner--warn' }, [
        el('span', { class: 'banner__text',
                     text: tr('{n} products are low on stock.', { n: alerts.low_stock }) }),
        el('button', { class: 'btn btn--sm', text: tr('View'),
                       onClick: () => go('PRODUCTS', { tab: 'lowstock' }) })
      ]), extra.firstChild);
    }

    const parkedNow = (data.parking || {}).parked_now;
    if (Number(parkedNow)) {
      ctx.setSubtitle(tr('{n} vehicles are inside right now', { n: parkedNow }));
    }
  }

  function stat(label, value, sub) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', text: value }),
      sub ? el('p', { class: 'stat__sub', text: sub }) : null
    ]);
  }

  function chartCard(title, bodyClass) {
    const body = el('div', { class: bodyClass });
    return {
      card: el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: title })
        ]), body
      ]),
      body
    };
  }

  ctx.setActions([
    el('button', { class: 'btn btn--sm', onClick: () => load(controls.payload()) },
       [icon('refresh', 15)])
  ]);

  appendAll(clear(mount), [el('div', { class: 'card mb-3' }, [controls.node]), stats, charts, extra]);
  await load(controls.payload());

  return () => { for (const fn of cleanups.splice(0)) fn(); };
}

/* ======================================================================
 * Reports hub
 * ==================================================================== */

async function renderReports(mount, params, ctx) {
  let tab = params.tab || 'library';
  const body = el('div', { class: 'mt-4' });
  const tabsRow = el('div', { class: 'tabs' });

  const TABS = [
    ['library', 'All reports'],
    ['gst', 'GST summary'],
    ['pack', 'Claude report pack'],
    ['ai', 'AI analyst'],
    ['audit', 'Audit log'],
    ['export', 'Export & backup']
  ];

  function drawTabs() {
    clear(tabsRow);
    for (const [key, label] of TABS) {
      if (key === 'ai' && !can('ask_ai_analyst')) continue;
      if (key === 'audit' && !can('audit_logs_list')) continue;
      tabsRow.appendChild(el('button', {
        class: `tab${tab === key ? ' is-on' : ''}`, text: tr(label),
        onClick: () => { tab = key; drawTabs(); draw(); }
      }));
    }
  }

  async function draw() {
    clear(body).appendChild(spinner());
    try {
      if (tab === 'library') await drawLibrary();
      else if (tab === 'gst') await drawGst();
      else if (tab === 'pack') await drawPack();
      else if (tab === 'ai') drawAi();
      else if (tab === 'audit') await drawAudit();
      else drawExport();
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load.'), err.message));
    }
  }

  /* ---- The report library ----
     Every report returns { columns, rows, totals, range }, so one renderer
     covers all of them. Adding a report on the server makes it appear here
     with no frontend change. */
  async function drawLibrary() {
    /* The list of reports never changes during a shift, so it is held on
       the device and the screen opens at once. */
    let reports = localdb.rows('reports_catalog');
    if (!reports.length) {
      const catalogue = await api.request('reports_catalog', {});
      reports = (catalogue && catalogue.reports) || [];
      if (reports.length) await localdb.put('reports_catalog', catalogue);
    }
    if (!reports.length) {
      clear(body).appendChild(emptyState(tr('No reports available.')));
      return;
    }

    const groups = [];
    for (const r of reports) {
      let g = groups.find((x) => x.name === r.group);
      if (!g) { g = { name: r.group, items: [] }; groups.push(g); }
      g.items.push(r);
    }

    let active = reports[0];
    const listBox = el('aside', { class: 'report-list' });
    const paneBox = el('section', { class: 'report-pane' });

    function drawList() {
      clear(listBox);
      for (const g of groups) {
        listBox.appendChild(el('div', { class: 'nav__group-label', text: tr(g.name) }));
        for (const r of g.items) {
          listBox.appendChild(el('button', {
            class: `report-item${r.key === active.key ? ' is-active' : ''}`,
            onClick: () => { active = r; drawList(); run(); }
          }, [
            el('span', { class: 'report-item__name', text: tr(r.name) }),
            el('span', { class: 'report-item__desc', text: tr(r.description) })
          ]));
        }
      }
    }

    const controls = rangeControls(() => run(), '30D');
    const out = el('div', { class: 'mt-3' });
    let lastData = null;

    async function run() {
      clear(paneBox).append(
        el('div', { class: 'row', style: 'justify-content:space-between' }, [
          el('div', {}, [
            el('h3', { text: tr(active.name) }),
            el('p', { class: 'faint', text: tr(active.description) })
          ])
        ]),
        el('div', { class: 'card mt-3' }, [controls.node]),
        out
      );
      clear(out).appendChild(spinner());
      try {
        const data = await api.request(active.key, controls.payload());
        lastData = data;
        clear(out).append(...renderReport(data, active));
      } catch (err) {
        clear(out).appendChild(emptyState(tr('Could not load.'), err.message));
      }
    }

    function fmtCell(value, type) {
      if (value === '' || value === null || value === undefined) return '\u2014';
      if (type === 'money') return money(value);
      if (type === 'pct') return `${value}%`;
      if (type === 'qty') return fmtQty(value);
      if (type === 'date') return fmtDate(value);
      if (type === 'int') return String(value);
      return String(value);
    }

    function renderReport(data, def) {
      const nodes = [];

      /* Headline numbers from whatever totals the report returned */
      const totals = data.totals || {};
      const tiles = Object.keys(totals)
        .filter((k) => typeof totals[k] === 'number')
        .slice(0, 6)
        .map((k) => {
          const col = (data.columns || []).find((c) => c.key === k);
          return el('div', { class: 'stat' }, [
            el('p', { class: 'stat__label',
                      text: tr(TOTAL_LABELS[k] || (col && col.label) || humanKey(k)) }),
            el('p', { class: 'stat__value', style: 'font-size:1.25rem',
                      text: fmtCell(totals[k], col ? col.type : guessType(k)) })
          ]);
        });
      if (tiles.length) nodes.push(el('div', { class: 'grid grid--stats mb-3' }, tiles));

      if (data.note) {
        nodes.push(el('div', { class: 'banner banner--info' },
          [el('span', { class: 'banner__text', text: data.note })]));
      }
      if (data.disclaimer) {
        nodes.push(el('div', { class: 'banner banner--warn' },
          [el('span', { class: 'banner__text', text: data.disclaimer })]));
      }

      nodes.push(el('div', { class: 'btn-row mb-3' }, [
        el('button', { class: 'btn btn--sm', onClick: () => exportReportCsv(data, def) },
           [icon('download', 15), tr('Export CSV')]),
        el('button', { class: 'btn btn--sm', onClick: () => printNode(out, tr(def.name)) },
           [icon('print', 15), tr('Print')]),
        el('button', { class: 'btn btn--sm', onClick: run }, [icon('refresh', 15)])
      ]));

      const columns = (data.columns || []).map((c) => ({
        label: tr(c.label),
        align: (c.type === 'money' || c.type === 'qty' || c.type === 'int'
                || c.type === 'pct') ? 'right' : 'left',
        get: (row) => fmtCell(row[c.key], c.type)
      }));
      nodes.push(table(columns, data.rows || [],
                       { empty: tr('No data for this range.') }));

      /* A few reports carry extra panels worth showing */
      if (data.buckets) {
        nodes.push(el('div', { class: 'card mt-4' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('By age') })
          ]),
          table([
            { label: tr('Bucket'), get: (r) => r.label },
            { label: tr('Amount'), get: (r) => money(r.amount), align: 'right' }
          ], [
            { label: '0-30', amount: data.buckets.current },
            { label: '31-60', amount: data.buckets.d31 },
            { label: '61-90', amount: data.buckets.d61 },
            { label: '90+', amount: data.buckets.d90 }
          ])
        ]));
      }
      if (data.expiring_passes && data.expiring_passes.length) {
        nodes.push(el('div', { class: 'card mt-4' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('Passes expiring soon') })
          ]),
          table([
            { label: tr('Vehicle'), get: (r) => r.vehicle_no },
            { label: tr('Holder'), get: (r) => r.holder },
            { label: tr('Mobile'), get: (r) => r.mobile },
            { label: tr('Ends'), get: (r) => fmtDate(r.end_date) },
            { label: tr('Days left'), get: (r) => r.days_left, align: 'right' }
          ], data.expiring_passes)
        ]));
      }
      if (data.tables && data.tables.length) {
        nodes.push(el('div', { class: 'card mt-4' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('By table') })
          ]),
          table([
            { label: tr('Table'), get: (r) => r.table },
            { label: tr('Covers'), get: (r) => r.covers, align: 'right' },
            { label: tr('Net'), get: (r) => money(r.net), align: 'right' }
          ], data.tables)
        ]));
      }
      if (data.expense_heads && data.expense_heads.length) {
        nodes.push(el('div', { class: 'card mt-4' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('Expenses by head') })
          ]),
          table([
            { label: tr('Head'), get: (r) => r.head },
            { label: tr('Amount'), get: (r) => money(r.amount), align: 'right' }
          ], data.expense_heads)
        ]));
      }
      if (data.hsn_summary && data.hsn_summary.length) {
        nodes.push(el('div', { class: 'card mt-4' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('HSN / SAC summary') })
          ]),
          table([
            { label: tr('HSN'), get: (h) => h.hsn_code || '\u2014' },
            { label: tr('Rate'), get: (h) => `${Number(h.rate) || 0}%`, align: 'right' },
            { label: tr('Taxable'), get: (h) => money(h.taxable), align: 'right' },
            { label: tr('CGST'), get: (h) => money(h.cgst), align: 'right' },
            { label: tr('SGST'), get: (h) => money(h.sgst), align: 'right' },
            { label: tr('IGST'), get: (h) => money(h.igst), align: 'right' }
          ], data.hsn_summary)
        ]));
      }
      if (data.b2c) {
        nodes.push(el('div', { class: 'card mt-4' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('B2C summary') })
          ]),
          table([
            { label: tr('Bills'), get: (r) => r.bills, align: 'right' },
            { label: tr('Taxable'), get: (r) => money(r.taxable), align: 'right' },
            { label: tr('CGST'), get: (r) => money(r.cgst), align: 'right' },
            { label: tr('SGST'), get: (r) => money(r.sgst), align: 'right' },
            { label: tr('IGST'), get: (r) => money(r.igst), align: 'right' },
            { label: tr('Net'), get: (r) => money(r.net), align: 'right' }
          ], [data.b2c])
        ]));
      }
      if (data.busiest_hour) {
        nodes.push(el('p', { class: 'faint mt-3',
          text: tr('Busiest hour: {hour}', { hour: data.busiest_hour }) }));
      }
      if (data.avg_prep_minutes !== undefined) {
        nodes.push(el('p', { class: 'faint mt-3',
          text: tr('Average kitchen prep: {n} minutes across {timed} timed KOTs, {late} over 20 minutes.',
                   { n: data.avg_prep_minutes, timed: data.kots_timed, late: data.late_kots }) }));
      }
      return nodes;
    }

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
      card: 'Card', credit: 'Credit'
    };

    function humanKey(k) {
      return k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
    }
    function guessType(k) {
      if (/pct|percent/.test(k)) return 'pct';
      if (/count|bills|visits|entries|tickets|voids|items/.test(k)) return 'int';
      if (/qty/.test(k)) return 'qty';
      return 'money';
    }

    function exportReportCsv(data, def) {
      const cols = data.columns || [];
      const head = cols.map((c) => csvCell(c.label)).join(',');
      const lines = (data.rows || []).map((row) =>
        cols.map((c) => csvCell(row[c.key])).join(','));
      const totalRow = cols.map((c, i) =>
        csvCell(i === 0 ? 'TOTAL' : (data.totals && data.totals[c.key] !== undefined
          ? data.totals[c.key] : ''))).join(',');
      const csv = [
        csvCell(tr(def.name)),
        csvCell(`${data.range.from} to ${data.range.to}`),
        '',
        head, ...lines, '', totalRow
      ].join('\n');
      download(`${def.key}-${data.range.from}_${data.range.to}.csv`, csv,
               'text/csv;charset=utf-8');
      toastOk(tr('CSV downloaded.'));
    }

    function csvCell(v) {
      if (v === null || v === undefined) return '';
      const s = String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    drawList();
    clear(body).appendChild(el('div', { class: 'report-layout' }, [listBox, paneBox]));
    await run();
  }

  /* ---- GST ---- */
  async function drawGst() {
    const controls = rangeControls(() => run(), '30D');
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('gst_summary', controls.payload());
      const t = data.totals || {};
      const d = data.totals_display || {};
      const biz = data.business || {};

      appendAll(clear(out), [
        el('div', { class: 'grid grid--stats mb-3' }, [
          mini(tr('Taxable'), d.taxable || money(t.taxable)),
          mini(tr('CGST'), d.cgst || money(t.cgst)),
          mini(tr('SGST'), d.sgst || money(t.sgst)),
          mini(tr('IGST'), d.igst || money(t.igst)),
          mini(tr('Net sale'), d.net || money(t.net))
        ]),
        el('p', { class: 'faint mb-3',
                  text: `${biz.name || ''}${biz.gstin ? ' \u00B7 GSTIN ' + biz.gstin : ''}`
                        + `${biz.state_name ? ' \u00B7 ' + biz.state_name : ''}` }),
        data.hsn_summary && data.hsn_summary.length ? el('div', { class: 'card' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('HSN / SAC summary') })
          ]),
          table([
            { label: tr('HSN'), get: (h) => h.hsn_code || '\u2014' },
            { label: tr('Rate'), get: (h) => `${Number(h.rate) || 0}%`, align: 'right' },
            { label: tr('Qty'), get: (h) => fmtQty(h.qty), align: 'right' },
            { label: tr('Taxable'), get: (h) => money(h.taxable), align: 'right' },
            { label: tr('CGST'), get: (h) => money(h.cgst), align: 'right' },
            { label: tr('SGST'), get: (h) => money(h.sgst), align: 'right' },
            { label: tr('IGST'), get: (h) => money(h.igst), align: 'right' }
          ], data.hsn_summary)
        ]) : null,
        data.b2b || data.b2c ? el('div', { class: 'card mt-4' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: tr('B2B vs B2C') })
          ]),
          table([
            { label: tr('Type'), get: (r) => r.type },
            { label: tr('Bills'), get: (r) => r.count, align: 'right' },
            { label: tr('Taxable'), get: (r) => money(r.taxable), align: 'right' },
            { label: tr('Tax'), get: (r) => money(r.tax), align: 'right' }
          ], [
            Object.assign({ type: tr('B2B (with GSTIN)') }, data.b2b || {}),
            Object.assign({ type: 'B2C' }, data.b2c || {})
          ])
        ]) : null,
        el('div', { class: 'btn-row mt-4' }, [
          el('button', { class: 'btn btn--sm', onClick: () => printNode(out, 'GST Summary') },
             [icon('print', 15), tr('Print')]),
          can('export_csv') ? el('button', {
            class: 'btn btn--sm', text: tr('Bills CSV'),
            onClick: () => exportCsv('bills', controls.payload())
          }) : null
        ])
      ]);
    }

    appendAll(clear(body), [el('div', { class: 'card' }, [controls.node]), out]);
    await run();
  }

  function mini(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', style: 'font-size:1.3rem', text: value })
    ]);
  }

  /* ---- Claude report pack (Mode 1) ---- */
  async function drawPack() {
    const controls = rangeControls(() => run(), '30D');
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

    appendAll(clear(body), [el('div', { class: 'card' }, [controls.node]), out]);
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
        { label: tr('Time'), get: (r) => fmtDateTime(r.created_at) },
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
      { value: 'bills', label: tr('Bills') },
      { value: 'bill_items', label: tr('Bill items') },
      { value: 'products', label: tr('Products') },
      { value: 'customers', label: tr('Customers') },
      { value: 'stock_ledger', label: tr('Stock ledger') },
      { value: 'khata', label: tr('Credit book') },
      { value: 'parking_tickets', label: tr('Parking tickets') },
      { value: 'audit_logs', label: tr('Audit logs') }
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
      download(data.filename || `billops360-export-${todayStr()}.json`,
               JSON.stringify(data.export || data, null, 2), 'application/json');
      toastOk(tr('Export downloaded.'));
    } catch (err) { toastErr(err.message); }
  }

  drawTabs();
  appendAll(clear(mount), [tabsRow, body]);
  await draw();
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
        statTile('Opening cash', d.opening || money(x && x.opening_cash)),
        statTile('Cash sale', d.cash || money(t.cash)),
        statTile(tr('UPI'), d.upi || money(t.upi)),
        statTile(tr('Card'), d.card || money(t.card)),
        statTile(tr('Credit'), d.credit || money(t.credit)),
        statTile('Kharcha', d.expenses || money(t.expense_total)),
        statTile(tr('Should be in the drawer'), d.expected || money(x && x.expected_cash)),
        statTile(tr('Net sale'), d.net || money(t.net))
      ]),
      el('div', { class: 'btn-row mb-3' }, [
        can('shift_expense') ? el('button', {
          class: 'btn', text: tr('Expense / cash entry'), onClick: () => expenseDialog(shift, draw)
        }) : null,
        el('button', { class: 'btn', onClick: () => printNode(body, 'X Report') },
           [icon('print', 15), 'X report print']),
        can('shift_close') ? el('button', {
          class: 'btn btn--danger', text: tr('Close shift (Z report)'),
          onClick: () => closeShiftDialog(shift, x, draw)
        }) : null
      ]),
      await zList(zPending)
    ]);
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
        { label: tr('Bills'), get: (z) => z.bill_count || z.bills, align: 'right' },
        { label: tr('Net'), get: (z) => money(z.net_amount || z.net), align: 'right' },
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

  function closeShiftDialog(shift, x, onDone) {
    const expected = Number((x && x.expected_cash) || 0);
    const physical = input({ type: 'number', step: '0.01',
                             class: 'input input--num input--big', value: String(expected) });
    const reason = input({ placeholder: tr('Reason for the difference (required if there is one)') });
    const notes = input({ placeholder: tr('Note') });
    const varianceBox = el('p', { class: 'faint' });

    function recalc() {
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
            const v = round2((Number(physical.value) || 0) - expected);
            if (v !== 0 && !reason.value.trim()) {
              toastErr(tr('If there is a difference, a reason is required.')); return;
            }
            try {
              await api.request('shift_close', {
                shift_id: shift.shift_id,
                physical_cash: Number(physical.value) || 0,
                variance_reason: reason.value.trim(),
                notes: notes.value.trim()
              });
              toastOk(tr('Shift closed, Z report created.'));
              close(true); onDone();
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
