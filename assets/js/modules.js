/*************************************************************************
 * BillOps360 - modules.js
 * -----------------------------------------------------------------------
 * Module picker aur live pricing.
 *
 * Do jagah ek hi cheez chahiye thi: signup par ("mujhe kya chahiye?") aur
 * baad mein Settings par ("ab aur kya chahiye?"). Isliye picker ek hi hai,
 * aur quote hamesha server se aata hai - client kabhi apna hisaab nahi
 * lagata, warna screen ka total aur invoice ka total alag ho sakte hain.
 *************************************************************************/

import { api } from './api.js';
import { t as tr } from './i18n.js';
import {
  appendAll, el, clear, money, badge, spinner, emptyState, toastOk, toastErr, debounce
} from './core.js';
import { icon } from './icons.js';

/**
 * Module chunne ka card-grid, neeche live total.
 *
 * onQuote(quote) har badlav par chalta hai, taaki parent screen apna
 * button aur total update kar sake.
 */
export function modulePicker({ catalog, selected = [], cycle = 'monthly',
                               quoteAction = 'modules_quote', token = null,
                               onQuote = () => {} }) {
  const chosen = new Set(selected);
  let billingCycle = cycle;

  const grid = el('div', { class: 'module-grid' });
  const summary = el('div', { class: 'module-summary' });
  const cycleRow = el('div', { class: 'btn-row', style: 'justify-content:center' });

  function drawCycle() {
    clear(cycleRow);
    for (const [value, label, note] of [
      ['monthly', tr('Monthly'), ''],
      ['yearly', tr('Yearly'), tr('2 months free')]
    ]) {
      cycleRow.appendChild(el('button', {
        class: `chip${billingCycle === value ? ' is-on' : ''}`, type: 'button',
        onClick: () => { billingCycle = value; drawCycle(); refresh(); }
      }, [label, note ? el('span', { class: 'chip__note', text: ` \u00B7 ${note}` }) : null]));
    }
  }

  function drawGrid() {
    clear(grid);
    for (const m of catalog) {
      const on = chosen.has(m.module_key);
      const price = billingCycle === 'yearly' ? m.price_yearly : m.price_monthly;
      grid.appendChild(el('button', {
        class: `module-card${on ? ' is-on' : ''}`, type: 'button',
        onClick: () => {
          if (on) chosen.delete(m.module_key); else chosen.add(m.module_key);
          drawGrid();
          refresh();
        }
      }, [
        el('div', { class: 'module-card__head' }, [
          el('span', { class: 'module-card__tick', text: on ? '\u2713' : '' }),
          el('div', {}, [
            el('div', { class: 'module-card__name', text: m.module_name }),
            m.is_addon ? badge(tr('Add-on'), 'info') : null
          ]),
          el('div', { class: 'module-card__price' }, [
            el('span', { text: money(price) }),
            el('small', { text: billingCycle === 'yearly' ? tr('/year') : tr('/month') })
          ])
        ]),
        el('p', { class: 'module-card__tagline', text: m.tagline }),
        el('ul', { class: 'module-card__features' },
           (m.features || []).slice(0, 4).map((f) => el('li', { text: f })))
      ]));
    }
  }

  const refresh = debounce(async () => {
    const keys = Array.from(chosen);
    if (!keys.length) {
      clear(summary).appendChild(
        el('p', { class: 'faint', text: tr('Pick at least one module to see the price.') }));
      onQuote(null);
      return;
    }
    clear(summary).appendChild(spinner(tr('Working out the price...')));
    try {
      const quote = await api.request(quoteAction,
        { modules: keys, billing_cycle: billingCycle },
        { allowQueue: false, retries: 1, quiet: true });
      drawSummary(quote);
      onQuote(quote);
    } catch (err) {
      clear(summary).appendChild(
        el('div', { class: 'banner banner--err' },
           [el('span', { class: 'banner__text', text: err.message })]));
      onQuote(null);
    }
  }, 180);

  function drawSummary(q) {
    const row = (label, value, cls = '') => el('div', { class: `total-row ${cls}` }, [
      el('span', { text: label }), el('span', { text: value })
    ]);
    appendAll(clear(summary), [
      ...q.lines.map((l) => row(l.module_name, l.price_display)),
      q.discount_amount
        ? row(tr('Bundle discount ({pct}%)', { pct: q.discount_pct }),
              `- ${q.display.discount}`)
        : el('span'),
      row(tr('GST ({pct}%)', { pct: q.gst_pct }), q.display.tax),
      row(tr('Total'), q.display.total, 'total-row--grand'),
      billingCycle === 'yearly'
        ? el('p', { class: 'faint', text: tr('Works out to {amount} a month',
                                             { amount: q.display.per_month }) })
        : null
    ]);
  }

  drawCycle();
  drawGrid();
  refresh();

  return {
    node: el('div', { class: 'module-picker' }, [cycleRow, grid, summary]),
    get selection() { return Array.from(chosen); },
    get cycle() { return billingCycle; }
  };
}

/** Catalogue laane ka ek hi raasta, taaki dono jagah same data dikhe. */
export async function loadCatalog() {
  const data = await api.request('public_modules', {}, { allowQueue: false, retries: 1 });
  return (data && data.modules) || [];
}

export default { modulePicker, loadCatalog };
