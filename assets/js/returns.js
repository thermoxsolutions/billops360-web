/*************************************************************************
 * TX360 - returns.js
 * -----------------------------------------------------------------------
 * Something comes back.
 *
 * Find the bill it was sold on, say what came back and how the money is
 * being given, and hand over a credit note. The stock, the drawer, the
 * customer's account and the GST all follow from that one screen.
 *************************************************************************/

import { api, ApiError } from './api.js';
import { t as tr } from './i18n.js';
import { registerView } from './app.js';
import { can, canWrite, settingBool, store, whyNot } from './store.js';
import {
  appendAll, el, clear, input, field, table, money, qty as fmtQty, round2, badge,
  toastOk, toastErr, toastWarn, modal, pinBox, emptyState, spinner, debounce,
  prettyMobile, fmtDate, fmtDateTime, todayStr
} from './core.js';
import { icon } from './icons.js';
import { openPrint } from './print.js';
import { stepper } from './till.js';

const MODES = () => [
  ['CASH', tr('Cash')], ['UPI', tr('UPI')], ['CARD', tr('Card')], ['KHATA_ADJUST', tr('Khata')]
];
const modeWord = (key) => (MODES().find((m) => m[0] === key) || [key, key])[1];

function daysAgo(n) {
  const d = new Date(`${todayStr()}T12:00:00`);
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

/* ======================================================================
 * What has come back
 * ==================================================================== */

async function renderReturns(mount, params, ctx) {
  const from = input({ type: 'date', value: daysAgo(30) });
  const to = input({ type: 'date', value: todayStr() });
  const stats = el('div', { class: 'grid grid--stats mb-3' });
  const box = el('div', {});

  async function load() {
    clear(box).appendChild(spinner());
    let data;
    try {
      data = await api.request('sales_returns_list', { from: from.value, to: to.value });
    } catch (err) {
      clear(box).appendChild(emptyState(tr('Could not load.'), err.message));
      return;
    }
    const rows = data.returns || [];
    const stat = (label, value) => el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }), el('p', { class: 'stat__value', text: value })
    ]);
    appendAll(clear(stats), [
      stat(tr('Returns'), String(rows.length)),
      stat(tr('Given back'), money(data.total))
    ]);
    clear(box).appendChild(table([
      { label: tr('Credit note'), get: (r) => r.credit_note_no, class: 'is-strong' },
      { label: tr('Date'), get: (r) => fmtDateTime(r.created_at) },
      { label: tr('Bill'), get: (r) => r.invoice_no },
      { label: tr('Customer'), get: (r) => r.customer_name || tr('Walk-in') },
      { label: tr('Reason'), get: (r) => r.reason },
      { label: tr('Paid back in'), get: (r) => badge(modeWord(r.refund_mode), 'info') },
      { label: tr('Amount'), get: (r) => money(r.net_amount), align: 'right', class: 'is-strong' }
    ], rows, {
      empty: tr('Nothing has been returned in these dates.'),
      rowClick: (r) => creditNoteDialog(r)
    }));
  }

  ctx.setActions([
    can('sales_return_create') ? el('button', {
      class: 'btn btn--primary btn--sm', onClick: () => findBillDialog(load)
    }, [icon('plus', 15), tr('New return')]) : null
  ]);
  from.addEventListener('change', load);
  to.addEventListener('change', load);
  appendAll(clear(mount), [
    el('div', { class: 'card mb-3' }, [
      el('div', { class: 'field-row field-row--2' }, [field(tr('From'), from), field(tr('To'), to)])
    ]),
    stats, box
  ]);
  await load();
}

async function creditNoteDialog(row) {
  let data;
  try { data = await api.request('sales_return_get', { return_id: row.return_id }); }
  catch (err) { toastErr(err.message); return; }
  const note = data.credit_note;
  modal({
    title: note.credit_note_no, width: '560px',
    body: el('div', {}, [
      el('p', { class: 'muted', text: tr('Against bill {no}', { no: note.invoice_no }) }),
      el('p', { class: 'faint', text: `${fmtDateTime(note.created_at)} \u00B7 ${note.user_name || ''}` }),
      billLines(data.lines || [], Number(note.cgst_amount) > 0 || Number(note.igst_amount) > 0),
      el('div', { class: 'total-row total-row--grand' }, [
        el('span', { text: tr('Given back') }), el('span', { text: money(note.net_amount) })
      ]),
      el('p', { class: 'faint mt-3',
                text: `${tr('Reason')}: ${note.reason} \u00B7 ${modeWord(note.refund_mode)}` })
    ]),
    actions: [
      { label: tr('Close'), class: 'btn--ghost' },
      { label: tr('Print'), class: 'btn--primary',
        onClick: () => openPrint(data.print, { drawer: false }) }
    ]
  });
}

