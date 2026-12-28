/*************************************************************************
 * TX360 - outputs.js
 * -----------------------------------------------------------------------
 * The four things anybody wants to do with a sheet of figures: print it,
 * keep it as a PDF, open it in Excel, and send it to somebody.
 *
 * Every report, the handover, the Z report and a statement use the same
 * four buttons, so they are in one place on every screen and all of them
 * work on all of them.
 *************************************************************************/

import { t as tr } from './i18n.js';
import {
  el, clear, modal, input, field, toastOk, toastErr, toastWarn, normalizeMobile, ls, copyText
} from './core.js';
import { icon } from './icons.js';
import { setting, store } from './store.js';
import * as papers from './papers.js';
import { sendSheet, printPagesA4 } from './print.js';
import { hasPrinters, printerFor } from './printers.js';
import { printerPrefs, printerSetupDone } from './printer.js';
import { onOldAddress, NEW_APP_PAGE } from './moving.js';
import { saveFile, sendFile, whatsappsHere, insideApp, appIsOld } from './native.js';

const LAST = 'tx360.outputs';
const remembered = () => ls.get(LAST, null) || {};
const remember = (patch) => ls.set(LAST, Object.assign(remembered(), patch));

function fileName(doc, ext) {
  const base = [doc.title, ...(doc.sub || []).slice(0, 1)].join(' ')
    .replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70);
  return `${base || 'TX360 report'}.${ext}`;
}

const files = {
  PDF: async (doc) => ({ name: fileName(doc, 'pdf'), blob: await papers.toPdf(doc) }),
  EXCEL: async (doc) => ({ name: fileName(doc, 'xlsx'), blob: papers.toXlsx(doc) })
};

function busyWhile(btn, job) {
  if (!btn) return job();
  btn.disabled = true;
  btn.classList.add('is-busy');
  return Promise.resolve().then(job).finally(() => {
    btn.disabled = false;
    btn.classList.remove('is-busy');
  });
}

/* Told plainly, once, rather than a button that does nothing. */
function oldApp() { updateDialog(); }

/** The old app cannot fetch its own replacement: it has no way to save a
    file. So it says where to go, in Chrome, and gives the address. */
export function updateDialog() {
  const link = onOldAddress() ? NEW_APP_PAGE : new URL('app.html', location.href).href.split('#')[0];
  modal({
    title: tr('A new TX360 app is ready'), width: '420px',
    body: el('div', {}, [
      el('p', { class: 'modal__text', text: tr('It prints on USB (OTG) and Wi-Fi printers by itself, and a scanner can be plugged in without losing the bill.') }),
      el('p', { class: 'modal__text', text: tr('Open this address in Chrome on this phone, download the app and install it over the old one. Your account and data stay as they are.') }),
      el('p', { class: 'applink', text: link })
    ]),
    actions: [
      { label: tr('Later'), class: 'btn--ghost' },
      { label: tr('Copy the address'), class: 'btn--primary', onClick: async (close) => {
          if (await copyText(link)) { toastOk(tr('Copied. Now open Chrome and paste it.')); close(true); }
        } }
    ]
  });
}

export async function save(doc, kind, btn) {
  if (insideApp() && appIsOld()) { oldApp(); return; }
  await busyWhile(btn, async () => {
    try {
      const f = await files[kind](doc);
      const where = await saveFile(f.name, f.blob);
      if (where === 'downloads') toastOk(tr('Saved in Downloads: {name}', { name: f.name }));
      else if (where === 'browser') toastOk(tr('Saved: {name}', { name: f.name }));
    } catch (err) { toastErr(err.message || tr('The file could not be made.')); }
  });
}

/** Which paper? The width this device's printer takes is lit to begin with. */
export function printDialog(doc) {
  const printer = hasPrinters() ? printerFor('BILL') : null;
  const usual = (printer && printer.width) || (printerSetupDone() ? printerPrefs().width : '')
    || remembered().paper || '80mm';
  const sizes = [
    ['80mm', tr('3 inch'), tr('80 mm roll')],
    ['58mm', tr('2 inch'), tr('58 mm roll')],
    ['A4', tr('A4 sheet'), tr('Office printer or PDF')]
  ];
  const row = el('div', { class: 'papers' }, sizes.map(([size, name, help]) => el('button', {
    class: `paper${size === usual ? ' is-on' : ''}`, type: 'button',
    onClick: async () => {
      dialog.close(true);
      remember({ paper: size });
      if (size === 'A4') {
        if (insideApp() && appIsOld()) { oldApp(); return; }
        printPagesA4(papers.a4Pages(doc), doc.title);
        return;
      }
      await sendSheet(doc, size);
    }
  }, [
    el('span', { class: `paper__shape paper__shape--${size.replace('mm', '')}`, 'aria-hidden': 'true' }),
    el('strong', { text: name }), el('span', { class: 'faint', text: help })
  ])));
  const dialog = modal({
    title: tr('Print on which paper?'), width: '440px', body: row,
    actions: [{ label: tr('Cancel'), class: 'btn--ghost' }]
  });
}

