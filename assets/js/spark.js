/*************************************************************************
 * TX360 - spark.js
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

/* What is there, each keeping the colour of its place in the full list, so
   card is the same green on a day when nobody paid cash. */
function withTone(rows) {
  return (rows || []).map((r, i) => Object.assign({ tone: (i % 6) + 1 }, r)).filter((r) => Number(r.value) > 0);
}

/**
 * Label, bar, amount - one row each.
 *
 * This replaces a doughnut for the small splits. A shop that takes only
 * cash made a doughnut a single solid ring, which says nothing and looks
 * broken; as a row it reads "cash, everything" straight away.
 */
export function propBars(rows, opts = {}) {
  const list = withTone(rows);
  if (!list.length) {
    return el('p', { class: 'muted ta-c pad-y', text: opts.empty || tr('Nothing here yet.') });
  }
  const total = list.reduce((a, r) => a + Number(r.value), 0);
  return el('div', { class: 'props' }, list.map((r, i) => {
    const pct = total ? (Number(r.value) / total) * 100 : 0;
    return el('div', { class: 'props__row' }, [
      el('span', { class: 'props__label', title: r.label }, [
        r.label, r.sub ? el('span', { class: 'props__sub', text: ' ' + r.sub }) : null
      ].filter(Boolean)),
      el('span', { class: 'props__track' }, [
        el('span', { class: `props__fill ${opts.kinds ? 'tone-' + r.tone : 'props__fill--' + ((i % 6) + 1)}`,
                     style: `width:${pct.toFixed(1)}%` })
      ]),
      el('span', { class: 'props__value', text: opts.format ? opts.format(r.value) : money(r.value) }),
      el('span', { class: 'props__pct', text: Math.round(pct) + '%' })
    ]);
  }));
}

/** A round step for an axis: 1, 2, 2.5 or 5 times a power of ten. */
function stepFor(top, ticks) {
  const raw = top / ticks;
  const unit = Math.pow(10, Math.floor(Math.log10(raw)));
  const lead = raw / unit;
  return (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 2.5 ? 2.5 : lead <= 5 ? 5 : 10) * unit;
}

/**
 * Day by day, with the days before it behind in grey.
 *
 * `rows` is [{ label, tip, value, before }]. Point at a day, touch it or
 * walk along with the arrow keys and it says what that day took. It is
 * drawn at the size of the box it lands in, and drawn again when that
 * changes, so nothing is stretched on a phone held sideways.
 */
