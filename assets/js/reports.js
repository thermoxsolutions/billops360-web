/*************************************************************************
 * BillOps360 - reports.js
 * -----------------------------------------------------------------------
 * Dashboard, GST summary, shift X/Z report, exports aur Claude report pack.
 *
 * Report pack do tarah ka hai:
 *   Mode 1 - anonymized JSON + Markdown, jise aap khud Claude mein paste
 *            kar sakte hain. Isme naam, mobile, GSTIN, keys kuch nahi hota.
 *   Mode 2 - "Ask AI Analyst", jo server par API key se chalta hai.
 *************************************************************************/

import { api } from './api.js';
import { registerView, go } from './app.js';
import { can } from './store.js';
import {
  el, clear, input, select, textarea, field, table, money, qty as fmtQty,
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
    { value: 'TODAY', label: 'Aaj' },
    { value: '7D', label: 'Pichhle 7 din' },
    { value: '30D', label: 'Pichhle 30 din' },
    { value: 'FY', label: 'Is financial year' },
    { value: 'CUSTOM', label: 'Custom' }
  ], { value: initial });
  const from = input({ type: 'date', value: todayStr() });
  const to = input({ type: 'date', value: todayStr() });
  const customWrap = el('div', { class: 'field-row', style: 'display:none' }, [
    field('From', from), field('To', to)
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
    node: el('div', {}, [field('Period', preset), customWrap]),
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
    clear(stats).appendChild(spinner());
    clear(charts);
    clear(extra);
    for (const fn of cleanups.splice(0)) fn();

    let data;
    try {
      data = await api.request('dashboard_summary', payload || { from: todayStr(), to: todayStr() });
    } catch (err) {
      clear(stats).appendChild(emptyState('Dashboard load nahi hua.', err.message));
      return;
    }

    const t = data.totals || {};
    const d = data.totals_display || {};

    clear(stats).append(
      stat('Net sale', d.net || money(t.net), `${t.bills || 0} bills`),
      stat('Taxable', d.taxable || money(t.taxable), 'GST se pehle'),
      stat('GST liability', d.gst || money(t.gst_liability), 'Sarkar ko dena'),
      stat('Average bill', d.average || money(t.average),
           t.discount ? `Discount ${money(t.discount)}` : ''),
      stat('Udhaar baaki', d.khata_due || money((data.alerts || {}).khata_due),
           'Customers par'),
      stat('Void bills', String(t.voids || 0),
           (data.alerts || {}).low_stock ? `${data.alerts.low_stock} low stock` : '')
    );

    /* Revenue trend */
    const trend = data.revenue_trend || [];
    if (trend.length) {
      const box = chartCard('Revenue trend', 'chart-box');
      charts.appendChild(box.card);
      cleanups.push(await drawChart(box.body, {
        type: 'line',
        labels: trend.map((p) => fmtDate(p.date || p.label).replace(/ \d{4}$/, '')),
        datasets: [{ label: 'Net sale', data: trend.map((p) => Number(p.net || p.value) || 0) }]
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
        datasets: [{ label: 'Amount', data: mixLabels.map((k) => Number(mix[k]) || 0) }]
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
        datasets: [{ label: 'Net', data: srcLabels.map((k) => Number(bySource[k]) || 0) }]
      }));
    }

    /* Parking hourly */
    const hourly = (data.parking || {}).hourly_entries;
    if (hourly && hourly.length) {
      const box = chartCard('Parking - ghante ke hisaab se entry', 'chart-box chart-box--sm');
      charts.appendChild(box.card);
      cleanups.push(await drawChart(box.body, {
        type: 'bar',
        labels: hourly.map((h) => `${h.hour !== undefined ? h.hour : h.label}:00`),
        datasets: [{ label: 'Gaadiyan', data: hourly.map((h) => Number(h.count) || 0) }],
        formatter: (v) => String(Math.round(v))
      }));
    }

    /* Top items */
    const top = data.top_items || [];
    if (top.length) {
      extra.appendChild(el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: 'Sabse zyada bikne wale' })
        ]),
        table([
          { label: 'Item', get: (i) => i.name },
          { label: 'Qty', get: (i) => fmtQty(i.qty), align: 'right' },
          { label: 'Sale', get: (i) => money(i.amount || i.net), align: 'right',
            class: 'is-strong' }
        ], top)
      ]));
    }

    /* Alerts */
    const alerts = data.alerts || {};
    if (Number(alerts.low_stock)) {
      extra.insertBefore(el('div', { class: 'banner banner--warn' }, [
        el('span', { class: 'banner__text',
                     text: `${alerts.low_stock} product low stock par hain.` }),
        el('button', { class: 'btn btn--sm', text: 'Dekhiye',
                       onClick: () => go('PRODUCTS', { tab: 'lowstock' }) })
      ]), extra.firstChild);
    }

    const parkedNow = (data.parking || {}).parked_now;
    if (Number(parkedNow)) {
      ctx.setSubtitle(`${parkedNow} gaadiyan abhi andar hain`);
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

  clear(mount).append(el('div', { class: 'card mb-3' }, [controls.node]), stats, charts, extra);
  await load(controls.payload());

  return () => { for (const fn of cleanups.splice(0)) fn(); };
}

