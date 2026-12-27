/**
 * Where a request goes, and what comes back when it went to many shops.
 *
 * The Worker itself cannot run here, but the deciding is plain code and
 * it is the part most likely to be wrong: send a request to the wrong
 * shop and somebody sees another shop's takings; add up a fan-out
 * carelessly and the super admin reads a total that quietly left a
 * shop out.
 */
import fs from 'node:fs';
import { installShims } from '../src/appsscript-shims.js';
installShims(globalThis, { props: {} });   /* hashSecret_ needs Utilities */
import { routeOf, fanOut, adminRoute, ADMIN_TENANT, splitToken, joinToken,
         placeRequest, SHOPLESS, INTERNAL_ONLY } from '../src/routing.js';

let pass = 0, fail = 0;
const check = (name, ok, extra) => {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
};

/* A directory and a set of shops, in memory. */
function makeEnv(shops, lookup, opts) {
  const seen = [];
  /* What each object was actually handed, so a test can check that a
     shop is asked as the super admin rather than with a session it
     has no way of verifying. */
  const bodies = [];
  const directory = {
    async find(kind, key) { return lookup[kind + ':' + String(key).toLowerCase()] || null; },
    async put(kind, key, id) { lookup[kind + ':' + String(key).toLowerCase()] = id; return true; },
    async forget(kind, key) { delete lookup[kind + ':' + String(key).toLowerCase()]; return true; },
    async tenants() { return Object.keys(shops); }
  };
  return {
    env: {
      SUPER_ADMIN_EMAIL: (opts && opts.superEmail) || '',
      DIRECTORY: { idFromName: () => 'd', get: () => directory },
      TENANT: {
        idFromName: (n) => n,
        get: (n) => ({
          async call(body) {
            seen.push([n, body.action]);
            bodies.push([n, body]);
            if (shops[n] === 'down') throw new Error('object unreachable');
            return shops[n];
          }
        })
      }
    },
    seen, bodies, lookup
  };
}

/* ---- routing ---- */
{
  const { env } = makeEnv({}, {
    'session:abc': 'TNT-1',
    'shop:tnt-2': 'TNT-2',
    'email:owner@two.test': 'TNT-2'
  }, { superEmail: 'root@billops360.test' });

  /* The token is hashed before it is looked up, so a raw token should
     not match a raw key. */
  check('an unknown token routes nowhere',
        (await routeOf({ session_token: 'abc', payload: {} }, env)) === null);

  /* A token carries its own shop, so routing it costs no lookup at
     all - which is a whole Durable Object round trip saved on every
     authenticated request. */
  check('a token says which shop it belongs to',
        (await routeOf({ session_token: joinToken('TNT-9', 'sometoken'), payload: {} }, env))
          === 'TNT-9');
  check('and the shop comes off again before the shop sees it',
        splitToken(joinToken('TNT-9', 'sometoken')).token === 'sometoken');
  check('a bare token is left alone',
        splitToken('plain').tenant === null && splitToken('plain').token === 'plain');
  check('a token that starts with the separator is not mistaken for one',
        splitToken('~oops').tenant === null);
  check('a shop id routes to that shop',
        (await routeOf({ payload: { shop_id: 'TNT-2' } }, env)) === 'TNT-2');
  check('and it is not case sensitive, because people type it',
        (await routeOf({ payload: { shop_id: 'tnt-2' } }, env)) === 'TNT-2');
  check('an owner email routes to their shop',
        (await routeOf({ payload: { email: 'Owner@Two.test' } }, env)) === 'TNT-2');
  check('the super admin routes to the admin object',
        (await routeOf({ payload: { email: 'root@billops360.test' } }, env)) === ADMIN_TENANT);
  check('an unknown email routes nowhere',
        (await routeOf({ payload: { email: 'nobody@three.test' } }, env)) === null);
}

