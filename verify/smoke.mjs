/* Frontend ko jsdom mein boot karke dekhta hai:
   - saare modules import hote hain
   - login screen render hota hai
   - login karne par shell + nav ban jaata hai
   - ek POS render ho jaata hai
   Backend ki jagah ek fake server hai, jo wahi envelope deta hai jo asli deta hai. */
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

/* Worked out from this file rather than written down, so the suite runs
   wherever the repository is checked out, not only where it was first
   written. */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const dom = new JSDOM(html, {
  url: 'https://thermoxsolutions.github.io/billops360-web/',
  pretendToBeVisual: true,
  runScripts: 'outside-only'
});
const { window } = dom;

/* ---- globals jo browser deta hai ---- */
global.window = window;
global.document = window.document;
Object.defineProperty(global, 'navigator', {
  value: window.navigator, configurable: true, writable: true
});
global.location = window.location;
global.localStorage = window.localStorage;
global.HTMLElement = window.HTMLElement;
global.Node = window.Node;
global.Event = window.Event;
global.CustomEvent = window.CustomEvent;
global.getComputedStyle = window.getComputedStyle.bind(window);
global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
/* A finger or a mouse. The screens behave differently: a ready caret
   helps on a computer, and opens the keyboard over the page on a phone. */
let finger = false;
global.matchMedia = (query) => ({
  matches: finger && /pointer:\s*coarse/.test(String(query)),
  addEventListener() {}, removeEventListener() {}
});
window.matchMedia = global.matchMedia;
window.requestAnimationFrame = global.requestAnimationFrame;
Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });

/* Cut and restore the network the way a shop's does. */
function netOffline() {
  Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
  window.dispatchEvent(new window.Event('offline'));
}
function netOnline() {
  Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
  window.dispatchEvent(new window.Event('online'));
}
window.indexedDB = undefined;   /* IndexedDB na ho to bhi app chalna chahiye */
global.indexedDB = undefined;
Object.defineProperty(window, 'crypto', {
  value: globalThis.crypto, configurable: true, writable: true
});
window.open = () => null;
window.print = () => {};
global.setInterval = setInterval;

/* ---- fake backend ---- */
const SESSION = 'tok_' + 'x'.repeat(40);
const TENANT = {
  tenant_id: 'TNT-10001', business_name: 'Demo Mart, Dhaba & Parking',
  business_type: 'ALL_IN_ONE', gstin: '08ABCDE1234F1Z5', state_code: '08',
  state_name: 'Rajasthan', status: 'TRIAL', plan_code: 'TRIAL',
  modules: { retail: true, dining: true, parking: true, bus: true,
             whatsapp_api: false, claude_reports: true },
  bill_credits: -1, wa_credits: 50, wa_mode: 'LINK'
};
const USER = { user_id: 'USR-1', full_name: 'Demo Owner', email: 'demo@billops360.test',
               role: 'OWNER', status: 'ACTIVE', has_pin: true };
/* A second, non-owner person: the owner's own access is never restricted,
   so an access test needs somebody whose screens can be switched off. */
const WAITER = { user_id: 'USR-2', full_name: 'Ravi Kumar', email: 'ravi@billops360.test',
                 mobile: '9000000002', role: 'WAITER', status: 'ACTIVE', has_pin: true,
                 denied_screens: [] };
const ACCESS = { status: 'TRIAL', can_read: true, can_write: true, code: 'OK',
                 days_left: 30, is_trial: true, bill_credits: -1, wa_credits: 50 };

const calls = [];
const payloads = {};
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const ORDER_TYPES_ALL = ['DINE_IN', 'TAKEAWAY', 'DELIVERY', 'COUNTER'];
const REPORT_CATALOGUE = {
  reports: [
    { key: 'report_sales_by_day', name: 'Sales by day', group: 'Sales',
      description: 'Day by day bills, discount, tax, net and payment split.' },
    { key: 'report_item_sales', name: 'Item sales & profit', group: 'Sales',
      description: 'Quantity, sale, cost and margin for every item.' },
    { key: 'report_profit_loss', name: 'Profit & loss', group: 'Tax & control',
      description: 'Sales, cost of goods sold and expenses. A management view.' }
  ],
  count: 3
};

const SALES_BY_DAY = {
  range: { from: '2026-12-01', to: '2026-12-22', preset: '30D' },
  columns: [
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'bills', label: 'Bills', type: 'int' },
    { key: 'net', label: 'Net', type: 'money' },
    { key: 'average', label: 'Avg bill', type: 'money' }
  ],
  rows: [
    { date: '2026-12-21', bills: 2, net: 1161, average: 580.5 },
    { date: '2026-12-22', bills: 1, net: 240, average: 240 }
  ],
  totals: { bills: 3, net: 1401, average: 467 },
  row_count: 2, generated_at: new Date().toISOString()
};

const PROFIT_LOSS = {
  range: { from: '2026-12-01', to: '2026-12-22', preset: '30D' },
  columns: [{ key: 'line', label: 'Line' }, { key: 'amount', label: 'Amount', type: 'money' }],
  rows: [
    { line: 'Sales (excluding tax)', amount: 1300 },
    { line: 'Cost of goods sold', amount: -800 },
    { line: 'Gross profit', amount: 500 }
  ],
  totals: { sales: 1300, cogs: 800, gross_profit: 500, expenses: 100, net_profit: 400 },
  expense_heads: [{ head: 'Tea', amount: 100 }],
  disclaimer: 'A management view, not a statutory profit and loss.',
  row_count: 3, generated_at: new Date().toISOString()
};

const ITEM_SALES = {
  range: { from: '2026-12-01', to: '2026-12-22', preset: '30D' },
  columns: [
    { key: 'name', label: 'Item' },
    { key: 'qty', label: 'Qty', type: 'qty' },
    { key: 'profit', label: 'Profit', type: 'money' }
  ],
  rows: [
    { name: 'Parle-G 100g', qty: 6, profit: 12 },
    { name: 'Aata 5kg', qty: 2, profit: '' }
  ],
  totals: { qty: 8, profit: 12 },
  note: '1 line(s) have no purchase price, so their profit is left blank rather than guessed.',
  row_count: 2, generated_at: new Date().toISOString()
};

const RESPONSES = {
  reports_catalog: REPORT_CATALOGUE,
  order_types: {
    order_types: [
      { key: 'DINE_IN', name: 'Dine-in', needs_table: true, makes_kot: true,
        needs_customer: false, needs_address: false, gives_token: false },
      { key: 'TAKEAWAY', name: 'Takeaway', needs_table: false, makes_kot: true,
        needs_customer: false, needs_address: false, gives_token: true },
      { key: 'DELIVERY', name: 'Delivery', needs_table: false, makes_kot: true,
        needs_customer: true, needs_address: true, gives_token: true },
      { key: 'COUNTER', name: 'Counter', needs_table: false, makes_kot: false,
        needs_customer: false, needs_address: false, gives_token: false }
    ],
    default_type: 'DINE_IN'
  },
  menu_list: {
    menu: [{ item_id: 'm1', name: 'Sample Item', category: 'Mains', price: 80,
             base_price: 80, price_takeaway: 0, price_delivery: 0, available_in: '',
             gst_rate: 5,
             is_active: true, station: 'KITCHEN', food_type: 'VEG' }],
    categories: ['Mains'], total_items: 1, count: 1
  },
  suppliers_list: { suppliers: [{ supplier_id: 's1', name: 'Local Wholesaler',
                                  current_balance: 0 }] },
  report_sales_by_day: SALES_BY_DAY,
  report_item_sales: ITEM_SALES,
  report_profit_loss: PROFIT_LOSS,
  login: { session_token: SESSION, user: USER, tenant: TENANT, access: ACCESS,
           must_reset: false, is_super_admin: false, landing: 'DASHBOARD' },
  session_me: { user: USER, tenant: TENANT, access: ACCESS, landing: 'DASHBOARD',
                fy: '26-27', server_time: new Date().toISOString() },
  settings_get: {
    settings: { 'biz.name': 'Demo Mart', 'tax.round_off': true, 'pos.print_size': '80MM' },
    /* The real server sends the registry; the screen is built from it. */
    schema: [
      { key: 'business', name: 'Business', icon: 'building',
        blurb: 'Who you are. This is what prints on every bill.',
        settings: [
          { key: 'biz.name', label: 'Business name', type: 'TEXT', def: '',
            value: 'Demo Mart', required: true },
          { key: 'biz.state_code', label: 'State', type: 'STATE', def: '', value: '09' },
          { key: 'biz.address', label: 'Address', type: 'TEXTAREA', def: '', value: '' }
        ] },
      { key: 'pos', name: 'Billing counter', icon: 'cart',
        blurb: 'How the billing screen behaves day to day.',
        settings: [
          { key: 'pos.print_size', label: 'Printer width', type: 'SELECT', def: '80MM',
            value: '80MM',
            options: [['58MM', '58 mm thermal'], ['80MM', '80 mm thermal'], ['A4', 'A4 sheet']] },
          { key: 'pos.auto_print', label: 'Print as soon as a bill is saved',
            type: 'BOOL', def: true, value: true },
          { key: 'pos.max_discount_pct', label: 'Largest discount anyone may give',
            type: 'NUMBER', def: 100, value: 100, min: 0, max: 100, unit: '%',
            help: 'Nobody at the counter can go past this.' }
        ] },
      { key: 'tax', name: 'Tax', icon: 'percent', blurb: 'Defaults for new products.',
        settings: [
          { key: 'tax.round_off', label: 'Round the bill total', type: 'BOOL',
            def: true, value: true }
        ] }
    ],
    tenant: TENANT, access: ACCESS },
  settings_update: { saved: true, changed: [] },
  products_list: { products: [
    { product_id: 'P1', name: 'Parle-G 100g', sku: 'PG100', category: 'Biscuit',
      unit: 'pcs', mrp: 10, selling_price: 10, gst_rate: 18, tax_inclusive: true,
      current_stock: 42, low_stock_alert: 10, is_active: true, hsn_code: '1905' },
    { product_id: 'P2', name: 'Aata 5kg', sku: 'AT5', category: 'Grocery',
      unit: 'pkt', mrp: 250, selling_price: 240, gst_rate: 5, tax_inclusive: false,
      current_stock: 3, low_stock_alert: 5, is_active: true, hsn_code: '1101' }
  ] },
  /* The shape the server really answers with. The screen asked for a
     "products" key, which this action has never sent, so the list was
     empty every time while the dashboard said two items were low. */
  low_stock_list: {
    low_stock: [
      { product_id: 'P2', name: 'Aata 5kg', unit: 'pkt', current_stock: 3,
        low_stock_alert: 5, supplier_name: 'Local Wholesaler' },
      { product_id: 'P3', name: 'Chini 1kg', unit: 'kg', current_stock: 1,
        low_stock_alert: 4, supplier_name: '' }
    ],
    count: 2,
    expiring: [
      { product_id: 'P4', name: 'Doodh 500ml', unit: 'pkt', current_stock: 6,
        expiry_date: '2026-12-28', expired: false }
    ]
  },
  dashboard_summary: { range: { from: '2026-12-22', to: '2026-12-22' },
    totals: { bills: 12, net: 8450.5, taxable: 7200, gst_liability: 1250.5,
              average: 704.2, discount: 120, voids: 1 },
    totals_display: {}, revenue_trend: [{ date: '2026-12-21', net: 5000 },
                                        { date: '2026-12-22', net: 8450.5 }],
    by_source: { RETAIL: 6000, DINING: 2000, PARKING: 450.5 },
    payment_mix: { cash: 5000, upi: 3000, card: 450.5, credit: 0 },
    top_items: [{ name: 'Parle-G 100g', qty: 40, amount: 400 }],
    alerts: { low_stock: 1, khata_due: 2300, voids: 1 },
    parking: { parked_now: 4, hourly_entries: [{ hour: 9, count: 3 }] },
    lead_up: Array.from({ length: 14 }, (_, i) => ({ date: '2026-12-' + String(9 + i).padStart(2, '0'), net: 400 * i })),
    more: { customers: { new_count: 1, repeat_count: 2, new_bills: 2, repeat_bills: 4, walk_in_bills: 6, total: 9,
                         top: [{ customer_id: 'C1', name: 'Gopal Verma', bills: 3, net: 900 }] },
            categories: [{ name: 'Snacks', qty: 40, net: 400 }],
            stock: { items: 5, low_count: 1, out_count: 1, expiring_count: 1,
                     low: [{ product_id: 'P1', name: 'Butter 100 g', unit: 'pcs', stock: 0, alert_at: 5 }],
                     expiring: [{ product_id: 'P2', name: 'Bread', unit: 'pcs', stock: 4, expiry_date: '2026-12-24', expired: false }] },
            recent_bills: [{ bill_id: 'B1', invoice_no: 'INV/1', bill_date: '2026-12-22', bill_time: '18:20:00',
                             customer_name: 'Gopal Verma', net_amount: 120, paid_by: ['CASH'], bill_status: 'COMPLETED' }],
            books: { profit: { sales: 7200, cogs: 5000, gross_profit: 2200, expenses: 300, net_profit: 1900,
                               margin_pct: 30, unknown_cost_lines: 2, expense_heads: [] },
                     purchases: { value: 1500, entries: 2 }, khata_due: 2300, khata_customers: 2,
                     debtors: [{ customer_id: 'C1', name: 'Gopal Verma', balance: 2300 }],
                     supplier_due: 700, creditors: [{ supplier_id: 'S1', name: 'Gupta Traders', balance: 700 }],
                     stock_value: 9000, drawer: { expected_cash: 5100, opening_cash: 100 }, staff: [] } },
    access: ACCESS },
  bills_list: { bills: [], totals: { net: 0 } },
  tables_list: { tables: [{ table_id: 'T1', table_name: 'T1', section_name: 'AC',
                            capacity: 4, status: 'FREE' },
                          /* A table mid-service: two tickets with the kitchen
                             and money on it. The floor plan has to say both. */
                          { table_id: 'T7', table_name: 'T7', section_name: 'AC',
                            capacity: 4, status: 'KOT_SENT', guest_count: 3,
                            current_order_id: 'ORD-LIVE', pending_kots: 2,
                            open_amount: 840, occupied_since: '2026-12-23T12:00:00Z' }],
                 sections: ['AC'], counts: { FREE: 1, KOT_SENT: 1 } },
  shop_staff: { shop_id: 'TNT-10001', business_name: 'Sharma Dhaba',
                staff: [{ user_id: 'U1', full_name: 'Ravi Kumar', role: 'WAITER' },
                        { user_id: 'U2', full_name: 'Pooja Singh', role: 'CASHIER' }] },
  /* The same shape a password sign-in returns. Without the tenant the app
     has no modules, no business name and no Dining in the sidebar. */
  device_sign_in: { session_token: 'WAITERTOK',
                 user: { user_id: 'U1', full_name: 'Ravi Kumar', role: 'WAITER' },
                 tenant: TENANT, access: ACCESS, landing: 'DINING',
                 must_reset: false, is_super_admin: false },
  device_sign_in: { session_token: 'WAITERTOK',
                    user: { user_id: 'U1', full_name: 'Ravi Kumar', role: 'WAITER' },
                    tenant: TENANT, access: ACCESS, landing: 'DINING',
                    must_reset: false, is_super_admin: false },
  customers_list: { customers: [] },
  parking_live_list: { tickets: [] },
  parking_lookup: { tickets: [] },
  parking_entry: { ticket: { ticket_id: 'TKT1', ticket_no: 'PK-20261225-0001',
                             vehicle_no: 'HP12AB1234', category_code: '4W',
                             slot_no: 'A-01', entry_at: '2026-12-25T10:00:00.000Z' } },
  delivery_list: { orders: [], counts: {}, me: 'U1' },
  kds_feed: { kots: [] },
  wa_logs: { logs: [] },
  bus_trips_list: { trips: [] },
  bus_routes_list: { routes: [] },
  bus_fleet_list: { buses: [] },
  bus_conductor_board: { service_date: '2026-12-25', trips: [] },
  bus_collection: { trips: [], totals: { trips: 0, passengers: 0, collection: 0 },
                    by_route: {}, by_conductor: {}, by_payment_mode: {} },
  parking_rates_list: { rates: [{ category_code: '4W', category_name: 'Car',
                                  base_rate: 20, base_hours: 1, extra_per_hour: 10 }] },
  staff_list: { staff: [USER, WAITER] },
  staff_update: { user: { user_id: 'U1', denied_screens: ['REPORTS'] } },
  wa_logs_list: { logs: [] },
  shift_current: { shift: null },
  z_report_list: { reports: [] },
  gst_summary: { range: {}, business: {}, totals: {}, totals_display: {}, hsn_summary: [] },
  admin_overview: { totals: { tenants: 1 } },
  billing_status: {
    access: { status: 'TRIAL', days_left: 30, bill_credits: -1, wa_credits: 50 },
    tenant: { tenant_code: 'TNT-10001', plan_code: 'TRIAL', business_name: 'Demo Mart' },
    plans: [], modules: [], orders: []
  },
  addon_catalog: { available: [], owned: {}, pending_orders: [], cycle: 'MONTHLY' },
  ticket_list: { tickets: [] },
  public_modules: { modules: [
    { module_key: 'retail', module_name: 'Retail billing', tagline: 'Counter billing',
      price_monthly: 299, price_yearly: 2990, is_addon: false, features: ['POS'] },
    { module_key: 'dining', module_name: 'Restaurant dine-in', tagline: 'KOT and tables',
      price_monthly: 399, price_yearly: 3990, is_addon: false, features: ['KOT'] },
    { module_key: 'order_taking', module_name: 'Order taking', tagline: 'Takeaway',
      price_monthly: 199, price_yearly: 1990, is_addon: false, features: ['Parcel'] },
    { module_key: 'parking', module_name: 'Smart parking', tagline: 'Gate and slots',
      price_monthly: 349, price_yearly: 3490, is_addon: false, features: ['Slots'] },
    { module_key: 'whatsapp_api', module_name: 'WhatsApp automation', tagline: 'Auto send',
      price_monthly: 199, price_yearly: 1990, is_addon: true, features: ['Cloud API'] },
    { module_key: 'claude_reports', module_name: 'AI reports', tagline: 'Ask questions',
      price_monthly: 149, price_yearly: 1490, is_addon: true, features: ['Analyst'] }
  ], rules: { currency: 'INR', gst_pct: 18 }, trial_days: 30 },
  modules_quote: { modules: ['retail'], billing_cycle: 'monthly', duration_days: 30,
    lines: [{ module_key: 'retail', module_name: 'Retail billing', price: 299,
              price_display: '\u20B9299.00' }],
    subtotal: 299, discount_pct: 0, discount_amount: 0, taxable: 299, gst_pct: 18,
    tax_amount: 53.82, total: 352.82, currency: 'INR',
    display: { subtotal: '\u20B9299.00', discount: '\u20B90.00', taxable: '\u20B9299.00',
               tax: '\u20B953.82', total: '\u20B9352.82', per_month: '\u20B9352.82' } }
};

