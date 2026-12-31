/**
 * The whole thing, running: the real Worker, in the real runtime, with
 * real Durable Objects, asked over HTTP the way a phone asks.
 *
 * Every other test here calls the handlers directly, or the routing on
 * its own with a made-up world round it. Between the two sits the part
 * that broke: what the Worker does to a request on its way in and to a
 * reply on its way out. A phone could type the right code, be told it
 * was on the shop, and have its very next question refused - and five
 * hundred tests passed, because not one of them went through the door.
 *
 *   node tools/t-live.mjs          (needs wrangler; npx fetches it)
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const PORT = Number(process.env.T_LIVE_PORT || 8797);
const MAIL_PORT = PORT + 1;
const API = `http://127.0.0.1:${PORT}/`;
const STATE = fs.mkdtempSync(path.join(os.tmpdir(), 'tx360-live-'));
const ROOT_EMAIL = 'root@live.test';
const ROOT_PASS = 'Root-' + Math.random().toString(36).slice(2, 10) + '9A';

let pass = 0, fail = 0;
const check = (name, ok, extra) => {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---- the post office ---- */
const mails = [];
/* The same server stands in for WhatsApp: a message to one number is
   taken, to any other it is refused the way Meta refuses. */
const wrote = [];
const post = http.createServer((req, res) => {
  let s = '';
  req.on('data', (d) => { s += d; });
  req.on('end', () => {
    if (req.url.indexOf('/wa/') === 0) {
      const m = JSON.parse(s);
      wrote.push(Object.assign({ url: req.url, auth: req.headers.authorization }, m));
      const good = m.to === '919811100001';
      res.statusCode = good ? 200 : 400;
      res.end(JSON.stringify(good ? { messages: [{ id: 'wamid.1' }] } : { error: { message: 'Not on WhatsApp' } }));
      return;
    }
    try { mails.push(JSON.parse(s)); } catch (e) { /* not mail */ } res.end('{}');
  });
}).listen(MAIL_PORT, '127.0.0.1');

/* ---- the Worker ---- */
let child = null;
async function up() {
  const vars = { MAIL_KEY: 'x', MAIL_FROM: 'live@test.in',
                 MAIL_ENDPOINT: `http://127.0.0.1:${MAIL_PORT}/`,
                 SUPER_ADMIN_EMAIL: ROOT_EMAIL, SUPER_ADMIN_PASS: ROOT_PASS,
                 WHATSAPP_CLOUD_TOKEN: 'wa-token', WHATSAPP_PHONE_ID: '555',
                 WHATSAPP_ENDPOINT: `http://127.0.0.1:${MAIL_PORT}/wa/` };
  const args = ['dev', path.join('tools', 'live-entry.js'), '--local', '--port', String(PORT),
                '--ip', '127.0.0.1', '--persist-to', STATE];
  for (const k of Object.keys(vars)) args.push('--var', `${k}:${vars[k]}`);
  const env = Object.assign({}, process.env, { CI: '1', WRANGLER_SEND_METRICS: 'false' });
  /* Nothing here leaves the machine, and a proxy would only get in the
     way of the Worker reaching the post office next door. */
  for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY']) delete env[k];
  const bin = process.env.WRANGLER_BIN;
  child = bin ? spawn(bin, args, { cwd: ROOT, env, detached: true })
              : spawn('npx', ['--yes', 'wrangler'].concat(args), { cwd: ROOT, env, detached: true });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 120; i++) {
    try { if ((await call('health')).ok) return; } catch (e) { /* not yet */ }
    await wait(1000);
  }
  console.log(log.slice(-3000));
  throw new Error('the Worker never came up');
}
async function down() {
  if (!child) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { /* already gone */ }
  child = null;
  await wait(2000);
}

/* A different phone each time, so the limit on guessing per phone is not
   what this ends up testing. */
