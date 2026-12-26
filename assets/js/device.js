/******************************************************************************
 * device.js - putting a waiter's phone on the shop's account, and keeping it
 * there.
 *
 * Two screens, because there are two different questions and they are asked
 * at very different rates.
 *
 * Joining happens once per phone: a manager reads out a six character code
 * and the waiter types it in. After that the phone remembers the shop.
 *
 * Signing in happens every shift, and sometimes several times a shift when a
 * phone is shared: the waiter taps their name and types four digits. There is
 * no email address and no password anywhere in that, which is the whole point
 * - a keyboard on a phone in a busy restaurant is where this kind of software
 * usually loses people.
 *
 * The device token is kept apart from the session token on purpose. Signing
 * out drops the session and leaves the phone on the account, so the next
 * waiter is two taps from working rather than back at a join code.
 *****************************************************************************/

import { el, clear, ls, field, toastOk, toastErr } from './core.js';
import { t as tr } from './i18n.js';
import { setSession } from './store.js';
import api from './api.js';
import CONFIG from './config.js';

const DEVICE_KEY = 'bo360.device';

export function deviceInfo() {
  return ls.get(DEVICE_KEY, null);
}

export function deviceJoined() {
  return !!(deviceInfo() || {}).device_token;
}

export function forgetDevice() {
  ls.del(DEVICE_KEY);
}

function deviceToken() {
  return (deviceInfo() || {}).device_token || '';
}

function keepDevice(data, shopId) {
  ls.set(DEVICE_KEY, {
    device_token: data.device_token,
    shop_id: shopId || (knownShop() || {}).shop_id || '',
    label: data.label || '',
    joined_at: new Date().toISOString()
  });
}

/* Every call a phone makes before anybody has proved who they are goes
   out on the device token rather than a session. */
function asDevice(action, payload) {
  return api.request(action, payload,
                     { allowQueue: false, retries: 1, token: deviceToken() });
}

/**
 * After a password sign-in, quietly arrange for the next one to be a PIN.
 *
 * Two things get kept: a device token, which on its own can do almost
 * nothing, and who just signed in, so the PIN screen can open on their
 * name rather than a list. The password is never kept.
 *
 * Best effort by design. A shop with no PINs set, or an older backend, or
 * no network at that moment, simply carries on signing in with a password.
 */
/**
 * After a password sign-in, remember which shop this device is at.
 *
 * Only the shop, never who signed in. An owner signing in on a laptop by
 * email should get the email form back when they sign out, not a wall of
 * their staff's names; the shortcut to the PIN screen is earned by
 * somebody actually using a PIN here, which is what sets last_user.
 */
export async function rememberForPin(data) {
  const tenant = data && data.tenant;
  if (!tenant || !tenant.tenant_id) return;
  const known = knownShop() || {};
  /* Somebody who has just typed their own password has proved rather
     more than a join code proves, so this machine is let on without
     one. It is also what stops an owner having to approve their own
     laptop. Best effort: a shop with no PINs, or no line at that
     moment, simply carries on with a password next time. */
  if (!deviceToken()) {
    try {
      const made = await api.request('device_enrol',
        { label: 'This device' }, { allowQueue: false, retries: 1 });
      if (made && made.device_token) keepDevice(made, tenant.tenant_id);
    } catch (err) { /* nothing is lost by not having one */ }
  }
  ls.set(SHOP_KEY, {
    shop_id: tenant.tenant_id,
    business_name: tenant.business_name,
    /* Kept if it was already there - a shared till does not forget its
       waiter because the owner signed in once to change a price. */
    last_user: known.shop_id === tenant.tenant_id ? (known.last_user || '') : ''
  });
}

/* True only once somebody has signed in with a PIN on this device. */
export function pinUsedHere() {
  const shop = knownShop();
  return !!(shop && shop.shop_id && shop.last_user);
}

/* ======================================================================
 * Screen 1: which shop
 * ----------------------------------------------------------------------
 * The shop's ID, which is printed on every bill it issues. It is not a
 * secret and is not standing in for a password; it only says which shop
 * this phone is at. The PIN on the next screen is the credential.
 * ==================================================================== */

const SHOP_KEY = 'bo360.shop';

export function knownShop() {
  return ls.get(SHOP_KEY, null);
}

export function forgetShop() {
  ls.del(SHOP_KEY);
}

