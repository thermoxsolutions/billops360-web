/**
 * Where a request goes, and what comes back when it went to many shops.
 *
 * This file holds the deciding and none of the plumbing, so it can be
 * tested in plain Node. Getting it wrong is how somebody sees another
 * shop's takings, or how a super admin reads a total that quietly left
 * a shop out, so it is worth being able to test.
 */
import { hashSecret_ } from './backend-bundle.js';

/* Shops are in India, so their objects are made in Asia-Pacific rather
   than wherever the first request happened to come from. */
export const HOME = { locationHint: 'apac' };

/**
 * The super admin's own object.
 *
 * Every shop is its own Durable Object, so there is no single place a
 * question like "how are all the shops doing" can be asked. This object
 * is that place: it holds the super admin's own sign-in and the shared
 * catalogue (plans, modules, token types), and the questions that span
 * shops are asked of every shop and added up here.
 */
export const ADMIN_TENANT = '__admin__';

/* Super-admin actions that have to visit every shop and be merged. */
const FAN_OUT = {
  admin_overview: 'merge',
  admin_tenants_list: 'tenants',
  admin_ledger_list: 'ledger',
  admin_orders_list: 'orders',
  admin_tickets_list: 'tickets',
  admin_tokens_list: 'tokens'
};

/* Shared catalogue: written once, pushed to every shop so each one can
   still read it without leaving its own object. */
const BROADCAST = {
  admin_module_save: 1, admin_pricing_save: 1, admin_plan_save: 1
};

/* Super-admin actions aimed at one named shop. */
export const ADMIN_PREFIX = 'admin_';

export const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS'
};

export function dir(env) {
  return env.DIRECTORY.get(env.DIRECTORY.idFromName('global'), HOME);
}

/**
 * Which shop this request is for.
 *
 * The session token is the usual answer, and it is looked up by its
 * hash so the token itself is never stored anywhere. A login has no
 * session yet, so the email or the shop id answers instead.
 */
/**
 * The shop a session belongs to, carried by the session itself.
 *
 * Asking the directory which shop a token belongs to meant every single
 * request made two Durable Object round trips instead of one, and
 * measured on the live deployment that was the difference between
 * 430ms and 230ms - on every screen, all day. The shop is not a secret
 * and the token still has to verify inside the shop's own object, so
 * carrying it in front of the token costs nothing and saves a hop.
 */
/* ----------------------------------------------------------------------
 * Work that belongs to no shop
 *
 * routeOf answers with a shop or with nothing, and nothing used to be
 * read as "not signed in". But the price list, the module catalogue and
 * a quote on them belong to no shop by definition, and a sign-up has no
 * shop at all - that is what it is for. Every one of them was turned
 * away with "Sign in again, or check the shop ID", which is why nobody
 * could open a new account and the module picker came up empty with
 * that message written across it.
 *
 * The decision lives here rather than in the Worker because the Worker
 * cannot be loaded outside the runtime, and this is exactly the part
 * worth holding a test against.
 * -------------------------------------------------------------------- */

/** Reference data, answered by the admin object where it is seeded. */
export const SHOPLESS = new Set(['health', 'public_plans', 'public_modules',
                                 'modules_quote', 'demo_lead']);

/** The first step of a sign-up, which makes the shop it belongs to. */
export const MINTS_A_SHOP = 'signup_start';

/**
 * Actions the Worker calls itself and nobody may call from outside.
 *
 * checkout_webhook turns a paid plan on and has no session to check,
 * because a webhook carries none - what makes it safe is that the
 * gateway's signature is verified at the edge first and this is never
 * reachable from the public endpoint. Reachable, it would let anyone
 * activate a plan for nothing. demo_lead_sent is the Worker noting down
 * whether WhatsApp took a message, and is nobody else's to say.
 */
export const INTERNAL_ONLY = new Set(['checkout_webhook', 'demo_lead_sent']);

/**
 * Where a request goes.
 *
 * `{ tenant }` to send it to an object that exists, `{ mint: true }` to
 * make a shop for it first, or null to turn it away.
 */
export function placeRequest(action, tenantId) {
  if (INTERNAL_ONLY.has(action)) return null;
  /* Somebody trying the demo is nobody's customer yet. Whatever else the
     request carries, the number is the platform's lead and must not land
     inside a shop. */
  if (action === 'demo_lead') return { tenant: ADMIN_TENANT };
  if (tenantId) return { tenant: tenantId };
  if (SHOPLESS.has(action)) return { tenant: ADMIN_TENANT };
  if (action === MINTS_A_SHOP) return { mint: true };
  return null;
}

/* Asked by somebody with no session, about an email or a shop that the
   directory does not know.
 *
 * There is no shop to send these to, but "we don't know that address"
 * is not a thing this server is willing to say - a stranger could read
 * off which addresses have accounts - and an authentication error is
 * not an answer to any of them. The handlers already word their replies
 * so that a known and an unknown address are indistinguishable; they
 * just need somewhere to run. The admin object is always there and
 * holds no shop's users, so the handler finds nothing and gives exactly
 * the answer it gives a stranger. */
