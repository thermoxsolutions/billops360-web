/**
 * TX360 on Cloudflare Workers.
 *
 * One Durable Object per shop. Each one owns a SQLite database holding
 * that shop's own tables and its rows of the master tables, so a
 * request does all of its work inside a single object and every read
 * and write stays synchronous - which is what lets the 159 handlers
 * run exactly as they were written for Apps Script.
 *
 * A Durable Object also handles one request at a time, so the gapless
 * invoice numbering that used to need a script lock is now safe by
 * construction.
 */
import { DurableObject } from 'cloudflare:workers';
import { installShims } from './appsscript-shims.js';
import * as backend from './backend-bundle.js';
import { ParcelBook } from './parcels.js';
import { CodeBook } from './codes.js';
import {
  ADMIN_TENANT, JSON_HEADERS, ADMIN_PREFIX, dir, routeOf, placeRequest, adminRoute, reply,
  splitToken, joinToken, ANSWERED_ANYWAY, fanOut
} from './routing.js';

/* The handlers expect Apps Script's globals, and so do the few helpers
 * the Worker itself borrows from them - hashing a session token to look
 * it up, for one. Installing them once when the isolate loads means
 * nothing has to remember to do it first; a request then reinstalls
 * them with its own secrets and its own outbox. */
installShims(globalThis, { props: {} });

/* Where a shop's object lives.
 *
 * A Durable Object is created once, in one place, and every request for
 * that shop goes there for the rest of its life. Created near whoever
 * happened to call first, that place could be anywhere; these shops are
 * in India, so the objects belong in Asia-Pacific. The hint only
 * applies when an object is first made, which is why it is worth
 * getting right before there are any. */
const HOME = { locationHint: 'apac' };

/* --------------------------------------------------------------------
   The shop
   -------------------------------------------------------------------- */

