/**
 * Everything that reaches paper, on every width.
 *
 * Printing is where this app has been bitten hardest and where a fault
 * is hardest to notice: nothing throws, the slip simply comes out
 * wrong, and whoever is holding it is a customer rather than a tester.
 * The HSN block printed NA 0.00 0% 0.00 on every GST bill for weeks. An
 * 80mm bill lost its invoice number because one method was defined over
 * another. The A4 setting was offered for months with no A4 template
 * behind it at all.
 *
 * So: every slip the app can print, at 58mm, 80mm and A4 where each
 * applies, in all four designs, checked for the things that matter -
 * the paper it declares, the figures on it, and that nothing came out
 * as undefined or NaN.
 */
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = pathToFileURL(path.join(root, 'assets', 'js')).href;

const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), {
  url: 'https://thermoxsolutions.github.io/billops360-web/',
  pretendToBeVisual: true,
  runScripts: 'outside-only'
});
const { window } = dom;
global.window = window;
global.document = window.document;
Object.defineProperty(global, 'navigator', {
  value: window.navigator, configurable: true, writable: true
});
global.location = window.location;
global.localStorage = window.localStorage;
global.HTMLElement = window.HTMLElement;
global.Node = window.Node;
global.Event = window.Event;
global.getComputedStyle = window.getComputedStyle.bind(window);
global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
global.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.matchMedia = global.matchMedia;

let pass = 0;
let fail = 0;
const check = (name, ok, extra) => {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else {
    fail++;
    console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : ''));
  }
};

const print = await import(`${jsDir}/print.js`);
const text = await import(`${jsDir}/escpos-text.js`);

/* Nothing on a slip may read as a hole where a number should be. */
const HOLES = /undefined|NaN|\[object |null,|>null</;
function clean(name, html) {
  check(`${name} has no holes in it`, !HOLES.test(html),
        (html.match(/.{0,40}(undefined|NaN|\[object )/) || [''])[0]);
}

/* ======================================================================
 * The bill
 * ==================================================================== */
console.log('\n=== the bill ===');

const BILL = {
  bill: {
    invoice_no: 'INV/26-27/0042', net_amount: 1234.5, gross_amount: 1150,
    taxable_amount: 1046.19, round_off: 0.31, cash_amount: 1500,
    change_amount: 265.5, customer_name: 'Asha Traders',
    customer_mobile: '9811100002', customer_gstin: '09AAAAA0000A1Z5',
    created_at: '2026-12-25T10:30:00.000Z', table_name: 'T4'
  },
  items: [
    { name: 'Amul Butter 100g', qty: 2, unit: 'pcs', rate: 62, line_total: 138.88,
      hsn_code: '0405', gst_rate: 12, taxable_value: 124, cgst_amount: 7.44,
      sgst_amount: 7.44 },
    { name: 'Tata Tea Gold 500g — premium leaf blend', qty: 1, unit: 'pkt',
      rate: 285, line_total: 336.3, hsn_code: '0902', gst_rate: 18,
      taxable_value: 285, cgst_amount: 25.65, sgst_amount: 25.65 }
  ],
  print: {
    business: { name: 'Demo Dhaba', legal_name: 'Demo Dhaba Pvt Ltd',
                address: '12 Mall Road', city: 'Shimla', pincode: '171001',
                mobile: '9800000000', gstin: '09AAAAA0000A1Z5',
                state_name: 'Uttar Pradesh' },
    tax_breakup: { taxable: 1046.19, cgst: 33.09, sgst: 33.09, is_interstate: false },
    hsn_summary: [
      { hsn_code: '0405', gst_rate: 12, taxable_value: 124, cgst_amount: 7.44,
        sgst_amount: 7.44, igst_amount: 0, cess_amount: 0 },
      { hsn_code: '0902', gst_rate: 18, taxable_value: 285, cgst_amount: 25.65,
        sgst_amount: 25.65, igst_amount: 0, cess_amount: 0 }
    ],
    amount_in_words: 'One thousand two hundred thirty four and fifty paise only',
    terms: 'Goods once sold are not taken back.'
  }
};

for (const size of ['58mm', '80mm']) {
  for (const design of print.RECEIPT_THEMES) {
    const html = print.receiptHtml(BILL, size, design);
    const label = `${size} ${design.toLowerCase()}`;
    check(`${label}: printed on ${size} paper`,
          new RegExp(`@page\\s*\\{\\s*size:\\s*${size} auto`).test(html),
          (html.match(/@page[^}]*}/) || [''])[0]);
    check(`${label}: carries the total`, html.includes('1,234.50'));
    check(`${label}: carries the invoice number`, html.includes('INV/26-27/0042'));
    check(`${label}: names the long item in full`, /premium/.test(html) && /leaf/.test(html) && /blend/.test(html));
    clean(label, html);
  }
}

