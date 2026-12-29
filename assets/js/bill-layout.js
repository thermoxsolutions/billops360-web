/*************************************************************************
 * TX360 - bill-layout.js
 * -----------------------------------------------------------------------
 * What a bill says and where on the paper it says it. Once.
 *
 * There used to be three bills: one for a printer that takes characters,
 * one drawn as a picture, and one as a web page - and the design a shop
 * picked changed only the third, which a thermal printer never sees. So
 * the preview showed one thing and the roll another.
 *
 * Now the bill is laid out here as rows on the printer's own grid, 32
 * characters across a 2 inch roll and 48 across a 3 inch one. The printer
 * is sent those rows, the picture is drawn from those rows, and so is the
 * preview. They cannot disagree, because there is nothing to disagree with.
 *************************************************************************/

import { hsnRows } from './core.js';
import { encode as qrEncode, upiUri } from './qr.js';

export const COLUMNS = { '58mm': 32, '80mm': 48 };
export const RECEIPT_THEMES = ['CLASSIC', 'COMPACT', 'DETAILED', 'ELEGANT'];

/* A design is what is left out, what is spelled out, and how the parts are
   divided. The figures are the same in all of them. */
const DESIGNS = {
  CLASSIC:  { top: '=', mid: '-', name: 'both' },
  COMPACT:  { top: '-', mid: '-', name: 'tall', tight: true },
  DETAILED: { top: '=', mid: '-', name: 'both', full: true },
  ELEGANT:  { top: '.', mid: '.', name: 'both', centred: true }
};

export function designName(name) {
  const key = String(name || '').toUpperCase();
  return DESIGNS[key] ? key : 'CLASSIC';
}

/** Which design a bill prints in on this paper: the shop's own choice for
    that width, then the one choice there used to be for both. */
export function designFor(print, size) {
  const info = print || {};
  return designName((size === '58mm' ? info.receipt_theme_58 : info.receipt_theme_80)
                    || info.receipt_theme);
}

