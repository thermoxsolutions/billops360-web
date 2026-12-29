/*************************************************************************
 * TX360 - app.js
 * -----------------------------------------------------------------------
 * App ka shell: boot, routing, nav, access banners aur keyboard shortcuts.
 * Har module sirf ek `render(mount)` function export karta hai.
 *************************************************************************/

import { CONFIG } from './config.js';
import { shouldAskToUpdate, insideApp, appCanMove, appLacksCables } from './native.js';
import { onOldAddress, newAddressOpen } from './moving.js';
import { t as tr, LANGS, getLang, setLang, onLangChange } from './i18n.js';
import { api, onApi } from './api.js';
import {
  store, takeConsole, hasConsole, loadSession, setSession, clearSession, isLoggedIn, setSettings,
  setAccess, setFlag, can, whyNot, hasModule, prefs, setPref, subscribe, worksOn
} from './store.js';
import {
  $, el, clear, ls, toast, toastErr, spinner, emptyState, modal, confirmBox, todayStr,
  closeAllModals
} from './core.js';
import { icon } from './icons.js';
import * as localdb from './localdb.js';
import * as photos from './photos.js';
import * as joinwatch from './joinwatch.js';
import * as kotprint from './kotprint.js';
import { configureSync, syncNow, startAutoSync, syncState, refresh as syncRefresh } from './sync.js';
import { renderLogin, initAuth, logout, forceChangePassword } from './auth.js';
import { renderStaffPicker, pinUsedHere } from './device.js';
import { ROLE_LABEL } from './routes.js';

/* ======================================================================
 * Route registry
 * ==================================================================== */

const views = new Map();

/** Har module boot par apna view yahan register karta hai. */
export function registerView(key, def) {
  views.set(key, def);
}

const NAV_ORDER = [
  'DASHBOARD', 'RETAIL', 'DINING', 'KDS', 'DELIVERIES', 'PARKING', 'BUS',
  'PRODUCTS', 'CUSTOMERS', 'BILLS', 'RETURNS', 'SHIFT',
  'REPORTS', 'WHATSAPP', 'STAFF', 'SETTINGS', 'ADMIN'
];

let currentKey = '';
let currentCleanup = null;

/* ======================================================================
 * Shell DOM
 * ==================================================================== */

const root = () => $('#root');

let shell = null;

function buildShell() {
  const navList = el('nav', { class: 'nav__list', id: 'nav-list' });

  const bizName = el('div', { class: 'nav__biz-name', id: 'nav-biz-name' });
  const bizSub = el('div', { class: 'nav__biz-sub', id: 'nav-biz-sub' });

  const userName = el('div', { class: 'nav__user-name', id: 'nav-user-name' });
  const userRole = el('div', { class: 'nav__user-role', id: 'nav-user-role' });
  const avatar = el('div', { class: 'nav__avatar', id: 'nav-avatar' });

  const themeBtn = el('button', {
    class: 'btn btn--ghost btn--sm', id: 'theme-btn',
    title: tr('Change theme'), onClick: toggleTheme
  }, [icon(isDark() ? 'sun' : 'moon', 15)]);

  /* Bhaasha / language: ek click mein badal jaati hai */
  const langBtn = el('button', {
    class: 'btn btn--ghost btn--sm', id: 'lang-btn',
    title: tr('Language'), onClick: cycleLang
  }, [langShort()]);

  const logoutBtn = el('button', {
    class: 'btn btn--ghost btn--sm', title: tr('Sign out'),
    onClick: async () => {
      if (await confirmBox(tr('Sign out?'), { okLabel: tr('Sign out') })) {
        await logout();   /* clearSession() notify karega, screen wahi se badlegi */
      }
    }
  }, [icon('logout', 15), tr('Sign out')]);

  const nav = el('aside', { class: 'nav' }, [
    el('div', { class: 'nav__brand' }, [
      el('div', { class: 'nav__logo', text: 'TX' }),
      el('div', { class: 'nav__biz' }, [bizName, bizSub])
    ]),
    navList,
    el('div', { class: 'nav__foot' }, [
      el('div', { class: 'nav__user' }, [avatar, el('div', {}, [userName, userRole])]),
      el('div', { class: 'btn-row' }, [langBtn, themeBtn, logoutBtn])
    ])
  ]);

  const title = el('div', { class: 'topbar__title', id: 'topbar-title' });
  const sub = el('div', { class: 'topbar__sub', id: 'topbar-sub' });
  const actions = el('div', { class: 'btn-row', id: 'topbar-actions' });
  const queuePill = el('span', { class: 'badge badge--warn', id: 'queue-pill',
                                 style: 'display:none' });

  /* One back arrow, in the same place on every screen, like the one on the
     dining till. On a handheld the sidebar is behind a menu button, so
     without this the only way back from a screen is to open the menu and
     find the previous entry - which is not how anyone expects a phone to
     work. Hidden on the screen a person lands on, because there is
     nothing behind it. */
  const back = el('button', {
    class: 'topbar__back', 'aria-label': tr('Back'), id: 'topbar-back',
    onClick: () => goBack()
  }, [icon('menu', 16)]);
  back.replaceChildren(el('span', { text: '\u2190' }));

  const topbar = el('header', { class: 'topbar' }, [
    el('button', {
      class: 'btn btn--ghost btn--sm nav-toggle', 'aria-label': 'Menu',
      onClick: () => document.body.classList.toggle('nav-open')
    }, [icon('menu', 16)]),
    back,
    el('div', {}, [title, sub]),
    el('div', { class: 'spacer' }),
    queuePill,
    actions
  ]);

  const view = el('main', { class: 'view', id: 'view' });

  /* The dark area beside an open drawer, as a real element.
   *
   * It used to be body::after, which cannot be tapped: on a phone the
   * only way out of the menu was to find the small toggle again, and
   * tapping the greyed-out screen - which is what everyone tries -
   * did nothing at all. */
  const scrim = el('div', {
    class: 'nav-scrim', 'aria-hidden': 'true',
    onClick: () => document.body.classList.remove('nav-open')
  });
  /* Escape is the other way out, and it costs nothing to honour it. */
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') document.body.classList.remove('nav-open');
  });

  shell = {
    node: el('div', { class: 'app' },
             [nav, scrim, el('div', { class: 'main' }, [topbar, view])]),
    navList, bizName, bizSub, userName, userRole, avatar,
    title, sub, actions, view, queuePill, themeBtn, back
  };
  return shell;
}