/** What was on a bill, one short line each: a table of five columns turns
 *  into five rows an item on a phone. */
export function billLines(items, taxed) {
  return el('div', { class: 'billlines mt-3' }, items.map((i) => el('div', { class: 'billlines__row' }, [
    el('div', { class: 'billlines__name' }, [
      el('strong', { text: i.name + (i.variant ? ` (${i.variant})` : '') }),
      el('span', { class: 'faint', text: [
        `${fmtQty(i.qty)} ${i.unit || ''} \u00D7 ${money(i.rate)}`.replace(/\s+/g, ' '),
        taxed && Number(i.gst_rate) ? `${tr('GST')} ${Number(i.gst_rate)}%` : '',
        settingBool('stock.track_batches', false) && i.batch_no ? `${tr('Batch')} ${i.batch_no}` : '',
        settingBool('stock.track_batches', false) && i.expiry_date ? `${tr('Exp')} ${fmtDate(i.expiry_date)}` : '',
        Number(i.returned_qty) ? tr('{n} returned', { n: fmtQty(i.returned_qty) }) : ''
      ].filter(Boolean).join(' \u00B7 ') })
    ]),
    el('span', { class: 'billlines__amt', text: money(i.line_total || i.net_amount) })
  ])));
}

/* ======================================================================
 * Which bill was it on
 * ==================================================================== */

export function findBillDialog(onDone) {
  const search = input({ type: 'search', placeholder: tr('Bill number, name or mobile') });
  const results = el('div', { class: 'stack--tight mt-3' });
  let latest = 0;

  async function run() {
    const mine = ++latest;
    clear(results).appendChild(spinner());
    let data;
    try {
      data = await api.request('bills_list', {
        from: daysAgo(60), to: todayStr(), status: 'COMPLETED',
        search: search.value.trim(), limit: 40
      });
    } catch (err) {
      if (mine === latest) clear(results).appendChild(emptyState(tr('Could not load bills.'), err.message));
      return;
    }
    if (mine !== latest) return;                 /* something newer was typed */
    const bills = (data.bills || [])
      .filter((b) => (Number(b.returned_amount) || 0) < Number(b.net_amount));
    clear(results);
    if (!bills.length) {
      results.appendChild(el('p', { class: 'faint', text: tr('No bill like that in the last 60 days.') }));
      return;
    }
    for (const b of bills) {
      results.appendChild(el('button', {
        class: 'pickbill', type: 'button',
        onClick: () => { dialog.close(true); returnDialog(b.bill_id, onDone); }
      }, [
        el('span', { class: 'pickbill__main' }, [
          el('strong', { text: b.invoice_no }),
          el('span', { class: 'faint',
                       text: [fmtDateTime(b.created_at), b.customer_name || tr('Walk-in'),
                              b.customer_mobile ? prettyMobile(b.customer_mobile) : '']
                              .filter(Boolean).join(' \u00B7 ') })
        ]),
        el('strong', { text: money(b.net_amount) })
      ]));
    }
  }
  search.addEventListener('input', debounce(run, 250));
  const dialog = modal({
    title: tr('Which bill is it from?'), width: '560px',
    body: el('div', {}, [search, results]),
    actions: [{ label: tr('Cancel'), class: 'btn--ghost' }]
  });
  run();
}

/* ======================================================================
 * What came back, and what is given for it
 * ==================================================================== */

