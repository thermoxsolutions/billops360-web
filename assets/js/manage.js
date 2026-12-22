/*************************************************************************
 * BillOps360 - manage.js
 * -----------------------------------------------------------------------
 * Staff, Settings (business/tax/POS/invoice/dining/parking/WhatsApp),
 * billing & token redeem, support tickets, aur WhatsApp console.
 *************************************************************************/

import { api } from './api.js';
import { t as tr, LANGS, getLang, setLang } from './i18n.js';
import { registerView, go, applyTheme } from './app.js';
import {
  store, can, setting, setSettings, prefs, setPref, setAccess
} from './store.js';
import {
  el, clear, input, select, textarea, field, table, money, badge, toastOk,
  toastErr, modal, emptyState, spinner, normalizeMobile, prettyMobile,
  fmtDateTime
} from './core.js';
import { icon } from './icons.js';
import { STATE_OPTIONS, STATION_OPTIONS } from './consts.js';
import { ROLE_LABEL } from './routes.js';
import { modulePicker } from './modules.js';
import { setPrintSize } from './print.js';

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
      clear(body).appendChild(table([
        { label: tr('Name'), get: (u) => u.full_name || u.email, class: 'is-strong' },
        { label: tr('Email'), get: (u) => u.email },
        { label: tr('Mobile'), get: (u) => prettyMobile(u.mobile) },
        { label: tr('Role'), get: (u) => badge(ROLE_LABEL[u.role] || u.role, 'info') },
        { label: tr('PIN'), get: (u) => u.has_pin ? badge(tr('Set'), 'ok') : badge(tr('No'), 'warn') },
        { label: tr('Last login'), get: (u) => u.last_login_at ? fmtDateTime(u.last_login_at) : '\u2014' },
        { label: tr('Status'), get: (u) => badge(u.status || 'ACTIVE',
            String(u.status) === 'ACTIVE' || !u.status ? 'ok' : 'err') }
      ], rows, { empty: tr('No staff yet.'), rowClick: (u) => staffDialog(u, draw) }));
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