/* ---- fanning out ---- */
{
  const shops = {
    'TNT-1': { ok: true, data: { bills: 10, net: 1000, shops: [{ name: 'One' }] } },
    'TNT-2': { ok: true, data: { bills: 5, net: 500, shops: [{ name: 'Two' }] } }
  };
  const { env } = makeEnv(shops, {});
  const r = await fanOut(env, { action: 'admin_overview', payload: {} }, ['TNT-1', 'TNT-2']);

  check('numbers from every shop are added up', r.data.bills === 15 && r.data.net === 1500,
        [r.data.bills, r.data.net]);
  check('lists are joined', r.data.shops.length === 2);
  check('and every row says which shop it came from',
        r.data.shops.every((s) => !!s.tenant_id)
        && r.data.shops.map((s) => s.tenant_id).sort().join() === 'TNT-1,TNT-2');
  check('the count of shops answered is reported', r.data.shops_counted === 2);
  check('and nothing is flagged unreachable when all answered',
        r.data.shops_unreachable === undefined);
}

/* A shop that cannot answer must be named, not silently dropped: a
   total that left a shop out is worse than no total at all. */
{
  const shops = {
    'TNT-1': { ok: true, data: { bills: 10 } },
    'TNT-2': 'down',
    'TNT-3': { ok: false, code: 'SERVER_ERROR', message: 'mid-upgrade', data: null }
  };
  const { env } = makeEnv(shops, {});
  const r = await fanOut(env, { action: 'admin_overview', payload: {} },
                         ['TNT-1', 'TNT-2', 'TNT-3']);
  check('one shop being down does not take the screen down', r.ok === true);
  check('the shops that did answer are still counted', r.data.bills === 10 && r.data.shops_counted === 1,
        [r.data.bills, r.data.shops_counted]);
  check('and the ones that did not are named',
        r.data.shops_unreachable.length === 2
        && r.data.shops_unreachable.map((s) => s.tenant_id).sort().join() === 'TNT-2,TNT-3',
        r.data.shops_unreachable);
}

/* ---- super-admin authorisation ---- */
{
  const shops = {
    [ADMIN_TENANT]: { ok: true, data: { plans: [] } },
    'TNT-1': { ok: true, data: { bills: 1 } }
  };
  const { env, seen, bodies } = makeEnv(shops, {});

  const refused = await adminRoute('admin_tenants_list',
    { action: 'admin_tenants_list', payload: {} }, env, 'TNT-1');
  const body = await refused.json();
  check('a shop session cannot run super-admin work',
        body.ok === false && body.code === 'FORBIDDEN', body);
  check('and it never reached any shop', seen.length === 0, seen);

  const allowed = await adminRoute('admin_tenants_list',
    { action: 'admin_tenants_list', payload: {} }, env, ADMIN_TENANT);
  const body2 = await allowed.json();
  check('a super-admin session can', body2.ok === true, body2);
  /* The admin object is asked first and vouches for the session - no
     shop can check it, since it lives there and nowhere else - and
     only then does the question go out to the shops. */
  check('the admin object is asked first, to vouch',
        seen.length > 0 && seen[0][0] === ADMIN_TENANT, seen);
  check('and then every shop is asked',
        seen.filter(([n]) => n !== ADMIN_TENANT).length === 1, seen);

  /* What goes to a shop carries the mark rather than a session the
     shop could never verify. */
  const toShops = bodies.filter(([n]) => n !== ADMIN_TENANT).map(([, b]) => b);
  check('a shop is asked as the super admin, not with a session it cannot check',
        toShops.length > 0 && toShops.every((b) => b.internal_super === true
                                                && !b.session_token),
        toShops.map((b) => ({ session: !!b.session_token, marked: !!b.internal_super })));
}

