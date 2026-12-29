/*************************************************************************
 * TX360 - admin.js
 * -----------------------------------------------------------------------
 * Super Admin console: tenants, plans, tokens, ledger, tickets, audit,
 * aur read-only Support View.
 *
 * Support View ka niyam: wajah likhna zaroori hai, audit log mein entry
 * jaati hai, aur andar jaa kar bhi kuch badla nahi ja sakta. Password to
 * kabhi dikhte hi nahi - server sirf hash rakhta hai.
 *************************************************************************/

import { api } from './api.js';
import { t as tr } from './i18n.js';
import { registerView, go, changeShop } from './app.js';
import { drawShopData } from './shopdata.js';
import { store, holdConsole } from './store.js';
import {
  appendAll, el, clear, input, select, textarea, field, table, money, badge, toastOk,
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

/* Every module the backend knows about. Not only for the tick boxes:
   saving rebuilds the whole modules object from this list, so a key
   missing here is switched off for that shop on the next save, whatever
   they had paid for. verify/check-modules.mjs holds it to the backend. */
export const MODULE_KEYS = ['retail', 'dining', 'order_taking', 'parking', 'bus',
                            'whatsapp_api', 'claude_reports'];
const MODULE_LABEL = {
  retail: 'Retail POS', dining: 'Dining / KOT', parking: tr('Parking'),
  order_taking: tr('Order taking'), bus: tr('Bus ticketing'),
  whatsapp_api: 'WhatsApp Cloud API',
  claude_reports: 'Claude AI reports'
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
    ['leads', tr('Demo leads')],
    ['tenants', 'Businesses'],
    ['shop', tr('Shop data')],
    ['tokens', 'Tokens'],
    ['plans', tr('Plans')],
    ['modules', tr('Modules & pricing')],
    ['orders', tr('Add-on orders')],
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
      else if (tab === 'leads') await drawLeads();
      else if (tab === 'tenants') await drawTenants();
      else if (tab === 'shop') await drawShopData(body, { tenantId: params.tenant || '', enterShop });
      else if (tab === 'tokens') await drawTokens();
      else if (tab === 'plans') await drawPlans();
      else if (tab === 'modules') await drawModules();
      else if (tab === 'orders') await drawOrders();
      else if (tab === 'ledger') await drawLedger();
      else if (tab === 'tickets') await drawTickets();
      else await drawAudit();
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load.'), err.message));
    }
  }

  /* ---- Overview ---- */
  async function drawOverview() {
    const data = await api.request('admin_overview', {});
    const t = data.counts || {};
    const newest = list(data, 'recent_signups')
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, 10);
    const ending = list(data, 'expiring_soon').sort((a, b) => Number(a.days_left) - Number(b.days_left));
    const ended = list(data, 'lapsed_lately')
      .sort((a, b) => String(b.valid_until || '').localeCompare(String(a.valid_until || '')));

    appendAll(clear(body), [
      el('div', { class: 'grid grid--stats mb-3' }, [
        tile(tr('Businesses'), t.total || 0),
        tile(tr('On trial'), t.trial || 0),
        tile(tr('Active (paid)'), t.active || 0),
        tile(tr('Ending in 7 days'), t.expiring_7d || 0),
        tile(tr('Expired'), t.expired || 0),
        tile(tr('Suspended'), t.suspended || 0)
      ]),
      ending.length || ended.length ? el('div', { class: 'card mb-3' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('Renewals to follow up') })
        ]),
        el('p', { class: 'muted mb-3',
                  text: tr('Each owner gets an email 7, 3 and 1 days before, on the last day, and 1, 7 and 15 days after. A WhatsApp from you is one tap here.') }),
        table([
          { label: tr('Business'), get: (x) => x.business_name, class: 'is-strong' },
          { label: tr('Plan'), get: (x) => x.plan_code },
          { label: tr('Valid till'), get: (x) => fmtDate(x.valid_until) },
          { label: tr('Status'), get: (x) => (x.can_write === false ? badge(tr('Ended'), 'err')
            : badge(Number(x.days_left) <= 0 ? tr('Ends today') : tr('{n} days left', { n: x.days_left }), 'warn')) },
          { label: '', align: 'right', get: (x) => renewalChat(x) }
        ], ending.concat(ended), { rowClick: (x) => tenantSheet(x.tenant_id, draw) })
      ]) : null,
      newest.length ? el('div', { class: 'card' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('New businesses') })
        ]),
        table([
          { label: tr('Business'), get: (x) => x.business_name, class: 'is-strong' },
          { label: tr('ID'), get: (x) => x.tenant_id },
          { label: tr('Type'), get: (x) => x.business_type },
          { label: tr('Status'), get: (x) => statusBadge(x.status) },
          { label: tr('Created'), get: (x) => fmtDate(x.created_at) }
        ], newest, { rowClick: (x) => tenantSheet(x.tenant_id, draw) })
      ]) : null
    ]);
  }

  /* The message is ready to send and says what an owner wants to know
     first: when it stops, and that nothing is lost. */
  function renewalChat(x) {
    const ten = normalizeMobile(x.owner_mobile);
    const digits = String(ten || '').replace(/\D/g, '');
    if (!digits) return el('span', { class: 'faint', text: tr('No number') });
    const to = digits.length === 10 ? '91' + digits : digits;
    const name = String(x.owner_name || '').trim();
    const day = fmtDate(x.valid_until);
    const text = 'Namaste' + (name ? ' ' + name + ' ji' : '') + ',\n'
      + (x.can_write === false
        ? `Aapki shop "${x.business_name}" ka TX360 plan ${day} ko khatam ho gaya hai. Naye bill abhi ruke hue hain.`
        : `Aapki shop "${x.business_name}" ka TX360 plan ${day} ko khatam ho raha hai.`)
      + '\nAapka poora data safe hai. Renew karne ke liye app mein Settings > Plan & modules > Pay now dabaiye:\n'
      + 'https://tx360.thermoxsolutions.in/#/settings?section=plan';
    return el('a', { class: 'btn btn--sm', target: '_blank', rel: 'noopener',
                     href: `https://wa.me/${to}?text=${encodeURIComponent(text)}`, text: 'WhatsApp',
                     onClick: (e) => e.stopPropagation() });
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
    const search = input({ placeholder: tr('Business name, ID or email') });
    const filter = select([
      { value: '', label: tr('All') },
      { value: 'TRIAL', label: tr('Trial') },
      { value: 'ACTIVE', label: tr('Active') },
      { value: 'EXPIRED', label: tr('Expired') },
      { value: 'SUSPENDED', label: tr('Suspended') }
    ]);
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_tenants_list', {
        search: search.value.trim(), filter: filter.value
      });
      clear(out).appendChild(table([
        { label: tr('Business'), get: (x) => x.business_name, class: 'is-strong' },
        { label: tr('ID'), get: (x) => x.tenant_id },
        { label: tr('Type'), get: (x) => x.business_type },
        { label: tr('Owner'), get: (x) => x.owner_email },
        { label: tr('Plan'), get: (x) => x.plan_code || 'TRIAL' },
        { label: tr('Status'), get: (x) => statusBadge(x.status) },
        { label: tr('Days left'), get: (x) => x.days_left !== undefined ? x.days_left : '\u2014',
          align: 'right' },
        { label: tr('Created'), get: (x) => fmtDate(x.created_at) }
      ], list(data, 'tenants'), {
        empty: tr('No businesses found.'),
        rowClick: (x) => tenantSheet(x.tenant_id, run)
      }));
    }

    search.addEventListener('input', debounce(run, 280));
    filter.addEventListener('change', run);

    appendAll(clear(body), [
      el('div', { class: 'card' }, [
        el('div', { class: 'row' }, [
          el('div', { style: 'flex:1 1 280px' }, [field(tr('Search'), search)]),
          el('div', { style: 'flex:0 1 200px' }, [field(tr('Status'), filter)]),
          el('button', { class: 'btn btn--primary', onClick: () => tenantCreateDialog(run) },
             [icon('plus', 15), tr('New business')])
        ])
      ]), out]);
    await run();
  }

  /* ---- Tokens ---- */
  async function drawTokens() {
    const status = select([
      { value: '', label: tr('All') },
      { value: 'ACTIVE', label: tr('Unused') },
      { value: 'REDEEMED', label: tr('Used') },
      { value: 'EXPIRED', label: tr('Expired') },
      { value: 'REVOKED', label: tr('Revoked') }
    ]);
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_tokens_list',
                                     { status: status.value, limit: 300 });
      const tokens = list(data, 'tokens');
      clear(out).appendChild(table([
        { label: tr('Token'), get: (t) => el('span', { class: 'mono', text: t.token_code }),
          class: 'is-strong' },
        { label: tr('Type'), get: (t) => badge(t.token_type || '', 'info') },
        { label: tr('Plan'), get: (t) => t.plan_code || '\u2014' },
        { label: tr('Value'), get: (t) => t.value_num || '\u2014', align: 'right' },
        { label: tr('Status'), get: (t) => badge(t.status || '',
            String(t.status) === 'REDEEMED' ? 'ok'
              : (String(t.status) === 'REVOKED' ? 'err' : 'warn')) },
        { label: tr('Business'), get: (t) => t.redeemed_by_tenant || '\u2014' },
        { label: tr('Batch'), get: (t) => t.batch_id || '\u2014' },
        { label: tr('Created'), get: (t) => fmtDate(t.created_at) }
      ], tokens, {
        empty: tr('No tokens.'),
        rowClick: (t) => tokenDialog(t, run)
      }));
    }

    status.addEventListener('change', run);

    appendAll(clear(body), [
      el('div', { class: 'card' }, [
        el('div', { class: 'row' }, [
          el('div', { style: 'flex:0 1 220px' }, [field(tr('Status'), status)]),
          el('button', { class: 'btn btn--primary', onClick: () => tokenGenerateDialog(run) },
             [icon('plus', 15), tr('Generate tokens')])
        ])
      ]), out]);
    await run();
  }

  /* ---- Plans ---- */
  async function drawPlans() {
    const data = await api.request('admin_plans_list', {});
    appendAll(clear(body), [
      el('div', { class: 'row mb-3', style: 'justify-content:flex-end' }, [
        el('button', { class: 'btn btn--primary btn--sm', onClick: () => planDialog(null, draw) },
           [icon('plus', 15), 'Naya plan'])
      ]),
      table([
        { label: tr('Code'), get: (p) => p.plan_code, class: 'is-strong' },
        { label: tr('Name'), get: (p) => p.plan_name },
        { label: tr('Price'), get: (p) => money(p.price_inr), align: 'right' },
        { label: tr('Days'), get: (p) => p.duration_days, align: 'right' },
        { label: tr('Bills'), get: (p) => Number(p.bill_credits) < 0 ? 'Unlimited' : p.bill_credits,
          align: 'right' },
        { label: tr('WhatsApp'), get: (p) => p.wa_credits, align: 'right' },
        { label: tr('Active'), get: (p) => badge(
            p.is_active === false || p.is_active === 'false' ? 'Off' : 'On',
            p.is_active === false || p.is_active === 'false' ? 'err' : 'ok') }
      ], list(data, 'plans'), { rowClick: (p) => planDialog(p, draw) })
    ]);
  }

  /* ---- Module catalogue + pricing rules ---- */
  async function drawModules() {
    const data = await api.request('admin_modules_list', {});
    const rules = data.rules || {};

    appendAll(clear(body), [
      el('div', { class: 'row mb-3', style: 'justify-content:space-between' }, [
        el('h3', { text: tr('Module catalogue') }),
        el('div', { class: 'btn-row' }, [
          el('button', { class: 'btn btn--sm', text: tr('Pricing rules'),
                         onClick: () => pricingDialog(rules, draw) }),
          el('button', { class: 'btn btn--sm btn--primary',
                         onClick: () => moduleDialog(null, draw) },
             [icon('plus', 15), tr('New module')])
        ])
      ]),
      el('p', { class: 'faint mb-3',
                text: tr('Prices here are what a customer sees at signup. '
                       + 'Changing one takes effect on the very next quote.') }),
      table([
        { label: tr('Module'), get: (m) => m.module_name, class: 'is-strong' },
        { label: tr('Key'), get: (m) => el('span', { class: 'mono', text: m.module_key }) },
        { label: tr('Kind'), get: (m) => badge(m.is_addon ? tr('Add-on') : tr('Core'),
                                               m.is_addon ? 'info' : 'neutral') },
        { label: tr('Monthly'), get: (m) => money(m.price_monthly), align: 'right' },
        { label: tr('Yearly'), get: (m) => money(m.price_yearly), align: 'right' },
        { label: tr('Per month if yearly'),
          get: (m) => money(Math.round(m.price_yearly / 12 * 100) / 100), align: 'right' },
        { label: tr('Active'), get: (m) => badge(m.is_active ? tr('On') : tr('Off'),
                                                 m.is_active ? 'ok' : 'err') }
      ], data.modules, { rowClick: (m) => moduleDialog(m, draw) }),
      el('div', { class: 'card mt-4' }, [
        el('div', { class: 'card__head' }, [
          el('span', { class: 'card__title', text: tr('Current pricing rules') })
        ]),
        table([
          { label: tr('Modules chosen'), get: (r) => tr('{n} or more', { n: r.min_modules }) },
          { label: tr('Discount'), get: (r) => `${r.pct}%`, align: 'right' }
        ], rules.bundle_discounts || [], { empty: tr('No bundle discounts.') }),
        el('p', { class: 'faint mt-3',
                  text: tr('GST {pct}% is added on top of every quote.',
                           { pct: rules.gst_pct }) })
      ])
    ]);
  }

  /* ---- Add-on orders ---- */
  async function drawOrders() {
    const status = select([
      { value: 'PENDING', label: tr('Pending') },
      { value: '', label: tr('All') },
      { value: 'APPROVED', label: tr('Approved') },
      { value: 'REJECTED', label: tr('Rejected') }
    ], { value: 'PENDING' });
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_orders_list', { status: status.value });
      clear(out).appendChild(table([
        { label: tr('Order'), get: (o) => o.order_id, class: 'is-strong' },
        { label: tr('Business'), get: (o) => o.tenant_id },
        { label: tr('Modules'), get: (o) => (o.modules || []).join(', ') },
        { label: tr('Cycle'), get: (o) => o.billing_cycle },
        { label: tr('Total'), get: (o) => o.total_display || money(o.total), align: 'right' },
        { label: tr('Status'), get: (o) => badge(o.status,
            o.status === 'APPROVED' ? 'ok' : (o.status === 'REJECTED' ? 'err' : 'warn')) },
        { label: tr('Created'), get: (o) => fmtDateTime(o.created_at) }
      ], data.orders, {
        empty: tr('No orders.'),
        rowClick: (o) => orderDialog(o, run)
      }));
    }

    status.addEventListener('change', run);
    appendAll(clear(body), [
      el('div', { class: 'card' }, [field(tr('Status'), status)]),
      el('p', { class: 'faint mt-3',
                text: tr('Approving an order turns the modules on and extends validity. '
                       + 'Nothing is charged by this app, so approve only what is paid for.') }),
      out]);
    await run();
  }

  /* ---- Ledger ---- */
  async function drawLedger() {
    const data = await api.request('admin_ledger_list', { limit: 300 });
    clear(body).appendChild(table([
      { label: tr('Date'), get: (r) => fmtDateTime(r.created_at) },
      { label: tr('Business'), get: (r) => r.tenant_id },
      { label: tr('Type'), get: (r) => badge(r.entry_type || r.type || '', 'info') },
      { label: tr('Plan / token'), get: (r) => r.plan_code || r.token_code || '\u2014' },
      { label: tr('Amount'), get: (r) => money(r.amount), align: 'right', class: 'is-strong' },
      { label: tr('Note'), get: (r) => r.notes || r.reason || '' }
    ], list(data, 'entries'), { empty: tr('No ledger entries.') }));
  }

  /* ---- People who printed a bill in the demo on the website ---- */
  async function drawLeads() {
    let status = 'NEW';
    const chips = el('div', { class: 'chips mb-3' });
    const out = el('div', { class: 'leads' });
    const NAMES = LEAD_STATUS();

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_leads_list', { status });
      const counts = data.counts || {};
      clear(chips);
      for (const [key, label] of NAMES.concat([['', tr('All')]])) {
        chips.appendChild(el('button', {
          class: `chip${status === key ? ' is-on' : ''}`, type: 'button',
          text: `${label} (${counts[key || 'ALL'] || 0})`,
          onClick: () => { status = key; run(); }
        }));
      }
      const leads = list(data, 'leads');
      clear(out);
      if (!leads.length) {
        out.appendChild(emptyState(tr('Nobody here yet'),
          tr('When somebody prints a bill in the demo on your website, their number comes here and to your email.')));
        return;
      }
      leads.forEach((lead) => out.appendChild(leadCard(lead, run)));
    }
    appendAll(clear(body), [chips, out]);
    await run();
  }

  /* ---- Tickets ---- */
  async function drawTickets() {
    const status = select([
      { value: '', label: tr('All') },
      { value: 'OPEN', label: tr('Open') },
      { value: 'CLOSED', label: tr('Closed') }
    ]);
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_tickets_list', { status: status.value });
      clear(out).appendChild(table([
        { label: tr('Ticket'), get: (t) => t.ticket_id, class: 'is-strong' },
        { label: tr('Business'), get: (t) => t.tenant_id },
        { label: tr('Subject'), get: (t) => t.subject },
        { label: tr('Priority'), get: (t) => badge(t.priority || 'NORMAL',
            String(t.priority) === 'HIGH' ? 'err' : 'neutral') },
        { label: tr('Status'), get: (t) => badge(t.status || 'OPEN',
            String(t.status) === 'CLOSED' ? 'ok' : 'warn') },
        { label: tr('Received'), get: (t) => fmtDateTime(t.created_at) }
      ], list(data, 'tickets'), {
        empty: tr('No tickets.'),
        rowClick: (t) => ticketReplyDialog(t, run)
      }));
    }

    status.addEventListener('change', run);
    appendAll(clear(body), [el('div', { class: 'card' }, [field(tr('Status'), status)]), out]);
    await run();
  }

  /* ---- Audit ---- */
  async function drawAudit() {
    const tenantId = input({ placeholder: tr('Tenant ID (blank = all)') });
    const action = input({ placeholder: tr('Action (blank = all)') });
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('admin_audit_logs', {
        tenant_id: tenantId.value.trim(), action: action.value.trim(), limit: 300
      });
      clear(out).appendChild(table([
        { label: tr('Time'), get: (r) => fmtDateTime(r.created_at) },
        { label: tr('Business'), get: (r) => r.tenant_id || '\u2014' },
        { label: tr('Actor'), get: (r) => r.actor_email || r.user_id || '\u2014' },
        { label: tr('Action'), get: (r) => r.action },
        { label: tr('Entity'), get: (r) => `${r.entity || ''} ${r.entity_id || ''}`.trim() },
        { label: tr('Reason'), get: (r) => r.reason || r.new_value || '' }
      ], list(data, 'logs'), { empty: tr('No audit entries.') }));
    }

    [tenantId, action].forEach((n) => n.addEventListener('input', debounce(run, 320)));
    appendAll(clear(body), [
      el('div', { class: 'card' }, [
        el('div', { class: 'field-row' }, [
          field(tr('Tenant ID'), tenantId), field(tr('Action'), action)
        ])
      ]), out]);
    await run();
  }

  drawTabs();
  appendAll(clear(mount), [tabsRow, body]);
  await draw();
}

