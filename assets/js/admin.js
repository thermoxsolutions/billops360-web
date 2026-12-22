/*************************************************************************
 * BillOps360 - admin.js
 * -----------------------------------------------------------------------
 * Super Admin console: tenants, plans, tokens, ledger, tickets, audit,
 * aur read-only Support View.
 *
 * Support View ka niyam: wajah likhna zaroori hai, audit log mein entry
 * jaati hai, aur andar jaa kar bhi kuch badla nahi ja sakta. Password to
 * kabhi dikhte hi nahi - server sirf hash rakhta hai.
 *************************************************************************/

import { api } from './api.js';
import { registerView, go } from './app.js';
import { store, setSession } from './store.js';
import {
  el, clear, input, select, textarea, field, table, money, badge, toastOk,
  toastErr, toastWarn, modal, confirmBox, emptyState, spinner, copyText,
  download, normalizeMobile, fmtDate, fmtDateTime, todayStr, debounce
} from './core.js';
import { icon } from './icons.js';
import { STATE_OPTIONS, BUSINESS_TYPE_OPTIONS } from './consts.js';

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

const MODULE_KEYS = ['retail', 'dining', 'parking', 'whatsapp_api', 'claude_reports'];
const MODULE_LABEL = {
  retail: 'Retail POS', dining: 'Dining / KOT', parking: 'Parking',
  whatsapp_api: 'WhatsApp Cloud API', claude_reports: 'Claude AI reports'
};

/* ======================================================================
 * Console
 * ==================================================================== */