export class Tenant extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.env = env;
    this.ready = false;
  }

  /**
   * The database, in the shape the repository expects.
   *
   * sql.exec returns a cursor straight away - no await - which is the
   * whole reason this port did not have to touch the handlers.
   */
  db() {
    const sql = this.sql;
    return {
      name: 'tenant',
      exec(query, params) {
        const cursor = params && params.length
          ? sql.exec(query, ...params)
          : sql.exec(query);
        return cursor.toArray();
      }
    };
  }

  prepare() {
    if (this.ready) return;
    installShims(globalThis, { props: {} });
    backend.__bindDb(this.db());

    /* Both schemas live here, and they share no table name. */
    const repoM = backend.Repo_('master', backend.MASTER_SCHEMA);
    repoM.ensureAllTabs();
    const repoT = backend.Repo_('tenant', backend.TENANT_SCHEMA);
    repoT.ensureAllTabs();

    /* The price list and the module catalogue.
     *
     * Apps Script seeded these during its one-time setup; nothing here
     * ever did, so Master_Plans and Master_Modules were empty in every
     * object. The sign-up screen asks for the catalogue before anyone
     * has an account, and got back an empty list - which is why the
     * module picker came up blank.
     *
     * Both seeders skip a row that already exists and add one that does
     * not, so running them at every boot is safe and means a module
     * added to the code appears without a migration behind it. */
    backend.seedPlans_(repoM);
    backend.seedModules_(repoM);

    this.ready = true;
  }

  /**
   * Settings the handlers read through PropertiesService. They are the
   * Worker's secrets, never anything checked in.
   */
  props() {
    /* Worked out once for as long as this object is awake. The secrets do
       not change under it, and hashing the super admin's password again
       on every single request was a third of the time each one took. */
    if (this.fixedProps) return Object.assign({}, this.fixedProps);
    const e = this.env;
    this.fixedProps = {
      MASTER_SHEET_ID: 'master',
      SAAS_DB_FOLDER_ID: 'na',
      SUPER_ADMIN_EMAIL: e.SUPER_ADMIN_EMAIL || '',
      /* The publishable half goes into the page; the secret never
         leaves here, and the webhook secret is a third, separate
         value. Using one where another belongs fails closed. */
      RAZORPAY_KEY_ID: e.RAZORPAY_KEY_ID || '',
      RAZORPAY_KEY_SECRET: e.RAZORPAY_KEY_SECRET || '',
      RAZORPAY_WEBHOOK_SECRET: e.RAZORPAY_WEBHOOK_SECRET || '',
      /* The super admin's password is typed straight into Cloudflare's
         secret store and nowhere else - not into a file, not into a
         chat, not into anyone's hands. The salt and hash the backend
         wants are derived from it here, so the plaintext is never
         written down and the stored shape is unchanged. */
      SUPER_ADMIN_SALT: adminSalt(e),
      SUPER_ADMIN_PASS_HASH: e.SUPER_ADMIN_PASS_HASH
        || (e.SUPER_ADMIN_PASS
            ? backend.hashSecret_(e.SUPER_ADMIN_PASS, adminSalt(e))
            : ''),
      WHATSAPP_CLOUD_TOKEN: e.WHATSAPP_CLOUD_TOKEN || '',
      WHATSAPP_PHONE_ID: e.WHATSAPP_PHONE_ID || '',
      ANTHROPIC_API_KEY: e.ANTHROPIC_API_KEY || '',
      REPORT_FEED_KEY: e.REPORT_FEED_KEY || ''
    };
    return Object.assign({}, this.fixedProps);
  }

  /**
   * The business id the directory has already written down for this shop.
   *
   * Every reply that carried the id sent the Worker back to the directory
   * twice to write down what was already there. The directory is a long
   * way from the counter, and signing in waited for both.
   */
  settledId() {
    if (this.settled === undefined) {
      this.ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS _object (key TEXT PRIMARY KEY, value TEXT)');
      const row = this.ctx.storage.sql
        .exec("SELECT value FROM _object WHERE key = 'settled_id'").toArray()[0];
      this.settled = row ? String(row.value) : '';
    }
    return this.settled;
  }

  async settleId(id) {
    this.settledId();
    this.settled = String(id || '');
    this.ctx.storage.sql.exec(
      "INSERT INTO _object (key, value) VALUES ('settled_id', ?) "
      + 'ON CONFLICT(key) DO UPDATE SET value = excluded.value', this.settled);
    return true;
  }

  async call(body) {
    this.prepare();

    const outbox = [];
    const mails = [];
    /* props() hashes, so the shims have to be in place before it is
       asked for them - the module-level install above guarantees that,
       and this one gives the request its own secrets and outbox. */
    const props = this.props();
    /* The id this shop is to have, when the request is the one that
       makes it. Issued by the directory, which is the only thing that
       can see every shop and so the only thing that can count them. */
    props.SHOP_ID = String((body && body.internal_shop_id) || '');
    installShims(globalThis, {
      props,
      cache: this.cache || (this.cache = new Map()),
      mails,
      outbox
    });
    backend.__bindDb(this.db());

    let envelope;
    try {
      envelope = backend.handleRequest_(body);
    } catch (err) {
      envelope = backend.errToEnvelope_(err);
    }

    /* Mail and outbound calls are the two things Apps Script did
       synchronously that a Worker cannot. They go out after the answer
       does, so nothing waits on them. */
    if (outbox.length || mails.length) {
      this.ctx.waitUntil(this.flush(outbox, mails));
    }
    if (envelope && envelope.ok) envelope.settled_id = this.settledId();
    return envelope;
  }

  async flush(outbox, mails) {
    for (const job of outbox) {
      try {
        const p = job.params || {};
        await fetch(job.url, {
          method: p.method ? String(p.method).toUpperCase() : 'GET',
          headers: p.headers || {},
          body: p.payload
        });
      } catch (err) { /* a failed webhook must not fail the bill */ }
    }
    await postMail(this.env, mails);
  }

  /**
   * What has to happen once a day whether or not the shop opens: a plan
   * that has run out is marked so, the owner is written to before and
   * after, lapsed parking passes are closed.
   *
   * There is no Apps Script trigger here to do it, and until this was
   * written nothing did - no owner was ever told that a plan was ending.
   */
  async nightly() {
    this.prepare();
    const outbox = [];
    const mails = [];
    installShims(globalThis, {
      props: this.props(), cache: this.cache || (this.cache = new Map()), mails, outbox
    });
    backend.__bindDb(this.db());
    const did = backend.dailyMaintenance();
    await this.flush(outbox, mails);
    return { expired: did.expired, warned: did.warned, follow_up: did.follow_up, errors: did.errors };
  }

  /**
   * A demo shop, so the thing can be seen working before a real shop is
   * put on it.
   *
   * It writes the shop and its owner straight through the repository,
   * the way the Apps Script setup used to, and then adds the stock and
   * the tables through the ordinary handlers - so what comes out is
   * what a real shop's data looks like, not a special case.
   */
  async seedDemo(tenantId, email, password) {
    this.prepare();
    installShims(globalThis, { props: this.props() });
    backend.__bindDb(this.db());

    const M = backend.Repo_('m', backend.MASTER_SCHEMA);

    /* The demo shop shows off every module, so it is set up the way a
       sign-up would set an all-in-one business up. Taking the module map
       from the same function sign-up uses means this cannot drift into a
       shape the app does not understand: it once held the list
       ['FNB','RETAIL'], and because the app looks modules up by key, the
       whole of Billing, Dining, Kitchen, Deliveries and Parking simply
       never appeared in the sidebar. */
    const DEMO_TYPE = 'ALL_IN_ONE';
    const DEMO_MODULES = backend.defaultModulesFor_(DEMO_TYPE);

    const existing = M.findRow(backend.MT.TENANTS, 'tenant_id', tenantId);
    if (existing) {
      /* Repair a demo shop seeded by an older version rather than refusing
         outright; this route only ever touches the demo tenant. */
      M.updateRow(backend.MT.TENANTS, existing, {
        business_type: DEMO_TYPE,
        modules_json: JSON.stringify(DEMO_MODULES),
        updated_at: backend.nowIso_()
      });
      return { ok: true, repaired: true, tenant_id: tenantId,
               message: 'Demo shop already existed; its modules were brought up to date.' };
    }

    const now = backend.nowIso_();
    const salt = backend.newSalt_();
    const userId = backend.newId_('USR');
    M.append(backend.MT.TENANTS, {
      tenant_id: tenantId, business_name: 'Demo Dhaba', business_type: DEMO_TYPE,
      owner_user_id: userId, owner_name: 'Demo Owner', owner_email: email,
      state_code: '09', state_name: 'Uttar Pradesh', status: 'ACTIVE',
      plan_code: 'TRIAL', modules_json: JSON.stringify(DEMO_MODULES),
      tenant_sheet_id: 'self', trial_start_at: now,
      trial_end_at: backend.nowIso_(new Date(Date.now() + 30 * 864e5)),
      created_at: now, updated_at: now, signup_source: 'DEMO'
    });
    M.append(backend.MT.USERS, {
      user_id: userId, tenant_id: tenantId, full_name: 'Demo Owner',
      email: email, mobile: '+919800000000', role: 'OWNER',
      pass_hash: backend.hashSecret_(password, salt), pass_salt: salt,
      status: 'ACTIVE', email_verified: true, created_at: now, updated_at: now
    });

    /* Everything from here goes through the handlers, so the demo is
       made the same way a shopkeeper would make it. */
    const run = (action, payload, token) => {
      try {
        return backend.handleRequest_({ action, payload, session_token: token || '' });
      } catch (err) { return backend.errToEnvelope_(err); }
    };
    const login = run('login', { email, password });
    if (!login.ok) return { ok: false, message: 'Seeded shop could not sign in: ' + login.message };
    const token = login.data.session_token;

    const made = { products: 0, tables: 0, dishes: 0 };
    const stock = [['Amul Butter 100g', 62, 12], ['Bisleri Water 1L', 20, 18],
                   ['Lays Classic 52g', 20, 12], ['Parle-G 100g', 10, 18]];
    for (const [name, price, gst] of stock) {
      if (run('product_save', { name, selling_price: price, gst_rate: gst,
                                opening_stock: 100, unit: 'pcs' }, token).ok) made.products++;
    }
    const dishes = [['Butter Chicken', 360], ['Dal Makhani', 240], ['Tandoori Roti', 20],
                    ['Butter Naan', 50], ['Paneer Tikka', 280], ['Jeera Rice', 160]];
    for (const [name, price] of dishes) {
      if (run('menu_item_save', { name, price, gst_rate: 5,
                                  category_name: 'Main Course' }, token).ok) made.dishes++;
    }
    for (let i = 1; i <= 12; i++) {
      if (run('table_save', { section_name: i <= 6 ? 'AC' : 'Garden',
                              table_name: (i <= 6 ? 'A' : 'G') + i,
                              capacity: 4 }, token).ok) made.tables++;
    }
    return { ok: true, tenant_id: tenantId, user_id: userId, made };
  }

  /** Used by provisioning and by the migration. */
  async load(rows) {
    this.prepare();
    backend.__bindDb(this.db());
    let written = 0;
    for (const tab of Object.keys(rows)) {
      const schema = backend.MASTER_SCHEMA[tab] ? backend.MASTER_SCHEMA : backend.TENANT_SCHEMA;
      if (!schema[tab]) continue;
      const repo = backend.Repo_('x', schema);
      for (const row of rows[tab]) { repo.append(tab, row); written++; }
    }
    return { written };
  }

  /**
   * The id this shop is known by - the one on its bills and the one its
   * staff are told to type. It is not the name of this object: the
   * object is named with a random id when the sign-up starts, before
   * anybody knows what the shop will be called, and the business id is
   * minted inside afterwards. Keeping the two apart is fine; losing the
   * mapping between them is what broke staff sign-in.
   */
  async shopId() {
    try {
      this.prepare();
      backend.__bindDb(this.db());
      const rows = backend.Repo_('x', backend.MASTER_SCHEMA).readAll(backend.MT.TENANTS);
      const row = rows && rows[0];
      return row ? String(row.tenant_id || '') : '';
    } catch (err) {
      return '';
    }
  }

  /**
   * Give this shop a different id.
   *
   * Only for a shop that was handed one another shop already had. The
   * object holds one shop and nothing else, so every row in it that
   * names the old id means this shop. Bills already printed keep the id
   * they were printed with; nothing looks a bill up by it.
   */
  async renumber(from, to) {
    this.prepare();
    const db = this.db();
    let changed = 0;
    for (const schema of [backend.MASTER_SCHEMA, backend.TENANT_SCHEMA]) {
      for (const tab of Object.keys(schema)) {
        if (schema[tab].indexOf('tenant_id') === -1) continue;
        const n = db.exec('SELECT COUNT(*) AS n FROM "' + tab + '" WHERE tenant_id = ?',
                          [from])[0].n;
        if (!n) continue;
        db.exec('UPDATE "' + tab + '" SET tenant_id = ? WHERE tenant_id = ?', [to, from]);
        changed += n;
      }
    }
    /* Sessions and the shop's own record are cached under the old id. */
    this.cache = new Map();
    return changed;
  }

  async stats() {
    this.prepare();
    backend.__bindDb(this.db());
    const out = {};
    for (const tab of Object.keys(backend.TENANT_SCHEMA)) {
      out[tab] = backend.Repo_('x', backend.TENANT_SCHEMA).count(tab);
    }
    for (const tab of Object.keys(backend.MASTER_SCHEMA)) {
      out[tab] = backend.Repo_('x', backend.MASTER_SCHEMA).count(tab);
    }
    return out;
  }
}

