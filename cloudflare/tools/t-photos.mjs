/**
 * Item pictures, on the stack that actually runs.
 *
 * The weight is the whole risk here. A phone camera produces two or three
 * megabytes; stored for every item of every shop that becomes the biggest
 * thing in the database and the slowest part of opening a catalogue on a
 * phone. So the rule the server has to keep is simple: a picture that
 * would be expensive never reaches storage at all, and a device that is
 * already up to date pays nothing to find that out.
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

const PASSWORD = 'Shop-' + Math.random().toString(36).slice(2, 10) + '7b';
const started = call('signup_start', {
  business_name: 'Photo Test', business_type: 'RETAIL', owner_name: 'Test Owner',
  email: 'owner@photos.test', mobile: '9800000014', password: PASSWORD,
  state_code: '08', city: 'Jaipur', pincode: '302001', address: 'Test street',
  terms_accepted: true, modules: ['retail'], billing_cycle: 'monthly'
});
const TOKEN = call('signup_verify_otp',
  { otp_id: started.data.otp_id, otp: codeFromMail() }).data.session_token;

const PID = call('product_save', { name: 'Chai', selling_price: 10, gst_rate: 0 },
                 TOKEN).data.product.product_id;
const PID2 = call('product_save', { name: 'Samosa', selling_price: 15, gst_rate: 0 },
                  TOKEN).data.product.product_id;

const b64 = (bytes) => Buffer.alloc(bytes, 7).toString('base64');

console.log('\n=== a picture is kept against the item ===');
{
  let r = call('photo_save', { product_id: PID, data: b64(9000), mime: 'image/jpeg' }, TOKEN);
  check('a thumbnail is accepted', r.ok === true, r.message);
  check('and the size it reports is the real one, not the base64 length',
        r.ok && Math.abs(r.data.bytes - 9000) < 4, r.ok && r.data.bytes);

  r = call('photo_save', { product_id: PID, data: 'data:image/jpeg;base64,' + b64(800) }, TOKEN);
  check('a data URL is accepted as readily as bare base64', r.ok === true, r.message);

  r = call('photo_save', { product_id: 'NOPE', data: b64(500) }, TOKEN);
  check('a picture for a product that does not exist is refused', r.ok === false);

  r = call('photo_save', { product_id: PID, data: 'not base64 at all !!' }, TOKEN);
  check('something that is not a picture is refused', r.ok === false);
}

console.log('\n=== a full-size photo never reaches storage ===');
{
  const r = call('photo_save', { product_id: PID2, data: b64(2 * 1024 * 1024) }, TOKEN);
  check('a 2 MB camera photo is refused', r.ok === false);
  check('and the refusal says what to do about it',
        !r.ok && /KB/.test(String(r.message)), r.message);
  check('nothing was stored for it',
        backend.Repo_('tenant', backend.TENANT_SCHEMA)
          .findRow('Product_Photos', 'product_id', PID2) === 0 ||
        !backend.Repo_('tenant', backend.TENANT_SCHEMA)
          .findRow('Product_Photos', 'product_id', PID2));
}

console.log('\n=== asking what is new costs almost nothing ===');
{
  const r = call('photo_index', {}, TOKEN);
  check('the index opens', r.ok === true, r.message);
  const rows = (r.data && r.data.photos) || [];
  check('it lists the one product that has a picture', rows.length === 1, rows.length);
  check('and carries no picture data at all',
        rows.length === 1 && rows[0].data === undefined && !!rows[0].hash, rows[0]);
  check('the whole index is far smaller than one thumbnail',
        JSON.stringify(r.data.photos).length < 200, JSON.stringify(r.data.photos).length);
}

console.log('\n=== a device fetches only what it is missing ===');
{
  let r = call('photo_fetch', { product_ids: [PID] }, TOKEN);
  check('the picture comes back', r.ok === true && r.data.photos.length === 1, r.message);
  check('with its data and type', r.ok && !!r.data.photos[0].data
        && r.data.photos[0].mime === 'image/jpeg');

  const first = call('photo_index', {}, TOKEN).data.photos[0].hash;
  call('photo_save', { product_id: PID, data: b64(1200) }, TOKEN);
  const second = call('photo_index', {}, TOKEN).data.photos[0].hash;
  check('replacing the picture changes its hash, so devices know to refetch',
        first !== second, [first, second]);

  r = call('photo_fetch', { product_ids: [] }, TOKEN);
  check('asking for nothing is refused rather than returning everything', r.ok === false);

  const many = new Array(50).fill(PID);
  r = call('photo_fetch', { product_ids: many }, TOKEN);
  check('one fetch is capped, so a reply cannot grow without limit',
        r.ok && r.data.photos.length <= 24, r.ok && r.data.photos.length);
  check('and it says there is more to come', r.ok && r.data.more === true);
}

console.log('\n=== removing a picture ===');
{
  let r = call('photo_delete', { product_id: PID }, TOKEN);
  check('the picture can be taken off', r.ok === true, r.message);
  check('the index no longer lists it',
        call('photo_index', {}, TOKEN).data.photos.length === 0);
  r = call('photo_delete', { product_id: PID }, TOKEN);
  check('removing one that is already gone is not an error', r.ok === true);
}

console.log('\n=== the product list stays cheap ===');
{
  call('photo_save', { product_id: PID, data: b64(20000) }, TOKEN);
  const r = call('products_list', {}, TOKEN);
  const text = JSON.stringify(r.data);
  check('a 20 KB picture does not travel with the product list',
        text.length < 4000, text.length);
}

console.log('\n==========================================');
console.log('  PHOTOS: PASSED ' + pass + '  FAILED ' + fail);
console.log('==========================================\n');
process.exit(fail ? 1 : 0);
