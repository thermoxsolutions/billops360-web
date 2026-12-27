/*************************************************************************
 * TX360 - print.js
 * -----------------------------------------------------------------------
 * Thermal receipt (58mm / 80mm) aur A4 GST invoice.
 *
 * Browser ka apna print dialog use hota hai - koi driver ya plugin nahi.
 * Receipt ek chhupi hui iframe mein banti hai taaki app ka layout na bigde
 * aur print sirf receipt ka ho.
 *************************************************************************/

import {
  qty as fmtQty, fmtDateTime, escapeHtml, prettyMobile, toast, toastErr, toastOk, isTouch, hsnRows
} from './core.js';
import { t as tr } from './i18n.js';
import { prefs, setPref } from './store.js';
import { CONFIG } from './config.js';
import {
  printCanvas, printBytes, printerPrefs, ensurePrinterSetup, printerSetupDone,
  printerTrouble, printPages
} from './printer.js';
import { fromNode, rollBytes, rollCanvas, a4Pages } from './papers.js';
import { printerFor, kindForStation, hasPrinters } from './printers.js';
import { billText, kotText, busTicketText, paymentReceiptText } from './escpos-text.js';
import {
  billCanvas, kotCanvas, parkingCanvas, busTicketCanvas, paymentReceiptCanvas
} from './receipt-canvas.js';
import { encode as qrEncode, upiUri, toSvg as qrSvg } from './qr.js';

/**
 * A payment QR the page can print, drawn as SVG.
 *
 * The bill prints through a hidden iframe, and a canvas inside one is
 * not reliably rasterised before the print dialog opens - a square of
 * blank paper where the code should be. Squares of SVG are part of the
 * document, so whatever the browser shows is what the printer gets.
 *
 * Returns '' rather than throwing: a bill that prints without its QR
 * beats a bill that does not print.
 */
function upiQrSvg(info, bill, px) {
  if (!info.show_upi_qr || !info.upi_id || !(Number(bill.net_amount) > 0)) return '';
  let matrix;
  try {
    matrix = qrEncode(upiUri({
      upiId: info.upi_id,
      payeeName: (info.business && (info.business.legal_name || info.business.name)) || '',
      amount: Number(bill.net_amount),
      note: String(bill.invoice_no || bill.bill_no || '')
    }));
  } catch (err) { return ''; }
  return qrSvg(matrix, px);
}

/* ======================================================================
 * How a bill looks
 *
 * Four designs, because a chemist and a cafe do not want the same slip
 * and neither of them wants to be told theirs is the only one. The
 * figures never change between them - only the paper does. A theme is
 * a handful of style choices and two structural ones, which is enough
 * to make four slips that look nothing alike without four templates
 * to keep in step.
 * ==================================================================== */

export const RECEIPT_THEMES = ['CLASSIC', 'COMPACT', 'DETAILED', 'ELEGANT'];

function themeOf(name) {
  const key = String(name || '').toUpperCase();
  const base = {
    /* A till roll is read in a hurry under bad light, so the default is
       a monospace face: the columns line up and the digits are even. */
    font: "ui-monospace, 'Courier New', monospace",
    rule: '1px dashed #000',
    gap: 3,
    pad: 2,
    headLetter: '0',
    headTransform: 'none',
    lineHeight: 1.35,
    perItemTax: true,
    showRates: true
  };
  if (key === 'COMPACT') {
    /* Every rule and every blank line is paper. A busy counter prints
       hundreds of these a day and the roll is a real cost. */
    return Object.assign({}, base, {
      rule: '1px solid #000', gap: 1, pad: 1, lineHeight: 1.18,
      perItemTax: false, showRates: false
    });
  }
  if (key === 'DETAILED') {
    /* For anyone who files returns off their own bills. The tax is
       shown against each line, the HSN summary is always there whether
       or not the shop is registered, and it is set formally - solid
       rules and a little more air - because this is the slip that gets
       stapled to something. */
    return Object.assign({}, base, {
      rule: '1px solid #000', gap: 4, pad: 3, lineHeight: 1.42,
      headTransform: 'uppercase', perItemTax: true
    });
  }
  if (key === 'ELEGANT') {
    /* A cafe or a salon hands this to a customer at the table. Set in
       the system's own face rather than a typewriter's, with the name
       spaced out and the rules faint. */
    return Object.assign({}, base, {
      font: "'Segoe UI', system-ui, -apple-system, sans-serif",
      rule: '1px solid #999', gap: 5, pad: 3, lineHeight: 1.45,
      headLetter: '1.5px', headTransform: 'uppercase', perItemTax: false
    });
  }
  return base;
}

