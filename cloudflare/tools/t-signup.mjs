/**
 * Opening a shop, on the stack it actually runs on.
 *
 * The big suite runs the handlers with a Sheets mock standing in for
 * Drive, and the SQLite copy of it installs that same mock. So both of
 * them proved sign-up works *on Apps Script* - and neither ever ran the
 * one path a customer uses, where SpreadsheetApp is a stub that throws
 * and the shop's database is the object the request is already inside.
 *
 * That gap shipped. A shopkeeper typed the code from their email and
 * got "Server error: SpreadsheetApp is not available: a tenant is a
 * database, not a spreadsheet" - after the code had been accepted, with
 * the account half made.
 *
 * So this walks a whole sign-up through the real bundle, with the real
 * shims, against a real SQLite file: one shop, one object, the way a
 * Durable Object holds it.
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

/* One object, one database - exactly what Tenant.db() hands the
   repository in the Worker. */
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
const props = {
  MASTER_SHEET_ID: 'master',
  SAAS_DB_FOLDER_ID: 'na',
  SUPER_ADMIN_EMAIL: '',
  SUPER_ADMIN_SALT: '',
  SUPER_ADMIN_PASS_HASH: ''
};

/* Worker.prepare(), step for step. */
installShims(globalThis, { props, cache: new Map(), mails, outbox: [] });
backend.__bindDb(db);
backend.Repo_('master', backend.MASTER_SCHEMA).ensureAllTabs();
backend.Repo_('tenant', backend.TENANT_SCHEMA).ensureAllTabs();
backend.seedPlans_(backend.Repo_('master', backend.MASTER_SCHEMA));
backend.seedModules_(backend.Repo_('master', backend.MASTER_SCHEMA));

const call = (action, payload, token) => {
  installShims(globalThis, { props, cache: new Map(), mails, outbox: [] });
  backend.__bindDb(db);
  try {
    return backend.handleRequest_({ action, payload, session_token: token || '' });
  } catch (err) {
    return backend.errToEnvelope_(err);
  }
};

const codeFromMail = () => {
  const last = mails[mails.length - 1];
  return last && (String(last.subject).match(/(\d{6})/) || [])[1];
};

console.log('\n=== the stub really does refuse ===');
{
  /* If this ever stops throwing, the rest of this file stops meaning
     anything, because it would be testing the Drive path again. */
  let threw = false;
  try { SpreadsheetApp.create('x'); } catch (e) { threw = true; }
  check('SpreadsheetApp is a stub here, as it is on Workers', threw);
  check('and the code can tell without calling it', hasDrive() === false);
}

function hasDrive() {
  try { return typeof SpreadsheetApp.create === 'function'; }
  catch (e) { return false; }
}

console.log('\n=== opening a shop ===');
const EMAIL = 'owner@kirana.test';
const PASSWORD = 'Shop-' + Math.random().toString(36).slice(2, 10) + '9a';

const started = call('signup_start', {
  business_name: 'Kirana Test', business_type: 'RETAIL', owner_name: 'Test Owner',
  email: EMAIL, mobile: '9800000012', password: PASSWORD,
  state_code: '08', city: 'Jaipur', pincode: '302001', address: 'Test street',
  terms_accepted: true, modules: ['retail'], billing_cycle: 'monthly'
});
check('the first step is accepted', started.ok === true, started.message);
check('and it hands back a code id to carry', !!(started.data && started.data.otp_id));
check('the code is actually emailed', mails.length === 1 && !!codeFromMail(),
      mails.length);

const wrong = call('signup_verify_otp', { otp_id: started.data.otp_id, otp: '000000' });
check('a wrong code is refused', wrong.ok === false);

const done = call('signup_verify_otp',
                  { otp_id: started.data.otp_id, otp: codeFromMail() });
check('the right code opens the shop', done.ok === true, done.message);
check('and hands back a session', !!(done.data && done.data.session_token));

console.log('\n=== the shop it opened ===');
const M = backend.Repo_('master', backend.MASTER_SCHEMA);
const row = done.ok ? M.findOne(backend.MT.TENANTS, 'owner_email', EMAIL) : null;
check('the shop is on the register', !!row);
check('its database is itself, not a document that was never made',
      !!row && String(row.tenant_sheet_id) === 'self', row && row.tenant_sheet_id);
check('the owner can sign in with the password they chose',
      call('login', { email: EMAIL, password: PASSWORD }).ok === true);

/* The tenant tables have to be there, or the first bill fails instead
   of the sign-up and nobody connects the two. */
const T = backend.Repo_('tenant', backend.TENANT_SCHEMA);
const missing = Object.keys(backend.TENANT_SCHEMA).filter(
  (t) => db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [t]).length !== 1);
check('every tenant table exists', missing.length === 0, missing);

const token = done.ok ? done.data.session_token : '';
const saved = call('product_save', { name: 'Test Item', selling_price: 25, gst_rate: 5,
                                     opening_stock: 10, unit: 'pcs' }, token);
check('and the shop can be used straight away', saved.ok === true, saved.message);
check('what it saved is readable back',
      T.count('Products_Inventory') === 1, T.count('Products_Inventory'));

console.log('\n=== no dead link to a document that does not exist ===');
{
  /* The master console used to show every shop a Google Sheets link
     built out of tenant_sheet_id. With no Sheet behind it that link is
     a 404 with a shop's id in it. */
  check('no sheet link is offered when there is no sheet',
        backend.tenantSheetUrl_('self') === '');
  check('nor for a shop whose column holds its own id',
        backend.tenantSheetUrl_(row ? row.tenant_id : 'TNT-X') === '');
}

console.log('\n=== taking your data out, with no Drive to put it in ===');
{
  /* Both of these wrote a file into a private Drive folder and handed
     back a link. There is no Drive here, so both died the same way the
     sign-up did - on a screen called "Export & backup", which is the
     one screen whose whole job is making sure a shopkeeper can get
     their data out. */
  const exported = call('export_tenant_json', {}, token);
  check('a full export is produced', exported.ok === true, exported.message);
  check('and it comes back with the answer, since there is no link to give',
        !!(exported.data && exported.data.export),
        exported.data && Object.keys(exported.data));
  check('no link is invented for a file that was never written',
        !!exported.data && !exported.data.download_url && !exported.data.file_id);
  check('the export carries the shop\'s own rows',
        !!exported.data && exported.data.bytes > 0
        && !!exported.data.row_counts, exported.data && exported.data.bytes);

  const backed = call('backup_now', {}, token);
  check('a backup is produced', backed.ok === true, backed.message);
  check('and it too is handed back to be kept',
        !!(backed.data && backed.data.export && backed.data.file_name),
        backed.data && Object.keys(backed.data));
  check('without claiming a file id it does not have',
        !!backed.data && !backed.data.file_id);
}

console.log('\n  SIGNUP ON WORKERS: PASSED ' + pass + '  FAILED ' + fail);
process.exit(fail ? 1 : 0);