async function renderAdmin(mount, params, ctx) {
  let tab = params.tab || 'overview';
  const body = el('div', { class: 'mt-4' });
  const tabsRow = el('div', { class: 'tabs' });

  const TABS = [
    ['overview', 'Overview'],
    ['tenants', 'Businesses'],
    ['tokens', 'Tokens'],
    ['plans', 'Plans'],
    ['ledger', 'Ledger'],
    ['tickets', 'Support'],
    ['audit', 'Audit']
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

  async function draw() {
    clear(body).appendChild(spinner());
    try {
      if (tab === 'overview') await drawOverview();
      else if (tab === 'tenants') await drawTenants();
      else if (tab === 'tokens') await drawTokens();
      else if (tab === 'plans') await drawPlans();
      else if (tab === 'ledger') await drawLedger();
      else if (tab === 'tickets') await drawTickets();
      else await drawAudit();
    } catch (err) {
      clear(body).appendChild(emptyState('Load nahi ho paaya.', err.message));
    }
  }

  /* ---- Overview ---- */
  async function drawOverview() {
    const data = await api.request('admin_overview', {});
    const t = data.totals || data;

    clear(body).append(
      el('div', { class: 'grid grid--stats mb-3' }, [
        tile('Kul businesses', t.tenants || t.total_tenants || 0),
        tile('Trial par', t.trial || 0),
        tile('Active (paid)', t.active || 0),
        tile('Expired', t.expired || 0),
        tile('Suspended', t.suspended || 0),
        tile('Aaj ke bills', t.bills_today || 0)
      ]),
      data.recent_tenants && data.recent_tenants.length ? el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: 'Naye businesses' })
        ]),
        table([
          { label: 'Business', get: (x) => x.business_name, class: 'is-strong' },
          { label: 'ID', get: (x) => x.tenant_id },
          { label: 'Type', get: (x) => x.business_type },
          { label: 'Status', get: (x) => statusBadge(x.status) },
          { label: 'Bana', get: (x) => fmtDate(x.created_at) }
        ], data.recent_tenants, { rowClick: (x) => tenantSheet(x.tenant_id, draw) })
      ]) : null,
      data.expiring_soon && data.expiring_soon.length ? el('div', { class: 'card mt-4' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: 'Jald expire hone wale' })
        ]),
        table([
          { label: 'Business', get: (x) => x.business_name, class: 'is-strong' },
          { label: 'Plan', get: (x) => x.plan_code },
          { label: 'Din bache', get: (x) => x.days_left, align: 'right' },
          { label: 'Valid till', get: (x) => fmtDate(x.trial_end_at || x.paid_until_at) }
        ], data.expiring_soon, { rowClick: (x) => tenantSheet(x.tenant_id, draw) })
      ]) : null
    );
  }

  function tile(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', text: String(value) })
    ]);
  }

  function statusBadge(status) {
    const s = String(status || '').toUpperCase();
    const kind = s === 'ACTIVE' ? 'ok'
      : (s === 'TRIAL' ? 'info' : (s === 'SUSPENDED' || s === 'EXPIRED' ? 'err' : 'warn'));
    return badge(s || '\u2014', kind);
  }

  /* ---- Tenants ---- */
  async function drawTenants() {
    const search = input({ placeholder: 'Business ka naam, ID ya email' });
    const filter = select([
      { value: '', label: 'Sab' },
      { value: 'TRIAL', label: 'Trial' },
      { value: 'ACTIVE', label: 'Active' },
      { value: 'EXPIRED', label: 'Expired' },
      { value: 'SUSPENDED', label: 'Suspended' }
    ]);
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_tenants_list', {
        search: search.value.trim(), filter: filter.value
      });
      clear(out).appendChild(table([
        { label: 'Business', get: (x) => x.business_name, class: 'is-strong' },
        { label: 'ID', get: (x) => x.tenant_id },
        { label: 'Type', get: (x) => x.business_type },
        { label: 'Owner', get: (x) => x.owner_email },
        { label: 'Plan', get: (x) => x.plan_code || 'TRIAL' },
        { label: 'Status', get: (x) => statusBadge(x.status) },
        { label: 'Din bache', get: (x) => x.days_left !== undefined ? x.days_left : '\u2014',
          align: 'right' },
        { label: 'Bana', get: (x) => fmtDate(x.created_at) }
      ], list(data, 'tenants'), {
        empty: 'Koi business nahi mila.',
        rowClick: (x) => tenantSheet(x.tenant_id, run)
      }));
    }

    search.addEventListener('input', debounce(run, 280));
    filter.addEventListener('change', run);

    clear(body).append(
      el('div', { class: 'card' }, [
        el('div', { class: 'row' }, [
          el('div', { style: 'flex:1 1 280px' }, [field('Search', search)]),
          el('div', { style: 'flex:0 1 200px' }, [field('Status', filter)]),
          el('button', { class: 'btn btn--primary', onClick: () => tenantCreateDialog(run) },
             [icon('plus', 15), 'Naya business'])
        ])
      ]), out);
    await run();
  }

  /* ---- Tokens ---- */
  async function drawTokens() {
    const status = select([
      { value: '', label: 'Sab' },
      { value: 'UNUSED', label: 'Unused' },
      { value: 'ASSIGNED', label: 'Assigned' },
      { value: 'USED', label: 'Used' },
      { value: 'REVOKED', label: 'Revoked' }
    ]);
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_tokens_list',
                                     { status: status.value, limit: 300 });
      const tokens = list(data, 'tokens');
      clear(out).appendChild(table([
        { label: 'Token', get: (t) => el('span', { class: 'mono', text: t.token_code }),
          class: 'is-strong' },
        { label: 'Type', get: (t) => badge(t.token_type || '', 'info') },
        { label: 'Plan', get: (t) => t.plan_code || '\u2014' },
        { label: 'Value', get: (t) => t.value_num || '\u2014', align: 'right' },
        { label: 'Status', get: (t) => badge(t.status || '',
            String(t.status) === 'USED' ? 'ok'
              : (String(t.status) === 'REVOKED' ? 'err' : 'warn')) },
        { label: 'Business', get: (t) => t.tenant_id || '\u2014' },
        { label: 'Batch', get: (t) => t.batch_id || '\u2014' },
        { label: 'Bana', get: (t) => fmtDate(t.created_at) }
      ], tokens, {
        empty: 'Koi token nahi.',
        rowClick: (t) => tokenDialog(t, run)
      }));
    }

    status.addEventListener('change', run);

    clear(body).append(
      el('div', { class: 'card' }, [
        el('div', { class: 'row' }, [
          el('div', { style: 'flex:0 1 220px' }, [field('Status', status)]),
          el('button', { class: 'btn btn--primary', onClick: () => tokenGenerateDialog(run) },
             [icon('plus', 15), 'Tokens banaiye'])
        ])
      ]), out);
    await run();
  }

  /* ---- Plans ---- */
  async function drawPlans() {
    const data = await api.request('admin_plans_list', {});
    clear(body).append(
      el('div', { class: 'row mb-3', style: 'justify-content:flex-end' }, [
        el('button', { class: 'btn btn--primary btn--sm', onClick: () => planDialog(null, draw) },
           [icon('plus', 15), 'Naya plan'])
      ]),
      table([
        { label: 'Code', get: (p) => p.plan_code, class: 'is-strong' },
        { label: 'Naam', get: (p) => p.plan_name },
        { label: 'Price', get: (p) => money(p.price_inr), align: 'right' },
        { label: 'Din', get: (p) => p.duration_days, align: 'right' },
        { label: 'Bills', get: (p) => Number(p.bill_credits) < 0 ? 'Unlimited' : p.bill_credits,
          align: 'right' },
        { label: 'WhatsApp', get: (p) => p.wa_credits, align: 'right' },
        { label: 'Active', get: (p) => badge(
            p.is_active === false || p.is_active === 'false' ? 'Off' : 'On',
            p.is_active === false || p.is_active === 'false' ? 'err' : 'ok') }
      ], list(data, 'plans'), { rowClick: (p) => planDialog(p, draw) })
    );
  }

  /* ---- Ledger ---- */
  async function drawLedger() {
    const data = await api.request('admin_ledger_list', { limit: 300 });
    clear(body).appendChild(table([
      { label: 'Date', get: (r) => fmtDateTime(r.created_at) },
      { label: 'Business', get: (r) => r.tenant_id },
      { label: 'Type', get: (r) => badge(r.entry_type || r.type || '', 'info') },
      { label: 'Plan / token', get: (r) => r.plan_code || r.token_code || '\u2014' },
      { label: 'Amount', get: (r) => money(r.amount), align: 'right', class: 'is-strong' },
      { label: 'Note', get: (r) => r.notes || r.reason || '' }
    ], list(data, 'entries'), { empty: 'Koi ledger entry nahi.' }));
  }

  /* ---- Tickets ---- */
  async function drawTickets() {
    const status = select([
      { value: '', label: 'Sab' },
      { value: 'OPEN', label: 'Open' },
      { value: 'CLOSED', label: 'Closed' }
    ]);
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_tickets_list', { status: status.value });
      clear(out).appendChild(table([
        { label: 'Ticket', get: (t) => t.ticket_id, class: 'is-strong' },
        { label: 'Business', get: (t) => t.tenant_id },
        { label: 'Subject', get: (t) => t.subject },
        { label: 'Priority', get: (t) => badge(t.priority || 'NORMAL',
            String(t.priority) === 'HIGH' ? 'err' : 'neutral') },
        { label: 'Status', get: (t) => badge(t.status || 'OPEN',
            String(t.status) === 'CLOSED' ? 'ok' : 'warn') },
        { label: 'Aaya', get: (t) => fmtDateTime(t.created_at) }
      ], list(data, 'tickets'), {
        empty: 'Koi ticket nahi.',
        rowClick: (t) => ticketReplyDialog(t, run)
      }));
    }

    status.addEventListener('change', run);
    clear(body).append(el('div', { class: 'card' }, [field('Status', status)]), out);
    await run();
  }

  /* ---- Audit ---- */
  async function drawAudit() {
    const tenantId = input({ placeholder: 'Tenant ID (khali = sab)' });
    const action = input({ placeholder: 'Action (khali = sab)' });
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_audit_logs', {
        tenant_id: tenantId.value.trim(), action: action.value.trim(), limit: 300
      });
      clear(out).appendChild(table([
        { label: 'Time', get: (r) => fmtDateTime(r.created_at) },
        { label: 'Business', get: (r) => r.tenant_id || '\u2014' },
        { label: 'Actor', get: (r) => r.actor_email || r.user_id || '\u2014' },
        { label: 'Action', get: (r) => r.action },
        { label: 'Entity', get: (r) => `${r.entity || ''} ${r.entity_id || ''}`.trim() },
        { label: 'Reason', get: (r) => r.reason || r.new_value || '' }
      ], list(data, 'logs'), { empty: 'Koi audit entry nahi.' }));
    }

    [tenantId, action].forEach((n) => n.addEventListener('input', debounce(run, 320)));
    clear(body).append(
      el('div', { class: 'card' }, [
        el('div', { class: 'field-row' }, [
          field('Tenant ID', tenantId), field('Action', action)
        ])
      ]), out);
    await run();
  }

  drawTabs();
  clear(mount).append(tabsRow, body);
  await draw();
}