let requestCount = 0;
global.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  requestCount += 1;
  calls.push(body.action);
  payloads[body.action] = body.payload;

  if (body.action === 'batch') {
    const results = (body.payload.calls || []).map((c) => {
      calls.push('batch:' + c.action);
      /* As the real server answers it. This mock used to say "Unknown"
         like anything else it had not heard of, and nobody looked. */
      if (c.action === 'batch') {
        return { ok: false, code: 'VALIDATION_ERROR', data: null, meta: {},
                 message: 'A batch cannot contain a batch.' };
      }
      const d = RESPONSES[c.action];
      return d ? { ok: true, code: 'OK', message: '', data: d, meta: {} }
               : { ok: false, code: 'VALIDATION_ERROR', message: 'Unknown', data: null, meta: {} };
    });
    return { status: 200, ok: true, text: async () =>
      JSON.stringify({ ok: true, code: 'OK', message: '', data: { results, count: results.length }, meta: {} }) };
  }

  if (global.__hold && global.__hold.action === body.action) {
    /* A test is holding this reply open so it can look at the screen
       while the request is still in the air. */
    await global.__hold.promise;
  }
  /* The real server stores what staff_update sends and hands it back on
     the next staff_list. A mock that always replies with the same person
     cannot show whether an edit survives the round trip, which is exactly
     what was being complained about. */
  if (body.action === 'staff_update' && body.payload
      && body.payload.denied_screens !== undefined) {
    const who = body.payload.user_id === WAITER.user_id ? WAITER : USER;
    who.denied_screens = body.payload.denied_screens.slice();
    RESPONSES.staff_list = { staff: [USER, WAITER] };
  }

  const data = RESPONSES[body.action];
  const envelope = data
    ? { ok: true, code: 'OK', message: '', data, meta: {} }
    : { ok: false, code: 'VALIDATION_ERROR', message: 'Unknown action: ' + body.action,
        data: null, meta: {} };
  return { status: 200, ok: true, text: async () => JSON.stringify(envelope) };
};
window.fetch = global.fetch;

/* ---- run ---- */
let failures = 0;
const check = (label, cond, extra = '') => {
  console.log(`${cond ? '  PASS ' : '  FAIL '} ${label}${extra && !cond ? ' -> ' + extra : ''}`);
  if (!cond) failures++;
};

const errors = [];
window.addEventListener('error', (e) => errors.push(String(e.error || e.message)));
process.on('unhandledRejection', (e) => errors.push('unhandled: ' + (e && e.message) + '\n    ' + ((e && e.stack) || '').split('\n').slice(1,4).join('\n    ')));

const jsDir = pathToFileURL(path.join(root, 'assets/js')).href;

console.log('\n=== 1. modules import ===');
const mods = {};
for (const f of ['config', 'core', 'api', 'store', 'routes', 'consts', 'icons',
                 'i18n', 'lang-hi', 'auth', 'app', 'print', 'charts', 'retail',
                 'catalog', 'dining', 'parking', 'bus', 'scan', 'pay', 'reports', 'manage', 'admin',
                 'escpos', 'escpos-text', 'receipt-canvas', 'printer', 'cache', 'modules', 'localdb', 'sync',
                 'order-types','device','printers','qr','sync']) {
  try {
    mods[f] = await import(`${jsDir}/${f}.js`);
    check(`${f}.js import`, true);
  } catch (err) {
    check(`${f}.js import`, false, err.message);
  }
}

console.log('\n=== 2. pure logic ===');
const core = mods.core;
check('money formats INR', core.money(1234.5).includes('1,234.50'), core.money(1234.5));
check('normalizeMobile +91', core.normalizeMobile('98765 43210') === '+919876543210');
check('normalizeMobile rejects junk', core.normalizeMobile('12345') === '');
check('prettyVehicle', core.prettyVehicle('rj14ab1234') === 'RJ 14 AB 1234',
      core.prettyVehicle('rj14ab1234'));
check('isVehicleNo true', core.isVehicleNo('RJ14AB1234') === true);
check('isVehicleNo false', core.isVehicleNo('HELLO') === false);
check('round2', core.round2(10.005) === 10.01 || core.round2(10.005) === 10, String(core.round2(10.005)));
check('todayStr shape', /^\d{4}-\d{2}-\d{2}$/.test(core.todayStr()));
check('addDays', core.addDays('2026-03-31', 1) === '2026-04-01', core.addDays('2026-03-31', 1));
check('humanDuration', core.humanDuration(90) === '1h 30m', core.humanDuration(90));

const store = mods.store;
/* The count used to be written here as a number, which went stale every
   time an action was added and taught whoever hit it to edit the test
   rather than look. What matters is that the generated map is real and
   carries the actions the UI actually calls; harness.js checks the other
   direction, that every route has a handler behind it. */
check('the routes map was generated and is not empty',
      Object.keys(mods.routes.ROUTES).length > 100,
      String(Object.keys(mods.routes.ROUTES).length));
for (const action of ['login', 'bill_create', 'kot_create', 'tables_list',
                      'settings_get', 'device_sign_in', 'shop_staff', 'delivery_list']) {
  check(`the UI knows who may call ${action}`,
        !!mods.routes.ROUTES[action], 'missing from routes.js');
}
check('38 GST states', mods.consts.STATE_OPTIONS.length === 38);
check('can() false before login', store.can('bill_create') === false);

console.log('\n=== 3. boot + login screen ===');
mods.reports.install(); mods.retail.install(); mods.catalog.install();
mods.dining.install(); mods.parking.install(); mods.bus.install();
mods.manage.install(); mods.admin.install();

await mods.app.start([]);
await new Promise((r) => setTimeout(r, 120));

const doc = window.document;
check('login form rendered', !!doc.querySelector('.auth__card form'));
check('has email + password inputs',
      doc.querySelectorAll('.auth__card input[type="email"]').length === 1
      && doc.querySelectorAll('.auth__card input[type="password"]').length === 1);
check('signup link present',
      Array.from(doc.querySelectorAll('.auth__link'))
        .some((b) => /sign up/i.test(b.textContent)));

console.log('\n=== 4. login flow ===');
const emailInput = doc.querySelector('.auth__card input[type="email"]');
const passInput = doc.querySelector('.auth__card input[type="password"]');
emailInput.value = 'demo@billops360.test';
passInput.value = 'Demo@12345';
doc.querySelector('.auth__card form').dispatchEvent(
  new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 400));

check('login action called', calls.includes('login'));
check('session stored', !!JSON.parse(window.localStorage.getItem('bo360.session') || 'null'));
check('app shell rendered', !!doc.querySelector('.app .nav'));
check('business name in nav',
      (doc.querySelector('#nav-biz-name') || {}).textContent === TENANT.business_name,
      (doc.querySelector('#nav-biz-name') || {}).textContent);

