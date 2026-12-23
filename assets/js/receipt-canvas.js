/**
 * receipt-canvas.js - drawing a receipt the printer can actually print.
 *
 * Everything is drawn at the printer's own dot width (384 for 58mm, 576
 * for 80mm) so nothing is scaled on the way out and text stays crisp.
 * Drawing by hand rather than converting HTML keeps it predictable: the
 * same bill produces the same bitmap every time, with no layout engine
 * in between.
 */

import { PAPER } from './escpos.js';
import { money, fmtDate } from './core.js';
import { t as tr } from './i18n.js';

const FONT = '"Noto Sans", "Noto Sans Devanagari", system-ui, sans-serif';

/* Thermal paper is the scarce thing here. A receipt that runs to a foot of
   roll for three items is both expensive and hard to read: the eye has to
   travel too far between an item and its amount. Tight leading and real
   columns fix both. */
const LEADING = 1.18;

/** A tiny layout cursor: it knows where the next line goes. */
function sheet(width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 64;                      /* grown as we go */
  const ctx = canvas.getContext('2d');
  let y = 0;
  const pad = Math.round(width * 0.03);

  /* Setting canvas.height wipes the bitmap AND resets every context
     property: font, fillStyle and textBaseline all go back to their
     defaults. Forgetting that silently drew whole lines in 10px at the
     wrong baseline, which on a receipt reads as a missing line rather
     than an error. So the state is put back after every resize. */
  let currentFont = '';
  function grow(by) {
    if (y + by <= canvas.height) return;
    const keep = document.createElement('canvas');
    keep.width = canvas.width;
    keep.height = canvas.height;
    keep.getContext('2d').drawImage(canvas, 0, 0);

    canvas.height = Math.max(canvas.height * 2, y + by + 64);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(keep, 0, 0);

    ctx.font = currentFont || ('normal 22px ' + FONT);
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#000';
  }

  const api = {
    canvas,
    get y() { return y; },

    font(size, weight = 'normal') {
      currentFont = `${weight} ${size}px ${FONT}`;
      ctx.font = currentFont;
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#000';
      return size;
    },

    /** One line, wrapped at the paper edge, returned height used. */
    text(value, { size = 22, weight = 'normal', align = 'left', indent = 0 } = {}) {
      const str = String(value === undefined || value === null ? '' : value);
      api.font(size, weight);
      const maxWidth = width - pad * 2 - indent;
      const lines = wrap(ctx, str, maxWidth);
      const lineHeight = Math.round(size * LEADING);
      grow(lines.length * lineHeight + 2);
      for (const lineText of lines) {
        const w = ctx.measureText(lineText).width;
        const x = align === 'center' ? (width - w) / 2
                : align === 'right' ? width - pad - w
                : pad + indent;
        ctx.fillText(lineText, x, y);
        y += lineHeight;
      }
      return lines.length * lineHeight;
    },

    /** Label on the left, value hard right, on one line. */
    row(left, right, { size = 22, weight = 'normal' } = {}) {
      api.font(size, weight);
      const lineHeight = Math.round(size * LEADING);
      grow(lineHeight + 2);
      const rightStr = String(right === undefined ? '' : right);
      const rightW = ctx.measureText(rightStr).width;
      const leftMax = width - pad * 2 - rightW - 8;
      let leftStr = String(left === undefined ? '' : left);
      while (leftStr && ctx.measureText(leftStr).width > leftMax) {
        leftStr = leftStr.slice(0, -2);
      }
      if (leftStr !== String(left) && leftStr) leftStr += '…';
      ctx.fillText(leftStr, pad, y);
      ctx.fillText(rightStr, width - pad - rightW, y);
      y += lineHeight;
    },

    /**
     * One line, several columns. Each column is [text, xRight or xLeft,
     * align]. This is what turns an item list into something the eye can
     * scan down: every amount sits in the same place.
     */
    cols(cells, { size = 20, weight = 'normal' } = {}) {
      api.font(size, weight);
      const lineHeight = Math.round(size * LEADING);
      grow(lineHeight + 2);
      for (const [text, x, align] of cells) {
        const str = String(text === undefined || text === null ? '' : text);
        if (!str) continue;
        if (align === 'right') {
          ctx.fillText(str, x - ctx.measureText(str).width, y);
        } else {
          /* Clip rather than wrap: a long item name must not push the
             amount onto its own line. */
          let cut = str;
          const limit = cells.find((c) => c[1] > x);
          const room = (limit ? limit[1] - 48 : width - pad) - x;
          while (cut.length > 1 && ctx.measureText(cut).width > room) cut = cut.slice(0, -1);
          if (cut !== str) cut = cut.slice(0, -1) + '\u2026';
          ctx.fillText(cut, x, y);
        }
      }
      y += lineHeight;
    },

    rule(style = 'dash') {
      grow(14);
      ctx.strokeStyle = '#000';
      ctx.fillStyle = '#000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (style === 'dash') ctx.setLineDash([6, 5]);
      else ctx.setLineDash([]);
      ctx.moveTo(pad, y + 5);
      ctx.lineTo(width - pad, y + 5);
      ctx.stroke();
      ctx.setLineDash([]);
      y += 14;
    },

    gap(px = 8) { grow(px); y += px; },

    /** Trim the canvas to what was actually drawn, on a white page. */
    finish(tailPx = 16) {
      grow(tailPx);
      y += tailPx;
      const out = document.createElement('canvas');
      out.width = width;
      out.height = Math.max(1, y);
      const c = out.getContext('2d');
      c.fillStyle = '#fff';
      c.fillRect(0, 0, out.width, out.height);
      c.drawImage(canvas, 0, 0);
      return out;
    }
  };

  /* Start on white: a transparent canvas would come out as a black block
     on printers that treat alpha as ink. */
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return api;
}

