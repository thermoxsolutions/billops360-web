/**
 * sync.js - keeping the device's copy and the server in step.
 *
 * Two directions, and they are not symmetrical:
 *
 *   pull   the whole working set, in as few round trips as possible. Each
 *          round trip to Apps Script costs about two seconds whatever it
 *          carries, so twelve datasets in one batch cost the same as one.
 *
 *   push   the outbox: bills, orders and stock moves taken while offline.
 *          Those already carry idempotency keys, so a push that is sent
 *          twice is recorded once.
 *
 * When it runs: once after sign-in, whenever the network comes back, every
 * few minutes while the app is open, and whenever someone presses Sync.
 * Never in a way that blocks a screen from drawing.
 */

import { emitApi, onApi } from './api.js';
import * as localdb from './localdb.js';
import { DATASETS } from './localdb.js';
import { setSettings } from './store.js';

/** A dataset whose query depends on today has it as a function. */
function resolvePayload(payload) {
  return typeof payload === 'function' ? payload() : payload;
}

/* Apps Script caps a batch; the server rejects more and says so. */
const BATCH_MAX = 12;
const AUTO_EVERY_MS = 5 * 60 * 1000;

const state = {
  running: false,
  last_pull: 0,
  last_push: 0,
  last_error: '',
  pending: 0
};

let api = null;
let canDo = () => true;
let listening = false;
let timer = null;

/**
 * Wired up at boot. Taking the api and the permission check as arguments
 * rather than importing them keeps this file free of a cycle: api needs
 * core, core is needed here, and sync is driven from app.
 */
export function configureSync({ apiModule, can }) {
  api = apiModule;
  if (typeof can === 'function') canDo = can;
}

export function syncState() {
  return Object.assign({}, state);
}

function announce() {
  emitApi('sync:state', syncState());
}

/** The datasets this user is allowed to pull, in batches of twelve. */
function plan() {
  const names = Object.keys(DATASETS).filter((name) => canDo(DATASETS[name].action));
  const groups = [];
  for (let i = 0; i < names.length; i += BATCH_MAX) groups.push(names.slice(i, i + BATCH_MAX));
  return groups;
}

/**
 * Pull everything into the device's copy.
 *
 * A dataset that fails is left as it was rather than emptied: a till that
 * already has the product list must not lose it because one call timed
 * out. The failure is reported, not swallowed.
 */
export async function pull({ quiet = true } = {}) {
  if (!api) return { ok: false, reason: 'not configured' };
  if (!navigator.onLine) return { ok: false, reason: 'offline' };

  const groups = plan();
  if (!groups.length) return { ok: true, datasets: 0 };

  let stored = 0;
  const failed = [];

  for (const group of groups) {
    const calls = group.map((name) => ({
      action: DATASETS[name].action,
      payload: resolvePayload(DATASETS[name].payload)
    }));
    let results;
    try {
      /* api.batch already unwraps to the array of per-call envelopes. */
      results = await api.batch(calls, { quiet });
    } catch (err) {
      failed.push(...group);
      state.last_error = err.message || String(err);
      continue;
    }
    if (!Array.isArray(results)) results = [];
    if (results.length !== group.length) {
      state.last_error = 'The server answered ' + results.length
        + ' of ' + group.length + ' requests.';
    }
    for (let i = 0; i < group.length; i++) {
      const result = results[i];
      if (result && result.ok) {
        await store(group[i], result.data);
        stored++;
      } else {
        failed.push(group[i]);
      }
    }
  }

  state.last_pull = Date.now();
  if (!failed.length) state.last_error = '';
  announce();
  return { ok: failed.length === 0, datasets: stored, failed };
}

/** Send anything taken while offline. */
export async function push() {
  if (!api || !navigator.onLine) return { sent: 0, failed: 0 };
  const result = await api.flushQueue({ quiet: true });
  state.last_push = Date.now();
  state.pending = result.pending || 0;
  announce();
  return result;
}

