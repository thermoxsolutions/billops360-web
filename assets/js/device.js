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

import { el, clear, ls, toastOk } from './core.js';
import { t as tr } from './i18n.js';
import { setSession } from './store.js';
import api from './api.js';
import CONFIG from './config.js';
import * as localdb from './localdb.js';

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
  const token = (deviceInfo() || {}).device_token || '';
  /* Phones that joined before the shop was written on the token are
     holding one no server can place. It is worth nothing, so it is
     treated as not being there and the phone simply asks again. */
  return token.indexOf('~') > 0 ? token : '';
}

function keepDevice(data, shopId, how) {
  ls.set(DEVICE_KEY, {
    device_token: data.device_token,
    shop_id: shopId || (knownShop() || {}).shop_id || '',
    label: data.label || '',
    /* 'code' is a staff phone; 'password' is an owner's own machine that
       was let on along the way. They open on different screens. */
    how: how || 'code',
    joined_at: new Date().toISOString()
  });
}

/** What to call this phone, so nobody has to be asked. */
async function phoneName() {
  const nav = typeof navigator === 'undefined' ? {} : navigator;
  try {
    const more = nav.userAgentData && nav.userAgentData.getHighEntropyValues
      ? await nav.userAgentData.getHighEntropyValues(['model']) : null;
    if (more && more.model) return more.model;
  } catch (err) { /* the browser keeps it to itself */ }
  const ua = String(nav.userAgent || '');
  const built = ua.match(/;\s*([^;()]+?)\s+Build\//);
  if (built && built[1].length > 1) return built[1];
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return tr('Android phone');
  if (/Windows/.test(ua)) return tr('Windows computer');
  return tr('Staff phone');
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
      if (made && made.device_token) keepDevice(made, tenant.tenant_id, 'password');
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

/* Whether this is a staff phone: it was put on the shop with a code, or
   somebody has signed in with a PIN here. Those open on the names; an
   owner's own machine opens on the email form. */
export function pinUsedHere() {
  const shop = knownShop();
  if (!shop || !shop.shop_id) return false;
  if (shop.last_user) return true;
  return !!deviceToken() && (deviceInfo() || {}).how === 'code';
}

/* ======================================================================
 * Screen 1: which shop
 * ----------------------------------------------------------------------
 * The shop's ID, which is printed on every bill it issues. It is not a
 * secret and is not standing in for a password; it only says which shop
 * this phone is at. The PIN on the next screen is the credential.
 * ==================================================================== */

const PIN_LENGTHS = 'tx360.pin_lengths';
const SHOP_KEY = 'bo360.shop';

export function knownShop() {
  return ls.get(SHOP_KEY, null);
}

export function forgetShop() {
  ls.del(SHOP_KEY);
}

/* "10001", "tnt-10001" and "TNT 10001" are all the same shop, and the
   letters are the same on every one, so nobody is made to type them. */
function shopIdFrom(typed) {
  const v = String(typed || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^TNT/, '');
  return v ? 'TNT-' + v : '';
}

export function renderShopId(mount, { onDone, onCancel } = {}) {
  const known = knownShop() || {};
  const shopId = el('input', {
    class: 'input input--big shopcode__no',
    value: String(known.shop_id || '').replace(/^TNT-/, ''),
    placeholder: '10001', inputmode: 'numeric', 'aria-label': tr('Shop code'),
    autocomplete: 'off', spellcheck: 'false'
  });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', {
    class: 'btn btn--primary btn--lg btn--block', type: 'submit', text: tr('Continue')
  });

  const form = el('form', { class: 'stack' }, [
    error,
    el('label', { class: 'shopcode' }, [
      el('span', { class: 'shopcode__tnt', text: 'TNT-' }), shopId
    ]),
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.style.display = 'none';
    const id = shopIdFrom(shopId.value);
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
    tr('Shop code'),
    tr('It is printed on every bill. You type it only once.'),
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
 * A shop code is printed on every bill the shop hands out, so on its own
 * it says nothing about whether a phone belongs to the shop. The owner
 * sees six digits on their own screen and reads them out. One box, and
 * the sixth digit is the button.
 * ==================================================================== */

const ASK_AGAIN_SECONDS = 30;

export function renderJoinCode(mount, { onDone, onCancel } = {}) {
  const shop = knownShop() || {};
  const code = el('input', {
    class: 'input input--big otp-input', placeholder: '\u2022\u2022\u2022\u2022\u2022\u2022',
    maxlength: '6', inputmode: 'numeric', autocomplete: 'one-time-code',
    'aria-label': tr('Code from the owner')
  });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block',
                                type: 'submit', text: tr('Continue') });
  const ask = el('button', { class: 'auth__link', type: 'button' });

  const say = (message) => {
    error.textContent = message || '';
    error.style.display = message ? 'block' : 'none';
  };

  /* Counted down in sight, so nobody presses it five times wondering. */
  let left = 0;
  let tick = null;
  const drawAsk = () => {
    ask.disabled = left > 0;
    ask.textContent = left > 0 ? tr('New code in {n} s', { n: left }) : tr('Send a new code');
  };
  const rest = () => {
    left = ASK_AGAIN_SECONDS;
    clearInterval(tick);
    drawAsk();
    tick = setInterval(() => {
      left -= 1;
      if (left <= 0 || !ask.isConnected) { left = 0; clearInterval(tick); }
      drawAsk();
    }, 1000);
  };

  async function askForCode() {
    say('');
    rest();
    try {
      await api.request('device_request_code',
        { tenant_id: shop.shop_id, label: await phoneName() },
        { allowQueue: false, retries: 1 });
    } catch (err) {
      left = 0; clearInterval(tick); drawAsk();
      say(err.message);
    }
  }

  let busy = false;
  async function join() {
    const typed = code.value.replace(/\D/g, '');
    if (busy) return;
    if (typed.length < 6) { code.focus(); return; }
    busy = true;
    say('');
    submit.disabled = true;
    submit.textContent = tr('Checking\u2026');
    try {
      /* The shop goes along with it. The code alone does not say which
         shop it belongs to, so without this the request has nowhere to
         be sent. The code is still what proves anything; this only says
         where to ask. */
      const data = await api.request('device_join',
                                     { code: typed, tenant_id: shop.shop_id },
                                     { allowQueue: false, retries: 1 });
      clearInterval(tick);
      keepDevice(data, shop.shop_id, 'code');
      ls.set(SHOP_KEY, Object.assign({}, knownShop(),
                                     { business_name: data.business_name }));
      if (onDone) onDone(data);
    } catch (err) {
      say(err.message);
      code.value = '';
      code.focus();
    } finally {
      busy = false;
      submit.disabled = false;
      submit.textContent = tr('Continue');
    }
  }

  const form = el('form', { class: 'stack' }, [error, code, submit]);
  form.addEventListener('submit', (ev) => { ev.preventDefault(); join(); });
  code.addEventListener('input', () => {
    const digits = code.value.replace(/\D/g, '').slice(0, 6);
    if (digits !== code.value) code.value = digits;
    if (digits.length === 6) join();
  });
  ask.addEventListener('click', () => { askForCode(); code.focus(); });

  clear(mount).appendChild(shell(
    shop.business_name || tr('Shop code'),
    tr('A 6-digit code is now on the owner\u2019s screen, at the top. Ask for it and type it here.'),
    form,
    el('div', { class: 'auth__foot' }, [
      ask,
      el('button', { class: 'auth__link', type: 'button',
                     text: tr('This is a different shop'),
                     onClick: () => { clearInterval(tick); forgetShop();
                                      if (onCancel) onCancel(); } })
    ])
  ));
  drawAsk();
  code.focus();
  askForCode();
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
      onCancel: () => renderStaffPicker(mount, { onSignedIn, onUseEmail })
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
          onCancel: () => renderStaffPicker(mount, { onSignedIn, onUseEmail })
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
    const lengths = ls.get(PIN_LENGTHS, null) || {};
    let known = Number(lengths[person.user_id]) || 0;
    let pin = '';
    let soon = null;

    const draw = () => {
      clear(dots);
      for (let i = 0; i < (known || 6); i++) {
        dots.appendChild(el('span', {
          class: `pin-dot${i < pin.length ? ' is-on' : ''}${i >= (known || 4) && i >= pin.length ? ' is-spare' : ''}`
        }));
      }
    };

    const pad = el('div', { class: 'pin-pad' });
    const press = (ch) => {
      if (ch === 'del') pin = pin.slice(0, -1);
      else if (pin.length < 6) pin += ch;
      draw();
      error.style.display = 'none';
      /* Four is the common case, so it goes by itself after four - but
         only after a breath. It used to go at once, which meant a five or
         six digit PIN was sent as its first four, refused, and cleared:
         it could be set and never used. Another key in time and it waits
         for that one instead; six is as long as a PIN gets. */
      clearTimeout(soon);
      /* Once somebody has signed in on this phone it knows how long their
         PIN is, and there is nothing to wait for. Only the length is kept,
         and only here. */
      if (pin.length === 6 || pin.length === known) attempt();
      else if (!known && pin.length >= 4) soon = setTimeout(attempt, 550);
    };
    for (const ch of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) {
      pad.appendChild(el('button', { class: 'pin-key', type: 'button', text: ch,
                                     onClick: () => press(ch) }));
    }
    pad.appendChild(el('span', { 'aria-hidden': 'true' }));   /* keeps 0 in the middle */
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
      clearTimeout(soon);
      if (busy || pin.length < 4) return;
      busy = true;
      go.disabled = true;
      go.textContent = tr('Checking\u2026');
      try {
        const data = await asDevice('device_sign_in',
                                    { user_id: person.user_id, pin,
                                      want_settings: !localdb.whole('settings') });
        if (data.settings_get) await localdb.put('settings', data.settings_get);
        ls.set(SHOP_KEY, Object.assign({}, knownShop(), { last_user: person.user_id }));
        ls.set(PIN_LENGTHS, Object.assign({}, lengths, { [person.user_id]: pin.length }));
        setSession(data);
        toastOk(tr('Welcome, {name}.', { name: data.user.full_name }));
        if (onSignedIn) onSignedIn(data);
      } catch (err) {
        /* A changed PIN may be a different length; stop assuming. */
        known = 0;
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

    /* A counter computer has a number row; the pad is for fingers. */
    const onKey = (ev) => {
      if (!pad.isConnected) { document.removeEventListener('keydown', onKey); return; }
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
      if (/^\d$/.test(ev.key)) press(ev.key);
      else if (ev.key === 'Backspace') press('del');
      else if (ev.key === 'Enter') { ev.preventDefault(); attempt(); }
    };
    document.addEventListener('keydown', onKey);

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