function wrap(ctx, str, maxWidth) {
  const out = [];
  for (const paragraph of String(str).split('\n')) {
    if (!paragraph) { out.push(''); continue; }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width <= maxWidth || !line) {
        line = next;
      } else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}

function dotsFor(size) {
  return (PAPER[size] || PAPER['80mm']).dots;
}

/**
 * A customer bill. `result` is what bill_create returned, so this draws
 * from the same numbers the server computed rather than recalculating.
 */
export function billCanvas(result, size = '80mm') {
  const width = dotsFor(size);
  const narrow = width <= 384;
  const S = narrow ? { title: 26, big: 23, body: 19, small: 16 }
                   : { title: 32, big: 28, body: 22, small: 18 };
  const p = sheet(width);
  const bill = result.bill || {};
  const info = result.print || {};
  const biz = info.business || {};
  const items = result.items || [];
  const pad = Math.round(width * 0.03);

  /* Column edges. On narrow paper the rate column is dropped rather than
     squeezed: qty and amount are what a customer checks. */
  const COL = narrow
    ? { name: pad, qty: width - pad - 120, rate: 0, amount: width - pad }
    : { name: pad, qty: width - pad - 230, rate: width - pad - 120, amount: width - pad };

  /* ---- who ---- */
  p.text(biz.name || 'BillOps360', { size: S.title, weight: 'bold', align: 'center' });
  const where = [biz.address, biz.city].filter(Boolean).join(', ');
  if (where) p.text(where, { size: S.small, align: 'center' });
  const reach = [biz.mobile, biz.email].filter(Boolean).join('  |  ');
  if (reach) p.text(reach, { size: S.small, align: 'center' });
  const ids = [biz.gstin ? 'GSTIN ' + biz.gstin : '',
               biz.fssai_no ? 'FSSAI ' + biz.fssai_no : ''].filter(Boolean).join('   ');
  if (ids) p.text(ids, { size: S.small, align: 'center' });
  if (info.copy_label) p.text(info.copy_label, { size: S.small, align: 'center' });

  /* ---- the one thing a takeaway customer looks for ---- */
  if (bill.order_token) {
    p.gap(6);
    p.text(tr('Token {token}', { token: bill.order_token }),
           { size: S.title, weight: 'bold', align: 'center' });
  }

  p.gap(4);
  p.rule('solid');

  /* ---- which bill ----
     Paired across the line instead of one label per row: the same facts in
     half the paper, and still easy to find. */
  const billNo = str(bill.invoice_no || bill.bill_no || bill.bill_id);
  const when = `${fmtDate(bill.bill_date)} ${String(bill.bill_time || '').slice(0, 5)}`;
  if (narrow) {
    /* On a 58 mm roll the two together clip the invoice number, and the
       number is the thing anyone comes back with. Give it its own line. */
    p.text(billNo, { size: S.body, weight: 'bold' });
    p.text(when, { size: S.small });
  } else {
    p.row(billNo, when, { size: S.body, weight: 'bold' });
  }

  const meta = [];
  if (bill.order_type) meta.push(orderTypeLabel(bill.order_type));
  if (bill.table_name) meta.push(tr('Table') + ' ' + bill.table_name);
  if (bill.user_name) meta.push(bill.user_name);
  if (meta.length) p.text(meta.join('  \u00B7  '), { size: S.small });

  const who = [bill.customer_name, bill.customer_mobile].filter(Boolean).join('  ');
  if (who) p.text(who, { size: S.small });
  if (bill.customer_gstin) p.text('GSTIN ' + bill.customer_gstin, { size: S.small });
  if (bill.delivery_address) {
    p.text(tr('Deliver to') + ': ' + bill.delivery_address, { size: S.small });
  }

  /* ---- what was bought ---- */
  p.rule();
  const header = narrow
    ? [[tr('Item'), COL.name, 'left'], [tr('Qty'), COL.qty, 'right'],
       [tr('Amount'), COL.amount, 'right']]
    : [[tr('Item'), COL.name, 'left'], [tr('Qty'), COL.qty, 'right'],
       [tr('Rate'), COL.rate, 'right'], [tr('Amount'), COL.amount, 'right']];
  p.cols(header, { size: S.small, weight: 'bold' });
  p.rule();

  for (const item of items) {
    const line = narrow
      ? [[item.name, COL.name, 'left'],
         [trimNum(item.qty), COL.qty, 'right'],
         [money(item.line_total), COL.amount, 'right']]
      : [[item.name, COL.name, 'left'],
         [trimNum(item.qty), COL.qty, 'right'],
         [money(item.rate), COL.rate, 'right'],
         [money(item.line_total), COL.amount, 'right']];
    p.cols(line, { size: S.body });

    /* A second line only when there is genuinely something more to say. */
    const notes = [];
    if (narrow) notes.push(`@ ${money(item.rate)}`);
    if (item.variant) notes.push(item.variant);
    if (item.hsn_code && info.show_hsn !== false) notes.push('HSN ' + item.hsn_code);
    if (Number(item.discount_amount) > 0) {
      notes.push(tr('less') + ' ' + money(item.discount_amount));
    }
    if (notes.length) {
      p.text('  ' + notes.join('  \u00B7  '), { size: S.small, indent: 8 });
    }
  }

  /* ---- what it comes to ---- */
  p.rule();
  const totalRow = (label, value, opts) =>
    p.cols([[label, COL.name, 'left'], [value, COL.amount, 'right']],
           opts || { size: S.body });

  totalRow(tr('Gross'), money(bill.gross_amount), { size: S.small });
  const discount = Number(bill.item_discount_total || 0) + Number(bill.bill_discount_amount || 0);
  if (discount > 0) totalRow(tr('Discount'), '-' + money(discount), { size: S.small });
  totalRow(tr('Taxable'), money(bill.taxable_amount), { size: S.small });

  /* The two halves of GST read as one line, which is how a shopkeeper
     thinks of it, with the split still printed for the accountant. */
  const cgst = Number(bill.cgst_amount) || 0;
  const sgst = Number(bill.sgst_amount) || 0;
  const igst = Number(bill.igst_amount) || 0;
  if (cgst || sgst) {
    totalRow(`CGST + SGST`, money(cgst + sgst), { size: S.small });
  }
  if (igst) totalRow('IGST', money(igst), { size: S.small });
  if (Number(bill.cess_amount) > 0) totalRow(tr('Cess'), money(bill.cess_amount), { size: S.small });
  if (Number(bill.service_charge_amount) > 0) {
    totalRow(tr('Service charge'), money(bill.service_charge_amount), { size: S.small });
  }
  if (Number(bill.packaging_charge) > 0) {
    totalRow(tr('Packaging'), money(bill.packaging_charge), { size: S.small });
  }
  if (Number(bill.delivery_charge) > 0) {
    totalRow(tr('Delivery'), money(bill.delivery_charge), { size: S.small });
  }
  if (Number(bill.tip_amount) > 0) totalRow(tr('Tip'), money(bill.tip_amount), { size: S.small });
  const roundOff = Number(bill.round_off) || 0;
  if (roundOff !== 0) totalRow(tr('Round off'), money(roundOff), { size: S.small });

  p.rule('solid');
  totalRow(tr('Total'), money(bill.net_amount), { size: S.title, weight: 'bold' });
  p.rule('solid');

  /* ---- how it was paid ---- */
  const paid = [
    [tr('Cash'), bill.paid_cash], [tr('UPI'), bill.paid_upi],
    [tr('Card'), bill.paid_card], [tr('Credit'), bill.paid_credit]
  ].filter(([, v]) => Number(v) > 0);
  for (const [label, value] of paid) totalRow(label, money(value), { size: S.small });
  if (Number(bill.change_returned) > 0) {
    totalRow(tr('Change returned'), money(bill.change_returned), { size: S.small });
  }

  if (info.amount_in_words) {
    p.gap(3);
    p.text(info.amount_in_words, { size: S.small });
  }
  if (info.savings && Number(info.savings) > 0) {
    p.gap(4);
    p.text(tr('You saved {amount}', { amount: money(info.savings) }),
           { size: S.body, weight: 'bold', align: 'center' });
  }

  /* ---- the tax summary an accountant needs ---- */
  if (Array.isArray(info.hsn_summary) && info.hsn_summary.length && !narrow) {
    p.rule();
    p.cols([[tr('HSN'), COL.name, 'left'], [tr('Rate'), COL.qty, 'right'],
            [tr('Taxable'), COL.rate, 'right'], [tr('Tax'), COL.amount, 'right']],
           { size: S.small, weight: 'bold' });
    for (const h of info.hsn_summary) {
      /* Prefer the split the server worked out. Fall back to the rate only
         when it is absent, rather than printing a zero that looks wrong. */
      const split = (Number(h.cgst) || 0) + (Number(h.sgst) || 0) + (Number(h.igst) || 0);
      const tax = split || Math.round(Number(h.taxable) * Number(h.rate)) / 100;
      p.cols([[h.hsn_code || '-', COL.name, 'left'],
              [`${Number(h.rate) || 0}%`, COL.qty, 'right'],
              [money(h.taxable), COL.rate, 'right'],
              [money(tax), COL.amount, 'right']], { size: S.small });
    }
  }

  if (info.terms) { p.rule(); p.text(info.terms, { size: S.small }); }
  p.gap(6);
  if (info.upi_id) {
    p.text(tr('Pay by UPI: {id}', { id: info.upi_id }), { size: S.small, align: 'center' });
  }
  p.text(info.footer_note || tr('Thank you'), { size: S.small, align: 'center' });

  return p.finish();
}

