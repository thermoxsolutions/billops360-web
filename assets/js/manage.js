/*************************************************************************
 * TX360 - manage.js
 * -----------------------------------------------------------------------
 * Staff, Settings (business/tax/POS/invoice/dining/parking/WhatsApp),
 * billing & token redeem, support tickets, aur WhatsApp console.
 *************************************************************************/

import { api } from './api.js';
import { t as tr, LANGS, getLang, setLang } from './i18n.js';
import * as localdb from './localdb.js';
import { refresh as syncRefresh, syncNow, syncState, autoSyncOn, setAutoSync } from './sync.js';
import { registerView, go, applyTheme } from './app.js';
import {
  store, can, can as allowed, setting, settingBool, setSettings, prefs, setPref, setAccess, hasModule, SKINS
} from './store.js';
import {
  el, clear, input, select, textarea, field, table, money, badge, toastOk,
  toastErr, toastWarn, modal, emptyState, spinner, normalizeMobile, prettyMobile,
  fmtDate, fmtDateTime, debounce, confirmBox, promptBox, hasLocalDb, busy
} from './core.js';
import {
  printerPrefs, bluetoothSupported,
  connectBluetooth, connectedPrinterName, testPrint,
  usbSupported, connectUsb, rememberUsb, usbIdentity, rememberBluetooth, printerTrouble,
  androidPrinters
} from './printer.js';
import {
  usbBridge, pluggedPrinters, allowUsb, findNetworkPrinters, onCable, insideApp
} from './native.js';
import {
  listPrinters, addPrinter, updatePrinter, removePrinter,
  routing, setRoute, JOB_KINDS, jobKindLabel, routeLabel, deviceCan, bestRoute,
  androidBridge, printerFor, hasPrinters, feedOf
} from './printers.js';
import { icon } from './icons.js';
import { isStation, setStation } from './kotprint.js';
import { CONFIG } from './config.js';
import { buyPlan } from './pay.js';
import { STATE_OPTIONS, STATION_OPTIONS } from './consts.js';
import { ROLE_LABEL, DENIABLE_SCREENS, SCREEN_GRANTS, ROUTES } from './routes.js';
import { modulePicker } from './modules.js';
import { setPrintSize, previewBill, openPrint, shopDesign, RECEIPT_THEMES } from './print.js';
import { encode as qrEncode, toSvg as qrSvg } from './qr.js';

function list(data, key) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data[key])) return data[key];
  return [];
}

function showErr(node, message) {
  node.textContent = message || '';
  node.style.display = message ? 'block' : 'none';
}

/* ======================================================================
 * Staff
 * ==================================================================== */

async function renderStaff(mount, params, ctx) {
  const body = el('div');

  async function draw() {
    if (!api.cache.peek('staff_list', {})) clear(body).appendChild(spinner());
    const paint = (data) => {
      const rows = list(data, 'staff').length ? list(data, 'staff') : list(data, 'users');
      clear(body).appendChild(rows.length
        ? el('div', { class: 'people' }, rows.map((u) => personCard(u, () => staffDialog(u, draw))))
        : emptyState(tr('No staff yet.')));
    };

    try {
      await api.swr('staff_list', {}, paint);
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load staff.'), err.message));
    }
  }

  ctx.setActions([
    can('set_manager_pin') ? el('button', {
      class: 'btn btn--sm', text: tr('My manager PIN'), onClick: pinDialog
    }) : null,
    can('staff_create') ? el('button', {
      class: 'btn btn--sm btn--primary', onClick: () => staffDialog(null, draw)
    }, [icon('plus', 15), tr('New staff member')]) : null
  ]);

  clear(mount).appendChild(body);
  await draw();
}

const screenNames = () => ({
  DASHBOARD: tr('Dashboard'), REPORTS: tr('Reports'), PRODUCTS: tr('Products & Stock'),
  CUSTOMERS: tr('Customers & Credit'), BILLS: tr('Bills'), RETAIL: tr('Billing'),
  DINING: tr('Dining'), KDS: tr('Kitchen'), DELIVERIES: tr('Deliveries'),
  PARKING: tr('Parking'), SETTINGS: tr('Settings'), RETURNS: tr('Returns'), BUS: tr('Buses')
});
const MODULE_OF = { RETAIL: 'retail', DINING: 'dining', KDS: 'dining', DELIVERIES: 'dining',
                    PARKING: 'parking', BUS: 'bus' };

/** Whether a role covers a screen's work by itself. */
function roleCovers(who, key) {
  const works = SCREEN_GRANTS[key];
  if (!works) return true;
  const route = ROUTES[works[0]];
  return !route || !route.roles || route.roles.includes(who);
}

/** One person: who they are, and what they can actually do. The list used
    to show an email box that was empty for most of them and nothing at all
    about their work, and gave no sign that a row could be opened. */
function personCard(u, open) {
  const names = screenNames();
  const work = Object.keys(SCREEN_GRANTS).filter((k) => names[k]
    && (!MODULE_OF[k] || hasModule(MODULE_OF[k]))
    && ((u.granted_screens || []).includes(k)
        || (roleCovers(u.role, k) && !(u.denied_screens || []).includes(k))));
  const off = u.status && String(u.status) !== 'ACTIVE';
  return el('button', { class: `person${off ? ' is-off' : ''}`, type: 'button', onClick: open }, [
    el('span', { class: 'person__top' }, [
      el('strong', { class: 'person__name', text: u.full_name || u.email }),
      badge(ROLE_LABEL[u.role] || u.role, 'info'),
      off ? badge(tr('Switched off'), 'err') : null,
      u.role !== 'OWNER' && !u.has_pin && !u.email ? badge(tr('No PIN'), 'warn') : null
    ]),
    el('span', { class: 'person__line', text: [prettyMobile(u.mobile), u.email,
      u.last_login_at ? tr('Last here {time}', { time: fmtDateTime(u.last_login_at) }) : '']
      .filter(Boolean).join(' \u00B7 ') }),
    el('span', { class: 'person__work', text: u.role === 'OWNER' ? tr('The owner always has the whole app.')
      : work.length ? work.map((k) => names[k]).join(', ') : tr('Can only look, not bill or take orders') }),
    el('span', { class: 'person__edit', text: tr('Edit') })
  ]);
}

function staffDialog(existing, onSave) {
  const u = existing || {};
  const isNew = !existing;
  const name = input({ value: u.full_name || '' });
  const email = input({ type: 'email', value: u.email || '', readonly: !isNew });
  const mobile = input({ type: 'tel', value: u.mobile || '' });
  const roles = ['MANAGER', 'CASHIER', 'WAITER', 'KITCHEN', 'DELIVERY',
                 'PARKING_OP', 'ACCOUNTANT'];
  const role = select(roles.map((r) => ({ value: r, label: ROLE_LABEL[r] || r })),
                      { value: u.role || 'CASHIER' });
  const password = input({ type: 'password', placeholder: tr('At least 8 characters') });
  /* Most people on a shop floor have no email address of their own. This
     dialog used to insist on one, so a waiter could not be added at all
     and a manager ended up inventing an address or lending out their
     own. Somebody with no address gets a PIN and signs in on the shop's
     own phone; the server has always accepted that. */
  const pin = input({ type: 'tel', inputmode: 'numeric', maxlength: '6',
                      placeholder: tr('4 to 6 digits'), autocomplete: 'off' });
  const byPin = el('input', { type: 'radio', name: 'staff-howin', value: 'pin' });
  const byEmail = el('input', { type: 'radio', name: 'staff-howin', value: 'email' });
  byPin.checked = true;
  const mustReset = el('input', { type: 'checkbox' });
  mustReset.checked = true;
  const notes = input({ value: u.notes || '' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  /* The role sets the baseline, and a tick changes it either way: taking
     one off closes a screen, putting one on opens the work on it to
     somebody whose role would not have covered it. What is ticked is what
     they can do. The boxes used to be ticked for everybody whatever their
     role, so a waiter showed as having Billing and could not take a rupee.
     An owner's own access is not editable - locking the only full account
     out of its own settings is not a thing to allow by accident. */
  const SCREEN_NAME = screenNames();
  const denied = new Set(u.denied_screens || []);
  const granted = new Set(u.granted_screens || []);
  const screenBoxes = {};
  const touched = new Set();
  const accessGrid = el('div', { class: 'access-grid' });
  for (const key of DENIABLE_SCREENS) {
    if (MODULE_OF[key] && !hasModule(MODULE_OF[key])) continue;
    const box = el('input', { type: 'checkbox' });
    box.addEventListener('change', () => touched.add(key));
    screenBoxes[key] = box;
    accessGrid.appendChild(el('label', { class: 'check' }, [
      box, el('span', { text: SCREEN_NAME[key] || key })
    ]));
  }
  function tickAll(first) {
    for (const key of Object.keys(screenBoxes)) {
      if (touched.has(key)) continue;
      screenBoxes[key].checked = first && !isNew
        ? !denied.has(key) && (granted.has(key) || roleCovers(role.value, key))
        : roleCovers(role.value, key);
    }
  }
  tickAll(true);
  role.addEventListener('change', () => tickAll(false));
  /** The ticks, as the two lists the server keeps. */
  const accessLists = () => ({
    denied_screens: Object.keys(screenBoxes)
      .filter((key) => !screenBoxes[key].checked && roleCovers(role.value, key)),
    granted_screens: Object.keys(screenBoxes)
      .filter((key) => screenBoxes[key].checked && !roleCovers(role.value, key))
  });
  const isOwner = (u.role || '') === 'OWNER';

  const emailField = field(tr('Email'), email);
  const pinBox = isNew ? el('div', {}, [
    field(tr('Sign-in PIN'), pin,
          { hint: tr('They tap their name on the shop phone and type this.') })
  ]) : null;
  const pwBox = isNew ? el('div', {}, [
    field(tr('Password'), password),
    el('label', { class: 'check' }, [
      mustReset, el('span', { text: tr('Must change password on first sign-in') })
    ])
  ]) : null;
  const howIn = isNew ? el('div', { class: 'howin' }, [
    el('p', { class: 'field__label', text: tr('How they sign in') }),
    el('label', { class: 'check' }, [
      byPin, el('span', { text: tr('A PIN on the shop phone (no email needed)') })
    ]),
    el('label', { class: 'check' }, [
      byEmail, el('span', { text: tr('Their own email and password') })
    ])
  ]) : null;

  function showHowIn() {
    const wantsEmail = byEmail.checked;
    if (pinBox) pinBox.style.display = wantsEmail ? 'none' : '';
    if (pwBox) pwBox.style.display = wantsEmail ? '' : 'none';
    emailField.style.display = (isNew ? wantsEmail : !!u.email) ? '' : 'none';
  }
  byPin.addEventListener('change', showHowIn);
  byEmail.addEventListener('change', showHowIn);

  const body = el('div', {}, [
    error,
    field(tr('Full name'), name),
    el('div', { class: 'field-row' }, [emailField, field(tr('Mobile'), mobile)]),
    field(tr('Role'), role, { hint: tr('The role decides what someone can do') }),
    howIn,
    pinBox,
    pwBox,
    isOwner ? null : el('div', { class: 'mt-4' }, [
      el('p', { class: 'field__label', text: tr('What they can do') }),
      el('p', { class: 'set-row__help',
                text: tr('Tick it and they can do it. Tick Billing for a waiter, and the waiter can take payment too.') }),
      accessGrid
    ]),
    isOwner ? el('p', { class: 'set-row__help mt-3',
                        text: tr('The owner always has the whole app.') }) : null,
    field(tr('Note'), notes)
  ]);

  showHowIn();

  const actions = [{ label: tr('Cancel'), class: 'btn--ghost' }];

  if (existing && u.email && can('staff_reset_password')) {
    actions.push({
      label: tr('Reset password'), class: 'btn--ghost',
      onClick: async (close) => {
        const np = await promptPassword();
        if (!np) return;
        try {
          await api.request('staff_reset_password', {
            user_id: u.user_id, new_password: np, reason: tr('Reset by a manager')
          });
          toastOk(tr('Password reset.'));
          close(true);
        } catch (err) { showErr(error, err.message); }
      }
    });
  }

  if (existing && can('staff_set_status')) {
    const active = String(u.status || 'ACTIVE') === 'ACTIVE';
    actions.push({
      label: active ? tr('Disable') : tr('Enable'),
      class: active ? 'btn--danger' : 'btn--ghost',
      onClick: async (close) => {
        try {
          await api.request('staff_set_status', {
            user_id: u.user_id, status: active ? 'DISABLED' : 'ACTIVE',
            reason: active ? tr('Switched off by a manager')
                           : tr('Switched on by a manager')
          });
          toastOk(active ? tr('Staff member disabled.') : tr('Staff member enabled.'));
          close(true); onSave();
        } catch (err) { showErr(error, err.message); }
      }
    });
  }

  /* Beside the switch-off button, because that is where a manager is
     already looking when they are dealing with one person. */
  if (!isNew && can('staff_set_pin')) {
    actions.push({
      label: u.has_pin ? tr('Change sign-in PIN') : tr('Set sign-in PIN'),
      class: 'btn--ghost',
      onClick: (close) => { close(true); signInPinDialog(u, onSave); }
    });
  }

  actions.push({
    label: tr('Save'), class: 'btn--primary',
    onClick: async (close) => {
      if (!name.value.trim()) { showErr(error, tr('Enter a name.')); return; }
      const mob = mobile.value.trim() ? normalizeMobile(mobile.value) : '';
      if (mobile.value.trim() && !mob) { showErr(error, tr('That mobile does not look right.')); return; }
      try {
        if (isNew) {
          const wantsEmail = byEmail.checked;
          if (wantsEmail) {
            if (!email.value.trim()) { showErr(error, tr('Enter an email.')); return; }
            if (password.value.length < 8) { showErr(error, tr('The password must be 8+ characters.')); return; }
          } else if (!/^\d{4,6}$/.test(pin.value.replace(/\D/g, ''))) {
            showErr(error, tr('Enter a 4 to 6 digit PIN.')); return;
          }
          await api.request('staff_create', {
            ...accessLists(),
            full_name: name.value.trim(),
            email: wantsEmail ? email.value.trim().toLowerCase() : '',
            pin: wantsEmail ? '' : pin.value.replace(/\D/g, ''),
            mobile: mob, role: role.value,
            password: wantsEmail ? password.value : '',
            must_reset: wantsEmail && mustReset.checked, notes: notes.value.trim()
          });
          toastOk(tr('Staff member added.'));
        } else {
          const patch = {
            user_id: u.user_id, full_name: name.value.trim(), mobile: mob,
            role: role.value, notes: notes.value.trim(), reason: 'Profile update'
          };
          const before = JSON.stringify([[...denied].sort(), [...granted].sort()]);
          let moved = false;
          if (!isOwner) {
            Object.assign(patch, accessLists());
            moved = before !== JSON.stringify([[...patch.denied_screens].sort(),
                                               [...patch.granted_screens].sort()]);
          }
          await api.request('staff_update', patch);
          /* Changing what someone may do drops their open session on the
             server, so say that rather than letting them wonder why they
             were signed out mid-shift. */
          toastOk(moved || role.value !== u.role
            ? tr('Saved. They will type their PIN once more, and then have it.')
            : tr('Staff member updated.'));
        }
        close(true); onSave();
      } catch (err) { showErr(error, err.message); }
    }
  });

  modal({ title: isNew ? tr('New staff member') : tr('Staff edit'), body, width: '560px', actions });
}

function promptPassword() {
  return new Promise((resolve) => {
    const p1 = input({ type: 'password', placeholder: tr('New password') });
    const p2 = input({ type: 'password', placeholder: tr('Again') });
    const err = el('p', { class: 'field__err' });
    modal({
      title: tr('New password'), width: '400px',
      body: el('div', {}, [field(tr('Password'), p1), field(tr('Again'), p2), err]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost', onClick: (c) => { c(null); resolve(''); } },
        { label: tr('Set'), class: 'btn--primary', onClick: (c) => {
            if (p1.value.length < 8) { err.textContent = tr('At least 8 characters.'); return; }
            if (p1.value !== p2.value) { err.textContent = tr('The two do not match.'); return; }
            c(true); resolve(p1.value);
          } }
      ]
    });
  });
}

/**
 * The PIN a member of staff signs in with, set for them by a manager.
 *
 * Most people on a shop floor do not have an email address of their own
 * on the account, so they cannot set this themselves and were simply
 * never able to sign in: the PIN screen lists only people who have a
 * PIN, so they did not appear on it at all. A manager sets it here and
 * reads it out. The server refuses the easy ones.
 */
function signInPinDialog(user, onDone) {
  const pin = input({ type: 'text', inputmode: 'numeric', maxlength: '6',
                      autocomplete: 'off',
                      class: 'input input--big otp-input', placeholder: '____' });
  const err = el('p', { class: 'field__err' });
  modal({
    title: tr('Sign-in PIN'), width: '400px',
    body: el('div', {}, [
      el('p', { class: 'modal__text' }, [
        el('b', { text: user.full_name || user.email }),
        el('span', { text: ' ' + tr('will use this to sign in on a shop phone. Read it out to them; it is not shown again.') })
      ]),
      field(tr('4-6 digits'), pin), err
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Set PIN'), class: 'btn--primary', onClick: async (close) => {
          if (!/^\d{4,6}$/.test(pin.value)) { err.textContent = tr('Enter a 4 to 6 digit PIN.'); return; }
          try {
            await api.request('staff_set_pin', { user_id: user.user_id, pin: pin.value });
            toastOk(tr('{name} can now sign in with that PIN.',
                       { name: user.full_name || user.email }));
            close(true);
            if (onDone) onDone();
          } catch (e) { err.textContent = e.message; }
        } }
    ]
  });
}

function pinDialog() {
  const pin = input({ type: 'password', inputmode: 'numeric', maxlength: '6',
                      class: 'input input--big otp-input', placeholder: '____' });
  const err = el('p', { class: 'field__err' });
  modal({
    title: tr('Set a manager PIN'), width: '400px',
    body: el('div', {}, [
      el('p', { class: 'modal__text',
                text: tr('This PIN is asked for on voids, KOT cancels and large discounts. Keep it different from your password.') }),
      field(tr('4-6 digit PIN'), pin), err
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Set'), class: 'btn--primary', onClick: async (close) => {
          if (!/^\d{4,6}$/.test(pin.value)) { err.textContent = tr('Enter a 4 to 6 digit PIN.'); return; }
          try {
            await api.request('set_manager_pin', { pin: pin.value });
            toastOk(tr('Manager PIN set.'));
            close(true);
          } catch (e) { err.textContent = e.message; }
        } }
    ]
  });
}