/* ======================================================================
 * Tenant sheet
 * ==================================================================== */

async function tenantSheet(tenantId, onChange) {
  const body = el('div', {}, [spinner()]);
  const dialog = modal({ title: 'Business', body, width: '820px' });

  let data;
  try {
    data = await api.request('admin_tenant_get', { tenant_id: tenantId });
  } catch (err) {
    clear(body).appendChild(emptyState('Load nahi hua.', err.message));
    return;
  }

  const t = data.tenant || data;
  const stats = data.stats || {};
  const modules = t.modules || {};

  clear(body).append(
    el('div', { class: 'row', style: 'justify-content:space-between' }, [
      el('div', {}, [
        el('h3', { text: t.business_name }),
        el('p', { class: 'faint',
                  text: `${t.tenant_id} \u00B7 ${t.business_type} \u00B7 ${t.owner_email || ''}` })
      ]),
      badge(t.status, String(t.status) === 'ACTIVE' ? 'ok'
        : (String(t.status) === 'TRIAL' ? 'info' : 'err'))
    ]),
    el('div', { class: 'grid grid--stats mt-3 mb-3' }, [
      mini('Plan', t.plan_code || 'TRIAL'),
      mini('Din bache', String(data.days_left !== undefined ? data.days_left : '\u2014')),
      mini('Bills', String(stats.bills || 0)),
      mini('Staff', String(stats.users || 0)),
      mini('Bill credits', Number(t.bill_credits) < 0 ? 'Unlimited' : String(t.bill_credits || 0)),
      mini('WA credits', String(t.wa_credits || 0))
    ]),
    el('div', { class: 'card mb-3' }, [
      el('div', { class: 'card__head' }, [
        el('span', { class: 'card__title', text: 'Modules' })
      ]),
      el('div', { class: 'row' }, MODULE_KEYS.map((key) =>
        badge(MODULE_LABEL[key], modules[key] === true || modules[key] === 'true'
          ? 'ok' : 'neutral')))
    ]),
    el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn btn--sm', text: 'Validity badhaiye',
                     onClick: () => extendDialog(t, refresh) }),
      el('button', { class: 'btn btn--sm', text: 'Modules',
                     onClick: () => modulesDialog(t, refresh) }),
      el('button', { class: 'btn btn--sm', text: 'Credits',
                     onClick: () => creditsDialog(t, refresh) }),
      el('button', { class: 'btn btn--sm', text: 'Status badliye',
                     onClick: () => statusDialog(t, refresh) }),
      el('button', { class: 'btn btn--sm', text: 'Backup lijiye',
                     onClick: () => backupTenant(t) }),
      el('button', { class: 'btn btn--sm btn--primary', text: 'Support View kholiye',
                     onClick: () => supportView(t, dialog) })
    ]),
    el('p', { class: 'faint mt-3',
              text: 'Support View read-only hai: wajah likhni padegi, audit log mein entry '
                  + 'jayegi, aur andar se kuch badla nahi ja sakta.' })
  );

  async function refresh() {
    dialog.close(true);
    if (onChange) onChange();
    tenantSheet(tenantId, onChange);
  }

  function mini(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', style: 'font-size:1.15rem', text: value })
    ]);
  }
}