/** The design the shop chose, unless this print asked for another. */
/**
 * Which design this bill prints in.
 *
 * The shop's own choice comes with the bill, and it wins: it is a
 * decision about how this business's bills look, so it has to hold on
 * the counter machine, the phone and the handheld alike. This used to
 * read a per-device preference first, so a shop that picked Elegant in
 * Settings watched Classic come off every roll.
 *
 * The device preference is still the answer when a bill is printed
 * with nothing from the server - a reprint from the offline queue -
 * and an explicit argument still beats both, which is what the preview
 * uses to show four designs of the same bill at once.
 */
function pickTheme(asked, result) {
  if (asked) return String(asked).toUpperCase();
  const fromBill = result && result.print && result.print.receipt_theme;
  if (fromBill) return String(fromBill).toUpperCase();
  const fromPrefs = prefs().receipt_theme;
  return String(fromPrefs || 'CLASSIC').toUpperCase();
}

/* ======================================================================
 * Receipt HTML
 * ==================================================================== */

function line(ch = '-', width = 42) {
  return ch.repeat(width);
}

/* Exported so the suite can read what actually lands on the roll. The
   HSN block printed NA 0.00 0% 0.00 on every bill for want of matching
   field names, and nothing could have caught it from outside. */
export function receiptHtml(result, size, themeName) {
  const bill = result.bill || {};
  const items = result.items || [];
  const meta = result.print || {};
  const biz = meta.business || {};
  const tax = meta.tax_breakup || {};
  const narrow = size === '58mm';
  const width = narrow ? 32 : 42;
  const T = themeOf(pickTheme(themeName, result));

  const rows = items.map((it) => {
    const name = escapeHtml(it.name || '');
    const q = fmtQty(it.qty);
    const rate = Number(it.rate || 0).toFixed(2);
    const amt = Number(it.line_total !== undefined ? it.line_total
                 : (it.net_amount !== undefined ? it.net_amount : 0)).toFixed(2);
    /* Compact puts the whole line on one row; the others give the name
       its own row so a long item name is never cut. */
    if (!T.perItemTax) {
      return `<tr>
        <td>${q}&times; ${name}</td>
        <td class="ta-r">${amt}</td>
      </tr>`;
    }
    return `<tr>
        <td colspan="3">${name}${it.hsn_code ? ` <span style="opacity:.6">[${escapeHtml(it.hsn_code)}]</span>` : ''}</td>
      </tr>
      <tr>
        <td style="padding-left:6px">${q} ${escapeHtml(it.unit || '')}${T.showRates ? ` &times; ${rate}` : ''}</td>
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
  const hsn = hsnRows(bill, meta.hsn_summary).map((h) => {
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
  /* The names the server uses. These read cash_amount and its like, which
     nothing has ever sent, so this version of the bill never said how it
     had been paid. */
  const change = Number(bill.change_returned) || 0;
  if (Number(bill.paid_cash)) payments.push(`Cash ${(Number(bill.paid_cash) + change).toFixed(2)}`);
  if (Number(bill.paid_upi)) payments.push(`UPI ${Number(bill.paid_upi).toFixed(2)}`);
  if (Number(bill.paid_card)) payments.push(`Card ${Number(bill.paid_card).toFixed(2)}`);
  if (Number(bill.paid_credit)) payments.push(`Khata ${Number(bill.paid_credit).toFixed(2)}`);
  if (change) payments.push(`Change ${change.toFixed(2)}`);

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
    margin: 0; padding: ${T.pad}mm ${narrow ? '2mm' : '3mm'};
    width: ${narrow ? '58mm' : '80mm'};
    font-family: ${T.font};
    font-size: ${narrow ? '10px' : '11.5px'};
    line-height: ${T.lineHeight}; color: #000; background: #fff;
  }
  .c { text-align: center; }
  .r { text-align: right; }
  .b { font-weight: 700; }
  .biz { font-size: ${narrow ? '13px' : '15px'}; font-weight: 700;
         letter-spacing: ${T.headLetter}; text-transform: ${T.headTransform}; }
  .rule { border-top: ${T.rule}; margin: ${T.gap}px 0; }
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
  <div class="c b">${escapeHtml(meta.doc_title || (biz.gstin ? 'TAX INVOICE' : 'BILL OF SUPPLY'))}</div>
  <div class="rule"></div>
  <div class="kv"><span>No:</span><span class="b">${escapeHtml(bill.invoice_no || bill.bill_no || '')}</span></div>
  ${meta.against ? `<div class="kv"><span>Against:</span><span>${escapeHtml(meta.against)}</span></div>` : ''}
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
    <thead><tr><th>Item</th>${T.perItemTax ? '<th class="ta-r">GST</th>' : ''}<th class="ta-r">Amt</th></tr></thead>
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
  ${Number(bill.delivery_charge) ? `<div class="kv"><span>Delivery</span><span>${Number(bill.delivery_charge).toFixed(2)}</span></div>` : ''}
  ${Number(bill.tip_amount) ? `<div class="kv"><span>Tip</span><span>${Number(bill.tip_amount).toFixed(2)}</span></div>` : ''}
  ${Number(bill.round_off) ? `<div class="kv"><span>Round off</span><span>${Number(bill.round_off).toFixed(2)}</span></div>` : ''}
  <div class="rule"></div>
  <div class="kv grand"><span>${meta.against ? 'REFUND' : 'TOTAL'}</span><span>${Number(bill.net_amount || 0).toFixed(2)}</span></div>
  ${meta.amount_in_words ? `<div style="font-size:${narrow ? '8.5px' : '9.5px'}">${escapeHtml(meta.amount_in_words)}</div>` : ''}
  ${payments.length ? `<div class="rule"></div><div>${escapeHtml(payments.join('  |  '))}</div>` : ''}
  ${hsn ? `<div class="rule"></div>
    <div class="b" style="font-size:${narrow ? '9px' : '10px'}">HSN Summary</div>
    <table><thead><tr><th>HSN</th><th class="ta-r">Taxable</th><th class="ta-r">Rate</th><th class="ta-r">Tax</th></tr></thead>
    <tbody>${hsn}</tbody></table>` : ''}
  ${upiQrSvg(meta, bill, narrow ? 120 : 150)
    ? `<div class="rule"></div><div class="c">
         <div style="font-size:${narrow ? '9px' : '10px'}">${escapeHtml(tr('Pay by UPI'))}</div>
         ${upiQrSvg(meta, bill, narrow ? 120 : 150)}
         <div style="font-size:${narrow ? '8.5px' : '9.5px'}">${escapeHtml(meta.upi_id)}</div>
       </div>` : ''}
  <div class="rule"></div>
  ${meta.terms ? `<div class="foot">${escapeHtml(meta.terms)}</div>` : ''}
  <div class="foot">${escapeHtml(meta.footer_note || tr('Thank you. Please come again.'))}</div>
  <div class="foot" style="opacity:.6">${escapeHtml(CONFIG.APP_NAME)}</div>
  <div style="height:8mm"></div>
</body></html>`;
}

/* ======================================================================
 * The A4 tax invoice
 *
 * The setting has offered "A4 sheet" all along and nothing honoured it:
 * every bill came out as a till roll however it was set, because the
 * only template was the roll. A shop that invoices other businesses
 * needs a sheet it can post or email - with the parties side by side,
 * the tax in columns, the amount in words and somewhere to sign.
 * ==================================================================== */

export function invoiceA4Html(result, themeName) {
  const bill = result.bill || {};
  const items = result.items || [];
  const meta = result.print || {};
  const biz = meta.business || {};
  const tax = meta.tax_breakup || {};
  const T = themeOf(pickTheme(themeName, result));
  const inter = !!tax.is_interstate;

  const money2 = (v) => Number(v || 0).toFixed(2);

  const rows = items.map((it, i) => {
    const amt = Number(it.line_total !== undefined ? it.line_total
                 : (it.net_amount !== undefined ? it.net_amount : 0));
    const taxable = Number(it.taxable_value !== undefined ? it.taxable_value : amt);
    const rate = Number(it.gst_rate || 0);
    const half = rate / 2;
    return `<tr>
      <td class="n">${i + 1}</td>
      <td>${escapeHtml(it.name || '')}</td>
      <td class="n">${escapeHtml(it.hsn_code || '')}</td>
      <td class="n">${fmtQty(it.qty)} ${escapeHtml(it.unit || '')}</td>
      <td class="n">${money2(it.rate)}</td>
      <td class="n">${money2(taxable)}</td>
      ${inter
        ? `<td class="n">${rate}%</td><td class="n">${money2(it.igst_amount)}</td>`
        : `<td class="n">${half}%</td><td class="n">${money2(it.cgst_amount)}</td>
           <td class="n">${half}%</td><td class="n">${money2(it.sgst_amount)}</td>`}
      <td class="n b">${money2(amt)}</td>
    </tr>`;
  }).join('');

  const hsnHtml = hsnRows(bill, meta.hsn_summary).map((h) => {
    const taxable = Number(h.taxable_value !== undefined ? h.taxable_value : h.taxable) || 0;
    const rate = Number(h.gst_rate !== undefined ? h.gst_rate : h.rate) || 0;
    const t = h.tax !== undefined ? Number(h.tax) || 0
      : (Number(h.cgst_amount || h.cgst || 0) + Number(h.sgst_amount || h.sgst || 0)
         + Number(h.igst_amount || h.igst || 0) + Number(h.cess_amount || 0));
    return `<tr><td>${escapeHtml(h.hsn_code || '-')}</td>
      <td class="n">${taxable.toFixed(2)}</td>
      <td class="n">${rate}%</td>
      <td class="n">${t.toFixed(2)}</td></tr>`;
  }).join('');

  const payments = [];
  if (Number(bill.cash_amount)) payments.push(`${tr('Cash')} ${money2(bill.cash_amount)}`);
  if (Number(bill.upi_amount)) payments.push(`${tr('UPI')} ${money2(bill.upi_amount)}`);
  if (Number(bill.card_amount)) payments.push(`${tr('Card')} ${money2(bill.card_amount)}`);
  if (Number(bill.credit_amount)) payments.push(`${tr('Credit')} ${money2(bill.credit_amount)}`);

  const cols = inter ? 9 : 11;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${escapeHtml(bill.invoice_no || bill.bill_no || 'Invoice')}</title>
<style>
  /* A real sheet, with margins a printer can hold and a footer that
     does not float away when the items run onto a second page. */
  @page { size: A4; margin: 12mm 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #111; background: #fff;
         font-family: ${T.font === "ui-monospace, 'Courier New', monospace"
                        ? "'Segoe UI', system-ui, -apple-system, sans-serif" : T.font};
         font-size: 11px; line-height: 1.4; }
  h1 { margin: 0 0 2px; font-size: 18px; letter-spacing: ${T.headLetter};
       text-transform: ${T.headTransform}; }
  .muted { color: #555; }
  .b { font-weight: 700; }
  .n { text-align: right; white-space: nowrap; }
  .head { display: flex; justify-content: space-between; gap: 16px;
          align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 8px; }
  .kind { text-align: center; font-size: 13px; font-weight: 700;
          letter-spacing: 2px; margin: 10px 0 8px; }
  .parties { display: flex; gap: 10px; margin-bottom: 10px; }
  .party { flex: 1 1 0; border: 1px solid #bbb; padding: 7px 9px; }
  .party h3 { margin: 0 0 3px; font-size: 10px; text-transform: uppercase;
              letter-spacing: .06em; color: #555; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #bbb; padding: 4px 6px; }
  thead th { background: #f2f2f2; font-size: 10px; text-transform: uppercase;
             letter-spacing: .03em; }
  thead { display: table-header-group; }           /* repeat on page two */
  tfoot { display: table-footer-group; }
  tr { break-inside: avoid; }
  .totals { width: 58%; margin-left: auto; margin-top: 10px; }
  .totals td { border: none; padding: 2px 6px; }
  .totals .grand td { border-top: 1.5px solid #111; font-size: 14px; font-weight: 700;
                      padding-top: 5px; }
  .words { margin-top: 8px; font-style: italic; }
  .sign { margin-top: 26px; display: flex; justify-content: space-between; align-items: flex-end; }
  .sign div { width: 45%; }
  .sign .line { border-top: 1px solid #111; margin-top: 34px; padding-top: 3px;
                text-align: center; font-size: 10px; }
  .small { font-size: 10px; }
</style></head>
<body>
  <div class="head">
    <div>
      <h1>${escapeHtml(biz.name || '')}</h1>
      ${biz.legal_name && biz.legal_name !== biz.name
        ? `<div class="muted">${escapeHtml(biz.legal_name)}</div>` : ''}
      ${biz.address ? `<div class="muted">${escapeHtml(biz.address)}</div>` : ''}
      ${(biz.city || biz.pincode)
        ? `<div class="muted">${escapeHtml([biz.city, biz.pincode].filter(Boolean).join(' - '))}</div>` : ''}
      ${biz.mobile ? `<div class="muted">${escapeHtml(tr('Phone'))}: ${escapeHtml(biz.mobile)}</div>` : ''}
      ${biz.fssai_no ? `<div class="muted">FSSAI: ${escapeHtml(biz.fssai_no)}</div>` : ''}
    </div>
    <div class="n">
      ${biz.gstin ? `<div><span class="muted">GSTIN</span> <span class="b">${escapeHtml(biz.gstin)}</span></div>` : ''}
      <div><span class="muted">${escapeHtml(tr('No'))}</span>
           <span class="b">${escapeHtml(bill.invoice_no || bill.bill_no || '')}</span></div>
      <div><span class="muted">${escapeHtml(tr('Date'))}</span>
           ${escapeHtml(fmtDateTime(bill.created_at))}</div>
      ${bill.table_name ? `<div><span class="muted">${escapeHtml(tr('Table'))}</span> ${escapeHtml(bill.table_name)}</div>` : ''}
    </div>
  </div>

  <div class="kind">${escapeHtml(tr(meta.doc_title || (biz.gstin ? 'TAX INVOICE' : 'BILL OF SUPPLY')))}</div>

  <div class="parties">
    <div class="party">
      <h3>${escapeHtml(tr('Billed to'))}</h3>
      <div class="b">${escapeHtml(bill.customer_name || tr('Walk-in'))}</div>
      ${bill.customer_mobile ? `<div>${escapeHtml(prettyMobile(bill.customer_mobile))}</div>` : ''}
      ${bill.customer_address ? `<div>${escapeHtml(bill.customer_address)}</div>` : ''}
      ${bill.customer_gstin ? `<div>GSTIN: ${escapeHtml(bill.customer_gstin)}</div>` : ''}
    </div>
    <div class="party">
      <h3>${escapeHtml(tr('Place of supply'))}</h3>
      <div>${escapeHtml(bill.place_of_supply || biz.state_name || '')}</div>
      <div class="muted small">${inter ? escapeHtml(tr('Interstate - IGST applies'))
                                       : escapeHtml(tr('Within the state - CGST and SGST apply'))}</div>
    </div>
  </div>

  <table>
    <thead><tr>
      <th>#</th><th>${escapeHtml(tr('Item'))}</th><th>HSN</th>
      <th class="n">${escapeHtml(tr('Qty'))}</th><th class="n">${escapeHtml(tr('Rate'))}</th>
      <th class="n">${escapeHtml(tr('Taxable'))}</th>
      ${inter ? `<th class="n">IGST %</th><th class="n">IGST</th>`
              : `<th class="n">CGST %</th><th class="n">CGST</th>
                 <th class="n">SGST %</th><th class="n">SGST</th>`}
      <th class="n">${escapeHtml(tr('Amount'))}</th>
    </tr></thead>
    <tbody>${rows || `<tr><td colspan="${cols}" class="muted">${escapeHtml(tr('No items.'))}</td></tr>`}</tbody>
  </table>

  <table class="totals">
    <tr><td>${escapeHtml(tr('Gross'))}</td><td class="n">${money2(bill.gross_amount)}</td></tr>
    ${Number(bill.item_discount_total) || Number(bill.bill_discount_amount)
      ? `<tr><td>${escapeHtml(tr('Discount'))}</td><td class="n">- ${money2(Number(bill.item_discount_total || 0) + Number(bill.bill_discount_amount || 0))}</td></tr>` : ''}
    <tr><td>${escapeHtml(tr('Taxable'))}</td><td class="n">${money2(tax.taxable || bill.taxable_amount)}</td></tr>
    ${inter
      ? `<tr><td>IGST</td><td class="n">${money2(tax.igst)}</td></tr>`
      : `<tr><td>CGST</td><td class="n">${money2(tax.cgst)}</td></tr>
         <tr><td>SGST</td><td class="n">${money2(tax.sgst)}</td></tr>`}
    ${Number(tax.cess) ? `<tr><td>${escapeHtml(tr('Cess'))}</td><td class="n">${money2(tax.cess)}</td></tr>` : ''}
    ${Number(bill.service_charge_amount) ? `<tr><td>${escapeHtml(tr('Service charge'))}</td><td class="n">${money2(bill.service_charge_amount)}</td></tr>` : ''}
    ${Number(bill.packaging_charge) ? `<tr><td>${escapeHtml(tr('Packaging'))}</td><td class="n">${money2(bill.packaging_charge)}</td></tr>` : ''}
    ${Number(bill.round_off) ? `<tr><td>${escapeHtml(tr('Round off'))}</td><td class="n">${money2(bill.round_off)}</td></tr>` : ''}
    <tr class="grand"><td>${escapeHtml(tr('TOTAL'))}</td><td class="n">${money2(bill.net_amount)}</td></tr>
  </table>

  ${meta.amount_in_words ? `<div class="words">${escapeHtml(tr('In words'))}: ${escapeHtml(meta.amount_in_words)}</div>` : ''}
  ${payments.length ? `<div class="small">${escapeHtml(tr('Paid by'))}: ${escapeHtml(payments.join('  |  '))}</div>` : ''}

  ${hsnHtml ? `<div style="margin-top:12px" class="b small">${escapeHtml(tr('HSN summary'))}</div>
    <table style="width:60%"><thead><tr><th>HSN</th>
      <th class="n">${escapeHtml(tr('Taxable'))}</th><th class="n">${escapeHtml(tr('Rate'))}</th>
      <th class="n">${escapeHtml(tr('Tax'))}</th></tr></thead>
      <tbody>${hsnHtml}</tbody></table>` : ''}

  ${meta.terms ? `<div class="small muted" style="margin-top:12px">${escapeHtml(meta.terms)}</div>` : ''}

  ${upiQrSvg(meta, bill, 110)
    ? `<div style="margin-top:12px">
         <div class="small b">${escapeHtml(tr('Pay by UPI'))}</div>
         ${upiQrSvg(meta, bill, 110)}
         <div class="small muted">${escapeHtml(meta.upi_id)}</div>
       </div>` : ''}

  <div class="sign">
    <div class="small muted">${escapeHtml(meta.footer_note || tr('Thank you. Please come again.'))}</div>
    <div><div class="line">${escapeHtml(tr('For {name}', { name: biz.name || '' }))}</div></div>
  </div>
</body></html>`;
}

/* ======================================================================
 * A receipt for money taken against udhaar
 *
 * The server has been building one of these on every khata payment -
 * number, amount, balance before and after, who took it - and the
 * screen threw it away. A shopkeeper who takes five thousand rupees
 * against a running account has to be able to hand over a slip, and
 * the customer has to be able to ask for it later.
 * ==================================================================== */

export function paymentReceiptHtml(r, size, themeName) {
  const T = themeOf(pickTheme(themeName, null));
  const sheet = String(size).toUpperCase() === 'A4';
  const narrow = size === '58mm';
  const paper = sheet ? 'A4' : (narrow ? '58mm' : '80mm');
  const money2 = (v) => Number(v || 0).toFixed(2);
  const biz = (r.business || {});

  const rows = `
    <div class="kv"><span>${escapeHtml(tr('Receipt'))}</span><span class="b">${escapeHtml(r.receipt_no || '')}</span></div>
    <div class="kv"><span>${escapeHtml(tr('Date'))}</span><span>${escapeHtml(fmtDateTime(r.at))}</span></div>
    <div class="kv"><span>${escapeHtml(tr('From'))}</span><span class="b">${escapeHtml(r.customer_name || '')}</span></div>
    ${r.customer_mobile ? `<div class="kv"><span>${escapeHtml(tr('Mobile'))}</span><span>${escapeHtml(prettyMobile(r.customer_mobile))}</span></div>` : ''}
    <div class="kv"><span>${escapeHtml(tr('Paid by'))}</span><span>${escapeHtml(r.mode || '')}</span></div>
    <div class="rule"></div>
    <div class="kv grand"><span>${escapeHtml(tr('RECEIVED'))}</span><span>${money2(r.amount)}</span></div>
    <div class="rule"></div>
    <div class="kv"><span>${escapeHtml(tr('Was owing'))}</span><span>${money2(r.balance_before)}</span></div>
    <div class="kv b"><span>${escapeHtml(tr('Still owing'))}</span><span>${money2(r.balance_after)}</span></div>
    ${r.received_by ? `<div class="foot">${escapeHtml(tr('Received by {name}', { name: r.received_by }))}</div>` : ''}`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${escapeHtml(r.receipt_no || 'Receipt')}</title>
<style>
  @page { size: ${sheet ? 'A4' : paper + ' auto'}; margin: ${sheet ? '15mm' : '0'}; }
  * { box-sizing: border-box; }
  body { margin:0; ${sheet ? '' : `padding:${T.pad}mm ${narrow ? '2mm' : '3mm'}; width:${paper};`}
         font-family:${T.font}; font-size:${sheet ? '13px' : (narrow ? '10px' : '11.5px')};
         line-height:${T.lineHeight}; color:#000; }
  .c { text-align:center; } .b { font-weight:700; }
  .biz { font-size:${sheet ? '20px' : (narrow ? '13px' : '15px')}; font-weight:700;
         letter-spacing:${T.headLetter}; text-transform:${T.headTransform}; }
  .rule { border-top:${T.rule}; margin:${T.gap}px 0; }
  .kv { display:flex; justify-content:space-between; gap:8px; }
  .grand { font-size:${sheet ? '22px' : (narrow ? '13px' : '15px')}; font-weight:700; }
  .foot { margin-top:8px; font-size:${sheet ? '11px' : '9px'}; text-align:center; }
  .wrap { ${sheet ? 'max-width:120mm; margin:0 auto; border:1px solid #bbb; padding:14mm 12mm;' : ''} }
</style></head><body>
  <div class="wrap">
    <div class="c">
      <div class="biz">${escapeHtml(biz.name || '')}</div>
      ${biz.address ? `<div>${escapeHtml(biz.address)}</div>` : ''}
      ${biz.mobile ? `<div>${escapeHtml(tr('Phone'))}: ${escapeHtml(biz.mobile)}</div>` : ''}
    </div>
    <div class="rule"></div>
    <div class="c b">${escapeHtml(tr('PAYMENT RECEIPT'))}</div>
    <div class="rule"></div>
    ${rows}
    <div class="foot">${escapeHtml(CONFIG.APP_NAME)}</div>
  </div>
  ${sheet ? '' : '<div style="height:8mm"></div>'}
</body></html>`;
}

/**
 * Print it the way the shop prints everything else.
 *
 * On a roll it goes as characters, which is both quicker and the only
 * way a conductor-style handheld manages it at all; on a sheet it is
 * the browser's own dialog.
 */
export function printPaymentReceipt(receipt, { size, theme } = {}) {
  if (!receipt) return Promise.resolve('none');
  const want = String(size || paperSize(size, null)).toUpperCase();
  if (want === 'A4') return printHtml(paymentReceiptHtml(receipt, 'A4', theme));

  const printer = hasPrinters() ? printerFor('BILL') : null;
  const chosen = (printer && printer.width) === '58mm' ? '58mm'
    : printer ? '80mm' : (want === '58MM' ? '58mm' : '80mm');
  return sendCanvas(
    () => paymentReceiptCanvas(receipt, chosen),
    () => printHtml(paymentReceiptHtml(receipt, chosen, theme)),
    { drawer: String(receipt.mode || '').toUpperCase() === 'CASH',
      printer,
      makeText: () => paymentReceiptText(receipt, chosen, {
        cut: (printer || printerPrefs()).cut !== false,
        density: (printer || printerPrefs()).density
      }) }
  );
}

/* ======================================================================
 * KOT ticket (kitchen)
 * ==================================================================== */

function kotHtml(kot, size, opts = {}) {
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
  ${opts.cancelled ? '<div class="c big">CANCELLED</div>' : ''}
  ${kot.order_token ? `<div class="c big">${escapeHtml(kot.order_token)}</div>` : ''}
  <div class="c big">${escapeHtml(kot.kot_no || '')}</div>
  <div class="c">${escapeHtml(kot.station || 'KITCHEN')}</div>
  <div class="rule"></div>
  <div class="kv"><span>Table</span><span class="b">${escapeHtml(kot.table_name || kot.order_type || '-')}</span></div>
  <div class="kv"><span>Time</span><span>${escapeHtml(fmtDateTime(kot.placed_at || kot.created_at))}</span></div>
  ${kot.customer_name ? `<div class="kv"><span>Customer</span><span>${escapeHtml(kot.customer_name)}</span></div>` : ''}
  ${kot.waiter_name ? `<div class="kv"><span>Waiter</span><span>${escapeHtml(kot.waiter_name)}</span></div>` : ''}
  <div class="rule"></div>
  ${items.map((i) => `<div class="item"><span class="q">${fmtQty(i.qty)}</span><span>${escapeHtml(i.name)}${i.variant ? ` (${escapeHtml(i.variant)})` : ''}</span></div>
    ${(i.addons || []).map((a) => `<div class="note">+ ${escapeHtml(a.name || a)}</div>`).join('')}
    ${(i.note || i.notes) ? `<div class="note">** ${escapeHtml(i.note || i.notes)}</div>` : ''}`).join('')}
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
    || ({ '58MM': '58mm', '80MM': '80mm', A4: 'A4' }[
          String((result && result.print && result.print.default_size) || '').toUpperCase()])
    || '80mm';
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

/* Said once a minute at most for each printer: ten KOTs in a rush do not
   need ten messages about the same printer being off. */
let lastTold = 0;

async function sendCanvas(makeCanvas, htmlFallback, opts = {}) {
  /* On the website the demo has a printer drawn beside it, and the bill
     comes out of that. */
  if (window.TX360Demo) { window.TX360Demo.paper(makeCanvas(), opts.bill || null); return 'demo'; }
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
    const text = opts.makeText && goesToThermal(opts.printer) ? opts.makeText() : null;
    const how = text ? await printBytes(text, opts) : await printCanvas(makeCanvas(), opts);
    /* Paper coming out says so by itself. Only somebody who pressed a
       button is told, in case the printer is in another room. */
    if (how !== 'browser' && !opts.auto) toastOk(tr('Sent to the printer.'));
    return how;
  } catch (err) {
    /* A printer that is off, out of range or out of paper must not cost
       the shop the sale. Say what happened and offer it again. */
    if (goesToThermal(opts.printer)) {
      if (!opts.auto || Date.now() - lastTold > REPEAT_MS) {
        lastTold = Date.now();
        toast(printerTrouble(err, opts.printer), 'err', 9000, {
          label: tr('Print again'),
          onClick: () => sendCanvas(makeCanvas, htmlFallback, Object.assign({}, opts, { auto: false }))
        });
      }
      return 'failed';
    }
    toastErr(printerTrouble(err, opts.printer));
    try { htmlFallback(); } catch (inner) { /* nothing more to try */ }
    return 'browser';
  }
}
const REPEAT_MS = 20000;

/** A sheet of figures - a report, a handover - on a roll. */
export function sendSheet(doc, size) {
  const printer = hasPrinters() ? printerFor('BILL') : null;
  const prefs = printer || printerPrefs();
  return sendCanvas(
    () => rollCanvas(doc, size),
    () => printPages(a4Pages(doc), doc.title),
    { drawer: false, printer,
      makeText: () => rollBytes(doc, size, { cut: prefs.cut !== false, density: prefs.density }) }
  );
}

export function printPagesA4(canvases, title) { return printPages(canvases, title); }

/** Prints a customer bill. result = { bill, items, print } */
export async function openPrint(result, { size, drawer, theme, auto = false } = {}) {
  if (!result || !result.bill) return 'none';
  /* A bill that prints by itself, on a phone nobody has given a printer:
     say so and carry on, rather than stopping the counter with a form to
     fill in while the next customer waits. */
  if (auto && nothingToPrintOn()) {
    return sayNoPrinter(tr('Bill saved. No printer is connected to this phone.'));
  }
  /* Settled before anything is drawn: the answer decides the width the
     receipt is rendered at, and rendering at 80 mm for a 58 mm roll is
     what made every printout come out shrunken and grey. */
  /* A shop that has set printers up in Settings has already answered
     these questions, printer by printer. */
  if (String(size || '').toUpperCase() !== 'A4'
      && String(paperSize(size, result)).toUpperCase() !== 'A4'
      && !hasPrinters()) {
    await ensurePrinterSetup();
  }

  /* One printer, resolved once, deciding both the width it is drawn at
     and the wire it goes down.
     The canvas used to be sized from one answer and the bytes sent using
     another, resolved separately a moment later. When the two disagreed
     - which they do as soon as a shop has more than one printer saved -
     an 80 mm roll was handed a 384 dot image and printed a 2 inch column
     down the middle of 3 inch paper. */
  /* A4 is a sheet, not a roll. It never goes down a thermal wire, and
     the setting has offered it all along while every bill still came
     out as a roll - the only template there was. */
  const want = String(size || paperSize(size, result)).toUpperCase();
  if (want === 'A4') return printHtml(invoiceA4Html(result, theme));

  const printer = hasPrinters() ? printerFor('BILL') : null;
  const chosen = (printer && printer.width ? printer.width : paperSize(size, result))
    === '58mm' ? '58mm' : '80mm';
  const scale = (printer && printer.text_scale) || printerPrefs().text_scale;
  return sendCanvas(
    () => billCanvas(result, chosen, { scale }),
    () => printHtml(receiptHtml(result, chosen, theme)),
    { drawer: drawer === undefined ? Number(result.bill.paid_cash) > 0 : drawer,
      printer, auto, bill: result,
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
export function printKot(kot, { cancelled = false, auto = false } = {}) {
  if (!kot) return Promise.resolve('none');
  if (nothingToPrintOn()) return Promise.resolve(sayNoPrinter());
  const printer = hasPrinters()
    ? printerFor(kindForStation(kot && kot.station)) : null;
  const chosen = (printer && printer.width) === '58mm' ? '58mm'
    : printer ? '80mm' : (paperSize(null, null) === '58mm' ? '58mm' : '80mm');
  return sendCanvas(
    () => kotCanvas(kot, chosen, { cancelled }),
    () => printHtml(kotHtml(kot, chosen, { cancelled })),
    { drawer: false, printer, auto,
      makeText: () => kotText(kot, chosen, {
        cancelled,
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

export function printParkingTicket(ticket, { auto = false } = {}) {
  if (!ticket) return Promise.resolve('none');
  if (nothingToPrintOn()) return Promise.resolve(sayNoPrinter());
  /* The counter's own printer. This never asked for it, so a shop with a
     printer set up in Settings had its gate tickets sent to the print
     dialog instead. */
  const printer = hasPrinters() ? printerFor('BILL') : null;
  const chosen = ((printer && printer.width) || paperSize(null, null)) === '58mm' ? '58mm' : '80mm';
  return sendCanvas(
    () => parkingCanvas(ticket, chosen),
    () => printHtml(parkingHtml(ticket)),
    { drawer: false, printer, auto }
  );
}

/* A phone nobody has given a printer. The print button there opened a
   picture of the ticket, or in the app nothing, and either way looked as
   though it did not work. */
function nothingToPrintOn() {
  return isTouch() && !hasPrinters() && !printerSetupDone();
}
function sayNoPrinter(message) {
  toast(message || tr('No printer is connected to this phone.'), 'warn', 7000, {
    label: tr('Add a printer'), onClick: () => { location.hash = '#/settings?section=printing'; }
  });
  return 'none';
}

/** Prints any DOM node on A4, which is what the reports want. */
export function printNode(node, title = 'Report') {
  /* Set again for the paper it is going to, from the figures themselves.
     It used to be the web page, on A4, whatever was in the printer - and
     nothing at all inside the Android app. */
  import('./outputs.js').then((m) => m.printDialog(fromNode(node, title)));
}

export function setPrintSize(size) {
  /* Three answers now, not two. This used to fold anything that was not
     58mm into 80mm, so choosing A4 saved 80mm and the sheet was lost
     before it ever reached a template. */
  const key = String(size || '').toUpperCase();
  setPref('print_width', key === '58MM' || key === '58MM'.toLowerCase() ? '58mm'
    : key === 'A4' ? 'A4' : '80mm');
}

/** The design the shop is using, so a screen can offer to change it. */
export function setReceiptTheme(theme) {
  const key = String(theme || '').toUpperCase();
  setPref('receipt_theme', RECEIPT_THEMES.indexOf(key) > -1 ? key : 'CLASSIC');
}

export default { openPrint, printKot, printParkingTicket, printBusTicket,
                 printNode, setPrintSize, setReceiptTheme, receiptHtml,
                 invoiceA4Html, printPaymentReceipt, RECEIPT_THEMES };