/* ======================================================================
 * Settings
 * ==================================================================== */

async function renderSettings(mount, params, ctx) {
  /* The whole screen is built from the schema the server sends. Adding a
     setting on the server makes it appear here with no change in this file,
     which is the only way a settings screen stays honest over time. */
  let schema = [];
  let settings = {};
  let section = params.section || params.tab || 'business';
  const pending = {};                       /* key -> new value, unsaved */

  const listBox = el('aside', { class: 'set-list' });
  const paneBox = el('section', { class: 'set-pane' });
  const saveBar = el('div', { class: 'save-bar', style: 'display:none' });

  /* Sections that are not plain key/value settings but belong here all the
     same, because this is where an owner comes to run their own account. */
  const EXTRA = [
    { key: 'plan', name: 'Plan & modules', icon: 'card',
      blurb: 'What you pay for, and what you can add.' },
    { key: 'staff', name: 'Staff & roles', icon: 'people',
      blurb: 'Who can sign in, and what each person may do.' },
    { key: 'devices', name: 'Staff devices', icon: 'people',
      blurb: 'Put a waiter phone on this account, or take one off.' },
    { key: 'sync', name: 'Offline & sync', icon: 'refresh',
      blurb: 'What this device holds, and when it last spoke to the server.' },
    { key: 'printing', name: 'Printers', icon: 'print',
      blurb: 'Every printer this device prints on, and what goes to each.' },
    { key: 'getapp', name: 'Get the app', icon: 'download',
      blurb: 'Put TX360 on a phone or tablet, Android or iPhone.' },
    { key: 'look', name: 'Colours & theme', icon: 'palette',
      blurb: 'Dark, light or black, in the colour you like.' },
    { key: 'data', name: 'Data & backup', icon: 'download',
      blurb: 'Take your data out whenever you want. It is yours.' },
    { key: 'support', name: 'Support', icon: 'help',
      blurb: 'Raise a ticket and see what you have already asked.' },
    { key: 'account', name: 'Your account', icon: 'user',
      blurb: 'Your own password, PIN and language.' }
  ];

  function sections() {
    /* 'app' asked for a theme and a language that nothing ever read. */
    return schema.filter((g) => g.key !== 'app').map((g) => ({ key: g.key, name: g.name, icon: g.icon, blurb: g.blurb }))
      .concat(EXTRA.filter((x) => x.key !== 'staff' || can('staff_list')));
  }

  /* Twenty-odd sections in one undivided list is a wall, and on a phone it
     wrapped into ragged columns. They are gathered under headings instead.
     A section the server grows later that is not named here still shows,
     under "More", rather than quietly disappearing. */
  const SET_GROUPS = [
    ['Your shop',        ['business', 'invoice', 'tax', 'pos']],
    ['What you sell',    ['stock', 'dining', 'parking', 'credit']],
    ['Running the day',  ['shift', 'notify', 'whatsapp']],
    ['People & devices', ['staff', 'devices', 'printing', 'sync', 'getapp', 'look']],
    ['Your account',     ['plan', 'security', 'data', 'support', 'account']]
  ];

  function grouped(secs) {
    const left = secs.slice();
    const out = [];
    for (const [title, keys] of SET_GROUPS) {
      const mine = [];
      for (const k of keys) {
        const i = left.findIndex((x) => x.key === k);
        if (i > -1) mine.push(left.splice(i, 1)[0]);
      }
      if (mine.length) out.push([title, mine]);
    }
    if (left.length) out.push(['More', left]);
    return out;
  }

  /* On a phone the list and the section it opens are two screens, the way
     every other settings screen on the device behaves. On a wide screen
     both are on at once and these do nothing. */
  const narrow = () => (typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(max-width: 920px)').matches : false);
  let layout = null;
  /* The section opens at its top and the list comes back where it was
     left. Both are the same scroller, so a tap near the foot of the list
     used to open the next screen halfway down. */
  let listAt = 0;
  const scroller = () => mount.closest('.view') || mount;
  function showPane() {
    if (!layout || !narrow()) return;
    if (!layout.classList.contains('is-pane')) listAt = scroller().scrollTop;
    layout.classList.add('is-pane');
    scroller().scrollTop = 0;
  }
  function showList() {
    if (!layout || !layout.classList.contains('is-pane')) return;
    layout.classList.remove('is-pane');
    scroller().scrollTop = listAt;
  }

  function drawList(filter = '') {
    clear(listBox);
    const q = filter.trim().toLowerCase();
    const keep = [];
    for (const sec of sections()) {
      const group = schema.find((g) => g.key === sec.key);
      const hits = q && group
        ? group.settings.filter((x) => tr(x.label).toLowerCase().includes(q)
                                       || x.key.toLowerCase().includes(q))
        : [];
      if (q && !tr(sec.name).toLowerCase().includes(q) && !hits.length) continue;
      keep.push(Object.assign({}, sec, { hits: hits.length }));
    }
    if (!keep.length) {
      listBox.appendChild(el('p', { class: 'faint p-3', text: tr('Nothing matches.') }));
      return;
    }
    for (const [title, secs] of grouped(keep)) {
      listBox.appendChild(el('p', { class: 'set-group', text: tr(title) }));
      for (const sec of secs) {
        listBox.appendChild(el('button', {
          class: `set-item${sec.key === section ? ' is-active' : ''}`,
          type: 'button',
          onClick: () => { section = sec.key; drawList(filter); showPane(); draw(); }
        }, [
          el('span', { class: 'set-item__ico' }, [icon(sec.icon || 'gear', 18)]),
          el('span', { class: 'set-item__text' }, [
            el('span', { class: 'set-item__name', text: tr(sec.name) }),
            sec.blurb ? el('span', { class: 'set-item__blurb', text: tr(sec.blurb) }) : null
          ]),
          q && sec.hits ? el('span', { class: 'set-item__count', text: String(sec.hits) }) : null,
          el('span', { class: 'set-item__go' }, [icon('chevron-right', 16)])
        ]));
      }
    }
  }

  /* ---- one control per setting type ---- */
  function controlFor(def) {
    const current = (pending[def.key] !== undefined) ? pending[def.key] : def.value;
    /* Compared against the live map rather than the value captured when
       this row was drawn, so that after a save the row still knows what
       "unchanged" means without the screen being redrawn. */
    const base = () => (settings && settings[def.key] !== undefined
      ? settings[def.key] : def.value);
    const mark = (v) => {
      if (String(v) === String(base())) delete pending[def.key];
      else pending[def.key] = v;
      saveFailed = false;
      drawSaveBar();
    };

    if (def.type === 'BOOL') {
      const box = el('input', { type: 'checkbox', class: 'switch__input' });
      box.checked = current === true || current === 'true';
      box.addEventListener('change', () => mark(box.checked));
      return el('label', { class: 'switch' }, [box, el('span', { class: 'switch__track' })]);
    }

    if (def.type === 'SELECT') {
      const node = select(def.options.map(([value, label]) => ({
        value: String(value), label: tr(String(label))
      })), {});
      node.value = String(current);
      node.addEventListener('change', () => {
        const picked = def.options.find(([v]) => String(v) === node.value);
        mark(picked ? picked[0] : node.value);
      });
      return node;
    }

    if (def.type === 'MULTI') {
      /* Tapped on and off. This was a box with DINE_IN,TAKEAWAY typed in
         it, where one letter wrong quietly switched a way of selling off. */
      const chosen = new Set(String(current || '').split(',').map((v) => v.trim()).filter(Boolean));
      const row = el('div', { class: 'chips chips--set' });
      def.options.forEach(([value, label]) => {
        const chip = el('button', {
          class: `chip${chosen.has(value) ? ' is-on' : ''}`, type: 'button', text: tr(String(label)),
          'aria-pressed': String(chosen.has(value)),
          onClick: () => {
            if (chosen.has(value) && chosen.size === 1) {
              toastWarn(tr('Keep at least one.'));
              return;
            }
            if (chosen.has(value)) chosen.delete(value); else chosen.add(value);
            chip.classList.toggle('is-on', chosen.has(value));
            chip.setAttribute('aria-pressed', String(chosen.has(value)));
            mark(def.options.map((o) => o[0]).filter((v) => chosen.has(v)).join(','));
          }
        });
        row.appendChild(chip);
      });
      return row;
    }

    if (def.type === 'STATE') {
      const node = select([{ value: '', label: tr('Select a state') }]
        .concat(STATE_OPTIONS), {});
      node.value = String(current || '');
      node.addEventListener('change', () => mark(node.value));
      return node;
    }

    if (def.type === 'TEXTAREA') {
      const node = el('textarea', { class: 'input', rows: 3 });
      node.value = String(current || '');
      node.addEventListener('input', () => mark(node.value));
      node.addEventListener('blur', () => mark(node.value));
      return node;
    }

    const attrs = { value: String(current === undefined || current === null ? '' : current) };
    if (def.type === 'NUMBER') {
      attrs.type = 'number';
      if (def.min !== undefined) attrs.min = def.min;
      if (def.max !== undefined) attrs.max = def.max;
    }
    if (def.type === 'EMAIL') attrs.type = 'email';
    if (def.type === 'URL') attrs.placeholder = 'https://';
    if (def.type === 'MOBILE') attrs.placeholder = '98765 43210';
    const node = input(attrs);
    const typed = () => (def.type === 'NUMBER'
      ? (node.value === '' ? '' : Number(node.value)) : node.value);
    node.addEventListener('input', () => mark(typed()));
    node.addEventListener('blur', () => mark(typed()));
    if (def.unit) {
      return el('div', { class: 'input-unit' }, [node, el('span', { text: def.unit })]);
    }
    return node;
  }

  /* ------------------------------------------------------------------
   * Nothing is changed until Save is pressed
   *
   * For a while a change saved itself the moment it was made. That cured
   * settings people swore they had saved, and brought something worse: a
   * thumb brushing a switch on the way down the page changed the shop's
   * bills, with nobody having decided to. So it waits. What cured the
   * first complaint is that it cannot be missed: the bar sits over the
   * foot of the screen from the first change on, says how many there are,
   * and leaving with some still waiting asks.
   * ---------------------------------------------------------------- */
  let saving = false;
  let saveFailed = false;

  function drawSaveBar() {
    const count = Object.keys(pending).length;
    clear(saveBar);
    if (!count && !saving) { saveBar.style.display = 'none'; return; }
    saveBar.style.display = '';
    saveBar.append(
      el('span', { class: 'save-bar__text',
                   text: saving ? tr('Saving...') : saveFailed ? tr('Not saved. Try again.')
                     : count === 1 ? tr('1 change not saved') : tr('{n} changes not saved', { n: count }) }),
      el('button', { class: 'btn', type: 'button', text: tr('Cancel'), disabled: saving,
                     onClick: () => { for (const k in pending) delete pending[k];
                                      saveFailed = false; drawSaveBar(); draw(); } }),
      el('button', { class: 'btn btn--primary', type: 'button', text: tr('Save'), disabled: saving,
                     onClick: () => saveNow() })
    );
  }

  async function saveNow() {
    const payload = {};
    for (const k in pending) payload[k] = pending[k];
    if (!Object.keys(payload).length) return;

    saving = true;
    saveFailed = false;
    drawSaveBar();
    try {
      const data = await api.request('settings_update', { settings: payload });
      /* Only what was actually sent is cleared. Anything typed while the
         request was in the air stays pending and saves on the next go. */
      for (const k in payload) {
        if (String(pending[k]) === String(payload[k])) delete pending[k];
      }
      if (data && data.settings) { settings = data.settings; setSettings(settings); }
      else { Object.assign(settings, payload); setSettings(settings); }
      await syncRefresh('settings');
      saving = false;
      drawSaveBar();
      applyLocalPrefs();
      toastOk(tr('Settings saved.'));
      if (mount.isConnected) await load({ force: true });
      return true;
    } catch (err) {
      saving = false;
      saveFailed = true;
      drawSaveBar();
      toastErr(err.message);
      return false;
    }
  }

  /* Gone somewhere else with changes still waiting. */
  function leaving() {
    const count = Object.keys(pending).length;
    if (!count || saving) return;
    modal({
      title: tr('Save the changes?'), width: '400px',
      body: el('p', { class: 'modal__text', text: count === 1
        ? tr('You changed one setting and did not save it.')
        : tr('You changed {n} settings and did not save them.', { n: count }) }),
      actions: [
        { label: tr('Do not save'), class: 'btn--ghost' },
        { label: tr('Save'), class: 'btn--primary',
          onClick: async (close) => { if (await saveNow()) close(true); } }
      ]
    });
  }

  /* A few settings also change this device straight away. */
  function applyLocalPrefs() {
    const size = settings['pos.print_size'];
    if (size) setPrintSize(size);
  }

  function drawSettingsGroup(group) {
    const rows = group.settings.map((def) => el('div', { class: 'set-row' }, [
      el('div', { class: 'set-row__main' }, [
        el('span', { class: 'set-row__label', text: tr(def.label) }),
        def.help ? el('span', { class: 'set-row__help', text: tr(def.help) }) : null
      ]),
      el('div', { class: 'set-row__control' }, [controlFor(def)])
    ]));
    return el('div', {}, [
      el('div', { class: 'set-head' }, [
        el('h3', { text: tr(group.name) }),
        el('p', { class: 'faint', text: tr(group.blurb) })
      ]),
      el('div', { class: 'set-rows' }, rows)
    ]);
  }

  function take(data) {
    settings = (data && data.settings) || {};
    schema = (data && data.schema) || [];
    setSettings(settings);
  }

  /**
   * Paint from the last copy straight away, then quietly replace it with a
   * fresh one. Switching language re-renders this screen, and waiting on a
   * round trip to redraw a list of section names the browser already has is
   * two seconds of blank for no reason.
   */
  async function load({ force = false } = {}) {
    const held = localdb.whole('settings');
    if (held && !force) {
      take(held);
      drawList();
      draw();
      /* Then ask, behind it. A setting the server has learned since this
         device last pulled - a new option, or one changed on another
         phone - was otherwise missing from here until some later sync. */
      api.tryRequest('settings_get', {}).then(async (data) => {
        if (!data || !data.schema) return;
        const same = JSON.stringify([data.schema, data.settings])
                     === JSON.stringify([held.schema, held.settings]);
        await localdb.put('settings', data);
        /* Nobody's half-typed line is redrawn under them. */
        if (same || !mount.isConnected || Object.keys(pending).length
            || paneBox.contains(document.activeElement)) return;
        take(data);
        drawList();
        draw();
      });
      return;
    }
    let first = true;
    await api.swr('settings_get', {}, (data) => {
      take(data);
      if (first) { first = false; drawList(); draw(); }
      else { drawList(); if (!Object.keys(pending).length) draw(); }
    }, { force, ttl: 60 * 1000 });
  }

  let drawToken = 0;

  async function draw() {
    /* Each section loads at its own speed. Without this, clicking two in
       quick succession can leave the slower one's content on screen under
       the other one's heading. */
    const mine = ++drawToken;
    const stale = () => mine !== drawToken;

    clear(paneBox).appendChild(spinner());
    try {
      const group = schema.find((g) => g.key === section);
      if (stale()) return;
      if (group) {
        clear(paneBox).appendChild(drawSettingsGroup(group));
      } else if (section === 'plan') {
        const host = el('div');
        await drawBilling(host);
        if (stale()) return;
        clear(paneBox).appendChild(host);
      } else if (section === 'staff') {
        clear(paneBox).append(
          el('div', { class: 'set-head' }, [
            el('h3', { text: tr('Staff & roles') }),
            el('p', { class: 'faint', text: tr('Who can sign in, and what each person may do.') })
          ]),
          el('button', { class: 'btn btn--primary', text: tr('Open staff'),
                         onClick: () => go('STAFF') })
        );
      } else if (section === 'devices') {
        const host = el('div');
        clear(paneBox).appendChild(host);
        await drawDevices(host);
      } else if (section === 'sync') {
        clear(paneBox).appendChild(drawSync());
      } else if (section === 'printing') {
        clear(paneBox).appendChild(drawPrinting());
      } else if (section === 'getapp') {
        clear(paneBox).appendChild(drawGetApp());
      } else if (section === 'look') {
        clear(paneBox).appendChild(drawLook());
      } else if (section === 'data') {
        clear(paneBox).appendChild(drawData());
      } else if (section === 'support') {
        const host = el('div');
        await drawSupport(host);
        if (stale()) return;
        clear(paneBox).appendChild(host);
      } else {
        clear(paneBox).appendChild(drawAccount());
      }
    } catch (err) {
      if (stale()) return;
      clear(paneBox).appendChild(emptyState(tr('Could not load.'), err.message));
    }
  }

  /**
   * Printing is set per device, not per business: the tablet at the
   * counter has a Bluetooth printer, the owner's phone has none, and the
   * back office prints to A4. So this lives in local settings and the
   * section says so plainly rather than leaving someone wondering why
   * their choice did not reach the other till.
   */
  /**
   * The phones a shop has put on its account.
   *
   * The code is deliberately large on screen: it gets read out across a
   * counter to someone holding a phone, and a six character code in body
   * text is misread often enough to be worth the space.
   */
  async function drawDevices(host) {
    const codeBox = el('div', { class: 'joincode', style: 'display:none' });
    const listBox = el('div', { class: 'mt-4' });

    const makeBtn = el('button', { class: 'btn btn--primary', text: tr('Add a phone') });
    makeBtn.addEventListener('click', async () => {
      const label = await promptBox(tr('What should this phone be called?'),
                                    { placeholder: tr('Floor phone 1') });
      if (label === null) return;
      busy(makeBtn, true, tr('Making a code\u2026'));
      try {
        const data = await api.request('device_code_create', { label });
        clear(codeBox);
        codeBox.style.display = 'block';
        codeBox.append(
          el('p', { class: 'faint', text: tr('On the phone, open this app and tap '
                    + '\u201CStaff? Join with a shop code\u201D.') }),
          el('div', { class: 'joincode__code', text: data.code }),
          el('p', { class: 'faint',
                    text: tr('Works once, for the next {n} minutes.',
                             { n: data.valid_minutes }) })
        );
        refresh();
      } catch (err) {
        toastErr(err.message);
      } finally {
        busy(makeBtn, false);
      }
    });

    host.append(
      el('div', { class: 'set-head' }, [
        el('h3', { text: tr('Staff devices') }),
        el('p', { class: 'faint',
                  text: tr('A phone joins once with a code. After that each person '
                         + 'signs in with their own PIN, so you never share a password.') })
      ]),
      el('div', { class: 'btn-row' }, [makeBtn]),
      codeBox,
      listBox
    );

    await refresh();

    async function refresh() {
      clear(listBox).appendChild(el('p', { class: 'faint', text: tr('Loading\u2026') }));
      try {
        const data = await api.request('device_list', {});
        clear(listBox);
        if (!data.devices.length) {
          listBox.appendChild(el('p', { class: 'faint',
            text: tr('No phones are on this account yet.') }));
          return;
        }
        for (const d of data.devices) {
          listBox.appendChild(el('div', { class: 'set-row' }, [
            el('div', {}, [
              el('div', { class: 'set-row__label', text: d.label || tr('Unnamed phone') }),
              el('div', { class: 'set-row__help',
                          text: tr('Last used {when}',
                                   { when: d.last_seen_at
                                       ? fmtDateTime(d.last_seen_at) : tr('never') }) })
            ]),
            el('button', { class: 'btn btn--danger', text: tr('Remove'),
                           onClick: async (ev) => {
                             if (!await confirmBox(
                               tr('Remove {name}? Nobody will be able to sign in on it.',
                                  { name: d.label || tr('this phone') }),
                               { danger: true, okLabel: tr('Yes, remove') })) return;
                             busy(ev.currentTarget, true);
                             try {
                               await api.request('device_revoke', { session_id: d.session_id });
                               toastOk(tr('That phone is off the account.'));
                               refresh();
                             } catch (err) { toastErr(err.message); }
                           } })
          ]));
        }
      } catch (err) {
        clear(listBox).appendChild(el('p', { class: 'banner banner--err', text: err.message }));
      }
    }
  }

  /**
   * Every printer this device prints on, and which job goes to which.
   *
   * A shop of any size has at least two - the bill printer at the counter
   * and the ticket printer in the kitchen - and the whole point of the
   * second one is that a kitchen ticket comes out in the kitchen without
   * anybody carrying it. Printers live on the device rather than the
   * account, because the counter machine and a waiter's phone are in
   * different rooms and plug into different things.
   */
  function drawPrinting() {
    const box = el('div', {});
    const listBox = el('div', { class: 'stack mt-4' });
    const routeBox = el('div', { class: 'stack mt-4' });

    /* What this device can do, said plainly and before anything is
       chosen. A shopkeeper on an iPhone needs to know that the route
       which works is the last one in the list, not discover it by trying
       the first two. */
    const can = deviceCan();
    const canDo = can.network
        ? tr('This device can print over Bluetooth, over a USB (OTG) cable, over Wi-Fi or LAN, and through any printer it already has.')
      : can.bluetooth && can.usb
        ? tr('This device can print over Bluetooth, over USB, and through any printer it already has.')
      : can.bluetooth
        ? tr('This device can print over Bluetooth, and through any printer it already has.')
      : can.apple
        ? tr('iPhone and iPad cannot reach a Bluetooth or USB printer from a browser \u2014 Apple does not allow it. Printing goes through any printer this device already has, which includes AirPrint over Wi-Fi.')
        : tr('This device prints through any printer it already has. For a Bluetooth printer, open the app in Chrome.');

    box.append(
      el('div', { class: 'set-head' }, [
        el('h3', { text: tr('Printers') }),
        el('p', { class: 'faint',
                  text: tr('These are for this device only. Each till and phone has its own.') }),
        el('p', { class: 'faint', text: canDo })
      ]),
      el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn btn--primary', text: tr('Add a printer'),
                       onClick: () => addDialog() }),
        el('button', { class: 'btn', text: tr('Bill designs'),
                       onClick: () => billDesignDialog() })
      ]),
      listBox, routeBox
    );

    draw();
    return box;

    function draw() {
      const printers = listPrinters();
      clear(listBox);
      clear(routeBox);

      if (!printers.length) {
        listBox.appendChild(emptyState(
          tr('No printers set up yet.'),
          tr('Until you add one, printing opens the browser\u2019s print dialog.')));
        return;
      }

      for (const p of printers) listBox.appendChild(printerRow(p));

      /* What goes where. A shop that only bills has one kind of job and
         one printer; a kitchen has two of each, and the second printer is
         the whole reason a ticket does not have to be carried. */
      const dining = hasModule('dining');
      if (printers.length < 2 && !dining) return;
      routeBox.append(
        el('div', { class: 'set-head' }, [
          el('h3', { text: tr('What prints where') }),
          el('p', { class: 'faint',
                    text: printers.length < 2
                      ? tr('Both come out of the same printer. Add the kitchen\u2019s own printer and pick it here.')
                      : tr('A kitchen ticket should come out in the kitchen.') })
        ])
      );
      const kinds = !dining ? ['BILL', 'OTHER']
        : printers.length < 2 ? ['BILL', 'KITCHEN'] : JOB_KINDS;
      for (const kind of kinds) {
        const pick = select(printers.map((p) => ({ value: p.id, label: p.name })),
                            { value: routing()[kind] || printers[0].id });
        pick.addEventListener('change', () => {
          setRoute(kind, pick.value);
          toastOk(tr('Saved.'));
        });
        routeBox.appendChild(el('div', { class: 'set-row' }, [
          el('div', { class: 'set-row__label', text: jobKindLabel(kind) }),
          pick
        ]));
      }
      if (dining && allowed('kot_print_take')) routeBox.appendChild(stationRow());
    }

    /* Waiters send orders from their own phones, and the kitchen's printer
       is wired to one machine. That machine prints for all of them. */
    function stationRow() {
      const box = el('input', { type: 'checkbox', class: 'switch__input' });
      box.checked = isStation();
      box.addEventListener('change', async () => {
        const on = box.checked;
        /* This reaches every phone in the shop, so it is asked, not brushed. */
        if (!await confirmBox(on ? tr('Print every KOT on this device from now on?')
                                 : tr('Stop printing every KOT on this device?'),
                              { okLabel: on ? tr('Yes, print here') : tr('Yes, stop') })) {
          box.checked = !on;
          return;
        }
        try {
          /* The shop's own setting has to agree, or the phone that took
             the order would print it as well. */
          if (allowed('settings_update')) {
            await api.request('settings_update', { settings: {
              'dining.auto_print_kot': true,
              'dining.kot_print_from': on ? 'STATION' : 'SENDER' } });
            setSettings(Object.assign({}, store.settings, {
              'dining.auto_print_kot': true,
              'dining.kot_print_from': on ? 'STATION' : 'SENDER' }));
          } else if (on && String(setting('dining.kot_print_from', 'SENDER')) !== 'STATION') {
            box.checked = false;
            toastErr(tr('Ask the owner to choose "One counter device prints them all" in Settings, Dining first.'));
            return;
          }
          setStation(on);
          toastOk(on ? tr('Every KOT will now print on this device.')
                     : tr('KOTs will print on the phone that takes the order.'));
        } catch (err) { box.checked = !on; toastErr(err.message); }
      });
      return el('div', { class: 'set-row' }, [
        el('div', {}, [
          el('div', { class: 'set-row__label', text: tr('Print every KOT here') }),
          el('div', { class: 'set-row__help',
                      text: tr('For the one device the kitchen printer is connected to. Orders from every phone print here, as long as the app is open.') })
        ]),
        el('div', { class: 'set-row__control' }, [
          el('label', { class: 'switch' }, [box, el('span', { class: 'switch__track' })])
        ])
      ]);
    }

    function printerRow(p) {
      const cable = p.route === 'usb' && usbBridge() ? pluggedPrinters() : null;
      const status = cable
        ? (cable.some((d) => d.key === p.usb_key) || (cable.length === 1) ? tr('Plugged in')
          : tr('Not plugged in'))
        : p.route === 'bluetooth' || p.route === 'usb'
        ? tr('Connects on the first print')
        : routeLabel(p.route);

      return el('div', { class: 'set-row' }, [
        el('div', {}, [
          el('div', { class: 'set-row__label', text: p.name }),
          el('div', { class: 'set-row__help',
                      text: [routeLabel(p.route), p.width,
                             p.route === 'usb' ? '' : p.address || ''].filter(Boolean).join('  \u00B7  ') }),
          el('div', { class: 'set-row__help', text: status })
        ]),
        el('div', { class: 'btn-row' }, [
          el('button', { class: 'btn', text: tr('Test'),
                         onClick: async (ev) => {
                           const btn = ev.currentTarget;
                           busy(btn, true, tr('Printing\u2026'));
                           try {
                             /* Testing a printer must not change anything.
                                This used to write the tested printer's paper
                                into the device-wide default, so testing a
                                58 mm printer once quietly left every later
                                fallback print at 58 mm - including bills
                                going to an 80 mm roll. testPrint takes the
                                printer and reads its own width. */
                             await testPrint(p);
                           } catch (err) { toastErr(printerTrouble(err, p)); }
                           finally { busy(btn, false); }
                         } }),
          el('button', { class: 'btn', text: tr('Edit'),
                         onClick: () => addDialog(p) }),
          el('button', { class: 'btn btn--danger', text: tr('Remove'),
                         onClick: async () => {
                           if (!await confirmBox(
                             tr('Remove {name}?', { name: p.name }),
                             { danger: true, okLabel: tr('Yes, remove') })) return;
                           removePrinter(p.id);
                           draw();
                         } })
        ])
      ]);
    }

    function addDialog(existing) {
      const p = existing || {};
      const name = input({ value: p.name || '', placeholder: tr('Kitchen printer') });
      /* One list of names, in printers.js. Three copies had drifted, so
         the same connection was called "The print dialog" here and
         something else on the printer list beside it.
         What this device can do decides the order and says so in the
         option itself: a route that cannot work here is marked before
         it is chosen, not after. */
      const can = deviceCan();
      const supported = (r) =>
        r === 'btclassic' ? can.btclassic
        : r === 'bluetooth' ? can.bluetooth
        : r === 'usb' ? can.usb
        : r === 'network' ? can.network || can.rawbt
        : r === 'builtin' ? can.rawbt
        : true;
      /* The Android route is only ever offered inside the Android app,
         where a native socket can be opened; in a browser it is left out
         of the list entirely rather than shown greyed, because there is
         nothing the shopkeeper could do about it there. */
      const order = ['bluetooth', 'usb', 'network', 'builtin', 'browser']
        .concat(can.btclassic ? ['btclassic'] : [])
        .sort((a, b) => (supported(b) ? 1 : 0) - (supported(a) ? 1 : 0));
      const route = select(
        order.map((value) => ({
          value,
          label: supported(value) ? routeLabel(value)
            : tr('{r} \u2014 not on this device', { r: routeLabel(value) })
        })),
        { value: p.route || bestRoute() });
      const width = select([
        { value: '58mm', label: tr('58 mm') },
        { value: '80mm', label: tr('80 mm') }
      ], { value: p.width || '80mm' });
      const address = input({ value: p.address || '', placeholder: '192.168.1.50:9100' });

      /* Pairing itself stays in Android's own Bluetooth settings: it needs
         the PIN printed on the printer, and it is a screen every
         shopkeeper has already seen. This only picks from what is paired. */
      const paired = select([{ value: '', label: tr('Choose a paired printer\u2026') }],
                            { value: p.address || '' });
      /* On a cable, inside the app: whatever is plugged in, by name. */
      const cabled = select([], {});
      const refreshCabled = () => {
        const here = pluggedPrinters();
        const was = cabled.value || p.usb_key || '';
        clear(cabled);
        if (!here.length) {
          cabled.appendChild(el('option', { value: was, text: tr('No USB printer is plugged in') }));
          return;
        }
        for (const d of here) cabled.appendChild(el('option', { value: d.key, text: d.name }));
        cabled.value = here.some((d) => d.key === was) ? was : here[0].key;
        if (!name.value.trim() && route.value === 'usb') name.value = here.find((d) => d.key === cabled.value).name;
      };

      const refreshPaired = () => {
        let list = [];
        let failure = '';
        try { list = androidPrinters(); } catch (err) { failure = err.message; }
        clear(paired);
        paired.appendChild(el('option', { value: '',
          text: list.length ? tr('Choose a paired printer\u2026')
            : (failure || tr('No printer is paired yet. Pair it in Android\u2019s Bluetooth settings first.')) }));
        for (const d of list) {
          paired.appendChild(el('option', { value: d.address,
                                            text: `${d.name} (${d.address})` }));
        }
        paired.value = p.address || '';
      };
      paired.addEventListener('change', () => {
        address.value = paired.value;
        const chosen = [...paired.options].find((o) => o.value === paired.value);
        if (chosen && !name.value.trim()) name.value = chosen.textContent.split(' (')[0];
      });
      /* Steps big enough to see. 15 and 30 per cent were too small to
         tell apart on paper, so the setting looked broken. */
      const scale = select([
        { value: '1', label: tr('Normal') },
        { value: '1.25', label: tr('Large') },
        { value: '1.5', label: tr('Extra large') }
      ], { value: String(p.text_scale || 1) });
      const density = select([
        { value: 'normal', label: tr('Normal') },
        { value: 'dark', label: tr('Darker') },
        { value: 'darker', label: tr('Darker still') },
        { value: 'darkest', label: tr('Darkest') }
      ], { value: p.density || 'normal' });
      /* Lines of blank paper. A printer with a cutter feeds to it by
         itself; one that is torn by hand needs the last line to clear the
         teeth, and how far that is differs from one to the next. */
      const after = select([
        { value: '0', label: tr('None') },
        { value: '1', label: tr('Very little') },
        { value: '2', label: tr('Normal') },
        { value: '4', label: tr('More') },
        { value: '6', label: tr('Most') }
      ], { value: String(feedOf(p)) });

      /* Asked while it is being added, because that is when the person
         knows: they are standing at the kitchen with the printer in their
         hand. */
      const already = listPrinters().length;
      const usedFor = select([
        { value: 'BILL', label: tr('Bills') },
        { value: 'KITCHEN', label: tr('Kitchen tickets (KOT)') },
        { value: 'BOTH', label: tr('Bills and kitchen tickets') }
      ], { value: already ? 'KITCHEN' : 'BOTH' });
      const askUse = !existing && hasModule('dining');

      const connectBtn = el('button', { class: 'btn btn--block' });
      let pendingLink = null;

      /* The address is on a slip most people have never printed, so the app
         looks for the printer itself. */
      const foundBox = el('div', { class: 'btn-row mt-2' });
      const findBtn = el('button', { class: 'btn btn--block mt-2', type: 'button',
        text: tr('Find printers on this Wi-Fi'),
        onClick: async () => {
          busy(findBtn, true, tr('Looking\u2026'));
          clear(foundBox);
          try {
            const got = await findNetworkPrinters();
            if (!got.ok) {
              toastErr(got.code === 'NO_WIFI' ? tr('Join the Wi-Fi the printer is on first.')
                                              : tr('Could not look for printers. Type the address instead.'));
              return;
            }
            const all = got.printers || [];
            if (!all.length) {
              toastWarn(tr('No printer answered. Check that it is on and on the same Wi-Fi, or type its address.'));
              return;
            }
            address.value = all[0];
            if (all.length > 1) {
              for (const one of all) {
                foundBox.appendChild(el('button', { class: 'btn btn--sm', type: 'button', text: one,
                                                    onClick: () => { address.value = one; } }));
              }
            }
            toastOk(tr('Found {n}: {list}', { n: all.length, list: all.join(', ') }));
          } finally { busy(findBtn, false); }
        } });
      const addrField = el('div', {}, [
        field(tr('Printer address'), address, {
          hint: can.network
            ? tr('The printer prints it on its own slip: hold FEED while switching it on. The part after the colon is nearly always 9100.')
            : tr('The printer\u2019s IP and port, as RawBT shows it. A browser cannot open a network socket itself, so RawBT does it.')
        }),
        can.network ? findBtn : null, foundBox
      ].filter(Boolean));
      /* The way out when a printer does not advertise anything the
         chooser recognises - which the cheapest ones often do not. It
         drops the filter and lists everything, so the shopkeeper can
         pick theirs by name rather than conclude it is unsupported. */
      const showAllBtn = el('button', {
        class: 'btn btn--ghost btn--sm btn--block mt-2',
        text: tr('My printer is not listed')
      });
      const connectField = el('div', { class: 'mt-3' }, [connectBtn, showAllBtn]);
      const note = el('p', { class: 'set-row__help' });

      /* An Android phone in a browser is the one case where the right
         answer is somewhere else entirely. Chrome reaches Low Energy
         printers alone; a great many thermal printers speak Bluetooth
         Classic, pair in Android's own settings, and then never appear
         here at all - with nothing on screen to say why. So when the
         phone is Android and this is not the app, say so, and give the
         address rather than describing it. */
      const needsTheApp = /Android/i.test(navigator.userAgent) && !androidBridge();
      const appLink = el('p', { class: 'set-row__help' });
      appLink.style.display = 'none';
      appLink.appendChild(document.createTextNode(
        tr('The TX360 app for Android prints on more printers than a browser can: Bluetooth Classic, a USB (OTG) cable, and Wi-Fi without RawBT: ')));
      const a = el('a', { href: CONFIG.APK_URL });
      a.textContent = tr('download it');
      a.rel = 'noopener';
      appLink.appendChild(a);

      const pairedField = field(tr('Printer'), paired, {
        hint: tr('Printers this phone is already paired with. Pair a new one in Android\u2019s Bluetooth settings - it needs the PIN printed on the printer.')
      });

      const cabledField = el('div', {}, [
        field(tr('Printer'), cabled, {
          hint: tr('Connect the printer to the phone with an OTG adapter and switch it on. The phone asks once if TX360 may use it: tap OK.') }),
        el('button', { class: 'btn btn--sm mt-2', type: 'button', text: tr('Look again'), onClick: () => refreshCabled() })
      ]);
      /* Plugging it in while this is open is the usual way round. */
      const offCable = onCable(() => {
        if (!cabled.isConnected) { offCable(); return; }
        if (route.value === 'usb') setTimeout(refreshCabled, 400);
      });

      const sync = () => {
        const r = route.value;
        const inApp = !!usbBridge();
        cabledField.style.display = r === 'usb' && inApp ? 'block' : 'none';
        if (r === 'usb' && inApp) refreshCabled();
        addrField.style.display = r === 'network' ? 'block' : 'none';
        pairedField.style.display = r === 'btclassic' ? 'block' : 'none';
        if (r === 'btclassic') refreshPaired();
        connectField.style.display = r === 'bluetooth' || (r === 'usb' && !inApp) ? 'block' : 'none';
        connectBtn.textContent = r === 'usb' ? tr('Choose a USB printer')
                                             : tr('Pair a Bluetooth printer');
        connectBtn.disabled = (r === 'bluetooth' && !bluetoothSupported())
                           || (r === 'usb' && !usbSupported());
        note.textContent =
            r === 'bluetooth' && !bluetoothSupported()
              ? tr('This browser cannot talk to Bluetooth printers. Chrome on Android or a desktop Chrome can.')
          : r === 'usb' && !inApp && !usbSupported() && insideApp()
              ? tr('Update the TX360 app to print over a USB cable.')
          : r === 'usb' && !inApp && !usbSupported()
              ? tr('This browser cannot talk to USB printers. Chrome can; Safari cannot.')
          : r === 'network'
              ? (can.network ? tr('Straight to the printer over the shop\u2019s own Wi-Fi. No other app is needed.')
                 : insideApp() ? tr('Update the TX360 app and it prints over Wi-Fi by itself. Until then this needs the RawBT app.')
                 : tr('Needs the RawBT app on this device.'))
          : r === 'btclassic'
              ? tr('Goes straight to the printer through this app, which can open a Bluetooth Classic connection that no browser can. This is the route for a printer that pairs in Android but never appears in the browser.')
          : r === 'browser'
              ? tr('Works with every printer this device already has - USB, Wi-Fi, LAN, AirPrint - because it goes through the operating system\u2019s own driver. The only route an iPhone or iPad has, and the one to use when a USB printer says the driver is already using it. The page is sized to the roll, so a 58 mm or 80 mm receipt comes out at its real width.')
          : '';
        appLink.style.display =
          needsTheApp && r !== 'usb' ? 'block' : 'none';
      };
      route.addEventListener('change', sync);

      const choose = async (btn, showAll) => {
        busy(btn, true, tr('Waiting for you to choose\u2026'));
        try {
          if (route.value === 'usb') {
            const link = await connectUsb({ showAll });
            pendingLink = { kind: 'usb', link };
            if (!name.value.trim()) name.value = link.name;
            toastOk(tr('Connected to {name}.', { name: link.name }));
          } else {
            const got = await connectBluetooth({ showAll });
            pendingLink = { kind: 'bluetooth' };
            if (!name.value.trim()) name.value = got;
            toastOk(tr('Connected to {name}.', { name: got }));
          }
        } catch (err) { toastErr(err.message); }
        finally { busy(btn, false); }
      };
      connectBtn.addEventListener('click', () => choose(connectBtn, false));
      showAllBtn.addEventListener('click', () => choose(showAllBtn, true));

      const body = el('div', {}, [
        field(tr('What to call it'), name,
              { hint: tr('Something you will recognise: Kitchen, Counter, Bar.') }),
        askUse ? field(tr('What it prints'), usedFor) : null,
        field(tr('How it connects'), route),
        note,
        connectField,
        cabledField,
        addrField,
        el('div', { class: 'field-row mt-3' }, [
          pairedField,
          field(tr('Paper'), width), field(tr('Text size'), scale),
          field(tr('Print darkness'), density),
          field(tr('Blank paper after a slip'), after)
        ]),
        el('p', { class: 'set-row__help',
                  text: tr('If the last line stays inside the printer when you tear the paper, choose more.') })
      ]);
      sync();

      modal({
        title: existing ? tr('Edit printer') : tr('Add a printer'),
        body, width: '560px',
        actions: [
          { label: tr('Cancel'), class: 'btn--ghost' },
          { label: tr('Save'), class: 'btn--primary', onClick: (close) => {
              if (route.value === 'network' && can.network
                  && !/^\s*\d{1,3}(\.\d{1,3}){3}\s*(:\s*\d+)?\s*$/.test(address.value)) {
                toastErr(tr('That printer address is not right. It looks like 192.168.1.50:9100.'));
                return;
              }
              /* Android's question comes now, with the printer in hand, and
                 not in the middle of the first bill. */
              if (usbBridge() && route.value === 'usb' && cabled.value) allowUsb(cabled.value);
              const patch = {
                name: name.value.trim() || tr('Printer'),
                route: route.value, width: width.value,
                address: address.value.trim(),
                usb_key: usbBridge() && route.value === 'usb' ? cabled.value : p.usb_key || '',
                usb: pendingLink && pendingLink.kind === 'usb' ? usbIdentity(pendingLink.link) : p.usb || null,
                text_scale: Number(scale.value) || 1,
                density: density.value,
                feed: Number(after.value)
              };
              const saved = existing ? updatePrinter(existing.id, patch)
                                     : addPrinter(patch);
              if (askUse && saved && already) {
                const kitchen = ['KITCHEN', 'TANDOOR', 'BAR', 'COUNTER'];
                const kinds = usedFor.value === 'BILL' ? ['BILL', 'OTHER']
                  : usedFor.value === 'KITCHEN' ? kitchen : JOB_KINDS;
                for (const kind of kinds) setRoute(kind, saved.id);
              }
              /* The live connection belongs to the printer that was just
                 paired, so it is keyed once the printer has an id. */
              if (pendingLink && saved) {
                if (pendingLink.kind === 'usb') rememberUsb(saved.id, pendingLink.link);
                else rememberBluetooth(saved.id, null, null);
              }
              close(true);
              draw();
              toastOk(tr('Saved.'));
            } }
        ]
      });
    }
  }
  /* How the app looks.
   *
   * A grocery counter and a dine-in floor are not the same business and
   * should not be the same colour. Each skin is a palette, and light or
   * dark sits on top of it - the two are separate choices, so a shop
   * that works nights can have a warm restaurant look in dark. */
  function drawLook() {
    const modes = el('div', { class: 'modes' });
    const colours = el('div', { class: 'swatches' });
    const MODES = [['light', tr('Light'), ['#ffffff', '#ffffff']], ['dark', tr('Dark'), ['#17211d', '#17211d']],
                   ['black', tr('Black'), ['#000000', '#000000']], ['auto', tr('Auto'), ['#ffffff', '#17211d']]];
    /* Tried on the spot: the whole app is the preview. */
    const paint = () => {
      const now = prefs();
      clear(modes);
      for (const [key, label, [left, right]] of MODES) {
        modes.appendChild(el('button', {
          class: `mode${(now.theme || 'auto') === key ? ' is-on' : ''}`, type: 'button',
          onClick: () => { setPref('theme', key); applyTheme(); paint(); }
        }, [
          el('span', { class: 'mode__pic', 'aria-hidden': 'true' }, [
            el('i', { style: `background:${left}` }), el('i', { style: `background:${right}` })]),
          el('span', { text: label })
        ]));
      }
      clear(colours);
      for (const s of SKINS) {
        colours.appendChild(el('button', {
          class: `swatch${(now.skin || 'default') === s.id ? ' is-on' : ''}`, type: 'button',
          onClick: () => { setPref('skin', s.id); applyTheme(); paint(); }
        }, [
          el('span', { class: 'swatch__dot', style: `background:${s.dot}`, 'aria-hidden': 'true' }),
          el('span', { text: tr(s.name) })
        ]));
      }
    };
    paint();
    return el('div', {}, [
      el('div', { class: 'set-head' }, [
        el('h3', { text: tr('Colours & theme') }),
        el('p', { class: 'faint', text: tr('For this phone only. Everybody can have their own.') })
      ]),
      el('p', { class: 'field__label', text: tr('Light or dark') }), modes,
      el('p', { class: 'field__label mt-4', text: tr('Colour') }), colours
    ]);
  }

  function drawSync() {
    const box = el('div', {});
    const rows = el('div', { class: 'set-rows' });

    function when(ms) {
      if (!ms) return tr('Not yet');
      const mins = Math.round((Date.now() - ms) / 60000);
      if (mins < 1) return tr('Just now');
      if (mins === 1) return tr('1 minute ago');
      if (mins < 60) return tr('{n} minutes ago', { n: mins });
      const hrs = Math.round(mins / 60);
      if (hrs === 1) return tr('1 hour ago');
      if (hrs < 24) return tr('{n} hours ago', { n: hrs });
      const days = Math.round(hrs / 24);
      return days === 1 ? tr('1 day ago') : tr('{n} days ago', { n: days });
    }

    /* The queue count only moves when a push runs, and a push cannot run
       while offline. That is exactly when someone wants to know how much
       is waiting, so read the outbox itself. */
    let waiting = 0;
    let durable = true;
    async function readQueue() {
      try { waiting = await api.queueSize(); } catch (err) { waiting = 0; }
      try { durable = await hasLocalDb(); } catch (err) { durable = false; }
      paint();
    }

    function paint() {
      const st = syncState();
      clear(rows);

      rows.appendChild(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-row__main' }, [
          el('span', { class: 'set-row__label', text: tr('Network') }),
          el('span', { class: 'set-row__help',
                       text: navigator.onLine
                         ? tr('Connected. Changes go straight through.')
                         : tr('No network. Everything is saved on this device and sent when it returns.') })
        ]),
        el('div', { class: 'set-row__control' }, [
          el('span', { class: `badge badge--${navigator.onLine ? 'ok' : 'warn'}`,
                       text: navigator.onLine ? tr('Online') : tr('Offline') })
        ])
      ]));

      rows.appendChild(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-row__main' }, [
          el('span', { class: 'set-row__label', text: tr('Last sync') }),
          st.last_error
            ? el('span', { class: 'set-row__help', text: st.last_error })
            : null
        ]),
        el('div', { class: 'set-row__control' }, [
          el('span', { class: 'faint', text: when(st.last_pull) })
        ])
      ]));

      rows.appendChild(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-row__main' }, [
          el('span', { class: 'set-row__label', text: tr('Waiting to be sent') }),
          el('span', { class: 'set-row__help',
                       text: tr('Bills and orders taken while offline. They are never lost.') })
        ]),
        el('div', { class: 'set-row__control' }, [
          el('span', { class: waiting ? 'badge badge--warn' : 'faint',
                       text: waiting ? String(waiting) : tr('Nothing') })
        ])
      ]));

      /* Auto or manual, the shop's choice. Off never risks work: whatever
         was taken offline stays in the outbox until Sync now is pressed. */
      const autoBox = el('input', { type: 'checkbox', class: 'switch__input' });
      autoBox.checked = autoSyncOn();
      autoBox.addEventListener('change', () => {
        setAutoSync(autoBox.checked);
        toastOk(autoBox.checked
          ? tr('Syncing on its own again.')
          : tr('Now only when you press Sync now. Nothing taken offline is lost.'));
        paint();
      });
      rows.appendChild(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-row__main' }, [
          el('span', { class: 'set-row__label', text: tr('Sync by itself') }),
          el('span', { class: 'set-row__help',
                       text: autoSyncOn()
                         ? tr('Every few minutes, and the moment the network comes back.')
                         : tr('Off. Work is kept on this device until you press Sync now.') })
        ]),
        el('div', { class: 'set-row__control' }, [
          el('label', { class: 'switch' }, [autoBox, el('span', { class: 'switch__track' })])
        ])
      ]));

      rows.appendChild(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-row__main' }, [
          el('span', { class: 'set-row__label', text: tr('Sync now') }),
          el('span', { class: 'set-row__help',
                       text: tr('Happens on its own every few minutes, and whenever the network comes back.') })
        ]),
        el('div', { class: 'set-row__control' }, [
          el('button', {
            class: 'btn btn--sm btn--primary',
            text: st.running ? tr('Syncing...') : tr('Sync now'),
            disabled: st.running || !navigator.onLine,
            onClick: async () => {
              paint();
              const result = await syncNow({ manual: true });
              if (result.ok) toastOk(tr('Everything is up to date.'));
              else if (result.reason === 'offline') {
                toastErr(tr('Still no network. Nothing is lost - it goes as soon as there is one.'));
              } else {
                toastErr(result.reason
                  ? tr('Could not finish: {why}', { why: result.reason })
                  : tr('Could not finish. It will try again on its own.'));
              }
              readQueue();
            }
          })
        ])
      ]));

      /* A browser with no database cannot keep anything past a reload.
         Saying so is the difference between an honest offline mode and a
         promise that quietly breaks. */
      if (!durable) {
        rows.appendChild(el('div', { class: 'banner banner--warn' }, [
          el('span', { class: 'banner__text',
                       text: tr('This browser will not let the app store anything. Work taken offline is kept only until this tab is closed. A private window often causes this.') })
        ]));
      }

      /* Where the copy actually lives. People ask, and they are right to:
         "it is saved on your device" is not an answer you can check. */
      rows.appendChild(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-row__main' }, [
          el('span', { class: 'set-row__label', text: tr('Where this copy is kept') }),
          el('span', { class: 'set-row__help', text: storageExplainer() })
        ]),
        el('div', { class: 'set-row__control' }, [
          el('span', { class: 'faint', text: durable ? 'IndexedDB' : tr('Memory only') })
        ])
      ]));

      /* What is actually held, so nobody has to take it on trust. */
      const held = localdb.summary().filter((d) => d.held);
      rows.appendChild(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-row__main' }, [
          el('span', { class: 'set-row__label', text: tr('Held on this device') }),
          el('span', { class: 'set-row__help',
                       text: held.length
                         ? held.map((d) => `${tr(datasetLabel(d.name))}: ${d.count}`).join(' \u00B7 ')
                         : tr('Nothing yet. It fills on the first sync.') })
        ]),
        el('div', { class: 'set-row__control' }, [
          el('button', {
            class: 'btn btn--sm', text: tr('Clear and refetch'),
            onClick: async () => {
              const yes = await confirmBox(
                tr('This clears the copy on this device and fetches it again. Anything waiting to be sent is kept.'),
                { title: tr('Clear the local copy?'), okLabel: tr('Clear') });
              if (!yes) return;
              await localdb.clearAll();
              await syncNow({ manual: true });
              toastOk(tr('Fetched again.'));
              paint();
            }
          })
        ])
      ]));
    }

    box.append(
      el('div', { class: 'set-head' }, [
        el('h3', { text: tr('Offline & sync') }),
        el('p', { class: 'faint',
                  text: tr('The app keeps a copy of your business on this device. That is what makes it open instantly, and what lets it keep billing with no network.') })
      ]),
      rows
    );
    paint();
    readQueue();
    return box;
  }

  /**
   * Plain words for where the local copy sits, in terms of the thing the
   * person is holding rather than in terms of browser internals.
   */
  function storageExplainer() {
    const ua = navigator.userAgent || '';
    const where = /Android/i.test(ua) ? tr('this Android device')
                : /iPhone|iPad/i.test(ua) ? tr('this iPhone or iPad')
                : /Windows/i.test(ua) ? tr('this Windows computer')
                : /Mac OS X/i.test(ua) ? tr('this Mac')
                : tr('this device');
    return tr('In the browser\u2019s own storage on {where}. It stays when you close the app and after a restart. It is not on anyone else\u2019s machine, and clearing the browser\u2019s site data removes it.',
              { where });
  }

  function datasetLabel(name) {
    const map = {
      settings: 'Settings', order_types: 'Order types', products: 'Products',
      menu: 'Menu', customers: 'Customers', tables: 'Tables', suppliers: 'Suppliers',
      parking_rates: 'Parking rates', staff: 'Staff', reports_catalog: 'Reports',
      bills_today: "Today's bills"
    };
    return map[name] || name;
  }

  function drawData() {
    return el('div', {}, [
      el('div', { class: 'set-head' }, [
        el('h3', { text: tr('Data & backup') }),
        el('p', { class: 'faint',
                  text: tr('Take your data out whenever you want. It is yours.') })
      ]),
      el('div', { class: 'set-rows' }, [
        el('div', { class: 'set-row' }, [
          el('div', { class: 'set-row__main' }, [
            el('span', { class: 'set-row__label', text: tr('Download everything as CSV') }),
            el('span', { class: 'set-row__help',
                         text: tr('Products, customers, bills and stock, in one zip of CSV files.') })
          ]),
          el('div', { class: 'set-row__control' }, [
            el('button', { class: 'btn btn--sm', text: tr('Export'),
                           onClick: () => go('REPORTS', { tab: 'export' }) })
          ])
        ]),
        el('div', { class: 'set-row' }, [
          el('div', { class: 'set-row__main' }, [
            el('span', { class: 'set-row__label', text: tr('Your data lives in your own Google Sheet') }),
            el('span', { class: 'set-row__help',
                         text: tr('Nothing is shared with anyone else, and no link is public.') })
          ]),
          el('div', { class: 'set-row__control' }, [
            el('span', { class: 'badge badge--ok', text: tr('Private') })
          ])
        ])
      ])
    ]);
  }

  function drawAccount() {
    const langNode = select(LANGS.map((l) => ({ value: l.code, label: l.native })), { value: getLang() });
    langNode.addEventListener('change', () => setLang(langNode.value));

    return el('div', {}, [
      el('div', { class: 'set-head' }, [
        el('h3', { text: tr('Your account') }),
        el('p', { class: 'faint', text: tr('Your own password, PIN and language.') })
      ]),
      el('div', { class: 'set-rows' }, [
        el('div', { class: 'set-row' }, [
          el('div', { class: 'set-row__main' }, [
            el('span', { class: 'set-row__label', text: tr('Language on this device') })
          ]),
          el('div', { class: 'set-row__control' }, [langNode])
        ]),
        el('div', { class: 'set-row' }, [
          el('div', { class: 'set-row__main' }, [
            el('span', { class: 'set-row__label', text: tr('Password') })
          ]),
          el('div', { class: 'set-row__control' }, [
            el('button', { class: 'btn btn--sm', text: tr('Change password'),
                           onClick: changePasswordDialog })
          ])
        ]),
        el('div', { class: 'set-row' }, [
          el('div', { class: 'set-row__main' }, [
            el('span', { class: 'set-row__label', text: tr('Manager PIN') }),
            el('span', { class: 'set-row__help',
                         text: tr('Asked for discounts and cancellations.') })
          ]),
          el('div', { class: 'set-row__control' }, [
            el('button', { class: 'btn btn--sm', text: tr('Change PIN'),
                           onClick: changePinDialog })
          ])
        ])
      ])
    ]);
  }

  /**
   * A module the business does not have yet can be bought from here.
   *
   * No money changes hands here: the order is created as PENDING, and it
   * par hi module chalu hota hai. Kabhi ye dikhawa nahi karte ki payment ho
   * gaya jab hua nahi.
   */
  function addonSection() {
    const box = el('div', { class: 'card mb-3' }, [
      el('div', { class: 'card__head' }, [
        el('span', { class: 'card__title', text: tr('Add more modules') })
      ]),
      spinner()
    ]);

    (async () => {
      let data;
      try {
        data = await api.request('addon_catalog', {});
      } catch (err) {
        clear(box).appendChild(el('div', { class: 'banner banner--err' },
          [el('span', { class: 'banner__text', text: err.message })]));
        return;
      }

      const owned = Object.keys(data.owned || {}).filter((k) => data.owned[k] === true);
      const pending = list(data, 'pending_orders');
      const available = list(data, 'available');

      const head = el('div', { class: 'card__head' }, [
        el('span', { class: 'card__title', text: tr('Add more modules') }),
        el('span', { class: 'card__hint',
                     text: tr('{n} active', { n: owned.length }) })
      ]);

      if (!available.length) {
        clear(box).append(head, el('p', { class: 'muted',
          text: tr('You already have every module. Nothing left to add.') }));
        return;
      }

      const buy = el('button', {
        class: 'btn btn--primary', type: 'button', disabled: true,
        text: tr('Request these modules')
      });
      const note = el('p', { class: 'faint' });

      let quote = null;
      const picker = modulePicker({
        catalog: available, quoteAction: 'addon_quote',
        onQuote: (q) => {
          quote = q;
          buy.disabled = !q;
          buy.textContent = q
            ? tr('Request these modules \u00B7 {amount}', { amount: q.display.total })
            : tr('Request these modules');
        }
      });

      buy.addEventListener('click', async () => {
        if (!quote) return;
        buy.disabled = true;
        try {
          const res = await api.request('addon_purchase',
            { modules: picker.selection, billing_cycle: picker.cycle });
          toastOk(tr('Order {no} recorded.', { no: res.order_id }));
          draw();
        } catch (err) {
          toastErr(err.message);
          buy.disabled = false;
        }
      });

      note.textContent = tr('Nothing is charged here. Your order is recorded and the '
        + 'module turns on once it is activated.');

      clear(box).append(
        head,
        pending.length ? el('div', { class: 'banner banner--warn mb-3' }, [
          el('span', { class: 'banner__text',
                       text: tr('{n} order(s) waiting to be activated.',
                                { n: pending.length }) })
        ]) : null,
        el('div', { class: 'row mb-3' },
           owned.map((k) => badge(k, 'ok'))),
        picker.node,
        el('div', { class: 'btn-row mt-3' }, [buy]),
        note
      );
    })();

    return box;
  }

  function ticketDialog(onDone) {
    const subject = input({ placeholder: tr('A short heading') });
    const category = select([
      { value: 'BILLING', label: tr('Billing / payment') },
      { value: 'BUG', label: tr('Something is not working') },
      { value: 'FEATURE', label: tr('I need a new feature') },
      { value: 'DATA', label: tr('Data / report') },
      { value: 'OTHER', label: tr('Something else') }
    ]);
    const priority = select([
      { value: 'LOW', label: tr('Low') },
      { value: 'NORMAL', label: tr('Normal') },
      { value: 'HIGH', label: tr('High - work is blocked') }
    ], { value: 'NORMAL' });
    const message = textarea({ rows: '5', placeholder: tr('Describe it fully') });
    const error = el('div', { class: 'banner banner--err', style: 'display:none' });

    modal({
      title: tr('New support ticket'), width: '560px',
      body: el('div', {}, [
        error, field(tr('Subject'), subject),
        el('div', { class: 'field-row' }, [field(tr('Category'), category), field(tr('Priority'), priority)]),
        field(tr('Detail'), message)
      ]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost' },
        { label: tr('Send'), class: 'btn--primary', onClick: async (close) => {
            if (!subject.value.trim() || !message.value.trim()) {
              showErr(error, tr('Please write both a subject and the detail.')); return;
            }
            try {
              await api.request('ticket_create', {
                subject: subject.value.trim(), category: category.value,
                priority: priority.value, message: message.value.trim()
              });
              toastOk(tr('Ticket submitted.'));
              close(true); onDone();
            } catch (err) { showErr(error, err.message); }
          } }
      ]
    });
  }

  function tile(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', style: 'font-size:1.2rem', text: String(value) })
    ]);
  }

  async function drawBilling(body) {
    const data = await api.request('billing_status', {});
    const access = data.access || store.access || {};
    const tenant = data.tenant || store.tenant || {};
    const plans = list(data, 'plans');
    if (data.access) setAccess(data.access);

    const token = input({ placeholder: tr('TOKEN-XXXX-XXXX'),
                          style: 'text-transform:uppercase' });
    const tokenErr = el('div', { class: 'banner banner--err', style: 'display:none' });

    /* The plans come first: this is where the renewal notices lead, and
       somebody who came to pay should not have to look for where. */
    const ran = !access.is_trial && !!tenant.plan_code && tenant.plan_code !== 'TRIAL';
    const MODULE_NAMES = { retail: 'Billing', dining: 'Dining', parking: 'Parking', bus: 'Bus ticketing',
                           order_taking: 'Order taking', whatsapp_api: 'WhatsApp', claude_reports: 'AI reports' };
    const holds = (p) => {
      let m = p.modules || {};
      if (typeof m === 'string') { try { m = JSON.parse(m); } catch (err) { m = {}; } }
      return Object.keys(MODULE_NAMES).filter((k) => m[k]).map((k) => tr(MODULE_NAMES[k])).join(', ');
    };
    /* The free trial is a plan on the server and not one anybody can buy. */
    const onSale = plans.filter((p) => Number(p.price_inr) > 0);
    const planTable = onSale.length ? el('div', { class: 'card mb-3' }, [
      el('div', { class: 'card__head' }, [
        el('span', { class: 'card__title', text: ran ? tr('Renew or change your plan') : tr('Plans') })
      ]),
      el('p', { class: 'muted mb-3', text: access.can_write === false
        ? tr('New bills start again as soon as you pay. All your data is safe.')
        : tr('Renew early and the days you have left are added on top.') }),
      el('div', { class: 'planpick' }, onSale.map((p) => {
        const mine = ran && p.plan_code === tenant.plan_code;
        return el('div', { class: `planpick__one${mine ? ' is-mine' : ''}` }, [
          el('div', { class: 'planpick__top' }, [
            el('b', { text: p.plan_name || p.plan_code }),
            mine ? badge(tr('Your plan'), 'ok') : null
          ]),
          el('p', { class: 'planpick__price', text: money(p.price_inr).replace(/\.00$/, '') }),
          el('p', { class: 'muted', text: tr('{n} days', { n: p.duration_days || 0 }) }),
          el('p', { class: 'planpick__has faint', text: holds(p) }),
          el('button', {
            class: `btn btn--block${mine || !ran ? ' btn--primary' : ''}`,
            text: mine ? tr('Renew now') : tr('Pay now'),
            disabled: !can('checkout_start'),
            onClick: () => buyPlan(p, { shop: tenant, onDone: () => draw() })
          })
        ]);
      }))
    ]) : null;

    clear(body).append(
      el('div', { class: 'grid grid--stats mb-3' }, [
        tile(tr('Status'), access.status || tenant.status || '\u2014'),
        tile(tr('Plan'), tenant.plan_code || 'TRIAL'),
        tile(tr('Days left'), String(access.days_left !== undefined ? access.days_left : '\u2014')),
        access.valid_until ? tile(tr('Valid till'), fmtDate(access.valid_until)) : null,
        tile(tr('Bill credits'), Number(access.bill_credits) < 0
          ? 'Unlimited' : String(access.bill_credits || 0)),
        tile(tr('WhatsApp credits'), String(access.wa_credits || 0))
      ].filter(Boolean)),
      planTable,
      el('div', { class: 'card mb-3' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('Redeem a token') })
        ]),
        el('p', { class: 'muted mb-3',
                  text: tr('Enter the token you were given - your plan starts immediately.') }),
        tokenErr,
        field(tr('Token code'), token),
        el('button', {
          class: 'btn btn--primary', text: tr('Redeem'),
          disabled: !can('token_redeem'),
          onClick: async () => {
            const code = token.value.trim().toUpperCase();
            if (!code) { showErr(tokenErr, tr('Enter a token.')); return; }
            try {
              const result = await api.request('token_redeem', { token_code: code },
                                               { retries: 0 });
              if (result && result.access) setAccess(result.access);
              toastOk(tr('Token applied! Your plan is active.'));
              token.value = '';
              draw();
            } catch (err) { showErr(tokenErr, err.message); }
          }
        })
      ]),
      can('addon_catalog') ? addonSection() : null
    );
  }
  async function drawSupport(body) {
    const data = await api.tryRequest('ticket_list', {});
    const tickets = list(data, 'tickets');

    clear(body).append(
      el('div', { class: 'row mb-3', style: 'justify-content:space-between' }, [
        el('h3', { text: tr('Support tickets') }),
        can('ticket_create') ? el('button', {
          class: 'btn btn--primary btn--sm', onClick: () => ticketDialog(draw)
        }, [icon('plus', 15), tr('New ticket')]) : null
      ]),
      table([
        { label: tr('Ticket'), get: (t) => t.ticket_id, class: 'is-strong' },
        { label: tr('Subject'), get: (t) => t.subject },
        { label: tr('Category'), get: (t) => badge(t.category || '', 'info') },
        { label: tr('Priority'), get: (t) => badge(t.priority || 'NORMAL',
            String(t.priority) === 'HIGH' ? 'err' : 'neutral') },
        { label: tr('Status'), get: (t) => badge(t.status || 'OPEN',
            String(t.status) === 'CLOSED' ? 'ok' : 'warn') },
        { label: tr('Created'), get: (t) => fmtDateTime(t.created_at) }
      ], tickets, {
        empty: tr('No tickets.'),
        rowClick: (t) => modal({
          title: t.subject, width: '560px',
          body: el('div', {}, [
            el('p', { class: 'faint mb-3',
                      text: `${t.category || ''} \u00B7 ${t.priority || ''} \u00B7 ${t.status || ''}` }),
            el('p', { style: 'white-space:pre-wrap', text: t.message || '' }),
            t.reply ? el('div', { class: 'card mt-4' }, [
              el('div', { class: 'card__head' }, [
                el('span', { class: 'card__title', text: tr('Reply from support') })
              ]),
              el('p', { style: 'white-space:pre-wrap', text: t.reply })
            ]) : null
          ])
        })
      })
    );
  }

  const search = input({ placeholder: tr('Search settings'), type: 'search' });
  search.addEventListener('input', debounce(() => drawList(search.value), 160));

  const backBtn = el('button', {
    class: 'set-back', type: 'button', onClick: showList
  }, [icon('chevron-left', 16), el('span', { text: tr('All settings') })]);

  layout = el('div', { class: 'set-layout' }, [
    el('div', { class: 'set-side' }, [el('div', { class: 'set-search' }, [search]), listBox]),
    el('div', { class: 'set-panecol' }, [backBtn, paneBox])
  ]);
  if (params.section || params.tab) showPane();

  clear(mount).append(layout, saveBar);

  clear(paneBox).appendChild(spinner());
  await load();
  applyLocalPrefs();
  return leaving;
}

