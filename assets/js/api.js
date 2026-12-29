/*************************************************************************
 * TX360 - api.js
 * -----------------------------------------------------------------------
 * Backend se baat karne ka ekmaatra raasta.
 *
 *   await api.request('products_list', { search: 'ata' })
 *
 * Kyun text/plain? Apps Script par CORS preflight (OPTIONS) support nahi
 * hai. text/plain ek "simple request" hai, isliye browser preflight nahi
 * bhejta aur call seedha chali jaati hai.
 *
 * Offline: jin actions mein idempotency_key chalti hai wo IndexedDB outbox
 * mein chali jaati hain aur net aate hi apne aap bhej di jaati hain. Wahi
 * key server par duplicate rokti hai, isliye double-send safe hai.
 *************************************************************************/

import { CONFIG } from './config.js';
import { t as tr } from './i18n.js';
import { idb, ls, uuid, sleep, toast } from './core.js';
import * as cache from './cache.js';
import { ROUTES } from './routes.js';

/* Reads waiting on an answer right now, keyed by what was asked for. */
const sharedReads = new Map();

/* Reads raised in the same moment, waiting to travel together.
 *
 * A screen asks for several things at once - the floor plan wants the
 * tables, the menu and the settings - and each one on its own costs
 * about two and a half seconds of Apps Script overhead before the
 * handler does any work at all. Sent together they cost that once. The
 * wait is a few milliseconds, which is long enough for everything one
 * screen asks for on mount and far too short to notice. */
const BATCH_WINDOW_MS = 14;
let pendingReads = [];
let batchTimer = null;

function readOne(action, payload, opts, key) {
  /* A batch goes as it is. It is a read like any other to look at, so one
     raised in the same few milliseconds as another request was put inside
     a second batch, and the server refuses that - which quietly failed
     the whole sync, and left the device showing yesterday's copy.
     A request with a token of its own cannot share an envelope either:
     there is one token on the outside, and it would not be this one. */
  /* Nor does anything the console asks about one shop: which shop answers
     is decided from the request itself, and a batch goes to one place. */
  if (action === 'batch' || String(action).startsWith('admin_')
      || (opts && (opts.noBatch || opts.token))) {
    return api._send(action, payload, opts);
  }
  return new Promise((resolve, reject) => {
    pendingReads.push({ action, payload, opts, resolve, reject });
    if (batchTimer) return;
    batchTimer = setTimeout(flushReads, BATCH_WINDOW_MS);
  });
}

async function flushReads() {
  batchTimer = null;
  const group = pendingReads;
  pendingReads = [];
  if (!group.length) return;

  /* One of anything is not worth wrapping. */
  if (group.length === 1) {
    const only = group[0];
    try { only.resolve(await api._send(only.action, only.payload, only.opts)); }
    catch (err) { only.reject(err); }
    return;
  }

  /* The server refuses a batch beyond its limit, so send it in lots. */
  const LIMIT = CONFIG.MAX_BATCH_CALLS || 12;
  for (let i = 0; i < group.length; i += LIMIT) {
    const lot = group.slice(i, i + LIMIT);
    try {
      const results = await batch(lot.map((r) => ({ action: r.action, payload: r.payload || {} })),
                                  { quiet: true, retries: 0 });
      lot.forEach((r, n) => {
        const res = results[n];
        if (res && res.ok) r.resolve(res.data);
        else if (res) r.reject(new ApiError(res.code || 'SERVER_ERROR', res.message || '',
                                            { action: r.action }));
        /* No answer for this one: fall back to asking on its own rather
           than failing a screen because its neighbour was the problem. */
        else api._send(r.action, r.payload, r.opts).then(r.resolve, r.reject);
      });
    } catch (err) {
      /* The batch itself did not get through. Each read falls back to
         its own request, which is what it would have done anyway. */
      lot.forEach((r) => api._send(r.action, r.payload, r.opts).then(r.resolve, r.reject));
    }
  }
}

/* ======================================================================
 * Errors
 * ==================================================================== */

export class ApiError extends Error {
  constructor(code, message, meta = {}) {
    super(message || tr('Something went wrong.'));
    this.name = 'ApiError';
    this.code = code || 'SERVER_ERROR';
    this.meta = meta || {};
  }
  get isAuth() { return this.code === 'UNAUTHORIZED'; }
  get isBlocked() {
    return this.code === 'TRIAL_EXPIRED' || this.code === 'SUSPENDED';
  }
  get isOffline() { return this.code === 'OFFLINE'; }
  get isQueued() { return this.code === 'QUEUED'; }
}