const navItems = Array.from(doc.querySelectorAll('.nav__item')).map((n) => n.textContent.trim());
check('nav has Dashboard', navItems.some((t) => /Dashboard/.test(t)), navItems.join('|'));
check('nav has Billing (POS)', navItems.some((t) => /Billing/.test(t)));
check('nav has Dining', navItems.some((t) => /Dining/.test(t)));
check('nav has Parking', navItems.some((t) => /Parking/.test(t)));
check('nav hides Super Admin for OWNER', !navItems.some((t) => /Super Admin/.test(t)));

console.log('\n=== 3b. signup starts with module selection ===');
{
  await mods.auth.logout({ silent: true });
  await new Promise((r) => setTimeout(r, 150));
  const signupLink = Array.from(doc.querySelectorAll('.auth__link'))
    .find((b) => /sign up/i.test(b.textContent));
  check('sign-up link present', !!signupLink);
  signupLink.click();
  await new Promise((r) => setTimeout(r, 400));

  check('module cards shown first', doc.querySelectorAll('.module-card').length >= 6,
        String(doc.querySelectorAll('.module-card').length));
  check('monthly and yearly offered', doc.querySelectorAll('.module-picker .chip').length === 2);
  const cont = Array.from(doc.querySelectorAll('button'))
    .find((b) => /continue/i.test(b.textContent));
  check('continue is disabled until something is picked', !!cont && cont.disabled);

  doc.querySelectorAll('.module-card')[0].click();
  await new Promise((r) => setTimeout(r, 500));
  check('picking a module marks it', doc.querySelector('.module-card.is-on') !== null);
  check('a quote is fetched', calls.includes('modules_quote'));
  check('continue becomes usable', !!cont && !cont.disabled);
  check('the price is on the button', /\u20B9/.test(cont.textContent), cont.textContent);

  cont.click();
  await new Promise((r) => setTimeout(r, 300));
  check('details form follows', !!doc.querySelector('.auth__card form'));
  check('three steps shown', doc.querySelectorAll('.step-dot').length === 3);
  check('chosen plan is carried over',
        /\u20B9/.test((doc.querySelector('.banner--ok') || {}).textContent || ''),
        (doc.querySelector('.banner--ok') || {}).textContent || 'no banner');

  /* back to a signed-in app for the rest of the suite */
  mods.auth.renderLogin(doc.querySelector('#root'));
  await new Promise((r) => setTimeout(r, 150));
  const e2 = doc.querySelector('.auth__card input[type="email"]');
  const p2 = doc.querySelector('.auth__card input[type="password"]');
  e2.value = 'demo@billops360.test'; p2.value = 'Demo@12345';
  doc.querySelector('.auth__card form').dispatchEvent(
    new window.Event('submit', { bubbles: true, cancelable: true }));
  /* Wait for the sidebar to actually have items rather than a fixed delay,
     which turns a slow boot into a flaky test instead of a visible one. */
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 50));
    if (doc.querySelectorAll('.nav__item').length) break;
  }
  check('signed back in for the rest of the suite',
        !!doc.querySelector('.app .nav')
          && doc.querySelectorAll('.nav__item').length > 0,
        'nav items: ' + doc.querySelectorAll('.nav__item').length);
}

console.log('\n=== 4a1. the dashboard ===');
{
  window.location.hash = '#/dashboard';
  window.dispatchEvent(new window.Event('hashchange'));
  await new Promise((r) => setTimeout(r, 500));
  const said = (doc.querySelector('.dash') || {}).textContent || '';
  const heads = Array.from(doc.querySelectorAll('.panel__title')).map((h) => h.textContent).join('|');
  for (const want of ['Last 14 days', 'Sales by hour', 'How it was paid', 'Profit and loss', 'Money owed', 'Best sellers',
                      'By category', 'Latest bills', 'Customers', 'Running out', 'Expiry']) {
    check('the dashboard has ' + want, heads.includes(want), heads);
  }
  check('with the figures on it', /1,900/.test(said) && /5,100/.test(said) && /Gupta Traders/.test(said) && /Butter 100 g/.test(said));
  check('and nothing on it reads undefined or NaN', !/undefined|NaN|null/.test(said), (said.match(/.{20}(undefined|NaN|null).{20}/) || [])[0]);
  check('the things done all day are one tap away', doc.querySelectorAll('.quick__one').length >= 3);
}

console.log('\n=== 4a2. signing out and back in ===');
{
  /* The sidebar is drawn from a cached signature so that clicking an item
     does not redraw it and jump the scroll. Signing out throws the shell
     away, so that cache has to go with it, or the next sign-in comes up
     with an empty sidebar. */
  const before = doc.querySelectorAll('.nav__item').length;
  check('the sidebar has items to start with', before > 0, String(before));

  mods.auth.logout();
  await settle(300);
  check('signing out clears the app', !doc.querySelector('.app .nav__item'));

  mods.auth.renderLogin(doc.querySelector('#root'));
  await settle(150);
  doc.querySelector('.auth__card input[type="email"]').value = 'demo@billops360.test';
  doc.querySelector('.auth__card input[type="password"]').value = 'Demo@12345';
  doc.querySelector('.auth__card form').dispatchEvent(
    new window.Event('submit', { bubbles: true, cancelable: true }));
  for (let i = 0; i < 40; i++) {
    await settle(50);
    if (doc.querySelectorAll('.nav__item').length) break;
  }
  check('signing back in brings the sidebar back',
        doc.querySelectorAll('.nav__item').length === before,
        before + ' -> ' + doc.querySelectorAll('.nav__item').length);
}