/* ======================================================================
 * Reports hub
 * ==================================================================== */

async function renderReports(mount, params, ctx) {
  let tab = params.tab || 'gst';
  const body = el('div', { class: 'mt-4' });
  const tabsRow = el('div', { class: 'tabs' });

  const TABS = [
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
        class: `tab${tab === key ? ' is-on' : ''}`, text: label,
        onClick: () => { tab = key; drawTabs(); draw(); }
      }));
    }
  }

  async function draw() {
    clear(body).appendChild(spinner());
    try {
      if (tab === 'gst') await drawGst();
      else if (tab === 'pack') await drawPack();
      else if (tab === 'ai') drawAi();
      else if (tab === 'audit') await drawAudit();
      else drawExport();
    } catch (err) {
      clear(body).appendChild(emptyState('Load nahi ho paaya.', err.message));
    }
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

      clear(out).append(
        el('div', { class: 'grid grid--stats mb-3' }, [
          mini('Taxable', d.taxable || money(t.taxable)),
          mini('CGST', d.cgst || money(t.cgst)),
          mini('SGST', d.sgst || money(t.sgst)),
          mini('IGST', d.igst || money(t.igst)),
          mini('Net sale', d.net || money(t.net))
        ]),
        el('p', { class: 'faint mb-3',
                  text: `${biz.name || ''}${biz.gstin ? ' \u00B7 GSTIN ' + biz.gstin : ''}`
                        + `${biz.state_name ? ' \u00B7 ' + biz.state_name : ''}` }),
        data.hsn_summary && data.hsn_summary.length ? el('div', { class: 'card' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: 'HSN / SAC summary' })
          ]),
          table([
            { label: 'HSN', get: (h) => h.hsn_code || '\u2014' },
            { label: 'Rate', get: (h) => `${Number(h.rate) || 0}%`, align: 'right' },
            { label: 'Qty', get: (h) => fmtQty(h.qty), align: 'right' },
            { label: 'Taxable', get: (h) => money(h.taxable), align: 'right' },
            { label: 'CGST', get: (h) => money(h.cgst), align: 'right' },
            { label: 'SGST', get: (h) => money(h.sgst), align: 'right' },
            { label: 'IGST', get: (h) => money(h.igst), align: 'right' }
          ], data.hsn_summary)
        ]) : null,
        data.b2b || data.b2c ? el('div', { class: 'card mt-4' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: 'B2B vs B2C' })
          ]),
          table([
            { label: 'Type', get: (r) => r.type },
            { label: 'Bills', get: (r) => r.count, align: 'right' },
            { label: 'Taxable', get: (r) => money(r.taxable), align: 'right' },
            { label: 'Tax', get: (r) => money(r.tax), align: 'right' }
          ], [
            Object.assign({ type: 'B2B (GSTIN wale)' }, data.b2b || {}),
            Object.assign({ type: 'B2C' }, data.b2c || {})
          ])
        ]) : null,
        el('div', { class: 'btn-row mt-4' }, [
          el('button', { class: 'btn btn--sm', onClick: () => printNode(out, 'GST Summary') },
             [icon('print', 15), 'Print']),
          can('export_csv') ? el('button', {
            class: 'btn btn--sm', text: 'Bills CSV',
            onClick: () => exportCsv('bills', controls.payload())
          }) : null
        ])
      );
    }

    clear(body).append(el('div', { class: 'card' }, [controls.node]), out);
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
      clear(out).appendChild(spinner('Pack ban raha hai...'));
      const data = await api.request('report_pack', controls.payload());
      const markdown = data.markdown || '';
      const prompt = data.claude_prompt || '';
      const excluded = ((data.pack || {}).meta || {}).excluded || [];

      const preview = textarea({ rows: '16', readonly: true });
      preview.value = markdown;

      clear(out).append(
        el('div', { class: 'banner banner--ok' }, [
          el('span', { class: 'banner__text',
                       text: 'Ye pack anonymized hai - ' + (excluded.length
                         ? excluded.join(', ') + ' isme nahi jaate.'
                         : 'personal details isme nahi jaate.') })
        ]),
        el('div', { class: 'btn-row mb-3' }, [
          el('button', { class: 'btn btn--primary btn--sm', text: 'Markdown copy',
                         onClick: async () => {
                           await copyText(markdown);
                           toastOk('Copy ho gaya - ab Claude mein paste kijiye.');
                         } }),
          el('button', { class: 'btn btn--sm', text: 'CFO prompt copy',
                         onClick: async () => {
                           await copyText(prompt + '\n\n' + markdown);
                           toastOk('Prompt + data copy ho gaya.');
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
            el('span', { class: 'card__title', text: 'Preview' })
          ]),
          preview
        ])
      );
    }

    clear(body).append(el('div', { class: 'card' }, [controls.node]), out);
    await run();
  }

  /* ---- AI analyst (Mode 2) ---- */
  function drawAi() {
    const question = textarea({ rows: '3',
      placeholder: 'Jaise: Is mahine sabse zyada munafa kis cheez par hua?' });
    const answer = el('div', { class: 'mt-3' });
    const samples = [
      'Pichhle 30 din mein sale ka trend kaisa raha?',
      'Kaunse items sabse zyada profit de rahe hain?',
      'Udhaar kam karne ke liye kya karun?',
      'Kis din aur kis time sabse zyada bhid hoti hai?'
    ];

    async function ask() {
      const q = question.value.trim();
      if (!q) { toastErr('Sawaal likhiye.'); return; }
      clear(answer).appendChild(spinner('Soch rahe hain...'));
      try {
        const data = await api.request('ask_ai_analyst', { question: q }, { retries: 0 });
        clear(answer).appendChild(el('div', { class: 'card' }, [
          el('div', { class: 'card__head' }, [
            el('span', { class: 'card__title', text: 'Jawab' }),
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

    clear(body).append(
      el('div', { class: 'card' }, [
        el('p', { class: 'muted mb-3',
                  text: 'Ye aapke anonymized aggregate data par chalta hai. '
                      + 'Customer ke naam, mobile ya GSTIN kabhi nahi bheje jaate.' }),
        field('Aapka sawaal', question),
        el('div', { class: 'btn-row' }, samples.map((s) =>
          el('button', { class: 'chip', type: 'button', text: s,
                         onClick: () => { question.value = s; } }))),
        el('button', { class: 'btn btn--primary mt-3', text: 'Poochhiye', onClick: ask })
      ]),
      answer
    );
  }

  /* ---- Audit log ---- */
  async function drawAudit() {
    const moduleSel = select([
      { value: '', label: 'Sab modules' },
      { value: 'AUTH', label: 'Auth' }, { value: 'POS', label: 'POS' },
      { value: 'DINING', label: 'Dining' }, { value: 'PARKING', label: 'Parking' },
      { value: 'STOCK', label: 'Stock' }, { value: 'SETTINGS', label: 'Settings' },
      { value: 'STAFF', label: 'Staff' }
    ]);
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('audit_logs_list',
                                     { module: moduleSel.value, limit: 300 });
      clear(out).appendChild(table([
        { label: 'Time', get: (r) => fmtDateTime(r.created_at) },
        { label: 'User', get: (r) => r.user_name || r.user_id || '\u2014' },
        { label: 'Module', get: (r) => badge(r.module || '', 'info') },
        { label: 'Action', get: (r) => r.action || '' },
        { label: 'Entity', get: (r) => `${r.entity || ''} ${r.entity_id || ''}`.trim() },
        { label: 'Detail', get: (r) => r.new_value || r.reason || '' }
      ], list(data, 'logs'), { empty: 'Koi audit entry nahi.' }));
    }

    moduleSel.addEventListener('change', run);
    clear(body).append(el('div', { class: 'card' }, [field('Module', moduleSel)]), out);
    await run();
  }

  /* ---- Export ---- */
  function drawExport() {
    const tableSel = select([
      { value: 'bills', label: 'Bills' },
      { value: 'bill_items', label: 'Bill items' },
      { value: 'products', label: 'Products' },
      { value: 'customers', label: 'Customers' },
      { value: 'stock_ledger', label: 'Stock ledger' },
      { value: 'khata', label: 'Khata' },
      { value: 'parking_tickets', label: 'Parking tickets' },
      { value: 'audit_logs', label: 'Audit logs' }
    ]);
    const from = input({ type: 'date', value: addDays(todayStr(), -30) });
    const to = input({ type: 'date', value: todayStr() });

    clear(body).append(
      el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: 'CSV export' })
        ]),
        el('div', { class: 'field-row' }, [
          field('Table', tableSel), field('From', from), field('To', to)
        ]),
        el('button', { class: 'btn btn--primary mt-3',
                       onClick: () => exportCsv(tableSel.value,
                                                { from: from.value, to: to.value }) },
           [icon('download', 15), 'CSV download'])
      ]),
      el('div', { class: 'card mt-4' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: 'Poora data (JSON)' })
        ]),
        el('p', { class: 'muted mb-3',
                  text: 'Aapka saara business data ek JSON file mein. Ye aapka data hai - '
                      + 'jab chahe le jaiye, koi lock-in nahi.' }),
        el('div', { class: 'btn-row' }, [
          can('export_tenant_json') ? el('button', {
            class: 'btn btn--primary', onClick: exportJson
          }, [icon('download', 15), 'Full JSON export']) : null,
          can('backup_now') ? el('button', {
            class: 'btn', text: 'Abhi backup lijiye', onClick: async () => {
              try {
                const data = await api.request('backup_now', {});
                toastOk(data && data.file_name
                  ? `Backup ban gaya: ${data.file_name}`
                  : 'Backup ban gaya.');
              } catch (err) { toastErr(err.message); }
            }
          }) : null
        ])
      ])
    );
  }

  async function exportCsv(tableName, range) {
    try {
      const data = await api.request('export_csv',
        Object.assign({ table: tableName }, range || {}));
      const csv = data.csv || data.content || '';
      if (!csv) { toastErr('Is range mein koi data nahi.'); return; }
      download(data.filename || `${tableName}.csv`, csv, 'text/csv;charset=utf-8');
      toastOk('CSV download ho gaya.');
    } catch (err) { toastErr(err.message); }
  }

  async function exportJson() {
    toastOk('Export ban raha hai, thoda waqt lag sakta hai...');
    try {
      const data = await api.request('export_tenant_json', {}, { retries: 0 });
      download(data.filename || `billops360-export-${todayStr()}.json`,
               JSON.stringify(data.export || data, null, 2), 'application/json');
      toastOk('Export download ho gaya.');
    } catch (err) { toastErr(err.message); }
  }

  drawTabs();
  clear(mount).append(tabsRow, body);
  await draw();
}