export function trendChart(rows, opts = {}) {
  const data = (rows || []).map((r) => ({
    label: String(r.label || ''), tip: String(r.tip || r.label || ''),
    value: Number(r.value) || 0,
    before: r.before === undefined || r.before === null ? null : Number(r.before) || 0
  }));
  const both = data.some((r) => r.before !== null);
  if (data.length < 2 || !data.some((r) => r.value || r.before)) {
    return el('p', { class: 'muted ta-c pad-y', text: opts.empty || tr('Nothing to show yet.') });
  }

  const H = opts.height || 210, TOP = 12, FOOT = 24, LEFT = 44, RIGHT = 10;
  const floor = Math.min(0, ...data.map((r) => Math.min(r.value, r.before || 0)));
  const peak = Math.max(1, ...data.map((r) => Math.max(r.value, r.before || 0)));
  const step = stepFor(peak - floor, 3);
  const hi = Math.ceil(peak / step) * step;
  const lo = Math.floor(floor / step) * step;

  const tip = el('div', { class: 'trend__tip', style: 'display:none' });
  const plot = el('div', { class: 'trend__plot', style: `height:${H}px`, tabindex: '0', role: 'img',
                           'aria-label': opts.label || tr('Trend') });
  let at = -1;
  let geo = null;

  function draw(W) {
    const x = (i) => LEFT + (i / (data.length - 1)) * (W - LEFT - RIGHT);
    const y = (v) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - FOOT);
    geo = { W, x, y };
    const box = svg('svg', { class: 'trend__svg', width: W, height: H, viewBox: `0 0 ${W} ${H}`,
                             'aria-hidden': 'true' });
    for (let v = lo; v <= hi + step / 2; v += step) {
      box.appendChild(svg('line', { class: v === 0 ? 'trend__base' : 'trend__grid',
                                    x1: LEFT, x2: W - RIGHT, y1: y(v), y2: y(v) }));
      const t = svg('text', { class: 'trend__tick', x: LEFT - 8, y: y(v) + 4, 'text-anchor': 'end' });
      t.textContent = short(v);
      box.appendChild(t);
    }
    const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor((W - LEFT) / 62))));
    data.forEach((r, i) => {
      if ((data.length - 1 - i) % every) return;
      const t = svg('text', { class: 'trend__tick', x: x(i), y: H - 6,
                              'text-anchor': i === data.length - 1 ? 'end' : 'middle' });
      t.textContent = r.label;
      box.appendChild(t);
    });
    const line = (pick) => data.map((r, i) => `${x(i).toFixed(1)},${y(pick(r)).toFixed(1)}`).join(' L');
    if (both) box.appendChild(svg('path', { class: 'trend__before', d: 'M' + line((r) => r.before || 0) }));
    const mine = line((r) => r.value);
    box.appendChild(svg('path', { class: 'trend__area',
                                  d: `M${x(0)},${y(Math.max(0, lo))} L${mine} L${x(data.length - 1)},${y(Math.max(0, lo))} Z` }));
    box.appendChild(svg('path', { class: 'trend__line', d: 'M' + mine }));
    const cross = svg('line', { class: 'trend__cross', y1: TOP, y2: H - FOOT, x1: 0, x2: 0 });
    const dot = svg('circle', { class: 'trend__dot', r: 5, cx: x(data.length - 1), cy: y(data[data.length - 1].value) });
    box.append(cross, dot);
    geo.cross = cross; geo.dot = dot;
    plot.querySelector('svg')?.remove();
    plot.prepend(box);
    show(at);
  }

  function show(i) {
    at = i;
    if (!geo) return;
    const on = i >= 0;
    const k = on ? i : data.length - 1;
    geo.dot.setAttribute('cx', geo.x(k));
    geo.dot.setAttribute('cy', geo.y(data[k].value));
    geo.cross.style.display = on ? '' : 'none';
    tip.style.display = on ? '' : 'none';
    if (!on) return;
    geo.cross.setAttribute('x1', geo.x(k));
    geo.cross.setAttribute('x2', geo.x(k));
    tip.replaceChildren(...[
      el('b', { text: data[k].tip }),
      el('span', { text: money(data[k].value) }),
      data[k].before === null ? null
        : el('span', { class: 'trend__was', text: `${opts.before || tr('Before')}: ${money(data[k].before)}` })
    ].filter(Boolean));
    const half = tip.offsetWidth / 2;
    tip.style.left = Math.max(half, Math.min(geo.W - half, geo.x(k))) + 'px';
  }

  const nearest = (ev) => {
    if (!geo) return;
    const px = ev.clientX - plot.getBoundingClientRect().left;
    const i = Math.round(((px - LEFT) / (geo.W - LEFT - RIGHT)) * (data.length - 1));
    show(Math.max(0, Math.min(data.length - 1, i)));
  };
  plot.addEventListener('pointermove', nearest);
  plot.addEventListener('pointerdown', nearest);
  plot.addEventListener('pointerleave', () => show(-1));
  plot.addEventListener('blur', () => show(-1));
  plot.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    const from = at < 0 ? data.length : at;
    show(Math.max(0, Math.min(data.length - 1, from + (ev.key === 'ArrowLeft' ? -1 : 1))));
  });
  plot.appendChild(tip);

  if (typeof ResizeObserver === 'function') {
    let last = 0;
    new ResizeObserver((entries) => {
      const W = Math.round(entries[0].contentRect.width);
      if (W > 80 && W !== last) { last = W; draw(W); }
    }).observe(plot);
  } else setTimeout(() => draw(plot.clientWidth || 600), 0);

  return el('div', { class: 'trend' }, [
    both ? el('div', { class: 'trend__key' }, [
      el('span', {}, [el('i', { class: 'trend__swatch' }), opts.now || tr('This period')]),
      el('span', {}, [el('i', { class: 'trend__swatch trend__swatch--was' }), opts.before || tr('Before')])
    ]) : null,
    plot
  ].filter(Boolean));
}

/**
 * One whole in its parts, as a single thin bar with the parts named under it.
 */
export function splitBar(parts, opts = {}) {
  const list = withTone(parts);
  if (!list.length) return null;
  const total = list.reduce((a, r) => a + Number(r.value), 0);
  const tone = (i) => (opts.kinds ? `tone-${list[i].tone}` : `props__fill--${i * 2 + 1}`);
  const say = (v) => (opts.format ? opts.format(v) : String(v));
  return el('div', { class: 'split' }, [
    el('div', { class: 'split__bar' }, list.map((r, i) => el('span', {
      class: tone(i), style: `flex:${Number(r.value) / total} 1 0`, title: `${r.label}: ${say(r.value)}`
    }))),
    el('div', { class: 'split__key' }, list.map((r, i) => el('span', {}, [
      el('i', { class: `split__dot ${tone(i)}` }),
      el('b', { text: opts.kinds ? Math.round((Number(r.value) / total) * 100) + '%' : say(r.value) }), ' ' + r.label
    ])))
  ]);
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
                        text: againstLabel ? tr('level with {p}', { p: againstLabel }) : tr('no change') });
  }
  const good = d.kind === 'up' ? !goodDown : goodDown;
  return el('span', { class: `delta delta--${good ? 'good' : 'bad'}` }, [
    el('span', { class: 'delta__arrow', text: d.kind === 'up' ? '\u25B2' : '\u25BC' }),
    /* Past ten times over, a percentage is a row of digits nobody reads. */
    el('span', { text: d.kind === 'up' && d.pct >= 900 ? `${Math.round(d.pct / 100) + 1}\u00D7`
      : `${d.pct < 10 ? d.pct.toFixed(1) : Math.round(d.pct)}%` }),
    againstLabel ? el('span', { class: 'delta__vs',
                                text: tr('vs {p}', { p: againstLabel }) }) : null
  ]);
}

