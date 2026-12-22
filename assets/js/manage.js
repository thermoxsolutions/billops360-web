/*************************************************************************
 * BillOps360 - manage.js
 * -----------------------------------------------------------------------
 * Staff, Settings (business/tax/POS/invoice/dining/parking/WhatsApp),
 * billing & token redeem, support tickets, aur WhatsApp console.
 *************************************************************************/

import { api } from './api.js';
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
    clear(body).appendChild(spinner());
    try {
      const data = await api.request('staff_list', {});
      const rows = list(data, 'staff').length ? list(data, 'staff') : list(data, 'users');
      clear(body).appendChild(table([
        { label: 'Naam', get: (u) => u.full_name || u.email, class: 'is-strong' },
        { label: 'Email', get: (u) => u.email },
        { label: 'Mobile', get: (u) => prettyMobile(u.mobile) },
        { label: 'Role', get: (u) => badge(ROLE_LABEL[u.role] || u.role, 'info') },
        { label: 'PIN', get: (u) => u.has_pin ? badge('Set', 'ok') : badge('Nahi', 'warn') },
        { label: 'Last login', get: (u) => u.last_login_at ? fmtDateTime(u.last_login_at) : '\u2014' },
        { label: 'Status', get: (u) => badge(u.status || 'ACTIVE',
            String(u.status) === 'ACTIVE' || !u.status ? 'ok' : 'err') }
      ], rows, { empty: 'Abhi koi staff nahi.', rowClick: (u) => staffDialog(u, draw) }));
    } catch (err) {
      clear(body).appendChild(emptyState('Staff load nahi hua.', err.message));
    }
  }

  ctx.setActions([
    can('set_manager_pin') ? el('button', {
      class: 'btn btn--sm', text: 'Mera manager PIN', onClick: pinDialog
    }) : null,
    can('staff_create') ? el('button', {
      class: 'btn btn--sm btn--primary', onClick: () => staffDialog(null, draw)
    }, [icon('plus', 15), 'Naya staff']) : null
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
  const password = input({ type: 'password', placeholder: 'Kam se kam 8 characters' });
  const mustReset = el('input', { type: 'checkbox' });
  mustReset.checked = true;
  const notes = input({ value: u.notes || '' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  const body = el('div', {}, [
    error,
    field('Poora naam', name),
    el('div', { class: 'field-row' }, [field('Email', email), field('Mobile', mobile)]),
    field('Role', role, { hint: 'Role tay karta hai ki kaun kya kar sakta hai' }),
    isNew ? field('Password', password) : null,
    isNew ? el('label', { class: 'check' }, [
      mustReset, el('span', { text: 'Pehli baar login par password badalna zaroori' })
    ]) : null,
    field('Note', notes)
  ]);

  const actions = [{ label: 'Cancel', class: 'btn--ghost' }];

  if (existing && can('staff_reset_password')) {
    actions.push({
      label: 'Password reset', class: 'btn--ghost',
      onClick: async (close) => {
        const np = await promptPassword();
        if (!np) return;
        try {
          await api.request('staff_reset_password', {
            user_id: u.user_id, new_password: np, reason: 'Manager ne reset kiya'
          });
          toastOk('Password reset ho gaya.');
          close(true);
        } catch (err) { showErr(error, err.message); }
      }
    });
  }

  if (existing && can('staff_set_status')) {
    const active = String(u.status || 'ACTIVE') === 'ACTIVE';
    actions.push({
      label: active ? 'Band kijiye' : 'Chalu kijiye',
      class: active ? 'btn--danger' : 'btn--ghost',
      onClick: async (close) => {
        try {
          await api.request('staff_set_status', {
            user_id: u.user_id, status: active ? 'DISABLED' : 'ACTIVE',
            reason: active ? 'Manager ne band kiya' : 'Manager ne chalu kiya'
          });
          toastOk(active ? 'Staff band ho gaya.' : 'Staff chalu ho gaya.');
          close(true); onSave();
        } catch (err) { showErr(error, err.message); }
      }
    });
  }

  actions.push({
    label: 'Save', class: 'btn--primary',
    onClick: async (close) => {
      if (!name.value.trim()) { showErr(error, 'Naam daaliye.'); return; }
      const mob = mobile.value.trim() ? normalizeMobile(mobile.value) : '';
      if (mobile.value.trim() && !mob) { showErr(error, 'Mobile sahi nahi lag raha.'); return; }
      try {
        if (isNew) {
          if (!email.value.trim()) { showErr(error, 'Email daaliye.'); return; }
          if (password.value.length < 8) { showErr(error, 'Password 8+ characters ka ho.'); return; }
          await api.request('staff_create', {
            full_name: name.value.trim(), email: email.value.trim().toLowerCase(),
            mobile: mob, role: role.value, password: password.value,
            must_reset: mustReset.checked, notes: notes.value.trim()
          });
          toastOk('Staff add ho gaya.');
        } else {
          await api.request('staff_update', {
            user_id: u.user_id, full_name: name.value.trim(), mobile: mob,
            role: role.value, notes: notes.value.trim(), reason: 'Profile update'
          });
          toastOk('Staff update ho gaya.');
        }
        close(true); onSave();
      } catch (err) { showErr(error, err.message); }
    }
  });

  modal({ title: isNew ? 'Naya staff' : 'Staff edit', body, width: '560px', actions });
}

function promptPassword() {
  return new Promise((resolve) => {
    const p1 = input({ type: 'password', placeholder: 'Naya password' });
    const p2 = input({ type: 'password', placeholder: 'Dobara' });
    const err = el('p', { class: 'field__err' });
    modal({
      title: 'Naya password', width: '400px',
      body: el('div', {}, [field('Password', p1), field('Dobara', p2), err]),
      actions: [
        { label: 'Cancel', class: 'btn--ghost', onClick: (c) => { c(null); resolve(''); } },
        { label: 'Set', class: 'btn--primary', onClick: (c) => {
            if (p1.value.length < 8) { err.textContent = 'Kam se kam 8 characters.'; return; }
            if (p1.value !== p2.value) { err.textContent = 'Dono alag hain.'; return; }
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
    title: 'Manager PIN set kijiye', width: '400px',
    body: el('div', {}, [
      el('p', { class: 'modal__text',
                text: 'Ye PIN void, KOT cancel aur bade discount ke waqt maanga jata hai. '
                    + 'Password se alag rakhiye.' }),
      field('4-6 digit PIN', pin), err
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Set kijiye', class: 'btn--primary', onClick: async (close) => {
          if (!/^\d{4,6}$/.test(pin.value)) { err.textContent = '4 se 6 digit ka PIN daaliye.'; return; }
          try {
            await api.request('set_manager_pin', { pin: pin.value });
            toastOk('Manager PIN set ho gaya.');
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
    ['business', 'Business'],
    ['tax', 'Tax & invoice'],
    ['pos', 'POS'],
    ['dining', 'Dining'],
    ['parking', 'Parking'],
    ['whatsapp', 'WhatsApp'],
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
      toastOk('Settings save ho gayi.');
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
      clear(body).appendChild(emptyState('Settings load nahi hui.', err.message));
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
          class: 'btn btn--primary', text: 'Save kijiye',
          disabled: !can('settings_update'),
          onClick: async () => {
            const patch = collect();
            if (patch === null) { showErr(error, 'Kuch field theek nahi hai.'); return; }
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
    const stateCode = select([{ value: '', label: 'State' }].concat(STATE_OPTIONS),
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
        field('Dikhne wala naam', name), field('Legal naam', legal)
      ]),
      el('div', { class: 'field-row' }, [
        field('GSTIN', gstin, { hint: 'Khali chhodenge to Bill of Supply chhapega' }),
        field('State', stateCode, { hint: 'Yahi tay karta hai CGST+SGST ya IGST' })
      ]),
      field('Address', address),
      el('div', { class: 'field-row' }, [
        field('City', city), field('Pincode', pincode)
      ]),
      el('div', { class: 'field-row' }, [field('Mobile', mobile), field('Email', email)]),
      el('div', { class: 'field-row' }, [
        field('FSSAI no', fssai, { hint: 'Restaurant ke liye' }),
        field('Logo URL', logo)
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
      field('Default GST rate', defaultGst),
      el('label', { class: 'check' }, [
        inclusive, el('span', { text: 'Naye products default tax-inclusive honge' })
      ]),
      el('label', { class: 'check' }, [
        roundOff, el('span', { text: 'Bill total ko nearest rupaye par round kijiye' })
      ]),
      el('label', { class: 'check' }, [
        cess, el('span', { text: 'Cess field dikhaiye (tambaku, luxury items)' })
      ]),
      el('div', { class: 'field-row mt-3' }, [
        field('Invoice prefix', prefix, { hint: 'Jaise INV/26-27/0001' })
      ]),
      el('label', { class: 'check' }, [
        fyReset, el('span', { text: 'Har financial year par number 1 se shuru' })
      ]),
      field('Invoice terms', terms, { hint: 'Receipt ke neeche chhapega' })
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
      { value: '80MM', label: '80mm (normal thermal)' },
      { value: '58MM', label: '58mm (chhota)' }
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
        field('Receipt size', printSize), field('Counter ID', counter)
      ]),
      el('div', { class: 'field-row' }, [
        field('Max discount %', maxDiscount, { hint: 'Isse zyada bilkul nahi' }),
        field('PIN chahiye % se upar', pinAbove, { hint: 'Manager PIN maanga jayega' })
      ]),
      el('label', { class: 'check' }, [
        negative, el('span', { text: 'Stock khatam hone par bhi bill banne dijiye' })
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
        scEnabled, el('span', { text: 'Service charge by default lagaiye' })
      ]),
      el('div', { class: 'field-row' }, [
        field('Service charge %', scPct),
        field('Packaging charge', packaging, { hint: 'Parcel par default' })
      ]),
      el('div', { class: 'field-row' }, [
        field('KOT prefix', kotPrefix),
        field('Stations', stations, { hint: 'Comma se alag: KITCHEN,TANDOOR,BAR' })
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
        field('Ticket prefix', ticketPrefix),
        field('Parking par GST', gstRate),
        field('Overstay ke baad (ghante)', overstay,
              { hint: 'Itne ghante se zyada khadi gaadi alert mein aayegi' })
      ]),
      el('p', { class: 'faint',
                text: 'Rate slabs, slots aur pass rates Parking section ke "Rates" tab mein hain.' })
    ], () => ({
      'parking.ticket_prefix': ticketPrefix.value.trim() || 'PKG',
      'parking.gst_rate': Number(gstRate.value) || 0,
      'parking.overstay_hours': Number(overstay.value) || 24
    }));
  }

  function drawWhatsapp() {
    const mode = select([
      { value: 'LINK', label: 'Mode A - wa.me link (free)' },
      { value: 'CLOUD', label: 'Mode B - WhatsApp Cloud API (automatic)' }
    ], { value: val('wa.mode', 'LINK') });
    const ownerMobile = input({ type: 'tel', value: val('wa.owner_mobile') });
    const dailyLimit = input({ type: 'number', class: 'input input--num',
                               value: val('wa.daily_limit', 100) });

    form('WhatsApp', [
      field('Mode', mode, {
        hint: 'Mode A mein WhatsApp khulta hai aur aap Send dabate hain - bilkul free. '
            + 'Mode B mein message apne aap chala jaata hai, lekin Cloud API token chahiye.'
      }),
      el('div', { class: 'field-row' }, [
        field('Owner mobile', ownerMobile, { hint: 'Daily summary yahan aayegi' }),
        field('Daily limit', dailyLimit)
      ]),
      el('div', { class: 'banner banner--info mt-3' }, [
        el('span', { class: 'banner__text',
                     text: 'Cloud API token aur phone ID server ke Script Properties mein '
                         + 'rakhe jaate hain (WHATSAPP_CLOUD_TOKEN, WHATSAPP_PHONE_ID). '
                         + 'Wo yahan se set nahi hote - taaki key kabhi browser mein na aaye.' })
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

    const token = input({ placeholder: 'TOKEN-XXXX-XXXX',
                          style: 'text-transform:uppercase' });
    const tokenErr = el('div', { class: 'banner banner--err', style: 'display:none' });

    clear(body).append(
      el('div', { class: 'grid grid--stats mb-3' }, [
        tile('Status', access.status || tenant.status || '\u2014'),
        tile('Plan', tenant.plan_code || 'TRIAL'),
        tile('Din bache', String(access.days_left !== undefined ? access.days_left : '\u2014')),
        tile('Bill credits', Number(access.bill_credits) < 0
          ? 'Unlimited' : String(access.bill_credits || 0)),
        tile('WhatsApp credits', String(access.wa_credits || 0))
      ]),
      el('div', { class: 'card mb-3' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: 'Token redeem kijiye' })
        ]),
        el('p', { class: 'muted mb-3',
                  text: 'Aapko jo token diya gaya hai wo yahan daaliye - plan turant chalu ho jayega.' }),
        tokenErr,
        field('Token code', token),
        el('button', {
          class: 'btn btn--primary', text: 'Redeem kijiye',
          disabled: !can('token_redeem'),
          onClick: async () => {
            const code = token.value.trim().toUpperCase();
            if (!code) { showErr(tokenErr, 'Token daaliye.'); return; }
            try {
              const result = await api.request('token_redeem', { token_code: code },
                                               { retries: 0 });
              if (result && result.access) setAccess(result.access);
              toastOk('Token lag gaya! Plan chalu ho gaya.');
              token.value = '';
              draw();
            } catch (err) { showErr(tokenErr, err.message); }
          }
        })
      ]),
      plans.length ? el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: 'Plans' })
        ]),
        table([
          { label: 'Plan', get: (p) => p.plan_name || p.plan_code, class: 'is-strong' },
          { label: 'Price', get: (p) => money(p.price_inr), align: 'right' },
          { label: 'Validity', get: (p) => `${p.duration_days || 0} din`, align: 'right' },
          { label: 'Bill credits', get: (p) => Number(p.bill_credits) < 0
              ? 'Unlimited' : p.bill_credits, align: 'right' },
          { label: 'WhatsApp', get: (p) => p.wa_credits, align: 'right' },
          { label: 'Modules', get: (p) => {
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

  async function drawSupport() {
    const data = await api.tryRequest('ticket_list', {});
    const tickets = list(data, 'tickets');

    clear(body).append(
      el('div', { class: 'row mb-3', style: 'justify-content:space-between' }, [
        el('h3', { text: 'Support tickets' }),
        can('ticket_create') ? el('button', {
          class: 'btn btn--primary btn--sm', onClick: () => ticketDialog(draw)
        }, [icon('plus', 15), 'Naya ticket']) : null
      ]),
      table([
        { label: 'Ticket', get: (t) => t.ticket_id, class: 'is-strong' },
        { label: 'Subject', get: (t) => t.subject },
        { label: 'Category', get: (t) => badge(t.category || '', 'info') },
        { label: 'Priority', get: (t) => badge(t.priority || 'NORMAL',
            String(t.priority) === 'HIGH' ? 'err' : 'neutral') },
        { label: 'Status', get: (t) => badge(t.status || 'OPEN',
            String(t.status) === 'CLOSED' ? 'ok' : 'warn') },
        { label: 'Banaya', get: (t) => fmtDateTime(t.created_at) }
      ], tickets, {
        empty: 'Koi ticket nahi.',
        rowClick: (t) => modal({
          title: t.subject, width: '560px',
          body: el('div', {}, [
            el('p', { class: 'faint mb-3',
                      text: `${t.category || ''} \u00B7 ${t.priority || ''} \u00B7 ${t.status || ''}` }),
            el('p', { style: 'white-space:pre-wrap', text: t.message || '' }),
            t.reply ? el('div', { class: 'card mt-4' }, [
              el('div', { class: 'card__head' }, [
                el('span', { class: 'card__title', text: 'Support ka jawab' })
              ]),
              el('p', { style: 'white-space:pre-wrap', text: t.reply })
            ]) : null
          ])
        })
      })
    );
  }

  function ticketDialog(onDone) {
    const subject = input({ placeholder: 'Chhoti si heading' });
    const category = select([
      { value: 'BILLING', label: 'Billing / payment' },
      { value: 'BUG', label: 'Kuch kaam nahi kar raha' },
      { value: 'FEATURE', label: 'Nayi cheez chahiye' },
      { value: 'DATA', label: 'Data / report' },
      { value: 'OTHER', label: 'Kuch aur' }
    ]);
    const priority = select([
      { value: 'LOW', label: 'Low' },
      { value: 'NORMAL', label: 'Normal' },
      { value: 'HIGH', label: 'High - kaam ruka hua hai' }
    ], { value: 'NORMAL' });
    const message = textarea({ rows: '5', placeholder: 'Poori baat likhiye' });
    const error = el('div', { class: 'banner banner--err', style: 'display:none' });

    modal({
      title: 'Naya support ticket', width: '560px',
      body: el('div', {}, [
        error, field('Subject', subject),
        el('div', { class: 'field-row' }, [field('Category', category), field('Priority', priority)]),
        field('Detail', message)
      ]),
      actions: [
        { label: 'Cancel', class: 'btn--ghost' },
        { label: 'Bhejiye', class: 'btn--primary', onClick: async (close) => {
            if (!subject.value.trim() || !message.value.trim()) {
              showErr(error, 'Subject aur detail dono likhiye.'); return;
            }
            try {
              await api.request('ticket_create', {
                subject: subject.value.trim(), category: category.value,
                priority: priority.value, message: message.value.trim()
              });
              toastOk('Ticket bhej diya gaya.');
              close(true); onDone();
            } catch (err) { showErr(error, err.message); }
          } }
      ]
    });
  }

  function drawApp() {
    const theme = select([
      { value: 'auto', label: 'Automatic (system ke hisaab se)' },
      { value: 'light', label: 'Light' },
      { value: 'dark', label: 'Dark' }
    ], { value: prefs().theme });
    const printWidth = select([
      { value: '80mm', label: '80mm' }, { value: '58mm', label: '58mm' }
    ], { value: prefs().print_width });

    theme.addEventListener('change', () => { setPref('theme', theme.value); applyTheme(); });
    printWidth.addEventListener('change', () => {
      setPrintSize(printWidth.value);
      toastOk('Print size save ho gaya.');
    });

    clear(body).append(
      el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: 'Is device ki settings' }),
          el('span', { class: 'card__hint', text: 'Sirf is browser mein' })
        ]),
        el('div', { class: 'field-row' }, [
          field('Theme', theme), field('Receipt size', printWidth)
        ])
      ]),
      el('div', { class: 'card mt-4' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: 'Account' })
        ]),
        el('div', { class: 'btn-row' }, [
          el('button', { class: 'btn', text: 'Password badliye',
                         onClick: changePasswordDialog }),
          can('set_manager_pin') ? el('button', {
            class: 'btn', text: 'Manager PIN', onClick: pinDialog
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
    title: 'Password badliye', width: '420px',
    body: el('div', {}, [
      error, field('Abhi wala password', current),
      field('Naya password', p1), field('Naya password dobara', p2)
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Save', class: 'btn--primary', onClick: async (close) => {
          if (p1.value.length < 8) { showErr(error, 'Kam se kam 8 characters.'); return; }
          if (p1.value !== p2.value) { showErr(error, 'Dono alag hain.'); return; }
          try {
            await api.request('change_password', {
              current_password: current.value, new_password: p1.value
            }, { retries: 0 });
            toastOk('Password badal gaya.');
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
                         ? 'Mode B chalu hai - message apne aap chale jaate hain.'
                         : 'Mode A chalu hai - link banta hai, WhatsApp khulta hai, '
                           + 'aur Send aap dabate hain. Bilkul free.' })
        ]),
        el('div', { class: 'grid grid--stats mb-3' }, [
          tile('Bheje gaye', String(logs.filter((l) => String(l.status) === 'SENT').length)),
          tile('Pending / fail', String(pending)),
          tile('Mode', mode === 'CLOUD' ? 'Cloud API' : 'wa.me link')
        ]),
        el('div', { class: 'btn-row mb-3' }, [
          el('button', { class: 'btn btn--primary btn--sm', text: 'Message bhejiye',
                         onClick: () => composeDialog(draw) }),
          pending && can('wa_retry_queue') ? el('button', {
            class: 'btn btn--sm', text: 'Pending dobara bhejiye',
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
          { label: 'Time', get: (l) => fmtDateTime(l.created_at) },
          { label: 'To', get: (l) => prettyMobile(l.to_mobile) },
          { label: 'Template', get: (l) => badge(l.template_code || '', 'info') },
          { label: 'Ref', get: (l) => l.ref_id || '\u2014' },
          { label: 'Status', get: (l) => badge(l.status || '',
              String(l.status) === 'SENT' ? 'ok'
                : (String(l.status) === 'FAILED' ? 'err' : 'warn')) },
          { label: 'Error', get: (l) => l.error_text || '' }
        ], logs, { empty: 'Abhi koi WhatsApp message nahi.' })
      );
    } catch (err) {
      clear(body).appendChild(emptyState('WhatsApp log load nahi hua.', err.message));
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
      { value: 'bill_receipt', label: 'Bill receipt' },
      { value: 'payment_reminder', label: 'Udhaar reminder' },
      { value: 'parking_ticket', label: 'Parking ticket' },
      { value: 'parking_exit', label: 'Parking exit' },
      { value: 'pass_expiry_alert', label: 'Pass expiry alert' }
    ]);
    const refId = input({ placeholder: 'Bill no / ticket no (optional)' });
    const error = el('div', { class: 'banner banner--err', style: 'display:none' });

    modal({
      title: 'WhatsApp message', width: '520px',
      body: el('div', {}, [
        error,
        field('Mobile', mobile),
        field('Template', templateSel),
        field('Reference', refId, { hint: 'Bill ya ticket ka number, agar hai' })
      ]),
      actions: [
        { label: 'Cancel', class: 'btn--ghost' },
        { label: mode === 'CLOUD' ? 'Bhejiye' : 'WhatsApp kholiye',
          class: 'btn--primary', onClick: async (close) => {
            const mob = normalizeMobile(mobile.value);
            if (!mob) { showErr(error, 'Mobile number sahi nahi lag raha.'); return; }
            const payload = {
              to_mobile: mob, template_code: templateSel.value,
              ref_id: refId.value.trim(), ref_type: 'MANUAL', vars: {}
            };
            try {
              if (mode === 'CLOUD' && can('wa_send')) {
                await api.request('wa_send', payload);
                toastOk('Message bhej diya gaya.');
              } else {
                const data = await api.request('wa_build_link', payload);
                if (data && data.url) window.open(data.url, '_blank', 'noopener');
                toastOk('WhatsApp khul gaya - ab Send dabaiye.');
              }
              close(true); onDone();
            } catch (err) { showErr(error, err.message); }
          } }
      ]
    });
  }

  ctx.setActions([
    el('button', { class: 'btn btn--sm', text: 'WhatsApp settings',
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
