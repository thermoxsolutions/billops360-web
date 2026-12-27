/**
 * The notice a manager sees when a phone asks to join the shop.
 *
 * A shop id is printed on every bill, so it cannot be what decides
 * whether a phone belongs to the shop. A new phone asks instead, and the
 * code that lets it on appears here, on the screen of somebody who is
 * already signed in as the owner or a manager. They read it out to
 * whoever is holding the phone, or say no.
 *
 * It used to go to the owner's email. That is slower than the person
 * standing in front of them, and an inbox on a different device is a
 * poor place for something needed at the counter.
 */

import { el, toastOk, toastErr, asDate } from './core.js';
import { t as tr } from './i18n.js';
import { store, isLoggedIn } from './store.js';
import api from './api.js';

const EVERY_MS = 15000;
/* While a code is up, somebody is standing there typing it, and the
   notice should go the moment they have. */
const WHILE_SHOWING_MS = 4000;
const HIDDEN_KEY = 'tx360.join_hidden';

/* Nothing is asked for while the screen is not being looked at: the
   notice is for a person who is there, and a phone in a pocket polling
   all night is just traffic. */
let timer = null;
let running = false;
let bar = null;
let showing = '';      /* request_id currently on screen */
let expiry = null;

function maySee() {
  if (!isLoggedIn()) return false;
  const role = store.role;
  return role === 'OWNER' || role === 'MANAGER';
}

/* Put away by hand. Kept for this visit only: a new request is a new
   question and gets a new notice. */
function hiddenIds() {
  try { return JSON.parse(sessionStorage.getItem(HIDDEN_KEY) || '[]'); }
  catch (err) { return []; }
}
function putAway(id) {
  try {
    sessionStorage.setItem(HIDDEN_KEY, JSON.stringify(hiddenIds().concat(id).slice(-20)));
  } catch (err) { /* it hides for now and that is enough */ }
}

function hide() {
  showing = '';
  clearTimeout(expiry);
  if (bar) bar.remove();
  bar = null;
}

function draw(req) {
  if (showing === req.request_id && bar && bar.isConnected) return;
  /* In the page, above the top bar, and not floating over it. It used to
     be pinned on top of whatever was open, so for as long as a code was
     waiting the menu, the back arrow and the search box were underneath
     it - and there was no way to put it away short of refusing the
     phone. */
  const main = document.querySelector('.main');
  if (!main) return;
  hide();
  showing = req.request_id;

  const away = el('button', {
    class: 'joinbar__x', type: 'button', 'aria-label': tr('Hide'), text: '\u00D7',
    onClick: () => { putAway(req.request_id); hide(); }
  });
  const deny = el('button', {
    class: 'joinbar__deny', type: 'button', text: tr('Not ours'),
    onClick: async () => {
      deny.disabled = true;
      try {
        await api.request('device_request_deny', { request_id: req.request_id },
                          { allowQueue: false, retries: 1 });
        toastOk(tr('That code will not work now.'));
        hide();
      } catch (err) {
        /* Already used, or already run out: either way there is nothing
           left to refuse and no reason to keep the notice. */
        if (err.code === 'NOT_FOUND') { hide(); return; }
        toastErr(err.message);
        deny.disabled = false;
      }
    }
  });

  bar = el('div', { class: 'joinbar', role: 'status', 'aria-live': 'polite' }, [
    el('div', { class: 'joinbar__code', text: `${req.code.slice(0, 3)} ${req.code.slice(3)}` }),
    el('div', { class: 'joinbar__body' }, [
      el('p', { class: 'joinbar__title', text: tr('Code for a staff phone') }),
      el('p', { class: 'joinbar__sub' }, [
        el('span', { text: req.label }), el('span', { text: ' \u00B7 ' }), deny
      ])
    ]),
    away
  ]);
  main.prepend(bar);

  const left = asDate(req.expires_at).getTime() - Date.now();
  if (Number.isFinite(left)) expiry = setTimeout(hide, Math.max(0, left));
}

async function look() {
  if (!maySee()) { hide(); return; }
  if (document.hidden) return;
  try {
    const data = await api.request('device_requests', {},
                                   { allowQueue: false, retries: 0, quiet: true });
    const away = hiddenIds();
    const list = ((data && data.requests) || [])
      .filter((r) => away.indexOf(r.request_id) === -1);
    if (!running || !list.length) { hide(); return; }
    draw(list[0]);
  } catch (err) {
    /* An older shop, no line, or a role that may not ask: none of these
       is worth a message on top of somebody's till. */
  }
}

async function round() {
  await look();
  if (running) timer = setTimeout(round, showing ? WHILE_SHOWING_MS : EVERY_MS);
}

export function start() {
  stop();
  if (!maySee()) return;
  running = true;
  round();
  document.addEventListener('visibilitychange', onVisible);
}

export function stop() {
  running = false;
  clearTimeout(timer);
  timer = null;
  document.removeEventListener('visibilitychange', onVisible);
  hide();
}

function onVisible() {
  if (!document.hidden) look();
}
