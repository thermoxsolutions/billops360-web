/*************************************************************************
 * TX360 - store.js
 * -----------------------------------------------------------------------
 * Session, permissions aur settings ek jagah.
 *
 * Yaad rahe: UI ki permission check sirf UX ke liye hai. Asli faisla
 * hamesha server karta hai - frontend se bheja hua role/tenant_id server
 * kabhi trust nahi karta.
 *************************************************************************/

import { CONFIG } from './config.js';
import { t as tr } from './i18n.js';
import { ls } from './core.js';
import { ROUTES, SCREEN_GRANTS } from './routes.js';

const subscribers = new Set();

const state = {
  session_token: '',
  user: null,
  tenant: null,
  access: null,
  is_super_admin: false,
  landing: 'DASHBOARD',
  must_reset: false,
  settings: {},
  shift: null,
  online: navigator.onLine,
  busy: false,
  queue: 0
};

/* ======================================================================
 * Subscribe / notify
 * ==================================================================== */

export function subscribe(handler) {
  subscribers.add(handler);
  return () => subscribers.delete(handler);
}

function notify(reason) {
  for (const handler of subscribers) {
    try { handler(state, reason); } catch (err) { console.error('[store]', err); }
  }
}

/* ======================================================================
 * Session lifecycle
 * ==================================================================== */

export function loadSession() {
  const saved = ls.get(CONFIG.SESSION_KEY, null);
  if (saved && saved.session_token) {
    state.session_token = saved.session_token;
    state.user = saved.user || null;
    state.tenant = saved.tenant || null;
    state.access = saved.access || null;
    state.is_super_admin = !!saved.is_super_admin;
    state.landing = saved.landing || 'DASHBOARD';
  }
  return state.session_token;
}

export function setSession(data) {
  state.session_token = data.session_token || state.session_token;
  state.user = data.user || state.user;
  state.tenant = data.tenant !== undefined ? data.tenant : state.tenant;
  state.access = data.access !== undefined ? data.access : state.access;
  state.is_super_admin = !!data.is_super_admin;
  state.landing = data.landing || state.landing;
  state.must_reset = !!data.must_reset;
  ls.set(CONFIG.SESSION_KEY, {
    session_token: state.session_token,
    user: state.user,
    tenant: state.tenant,
    access: state.access,
    is_super_admin: state.is_super_admin,
    landing: state.landing
  });
  notify('session');
  return state;
}

export function clearSession() {
  state.session_token = '';
  state.user = null;
  state.tenant = null;
  state.access = null;
  state.is_super_admin = false;
  state.landing = 'DASHBOARD';
  state.must_reset = false;
  state.settings = {};
  state.shift = null;
  ls.del(CONFIG.SESSION_KEY);
  notify('logout');
}

/* The console a support view was opened from, so its owner can go back to
   it. In memory only: after a reload the way back is to sign in again. */
let console_ = null;
export function holdConsole() {
  console_ = { session_token: state.session_token, user: state.user, tenant: null,
               access: null, is_super_admin: true, landing: 'ADMIN' };
}
export function takeConsole() { const was = console_; console_ = null; return was; }
export function hasConsole() { return !!console_; }

export function isLoggedIn() {
  return !!state.session_token;
}

/* ======================================================================
 * Getters
 * ==================================================================== */

export const store = {
  get state() { return state; },
  get user() { return state.user; },
  get tenant() { return state.tenant; },
  get access() { return state.access; },
  get role() {
    if (state.is_super_admin) return 'SUPER_ADMIN';
    return (state.user && state.user.role) || '';
  },
  get settings() { return state.settings; },
  get shift() { return state.shift; },
  get businessName() {
    return (state.tenant && state.tenant.business_name) || CONFIG.APP_NAME;
  },
  get businessType() {
    return (state.tenant && state.tenant.business_type) || 'OTHER';
  }
};

export function setSettings(map) {
  state.settings = map || {};
  notify('settings');
  return state.settings;
}

export function setting(key, fallback = '') {
  const value = state.settings ? state.settings[key] : undefined;
  return value === undefined || value === null || value === '' ? fallback : value;
}

export function settingBool(key, fallback = false) {
  const raw = setting(key, fallback ? 'true' : 'false');
  return String(raw).toLowerCase() === 'true' || raw === true || raw === 1;
}