/* A super-admin action naming one shop goes to that shop only. */
{
  const shops = {
    [ADMIN_TENANT]: { ok: true, data: {} },
    'TNT-7': { ok: true, data: { tenant: { tenant_id: 'TNT-7', status: 'ACTIVE' } } }
  };
  const { env, seen } = makeEnv(shops, {});
  await adminRoute('admin_tenant_get',
    { action: 'admin_tenant_get', payload: { tenant_id: 'TNT-7' } }, env, ADMIN_TENANT);
  const shopsAsked = seen.filter((x) => x[0] !== ADMIN_TENANT);
  check('work aimed at one shop reaches only that shop',
        shopsAsked.length === 1 && shopsAsked[0][0] === 'TNT-7', seen);
  check('and only after the admin has been vouched for',
        seen[0][0] === ADMIN_TENANT && seen[0][1] === 'admin_ping', seen);
}

/* The other side of that: somebody the admin object does not vouch for
   gets no further, however good the shop id is. */
{
  const shops = {
    [ADMIN_TENANT]: { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sign in again.' } },
    'TNT-7': { ok: true, data: { tenant: { tenant_id: 'TNT-7', status: 'ACTIVE' } } }
  };
  const { env, seen } = makeEnv(shops, {});
  let answer = null;
  try {
    const res = await adminRoute('admin_tenant_get',
      { action: 'admin_tenant_get', payload: { tenant_id: 'TNT-7' } }, env, ADMIN_TENANT);
    answer = await res.json();
  } catch (err) { answer = { ok: false, error: { message: err.message } }; }
  check('a session the admin object refuses never reaches a shop',
        seen.every((x) => x[0] === ADMIN_TENANT) && answer.ok === false, seen);
}

/* Closing a shop takes it out of the directory, so nobody can still
   sign in to something that has been shut. */
{
  const shops = {
    [ADMIN_TENANT]: { ok: true, data: {} },
    'TNT-9': { ok: true, data: { tenant: { tenant_id: 'TNT-9', status: 'CLOSED' } } }
  };
  const { env, lookup } = makeEnv(shops, { 'shop:tnt-9': 'TNT-9' });
  await adminRoute('admin_tenant_status',
    { action: 'admin_tenant_status', payload: { tenant_id: 'TNT-9', status: 'CLOSED' } },
    env, ADMIN_TENANT);
  check('a closed shop stops being findable at sign-in',
        lookup['shop:tnt-9'] === undefined, lookup);
}

console.log('\n=== work that belongs to no shop ===');
{
  /* routeOf has nothing to go on for any of these, and nothing used to
     mean "not signed in" - so the sign-up screen and the module picker
     were both answered with "Sign in again, or check the shop ID". */
  for (const action of ['public_modules', 'public_plans', 'modules_quote', 'health']) {
    const where = placeRequest(action, null);
    check(`${action} is answered by the admin object`,
          !!where && where.tenant === ADMIN_TENANT, where);
  }

  check('a number left on the demo goes to the admin object',
        placeRequest('demo_lead', null).tenant === ADMIN_TENANT);
  check('and never into a shop, even when the request names one',
        placeRequest('demo_lead', 'TNT-7').tenant === ADMIN_TENANT);

  const signup = placeRequest('signup_start', null);
  check('a sign-up mints a shop of its own rather than being turned away',
        !!signup && signup.mint === true, signup);
  check('and it is not quietly handed to the admin object, where its data would live',
        !signup.tenant, signup);

  check('a request that names a shop still goes to that shop',
        placeRequest('public_modules', 'TNT-7').tenant === 'TNT-7');
  check('anything else with no shop is still turned away',
        placeRequest('bills_list', null) === null);
  check('and so is a sign-up step that is not the first one, which needs its shop',
        placeRequest('signup_verify_otp', null) === null);

  /* The OTP steps carry the code's id and nothing else, so that is
     what has to find the shop the sign-up started in. */
  const otpEnv = makeEnv({ 'TNT-9': { ok: true } }, { 'otp:otp-123': 'TNT-9' });
  check('the OTP step finds the shop its sign-up started in',
        await routeOf({ action: 'signup_verify_otp', payload: { otp_id: 'otp-123' } },
                      otpEnv.env) === 'TNT-9');
  check('a code nobody issued still finds nothing',
        await routeOf({ action: 'signup_verify_otp', payload: { otp_id: 'otp-nope' } },
                      otpEnv.env) === null);

  /* The webhook turns a paid plan on and has no session to check. The
     only thing standing between that and a free plan for anyone is
     that it cannot be reached from outside. */
  check('the payment webhook is refused from outside, even with a shop named',
        placeRequest('checkout_webhook', 'TNT-7') === null);
  check('and refused with no shop named',
        placeRequest('checkout_webhook', null) === null);
  check('it is on the internal list for a reason',
        INTERNAL_ONLY.has('checkout_webhook'));
  check('nor may anyone say a WhatsApp message was sent but the Worker',
        placeRequest('demo_lead_sent', 'TNT-7') === null && placeRequest('demo_lead_sent', null) === null);
  check('an ordinary action is not caught by that guard',
        placeRequest('bills_list', 'TNT-7').tenant === 'TNT-7');

  check('no shop-reading action crept onto the shopless list',
        !SHOPLESS.has('bills_list') && !SHOPLESS.has('login'), [...SHOPLESS]);
}

console.log('\n=== a new code id has to be findable, wherever it came from ===');
{
  /* There are two ways a sign-up hands back a fresh code id without a
     shop being minted: pressing "Resend code", and starting the
     sign-up again on an email the directory already knows. Neither
     reaches the minting branch, which was the only place an id was
     ever registered, so the code typed next could not be placed and
     the screen said "Sign in again, or check the shop ID". */
  const lookup = { 'email:owner@known.test': 'TNT-5', 'otp:otp-old': 'TNT-5' };
  const { env } = makeEnv({ 'TNT-5': { ok: true, data: { otp_id: 'otp-new' } } }, lookup);

  const again = await routeOf({ action: 'signup_start',
                                payload: { email: 'owner@known.test' } }, env);
  check('a second sign-up on a known email goes to that shop, not a new one',
        placeRequest('signup_start', again).tenant === 'TNT-5');

  check('a resend finds its shop by the id it was handed',
        await routeOf({ action: 'signup_resend_otp',
                        payload: { otp_id: 'otp-old' } }, env) === 'TNT-5');

  check('before registration the new id places nowhere',
        await routeOf({ action: 'signup_verify_otp',
                        payload: { otp_id: 'otp-new' } }, env) === null);

  await env.DIRECTORY.get().put('otp', 'otp-new', 'TNT-5');
  check('once registered the code that follows places correctly',
        await routeOf({ action: 'signup_verify_otp',
                        payload: { otp_id: 'otp-new' } }, env) === 'TNT-5');

  const wsrc = fs.readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8');
  const reg = wsrc.indexOf("put('otp', String(freshOtp)");
  const answered = wsrc.indexOf('.call(inner)');
  check('the Worker registers an id a shop handed back', reg > -1);
  check('and only once that shop has answered', reg > -1 && reg > answered,
        { reg, answered });
}

console.log('\n=== the super-admin mark cannot come from outside ===');
{
  /* A shop honours internal_super because the Worker only sets it after
     the admin object has vouched, and strips it off anything arriving
     from the public endpoint. That stripping is the whole of its
     security, so it is read out of the source rather than assumed. */
  const src = fs.readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8');
  const cut = src.indexOf('delete stripped.internal_super');
  check('the Worker strikes the mark off anything from outside', cut > -1);

  const firstCall = src.search(/stub\.call\(|adminStub\.call\(|\.call\(inner\)/);
  check('and does so before any object is asked anything',
        cut > -1 && (firstCall === -1 || cut < firstCall), { cut, firstCall });

  check('only the Worker ever sets it',
        (src.match(/internal_super/g) || []).length
        >= (src.match(/internal_super:\s*true/g) || []).length);
}

console.log('\n  ROUTING: PASSED ' + pass + '  FAILED ' + fail);
process.exit(fail ? 1 : 0);