/** Hands each letter to the mail provider. One that is refused is said out loud in the log. */
async function postMail(env, mails) {
  /*
   * The verification code, actually sent.
   *
   * MailApp here only pushed each message onto an array, and this
   * loop then skipped every one of them because MAIL_ENDPOINT was
   * never set - so a sign-up asked for a code that was written to a
   * variable and dropped. Nobody could finish opening an account,
   * and nothing said why.
   *
   * The shape the handlers build is Apps Script's, which no provider
   * accepts, so it is translated here. Resend is the default because
   * it is one POST and nothing else; any provider taking the same
   * JSON works by setting MAIL_ENDPOINT.
   */
  for (const msg of mails) {
    const key = env.MAIL_KEY;
    const from = env.MAIL_FROM;
    if (!key || !from) {
      /* Loud, not silent: this is the difference between a shop that
         can open an account and one that cannot. */
      console.error('MAIL NOT SENT - set MAIL_KEY and MAIL_FROM on the Worker.',
                    JSON.stringify({ to: msg.to, subject: msg.subject }));
      continue;
    }
    try {
      const res = await fetch(env.MAIL_ENDPOINT || 'https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          html: msg.htmlBody || msg.body || '',
          text: msg.body || ''
        })
      });
      if (!res.ok) {
        console.error('MAIL REFUSED ' + res.status + ' ' + (await res.text()).slice(0, 300));
      }
    } catch (err) {
      console.error('MAIL FAILED ' + (err && err.message));
    }
  }
}

/**
 * A salt for the super admin, fixed for a given address.
 *
 * It has to be the same on every request or the password would stop
 * matching between one call and the next, and it must not be a
 * constant, or every deployment of this code would share one.
 */
function adminSalt(env) {
  if (env.SUPER_ADMIN_SALT) return env.SUPER_ADMIN_SALT;
  return backend.hashSecret_(String(env.SUPER_ADMIN_EMAIL || 'admin'), 'billops360-admin', 1);
}

/* --------------------------------------------------------------------
   The directory
   -------------------------------------------------------------------- */

/**
 * Which shop a request belongs to.
 *
 * A login arrives with an email or a shop id and no session, so
 * something has to say which object to open. This is that something,
 * and it is the only thing that is global. It holds no shop data - only
 * the mapping - so it stays small and is read once per request.
 */
const MOVE_KEPT_MS = 2 * 60 * 1000;
const MOVES_AT_ONCE = 200;
/* Settings and a sign-in, locked: a few kilobytes. */
const MOVE_LIMIT = 200000;

