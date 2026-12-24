/**
 * How the backend behaves on a shop that has been using it for a year.
 *
 * An empty database answers everything instantly, which is exactly why
 * benchmarking one tells you nothing. This seeds a year of a real
 * shop's trade and then times what the staff actually do: open the
 * floor plan, cut a bill, look up a customer, run a report.
 */
import Database from 'better-sqlite3';
import { installShims } from '../src/appsscript-shims.js';
import * as backend from '../src/backend-bundle.js';

const YEARS = Number(process.env.BENCH_YEARS || 1);
const BILLS_PER_DAY = 100;
const DAYS = 365 * YEARS;

const d = new Database(':memory:');
const db = {
  name: 'bench',
  exec(sql, params) {
    const st = d.prepare(sql);
    if (st.reader || /RETURNING/i.test(sql)) return st.all(...(params || []));
    st.run(...(params || []));
    return [];
  }
};

installShims(globalThis, { props: { MASTER_SHEET_ID: 'master' } });
backend.__bindDb(db);
backend.Repo_('m', backend.MASTER_SCHEMA).ensureAllTabs();
backend.Repo_('t', backend.TENANT_SCHEMA).ensureAllTabs();

const M = backend.Repo_('m', backend.MASTER_SCHEMA);
const T = backend.Repo_('t', backend.TENANT_SCHEMA);
const now = backend.nowIso_();
const salt = backend.newSalt_();

M.append(backend.MT.TENANTS, {
  tenant_id: 'TNT-BENCH', business_name: 'Bench Dhaba', business_type: 'FNB',
  owner_user_id: 'USR-1', owner_email: 'o@b.test', state_code: '09',
  status: 'ACTIVE', plan_code: 'TRIAL', modules_json: JSON.stringify(['FNB', 'RETAIL']),
  tenant_sheet_id: 'self', trial_end_at: backend.nowIso_(new Date(Date.now() + 30 * 864e5)),
  created_at: now, updated_at: now
});
M.append(backend.MT.USERS, {
  user_id: 'USR-1', tenant_id: 'TNT-BENCH', full_name: 'Owner', email: 'o@b.test',
  role: 'OWNER', pass_hash: backend.hashSecret_('Secret@123', salt), pass_salt: salt,
  status: 'ACTIVE', email_verified: true, created_at: now, updated_at: now
});

/* Seeded straight through the repository, because that is what the
   handlers write through and so it is what the reads will meet. */
process.stdout.write('Seeding ' + DAYS + ' days');
const tables = [];
for (let i = 1; i <= 36; i++) {
  const t = T.append(backend.TT.TABLES, {
    table_id: 'TBL-' + i, section_name: i <= 12 ? 'AC' : 'Garden',
    table_name: (i <= 12 ? 'A' : 'G') + i, capacity: 4, status: 'FREE',
    is_active: true, created_at: now, updated_at: now
  });
  tables.push(t.table_id);
}
for (let i = 1; i <= 40; i++) {
  T.append(backend.TT.PRODUCTS, {
    product_id: 'PRD-' + i, name: 'Item ' + i, sku: 'SKU' + i, unit: 'pcs',
    selling_price: 20 + i, gst_rate: 5, current_stock: 500,
    is_active: true, created_at: now, updated_at: now
  });
}
for (let i = 1; i <= 400; i++) {
  T.append(backend.TT.CUSTOMERS, {
    customer_id: 'CUS-' + i, name: 'Customer ' + i,
    mobile: '+9198000' + String(100000 + i).slice(-5),
    balance_due: i % 7 === 0 ? 250 : 0, is_active: true,
    created_at: now, updated_at: now
  });
}