function str(v) { return v === undefined || v === null ? '' : String(v); }

/** A kitchen ticket: big, plain and readable across a hot kitchen. */
export function kotCanvas(kot, size = '80mm') {
  const width = dotsFor(size);
  const small = width <= 384;
  const S = small ? { h: 30, b: 24, s: 18 } : { h: 38, b: 28, s: 20 };
  const p = sheet(width);
  const items = parseItems(kot.items_json || kot.items);

  p.text(kot.station || 'KITCHEN', { size: S.h, weight: 'bold', align: 'center' });
  p.rule('solid');
  p.row(tr('KOT'), kot.kot_no || '', { size: S.b, weight: 'bold' });
  if (kot.order_token) {
    p.text(tr('Token {token}', { token: kot.order_token }),
           { size: S.h, weight: 'bold', align: 'center' });
  }
  p.row(kot.table_name ? tr('Table') : tr('Order'),
        kot.table_name || orderTypeLabel(kot.order_type), { size: S.b, weight: 'bold' });
  if (Number(kot.kot_round) > 1) p.row(tr('Round'), kot.kot_round, { size: S.s });
  if (kot.waiter_name) p.row(tr('Waiter'), kot.waiter_name, { size: S.s });
  if (Number(kot.guest_count) > 0) p.row(tr('Guests'), kot.guest_count, { size: S.s });
  p.row(tr('Time'), String(kot.placed_at || '').slice(11, 16), { size: S.s });
  if (kot.delivery_address) p.text(tr('Deliver to') + ': ' + kot.delivery_address, { size: S.s });
  p.rule();

  for (const item of items) {
    p.row(`${trimNum(item.qty)} x ${item.name}`, '', { size: S.b, weight: 'bold' });
    if (item.variant) p.text('   ' + item.variant, { size: S.s });
    for (const addon of item.addons || []) {
      p.text('   + ' + (addon.name || addon), { size: S.s });
    }
    if (item.notes) p.text('   ** ' + item.notes, { size: S.s, weight: 'bold' });
  }

  if (kot.notes) { p.rule(); p.text(tr('Note') + ': ' + kot.notes, { size: S.b, weight: 'bold' }); }
  return p.finish();
}