/**
 * Both directions. Push first: work the shop already did matters more
 * than a fresher copy of the price list, and pulling first would hand
 * back a stale balance that the queued bill is about to change.
 */
let inFlight = null;

export async function syncNow({ manual = false } = {}) {
  /* Pressing Sync now while one is already running used to answer "could
     not finish" - a failure message for a sync that was working perfectly
     and about to succeed. On a slow line that is the message a shopkeeper
     sees most, about the one feature they most need to trust. Wait for
     the one in flight and tell them how it actually went. */
  if (inFlight) return inFlight;
  if (!navigator.onLine) {
    state.last_error = 'offline';
    announce();
    return { ok: false, reason: 'offline' };
  }

  state.running = true;
  state.last_error = '';
  announce();
  inFlight = (async () => {
    try {
      const pushed = await push();
      const pulled = await pull({ quiet: !manual });
      return { ok: pulled.ok, pushed, pulled };
    } catch (err) {
      state.last_error = err.message || String(err);
      return { ok: false, reason: state.last_error };
    } finally {
      state.running = false;
      inFlight = null;
      announce();
    }
  })();
  return inFlight;
}

/** Refresh one dataset on its own, after a save that changed it. */
/**
 * Put a pulled dataset on the device, and where it is settings, into the
 * running application as well.
 *
 * Settings were written to the device and nowhere else. The screens read
 * them from memory, which nothing refreshed, and the device copy is
 * preferred over the server on the next start - so turning something on
 * appeared to save and then did nothing at all, on this device, until
 * the application was reloaded. This is the one place a dataset lands,
 * so it is the one place that can be relied on.
 */
async function store(name, data) {
  await localdb.put(name, data);
  if (name === 'settings' && data) setSettings(data.settings || data);
}

export async function refresh(name) {
  if (!api || !navigator.onLine) return false;
  const def = DATASETS[name];
  if (!def || !canDo(def.action)) return false;
  try {
    const data = await api.request(def.action, resolvePayload(def.payload), { quiet: true });
    await store(name, data);
    return true;
  } catch (err) {
    return false;
  }
}

/* Whether this device syncs on its own.
 *
 * On a metered connection, or a phone kept for billing alone, a shop may
 * want to decide when the data moves. Turning it off never holds work
 * hostage: anything taken offline stays in the outbox, and it still goes
 * the moment Sync now is pressed. Per device, because one shop can have a
 * counter on broadband and a waiter on a patchy mobile plan. */
const AUTO_KEY = 'bo360.autosync';

export function autoSyncOn() {
  try { return localStorage.getItem(AUTO_KEY) !== 'off'; } catch (err) { return true; }
}

export function setAutoSync(on) {
  try { localStorage.setItem(AUTO_KEY, on ? 'on' : 'off'); } catch (err) { /* ignore */ }
  if (on) startAutoSync();
  else stopAutoSync();
  return autoSyncOn();
}

/** Start the background rhythm. Safe to call more than once. */
export function startAutoSync() {
  if (timer) return;
  if (!autoSyncOn()) return;
  timer = setInterval(() => {
    if (autoSyncOn() && navigator.onLine && !state.running) syncNow({ manual: false });
  }, AUTO_EVERY_MS);

  if (!listening) {
    listening = true;
    onApi('online', (isOnline) => {
      if (isOnline && autoSyncOn()) syncNow({ manual: false });
    });

    /* Coming back to the app after it was in the background is the other
       moment the copy is most likely to be stale. */
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && autoSyncOn() && navigator.onLine
          && Date.now() - state.last_pull > AUTO_EVERY_MS) {
        syncNow({ manual: false });
      }
    });
  }
}

export function stopAutoSync() {
  if (timer) { clearInterval(timer); timer = null; }
}

export default {
  configureSync, syncState, pull, push, syncNow, refresh,
  startAutoSync, stopAutoSync, autoSyncOn, setAutoSync
};