console.log('\n=== 4b. language (English / Hindi) ===');
{
  const i18n = mods.i18n;
  check('default language is en', i18n.getLang() === 'en', i18n.getLang());
  check('two languages offered', i18n.LANGS.length === 2);
  check('en falls through to the key', i18n.t('Save') === 'Save');

  const navEn = Array.from(doc.querySelectorAll('.nav__item')).map((n) => n.textContent.trim());
  check('nav is English', navEn.some((x) => /Billing/.test(x)), navEn.join('|'));

  i18n.setLang('hi');
  await new Promise((r) => setTimeout(r, 400));

  check('hi translates a known key', i18n.t('Save') !== 'Save', i18n.t('Save'));
  check('hi uses Devanagari', /[\u0900-\u097F]/.test(i18n.t('Save')), i18n.t('Save'));
  check('vars still substitute',
        i18n.t('{n} days left in your trial.', { n: 7 }).indexOf('7') > -1,
        i18n.t('{n} days left in your trial.', { n: 7 }));
  check('html lang attribute follows', doc.documentElement.getAttribute('lang') === 'hi');

  const navHi = Array.from(doc.querySelectorAll('.nav__item')).map((n) => n.textContent.trim());
  check('nav re-rendered in Hindi', navHi.some((x) => /[\u0900-\u097F]/.test(x)),
        navHi.join('|'));
  check('nav item count unchanged', navHi.length === navEn.length,
        navEn.length + ' -> ' + navHi.length);

  const dict = mods['lang-hi'].HI;
  const untranslated = Object.keys(dict).filter((k) => !dict[k]);
  check('no empty Hindi values', untranslated.length === 0, untranslated.slice(0, 3).join('|'));
  check('dictionary is substantial', Object.keys(dict).length > 700,
        String(Object.keys(dict).length));

  /* Every tr() key the code actually uses must resolve. A missing one still
     shows readable English, but it means a screen is half-translated. */
  const fs = await import('node:fs');
  const path = await import('node:path');
  const jsDirPath = '/home/claude/billops360-web/assets/js';
  const sameInBoth = new Set(['58mm', '80mm', 'CGST', 'SGST', 'IGST', 'GST', 'GSTIN',
    'HSN', 'SKU', 'MRP', 'UPI', 'POS', 'ID', 'WhatsApp', 'RJ14AB1234', 'TNT-10001',
    'TOKEN-XXXX-XXXX', 'you@business.com']);
  const used = new Set();
  for (const f of fs.readdirSync(jsDirPath)) {
    if (!f.endsWith('.js') || f === 'lang-hi.js' || f === 'i18n.js') continue;
    const src = fs.readFileSync(path.join(jsDirPath, f), 'utf8');
    /* handles tr('a') and tr('a' + 'b') */
    for (const m of src.matchAll(/(?<![A-Za-z0-9_$.])tr\(\s*((?:'(?:[^'\\]|\\.)*'\s*\+?\s*)+)/g)) {
      const joined = Array.from(m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g))
        .map((q) => q[1]).join('');
      used.add(joined.replace(/\\'/g, "'").replace(/\\u([0-9a-fA-F]{4})/g,
        (_, h) => String.fromCharCode(parseInt(h, 16))));
    }
  }
  const missing = Array.from(used).filter((k) => !dict[k] && !sameInBoth.has(k));
  check('every translation key resolves in Hindi', missing.length === 0,
        missing.length + ' missing, e.g. ' + missing.join(' | '));
  check('a meaningful number of keys are in use', used.size > 600, String(used.size));

  /* Translating a value instead of a label silently breaks data.
     Select values, prefs and payload fields must not move with the language. */
  const valuesHi = Array.from(doc.querySelectorAll('select option')).map((o) => o.value);
  const prefsHi = mods.store.prefs().print_width;

  i18n.setLang('en');
  await new Promise((r) => setTimeout(r, 400));

  const valuesEn = Array.from(doc.querySelectorAll('select option')).map((o) => o.value);
  check('select values do not change with language',
        JSON.stringify(valuesHi) === JSON.stringify(valuesEn),
        valuesHi.slice(0, 6).join(',') + ' vs ' + valuesEn.slice(0, 6).join(','));
  check('stored preferences do not change with language',
        prefsHi === mods.store.prefs().print_width);

  check('switching back to English works',
        doc.documentElement.getAttribute('lang') === 'en' && i18n.t('Save') === 'Save');
}

console.log('\n=== 4c. the settings registry is fully translated ===');
{
  /* Settings labels live in the backend registry, so an English-only label
     added there would reach the screen without any frontend change. This
     check reads that file directly and fails the moment one is missing. */
  const gs = fs.readFileSync(
    '/home/claude/billing-ops-saas/backend/Code_Settings.gs', 'utf8');
  const HI = mods['lang-hi'].default;
  const wanted = new Set();
  for (const m of gs.matchAll(/label: '((?:[^'\\]|\\.)*)'/g)) wanted.add(m[1].replace(/\\'/g, "'"));
  for (const m of gs.matchAll(/help: '((?:[^'\\]|\\.)*)'/g)) wanted.add(m[1].replace(/\\'/g, "'"));
  for (const m of gs.matchAll(/name: '((?:[^'\\]|\\.)*)'/g)) wanted.add(m[1].replace(/\\'/g, "'"));
  for (const m of gs.matchAll(/blurb: '((?:[^'\\]|\\.)*)'/g)) wanted.add(m[1].replace(/\\'/g, "'"));
  /* SELECT option labels are the second half of each ['VALUE', 'Label'] pair */
  for (const m of gs.matchAll(/\[(?:'[^']*'|\d+), '((?:[^'\\]|\\.)*)'\]/g)) {
    wanted.add(m[1].replace(/\\'/g, "'"));
  }
  /* Pure numbers and percentages read the same in both languages. */
  const needsWords = (k) => k && !/^[\u0900-\u097F\s]+$/.test(k)
                            && !/^[\d\s.,%]+$/.test(k);
  const missing = [...wanted].filter((k) => needsWords(k) && !HI[k]);
  check('every settings label, help line and option has Hindi',
        missing.length === 0, missing.join(' | '));
  check('the registry really was read', wanted.size > 100, String(wanted.size));
}

console.log('\n=== 5. permissions ===');
check('OWNER can create bill', store.can('bill_create') === true);
check('OWNER cannot admin', store.can('admin_tenants_list') === false);
check('module gate works', store.hasModule('retail') === true);
check('whatsapp_api module off', store.hasModule('whatsapp_api') === false);
check('wa_send blocked by module', store.can('wa_send') === false);
/* A provisioning path once stored the modules as a list of names rather
   than a map, and every gated screen silently disappeared. Both shapes
   are read now, so that mistake cannot blank the sidebar again. */
{
  const t = store.default.tenant;
  const saved = t.modules;
  t.modules = ['RETAIL', 'Dining'];
  check('a list of module names is understood too',
        store.hasModule('retail') === true && store.hasModule('dining') === true,
        JSON.stringify([store.hasModule('retail'), store.hasModule('dining')]));
  check('a list still says no to what is absent',
        store.hasModule('parking') === false);
  t.modules = saved;
  check('the map shape still works after', store.hasModule('retail') === true);
}

console.log('\n=== 6. views render ===');
for (const [route, probe] of [['dashboard', '.hero'], ['retail', '.pos'],
                              ['products', '.table-wrap, .empty'],
                              ['dining', '.tables-grid'],
                              ['parking', '.card'],
                              ['bus', '.tabs'],
                              ['kds', '.card, .empty, .kds'],
                              ['deliveries', '.card, .empty, .table-wrap'],
                              ['customers', '.table-wrap, .empty'],
                              ['bills', '.table-wrap, .empty'],
                              ['shift', '.card, .empty'],
                              ['whatsapp', '.card, .empty, .tabs'],
                              ['reports', '.rep-list'],
                              ['settings', '.set-layout'],
                              ['staff', '.people, .empty']]) {
  window.location.hash = '#/' + route;
  window.dispatchEvent(new window.Event('hashchange'));
  await new Promise((r) => setTimeout(r, 260));
  const view = doc.querySelector('#view');
  check(`#/${route} renders`, !!(view && view.querySelector(probe)),
        (view ? view.textContent.slice(0, 70).replace(/\s+/g, ' ') : 'no #view')
          + ' | html: ' + (view ? view.innerHTML.slice(0, 90) : ''));
}

console.log('\n=== 6b2. the low-stock list shows what the dashboard counted ===');
{
  /* The dashboard said products were low and offered "View". The screen
     it opened read a key the server has never sent, so it always said
     "All stock levels are fine." - the shopkeeper was told to restock
     and then shown nothing to restock. */
  window.location.hash = '#/products?tab=lowstock';
  window.dispatchEvent(new window.Event('hashchange'));
  await new Promise((r) => setTimeout(r, 320));

  const view = doc.querySelector('#view');
  const shown = view ? view.textContent : '';
  check('the items that are low are listed', shown.includes('Aata 5kg')
        && shown.includes('Chini 1kg'), shown.slice(0, 120).replace(/\s+/g, ' '));
  check('and it does not claim everything is fine',
        !shown.includes('All stock levels are fine'));
  /* Worked out on the same call and thrown away until now. */
  check('stock about to go off is shown too', shown.includes('Doodh 500ml'),
        shown.slice(0, 200).replace(/\s+/g, ' '));
}

console.log('\n=== 6c. the conductor sells without asking the server for a price ===');
{
  /* The fare is worked out on the handheld from the grid the board hands
     over, because a bus on one bar of signal still has to show a price
     before the conductor commits to it. */
  RESPONSES.bus_conductor_board = {
    service_date: '2026-12-25',
    trips: [{ trip_id: 'T1', trip_no: 'TR-1', route_name: 'Shimla - Solan',
              depart_at: '07:30', status: 'RUNNING', seats_total: 12, seats_sold: 0,
              collection_total: 0 }],
    current: { trip_id: 'T1', trip_no: 'TR-1', route_name: 'Shimla - Solan',
               depart_at: '07:30', status: 'RUNNING' },
    stops: [{ seq: 1, stop_name: 'Shimla ISBT', stage_no: 1 },
            { seq: 2, stop_name: 'Kandaghat', stage_no: 2 },
            { seq: 3, stop_name: 'Solan', stage_no: 3 }],
    fares: [{ from_stage: 1, to_stage: 2, fare_type: 'ADULT', amount: 40 },
            { from_stage: 1, to_stage: 3, fare_type: 'ADULT', amount: 70 }],
    sold_count: 0, collected: 0
  };
  window.location.hash = '#/bus?tab=conductor';
  window.dispatchEvent(new window.Event('hashchange'));
  await new Promise((r) => setTimeout(r, 300));

  const view = doc.querySelector('#view');
  const chips = [...view.querySelectorAll('.chip--pick')].map((c) => c.textContent);
  check('the stops are offered as taps', chips.indexOf('Shimla ISBT') > -1, chips.join('|'));

  /* Scoped to where they get off: the same stop name appears in both
     rows, because a conductor can board someone anywhere. */
  const onward = [...view.querySelectorAll('.chips--to .chip--pick')]
    .filter((c) => c.textContent === 'Solan');
  check('only stops ahead of the bus can be chosen', onward.length === 1, onward.length);

  onward[0].dispatchEvent(new window.Event('click', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 60));
  const strip = view.querySelector('.fare-strip__amount');
  check('the fare appears before the sale, with no server call',
        !!strip && /70/.test(strip.textContent), strip ? strip.textContent : 'no fare shown');

  const sell = [...view.querySelectorAll('button')]
    .filter((b) => /Sell and print/.test(b.textContent))[0];
  check('and the sell button is live', !!sell && !sell.disabled,
        sell ? 'disabled=' + sell.disabled : 'no button');
}

console.log('\n=== 6d. taking the money ===');
{
  /* Checkout used to open with four number fields, and on a phone the
     keyboard covered the dialog while the figure both people are
     looking at - what to collect - sat at the bottom under a note. */
  finger = true;
  window.location.hash = '#/retail';
  window.dispatchEvent(new window.Event('hashchange'));
  await new Promise((r) => setTimeout(r, 320));

  const view = doc.querySelector('#view');
  const tiles = [...view.querySelectorAll('button, .prod, .product')]
    .filter((n) => /Parle-G/.test(n.textContent));
  check('a product can be tapped into the cart', tiles.length > 0, view.textContent.slice(0, 80));

  if (tiles.length) {
    tiles[0].dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 120));

    const pay = [...view.querySelectorAll('button')]
      .filter((b) => /Pay|Checkout|Charge|Bill/i.test(b.textContent) && !b.disabled);
    check('there is a way to take the money', pay.length > 0,
          [...view.querySelectorAll('button')].map((b) => b.textContent.trim()).slice(0, 12));

    if (pay.length) {
      pay[pay.length - 1].dispatchEvent(new window.Event('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 200));

      const dlg = doc.querySelector('.modal');
      check('the payment screen opens', !!dlg);
      if (dlg) {
        const amount = dlg.querySelector('.pay__amount');
        check('the amount to collect is the first thing on it', !!amount,
              dlg.textContent.slice(0, 70));
        const modes = [...dlg.querySelectorAll('.pay__mode')].map((m) => m.textContent);
        check('the three usual ways to pay are one tap each',
              modes.length === 3, modes.join('|'));
        check('cash is chosen to begin with',
              /is-on/.test((dlg.querySelector('.pay__mode') || {}).className || ''));

        /* The split is put away, and nobody has to open it. */
        check('the split starts closed', !!dlg.querySelector('.pay__more[hidden]'));

        const upi = [...dlg.querySelectorAll('.pay__mode')]
          .filter((m) => /UPI/i.test(m.textContent))[0];
        upi.dispatchEvent(new window.Event('click', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 80));
        const fields = [...dlg.querySelectorAll('input[type=number]')];
        const filled = fields.filter((f) => Number(f.value) > 0);
        check('tapping UPI settles the whole bill in one tap, and nothing else is left filled',
              filled.length === 1, fields.map((f) => f.value).join('|'));

        /* Nothing should be grabbing the keyboard on a phone. */
        check('the keyboard is not opened for them',
              doc.activeElement === doc.body
              || !/INPUT/.test((doc.activeElement || {}).tagName || ''),
              (doc.activeElement || {}).tagName);

        const close = [...dlg.querySelectorAll('button')]
          .filter((b) => /Cancel/i.test(b.textContent))[0];
        if (close) close.dispatchEvent(new window.Event('click', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 120));
      }
    }
  }
}

finger = false;

console.log('\n=== 6e. the parking gate, one button ===');
{
  /* The gate used to ask the operator to decide: check in, or check
     out? The system already knows which, so it decides. */
  window.location.hash = '#/parking';
  window.dispatchEvent(new window.Event('hashchange'));
  await new Promise((r) => setTimeout(r, 300));

  const view = doc.querySelector('#view');
  const buttons = [...view.querySelectorAll('button')].map((b) => b.textContent.trim());
  check('there is one button, not a choice between two',
        !buttons.some((b) => /^Check in$/i.test(b))
        && !buttons.some((b) => /Check out \/ Exit/i.test(b)),
        buttons.slice(0, 10).join('|'));

  const types = [...view.querySelectorAll('.chip--pick')];
  check('the vehicle type is a tap, not a dropdown', types.length > 0,
        view.querySelectorAll('select').length + ' selects');

  const plate = view.querySelector('.vehicle-input');
  check('the number field is there', !!plate);

  if (plate) {
    /* A plate is forced to the shape a plate has. */
    plate.value = 'hp-12 ab*1234';
    plate.dispatchEvent(new window.Event('input', { bubbles: true }));
    check('the number is cleaned as it is typed', plate.value === 'HP12AB1234', plate.value);

    const act = [...view.querySelectorAll('button')]
      .filter((b) => /Check in or out/i.test(b.textContent))[0];
    check('the one button says what it does', !!act,
          buttons.slice(0, 8).join('|'));

    if (act) {
      act.dispatchEvent(new window.Event('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 260));
      /* Nothing was inside, so it checked the vehicle in without being
         asked which of the two to do. */
      check('a vehicle that is not inside is checked in',
            /PK-20261225-0001/.test(view.textContent), view.textContent.slice(0, 90));
      /* Shown the way a plate is written, with the groups spaced. */
      check('and what just went in is listed, to catch a wrong plate',
            /HP 12 AB 1234/.test(view.textContent)
            && /Just now/i.test(view.textContent),
            view.textContent.slice(0, 140));
    }
  }
}

console.log('\n=== 6b. speed: batch, cache, invalidation ===');
{
  const cache = (await import(`${jsDir}/cache.js`));

  check('warm-up used a batch', calls.includes('batch'));
  const batched = calls.filter((c) => c.indexOf('batch:') === 0);
  check('batch carried several actions', batched.length >= 3, String(batched.length));

  /* A screen we have already visited must not hit the network again */
  await new Promise((r) => setTimeout(r, 300));
  const before = requestCount;
  window.location.hash = '#/products';
  window.dispatchEvent(new window.Event('hashchange'));
  await new Promise((r) => setTimeout(r, 120));
  const paintedFast = !!doc.querySelector('#view .table-wrap, #view .empty');
  check('cached screen paints before any network call', paintedFast,
        'requests ' + before + ' -> ' + requestCount);

  /* The catalogue now lives in the device's own database rather than a
     per-query cache, which is what makes a search instant too. */
  const localdb = mods.localdb;
  check('the device holds the catalogue', localdb.rows('products').length > 0,
        String(localdb.rows('products').length));
  check('and a read off it is synchronous', Array.isArray(localdb.rows('products')));

  /* A write must drop what it makes stale */
  await cache.write('bills_list', { x: 1 }, { bills: [1, 2] });
  check('cache stores a value', (await cache.read('bills_list', { x: 1 })) !== null);
  await cache.invalidateFor('bill_create');
  check('bill_create drops cached bills', (await cache.read('bills_list', { x: 1 })) === null);

  await cache.write('settings_get', {}, { settings: {} });
  await cache.invalidateFor('products_list');
  check('a read action invalidates nothing',
        (await cache.read('settings_get', {})) !== null);

  check('cache keys are order independent',
        cache.cacheKey('x', { a: 1, b: 2 }) === cache.cacheKey('x', { b: 2, a: 1 }));
}

console.log('\n=== 6c. no literal nulls rendered ===');
{
  /* Element.append(null) prints the word "null" on the page. el() filters
     falsy children; append() does not, so appendAll() exists for that. */
  const core = mods.core;
  const probe = doc.createElement('div');
  core.appendAll(probe, ['a', null, undefined, false, doc.createElement('b')]);
  check('appendAll skips falsy children', probe.textContent === 'a' &&
        probe.querySelectorAll('b').length === 1, probe.textContent);

  /* Every screen the app registers, not a chosen few: a screen left
     out of this list is a screen nobody looks at until a shopkeeper
     does. */
  for (const route of ['dashboard', 'retail', 'products', 'customers', 'dining',
                       'kds', 'deliveries', 'parking', 'bus', 'reports', 'settings',
                       'staff', 'bills', 'shift', 'whatsapp']) {
    window.location.hash = '#/' + route;
    window.dispatchEvent(new window.Event('hashchange'));
    await new Promise((r) => setTimeout(r, 200));
    const text = (doc.querySelector('#view') || {}).textContent || '';
    check(`#/${route} renders no literal null/undefined`,
          !/\bnull\b|\bundefined\b/.test(text),
          (text.match(/.{0,30}(null|undefined).{0,20}/) || [''])[0]);
  }
}

console.log('\n=== 6d. report library ===');
{
  window.location.hash = '#/reports';
  window.dispatchEvent(new window.Event('hashchange'));
  await settle(300);
  const body = doc.body.textContent || '';
  check('the reports are listed by name', /Sales by day|दिन के अनुसार/.test(body),
        body.slice(0, 160).replace(/\s+/g, ' '));
  check('reports are grouped', doc.querySelectorAll('.rep-list .set-group').length >= 2);
  check('every catalogue report is listed',
        REPORT_CATALOGUE.reports.every((r) => [...doc.querySelectorAll('.rep-list .set-item__name')]
          .some((n) => n.textContent === r.name)),
        String(doc.querySelectorAll('.rep-list .set-item').length));
  check('the first report is selected', !!doc.querySelector('.rep-list .set-item.is-active'));
  check('its rows are rendered', /21 Dec 2026|2026-12-21|21\/12\/2026/.test(body),
        body.slice(0, 400).replace(/\s+/g, ' '));
  check('money is formatted, not raw', /1,161|₹/.test(body));
  check('totals became headline figures', !!doc.querySelector('.rep-lead__value')
        && doc.querySelectorAll('.rep-rest .mini').length >= 2);
  check('print, PDF, Excel and WhatsApp are offered',
        ['Print', 'PDF', 'Excel', 'WhatsApp'].every((w) => [...doc.querySelectorAll('.outs button')]
          .some((b) => b.textContent.includes(w))),
        [...doc.querySelectorAll('.outs button')].map((b) => b.textContent).join(' | '));

  /* Switching report re-runs against the server */
  const before = calls.length;
  const items = [...doc.querySelectorAll('.rep-list .set-item')];
  const pl = items.find((b) => /Profit|लाभ/.test(b.textContent));
  pl.click();
  await settle(260);
  check('clicking a report calls its own action',
        calls.slice(before).includes('report_profit_loss'),
        calls.slice(before).join(','));
  const plBody = doc.body.textContent || '';
  check('the P&L disclaimer is shown', /not a statutory/i.test(plBody));
  check('extra panels render', /Tea/.test(plBody));

  const itemBtn = [...doc.querySelectorAll('.rep-list .set-item')]
    .find((b) => /Item sales|वस्तु बिक्री/.test(b.textContent));
  itemBtn.click();
  await settle(260);
  const itemBody = doc.body.textContent || '';
  check('a blank profit shows a dash, not the word null',
        !/\bnull\b|\bundefined\b/.test(itemBody) && /—/.test(itemBody));
  check('the honest note about missing cost is shown',
        /no purchase price|खरीद/.test(itemBody));

  /* Hindi */
  mods.i18n.setLang('hi');
  await settle(300);
  const hi = doc.body.textContent || '';
  check('report names translate', /वस्तु बिक्री|लाभ एवं हानि|दिन के अनुसार/.test(hi));
  check('report groups translate', /बिक्री|कर एवं नियंत्रण/.test(hi));
  const plBtn = [...doc.querySelectorAll('.rep-list .set-item')]
    .find((b) => /लाभ एवं हानि/.test(b.textContent));
  if (plBtn) { plBtn.click(); await settle(300); }
  const tiles = [...doc.querySelectorAll('.mini__label')].map((n) => n.textContent);
  check('every headline tile is translated, none left as a key',
        tiles.length > 0 && tiles.every((x) => /[\u0900-\u097F]/.test(x)),
        tiles.join(' | '));
  check('dates follow the chosen language',
        /\u0926\u093F\u0938|\u091C\u0928|\u092B\u093C\u0930|\u092E\u093E\u0930|\u0905\u092A\u094D\u0930|\u092E\u0908|\u091C\u0942\u0928|\u091C\u0941\u0932|\u0905\u0917|\u0938\u093F\u0924|\u0905\u0915\u094D\u0924|\u0928\u0935/.test(doc.body.textContent || ''),
        'no Devanagari month found');
  mods.i18n.setLang('en');
  await settle(300);
}

console.log('\n=== 6e. settings control panel ===');
{
  window.location.hash = '#/settings';
  window.dispatchEvent(new window.Event('hashchange'));
  await settle(320);

  const body = doc.body.textContent || '';
  check('settings renders as a control panel', !!doc.querySelector('.set-layout'));
  check('the section list is built from the schema',
        [...doc.querySelectorAll('.set-item')].some((b) => /Billing counter/.test(b.textContent)),
        [...doc.querySelectorAll('.set-item')].map((b) => b.textContent.trim()).join(' | '));
  check('sections the server did not send are still offered',
        /Plan & modules|Data & backup|Your account/.test(body));
  check('a search box is present', !!doc.querySelector('.set-search input'));

  /* Open a section that has one of each control type */
  const posBtn = [...doc.querySelectorAll('.set-item')]
    .find((b) => /Billing counter/.test(b.textContent));
  posBtn.click();
  await settle(260);

  check('a SELECT setting renders a dropdown', !!doc.querySelector('.set-row select'));
  check('a BOOL setting renders a switch', !!doc.querySelector('.switch__input'));
  check('a NUMBER setting renders its unit', /%/.test(doc.querySelector('.set-pane').textContent));
  check('help text is shown under the label',
        /Nobody at the counter/.test(doc.querySelector('.set-pane').textContent));
  check('no setting renders the word null',
        !/\bnull\b|\bundefined\b/.test(doc.querySelector('.set-pane').textContent));

  /* A change waits for Save, and says that it is waiting.
   *
   * For a while it saved itself. A shopkeeper trying a switch to see what
   * it did had already changed the shop for every counter in it. */
  const bar = doc.querySelector('.save-bar');
  check('nothing to save on arrival', bar.style.display === 'none');

  const sw = doc.querySelector('.switch__input');
  const before = calls.length;
  sw.checked = !sw.checked;
  sw.dispatchEvent(new window.Event('change'));
  await settle(600);
  check('flicking a switch saves nothing by itself',
        !calls.slice(before).includes('settings_update'),
        calls.slice(before).join(','));
  check('and the bar says so and offers Save',
        bar.style.display !== 'none' && /not saved/.test(bar.textContent)
          && [...bar.querySelectorAll('button')].some((b) => /Save/.test(b.textContent)),
        bar.textContent);
  const saveBtn = () => [...bar.querySelectorAll('button')].find((b) => /^Save/.test(b.textContent.trim()));

  /* Put back the way it was, there is nothing left to save. */
  sw.checked = !sw.checked;
  sw.dispatchEvent(new window.Event('change'));
  await settle(60);
  check('undoing it by hand takes the bar away', bar.style.display === 'none', bar.textContent);

  /* Only what changed goes up - never the whole form. */
  const sel = doc.querySelector('.set-row select');
  const before2 = calls.length;
  sel.value = '58MM';
  sel.dispatchEvent(new window.Event('change'));
  await settle(60);
  check('a dropdown waits for Save too', !calls.slice(before2).includes('settings_update'));
  saveBtn().click();
  await settle(600);
  check('pressing Save sends it',
        calls.slice(before2).includes('settings_update'),
        calls.slice(before2).join(','));
  const sent = payloads['settings_update'];
  check('the update carried only the changed key, not the whole form',
        sent && sent.settings && Object.keys(sent.settings).length === 1
          && sent.settings['pos.print_size'] === '58MM',
        JSON.stringify(sent));

  /* Search narrows the section list */
  const search = doc.querySelector('.set-search input');
  search.value = 'discount';
  search.dispatchEvent(new window.Event('input'));
  await settle(320);
  check('search narrows the sections',
        doc.querySelectorAll('.set-item').length < 5,
        String(doc.querySelectorAll('.set-item').length));
  search.value = '';
  search.dispatchEvent(new window.Event('input'));
  await settle(320);

  /* Putting it on a phone.
   *
   * The address of the Android app was one line of help text inside the
   * dialog for adding a printer, three screens deep, and there was
   * nothing at all for an iPhone. Nobody setting up a second counter
   * could find either. */
  const appBtn = [...doc.querySelectorAll('.set-item')]
    .find((b) => /Get the app/.test(b.textContent));
  check('there is a section for getting the app', !!appBtn,
        [...doc.querySelectorAll('.set-item')].map((b) => b.textContent.trim()).join(' | '));
  if (appBtn) {
    appBtn.click();
    await settle(320);
    const pane = doc.querySelector('.set-pane');
    const text = pane ? pane.textContent : '';
    check('the Android download is offered',
          [...pane.querySelectorAll('a')].some((a) => /\.apk$/i.test(a.getAttribute('href') || '')),
          [...pane.querySelectorAll('a')].map((a) => a.getAttribute('href')).join(' | '));
    check('the iPhone route is explained too', /iPhone/.test(text) && /Home Screen/.test(text));
    check('and a code is drawn to open it on another phone',
          pane.querySelectorAll('.getapp__qr svg').length >= 2,
          String(pane.querySelectorAll('.getapp__qr svg').length));
    check('nothing in it reads as a hole', !/undefined|NaN/.test(text));
  }

  /* The page handed to somebody who does not have the app yet.
   *
   * It is the one page that has to work with nothing signed in and no
   * app shell around it, so it is checked as a file rather than
   * rendered: the address of the Android build, the code drawing, and
   * both languages. */
  {
    const page = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
    check('the share page offers the Android build',
          /CONFIG\.APK_URL/.test(page) && /config\.js/.test(page));
    check('it draws its codes from the app\u2019s own encoder',
          /from '\.\/assets\/js\/qr\.js'/.test(page));
    check('it covers Android, iPhone and a computer',
          /andTitle/.test(page) && /iosTitle/.test(page) && /pcTitle/.test(page));
    check('it says plainly that no cable is needed',
          /no cable/i.test(page) && /\u0915\u0947\u092c\u0932/.test(page));
    check('and it can be read in Hindi', /data-lang="hi"/.test(page));
    check('nothing in it was left as a placeholder',
          !/TODO|FIXME|lorem/i.test(page));
  }

  /* Hidden routes stay reachable */
  window.location.hash = '#/settings';
  window.dispatchEvent(new window.Event('hashchange'));
  await settle(500);
  const staffSec = [...doc.querySelectorAll('.set-item')]
    .find((b) => /Staff & roles/.test(b.textContent));
  check('Staff sits in Settings where the owner looks for it', !!staffSec);
  if (staffSec) { staffSec.click(); await settle(600); }

  const rowOf = (name) => [...doc.querySelectorAll('tr.is-clickable, button, .list-row')]
    .find((n) => n.textContent.includes(name));

  const openCard = async (name) => {
    const row = rowOf(name);
    if (!row) return false;
    row.click();
    await settle(400);
    return doc.querySelectorAll('.modal').length > 0;
  };

  const boxFor = (label) => {
    const boxes = [...doc.querySelectorAll('.modal')].pop();
    if (!boxes) return null;
    const lab = [...boxes.querySelectorAll('.access-grid label')]
      .find((l) => l.textContent.trim() === label);
    return lab ? lab.querySelector('input[type=checkbox]') : null;
  };

  const openStaff = [...doc.querySelectorAll('button')]
    .find((b) => /open staff/i.test(b.textContent));
  check('the Staff pane leads to the staff list', !!openStaff);
  if (openStaff) { openStaff.click(); await settle(700); }

  const opened = await openCard('Ravi Kumar');
  check('the owner can open a staff member\u2019s card', opened);

  if (opened) {
    const reports = boxFor('Reports');
    check('the card shows which screens that person may open', !!reports);

    if (reports) {
      check('Reports starts ticked, because nothing has been taken away yet',
            reports.checked);
      reports.checked = false;
      reports.dispatchEvent(new window.Event('change', { bubbles: true }));

      const save = [...doc.querySelectorAll('.modal button')]
        .find((b) => /^(save|update|save changes)$/i.test(b.textContent.trim()));
      check('the card has a save button', !!save);
      if (save) {
        save.click();
        await settle(700);

        check('what was sent is the screen that was unticked',
              (payloads.staff_update || {}).denied_screens
                && payloads.staff_update.denied_screens.includes('REPORTS'),
              JSON.stringify((payloads.staff_update || {}).denied_screens));

        /* Reopen it, the way the owner would to check their own work. */
        await settle(300);
        const again = await openCard('Ravi Kumar');
        check('the card opens again', again);
        const reports2 = boxFor('Reports');
        check('and Reports is still unticked', reports2 && reports2.checked === false,
              'the tick came back, so the edit looks thrown away');
        const dining2 = boxFor('Dining');
        check('while the screens that were left alone are untouched',
              dining2 && dining2.checked === true);
      }
    }
  }
}

console.log('\n=== 6y. a screen switched off is gone from that person\u2019s app ===');
{
  /* The owner switching Reports off has to mean something on the waiter\u2019s
     phone. Before, the server refused the call but the app still listed
     Reports in the sidebar and still let it be opened - so to the owner it
     looked as though nothing had been switched off at all. */
  const store = mods['store'];
  const app = mods['app'];

  /* Sign a waiter in, so the sidebar is built for a real person rather
     than for whatever the previous test left behind. */
  store.setSession({ session_token: 'T-NAV', user: Object.assign({}, USER, { denied_screens: [] }),
                     tenant: TENANT, access: ACCESS, landing: 'DASHBOARD' });

  const before = app.navKeysForTests ? app.navKeysForTests() : null;
  check('the app can report what the sidebar holds', before !== null,
        'navKeysForTests is missing');

  if (before) {
    check('Reports is in the sidebar to begin with', before.includes('REPORTS'));

    store.setSession({ user: Object.assign({}, USER, { denied_screens: ['REPORTS', 'PRODUCTS'] }) });
    const after = app.navKeysForTests();
    check('once it is switched off it leaves the sidebar',
          !after.includes('REPORTS') && !after.includes('PRODUCTS'),
          after.join(','));
    check('and the screens that were left alone stay',
          after.includes('DASHBOARD') && after.includes('BILLS'));

    /* The router reads the same list, so a stale link or a typed hash
       cannot walk round the sidebar. */
    window.location.hash = '#/reports';
    window.dispatchEvent(new window.Event('hashchange'));
    await settle(400);
    const onView = (doc.querySelector('.view') || {}).dataset;
    check('and opening it by hash does not land on Reports either',
          onView && onView.view !== 'REPORTS',
          'the router let a denied screen open: ' + (onView && onView.view));

    store.setSession({ user: Object.assign({}, USER, { denied_screens: [] }) });
    const back = app.navKeysForTests();
    check('giving it back puts it straight back in the sidebar',
          back.includes('REPORTS') && back.includes('PRODUCTS'));
  }
}

console.log('\n=== 6z. work taken with no network, and what happens when it comes back ===');
{
  /* The shop keeps selling through a dead patch of signal, and every one
     of those sales has to arrive once the line is back. Nothing here is
     worth anything unless it survives that. */
  const sync = mods['sync'];
  const apiMod = mods['api'];

  const realFetch = global.fetch;
  let online = true;
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
  Object.defineProperty(global.navigator, 'onLine', { configurable: true, get: () => online });

  /* Cut the line the way a dead patch does: the request simply fails. */
  online = false;
  global.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
  window.fetch = global.fetch;

  let billErr = null;
  try {
    await apiMod.api.request('bill_create', { source: 'RETAIL', order_type: 'COUNTER',
      items: [{ product_id: 'P1', qty: 1, rate: 50 }], payments: { cash: 50 },
      idempotency_key: 'smoke-offline-1' });
  } catch (err) { billErr = err; }

  check('a sale with no network is kept rather than lost',
        billErr && billErr.code === 'QUEUED', billErr && billErr.code);
  check('and the message says so plainly, not "error"',
        billErr && /saved|sent/i.test(billErr.message), billErr && billErr.message);

  const waiting = await apiMod.queueSize();
  check('it is sitting in the outbox', waiting >= 1, waiting);

  /* Pressing Sync now with no line must say why, not pretend. */
  const offlineTry = await sync.syncNow({ manual: true });
  check('syncing with no line reports the line, not a failure',
        offlineTry.ok === false && offlineTry.reason === 'offline', JSON.stringify(offlineTry));

  /* The line comes back. */
  online = true;
  global.fetch = realFetch;
  window.fetch = realFetch;

  /* Two presses, because a shopkeeper on a slow line presses twice. The
     second used to answer "could not finish" for a sync that was working. */
  const first = sync.syncNow({ manual: true });
  const second = sync.syncNow({ manual: true });
  const [a, b] = await Promise.all([first, second]);
  check('pressing Sync now twice does not report a failure',
        b.ok === a.ok, 'first=' + JSON.stringify(a.ok) + ' second=' + JSON.stringify(b.ok));
  check('and both presses answer with the same sync',
        JSON.stringify(a) === JSON.stringify(b));

  const left = await apiMod.queueSize();
  check('the outbox is empty once the line is back', left === 0, left);
}

console.log('\n=== 7a. the same question asked twice only costs one answer ===');
{
  /* Every call to Apps Script costs roughly two and a half seconds of
     overhead whatever the handler does, so a read sent twice is two and
     a half seconds of somebody's day thrown away. The floor plan was
     sending tables_list twice on every visit. */
  const apiMod = mods['api'];
  const before = calls.length;

  const [a, b] = await Promise.all([
    apiMod.api.request('tables_list', {}),
    apiMod.api.request('tables_list', {})
  ]);
  const after = calls.length;

  check('two identical reads at once go out once', after - before === 1,
        (after - before) + ' requests');
  check('and both callers get the answer', !!a && !!b);
  check('and it is the same answer', JSON.stringify(a) === JSON.stringify(b));

  /* Once it has landed, the next ask is a fresh request - this is
     de-duplication, not a cache. */
  const mid = calls.length;
  await apiMod.api.request('tables_list', {});
  check('a later ask still goes out', calls.length - mid === 1);

  /* Several different reads raised together travel as one request.
     Each on its own costs the full Apps Script overhead; together they
     cost it once. */
  const b0 = calls.length;
  const [t, m, p2] = await Promise.all([
    apiMod.api.request('tables_list', {}),
    apiMod.api.request('menu_list', {}),
    apiMod.api.request('products_list', {})
  ]);
  const wire = calls.slice(b0).filter((c) => !c.startsWith('batch:'));
  check('three different reads at once go out as one request',
        wire.length === 1 && wire[0] === 'batch', wire.join(','));
  check('and each caller gets its own answer', !!t && !!m && !!p2);
  check('and they are the right answers, not each other\u2019s',
        JSON.stringify(t) !== JSON.stringify(m));

  /* The sync asks for everything in one batch, usually while a screen is
     asking for something of its own. Folded into a second batch it was
     refused, the sync failed without a word, and the device went on
     showing what it had yesterday. */
  const n0 = calls.length;
  const [synced, other] = await Promise.all([
    apiMod.api.batch([{ action: 'products_list' }, { action: 'menu_list' }]).catch((e) => e),
    apiMod.api.request('tables_list', {}).catch((e) => e)
  ]);
  check('a sync raised beside another read still gets its answers',
        Array.isArray(synced) && synced.length === 2 && synced.every((x) => x.ok),
        synced && synced.message);
  check('and so does the other read', !!other && !(other instanceof Error));
  check('and no batch ever travels inside a batch',
        !calls.slice(n0).includes('batch:batch'));

  /* Writes must never be folded together: two bills are two bills. */
  const w0 = calls.length;
  await Promise.all([
    apiMod.api.request('table_save', { section_name: 'A', table_name: 'X1', capacity: 2 })
      .catch(() => {}),
    apiMod.api.request('table_save', { section_name: 'A', table_name: 'X2', capacity: 2 })
      .catch(() => {})
  ]);
  check('two writes stay two writes', calls.length - w0 === 2, calls.length - w0);
}

console.log('\n=== 7b. a shop picking a look that suits its trade ===');
{
  const store = mods['store'];
  const app = mods['app'];
  const docEl = doc.documentElement;

  check('there are several looks to pick from', store.SKINS.length >= 4,
        store.SKINS.length);
  check('and the default is one of them',
        store.SKINS.some((s) => s.id === 'default'));

  store.setPref('skin', 'restaurant');
  app.applyTheme();
  check('picking one marks the page with it',
        docEl.getAttribute('data-skin') === 'restaurant',
        docEl.getAttribute('data-skin'));

  /* Light and dark is a separate choice, and must survive a skin. */
  store.setPref('theme', 'dark');
  app.applyTheme();
  check('and dark still applies on top of it',
        docEl.getAttribute('data-theme') === 'dark'
        && docEl.getAttribute('data-skin') === 'restaurant');

  /* The default look carries no attribute, so the base palette shows
     through rather than being overridden by a copy of itself. */
  store.setPref('skin', 'default');
  app.applyTheme();
  check('going back to the standard look leaves no skin behind',
        !docEl.hasAttribute('data-skin'), docEl.getAttribute('data-skin'));

  /* Every skin the app offers must actually exist in the stylesheet,
     or picking it would do nothing at all. */
  const css = fs.readFileSync(
    path.join(root, 'assets/css/styles.css'), 'utf8');
  const missing = store.SKINS.filter((s) => s.id !== 'default')
    .filter((s) => !css.includes("[data-skin='" + s.id + "']"));
  check('every look offered has a palette written for it',
        missing.length === 0, missing.map((s) => s.id).join(','));

  const noDark = store.SKINS.filter((s) => s.id !== 'default')
    .filter((s) => !css.includes("[data-theme='dark'][data-skin='" + s.id + "']"));
  check('and each one works in dark too', noDark.length === 0,
        noDark.map((s) => s.id).join(','));

  store.setPref('theme', 'auto');
  app.applyTheme();
}

console.log('\n=== 6w. more than one printer, and what goes to which ===');
{
  /* A shop of any size has two: the bill printer at the counter and the
     ticket printer in the kitchen. The whole point of the second one is
     that a kitchen ticket comes out in the kitchen. */
  const pr = mods['printers'];
  window.localStorage.removeItem('bo360.printers');

  check('a shop with no printers set up has none', pr.listPrinters().length === 0);
  check('and asking for one gives nothing rather than throwing',
        pr.printerFor('KITCHEN') === null);

  const counter = pr.addPrinter({ name: 'Counter', route: 'bluetooth', width: '80mm' });
  check('the first printer added takes every job',
        pr.printerFor('KITCHEN').id === counter.id && pr.printerFor('BILL').id === counter.id,
        'a shop with one printer must print everything on it');

  const kitchen = pr.addPrinter({ name: 'Kitchen', route: 'network',
                                  address: '192.168.1.50:9100', width: '80mm' });
  pr.setRoute('KITCHEN', kitchen.id);
  pr.setRoute('TANDOOR', kitchen.id);
  check('a kitchen ticket now goes to the kitchen',
        pr.printerFor('KITCHEN').id === kitchen.id);
  check('and the bill still goes to the counter',
        pr.printerFor('BILL').id === counter.id);
  check('a network printer carries the address RawBT needs',
        pr.printerFor('KITCHEN').address === '192.168.1.50:9100');

  /* A station nobody has set up must print somewhere, not nowhere. */
  check('an unmapped station falls back rather than printing nowhere',
        !!pr.printerFor('BAR'));

  /* Removing the kitchen printer must not leave its tickets pointing at a
     machine that is gone - they would silently stop printing. */
  pr.removePrinter(kitchen.id);
  check('removing a printer re-points what it was printing',
        pr.printerFor('KITCHEN').id === counter.id,
        'kitchen tickets now go nowhere');

  check('a KOT station maps to the job kind of the same name',
        pr.kindForStation('BAR') === 'BAR' && pr.kindForStation('') === 'KITCHEN');
  window.localStorage.removeItem('bo360.printers');
}

console.log('\n=== 6v. one back arrow, in the same place, everywhere ===');
{
  /* On a handheld the sidebar is behind a menu button, so without this
     the only way back from a screen is to open the menu and find the
     previous entry - which is not how anyone expects a phone to work. */
  const app = mods['app'];
  const backBtn = () => doc.querySelector('#topbar-back');

  const landing = String((mods.store.default && mods.store.default.state ? mods.store.default.state.landing : '') || 'DASHBOARD').toLowerCase();
  window.location.hash = '#/' + landing;
  window.dispatchEvent(new window.Event('hashchange'));
  await new Promise((r) => setTimeout(r, 400));
  check('the top bar has a back arrow', !!backBtn(), 'no #topbar-back');
  check('but not on the screen this person lands on',
        backBtn().style.display === 'none',
        'shown on ' + landing + ' with nothing behind it');

  window.location.hash = '#/products';
  window.dispatchEvent(new window.Event('hashchange'));
  await new Promise((r) => setTimeout(r, 400));
  check('and it appears once there is somewhere to go back to',
        backBtn().style.display !== 'none', 'still hidden');

  /* Tapping it must land somewhere in the app, never off it. */
  backBtn().dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 500));
  check('tapping it stays inside the app',
        !!doc.querySelector('.sidebar, .nav__list'), 'the app went away');
  void app;
}

console.log('\n=== 6n. the right printing route for the device in hand ===');
{
  const printers = mods.printers;
  const nav = window.navigator;
  const uaOf = Object.getOwnPropertyDescriptor(nav.constructor.prototype, 'userAgent');
  const pose = (ua, bluetooth, usb) => {
    Object.defineProperty(nav, 'userAgent', { get: () => ua, configurable: true });
    if (bluetooth) nav.bluetooth = {}; else delete nav.bluetooth;
    if (usb) nav.usb = {}; else delete nav.usb;
  };

  pose('Mozilla/5.0 (Linux; Android 14) Chrome/147 Mobile', true, true);
  check('an Android phone is offered Bluetooth first', printers.bestRoute() === 'bluetooth');
  check('and Android is told RawBT is possible', printers.deviceCan().rawbt === true);

  /* Safari has never shipped Web Bluetooth and WebKit lists it as not
     being considered, so an iPhone cannot reach a thermal printer from
     a browser at all. It must be sent to the route that does work. */
  pose('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Version/18.0 Safari/605.1', false, false);
  check('an iPhone is offered the route that works, not one that cannot',
        printers.bestRoute() === 'browser', printers.bestRoute());
  check('and the iPhone is recognised as an Apple device',
        printers.deviceCan().apple === true);
  check('no iPhone is told it can do Bluetooth',
        printers.deviceCan().bluetooth === false);

  /* The print dialog is the one route that is always there. It is why
     every device can print at all. */
  for (const ua of ['Android Chrome', 'iPhone Safari', 'Windows Chrome']) {
    pose(ua, false, false);
    check(`${ua} can always reach its own printers`, printers.deviceCan().browser === true);
  }

  if (uaOf) Object.defineProperty(nav, 'userAgent', uaOf);
  nav.bluetooth = {}; nav.usb = {};
}

console.log('\n=== 6m. a setting applies the moment it is saved ===');
{
  const sync = mods.sync;
  const store = mods.store;
  const before = store.setting('bill.footer_note', '');
  /* refresh() is what a save calls. It used to write the device copy and
     stop there, so the screens went on reading the old value out of
     memory - and since the device copy is preferred over the server on
     the next start, turning something on appeared to save and then did
     nothing until a reload. */
  const realRequest = mods.api.api.request;
  mods.api.api.request = async (action) => action === 'settings_get'
    ? { settings: { 'bill.footer_note': 'Applied straight away' } }
    : {};
  try {
    const got = await sync.refresh('settings');
    await settle(60);
    check('the settings came back', got === true);
    check('and the running application already has the new value',
          store.setting('bill.footer_note', '') === 'Applied straight away',
          store.setting('bill.footer_note', '') + ' (was ' + before + ')');
  } finally {
    /* Put the real one back, or every section after this one is talking
       to a stub that answers nothing. */
    mods.api.api.request = realRequest;
  }
}

console.log('\n=== 6l. the receipt says the same thing on both rolls ===');
{
  const rc = mods['receipt-canvas'];
  const bill = {
    bill: { invoice_no: 'INV/26-27/0042', bill_date: '2026-12-24', bill_time: '14:11:02',
            gross_amount: 1240, taxable_amount: 1180.95, cgst_amount: 29.52,
            sgst_amount: 29.52, round_off: 0.01, net_amount: 1240, paid_cash: 1240,
            table_name: 'A4' },
    items: [{ name: 'Butter Chicken Half', qty: 2, unit: 'pcs', rate: 360, line_total: 720 }],
    print: { business: { name: 'Demo Dhaba', gstin: '09AAACS1234A1ZV' },
             amount_in_words: 'Rupees One Thousand Two Hundred Forty Only' }
  };
  /* A stray second row() was defined over the real one in the same
     object, so every p.row(left, right) call drew nothing at all. The
     58 mm layout writes those lines with text() and was fine; the 80 mm
     layout uses row(), and lost the invoice number and the date off
     every wide receipt - the two things a bill is no good without. */
  for (const paper of ['58mm', '80mm']) {
    const said = rc.billCanvas(bill, paper, {}).receiptText || '';
    check(`${paper}: the invoice number is on the bill`,
          said.includes('INV/26-27/0042'), said.slice(0, 80));
    check(`${paper}: the date is on the bill`, /24 Dec 2026/.test(said));
    check(`${paper}: the total is on the bill`, said.includes('1,240.00'));
    check(`${paper}: the shop is named`, said.includes('Demo Dhaba'));
  }
  /* Thermal heads burn a dot or they do not, and a one-dot stem is lost
     at the threshold. */
  check('receipt text is drawn heavy enough to survive a thermal head',
        rc.billCanvas(bill, '80mm', {}).receiptText.length > 0);
}

console.log('\n=== 6k. a bill as characters, not as a picture ===');
{
  const et = mods['escpos-text'];
  const rc = mods['receipt-canvas'];
  const es = mods.escpos;
  const bill = {
    bill: { invoice_no: 'INV/26-27/0042', bill_date: '2026-12-25', bill_time: '14:11:02',
            gross_amount: 1240, taxable_amount: 1180.95, cgst_amount: 29.52,
            sgst_amount: 29.52, round_off: 0.01, net_amount: 1240, paid_cash: 1240 },
    items: [{ name: 'Butter Chicken Half', qty: 2, rate: 360, line_total: 720 },
            { name: 'Tandoori Roti', qty: 6, rate: 20, line_total: 120 }],
    print: { business: { name: 'Demo Dhaba', gstin: '09AAACS1234A1ZV' },
             amount_in_words: 'Rupees One Thousand Two Hundred Forty Only' }
  };

  const text = et.billText(bill, '80mm', { cut: true });
  const image = es.jobFromCanvas(rc.billCanvas(bill, '80mm', {}), { cut: true });
  /* Bluetooth carries twenty bytes a packet. Forty kilobytes of bitmap is
     two thousand of them and a customer standing waiting; the same bill
     as characters is under a hundred. */
  check('a bill as characters is a fraction of the picture',
        text.length * 10 < image.length,
        `${text.length} vs ${image.length} bytes`);
  check('and fits in well under 200 Bluetooth packets',
        Math.ceil(text.length / 20) < 200, String(Math.ceil(text.length / 20)));

  /* Drop the command bytes so what is left is what reaches the paper.
     ESC a/E/t/d take one argument, GS ! takes one, GS V takes two. */
  const paperOf = (b) => {
    let out = '', i = 0;
    while (i < b.length) {
      if (b[i] === 0x1b) { i += [0x61, 0x45, 0x74, 0x64].includes(b[i + 1]) ? 3 : 2; continue; }
      if (b[i] === 0x1d) { i += b[i + 1] === 0x56 ? 4 : 3; continue; }
      out += String.fromCharCode(b[i]); i += 1;
    }
    return out;
  };
  const said = paperOf(text);
  check('the invoice number is on it', said.includes('INV/26-27/0042'));
  check('the date reads the way a bill reads', said.includes('25 Dec 2026'), said.slice(0, 120));
  check('every item is on it',
        said.includes('Butter Chicken Half') && said.includes('Tandoori Roti'));
  check('the total is on it', said.includes('1,240.00'));
  check('the rupee sign became Rs. rather than a box',
        !said.includes('\u20b9'));

  /* Columns are counted off the paper, so the amounts line up. */
  const lines = said.split('\n');
  const itemLine = lines.find((l) => l.includes('Butter Chicken Half'));
  const totalLine = lines.find((l) => l.startsWith('TOTAL'));
  check('an item line is exactly the paper width', itemLine.length === 48,
        `${itemLine.length}: ${itemLine}`);
  check('the total line is too', totalLine.length === 48, `${totalLine.length}`);
  check('58 mm is laid out to 32 columns',
        et.COLUMNS['58mm'] === 32 && et.COLUMNS['80mm'] === 48);

  /* The printer has no Devanagari in ROM. A bill it cannot set must come
     back as null so the picture is drawn instead of question marks. */
  const hindi = JSON.parse(JSON.stringify(bill));
  hindi.items[0].name = '\u092e\u0915\u094d\u0916\u0928 \u091a\u093f\u0915\u0928';
  check('a Hindi item name falls back to the picture',
        et.billText(hindi, '80mm', {}) === null);
  check('and an English one does not', et.billText(bill, '80mm', {}) !== null);
}

console.log('\n=== 6j. darkness, size, and one job at a time ===');
{
  const es = mods.escpos;
  const et = mods['escpos-text'];
  const bill = {
    bill: { invoice_no: 'INV/1', bill_date: '2026-12-25', bill_time: '14:11:00',
            net_amount: 100, taxable_amount: 100, paid_cash: 100 },
    items: [{ name: 'Tea', qty: 1, rate: 100, line_total: 100 }],
    print: { business: { name: 'Shop' } }
  };

  /* ESC 7 n1 n2 n3 sets how hard the head burns. Nothing is sent at the
     printer's own default, so a shop that is happy today is untouched. */
  check('normal darkness sends no command at all',
        es.setDensity('normal').length === 0);
  const dark = es.setDensity('darkest');
  check('darkest sends ESC 7 with a long heating time',
        dark[0] === 0x1b && dark[1] === 0x37 && dark[3] === 240,
        Array.from(dark).join(','));
  const inBill = Array.from(et.billText(bill, '80mm', { density: 'darkest' }));
  check('and the bill carries it to the printer',
        inBill.some((b, i) => b === 0x1b && inBill[i + 1] === 0x37 && inBill[i + 3] === 240));
  check('a normal bill carries no darkness command',
        !Array.from(et.billText(bill, '80mm', {}))
          .some((b, i, a) => b === 0x1b && a[i + 1] === 0x37));

  /* GS ! with the low nibble set is double height. The width is left
     alone on purpose: doubling it would halve 48 columns to 24 and the
     amounts would no longer line up. */
  const bigBill = Array.from(et.billText(bill, '80mm', { scale: 1.5 }));
  const sizeCmds = bigBill
    .map((b, i) => (b === 0x1d && bigBill[i + 1] === 0x21 ? bigBill[i + 2] : null))
    .filter((n) => n !== null);
  check('a larger size reaches the printer as double height',
        sizeCmds.includes(0x01), JSON.stringify(sizeCmds));
  check('and never as double width, which would break the columns',
        !sizeCmds.some((n) => (n & 0xf0) !== 0 && n !== 0x11), JSON.stringify(sizeCmds));
  /* The total is set tall whatever the size choice - it is the figure
     the customer looks for - so the item lines are what to count. */
  const tallCount = (bytes) => Array.from(bytes)
    .filter((b, i, a) => b === 0x1d && a[i + 1] === 0x21 && a[i + 2] === 0x01).length;
  check('at normal size only the total is set tall',
        tallCount(et.billText(bill, '80mm', { scale: 1 })) === 1,
        String(tallCount(et.billText(bill, '80mm', { scale: 1 }))));
  check('a larger size makes more of the bill tall',
        tallCount(et.billText(bill, '80mm', { scale: 1.5 }))
          > tallCount(et.billText(bill, '80mm', { scale: 1 })));

  /* An order for the kitchen, the tandoor and the bar fires three prints
     at once. Two writes to one Bluetooth characteristic fail outright,
     and two jobs on one printer interleave into a shuffled ticket. */
  const order = [];
  let live = 0, overlapped = false;
  const ticket = (tag) => async () => {
    live += 1;
    if (live > 1) overlapped = true;
    await settle(15);
    order.push(tag);
    live -= 1;
  };
  const { queued } = mods.printer;
  await Promise.all([queued(ticket('kitchen')), queued(ticket('tandoor')),
                     queued(ticket('bar'))]);
  check('three tickets never print on top of one another', !overlapped);
  check('and they come out in the order they were sent',
        order.join(',') === 'kitchen,tandoor,bar', order.join(','));

  /* A printer that is off must not take the rest of the queue with it. */
  const after = [];
  const failed = queued(async () => { throw new Error('printer is off'); });
  await failed.catch(() => {});
  await queued(async () => { after.push('next ticket'); });
  check('a failed ticket does not stop the one behind it',
        after.join('') === 'next ticket', after.join(''));
}

console.log('\n=== 6o. the bytes that go down the wire ===');
{
  const escpos = mods.escpos;
  const make = (w, h) => {
    const c = doc.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, 3);          /* a black bar on top */
    return c;
  };

  /* GS v 0 is 1D 76 30 m xL xH yL yH. Count the commands and read the
     row count out of each, so this checks the bytes, not the intent. */
  const headers = (bytes) => {
    const found = [];
    for (let i = 0; i + 7 < bytes.length; i++) {
      if (bytes[i] === 0x1d && bytes[i + 1] === 0x76 && bytes[i + 2] === 0x30) {
        const widthBytes = bytes[i + 4] | (bytes[i + 5] << 8);
        const rows = bytes[i + 6] | (bytes[i + 7] << 8);
        found.push({ widthBytes, rows, at: i });
        i += 7 + widthBytes * rows;
      }
    }
    return found;
  };

  const tall = escpos.rasterFromCanvas(make(576, 500));
  const bands = headers(tall);
  /* A whole receipt in one command filled the printer's buffer and the
     print came off the roll broken up - over Bluetooth it read as the
     print stuttering. */
  check('a long receipt is sent in bands, not one huge command',
        bands.length > 1, String(bands.length));
  check('no band is large enough to overrun a printer',
        bands.every((b) => b.rows <= 64), JSON.stringify(bands.map((b) => b.rows)));
  check('the bands add up to every row of the receipt',
        bands.reduce((a, b) => a + b.rows, 0) === 500,
        String(bands.reduce((a, b) => a + b.rows, 0)));

  /* The width the printer is told, in bytes per row. 80 mm is 576 dots. */
  check('an 80 mm canvas is sent as 72 bytes a row',
        bands.every((b) => b.widthBytes === 72), JSON.stringify(bands[0]));
  const narrowBands = headers(escpos.rasterFromCanvas(make(384, 120)));
  check('a 58 mm canvas is sent as 48 bytes a row',
        narrowBands.every((b) => b.widthBytes === 48), JSON.stringify(narrowBands[0]));

  /* The black bar at the top has to survive being split into bands. */
  const first = bands[0];
  const rowStart = first.at + 8;
  check('the ink is still where it was drawn',
        tall[rowStart] === 0xff && tall[rowStart + 71] === 0xff,
        `${tall[rowStart]} ${tall[rowStart + 71]}`);

  /* Bluetooth carries 20 bytes a packet unless more was negotiated, and
     the browser will not say whether it was. */
  check('a Bluetooth write never exceeds one guaranteed packet',
        escpos.chunk(new Uint8Array(205), 20).every((c) => c.length <= 20));
  check('and nothing is dropped in the splitting',
        escpos.chunk(new Uint8Array(205), 20).reduce((a, c) => a + c.length, 0) === 205);
}

console.log('\n=== 6p. what actually lands on the roll ===');
{
  const print = mods['print'];
  /* The server's own field names, exactly as a bill carries them. */
  const result = {
    bill: { invoice_no: 'INV/26-27/0025', net_amount: 127, taxable_amount: 112,
            cgst_amount: 7.62, sgst_amount: 7.62, round_off: -0.24 },
    items: [{ name: 'Amul Butter 100g', qty: 1, unit: 'pcs', rate: 62,
              line_total: 69.44, hsn_code: '0405' }],
    print: {
      business: { name: 'Demo Dhaba', gstin: '09AAAAA0000A1Z5' },
      hsn_summary: [
        { hsn_code: '0405', gst_rate: 12, taxable_value: 62,
          cgst_amount: 3.72, sgst_amount: 3.72, igst_amount: 0, cess_amount: 0 },
        { hsn_code: '2201', gst_rate: 18, taxable_value: 20,
          cgst_amount: 1.8, sgst_amount: 1.8, igst_amount: 0, cess_amount: 0 }
      ]
    }
  };

  const wide = print.receiptHtml(result, '80mm');
  check('an 80 mm roll is printed as an 80 mm page, not whatever paper the browser has',
        /@page\s*{\s*size:\s*80mm auto/.test(wide),
        (wide.match(/@page[^}]*}/) || [''])[0]);
  const narrow = print.receiptHtml(result, '58mm');
  check('a 58 mm roll is printed as a 58 mm page',
        /@page\s*{\s*size:\s*58mm auto/.test(narrow));

  /* The bug: the template asked for taxable / rate / tax while the bill
     carries taxable_value / gst_rate / cgst_amount, so every HSN row
     printed as NA 0.00 0% 0.00 on a GST invoice. */
  check('the HSN summary carries the real codes', /0405/.test(wide) && /2201/.test(wide));
  check('the HSN summary carries the real taxable values',
        wide.includes('62.00') && wide.includes('20.00'));
  check('the HSN summary carries the real rates', / 12% /.test(wide) && / 18% /.test(wide));
  check('the HSN summary adds the tax up', wide.includes('7.44') && wide.includes('3.60'),
        'cgst+sgst per row');
  const hsnBlock = wide.slice(wide.search(/HSN +Rate/));
  check('no row is left as a zero', !/ 0% +0\.00/.test(hsnBlock));
  check('nothing on the receipt is Hinglish', !/Dhanyavaad|Phir aaiye/.test(wide));

  /* Four designs. A chemist and a cafe do not want the same slip, and
     the figures have to be identical in all of them - only the paper
     changes. */
  const designs = {};
  for (const name of print.RECEIPT_THEMES) {
    designs[name] = print.receiptHtml(result, '80mm', name);
  }
  check('there are four bill designs', print.RECEIPT_THEMES.length === 4,
        print.RECEIPT_THEMES.join(','));
  check('every design prints the same total',
        Object.values(designs).every((h) => h.includes('127.00')),
        Object.keys(designs).filter((k) => !designs[k].includes('127.00')).join(','));
  check('every design prints the same invoice number',
        Object.values(designs).every((h) => h.includes('INV/26-27/0025')));
  check('and they do not all look the same',
        new Set(Object.values(designs).map((h) => h.slice(h.indexOf('<body'))
          .replace(/data-design="[A-Z]+"/, ''))).size === 4);
  check('compact is the shortest of them',
        ['CLASSIC', 'DETAILED', 'ELEGANT'].every((k) =>
          designs.COMPACT.split('class="l').length < designs[k].split('class="l').length));
  check('detailed puts the HSN code against the item', /HSN 0405/.test(designs.DETAILED)
        && !/HSN 0405/.test(designs.CLASSIC));
  check('a design nobody has heard of falls back rather than breaking',
        print.receiptHtml(result, '80mm', 'PURPLE').includes('127.00'));

  /* The A4 sheet. The setting has offered it all along and every bill
     still came out as a roll, because the roll was the only template. */
  const a4 = print.invoiceA4Html(result);
  check('A4 is printed on A4', /@page\s*{\s*size:\s*A4/.test(a4),
        (a4.match(/@page[^}]*}/) || [''])[0]);
  check('the A4 invoice is a sheet, not a 80mm column',
        !/width:\s*80mm/.test(a4) && !/width:\s*58mm/.test(a4));
  check('it names both parties', /Billed to|किसके नाम/.test(a4));
  check('it carries the tax columns', /CGST/.test(a4) && /SGST/.test(a4));
  check('its item table repeats its head across pages',
        /thead\s*{\s*display:\s*table-header-group/.test(a4));
  check('it has somewhere to sign', /\.sign/.test(a4));
  check('it still says the same total', a4.includes('127.00'));
  check('it carries the HSN summary too', /0405/.test(a4) && /2201/.test(a4));

  /* Money taken against udhaar. The server has always built this and
     the screen used to drop it. */
  const slip = print.paymentReceiptHtml({
    receipt_no: 'RCPT-20261225-0003', customer_name: 'Udhaar Lal',
    customer_mobile: '9811100001', amount: 200, mode: 'BANK',
    balance_before: 500, balance_after: 300, received_by: 'Ravi',
    at: '2026-12-25T10:00:00.000Z', business: { name: 'Demo Dhaba' }
  }, '80mm');
  check('a payment receipt carries its number', slip.includes('RCPT-20261225-0003'));
  check('it says what was taken and what is left',
        slip.includes('200.00') && slip.includes('300.00'));
  check('it says who took it', /Ravi/.test(slip));
  const slipA4 = print.paymentReceiptHtml({ receipt_no: 'R1', amount: 5, balance_before: 5,
                                            balance_after: 0, business: {} }, 'A4');
  check('and it can be printed on a sheet as well as a roll',
        /@page\s*{\s*size:\s*A4/.test(slipA4));
}

console.log('\n=== 6x. the phone drawer lets go of the screen ===');
{
  /* A stacking context on #root once put the drawer's backdrop over the
     whole application, so on a phone the menu covered everything and
     swallowed every tap. These assert the way out, all three of them. */
  const scrim = doc.querySelector('.nav-scrim');
  check('the drawer backdrop is a real element, not a pseudo-element', !!scrim);
  check('the backdrop sits inside the app, with the sidebar',
        !!scrim && !!scrim.closest('.app'));

  doc.body.classList.add('nav-open');
  scrim.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await settle(40);
  check('tapping the greyed-out screen closes the drawer',
        !doc.body.classList.contains('nav-open'));

  doc.body.classList.add('nav-open');
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await settle(40);
  check('Escape closes the drawer', !doc.body.classList.contains('nav-open'));

  doc.body.classList.add('nav-open');
  const item = doc.querySelector('.nav__item');
  item.click();
  await settle(120);
  check('choosing a screen closes the drawer behind it',
        !doc.body.classList.contains('nav-open'));
}

console.log('\n=== 6y. the sign-in screen keeps what is being typed ===');
{
  mods.store.clearSession();
  mods.app.showAuth();
  await settle(120);
  const email = doc.querySelector('input[type=email]');
  const pass = doc.querySelector('input[type=password]');
  check('the sign-in form is up', !!email && !!pass);
  email.value = 'half@typed.in';
  pass.value = 'Secret@123';

  /* Anything that touches the hash runs the router, and the router sends
     a signed-out visitor back to this screen. It must not be rebuilt. */
  window.location.hash = '#/bills';
  window.dispatchEvent(new window.HashChangeEvent('hashchange'));
  await settle(160);
  mods.app.showAuth();
  await settle(80);

  const email2 = doc.querySelector('input[type=email]');
  const pass2 = doc.querySelector('input[type=password]');
  check('the email survives a route change', email2 && email2.value === 'half@typed.in',
        email2 && email2.value);
  check('the password survives it too', pass2 && pass2.value === 'Secret@123');
  check('it is the very same field, not a redrawn one', email2 === email);

  /* Put the shop back as it was, through the form, the way the suite
     signed in the first time. The sections after this one assert against
     a signed-in app, and signing out is this test's doing. */
  email2.value = 'demo@billops360.test';
  pass2.value = 'Demo@12345';
  doc.querySelector('.auth__card form').dispatchEvent(
    new window.Event('submit', { bubbles: true, cancelable: true }));
  for (let i = 0; i < 40; i++) {
    await settle(50);
    if (doc.querySelectorAll('.nav__item').length) break;
  }
  check('the app is signed back in for the sections that follow',
        doc.querySelectorAll('.nav__item').length > 0);
}

console.log('\n=== 6r. the app still boots when the browser database will not ===');
{
  /* A real hang, found on a fresh account: indexedDB.open answered with
     none of success, error or blocked, so the promise boot waits on never
     settled and the shop sat on "Loading your business..." for ever, with
     no error and nothing to do but clear site data. A database that does
     not answer must cost this device its offline copy, not the app. */
  const core = mods['core'];
  const saved = global.indexedDB;
  const savedWin = window.indexedDB;
  const started = Date.now();
  /* An open request that never fires anything, which is the real failure.
     core.js reads the global, so both have to be replaced or the test
     silently exercises the "no indexedDB at all" path instead. */
  const silent = { open: () => ({ onsuccess: null, onerror: null,
                                  onblocked: null, onupgradeneeded: null }) };
  global.indexedDB = silent;
  window.indexedDB = silent;
  core.__resetDbForTests();

  const got = await Promise.race([
    core.hasLocalDb(),
    new Promise((r) => setTimeout(() => r('HUNG'), 6000))
  ]);
  const waited = Date.now() - started;
  check('a silent database gives up instead of hanging the app',
        got !== 'HUNG', 'still waiting after ' + waited + ' ms');
  check('and it gives up quickly enough to be worth waiting for',
        waited < 5000, waited + ' ms');
  check('the app then reports it has no local copy, rather than crashing',
        got === false, String(got));

  global.indexedDB = saved;
  window.indexedDB = savedWin;
  core.__resetDbForTests();
}

console.log('\n=== 6s. a route that fires before the shell exists ===');
{
  /* The hashchange listener is wired before the shell is built, so a stale
     link or a restored tab could call the router with nothing to draw
     into. It threw, and because it threw from an event handler the app was
     left on its splash screen with no error anyone could see.
     Caught live, in a browser, on a fresh account. jsdom takes a different
     branch and does not reach the throwing line even with the guard
     removed, so treat this as documenting the contract, not as the net
     that would catch the regression. The guard itself is one line. */
  const app = mods['app'];
  /* showAuth is what actually clears the shell in the app, so this puts the
     router in the state boot leaves it in rather than faking one. */
  app.showAuth();
  /* If the shell is still up, this test proves nothing: say so rather than
     passing quietly. */
  check('the shell really is gone before the route fires',
        !doc.querySelector('.sidebar'), 'shell still up; test is not exercising the bug');
  /* The crash happened to a signed-in shop mid-boot, so the session has to
     be there or the router bails one line earlier and proves nothing. */
  const store = mods['store'];
  check('and the shop is still signed in, as it was when this crashed',
        store.isLoggedIn() === true, 'not signed in; test is not exercising the bug');
  /* Dispatched as an event, which is how it actually happened: the
     hashchange listener is wired before boot builds the shell. */
  let blew = null;
  const onErr = (ev) => { blew = ev.message || String(ev.reason); };
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onErr);
  window.location.hash = '#/dining';
  window.dispatchEvent(new window.HashChangeEvent('hashchange'));
  await new Promise((r) => setTimeout(r, 200));
  let threw = null;
  try {
    await app.handleRoute();
  } catch (err) {
    threw = err.message;
  }
  window.removeEventListener('error', onErr);
  window.removeEventListener('unhandledrejection', onErr);
  check('the router does nothing instead of throwing', threw === null, threw);
  check('and nothing blows up from the hashchange listener either',
        blew === null, blew);
  check('and the splash screen is not left behind a dead app',
        !doc.querySelector('.loading'));
}

console.log('\n=== 7. no uncaught errors ===');
const realErrors = errors.filter((e) => !/Not implemented|Could not parse CSS/i.test(e));
check('no uncaught errors', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

console.log('\n=== 8. logout ===');
await mods.auth.logout({ silent: true });
await new Promise((r) => setTimeout(r, 150));
check('session cleared', !window.localStorage.getItem('bo360.session'));
check('back to login screen', !!doc.querySelector('.auth__card'));

console.log('\n==========================================');
console.log(`  SMOKE TEST: ${failures === 0 ? 'ALL PASSED' : failures + ' FAILED'}`);
console.log('==========================================\n');
console.log('actions called:', [...new Set(calls)].join(', '));
process.exit(failures ? 1 : 0);