function extendDialog(t, onDone) {
  const days = input({ type: 'number', class: 'input input--num input--big', value: '30' });
  modal({
    title: `Validity badhaiye \u00B7 ${t.business_name}`, width: '400px',
    body: el('div', {}, [field('Kitne din', days)]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Badhaiye', class: 'btn--primary', onClick: async (close) => {
          try {
            await api.request('admin_tenant_extend', {
              tenant_id: t.tenant_id, days: Number(days.value) || 0
            });
            toastOk('Validity badh gayi.');
            close(true); onDone();
          } catch (err) { toastErr(err.message); }
        } }
    ]
  });
}

function modulesDialog(t, onDone) {
  const boxes = {};
  const current = t.modules || {};
  const rows = MODULE_KEYS.map((key) => {
    const cb = el('input', { type: 'checkbox' });
    cb.checked = current[key] === true || current[key] === 'true';
    boxes[key] = cb;
    return el('label', { class: 'check' }, [cb, el('span', { text: MODULE_LABEL[key] })]);
  });
  const reason = input({ placeholder: 'Wajah (audit ke liye)' });

  modal({
    title: `Modules \u00B7 ${t.business_name}`, width: '440px',
    body: el('div', {}, [...rows, el('div', { class: 'mt-3' }, [field('Reason', reason)])]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Save', class: 'btn--primary', onClick: async (close) => {
          if (reason.value.trim().length < 3) { toastErr('Wajah likhiye.'); return; }
          const modules = {};
          for (const key of MODULE_KEYS) modules[key] = boxes[key].checked;
          try {
            await api.request('admin_tenant_modules', {
              tenant_id: t.tenant_id, modules, reason: reason.value.trim()
            });
            toastOk('Modules update ho gaye.');
            close(true); onDone();
          } catch (err) { toastErr(err.message); }
        } }
    ]
  });
}

