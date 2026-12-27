/*************************************************************************
 * TX360 - escpos-text.js
 * -----------------------------------------------------------------------
 * Bill ko tasveer ki jagah akshar bana kar bhejna.
 *
 * A receipt drawn as a bitmap is about 40 kB at 80 mm. Over Bluetooth
 * Low Energy, which carries twenty bytes a packet, that is two thousand
 * packets and roughly two and a half seconds of a customer standing
 * there waiting. The same bill as characters is around 1.5 kB - the
 * printer draws it with the font burned into its own ROM - which is
 * seventy-odd packets and a fifth of a second. The head also starts
 * printing the first line while the rest is still arriving, so it reads
 * as instant rather than as a pause.
 *
 * The catch is the printer's character set. It has a few codepages in
 * ROM and nothing else: no Devanagari, and on most models no rupee sign.
 * So this returns null the moment it meets something it cannot set, and
 * the caller falls back to the bitmap, which can draw anything. A shop
 * billing in English gets the fast path; a shop billing in Hindi gets
 * the picture, correct and slower, instead of a receipt full of
 * question marks.
 *************************************************************************/

import { hsnRows } from './core.js';
import { setDensity, rasterFromMatrix } from './escpos.js';
import { encode as qrEncode, upiUri } from './qr.js';

const ESC = 0x1b;
const GS = 0x1d;

/* Characters per line in Font A: the printable width divided by a
   12-dot character cell. These are the numbers the printer itself
   works to, so columns laid out against them line up exactly. */
export const COLUMNS = { '58mm': 32, '80mm': 48 };

/* What the printer can be asked to print, beyond plain ASCII.
   CP437 is the default codepage on essentially every ESC/POS printer,
   so only the handful of its characters a receipt actually needs are
   mapped. Anything outside this set means the bitmap. */
const CP437_EXTRA = {
  '\u00a3': 0x9c, '\u00a5': 0x9d, '\u00bd': 0xab, '\u00bc': 0xac,
  '\u00b0': 0xf8, '\u00b7': 0xfa, '\u00b1': 0xf1, '\u00f7': 0xf6,
  '\u2219': 0xf9, '\u221a': 0xfb, '\u00ab': 0xae, '\u00bb': 0xaf
};

/* The rupee sign is not in any codepage a thermal printer carries, and
   a printer asked for one prints a box or nothing at all. Indian
   receipts have written it this way since long before the sign existed. */
const RUPEE = 'Rs.';

/**
 * Text to bytes, or null if this printer could not say it.
 *
 * Returning null rather than dropping the character matters: a bill with
 * the customer's name silently missing is worse than a bill that took a
 * second longer to print.
 */
export function encodeLine(text) {
  const out = [];
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    if (code === 0x20b9) {                       /* rupee sign */
      for (const c of RUPEE) out.push(c.charCodeAt(0));
      continue;
    }
    if (code >= 0x20 && code <= 0x7e) { out.push(code); continue; }
    if (ch === '\u2019' || ch === '\u2018') { out.push(0x27); continue; }
    if (ch === '\u201c' || ch === '\u201d') { out.push(0x22); continue; }
    if (ch === '\u2013' || ch === '\u2014') { out.push(0x2d); continue; }
    if (ch === '\u2026') { out.push(0x2e, 0x2e, 0x2e); continue; }
    if (CP437_EXTRA[ch] !== undefined) { out.push(CP437_EXTRA[ch]); continue; }
    if (code === 0x0a) { out.push(0x0a); continue; }
    return null;                                  /* the bitmap can draw it */
  }
  return out;
}

