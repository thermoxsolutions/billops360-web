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
import { money } from './core.js';
import { t as tr } from './i18n.js';
import { layoutBill, linesOf } from './bill-layout.js';

const FONT = '"Noto Sans", "Noto Sans Devanagari", system-ui, sans-serif';

/* Thermal heads are not screens.
 *
 * A head burns a dot or it does not - there is no grey - so the canvas is
 * reduced to black and white at a threshold, and every anti-aliased edge
 * falls on one side of it. At normal weight the thin parts of a letter
 * are about one dot wide at this size, and the threshold eats them: what
 * comes off the roll is broken, faint, and hard to read across a counter
 * even though it looked perfect on screen. Medium weight puts two dots
 * in every stem, which survives. */
const WEIGHT = '500';

/* Thermal paper is the scarce thing here. A receipt that runs to a foot of
   roll for three items is both expensive and hard to read: the eye has to
   travel too far between an item and its amount. Tight leading and real
   columns fix both. */
const LEADING = 1.18;

/** A tiny layout cursor: it knows where the next line goes. */
export function sheet(width) {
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

    font(size, weight = WEIGHT) {
      currentFont = `${weight} ${size}px ${FONT}`;
      ctx.font = currentFont;
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#000';
      return size;
    },

    /* How wide a piece of text would actually be. Used to size the money
       columns to the figures a shop really prints: a tea stall billing in
       tens does not need the column width a jeweller does, and that spare
       width is what lets the optional columns fit. */
    measure(text, size, weight = WEIGHT) {
      const was = ctx.font;
      api.font(size, weight);
      const w = ctx.measureText(String(text === undefined ? '' : text)).width;
      ctx.font = was;
      return w;
    },

    /** One line, wrapped at the paper edge, returned height used. */
    /* Everything drawn, in reading order, so a test can check what the
       paper will say. Three separate wrong figures once reached a real
       customer's receipt because nothing could read one back. */
    transcript: [],

    text(value, { size = 22, weight = WEIGHT, align = 'left', indent = 0 } = {}) {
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
        api.transcript.push(lineText);
        y += lineHeight;
      }
      return lines.length * lineHeight;
    },

    /** Label on the left, value hard right, on one line. */
    row(left, right, { size = 22, weight = WEIGHT } = {}) {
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
      api.transcript.push(rightStr ? leftStr + '  ' + rightStr : leftStr);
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
      out.receiptText = api.transcript.join('\n');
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

/* The face a thermal printer has in its own ROM is a plain, even one. This
   is the nearest thing a phone or a computer carries. */
const ROLL_FONT = 'Consolas, "Roboto Mono", "Droid Sans Mono", "DejaVu Sans Mono", Menlo, "Courier New", monospace';
const ROW = 30;                        /* a line on the roll: 24 dots of letter, 6 of air */
const PLAIN = /^[\x20-\x7e\u00a0-\u00ff\u2010-\u2026]*$/;

/**
 * Rows from bill-layout.js as dots, on the same grid the printer uses.
 *
 * Each character goes in its own cell, so a column that lines up here
 * lines up on the roll. A script the printer has no letters for is set as
 * whole words in a face that has them, in the room the layout gave it.
 */
export function rollFromLayout(layout) {
  const width = dotsFor(layout.size);
  const pad = Math.round(width * 0.03);
  const cell = (width - pad * 2) / layout.cols;
  const qrScale = layout.cols >= 48 ? 5 : 4;
  const heightOf = (row) => (row.matrix ? (row.matrix.length + 8) * qrScale : row.tall ? ROW + 24 : ROW);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 12 + layout.rows.reduce((h, r) => h + heightOf(r), 0) + 12;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'middle';

  const letters = (value, x, y, room, look) => {
    const across = cell * (look.wide ? 2 : 1);
    const down = look.tall ? 2 : 1;
    ctx.save();
    ctx.translate(x, y);
    if (PLAIN.test(value)) {
      ctx.font = `${look.bold ? 800 : 600} 22px ${ROLL_FONT}`;
      const natural = ctx.measureText('0').width || 12;
      ctx.scale(across / natural, down);
      ctx.textAlign = 'center';
      Array.from(value).forEach((ch, i) => { if (ch !== ' ') ctx.fillText(ch, (i + 0.5) * natural, 13); });
    } else {
      ctx.font = `${look.bold ? 700 : 600} 21px ${FONT}`;
      ctx.textAlign = 'left';
      const natural = ctx.measureText(value).width || 1;
      const fit = Math.min(1, room / (natural * (look.wide ? 1.5 : 1)));
      ctx.scale(fit * (look.wide ? 1.5 : 1), look.tall ? 1.6 : 1);
      ctx.fillText(value, 0, look.tall ? 16 : 13);
    }
    ctx.restore();
  };
  const spanOf = (value, look) => {
    if (PLAIN.test(value)) return value.length * cell * (look.wide ? 2 : 1);
    ctx.font = `${look.bold ? 700 : 600} 21px ${FONT}`;
    return ctx.measureText(value).width * (look.wide ? 1.5 : 1);
  };

  let y = 12;
  for (const row of layout.rows) {
    if (row.matrix) {
      const n = row.matrix.length;
      const x0 = Math.round((width - n * qrScale) / 2);
      row.matrix.forEach((line, r) => {
        for (let c = 0; c < n; c += 1) {
          if (line[c]) ctx.fillRect(x0 + c * qrScale, y + (r + 4) * qrScale, qrScale, qrScale);
        }
      });
    } else {
      for (const c of row.cells) {
        if (!c.t) continue;
        const unit = cell * (row.wide ? 2 : 1);
        const room = c.w * unit;
        const span = Math.min(room, spanOf(c.t, row));
        const x = pad + c.at * unit + (c.to === 'r' ? room - span : c.to === 'c' ? (room - span) / 2 : 0);
        letters(c.t, x, y, room, row);
      }
    }
    y += heightOf(row);
  }
  /* So a test, and a person reading a screen aloud, can say what is on it. */
  canvas.receiptText = linesOf(layout).join('\n');
  return canvas;
}

/**
 * A customer bill, as dots: the same rows the printer is sent as
 * characters. `say` is given where the words may be in the shop's own
 * language.
 */
export function billCanvas(result, size = '80mm', opts = {}) {
  return rollFromLayout(layoutBill(result, size,
    { design: opts.design, scale: opts.scale, say: opts.say }));
}

function str(v) { return v === undefined || v === null ? '' : String(v); }

/** A kitchen ticket: big, plain and readable across a hot kitchen. */
export function kotCanvas(kot, size = '80mm', opts = {}) {
  const width = dotsFor(size);
  const small = width <= 384;
  /* A kitchen ticket is read at a glance, from further away than a bill,
     often in bad light. It can afford to be the biggest thing we print. */
  const S = small ? { h: 34, b: 28, s: 20 } : { h: 44, b: 34, s: 23 };
  const p = sheet(width);
  const items = parseItems(kot.items_json || kot.items);

  if (opts.cancelled) p.text(tr('CANCELLED'), { size: S.h, weight: 'bold', align: 'center' });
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
  if (kot.customer_name) p.row(tr('Customer'), kot.customer_name, { size: S.s });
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
    /* The server calls an item's instruction `note`. Two of the three
       KOT templates asked for `notes`, so "no onion" reached the
       kitchen on a thermal printer and nowhere else. Both names are
       read now, in case a caller builds its own ticket. */
    const itemNote = item.note || item.notes;
    if (itemNote) p.text('   ** ' + itemNote, { size: S.s, weight: 'bold' });
  }

  if (kot.notes) { p.rule(); p.text(tr('Note') + ': ' + kot.notes, { size: S.b, weight: 'bold' }); }
  if (opts.cancelled && kot.cancel_reason) {
    p.rule(); p.text(tr('Reason') + ': ' + kot.cancel_reason, { size: S.b, weight: 'bold' });
  }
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

/**
 * A bus ticket, drawn.
 *
 * This is the path a ticket takes when its stop names are in Devanagari,
 * which the printer's own font cannot set - so the whole slip is drawn
 * here and sent as a picture. Slower, and worth it: a passenger in
 * Shimla should not be handed a ticket that says SHIMLA ISBT because
 * the printer only knows Latin.
 */
export function busTicketCanvas(t, size = '80mm') {
  const width = dotsFor(size);
  const S = width <= 384 ? { h: 30, b: 21, s: 17 } : { h: 36, b: 24, s: 19 };
  const p = sheet(width);

  p.text(t.business_name || tr('Bus ticket'), { size: S.b, weight: 'bold', align: 'center' });
  if (t.address) p.text(t.address, { size: S.s, align: 'center' });
  p.rule('solid');

  p.row(tr('Ticket'), t.ticket_no || '', { size: S.s, weight: 'bold' });
  p.row(tr('Trip'), `${t.trip_no || ''}  ${t.depart_at || ''}`, { size: S.s });
  if (t.bus_reg_no) p.row(tr('Bus'), t.bus_reg_no, { size: S.s });
  if (t.issued_display) p.text(t.issued_display, { size: S.s });
  p.rule();

  /* The journey, large: this is the part held up at a stop. */
  p.text(`${t.from_stop || ''} \u2192 ${t.to_stop || ''}`,
         { size: S.h, weight: 'bold', align: 'center' });
  p.rule();

  if (t.seat_nos) p.row(tr('Seat'), t.seat_nos, { size: S.b, weight: 'bold' });
  if (t.passenger_name) p.row(tr('Name'), t.passenger_name, { size: S.s });

  for (const line of (t.lines || [])) {
    if (!line || !line.qty) continue;
    p.row(`${fareTypeLabel(line.fare_type)} \u00d7 ${line.qty}`,
          trimNum(line.amount), { size: S.s });
  }
  if (Number(t.discount) > 0) {
    p.row(tr('Discount'), '-' + trimNum(t.discount), { size: S.s });
  }
  p.rule();
  p.row(tr('Fare'), trimNum(t.total_fare), { size: S.b, weight: 'bold' });
  if (t.payment_mode) p.row(tr('Paid by'), t.payment_mode, { size: S.s });

  p.gap(6);
  if (t.conductor_name) {
    p.text(tr('Conductor: {name}', { name: t.conductor_name }), { size: S.s, align: 'center' });
  }
  p.text(tr('Keep this ticket until you get off.'), { size: S.s, align: 'center' });
  return p.finish();
}

function fareTypeLabel(key) {
  const map = {
    ADULT: tr('Adult'), CHILD: tr('Child'), SENIOR: tr('Senior'),
    STUDENT: tr('Student'), LUGGAGE: tr('Luggage')
  };
  return map[String(key || '').toUpperCase()] || String(key || '');
}

/** The same receipt, drawn, for a printer with no font for the names. */
export function paymentReceiptCanvas(r, size = '80mm') {
  const width = dotsFor(size);
  const S = width <= 384 ? { h: 30, b: 21, s: 17 } : { h: 36, b: 24, s: 19 };
  const p = sheet(width);
  const biz = r.business || {};

  p.text(biz.name || '', { size: S.b, weight: 'bold', align: 'center' });
  if (biz.address) p.text(biz.address, { size: S.s, align: 'center' });
  p.rule('solid');
  p.text(tr('PAYMENT RECEIPT'), { size: S.b, weight: 'bold', align: 'center' });
  p.rule('solid');

  p.row(tr('Receipt'), r.receipt_no || '', { size: S.s, weight: 'bold' });
  p.row(tr('From'), r.customer_name || '', { size: S.s });
  if (r.customer_mobile) p.row(tr('Mobile'), r.customer_mobile, { size: S.s });
  p.row(tr('Paid by'), r.mode || '', { size: S.s });
  p.rule();
  p.row(tr('RECEIVED'), trimNum(r.amount), { size: S.h, weight: 'bold' });
  p.rule();
  p.row(tr('Was owing'), trimNum(r.balance_before), { size: S.s });
  p.row(tr('Still owing'), trimNum(r.balance_after), { size: S.b, weight: 'bold' });
  p.gap(6);
  if (r.received_by) {
    p.text(tr('Received by {name}', { name: r.received_by }), { size: S.s, align: 'center' });
  }
  return p.finish();
}

export default { billCanvas, kotCanvas, parkingCanvas, busTicketCanvas,
                 paymentReceiptCanvas };
