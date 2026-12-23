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

import { el, clear, ls, toastOk, toastErr } from './core.js';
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

/* ======================================================================
 * Screen 1: the join code
 * ==================================================================== */

export function renderJoin(mount, { onDone, onCancel } = {}) {
  const boxes = [];
  const row = el('div', { class: 'code-row' });

  /* Six separate boxes rather than one field. On a phone it makes the
     length obvious without being told, and it means a mistyped character
     is one tap to fix instead of a cursor hunt. */
  for (let i = 0; i < 6; i++) {
    const box = el('input', {
      class: 'code-box', type: 'text', inputmode: 'latin', maxlength: '1',
      autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false',
      'aria-label': tr('Character {n} of the code', { n: i + 1 })
    });
    box.addEventListener('input', () => {
      box.value = box.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (box.value && i < 5) boxes[i + 1].focus();
      submit.disabled = code().length !== 6;
    });
    box.addEventListener('keydown', (ev) => {
      if (ev.key === 'Backspace' && !box.value && i > 0) boxes[i - 1].focus();
    });
    /* Pasting the whole code into any box should just work. */
    box.addEventListener('paste', (ev) => {
      const text = String((ev.clipboardData || {}).getData
        ? ev.clipboardData.getData('text') : '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!text) return;
      ev.preventDefault();
      for (let j = 0; j < 6; j++) boxes[j].value = text.charAt(j) || '';
      boxes[Math.min(text.length, 5)].focus();
      submit.disabled = code().length !== 6;
    });
    boxes.push(box);
    row.appendChild(box);
  }

  const code = () => boxes.map((b) => b.value).join('');

  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', {
    class: 'btn btn--primary btn--lg btn--block', type: 'submit',
    text: tr('Join this shop'), disabled: true
  });

  const form = el('form', { class: 'stack' }, [
    error,
    el('p', { class: 'faint',
              text: tr('Ask a manager to open Settings \u203A Devices and read you the code.') }),
    row,
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.style.display = 'none';
    submit.disabled = true;
    submit.textContent = tr('Joining\u2026');
    try {
      const data = await api.request('device_join', { code: code() },
                                     { allowQueue: false, retries: 1 });
      ls.set(DEVICE_KEY, {
        device_token: data.device_token,
        business_name: data.business_name,
        label: data.label,
        joined_at: new Date().toISOString()
      });
      toastOk(tr('This phone is now on {name}.', { name: data.business_name }));
      if (onDone) onDone(data);
    } catch (err) {
      error.textContent = err.message;
      error.style.display = 'block';
      for (const b of boxes) b.value = '';
      boxes[0].focus();
    } finally {
      submit.disabled = code().length !== 6;
      submit.textContent = tr('Join this shop');
    }
  });

  clear(mount).appendChild(shell(
    tr('Join your shop'),
    tr('Type the six character code from the shop\u2019s account.'),
    form,
    onCancel
      ? el('div', { class: 'auth__foot' }, [
          el('button', { class: 'auth__link', type: 'button',
                         text: tr('Sign in with an email instead'), onClick: onCancel })
        ])
      : null
  ));
  boxes[0].focus();
}

/* ======================================================================
 * Screen 2: who is holding the phone
 * ==================================================================== */

export function renderStaffPicker(mount, { onSignedIn, onUseEmail } = {}) {
  const info = deviceInfo() || {};
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const body = el('div', { class: 'stack' }, [error, el('p', { class: 'faint',
    text: tr('Loading the staff list\u2026') })]);

  const foot = el('div', { class: 'auth__foot' }, [
    el('button', { class: 'auth__link', type: 'button',
                   text: tr('Sign in with an email instead'),
                   onClick: () => { if (onUseEmail) onUseEmail(); } }),
    el('button', { class: 'auth__link', type: 'button',
                   text: tr('Take this phone off the shop'),
                   onClick: () => {
                     forgetDevice();
                     renderJoin(mount, { onDone: () => renderStaffPicker(mount,
                                           { onSignedIn, onUseEmail }),
                                         onCancel: onUseEmail });
                   } })
  ]);

  clear(mount).appendChild(shell(
    info.business_name || tr('Sign in'),
    tr('Tap your name, then type your PIN.'),
    body, foot));

  loadStaff();

  async function loadStaff() {
    try {
      const data = await api.request('device_staff', {},
        { token: info.device_token, allowQueue: false, retries: 1 });
      clear(body);
      body.appendChild(error);
      if (!data.staff.length) {
        body.appendChild(el('p', { class: 'faint',
          text: tr('Nobody here has a PIN yet. A manager can set one in Settings \u203A Staff.') }));
        return;
      }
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
      clear(body);
      body.appendChild(error);
      error.textContent = err.message;
      error.style.display = 'block';
      /* A revoked or expired device is not a transient error: the phone has
         to be put back on the account before anyone can sign in. */
      if (/sign in|expired|no longer/i.test(err.message)) {
        body.appendChild(el('button', {
          class: 'btn btn--primary btn--lg btn--block mt-4',
          text: tr('Join with a new code'),
          onClick: () => {
            forgetDevice();
            renderJoin(mount, { onDone: () => renderStaffPicker(mount,
                                  { onSignedIn, onUseEmail }),
                                onCancel: onUseEmail });
          }
        }));
      }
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
        const data = await api.request('device_sign_in',
          { user_id: person.user_id, pin },
          { token: info.device_token, allowQueue: false, retries: 1 });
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
    WAITER: tr('Waiter'), KITCHEN: tr('Kitchen'), PARKING_OP: tr('Parking'),
    ACCOUNTANT: tr('Accounts')
  };
  return map[role] || role;
}

void CONFIG;

export default { renderJoin, renderStaffPicker, deviceJoined, deviceInfo, forgetDevice };
