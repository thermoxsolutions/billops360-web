/**
 * BillOps360 on Cloudflare Workers.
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
import {
  ADMIN_TENANT, JSON_HEADERS, ADMIN_PREFIX, dir, routeOf, adminRoute, reply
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
    this.ready = true;
  }

  /**
   * Settings the handlers read through PropertiesService. They are the
   * Worker's secrets, never anything checked in.
   */
  props() {
    const e = this.env;
    return {
      MASTER_SHEET_ID: 'master',
      SAAS_DB_FOLDER_ID: 'na',
      SUPER_ADMIN_EMAIL: e.SUPER_ADMIN_EMAIL || '',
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
  }

  async call(body) {
    this.prepare();

    const outbox = [];
    const mails = [];
    /* props() hashes, so the shims have to be in place before it is
       asked for them - the module-level install above guarantees that,
       and this one gives the request its own secrets and outbox. */
    const props = this.props();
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
    for (const msg of mails) {
      if (!this.env.MAIL_ENDPOINT) continue;
      try {
        await fetch(this.env.MAIL_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json',
                     Authorization: 'Bearer ' + (this.env.MAIL_KEY || '') },
          body: JSON.stringify(msg)
        });
      } catch (err) { /* same */ }
    }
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
export class Directory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS lookup (
      kind TEXT NOT NULL, key TEXT NOT NULL, tenant_id TEXT NOT NULL,
      PRIMARY KEY (kind, key))`);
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

  async forget(kind, key) {
    this.sql.exec('DELETE FROM lookup WHERE kind = ? AND key = ?',
                  kind, String(key || '').trim().toLowerCase());
    return true;
  }

  async tenants() {
    return this.sql.exec(
      "SELECT DISTINCT tenant_id FROM lookup WHERE kind = 'tenant'").toArray()
      .map((r) => r.tenant_id);
  }
}

/* --------------------------------------------------------------------
   The Worker
   -------------------------------------------------------------------- */

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: JSON_HEADERS });
    }

    const url = new URL(request.url);
    if (request.method === 'GET' && url.searchParams.get('action') === 'health') {
      return new Response(JSON.stringify({ ok: true, code: 'OK', data: { up: true } }),
                          { headers: JSON_HEADERS });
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
    const tenantId = await routeOf(body, env);

    /* Super-admin work does not belong to one shop. Where it goes -
       one shop, every shop, or the admin object - depends on what is
       being asked, and that is decided after the session is resolved. */
    if (action.indexOf(ADMIN_PREFIX) === 0) {
      return adminRoute(action, body, env, tenantId);
    }

    if (!tenantId) {
      return new Response(JSON.stringify({
        ok: false, code: 'UNAUTHORIZED',
        message: 'Sign in again, or check the shop ID.', data: null
      }), { headers: JSON_HEADERS });
    }

    const stub = env.TENANT.get(env.TENANT.idFromName(tenantId), HOME);
    const envelope = await stub.call(body);

    /* A fresh session has to be findable on the next request, and a
       session that was just signed out has to stop being findable.
       Only the hash is kept, so the directory never holds a usable
       token even if somebody reads it. */
    const issued = envelope && envelope.ok && envelope.data && envelope.data.session_token;
    if (issued) {
      await dir(env).put('session', backend.hashSecret_(String(issued), 'route', 1), tenantId);
    }
    if (envelope && envelope.ok && body.action === 'logout') {
      const old = body.session_token || (body.payload && body.payload.session_token);
      if (old) await dir(env).forget('session', backend.hashSecret_(String(old), 'route', 1));
    }

    return reply(envelope);
  }
};
