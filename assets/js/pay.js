/*************************************************************************
 * BillOps360 - pay.js
 * -----------------------------------------------------------------------
 * Paying for a plan.
 *
 * Until now the only way a shop could start a plan was a token the
 * owner of this system typed out and sent them by hand. That works for
 * ten shops and not for a hundred, and it means money arrives days
 * after the shop wanted to start.
 *
 * Nothing here decides a price or grants anything. The server makes the
 * order, the gateway takes the money, and the server checks the
 * gateway's signature before a single day is added. This file opens a
 * window and reports what happened.
 *************************************************************************/

import { api } from './api.js';
import { t as tr } from './i18n.js';
import { toastOk, toastErr, modal, el, money } from './core.js';

const CHECKOUT_JS = 'https://checkout.razorpay.com/v1/checkout.js';

/** Load the gateway's script once, and only when somebody buys. */
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const tag = document.createElement('script');
    tag.src = CHECKOUT_JS;
    tag.async = true;
    tag.onload = () => resolve(!!window.Razorpay);
    tag.onerror = () => resolve(false);
    document.head.appendChild(tag);
  });
}

/**
 * Buy or renew a plan.
 *
 * Resolves true when the plan is live. Everything that can go wrong is
 * said out loud rather than left as a window that closed.
 */
export async function buyPlan(plan, { shop, onDone } = {}) {
  let started;
  try {
    started = await api.request('checkout_start', { plan_code: plan.plan_code },
                                { allowQueue: false, retries: 0 });
  } catch (err) {
    toastErr(err.message);
    return false;
  }

  const order = (started && started.order) || {};

  /* No keys on the server yet. Say so plainly instead of pretending a
     payment happened - this is somebody's money. */
  if (order.provider !== 'RAZORPAY') {
    const go = await confirmSimulated(plan, started.note);
    if (!go) return false;
    return finish({ order_id: order.order_id }, onDone);
  }

  if (!(await loadCheckout())) {
    toastErr(tr('The payment window could not be opened. Check the connection and try again.'));
    return false;
  }

  return new Promise((resolve) => {
    const rzp = new window.Razorpay({
      key: started.key_id,
      /* Paise, which is the only unit the gateway accepts. */
      amount: Math.round(Number(order.amount_inr || 0) * 100),
      currency: 'INR',
      name: (shop && shop.business_name) || 'BillOps360',
      description: order.plan_name || plan.plan_name || plan.plan_code,
      order_id: order.gateway_order_id,
      prefill: {
        name: (shop && shop.owner_name) || '',
        email: (shop && shop.owner_email) || '',
        contact: (shop && shop.owner_mobile) || ''
      },
      theme: { color: '#14764f' },
      handler: async (res) => {
        resolve(await finish({
          order_id: order.order_id,
          razorpay_order_id: res.razorpay_order_id,
          razorpay_payment_id: res.razorpay_payment_id,
          razorpay_signature: res.razorpay_signature
        }, onDone));
      },
      modal: {
        /* A window the customer closed is not a failure to shout
           about, but the money may still arrive - the gateway tells
           the server by itself, so the plan can turn on later. */
        ondismiss: () => {
          toastErr(tr('Payment was not completed. Nothing has been charged.'));
          resolve(false);
        }
      }
    });
    rzp.on('payment.failed', (ev) => {
      toastErr((ev && ev.error && ev.error.description)
               || tr('The payment did not go through.'));
      resolve(false);
    });
    rzp.open();
  });
}

async function finish(payload, onDone) {
  try {
    const done = await api.request('checkout_confirm', payload,
                                   { allowQueue: false, retries: 1 });
    toastOk(tr('Payment received. Your plan is active.'));
    if (onDone) onDone(done);
    return true;
  } catch (err) {
    /* The money may well have been taken even though this call failed.
       Saying "payment failed" here would be a lie the shop acts on. */
    toastErr(tr('The payment went through but we could not confirm it here. It will be applied shortly - do not pay again.'));
    return false;
  }
}

function confirmSimulated(plan, note) {
  return new Promise((resolve) => {
    modal({
      title: tr('No payment gateway is set up'),
      body: el('div', {}, [
        el('p', { class: 'modal__text',
                  text: tr('This would charge {amount} for {plan}, but no gateway keys are on the server yet, so no money can be taken.',
                           { amount: money(plan.price_inr), plan: plan.plan_name || plan.plan_code }) }),
        note ? el('p', { class: 'faint', text: note }) : null
      ]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost', onClick: (close) => { close(null); resolve(false); } },
        { label: tr('Start it anyway'), class: 'btn--primary',
          onClick: (close) => { close(true); resolve(true); } }
      ]
    });
  });
}

export default { buyPlan };
