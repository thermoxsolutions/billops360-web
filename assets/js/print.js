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
  qty as fmtQty, fmtDate, fmtDateTime, escapeHtml, prettyMobile, toast, toastErr, toastOk, isTouch, hsnRows
} from './core.js';
import { t as tr } from './i18n.js';
import { prefs, setPref, setting } from './store.js';
import { CONFIG } from './config.js';
import {
  printCanvas, printBytes, printerPrefs, ensurePrinterSetup, printerSetupDone,
  printerTrouble, printPages
} from './printer.js';
import { fromNode, rollBytes, rollCanvas, a4Pages } from './papers.js';
import { printerFor, kindForStation, hasPrinters, feedOf } from './printers.js';
import {
  layoutBill, linesOf, ticketItems, designName, designFor, RECEIPT_THEMES
} from './bill-layout.js';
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
 * Laid out in bill-layout.js, once for every way out. What is decided here
 * is which design, on which paper, and in whose words.
 * ==================================================================== */

export { RECEIPT_THEMES };

/**
 * Which design this bill prints in.
 *
 * The shop's own choice comes with the bill, one for each width of paper,
 * and it holds on the counter machine, the phone and the handheld alike.
 * A bill printed with nothing from the server - from the offline queue -
 * goes by the settings this device last saw. An explicit argument beats
 * both, which is what the preview uses.
 */
export function pickDesign(asked, result, size) {
  if (asked) return designName(asked);
  const info = (result && result.print) || {};
  const own = size === '58mm' ? 'receipt_theme_58' : 'receipt_theme_80';
  if (info[own] || info.receipt_theme) return designFor(info, size);
  return shopDesign(size);
}

/** The design the shop has chosen for a width, from its settings. */
export function shopDesign(size) {
  return designName(setting(size === '58mm' ? 'invoice.design_58' : 'invoice.design_80', '')
    || setting('pos.receipt_theme', '') || prefs().receipt_theme);
}

/**
 * How one bill will go out: the paper, the printer, the design, the words.
 *
 * A thermal printer has English letters and no others. So where a bill can
 * go as characters its words are English, whatever language the screen is
 * in, and where it is drawn they are the shop's own. The preview asks the
 * same question, so it shows the same words.
 */
export function billPlan(result, { size, theme, printer: asked } = {}) {
  const printer = asked || (hasPrinters() ? printerFor('BILL') : null);
  const paper = (size || (printer && printer.width) || paperSize(null, result)) === '58mm' ? '58mm' : '80mm';
  const own = printer || printerPrefs();
  const plan = { printer, paper, scale: own.text_scale, design: pickDesign(theme, result, paper) };
  const asLetters = goesToThermal(printer)
    && billText(result, paper, { design: plan.design, scale: plan.scale }) !== null;
  if (!asLetters) plan.say = tr;
  return plan;
}

/** The bill as it will come out of the printer, to look at. */
export function previewBill(result, choice) {
  const plan = billPlan(result, choice);
  return billCanvas(result, plan.paper, plan);
}

/**
 * The same rows as a page, for a browser that would not take the picture.
 * One row a line, one character a place.
 */
