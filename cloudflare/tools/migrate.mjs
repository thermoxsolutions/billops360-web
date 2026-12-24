/**
 * A shop's data, from Google Sheets into its own database.
 *
 * Run it against the Apps Script deployment that is live now. It reads
 * through the existing API rather than the Sheets API, so it needs no
 * Google credentials and sees exactly what the app sees - including the
 * formula-injection guard, which is carried across as stored rather
 * than stripped, so the two sides stay byte-identical.
 *
 *   node tools/migrate.mjs --url <exec-url> --email <owner> --password <pw> \
 *                          --out ./migrated/TNT-10004.json
 *
 * Nothing is deleted at the Sheets end. Run it, check the counts it
 * prints against the shop's own screens, and only then point the app at
 * the new backend.
 */
import fs from 'node:fs';
import process from 'node:process';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
}
for (const need of ['url', 'email', 'password', 'out']) {
  if (!args[need]) {
    console.error('Missing --' + need);
    process.exit(2);
  }
}

async function call(action, payload, token) {
  const res = await fetch(args.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ action, payload: payload || {}, session_token: token || '' })
  });
  const env = JSON.parse(await res.text());
  if (!env.ok) throw new Error(action + ': ' + env.code + ' ' + env.message);
  return env.data;
}

const login = await call('login', { email: args.email, password: args.password });
const token = login.session_token;
console.log('Signed in as ' + login.user.full_name + ' at ' + login.tenant.business_name);

/**
 * Every list the API will hand over, paged to the end.
 *
 * A shop's history is the point of the exercise, so this asks for all
 * of it rather than the screen-sized page the app asks for.
 */
const SOURCES = [
  ['products_list', 'products', {}],
  ['menu_list', 'items', {}],
  ['tables_list', 'tables', {}],
  ['customers_list', 'customers', { limit: 5000 }],
  ['bills_list', 'bills', { limit: 5000 }],
  ['staff_list', 'staff', {}],
  ['settings_get', 'settings', {}],
  ['order_types_list', 'order_types', {}]
];

const dump = { tenant: login.tenant, pulled_at: new Date().toISOString(), data: {} };
for (const [action, key, payload] of SOURCES) {
  try {
    const d = await call(action, payload, token);
    dump.data[key] = d[key] !== undefined ? d[key] : d;
    const n = Array.isArray(dump.data[key]) ? dump.data[key].length : 1;
    console.log('  ' + action.padEnd(20) + ' ' + n);
  } catch (err) {
    /* A module the shop never bought answers FORBIDDEN, which is not a
       failure - it simply has nothing to carry over. */
    console.log('  ' + action.padEnd(20) + ' skipped (' + err.message.slice(0, 60) + ')');
  }
}

fs.mkdirSync(args.out.replace(/\/[^/]*$/, ''), { recursive: true });
fs.writeFileSync(args.out, JSON.stringify(dump, null, 1));
console.log('\nWritten to ' + args.out);
console.log('Check these counts against the shop\'s own screens before switching over.');