/* ======================================================================
 * Tenant sheet
 * ==================================================================== */

async function tenantSheet(tenantId, onChange) {
  const body = el('div', {}, [spinner()]);
  const dialog = modal({ title: tr('Business'), body, width: '820px' });

  let data;
  try {
    data = await api.request('admin_tenant_get', { tenant_id: tenantId });
  } catch (err) {
    clear(body).appendChild(emptyState(tr('Could not load.'), err.message));
    return;
  }

  const t = data.tenant || data;
  const stats = data.stats || {};
  const modules = t.modules || {};

  appendAll(clear(body), [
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
      mini(tr('Plan'), t.plan_code || 'TRIAL'),
      mini(tr('Days left'), String(data.days_left !== undefined ? data.days_left : '\u2014')),
      mini(tr('Bills'), String(stats.bills || 0)),
      mini(tr('Staff'), String(stats.users || 0)),
      mini(tr('Bill credits'), Number(t.bill_credits) < 0 ? 'Unlimited' : String(t.bill_credits || 0)),
      mini('WA credits', String(t.wa_credits || 0))
    ]),
    el('div', { class: 'card mb-3' }, [
      el('div', { class: 'card__head' }, [
        el('span', { class: 'card__title', text: tr('Modules') })
      ]),
      el('div', { class: 'row' }, MODULE_KEYS.map((key) =>
        badge(MODULE_LABEL[key], modules[key] === true || modules[key] === 'true'
          ? 'ok' : 'neutral')))
    ]),
    el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn btn--sm', text: tr('Extend validity'),
                     onClick: () => extendDialog(t, refresh) }),
      el('button', { class: 'btn btn--sm', text: tr('Modules'),
                     onClick: () => modulesDialog(t, refresh) }),
      el('button', { class: 'btn btn--sm', text: tr('Credits'),
                     onClick: () => creditsDialog(t, refresh) }),
      el('button', { class: 'btn btn--sm', text: tr('Change status'),
                     onClick: () => statusDialog(t, refresh) }),
      el('button', { class: 'btn btn--sm', text: tr('Take backup'),
                     onClick: () => backupTenant(t) }),
      el('button', { class: 'btn btn--sm btn--primary', text: tr('See all its data'),
                     onClick: () => { dialog.close(true); go('ADMIN', { tab: 'shop', tenant: t.tenant_id }); } }),
      el('button', { class: 'btn btn--sm', text: tr('Open Support View'),
                     onClick: () => supportView(t, dialog) })
    ]),
    el('p', { class: 'faint mt-3',
              text: tr('Support View is read-only: you must give a reason, it is written to the audit log, and nothing can be changed from inside.') })
  ]);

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
    body: el('div', {}, [field(tr('How many days'), days)]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Extend'), class: 'btn--primary', onClick: async (close) => {
          try {
            await api.request('admin_tenant_extend', {
              tenant_id: t.tenant_id, days: Number(days.value) || 0
            });
            toastOk(tr('Validity extended.'));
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
  const reason = input({ placeholder: tr('Reason (for the audit log)') });

  modal({
    title: `Modules \u00B7 ${t.business_name}`, width: '440px',
    body: el('div', {}, [...rows, el('div', { class: 'mt-3' }, [field(tr('Reason'), reason)])]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          if (reason.value.trim().length < 3) { toastErr(tr('Please write a reason.')); return; }
          const modules = {};
          for (const key of MODULE_KEYS) modules[key] = boxes[key].checked;
          try {
            await api.request('admin_tenant_modules', {
              tenant_id: t.tenant_id, modules, reason: reason.value.trim()
            });
            toastOk(tr('Modules updated.'));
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
      field(tr('Bill credits'), bills, { hint: tr('-1 = unlimited') }),
      field(tr('WhatsApp credits'), wa)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          try {
            await api.request('admin_tenant_credits', {
              tenant_id: t.tenant_id,
              bill_credits: Number(bills.value) || 0,
              wa_credits: Number(wa.value) || 0
            });
            toastOk(tr('Credits updated.'));
            close(true); onDone();
          } catch (err) { toastErr(err.message); }
        } }
    ]
  });
}