{
  /* A shop with no GSTIN: its goods still have a rate on them, and the slip
     used to print that rate with a tax amount nobody had been charged. */
  const none = JSON.parse(JSON.stringify(BILL));
  for (const k of ['cgst_amount', 'sgst_amount', 'igst_amount', 'cess_amount']) {
    none.bill[k] = 0;
    for (const h of none.print.hsn_summary) h[k] = 0;
  }
  for (const design of print.RECEIPT_THEMES) {
    check(`no GST charged, ${design.toLowerCase()}: no tax table on the slip`,
          !/HSN +Rate +Taxable/.test(print.receiptHtml(none, '80mm', design)));
  }
  check('no GST charged, A4: no tax table either', !/HSN summary/i.test(print.invoiceA4Html(none)));
  check('and with GST it is still there', /HSN +Rate +Taxable/.test(print.receiptHtml(BILL, '80mm', 'DETAILED')));
}

{
  const a4 = print.invoiceA4Html(BILL);
  check('A4: printed on A4', /@page\s*\{\s*size:\s*A4/.test(a4));
  check('A4: carries the total', a4.includes('1234.50'));
  check('A4: both parties are named',
        a4.includes('Demo Dhaba') && a4.includes('Asha Traders'));
  check('A4: the buyer\u2019s GSTIN is on it', a4.includes('09AAAAA0000A1Z5'));
  check('A4: the tax is in columns', /CGST/.test(a4) && /SGST/.test(a4));
  check('A4: the amount is written out', /One thousand two hundred/.test(a4));
  check('A4: the terms are carried', /not taken back/.test(a4));
  clean('A4', a4);

  /* A sale to another state is a different invoice, not the same one
     with a different number in it. */
  const inter = JSON.parse(JSON.stringify(BILL));
  inter.print.tax_breakup = { taxable: 1046.19, igst: 66.18, is_interstate: true };
  const igst = print.invoiceA4Html(inter);
  check('A4: an interstate sale shows IGST and not CGST',
        /IGST/.test(igst) && !/>CGST</.test(igst));
}

/* ======================================================================
 * As characters, which is the quick way
 * ==================================================================== */
console.log('\n=== the same bill, as characters ===');
for (const size of ['58mm', '80mm']) {
  const bytes = text.billText(BILL, size, { cut: true });
  check(`${size}: the bill encodes`, bytes instanceof Uint8Array && bytes.length > 0,
        bytes === null ? 'fell back to a picture' : (bytes && bytes.length));
  if (bytes) {
    const flat = Array.from(bytes);
    check(`${size}: it is cut at the end`,
          flat.slice(-4).join(',') === '29,86,66,0', flat.slice(-4));
    const body = Buffer.from(bytes).toString('latin1');
    /* Printed with Indian grouping, which is the point of money(). */
    check(`${size}: the total is on it`, body.includes('1,234.50'), body.slice(-200));
  }
}
{
  /* Devanagari has no place in a Latin code page, and the printer must
     be handed a picture instead of nonsense. */
  const hindi = JSON.parse(JSON.stringify(BILL));
  hindi.items[0].name = '\u0906\u091f\u093e 1 \u0915\u093f\u0932\u094b';
  check('a Hindi item name falls back to a picture rather than printing rubbish',
        text.billText(hindi, '80mm', {}) === null);
}

/* ======================================================================
 * The kitchen, the gate, the bus, the khata
 * ==================================================================== */
console.log('\n=== the other slips ===');

const KOT = {
  kot_no: 'KOT-0007', station: 'KITCHEN', table_name: 'T4', kot_round: 2,
  created_at: '2026-12-25T10:31:00.000Z', waiter_name: 'Ravi',
  /* `note`, singular, is what the server sends on a KOT item. */
  items: [{ qty: 2, name: 'Paneer Tikka', note: 'less spicy' },
          { qty: 1, name: 'Butter Naan' }],
  note: 'Table is in a hurry'
};
for (const size of ['58mm', '80mm']) {
  const bytes = text.kotText(KOT, size, { cut: true });
  check(`${size}: the kitchen ticket encodes`, bytes instanceof Uint8Array && bytes.length > 0);
  const body = bytes ? Buffer.from(bytes).toString('latin1') : '';
  check(`${size}: the cook can read the quantity and the dish`,
        body.includes('Paneer Tikka') && body.includes('2 x'), body.slice(0, 120));
  check(`${size}: a special instruction is on it`, body.includes('less spicy'));
}

{
  /* The row as the kitchen's own table keeps it. A ticket printed the
     moment an order was sent arrived like this, and came out with a
     heading, a table number and no dishes. */
  const raw = Object.assign({}, KOT, { items_json: JSON.stringify(KOT.items) });
  delete raw.items;
  const { kotCanvas } = await import(`${jsDir}/receipt-canvas.js`);
  for (const size of ['58mm', '80mm']) {
    const said = Buffer.from(text.kotText(raw, size, {})).toString('latin1');
    check(`${size}: the dishes are printed however the ticket arrives`,
          said.includes('Paneer Tikka') && said.includes('Butter Naan') && said.includes('less spicy'));
    check(`${size}: and where it is drawn`, /Paneer Tikka/.test(kotCanvas(raw, size).receiptText));
  }
}

const TICKET = {
  business_name: 'Shimla Roadways', address: 'ISBT Tutikandi',
  ticket_no: 'BT-20261225-0001', trip_no: 'TR-1', bus_reg_no: 'HP01A1234',
  depart_at: '07:30', from_stop: 'Shimla ISBT', to_stop: 'Solan',
  seat_nos: '1A,1B', passenger_name: 'Asha', conductor_name: 'Ravi',
  issued_display: '25-12-2026 07:28 AM',
  lines: [{ fare_type: 'ADULT', qty: 2, rate: 70, amount: 140 }],
  fare_total: 140, discount: 0, total_fare: 140, payment_mode: 'CASH'
};
for (const size of ['58mm', '80mm']) {
  const bytes = text.busTicketText(TICKET, size, { cut: true });
  check(`${size}: the bus ticket encodes`, bytes instanceof Uint8Array && bytes.length > 0);
  const body = bytes ? Buffer.from(bytes).toString('latin1') : '';
  check(`${size}: the journey is on it`,
        body.includes('Shimla ISBT') && body.includes('Solan'));
  check(`${size}: the seat is on it`, body.includes('1A,1B'));
  check(`${size}: the fare is on it`, body.includes('140'));
}

const RECEIPT = {
  receipt_no: 'RCPT-20261225-0004', customer_name: 'Udhaar Lal',
  customer_mobile: '9811100001', amount: 2500, mode: 'BANK',
  balance_before: 7000, balance_after: 4500, received_by: 'Ravi',
  at: '2026-12-25T11:00:00.000Z',
  business: { name: 'Demo Dhaba', address: '12 Mall Road', mobile: '9800000000' }
};
for (const size of ['58mm', '80mm', 'A4']) {
  const html = print.paymentReceiptHtml(RECEIPT, size);
  check(`${size}: the khata receipt carries its number`, html.includes('RCPT-20261225-0004'));
  check(`${size}: it says what was taken`, html.includes('2500.00'));
  check(`${size}: and what is still owed`, html.includes('4500.00'));
  check(`${size}: it says who took it`, html.includes('Ravi'));
  const paper = size === 'A4' ? /@page\s*\{\s*size:\s*A4/ : new RegExp(`size:\\s*${size} auto`);
  check(`${size}: on the right paper`, paper.test(html), (html.match(/@page[^}]*}/) || [''])[0]);
  clean(`khata ${size}`, html);
}
{
  const bytes = text.paymentReceiptText(RECEIPT, '58mm', { cut: true });
  check('the khata receipt encodes as characters too',
        bytes instanceof Uint8Array && bytes.length > 0);
  const body = bytes ? Buffer.from(bytes).toString('latin1') : '';
  check('and carries the figure that matters', body.includes('2,500') || body.includes('2500'),
        body.slice(0, 200));
}