/* ======================================================================
 * Shift / day close
 * ==================================================================== */

async function renderShift(mount, params, ctx) {
  const body = el('div');

  async function draw() {
    clear(body).appendChild(spinner());
    let current;
    try {
      current = await api.request('shift_current', {});
    } catch (err) {
      clear(body).appendChild(emptyState('Shift load nahi hua.', err.message));
      return;
    }

    const shift = current.shift || (current.shift_id ? current : null);

    if (!shift || !shift.shift_id || String(shift.status) === 'CLOSED') {
      clear(body).append(
        el('div', { class: 'card' }, [
          el('h3', { text: 'Koi shift khuli nahi hai' }),
          el('p', { class: 'muted mt-3',
                    text: 'Din shuru karne ke liye opening cash daal kar shift kholiye. '
                        + 'Isse X/Z report aur cash variance theek se nikalta hai.' }),
          can('shift_open') ? el('button', {
            class: 'btn btn--primary mt-3', text: 'Shift kholiye',
            onClick: openShiftDialog
          }) : null
        ]),
        await zList()
      );
      return;
    }

    const x = await api.tryRequest('shift_x_report', { shift_id: shift.shift_id });
    const d = (x && x.display) || {};
    const t = (x && x.totals) || {};

    clear(body).append(
      el('div', { class: 'card mb-3' }, [
        el('div', { class: 'row', style: 'justify-content:space-between' }, [
          el('div', {}, [
            el('h3', { text: `Shift khuli hai \u00B7 ${shift.counter_id || 'Counter'}` }),
            el('p', { class: 'faint', text: `Khuli: ${fmtDateTime(shift.opened_at)}` })
          ]),
          badge('OPEN', 'ok')
        ])
      ]),
      el('div', { class: 'grid grid--stats mb-3' }, [
        statTile('Opening cash', d.opening || money(x && x.opening_cash)),
        statTile('Cash sale', d.cash || money(t.cash)),
        statTile('UPI', d.upi || money(t.upi)),
        statTile('Card', d.card || money(t.card)),
        statTile('Udhaar', d.credit || money(t.credit)),
        statTile('Kharcha', d.expenses || money(t.expense_total)),
        statTile('Drawer mein hona chahiye', d.expected || money(x && x.expected_cash)),
        statTile('Net sale', d.net || money(t.net))
      ]),
      el('div', { class: 'btn-row mb-3' }, [
        can('shift_expense') ? el('button', {
          class: 'btn', text: 'Kharcha / cash entry', onClick: () => expenseDialog(shift, draw)
        }) : null,
        el('button', { class: 'btn', onClick: () => printNode(body, 'X Report') },
           [icon('print', 15), 'X report print']),
        can('shift_close') ? el('button', {
          class: 'btn btn--danger', text: 'Shift band kijiye (Z report)',
          onClick: () => closeShiftDialog(shift, x, draw)
        }) : null
      ]),
      await zList()
    );
  }

  function statTile(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', style: 'font-size:1.28rem', text: value })
    ]);
  }

  async function zList() {
    const data = await api.tryRequest('z_report_list',
                                      { from: addDays(todayStr(), -30), to: todayStr() });
    return el('div', { class: 'card' }, [
      el('div', { class: 'card__head' }, [
        el('span', { class: 'card__title', text: 'Pichhli Z reports' })
      ]),
      table([
        { label: 'Date', get: (z) => fmtDate(z.shift_date) },
        { label: 'Counter', get: (z) => z.counter_id || '\u2014' },
        { label: 'Bills', get: (z) => z.bill_count || z.bills, align: 'right' },
        { label: 'Net', get: (z) => money(z.net_amount || z.net), align: 'right' },
        { label: 'Expected cash', get: (z) => money(z.expected_cash), align: 'right' },
        { label: 'Actual cash', get: (z) => money(z.physical_cash), align: 'right' },
        { label: 'Variance', align: 'right', get: (z) => {
            const v = Number(z.variance) || 0;
            return v === 0 ? money(0) : badge(money(v), v < 0 ? 'err' : 'warn');
          } }
      ], list(data, 'reports'), { empty: 'Abhi koi Z report nahi.' })
    ]);
  }

  function openShiftDialog() {
    const cash = input({ type: 'number', step: '0.01', class: 'input input--num input--big',
                         value: '0' });
    const counter = input({ value: 'COUNTER-1' });
    const notes = input({ placeholder: 'Note (optional)' });
    modal({
      title: 'Shift kholiye', width: '420px',
      body: el('div', {}, [
        field('Opening cash (drawer mein)', cash),
        field('Counter', counter), field('Note', notes)
      ]),
      actions: [
        { label: 'Cancel', class: 'btn--ghost' },
        { label: 'Kholiye', class: 'btn--primary', onClick: async (close) => {
            try {
              await api.request('shift_open', {
                opening_cash: Number(cash.value) || 0,
                counter_id: counter.value.trim(),
                notes: notes.value.trim()
              });
              toastOk('Shift khul gayi.');
              close(true); draw();
            } catch (err) { toastErr(err.message); }
          } }
      ]
    });
  }

  function expenseDialog(shift, onDone) {
    const type = select([
      { value: 'EXPENSE', label: 'Kharcha (cash bahar)' },
      { value: 'CASH_IN', label: 'Cash andar daala' },
      { value: 'CASH_OUT', label: 'Cash nikala' }
    ]);
    const head = input({ placeholder: 'Jaise: chai, auto, bijli' });
    const amount = input({ type: 'number', step: '0.01', class: 'input input--num' });
    const note = input({ placeholder: 'Note' });
    modal({
      title: 'Cash entry', width: '460px',
      body: el('div', {}, [
        field('Type', type), field('Head', head),
        field('Amount', amount), field('Note', note)
      ]),
      actions: [
        { label: 'Cancel', class: 'btn--ghost' },
        { label: 'Save', class: 'btn--primary', onClick: async (close) => {
            if (!(Number(amount.value) > 0)) { toastErr('Amount daaliye.'); return; }
            try {
              await api.request('shift_expense', {
                entry_type: type.value,
                expense_head: head.value.trim(),
                expense_amount: Number(amount.value),
                expense_note: note.value.trim()
              });
              toastOk('Entry save ho gayi.');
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
    const reason = input({ placeholder: 'Variance ki wajah (zaroori agar farak hai)' });
    const notes = input({ placeholder: 'Note' });
    const varianceBox = el('p', { class: 'faint' });

    function recalc() {
      const v = round2((Number(physical.value) || 0) - expected);
      varianceBox.textContent = v === 0
        ? 'Cash bilkul theek hai.'
        : (v < 0 ? `${money(Math.abs(v))} kam hai.` : `${money(v)} zyada hai.`);
    }
    physical.addEventListener('input', recalc);
    recalc();

    modal({
      title: 'Shift band kijiye', width: '480px',
      body: el('div', {}, [
        el('p', { class: 'modal__text',
                  text: `Drawer mein hona chahiye: ${money(expected)}` }),
        field('Ginti ke baad actual cash', physical),
        varianceBox,
        field('Variance reason', reason),
        field('Note', notes)
      ]),
      actions: [
        { label: 'Cancel', class: 'btn--ghost' },
        { label: 'Band karke Z report', class: 'btn--danger', onClick: async (close) => {
            const v = round2((Number(physical.value) || 0) - expected);
            if (v !== 0 && !reason.value.trim()) {
              toastErr('Farak hai to wajah likhni zaroori hai.'); return;
            }
            try {
              await api.request('shift_close', {
                shift_id: shift.shift_id,
                physical_cash: Number(physical.value) || 0,
                variance_reason: reason.value.trim(),
                notes: notes.value.trim()
              });
              toastOk('Shift band ho gayi, Z report ban gayi.');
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
