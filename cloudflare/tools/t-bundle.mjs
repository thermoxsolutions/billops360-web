/**
 * The production path, end to end, in Node.
 *
 * Same bundle the Worker loads, same shims, same repository - with
 * better-sqlite3 standing in for the Durable Object's SQLite, which is
 * fair because both answer synchronously.
 */
import Database from 'better-sqlite3';
import { installShims } from '../src/appsscript-shims.js';
import * as backend from '../src/backend-bundle.js';

let pass = 0, fail = 0;
const check = (name, ok, extra) => {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
};

const d = new Database(':memory:');
const db = {
  name: 'tenant',
  exec(sql, params) {
    const st = d.prepare(sql);
    if (st.reader || /RETURNING/i.test(sql)) return st.all(...(params || []));
    st.run(...(params || []));
    return [];
  }
};

const outbox = [], mails = [];
installShims(globalThis, {
  props: { MASTER_SHEET_ID: 'master', SUPER_ADMIN_EMAIL: 'root@billops360.test' },
  mails, outbox
});
backend.__bindDb(db);

/* One object, both schemas, no clash. */
backend.Repo_('m', backend.MASTER_SCHEMA).ensureAllTabs();
backend.Repo_('t', backend.TENANT_SCHEMA).ensureAllTabs();
const tables = db.exec("SELECT name FROM sqlite_master WHERE type='table'", []).map(r => r.name);
/* Counted from the schemas rather than written down, so that adding a
   table is not a failing test - while a name declared in both would
   still show up here as one table short. */
const wanted = Object.keys(backend.MASTER_SCHEMA).length
             + Object.keys(backend.TENANT_SCHEMA).length;
check('both schemas live in one database', tables.length === wanted,
      { got: tables.length, wanted });

/* A shop and its owner, written the way the handlers would. */
const M = backend.Repo_('m', backend.MASTER_SCHEMA);
const now = backend.nowIso_();
const salt = backend.newSalt_();
M.append(backend.MT.TENANTS, {
  tenant_id: 'TNT-50001', business_name: 'Test Dhaba', business_type: 'FNB',
  owner_user_id: 'USR-1', owner_name: 'Owner', owner_email: 'owner@test.in',
  state_code: '09', status: 'ACTIVE', plan_code: 'TRIAL',
  modules_json: JSON.stringify(['FNB', 'RETAIL']), tenant_sheet_id: 'self',
  trial_start_at: now, trial_end_at: backend.nowIso_(new Date(Date.now() + 30 * 864e5)),
  created_at: now, updated_at: now
});
M.append(backend.MT.USERS, {
  user_id: 'USR-1', tenant_id: 'TNT-50001', full_name: 'Owner',
  email: 'owner@test.in', mobile: '+919800000001', role: 'OWNER',
  pass_hash: backend.hashSecret_('Secret@123', salt), pass_salt: salt,
  status: 'ACTIVE', email_verified: true, created_at: now, updated_at: now
});

/* The same catch the Worker does, which is the same catch doPost did:
   a refusal is an answer, not a crash. */
const post = (action, payload, token) => {
  try {
    return backend.handleRequest_({ action, payload: payload || {}, session_token: token || '' });
  } catch (err) {
    return backend.errToEnvelope_(err);
  }
};

/* Logging in exercises the hash shim against a hash just written. */
const login = post('login', { email: 'owner@test.in', password: 'Secret@123' });
check('the owner can sign in', login.ok, login.message);
const TOKEN = login.ok ? login.data.session_token : '';
check('and gets a session token', !!TOKEN);
check('and the shop comes back with it', login.ok && login.data.tenant.business_name === 'Test Dhaba');

const wrong = post('login', { email: 'owner@test.in', password: 'Secret@124' });
check('a wrong password is refused', wrong.ok === false && wrong.code !== 'SERVER_ERROR', wrong.code);

/* A shop that charges GST is registered and has a GSTIN; an
   unregistered dealer may not collect it, and the bill below is a tax
   invoice. */
check('the shop is on the GST register',
      post('settings_update', { settings: { 'biz.gstin': '02AAACS1234A1ZV' } }, TOKEN).ok);

