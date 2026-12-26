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

import { el, clear, toastOk, toastErr } from './core.js';
import { t as tr } from './i18n.js';
import { store, isLoggedIn } from './store.js';
import api from './api.js';

const EVERY_MS = 20000;
/* Nothing is asked for while the screen is not being looked at: the
   notice is for a person who is there, and a phone in a pocket polling
   all night is just traffic. */
let timer = null;
let bar = null;
let showing = '';      /* request_id currently on screen */
let denying = false;

function maySee() {
  if (!isLoggedIn()) return false;
  const role = store.role;
  return role === 'OWNER' || role === 'MANAGER';
}

function host() {
  if (bar && bar.isConnected) return bar;
  bar = el('div', { class: 'joinbar', role: 'status', 'aria-live': 'polite' });
  document.body.appendChild(bar);
  return bar;
}

function hide() {
  showing = '';
  if (bar && bar.isConnected) bar.remove();
  bar = null;
}

function draw(req) {
  if (showing === req.request_id) return;
  showing = req.request_id;
  const node = host();
  clear(node);

  const deny = el('button', {
    class: 'joinbar__deny', type: 'button', text: tr('Not ours')
  });
  deny.addEventListener('click', async () => {
    if (denying) return;
    denying = true;
    deny.disabled = true;
    try {
      await api.request('device_request_deny', { request_id: req.request_id },
                        { allowQueue: false, retries: 1 });
      toastOk(tr('That code will not work now.'));
      hide();
    } catch (err) {
      toastErr(err.message);
      deny.disabled = false;
    } finally {
      denying = false;
    }
  });

  node.appendChild(el('div', { class: 'joinbar__body' }, [
    el('p', { class: 'joinbar__title',
              text: tr('{phone} wants to join this shop', { phone: req.label }) }),
    el('p', { class: 'joinbar__sub',
              text: tr('Read this code out to them. It works once.') })
  ]));
  node.appendChild(el('div', { class: 'joinbar__code', text: req.code }));
  node.appendChild(deny);
}

async function look() {
  if (!maySee()) { hide(); return; }
  if (document.hidden) return;
  try {
    const data = await api.request('device_requests', {},
                                   { allowQueue: false, retries: 0, quiet: true });
    const list = (data && data.requests) || [];
    if (!list.length) { hide(); return; }
    draw(list[0]);
  } catch (err) {
    /* An older shop, no line, or a role that may not ask: none of these
       is worth a message on top of somebody's till. */
  }
}

export function start() {
  stop();
  if (!maySee()) return;
  look();
  timer = setInterval(look, EVERY_MS);
  document.addEventListener('visibilitychange', onVisible);
}

export function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  document.removeEventListener('visibilitychange', onVisible);
  hide();
}

function onVisible() {
  if (!document.hidden) look();
}