/** 1240 -> "1,240.00", in the grouping an Indian reader expects. */
export function money(value, withSign = false) {
  const n = Number(value) || 0;
  const neg = n < 0;
  const fixed = Math.abs(n).toFixed(2);
  const [whole, paise] = fixed.split('.');
  let grouped;
  if (whole.length <= 3) grouped = whole;
  else {
    const last3 = whole.slice(-3);
    const rest = whole.slice(0, -3);
    grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
  }
  return (neg ? '-' : '') + (withSign ? RUPEE + ' ' : '') + grouped + '.' + paise;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 2026-12-25 -> "25 Dec 2026", the way a bill is read here. */
function fmtDate(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  if (!m) return String(ymd || '');
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** Label left, value hard right, padded to the paper's width. */
function pair(left, right, cols) {
  const l = String(left), r = String(right);
  const space = cols - l.length - r.length;
  if (space < 1) return l.slice(0, Math.max(0, cols - r.length - 1)) + ' ' + r;
  return l + ' '.repeat(space) + r;
}

/** Wrap at the paper's width, breaking on spaces where it can. */
function wrap(text, cols) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (!line) { line = word; }
    else if ((line + ' ' + word).length <= cols) { line += ' ' + word; }
    else { lines.push(line); line = word; }
    while (line.length > cols) { lines.push(line.slice(0, cols)); line = line.slice(cols); }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/* ---- the command bytes ---- */
const CMD = {
  init: [ESC, 0x40],
  codepage: [ESC, 0x74, 0x00],              /* CP437 */
  left: [ESC, 0x61, 0x00],
  center: [ESC, 0x61, 0x01],
  boldOn: [ESC, 0x45, 0x01],
  boldOff: [ESC, 0x45, 0x00],
  /* GS ! n, where the high nibble is width and the low nibble height,
     each as (multiplier - 1). */
  sizeNormal: [GS, 0x21, 0x00],
  sizeDouble: [GS, 0x21, 0x11],
  sizeTallOnly: [GS, 0x21, 0x01]
};

/**
 * Build the receipt as characters.
 *
 * @returns {Uint8Array|null} null when the printer's character set
 *   cannot carry this bill, which is the signal to draw it instead.
 */
/* The size choice, as the printer understands it.
 *
 * Only the height is doubled, never the width: doubling the width would
 * halve the line from 48 characters to 24 and the columns would collapse.
 * Taller letters are what makes a line readable across a counter anyway. */
function tallFor(scale) {
  return Number(scale) > 1 ? CMD.sizeTallOnly : CMD.sizeNormal;
}

export function billText(result, size, opts = {}) {
  const cols = COLUMNS[size] === undefined ? COLUMNS['80mm'] : COLUMNS[size];
  const tall = tallFor(opts.scale);
  const big = Number(opts.scale) >= 1.5;
  const bill = (result && result.bill) || {};
  const info = (result && result.print) || {};
  const biz = info.business || {};
  const items = (result && result.items) || [];

  const bytes = [];
  let failed = false;

  const raw = (arr) => { for (const b of arr) bytes.push(b); };
  const line = (text = '') => {
    if (failed) return;
    const enc = encodeLine(text);
    if (enc === null) { failed = true; return; }
    raw(enc);
    bytes.push(0x0a);
  };
  const ruleSolid = () => line('='.repeat(cols));
  const ruleDash = () => line('-'.repeat(cols));

  raw(CMD.init);
  raw(CMD.codepage);
  /* How hard the head burns, where the shop asked for more than the
     printer's own default. Nothing is sent for 'normal'. */
  for (const b of setDensity(opts.density)) bytes.push(b);

  /* ---- who ---- */
  raw(CMD.center);
  raw(CMD.sizeDouble);
  raw(CMD.boldOn);
  line(biz.name || '');
  raw(CMD.boldOff);
  raw(CMD.sizeNormal);
  if (biz.address) for (const l of wrap(biz.address, cols)) line(l);
  if (biz.phone) line(biz.phone);
  if (biz.gstin) line('GSTIN ' + biz.gstin);
  if (info.doc_title) { raw(CMD.boldOn); line(info.doc_title); raw(CMD.boldOff); }
  raw(CMD.left);
  ruleSolid();

  /* ---- which bill ---- */
  const billNo = String(bill.invoice_no || bill.bill_no || bill.bill_id || '');
  const when = `${fmtDate(bill.bill_date)} ${String(bill.bill_time || '').slice(0, 5)}`.trim();
  if (bill.order_token) {
    raw(CMD.center); raw(CMD.sizeDouble); raw(CMD.boldOn);
    line(String(bill.order_token));
    raw(CMD.boldOff); raw(CMD.sizeNormal); raw(CMD.left);
  }
  raw(CMD.boldOn);
  line(billNo);
  raw(CMD.boldOff);
  if (when) line(when);
  if (info.against) line('Against ' + info.against);
  const meta = [];
  if (bill.table_name) meta.push('Table ' + bill.table_name);
  if (bill.user_name) meta.push(String(bill.user_name));
  if (bill.customer_name) meta.push(String(bill.customer_name));
  if (meta.length) line(meta.join('  '));
  ruleDash();

  /* ---- what was sold ----
     Column widths are counted off the paper rather than guessed, so the
     amounts sit under one another whatever the roll. */
  const wAmt = 10;
  const wQty = 4;
  const wRate = cols >= 48 ? 9 : 0;             /* 58 mm has no room for it */
  const wName = cols - wQty - wRate - wAmt;

  const head = 'Item'.padEnd(wName)
    + 'Qty'.padStart(wQty)
    + (wRate ? 'Rate'.padStart(wRate) : '')
    + 'Amount'.padStart(wAmt);
  raw(CMD.boldOn);
  line(head);
  raw(CMD.boldOff);

  /* The items are what a customer reads, so they carry the size. */
  raw(tall);
  for (const it of items) {
    const name = String(it.name || '');
    const qty = String(it.qty === undefined ? '' : it.qty);
    const rate = money(it.rate);
    const amount = money(it.line_total === undefined ? it.amount : it.line_total);
    const nameLines = wrap(name, wName - 1);
    line(nameLines[0].padEnd(wName)
      + qty.padStart(wQty)
      + (wRate ? rate.padStart(wRate) : '')
      + amount.padStart(wAmt));
    /* A long name runs on underneath rather than being cut: the item is
       what the customer checks first. */
    for (const extra of nameLines.slice(1)) line('  ' + extra);
    /* On 58 mm the rate has nowhere to go on the item's own line. */
    if (!wRate && Number(it.rate)) line('    @ ' + rate);
  }
  raw(CMD.sizeNormal);
  ruleDash();

  /* ---- what it comes to ---- */
  const add = (label, value) => {
    if (value === undefined || value === null) return;
    if (!Number(value)) return;
    line(pair(label, money(value), cols));
  };
  add('Gross', bill.gross_amount);
  add('Discount', (Number(bill.item_discount_total) || 0) + (Number(bill.bill_discount_amount) || 0));
  add('Taxable', bill.taxable_amount);
  const cgst = Number(bill.cgst_amount) || 0;
  const sgst = Number(bill.sgst_amount) || 0;
  if (cgst || sgst) add('CGST + SGST', cgst + sgst);
  add('IGST', bill.igst_amount);
  add('Cess', bill.cess_amount);
  /* Everything that is in the total is on the paper above it. */
  add('Service charge', bill.service_charge_amount);
  add('Packaging', bill.packaging_charge);
  add('Delivery', bill.delivery_charge);
  add('Tip', bill.tip_amount);
  add('Round off', bill.round_off);
  ruleDash();
  if (big) raw(CMD.sizeTallOnly);

  raw(CMD.sizeTallOnly);
  raw(CMD.boldOn);
  line(pair(info.against ? 'REFUND' : 'TOTAL', money(bill.net_amount), cols));
  raw(CMD.boldOff);
  raw(CMD.sizeNormal);
  ruleDash();

  /* ---- how it was paid ---- */
  if (big) raw(CMD.sizeNormal);
  const change = Number(bill.change_returned) || 0;
  const paid = [[change ? 'Cash received' : 'Cash', (Number(bill.paid_cash) || 0) + change],
                ['UPI', bill.paid_upi], ['Card', bill.paid_card], ['Khata', bill.paid_credit]];
  for (const [label, value] of paid) if (Number(value)) line(pair(label, money(value), cols));
  if (change) line(pair('Change', money(change), cols));
  if (info.reason) for (const l of wrap('Reason: ' + info.reason, cols)) line(l);
  if (info.amount_in_words) for (const l of wrap(info.amount_in_words, cols)) line(l);

  /* ---- the GST breakup, where the paper is wide enough to hold it ---- */
  const hsn = hsnRows(bill, info.hsn_summary);
  if (hsn.length && cols >= 48) {
    ruleDash();
    raw(CMD.boldOn);
    line('HSN'.padEnd(12) + 'Rate'.padStart(7) + 'Taxable'.padStart(14) + 'Tax'.padStart(15));
    raw(CMD.boldOff);
    for (const h of hsn) {
      const tax = Number(h.cgst_amount || 0) + Number(h.sgst_amount || 0)
                + Number(h.igst_amount || 0) + Number(h.cess_amount || 0);
      line(String(h.hsn_code || '-').slice(0, 11).padEnd(12)
        + (String(Number(h.gst_rate) || 0) + '%').padStart(7)
        + money(h.taxable_value).padStart(14)
        + money(tax).padStart(15));
    }
  }

  /* ---- pay by UPI ----
   *
   * The shop switches "Print a UPI QR on the bill" on, sets its UPI ID,
   * and nothing came out: the square was drawn only on the picture
   * path, so every bill printed as characters - which is every bill a
   * Bluetooth printer prints - went out without it.
   *
   * The QR is appended as a small raster rather than redrawing the
   * whole bill as a picture to carry one square: a couple of kilobytes
   * instead of forty. The ID is printed under it as words too, so the
   * bill is still payable if a camera will not read the code. */
  if (info.show_upi_qr && info.upi_id && Number(bill.net_amount) > 0) {
    line();
    raw(CMD.center);
    line('Pay by UPI');
    try {
      const uri = upiUri({
        upiId: info.upi_id,
        payeeName: (info.business && (info.business.legal_name || info.business.name)) || '',
        amount: Number(bill.net_amount),
        note: String(bill.invoice_no || bill.bill_no || '')
      });
      raw(rasterFromMatrix(qrEncode(uri), { scale: cols >= 48 ? 5 : 4 }));
      line();
    } catch (err) {
      /* A bill that prints without its QR beats a bill that does not
         print. The ID below still says where the money goes. */
    }
    line(info.upi_id);
    raw(CMD.left);
  }

  /* ---- what the shop wants said on every bill ---- */
  if (info.terms) {
    ruleDash();
    for (const l of wrap(info.terms, cols)) line(l);
  }

  /* ---- goodbye ---- */
  line();
  raw(CMD.center);
  line(info.footer_note || 'Thank you');
  raw(CMD.left);

  if (failed) return null;

  /* Feed the bill clear of the head, then cut. */
  raw([ESC, 0x64, opts.feedLines === undefined ? 4 : opts.feedLines]);
  if (opts.cut !== false) raw([GS, 0x56, 0x42, 0x00]);
  if (opts.drawer) raw([ESC, 0x70, 0x00, 0x19, 0xfa]);

  return new Uint8Array(bytes);
}

/**
 * The kitchen ticket as characters.
 *
 * The kitchen prints more often than the till does - every round of
 * every table - and nobody is waiting more impatiently than a cook with
 * a pan on. Big, plain, and sent in a fifth of a second.
 */
export function kotText(kot, size, opts = {}) {
  const cols = COLUMNS[size] === undefined ? COLUMNS['80mm'] : COLUMNS[size];
  const bytes = [];
  let failed = false;
  const raw = (arr) => { for (const b of arr) bytes.push(b); };
  const line = (text = '') => {
    if (failed) return;
    const enc = encodeLine(text);
    if (enc === null) { failed = true; return; }
    raw(enc);
    bytes.push(0x0a);
  };

  raw(CMD.init);
  raw(CMD.codepage);
  for (const b of setDensity(opts.density)) bytes.push(b);
  raw(CMD.center);
  raw(CMD.sizeDouble);
  raw(CMD.boldOn);
  if (opts.cancelled) line('CANCELLED');
  line(kot.station || 'KITCHEN');
  /* The number a takeaway is called out by. */
  if (kot.order_token) line(String(kot.order_token));
  raw(CMD.boldOff);
  raw(CMD.sizeNormal);
  raw(CMD.left);
  line('='.repeat(cols));

  const at = String(kot.placed_at || kot.created_at || '').slice(11, 16);
  raw(CMD.boldOn);
  line(pair(String(kot.kot_no || ''), at, cols));
  raw(CMD.boldOff);
  const where = [];
  if (kot.table_name) where.push('Table ' + kot.table_name);
  if (kot.order_type) where.push(String(kot.order_type).replace(/_/g, ' '));
  if (kot.kot_round) where.push('Round ' + kot.kot_round);
  if (where.length) line(where.join('  '));
  /* Whose order this is. A dine-in ticket has a table number to shout;
     takeaway and delivery have only this, so a ticket without it leaves
     the counter calling out a number nobody is listening for. */
  if (kot.customer_name) {
    raw(CMD.boldOn);
    line(String(kot.customer_name));
    raw(CMD.boldOff);
  }
  if (kot.customer_mobile) line(String(kot.customer_mobile));
  if (kot.waiter_name) line('Waiter ' + String(kot.waiter_name));
  if (kot.delivery_address) for (const l of wrap(String(kot.delivery_address), cols)) line(l);
  line('-'.repeat(cols));

  /* The quantity is what a cook reads first, so it leads the line and is
     set double height - readable from across a hot kitchen. */
  raw(CMD.sizeTallOnly);
  for (const it of (kot.items || [])) {
    const qty = String(it.qty === undefined ? '' : it.qty);
    const head = qty.padStart(2) + ' x ' + String(it.name || '')
      + (it.variant ? ' (' + it.variant + ')' : '');
    const lines = wrap(head, cols);
    line(lines[0]);
    for (const l of lines.slice(1)) line('     ' + l);
    for (const a of it.addons || []) line('     + ' + String(a.name || a));
    /* The instruction is called `note` by the server and `notes` by the
       order screen; either way a cook has to see it. */
    const say = it.note || it.notes;
    if (say) for (const l of wrap(String(say), cols - 8)) line('     ** ' + l);
  }
  raw(CMD.sizeNormal);

  const overall = opts.cancelled ? kot.cancel_reason : (kot.notes || kot.note);
  if (overall) { line('-'.repeat(cols)); for (const l of wrap(String(overall), cols)) line(l); }

  if (failed) return null;
  raw([ESC, 0x64, opts.feedLines === undefined ? 4 : opts.feedLines]);
  if (opts.cut !== false) raw([GS, 0x56, 0x42, 0x00]);
  return new Uint8Array(bytes);
}

/**
 * A bus ticket, as characters.
 *
 * The two things a passenger is asked for are the fare paid and where
 * they are going, and the two things an inspector looks at are the
 * ticket number and the stage pair. Those four are set large; the rest
 * is small, because a 58mm roll in a moving bus is not the place for a
 * design.
 */
export function busTicketText(t, size, opts = {}) {
  const cols = COLUMNS[size] === undefined ? COLUMNS['80mm'] : COLUMNS[size];
  const bytes = [];
  let failed = false;
  const raw = (arr) => { for (const b of arr) bytes.push(b); };
  const line = (text = '') => {
    if (failed) return;
    const enc = encodeLine(text);
    if (enc === null) { failed = true; return; }
    raw(enc);
    bytes.push(0x0a);
  };
  const pair = (left, right) => {
    const l = String(left);
    const r = String(right);
    const gap = Math.max(1, cols - l.length - r.length);
    line(l + ' '.repeat(gap) + r);
  };

  raw(CMD.init);
  raw(CMD.codepage);
  for (const b of setDensity(opts.density)) bytes.push(b);

  raw(CMD.center);
  raw(CMD.boldOn);
  line(t.business_name || '');
  raw(CMD.boldOff);
  if (t.address) for (const l of wrap(t.address, cols)) line(l);
  if (t.mobile) line(t.mobile);
  line('='.repeat(cols));

  raw(CMD.left);
  pair('Ticket', t.ticket_no || '');
  pair('Trip', (t.trip_no || '') + '  ' + (t.depart_at || ''));
  if (t.bus_reg_no) pair('Bus', t.bus_reg_no);
  if (t.issued_display) line(t.issued_display);
  line('-'.repeat(cols));

  /* Where they are going, large: this is what is held up at a stop. */
  raw(CMD.center);
  raw(CMD.sizeTallOnly);
  raw(CMD.boldOn);
  for (const l of wrap(String(t.from_stop || '') + ' > ' + String(t.to_stop || ''), cols)) {
    line(l);
  }
  raw(CMD.boldOff);
  raw(CMD.sizeNormal);
  raw(CMD.left);

  if (t.seat_nos) { line('-'.repeat(cols)); pair('Seat', t.seat_nos); }
  if (t.passenger_name) pair('Name', t.passenger_name);
  line('-'.repeat(cols));

  for (const l of (t.lines || [])) {
    if (!l || !l.qty) continue;
    pair(String(l.fare_type || '').toLowerCase() + ' x' + l.qty,
         money(l.amount));
  }
  if (Number(t.discount) > 0) pair('Discount', '-' + money(t.discount));
  line('-'.repeat(cols));

  raw(CMD.sizeTallOnly);
  raw(CMD.boldOn);
  pair('FARE', money(t.total_fare));
  raw(CMD.boldOff);
  raw(CMD.sizeNormal);
  if (t.payment_mode) pair('Paid by', t.payment_mode);

  line('='.repeat(cols));
  raw(CMD.center);
  /* Wrapped, because a 58mm roll is 32 characters wide and this line is
     longer than that - it came out broken across two with the tail
     hanging on its own. */
  if (t.conductor_name) {
    for (const l of wrap('Conductor: ' + t.conductor_name, cols)) line(l);
  }
  for (const l of wrap('Keep this ticket until you get off.', cols)) line(l);

  if (failed) return null;
  raw([ESC, 0x64, opts.feedLines === undefined ? 4 : opts.feedLines]);
  if (opts.cut !== false) raw([GS, 0x56, 0x42, 0x00]);
  return new Uint8Array(bytes);
}

/** Money taken against udhaar, as characters. */
export function paymentReceiptText(r, size, opts = {}) {
  const cols = COLUMNS[size] === undefined ? COLUMNS['80mm'] : COLUMNS[size];
  const bytes = [];
  let failed = false;
  const raw = (arr) => { for (const b of arr) bytes.push(b); };
  const line = (text = '') => {
    if (failed) return;
    const enc = encodeLine(text);
    if (enc === null) { failed = true; return; }
    raw(enc);
    bytes.push(0x0a);
  };
  const pair = (l, r2) => {
    const a = String(l);
    const b = String(r2);
    line(a + ' '.repeat(Math.max(1, cols - a.length - b.length)) + b);
  };
  const biz = r.business || {};

  raw(CMD.init);
  raw(CMD.codepage);
  for (const b of setDensity(opts.density)) bytes.push(b);
  raw(CMD.center);
  raw(CMD.boldOn);
  line(biz.name || '');
  raw(CMD.boldOff);
  if (biz.address) for (const l of wrap(biz.address, cols)) line(l);
  line('='.repeat(cols));
  line('PAYMENT RECEIPT');
  line('='.repeat(cols));

  raw(CMD.left);
  pair('Receipt', r.receipt_no || '');
  pair('From', r.customer_name || '');
  if (r.customer_mobile) pair('Mobile', r.customer_mobile);
  pair('Paid by', r.mode || '');
  line('-'.repeat(cols));

  raw(CMD.sizeTallOnly);
  raw(CMD.boldOn);
  pair('RECEIVED', money(r.amount));
  raw(CMD.boldOff);
  raw(CMD.sizeNormal);
  line('-'.repeat(cols));
  pair('Was owing', money(r.balance_before));
  raw(CMD.boldOn);
  pair('Still owing', money(r.balance_after));
  raw(CMD.boldOff);

  line('='.repeat(cols));
  raw(CMD.center);
  if (r.received_by) line('Received by ' + r.received_by);

  if (failed) return null;
  raw([ESC, 0x64, opts.feedLines === undefined ? 4 : opts.feedLines]);
  if (opts.cut !== false) raw([GS, 0x56, 0x42, 0x00]);
  return new Uint8Array(bytes);
}

export default { billText, kotText, busTicketText, paymentReceiptText,
                 encodeLine, money, COLUMNS };