let phone = 0;
async function call(action, payload = {}, token = '', extra = {}) {
  const r = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign(
    { action, payload, session_token: token, client_hint: 'phone-' + (++phone) }, extra)) });
  return r.json();
}
async function rig(object, method, ...args) {
  const r = await fetch(API + '__rig', { method: 'POST', body: JSON.stringify({ object, method, args }) });
  return (await r.json()).value;
}
async function open(name, n) {
  const email = `owner-${name}@live.test`.toLowerCase();
  const password = 'Shop-' + Math.random().toString(36).slice(2, 10) + '9A';
  const started = await call('signup_start', {
    business_name: name, business_type: 'ALL_IN_ONE', owner_name: 'Owner ' + name,
    email, mobile: '98000000' + n, password, state_code: '08', city: 'Jaipur',
    pincode: '302001', address: 'Street', terms_accepted: true,
    modules: ['retail', 'dining'], billing_cycle: 'monthly' });
  if (!started.ok) throw new Error(started.message);
  let otp = '';
  for (let i = 0; i < 40 && !otp; i++) {
    await wait(150);
    const m = mails.filter((x) => x.to[0] === email).pop();
    otp = m ? (String(m.subject).match(/(\d{6})/) || [])[1] : '';
  }
  const done = await call('signup_verify_otp', { otp_id: started.data.otp_id, otp });
  if (!done.ok) throw new Error(done.message);
  return { name, email, password, token: done.data.session_token, id: done.data.tenant.tenant_id };
}