export function receiptHtml(result, size, themeName, say) {
  const paper = size === '58mm' ? '58mm' : '80mm';
  const layout = layoutBill(result, paper, { design: pickDesign(themeName, result, paper), say });
  const bill = (result && result.bill) || {};
  const body = [];
  const texts = linesOf(layout);
  let n = 0;
  for (const row of layout.rows) {
    if (row.matrix) { body.push(`<div class="qr">${qrSvg(row.matrix, paper === '58mm' ? 120 : 150)}</div>`); continue; }
    const look = ['l', row.bold ? 'b' : '', row.tall ? 'tall' : '', row.wide ? 'wide' : ''].filter(Boolean).join(' ');
    body.push(`<div class="${look}"><span>${escapeHtml(texts[n]) || ' '}</span></div>`);
    n += 1;
  }
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${escapeHtml(bill.invoice_no || bill.bill_no || 'Receipt')}</title>
<style>
  /* The roll's real width, not whatever paper the browser defaults to. */
  @page { size: ${paper} auto; margin: 0; }
  body { margin: 0; padding: 2mm ${paper === '58mm' ? '3mm' : '4mm'}; width: ${paper}; box-sizing: border-box;
         font: 600 ${paper === '58mm' ? '2.6mm' : '2.45mm'}/1.3 Consolas, 'Roboto Mono', 'Courier New', monospace;
         color: #000; background: #fff; }
  .l { white-space: pre; height: 1.3em; }
  .l span { display: inline-block; transform-origin: 0 0; }
  .b { font-weight: 800; }
  .tall { height: 2.5em; } .tall span { transform: scaleY(2); }
  .wide span { transform: scale(2, 2); }
  .qr { text-align: center; }
</style></head>
<body data-design="${layout.design}">
${body.join('\n')}
</body></html>`;
}

/** How the same four designs dress a sheet of A4 and a khata receipt. */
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
    lineHeight: 1.35
  };
  if (key === 'COMPACT') {
    /* Every rule and every blank line is paper. A busy counter prints
       hundreds of these a day and the roll is a real cost. */
    return Object.assign({}, base, {
      rule: '1px solid #000', gap: 1, pad: 1, lineHeight: 1.18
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
      headTransform: 'uppercase'
    });
  }
  if (key === 'ELEGANT') {
    /* A cafe or a salon hands this to a customer at the table. Set in
       the system's own face rather than a typewriter's, with the name
       spaced out and the rules faint. */
    return Object.assign({}, base, {
      font: "'Segoe UI', system-ui, -apple-system, sans-serif",
      rule: '1px solid #999', gap: 5, pad: 3, lineHeight: 1.45,
      headLetter: '1.5px', headTransform: 'uppercase'
    });
  }
  return base;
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
  const T = themeOf(pickDesign(themeName, result, '80mm'));
  const inter = !!tax.is_interstate;

  const money2 = (v) => Number(v || 0).toFixed(2);

  const batchOf = (it) => {
    if (!(meta.columns && meta.columns.batch === true)) return '';
    const bits = [it.batch_no ? `${tr('Batch')} ${it.batch_no}` : '',
                  it.expiry_date ? `${tr('Exp')} ${fmtDate(it.expiry_date)}` : ''].filter(Boolean).join(', ');
    return bits ? `<div class="muted small">${escapeHtml(bits)}</div>` : '';
  };

  const rows = items.map((it, i) => {
    const amt = Number(it.line_total !== undefined ? it.line_total
                 : (it.net_amount !== undefined ? it.net_amount : 0));
    const taxable = Number(it.taxable_value !== undefined ? it.taxable_value : amt);
    const rate = Number(it.gst_rate || 0);
    const half = rate / 2;
    return `<tr>
      <td class="n">${i + 1}</td>
      <td>${escapeHtml(it.name || '')}${batchOf(it)}</td>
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
  /* Named as the bill keeps them. The sheet asked for names no bill has,
     so it never said how it was paid. */
  for (const [label, value] of [['Cash', bill.paid_cash], ['UPI', bill.paid_upi],
                                ['Card', bill.paid_card], ['Credit', bill.paid_credit]]) {
    if (Number(value)) payments.push(`${tr(label)} ${money2(value)}`);
  }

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
      ${meta.show_biller && bill.user_name ? `<div><span class="muted">${escapeHtml(tr('Billed by'))}</span> ${escapeHtml(bill.user_name)}</div>` : ''}
      ${meta.copy_label ? `<div class="b">${escapeHtml(tr(meta.copy_label))}</div>` : ''}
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
  const T = themeOf(pickDesign(themeName, null, size === '58mm' ? '58mm' : '80mm'));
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
        feedLines: feedOf(printer || printerPrefs()),
        density: (printer || printerPrefs()).density
      }) }
  );
}

/* ======================================================================
 * KOT ticket (kitchen)
 * ==================================================================== */

function kotHtml(kot, size, opts = {}) {
  const items = ticketItems(kot);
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
      makeText: () => rollBytes(doc, size, { cut: prefs.cut !== false, density: prefs.density,
                                               feedLines: feedOf(prefs) }) }
  );
}

export function printPagesA4(canvases, title) { return printPages(canvases, title); }

/* ---- more than one paper for one bill ---- */

const COPY_NAMES = ['ORIGINAL', 'DUPLICATE COPY', 'TRIPLICATE COPY'];
export const DUPLICATE = COPY_NAMES[1];

function named(result, label) {
  return Object.assign({}, result, { print: Object.assign({}, result.print, { copy_label: label }) });
}