export function renderShopId(mount, { onDone, onCancel } = {}) {
  const known = knownShop() || {};
  const shopId = el('input', {
    class: 'input input--big', value: known.shop_id || '',
    placeholder: 'TNT-10001', autocapitalize: 'characters',
    autocomplete: 'off', spellcheck: 'false'
  });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', {
    class: 'btn btn--primary btn--lg btn--block', type: 'submit', text: tr('Continue')
  });

  const form = el('form', { class: 'stack' }, [
    error,
    el('p', { class: 'faint',
              text: tr('Your shop ID is printed on every bill. Ask the owner if you cannot find it.') }),
    shopId,
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.style.display = 'none';
    const id = shopId.value.trim().toUpperCase();
    if (!id) { shopId.focus(); return; }
    submit.disabled = true;
    submit.textContent = tr('Checking\u2026');
    try {
      const data = await api.request('shop_staff', { shop_id: id },
                                     { allowQueue: false, retries: 1 });
      ls.set(SHOP_KEY, { shop_id: data.shop_id, business_name: data.business_name });
      if (onDone) onDone(data);
    } catch (err) {
      error.textContent = err.message;
      error.style.display = 'block';
      shopId.focus();
      shopId.select();
    } finally {
      submit.disabled = false;
      submit.textContent = tr('Continue');
    }
  });

  clear(mount).appendChild(shell(
    tr('Which shop?'),
    tr('Type your shop ID once. This phone will remember it.'),
    form,
    onCancel
      ? el('div', { class: 'auth__foot' }, [
          el('button', { class: 'auth__link', type: 'button',
                         text: tr('Sign in with an email instead'), onClick: onCancel })
        ])
      : null
  ));
  shopId.focus();
}

/* ======================================================================
 * Screen 1b: this phone asks to be let on
 * ----------------------------------------------------------------------
 * A shop id is printed on every bill the shop hands out, so on its own
 * it says nothing about whether a phone belongs to the shop. The owner
 * sees a code on their own screen and reads it out; the phone is on the
 * account only once that code has been typed here.
 * ==================================================================== */

