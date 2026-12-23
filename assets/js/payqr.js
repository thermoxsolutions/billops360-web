/**
 * The UPI code a customer scans to pay.
 *
 * The amount is baked into the code, so the customer cannot pay ₹44 on a
 * ₹441 bill by mistyping, and the invoice number rides along in the note
 * so the shop can match the credit in their passbook afterwards.
 *
 * What this does NOT do is notice that the money arrived. Nothing in a
 * browser can: a UPI credit lands in the shop's bank, and only the bank
 * or a payment provider the shop has an account with can say so. Pretending
 * otherwise would mean a till that marks bills paid when they are not. So
 * the cashier confirms, as they already do for cash, and the dialog says
 * plainly what is needed to make it automatic.
 */
import { el, modal, toastErr } from './core.js';
import store, { setting } from './store.js';
import { t as tr } from './i18n.js';
import { upiUri, encode, toCanvas } from './qr.js';

/** The shop's UPI ID, or '' if the owner has not set one. */
export function shopUpiId() {
  return String(setting('invoice.upi_id', '') || '').trim();
}

export function upiReady() {
  return shopUpiId().indexOf('@') > 0;
}

function shopName() {
  const t = store.tenant || {};
  return String(setting('invoice.legal_name', '') || t.business_name || '').trim();
}

/**
 * Build the payment code for an amount. Returns null when the shop has
 * no UPI ID, so callers can hide the button rather than show a dead one.
 */
export function paymentCode(amount, note) {
  if (!upiReady()) return null;
  try {
    const uri = upiUri({
      upiId: shopUpiId(), payeeName: shopName(), amount, note
    });
    return { uri, matrix: encode(uri) };
  } catch (err) {
    return null;
  }
}

/**
 * Show the code full-screen for the customer to scan.
 *
 * onPaid is called when the cashier confirms the money arrived; it is the
 * caller's job to put the amount in the UPI box.
 */
export function showPaymentQr({ amount, note, onPaid }) {
  const code = paymentCode(amount, note);
  if (!code) {
    toastErr(tr('Add your UPI ID under Settings \u203A Invoice first.'));
    return;
  }

  /* Big enough to scan from across a counter, in a phone's hand. */
  const canvas = toCanvas(code.matrix, 8, 3);
  canvas.className = 'payqr__code';
  canvas.style.width = '100%';
  canvas.style.maxWidth = '320px';
  canvas.style.height = 'auto';
  canvas.style.imageRendering = 'pixelated';

  const body = el('div', { class: 'payqr' }, [
    el('p', { class: 'payqr__amount', text: '\u20B9' + Number(amount).toFixed(2) }),
    canvas,
    el('p', { class: 'payqr__to', text: shopUpiId() }),
    el('p', { class: 'payqr__hint',
              text: tr('The amount is already in the code, so it cannot be typed wrong.') }),
    el('p', { class: 'payqr__note',
              text: tr('This till cannot see the money arrive by itself \u2014 that needs a payment provider account. Check your UPI app, then confirm.') })
  ]);

  modal({
    title: tr('Scan to pay'), body, width: '420px',
    actions: [
      { label: tr('Not yet'), class: 'btn--ghost' },
      { label: tr('Payment received'), class: 'btn--primary', onClick: (close) => {
          close(true);
          if (onPaid) onPaid(Number(amount));
        } }
    ]
  });
}

/**
 * A "Show QR" button for a payment row. Hidden entirely when the shop has
 * no UPI ID, because a button that only ever says "set this up first" is
 * worse than no button.
 */
export function qrButton({ amountFn, noteFn, onPaid, label }) {
  if (!upiReady()) return null;
  return el('button', {
    class: 'btn btn--ghost payqr__btn', type: 'button',
    text: label || tr('Show UPI QR'),
    onClick: () => {
      const amount = Number(amountFn()) || 0;
      if (amount <= 0) { toastErr(tr('There is nothing to pay yet.')); return; }
      showPaymentQr({ amount, note: noteFn ? noteFn() : '', onPaid });
    }
  });
}
