/*************************************************************************
 * BillOps360 - spark.js
 * -----------------------------------------------------------------------
 * Chhote charts, seedhe SVG mein - koi library nahi, koi network nahi.
 *
 * The big report charts still go through Chart.js, which comes off a CDN.
 * That is the wrong trade for the dashboard: it is the first screen a
 * shopkeeper opens, often on a phone on shop wifi, and an offline device
 * would have shown a table where a chart belonged. These draw instantly,
 * weigh nothing, stay sharp at any size and take their colours from the
 * theme, so they follow the skin the shop chose.
 *************************************************************************/

import { el, money } from './core.js';
import { t as tr } from './i18n.js';

const NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs) {
  const node = document.createElementNS(NS, tag);
  for (const k of Object.keys(attrs || {})) {
    if (attrs[k] === null || attrs[k] === undefined) continue;
    node.setAttribute(k, String(attrs[k]));
  }
  return node;
}

/** 1,610 -> "1.6k", 125000 -> "1.25L". Indian units, because the reader is. */
export function short(n) {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  if (a >= 1e7) return (v / 1e7).toFixed(a >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'Cr';
  if (a >= 1e5) return (v / 1e5).toFixed(a >= 1e6 ? 0 : 1).replace(/\.0$/, '') + 'L';
  if (a >= 1000) return (v / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return String(Math.round(v));
}

/**
 * A line with the area under it filled, sized by CSS rather than by the
 * numbers, so it sits in whatever box it is given.
 */
export function sparkline(values, opts = {}) {
  const data = (values || []).map((v) => Number(v) || 0);
  const W = 240, H = opts.height || 48, PAD = 3;
  const box = svg('svg', {
    class: 'spark', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none',
    role: 'img', 'aria-label': opts.label || tr('Trend')
  });
  if (data.length < 2) return box;

  const lo = Math.min(...data), hi = Math.max(...data);
  const span = hi - lo || 1;
  const x = (i) => (i / (data.length - 1)) * W;
  const y = (v) => H - PAD - ((v - lo) / span) * (H - PAD * 2);

  const pts = data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  box.appendChild(svg('path', {
    class: 'spark__area',
    d: `M0,${H} L${pts.join(' L')} L${W},${H} Z`
  }));
  box.appendChild(svg('path', {
    class: 'spark__line', 'vector-effect': 'non-scaling-stroke',
    d: `M${pts.join(' L')}`
  }));
  box.appendChild(svg('circle', {
    class: 'spark__dot', r: 2.5,
    cx: x(data.length - 1), cy: y(data[data.length - 1])
  }));
  return box;
}

/**
 * One bar per hour of the day, with the busiest hour called out.
 *
 * Hours with nothing in them still get their slot. A gap at four in the
 * afternoon is information: it is the lull, and squeezing it out would
 * hide the shape of the day.
 */
export function columnChart(items, opts = {}) {
  const rows = (items || []).map((r) => ({
    label: String(r.label === undefined ? '' : r.label),
    value: Number(r.value) || 0,
    tip: r.tip
  }));
  const total = rows.reduce((a, r) => a + r.value, 0);
  if (!rows.length || !total) {
    return el('p', { class: 'muted ta-c pad-y', text: opts.empty || tr('Nothing to show yet.') });
  }
  const hi = Math.max(...rows.map((r) => r.value));
  const peak = rows.findIndex((r) => r.value === hi);
  /* Enough ticks to orient the reader, never so many that they collide.
     All twenty-four hours, or thirty dates, is unreadable on a phone,
     and the shape is what is being read, not each label. */
  const every = opts.tickEvery || Math.max(1, Math.ceil(rows.length / 9));

  const wrap = el('div', { class: 'hours', style: `grid-template-columns:repeat(${rows.length},1fr)` });
  rows.forEach((r, i) => {
    const pct = hi ? Math.max(r.value > 0 ? 4 : 0, (r.value / hi) * 100) : 0;
    wrap.appendChild(el('div', {
      class: 'hours__col' + (i === peak ? ' is-peak' : ''),
      title: r.tip || `${r.label} - ${money(r.value)}`
    }, [
      el('div', { class: 'hours__bar', style: `height:${pct}%` }),
      el('span', { class: 'hours__tick', text: i % every === 0 ? r.label : '' })
    ]));
  });

  return el('div', {}, [
    wrap,
    opts.note === false ? null
      : el('p', { class: 'hours__note muted',
                  text: opts.note || tr('Highest: {l} - {amt}',
                                        { l: rows[peak].label, amt: money(hi) }) })
  ]);
}

/** Sales by hour: the same chart, with the hours already laid out. */
export function hourBars(values, opts = {}) {
  const data = (values || []).map((v) => Number(v) || 0);
  if (!data.reduce((a, b) => a + b, 0)) {
    return el('p', { class: 'muted ta-c pad-y', text: opts.empty || tr('Nothing sold yet.') });
  }
  const hi = Math.max(...data);
  const peak = data.indexOf(hi);
  return columnChart(data.map((v, h) => ({
    label: String(h), value: v,
    tip: `${String(h).padStart(2, '0')}:00 - ${money(v)}`
  })), {
    tickEvery: 3,
    note: tr('Busiest at {h}:00 - {amt}',
             { h: String(peak).padStart(2, '0'), amt: money(hi) })
  });
}

/**
 * Label, bar, amount - one row each.
 *
 * This replaces a doughnut for the small splits. A shop that takes only
 * cash made a doughnut a single solid ring, which says nothing and looks
 * broken; as a row it reads "cash, everything" straight away.
 */
export function propBars(rows, opts = {}) {
  const list = (rows || []).filter((r) => Number(r.value) > 0);
  if (!list.length) {
    return el('p', { class: 'muted ta-c pad-y', text: opts.empty || tr('Nothing here yet.') });
  }
  const total = list.reduce((a, r) => a + Number(r.value), 0);
  return el('div', { class: 'props' }, list.map((r, i) => {
    const pct = total ? (Number(r.value) / total) * 100 : 0;
    return el('div', { class: 'props__row' }, [
      el('span', { class: 'props__label', text: r.label }),
      el('span', { class: 'props__track' }, [
        el('span', { class: `props__fill props__fill--${(i % 6) + 1}`,
                     style: `width:${pct.toFixed(1)}%` })
      ]),
      el('span', { class: 'props__value', text: opts.format ? opts.format(r.value) : money(r.value) }),
      el('span', { class: 'props__pct', text: Math.round(pct) + '%' })
    ]);
  }));
}

/**
 * The change against the period before, as a direction and a percentage.
 *
 * Returns null when there is nothing to compare against: a first day of
 * trading has no "up" or "down", and inventing one would be a lie told
 * in a confident green arrow.
 */
export function deltaOf(now, before) {
  const a = Number(now) || 0, b = Number(before) || 0;
  if (!b) return a ? { kind: 'new' } : null;
  const pct = ((a - b) / Math.abs(b)) * 100;
  if (Math.abs(pct) < 0.5) return { kind: 'flat', pct: 0 };
  return { kind: pct > 0 ? 'up' : 'down', pct: Math.abs(pct) };
}

/** The delta as a small coloured chip. `goodDown` for things like voids. */
export function deltaChip(d, againstLabel, goodDown = false) {
  if (!d) return null;
  if (d.kind === 'new') {
    return el('span', { class: 'delta delta--new', text: tr('new') });
  }
  if (d.kind === 'flat') {
    return el('span', { class: 'delta delta--flat',
                        text: tr('level with {p}', { p: againstLabel }) });
  }
  const good = d.kind === 'up' ? !goodDown : goodDown;
  return el('span', { class: `delta delta--${good ? 'good' : 'bad'}` }, [
    el('span', { class: 'delta__arrow', text: d.kind === 'up' ? '\u25B2' : '\u25BC' }),
    el('span', { text: `${d.pct < 10 ? d.pct.toFixed(1) : Math.round(d.pct)}%` }),
    againstLabel ? el('span', { class: 'delta__vs',
                                text: tr('vs {p}', { p: againstLabel }) }) : null
  ]);
}
