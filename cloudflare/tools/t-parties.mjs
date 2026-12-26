/**
 * Customers and suppliers, on the stack that actually runs.
 *
 * Three things were missing and none of them showed up as an error:
 *
 *   - A name and a number typed at the counter went on to the printed bill
 *     and nowhere else. The same person coming back was a stranger, and the
 *     customer list only ever held whoever had been entered by hand.
 *   - A khata payment moved the balance and printed a receipt that was gone
 *     the moment the screen closed. Nothing anywhere said when a customer
 *     had paid, so the balance at the bottom of a statement came from
 *     nowhere and could not be argued with.
 *   - A supplier balance could only grow. stock_in added what was owed and
 *     there was no action in the whole server that took any of it away.
 *
 * This walks all three through the real bundle, the real shims and a real
 * SQLite file.
 */
import { createRequire } from 'node:module';
import { installShims } from '../src/appsscript-shims.js';
import * as backend from '../src/backend-bundle.js';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

let pass = 0, fail = 0;
const check = (name, ok, extra) => {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
};

const sqlite = new Database(':memory:');
const db = {
  name: 'tenant',
  exec(sql, params) {
    const st = sqlite.prepare(sql);
    if (st.reader || /RETURNING/i.test(sql)) return st.all(...(params || []));
    st.run(...(params || []));
    return [];
  }
};
const mails = [];
const props = { MASTER_SHEET_ID: 'master', SAAS_DB_FOLDER_ID: 'na',
                SUPER_ADMIN_EMAIL: '', SUPER_ADMIN_SALT: '', SUPER_ADMIN_PASS_HASH: '' };

installShims(globalThis, { props, cache: new Map(), mails, outbox: [] });
backend.__bindDb(db);
backend.Repo_('master', backend.MASTER_SCHEMA).ensureAllTabs();
backend.Repo_('tenant', backend.TENANT_SCHEMA).ensureAllTabs();
backend.seedPlans_(backend.Repo_('master', backend.MASTER_SCHEMA));
backend.seedModules_(backend.Repo_('master', backend.MASTER_SCHEMA));

const call = (action, payload, token) => {
  installShims(globalThis, { props, cache: new Map(), mails, outbox: [] });
  backend.__bindDb(db);
  try { return backend.handleRequest_({ action, payload, session_token: token || '' }); }
  catch (err) { return backend.errToEnvelope_(err); }
};
const codeFromMail = () => {
  const last = mails[mails.length - 1];
  return last && (String(last.subject).match(/(\d{6})/) || [])[1];
};

const EMAIL = 'owner@parties.test';
const PASSWORD = 'Shop-' + Math.random().toString(36).slice(2, 10) + '9a';
const started = call('signup_start', {
  business_name: 'Parties Test', business_type: 'RETAIL', owner_name: 'Test Owner',
  email: EMAIL, mobile: '9800000013', password: PASSWORD,
  state_code: '08', city: 'Jaipur', pincode: '302001', address: 'Test street',
  terms_accepted: true, modules: ['retail'], billing_cycle: 'monthly'
});
const done = call('signup_verify_otp', { otp_id: started.data.otp_id, otp: codeFromMail() });
const TOKEN = done.data.session_token;
const T = backend.Repo_('tenant', backend.TENANT_SCHEMA);

const PID = call('product_save', { name: 'Sugar 1kg', selling_price: 50, gst_rate: 0,
                                   opening_stock: 500, unit: 'kg' }, TOKEN).data.product.product_id;

console.log('\n=== the person at the counter is kept ===');
{
  let r = call('bill_create', { items: [{ product_id: PID, qty: 2 }],
    customer: { name: 'Ramesh Kumar', mobile: '9811111111' },
    payments: { cash: 100 }, idempotency_key: 'p-1' }, TOKEN);
  check('a bill with a name and a number is accepted', r.ok === true, r.message);
  const made = T.findOne('Customers_Khata', 'mobile', '+919811111111');
  check('and the customer now exists, without anyone adding them', !!made);
  check('under the name that was typed', !!made && String(made.name) === 'Ramesh Kumar',
        made && made.name);
  check('the bill is tied to that customer, not left loose',
        r.ok && String(r.data.bill.customer_id) === String(made && made.customer_id),
        r.ok && r.data.bill.customer_id);

  r = call('bill_create', { items: [{ product_id: PID, qty: 1 }],
    customer: { name: 'Ramesh', mobile: '9811111111' },
    payments: { cash: 50 }, idempotency_key: 'p-2' }, TOKEN);
  check('the same number a second time is the same person, not a new row',
        T.readAll('Customers_Khata').filter((c) => String(c.mobile) === '+919811111111').length === 1,
        T.readAll('Customers_Khata').length);
  const after = T.findOne('Customers_Khata', 'mobile', '+919811111111');
  check('and what they have spent adds up across both visits',
        Number(after.total_business) === 150, after && after.total_business);

  const before = T.count('Customers_Khata');
  r = call('bill_create', { items: [{ product_id: PID, qty: 1 }],
    payments: { cash: 50 }, idempotency_key: 'p-3' }, TOKEN);
  check('a walk-in with no number makes no record', r.ok && T.count('Customers_Khata') === before,
        T.count('Customers_Khata'));
}