/* ======================================================================
 * Nothing is wider than its paper
 * ==================================================================== */
console.log('\n=== nothing runs off the roll ===');
{
  /* A character printer wraps at a fixed column count. A line longer
     than that comes out broken across two, which is how a total ends
     up on a line of its own with nothing beside it. */
  const widths = { '58mm': 32, '80mm': 48 };
  for (const [size, cols] of Object.entries(widths)) {
    for (const [what, bytes] of [['bill', text.billText(BILL, size, {})],
                                 ['kitchen ticket', text.kotText(KOT, size, {})],
                                 ['bus ticket', text.busTicketText(TICKET, size, {})],
                                 ['khata receipt', text.paymentReceiptText(RECEIPT, size, {})]]) {
      if (!bytes) { check(`${size} ${what}: encoded`, false, 'fell back'); continue; }
      /* The commands and their parameters, taken off by name - a
         blanket \x1b. leaves the parameter byte behind and every line
         then measures one character too long. */
      const lines = Buffer.from(bytes).toString('latin1')
        .replace(/\x1b@/g, '')
        .replace(/\x1b[Ea!tM-]./g, '')
        .replace(/\x1b7.../g, '')
        .replace(/\x1bd./g, '')
        .replace(/\x1d[!B]./g, '')
        .replace(/\x1dV.{0,2}/g, '')
        .split('\n')
        .map((l) => l.replace(/[\x00-\x1f]/g, ''));
      const over = lines.filter((l) => l.length > cols);
      check(`${size} ${what}: every line fits ${cols} columns`, over.length === 0,
            over.slice(0, 2));
    }
  }
}