/** The few figures worth reading in the message itself. */
function summaryText(doc) {
  const lines = [`*${papers.shopName()}*`, `*${doc.title}*`, ...(doc.sub || [])];
  for (const p of (doc.pairs || []).slice(0, 8)) {
    lines.push(`${p.label}: ${p.type === 'money' ? '\u20B9' : ''}${papers.show(p.value, p.type)}`);
  }
  return lines.join('\n');
}

export function whatsappDialog(doc) {
  const own = setting('wa.owner_mobile', '') || (store.tenant && store.tenant.owner_mobile)
    || (store.user && store.user.mobile) || '';
  const phone = input({ type: 'tel', inputmode: 'tel', value: remembered().phone || own,
                        autocomplete: 'tel' });
  let kind = remembered().kind || 'PDF';
  const here = whatsappsHere();
  let via = remembered().via || (here && here.business && !here.whatsapp ? 'business' : 'whatsapp');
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
  seg(kinds, [['PDF', 'PDF'], ['EXCEL', 'Excel']], () => kind, (k) => { kind = k; });
  seg(apps, [['whatsapp', 'WhatsApp'], ['business', 'WhatsApp Business']], () => via, (k) => { via = k; });
  /* Asked only on a phone that has both; with one there is nothing to ask,
     and a browser cannot tell and offers its own list. */
  const both = here && here.whatsapp && here.business;

  modal({
    title: tr('Send on WhatsApp'), width: '420px',
    body: el('div', {}, [
      field(tr('Mobile'), phone, { hint: tr('Your registered number. Change it to send to somebody else.') }),
      el('p', { class: 'field__label', text: tr('Send it as') }), kinds,
      both ? el('p', { class: 'field__label mt-3', text: tr('Open in') }) : null,
      both ? apps : null
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Send'), class: 'btn--primary', onClick: async (close) => {
          const to = normalizeMobile(phone.value);
          if (!to) { toastErr(tr('Enter a 10 digit mobile number.')); return; }
          if (insideApp() && appIsOld()) { oldApp(); return; }
          remember({ phone: to === normalizeMobile(own) ? '' : to, kind, via });
          close(true);
          try {
            const f = await files[kind](doc);
            const how = await sendFile(f.name, f.blob, { text: summaryText(doc), phone: to, via });
            if (how === 'saved') {
              toastWarn(tr('{name} is saved. Attach it in the chat that has just opened.',
                           { name: f.name }), 7000);
            }
          } catch (err) { toastErr(err.message || tr('It could not be sent.')); }
        } }
    ]
  });
}

/** Print, PDF, Excel, WhatsApp - for a sheet that is made when it is asked for. */
export function outputButtons(getDoc) {
  const need = () => {
    const doc = getDoc();
    if (!doc || !((doc.tables || []).some((t) => t.rows.length) || (doc.pairs || []).length)) {
      toastErr(tr('There is nothing to print here yet.'));
      return null;
    }
    return doc;
  };
  const button = (label, name, act, cls = '') => el('button', {
    class: `out${cls}`, type: 'button',
    onClick: (ev) => { const doc = need(); if (doc) act(doc, ev.currentTarget); }
  }, [icon(name, 20), el('span', { text: label })]);
  return el('div', { class: 'outs' }, [
    button(tr('Print'), 'print', (doc) => printDialog(doc)),
    button('PDF', 'receipt', (doc, btn) => save(doc, 'PDF', btn)),
    button('Excel', 'download', (doc, btn) => save(doc, 'EXCEL', btn)),
    button('WhatsApp', 'chat', (doc) => whatsappDialog(doc), ' out--wa')
  ]);
}

/** The same four, over a dialog that already shows the figures. */
export function outputsFor(node, title) {
  return outputButtons(() => papers.fromNode(node, title));
}

/** One button's worth, where there is only room for one. */
export function offerOutputs(doc) {
  const dialog = modal({
    title: doc.title, width: '440px',
    body: el('div', { onClick: () => setTimeout(() => dialog.close(true), 0) }, [outputButtons(() => doc)]),
    actions: [{ label: tr('Close'), class: 'btn--ghost' }]
  });
}

export default { outputButtons, outputsFor, offerOutputs, printDialog, whatsappDialog };
