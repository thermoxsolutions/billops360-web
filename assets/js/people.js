/*************************************************************************
 * TX360 - people.js
 * -----------------------------------------------------------------------
 * Who works here, for the boxes that ask: the waiter at a table, the rider
 * on an order. Names and roles only, kept on the device so choosing one
 * does not wait for the network and works without it.
 *************************************************************************/

import { api, onApi } from './api.js';
import { ls, el, field, input } from './core.js';
import { t as tr } from './i18n.js';
import { store } from './store.js';

const KEY = 'tx360.people';
let asked = 0;

const held = () => {
  const got = ls.get(KEY, null);
  return got && got.shop === ((store.tenant && store.tenant.tenant_id) || '') ? got.staff : null;
};

async function refresh() {
  asked = Date.now();
  const got = await api.tryRequest('staff_names', {}, { quiet: true });
  if (!got || !Array.isArray(got.staff)) return held() || [];
  ls.set(KEY, { shop: (store.tenant && store.tenant.tenant_id) || '', staff: got.staff });
  return got.staff;
}

export async function staffNames() {
  const now = held();
  if (!now) return refresh();
  if (Date.now() - asked > 5 * 60000) refresh().catch(() => {});
  return now;
}

/* Somebody was added, renamed or has left. */
onApi('wrote', (ev) => { if (ev && /^staff_/.test(ev.action || '')) refresh().catch(() => {}); });

/**
 * A drop-down of the shop's riders, and a way to name somebody who is not.
 *
 * It was a box to type in, so one rider was Ravi, ravi and Ravi K on three
 * orders, and could find none of them under his own name.
 */
export async function riderPicker(current) {
  const people = await staffNames();
  const riders = people.filter((p) => p.role === 'DELIVERY');
  const others = people.filter((p) => p.role !== 'DELIVERY');
  const known = people.some((p) => p.full_name === current);
  const box = el('select', { class: 'input' }, [
    el('option', { value: '', text: tr('Choose a rider') }),
    riders.length ? el('optgroup', { label: tr('Riders') }, riders.map(opt)) : null,
    others.length ? el('optgroup', { label: tr('Other staff') }, others.map(opt)) : null,
    el('option', { value: '~', text: tr('Somebody else\u2026') })
  ]);
  function opt(p) { return el('option', { value: p.full_name, text: p.full_name }); }
  const other = input({ placeholder: tr('Rider\u2019s name'), value: current && !known ? current : '' });
  const otherBox = field(tr('Name'), other);
  box.value = known ? current : current ? '~' : '';
  const sync = () => { otherBox.style.display = box.value === '~' ? '' : 'none'; };
  box.addEventListener('change', () => { sync(); if (box.value === '~') other.focus(); });
  sync();
  return { node: el('div', {}, [field(tr('Rider'), box), otherBox]),
           value: () => (box.value === '~' ? other.value.trim() : box.value) };
}

export default { staffNames, riderPicker };