function creditsDialog(t, onDone) {
  const bills = input({ type: 'number', class: 'input input--num',
                        value: String(t.bill_credits || 0) });
  const wa = input({ type: 'number', class: 'input input--num',
                     value: String(t.wa_credits || 0) });
  modal({
    title: `Credits \u00B7 ${t.business_name}`, width: '440px',
    body: el('div', {}, [
      field('Bill credits', bills, { hint: '-1 = unlimited' }),
      field('WhatsApp credits', wa)
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Save', class: 'btn--primary', onClick: async (close) => {
          try {
            await api.request('admin_tenant_credits', {
              tenant_id: t.tenant_id,
              bill_credits: Number(bills.value) || 0,
              wa_credits: Number(wa.value) || 0
            });
            toastOk('Credits update ho gaye.');
            close(true); onDone();
          } catch (err) { toastErr(err.message); }
        } }
    ]
  });
}

function statusDialog(t, onDone) {
  const status = select([
    { value: 'TRIAL', label: 'Trial' },
    { value: 'ACTIVE', label: 'Active' },
    { value: 'EXPIRED', label: 'Expired' },
    { value: 'SUSPENDED', label: 'Suspended' }
  ], { value: t.status });
  modal({
    title: `Status \u00B7 ${t.business_name}`, width: '400px',
    body: el('div', {}, [
      field('Status', status),
      el('p', { class: 'faint',
                text: 'Suspend karne par writes band ho jaate hain, lekin data padhna aur '
                    + 'export karna chalu rehta hai.' })
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Badliye', class: 'btn--primary', onClick: async (close) => {
          try {
            await api.request('admin_tenant_status', {
              tenant_id: t.tenant_id, status: status.value
            });
            toastOk('Status badal gaya.');
            close(true); onDone();
          } catch (err) { toastErr(err.message); }
        } }
    ]
  });
}

async function backupTenant(t) {
  const reason = 'Super Admin ne manual backup liya';
  try {
    const data = await api.request('admin_backup', { tenant_id: t.tenant_id, reason });
    toastOk(data && data.file_name ? `Backup: ${data.file_name}` : 'Backup ban gaya.');
  } catch (err) { toastErr(err.message); }
}