/* The browser offers to install the page as an app exactly once, and
   only if nothing has consumed the event. It fires long before anybody
   opens Settings, so it is caught at load and kept. */
let installOffer = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    installOffer = ev;
  });
}

/**
 * Putting TX360 on a phone.
 *
 * The address to the Android app was one line of help text inside the
 * dialog for adding a printer, three screens deep, and there was
 * nothing at all for an iPhone. A shopkeeper setting up a second
 * counter, or handing a waiter a phone, had no way to find either.
 *
 * Both routes live here, with a code to point a camera at, because the
 * phone being set up is rarely the one holding this screen.
 */
function drawGetApp() {
  const box = el('div', { class: 'card' });
  const appUrl = (typeof location !== 'undefined' && location.origin)
    ? location.origin + location.pathname.replace(/[^/]*$/, '')
    : CONFIG.APP_URL || '';
  const isApple = /iPad|iPhone|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(navigator.userAgent);

  const code = (text, px) => {
    const holder = el('div', { class: 'getapp__qr' });
    try { holder.innerHTML = qrSvg(qrEncode(text), px); } catch (err) { /* no code, link stays */ }
    return holder;
  };

  box.append(
    el('div', { class: 'set-head' }, [
      el('h3', { text: tr('Get the app') }),
      el('p', { class: 'faint',
                text: tr('Works on any phone, tablet or computer. Point a camera at the code to open it there.') })
    ])
  );

  /* ---- any device: the address itself ---- */
  const open = el('a', { class: 'btn btn--primary', href: appUrl });
  open.textContent = tr('Open TX360');
  open.rel = 'noopener';

  /* One page to hand to a member of staff or a customer, with every
     route on it and nothing to sign in to. Easier to send than to
     explain down a phone. */
  const share = el('a', { class: 'btn', href: appUrl + 'app.html' });
  share.textContent = tr('Page to share');
  share.rel = 'noopener';
  share.target = '_blank';
  box.appendChild(el('div', { class: 'getapp' }, [
    code(appUrl, 150),
    el('div', { class: 'getapp__body' }, [
      el('h4', { text: tr('Any phone - scan and use') }),
      el('p', { class: 'faint',
                text: tr('No download needed. It opens in the browser and works offline once it has loaded.') }),
      el('p', { class: 'getapp__url', text: appUrl }),
      el('div', { class: 'btn-row' }, [open, share])
    ])
  ]));

  /* ---- install it, where the browser offers to ---- */
  const installBtn = el('button', {
    class: 'btn', text: tr('Install on this device'),
    onClick: async () => {
      if (!installOffer) return;
      installOffer.prompt();
      try { await installOffer.userChoice; } catch (err) { /* dismissed */ }
      installOffer = null;
      draw();
    }
  });
  if (!installOffer) installBtn.style.display = 'none';

  /* ---- Android: the app that reaches a Bluetooth printer ---- */
  const apk = el('a', { class: 'btn btn--primary', href: CONFIG.APK_URL });
  apk.textContent = tr('Download for Android');
  apk.rel = 'noopener';
  box.appendChild(el('div', { class: 'getapp' }, [
    code(CONFIG.APK_URL, 150),
    el('div', { class: 'getapp__body' }, [
      el('h4', { text: tr('Android - for Bluetooth printers') }),
      el('p', { class: 'faint',
                text: tr('Most thermal printers speak Bluetooth Classic, which no browser can reach. The Android app opens them directly. You only need it if you print over Bluetooth.') }),
      el('ol', { class: 'getapp__steps' }, [
        el('li', { text: tr('Tap Download, then open the file when it finishes.') }),
        el('li', { text: tr('Android will ask to allow installing from this source - allow it.') }),
        el('li', { text: tr('Open the app and sign in as usual.') }),
        el('li', { text: tr('Pair the printer in Android Bluetooth settings first, then pick it in Settings - Printers.') })
      ]),
      el('div', { class: 'btn-row' }, [apk, installBtn])
    ])
  ]));

  /* ---- iPhone and iPad: there is no app to download ---- */
  box.appendChild(el('div', { class: 'getapp' }, [
    el('div', { class: 'getapp__body' }, [
      el('h4', { text: tr('iPhone and iPad') }),
      el('p', { class: 'faint',
                text: tr('Apple allows no Bluetooth printing from a browser, so there is no app to download. Add it to the home screen instead - it then opens full screen like any other app.') }),
      el('ol', { class: 'getapp__steps' }, [
        el('li', { text: tr('Open this address in Safari (not Chrome).') }),
        el('li', { text: tr('Tap the Share button at the bottom.') }),
        el('li', { text: tr('Choose "Add to Home Screen", then Add.') })
      ]),
      el('p', { class: 'faint',
                text: tr('Printing goes through any printer the iPhone already has, including AirPrint over Wi-Fi.') })
    ])
  ]));

  if (isApple) box.querySelectorAll('.getapp')[2].classList.add('getapp--here');
  else if (isAndroid) box.querySelectorAll('.getapp')[1].classList.add('getapp--here');

  return box;
}