function statusDialog(t, onDone) {
  const status = select([
    { value: 'TRIAL', label: tr('Trial') },
    { value: 'ACTIVE', label: tr('Active') },
    { value: 'EXPIRED', label: tr('Expired') },
    { value: 'SUSPENDED', label: tr('Suspended') }
  ], { value: t.status });
  modal({
    title: `Status \u00B7 ${t.business_name}`, width: '400px',
    body: el('div', {}, [
      field(tr('Status'), status),
      el('p', { class: 'faint',
                text: tr('Suspending stops writes, but reading and exporting data keeps working.') })
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Change'), class: 'btn--primary', onClick: async (close) => {
          try {
            await api.request('admin_tenant_status', {
              tenant_id: t.tenant_id, status: status.value
            });
            toastOk(tr('Status changed.'));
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
    toastOk(data && data.file_name ? `Backup: ${data.file_name}` : tr('Backup created.'));
  } catch (err) { toastErr(err.message); }
}

async function enterShop(t, reason) {
  const data = await api.request('admin_support_view', { tenant_id: t.tenant_id, reason });
  holdConsole();
  await changeShop({
    session_token: data.session_token || store.state.session_token,
    user: data.user || store.user,
    tenant: data.tenant || t,
    access: data.access || null,
    is_super_admin: true,
    landing: 'DASHBOARD'
  }, 'DASHBOARD');
  toastWarn(`Support View: ${t.business_name} (read-only)`);
}

function supportView(t, parentDialog) {
  const reason = textarea({ rows: '3',
    placeholder: tr('For example: the owner reported a GST mismatch in ticket #12') });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: tr('Open Support View'), width: '520px',
    body: el('div', {}, [
      error,
      el('div', { class: 'banner banner--warn' }, [
        el('span', { class: 'banner__text',
                     text: tr('This is read-only access. You will not be able to change anything, and this entry appears in the business\'s audit log.') })
      ]),
      field(tr('Reason (required)'), reason)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Open'), class: 'btn--primary', onClick: async (close) => {
          if (reason.value.trim().length < 5) {
            showErr(error, tr('Please give the reason in a little detail.')); return;
          }
          try {
            await enterShop(t, reason.value.trim());
            close(true);
            if (parentDialog) parentDialog.close(true);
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
  const password = input({ type: 'password', placeholder: tr('Owner\'s first password') });
  const stateCode = select([{ value: '', label: tr('State') }].concat(STATE_OPTIONS));
  const city = input({});
  const pincode = input({});
  const gstin = input({ style: 'text-transform:uppercase' });
  const address = input({});
  const reason = input({ placeholder: tr('Reason (for the audit log)') });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: tr('Create a business'), width: '680px',
    body: el('div', {}, [
      error,
      field(tr('Business name'), businessName),
      el('div', { class: 'field-row' }, [
        field(tr('Type'), businessType), field(tr('Owner name'), ownerName)
      ]),
      el('div', { class: 'field-row' }, [field(tr('Email'), email), field(tr('Mobile'), mobile)]),
      field(tr('First password'), password),
      el('div', { class: 'field-row' }, [
        field(tr('State'), stateCode), field(tr('City'), city), field(tr('Pincode'), pincode)
      ]),
      el('div', { class: 'field-row' }, [field(tr('GSTIN'), gstin), field(tr('Address'), address)]),
      field(tr('Reason'), reason)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Create'), class: 'btn--primary', onClick: async (close) => {
          const mob = normalizeMobile(mobile.value);
          if (!businessName.value.trim()) { showErr(error, 'Enter the business name.'); return; }
          if (!email.value.trim()) { showErr(error, tr('Enter an email.')); return; }
          if (password.value.length < 8) { showErr(error, tr('The password must be 8+ characters.')); return; }
          if (!mob) { showErr(error, tr('That mobile does not look right.')); return; }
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
            toastOk(tr('Business created.'));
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
    { value: 'DAYS', label: tr('Extra days') },
    { value: 'PLAN', label: tr('Plan token (grants validity)') },
    { value: 'BILL_CREDITS', label: tr('Bill credits') },
    { value: 'WA_CREDITS', label: tr('WhatsApp credits') }
  ]);
  const planCode = input({ placeholder: tr('For example PRO_Y') });
  const value = input({ type: 'number', class: 'input input--num', value: '' });
  const count = input({ type: 'number', class: 'input input--num', value: '10' });
  const shelfDays = input({ type: 'number', class: 'input input--num', value: '365' });
  const notes = input({});
  const reason = input({ placeholder: tr('Reason') });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: tr('Generate tokens'), width: '560px',
    body: el('div', {}, [
      error,
      field(tr('Token type'), type),
      el('div', { class: 'field-row' }, [
        field(tr('Plan code'), planCode, { hint: tr('Only for the PLAN type') }),
        field(tr('Value'), value, { hint: tr('Number of credits or days') })
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('How many tokens'), count), field(tr('Shelf life (days)'), shelfDays)
      ]),
      el('div', { class: 'field-row' }, [field(tr('Note'), notes), field(tr('Reason'), reason)])
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Create'), class: 'btn--primary', onClick: async (close) => {
          try {
            const data = await api.request('admin_tokens_generate', {
              token_type: type.value, plan_code: planCode.value.trim().toUpperCase(),
              value_num: Number(value.value) || 0,
              count: Number(count.value) || 1,
              shelf_days: Number(shelfDays.value) || 365,
              notes: notes.value.trim(), reason: reason.value.trim()
            });
            const tokens = list(data, 'codes');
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
    title: tr('{count} tokens created', { count: tokens.length }), width: '480px',
    body: el('div', {}, [
      batchId ? el('p', { class: 'faint mb-3', text: `Batch: ${batchId}` }) : null,
      el('textarea', { class: 'input input--area mono', rows: '10', readonly: true },
         codes),
      el('div', { class: 'btn-row mt-3' }, [
        el('button', { class: 'btn btn--sm', text: tr('Copy'),
                       onClick: async () => { await copyText(codes); toastOk(tr('Copied.')); } }),
        el('button', { class: 'btn btn--sm',
                       onClick: () => download(`tokens-${batchId || todayStr()}.txt`,
                                               codes, 'text/plain') },
           [icon('download', 15), 'Download'])
      ])
    ])
  });
}

function tokenDialog(t, onDone) {
  const tenantId = input({ placeholder: tr('TNT-10001'), value: t.redeemed_by_tenant || '' });
  const reason = input({ placeholder: tr('Reason') });
  const open = String(t.status) === 'ACTIVE';
  const actions = [{ label: tr('Close'), class: 'btn--ghost' }];

  /* The server refuses either action without a reason of five letters. */
  const why = () => {
    const text = reason.value.trim();
    if (text.length < 5) toastErr(tr('Write a reason of at least 5 letters.'));
    return text.length < 5 ? '' : text;
  };

  if (open) {
    actions.push({
      label: tr('Assign'), class: 'btn--primary',
      onClick: async (close) => {
        if (!tenantId.value.trim()) { toastErr(tr('Enter a tenant ID.')); return; }
        const text = why();
        if (!text) return;
        try {
          await api.request('admin_token_assign', {
            token_code: t.token_code, tenant_id: tenantId.value.trim(), reason: text
          });
          toastOk(tr('Token assigned.'));
          close(true); onDone();
        } catch (err) { toastErr(err.message); }
      }
    });
    actions.push({
      label: tr('Revoke'), class: 'btn--danger',
      onClick: async (close) => {
        const text = why();
        if (!text) return;
        if (!(await confirmBox(tr('Revoke this token?'), { danger: true }))) return;
        try {
          await api.request('admin_token_revoke', { token_code: t.token_code, reason: text });
          toastOk(tr('Token revoked.'));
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
      open ? field(tr('Assign to a business'), tenantId) : null,
      open ? field(tr('Reason'), reason) : null,
      el('div', { class: 'btn-row mt-3' }, [
        el('button', { class: 'btn btn--sm', text: tr('Copy token'),
                       onClick: async () => { await copyText(t.token_code); toastOk(tr('Copied.')); } })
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
  const reason = input({ placeholder: tr('Reason') });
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
      el('div', { class: 'field-row' }, [field(tr('Code'), code), field(tr('Name'), name)]),
      el('div', { class: 'field-row' }, [
        field(tr('Price'), price), field(tr('Validity (days)'), days), field(tr('Sort order'), sortOrder)
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Bill credits'), billCredits, { hint: tr('-1 = unlimited') }),
        field(tr('WhatsApp credits'), waCredits)
      ]),
      el('p', { class: 'field__label mt-3', text: tr('Modules') }),
      ...moduleRows,
      field(tr('Features (JSON array)'), features),
      el('label', { class: 'check' }, [isActive, el('span', { text: tr('Plan is active') })]),
      field(tr('Reason'), reason)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          if (!code.value.trim()) { showErr(error, 'Plan code daaliye.'); return; }
          let parsedFeatures;
          try { parsedFeatures = JSON.parse(features.value || '[]'); }
          catch (e) { showErr(error, tr('That is not valid JSON.')); return; }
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
            toastOk(tr('Plan saved.'));
            close(true); onDone();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

const LEAD_STATUS = () => [['NEW', tr('New')], ['CALLED', tr('Called')], ['SOLD', tr('Sold')],
                           ['NOT_INTERESTED', tr('Not interested')]];

/** One person who tried the demo: call them, send their bill, say how it went. */
function leadCard(lead, onChange) {
  const digits = String(lead.mobile || '').replace(/\D/g, '');
  const ten = digits.slice(-10);
  /* The copy they were promised, until it has gone out by itself. */
  const owed = !!lead.bill_text && lead.wa_status !== 'SENT' && lead.wa_status !== 'SENDING';
  const text = owed ? lead.bill_text
    : 'Hello, this is ThermoX Solutions. You tried the TX360 billing demo on our website. Can I help you with it?';
  const status = select(LEAD_STATUS().map(([value, label]) => ({ value, label })), { value: lead.status });
  const note = input({ value: lead.note || '', placeholder: tr('Note'), maxlength: '500' });

  async function save() {
    try {
      await api.request('admin_lead_update', { lead_id: lead.lead_id, status: status.value, note: note.value.trim() });
      toastOk(tr('Saved.'));
      if (status.value !== lead.status) onChange();
      lead.note = note.value.trim();
    } catch (err) { toastErr(err.message); }
  }
  status.addEventListener('change', save);
  note.addEventListener('change', save);

  const facts = [
    lead.visits > 1 ? tr('Demo opened {n} times', { n: lead.visits }) : '',
    lead.screens ? lead.screens.split(', ').map((s) => tr(s)).join(', ') : '',
    lead.bills_made ? tr('Bills made: {n}', { n: lead.bills_made }) : ''
  ].filter(Boolean).join(' · ');

  return el('div', { class: 'card lead' }, [
    el('div', { class: 'lead__head' }, [
      el('b', { class: 'lead__no', text: `${ten.slice(0, 5)} ${ten.slice(5)}` }),
      lead.asked ? badge(tr('Wants it'), 'ok') : null,
      lead.wa_status === 'SENT' ? badge(tr('Bill sent on WhatsApp'), 'neutral') : null,
      el('span', { class: 'faint', text: fmtDateTime(lead.last_at) })
    ]),
    el('p', { class: 'faint', text: facts }),
    lead.looked_at ? el('p', { class: 'faint', text: tr('Looked at: {list}', { list: lead.looked_at }) }) : null,
    String(lead.wa_status).indexOf('FAILED') === 0
      ? el('p', { class: 'faint', text: tr('WhatsApp did not take the bill: {why}', { why: lead.wa_status.slice(7) }) }) : null,
    el('div', { class: 'lead__act' }, [
      el('a', { class: 'btn btn--primary', href: `tel:+${digits}`, text: tr('Call') }),
      el('a', { class: 'btn', href: `https://wa.me/${digits}?text=${encodeURIComponent(text)}`,
                target: '_blank', rel: 'noopener', text: owed ? tr('Send the bill') : 'WhatsApp' }),
      status, note
    ])
  ]);
}

function ticketReplyDialog(t, onDone) {
  const reply = textarea({ rows: '5', value: t.reply || '' });
  const status = select([
    { value: 'OPEN', label: tr('Open') },
    { value: 'IN_PROGRESS', label: tr('In progress') },
    { value: 'CLOSED', label: tr('Closed') }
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
      field(tr('Answer'), reply), field(tr('Status'), status)
    ]),
    actions: [
      { label: tr('Disable'), class: 'btn--ghost' },
      { label: tr('Send'), class: 'btn--primary', onClick: async (close) => {
          if (!reply.value.trim()) { showErr(error, 'Jawab likhiye.'); return; }
          try {
            await api.request('admin_ticket_reply', {
              ticket_id: t.ticket_id, reply: reply.value.trim(), status: status.value
            });
            toastOk(tr('Reply sent.'));
            close(true); onDone();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}


function moduleDialog(existing, onSave) {
  const m = existing || {};
  const key = input({ value: m.module_key || '', readonly: !!existing });
  const name = input({ value: m.module_name || '' });
  const tagline = input({ value: m.tagline || '' });
  const monthly = input({ type: 'number', step: '1', class: 'input input--num',
                          value: m.price_monthly || '' });
  const yearly = input({ type: 'number', step: '1', class: 'input input--num',
                         value: m.price_yearly || '' });
  const sortOrder = input({ type: 'number', class: 'input input--num',
                            value: m.sort_order || '' });
  const features = textarea({ rows: '3',
    value: (m.features || []).join('\n'), placeholder: tr('One feature per line') });
  const isAddon = el('input', { type: 'checkbox' });
  isAddon.checked = !!m.is_addon;
  const isActive = el('input', { type: 'checkbox' });
  /* The same string-versus-boolean trap as the products list: a module
     turned off came back with is_active as the string 'false', which is
     not !== false, so the dialog opened showing it as on and saving it
     turned it back on. */
  isActive.checked = existing
    ? !(m.is_active === false || m.is_active === 'false'
        || m.is_active === 0 || m.is_active === '0')
    : true;
  const reason = input({ placeholder: tr('Reason (for the audit log)') });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: existing ? tr('Edit module') : tr('New module'), width: '620px',
    body: el('div', {}, [
      error,
      el('div', { class: 'field-row' }, [
        field(tr('Key'), key, { hint: tr('Used in code and in the tenant record') }),
        field(tr('Name'), name)
      ]),
      field(tr('Tagline'), tagline, { hint: tr('One line the customer reads at signup') }),
      el('div', { class: 'field-row' }, [
        field(tr('Monthly price'), monthly),
        field(tr('Yearly price'), yearly, { hint: tr('Usually 10 months worth') }),
        field(tr('Sort order'), sortOrder)
      ]),
      field(tr('Features'), features),
      el('label', { class: 'check' }, [isAddon, el('span', { text: tr('This is an add-on') })]),
      el('label', { class: 'check' }, [isActive, el('span', { text: tr('Offer it to customers') })]),
      field(tr('Reason'), reason)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          if (!key.value.trim()) { showErr(error, tr('A key is required.')); return; }
          if (!(Number(monthly.value) > 0) || !(Number(yearly.value) > 0)) {
            showErr(error, tr('Both prices must be greater than zero.')); return;
          }
          try {
            await api.request('admin_module_save', {
              module_key: key.value.trim(), module_name: name.value.trim(),
              tagline: tagline.value.trim(),
              price_monthly: Number(monthly.value), price_yearly: Number(yearly.value),
              is_addon: isAddon.checked, is_active: isActive.checked,
              sort_order: Number(sortOrder.value) || 99,
              features: features.value.split('\n').map((x) => x.trim()).filter(Boolean),
              reason: reason.value.trim()
            });
            toastOk(tr('Module saved.'));
            close(true); onSave();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

function pricingDialog(rules, onSave) {
  const gst = input({ type: 'number', step: '0.01', class: 'input input--num',
                      value: rules.gst_pct });
  const months = input({ type: 'number', class: 'input input--num',
                         value: rules.yearly_months_charged || 10 });
  const rows = [];
  const rowsBox = el('div', { class: 'stack--tight' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  function addRow(tier) {
    const min = input({ type: 'number', min: '1', class: 'input input--num',
                        value: tier ? tier.min_modules : '' });
    const pct = input({ type: 'number', min: '0', max: '90', class: 'input input--num',
                        value: tier ? tier.pct : '' });
    const entry = { min, pct };
    rows.push(entry);
    const node = el('div', { class: 'row row--tight' }, [
      el('span', { class: 'faint', text: tr('From') }),
      el('div', { style: 'flex:0 0 90px' }, [min]),
      el('span', { class: 'faint', text: tr('modules, discount') }),
      el('div', { style: 'flex:0 0 90px' }, [pct]),
      el('span', { class: 'faint', text: '%' }),
      el('button', { class: 'btn btn--quiet btn--sm', type: 'button', text: '\u00D7',
                     onClick: () => {
                       const i = rows.indexOf(entry);
                       if (i > -1) rows.splice(i, 1);
                       node.remove();
                     } })
    ]);
    rowsBox.appendChild(node);
  }
  (rules.bundle_discounts || []).forEach(addRow);

  modal({
    title: tr('Pricing rules'), width: '560px',
    body: el('div', {}, [
      error,
      el('div', { class: 'field-row' }, [
        field(tr('GST %'), gst),
        field(tr('Months charged for a year'), months,
              { hint: tr('10 means two months free') })
      ]),
      el('p', { class: 'field__label mt-3', text: tr('Bundle discounts') }),
      rowsBox,
      el('button', { class: 'btn btn--sm mt-3', type: 'button', text: tr('+ Another tier'),
                     onClick: () => addRow(null) })
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          const tiers = rows
            .filter((r) => Number(r.min) > 0 || Number(r.min.value) > 0)
            .map((r) => ({ min_modules: Number(r.min.value), pct: Number(r.pct.value) }))
            .filter((x) => x.min_modules > 0);
          try {
            await api.request('admin_pricing_save', {
              gst_pct: Number(gst.value) || 0,
              yearly_months_charged: Number(months.value) || 10,
              bundle_discounts: tiers,
              reason: tr('Pricing updated from the console')
            });
            toastOk(tr('Pricing rules saved.'));
            close(true); onSave();
          } catch (err) { showErr(error, err.message); }
        } }
    ]
  });
}

function orderDialog(order, onDone) {
  const reason = input({ placeholder: tr('Reason') });
  const body = el('div', {}, [
    el('div', { class: 'grid grid--stats mb-3' }, [
      el('div', { class: 'stat' }, [
        el('p', { class: 'stat__label', text: tr('Total') }),
        el('p', { class: 'stat__value', text: order.total_display || money(order.total) })
      ]),
      el('div', { class: 'stat' }, [
        el('p', { class: 'stat__label', text: tr('Cycle') }),
        el('p', { class: 'stat__value', style: 'font-size:1.2rem', text: order.billing_cycle })
      ]),
      el('div', { class: 'stat' }, [
        el('p', { class: 'stat__label', text: tr('Business') }),
        el('p', { class: 'stat__value', style: 'font-size:1.2rem', text: order.tenant_id })
      ])
    ]),
    el('p', { class: 'muted', text: (order.modules || []).join(', ') }),
    order.status === 'PENDING' ? el('div', { class: 'banner banner--warn mt-3' }, [
      el('span', { class: 'banner__text',
                   text: tr('Approving turns these modules on and extends validity. '
                          + 'Confirm the payment first.') })
    ]) : null,
    order.status === 'PENDING' ? field(tr('Reason'), reason) : null
  ]);

  const actions = [{ label: tr('Close'), class: 'btn--ghost' }];
  if (order.status === 'PENDING') {
    actions.unshift({
      label: tr('Reject'), class: 'btn--danger', onClick: async (close) => {
        if (reason.value.trim().length < 3) { toastErr(tr('Please write a reason.')); return; }
        try {
          await api.request('admin_order_reject',
            { order_id: order.order_id, reason: reason.value.trim() });
          toastOk(tr('Order rejected.'));
          close(true); onDone();
        } catch (err) { toastErr(err.message); }
      }
    });
    actions.push({
      label: tr('Approve and activate'), class: 'btn--primary', onClick: async (close) => {
        try {
          await api.request('admin_order_approve',
            { order_id: order.order_id, reason: reason.value.trim() });
          toastOk(tr('Add-on activated.'));
          close(true); onDone();
        } catch (err) { toastErr(err.message); }
      }
    });
  }

  modal({ title: order.order_id, body, width: '560px', actions });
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