function supportView(t, parentDialog) {
  const reason = textarea({ rows: '3',
    placeholder: 'Jaise: owner ne ticket #12 mein GST mismatch bataya hai' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: 'Support View kholiye', width: '520px',
    body: el('div', {}, [
      error,
      el('div', { class: 'banner banner--warn' }, [
        el('span', { class: 'banner__text',
                     text: 'Ye read-only access hai. Aap kuch badal nahi payenge, '
                         + 'aur ye entry business ke audit log mein dikhegi.' })
      ]),
      field('Wajah (zaroori)', reason)
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Kholiye', class: 'btn--primary', onClick: async (close) => {
          if (reason.value.trim().length < 5) {
            showErr(error, 'Thodi detail mein wajah likhiye.'); return;
          }
          try {
            const data = await api.request('admin_support_view', {
              tenant_id: t.tenant_id, reason: reason.value.trim()
            });
            setSession({
              session_token: data.session_token || store.state.session_token,
              user: data.user || store.user,
              tenant: data.tenant || t,
              access: data.access || null,
              is_super_admin: true,
              landing: 'DASHBOARD'
            });
            toastWarn(`Support View: ${t.business_name} (read-only)`);
            close(true);
            if (parentDialog) parentDialog.close(true);
            go('DASHBOARD');
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

/* ======================================================================
 * Create tenant
 * ==================================================================== */

function tenantCreateDialog(onDone) {
  const businessName = input({});
  const businessType = select(BUSINESS_TYPE_OPTIONS, { value: 'RETAIL' });
  const ownerName = input({});
  const email = input({ type: 'email' });
  const mobile = input({ type: 'tel' });
  const password = input({ type: 'password', placeholder: 'Owner ka pehla password' });
  const stateCode = select([{ value: '', label: 'State' }].concat(STATE_OPTIONS));
  const city = input({});
  const pincode = input({});
  const gstin = input({ style: 'text-transform:uppercase' });
  const address = input({});
  const reason = input({ placeholder: 'Wajah (audit ke liye)' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: 'Naya business banaiye', width: '680px',
    body: el('div', {}, [
      error,
      field('Business naam', businessName),
      el('div', { class: 'field-row' }, [
        field('Type', businessType), field('Owner naam', ownerName)
      ]),
      el('div', { class: 'field-row' }, [field('Email', email), field('Mobile', mobile)]),
      field('Pehla password', password),
      el('div', { class: 'field-row' }, [
        field('State', stateCode), field('City', city), field('Pincode', pincode)
      ]),
      el('div', { class: 'field-row' }, [field('GSTIN', gstin), field('Address', address)]),
      field('Reason', reason)
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Banaiye', class: 'btn--primary', onClick: async (close) => {
          const mob = normalizeMobile(mobile.value);
          if (!businessName.value.trim()) { showErr(error, 'Business naam daaliye.'); return; }
          if (!email.value.trim()) { showErr(error, 'Email daaliye.'); return; }
          if (password.value.length < 8) { showErr(error, 'Password 8+ characters ka ho.'); return; }
          if (!mob) { showErr(error, 'Mobile sahi nahi lag raha.'); return; }
          if (!stateCode.value) { showErr(error, 'State chuniye.'); return; }
          try {
            await api.request('admin_tenant_create', {
              business_name: businessName.value.trim(),
              business_type: businessType.value,
              owner_name: ownerName.value.trim(),
              email: email.value.trim().toLowerCase(),
              mobile: mob, password: password.value,
              state_code: stateCode.value, city: city.value.trim(),
              pincode: pincode.value.trim(), gstin: gstin.value.trim().toUpperCase(),
              address: address.value.trim(), reason: reason.value.trim()
            });
            toastOk('Business ban gaya.');
            close(true); onDone();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

/* ======================================================================
 * Tokens
 * ==================================================================== */

function tokenGenerateDialog(onDone) {
  const type = select([
    { value: 'PLAN', label: 'Plan token (validity deta hai)' },
    { value: 'BILL_CREDIT', label: 'Bill credits' },
    { value: 'WA_CREDIT', label: 'WhatsApp credits' },
    { value: 'DAYS', label: 'Extra din' }
  ]);
  const planCode = input({ placeholder: 'Jaise PRO_YEARLY' });
  const value = input({ type: 'number', class: 'input input--num', value: '' });
  const count = input({ type: 'number', class: 'input input--num', value: '10' });
  const shelfDays = input({ type: 'number', class: 'input input--num', value: '365' });
  const notes = input({});
  const reason = input({ placeholder: 'Wajah' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: 'Tokens banaiye', width: '560px',
    body: el('div', {}, [
      error,
      field('Token type', type),
      el('div', { class: 'field-row' }, [
        field('Plan code', planCode, { hint: 'Sirf PLAN type ke liye' }),
        field('Value', value, { hint: 'Credits ya din ki ginti' })
      ]),
      el('div', { class: 'field-row' }, [
        field('Kitne tokens', count), field('Shelf life (din)', shelfDays)
      ]),
      el('div', { class: 'field-row' }, [field('Note', notes), field('Reason', reason)])
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Banaiye', class: 'btn--primary', onClick: async (close) => {
          try {
            const data = await api.request('admin_tokens_generate', {
              token_type: type.value, plan_code: planCode.value.trim().toUpperCase(),
              value_num: Number(value.value) || 0,
              count: Number(count.value) || 1,
              shelf_days: Number(shelfDays.value) || 365,
              notes: notes.value.trim(), reason: reason.value.trim()
            });
            const tokens = list(data, 'tokens');
            close(true);
            onDone();
            showGenerated(tokens, data.batch_id);
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

function showGenerated(tokens, batchId) {
  const codes = tokens.map((t) => t.token_code || t).join('\n');
  modal({
    title: `${tokens.length} tokens ban gaye`, width: '480px',
    body: el('div', {}, [
      batchId ? el('p', { class: 'faint mb-3', text: `Batch: ${batchId}` }) : null,
      el('textarea', { class: 'input input--area mono', rows: '10', readonly: true },
         codes),
      el('div', { class: 'btn-row mt-3' }, [
        el('button', { class: 'btn btn--sm', text: 'Copy',
                       onClick: async () => { await copyText(codes); toastOk('Copy ho gaya.'); } }),
        el('button', { class: 'btn btn--sm',
                       onClick: () => download(`tokens-${batchId || todayStr()}.txt`,
                                               codes, 'text/plain') },
           [icon('download', 15), 'Download'])
      ])
    ])
  });
}

function tokenDialog(t, onDone) {
  const tenantId = input({ placeholder: 'TNT-10001', value: t.tenant_id || '' });
  const actions = [{ label: 'Band', class: 'btn--ghost' }];

  if (String(t.status) !== 'USED' && String(t.status) !== 'REVOKED') {
    actions.push({
      label: 'Assign kijiye', class: 'btn--primary',
      onClick: async (close) => {
        if (!tenantId.value.trim()) { toastErr('Tenant ID daaliye.'); return; }
        try {
          await api.request('admin_token_assign', {
            token_code: t.token_code, tenant_id: tenantId.value.trim()
          });
          toastOk('Token assign ho gaya.');
          close(true); onDone();
        } catch (err) { toastErr(err.message); }
      }
    });
    actions.push({
      label: 'Revoke', class: 'btn--danger',
      onClick: async (close) => {
        if (!(await confirmBox('Ye token revoke kar dein?', { danger: true }))) return;
        try {
          await api.request('admin_token_revoke', { token_code: t.token_code });
          toastOk('Token revoke ho gaya.');
          close(true); onDone();
        } catch (err) { toastErr(err.message); }
      }
    });
  }

  modal({
    title: t.token_code, width: '460px',
    body: el('div', {}, [
      el('p', { class: 'faint mb-3',
                text: `${t.token_type || ''} \u00B7 ${t.plan_code || ''} \u00B7 ${t.status || ''}` }),
      field('Business ko assign kijiye', tenantId),
      el('div', { class: 'btn-row mt-3' }, [
        el('button', { class: 'btn btn--sm', text: 'Token copy',
                       onClick: async () => { await copyText(t.token_code); toastOk('Copy.'); } })
      ])
    ]),
    actions
  });
}

/* ======================================================================
 * Plans & tickets
 * ==================================================================== */

function planDialog(existing, onDone) {
  const p = existing || {};
  const code = input({ value: p.plan_code || '', style: 'text-transform:uppercase' });
  const name = input({ value: p.plan_name || '' });
  const price = input({ type: 'number', step: '0.01', class: 'input input--num',
                        value: p.price_inr || '' });
  const days = input({ type: 'number', class: 'input input--num', value: p.duration_days || '365' });
  const billCredits = input({ type: 'number', class: 'input input--num',
                              value: p.bill_credits !== undefined ? p.bill_credits : '-1' });
  const waCredits = input({ type: 'number', class: 'input input--num', value: p.wa_credits || '0' });
  const sortOrder = input({ type: 'number', class: 'input input--num', value: p.sort_order || '0' });
  const features = textarea({ value: typeof p.features === 'string' ? p.features
    : JSON.stringify(p.features || [], null, 0), rows: '2' });
  const isActive = el('input', { type: 'checkbox' });
  isActive.checked = !(p.is_active === false || p.is_active === 'false');
  const reason = input({ placeholder: 'Wajah' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  const currentModules = typeof p.modules === 'string'
    ? (() => { try { return JSON.parse(p.modules); } catch (e) { return {}; } })()
    : (p.modules || {});
  const boxes = {};
  const moduleRows = MODULE_KEYS.map((key) => {
    const cb = el('input', { type: 'checkbox' });
    cb.checked = currentModules[key] === true || currentModules[key] === 'true';
    boxes[key] = cb;
    return el('label', { class: 'check' }, [cb, el('span', { text: MODULE_LABEL[key] })]);
  });

  modal({
    title: existing ? 'Plan edit' : 'Naya plan', width: '640px',
    body: el('div', {}, [
      error,
      el('div', { class: 'field-row' }, [field('Code', code), field('Naam', name)]),
      el('div', { class: 'field-row' }, [
        field('Price', price), field('Validity (din)', days), field('Sort order', sortOrder)
      ]),
      el('div', { class: 'field-row' }, [
        field('Bill credits', billCredits, { hint: '-1 = unlimited' }),
        field('WhatsApp credits', waCredits)
      ]),
      el('p', { class: 'field__label mt-3', text: 'Modules' }),
      ...moduleRows,
      field('Features (JSON array)', features),
      el('label', { class: 'check' }, [isActive, el('span', { text: 'Plan chalu hai' })]),
      field('Reason', reason)
    ]),
    actions: [
      { label: 'Cancel', class: 'btn--ghost' },
      { label: 'Save', class: 'btn--primary', onClick: async (close) => {
          if (!code.value.trim()) { showErr(error, 'Plan code daaliye.'); return; }
          let parsedFeatures;
          try { parsedFeatures = JSON.parse(features.value || '[]'); }
          catch (e) { showErr(error, 'Features JSON theek nahi hai.'); return; }
          const modules = {};
          for (const key of MODULE_KEYS) modules[key] = boxes[key].checked;
          try {
            await api.request('admin_plan_save', {
              plan_code: code.value.trim().toUpperCase(),
              plan_name: name.value.trim(),
              price_inr: Number(price.value) || 0,
              duration_days: Number(days.value) || 0,
              bill_credits: Number(billCredits.value),
              wa_credits: Number(waCredits.value) || 0,
              sort_order: Number(sortOrder.value) || 0,
              modules, features: parsedFeatures,
              is_active: isActive.checked,
              reason: reason.value.trim()
            });
            toastOk('Plan save ho gaya.');
            close(true); onDone();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

function ticketReplyDialog(t, onDone) {
  const reply = textarea({ rows: '5', value: t.reply || '' });
  const status = select([
    { value: 'OPEN', label: 'Open' },
    { value: 'IN_PROGRESS', label: 'Chal raha hai' },
    { value: 'CLOSED', label: 'Closed' }
  ], { value: t.status || 'OPEN' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: t.subject, width: '620px',
    body: el('div', {}, [
      error,
      el('p', { class: 'faint mb-3',
                text: `${t.tenant_id} \u00B7 ${t.category || ''} \u00B7 ${t.priority || ''}` }),
      el('div', { class: 'card mb-3' }, [
        el('p', { style: 'white-space:pre-wrap', text: t.message || '' })
      ]),
      field('Jawab', reply), field('Status', status)
    ]),
    actions: [
      { label: 'Band', class: 'btn--ghost' },
      { label: 'Bhejiye', class: 'btn--primary', onClick: async (close) => {
          if (!reply.value.trim()) { showErr(error, 'Jawab likhiye.'); return; }
          try {
            await api.request('admin_ticket_reply', {
              ticket_id: t.ticket_id, reply: reply.value.trim(), status: status.value
            });
            toastOk('Jawab bhej diya gaya.');
            close(true); onDone();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

/* ======================================================================
 * Register
 * ==================================================================== */

export function install() {
  registerView('ADMIN', {
    title: 'Super Admin', subtitle: 'Platform console',
    guard: 'admin_overview', render: renderAdmin
  });
}

export default { install };