/**
 * The four bill designs, on both widths of paper, on the shop's own details.
 *
 * A dropdown of four names tells a shopkeeper nothing - "Detailed" and
 * "Elegant" are words, not paper. So the same bill is drawn in all four,
 * by the very code that sends it to the printer: what is on the screen is
 * the slip, not a picture of what a slip might look like. Each width of
 * paper keeps a design of its own.
 */
function billDesignDialog() {
  const NAMES = {
    CLASSIC: [tr('Classic'), tr('The usual till receipt')],
    COMPACT: [tr('Compact'), tr('Same bill, less paper')],
    DETAILED: [tr('Detailed'), tr('Tax and HSN against every item')],
    ELEGANT: [tr('Elegant'), tr('Centred and lighter, for a cafe or salon')]
  };
  const PAPERS = [['58mm', tr('2 inch paper')], ['80mm', tr('3 inch paper')]];
  const mine = () => (hasPrinters() ? printerFor('BILL') : null);
  let size = ((mine() || printerPrefs()).width) === '58mm' ? '58mm' : '80mm';

  const tabs = el('div', { class: 'seg' });
  const note = el('div', {});
  const grid = el('div', { class: 'designs' });
  const discount = el('input', { type: 'checkbox', class: 'switch__input' });
  const discountRow = el('div', { class: 'set-row' }, [
    el('div', {}, [
      el('div', { class: 'set-row__label', text: tr('Discount in its own column') }),
      el('div', { class: 'set-row__help', text: tr('Item, Qty, Rate, Discount and Amount on one line.') })
    ]),
    el('div', { class: 'set-row__control' }, [
      el('label', { class: 'switch' }, [discount, el('span', { class: 'switch__track' })])
    ])
  ]);

  async function save(settings, said) {
    try {
      await api.request('settings_update', { settings });
      setSettings(Object.assign({}, store.settings, settings));
      syncRefresh('settings').catch(() => {});
      toastOk(said);
      return true;
    } catch (err) { toastErr(err.message); return false; }
  }

  const use = async (key) => {
    const done = await save({ [size === '58mm' ? 'invoice.design_58' : 'invoice.design_80']: key },
      size === '58mm' ? tr('2 inch bills will now print in this design.')
                      : tr('3 inch bills will now print in this design.'));
    if (done) draw();
    return done;
  };

  const picture = (key) => {
    const canvas = previewBill(sampleBill(), { size, theme: key });
    return el('img', { src: canvas.toDataURL('image/png'), alt: canvas.receiptText,
                       class: `roll roll--${size === '58mm' ? '58' : '80'}` });
  };

  /** One design, as large as the paper it is. */
  function look(key) {
    const inUse = shopDesign(size) === key;
    modal({
      title: `${NAMES[key][0]} \u00B7 ${size === '58mm' ? tr('2 inch paper') : tr('3 inch paper')}`,
      width: '460px',
      body: el('div', { class: 'design__full' }, [picture(key)]),
      actions: [
        { label: tr('Print a sample'), onClick: () => {
            const p = mine();
            if (p && p.width !== size) {
              toastWarn(tr('Your bill printer is set to {paper} paper. Change that first.',
                           { paper: p.width === '58mm' ? tr('2 inch') : tr('3 inch') }));
              return;
            }
            openPrint(sampleBill(), { size, theme: key, drawer: false });
          } },
        { label: inUse ? tr('In use') : tr('Use this'), class: 'btn--primary',
          onClick: async (close) => { if (inUse || await use(key)) close(true); } }
      ]
    });
  }

  function draw() {
    clear(tabs);
    for (const [key, label] of PAPERS) {
      tabs.appendChild(el('button', {
        class: `seg__btn${key === size ? ' is-on' : ''}`, type: 'button', text: label,
        onClick: () => { size = key; draw(); }
      }));
    }

    /* Choosing a design for paper the printer does not have changes
       nothing anybody can see, so that is said, with the way out. */
    clear(note);
    const p = mine();
    if (p && p.width !== size) {
      note.appendChild(el('div', { class: 'banner' }, [
        el('span', { text: tr('{name} is set to {paper} paper, so its bills print in that design.',
          { name: p.name, paper: p.width === '58mm' ? tr('2 inch') : tr('3 inch') }) + ' ' }),
        el('button', { class: 'btn btn--sm',
          text: size === '58mm' ? tr('Set it to 2 inch') : tr('Set it to 3 inch'),
          onClick: () => { updatePrinter(p.id, { width: size }); toastOk(tr('Saved.')); draw(); } })
      ]));
    }

    discountRow.style.display = size === '80mm' ? '' : 'none';
    discount.checked = settingBool('invoice.show_discount_col', false);

    const chosen = shopDesign(size);
    clear(grid);
    for (const key of RECEIPT_THEMES) {
      grid.appendChild(el('div', { class: `design${key === chosen ? ' is-on' : ''}` }, [
        el('button', { class: 'design__paper', type: 'button',
                       'aria-label': tr('See {name} full size', { name: NAMES[key][0] }),
                       onClick: () => look(key) }, [picture(key)]),
        el('div', { class: 'design__name', text: NAMES[key][0] }),
        el('div', { class: 'design__help', text: NAMES[key][1] }),
        el('button', { class: key === chosen ? 'btn btn--sm' : 'btn btn--sm btn--primary',
                       disabled: key === chosen || null,
                       text: key === chosen ? tr('In use') : tr('Use this'),
                       onClick: () => use(key) })
      ]));
    }
  }

  discount.addEventListener('change', async () => {
    if (await save({ 'invoice.show_discount_col': discount.checked }, tr('Saved.'))) draw();
    else discount.checked = !discount.checked;
  });

  draw();
  const { box } = modal({
    title: tr('Bill designs'), width: '860px',
    body: el('div', {}, [
      tabs, note,
      el('p', { class: 'faint mb-3 mt-3',
                text: tr('This is exactly how your bill will print. Tap a bill to see it large.') }),
      grid, discountRow
    ]),
    actions: [{ label: tr('Close') }]
  });
  /* A dialog gives its first box the focus, and here that is the switch at
     the bottom: it opened scrolled past the paper it is asking about. */
  requestAnimationFrame(() => {
    const on = tabs.querySelector('.is-on');
    if (on) on.focus({ preventScroll: true });
    box.querySelector('.modal__body').scrollTop = 0;
  });
}