export function settingNum(key, fallback = 0) {
  const n = Number(setting(key, fallback));
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Is this shop registered for GST?
 *
 * Without a GSTIN a shop may not charge it, and the server does not: the
 * bill comes out with no tax on it whatever the items say. The screens
 * were adding it anyway, so the figure asked for at the counter was not
 * the figure on the bill.
 */
export function chargesGst() {
  return !!String(setting('biz.gstin', (state.tenant && state.tenant.gstin) || '')).trim();
}

export function setShift(shift) {
  state.shift = shift || null;
  notify('shift');
  return state.shift;
}

export function setAccess(access) {
  if (!access) return state.access;
  state.access = access;
  const saved = ls.get(CONFIG.SESSION_KEY, null);
  if (saved) { saved.access = access; ls.set(CONFIG.SESSION_KEY, saved); }
  notify('access');
  return state.access;
}

export function setFlag(key, value) {
  if (state[key] === value) return;
  state[key] = value;
  notify(key);
}

/* ======================================================================
 * Permissions
 * ==================================================================== */

/**
 * Is this module switched on for the tenant?
 *
 * Sign-up stores a map - { retail: true, dining: true, ... } - and that is
 * the shape to expect. A provisioning path once stored a plain list of
 * names instead, and because a list has no such keys every gated screen
 * read as switched off: Billing, Dining, Kitchen, Deliveries and Parking
 * all vanished from the sidebar at once, with nothing on screen to say
 * why. A list is read here as well so that a shape the app did not expect
 * costs the shopkeeper nothing.
 */
export function hasModule(moduleKey) {
  if (!moduleKey) return true;
  if (state.is_super_admin) return true;
  const modules = (state.tenant && state.tenant.modules) || {};
  if (Array.isArray(modules)) {
    const want = String(moduleKey).toLowerCase();
    return modules.some((m) => String(m).toLowerCase() === want);
  }
  return modules[moduleKey] === true || modules[moduleKey] === 'true';
}

/** Trial khatam / suspend hone par writes band ho jaate hain. */
export function canWrite() {
  if (state.is_super_admin) return true;
  if (!state.access) return true;
  return state.access.can_write !== false;
}

/** Work the owner has given this person on top of their role. */
function grantedTo(action) {
  const given = (state.user && state.user.granted_screens) || [];
  return given.some((key) => (SCREEN_GRANTS[key] || []).indexOf(action) > -1);
}

/** Ek action is user ke liye allowed hai ya nahi (UI gating). */
export function can(action, { whileLocked = false } = {}) {
  const route = ROUTES[action];
  if (!route) return false;
  if (route.auth === 'none') return true;
  if (!isLoggedIn()) return false;

  /* Inside a shop the session is that shop's, and the console's own work
     is refused by the server until its owner goes back. */
  if (route.auth === 'super') return state.is_super_admin && !state.tenant;

  /* Super Admin bina tenant scope ke tenant actions nahi chala sakta */
  if (state.is_super_admin && !state.tenant) return false;

  if (route.module && !hasModule(route.module)) return false;
  /* A support view reads what any role reads, as the server lets it. It was
     turned away here for having none of the shop's roles, so every screen
     behind it stayed shut. */
  if (route.roles && !state.is_super_admin && route.roles.indexOf(store.role) === -1
      && !grantedTo(action)) return false;
  if (route.write && !whileLocked && !canWrite()) return false;

  /* Read-only Support View: Super Admin tenant ke andar likh nahi sakta */
  if (state.is_super_admin && route.write) return false;

  return true;
}

/**
 * Whether this is this person's work, leaving aside a trial that has run
 * out: a shop that has to renew still sees its own screens.
 */
export function worksOn(action) { return can(action, { whileLocked: true }); }

/** Jab action allowed nahi hai to kyun - saaf wajah. */
export function whyNot(action) {
  const route = ROUTES[action];
  if (!route) return tr('That action does not exist.');
  if (!isLoggedIn()) return tr('Please sign in first.');
  if (route.auth === 'super' && !state.is_super_admin) return tr('Super Admin only.');
  if (route.module && !hasModule(route.module)) {
    return tr('This module ({module}) is not enabled on your plan.', { module: route.module });
  }
  if (route.roles && !state.is_super_admin && route.roles.indexOf(store.role) === -1 && !grantedTo(action)) {
    return tr('You are not set up for this. The owner can tick it for you in Settings, Staff.');
  }
  if (state.is_super_admin && route.write) {
    return tr('Support View is read-only - you cannot make changes from here.');
  }
  if (route.write && !canWrite()) {
    const access = state.access || {};
    if (access.code === 'SUSPENDED') return tr('The account is suspended - please talk to the billing team.');
    return tr('Your trial has ended. Activate a plan or redeem a token.');
  }
  return tr('That action is not available right now.');
}

/** Kaunse main modules nav mein dikhane hain. */
export function navModules() {
  const out = [];
  if (hasModule('retail')) out.push('RETAIL');
  if (hasModule('dining')) out.push('DINING');
  if (hasModule('parking')) out.push('PARKING');
  return out;
}

/* ======================================================================
 * Preferences (theme, printer width, etc.)
 * ==================================================================== */

/* The four looks a shop can pick from. Light and dark are a separate
   choice: every skin works in both. */
export const SKINS = [
  { id: 'default',    name: 'Green',  dot: '#16804f' },
  { id: 'retail',     name: 'Blue',   dot: '#2563eb' },
  { id: 'red',        name: 'Red',    dot: '#d32f2f' },
  { id: 'restaurant', name: 'Orange', dot: '#d9541e' },
  { id: 'services',   name: 'Purple', dot: '#6d46ee' },
  { id: 'teal',       name: 'Teal',   dot: '#0f7a8a' },
  { id: 'pink',       name: 'Pink',   dot: '#cf3280' },
  { id: 'gold',       name: 'Gold',   dot: '#e0a526' }
];

const defaultPrefs = {
  theme: 'auto',
  skin: 'default',
  print_width: '80mm',
  /* Which of the four bill designs this device prints. */
  receipt_theme: 'CLASSIC',
  sound: true,
  compact: false,
  last_counter: ''
};

export function prefs() {
  return Object.assign({}, defaultPrefs, ls.get(CONFIG.PREFS_KEY, {}));
}

export function setPref(key, value) {
  const current = prefs();
  current[key] = value;
  ls.set(CONFIG.PREFS_KEY, current);
  notify('prefs');
  return current;
}

export default store;
