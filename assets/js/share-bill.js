/*************************************************************************
 * TX360 - share-bill.js
 * -----------------------------------------------------------------------
 * A bill to the customer's own WhatsApp, sent by hand.
 *
 * Nothing is needed for it but WhatsApp: the chat opens with the bill
 * already in it and the person at the counter presses send. It goes as a
 * message, which works on every phone and computer, or as a picture of the
 * bill as it would print.
 *************************************************************************/

import { t as tr } from './i18n.js';
import {
  el, clear, modal, input, field, toastErr, toastWarn, normalizeMobile, prettyMobile,
  money, qty as fmtQty, fmtDate, ls
} from './core.js';
import { setting } from './store.js';
import { billPicture } from './print.js';
import { openWhatsApp, sendFile, whatsappsHere, insideApp, appIsOld } from './native.js';

const LAST = 'tx360.sharebill';

/** The bill in words, the way WhatsApp shows them. */
export function billMessage(result) {
  const bill = result.bill || {};
  const info = result.print || {};
  const biz = info.business || {};
  const off = (Number(bill.item_discount_total) || 0) + (Number(bill.bill_discount_amount) || 0);
  const tax = ['cgst_amount', 'sgst_amount', 'igst_amount', 'cess_amount']
    .reduce((n, k) => n + (Number(bill[k]) || 0), 0);
  const paid = [['Cash', bill.paid_cash], ['UPI', bill.paid_upi], ['Card', bill.paid_card],
                ['Khata', bill.paid_credit]].filter(([, v]) => Number(v) > 0);
  const lines = [
    `*${biz.name || setting('biz.name', '') || 'TX360'}*`,
    `${tr('Bill')} ${bill.invoice_no || bill.bill_no || ''}`.trim(),
    [fmtDate(bill.bill_date || bill.created_at), String(bill.bill_time || '').slice(0, 5)].filter(Boolean).join(' '),
    ''
  ];
  for (const it of result.items || []) {
    lines.push(`${it.name}${it.variant ? ` (${it.variant})` : ''} \u00D7 ${fmtQty(it.qty)} = ${money(it.line_total)}`);
  }
  lines.push('');
  if (off > 0) lines.push(`${tr('Discount')}: ${money(off)}`);
  if (tax > 0) lines.push(`${tr('GST')}: ${money(tax)}`);
  lines.push(`*${tr('Total')}: ${money(bill.net_amount)}*`);
  if (paid.length) lines.push(`${tr('Paid by')}: ${paid.map(([k, v]) => `${tr(k)} ${money(v)}`).join(', ')}`);
  if (biz.gstin) lines.push(`GSTIN ${biz.gstin}`);
  lines.push('', info.footer_note || tr('Thank you'));
  return lines.join('\n');
}

export function shareBill(result) {
  if (!result || !result.bill) return;
  const bill = result.bill;
  const kept = ls.get(LAST, null) || {};
  const phone = input({ type: 'tel', inputmode: 'tel', placeholder: '98765 43210',
                        value: bill.customer_mobile ? prettyMobile(bill.customer_mobile) : '' });
  let kind = kept.kind === 'PICTURE' ? 'PICTURE' : 'MESSAGE';
  const here = whatsappsHere();
  let via = kept.via || 'whatsapp';
  if (here && !here[via]) via = here.whatsapp ? 'whatsapp' : here.business ? 'business' : via;

  const kinds = el('div', { class: 'seg' });
  const apps = el('div', { class: 'seg' });
  const seg = (box, options, now, pick) => {
    clear(box);
    for (const [key, label] of options) {
      box.appendChild(el('button', {
        class: `seg__btn${now() === key ? ' is-on' : ''}`, type: 'button', text: label,
        onClick: () => { pick(key); seg(box, options, now, pick); }
      }));
    }
  };
  seg(kinds, [['MESSAGE', tr('Message')], ['PICTURE', tr('Picture of the bill')]],
      () => kind, (k) => { kind = k; });
  seg(apps, [['whatsapp', 'WhatsApp'], ['business', 'WhatsApp Business']], () => via, (k) => { via = k; });
  const both = here && here.whatsapp && here.business;

  modal({
    title: tr('Send the bill on WhatsApp'), width: '420px',
    body: el('div', {}, [
      field(tr('Customer mobile'), phone, { hint: tr('Leave it blank to choose the chat in WhatsApp.') }),
      el('p', { class: 'field__label', text: tr('Send it as') }), kinds,
      both ? el('p', { class: 'field__label mt-3', text: tr('Open in') }) : null,
      both ? apps : null
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Open WhatsApp'), class: 'btn--primary', onClick: async (close) => {
          const typed = phone.value.trim();
          const to = normalizeMobile(typed);
          if (typed && !to) { toastErr(tr('Enter a 10 digit mobile number.')); return; }
          ls.set(LAST, { kind, via });
          const words = billMessage(result);
          if (kind === 'MESSAGE' || (insideApp() && appIsOld())) {
            /* Opened inside the tap itself; a browser blocks a window that
               is opened any later. */
            openWhatsApp(to, words);
            close(true);
            return;
          }
          close(true);
          try {
            const name = `${tr('Bill')} ${bill.invoice_no || ''}`.replace(/[^A-Za-z0-9 ._-]+/g, '-').trim() || 'Bill';
            const how = await sendFile(`${name}.png`, await billPicture(result), { text: words, phone: to, via });
            if (how === 'saved') {
              toastWarn(tr('{name} is saved. Attach it in the chat that has just opened.',
                           { name: `${name}.png` }), 7000);
            }
          } catch (err) { toastErr(err.message || tr('It could not be sent.')); }
        } }
    ]
  });
}

export default { shareBill, billMessage };