export const ANSWERED_ANYWAY = new Set([
  'login', 'forgot_password_start', 'forgot_password_verify'
]);

export const TOKEN_SEP = '~';

export function splitToken(raw) {
  const s = String(raw || '');
  const at = s.indexOf(TOKEN_SEP);
  if (at <= 0) return { tenant: null, token: s };
  return { tenant: s.slice(0, at), token: s.slice(at + 1) };
}

export function joinToken(tenantId, token) {
  return String(tenantId) + TOKEN_SEP + String(token);
}

export async function routeOf(body, env) {
  const d = dir(env);
  const raw = body.session_token || (body.payload && body.payload.session_token);
  if (raw) {
    const { tenant, token } = splitToken(raw);
    if (tenant) return tenant;
    /* A session issued before tokens carried their shop. */
    const byToken = await d.find('session', hashSecret_(String(token), 'route', 1));
    if (byToken) return byToken;
  }
  const p = body.payload || {};

  /* The super admin has no shop, so their sign-in has nowhere to be
     looked up. The address is configured, not stored, which is also
     what keeps it out of any tenant's data. */
  const superEmail = String(env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  if (superEmail && String(p.email || '').trim().toLowerCase() === superEmail) {
    return ADMIN_TENANT;
  }

  /* The steps of a sign-up carry only the code's id - the email was
     typed on the screen before and is not sent again - so the id is
     registered alongside the email when the shop is minted, and the
     OTP and the resend both find their way home by it. */
  /* A phone asking to be let on names the shop as 'tenant_id', which was
     not on this list, so the request never reached the shop at all and
     came back 'Please sign in again'. These are lookup keys and nothing
     more - what a shop is, and who may do what inside it, is settled
     from the session once there is one, and from the shop's own data
     when there is not. */
  for (const [kind, value] of [['shop', p.shop_id], ['shop', p.tenant_code],
                               ['shop', p.tenant_id],
                               ['email', p.email], ['email', p.owner_email],
                               ['otp', p.otp_id]]) {
    if (!value) continue;
    const hit = await d.find(kind, value);
    if (hit) return hit;
  }

  /* Shops created before the mapping was written down have nothing in
     the directory under the id their staff are told to type, so the
     only way to find one is to ask the shops themselves. Each is asked
     once and every answer is written down, so this runs at most once
     per shop and sign-in goes straight through afterwards. Only a
     well-formed id gets this far, and the list is capped, so a wrong
     id cannot be used to make the server work. */
  const typed = String(p.shop_id || p.tenant_code || p.tenant_id || '')
    .trim().toUpperCase();
  if (/^TNT-[A-Z0-9]{4,16}$/.test(typed)) {
    let ids = [];
    try { ids = await d.tenants(); } catch (err) { ids = []; }
    const unknown = ids.filter((id) => id && id !== ADMIN_TENANT).slice(0, 40);
    for (const id of unknown) {
      let known = '';
      try {
        known = await env.TENANT.get(env.TENANT.idFromName(id), HOME).shopId();
      } catch (err) { continue; }
      if (!known) continue;
      await d.put('tenant', id, id);
      const holder = await d.claimShop(String(known).toUpperCase(), id);
      if (holder === id && String(known).toUpperCase() === typed) return id;
    }
  }
  return null;
}

/** An object holding nothing but numbers. */
function isCounts(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const all = Object.keys(value);
  return all.length > 0 && all.every((k) => typeof value[k] === 'number');
}

/**
 * One question, asked of every shop.
 *
 * A shop that is mid-upgrade or simply unreachable must not take the
 * whole screen down with it, so a failure is reported next to the
 * others rather than thrown.
 */
export async function fanOut(env, body, tenantIds) {
  const answers = await Promise.all(tenantIds.map(async (id) => {
    try {
      const stub = env.TENANT.get(env.TENANT.idFromName(id), HOME);
      const env2 = await stub.call(body);
      return { tenant_id: id, ok: !!env2.ok, data: env2.data, message: env2.message };
    } catch (err) {
      return { tenant_id: id, ok: false, data: null, message: String(err && err.message) };
    }
  }));

  /* Merge whatever each shop sent back. Lists concatenate, numbers add
     up, and a shop that could not answer is named rather than hidden -
     a total that quietly left a shop out is worse than no total. */
  const merged = {};
  const failed = [];
  for (const a of answers) {
    if (!a.ok) { failed.push({ tenant_id: a.tenant_id, message: a.message }); continue; }
    for (const key of Object.keys(a.data || {})) {
      const value = a.data[key];
      if (Array.isArray(value)) {
        merged[key] = (merged[key] || []).concat(
          value.map((row) => Object.assign({ tenant_id: a.tenant_id }, row)));
      } else if (typeof value === 'number') {
        merged[key] = (merged[key] || 0) + value;
      } else if (isCounts(value)) {
        /* A block of counts adds up figure by figure. Left whole, the
           first shop's block stood for all of them, and the console
           said there was one business. */
        const sum = Object.assign({}, merged[key]);
        for (const k of Object.keys(value)) sum[k] = (sum[k] || 0) + value[k];
        merged[key] = sum;
      } else if (merged[key] === undefined) {
        merged[key] = value;
      }
    }
  }
  merged.shops_counted = answers.length - failed.length;
  if (failed.length) merged.shops_unreachable = failed;
  return { ok: true, code: 'OK', message: '', data: merged, meta: { fan_out: answers.length } };
}

/**
 * Where a super-admin request actually goes.
 *
 * Authorisation happens in the admin object, which holds the super
 * admin's credentials and session. After that the request goes to the
 * one shop it names, or to all of them, or to all of them as a write.
 */
export async function adminRoute(action, body, env, from) {
  const adminStub = env.TENANT.get(env.TENANT.idFromName(ADMIN_TENANT), HOME);

  /* A super-admin session is registered against the admin object and
     nothing else is, so the directory saying so is the authorisation.
     Anything else gets refused here rather than being sent on to every
     shop in the account. */
  if (from !== ADMIN_TENANT) {
    return reply({ ok: false, code: 'FORBIDDEN',
                   message: 'Super Admin access required.', data: null });
  }

  if (FAN_OUT[action]) {
    /*
     * A shop cannot check the super admin's session - it lives in the
     * admin object and nowhere else - so all six of these reads came
     * back empty from every shop they asked.
     *
     * The admin object vouches first. Only if it answers does the
     * question go out, and it goes out marked rather than carrying a
     * session no shop could verify. The mark is struck off anything
     * arriving from outside, and a shop object is reachable no other
     * way than through here.
     */
    const vouched = await adminStub.call(body);
    if (!vouched.ok) return reply(vouched);

    const ids = (await dir(env).tenants()).filter((id) => id !== ADMIN_TENANT);
    const asSuper = Object.assign({}, body, { internal_super: true });
    delete asSuper.session_token;
    const spread = await fanOut(env, asSuper, ids);

    /* What the admin object itself knows counts too - the shops it
       created live there, not in any shop. */
    if (vouched.data) {
      for (const key of Object.keys(vouched.data)) {
        const mine = vouched.data[key];
        if (Array.isArray(mine)) {
          spread.data[key] = (spread.data[key] || []).concat(mine);
        } else if (spread.data[key] === undefined) {
          spread.data[key] = mine;
        }
      }
    }
    return reply(spread);
  }

  if (BROADCAST[action]) {
    /* The catalogue is written in the admin object and then pushed to
       every shop, so each one can go on reading it without having to
       leave its own object to do so. */
    const here = await adminStub.call(body);
    if (!here.ok) return reply(here);
    const ids = (await dir(env).tenants()).filter((id) => id !== ADMIN_TENANT);
    const asSuper = Object.assign({}, body, { internal_super: true });
    delete asSuper.session_token;
    await fanOut(env, asSuper, ids);
    return reply(here);
  }

  const named = body.payload && body.payload.tenant_id;
  const creating = action === 'admin_tenant_create';
  if (creating || (named && String(named) !== ADMIN_TENANT)) {
    /* `from` above is read off the front of the token, which anybody can
       type. The admin object is what actually knows whether the session
       behind it is real, so it is asked before anything goes near a
       shop - the shop cannot check it, having never seen it. */
    const vouched = await adminStub.call({ action: 'admin_ping', payload: {},
                                           session_token: body.session_token });
    if (!vouched.ok) return reply(vouched);

    const d = dir(env);
    /* The console names a shop by the id on its bills. That is not what
       its object is called, and opening the object by that name opened
       an empty one - so a shop could be listed and never opened, and
       nothing done to it ever took. */
    const id = creating ? await d.shopIdFor('')
      : ((await d.find('shop', named)) || String(named));
    const asSuper = Object.assign({}, body, { internal_super: true });
    delete asSuper.session_token;
    delete asSuper.internal_shop_id;
    if (creating) asSuper.internal_shop_id = id;

    const answer = await env.TENANT.get(env.TENANT.idFromName(id), HOME).call(asSuper);
    if (!answer.ok) {
      if (creating) await d.forget('shop', id);
      return reply(answer);
    }
    /* A support view hands back a session inside the shop, and it has to
       say which shop, like every other session does. */
    if (answer.data && answer.data.session_token) {
      answer.data.session_token = joinToken(id, answer.data.session_token);
    }
    if (creating) {
      await d.put('tenant', id, id);
      const email = (answer.data && answer.data.tenant && answer.data.tenant.owner_email)
        || (body.payload && (body.payload.owner_email || body.payload.email));
      if (email) await d.put('email', email, id);
    }
    /* A shop that has been closed should stop being offered at sign-in. */
    if (action === 'admin_tenant_status') {
      const status = String((answer.data && answer.data.tenant && answer.data.tenant.status) || '');
      if (status === 'CLOSED') await d.forget('shop', String(named));
    }
    return reply(answer);
  }

  return reply(await adminStub.call(body));
}

export function reply(envelope) {
  /* A note from a shop's object to the Worker. Nobody outside sees it. */
  if (envelope && envelope.settled_id !== undefined) delete envelope.settled_id;
  return new Response(JSON.stringify(envelope), { headers: JSON_HEADERS });
}
