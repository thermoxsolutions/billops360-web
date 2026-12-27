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
import { encode as qrEncode, upiUri } from './qr.js';
import { money, fmtDate, hsnRows } from './core.js';
import { t as tr } from './i18n.js';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * What goes in the Amount column of an item row.
 *
 * The stored line_total carries the tax, because that is what the bill's
 * ledger needs. On paper, next to a tax-exclusive Rate, it makes the row
 * fail the sum a customer does in their head: three pens at 8.00 printed
 * as 25.20. So a row whose rate excludes tax shows the taxable value, and
 * the tax appears once, lower down, where it belongs.
 */
function lineAmount(item) {
  const qty = Number(item.qty) || 0;
  const rate = Number(item.rate) || 0;
  if (qty > 0 && rate > 0) return round2(qty * rate);
  /* Only when the row has no arithmetic of its own to show. */
  const taxable = Number(item.taxable_value);
  if (Number.isFinite(taxable) && taxable > 0) return taxable;
  return Number(item.line_total) || 0;
}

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

    /**
     * One line, several columns. Each column is [text, xRight or xLeft,
     * align]. This is what turns an item list into something the eye can
     * scan down: every amount sits in the same place.
     */
    /**
     * One line, several columns, and the left cell may wrap.
     *
     * A shop's item names are not short: "Paneer Butter Masala (Half)" is
     * normal. Cutting it to fit was wrong -- a customer checking the bill
     * has to be able to read what they bought -- so a name too wide for
     * its column continues on the next line and the amount stays on the
     * first, where the eye looks for it.
     */
    cols(cells, { size = 20, weight = WEIGHT, wrapAt = -1 } = {}) {
      api.font(size, weight);
      const lineHeight = Math.round(size * LEADING);

      let extra = [];
      let wrapX = 0;
      if (wrapAt >= 0 && cells[wrapAt]) {
        const [text, x] = cells[wrapAt];
        wrapX = x;
        /* The name may run up to where the next column's own writing starts,
           less a gap so the two never touch. A figure set to the right
           begins well before the edge it is set against. */
        const next = cells.reduce((min, c) => (c[1] > x
          ? Math.min(min, c[1] - (c[2] === 'right' ? ctx.measureText(String(c[0])).width : 0))
          : min), width - pad);
        const room = Math.max(40, next - x - 14);
        const lines = wrap(ctx, String(text === undefined ? '' : text), room);
        if (lines.length > 1) {
          cells = cells.map((c, i) => (i === wrapAt ? [lines[0], c[1], c[2]] : c));
          extra = lines.slice(1);
        }
      }

      grow(lineHeight + 2);
      const said = [];
      for (const [text, x, align] of cells) {
        const str = String(text === undefined || text === null ? '' : text);
        if (!str) continue;
        if (align === 'right') {
          ctx.fillText(str, x - ctx.measureText(str).width, y);
        } else {
          ctx.fillText(str, x, y);
        }
        said.push(str);
      }
      api.transcript.push(said.join('  '));
      y += lineHeight;

      for (const extraLine of extra) {
        grow(lineHeight + 2);
        api.font(size, weight);
        ctx.fillText(extraLine, wrapX, y);
        api.transcript.push(extraLine);
        y += lineHeight;
      }
    },

    /* A square block of modules, centred. Drawn as filled rectangles
       rather than a scaled image so every module lands on a whole printer
       dot - a half-dot edge is what makes a printed QR refuse to scan. */
    matrix(rows, target) {
      const n = rows.length;
      const room = width - pad * 2;
      const scale = Math.max(1, Math.floor(Math.min(target || room, room) / (n + 8)));
      const side = (n + 8) * scale;
      const left = Math.round((width - side) / 2);
      grow(side + 8);
      ctx.fillStyle = '#fff';
      ctx.fillRect(left, y, side, side);
      ctx.fillStyle = '#000';
      for (let r = 0; r < n; r += 1) {
        for (let c = 0; c < n; c += 1) {
          if (!rows[r][c]) continue;
          ctx.fillRect(left + (c + 4) * scale, y + (r + 4) * scale, scale, scale);
        }
      }
      y += side + 8;
      return side;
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

/**
 * A customer bill. `result` is what bill_create returned, so this draws
 * from the same numbers the server computed rather than recalculating.
 */
export function billCanvas(result, size = '80mm', opts = {}) {
  const width = dotsFor(size);
  const narrow = width <= 384;
  /* Thermal print is grey, not black, and it is read at arm's length
     across a counter by people who are not looking for it. These are the
     sizes a shop can actually read; the old ones were set to fit the most
     on a roll, which is the wrong thing to optimise for. The shop can
     raise them further per device, because eyesight and printers differ
     more than any default can cover. */
  const scale = Number(opts.scale) > 0 ? Number(opts.scale) : 1;
  const px = (n) => Math.round(n * scale);
  const S = narrow ? { title: px(30), big: px(26), body: px(22), small: px(18) }
                   : { title: px(38), big: px(32), body: px(26), small: px(21) };
  const p = sheet(width);
  const bill = result.bill || {};
  const info = result.print || {};
  const biz = info.business || {};
  const items = result.items || [];
  const pad = Math.round(width * 0.03);

  /**
   * Columns are laid out from the right, because the amount must always
   * sit on the paper edge and everything else gives way to it. Which
   * optional columns appear is the shop's choice, but paper width has the
   * final say: a 58 mm roll cannot hold six columns legibly, so the
   * optional ones fold into a line under the item instead of being
   * squeezed into something nobody can read.
   */
  const want = (info.columns || {});
  /* Which columns a previous pass had to give up on. Kept apart from what
     the shop asked for: a column that will not fit still has to print
     under the item, and conflating the two once made an MRP the shop had
     switched on disappear from the bill altogether. */
  const folded = (info.folded_columns || {});
  const cols = {
    sno: want.sno !== false,
    mrp: !narrow && want.mrp === true && !folded.mrp,
    discount: !narrow && want.discount === true && !folded.discount,
    rate: !narrow                     /* 58 mm has no room; it folds below */
  };

  const COL = {};
  /* The money columns are sized to the widest figure this bill actually
     prints, not to a worst case. A shop billing in tens gets narrow
     columns and room for every optional column; one billing in lakhs gets
     wide ones and folds the optional columns under the line instead. */
  let widest = 0;
  for (const it of items) {
    for (const v of [it.rate, it.mrp, it.discount_amount, it.line_total]) {
      if (Number(v) > 0) widest = Math.max(widest, p.measure(money(v), S.body));
    }
  }
  const totalText = money(bill.net_amount || bill.total || 0);
  widest = Math.max(widest, p.measure(totalText, S.body));
  const moneyW = Math.min(narrow ? 100 : 116,
                          Math.max(narrow ? 70 : 78, Math.ceil(widest) + 14));
  const W = narrow ? { money: moneyW, qty: 44, sno: 26 }
                   : { money: moneyW, qty: 54, sno: 32 };
  let edge = width - pad;
  COL.amount = edge;                         edge -= W.money;
  if (cols.discount) { COL.discount = edge;  edge -= W.money; }
  if (cols.mrp)      { COL.mrp = edge;       edge -= W.money; }
  if (cols.rate)     { COL.rate = edge;      edge -= W.money; }
  COL.qty = edge;                            edge -= W.qty;
  COL.sno = pad;
  COL.name = pad + (cols.sno ? W.sno : 0);

  /* The name column is what is left. If the shop has turned on so many
     columns that nothing sensible remains, drop the ones that fold
     gracefully rather than printing an unreadable sliver. */
  if ((cols.mrp || cols.discount)
      && COL.qty - W.qty - COL.name < (narrow ? 90 : 150)) {
    /* Drop one optional column and lay the whole bill out again. Dropping
       both at once would throw away a column that would have fitted. */
    const giveUp = Object.assign({}, folded);
    if (cols.mrp) giveUp.mrp = true; else giveUp.discount = true;
    return billCanvas(Object.assign({}, result, {
      print: Object.assign({}, info, { folded_columns: giveUp })
    }), size, opts);
  }

  /* ---- who ---- */
  p.text(biz.name || 'TX360', { size: S.title, weight: 'bold', align: 'center' });
  const where = [biz.address, biz.city].filter(Boolean).join(', ');
  if (where) p.text(where, { size: S.small, align: 'center' });
  const reach = [biz.mobile, biz.email].filter(Boolean).join('  |  ');
  if (reach) p.text(reach, { size: S.small, align: 'center' });
  const ids = [biz.gstin ? 'GSTIN ' + biz.gstin : '',
               biz.fssai_no ? 'FSSAI ' + biz.fssai_no : ''].filter(Boolean).join('   ');
  if (ids) p.text(ids, { size: S.small, align: 'center' });
  if (info.copy_label) p.text(info.copy_label, { size: S.small, align: 'center' });
  if (info.doc_title) p.text(tr(info.doc_title), { size: S.big, weight: 'bold', align: 'center' });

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

  if (info.against) p.text(tr('Against bill {no}', { no: info.against }), { size: S.small });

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
  const head = [];
  if (cols.sno) head.push([tr('#'), COL.sno, 'left']);
  head.push([tr('Item'), COL.name, 'left']);
  head.push([tr('Qty'), COL.qty, 'right']);
  if (cols.rate) head.push([tr('Rate'), COL.rate, 'right']);
  if (cols.mrp) head.push([tr('MRP'), COL.mrp, 'right']);
  if (cols.discount) head.push([tr('Disc'), COL.discount, 'right']);
  head.push([tr('Amount'), COL.amount, 'right']);
  p.cols(head, { size: S.small, weight: 'bold' });
  p.rule();

  const indent = cols.sno ? (narrow ? 34 : 42) : 0;
  let sno = 0;
  for (const item of items) {
    sno++;
    const line = [];
    if (cols.sno) line.push([String(sno), COL.sno, 'left']);
    line.push([item.name, COL.name, 'left']);
    line.push([trimNum(item.qty), COL.qty, 'right']);
    if (cols.rate) line.push([money(item.rate), COL.rate, 'right']);
    if (cols.mrp) {
      line.push([Number(item.mrp) > 0 ? money(item.mrp) : '\u2013', COL.mrp, 'right']);
    }
    if (cols.discount) {
      line.push([Number(item.discount_amount) > 0 ? money(item.discount_amount) : '\u2013',
                 COL.discount, 'right']);
    }
    /* Rate times Qty is Amount. Always, with nothing taken off it.
       A customer at the counter multiplies those two numbers in their
       head, and a row that does not match is a row they argue about -
       so a discount lowering the Amount, or tax raising it, both have to
       happen further down the bill where they are labelled, not silently
       inside this column. The totals block reconciles it. */
    line.push([money(lineAmount(item)), COL.amount, 'right']);
    p.cols(line, { size: S.body, wrapAt: cols.sno ? 1 : 0 });

    /* Whatever did not get a column of its own goes underneath, indented
       under the name so it reads as belonging to that item. */
    const under = [];
    if (!cols.rate) under.push(`@ ${money(item.rate)}`);
    if (!cols.mrp && want.mrp === true && Number(item.mrp) > 0) {
      under.push(`${tr('MRP')} ${money(item.mrp)}`);
    }
    /* A discount that was actually given always prints, whether or not the
       shop asked for a discount column. The customer has to be able to see
       what they were taken off. */
    if (!cols.discount && Number(item.discount_amount) > 0) {
      under.push(`${tr('less')} ${money(item.discount_amount)}`);
    }
    if (item.variant) under.push(item.variant);
    if (want.hsn !== false && item.hsn_code) under.push('HSN ' + item.hsn_code);
    if (under.length) {
      p.text(under.join('  \u00B7  '), { size: S.small, indent: indent + 10 });
    }
  }

  /* ---- what it comes to ---- */
  p.rule();
  const totalRow = (label, value, opts) =>
    p.cols([[label, pad, 'left'], [value, COL.amount, 'right']],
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
  /* What the customer actually handed over, not what was applied to the
     bill. "Cash 25.00 / Change 75.00" on a 25 rupee bill reads as though
     they were given back three times what they paid; "Cash received
     100.00 / Change 75.00" is the same arithmetic and is what a till
     slip is expected to say. */
  const change = Number(bill.change_returned) || 0;
  const cash = Number(bill.paid_cash) || 0;
  const paid = [
    [change > 0 ? tr('Cash received') : tr('Cash'), change > 0 ? cash + change : cash],
    [tr('UPI'), bill.paid_upi],
    [tr('Card'), bill.paid_card], [tr('Credit'), bill.paid_credit]
  ].filter(([, v]) => Number(v) > 0);
  for (const [label, value] of paid) totalRow(label, money(value), { size: S.small });
  if (change > 0) {
    totalRow(tr('Change returned'), money(change), { size: S.small });
  }

  if (info.reason) p.text(tr('Reason') + ': ' + info.reason, { size: S.small });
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
  const hsn = hsnRows(bill, info.hsn_summary);
  if (hsn.length && !narrow) {
    p.rule();
    p.cols([[tr('HSN'), pad, 'left'], [tr('Rate'), COL.qty, 'right'],
            [tr('Taxable'), COL.rate || COL.qty, 'right'], [tr('Tax'), COL.amount, 'right']],
           { size: S.small, weight: 'bold' });
    for (const h of hsn) {
      /* The server sends gst_rate / taxable_value / cgst_amount. Reading
         shorter names here printed a GST table of 0% and zero rupees on
         every bill, under a total that plainly had tax in it - the one
         part of the receipt an auditor reads. Both spellings are accepted
         so an older queued bill still prints correctly. */
      const rate = Number(h.gst_rate !== undefined ? h.gst_rate : h.rate) || 0;
      const taxable = Number(h.taxable_value !== undefined ? h.taxable_value
                                                           : h.taxable) || 0;
      const part = (k) => Number(h[k + '_amount'] !== undefined ? h[k + '_amount'] : h[k]) || 0;
      const split = part('cgst') + part('sgst') + part('igst') + part('cess');
      const tax = split || round2(taxable * rate / 100);
      p.cols([[h.hsn_code || '-', pad, 'left'],
              [`${rate}%`, COL.qty, 'right'],
              [money(taxable), COL.rate || COL.qty, 'right'],
              [money(tax), COL.amount, 'right']], { size: S.small });
    }
  }

  if (info.terms) { p.rule(); p.text(info.terms, { size: S.small }); }
  p.gap(6);
  if (info.upi_id && !info.against) {
    /* The code carries the exact amount, so a customer paying from the
       printed bill cannot key in the wrong figure. */
    if (info.show_upi_qr && Number(result.bill.net_amount) > 0) {
      try {
        const uri = upiUri({
          upiId: info.upi_id, payeeName: biz.legal_name || biz.name,
          amount: Number(result.bill.net_amount), note: str(result.bill.invoice_no)
        });
        p.text(tr('Scan to pay'), { size: S.small, align: 'center' });
        p.matrix(qrEncode(uri), Math.round(width * 0.62));
      } catch (err) { /* a malformed UPI ID just prints as text below */ }
    }
    p.text(tr('Pay by UPI: {id}', { id: info.upi_id }), { size: S.small, align: 'center' });
  }
  p.text(info.footer_note || tr('Thank you'), { size: S.small, align: 'center' });

  return p.finish();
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