/* ======================================================================
 * What the shop set, on the paper
 *
 * Three settings were offered, saved, and then quietly ignored on the
 * way to the printer: the UPI QR was drawn on the picture path only, so
 * no bill printed as characters ever carried it; the terms were on the
 * picture and the page but not on the characters; and the footer line
 * was read from a key nothing has ever sent, so a shop's own words were
 * replaced by "Thank you. Please come again." on every bill.
 * ==================================================================== */
console.log('\n=== what the shop set reaches the paper ===');
{
  const WANTS = JSON.parse(JSON.stringify(BILL));
  WANTS.print.upi_id = 'demodhaba@okaxis';
  WANTS.print.show_upi_qr = true;
  WANTS.print.footer_note = 'Visit us again at Mall Road';
  WANTS.print.terms = 'Goods once sold are not taken back.';

  for (const size of ['58mm', '80mm']) {
    const html = print.receiptHtml(WANTS, size, 'CLASSIC');
    check(`${size}: the UPI QR is on the bill`, html.includes('<svg'),
          html.slice(html.indexOf('Pay by UPI'), html.indexOf('Pay by UPI') + 60));
    check(`${size}: the UPI id is printed under it`, html.includes('demodhaba@okaxis'));
    check(`${size}: the shop's own footer line is used`,
          html.includes('Visit us again at Mall Road'));
    check(`${size}: and does not fall back to the stock one`,
          !html.includes('Thank you. Please come again.'));
    /* A piece short enough to be on one line of the narrow roll. */
    check(`${size}: the terms are on it`, html.includes('Goods once sold'));
    clean(`${size} with UPI`, html);
  }

  const a4 = print.invoiceA4Html(WANTS);
  check('A4: the UPI QR is on the invoice', a4.includes('<svg'));
  check('A4: the shop\u2019s own footer line is used',
        a4.includes('Visit us again at Mall Road'));

  /* No QR where there is nothing to pay or nobody to pay. */
  const noId = JSON.parse(JSON.stringify(WANTS));
  noId.print.upi_id = '';
  check('no QR when the shop has set no UPI id',
        !print.receiptHtml(noId, '80mm', 'CLASSIC').includes('<svg'));
  const off = JSON.parse(JSON.stringify(WANTS));
  off.print.show_upi_qr = false;
  check('no QR when the shop asked for none',
        !print.receiptHtml(off, '80mm', 'CLASSIC').includes('<svg'));

  /* The characters path - which is every bill a Bluetooth printer
     prints, and the one that carried none of this. */
  for (const size of ['58mm', '80mm']) {
    const bytes = text.billText(WANTS, size, { cut: false });
    check(`${size}: the characters path still encodes`, bytes !== null);
    if (!bytes) continue;
    const ascii = Array.from(bytes).map((b) => String.fromCharCode(b)).join('');
    /* Looked for in a piece short enough to survive wrapping at 32
       columns, which is where a 58 mm roll breaks the line. */
    check(`${size}: the terms are printed as characters`,
          ascii.includes('Goods once sold'));
    check(`${size}: the shop's own footer line is printed`,
          ascii.includes('Visit us again'));
    check(`${size}: the UPI id is printed`, ascii.includes('demodhaba@okaxis'));
    /* GS v 0 - the raster command the QR goes out as. */
    let raster = 0;
    for (let i = 0; i + 3 < bytes.length; i++) {
      if (bytes[i] === 0x1d && bytes[i + 1] === 0x76 && bytes[i + 2] === 0x30) raster++;
    }
    check(`${size}: the QR goes out as a raster`, raster > 0, raster);
    check(`${size}: and it is small, not a redrawn bill`, bytes.length < 12000,
          bytes.length);
  }

  const noQr = text.billText(off, '80mm', { cut: false });
  let rasterOff = 0;
  for (let i = 0; noQr && i + 3 < noQr.length; i++) {
    if (noQr[i] === 0x1d && noQr[i + 1] === 0x76 && noQr[i + 2] === 0x30) rasterOff++;
  }
  check('nothing is rastered when no QR was asked for', rasterOff === 0, rasterOff);
}

