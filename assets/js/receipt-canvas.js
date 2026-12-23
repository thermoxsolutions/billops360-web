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
      const lineHeight = Math.round(size * 1.32);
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
      const lineHeight = Math.round(size * 1.32);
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
  const small = width <= 384;
  const S = small ? { h: 26, b: 19, s: 17 } : { h: 32, b: 23, s: 20 };
  const p = sheet(width);
  const bill = result.bill || {};
  const info = result.print || {};
  const biz = info.business || {};
  const items = result.items || [];

  p.text(biz.name || 'BillOps360', { size: S.h, weight: 'bold', align: 'center' });
  if (biz.address) p.text(biz.address, { size: S.s, align: 'center' });
  const contact = [biz.mobile, biz.email].filter(Boolean).join('  ');
  if (contact) p.text(contact, { size: S.s, align: 'center' });
  if (biz.gstin) p.text('GSTIN: ' + biz.gstin, { size: S.s, align: 'center' });
  if (biz.fssai_no) p.text('FSSAI: ' + biz.fssai_no, { size: S.s, align: 'center' });
  if (info.copy_label) {
    p.gap(4);
    p.text(info.copy_label, { size: S.s, align: 'center' });
  }
  p.gap(6);
  p.rule('solid');

  p.row(tr('Bill'), bill.invoice_no || bill.bill_no || bill.bill_id, { size: S.b, weight: 'bold' });
  p.row(tr('Date'), `${fmtDate(bill.bill_date)} ${String(bill.bill_time || '').slice(0, 5)}`,
        { size: S.s });
  if (bill.order_token) {
    p.gap(4);
    p.text(tr('Token {token}', { token: bill.order_token }),
           { size: S.h, weight: 'bold', align: 'center' });
    p.gap(4);
  }
  if (bill.order_type) p.row(tr('Order'), orderTypeLabel(bill.order_type), { size: S.s });
  if (bill.table_name) p.row(tr('Table'), bill.table_name, { size: S.s });
  if (bill.customer_name) p.row(tr('Customer'), bill.customer_name, { size: S.s });
  if (bill.customer_mobile) p.row(tr('Mobile'), bill.customer_mobile, { size: S.s });
  if (bill.customer_gstin) p.row('GSTIN', bill.customer_gstin, { size: S.s });
  if (bill.delivery_address) {
    p.text(tr('Deliver to') + ': ' + bill.delivery_address, { size: S.s });
  }
  if (bill.user_name) p.row(tr('Billed by'), bill.user_name, { size: S.s });

  p.rule();
  for (const item of items) {
    p.text(item.name, { size: S.b, weight: 'bold' });
    const qty = `${trimNum(item.qty)} ${item.unit || ''}`.trim();
    const rate = money(item.rate);
    p.row(`   ${qty} x ${rate}`, money(item.line_total), { size: S.s });
    if (Number(item.discount_amount) > 0) {
      p.row('   ' + tr('Discount'), '-' + money(item.discount_amount), { size: S.s });
    }
  }
  p.rule();

  p.row(tr('Gross'), money(bill.gross_amount), { size: S.s });
  const discount = Number(bill.item_discount_total || 0) + Number(bill.bill_discount_amount || 0);
  if (discount > 0) p.row(tr('Discount'), '-' + money(discount), { size: S.s });
  p.row(tr('Taxable'), money(bill.taxable_amount), { size: S.s });
  if (Number(bill.cgst_amount) > 0) p.row('CGST', money(bill.cgst_amount), { size: S.s });
  if (Number(bill.sgst_amount) > 0) p.row('SGST', money(bill.sgst_amount), { size: S.s });
  if (Number(bill.igst_amount) > 0) p.row('IGST', money(bill.igst_amount), { size: S.s });
  if (Number(bill.cess_amount) > 0) p.row(tr('Cess'), money(bill.cess_amount), { size: S.s });
  if (Number(bill.service_charge_amount) > 0) {
    p.row(tr('Service charge'), money(bill.service_charge_amount), { size: S.s });
  }
  if (Number(bill.packaging_charge) > 0) {
    p.row(tr('Packaging'), money(bill.packaging_charge), { size: S.s });
  }
  if (Number(bill.delivery_charge) > 0) {
    p.row(tr('Delivery'), money(bill.delivery_charge), { size: S.s });
  }
  if (Number(bill.tip_amount) > 0) p.row(tr('Tip'), money(bill.tip_amount), { size: S.s });
  const roundOff = Number(bill.round_off) || 0;
  if (roundOff !== 0) p.row(tr('Round off'), money(roundOff), { size: S.s });

  p.rule('solid');
  p.row(tr('Total'), money(bill.net_amount), { size: S.h, weight: 'bold' });
  p.rule('solid');

  const paid = [
    [tr('Cash'), bill.paid_cash], [tr('UPI'), bill.paid_upi],
    [tr('Card'), bill.paid_card], [tr('Credit'), bill.paid_credit]
  ].filter(([, v]) => Number(v) > 0);
  for (const [label, value] of paid) p.row(label, money(value), { size: S.s });
  if (Number(bill.change_returned) > 0) {
    p.row(tr('Change returned'), money(bill.change_returned), { size: S.s });
  }

  if (info.amount_in_words) {
    p.gap(4);
    p.text(info.amount_in_words, { size: S.s });
  }
  if (info.savings && Number(info.savings) > 0) {
    p.gap(4);
    p.text(tr('You saved {amount}', { amount: money(info.savings) }),
           { size: S.b, weight: 'bold', align: 'center' });
  }

  if (Array.isArray(info.hsn_summary) && info.hsn_summary.length && !small) {
    p.rule();
    p.text(tr('HSN / SAC summary'), { size: S.s, weight: 'bold' });
    for (const h of info.hsn_summary) {
      p.row(`${h.hsn_code || '-'}  ${Number(h.rate) || 0}%`, money(h.taxable), { size: S.s });
    }
  }

  if (info.terms) { p.rule(); p.text(info.terms, { size: S.s }); }
  if (info.footer_note) { p.gap(6); p.text(info.footer_note, { size: S.s, align: 'center' }); }
  if (info.upi_id) {
    p.gap(6);
    p.text(tr('Pay by UPI: {id}', { id: info.upi_id }), { size: S.s, align: 'center' });
  }
  /* A shop that wrote its own sign-off does not need ours under it. */
  if (!info.footer_note) {
    p.gap(6);
    p.text(tr('Thank you'), { size: S.s, align: 'center' });
  }

  return p.finish();
}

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