/* A product, a bill, and the GST that makes it a real invoice. */
const prod = post('product_save', { name: 'Tata Salt 1kg', selling_price: 28,
  gst_rate: 5, opening_stock: 100, unit: 'pcs' }, TOKEN);
check('a product can be added', prod.ok, prod.message);

const bill = post('bill_create', {
  items: [{ product_id: prod.ok ? prod.data.product.product_id : '', qty: 4 }],
  payments: { cash: 118 }, idempotency_key: 'bundle-1'
}, TOKEN);
check('a bill can be cut', bill.ok, bill.message);
check('and it carries an invoice number',
      bill.ok && /^INV\//.test(String(bill.data.bill.invoice_no)), bill.ok && bill.data.bill.invoice_no);
/* 5% on 112 is 5.60, split half and half, and the bill rounds to 118. */
const B = bill.ok ? bill.data.bill : {};
check('and the GST was worked out',
      Number(B.taxable_amount) === 112 && Number(B.cgst_amount) === 2.8
      && Number(B.sgst_amount) === 2.8 && Number(B.igst_amount) === 0,
      [B.taxable_amount, B.cgst_amount, B.sgst_amount, B.igst_amount]);
check('and it rounds to whole rupees the way a counter does',
      Number(B.net_amount) === 118 && Number(B.round_off) === 0.4,
      [B.net_amount, B.round_off]);

const replay = post('bill_create', {
  items: [{ product_id: prod.ok ? prod.data.product.product_id : '', qty: 4 }],
  payments: { cash: 118 }, idempotency_key: 'bundle-1'
}, TOKEN);
check('sending it twice does not make two bills',
      replay.ok && replay.data.bill.bill_id === bill.data.bill.bill_id);

/* Numbers have to be gapless across a financial year, which is the one
   thing a Durable Object gives for free by handling one call at a time. */
const second = post('bill_create', {
  items: [{ product_id: prod.data.product.product_id, qty: 1 }],
  payments: { cash: 30 }, idempotency_key: 'bundle-2'
}, TOKEN);
const n1 = Number(String(bill.data.bill.invoice_no).split('/').pop());
const n2 = Number(String(second.data.bill.invoice_no).split('/').pop());
check('invoice numbers run on without a gap', second.ok && n2 === n1 + 1, [n1, n2]);

const list = post('bills_list', { limit: 10 }, TOKEN);
check('the bills read back', list.ok && list.data.bills.length === 2,
      list.ok ? list.data.bills.length : list.message);

const report = post('report_sales_by_day', {}, TOKEN);
check('a report runs over them', report.ok, report.message);

/* Nothing reached for a spreadsheet. */
let touched = null;
try { backend.Repo_('m', backend.MASTER_SCHEMA).ss().getId(); } catch (e) { touched = e.message; }
check('no handler needed a spreadsheet', touched === null, touched);

/* The sign-up screen asks for these before anybody has an account, and
   nothing in the Worker ever seeded them - so the module picker came up
   empty with an error across it. */
{
  const R = backend.Repo_('m', backend.MASTER_SCHEMA);
  backend.seedPlans_(R);
  backend.seedModules_(R);
  const modules = R.readAll(backend.MT.MODULES);
  const plans = R.readAll(backend.MT.PLANS);
  check('the module catalogue is seeded', modules.length >= 6, modules.length);
  check('the price list is seeded', plans.length >= 4, plans.length);
  check('every module it sells has a price',
        modules.every((m) => Number(m.price_monthly) > 0),
        modules.filter((m) => !(Number(m.price_monthly) > 0)).map((m) => m.module_key));
  check('the bus module is among them',
        modules.some((m) => m.module_key === 'bus'),
        modules.map((m) => m.module_key).join(','));

  /* Seeding runs at every boot, so it has to be safe to run twice. */
  backend.seedPlans_(R);
  backend.seedModules_(R);
  check('seeding twice does not duplicate a module',
        R.readAll(backend.MT.MODULES).length === modules.length,
        R.readAll(backend.MT.MODULES).length);
}

console.log('\n  BUNDLE: PASSED ' + pass + '  FAILED ' + fail);
process.exit(fail ? 1 : 0);