/* The rupee sign is not in any codepage a thermal printer carries. */
export function money(value) {
  const n = Number(value) || 0;
  const [whole, paise] = Math.abs(n).toFixed(2).split('.');
  const grouped = whole.length <= 3 ? whole
    : whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + whole.slice(-3);
  return (n < 0 ? '-' : '') + grouped + '.' + paise;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dateWords(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(ymd || '');
}

/* Written the way the printer will write them, before anything is measured:
   a rupee sign that becomes three letters on the roll is three places wide. */
const SPELT = { '\u20b9': 'Rs.', '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"',
                '\u2013': '-', '\u2014': '-', '\u2026': '...', '\u00a0': ' ' };
const text = (v) => (v === undefined || v === null ? ''
  : String(v).replace(/[\u20b9\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u00a0]/g, (c) => SPELT[c]));
const num = (v) => Number(v) || 0;
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const quantity = (v) => (Number.isFinite(Number(v)) && text(v) !== '' ? String(round2(Number(v)) === Number(v)
  ? Number(v) : Number(Number(v).toFixed(3))) : text(v));

/** The dishes on a ticket, however it was handed over: a list, or the list
    as the kitchen's own row keeps it. */
export function ticketItems(kot) {
  const from = kot && (Array.isArray(kot.items) && kot.items.length ? kot.items : kot.items_json || kot.items);
  if (Array.isArray(from)) return from;
  try { return JSON.parse(from || '[]') || []; } catch (err) { return []; }
}

/** How many places a word takes. A vowel sign written over or under a
    letter takes none of its own. */
export function places(value) {
  return text(value).replace(/\p{M}/gu, '').length;
}

export function wrapText(value, cols) {
  const lines = [];
  for (const paragraph of text(value).split('\n')) {
    let line = '';
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line && places(line) + 1 + places(word) <= cols) { line += ' ' + word; continue; }
      if (line) lines.push(line);
      while (places(word) > cols) {
        let cut = cols;
        while (cut < word.length && places(word.slice(0, cut + 1)) <= cols) cut += 1;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [''];
}

/**
 * Rate times quantity, before tax and before any discount: the sum a
 * customer does in their head. The stored line total carries the tax, and
 * beside a rate that does not, three pens at 8.00 came to 25.20.
 */
function lineValue(item) {
  const qty = num(item.qty);
  const rate = num(item.rate);
  if (qty > 0 && rate > 0) return round2(qty * rate);
  return num(item.taxable_value) > 0 ? num(item.taxable_value)
    : num(item.line_total === undefined ? item.amount : item.line_total);
}

/**
 * Lay a bill out.
 *
 * @param result { bill, items, print } as the server sends it
 * @param size   '58mm' or '80mm'
 * @param opts   design, scale, and say(): the words of the bill in another
 *               language, where what draws it can draw that language
 * @returns { cols, size, design, rows }
 *   A row is { cells: [{ t, at, w, to }], bold, tall, wide } - text, the
 *   place it starts, the places it has, and the side it is set against -
 *   or { matrix }, a QR.
 */
export function layoutBill(result, size, opts = {}) {
  const cols = COLUMNS[size] || COLUMNS['80mm'];
  const wide = cols >= 48;
  const bill = (result && result.bill) || {};
  const info = (result && result.print) || {};
  const biz = info.business || {};
  const items = (result && result.items) || [];
  const design = designName(opts.design || designFor(info, wide ? '80mm' : '58mm'));
  const D = DESIGNS[design];
  const say = typeof opts.say === 'function' ? opts.say : (s) => s;
  const bigger = num(opts.scale) > 1;
  const biggest = num(opts.scale) >= 1.5;

  const rows = [];
  const put = (cells, look = {}) => rows.push(Object.assign({ cells }, look));
  const left = (t, look) => { for (const l of wrapText(t, cols)) put([{ t: l, at: 0, w: cols, to: 'l' }], look); };
  const centre = (t, look = {}) => {
    const room = look.wide ? Math.floor(cols / 2) : cols;
    for (const l of wrapText(t, room)) put([{ t: l, at: 0, w: room, to: 'c' }], look);
  };
  const pair = (l, r, look) => put([{ t: text(l), at: 0, w: cols - places(r) - 1, to: 'l' },
                                    { t: text(r), at: cols - places(r), w: places(r), to: 'r' }], look);
  const rule = (ch) => put([{ t: ch.repeat(cols), at: 0, w: cols, to: 'l' }], { rule: true });
  const blank = () => put([{ t: '', at: 0, w: cols, to: 'l' }]);
  const own = D.centred ? centre : left;

  /* ---- who ---- */
  const title = design === 'DETAILED' ? text(biz.name).toUpperCase() : text(biz.name);
  /* Double width halves the room, and a long name broken over three lines
     is harder to read than one a little narrower. */
  const roomy = places(title) <= cols;
  centre(title, D.name === 'both' && roomy ? { bold: true, tall: true, wide: true } : { bold: true, tall: true });
  if (D.full && biz.legal_name && biz.legal_name !== biz.name) centre(biz.legal_name);
  const where = [biz.address, [biz.city, biz.pincode].filter(Boolean).join(' - ')].filter(Boolean).join(', ');
  if (where) centre(where);
  /* Kept as +919876543210, dialled and read as ten digits. */
  const phone = text(biz.mobile || biz.phone).replace(/^\+?91(?=\d{10}$)/, '');
  if (phone) centre('Ph ' + phone);
  if (biz.gstin) centre('GSTIN ' + biz.gstin);
  if (biz.fssai_no) centre('FSSAI ' + biz.fssai_no);
  const heading = info.doc_title || (D.full && biz.gstin ? 'TAX INVOICE' : '');
  if (heading) centre(say(heading), { bold: true });
  if (info.copy_label) centre(say(info.copy_label));
  rule(D.top);

  /* ---- which bill ---- */
  const billNo = text(bill.invoice_no || bill.bill_no || bill.bill_id);
  const when = bill.bill_date
    ? `${dateWords(bill.bill_date)} ${text(bill.bill_time).slice(0, 5)}`.trim()
    : bill.created_at ? `${dateWords(bill.created_at)}` : '';
  if (bill.order_token) centre(bill.order_token, { bold: true, tall: true, wide: true });
  if ((wide || D.tight) && !D.centred && when && places(billNo) + places(when) + 1 <= cols) {
    pair(billNo, when, { bold: true });
  } else {
    own(billNo, { bold: true });
    if (when) own(when);
  }
  if (info.against) own(say('Against') + ' ' + info.against);
  const about = [];
  const goes = { TAKEAWAY: 'Takeaway', DELIVERY: 'Delivery' }[text(bill.order_type).toUpperCase()];
  if (goes) about.push(say(goes));
  if (bill.table_name) about.push(say('Table') + ' ' + bill.table_name);
  if (bill.customer_name && !(D.tight && bill.customer_name === 'Walk-in')) about.push(text(bill.customer_name));
  if (bill.customer_mobile) about.push(text(bill.customer_mobile).replace(/^\+?91(?=\d{10}$)/, ''));
  if (about.length) own(about.join('  '));
  /* Who made the bill, only where the shop asked for it. It printed on
     every bill with nothing to say what it was, so an owner who signs in
     under the shop's name saw that name a second time under the date. */
  if (info.show_biller && bill.user_name) own(say('Billed by') + ' ' + text(bill.user_name));
  if (bill.customer_gstin) own('GSTIN ' + bill.customer_gstin);
  if (bill.delivery_address) own(say('Deliver to') + ': ' + bill.delivery_address);
  rule(D.mid);

  /* ---- what was sold: one line each ----
     Every column is as wide as the widest thing this bill has to put in it
     and no wider, so the rest is the name's. When the figures are so long
     that no name would fit, columns give way one at a time and what they
     held goes underneath: the MRP, the discount, and last of all the rate. */
  const want = info.columns || {};
  const col = { sno: wide && !!D.full && want.sno !== false,
                mrp: wide && want.mrp === true,
                disc: wide && want.discount === true,
                rate: true };
  const amountOf = (it) => (col.disc ? round2(lineValue(it) - num(it.discount_amount)) : lineValue(it));
  const qtyHead = say('Qty');
  const rateHead = say('Rate');
  const mrpHead = say('MRP');
  const discHead = say('Disc');
  const some = (v) => (num(v) > 0 ? money(v) : '-');
  let W;
  const measure = () => {
    const widest = (head, of) => items.reduce((n, it) => Math.max(n, places(of(it))), places(head)) + 1;
    W = { sno: col.sno ? String(items.length).length + 1 : 0,
          qty: widest(qtyHead, (it) => quantity(it.qty)),
          rate: col.rate ? widest(rateHead, (it) => money(it.rate)) : 0,
          mrp: col.mrp ? widest(mrpHead, (it) => some(it.mrp)) : 0,
          disc: col.disc ? widest(discHead, (it) => some(it.discount_amount)) : 0,
          amt: widest(say('Amt'), (it) => money(amountOf(it))) };
    /* A little air between the figures where there is paper to spare. */
    W.name = cols - W.sno - W.qty - W.rate - W.mrp - W.disc - W.amt;
    if (wide) {
      for (const k of ['amt', 'rate', 'disc', 'mrp', 'qty', 'amt']) {
        if (W[k] && W.name > 20) { W[k] += 1; W.name -= 1; }
      }
    }
  };
  measure();
  const least = wide ? 14 : 9;
  for (const k of ['mrp', 'disc', 'rate']) {
    if (W.name >= least) break;
    if (col[k]) { col[k] = false; measure(); }
  }

  const amtHead = W.amt > places(say('Amount')) ? say('Amount') : say('Amt');
  const itemRow = (n, name, qty, rate, mrp, disc, amount, look) => {
    const cells = [];
    let at = 0;
    const cell = (t, w, to) => { if (w) { cells.push({ t: text(t), at, w, to }); at += w; } };
    cell(n, W.sno, 'l');
    cells.push({ t: name, at, w: W.name - 1, to: 'l' });
    at += W.name;
    cell(qty, W.qty, 'r');
    cell(rate, W.rate, 'r');
    cell(mrp, W.mrp, 'r');
    cell(disc, W.disc, 'r');
    cell(amount, W.amt, 'r');
    put(cells, look);
  };
  itemRow('#', say('Item'), qtyHead, rateHead, mrpHead, discHead, amtHead, { bold: true });
  if (D.full) rule(D.mid);
  const size1 = bigger ? { tall: true } : {};
  items.forEach((it, i) => {
    const name = text(it.name) + (it.variant ? ` (${it.variant})` : '');
    /* A long name runs on underneath, across the whole paper, rather than
       being cut: it is what the customer checks first. And a first word too
       long for the column is not broken in two - the name has a line of its
       own then, and the figures come under it. */
    const full = cols - W.sno;
    const whole = places(name.trim().split(/\s+/)[0]) <= W.name - 1;
    const first = whole ? wrapText(name, W.name - 1)[0] : '';
    const rest = whole ? name.trim().replace(/\s+/g, ' ').slice(first.length).trim() : name;
    const more = () => {
      if (rest) for (const l of wrapText(rest, full)) put([{ t: l, at: W.sno, w: full, to: 'l' }], size1);
    };
    if (!whole) more();
    itemRow(String(i + 1), first, quantity(it.qty), money(it.rate), some(it.mrp),
            some(it.discount_amount), money(amountOf(it)), size1);
    if (whole) more();
    const under = [];
    if (!col.rate && num(it.rate)) under.push('@ ' + money(it.rate));
    if (!col.mrp && want.mrp === true && num(it.mrp) > 0) under.push(`${mrpHead} ${money(it.mrp)}`);
    /* A discount that was given is always on the paper. */
    if (!col.disc && num(it.discount_amount) > 0) under.push(`${say('less')} ${money(it.discount_amount)}`);
    if (D.full && want.hsn !== false && it.hsn_code) under.push('HSN ' + it.hsn_code);
    if (D.full && num(it.gst_rate)) under.push(`GST ${num(it.gst_rate)}%`);
    if (want.batch === true) {
      if (it.batch_no) under.push(`${say('Batch')} ${text(it.batch_no)}`);
      if (it.expiry_date) under.push(`${say('Exp')} ${dateWords(it.expiry_date)}`);
    }
    if (under.length) {
      for (const l of wrapText(under.join('  '), cols - W.sno - 2)) {
        put([{ t: l, at: W.sno + 2, w: cols - W.sno - 2, to: 'l' }]);
      }
    }
  });
  rule(D.mid);

  /* ---- what it comes to ---- */
  const add = (label, value, sign = '') => { if (num(value)) pair(say(label), sign + money(value)); };
  const cgst = num(bill.cgst_amount);
  const sgst = num(bill.sgst_amount);
  const off = num(bill.item_discount_total) + num(bill.bill_discount_amount);
  const before = rows.length;
  /* On the design that saves paper, a line that only repeats the total is
     a line not printed. */
  const repeats = (v) => D.tight && round2(num(v)) === round2(num(bill.net_amount));
  if (!repeats(bill.gross_amount) || off) add('Gross', bill.gross_amount);
  add('Discount', off, '-');
  if (!repeats(bill.taxable_amount) && !(D.tight && !cgst && !sgst && !num(bill.igst_amount))) {
    add('Taxable', bill.taxable_amount);
  }
  if (D.full) { add('CGST', cgst); add('SGST', sgst); }
  else if (cgst || sgst) add('CGST + SGST', cgst + sgst);
  add('IGST', bill.igst_amount);
  add('Cess', bill.cess_amount);
  /* Everything that is in the total is on the paper above it. */
  add('Service charge', bill.service_charge_amount);
  add('Packaging', bill.packaging_charge);
  add('Delivery', bill.delivery_charge);
  add('Tip', bill.tip_amount);
  add('Round off', bill.round_off);
  if (rows.length > before) rule(D.mid);
  pair(say(info.against ? 'REFUND' : 'TOTAL'), money(bill.net_amount), { bold: true, tall: true });
  rule(D.mid);

  /* ---- how it was paid ---- */
  const change = num(bill.change_returned);
  const paid = [[change ? 'Cash received' : 'Cash', num(bill.paid_cash) + change],
                ['UPI', bill.paid_upi], ['Card', bill.paid_card], ['Khata', bill.paid_credit],
                ['Change', change]].filter(([, v]) => num(v));
  const look = biggest ? { tall: true } : {};
  for (const [label, value] of paid) pair(say(label), money(value), look);
  if (info.reason) left(say('Reason') + ': ' + info.reason);
  if (info.amount_in_words && !D.tight) own(info.amount_in_words);
  if (num(info.savings) > 0) centre(`${say('You saved')} ${money(info.savings)}`, { bold: true });

  /* ---- the GST, by code ---- */
  const hsn = hsnRows(bill, info.hsn_summary);
  if (hsn.length && (wide ? !D.tight : D.full)) {
    const C = wide ? [12, 7, 14, 15] : [9, 5, 9, 9];
    const row = (a, b, c, d, l) => put([{ t: a, at: 0, w: C[0] - 1, to: 'l' }, { t: b, at: C[0], w: C[1], to: 'r' },
      { t: c, at: C[0] + C[1], w: C[2], to: 'r' }, { t: d, at: C[0] + C[1] + C[2], w: C[3], to: 'r' }], l);
    rule(D.mid);
    row('HSN', rateHead, say('Taxable'), say('Tax'), { bold: true });
    for (const h of hsn) {
      const part = (k) => num(h[k + '_amount'] !== undefined ? h[k + '_amount'] : h[k]);
      const rate = num(h.gst_rate !== undefined ? h.gst_rate : h.rate);
      const taxable = num(h.taxable_value !== undefined ? h.taxable_value : h.taxable);
      const tax = part('cgst') + part('sgst') + part('igst') + part('cess') || num(h.tax);
      row(text(h.hsn_code || '-').slice(0, C[0] - 1), rate + '%', money(taxable), money(tax));
    }
  }

  /* ---- pay by UPI ----
     The code carries the exact amount, so nobody keys in a wrong one. */
  if (info.show_upi_qr && info.upi_id && num(bill.net_amount) > 0) {
    if (!D.tight) blank();
    centre(say('Pay by UPI'));
    try {
      rows.push({ matrix: qrEncode(upiUri({
        upiId: info.upi_id, payeeName: biz.legal_name || biz.name || '',
        amount: num(bill.net_amount), note: billNo
      })) });
    } catch (err) { /* the ID below still says where the money goes */ }
    centre(info.upi_id);
  }

  /* ---- what the shop wants said on every bill ---- */
  if (info.terms) { rule(D.mid); own(info.terms); }
  if (!D.tight) blank();
  else rule(D.mid);
  centre(info.footer_note || say('Thank you'));

  return { cols, size: wide ? '80mm' : '58mm', design, rows };
}

/** The bill as plain lines, exactly as they fall on the paper. */
export function linesOf(layout) {
  return layout.rows.filter((r) => !r.matrix).map((row) => {
    let out = '';
    for (const c of row.cells) {
      const gap = Math.max(0, c.w - places(c.t));
      const before = c.to === 'r' ? gap : c.to === 'c' ? Math.floor(gap / 2) : 0;
      while (places(out) < c.at + before) out += ' ';
      out += c.t;
    }
    return out;
  });
}

export default { layoutBill, linesOf, designFor, designName, money, places, wrapText,
                 COLUMNS, RECEIPT_THEMES };