/** A believable bill to show a design on, built from the shop's own details. */
function sampleBill() {
  const biz = {
    name: setting('biz.name', 'Your shop'),
    legal_name: setting('biz.legal_name', ''),
    address: setting('biz.address', ''),
    city: setting('biz.city', ''),
    pincode: setting('biz.pincode', ''),
    mobile: setting('biz.mobile', ''),
    gstin: setting('biz.gstin', ''),
    fssai_no: setting('biz.fssai_no', '')
  };
  /* With tax on it where the shop is registered, and without where it is
     not; and with a discount where discounts have a column to show. */
  const taxed = !!biz.gstin;
  const off = settingBool('invoice.show_discount_col', false) ? 4 : 0;
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const split = (value, rate) => {
    const taxable = taxed ? Math.round((value / (1 + rate / 100)) * 100) / 100 : value;
    const half = Math.round((value - taxable) * 50) / 100;
    return { taxable_value: taxable, cgst_amount: half, sgst_amount: half };
  };
  const items = [['Amul Butter', 2, 62, 12, '0405', off], ['Water 1L', 1, 20, 18, '2201', 0],
                 ['Parle-G', 3, 10, 18, '1905', 0]]
    .map(([name, qty, rate, gst, code, less]) => Object.assign(
      { name, qty, rate, hsn_code: code, discount_amount: less, gst_rate: taxed ? gst : 0,
        line_total: qty * rate - less }, split(qty * rate - less, gst)));
  const sum = (k) => Math.round(items.reduce((n, it) => n + it[k], 0) * 100) / 100;
  const net = 174 - off;
  return {
    bill: {
      invoice_no: 'INV/0001', bill_date: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`,
      bill_time: `${two(now.getHours())}:${two(now.getMinutes())}`, created_at: now.toISOString(),
      customer_name: 'Walk-in', user_name: (store.user && store.user.full_name) || '', gross_amount: 174, item_discount_total: off, bill_discount_amount: 0,
      taxable_amount: sum('taxable_value'), cgst_amount: sum('cgst_amount'), sgst_amount: sum('sgst_amount'),
      net_amount: net, paid_cash: net, round_off: 0
    },
    items,
    print: {
      business: biz,
      terms: setting('invoice.terms', ''),
      footer_note: setting('invoice.footer_note', ''),
      upi_id: setting('invoice.upi_id', ''),
      show_upi_qr: settingBool('invoice.show_upi_qr', false),
      amount_in_words: off ? 'Rupees One Hundred Seventy Only' : 'Rupees One Hundred Seventy Four Only',
      hsn_summary: taxed ? items.map((it) => Object.assign({}, it)) : [],
      columns: { sno: settingBool('invoice.show_sno', true), mrp: settingBool('invoice.show_mrp', false),
                 discount: off > 0, hsn: settingBool('invoice.show_hsn', true),
                 batch: settingBool('stock.track_batches', false) },
      show_biller: settingBool('invoice.show_biller', false)
    }
  };
}

/**
 * The PIN that approves a discount or a cancellation. It is separate from
 * the password on purpose: it gets typed at the counter in front of people.
 */
function changePinDialog() {
  const current = input({ type: 'password', inputmode: 'numeric',
                          placeholder: tr('Leave blank if you have no PIN yet') });
  const p1 = input({ type: 'password', inputmode: 'numeric', maxlength: 6 });
  const p2 = input({ type: 'password', inputmode: 'numeric', maxlength: 6 });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  modal({
    title: tr('Change PIN'), width: '420px',
    body: el('div', {}, [
      error,
      field(tr('Current PIN'), current),
      field(tr('New PIN'), p1, { hint: tr('4 to 6 digits.') }),
      field(tr('New PIN again'), p2)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost', value: false },
      {
        label: tr('Save'), class: 'btn--primary',
        onClick: async (close) => {
          const show = (msg) => { error.textContent = msg; error.style.display = ''; };
          if (!/^\d{4,6}$/.test(p1.value)) return show(tr('A PIN is 4 to 6 digits.'));
          if (p1.value !== p2.value) return show(tr('The two PINs do not match.'));
          try {
            await api.request('set_manager_pin', {
              current_pin: current.value, new_pin: p1.value
            });
            toastOk(tr('PIN updated.'));
            close(true);
          } catch (err) {
            show(err.message);
          }
        }
      }
    ]
  });
}

function changePasswordDialog() {
  const current = input({ type: 'password' });
  const p1 = input({ type: 'password' });
  const p2 = input({ type: 'password' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  modal({
    title: tr('Change password'), width: '420px',
    body: el('div', {}, [
      error, field(tr('Current password'), current),
      field(tr('New password'), p1), field(tr('New password again'), p2)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          if (p1.value.length < 8) { showErr(error, tr('At least 8 characters.')); return; }
          if (p1.value !== p2.value) { showErr(error, tr('The two do not match.')); return; }
          try {
            await api.request('change_password', {
              current_password: current.value, new_password: p1.value
            }, { retries: 0 });
            toastOk(tr('Password changed.'));
            close(true);
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

/* ======================================================================
 * WhatsApp console
 * ==================================================================== */

async function renderWhatsapp(mount, params, ctx) {
  const body = el('div');
  const mode = setting('wa.mode', 'LINK');

  async function draw() {
    clear(body).appendChild(spinner());
    try {
      const data = await api.request('wa_logs_list', { limit: 200 });
      const logs = list(data, 'logs');
      const pending = logs.filter((l) => String(l.status) === 'QUEUED'
                                      || String(l.status) === 'FAILED').length;

      clear(body).append(
        el('div', { class: 'banner banner--info' }, [
          el('span', { class: 'banner__text',
                       text: mode === 'CLOUD'
                         ? tr('Mode B is on - messages go out automatically.')
                         : tr('Mode A is on - a link is built, WhatsApp opens, and you press Send. Completely free.') })
        ]),
        el('div', { class: 'grid grid--stats mb-3' }, [
          tile('Bheje gaye', String(logs.filter((l) => String(l.status) === 'SENT').length)),
          tile('Pending / fail', String(pending)),
          tile('Mode', mode === 'CLOUD' ? 'Cloud API' : 'wa.me link')
        ]),
        el('div', { class: 'btn-row mb-3' }, [
          el('button', { class: 'btn btn--primary btn--sm', text: tr('Send message'),
                         onClick: () => composeDialog(draw) }),
          pending && can('wa_retry_queue') ? el('button', {
            class: 'btn btn--sm', text: tr('Retry pending'),
            onClick: async () => {
              try {
                const r = await api.request('wa_retry_queue', { limit: 50 });
                toastOk(`${(r && r.sent) || 0} message bhej diye.`);
                draw();
              } catch (err) { toastErr(err.message); }
            }
          }) : null,
          el('button', { class: 'btn btn--sm', onClick: draw }, [icon('refresh', 15)])
        ]),
        table([
          { label: tr('Time'), get: (l) => fmtDateTime(l.created_at) },
          { label: tr('To'), get: (l) => prettyMobile(l.to_mobile) },
          { label: tr('Template'), get: (l) => badge(l.template_code || '', 'info') },
          { label: tr('Ref'), get: (l) => l.ref_id || '\u2014' },
          { label: tr('Status'), get: (l) => badge(l.status || '',
              String(l.status) === 'SENT' ? 'ok'
                : (String(l.status) === 'FAILED' ? 'err' : 'warn')) },
          { label: tr('Error'), get: (l) => l.error_text || '' }
        ], logs, { empty: tr('No WhatsApp messages yet.') })
      );
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load the WhatsApp log.'), err.message));
    }
  }

  function tile(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', style: 'font-size:1.3rem', text: value })
    ]);
  }

  function composeDialog(onDone) {
    const mobile = input({ type: 'tel', placeholder: '98765 43210' });
    const templateSel = select([
      { value: 'bill_receipt', label: tr('Bill receipt') },
      { value: 'payment_reminder', label: tr('Credit reminder') },
      { value: 'parking_ticket', label: tr('Parking ticket') },
      { value: 'parking_exit', label: tr('Parking exit') },
      { value: 'pass_expiry_alert', label: tr('Pass expiry alert') }
    ]);
    const refId = input({ placeholder: tr('Bill no / ticket no (optional)') });
    const error = el('div', { class: 'banner banner--err', style: 'display:none' });

    modal({
      title: tr('WhatsApp message'), width: '520px',
      body: el('div', {}, [
        error,
        field(tr('Mobile'), mobile),
        field(tr('Template'), templateSel),
        field(tr('Reference'), refId, { hint: tr('The bill or ticket number, if there is one') })
      ]),
      actions: [
        { label: tr('Cancel'), class: 'btn--ghost' },
        { label: mode === 'CLOUD' ? tr('Send') : tr('Open WhatsApp'),
          class: 'btn--primary', onClick: async (close) => {
            const mob = normalizeMobile(mobile.value);
            if (!mob) { showErr(error, tr('That mobile number does not look right.')); return; }
            const payload = {
              to_mobile: mob, template_code: templateSel.value,
              ref_id: refId.value.trim(), ref_type: 'MANUAL', vars: {}
            };
            try {
              if (mode === 'CLOUD' && can('wa_send')) {
                await api.request('wa_send', payload);
                toastOk(tr('Message sent.'));
              } else {
                const data = await api.request('wa_build_link', payload);
                if (data && data.url) window.open(data.url, '_blank', 'noopener');
                toastOk(tr('WhatsApp is open - now press Send.'));
              }
              close(true); onDone();
            } catch (err) { showErr(error, err.message); }
          } }
      ]
    });
  }

  ctx.setActions([
    el('button', { class: 'btn btn--sm', text: tr('WhatsApp settings'),
                   onClick: () => go('SETTINGS', { section: 'whatsapp' }) })
  ]);

  clear(mount).appendChild(body);
  await draw();
}

/* ======================================================================
 * Register
 * ==================================================================== */

export function install() {
  registerView('STAFF', { title: 'Staff', guard: 'staff_list', render: renderStaff });
  registerView('SETTINGS', { title: 'Settings', guard: 'settings_get', render: renderSettings });
  registerView('WHATSAPP', { title: 'WhatsApp', guard: 'wa_logs_list', render: renderWhatsapp });
}

export default { install };