export async function returnDialog(billId, onDone) {
  if (!can('sales_return_create') || !canWrite()) { toastErr(whyNot('sales_return_create')); return; }
  let data;
  try { data = await api.request('bill_get', { bill_id: billId }); }
  catch (err) { toastErr(err.message); return; }

  const bill = data.bill;
  const lines = (data.items || []).map((it) => ({
    row_id: it.row_id, name: it.name, unit: it.unit || '',
    left: round2((Number(it.qty) || 0) - (Number(it.returned_qty) || 0)),
    /* What was paid for one, after every discount and with its tax. */
    each: Number(it.qty) ? (Number(it.line_total) || 0) / Number(it.qty) : 0,
    qty: 0
  })).filter((l) => l.left > 0);
  if (!lines.length) { toastWarn(tr('Everything on this bill has already come back.')); return; }

  const leftToGive = round2(Number(bill.net_amount) - (Number(bill.returned_amount) || 0));
  /* The same sum the server does: line by line, then to the rupee, then
     never more than is left of the bill. */
  function due() {
    const sum = lines.reduce((s, l) => round2(s + round2(l.each * l.qty)), 0);
    const net = settingBool('tax.round_off', true) ? Math.round(sum) : sum;
    return Math.min(net, leftToGive);
  }

  /* Money that was never taken is not handed out in cash: a bill on the
     customer's account comes off the account. */
  let mode = bill.customer_id && Number(bill.paid_credit) > 0 ? 'KHATA_ADJUST'
    : Number(bill.paid_upi) > Number(bill.paid_cash) ? 'UPI' : 'CASH';

  const rows = el('div', { class: 'retlines' });
  const amount = el('p', { class: 'pay__amount' });
  const modes = el('div', { class: 'pay__modes' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const reason = input({ placeholder: tr('Why did it come back?') });
  const restock = el('input', { type: 'checkbox', class: 'switch__input' });
  restock.checked = true;

  function draw() {
    clear(rows);
    for (const line of lines) {
      rows.appendChild(el('div', { class: `retline${line.qty ? ' is-on' : ''}` }, [
        el('div', { class: 'retline__name' }, [
          el('span', { text: line.name }),
          el('span', { class: 'faint',
                       text: tr('{n} on the bill \u00B7 {amount} each',
                                { n: `${fmtQty(line.left)} ${line.unit}`.trim(),
                                  amount: money(round2(line.each)) }) })
        ]),
        stepper({ qty: line.qty, name: line.name, onChange: (n) => {
          if (n > line.left) toastWarn(tr('Only {n} were sold.', { n: fmtQty(line.left) }));
          line.qty = Math.min(n, line.left);
          draw();
        } })
      ]));
    }
    amount.textContent = money(due());
    clear(modes);
    for (const [key, label] of MODES()) {
      if (key === 'KHATA_ADJUST' && !bill.customer_id) continue;
      modes.appendChild(el('button', {
        class: `pay__mode${mode === key ? ' is-on' : ''}`, type: 'button', text: label,
        onClick: () => { mode = key; draw(); }
      }));
    }
  }
  draw();

  const chips = el('div', { class: 'chips mt-2' },
    [tr('Damaged'), tr('Wrong item'), tr('Did not like it'), tr('Expired')].map((word) =>
      el('button', { class: 'chip', type: 'button', text: word,
                     onClick: () => { reason.value = word; } })));

  const fail = (message) => { error.textContent = message; error.style.display = message ? 'block' : 'none'; };
  let sending = false;

  modal({
    title: tr('Return \u00B7 {no}', { no: bill.invoice_no }), width: '560px',
    body: el('div', {}, [
      el('div', { class: 'row', style: 'justify-content:space-between' }, [
        el('p', { class: 'faint', text: `${bill.customer_name || tr('Walk-in')} \u00B7 ${fmtDateTime(bill.created_at)}` }),
        el('button', { class: 'btn btn--sm', type: 'button', text: tr('Everything'),
                       onClick: () => { for (const l of lines) l.qty = l.left; draw(); } })
      ]),
      rows,
      el('div', { class: 'pay__head mt-3' }, [
        el('p', { class: 'pay__label', text: tr('To give back') }), amount
      ]),
      modes,
      el('div', { class: 'mt-4' }, [field(tr('Reason'), reason), chips]),
      el('label', { class: 'switchrow' }, [
        el('span', {}, [
          el('strong', { text: tr('Put it back in stock') }),
          el('span', { class: 'faint', text: tr('Switch off if it cannot be sold again.') })
        ]),
        el('span', { class: 'switch' }, [restock, el('span', { class: 'switch__track' })])
      ]),
      error
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Give the refund'), class: 'btn--primary', onClick: async (close) => {
          if (sending) return;
          const items = lines.filter((l) => l.qty > 0).map((l) => ({ row_id: l.row_id, qty: l.qty }));
          if (!items.length) { fail(tr('Choose what came back.')); return; }
          if (!reason.value.trim()) { fail(tr('Say why it came back.')); return; }
          const payload = { bill_id: bill.bill_id, items, refund_mode: mode,
                            reason: reason.value.trim(), restock: restock.checked };
          const manages = store.role === 'OWNER' || store.role === 'MANAGER';
          if (!manages && settingBool('security.return_needs_pin', true)) {
            const pin = await pinBox(tr('Manager PIN for this return'));
            if (!pin) return;
            payload.manager_pin = pin;
          }
          sending = true;
          fail('');
          try {
            const result = await api.request('sales_return_create', payload);
            close(true);
            toastOk(tr('{no}: {amount} to give back.',
                       { no: result.credit_note.credit_note_no,
                         amount: money(result.credit_note.net_amount) }));
            if (settingBool('pos.auto_print', true)) openPrint(result.print, { drawer: mode === 'CASH', auto: true });
            if (onDone) onDone();
          } catch (err) {
            if (err instanceof ApiError && err.isQueued) {
              close(true); toastWarn(err.message); if (onDone) onDone();
              return;
            }
            fail(err.message);
          } finally { sending = false; }
        } }
    ]
  });
}

export function install() {
  registerView('RETURNS', { title: 'Returns', guard: 'sales_returns_list', render: renderReturns });
}

export default { install };