/**
 * One whole as a ring, with what it comes to in the middle and every part
 * named beside it. A single part makes a ring that says nothing, so then it
 * is drawn as a plain row.
 */
export function ringChart(parts, opts = {}) {
  const list = withTone(parts);
  if (list.length < 2) return propBars(list, opts);
  const total = list.reduce((a, r) => a + Number(r.value), 0);
  const R = 52, ROUND = 2 * Math.PI * R, GAP = 2;
  const box = svg('svg', { class: 'ring__svg', viewBox: '0 0 130 130', role: 'img',
                           'aria-label': opts.label || tr('Trend') });
  let from = 0;
  list.forEach((r, i) => {
    const long = (Number(r.value) / total) * ROUND;
    const arc = svg('circle', {
      class: `ring__arc tone-${r.tone}`, cx: 65, cy: 65, r: R,
      'stroke-dasharray': `${Math.max(1, long - GAP).toFixed(2)} ${ROUND.toFixed(2)}`,
      'stroke-dashoffset': (-from).toFixed(2), transform: 'rotate(-90 65 65)'
    });
    const says = svg('title', {});
    says.textContent = `${r.label}: ${money(r.value)}`;
    arc.appendChild(says);
    box.appendChild(arc);
    from += long;
  });
  return el('div', { class: 'ring' }, [
    el('div', { class: 'ring__plot' }, [box, el('div', { class: 'ring__mid' }, [
      el('b', { text: '\u20B9' + short(total) }), el('span', { text: opts.middle || tr('Total') })])]),
    el('div', { class: 'ring__key' }, list.map((r, i) => el('div', { class: 'ring__row' }, [
      el('i', { class: `dot tone-${r.tone}` }),
      el('span', { class: 'ring__name', text: r.label }),
      el('b', { text: money(r.value) }),
      el('span', { class: 'ring__pct', text: Math.round((Number(r.value) / total) * 100) + '%' })
    ])))
  ]);
}

/**
 * The week as a grid, a row for each day and a column for each hour. The
 * darker the square, the more bills. Only the hours the shop sells in.
 */
export function rushGrid(rush, opts = {}) {
  const rows = rush || [];
  const sum = (a) => a.reduce((x, y) => x + (Number(y) || 0), 0);
  const total = rows.reduce((a, r) => a + sum(r), 0);
  if (!total) return el('p', { class: 'muted ta-c pad-y', text: opts.empty || tr('Nothing sold yet.') });
  const used = Array.from({ length: 24 }, (_, h) => rows.some((r) => Number(r[h]) > 0));
  const first = used.indexOf(true), last = used.lastIndexOf(true);
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const top = Math.max(...rows.map((r) => Math.max(...r)));
  const days = [tr('Mon'), tr('Tue'), tr('Wed'), tr('Thu'), tr('Fri'), tr('Sat'), tr('Sun')];
  const clock = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
  let best = [0, 0];
  rows.forEach((r, d) => r.forEach((v, h) => { if (v > rows[best[0]][best[1]]) best = [d, h]; }));

  const grid = el('div', { class: 'rush', role: 'img',
    'aria-label': tr('Most bills: {d}, {h}', { d: days[best[0]], h: clock(best[1]) }),
    style: `grid-template-columns:auto repeat(${hours.length},minmax(0,1fr))` });
  rows.forEach((r, d) => {
    grid.appendChild(el('span', { class: 'rush__day', text: days[d] }));
    hours.forEach((h) => {
      const v = Number(r[h]) || 0;
      grid.appendChild(el('span', { class: 'rush__cell' + (v ? '' : ' is-none'),
        style: v ? `--much:${Math.round(18 + (v / top) * 82)}%` : null,
        title: `${days[d]}, ${clock(h)}: ${tr('{n} bills', { n: v })}` }));
    });
  });
  grid.appendChild(el('span', {}));
  const every = Math.max(1, Math.ceil(hours.length / 6));
  hours.forEach((h, i) => grid.appendChild(el('span', { class: 'rush__hour', text: i % every ? '' : clock(h) })));
  return el('div', {}, [grid, el('p', { class: 'hours__note muted',
    text: tr('Most bills: {d}, {h}', { d: days[best[0]], h: clock(best[1]) }) })]);
}

/** A few columns side by side with the figure on top of each. */
export function stepBars(items, opts = {}) {
  const list = items || [];
  const top = Math.max(...list.map((r) => Number(r.value) || 0));
  if (!(top > 0)) return el('p', { class: 'muted ta-c pad-y', text: opts.empty || tr('Nothing to show yet.') });
  return el('div', { class: 'steps' }, list.map((r) => el('div', { class: 'steps__col' }, [
    el('span', { class: 'steps__n', text: Number(r.value) ? '\u20B9' + short(r.value) : '0' }),
    el('span', { class: `steps__bar steps__bar--${r.tone || 'ok'}`, title: `${r.label}: ${money(r.value)}`,
                 style: `height:${Number(r.value) ? Math.max(4, (Number(r.value) / top) * 92) : 0}px` }),
    el('span', { class: 'steps__label', text: r.label })
  ])));
}