export function renderJoinCode(mount, { onDone, onCancel } = {}) {
  const shop = knownShop() || {};
  const code = el('input', {
    class: 'input input--big otp-input', placeholder: '\u2014\u2014\u2014\u2014\u2014\u2014',
    maxlength: '7', autocapitalize: 'characters', autocomplete: 'one-time-code',
    spellcheck: 'false'
  });
  const label = el('input', { class: 'input', placeholder: tr('e.g. Counter phone'),
                              maxlength: '40' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const note = el('p', { class: 'faint' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block',
                                type: 'submit', text: tr('Join this shop') });
  const ask = el('button', { class: 'btn btn--ghost btn--block mt-2', type: 'button',
                             text: tr('Ask the owner again') });

  let asking = false;
  async function askForCode(first) {
    if (asking) return;
    asking = true;
    ask.disabled = true;
    note.textContent = tr('Asking\u2026');
    try {
      const answer = await api.request('device_request_code',
        { tenant_id: shop.shop_id, label: label.value.trim() || tr('Staff phone') },
        { allowQueue: false, retries: 1 });
      note.textContent = answer.message
        || tr('The owner can see a code at the top of their screen.');
    } catch (err) {
      note.textContent = '';
      error.textContent = err.message;
      error.style.display = 'block';
    } finally {
      asking = false;
      ask.disabled = false;
      if (!first) code.focus();
    }
  }

  const form = el('form', { class: 'stack' }, [
    error,
    el('p', { class: 'faint',
              text: tr('Ask the owner for the code showing on their screen, then type it here.') }),
    field(tr('Name this phone'), label,
          { hint: tr('So the owner knows which phone is asking') }),
    field(tr('Code'), code),
    note,
    submit,
    ask
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.style.display = 'none';
    const typed = code.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (typed.length < 6) { code.focus(); return; }
    submit.disabled = true;
    submit.textContent = tr('Checking\u2026');
    try {
      /* The shop goes along with it. The code alone does not say which
         shop it belongs to, so without this the request has nowhere to
         be sent and comes back asking the phone to sign in - which is
         the one thing it cannot do yet. The code is still what proves
         anything; this only says where to ask. */
      const data = await api.request('device_join',
                                     { code: typed, tenant_id: shop.shop_id },
                                     { allowQueue: false, retries: 1 });
      keepDevice(data, shop.shop_id);
      ls.set(SHOP_KEY, Object.assign({}, knownShop(),
                                     { business_name: data.business_name }));
      if (onDone) onDone(data);
    } catch (err) {
      error.textContent = err.message;
      error.style.display = 'block';
      code.value = '';
      code.focus();
    } finally {
      submit.disabled = false;
      submit.textContent = tr('Join this shop');
    }
  });

  ask.addEventListener('click', () => askForCode(false));

  clear(mount).appendChild(shell(
    shop.business_name || tr('Join this shop'),
    tr('This phone has not been on this shop before.'),
    form,
    el('div', { class: 'auth__foot' }, [
      el('button', { class: 'auth__link', type: 'button',
                     text: tr('This is a different shop'),
                     onClick: () => { forgetShop(); if (onCancel) onCancel(); } })
    ])
  ));
  label.focus();
  askForCode(true);
}

/* ======================================================================
 * Screen 2: who is holding the phone
 * ==================================================================== */

export function renderStaffPicker(mount, { onSignedIn, onUseEmail } = {}) {
  const shop = knownShop();
  if (!shop) {
    renderShopId(mount, {
      onDone: () => renderStaffPicker(mount, { onSignedIn, onUseEmail }),
      onCancel: onUseEmail
    });
    return;
  }
  /* The names are behind the join code now. A shop id alone is printed
     on every bill, so it proves nothing about whose phone this is. */
  if (!deviceToken()) {
    renderJoinCode(mount, {
      onDone: () => renderStaffPicker(mount, { onSignedIn, onUseEmail }),
      onCancel: onUseEmail
    });
    return;
  }

  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const body = el('div', { class: 'stack' }, [error, spinnerLine()]);

  const foot = el('div', { class: 'auth__foot' }, [
    el('button', { class: 'auth__link', type: 'button',
                   text: tr('Sign in with an email instead'),
                   onClick: () => { if (onUseEmail) onUseEmail(); } }),
    el('button', { class: 'auth__link', type: 'button',
                   text: tr('This is a different shop'),
                   onClick: () => {
                     forgetShop();
                     forgetDevice();
                     renderShopId(mount, {
                       onDone: () => renderStaffPicker(mount, { onSignedIn, onUseEmail }),
                       onCancel: onUseEmail
                     });
                   } })
  ]);

  clear(mount).appendChild(shell(
    shop.business_name || tr('Sign in'),
    tr('Tap your name, then type your PIN.'),
    body, foot));

  loadStaff();

  async function loadStaff() {
    try {
      const data = await asDevice('device_staff', {});
      clear(body);
      body.appendChild(error);
      if (!data.staff.length) {
        body.appendChild(el('p', { class: 'faint',
          text: tr('Nobody here has a PIN yet. A manager can set one in Settings \u203A Staff.') }));
        return;
      }

      /* The person who used this phone last is almost always the person
         holding it now, so open straight on their PIN pad. Everyone else
         is one tap away. */
      const last = (knownShop() || {}).last_user;
      const known = last && data.staff.find((p) => p.user_id === last);
      if (known) { askPin(known); return; }

      const list = el('div', { class: 'who-grid' });
      for (const person of data.staff) {
        list.appendChild(el('button', { class: 'who', type: 'button',
                                        onClick: () => askPin(person) }, [
          el('span', { class: 'who__initials', text: initials(person.full_name) }),
          el('span', { class: 'who__name', text: person.full_name }),
          el('span', { class: 'who__role', text: roleWord(person.role) })
        ]));
      }
      body.appendChild(list);
    } catch (err) {
      /* The owner can take a phone off the account at any time, and a
         device token does eventually run out. Either way this phone has
         to ask again rather than sit on an error it cannot clear. */
      if (err.code === 'UNAUTHORIZED' || err.code === 'FORBIDDEN') {
        forgetDevice();
        renderJoinCode(mount, {
          onDone: () => renderStaffPicker(mount, { onSignedIn, onUseEmail }),
          onCancel: onUseEmail
        });
        return;
      }
      clear(body);
      body.appendChild(error);
      error.textContent = err.message;
      error.style.display = 'block';
      body.appendChild(el('button', {
        class: 'btn btn--lg btn--block mt-4',
        text: tr('Use a different shop ID'),
        onClick: () => {
          forgetShop();
          renderShopId(mount, {
            onDone: () => renderStaffPicker(mount, { onSignedIn, onUseEmail }),
            onCancel: onUseEmail
          });
        }
      }));
    }
  }

  function askPin(person) {
    const dots = el('div', { class: 'pin-dots' });
    let pin = '';

    const draw = () => {
      clear(dots);
      for (let i = 0; i < 6; i++) {
        dots.appendChild(el('span', {
          class: `pin-dot${i < pin.length ? ' is-on' : ''}${i >= 4 && i >= pin.length ? ' is-spare' : ''}`
        }));
      }
    };

    const pad = el('div', { class: 'pin-pad' });
    const press = (ch) => {
      if (ch === 'del') pin = pin.slice(0, -1);
      else if (pin.length < 6) pin += ch;
      draw();
      error.style.display = 'none';
      /* Four is the common case, so it submits itself there; a longer PIN
         needs the tick. Nobody should have to find a button to sign in. */
      if (pin.length === 4) attempt();
    };
    for (const ch of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) {
      pad.appendChild(el('button', { class: 'pin-key', type: 'button', text: ch,
                                     onClick: () => press(ch) }));
    }
    pad.appendChild(el('button', { class: 'pin-key pin-key--soft', type: 'button',
                                   text: tr('Back'),
                                   onClick: () => renderStaffPicker(mount,
                                     { onSignedIn, onUseEmail }) }));
    pad.appendChild(el('button', { class: 'pin-key', type: 'button', text: '0',
                                   onClick: () => press('0') }));
    pad.appendChild(el('button', { class: 'pin-key pin-key--soft', type: 'button',
                                   text: '\u232B', 'aria-label': tr('Delete'),
                                   onClick: () => press('del') }));

    const go = el('button', { class: 'btn btn--primary btn--lg btn--block mt-4',
                              type: 'button', text: tr('Sign in'),
                              onClick: () => attempt() });

    let busy = false;
    async function attempt() {
      if (busy || pin.length < 4) return;
      busy = true;
      go.disabled = true;
      go.textContent = tr('Checking\u2026');
      try {
        const data = await asDevice('device_sign_in',
                                    { user_id: person.user_id, pin });
        ls.set(SHOP_KEY, Object.assign({}, knownShop(), { last_user: person.user_id }));
        setSession(data);
        toastOk(tr('Welcome, {name}.', { name: data.user.full_name }));
        if (onSignedIn) onSignedIn(data);
      } catch (err) {
        pin = '';
        draw();
        error.textContent = err.message;
        error.style.display = 'block';
      } finally {
        busy = false;
        go.disabled = false;
        go.textContent = tr('Sign in');
      }
    }

    clear(body);
    body.append(
      /* The way back to the list of names, in the same place as every
         other back arrow in the app. */
      el('button', { class: 'auth__back', type: 'button',
                     'aria-label': tr('Back'),
                     onClick: () => {
                       ls.set(SHOP_KEY,
                              Object.assign({}, knownShop(), { last_user: '' }));
                       renderStaffPicker(mount, { onSignedIn, onUseEmail });
                     } },
         [el('span', { text: '\u2190' }), el('span', { text: tr('All names') })]),
      error,
      el('div', { class: 'who who--chosen' }, [
        el('span', { class: 'who__initials', text: initials(person.full_name) }),
        el('span', { class: 'who__name', text: person.full_name })
      ]),
      dots, pad, go
    );
    draw();
  }
}

function spinnerLine() {
  return el('p', { class: 'faint', text: tr('Loading the staff list\u2026') });
}

/* ======================================================================
 * Shared bits
 * ==================================================================== */

function shell(title, sub, bodyNode, footNode) {
  return el('div', { class: 'auth' }, [
    el('div', { class: 'auth__card' }, [
      el('h1', { class: 'auth__title', text: title }),
      el('p', { class: 'auth__sub', text: sub }),
      bodyNode,
      footNode || null
    ])
  ]);
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : ''))
    .toUpperCase();
}

function roleWord(role) {
  const map = {
    OWNER: tr('Owner'), MANAGER: tr('Manager'), CASHIER: tr('Cashier'),
    WAITER: tr('Waiter'), KITCHEN: tr('Kitchen'), DELIVERY: tr('Delivery'),
    PARKING_OP: tr('Parking'), ACCOUNTANT: tr('Accounts')
  };
  return map[role] || role;
}

void CONFIG;

export default { renderShopId, renderStaffPicker, knownShop, forgetShop, pinUsedHere,
                 deviceJoined, deviceInfo, forgetDevice, rememberForPin };