try {
  await up();

  console.log('\n=== a device moves to the new address ===');
  {
    const post = async (path, body) => (await fetch(API + path, { method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body) })).json();
    const box = 'A'.repeat(16) + '.' + 'b'.repeat(400);
    const put = await post('__move/put', { box });
    check('what a device holds is taken in, locked', put.ok && /^[a-f0-9]{40}$/.test(put.id), put);
    const took = await post('__move/take', { id: put.id });
    check('and handed over exactly as it came', took.ok && took.box === box);
    check('but only once', !(await post('__move/take', { id: put.id })).ok);
    check('a made-up number gets nothing', !(await post('__move/take', { id: 'f'.repeat(40) })).ok);
    check('something that is not a locked box is refused', !(await post('__move/put', { box: '{"a":1}' })).ok);
    check('and so is something far too big', !(await post('__move/put', { box: 'A'.repeat(16) + '.' + 'b'.repeat(300000) })).ok);
    check('and something that is not JSON', !(await post('__move/put', 'hello')).ok);
  }

  console.log('\n=== somebody prints a bill in the demo ===');
  {
    const bill = { no: 'INV/1', mode: 'CASH', total: 245, items: [{ name: 'Atta 5 kg', qty: 1, amount: 245 }] };
    /* The way the page sends it when it is being closed: plain text, no
       reply waited for. */
    const leave = async (mobile) => {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'demo_lead', payload: { mobile, visit: true, screens: ['Computer'], bill } }) });
      return { r, said: await r.json() };
    };
    const { r, said } = await leave('9811100001');
    check('their number is taken with nobody signed in', said.ok === true, said);
    check('and any website may send it', r.headers.get('access-control-allow-origin') === '*');
    check('what is to be sent stays inside', JSON.stringify(said).indexOf('wa_send') === -1, said);
    let mail = null;
    for (let i = 0; i < 40 && !(mail && wrote.length); i++) { await wait(150); mail = mails.find((m) => /9811100001/.test(m.subject)); }
    check('the owner is told by mail', !!mail && mail.to[0] === ROOT_EMAIL, mail && mail.to);
    const sent = wrote[0] || {};
    check('the copy goes out from the owner\'s WhatsApp number', sent.url === '/wa/555/messages' && sent.auth === 'Bearer wa-token'
          && sent.to === '919811100001' && sent.template && sent.template.name === 'demo_bill', sent);
    await leave('9811100002');
    const root = await call('login', { email: ROOT_EMAIL, password: ROOT_PASS });
    let seen = null;
    for (let i = 0; i < 30; i++) {
      await wait(200);
      seen = await call('admin_leads_list', {}, root.data.session_token);
      if (seen.ok && seen.data.leads.length === 2 && seen.data.leads.every((l) => l.wa_status !== 'SENDING')) break;
    }
    const by = (m) => (seen.data.leads.find((l) => l.mobile === '+91' + m) || {});
    check('it is in the console, marked sent', by('9811100001').wa_status === 'SENT', by('9811100001'));
    check('and one WhatsApp would not take says why', by('9811100002').wa_status === 'FAILED Not on WhatsApp', by('9811100002').wa_status);
    const saved = await call('admin_lead_update', { lead_id: by('9811100001').lead_id, status: 'SOLD', note: '' }, root.data.session_token);
    check('where it can be marked sold', saved.ok, saved);
    check('nobody else can read the list', (await call('admin_leads_list', {})).ok === false);
    check('or say a message was sent', (await call('demo_lead_sent', { lead_id: by('9811100002').lead_id, ok: true })).ok === false);
  }

  console.log('\n=== two shops, two ids ===');
  const a = await open('Alpha', '31');
  const b = await open('Beta', '32');
  check('each shop gets an id of its own', a.id !== b.id, [a.id, b.id]);
  check('and it looks like one', /^TNT-\d{5}$/.test(a.id) && /^TNT-\d{5}$/.test(b.id), [a.id, b.id]);
  check('the id on Alpha\'s bills opens Alpha',
        (await call('shop_staff', { shop_id: a.id })).data.business_name === 'Alpha');
  check('the id on Beta\'s bills opens Beta',
        (await call('shop_staff', { shop_id: b.id })).data.business_name === 'Beta');

  console.log('\n=== a phone that has never been here ===');
  const made = await call('staff_create', { full_name: 'Rahul', mobile: '9811100001',
                                            role: 'WAITER', pin: '7391' }, a.token);
  check('a waiter with no email is added', made.ok, made.message);
  await call('device_request_code', { tenant_id: a.id });
  let asked = await call('device_requests', {}, a.token);
  const code = asked.data.requests[0].code;
  check('the owner is shown six digits', /^\d{6}$/.test(code), code);
  check('the other shop\'s owner is not', !(await call('device_requests', {}, b.token)).data.requests.length);
  const joined = await call('device_join', { code, tenant_id: a.id });
  check('the code puts the phone on the shop', joined.ok, joined.message);
  const dev = joined.data.device_token;

  const staff = await call('device_staff', {}, dev);
  check('and the very next thing it asks is answered', staff.ok, staff.message);
  const who = staff.ok && staff.data.staff.find((p) => p.full_name === 'Rahul');
  check('with the waiter\'s name in it', !!who);
  const wrong = await call('device_sign_in', { user_id: who.user_id, pin: '0001' }, dev);
  check('a wrong PIN says so, and says nothing about a session',
        !wrong.ok && /PIN/.test(wrong.message) && !/session/i.test(wrong.message), wrong.message);
  const inn = await call('device_sign_in', { user_id: who.user_id, pin: '7391' }, dev);
  check('the right one signs him in', inn.ok, inn.message);
  check('and he can work', (await call('tables_list', {}, inn.data.session_token)).ok);
  check('the notice has gone from the owner\'s screen',
        !(await call('device_requests', {}, a.token)).data.requests.length);
  await call('device_request_code', { tenant_id: a.id });
  check('a second phone can ask straight away',
        (await call('device_requests', {}, a.token)).data.requests.length === 1);

  console.log('\n=== the same phone, after everything has been restarted ===');
  await down();
  await up();
  const again = await call('device_staff', {}, dev);
  check('it is still on the shop', again.ok, again.message);
  check('the waiter is still signed in',
        (await call('tables_list', {}, inn.data.session_token)).ok);

  console.log('\n=== guessing ===');
  const live = (await call('device_requests', {}, a.token)).data.requests[0].code;
  const not = live === '111222' ? '222111' : '111222';
  for (let i = 0; i < 6; i++) await call('device_join', { code: not, tenant_id: a.id });
  check('a code that has been guessed at stops working',
        !(await call('device_join', { code: live, tenant_id: a.id })).ok);

  console.log('\n=== a shop left over from when they were all TNT-10001 ===');
  const beta = await rig('directory', 'find', 'shop', b.id);
  await rig(beta, 'renumber', b.id, a.id);
  await rig('directory', 'forget', 'shop', b.id);
  const me = await call('session_me', {}, b.token);
  check('it is given a number of its own the next time it is opened',
        me.ok && me.data.tenant.tenant_id !== a.id, me.ok ? me.data.tenant.tenant_id : me.message);
  const fresh = me.ok && me.data.tenant.tenant_id;
  check('which opens it', (await call('shop_staff', { shop_id: fresh })).data.business_name === 'Beta');
  check('while the shop that had the number keeps it',
        (await call('shop_staff', { shop_id: a.id })).data.business_name === 'Alpha');
  check('its owner is still signed in', (await call('products_list', {}, b.token)).ok);

  console.log('\n=== an item from its barcode ===');
  const pack = '8901234567890';
  const none = await call('barcode_lookup', { code: pack }, a.token);
  check('a pack nobody has written is not known', none.ok && none.data.product === null && none.data.guess && none.data.guess.found === false, none);
  const added = await call('product_save', { name: 'Test Glucose Biscuit 100 g', barcode: pack, selling_price: 10, purchase_price: 8, gst_rate: 5 }, a.token);
  check('one shop adds it', added.ok, added.message);
  await wait(500);
  const mine = await call('barcode_lookup', { code: pack }, a.token);
  check('and is told that it has it', mine.ok && mine.data.product && mine.data.product.name === 'Test Glucose Biscuit 100 g' && !mine.data.guess);
  const theirs = await call('barcode_lookup', { code: pack }, b.token);
  check('the next shop gets the name', theirs.ok && theirs.data.product === null && theirs.data.guess.name === 'Test Glucose Biscuit 100 g', theirs);
  check('and not the price', !/selling|purchase|\b10\b|\b8\b/.test(JSON.stringify(theirs.data.guess)), theirs.data);
  check('nobody asks without signing in', !(await call('barcode_lookup', { code: pack })).ok);
  check('and can still sign in afresh',
        (await call('login', { email: b.email, password: b.password })).ok);

  console.log('\n=== the super admin ===');
  const root = await call('login', { email: ROOT_EMAIL, password: ROOT_PASS });
  check('signs in', root.ok, root.message);
  const rt = root.data.session_token;
  const list = await call('admin_tenants_list', {}, rt);
  const names = list.ok ? list.data.tenants.map((t) => t.business_name).sort().join() : '';
  check('sees every shop', names === 'Alpha,Beta', names || list.message);
  const got = await call('admin_tenant_get', { tenant_id: a.id }, rt);
  check('can open one by the id on its bills', got.ok, got.message);
  const ext = await call('admin_tenant_extend', { tenant_id: a.id, days: 30, reason: 'live test' }, rt);
  check('and what is done to it takes', ext.ok, ext.message);
  /* The runtime takes a hundred values in a query and no more. A shop that
     cut its hundred and first bill in the range lost its dashboard, and no
     test on another database could have said so. */
  {
    const shop = await rig('directory', 'find', 'shop', a.id);
    const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const bills = [], lines = [];
    for (let n = 0; n < 340; n++) {
      bills.push({ bill_id: 'BUSY-' + n, invoice_no: 'B/' + n, source: 'RETAIL', bill_date: day, bill_time: '12:00:00',
                   net_amount: 10, taxable_amount: 10, paid_cash: 10, bill_status: 'COMPLETED', user_name: 'Owner' });
      lines.push({ row_id: 'BUSY-' + n + '-1', bill_id: 'BUSY-' + n, name: 'Tea', qty: 1, rate: 10, line_total: 10 });
    }
    await rig(shop, 'load', { Retail_Bills: bills, Bill_Items: lines });
    for (const range of ['TODAY', '30D']) {
      const d = await call('dashboard_summary', { range }, a.token);
      check('a busy shop still has a dashboard, ' + range, d.ok && d.data.totals.bills === 340
            && d.data.top_items[0].qty === 340, d.ok ? d.data.totals : d.message);
    }
    const g = await call('gst_summary', { range: '30D' }, a.token);
    check('and its GST summary', g.ok, g.message);
    const one = await call('bill_get', { bill_id: 'BUSY-339' }, a.token);
    check('and any one bill is found', one.ok && one.data.bill.invoice_no === 'B/339', one.message);
  }
  const sum = await call('admin_overview', {}, root.data.session_token);
  check('and the console counts them all, not just the first', sum.ok && sum.data.counts.total === 2,
        sum.data && sum.data.counts);
  const round = await rig('morning');
  check('the morning round visits every shop and none of them fails',
        round.shops >= 2 && round.failed.length === 0, round);
  const view = await call('admin_support_view', { tenant_id: a.id, reason: 'live test' }, rt);
  check('a support view opens', view.ok, view.message);
  const vt = view.ok ? view.data.session_token : '';
  check('and can read', (await call('products_list', {}, vt)).ok);
  check('but not write', !(await call('product_save', { name: 'X', selling_price: 1 }, vt)).ok);
  const shut = await call('admin_tenant_create', { business_name: 'Gamma', owner_name: 'G',
    email: 'owner-gamma@live.test', mobile: '9800000033', password: 'Shop-Gamma9A',
    state_code: '08', business_type: 'RETAIL' }, rt);
  check('a shop opened by hand gets the next number', shut.ok
        && [a.id, fresh].indexOf(shut.data.tenant.tenant_id) === -1,
        shut.ok ? shut.data.tenant.tenant_id : shut.message);
  check('and its owner can sign in',
        (await call('login', { email: 'owner-gamma@live.test', password: 'Shop-Gamma9A' })).ok);

  console.log('\n=== the desk ===');
  const desk = async (o) => (await fetch(API + '__parcel', { method: 'POST', body: JSON.stringify(o) })).json();
  const dk = 'd'.repeat(40);
  await desk({ a: 'claim', key: dk });
  const people = await desk({ a: 'leads', key: dk });
  const one = people.ok && people.data.leads.find((l) => /9811100002$/.test(l.mobile));
  check('its owner sees who left a number', !!one, people.message);
  check('and the shops that signed up', people.ok && people.data.shops.some((t) => /alpha/i.test(t.name) || /beta/i.test(t.name)), people.ok && people.data.shops.map((t) => t.name));
  check('nobody else does', !(await desk({ a: 'leads', key: 'e'.repeat(40) })).ok);
  await desk({ a: 'crm-save', key: dk, id: 'p:9811100002', stage: 'talk', note: 'Called once', lead_id: one && one.lead_id });
  await wait(600);
  check('a call written on the desk is on the lead as well', (await desk({ a: 'leads', key: dk })).data.leads.find((l) => /9811100002$/.test(l.mobile)).status === 'CALLED');

  console.log('\n=== what a stranger can type ===');
  check('the admin\'s name on a made-up session opens nothing',
        !(await call('admin_tenant_get', { tenant_id: a.id }, '__admin__~nonsense')).ok);
  check('nor does claiming to be the super admin',
        !(await call('admin_tenant_get', { tenant_id: a.id }, '', { internal_super: true })).ok);
  check('nor does a shop owner\'s session',
        !(await call('admin_tenant_get', { tenant_id: a.id }, b.token)).ok);
} catch (err) {
  fail++;
  console.log('  FAIL  it ran to the end -> ' + (err && err.stack));
} finally {
  await down();
  post.close();
  fs.rmSync(STATE, { recursive: true, force: true });
}

console.log('\n==========================================');
console.log('  LIVE WORKER: PASSED ' + pass + '  FAILED ' + fail);
console.log('==========================================\n');
process.exit(fail ? 1 : 0);