/* ======================================================================
 * Event bus - app.js in par react karta hai
 * ==================================================================== */

const listeners = new Map();

export function onApi(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => listeners.get(event).delete(handler);
}

export function emitApi(event, payload) {
  const set = listeners.get(event);
  if (!set) return;
  for (const handler of set) {
    try { handler(payload); } catch (err) { console.error('[api]', event, err); }
  }
}

/* ======================================================================
 * Session token
 * ==================================================================== */

function token() {
  const session = ls.get(CONFIG.SESSION_KEY, null);
  return session && session.session_token ? session.session_token : '';
}

/* ======================================================================
 * Transport
 * ==================================================================== */

let inFlight = 0;

function setBusy(delta) {
  inFlight = Math.max(0, inFlight + delta);
  emitApi('busy', inFlight > 0);
}

async function send(action, payload, { signal, token: override } = {}) {
  const body = JSON.stringify({
    action,
    payload: payload || {},
    /* A phone that has joined the shop but has nobody signed in on it holds
       a device token instead of a session, and it is kept apart from the
       session so that signing out does not take the phone off the shop. */
    session_token: override || token(),
    client_id: clientId(),
    client_hint: navigator.userAgent.slice(0, 110)
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONFIG.REQUEST_TIMEOUT_MS);
  if (signal) signal.addEventListener('abort', () => controller.abort());

  let response;
  try {
    response = await fetch(CONFIG.API_BASE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      signal: controller.signal,
      redirect: 'follow'
    });
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let envelope;
  try {
    envelope = JSON.parse(text);
  } catch (err) {
    /* Apps Script kabhi-kabhi HTML error page bhejta hai */
    throw new ApiError('SERVER_ERROR',
      tr('The server did not answer properly. Please try again in a moment.'),
      { http_status: response.status, body_head: text.slice(0, 160) });
  }
  return envelope;
}

let cachedClientId = null;
function clientId() {
  if (cachedClientId) return cachedClientId;
  cachedClientId = ls.get('bo360.client_id', null);
  if (!cachedClientId) {
    cachedClientId = uuid();
    ls.set('bo360.client_id', cachedClientId);
  }
  return cachedClientId;
}

/* ======================================================================
 * Outbox (offline queue)
 * ==================================================================== */

export async function queueSize() {
  try { return await idb.count(CONFIG.QUEUE_STORE); } catch (err) { return 0; }
}

async function enqueue(action, payload) {
  const item = {
    id: uuid(),
    action,
    payload,
    created_at: new Date().toISOString(),
    attempts: 0,
    last_error: ''
  };
  await idb.put(CONFIG.QUEUE_STORE, item);
  emitApi('queue', await queueSize());
  return item;
}

let flushing = false;

export async function flushQueue({ quiet = true } = {}) {
  if (flushing || !navigator.onLine) return { sent: 0, failed: 0, pending: await queueSize() };
  flushing = true;
  let sent = 0;
  let failed = 0;
  try {
    const items = (await idb.all(CONFIG.QUEUE_STORE))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    for (const item of items) {
      try {
        const envelope = await send(item.action, item.payload);
        if (envelope && envelope.ok) {
          await idb.del(CONFIG.QUEUE_STORE, item.id);
          sent += 1;
          emitApi('queue:sent', { action: item.action, data: envelope.data });
          continue;
        }
        /* Server ne saaf mana kar diya - dobara bhejne ka fayda nahi */
        const code = envelope ? envelope.code : 'SERVER_ERROR';
        if (code === 'VALIDATION_ERROR' || code === 'FORBIDDEN' || code === 'CONFLICT') {
          await idb.del(CONFIG.QUEUE_STORE, item.id);
          failed += 1;
          emitApi('queue:dropped', { action: item.action, message: envelope && envelope.message });
          continue;
        }
        if (code === 'UNAUTHORIZED') break; /* login ke baad phir try hoga */
        item.attempts += 1;
        item.last_error = (envelope && envelope.message) || code;
        await idb.put(CONFIG.QUEUE_STORE, item);
        failed += 1;
      } catch (err) {
        item.attempts += 1;
        item.last_error = String(err && err.message ? err.message : err);
        await idb.put(CONFIG.QUEUE_STORE, item);
        failed += 1;
        break; /* network abhi bhi kharab hai */
      }
    }
  } finally {
    flushing = false;
  }
  const pending = await queueSize();
  emitApi('queue', pending);
  if (!quiet && sent) toast(tr('{n} pending entries sent.', { n: sent }), 'ok');
  return { sent, failed, pending };
}

/* ======================================================================
 * Public API
 * ==================================================================== */

function isQueueable(action) {
  return CONFIG.QUEUEABLE.indexOf(action) > -1;
}

function networkFailure(err) {
  if (!err) return false;
  if (err.name === 'AbortError') return true;
  if (err instanceof TypeError) return true;        /* fetch fail */
  return /network|failed to fetch|load failed/i.test(String(err.message || ''));
}

/* ======================================================================
 * Batch + cache
 * ==================================================================== */

/**
 * Kai actions ek hi HTTP round trip mein.
 * Har call ka apna envelope wapas aata hai, isliye ek fail hone par baaki
 * nahi rukte. Server par auth, RBAC aur soft-lock har call par waise hi
 * lagte hain jaise alag call par lagte.
 */
async function batch(calls, opts = {}) {
  const list = (calls || []).filter(Boolean);
  if (!list.length) return [];
  const data = await api.request('batch', { calls: list },
    Object.assign({ allowQueue: false }, opts));
  return (data && data.results) || [];
}

/**
 * Stale-while-revalidate.
 *
 * onData(data, isStale) can fire twice: first from cache (instantly),
 * phir server se. Screen kabhi khali spinner par nahi atakti.
 */
async function swr(action, payload = {}, onData, opts = {}) {
  const { ttl = 5 * 60 * 1000, force = false } = opts;
  let painted = false;

  if (!force) {
    const hit = await cache.read(action, payload, ttl);
    if (hit) {
      painted = true;
      try { onData(hit.data, true); } catch (err) { console.error('[swr]', err); }
      if (hit.fresh && !navigator.onLine) return hit.data;
    }
  }

  try {
    const fresh = await api.request(action, payload, Object.assign({ quiet: true }, opts));
    await cache.write(action, payload, fresh);
    try { onData(fresh, false); } catch (err) { console.error('[swr]', err); }
    return fresh;
  } catch (err) {
    if (painted) return undefined;   /* purana data screen par hai, chalne dijiye */
    throw err;
  }
}

/** Login ke baad ek hi round trip mein zaroori data garam kar dete hain. */
async function warm(specs) {
  const list = (specs || []).filter(Boolean);
  if (!list.length) return 0;
  try {
    const results = await batch(list.map((x) => ({ action: x.action, payload: x.payload || {} })),
                                { retries: 0, quiet: true });
    let n = 0;
    for (let i = 0; i < results.length; i += 1) {
      if (results[i] && results[i].ok) {
        await cache.write(list[i].action, list[i].payload || {}, results[i].data);
        n += 1;
      }
    }
    return n;
  } catch (err) {
    return 0;   /* warming best-effort hai - fail ho to app normal chalta rahega */
  }
}

export const api = {
  /**
   * Ek action call karta hai.
   * ok hone par .data return karta hai, warna ApiError throw karta hai.
   */
  async request(action, payload = {}, opts = {}) {
    const { retries = CONFIG.RETRY_ATTEMPTS, allowQueue = true, signal = null,
            quiet = false, token: asToken = null } = opts;

    /* Two screens asking for the same thing at the same moment.
     *
     * Every call to Apps Script costs about two and a half seconds of
     * pure overhead whatever the handler does, so a request made twice
     * is two and a half seconds of a shopkeeper's day thrown away. The
     * floor plan was doing exactly that - tables_list went out twice on
     * every visit - and so was the dashboard. Reads that are already in
     * flight now share the one answer.
     *
     * Only reads. Two writes that look identical are two real pieces of
     * work, and the idempotency key is what makes a repeat safe, not
     * this. */
    const route = ROUTES[action];
    if (route && !route.write && !signal) {
      const key = action + '|' + JSON.stringify(payload) + '|' + (asToken || '');
      const running = sharedReads.get(key);
      if (running) return running;
      const p = readOne(action, payload, opts, key)
        .finally(() => sharedReads.delete(key));
      sharedReads.set(key, p);
      return p;
    }
    return this._send(action, payload, opts);
  },

  async _send(action, payload = {}, opts = {}) {
    const { retries = CONFIG.RETRY_ATTEMPTS, allowQueue = true, signal = null,
            quiet = false, token: asToken = null } = opts;

    const body = Object.assign({}, payload);
    if (isQueueable(action) && !body.idempotency_key) body.idempotency_key = uuid();

    /* Pehle se offline hain to seedha queue */
    if (!navigator.onLine && allowQueue && isQueueable(action)) {
      await enqueue(action, body);
      throw new ApiError('QUEUED',
        tr('No internet - the entry is saved and will be sent as soon as you are back online.'),
        { action });
    }
    if (!navigator.onLine) {
      throw new ApiError('OFFLINE', tr('There is no internet connection.'), { action });
    }

    const sentWith = token();
    setBusy(1);
    try {
      let lastErr = null;
      for (let attempt = 0; attempt <= retries; attempt += 1) {
        try {
          const envelope = await send(action, body, { signal, token: asToken });

          if (envelope && envelope.ok) {
            if (envelope.meta) emitApi('meta', envelope.meta);
            /* A write drops the cached data that depends on it, or the
               screen keeps showing the old stock or the old balance.
               This has to finish before the call returns: the caller
               re-renders the moment it does, and a re-render that starts
               while the old entry is still in IndexedDB reads the old
               entry - which is exactly how a staff member's access could
               be changed, saved, and come back unchanged. */
            const dropped = await cache.invalidateFor(action);
            /* Screens that are open and showing what this write just
               changed. A kitchen screen that keeps a paid-for ticket on
               it for another twelve seconds is one the kitchen is still
               cooking and the staff are still asking about. */
            if (ROUTES[action] && ROUTES[action].write) {
              emitApi('wrote', { action, dropped });
            }
            return envelope.data;
          }

          const code = envelope ? envelope.code : 'SERVER_ERROR';
          const message = envelope ? envelope.message : 'Server error.';
          const meta = (envelope && envelope.meta) || {};

          if (code === 'RATE_LIMITED' && attempt < retries) {
            await sleep(CONFIG.RETRY_BASE_DELAY_MS * Math.pow(2, attempt));
            continue;
          }
          /* A session has only run out if there was one, and this was
             asked with it. A wrong PIN, a mistyped code and a wrong
             password are all "unauthorised" too, and every one of them
             used to throw up "Your session has expired" and sweep the
             screen away - from under somebody who had no session and was
             in the middle of trying to get one. */
          const heldNow = token();
          if (code === 'UNAUTHORIZED' && !asToken && sentWith && sentWith === heldNow
              && !(ROUTES[action] && ROUTES[action].auth === 'none')) {
            emitApi('auth:expired', { action });
          }
          if (code === 'TRIAL_EXPIRED' || code === 'SUSPENDED') {
            emitApi('access:blocked', { code, message, meta });
          }
          throw new ApiError(code, message, meta);
        } catch (err) {
          if (err instanceof ApiError) throw err;
          lastErr = err;
          if (!networkFailure(err) || attempt === retries) break;
          await sleep(CONFIG.RETRY_BASE_DELAY_MS * Math.pow(2, attempt));
        }
      }

      /* Network har gaya */
      if (allowQueue && isQueueable(action)) {
        await enqueue(action, body);
        throw new ApiError('QUEUED',
          tr('Could not reach the server - the entry is saved and will be sent later.'),
          { action });
      }
      emitApi('offline', { action });
      throw new ApiError('OFFLINE',
        tr('Could not connect to the server. Please check your internet.'),
        { action, cause: String(lastErr && lastErr.message ? lastErr.message : lastErr) });
    } finally {
      setBusy(-1);
      if (!quiet) { /* busy flag UI khud handle karta hai */ }
    }
  },

  /** Jahan failure chalta hai - error throw karne ke bajay null deta hai. */
  async tryRequest(action, payload = {}, opts = {}) {
    try { return await this.request(action, payload, opts); }
    catch (err) { return null; }
  },

  /** GET health - deploy sahi hai ya nahi. */
  async health() {
    const url = `${CONFIG.API_BASE_URL}?action=health`;
    const res = await fetch(url, { method: 'GET', redirect: 'follow' });
    return JSON.parse(await res.text());
  },

  queueSize,
  flushQueue,
  isQueueable,
  batch,
  swr,
  warm,
  cache
};

/* ======================================================================
 * Auto-flush
 * ==================================================================== */

window.addEventListener('online', () => {
  emitApi('online', true);
  flushQueue({ quiet: false });
});
window.addEventListener('offline', () => emitApi('online', false));

setInterval(() => {
  if (navigator.onLine && token()) flushQueue();
}, CONFIG.QUEUE_FLUSH_INTERVAL_MS);

export default api;