console.log('\n=== the design the shop chose ===');
{
  /* The setting was saved and never sent, and the renderer read a
     per-device preference first, so a shop that picked Elegant watched
     Classic come off every roll. */
  const picked = JSON.parse(JSON.stringify(BILL));
  picked.print.receipt_theme = 'ELEGANT';
  const asElegant = print.receiptHtml(picked, '80mm');
  const asClassic = print.receiptHtml(BILL, '80mm', 'CLASSIC');
  check('the shop\u2019s chosen design is what prints', asElegant !== asClassic);
  check('and it matches that design asked for by name',
        asElegant === print.receiptHtml(picked, '80mm', 'ELEGANT'));
  check('a design asked for by name still wins, for the preview',
        print.receiptHtml(picked, '80mm', 'COMPACT')
          === print.receiptHtml(BILL, '80mm', 'COMPACT'));
}

/* ======================================================================
 * What is on the screen is what is on the roll
 * ==================================================================== */
console.log('\n=== the preview, the printer and the page say the same ===');
{
  const lay = await import(`${jsDir}/bill-layout.js`);
  const canvas = await import(`${jsDir}/receipt-canvas.js`);
  /* The bytes back to the paper: words, with where the printer sets them. */
  const paperOf = (bytes, cols) => {
    const lines = [];
    let line = '', middle = false, wide = false, i = 0;
    while (i < bytes.length) {
      const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
      if (a === 0x1b) {
        if (b === 0x61) middle = c === 1;
        i += b === 0x40 ? 2 : b === 0x37 ? 5 : b === 0x70 ? 5 : 3;
      } else if (a === 0x1d && b === 0x21) { wide = (c & 0xf0) > 0; i += 3; }
      else if (a === 0x1d && b === 0x56) i += 4;
      else if (a === 0x1d && b === 0x76) i += 8 + (bytes[i + 4] | bytes[i + 5] << 8) * (bytes[i + 6] | bytes[i + 7] << 8);
      else if (a === 0x0a) {
        const room = wide ? cols / 2 : cols;
        lines.push((middle ? ' '.repeat(Math.floor((room - line.length) / 2)) : '') + line);
        line = ''; i += 1;
      } else { line += String.fromCharCode(a); i += 1; }
    }
    return lines;
  };
  const WITH = JSON.parse(JSON.stringify(BILL));
  Object.assign(WITH.print, { upi_id: 'demodhaba@okaxis', show_upi_qr: true, savings: 14,
                              columns: { sno: true, mrp: true, discount: true, hsn: true } });
  WITH.items[0].discount_amount = 14; WITH.items[0].mrp = 70; WITH.bill.item_discount_total = 14;
  for (const [size, cols] of [['58mm', 32], ['80mm', 48]]) {
    for (const design of lay.RECEIPT_THEMES) {
      for (const [what, bill] of [['plain', BILL], ['with everything on', WITH]]) {
        const sent = paperOf(text.billText(bill, size, { design }), cols);
        const shown = canvas.billCanvas(bill, size, { design }).receiptText.split('\n');
        const same = sent.length === shown.length && sent.every((l, i) => l.trimEnd() === shown[i].trimEnd());
        check(`${size} ${design.toLowerCase()}, ${what}: the preview is the slip, letter for letter`, same,
              same ? undefined : sent.find((l, i) => l.trimEnd() !== (shown[i] || '').trimEnd()));
        check(`${size} ${design.toLowerCase()}, ${what}: no line is wider than the paper`,
              shown.every((l) => l.length <= cols), shown.find((l) => l.length > cols));
      }
    }
  }

  const said = (bill, size, design = 'CLASSIC') => lay.linesOf(lay.layoutBill(bill, size, { design }));
  const small = { bill: { net_amount: 23, gross_amount: 23 }, print: { business: { name: 'A' }, columns: {} },
                  items: [{ name: 'Mango', qty: 1, rate: 15, line_total: 15 }, { name: 'Pen', qty: 2, rate: 4, line_total: 8 }] };
  for (const size of ['58mm', '80mm']) {
    const rows = said(small, size);
    check(`${size}: name, quantity, rate and amount are on one line`,
          rows.some((l) => /^Pen +2 +4\.00 +8\.00$/.test(l)), rows.find((l) => l.startsWith('Pen')));
    check(`${size}: and the heading says so`, rows.some((l) => /^Item +Qty +Rate +(Amt|Amount)$/.test(l)));
  }
  small.print.columns.discount = true;
  small.items[1].discount_amount = 1;
  small.items[1].line_total = 7;
  check('3 inch: with the discount column on, it stands between the rate and the amount',
        said(small, '80mm').some((l) => /^Pen +2 +4\.00 +1\.00 +7\.00$/.test(l)), said(small, '80mm').find((l) => l.startsWith('Pen')));
  check('2 inch: there is no room for it, and it is written underneath',
        said(small, '58mm').some((l) => /^Pen +2 +4\.00 +8\.00$/.test(l)) && said(small, '58mm').some((l) => /less 1\.00/.test(l)));

  const rich = JSON.parse(JSON.stringify(small));
  rich.items = [{ name: 'Diamond Necklace', qty: 12, rate: 1245000.5, line_total: 14940006 }];
  check('figures too long for the paper do not run into one another',
        said(rich, '58mm').every((l) => l.length <= 32) && said(rich, '58mm').some((l) => l.includes('1,49,40,006.00')),
        said(rich, '58mm'));

  const each = JSON.parse(JSON.stringify(BILL));
  Object.assign(each.print, { receipt_theme: 'CLASSIC', receipt_theme_58: 'COMPACT', receipt_theme_80: 'ELEGANT' });
  check('each width of paper prints in its own design',
        /data-design="COMPACT"/.test(print.receiptHtml(each, '58mm')) && /data-design="ELEGANT"/.test(print.receiptHtml(each, '80mm')));

  const { feedOf } = await import(`${jsDir}/printers.js`);
  const tail = (n) => Array.from(text.billText(BILL, '58mm', { cut: false, feedLines: n })).slice(-3).join(',');
  check('two lines of blank paper unless the shop asks for more', feedOf({}) === 2 && tail(undefined) === '27,100,2', tail(undefined));
  check('none, when none is asked for', feedOf({ feed: 0 }) === 0 && tail(0) === '27,100,0');

  const HI = (await import(`${jsDir}/lang-hi.js`)).default;
  const source = fs.readFileSync(path.join(root, 'assets/js/bill-layout.js'), 'utf8');
  const words = [...source.matchAll(/\b(?:say|add)\(\s*'([^']+)'/g)].map((m) => m[1])
    .concat(['REFUND', 'TOTAL', 'Cash received', 'Cash', 'UPI', 'Card', 'Khata', 'Change', 'Takeaway', 'Delivery'])
    .filter((w) => !/^(CGST|SGST|IGST|CGST \+ SGST)$/.test(w));
  check('every word on the bill can be said in Hindi', words.every((w) => HI[w]), words.filter((w) => !HI[w]));
  const inHindi = lay.linesOf(lay.layoutBill(BILL, '80mm', { say: (w) => HI[w] || w }));
  check('and it is, where the bill is drawn', inHindi.some((l) => l.includes(HI.TOTAL)));
}

console.log('\n=== copies, who made it, batch and expiry ===');
{
  const lay = await import(`${jsDir}/bill-layout.js`);
  const b = JSON.parse(JSON.stringify(BILL));
  b.bill.user_name = 'Calmzone Owner';
  Object.assign(b.items[0], { batch_no: 'PX-12', expiry_date: '2027-06-30' });
  const lines = (r, size) => lay.linesOf(lay.layoutBill(r, size)).join('\n');
  check('the name of who made the bill stays off it', ['58mm', '80mm'].every((z) => !lines(b, z).includes('Calmzone Owner'))
    && !print.invoiceA4Html(b).includes('Calmzone Owner'));
  b.print.show_biller = true;
  check('and says what it is where it is asked for', ['58mm', '80mm'].every((z) => lines(b, z).includes('Billed by Calmzone Owner')));
  check('no batch until the shop tracks it', !lines(b, '58mm').includes('PX-12'));
  b.print.columns = Object.assign({}, b.print.columns, { batch: true });
  for (const d of ['CLASSIC', 'COMPACT', 'DETAILED', 'ELEGANT']) {
    check(`${d}: batch and expiry are on both rolls`, ['58mm', '80mm'].every((z) => {
      const t = lay.linesOf(lay.layoutBill(b, z, { design: d }));
      return /Batch PX-12/.test(t.join('\n')) && /30 Jun 2027/.test(t.join('\n').replace(/\s+/g, ' ')) && t.every((l) => l.length <= (z === '58mm' ? 32 : 48));
    }));
  }
  check('and on the A4 sheet', /Batch PX-12/.test(print.invoiceA4Html(b)));
  check('one copy unless asked', print.copiesOf(b).length === 1 && print.copiesOf(b)[0] === b);
  b.print.copies = 2;
  const two = print.copiesOf(b);
  check('two when asked, each with its name', two.length === 2 && lines(two[0], '58mm').includes('ORIGINAL') && lines(two[1], '58mm').includes('DUPLICATE COPY'));
  check('never more than three', print.copiesOf(b, 99).length === 3);
  const kept = JSON.stringify(b);
  print.copiesOf(b, 3);
  check('the bill itself is left alone', JSON.stringify(b) === kept);
  const share = await import(`${jsDir}/share-bill.js`);
  const said = share.billMessage(b);
  check('the WhatsApp message carries the shop, the number and the total', said.includes(b.print.business.name)
    && said.includes(b.bill.invoice_no) && /1,234\.50/.test(said) && !/undefined|NaN/.test(said), said);
}

console.log('');
console.log('==========================================');
console.log(`  PRINT: PASSED ${pass}  FAILED ${fail}`);
console.log('==========================================');
process.exit(fail ? 1 : 0);