console.log('\n=== what a customer paid is written down ===');
{
  const cust = T.findOne('Customers_Khata', 'mobile', '+919811111111');
  let r = call('bill_create', { items: [{ product_id: PID, qty: 4 }],
    customer: { customer_id: cust.customer_id }, payments: { credit: 200 },
    idempotency_key: 'p-4' }, TOKEN);
  check('a bill can go on khata', r.ok === true, r.message);
  const owing = T.findOne('Customers_Khata', 'customer_id', cust.customer_id);
  check('and the balance owed rises by it', Number(owing.balance_due) === 200, owing.balance_due);

  r = call('khata_payment', { customer_id: cust.customer_id, amount: 120, mode: 'UPI' }, TOKEN);
  check('a payment is accepted', r.ok === true, r.message);
  check('the balance comes down', Number(
    T.findOne('Customers_Khata', 'customer_id', cust.customer_id).balance_due) === 80);
  const rows = T.readAll('Party_Payments').filter((x) => String(x.party_type) === 'CUSTOMER');
  check('and the payment itself is kept, not just the new balance', rows.length === 1, rows.length);
  check('with the amount, the mode and the receipt number on it',
        rows.length === 1 && Number(rows[0].amount) === 120 && String(rows[0].mode) === 'UPI'
        && /^RCPT-/.test(String(rows[0].ref_no)), rows[0]);

  r = call('khata_statement', { customer_id: cust.customer_id }, TOKEN);
  check('the statement opens', r.ok === true, r.message);
  const led = (r.data && r.data.ledger) || [];
  check('it shows what was bought and what was paid, not only the bills',
        led.some((e) => e.kind === 'BILL') && led.some((e) => e.kind === 'PAYMENT'),
        led.map((e) => e.kind));
  check('and its running balance lands on what is actually owed',
        led.length > 0 && Number(led[led.length - 1].balance) === 80,
        led.length && led[led.length - 1].balance);

  r = call('khata_payment', { customer_id: cust.customer_id, amount: 5000 }, TOKEN);
  check('paying more than is owed is refused', r.ok === false);
}

console.log('\n=== what is owed to a supplier can be paid off ===');
{
  let r = call('supplier_save', { name: 'Wholesale Bros', mobile: '9822222222',
                                  city: 'Jaipur', opening_balance: 0 }, TOKEN);
  check('a supplier can be added', r.ok === true, r.message);
  const SID = r.data.supplier.supplier_id;

  r = call('stock_in', { supplier_id: SID, amount_paid: 400,
    items: [{ product_id: PID, qty: 20, rate: 50 }], notes: 'First load' }, TOKEN);
  check('a purchase is accepted', r.ok === true, r.message);
  const sup = T.findOne('Suppliers', 'supplier_id', SID);
  check('what is still owed is the bill less what was handed over',
        Number(sup.current_balance) === 600, sup.current_balance);
  check('and the part paid on the spot is written down too',
        T.readAll('Party_Payments').filter((x) => String(x.party_type) === 'SUPPLIER').length === 1);

  r = call('supplier_payment', { supplier_id: SID, amount: 250, mode: 'BANK' }, TOKEN);
  check('a later payment is accepted', r.ok === true, r.message);
  check('and it brings down what is owed',
        Number(T.findOne('Suppliers', 'supplier_id', SID).current_balance) === 350,
        T.findOne('Suppliers', 'supplier_id', SID).current_balance);

  r = call('supplier_payment', { supplier_id: SID, amount: 99999 }, TOKEN);
  check('paying more than is owed is refused', r.ok === false);

  r = call('supplier_statement', { supplier_id: SID }, TOKEN);
  check('the supplier statement opens', r.ok === true, r.message);
  const led = (r.data && r.data.ledger) || [];
  check('it gathers the purchase back into one delivery, not one row per item',
        led.filter((e) => e.kind === 'PURCHASE').length === 1, led.map((e) => e.kind));
  check('it shows both payments', led.filter((e) => e.kind === 'PAYMENT').length === 2,
        led.map((e) => e.kind));
  check('and ends on what is owed today',
        led.length > 0 && Number(led[led.length - 1].balance) === 350,
        led.length && led[led.length - 1].balance);
  check('the totals it reports agree with the supplier record',
        r.ok && Number(r.data.balance_due) === 350 && Number(r.data.total_purchases) === 1000,
        r.ok && [r.data.balance_due, r.data.total_purchases]);
}

console.log('\n==========================================');
console.log('  PARTIES: PASSED ' + pass + '  FAILED ' + fail);
console.log('==========================================\n');
process.exit(fail ? 1 : 0);
