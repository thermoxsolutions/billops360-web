/*************************************************************************
 * BillOps360 - print.js
 * -----------------------------------------------------------------------
 * Thermal receipt (58mm / 80mm) aur A4 GST invoice.
 *
 * Browser ka apna print dialog use hota hai - koi driver ya plugin nahi.
 * Receipt ek chhupi hui iframe mein banti hai taaki app ka layout na bigde
 * aur print sirf receipt ka ho.
 *************************************************************************/

import {
  qty as fmtQty, fmtDateTime, escapeHtml, prettyMobile, toastErr, toastOk
} from './core.js';
import { t as tr } from './i18n.js';
import { prefs, setPref } from './store.js';
import { CONFIG } from './config.js';
import { printCanvas, printBytes, printerPrefs, ensurePrinterSetup } from './printer.js';
import { printerFor, kindForStation, hasPrinters } from './printers.js';
import { billText, kotText, busTicketText } from './escpos-text.js';
import { billCanvas, kotCanvas, parkingCanvas, busTicketCanvas } from './receipt-canvas.js';

/* ======================================================================
 * Receipt HTML
 * ==================================================================== */

function line(ch = '-', width = 42) {
  return ch.repeat(width);
}

/* Exported so the suite can read what actually lands on the roll. The
   HSN block printed NA 0.00 0% 0.00 on every bill for want of matching
   field names, and nothing could have caught it from outside. */
