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
  fmtDateTime, debounce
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
  /* The whole screen is built from the schema the server sends. Adding a
     setting on the server makes it appear here with no change in this file,
     which is the only way a settings screen stays honest over time. */
  let schema = [];
  let settings = {};
  let section = params.section || 'business';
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
    { key: 'data', name: 'Data & backup', icon: 'download',
      blurb: 'Take your data out whenever you want. It is yours.' },
    { key: 'support', name: 'Support', icon: 'help',
      blurb: 'Raise a ticket and see what you have already asked.' },
    { key: 'account', name: 'Your account', icon: 'user',
      blurb: 'Your own password, PIN and language.' }
  ];

  function sections() {
    return schema.map((g) => ({ key: g.key, name: g.name, icon: g.icon, blurb: g.blurb }))
      .concat(EXTRA.filter((x) => x.key !== 'staff' || can('staff_list')));
  }

  function drawList(filter = '') {
    clear(listBox);
    const q = filter.trim().toLowerCase();
    let shown = 0;
    for (const sec of sections()) {
      const group = schema.find((g) => g.key === sec.key);
      const hits = q && group
        ? group.settings.filter((x) => tr(x.label).toLowerCase().includes(q)
                                       || x.key.toLowerCase().includes(q))
        : [];
      if (q && !tr(sec.name).toLowerCase().includes(q) && !hits.length) continue;
      shown++;
      listBox.appendChild(el('button', {
        class: `set-item${sec.key === section ? ' is-active' : ''}`,
        onClick: () => { section = sec.key; drawList(filter); draw(); }
      }, [
        icon(sec.icon || 'gear', 16),
        el('span', { class: 'set-item__name', text: tr(sec.name) }),
        q && hits.length ? el('span', { class: 'set-item__count', text: String(hits.length) }) : null
      ]));
    }
    if (!shown) listBox.appendChild(el('p', { class: 'faint p-3', text: tr('Nothing matches.') }));
  }

  /* ---- one control per setting type ---- */
  function controlFor(def) {
    const current = (pending[def.key] !== undefined) ? pending[def.key] : def.value;
    const mark = (v) => {
      if (String(v) === String(def.value)) delete pending[def.key];
      else pending[def.key] = v;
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
    node.addEventListener('input', () => {
      mark(def.type === 'NUMBER' ? (node.value === '' ? '' : Number(node.value)) : node.value);
    });
    if (def.unit) {
      return el('div', { class: 'input-unit' }, [node, el('span', { text: def.unit })]);
    }
    return node;
  }

  function drawSaveBar() {
    const count = Object.keys(pending).length;
    if (!count) { saveBar.style.display = 'none'; clear(saveBar); return; }
    clear(saveBar).append(
      el('span', { class: 'save-bar__text',
                   text: count === 1 ? tr('1 unsaved change')
                                     : tr('{n} unsaved changes', { n: count }) }),
      el('button', { class: 'btn btn--ghost btn--sm', text: tr('Discard'),
                     onClick: () => { for (const k in pending) delete pending[k];
                                      drawSaveBar(); draw(); } }),
      el('button', { class: 'btn btn--primary btn--sm', text: tr('Save changes'),
                     onClick: saveNow })
    );
    saveBar.style.display = '';
  }

  async function saveNow() {
    const payload = {};
    for (const k in pending) payload[k] = pending[k];
    try {
      await api.request('settings_update', { settings: payload });
      for (const k in pending) delete pending[k];
      toastOk(tr('Settings saved.'));
      await load({ force: true });
      drawSaveBar();
      applyLocalPrefs();
    } catch (err) {
      toastErr(err.message);
    }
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
    let first = true;
    await api.swr('settings_get', {}, (data) => {
      take(data);
      if (first) { first = false; drawList(); draw(); }
      else { drawList(); if (!Object.keys(pending).length) draw(); }
    }, { force, ttl: 60 * 1000 });
  }

  async function draw() {
    clear(paneBox).appendChild(spinner());
    try {
      const group = schema.find((g) => g.key === section);
      if (group) {
        clear(paneBox).appendChild(drawSettingsGroup(group));
      } else if (section === 'plan') {
        clear(paneBox);
        await drawBilling(paneBox);
      } else if (section === 'staff') {
        clear(paneBox).append(
          el('div', { class: 'set-head' }, [
            el('h3', { text: tr('Staff & roles') }),
            el('p', { class: 'faint', text: tr('Who can sign in, and what each person may do.') })
          ]),
          el('button', { class: 'btn btn--primary', text: tr('Open staff'),
                         onClick: () => go('STAFF') })
        );
      } else if (section === 'data') {
        clear(paneBox).appendChild(drawData());
      } else if (section === 'support') {
        clear(paneBox);
        await drawSupport(paneBox);
      } else {
        clear(paneBox).appendChild(drawAccount());
      }
    } catch (err) {
      clear(paneBox).appendChild(emptyState(tr('Could not load.'), err.message));
    }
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
    const langNode = select(LANGS.map((l) => ({ value: l.code, label: l.name })), {});
    langNode.value = getLang();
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

  async function drawBilling(body) {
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

  clear(mount).append(
    el('div', { class: 'set-layout' }, [
      el('div', {}, [el('div', { class: 'set-search' }, [search]), listBox]),
      paneBox
    ]),
    saveBar
  );

  clear(paneBox).appendChild(spinner());
  await load();
  applyLocalPrefs();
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