let billNo = 0, kotNo = 0;
const start = Date.now();
d.exec('BEGIN');
for (let day = 0; day < DAYS; day++) {
  const date = new Date(Date.now() - (DAYS - day) * 864e5);
  const iso = backend.nowIso_(date);
  const ymd = iso.slice(0, 10);
  for (let b = 0; b < BILLS_PER_DAY; b++) {
    billNo++;
    const billId = 'BIL-' + billNo;
    T.append(backend.TT.BILLS, {
      bill_id: billId, invoice_no: 'INV/26-27/' + String(billNo).padStart(4, '0'),
      fy_code: '26-27', source: b % 3 === 0 ? 'DINE_IN' : 'RETAIL',
      bill_date: ymd, bill_time: '12:00:00',
      customer_id: b % 5 === 0 ? 'CUS-' + ((b % 400) + 1) : '',
      taxable_amount: 400, cgst_amount: 10, sgst_amount: 10, net_amount: 420,
      status: 'PAID', created_at: iso, updated_at: iso
    });
    for (let li = 0; li < 5; li++) {
      T.append(backend.TT.BILL_ITEMS, {
        row_id: 'BLI-' + billNo + '-' + li, bill_id: billId, line_no: li + 1,
        product_id: 'PRD-' + ((li % 40) + 1), item_name: 'Item ' + ((li % 40) + 1),
        qty: 1, rate: 80, taxable_value: 80, gst_rate: 5, line_total: 84,
        created_at: iso
      });
    }
    if (b % 3 === 0) {
      kotNo++;
      T.append(backend.TT.KOT, {
        kot_id: 'KOT-' + kotNo, order_id: 'ORD-' + kotNo,
        table_id: tables[kotNo % tables.length], status: 'SERVED',
        bill_id: billId, station: 'KITCHEN',
        items_json: JSON.stringify([{ item_id: 'MI-1', qty: 2, price: 80 }]),
        created_at: iso, updated_at: iso
      });
    }
  }
  if (day % 60 === 0) process.stdout.write('.');
}
d.exec('COMMIT');
console.log(' done in ' + ((Date.now() - start) / 1000).toFixed(1) + 's');

const counts = {
  bills: T.count(backend.TT.BILLS),
  bill_items: T.count(backend.TT.BILL_ITEMS),
  kots: T.count(backend.TT.KOT),
  customers: T.count(backend.TT.CUSTOMERS)
};
console.log('Rows: ' + JSON.stringify(counts));

const post = (action, payload, token) => {
  try {
    return backend.handleRequest_({ action, payload: payload || {}, session_token: token || '' });
  } catch (err) { return backend.errToEnvelope_(err); }
};
const login = post('login', { email: 'o@b.test', password: 'Secret@123' });
if (!login.ok) { console.error('login failed: ' + login.message); process.exit(1); }
const TOKEN = login.data.session_token;

function time(label, fn, runs = 5) {
  fn();                                  /* warm, so the first compile is not timed */
  const t = [];
  for (let i = 0; i < runs; i++) {
    const t0 = process.hrtime.bigint();
    fn();
    t.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  t.sort((a, b) => a - b);
  const median = t[Math.floor(runs / 2)];
  console.log('  ' + label.padEnd(34) + median.toFixed(1).padStart(9) + ' ms');
  return median;
}

console.log('\nWhat the staff actually do:');
const out = {};
out.floor = time('open the floor plan', () => post('tables_list', {}, TOKEN));
out.bills = time('open the bills list', () => post('bills_list', { limit: 50 }, TOKEN));
out.kds = time('open the kitchen screen', () => post('kds_feed', {}, TOKEN));
out.customer = time('look up a customer by mobile',
  () => post('customers_list', { mobile: '9800000200' }, TOKEN));
out.products = time('open products', () => post('products_list', {}, TOKEN));
out.bill = time('cut a bill', () => post('bill_create', {
  items: [{ product_id: 'PRD-1', qty: 1 }], payments: { cash: 100 },
  idempotency_key: 'bench-' + Math.random()
}, TOKEN), 3);
out.report = time('run the day report', () => post('report_sales_by_day', {}, TOKEN), 3);

console.log('\nTotal for a shop opening five screens: ' +
  (out.floor + out.bills + out.kds + out.customer + out.products).toFixed(0) + ' ms');