/** A parking ticket. */
export function parkingCanvas(ticket, size = '80mm') {
  const width = dotsFor(size);
  const S = width <= 384 ? { h: 28, b: 21, s: 17 } : { h: 34, b: 24, s: 19 };
  const p = sheet(width);

  p.text(ticket.business_name || tr('Parking'), { size: S.b, weight: 'bold', align: 'center' });
  p.rule('solid');
  p.text(ticket.ticket_no || '', { size: S.h, weight: 'bold', align: 'center' });
  p.rule();
  p.row(tr('Vehicle'), ticket.vehicle_no || '', { size: S.b, weight: 'bold' });
  p.row(tr('Type'), ticket.category_name || ticket.category_code || '', { size: S.s });
  p.row(tr('In'), String(ticket.entry_at || '').replace('T', ' ').slice(0, 16), { size: S.s });
  if (ticket.rate_note) p.text(ticket.rate_note, { size: S.s });
  p.gap(6);
  p.text(tr('Keep this ticket safe. A lost ticket may carry a fine.'),
         { size: S.s, align: 'center' });
  return p.finish();
}

function parseItems(raw) {
  if (Array.isArray(raw)) return raw;
  try { return JSON.parse(raw || '[]') || []; } catch (err) { return []; }
}

function trimNum(value) {
  const n = Number(value) || 0;
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
}

function orderTypeLabel(key) {
  const map = {
    DINE_IN: tr('Dine-in'), TAKEAWAY: tr('Takeaway'),
    DELIVERY: tr('Delivery'), COUNTER: tr('Counter')
  };
  return map[String(key || '').toUpperCase()] || String(key || '');
}

export default { billCanvas, kotCanvas, parkingCanvas };