/**
 * Where the back arrow goes.
 *
 * Browser history, when there is somewhere in this app to go back to.
 * Otherwise the screen this person lands on, which is the one place that
 * is always behind everything else for them. Never off the app entirely:
 * a waiter tapping back twice should not end up on a blank tab.
 */
function goBack() {
  const landing = (store.state.landing || 'DASHBOARD').toLowerCase();
  if (hadHistory && window.history.length > 1) { window.history.back(); return; }
  go(landing.toUpperCase());
}

/* True once this session has moved between screens, so the first screen
   does not send the person back to whatever was open before the app. */
let hadHistory = false;

/* The arrow is pointless on the screen a person lands on, and confusing
   on the one they cannot leave, so it only appears once there is
   somewhere to go. */
function drawBack() {
  if (!shell || !shell.back) return;
  const landing = String(store.state.landing || 'DASHBOARD').toUpperCase();
  const show = hadHistory && currentKey && currentKey !== landing;
  shell.back.style.display = show ? '' : 'none';
}

/* ======================================================================
 * Theme
 * ==================================================================== */

function isDark() {
  const theme = prefs().theme;
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyTheme() {
  const theme = prefs().theme;
  /* Following the device is worked out here and written down as one or the
     other, so there is one dark set of colours and not a second copy of
     each for "dark because the phone is". */
  const wantsDark = theme === 'dark' || theme === 'black'
    || (theme !== 'light' && typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', wantsDark ? 'dark' : 'light');
  if (theme === 'black') document.documentElement.setAttribute('data-depth', 'black');
  else document.documentElement.removeAttribute('data-depth');

  /* The skin is a separate choice from light and dark, and every skin
     works in both. The whole palette hangs off two ramps, so setting
     this one attribute re-colours every screen. */
  const skin = prefs().skin || 'default';
  if (skin === 'default') document.documentElement.removeAttribute('data-skin');
  else document.documentElement.setAttribute('data-skin', skin);
  if (shell && shell.themeBtn) {
    clear(shell.themeBtn).appendChild(icon(isDark() ? 'sun' : 'moon', 15));
  }
  /* The strip above the page, where the clock is, in the same colour. */
  const top = getComputedStyle(document.documentElement).getPropertyValue('--bg-raised').trim();
  if (top) {
    for (const tag of document.querySelectorAll('meta[name="theme-color"]')) tag.setAttribute('content', top);
  }
}
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const device = window.matchMedia('(prefers-color-scheme: dark)');
  if (device && device.addEventListener) {
    device.addEventListener('change', () => { if (prefs().theme === 'auto') applyTheme(); });
  }
}

function langShort() {
  const def = LANGS.find((l) => l.code === getLang()) || LANGS[0];
  return def.code === 'hi' ? '\u0905' : 'A';
}

function cycleLang() {
  const index = LANGS.findIndex((l) => l.code === getLang());
  const next = LANGS[(index + 1) % LANGS.length];
  setLang(next.code);
  toast(next.native, 'info', 1400);
}

/**
 * Bhaasha badalte hi poora shell dobara banta hai. Isse har label,
 * har button aur khuli hui screen turant nayi bhaasha mein aa jaati hai.
 */
function paintStaticText() {
  const pill = $('#offline-pill');
  if (pill) pill.textContent = tr('No internet - entries are being saved');
  document.title = tr('TX360 - Billing & Operations');
}

export function rerenderForLanguage() {
  paintStaticText();
  if (!shell) { if (!isLoggedIn()) showAuth(); return; }
  const key = currentKey;
  shell = null;
  clear(root()).appendChild(buildShell().node);
  renderNav();
  applyTheme();
  currentKey = key;
  handleRoute();
}

function toggleTheme() {
  /* What the button shows is what it does: the sun for light, the moon for
     dark. It used to step through a third setting that often looked the
     same as the one before, so a press seemed to do nothing. */
  setPref('theme', isDark() ? 'light' : 'dark');
  applyTheme();
}

/* ======================================================================
 * Nav rendering
 * ==================================================================== */

function navDefs() {
  const list = [];
  /* `hidden` means: this user may open it, it just does not need a line in
     the sidebar. Settings links to these. Keeping them in this list is what
     makes the router allow them, so the two can never drift apart. */
  /* Screens the owner has switched off for this particular person, on top
     of whatever their role allows. The server refuses these calls either
     way, but until now the app still listed them in the sidebar and let
     them be opened - so switching someone's access off looked like it had
     done nothing at all. This list drives both the sidebar and the router,
     so hiding it here hides it everywhere. */
  const denied = new Set((store.user && store.user.denied_screens) || []);

  const add = (key, label, iconName, visible, group, hidden) => {
    if (visible && !denied.has(key)) {
      list.push({ key, label, icon: iconName, group, hidden: !!hidden });
    }
  };

  if (store.state.is_super_admin && !store.tenant) {
    add('ADMIN', tr('Super Admin'), 'shield', true, 'Platform');
    return list;
  }

  /* Today, then the records behind today, then the one door to everything
     else. A counter person should never scroll the sidebar to take money,
     and an owner should always know where the knobs are: Settings. */
  add('DASHBOARD', tr('Dashboard'), 'dashboard', can('dashboard_summary'), tr('Today'));
  /* Offered to whoever can do the work on it. These went by who may look,
     which is everybody, so a waiter was given a till that could not take
     money and a cook a floor plan he could not take an order from. */
  add('RETAIL', tr('Billing'), 'cart',
      hasModule('retail') && worksOn('bill_create'), tr('Today'));
  add('DINING', tr('Dining'), 'dining',
      hasModule('dining') && (worksOn('kot_create') || worksOn('dining_settle')), tr('Today'));
  add('KDS', tr('Kitchen'), 'fire', hasModule('dining') && can('kds_feed'), tr('Today'));
  add('DELIVERIES', tr('Deliveries'), 'ticket',
      hasModule('dining') && can('delivery_list'), tr('Today'));
  add('PARKING', tr('Parking'), 'parking',
      hasModule('parking') && worksOn('parking_entry'), tr('Today'));
  add('BUS', tr('Buses'), 'bus',
      hasModule('bus') && can('bus_trips_list'), tr('Today'));
  add('SHIFT', tr('Day close'), 'clock', can('shift_current'), tr('Today'));

  add('PRODUCTS', tr('Products & Stock'), 'box', can('products_list'), tr('Records'));
  add('CUSTOMERS', tr('Customers & Credit'), 'people', can('customers_list'), tr('Records'));
  add('BILLS', tr('Bills'), 'receipt', can('bills_list'), tr('Records'));
  add('RETURNS', tr('Returns'), 'back', can('sales_returns_list'), tr('Records'));
  add('REPORTS', tr('Reports'), 'chart', can('dashboard_summary'), tr('Records'));

  add('SETTINGS', tr('Settings'), 'gear', can('settings_get'), '');

  /* Staff and WhatsApp moved inside Settings. They keep their own routes so
     a bookmark, a deep link and the keyboard shortcuts all still work. */
  add('STAFF', tr('Staff'), 'people', can('staff_list'), '', true);
  add('WHATSAPP', tr('WhatsApp'), 'chat', can('wa_logs_list'), '', true);

  add('ADMIN', tr('Super Admin'), 'shield', store.state.is_super_admin && !store.tenant, 'Platform');
  return list;
}

/* What the sidebar currently shows. Rebuilding it on every route change
   threw away the scroll position, so a long sidebar jumped back to the top
   each time something was clicked. The list only changes when permissions
   or modules do, so it is rebuilt only then. */
let navSignature = '';

function markActiveNav() {
  if (!shell) return;
  for (const btn of shell.navList.querySelectorAll('.nav__item')) {
    btn.classList.toggle('is-active', btn.dataset.key === currentKey);
  }
}

function renderNav() {
  if (!shell) return;
  const defs = navDefs().filter((d) => !d.hidden);

  const signature = defs.map((d) => `${d.key}|${d.label}|${d.group}|${d.badge || ''}`).join(';');
  if (signature === navSignature) {
    /* Same items: just move the highlight, and leave the scroll alone. */
    markActiveNav();
    updateNavChrome();
    return;
  }
  navSignature = signature;

  const keepScroll = shell.navList.scrollTop;
  clear(shell.navList);

  let lastGroup = '';
  for (const def of defs) {
    if (def.group !== lastGroup) {
      /* An empty group name means "no heading, just a gap" - Settings sits
         on its own at the bottom without a label over it. */
      shell.navList.appendChild(def.group
        ? el('div', { class: 'nav__group-label', text: def.group })
        : el('div', { class: 'nav__gap' }));
      lastGroup = def.group;
    }
    const btn = el('button', {
      class: `nav__item${def.key === currentKey ? ' is-active' : ''}`,
      dataset: { key: def.key },
      onClick: () => { go(def.key); document.body.classList.remove('nav-open'); },
      onPointerenter: () => prefetchFor(def.key),
      onFocus: () => prefetchFor(def.key)
    }, [
      el('span', { class: 'nav__item-icon' }, [icon(def.icon, 17)]),
      el('span', { text: def.label })
    ]);
    if (def.badge) btn.appendChild(el('span', { class: 'nav__item-badge', text: def.badge }));
    shell.navList.appendChild(btn);
  }
  shell.navList.scrollTop = keepScroll;

  updateNavChrome();
}

function updateNavChrome() {
  const tenant = store.tenant;
  shell.bizName.textContent = tenant ? tenant.business_name : CONFIG.APP_NAME;
  shell.bizSub.textContent = tenant
    ? `${tenant.tenant_id} \u00B7 ${String(tenant.plan_code || 'TRIAL') === 'FREE_TRIAL' ? tr('Free trial') : tenant.plan_code || tr('Free trial')}`
    : tr('Platform console');

  const user = store.user;
  shell.userName.textContent = user ? (user.full_name || user.email) : '';
  shell.userRole.textContent = ROLE_LABEL[store.role] || store.role;
  shell.avatar.textContent = (user && (user.full_name || user.email) || '?')
    .trim().charAt(0).toUpperCase();
}

/* ======================================================================
 * Access banner (trial / suspend / low credits)
 * ==================================================================== */

function accessBanner() {
  const access = store.access;
  if (store.state.is_super_admin && store.tenant) {
    return el('div', { class: 'banner banner--warn' }, [
      el('span', { class: 'banner__text', text: tr('Support View of {name}. You can look at everything and change nothing.',
                                                   { name: store.tenant.business_name || '' }) }),
      hasConsole() ? el('button', { class: 'btn btn--sm btn--primary', text: tr('Back to admin'),
                                    onClick: () => backToConsole() }) : null
    ]);
  }
  if (!access || store.state.is_super_admin) return null;

  if (access.code === 'SUSPENDED') {
    return el('div', { class: 'banner banner--err' }, [
      el('span', { class: 'banner__text',
                   text: access.message || tr('This account is suspended. Please contact the billing team.') }),
      can('ticket_create') ? el('button', {
        class: 'btn btn--sm', text: tr('Support ticket'),
        onClick: () => go('SETTINGS', { section: 'support' })
      }) : null
    ]);
  }

  const renew = (label) => (can('checkout_start') ? el('button', {
    class: 'btn btn--sm btn--primary', text: label,
    onClick: () => go('SETTINGS', { section: 'plan' })
  }) : null);

  if (access.can_write === false) {
    return el('div', { class: 'banner banner--err' }, [
      el('span', { class: 'banner__text',
                   text: access.message ? tr(access.message)
                     : tr('Your plan has ended. New bills are paused until you renew. All your data is safe.') }),
      renew(access.is_trial || access.reason === 'TRIAL_EXPIRED' ? tr('Choose a plan') : tr('Renew now'))
    ]);
  }

  /* A paid plan is announced as well as a trial. It used to run out with
     nothing said, and the first a shop heard of it was a bill refused. */
  const days = Number(access.days_left);
  if (access.valid_until && Number.isFinite(days) && days <= 7) {
    const trial = access.is_trial;
    return el('div', { class: 'banner banner--warn' }, [
      el('span', { class: 'banner__text',
                   text: days <= 0
                     ? (trial ? tr('Your trial ends today.') : tr('Your plan ends today. Renew it and billing does not stop.'))
                     : (trial ? tr('{n} days left in your trial.', { n: days })
                       : tr('{n} days left in your plan. Renew it and billing does not stop.', { n: days })) }),
      renew(trial ? tr('Choose a plan') : tr('Renew now'))
    ]);
  }

  const billCredits = Number(access.bill_credits);
  if (Number.isFinite(billCredits) && billCredits >= 0 && billCredits <= 25) {
    return el('div', { class: 'banner banner--warn' }, [
      el('span', { class: 'banner__text',
                   text: tr('Only {n} bill credits left.', { n: billCredits }) })
    ]);
  }

  return null;
}

/* ======================================================================
 * Router
 * ==================================================================== */

export function go(key, params = {}) {
  const query = Object.keys(params).length
    ? '?' + new URLSearchParams(params).toString() : '';
  const next = `#/${key.toLowerCase()}${query}`;
  if (location.hash === next) handleRoute();
  else location.hash = next;
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const key = (path || '').toUpperCase() || '';
  const params = {};
  if (qs) for (const [k, v] of new URLSearchParams(qs)) params[k] = v;
  return { key, params };
}

async function handleRoute() {
  /* The hashchange listener is wired before the shell is built, so a hash
     that changes during boot - a stale link, a restored tab, the app's own
     landing route - lands here with nothing to draw into. Throwing from an
     event handler left the app on its splash screen with no error anyone
     could see. There is nothing to do yet; the route runs again once the
     shell exists. */
  if (!shell) return;

  /* A dialog belongs to the screen it was opened from. Leaving one up
     over a different screen is how the back button on a handheld ends
     up looking broken. */
  closeAllModals();
  if (!isLoggedIn()) { showAuth(); return; }

  const { key, params } = parseHash();
  const available = navDefs().map((d) => d.key);
  let target = key;

  if (!target || !views.has(target)) {
    target = available.includes(store.state.landing) ? store.state.landing
           : (available[0] || 'DASHBOARD');
  }
  if (!available.includes(target) && views.has(target)) {
    /* The view exists, but this user may not open it. */
    toastErr(whyNot(views.get(target).guard || 'dashboard_summary'));
    target = available[0] || 'DASHBOARD';
  }

  const def = views.get(target);
  if (!def) {
    clear(shell.view).appendChild(
      emptyState(tr('This page is not available.'),
                 tr('Pick another section from the menu.')));
    return;
  }

  if (typeof currentCleanup === 'function') {
    try { currentCleanup(); } catch (err) { console.error(err); }
    currentCleanup = null;
  }

  if (currentKey && currentKey !== target) hadHistory = true;
  currentKey = target;
  renderNav();
  drawBack();
  clearShortcuts();

  shell.title.textContent = def.title ? tr(def.title) : target;
  shell.sub.textContent = def.subtitle ? tr(def.subtitle) : '';
  clear(shell.actions);
  shell.view.className = def.flush ? 'view view--flush' : 'view';
  /* Which screen is actually on, as opposed to which one the hash asked
     for. The two differ whenever the router turns a request down. */
  shell.view.dataset.view = target;

  clear(shell.view);
  const banner = accessBanner();
  if (banner && !def.flush) shell.view.appendChild(banner);
  else if (banner && def.flush) {
    shell.view.appendChild(
      el('div', { class: 'view__banner', style: 'padding:12px 16px 0' }, [banner]));
  }

  /* The wrapper every screen is drawn into. It needs a class because a
     full-bleed screen like the till sets height:100%, and a percentage
     height resolves against the parent's height - which on a plain
     unstyled div is auto. That silently broke the chain: the till grew to
     fit its menu, overflowed the view by hundreds of pixels, and the
     product grid never scrolled because nothing was overflowing from the
     browser's point of view. */
  const mount = el('div', { class: 'view__mount' });
  shell.view.appendChild(mount);

  /* Spinner sirf tab dikhta hai jab cache se bhi kuch na mile. Cached screen
     250ms se pehle paint ho jaati hai, isliye normally spinner dikhta hi nahi. */
  let spinnerNode = null;
  const spinnerTimer = setTimeout(() => {
    if (!mount.firstChild) {
      spinnerNode = spinner();
      mount.appendChild(spinnerNode);
    }
  }, 250);
  const stopSpinner = () => {
    clearTimeout(spinnerTimer);
    if (spinnerNode && spinnerNode.parentNode) spinnerNode.remove();
  };

  try {
    const cleanup = await def.render(mount, params, {
      /* Two screens read this and nothing sent it: a conductor was opened
         on the counter's page, and a rider was shown the counter's buttons. */
      role: store.role,
      setActions: (nodes) => {
        clear(shell.actions);
        for (const node of nodes) if (node) shell.actions.appendChild(node);
      },
      setSubtitle: (text) => { shell.sub.textContent = text; },
      ready: stopSpinner
    });
    stopSpinner();
    currentCleanup = typeof cleanup === 'function' ? cleanup : null;
  } catch (err) {
    stopSpinner();
    console.error('[view]', target, err);
    clear(mount).appendChild(
      emptyState(tr('This section could not load.'),
                 (err && err.message) || tr('Check your internet and refresh.'),
                 el('button', { class: 'btn btn--primary mt-3', text: tr('Try again'),
                                onClick: () => handleRoute() })));
  }
}

/* ======================================================================
 * Keyboard shortcuts
 * ==================================================================== */

const shortcuts = new Map();

/** Module apne shortcuts register karta hai; route badalte hi saaf ho jaate hain. */
export function shortcut(combo, handler, label = '') {
  shortcuts.set(combo.toLowerCase(), { handler, label });
}

function clearShortcuts() {
  shortcuts.clear();
  registerGlobalShortcuts();
}

export function shortcutList() {
  return Array.from(shortcuts.entries())
    .filter(([, v]) => v.label)
    .map(([combo, v]) => ({ combo, label: v.label }));
}

/* Not every keydown that reaches the document comes from a key. A
   password manager filling a field, and the browser's own autofill,
   both dispatch events with no `key` on them, and reading `.length`
   off that threw on every single keystroke - loudly, in the console,
   on the sign-up screen where people are typing the most. */
function keyOf(ev) {
  return typeof ev.key === 'string' ? ev.key.toLowerCase() : '';
}

function comboOf(ev) {
  const key = keyOf(ev);
  if (!key) return '';
  const parts = [];
  if (ev.ctrlKey) parts.push('ctrl');
  if (ev.altKey) parts.push('alt');
  if (ev.shiftKey) parts.push('shift');
  parts.push(key);
  return parts.join('+');
}

function isTyping(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function registerGlobalShortcuts() {
  const defs = navDefs();
  defs.slice(0, 9).forEach((def, index) => {
    shortcut(`alt+${index + 1}`, () => go(def.key), tr('Go to {name}', { name: def.label }));
  });
  shortcut('f1', () => showShortcutHelp(), 'Shortcut list');
}

document.addEventListener('keydown', (ev) => {
  const combo = comboOf(ev);
  if (!combo) return;
  /* F-keys aur alt-combos typing ke beech bhi chalte hain */
  const isFunctionKey = /^f\d{1,2}$/.test(keyOf(ev));
  if (isTyping(ev.target) && !isFunctionKey && !ev.altKey && !ev.ctrlKey) return;

  const entry = shortcuts.get(combo);
  if (!entry) return;
  ev.preventDefault();
  try { entry.handler(ev); } catch (err) { console.error('[shortcut]', combo, err); }
});

function showShortcutHelp() {
  const list = shortcutList();
  const body = list.length
    ? el('div', { class: 'shortcut-list' }, list.map((s) =>
        el('div', {}, [
          el('span', { text: s.label }),
          el('kbd', { text: s.combo.toUpperCase().replace(/\+/g, ' + ') })
        ])))
    : el('p', { class: 'modal__text', text: tr('No shortcuts on this screen.') });
  modal({ title: tr('Keyboard shortcuts'), body, actions: [{ label: tr('OK'), class: 'btn--primary' }] });
}

/* ======================================================================
 * Auth screen
 * ==================================================================== */

/* Which sign-in screen is on the page, so it is not thrown away and
   rebuilt while somebody is still typing into it. */
let authScreen = '';

function showAuth() {
  const want = pinUsedHere() ? 'staff' : 'login';

  /* Anything that changes the hash runs the router, and the router sends
     a signed-out visitor here. That used to clear the root and draw the
     form again, wiping a half-typed email and password - on a phone,
     where the keyboard hides the field, it looked as though the app had
     simply eaten them. The same screen is left alone. */
  if (authScreen === want && root().firstChild) return;

  shell = null;
  currentKey = '';
  navSignature = '';
  authScreen = want;
  clear(root());
  document.body.classList.remove('nav-open');

  /* A phone that is already on a shop's account goes straight to the name
     and PIN screen. Asking a waiter for an email address at the start of
     every shift is the thing this whole arrangement exists to avoid, and
     the phone has already answered which shop it belongs to. */
  /* A phone that already knows its shop goes straight to the names.
     Typing an email address on a phone at the start of every shift is the
     thing this whole arrangement exists to avoid. */
  if (want === 'staff') {
    renderStaffPicker(root(), {
      onSignedIn: (data) => enter(data),
      /* Switching to the email form by hand means this is no longer the
         staff screen, or asking for it again would be ignored. */
      onUseEmail: () => { authScreen = 'login'; renderLogin(root()); }
    });
    return;
  }
  renderLogin(root());
}

/**
 * Open the app where the person who just signed in belongs.
 *
 * A shared phone keeps the last screen in its address bar, so a waiter
 * signing in after a cashier landed on whatever the cashier had open -
 * Settings, usually - instead of the floor plan. Their role says where
 * they work; the previous shift's hash does not.
 */
/**
 * The way in, whichever door was used.
 *
 * A password sign-in loaded the shop's settings, filled the device's copy
 * of the shop and started the background refresh; a PIN sign-in only drew
 * the screen. So a waiter worked in an app that had never been told the
 * shop's settings - which printer width, what the order types are,
 * whether KOTs print - and never caught up with a price changed that
 * morning.
 */
async function enter(data) {
  if (data && data.access) setAccess(data.access);
  await sameShopOnly();
  await loadSettings();
  await startFresh();
  warmCache();
}

/**
 * What this device holds belongs to one shop.
 *
 * Sign in to a second shop on the same phone and the first one's
 * products and customers were still what the screens read, until the
 * background refresh happened to replace them - and with no signal it
 * never did.
 */
const LOCAL_FOR = 'bo360.local_for';
async function sameShopOnly() {
  const now = (store.tenant && store.tenant.tenant_id) || '';
  const before = ls.get(LOCAL_FOR, '');
  if (now && before && before !== now) {
    /* What arrived with the sign-in is the new shop's and stays. */
    const came = localdb.whole('settings');
    await Promise.all([
      localdb.clearAll(), api.cache.clearAll(), photos.clearLocal()
    ].map((p) => p.catch(() => {})));
    if (came && came.tenant && came.tenant.tenant_id === now) await localdb.put('settings', came);
  }
  if (now && before !== now) ls.set(LOCAL_FOR, now);
}

/** Into a shop from the console, or back out: nothing of one is left for the other. */
export async function changeShop(session, landing) {
  setSession(session);
  setSettings({});
  await Promise.all([localdb.clearAll(), api.cache.clearAll(), photos.clearLocal()]
    .map((p) => p.catch(() => {})));
  ls.set(LOCAL_FOR, (session.tenant && session.tenant.tenant_id) || '');
  if (session.tenant) await loadSettings();
  shell = null;
  window.history.replaceState(null, '', `${location.pathname}${location.search}#/${landing.toLowerCase()}`);
  await showApp();
  if (session.tenant) warmCache();
}

async function backToConsole() {
  const was = takeConsole();
  if (!was) return;
  await changeShop(was, 'ADMIN');
}

function startFresh() {
  if (location.hash && location.hash !== '#/') {
    /* Replace rather than push, so Back does not go to the last person's
       screen, and let the router pick the landing from the empty hash. */
    window.history.replaceState(null, '', location.pathname + location.search);
  }
  return showApp();
}

async function showApp() {
  /* The sign-in screen is gone; the next call to showAuth must draw it. */
  authScreen = '';
  /* Signing out empties the root but leaves this variable pointing at the
     old, now-detached shell. Signing back in then rendered the sidebar
     into nodes that are not on the page, so the app came up with an empty
     sidebar. Rebuild whenever what we are holding is no longer attached. */
  if (!shell || !shell.node || !shell.node.isConnected) {
    shell = null;
    /* The signature is what lets renderNav skip redrawing identical items.
       A new shell has no items at all, so the old signature would make it
       skip the one render that matters and come up with an empty sidebar. */
    navSignature = '';
    clear(root()).appendChild(buildShell().node);
  }
  renderNav();
  applyTheme();
  await handleRoute();
}

/* ======================================================================
 * Session refresh + settings load
 * ==================================================================== */

async function refreshSession() {
  const data = await api.request('session_me', {}, { allowQueue: false, retries: 1 });
  setSession({
    session_token: store.state.session_token,
    user: data.user,
    tenant: data.tenant || null,
    access: data.access || null,
    is_super_admin: !!data.is_super_admin,
    landing: data.landing || 'DASHBOARD'
  });
  if (data.access) setAccess(data.access);
  return data;
}

/**
 * Login ke turant baad ek hi batch request mein wo sab le aate hain jo
 * pehli do-teen screens maangti hain. Uske baad nav par click karte hi
 * screen cache se bhari hui khulti hai.
 */

/**
 * Fill the device's copy and keep it fresh.
 *
 * The old warm-up fetched a handful of things into a per-query cache, which
 * missed the moment a screen added a filter. This fills a real local
 * database instead: every screen reads from it, so every screen opens at
 * once, and the shop keeps working when the network does not.
 */
let watchingWrites = false;
async function warmCache() {
  const offerApp = () => setTimeout(
    () => import('./outputs.js').then((m) => m.updateDialog()).catch(() => {}), 2500);
  if (onOldAddress() && insideApp() && !appCanMove()) {
    newAddressOpen().then((open) => { if (shouldAskToUpdate(open)) offerApp(); });
  } else if (shouldAskToUpdate(appLacksCables())) offerApp();
  configureSync({ apiModule: api, can });

  /* A write changes what the server holds; the screens read what this
     device holds. Without this the two only met again on a page reload,
     so a saved product simply did not appear and the save looked slow. */
  if (!watchingWrites) onApi('wrote', (ev) => {
    const names = localdb.WRITE_TOUCHES[ev && ev.action];
    if (!names) return;
    for (const name of names) {
      /* Not awaited: the screen has already been told to redraw, and the
         row it needs is put in place by whoever made the write. This is
         the quiet catch-up behind it. */
      syncRefresh(name).catch(() => {});
    }
  });
  watchingWrites = true;
  await localdb.hydrate();
  /* The pictures this device already holds, so a catalogue opens with
     them in place rather than filling in afterwards. */
  await photos.hydrate().catch(() => {});

  /* Whatever the device already holds is used immediately; the refresh
     happens behind the screen the person is already looking at. */
  const held = localdb.whole('settings');
  if (held && held.settings) setSettings(held.settings);

  /* Pictures come down behind everything else and never hold anything up.
     Only what this device is missing is asked for, so on an up-to-date
     phone this is one small request and nothing else. */
  photos.sync().catch(() => {});

  syncNow({ manual: false }).then(() => {
    const fresh = localdb.whole('settings');
    if (fresh && fresh.settings) setSettings(fresh.settings);
  });
  startAutoSync();
  /* A manager who is signed in is the one who approves a new phone, so
     the watch starts with the rest of the shop's data. */
  joinwatch.start();
  kotprint.start();
}

/** Hovering a nav item quietly fetches that screen's data. */
const prefetched = new Set();
function prefetchFor(key) {
  if (prefetched.has(key) || !navigator.onLine) return;
  prefetched.add(key);
  /* Only the screens whose data is too large or too live to keep on the
     device. Everything else already sits in the local copy, so hovering
     its nav item has nothing to fetch. */
  const map = {
    DASHBOARD: [{ action: 'dashboard_summary', payload: { from: todayStr(), to: todayStr() } }],
    KDS: [{ action: 'kds_feed', payload: { station: '', since_minutes: 240 } }],
    BILLS: [{ action: 'bills_list', payload: { from: todayStr(), to: todayStr(), status: '',
                                               source: '', search: '', limit: 300 } }],
    SHIFT: [{ action: 'shift_current', payload: {} }]
  };
  const specs = map[key];
  if (specs) api.warm(specs);
}

/**
 * Settings before the first screen draws.
 *
 * This used to await a request, which on Apps Script is two seconds with
 * nothing on screen: the app looked slow before it had done anything. The
 * device's copy is read instead, and the server is asked only when this
 * device has never held them.
 */
async function loadSettings() {
  if (!can('settings_get')) return;
  await localdb.hydrate();
  const held = localdb.whole('settings');
  if (held && held.settings) {
    setSettings(held.settings);
    return;
  }
  const data = await api.tryRequest('settings_get', {});
  if (data) {
    setSettings(data.settings || data || {});
    await localdb.put('settings', data);
  }
}

/* ======================================================================
 * Boot
 * ==================================================================== */

async function boot() {
  applyTheme();

  initAuth((data) => enter(data));

  /* API events */
  onApi('busy', (isBusy) => {
    setFlag('busy', isBusy);
    const bar = $('#progress');
    if (bar) bar.classList.toggle('is-on', isBusy);
  });

  onApi('queue', (count) => {
    setFlag('queue', count);
    if (!shell) return;
    shell.queuePill.style.display = count ? 'inline-flex' : 'none';
    shell.queuePill.textContent = count === 1
      ? tr('1 entry pending') : tr('{n} entries pending', { n: count });
  });

  onApi('queue:sent', () => { if (currentKey) handleRoute(); });

  onApi('queue:dropped', ({ message }) => {
    toastErr(message || 'Ek pending entry server ne reject kar di.');
  });

  onApi('auth:expired', () => {
    if (!isLoggedIn()) return;
    toastErr(tr('Please sign in again.'));
    clearSession();   /* subscribe() handler login screen dikha dega */
  });

  onApi('access:blocked', ({ message }) => {
    toastErr(message || tr('You are not allowed to do that.'));
    if (shell) handleRoute();
  });

  window.addEventListener('online', () => {
    document.body.classList.remove('is-offline');
    setFlag('online', true);
  });
  window.addEventListener('offline', () => {
    document.body.classList.add('is-offline');
    setFlag('online', false);
  });
  if (!navigator.onLine) document.body.classList.add('is-offline');

  window.addEventListener('hashchange', handleRoute);

  onLangChange(() => rerenderForLanguage());
  paintStaticText();

  /* Session kahin se bhi khatam ho (button, expiry, dusra tab) - ek hi jagah
     se login screen par wapas aate hain. */
  subscribe((_, reason) => {
    if (reason === 'logout') { joinwatch.stop(); kotprint.stop(); showAuth(); return; }
    if (reason === 'access' || reason === 'session') renderNav();
  });

  /* Pehle se logged in? */
  loadSession();
  if (!isLoggedIn()) { showAuth(); return; }

  clear(root()).appendChild(spinner(tr('Loading your business...')));
  try {
    const data = await refreshSession();
    await sameShopOnly();
    await loadSettings();
    if (data.must_reset) await forceChangePassword();
    await showApp();
    api.flushQueue();
    warmCache();
  } catch (err) {
    if (err && err.code === 'UNAUTHORIZED') {
      if (isLoggedIn()) clearSession();
      showAuth();
      return;
    }
    /* No signal, or the server slow to answer, is not a reason to sign
       anybody out - and that is what this did: open the app in a shop
       with a weak connection and it threw the session away and asked for
       the password again. Everything needed to carry on is already on the
       phone; the server is asked again as soon as it can be reached. */
    toastErr((err && err.message) || tr('Could not connect to the server.'));
    await loadSettings().catch(() => {});
    await showApp();
    warmCache();
  }
}

/* Modules khud ko register karte hain, phir boot chalta hai. */
export async function start(moduleLoaders) {
  await Promise.all(moduleLoaders.map((load) => load()));
  await boot();
}

/* What the sidebar and the router currently allow. The two are built from
   the same list on purpose, so a test that reads it is reading both. */
export function navKeysForTests() { return navDefs().map((d) => d.key); }

export { showAuth, handleRoute, loadSettings, refreshSession };
export default { registerView, go, shortcut, start };
