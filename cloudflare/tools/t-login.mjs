/**
 * Signing in.
 *
 * Three faults were found together and are fixed together, so they are
 * guarded together:
 *
 *  1. A shop is minted under a random id, and the id its staff are told
 *     to type is made later, inside the shop. Nothing ever wrote the
 *     second one down, so "Sign in with your shop ID" could not find a
 *     single real shop - it answered "check the shop ID" to the correct
 *     id.
 *  2. A session's expiry was fixed at the moment of signing in, so a
 *     counter opened in the morning asked for a password again that
 *     evening, mid-rush.
 *  3. Five wrong tries locked the owner out for a quarter of an hour.
 */
import fs from 'node:fs';
import { installShims } from '../src/appsscript-shims.js';
installShims(globalThis, { props: {} });
import { routeOf } from '../src/routing.js';
import * as backend from '../src/backend-bundle.js';

let pass = 0, fail = 0;
const check = (name, ok, extra) => {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
};

/* A world where one shop exists: its object is named TNT-9F2A1B0C4D5E
   and its bills say TNT-10001. The directory knows the email only,
   which is exactly the state every real shop was left in. */
function makeWorld() {
  const lookup = { 'email:owner@shop.test': 'TNT-9F2A1B0C4D5E' };
  const asked = [];
  const directory = {
    async find(kind, key) { return lookup[kind + ':' + String(key).toLowerCase()] || null; },
    async put(kind, key, id) { lookup[kind + ':' + String(key).toLowerCase()] = id; return true; },
    /* As the Directory does it: an id somebody holds is never taken. */
    async claimShop(shopId, id) {
      const key = 'shop:' + String(shopId).toLowerCase();
      if (lookup[key] && lookup[key] !== id) return lookup[key];
      lookup[key] = id;
      return id;
    },
    async tenants() { return ['__admin__', 'TNT-9F2A1B0C4D5E', 'TNT-0000DEADBEEF']; }
  };
  const env = {
    SUPER_ADMIN_EMAIL: '',
    DIRECTORY: { idFromName: () => 'd', get: () => directory },
    TENANT: {
      idFromName: (n) => n,
      get: (n) => ({
        async shopId() {
          asked.push(n);
          if (n === 'TNT-9F2A1B0C4D5E') return 'TNT-10001';
          if (n === 'TNT-0000DEADBEEF') return 'TNT-10002';
          return '';
        }
      })
    }
  };
  return { env, lookup, asked };
}

console.log('\n  The id a shop is known by');

{
  const w = makeWorld();
  const got = await routeOf({ action: 'shop_staff', payload: { shop_id: 'TNT-10001' } }, w.env);
  check('the id printed on the bill finds the shop', got === 'TNT-9F2A1B0C4D5E', got);
  check('the mapping is written down', w.lookup['shop:tnt-10001'] === 'TNT-9F2A1B0C4D5E',
        w.lookup['shop:tnt-10001']);
  check('it stops as soon as it has found the shop',
        w.asked.length === 1 && !w.lookup['shop:tnt-10002'], w.asked);
}

{
  const w = makeWorld();
  await routeOf({ action: 'shop_staff', payload: { shop_id: 'TNT-10001' } }, w.env);
  const before = w.asked.length;
  const got = await routeOf({ action: 'shop_staff', payload: { shop_id: 'TNT-10001' } }, w.env);
  check('a second sign-in goes straight there', got === 'TNT-9F2A1B0C4D5E', got);
  check('and asks no shop anything', w.asked.length === before, w.asked.length - before);
}

{
  const w = makeWorld();
  const got = await routeOf({ action: 'shop_staff', payload: { shop_id: 'tnt-10001' } }, w.env);
  check('typed in small letters still finds it', got === 'TNT-9F2A1B0C4D5E', got);
}

{
  const w = makeWorld();
  const got = await routeOf({ action: 'shop_staff', payload: { shop_id: 'TNT-99999' } }, w.env);
  check('an id that belongs to nobody finds nothing', got === null, got);
}

{
  const w = makeWorld();
  const got = await routeOf({ action: 'shop_staff', payload: { shop_id: 'not a shop id' } }, w.env);
  check('rubbish is not allowed to set every shop working', got === null && w.asked.length === 0,
        w.asked.length);
}

{
  const w = makeWorld();
  const got = await routeOf({ action: 'login', payload: { email: 'owner@shop.test' } }, w.env);
  check('signing in by email still goes the direct way',
        got === 'TNT-9F2A1B0C4D5E' && w.asked.length === 0, w.asked.length);
}

console.log('\n  Which shops the directory admits to knowing');

/* The Directory runs only inside a Durable Object, so this reads the
   source. Worth the awkwardness: when this list came back empty, the
   admin console had no shops to show and sign-in by shop id had none
   to ask, and nothing anywhere said so. */
{
  const src = fs.readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('async tenants()'),
                         src.indexOf('async tenants()') + 400);
  check('a shop known only by its email still counts as a shop',
        /kind IN \([^)]*'email'/.test(body), body.slice(0, 160));
  check('and a sign-up writes the row that names it',
        /d\.put\('tenant', fresh, fresh\)/.test(src));
}

{
  const w = makeWorld();
  const got = await routeOf({ action: 'device_request_code',
                              payload: { tenant_id: 'TNT-10001' } }, w.env);
  check('a phone asking to be let on reaches the shop it names',
        got === 'TNT-9F2A1B0C4D5E', got);
}

{
  const w = makeWorld();
  const got = await routeOf({ action: 'device_join',
                              payload: { code: 'ABC123', tenant_id: 'TNT-10001' } },
                            w.env);
  check('a phone handing over its code reaches the shop too',
        got === 'TNT-9F2A1B0C4D5E', got);
  const lost = await routeOf({ action: 'device_join', payload: { code: 'ABC123' } },
                             makeWorld().env);
  check('and a code with no shop beside it has nowhere to go, as before',
        lost === null, lost);
}

console.log('\n  Asked about an address nobody has');

{
  const src = fs.readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8');
  check('a forgotten password still reaches the handler that answers it',
        /ANSWERED_ANYWAY\.has\(action\)/.test(src));
  const { ANSWERED_ANYWAY } = await import('../src/routing.js');
  check('signing in and resetting a password are both on that list',
        ANSWERED_ANYWAY.has('login') && ANSWERED_ANYWAY.has('forgot_password_start'));
  check('and nothing that touches a shop\'s data is',
        !ANSWERED_ANYWAY.has('bill_create') && !ANSWERED_ANYWAY.has('products_list'));
}

console.log('\n  How long a sign-in lasts');

check('a session left alone lasts a fortnight, not half a day',
      backend.APP.SESSION_HOURS === 24 * 14, backend.APP.SESSION_HOURS);
check('a support view is still not given a length of its own',
      backend.sessionHoursFor_('TNT-1', 'SUPPORT') === 0);
check('a till in a shop gets the shop length',
      backend.sessionHoursFor_('', 'FULL') === backend.APP.SESSION_HOURS);

console.log('\n  Getting the password wrong');

check('more than five tries before the door shuts', backend.APP.MAX_FAILED_LOGIN >= 8,
      backend.APP.MAX_FAILED_LOGIN);
check('and it opens again in minutes, not a quarter of an hour',
      backend.APP.LOCKOUT_MINUTES <= 5, backend.APP.LOCKOUT_MINUTES);

console.log('\n==========================================');
console.log('  SIGNING IN: PASSED ' + pass + '  FAILED ' + fail);
console.log('==========================================\n');
process.exit(fail ? 1 : 0);