function staffDialog(existing, onSave) {
  const u = existing || {};
  const isNew = !existing;
  const name = input({ value: u.full_name || '' });
  const email = input({ type: 'email', value: u.email || '', readonly: !isNew });
  const mobile = input({ type: 'tel', value: u.mobile || '' });
  const roles = ['MANAGER', 'CASHIER', 'WAITER', 'KITCHEN', 'PARKING_OP', 'ACCOUNTANT'];
  const role = select(roles.map((r) => ({ value: r, label: ROLE_LABEL[r] || r })),
                      { value: u.role || 'CASHIER' });
  const password = input({ type: 'password', placeholder: tr('At least 8 characters') });
  const mustReset = el('input', { type: 'checkbox' });
  mustReset.checked = true;
  const notes = input({ value: u.notes || '' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  const body = el('div', {}, [
    error,
    field(tr('Full name'), name),
    el('div', { class: 'field-row' }, [field(tr('Email'), email), field(tr('Mobile'), mobile)]),
    field(tr('Role'), role, { hint: tr('The role decides what someone can do') }),
    isNew ? field(tr('Password'), password) : null,
    isNew ? el('label', { class: 'check' }, [
      mustReset, el('span', { text: tr('Must change password on first sign-in') })
    ]) : null,
    field(tr('Note'), notes)
  ]);

  const actions = [{ label: tr('Cancel'), class: 'btn--ghost' }];

  if (existing && can('staff_reset_password')) {
    actions.push({
      label: tr('Reset password'), class: 'btn--ghost',
      onClick: async (close) => {
        const np = await promptPassword();
        if (!np) return;
        try {
          await api.request('staff_reset_password', {
            user_id: u.user_id, new_password: np, reason: 'Manager ne reset kiya'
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
            reason: active ? 'Manager ne band kiya' : 'Manager ne chalu kiya'
          });
          toastOk(active ? tr('Staff member disabled.') : tr('Staff member enabled.'));
          close(true); onSave();
        } catch (err) { showErr(error, err.message); }
      }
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
          if (!email.value.trim()) { showErr(error, tr('Enter an email.')); return; }
          if (password.value.length < 8) { showErr(error, tr('The password must be 8+ characters.')); return; }
          await api.request('staff_create', {
            full_name: name.value.trim(), email: email.value.trim().toLowerCase(),
            mobile: mob, role: role.value, password: password.value,
            must_reset: mustReset.checked, notes: notes.value.trim()
          });
          toastOk(tr('Staff member added.'));
        } else {
          await api.request('staff_update', {
            user_id: u.user_id, full_name: name.value.trim(), mobile: mob,
            role: role.value, notes: notes.value.trim(), reason: 'Profile update'
          });
          toastOk(tr('Staff member updated.'));
        }
        close(true); onSave();
      } catch (err) { showErr(error, err.message); }
    }
  });

  modal({ title: isNew ? tr('New staff member') : 'Staff edit', body, width: '560px', actions });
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
  let tab = params.tab || 'business';
  const body = el('div', { class: 'mt-4' });
  const tabsRow = el('div', { class: 'tabs' });
  let settings = {};

  const TABS = [
    ['business', tr('Business')],
    ['tax', 'Tax & invoice'],
    ['pos', tr('POS')],
    ['dining', tr('Dining')],
    ['parking', tr('Parking')],
    ['whatsapp', tr('WhatsApp')],
    ['billing', 'Plan & billing'],
    ['support', 'Support'],
    ['app', 'App & theme']
  ];

  function drawTabs() {
    clear(tabsRow);
    for (const [key, label] of TABS) {
      tabsRow.appendChild(el('button', {
        class: `tab${tab === key ? ' is-on' : ''}`, text: label,
        onClick: () => { tab = key; drawTabs(); draw(); }
      }));
    }
  }

  async function loadSettings() {
    const data = await api.request('settings_get', {});
    settings = (data && data.settings) || {};
    setSettings(settings);
    return data;
  }

  function val(key, fallback = '') {
    const v = settings[key];
    return v === undefined || v === null ? fallback : v;
  }

  function boolVal(key, fallback = false) {
    const v = val(key, fallback ? 'true' : 'false');
    return String(v).toLowerCase() === 'true' || v === true;
  }

  async function save(patch) {
    try {
      await api.request('settings_update', { settings: patch });
      Object.assign(settings, patch);
      setSettings(settings);
      toastOk(tr('Settings saved.'));
    } catch (err) { toastErr(err.message); }
  }

  async function draw() {
    clear(body).appendChild(spinner());
    try {
      if (!Object.keys(settings).length) await loadSettings();
      if (tab === 'business') drawBusiness();
      else if (tab === 'tax') drawTax();
      else if (tab === 'pos') drawPos();
      else if (tab === 'dining') drawDining();
      else if (tab === 'parking') drawParking();
      else if (tab === 'whatsapp') drawWhatsapp();
      else if (tab === 'billing') await drawBilling();
      else if (tab === 'support') await drawSupport();
      else drawApp();
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load settings.'), err.message));
    }
  }

  function form(title, fields, collect) {
    const error = el('div', { class: 'banner banner--err', style: 'display:none' });
    const card = el('div', { class: 'card' }, [
      el('div', { class: 'card__head' }, [el('span', { class: 'card__title', text: title })]),
      error,
      ...fields,
      el('div', { class: 'btn-row mt-4' }, [
        el('button', {
          class: 'btn btn--primary', text: tr('Save'),
          disabled: !can('settings_update'),
          onClick: async () => {
            const patch = collect();
            if (patch === null) { showErr(error, tr('Something in the form is not right.')); return; }
            showErr(error, '');
            await save(patch);
          }
        })
      ])
    ]);
    clear(body).appendChild(card);
  }

  function drawBusiness() {
    const name = input({ value: val('biz.name', store.businessName) });
    const legal = input({ value: val('biz.legal_name') });
    const gstin = input({ value: val('biz.gstin'), style: 'text-transform:uppercase' });
    const stateCode = select([{ value: '', label: tr('State') }].concat(STATE_OPTIONS),
                             { value: val('biz.state_code') });
    const address = input({ value: val('biz.address') });
    const city = input({ value: val('biz.city') });
    const pincode = input({ value: val('biz.pincode') });
    const mobile = input({ type: 'tel', value: val('biz.mobile') });
    const email = input({ type: 'email', value: val('biz.email') });
    const fssai = input({ value: val('biz.fssai_no') });
    const logo = input({ value: val('biz.logo_url') });

    form('Business details', [
      el('div', { class: 'field-row' }, [
        field(tr('Display name'), name), field(tr('Legal name'), legal)
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('GSTIN'), gstin, { hint: tr('Leave it blank and a Bill of Supply is printed') }),
        field(tr('State'), stateCode, { hint: tr('This decides CGST+SGST or IGST') })
      ]),
      field(tr('Address'), address),
      el('div', { class: 'field-row' }, [
        field(tr('City'), city), field(tr('Pincode'), pincode)
      ]),
      el('div', { class: 'field-row' }, [field(tr('Mobile'), mobile), field(tr('Email'), email)]),
      el('div', { class: 'field-row' }, [
        field(tr('FSSAI no'), fssai, { hint: tr('For restaurants') }),
        field(tr('Logo URL'), logo)
      ])
    ], () => {
      const stateName = (STATE_OPTIONS.find((s) => s.value === stateCode.value) || {})
        .label || '';
      return {
        'biz.name': name.value.trim(),
        'biz.legal_name': legal.value.trim(),
        'biz.gstin': gstin.value.trim().toUpperCase(),
        'biz.state_code': stateCode.value,
        'biz.state_name': stateName.replace(/^\d+\s-\s/, ''),
        'biz.address': address.value.trim(),
        'biz.city': city.value.trim(),
        'biz.pincode': pincode.value.trim(),
        'biz.mobile': normalizeMobile(mobile.value) || mobile.value.trim(),
        'biz.email': email.value.trim(),
        'biz.fssai_no': fssai.value.trim(),
        'biz.logo_url': logo.value.trim()
      };
    });
  }

  function drawTax() {
    const roundOff = el('input', { type: 'checkbox' });
    roundOff.checked = boolVal('tax.round_off', true);
    const inclusive = el('input', { type: 'checkbox' });
    inclusive.checked = boolVal('tax.inclusive_default', false);
    const cess = el('input', { type: 'checkbox' });
    cess.checked = boolVal('tax.cess_enabled', false);
    const defaultGst = select([0, 0.25, 3, 5, 12, 18, 28].map((r) => ({ value: r, label: `${r}%` })),
                              { value: val('tax.default_gst_rate', 0) });
    const prefix = input({ value: val('invoice.prefix', 'INV') });
    const fyReset = el('input', { type: 'checkbox' });
    fyReset.checked = boolVal('invoice.fy_reset', true);
    const terms = textarea({ value: val('invoice.terms'), rows: '3' });

    form('Tax & invoice', [
      field(tr('Default GST rate'), defaultGst),
      el('label', { class: 'check' }, [
        inclusive, el('span', { text: tr('New products default to tax-inclusive') })
      ]),
      el('label', { class: 'check' }, [
        roundOff, el('span', { text: tr('Round the bill total to the nearest rupee') })
      ]),
      el('label', { class: 'check' }, [
        cess, el('span', { text: tr('Show the cess field (tobacco, luxury items)') })
      ]),
      el('div', { class: 'field-row mt-3' }, [
        field(tr('Invoice prefix'), prefix, { hint: tr('For example INV/26-27/0001') })
      ]),
      el('label', { class: 'check' }, [
        fyReset, el('span', { text: tr('Restart numbering at 1 each financial year') })
      ]),
      field(tr('Invoice terms'), terms, { hint: tr('Printed at the bottom of the receipt') })
    ], () => ({
      'tax.default_gst_rate': Number(defaultGst.value) || 0,
      'tax.inclusive_default': inclusive.checked,
      'tax.round_off': roundOff.checked,
      'tax.cess_enabled': cess.checked,
      'invoice.prefix': prefix.value.trim() || 'INV',
      'invoice.fy_reset': fyReset.checked,
      'invoice.terms': terms.value.trim()
    }));
  }

  function drawPos() {
    const printSize = select([
      { value: '80MM', label: tr('80mm (standard thermal)') },
      { value: '58MM', label: tr('58mm (small)') }
    ], { value: val('pos.print_size', '80MM') });
    const counter = input({ value: val('pos.counter_id', 'COUNTER-1') });
    const maxDiscount = input({ type: 'number', step: '0.01', class: 'input input--num',
                                value: val('pos.max_discount_pct', 100) });
    const pinAbove = input({ type: 'number', step: '0.01', class: 'input input--num',
                             value: val('pos.discount_needs_pin_above', 100) });
    const negative = el('input', { type: 'checkbox' });
    negative.checked = boolVal('pos.allow_negative_stock', false);

    form('POS settings', [
      el('div', { class: 'field-row' }, [
        field(tr('Receipt size'), printSize), field(tr('Counter ID'), counter)
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Max discount %'), maxDiscount, { hint: tr('Never more than this') }),
        field(tr('PIN needed above %'), pinAbove, { hint: tr('A manager PIN will be asked for') })
      ]),
      el('label', { class: 'check' }, [
        negative, el('span', { text: tr('Allow billing even when stock runs out') })
      ])
    ], () => ({
      'pos.print_size': printSize.value,
      'pos.counter_id': counter.value.trim(),
      'pos.max_discount_pct': Number(maxDiscount.value) || 0,
      'pos.discount_needs_pin_above': Number(pinAbove.value) || 0,
      'pos.allow_negative_stock': negative.checked
    }));
  }

  function drawDining() {
    const scEnabled = el('input', { type: 'checkbox' });
    scEnabled.checked = boolVal('dining.service_charge_enabled', false);
    const scPct = input({ type: 'number', step: '0.01', class: 'input input--num',
                          value: val('dining.service_charge_pct', 0) });
    const packaging = input({ type: 'number', step: '0.01', class: 'input input--num',
                              value: val('dining.packaging_charge', 0) });
    const kotPrefix = input({ value: val('dining.kot_prefix', 'KOT') });
    const stations = input({ value: val('dining.stations',
                                        STATION_OPTIONS.map((s) => s.value).join(',')) });

    form('Dining settings', [
      el('label', { class: 'check' }, [
        scEnabled, el('span', { text: tr('Apply service charge by default') })
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Service charge %'), scPct),
        field(tr('Packaging charge'), packaging, { hint: tr('Default for parcels') })
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('KOT prefix'), kotPrefix),
        field(tr('Stations'), stations, { hint: tr('Comma separated: KITCHEN,TANDOOR,BAR') })
      ])
    ], () => ({
      'dining.service_charge_enabled': scEnabled.checked,
      'dining.service_charge_pct': Number(scPct.value) || 0,
      'dining.packaging_charge': Number(packaging.value) || 0,
      'dining.kot_prefix': kotPrefix.value.trim() || 'KOT',
      'dining.stations': stations.value.trim()
    }));
  }

  function drawParking() {
    const ticketPrefix = input({ value: val('parking.ticket_prefix', 'PKG') });
    const gstRate = select([0, 5, 12, 18].map((r) => ({ value: r, label: `${r}%` })),
                           { value: val('parking.gst_rate', 0) });
    const overstay = input({ type: 'number', class: 'input input--num',
                             value: val('parking.overstay_hours', 24) });

    form('Parking settings', [
      el('div', { class: 'field-row' }, [
        field(tr('Ticket prefix'), ticketPrefix),
        field(tr('GST on parking'), gstRate),
        field(tr('Overstay after (hours)'), overstay,
              { hint: tr('Vehicles parked longer than this are flagged') })
      ]),
      el('p', { class: 'faint',
                text: tr('Rate slabs, slots and pass rates live in the Parking section\'s "Rates" tab.') })
    ], () => ({
      'parking.ticket_prefix': ticketPrefix.value.trim() || 'PKG',
      'parking.gst_rate': Number(gstRate.value) || 0,
      'parking.overstay_hours': Number(overstay.value) || 24
    }));
  }

  function drawWhatsapp() {
    const mode = select([
      { value: 'LINK', label: tr('Mode A - wa.me link (free)') },
      { value: 'CLOUD', label: tr('Mode B - WhatsApp Cloud API (automatic)') }
    ], { value: val('wa.mode', 'LINK') });
    const ownerMobile = input({ type: 'tel', value: val('wa.owner_mobile') });
    const dailyLimit = input({ type: 'number', class: 'input input--num',
                               value: val('wa.daily_limit', 100) });

    form(tr('WhatsApp'), [
      field(tr('Mode'), mode, {
        hint: tr('In Mode A, WhatsApp opens and you press Send - completely free. In Mode B the message goes out by itself, but it needs a Cloud API token.')
      }),
      el('div', { class: 'field-row' }, [
        field(tr('Owner mobile'), ownerMobile, { hint: tr('The daily summary goes here') }),
        field(tr('Daily limit'), dailyLimit)
      ]),
      el('div', { class: 'banner banner--info mt-3' }, [
        el('span', { class: 'banner__text',
                     text: tr('The Cloud API token and phone ID live in the server\'s Script Properties (WHATSAPP_CLOUD_TOKEN, WHATSAPP_PHONE_ID). They are not set from here, so the key never reaches the browser.') })
      ])
    ], () => ({
      'wa.mode': mode.value,
      'wa.owner_mobile': normalizeMobile(ownerMobile.value) || '',
      'wa.daily_limit': Number(dailyLimit.value) || 100
    }));
  }

  async function drawBilling() {
    const data = await api.request('billing_status', {});
    const access = data.access || store.access || {};
    const tenant = data.tenant || store.tenant || {};
    const plans = list(data, 'plans');
    if (data.access) setAccess(data.access);

    const token = input({ placeholder: tr('TOKEN-XXXX-XXXX'),
                          style: 'text-transform:uppercase' });
    const tokenErr = el('div', { class: 'banner banner--err', style: 'display:none' });

    clear(body).append(
      el('div', { class: 'grid grid--stats mb-3' }, [
        tile(tr('Status'), access.status || tenant.status || '\u2014'),
        tile(tr('Plan'), tenant.plan_code || 'TRIAL'),
        tile(tr('Days left'), String(access.days_left !== undefined ? access.days_left : '\u2014')),
        tile(tr('Bill credits'), Number(access.bill_credits) < 0
          ? 'Unlimited' : String(access.bill_credits || 0)),
        tile(tr('WhatsApp credits'), String(access.wa_credits || 0))
      ]),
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
      can('addon_catalog') ? addonSection() : null,
      plans.length ? el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('Plans') })
        ]),
        table([
          { label: tr('Plan'), get: (p) => p.plan_name || p.plan_code, class: 'is-strong' },
          { label: tr('Price'), get: (p) => money(p.price_inr), align: 'right' },
          { label: tr('Validity'), get: (p) => `${p.duration_days || 0} din`, align: 'right' },
          { label: tr('Bill credits'), get: (p) => Number(p.bill_credits) < 0
              ? 'Unlimited' : p.bill_credits, align: 'right' },
          { label: tr('WhatsApp'), get: (p) => p.wa_credits, align: 'right' },
          { label: tr('Modules'), get: (p) => {
              const m = typeof p.modules === 'string' ? p.modules : JSON.stringify(p.modules || {});
              return m.replace(/[{}"]/g, '').replace(/:true/g, '').replace(/,/g, ', ');
            } }
        ], plans)
      ]) : null
    );
  }

  function tile(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', style: 'font-size:1.2rem', text: String(value) })
    ]);
  }

  /**
   * Jo module abhi nahi hai, wo yahan se khareeda ja sakta hai.
   *
   * Yahan paisa nahi liya jaata - order PENDING banta hai aur activate hone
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
      const pending = data.pending_orders || [];

      const head = el('div', { class: 'card__head' }, [
        el('span', { class: 'card__title', text: tr('Add more modules') }),
        el('span', { class: 'card__hint',
                     text: tr('{n} active', { n: owned.length }) })
      ]);

      if (!data.available.length) {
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
        catalog: data.available, quoteAction: 'addon_quote',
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

  async function drawSupport() {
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

  function drawApp() {
    const lang = select(LANGS.map((l) => ({ value: l.code, label: l.native })),
                        { value: getLang() });
    lang.addEventListener('change', () => setLang(lang.value));

    const theme = select([
      { value: 'auto', label: tr('Automatic (follow the system)') },
      { value: 'light', label: tr('Light') },
      { value: 'dark', label: tr('Dark') }
    ], { value: prefs().theme });
    const printWidth = select([
      { value: '80mm', label: tr('80mm') }, { value: '58mm', label: tr('58mm') }
    ], { value: prefs().print_width });

    theme.addEventListener('change', () => { setPref('theme', theme.value); applyTheme(); });
    printWidth.addEventListener('change', () => {
      setPrintSize(printWidth.value);
      toastOk(tr('Print size saved.'));
    });

    clear(body).append(
      el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('Settings for this device') }),
          el('span', { class: 'card__hint', text: tr('This browser only') })
        ]),
        el('div', { class: 'field-row' }, [
          field(tr('Language'), lang, { hint: tr('Applies to this browser only') }),
          field(tr('Theme'), theme),
          field(tr('Receipt size'), printWidth)
        ])
      ]),
      el('div', { class: 'card mt-4' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('Account') })
        ]),
        el('div', { class: 'btn-row' }, [
          el('button', { class: 'btn', text: tr('Change password'),
                         onClick: changePasswordDialog }),
          can('set_manager_pin') ? el('button', {
            class: 'btn', text: tr('Manager PIN'), onClick: pinDialog
          }) : null
        ])
      ])
    );
  }

  drawTabs();
  clear(mount).append(tabsRow, body);
  await draw();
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
        { label: mode === 'CLOUD' ? tr('Send') : 'WhatsApp kholiye',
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
                   onClick: () => go('SETTINGS', { tab: 'whatsapp' }) })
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