/** The papers this bill goes out on, each with its own name at the top. */
export function copiesOf(result, copies) {
  const asked = copies === undefined ? (result.print && result.print.copies) : copies;
  const n = Math.min(COPY_NAMES.length, Math.max(1, Math.floor(Number(asked) || 1)));
  return n === 1 ? [result] : COPY_NAMES.slice(0, n).map((label) => named(result, label));
}

/* One picture with the copies one under the other and a line to tear at:
   a print dialog, or a printer built into the device, takes one job. */
function under(canvases) {
  if (canvases.length === 1) return canvases[0];
  const gap = 56;
  const sheet = document.createElement('canvas');
  sheet.width = canvases[0].width;
  sheet.height = canvases.reduce((h, c) => h + c.height, gap * (canvases.length - 1));
  const g = sheet.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, sheet.width, sheet.height);
  g.fillStyle = '#000';
  let at = 0;
  canvases.forEach((c, i) => {
    if (i) {
      for (let x = 0; x < sheet.width; x += 16) g.fillRect(x, at + gap / 2, 8, 2);
      at += gap;
    }
    g.drawImage(c, 0, at);
    at += c.height;
  });
  return sheet;
}

/* As characters each copy is cut off by itself. All or nothing: half a
   bill as letters and half as a picture is two jobs again. */
function oneAfterAnother(texts) {
  if (texts.some((t) => t === null || t === undefined)) return null;
  const out = new Uint8Array(texts.reduce((n, t) => n + t.length, 0));
  let at = 0;
  for (const t of texts) { out.set(t, at); at += t.length; }
  return out;
}

/* Several pages of the same kind as one, each starting on its own sheet. */
function asOnePage(pages) {
  if (pages.length === 1) return pages[0];
  const inside = (html) => html.slice(html.indexOf('>', html.indexOf('<body')) + 1, html.lastIndexOf('</body>'));
  const rest = pages.slice(1).map((p) => `<div style="break-before:page;page-break-before:always">${inside(p)}</div>`);
  const end = pages[0].lastIndexOf('</body>');
  return pages[0].slice(0, end) + rest.join('') + pages[0].slice(end);
}

/** The bill as a picture, for sending rather than printing. */
export function billPicture(result) {
  const canvas = billCanvas(result, '80mm', { design: pickDesign('', result, '80mm'), say: tr });
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => (blob ? resolve(blob) : reject(new Error(tr('The file could not be made.')))), 'image/png'));
}

/** Prints a customer bill. result = { bill, items, print } */
export async function openPrint(result, { size, drawer, theme, auto = false, copies, copy = '',
                                          printer: asked = null } = {}) {
  if (!result || !result.bill) return 'none';
  const papers = copy ? [named(result, copy)] : copiesOf(result, copies);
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
  if (want === 'A4' && !asked) return printHtml(asOnePage(papers.map((p) => invoiceA4Html(p, theme))));

  const printer = asked || (hasPrinters() ? printerFor('BILL') : null);
  const plan = billPlan(result, {
    size: printer && printer.width ? printer.width : paperSize(size, result), theme, printer });
  return sendCanvas(
    () => under(papers.map((p) => billCanvas(p, plan.paper, plan))),
    () => printHtml(asOnePage(papers.map((p) => receiptHtml(p, plan.paper, plan.design, plan.say)))),
    { drawer: drawer === undefined ? Number(result.bill.paid_cash) > 0 : drawer,
      printer, auto, bill: result,
      makeText: () => oneAfterAnother(papers.map((p, i) => billText(p, plan.paper, {
        design: plan.design,
        scale: plan.scale,
        cut: (printer || printerPrefs()).cut !== false,
        feedLines: feedOf(printer || printerPrefs()),
        density: (printer || printerPrefs()).density,
        /* The drawer opens once, with the first of them. */
        drawer: i === 0 && (drawer === undefined ? Number(result.bill.paid_cash) > 0 : drawer)
      }))) }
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
        feedLines: feedOf(printer || printerPrefs()),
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
        feedLines: feedOf(printer || printerPrefs()),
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

export default { openPrint, printKot, printParkingTicket, printBusTicket,
                 printNode, setPrintSize, receiptHtml, previewBill,
                 invoiceA4Html, printPaymentReceipt, RECEIPT_THEMES };
