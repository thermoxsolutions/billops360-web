/**
 * One catalogue, two screens.
 *
 * Products and menu items lived in separate tables with nothing joining
 * them. An item added in Products & Stock never appeared on the dining
 * screen, so a place selling food and packets both had to enter
 * everything twice and keep two prices in agreement by hand - and the
 * first anyone knew of a disagreement was a wrong bill.
 *
 * What the kitchen owns - station, prep time, veg or not - belongs to the
 * menu and must survive a catalogue edit. What the shop owns - name,
 * price, tax, whether it is sold at all - comes from the catalogue.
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

function shop(modules) {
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
  const started = call('signup_start', {
    business_name: 'Catalogue Test', business_type: modules.includes('dining') ? 'RESTAURANT' : 'RETAIL',
    owner_name: 'Test Owner', email: 'owner@catalogue' + modules.join('') + '.test',
    mobile: '98000000' + (10 + modules.length), password: 'Shop-' + Math.random().toString(36).slice(2, 10) + '3c',
    state_code: '08', city: 'Jaipur', pincode: '302001', address: 'Test street',
    terms_accepted: true, modules, billing_cycle: 'monthly'
  });
  const code = (String(mails[mails.length - 1].subject).match(/(\d{6})/) || [])[1];
  const token = call('signup_verify_otp', { otp_id: started.data.otp_id, otp: code }).data.session_token;
  return { call, token, repo: backend.Repo_('tenant', backend.TENANT_SCHEMA) };
}

console.log('\n=== a shop that serves food ===');
{
  const { call, token, repo } = shop(['retail', 'dining']);
  let r = call('product_save', { name: 'Masala Dosa', selling_price: 90, gst_rate: 5,
                                 category: 'South Indian' }, token);
  check('a product can be added', r.ok === true, r.message);
  const pid = r.data.product.product_id;

  const menu = call('menu_list', {}, token);
  check('and it is on the dining menu without anybody adding it twice',
        menu.ok && menu.data.menu.some((m) => m.name === 'Masala Dosa'),
        menu.ok && menu.data.menu.map((m) => m.name));
  const line = menu.data.menu.find((m) => m.name === 'Masala Dosa');
  check('at the same price', line && line.price === 90, line && line.price);
  check('with the same tax', line && line.gst_rate === 5, line && line.gst_rate);

  /* The kitchen sets what the kitchen owns. */
  const row = repo.findRow('Menu_Items', 'product_id', pid);
  repo.updateRow('Menu_Items', row, { station: 'TANDOOR', prep_minutes: 12, food_type: 'VEG' });

  r = call('product_save', { product_id: pid, name: 'Masala Dosa', selling_price: 110,
                             gst_rate: 5, category: 'South Indian' }, token);
  check('the price can be changed in the catalogue', r.ok === true, r.message);
  const after = call('menu_list', {}, token).data.menu.find((m) => m.name === 'Masala Dosa');
  check('and the menu follows it', after && after.price === 110, after && after.price);
  check('without losing what the kitchen set',
        after && after.station === 'TANDOOR' && after.prep_minutes === 12,
        after && [after.station, after.prep_minutes]);

  call('product_set_status', { product_id: pid, is_active: false }, token);
  const off = call('menu_list', {}, token).data.menu.find((m) => m.name === 'Masala Dosa');
  check('turning it off in the catalogue takes it off the menu too, so a '
        + 'line nobody sells cannot still reach the kitchen', !off,
        off && off.is_active);

  call('product_set_status', { product_id: pid, is_active: true }, token);
  check('and turning it back on brings it back',
        !!call('menu_list', {}, token).data.menu.find((m) => m.name === 'Masala Dosa'));

  const twice = repo.readAll('Menu_Items').filter((m) => String(m.product_id) === pid);
  check('three saves made one menu line, not three', twice.length === 1, twice.length);
}

console.log('\n=== a shop that does not ===');
{
  const { call, repo, token } = shop(['retail']);
  const r = call('product_save', { name: 'Notebook', selling_price: 40, gst_rate: 12 }, token);
  check('a product can be added', r.ok === true, r.message);
  check('and no menu row is written for a shop with no dining',
        repo.count('Menu_Items') === 0, repo.count('Menu_Items'));
}

console.log('\n=== the lists people pick from ===');
{
  const { call, token } = shop(['retail']);
  call('product_save', { name: 'Pen', selling_price: 10, category: 'Stationery',
                         sub_category: 'Writing', brand: 'Cello' }, token);
  call('product_save', { name: 'Pencil', selling_price: 5, category: 'Stationery',
                         sub_category: 'Writing', brand: 'Nataraj' }, token);
  const r = call('products_list', {}, token);
  check('categories come back', r.ok && r.data.categories.includes('Stationery'),
        r.ok && r.data.categories);
  check('sub-categories come back', r.ok && r.data.sub_categories.includes('Writing'),
        r.ok && r.data.sub_categories);
  check('brands come back, each once',
        r.ok && r.data.brands.length === 2 && r.data.brands.includes('Cello'),
        r.ok && r.data.brands);
  check('and the sub-category is kept on the product itself',
        r.ok && r.data.products.every((p) => p.sub_category === 'Writing'),
        r.ok && r.data.products.map((p) => p.sub_category));
}

console.log('\n==========================================');
console.log('  CATALOGUE: PASSED ' + pass + '  FAILED ' + fail);
console.log('==========================================\n');
process.exit(fail ? 1 : 0);