export class Directory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS lookup (
      kind TEXT NOT NULL, key TEXT NOT NULL, tenant_id TEXT NOT NULL,
      PRIMARY KEY (kind, key))`);
  }

  /**
   * What a device holds, on its way from the old address to the new.
   *
   * It arrives locked, with a key this server is never given, so there
   * is nothing here to read. It is kept for two minutes and handed over
   * once.
   */
  async moveIn(box) {
    const now = Date.now();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS moving (
      id TEXT PRIMARY KEY, box TEXT NOT NULL, until INTEGER NOT NULL)`);
    this.sql.exec('DELETE FROM moving WHERE until < ?', now);
    const waiting = this.sql.exec('SELECT COUNT(*) AS n FROM moving').toArray()[0].n;
    if (Number(waiting) >= MOVES_AT_ONCE) return '';
    const id = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '').slice(0, 40);
    this.sql.exec('INSERT INTO moving (id, box, until) VALUES (?, ?, ?)', id, box, now + MOVE_KEPT_MS);
    return id;
  }

  async moveOut(id) {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS moving (
      id TEXT PRIMARY KEY, box TEXT NOT NULL, until INTEGER NOT NULL)`);
    const row = this.sql.exec('SELECT box, until FROM moving WHERE id = ?', String(id || '')).toArray()[0];
    if (!row) return '';
    this.sql.exec('DELETE FROM moving WHERE id = ?', String(id));
    return Number(row.until) < Date.now() ? '' : String(row.box);
  }

  async find(kind, key) {
    const k = String(key || '').trim().toLowerCase();
    if (!k) return null;
    const r = this.sql.exec('SELECT tenant_id FROM lookup WHERE kind = ? AND key = ?',
                            kind, k).toArray();
    return r.length ? r[0].tenant_id : null;
  }

  async put(kind, key, tenantId) {
    const k = String(key || '').trim().toLowerCase();
    if (!k) return false;
    this.sql.exec(
      'INSERT INTO lookup (kind, key, tenant_id) VALUES (?, ?, ?) ' +
      'ON CONFLICT(kind, key) DO UPDATE SET tenant_id = excluded.tenant_id',
      kind, k, String(tenantId));
    return true;
  }

  /**
   * Say that a shop id belongs to this shop - unless somebody already
   * has it.
   *
   * Returns whoever holds the id afterwards. Every shop used to number
   * itself, inside its own object, starting from the same place - so
   * every shop that ever signed up was TNT-10001, and whichever of them
   * signed in last took the entry here. The staff of one shop, typing
   * the id off their own bill, arrived in somebody else's.
   */
  async claimShop(shopId, tenantId) {
    const holder = await this.find('shop', shopId);
    if (holder && holder !== String(tenantId)) return holder;
    await this.put('shop', shopId, tenantId);
    return String(tenantId);
  }

  /**
   * The shop id for one object: the one it already holds, or the next
   * number nobody has. Reserved as it is handed out, so two sign-ups at
   * the same moment cannot be given the same one. With no object named,
   * the id names the object too - a shop the super admin opens by hand.
   */
  async shopIdFor(tenantId) {
    if (tenantId) {
      const held = this.sql.exec(
        "SELECT key FROM lookup WHERE kind = 'shop' AND tenant_id = ? LIMIT 1",
        String(tenantId)).toArray();
      if (held.length) return String(held[0].key).toUpperCase();
    }
    let top = 10000;
    for (const r of this.sql.exec(
      "SELECT key FROM lookup WHERE kind IN ('shop', 'tenant')").toArray()) {
      const m = /^tnt-(\d{5,8})$/.exec(String(r.key));
      if (m && Number(m[1]) > top) top = Number(m[1]);
    }
    const id = 'TNT-' + (top + 1);
    await this.put('shop', id, tenantId || id);
    return id;
  }

  async forget(kind, key) {
    this.sql.exec('DELETE FROM lookup WHERE kind = ? AND key = ?',
                  kind, String(key || '').trim().toLowerCase());
    return true;
  }

  /**
   * Every shop this directory knows.
   *
   * This used to read the 'tenant' rows alone - and nothing but the
   * demo shop ever wrote one. A real sign-up registered the email and
   * the code's id and stopped there, so to every caller of this the
   * list of shops was empty: the super admin's console showed nothing
   * and had nothing to add up, and sign-in by shop id had no shop to
   * ask. Any row here names a real object, so all of them count, and a
   * 'tenant' row is written as soon as a shop answers for itself, which
   * puts the list back on its proper footing as shops are used.
   */
  async tenants() {
    return this.sql.exec(
      "SELECT DISTINCT tenant_id FROM lookup " +
      "WHERE kind IN ('tenant', 'shop', 'email')").toArray()
      .map((r) => r.tenant_id);
  }
}

/* --------------------------------------------------------------------
   The Worker
   -------------------------------------------------------------------- */

/* ----------------------------------------------------------------------
 * Razorpay
 *
 * Two calls out to the network, and both have to happen here: a handler
 * cannot wait for one, because outbound HTTP inside the Durable Object
 * is queued and answered with a stub so that no bill ever waits on a
 * webhook.
 *
 * The amount is taken from the order the handler made, never from the
 * browser. Rupees become paise because that is the only unit Razorpay
 * accepts, and a rupee figure sent as paise charges a hundredth of the
 * price without anything looking wrong.
 * -------------------------------------------------------------------- */
async function razorpayOrder(env, order, tenantId) {
  const id = env.RAZORPAY_KEY_ID;
  const secret = env.RAZORPAY_KEY_SECRET;
  if (!id || !secret) return { ok: false, why: 'no keys are configured' };

  try {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Basic ' + btoa(id + ':' + secret)
      },
      body: JSON.stringify({
        amount: Math.round(Number(order.amount_inr || 0) * 100),
        currency: 'INR',
        receipt: String(order.order_id || '').slice(0, 40),
        /* The webhook arrives with no session on it, so the shop it
           belongs to has to travel with the order. */
        notes: { tenant_id: tenantId, order_id: String(order.order_id || '') }
      })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.id) {
      return { ok: false, why: (body.error && body.error.description) || ('HTTP ' + res.status) };
    }
    return { ok: true, id: body.id };
  } catch (err) {
    return { ok: false, why: (err && err.message) || 'unreachable' };
  }
}

/* ----------------------------------------------------------------------
 * The copy of a demo bill, from the owner's own WhatsApp number
 *
 * WhatsApp lets a business write first only in words it has approved
 * beforehand, so what goes out is a template with three blanks: the
 * bill's number, what is on it, and the total. The rest of the wording
 * is in the WhatsApp Manager and in docs/05-deployment.md. It is sent
 * from here because the answer matters - a refused message has to show
 * up in the list as refused - and a handler cannot wait for one.
 * -------------------------------------------------------------------- */
async function sendDemoBill(env, job) {
  try {
    const res = await fetch((env.WHATSAPP_ENDPOINT || 'https://graph.facebook.com/v21.0/')
                            + env.WHATSAPP_PHONE_ID + '/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.WHATSAPP_CLOUD_TOKEN },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to: job.to, type: 'template',
        template: {
          name: env.WHATSAPP_DEMO_TEMPLATE || 'demo_bill',
          language: { code: env.WHATSAPP_DEMO_LANGUAGE || 'en' },
          components: [{ type: 'body',
                         parameters: job.values.map((v) => ({ type: 'text', text: String(v) })) }]
        }
      })
    });
    const said = await res.json().catch(() => ({}));
    if (res.ok && said.messages && said.messages.length) return { ok: true, why: '' };
    return { ok: false, why: (said.error && said.error.message) || ('HTTP ' + res.status) };
  } catch (err) {
    return { ok: false, why: (err && err.message) || 'unreachable' };
  }
}

/** The webhook's signature, over the raw body, as lower-case hex. */
async function hmacHex(secret, body) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* A timing-safe compare, so a wrong signature tells nothing by how
   long it took to be rejected. */
function sameSecret(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ----------------------------------------------------------------------
 * The morning round
 *
 * Every shop is visited once a day. A shop that fails does not stop the
 * ones after it, and shops are asked a few at a time so a long list does
 * not open hundreds of objects at the same moment.
 * -------------------------------------------------------------------- */
const VISITED_AT_ONCE = 10;
const STAGES = [7, 3, 1, 0, -1, -7, -15];

export async function morningRound(env) {
  const ids = (await dir(env).tenants()).filter((id) => id && id !== ADMIN_TENANT);
  const followUp = [];
  const failed = [];
  let warned = 0;
  for (let i = 0; i < ids.length; i += VISITED_AT_ONCE) {
    await Promise.all(ids.slice(i, i + VISITED_AT_ONCE).map(async (id) => {
      try {
        const did = await env.TENANT.get(env.TENANT.idFromName(id), HOME).nightly();
        warned += did.warned || 0;
        followUp.push(...(did.follow_up || []));
        if (did.errors && did.errors.length) failed.push(...did.errors);
      } catch (err) {
        failed.push(id + ': ' + String(err && err.message));
      }
    }));
  }
  if (failed.length) console.error('MORNING ROUND', JSON.stringify(failed).slice(0, 2000));

  followUp.sort((a, b) => a.days - b.days);
  /* Written on the mornings something has changed, not every morning the
     same names are still on the list. */
  if (followUp.some((r) => STAGES.includes(r.days)) && env.SUPER_ADMIN_EMAIL) {
    await postMail(env, [followUpLetter(env.SUPER_ADMIN_EMAIL, followUp)]);
  }
  return { shops: ids.length, warned, follow_up: followUp.length, failed };
}

/** The list the owner of TX360 gets: who to talk to about a renewal today. */
function followUpLetter(to, rows) {
  const safe = (v) => String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const said = (d) => (d < 0 ? 'ended ' + (-d) + (d === -1 ? ' day ago' : ' days ago')
    : (d === 0 ? 'ends today' : 'ends in ' + d + (d === 1 ? ' day' : ' days')));
  const cell = 'padding:9px 10px;border-bottom:1px solid #e5e7eb;text-align:left';
  const html = '<div style="font-family:Segoe UI,Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;color:#1f2937">'
    + '<p style="font-size:15px">These shops have a plan that is ending or has just ended. '
    + 'Each owner has been written to; a call or a WhatsApp from you usually settles it.</p>'
    + '<table style="border-collapse:collapse;width:100%;font-size:14px"><tr>'
    + ['Shop', 'Shop ID', 'Plan', 'When'].map((h) => '<th style="' + cell + '">' + h + '</th>').join('') + '</tr>'
    + rows.map((r) => '<tr>' + [r.business_name, r.tenant_id, r.plan_code, said(r.days)]
      .map((v) => '<td style="' + cell + '">' + safe(v) + '</td>').join('') + '</tr>').join('')
    + '</table><p style="font-size:14px">Numbers and a ready WhatsApp message are in the console, '
    + 'under Overview, Renewals to follow up.</p></div>';
  const n = rows.length;
  return { to, subject: 'TX360 renewals to follow up: ' + n + (n === 1 ? ' shop' : ' shops'),
           htmlBody: html, body: rows.map((r) => r.business_name + ' (' + r.tenant_id + ') ' + said(r.days)).join('\n') };
}

/* Parcels sent to the website's customers. One object, one small book. */
export class Parcels extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.book = new ParcelBook(ctx.storage.sql);
  }
  ask(what) { return this.book.call(what); }
}

export class Codes extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.book = new CodeBook(ctx.storage.sql, (u) => fetch(u, {
      headers: { 'User-Agent': 'TX360/1.0 (thermoxsolutions@gmail.com)' }, signal: AbortSignal.timeout(6000)
    }));
  }
  find(code, shop) { return this.book.find(code, shop); }
  learn(shop, item) { return this.book.learn(shop, item); }
}
const codes = (env) => env.CODES.get(env.CODES.idFromName('main'), HOME);

async function peopleToCall(env) {
  const admin = env.TENANT.get(env.TENANT.idFromName(ADMIN_TENANT), HOME);
  const ids = (await dir(env).tenants()).filter((id) => id !== ADMIN_TENANT);
  const [left, shops] = await Promise.all([
    admin.call({ action: 'admin_leads_list', payload: {}, internal_super: true }),
    fanOut(env, { action: 'admin_tenants_list', payload: {}, internal_super: true }, ids)
  ]);
  return {
    leads: ((left.data || {}).leads || []).map((l) => ({ lead_id: l.lead_id, mobile: l.mobile, status: l.status, visits: l.visits, looked_at: l.looked_at,
      bills_made: l.bills_made, asked: l.asked, note: l.note, first_at: l.first_at, last_at: l.last_at, updated_at: l.updated_at })),
    shops: ((shops.data || {}).tenants || []).map((t) => ({ name: t.business_name, owner: t.owner_name, mobile: t.owner_mobile, email: t.owner_email, city: t.city,
      status: t.status, days_left: t.days_left, created_at: t.created_at }))
  };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(morningRound(env));
  },

  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: JSON_HEADERS });
    }

    const url = new URL(request.url);
    if (request.method === 'GET' && url.searchParams.get('action') === 'health') {
      return new Response(JSON.stringify({ ok: true, code: 'OK', data: { up: true } }),
                          { headers: JSON_HEADERS });
    }

    /* A one-time way to put a demo shop on a brand-new deployment.
     *
     * Two locks, both of which have to be open: a variable somebody has
     * to set on purpose, and the account having no shops yet. Once a
     * shop exists this refuses for good, so the variable can be taken
     * away and the door is shut either way. */
    /*
     * Razorpay's webhook.
     *
     * A payment that finishes after the browser is gone - the customer
     * switched apps, the phone died, UPI took its time - only ever
     * reaches us here. Without it the money is taken and the plan
     * never turns on, which is the worst failure this system has.
     *
     * Nothing is trusted before the signature is checked, and the shop
     * is read from the order's notes rather than from anything in the
     * body that a stranger could set.
     */
    if (url.pathname === '/__pay/razorpay' && request.method === 'POST') {
      const secret = env.RAZORPAY_WEBHOOK_SECRET;
      const raw = await request.text();
      if (!secret) {
        console.error('RAZORPAY WEBHOOK rejected - RAZORPAY_WEBHOOK_SECRET is not set');
        return new Response('not configured', { status: 503 });
      }
      const given = String(request.headers.get('x-razorpay-signature') || '').toLowerCase();
      if (!sameSecret(await hmacHex(secret, raw), given)) {
        return new Response('bad signature', { status: 401 });
      }

      let event = {};
      try { event = JSON.parse(raw); } catch (err) { event = {}; }
      const pay = (((event.payload || {}).payment || {}).entity) || {};
      const notes = pay.notes || {};
      const shop = String(notes.tenant_id || '');
      /* Only a payment that actually succeeded turns a plan on. */
      if (event.event !== 'payment.captured' || !shop || !notes.order_id) {
        return new Response('ignored', { status: 200 });
      }

      const target = env.TENANT.get(env.TENANT.idFromName(shop), HOME);
      const answer = await target.call({
        action: 'checkout_webhook',
        payload: { order_id: String(notes.order_id), provider: 'RAZORPAY',
                   gateway_order_id: String(pay.order_id || ''),
                   payment_id: String(pay.id || ''), amount_paise: Number(pay.amount || 0) }
      });
      /* Razorpay retries anything that is not a 2xx, which is what we
         want while a shop's object is briefly unreachable. */
      return new Response(answer && answer.ok ? 'ok' : 'retry',
                          { status: answer && answer.ok ? 200 : 500 });
    }

    if (url.pathname === '/__parcel' && request.method === 'POST') {
      const text = await request.text();
      let asked = null;
      try { asked = text.length <= 6000 ? JSON.parse(text) : null; } catch (err) { asked = null; }
      if (!asked || typeof asked !== 'object') {
        return new Response(JSON.stringify({ ok: false, code: 'VALIDATION_ERROR', message: 'That did not arrive whole. Try again.' }), { headers: JSON_HEADERS });
      }
      const desk = env.PARCELS.get(env.PARCELS.idFromName('main'), HOME);
      /* The desk's key opens the people who left their number, too. They
         live in the admin object and in the shops; the desk itself is
         asked first whether the key is the owner's. */
      if (asked.a === 'leads') {
        const known = await desk.ask({ a: 'inbox', key: asked.key });
        const answer = known.ok ? { ok: true, data: await peopleToCall(env) } : known;
        return new Response(JSON.stringify(answer), { headers: JSON_HEADERS });
      }
      const said = await desk.ask(asked);
      if (said.ok && asked.a === 'crm-save' && /^LEAD/.test(String(asked.lead_id || ''))) {
        ctx.waitUntil(env.TENANT.get(env.TENANT.idFromName(ADMIN_TENANT), HOME).call({
          action: 'admin_lead_update', internal_super: true,
          payload: { lead_id: String(asked.lead_id), status: { new: 'NEW', won: 'SOLD', lost: 'NOT_INTERESTED' }[asked.stage] || 'CALLED', note: String(asked.note || asked.was || '').slice(0, 500) }
        }));
      }
      return new Response(JSON.stringify(said), { headers: JSON_HEADERS });
    }

    if ((url.pathname === '/__move/put' || url.pathname === '/__move/take')
        && request.method === 'POST') {
      const text = await request.text();
      let asked = null;
      try { asked = text.length <= MOVE_LIMIT ? JSON.parse(text) : null; } catch (err) { asked = null; }
      const no = () => new Response(JSON.stringify({ ok: false }), { headers: JSON_HEADERS });
      if (!asked) return no();
      if (url.pathname === '/__move/put') {
        const box = String(asked.box || '');
        if (!/^[\w-]{16}\.[\w-]{20,}$/.test(box)) return no();
        const id = await dir(env).moveIn(box);
        return id ? new Response(JSON.stringify({ ok: true, id }), { headers: JSON_HEADERS }) : no();
      }
      const box = await dir(env).moveOut(asked.id);
      return box ? new Response(JSON.stringify({ ok: true, box }), { headers: JSON_HEADERS }) : no();
    }

    if (url.pathname === '/__setup-demo') {
      if (String(env.ALLOW_DEMO_SETUP || '') !== '1') {
        return reply({ ok: false, code: 'FORBIDDEN',
                       message: 'Demo setup is not enabled.', data: null });
      }
      const tenantId = 'TNT-DEMO01';
      const email = 'demo@billops360.test';
      /* The door shuts for good once a real shop exists, so the variable
         can be left switched on without risk. The demo shop itself is not
         a real shop: if it is the only one here, this still runs, and
         seedDemo repairs it rather than creating a second one. */
      const existing = (await dir(env).tenants())
        .filter((id) => id !== ADMIN_TENANT && id !== tenantId);
      if (existing.length) {
        return reply({ ok: false, code: 'FORBIDDEN',
                       message: 'This account already has a shop. Setup is closed.',
                       data: null });
      }
      /* A password made here and handed back once, for a demo shop
         only. Nobody's real password is involved. */
      const password = 'Demo-' + crypto.randomUUID().slice(0, 12);
      const stub = env.TENANT.get(env.TENANT.idFromName(tenantId), HOME);
      const made = await stub.seedDemo(tenantId, email, password);
      if (!made.ok) return reply({ ok: false, code: 'SERVER_ERROR',
                                   message: made.message, data: null });
      const d = dir(env);
      await d.put('tenant', tenantId, tenantId);
      await d.put('shop', tenantId, tenantId);
      await d.put('email', email, tenantId);
      if (made.repaired) {
        /* Nothing was created, so no password was set and none is handed
           back - the one already in use still stands. */
        return reply({ ok: true, code: 'OK', message: made.message,
                       data: { tenant_id: tenantId, email, repaired: true } });
      }
      return reply({ ok: true, code: 'OK', message: 'Demo shop created.',
                     data: { tenant_id: tenantId, email, password, seeded: made.made } });
    }

    let body;
    try {
      body = JSON.parse(await request.text());
    } catch (err) {
      return new Response(JSON.stringify({
        ok: false, code: 'VALIDATION_ERROR', message: 'Body was not JSON.', data: null
      }), { headers: JSON_HEADERS });
    }

    const action = String(body.action || '');
    let tenantId = await routeOf(body, env);

    /* Where this goes when it belongs to no shop: the reference data to
       the admin object, a sign-up to a shop minted for it. The decision
       is in routing.js, where it can be held to a test. */
    const place = placeRequest(action, tenantId);
    /* Null here means the request has nowhere to go - including an
       action the Worker reserves for itself, which is refused even
       when the caller holds a perfectly good session. */
    if (!place) tenantId = null;
    else if (place.tenant) tenantId = place.tenant;

    if (place && place.mint) {
      /* The shop's data has to live in the shop's own object, so one is
         made here and the sign-up runs inside it from the first step.
         Its address goes into the directory as soon as that step
         succeeds, so the OTP that follows - a separate request, with no
         session yet - finds the same object by the email it carries. */
      const fresh = 'TNT-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
      const answer = await env.TENANT.get(env.TENANT.idFromName(fresh), HOME).call(body);
      if (answer && answer.ok) {
        const d = dir(env);
        const email = String((body.payload && body.payload.email) || '').trim().toLowerCase();
        if (email) await d.put('email', email, fresh);
        /* So the shop counts as a shop everywhere else - the admin
           console's list and the fan-out both start from here. */
        await d.put('tenant', fresh, fresh);
        /* The steps that follow carry the code's id and nothing else. */
        const otpId = answer.data && answer.data.otp_id;
        if (otpId) await d.put('otp', String(otpId), fresh);
      }
      return reply(answer);
    }

    /* The shop's own object knows nothing about the prefix on a token,
       so it comes off here. This used to happen below the admin branch,
       which meant every single super-admin request reached the admin
       object still carrying "__admin__~" in front of its token - and
       the session, stored without it, was never found. The console
       signed in and was thrown straight back out. */
    const stripped = Object.assign({}, body);
    /* Nothing from outside may claim to be the super admin. */
    delete stripped.internal_super;
    delete stripped.internal_shop_id;
    /* A number left on the demo comes from nobody in particular, so the
       limit on how many may come from one place has to go by the address
       it came from, not by anything the caller says about itself. */
    if (action === 'demo_lead') {
      stripped.client_id = 'ip:' + (request.headers.get('cf-connecting-ip') || 'unknown');
    }
    /* The step that makes the shop is told which id to use. */
    if (action === 'signup_verify_otp' && tenantId && tenantId !== ADMIN_TENANT) {
      stripped.internal_shop_id = await dir(env).shopIdFor(tenantId);
    }
    const split = splitToken(body.session_token
      || (body.payload && body.payload.session_token) || '');
    if (split.tenant) {
      stripped.session_token = split.token;
      if (stripped.payload && stripped.payload.session_token) {
        stripped.payload = Object.assign({}, stripped.payload,
                                         { session_token: split.token });
      }
    }

    /* Super-admin work does not belong to one shop. Where it goes -
       one shop, every shop, or the admin object - depends on what is
       being asked, and that is decided after the session is resolved. */
    if (action.indexOf(ADMIN_PREFIX) === 0) {
      return adminRoute(action, stripped, env, tenantId);
    }

    if (!tenantId && ANSWERED_ANYWAY.has(action)) {
      return reply(await env.TENANT.get(env.TENANT.idFromName(ADMIN_TENANT), HOME)
                     .call(stripped));
    }

    if (!tenantId) {
      /* One message covered three quite different situations and so
         explained none of them: a shop id nobody recognises, a session
         that has run out, and a sign-in with no shop named at all. A
         person reading "Sign in again, or check the shop ID" after
         carefully typing the id off their own bill has no idea which
         half of it is meant for them. */
      const typedShop = body && body.payload
        && (body.payload.shop_id || body.payload.tenant_code);
      const hadSession = !!(body && (body.session_token
        || (body.payload && body.payload.session_token)));
      return new Response(JSON.stringify({
        ok: false, code: 'UNAUTHORIZED',
        message: typedShop
          ? 'No shop found with that ID. Check it on one of your bills, or ask the owner.'
          : (hadSession
             ? 'Your session has ended. Please sign in again.'
             : 'Please sign in again.'),
        data: null
      }), { headers: JSON_HEADERS });
    }

    /* The shop's own object knows nothing about the prefix, so it is
       taken off before the request goes in and put back on any token
       that comes out. */
    const stub = env.TENANT.get(env.TENANT.idFromName(tenantId), HOME);
    const inner = stripped;
    let envelope = await stub.call(inner);
    /* For the Worker alone; it never leaves the building. */
    const settledId = (envelope && envelope.settled_id) || '';
    if (envelope) delete envelope.settled_id;

    /* The shop has said who is asking and that the item is not theirs yet.
       What it is called is known one door further on. */
    if (action === 'barcode_lookup' && envelope && envelope.ok && envelope.data && !envelope.data.product) {
      try { envelope.data.guess = await codes(env).find(envelope.data.code, tenantId); }
      catch (err) { envelope.data.guess = { found: false, busy: true }; }
    }
    if (action === 'product_save' && envelope && envelope.ok && envelope.data && envelope.data.product && envelope.data.product.barcode) {
      const it = envelope.data.product;
      ctx.waitUntil(codes(env).learn(tenantId, { barcode: it.barcode, name: it.name, brand: it.brand, unit: it.unit, hsn_code: it.hsn_code, gst_rate: it.gst_rate }).catch(() => {}));
    }

    /* The number is saved and the visitor has their answer; the message
       goes out behind it, and how it went is written on the lead. */
    if (action === 'demo_lead' && envelope && envelope.data && envelope.data.wa_send) {
      const job = envelope.data.wa_send;
      delete envelope.data.wa_send;
      ctx.waitUntil(sendDemoBill(env, job).then((went) => stub.call({
        action: 'demo_lead_sent', payload: { lead_id: job.lead_id, ok: went.ok, why: went.why }
      })));
    }

    /* A fresh session has to be findable on the next request, and a
       session that was just signed out has to stop being findable.
       Only the hash is kept, so the directory never holds a usable
       token even if somebody reads it. */
    const issued = envelope && envelope.ok && envelope.data && envelope.data.session_token;
    if (issued) envelope.data.session_token = joinToken(tenantId, issued);

    /* And so does the token a phone keeps. It went out bare, so the very
       next thing a phone asked - who works here - named no shop, could
       not be placed, and came back "Your session has ended". The code
       was right, the phone was on the account, and nobody could sign in
       on it: not once, on any shop. */
    const phone = envelope && envelope.ok && envelope.data && envelope.data.device_token;
    if (phone) envelope.data.device_token = joinToken(tenantId, phone);

    /* A sign-up step can hand back a fresh code id, and the step after
       it - the code itself - carries nothing else to find the shop by.
       Registering the id only where a shop is minted left two holes.
       Press "Resend code" and a new id comes back that the directory
       has never heard of. Start the sign-up a second time on an email
       the directory already knows and the request goes to the shop it
       knows instead of minting, so it never reaches the minting branch
       either, and that new id is unknown too. Both ended the same way:
       the code was typed, the request could not be placed, and the
       screen said "Sign in again, or check the shop ID". */
    const freshOtp = envelope && envelope.ok && envelope.data && envelope.data.otp_id;
    if (freshOtp) await dir(env).put('otp', String(freshOtp), tenantId);

    /* The id a shop is known by is minted inside the shop, after this
       object already has a name of its own, and nothing ever wrote the
       mapping down. So "Sign in with your shop ID" could not find a
       single real shop: the directory had the object's name and the
       staff were typing the one printed on their bills. Any reply that
       carries the business id now records it. */
    const knownAs = envelope && envelope.ok && envelope.data
      && (envelope.data.tenant_id
          || (envelope.data.tenant && envelope.data.tenant.tenant_id));
    if (knownAs && String(knownAs) !== tenantId && String(knownAs) !== settledId) {
      const d2 = dir(env);
      await d2.put('tenant', tenantId, tenantId);
      const holder = await d2.claimShop(String(knownAs), tenantId);
      if (holder !== tenantId) {
        /* Another shop already answers to this id. This one is given a
           number of its own, everywhere it wrote the old one, and the
           reply on its way out says the new one. */
        const own = await d2.shopIdFor(tenantId);
        await stub.renumber(String(knownAs), own);
        await stub.settleId(own);
        envelope = JSON.parse(JSON.stringify(envelope)
          .split('"' + String(knownAs) + '"').join('"' + own + '"'));
      } else {
        await stub.settleId(String(knownAs));
      }
    }

    /* The order at the gateway is made here rather than in the handler,
       because making it is a call out to the network and a handler
       cannot wait for one - outbound HTTP there is queued and answered
       with a stub. The price is still the handler's: this only turns
       the order it already made into one Razorpay recognises. */
    if (action === 'checkout_start' && envelope && envelope.ok
        && envelope.data && envelope.data.order
        && envelope.data.order.provider === 'RAZORPAY') {
      const made = await razorpayOrder(env, envelope.data.order, tenantId);
      if (made.ok) {
        envelope.data.order.gateway_order_id = made.id;
        /* Remembered against our order, or the signature at
           confirmation would have nothing to check against. */
        await stub.call({ action: 'checkout_attach_order', session_token: inner.session_token,
                          payload: { order_id: envelope.data.order.order_id,
                                     gateway_order_id: made.id } });
      } else {
        return reply({ ok: false, code: 'SERVER_ERROR', data: null,
                       message: 'The payment gateway refused to open an order: ' + made.why });
      }
    }

    return reply(envelope);
  }
};