export function receiptHtml(result, size) {
  const bill = result.bill || {};
  const items = result.items || [];
  const meta = result.print || {};
  const biz = meta.business || {};
  const tax = meta.tax_breakup || {};
  const narrow = size === '58mm';
  const width = narrow ? 32 : 42;

  const rows = items.map((it) => {
    const name = escapeHtml(it.name || '');
    const q = fmtQty(it.qty);
    const rate = Number(it.rate || 0).toFixed(2);
    const amt = Number(it.line_total !== undefined ? it.line_total
                 : (it.net_amount !== undefined ? it.net_amount : 0)).toFixed(2);
    return `<tr>
        <td colspan="3">${name}${it.hsn_code ? ` <span style="opacity:.6">[${escapeHtml(it.hsn_code)}]</span>` : ''}</td>
      </tr>
      <tr>
        <td style="padding-left:6px">${q} ${escapeHtml(it.unit || '')} &times; ${rate}</td>
        <td class="ta-r">${it.gst_rate ? Number(it.gst_rate) + '%' : ''}</td>
        <td class="ta-r">${amt}</td>
      </tr>`;
  }).join('');

  /* These names have to match what the server sends. They did not: the
     template asked for taxable, rate and tax while every bill carried
     taxable_value, gst_rate and cgst_amount / sgst_amount / igst_amount,
     so the HSN block on a GST invoice printed NA 0.00 0% 0.00 on every
     single bill. The shorter names are still read, in case a caller
     passes a summary it built itself. */
  const hsn = (meta.hsn_summary || []).map((h) => {
    const taxable = Number(h.taxable_value !== undefined ? h.taxable_value : h.taxable) || 0;
    const rate = Number(h.gst_rate !== undefined ? h.gst_rate : h.rate) || 0;
    const tax = h.tax !== undefined ? Number(h.tax) || 0
      : (Number(h.cgst_amount || h.cgst || 0) + Number(h.sgst_amount || h.sgst || 0)
         + Number(h.igst_amount || h.igst || 0) + Number(h.cess_amount || 0));
    return `<tr>
      <td>${escapeHtml(h.hsn_code || '-')}</td>
      <td class="ta-r">${taxable.toFixed(2)}</td>
      <td class="ta-r">${rate}%</td>
      <td class="ta-r">${tax.toFixed(2)}</td>
    </tr>`;
  }).join('');

  const payments = [];
  if (Number(bill.cash_amount)) payments.push(`Cash ${Number(bill.cash_amount).toFixed(2)}`);
  if (Number(bill.upi_amount)) payments.push(`UPI ${Number(bill.upi_amount).toFixed(2)}`);
  if (Number(bill.card_amount)) payments.push(`Card ${Number(bill.card_amount).toFixed(2)}`);
  if (Number(bill.credit_amount)) payments.push(`Udhaar ${Number(bill.credit_amount).toFixed(2)}`);
  if (Number(bill.change_amount)) payments.push(`Wapas ${Number(bill.change_amount).toFixed(2)}`);

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${escapeHtml(bill.invoice_no || bill.bill_no || 'Receipt')}</title>
<style>
  /* The roll's real width, not whatever paper the browser defaults to.
     With size:auto a thermal printer was handed an A4 page with a narrow
     column printed on part of it: the text came out small, off to one
     side, and a 3 inch roll looked wrong however it was fed. Naming the
     width makes the page the roll, and auto height lets a long bill run
     as far as it needs instead of breaking onto a second sheet.
     The margin belongs to the printer's own unprintable edge, so it is
     zero here and the padding below does the spacing. */
  @page { size: ${narrow ? '58mm' : '80mm'} auto; margin: 0; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 2mm ${narrow ? '2mm' : '3mm'};
    width: ${narrow ? '58mm' : '80mm'};
    font-family: ui-monospace, 'Courier New', monospace;
    font-size: ${narrow ? '10px' : '11.5px'};
    line-height: 1.35; color: #000; background: #fff;
  }
  .c { text-align: center; }
  .r { text-align: right; }
  .b { font-weight: 700; }
  .biz { font-size: ${narrow ? '13px' : '15px'}; font-weight: 700; }
  .rule { border-top: 1px dashed #000; margin: 3px 0; }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 0; font-size: inherit; vertical-align: top; }
  th { border-bottom: 1px solid #000; text-align: left; font-size: ${narrow ? '9px' : '10px'}; }
  .ta-r { text-align: right; }
  .grand { font-size: ${narrow ? '12px' : '14px'}; font-weight: 700; }
  .foot { margin-top: 5px; font-size: ${narrow ? '8.5px' : '9.5px'}; text-align: center; }
  .kv { display: flex; justify-content: space-between; gap: 6px; }
</style></head>
<body>
  <div class="c">
    <div class="biz">${escapeHtml(biz.name || '')}</div>
    ${biz.legal_name && biz.legal_name !== biz.name ? `<div>${escapeHtml(biz.legal_name)}</div>` : ''}
    ${biz.address ? `<div>${escapeHtml(biz.address)}</div>` : ''}
    ${(biz.city || biz.pincode) ? `<div>${escapeHtml([biz.city, biz.pincode].filter(Boolean).join(' - '))}</div>` : ''}
    ${biz.mobile ? `<div>Ph: ${escapeHtml(biz.mobile)}</div>` : ''}
    ${biz.gstin ? `<div>GSTIN: ${escapeHtml(biz.gstin)}</div>` : ''}
    ${biz.fssai_no ? `<div>FSSAI: ${escapeHtml(biz.fssai_no)}</div>` : ''}
  </div>
  <div class="rule"></div>
  <div class="c b">${biz.gstin ? 'TAX INVOICE' : 'BILL OF SUPPLY'}</div>
  <div class="rule"></div>
  <div class="kv"><span>No:</span><span class="b">${escapeHtml(bill.invoice_no || bill.bill_no || '')}</span></div>
  <div class="kv"><span>Date:</span><span>${escapeHtml(fmtDateTime(bill.created_at))}</span></div>
  ${bill.customer_name && bill.customer_name !== 'Walk-in'
    ? `<div class="kv"><span>Party:</span><span>${escapeHtml(bill.customer_name)}</span></div>` : ''}
  ${bill.customer_mobile
    ? `<div class="kv"><span>Mobile:</span><span>${escapeHtml(prettyMobile(bill.customer_mobile))}</span></div>` : ''}
  ${bill.customer_gstin
    ? `<div class="kv"><span>GSTIN:</span><span>${escapeHtml(bill.customer_gstin)}</span></div>` : ''}
  ${bill.table_name ? `<div class="kv"><span>Table:</span><span>${escapeHtml(bill.table_name)}</span></div>` : ''}
  <div class="rule"></div>
  <table>
    <thead><tr><th>Item</th><th class="ta-r">GST</th><th class="ta-r">Amt</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="rule"></div>
  <div class="kv"><span>Gross</span><span>${Number(bill.gross_amount || 0).toFixed(2)}</span></div>
  ${Number(bill.item_discount_total) || Number(bill.bill_discount_amount)
    ? `<div class="kv"><span>Discount</span><span>- ${(Number(bill.item_discount_total || 0) + Number(bill.bill_discount_amount || 0)).toFixed(2)}</span></div>` : ''}
  <div class="kv"><span>Taxable</span><span>${Number(tax.taxable || bill.taxable_amount || 0).toFixed(2)}</span></div>
  ${tax.is_interstate
    ? `<div class="kv"><span>IGST</span><span>${Number(tax.igst || 0).toFixed(2)}</span></div>`
    : `<div class="kv"><span>CGST</span><span>${Number(tax.cgst || 0).toFixed(2)}</span></div>
       <div class="kv"><span>SGST</span><span>${Number(tax.sgst || 0).toFixed(2)}</span></div>`}
  ${Number(tax.cess) ? `<div class="kv"><span>Cess</span><span>${Number(tax.cess).toFixed(2)}</span></div>` : ''}
  ${Number(bill.service_charge_amount) ? `<div class="kv"><span>Service charge</span><span>${Number(bill.service_charge_amount).toFixed(2)}</span></div>` : ''}
  ${Number(bill.packaging_charge) ? `<div class="kv"><span>Packaging</span><span>${Number(bill.packaging_charge).toFixed(2)}</span></div>` : ''}
  ${Number(bill.tip_amount) ? `<div class="kv"><span>Tip</span><span>${Number(bill.tip_amount).toFixed(2)}</span></div>` : ''}
  ${Number(bill.round_off) ? `<div class="kv"><span>Round off</span><span>${Number(bill.round_off).toFixed(2)}</span></div>` : ''}
  <div class="rule"></div>
  <div class="kv grand"><span>TOTAL</span><span>${Number(bill.net_amount || 0).toFixed(2)}</span></div>
  ${meta.amount_in_words ? `<div style="font-size:${narrow ? '8.5px' : '9.5px'}">${escapeHtml(meta.amount_in_words)}</div>` : ''}
  ${payments.length ? `<div class="rule"></div><div>${escapeHtml(payments.join('  |  '))}</div>` : ''}
  ${hsn ? `<div class="rule"></div>
    <div class="b" style="font-size:${narrow ? '9px' : '10px'}">HSN Summary</div>
    <table><thead><tr><th>HSN</th><th class="ta-r">Taxable</th><th class="ta-r">Rate</th><th class="ta-r">Tax</th></tr></thead>
    <tbody>${hsn}</tbody></table>` : ''}
  <div class="rule"></div>
  ${meta.terms ? `<div class="foot">${escapeHtml(meta.terms)}</div>` : ''}
  <div class="foot">${escapeHtml(meta.thank_you || tr('Thank you. Please come again.'))}</div>
  <div class="foot" style="opacity:.6">${escapeHtml(CONFIG.APP_NAME)}</div>
  <div style="height:8mm"></div>
</body></html>`;
}

/* ======================================================================
 * KOT ticket (kitchen)
 * ==================================================================== */

function kotHtml(kot, size) {
  const items = kot.items || [];
  const narrow = size === '58mm';
  const paper = narrow ? '58mm' : '80mm';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>KOT ${escapeHtml(kot.kot_no || '')}</title>
<style>
  /* The roll, named. A kitchen ticket went out on whatever the browser
     thought the paper was, same as the bill did. */
  @page { size: ${paper} auto; margin: 0; }
  body { margin:0; padding:2mm ${narrow ? '2mm' : '3mm'}; width:${paper};
         font-family: ui-monospace,'Courier New',monospace;
         font-size:13px; line-height:1.4; color:#000; }
  .c { text-align:center; } .b { font-weight:700; }
  .rule { border-top:1px dashed #000; margin:4px 0; }
  .big { font-size:17px; font-weight:700; }
  .kv { display:flex; justify-content:space-between; }
  .item { display:flex; gap:8px; padding:2px 0; font-size:15px; }
  .q { font-weight:700; min-width:28px; }
  .note { font-size:11px; padding-left:36px; }
</style></head><body>
  <div class="c big">KOT ${escapeHtml(kot.kot_no || '')}</div>
  <div class="c">${escapeHtml(kot.station || 'KITCHEN')}</div>
  <div class="rule"></div>
  <div class="kv"><span>Table</span><span class="b">${escapeHtml(kot.table_name || kot.order_type || '-')}</span></div>
  <div class="kv"><span>Time</span><span>${escapeHtml(fmtDateTime(kot.created_at))}</span></div>
  ${kot.waiter_name ? `<div class="kv"><span>Waiter</span><span>${escapeHtml(kot.waiter_name)}</span></div>` : ''}
  <div class="rule"></div>
  ${items.map((i) => `<div class="item"><span class="q">${fmtQty(i.qty)}</span><span>${escapeHtml(i.name)}</span></div>
    ${i.notes ? `<div class="note">** ${escapeHtml(i.notes)}</div>` : ''}`).join('')}
  <div class="rule"></div>
  ${kot.notes ? `<div class="note" style="padding-left:0">${escapeHtml(kot.notes)}</div>` : ''}
  <div style="height:8mm"></div>
</body></html>`;
}

/* ======================================================================
 * Parking ticket
 * ==================================================================== */

function busTicketHtml(t, size) {
  const mm = size === '58mm' ? '58mm' : '80mm';
  const rows = (t.lines || []).filter((l) => l && l.qty).map((l) =>
    `<div class="kv"><span>${escapeHtml(String(l.fare_type || '').toLowerCase())} &times; ${escapeHtml(String(l.qty))}</span>` +
    `<span>${Number(l.amount || 0).toFixed(2)}</span></div>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Ticket ${escapeHtml(t.ticket_no || '')}</title>
<style>
  @page { size: ${mm} auto; margin: 0; }
  body { margin:0; padding:2mm 3mm; width:${mm}; font-family: ui-monospace,'Courier New',monospace;
         font-size:12px; line-height:1.4; color:#000; }
  .c { text-align:center; } .b { font-weight:700; }
  .rule { border-top:1px dashed #000; margin:4px 0; }
  .journey { font-size:17px; font-weight:700; text-align:center; }
  .kv { display:flex; justify-content:space-between; }
  .grand { font-size:15px; font-weight:700; }
</style></head><body>
  <div class="c b" style="font-size:14px">${escapeHtml(t.business_name || '')}</div>
  ${t.address ? `<div class="c" style="font-size:10px">${escapeHtml(t.address)}</div>` : ''}
  <div class="rule"></div>
  <div class="kv"><span>Ticket</span><span class="b">${escapeHtml(t.ticket_no || '')}</span></div>
  <div class="kv"><span>Trip</span><span>${escapeHtml((t.trip_no || '') + '  ' + (t.depart_at || ''))}</span></div>
  ${t.bus_reg_no ? `<div class="kv"><span>Bus</span><span>${escapeHtml(t.bus_reg_no)}</span></div>` : ''}
  ${t.issued_display ? `<div style="font-size:10px">${escapeHtml(t.issued_display)}</div>` : ''}
  <div class="rule"></div>
  <div class="journey">${escapeHtml(t.from_stop || '')} &rarr; ${escapeHtml(t.to_stop || '')}</div>
  <div class="rule"></div>
  ${t.seat_nos ? `<div class="kv b"><span>Seat</span><span>${escapeHtml(t.seat_nos)}</span></div>` : ''}
  ${t.passenger_name ? `<div class="kv"><span>Name</span><span>${escapeHtml(t.passenger_name)}</span></div>` : ''}
  ${rows}
  ${Number(t.discount) > 0 ? `<div class="kv"><span>Discount</span><span>-${Number(t.discount).toFixed(2)}</span></div>` : ''}
  <div class="rule"></div>
  <div class="kv grand"><span>FARE</span><span>${Number(t.total_fare || 0).toFixed(2)}</span></div>
  ${t.payment_mode ? `<div class="kv"><span>Paid by</span><span>${escapeHtml(t.payment_mode)}</span></div>` : ''}
  <div class="rule"></div>
  ${t.conductor_name ? `<div class="c" style="font-size:10px">Conductor: ${escapeHtml(t.conductor_name)}</div>` : ''}
  <div class="c" style="font-size:9px">Keep this ticket until you get off.</div>
  <div style="height:8mm"></div>
</body></html>`;
}

function parkingHtml(ticket) {
  const p = ticket.print || {};
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Parking ${escapeHtml(ticket.ticket_no || '')}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  body { margin:0; padding:2mm 3mm; width:80mm; font-family: ui-monospace,'Courier New',monospace;
         font-size:12px; line-height:1.4; color:#000; }
  .c { text-align:center; } .b { font-weight:700; }
  .rule { border-top:1px dashed #000; margin:4px 0; }
  .veh { font-size:20px; font-weight:700; letter-spacing:2px; text-align:center; }
  .kv { display:flex; justify-content:space-between; }
  .grand { font-size:15px; font-weight:700; }
</style></head><body>
  <div class="c b" style="font-size:14px">${escapeHtml(p.business_name || '')}</div>
  <div class="c">PARKING ${escapeHtml(ticket.exit_at ? 'RECEIPT' : 'TICKET')}</div>
  <div class="rule"></div>
  <div class="veh">${escapeHtml(ticket.vehicle_no || '')}</div>
  <div class="rule"></div>
  <div class="kv"><span>Ticket</span><span class="b">${escapeHtml(ticket.ticket_no || '')}</span></div>
  <div class="kv"><span>Type</span><span>${escapeHtml(ticket.category_code || '')}</span></div>
  ${ticket.slot_no ? `<div class="kv"><span>Slot</span><span class="b">${escapeHtml(ticket.slot_no)}</span></div>` : ''}
  <div class="kv"><span>In</span><span>${escapeHtml(fmtDateTime(ticket.entry_at))}</span></div>
  ${ticket.exit_at ? `<div class="kv"><span>Out</span><span>${escapeHtml(fmtDateTime(ticket.exit_at))}</span></div>` : ''}
  ${ticket.duration_text ? `<div class="kv"><span>Duration</span><span>${escapeHtml(ticket.duration_text)}</span></div>` : ''}
  ${ticket.exit_at ? `<div class="rule"></div>
    <div class="kv grand"><span>TOTAL</span><span>${Number(ticket.net_amount || ticket.amount || 0).toFixed(2)}</span></div>` : ''}
  <div class="rule"></div>
  <div class="c" style="font-size:9px">Keep this ticket safe. A lost ticket may carry a fine.</div>
  <div style="height:8mm"></div>
</body></html>`;
}

/* ======================================================================
 * Printing
 * ==================================================================== */

function printHtml(html) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
  document.body.appendChild(frame);

  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  const fire = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch (err) {
      toastErr(tr('Could not open the print dialog. Use the browser\'s print (Ctrl+P) instead.'));
    }
    /* There is no reliable "dialog closed" event, so clean up later. */
    setTimeout(() => frame.remove(), 60000);
  };

  if (frame.contentWindow.document.readyState === 'complete') setTimeout(fire, 120);
  else frame.contentWindow.addEventListener('load', () => setTimeout(fire, 120));
}

/**
 * Everything printable now goes out as a bitmap drawn at the printer's own
 * resolution, so a Bluetooth printer, a POS device's built-in printer and
 * the browser dialog all produce the same receipt. The HTML versions above
 * remain the fallback for a browser with no canvas.
 */
function paperSize(size, result) {
  /* The width this device's printer actually takes wins. It is the one
     the shop was asked about and the one the paper is; the app-wide
     setting is the fallback for a device that was never set up. */
  return size
    || printerPrefs().width
    || prefs().print_width
    || ((result && result.print && result.print.default_size) === '58MM' ? '58mm' : '80mm');
}

/**
 * Whether this job is going to a thermal printer that speaks ESC/POS.
 *
 * The print dialog and the device's own printer take a picture, not
 * printer commands, so text mode is only worth reaching for on the
 * routes that drive the printer directly.
 */
function goesToThermal(printer) {
  const route = (printer && printer.route) || printerPrefs().route;
  return route === 'bluetooth' || route === 'btclassic'
    || route === 'usb' || route === 'network';
}

async function sendCanvas(makeCanvas, htmlFallback, opts = {}) {
  try {
    /* Characters first, a picture only when they will not do.
     *
     * A bill drawn as a bitmap is about 40 kB; over Bluetooth, which
     * carries twenty bytes a packet, that is two thousand packets and a
     * customer waiting two and a half seconds. The same bill as text is
     * around 1.5 kB, printed with the font in the printer's own ROM, and
     * the head starts on the first line while the rest is still
     * arriving. makeText returns null when the printer's character set
     * cannot carry the bill - a Hindi item name, most often - and then
     * the picture is drawn instead, correct and slower, rather than a
     * receipt full of question marks. */
    if (opts.makeText && goesToThermal(opts.printer)) {
      const text = opts.makeText();
      if (text) {
        const how = await printBytes(text, opts);
        if (how !== 'browser') toastOk(tr('Sent to the printer.'));
        return how;
      }
    }
    const canvas = makeCanvas();
    const how = await printCanvas(canvas, opts);
    if (how !== 'browser') toastOk(tr('Sent to the printer.'));
    return how;
  } catch (err) {
    /* A printer that is off, out of range or out of paper must not cost
       the shop the sale. Say what happened and fall back to the dialog. */
    toastErr(err.message || tr('The printer did not take the job.'));
    try { htmlFallback(); } catch (inner) { /* nothing more to try */ }
    return 'browser';
  }
}

/** Prints a customer bill. result = { bill, items, print } */
export async function openPrint(result, { size, drawer } = {}) {
  if (!result || !result.bill) return 'none';
  /* Settled before anything is drawn: the answer decides the width the
     receipt is rendered at, and rendering at 80 mm for a 58 mm roll is
     what made every printout come out shrunken and grey. */
  /* A shop that has set printers up in Settings has already answered
     these questions, printer by printer. */
  if (!hasPrinters()) await ensurePrinterSetup();

  /* One printer, resolved once, deciding both the width it is drawn at
     and the wire it goes down.
     The canvas used to be sized from one answer and the bytes sent using
     another, resolved separately a moment later. When the two disagreed
     - which they do as soon as a shop has more than one printer saved -
     an 80 mm roll was handed a 384 dot image and printed a 2 inch column
     down the middle of 3 inch paper. */
  const printer = hasPrinters() ? printerFor('BILL') : null;
  const chosen = (printer && printer.width ? printer.width : paperSize(size, result))
    === '58mm' ? '58mm' : '80mm';
  const scale = (printer && printer.text_scale) || printerPrefs().text_scale;
  return sendCanvas(
    () => billCanvas(result, chosen, { scale }),
    () => printHtml(receiptHtml(result, chosen)),
    { drawer: drawer === undefined ? Number(result.bill.paid_cash) > 0 : drawer,
      printer,
      makeText: () => billText(result, chosen, {
        cut: (printer || printerPrefs()).cut !== false,
        density: (printer || printerPrefs()).density,
        scale,
        drawer: drawer === undefined ? Number(result.bill.paid_cash) > 0 : drawer
      }) }
  );
}

/**
 * A kitchen ticket goes to the kitchen's printer, a bar ticket to the
 * bar's. That is the entire reason a shop buys a second printer, and
 * until now every job went to whatever this device was pointed at.
 */
export function printKot(kot) {
  if (!kot) return Promise.resolve('none');
  const printer = hasPrinters()
    ? printerFor(kindForStation(kot && kot.station)) : null;
  const chosen = (printer && printer.width) === '58mm' ? '58mm'
    : printer ? '80mm' : (paperSize(null, null) === '58mm' ? '58mm' : '80mm');
  return sendCanvas(
    () => kotCanvas(kot, chosen),
    () => printHtml(kotHtml(kot, chosen)),
    { drawer: false, printer,
      makeText: () => kotText(kot, chosen, {
        cut: (printer || printerPrefs()).cut !== false,
        density: (printer || printerPrefs()).density
      }) }
  );
}

/**
 * A bus ticket.
 *
 * Sent as characters wherever the printer can set them, which on a
 * conductor's handheld is the difference between a ticket in a fifth of
 * a second and one in six - and a queue of passengers behind. Where the
 * stop names are in a script the printer has no font for, the whole
 * slip is drawn instead.
 */
export function printBusTicket(ticket) {
  if (!ticket) return Promise.resolve('none');
  const printer = hasPrinters() ? printerFor('BILL') : null;
  const chosen = (printer && printer.width) === '58mm' ? '58mm'
    : printer ? '80mm' : (paperSize(null, null) === '58mm' ? '58mm' : '80mm');
  return sendCanvas(
    () => busTicketCanvas(ticket, chosen),
    () => printHtml(busTicketHtml(ticket, chosen)),
    { drawer: false, printer,
      makeText: () => busTicketText(ticket, chosen, {
        cut: (printer || printerPrefs()).cut !== false,
        density: (printer || printerPrefs()).density
      }) }
  );
}

export function printParkingTicket(ticket) {
  if (!ticket) return Promise.resolve('none');
  const chosen = paperSize(null, null) === '58mm' ? '58mm' : '80mm';
  return sendCanvas(
    () => parkingCanvas(ticket, chosen),
    () => printHtml(parkingHtml(ticket)),
    { drawer: false }
  );
}

/** Prints any DOM node on A4, which is what the reports want. */
export function printNode(node, title = 'Report') {
  const css = `
    @page { margin: 12mm; size: A4; }
    body { font-family: system-ui, sans-serif; font-size: 12px; color: #111; margin: 0; }
    h1,h2,h3 { margin: 0 0 8px; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0 16px; }
    th, td { border: 1px solid #bbb; padding: 5px 7px; text-align: left; }
    th { background: #f1f1f1; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; }
    .ta-r { text-align: right; }
    .stat { border: 1px solid #ddd; padding: 8px; display: inline-block; margin: 0 8px 8px 0; min-width: 130px; }
    .stat__label { font-size: 10px; text-transform: uppercase; color: #666; }
    .stat__value { font-size: 17px; font-weight: 700; }
    .empty, .btn, .tabs, .chip { display: none; }
  `;
  printHtml(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
    <style>${css}</style></head><body><h2>${escapeHtml(title)}</h2>${node.innerHTML}</body></html>`);
}

export function setPrintSize(size) {
  setPref('print_width', size === '58mm' ? '58mm' : '80mm');
}

export default { openPrint, printKot, printParkingTicket, printBusTicket,
                 printNode, setPrintSize, receiptHtml };
