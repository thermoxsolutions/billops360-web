/*************************************************************************
 * TX360 - papers.js
 * -----------------------------------------------------------------------
 * One sheet of figures, on whatever paper is to hand.
 *
 * A report, a shift handover, a Z report and a customer's statement are
 * the same thing underneath: a heading, a few totals and a table or two.
 * They are described once here and then set for
 *
 *   a 2 inch or 3 inch roll   as characters, or drawn where the printer
 *                             has no letters for the language
 *   an A4 sheet               as pages, which are also the PDF
 *   Excel                     as a real .xlsx, with numbers in the cells
 *                             and not pictures of numbers
 *
 * It used to be an A4 web page handed to window.print() whatever the
 * paper was - thirteen columns shrunk onto a three inch roll - and inside
 * the Android app that call does nothing at all.
 *************************************************************************/

import { t as tr } from './i18n.js';
import { fmtDate } from './core.js';
import { setting, store } from './store.js';
import { COLUMNS, encodeLine, money as plainMoney } from './escpos-text.js';
import { setDensity, FEED } from './escpos.js';
import { sheet } from './receipt-canvas.js';

const NUMERIC = new Set(['money', 'int', 'qty', 'pct']);

/* ======================================================================
 * The sheet itself
 *
 *   { title, sub: [text], pairs: [{ label, value, type, strong }],
 *     tables: [{ title, cols: [{ label, type }], rows: [[raw]], total }],
 *     notes: [text] }
 * ==================================================================== */

export function shopName() {
  return setting('biz.name', '') || (store.tenant && store.tenant.business_name) || 'TX360';
}

/** A cell as it is read: money grouped the Indian way, dates as words. */
export function show(value, type) {
  if (value === '' || value === null || value === undefined) return '';
  if (type === 'money') return plainMoney(value);
  if (type === 'date') return fmtDate(value);
  if (type === 'pct') return `${Math.round(Number(value) * 100) / 100}%`;
  if (type === 'qty') return String(Math.round((Number(value) || 0) * 1000) / 1000);
  return String(value);
}

/** A figure off the screen, back to the number it stands for. */
function numberIn(text) {
  const m = /^(-?)\s*(?:\u20B9|Rs\.?)?\s*(-?)([\d,]+(?:\.\d+)?)$/.exec(String(text).trim());
  if (!m) return null;
  const n = Number(m[3].replace(/,/g, ''));
  return Number.isFinite(n) ? (m[1] || m[2] ? -n : n) : null;
}

const clean = (node) => String((node && node.textContent) || '').replace(/\s+/g, ' ').trim();

/**
 * Read a sheet off something already on the screen.
 *
 * The dialogs that show a statement or a handover are made of the same
 * few pieces - totals in tiles, a table, a line of label and figure - so
 * they do not each need describing a second time to be printed.
 */
export function fromNode(node, title) {
  const doc = { title, sub: [], pairs: [], tables: [], notes: [] };
  const seen = new Set();
  const put = (label, value, strong) => {
    if (!label || value === '') return;
    const n = numberIn(value);
    const isMoney = n !== null && /\u20B9|Rs/.test(value);
    doc.pairs.push({ label, value: n === null ? value : n, strong,
                     type: isMoney ? 'money' : n === null ? 'text' : 'qty' });
  };
  let heading = '';
  const walk = (at) => {
    for (const child of at.children || []) {
      if (seen.has(child)) continue;
      seen.add(child);
      const cls = child.classList || { contains: () => false };
      const tag = (child.tagName || '').toUpperCase();
      if (/^(BUTTON|INPUT|SELECT|TEXTAREA|SVG|CANVAS|SCRIPT)$/.test(tag)
          || cls.contains('btn-row') || cls.contains('tabs') || cls.contains('empty')) continue;
      if (cls.contains('stat') || cls.contains('mini')) {
        put(clean(child.children[0]), clean(child.children[1]));
        continue;
      }
      if (tag === 'TABLE') { readTable(child, heading); heading = ''; continue; }
      if (cls.contains('total-row')
          || (cls.contains('row') && child.children.length === 2
              && [...child.children].every((c) => !c.children.length))) {
        put(clean(child.children[0]), clean(child.children[1]),
            cls.contains('total-row--grand') || !!child.querySelector('strong'));
        continue;
      }
      if (/^H[1-6]$/.test(tag) || cls.contains('card__title')) {
        const words = clean(child);
        if (words && words !== title) heading = words;
        if (heading && !doc.sub.length && !doc.pairs.length && !doc.tables.length) {
          doc.sub.push(heading); heading = '';
        }
        continue;
      }
      if (!child.children.length) {
        const words = clean(child);
        if (words) (doc.tables.length || doc.pairs.length ? doc.notes : doc.sub).push(words);
        continue;
      }
      walk(child);
    }
  };
  function readTable(node_, name) {
    const heads = [...node_.querySelectorAll('thead th')].map(clean);
    const rows = [...node_.querySelectorAll('tbody tr')]
      .map((r) => [...r.children].map((c) => clean(c)))
      .filter((r) => r.length === heads.length);
    if (!heads.length || !rows.length) return;
    const cols = heads.map((label, i) => {
      const cells = rows.map((r) => r[i]).filter((v) => v && v !== '\u2014');
      const figures = cells.length && cells.every((v) => numberIn(v) !== null);
      return { label, type: !figures ? 'text'
        : cells.some((v) => /\u20B9|Rs|\.\d\d$/.test(v)) ? 'money' : 'qty' };
    });
    doc.tables.push({
      title: name || '', cols, total: null,
      rows: rows.map((r) => r.map((v, i) => (NUMERIC.has(cols[i].type)
        ? (numberIn(v) === null ? '' : numberIn(v)) : (v === '\u2014' ? '' : v))))
    });
  }
  walk(node);
  return doc;
}

/* The figure a row is about, which goes on the right of its first line. */
export function leadColumn(cols) {
  const money = cols.map((c, i) => [c, i]).filter(([c]) => c.type === 'money');
  if (!money.length) return cols.length > 1 && NUMERIC.has(cols[cols.length - 1].type)
    ? cols.length - 1 : -1;
  const named = money.filter(([c]) => /^(net|total|amount|revenue|balance|value|outstanding|collected)/i
    .test(c.key || '') || /^(net|total|amount|revenue|balance)/i.test(c.label));
  return (named.length ? named[named.length - 1] : money[money.length - 1])[1];
}

/* ======================================================================
 * A roll, as characters
 * ==================================================================== */

/** Lines of text for a roll this many characters wide. */
export function rollLines(doc, cols) {
  const out = [];
  const push = (text, how) => out.push({ text, how: how || '' });
  const wrap = (text, width) => {
    const lines = [];
    let line = '';
    for (const word of String(text).split(/\s+/).filter(Boolean)) {
      let w = word;
      if (line && (line + ' ' + w).length <= width) { line += ' ' + w; continue; }
      if (line) lines.push(line);
      while (w.length > width) { lines.push(w.slice(0, width)); w = w.slice(width); }
      line = w;
    }
    if (line) lines.push(line);
    return lines;
  };
  const pair = (left, right) => {
    const r = String(right);
    const room = cols - r.length - 1;
    const parts = wrap(left, Math.max(8, room));
    const first = parts.shift() || '';
    return [first + ' '.repeat(Math.max(1, cols - first.length - r.length)) + r, ...parts];
  };

  for (const l of wrap(shopName(), Math.floor(cols / 2))) push(l, 'big');
  for (const l of wrap(doc.title, cols)) push(l, 'mid');
  for (const s of doc.sub || []) for (const l of wrap(s, cols)) push(l, 'center');
  push('='.repeat(cols));
  for (const p of doc.pairs || []) {
    for (const l of pair(p.label, show(p.value, p.type))) push(l, p.strong ? 'bold' : '');
  }

  for (const table of doc.tables || []) {
    if ((doc.pairs || []).length || table !== doc.tables[0]) push('-'.repeat(cols));
    if (table.title) push(table.title, 'bold');
    const head = table.cols;
    const body = table.rows.map((r) => r.map((v, i) => show(v, head[i].type)));
    const total = table.total ? table.total.map((v, i) => show(v, head[i].type)) : null;

    /* As columns, when they fit without cutting anything short. */
    const widths = head.map((c, i) => Math.max(c.label.length,
      ...body.map((r) => r[i].length), total ? total[i].length : 0));
    const need = widths.reduce((a, b) => a + b, 0) + widths.length - 1;
    if (need <= cols) {
      widths[0] += cols - need;
      const set = (cells) => cells.map((v, i) => (NUMERIC.has(head[i].type)
        ? v.padStart(widths[i]) : v.padEnd(widths[i]))).join(' ');
      push(set(head.map((c) => c.label)), 'bold');
      push('-'.repeat(cols));
      for (const r of body) push(set(r));
      if (total) { push('-'.repeat(cols)); push(set(total), 'bold'); }
      continue;
    }

    /* Otherwise a row at a time: what it is and what it came to on one
       line, the rest of it underneath. Every figure is there and every
       one can be read, which thirteen columns on three inches cannot be. */
    const lead = leadColumn(head);
    const row = (cells, raw, bold) => {
      for (const l of pair(cells[0] || '\u2014', lead > 0 ? cells[lead] : '')) push(l, 'bold');
      const rest = [];
      cells.forEach((v, i) => {
        if (i === 0 || i === lead || v === '') return;
        if (NUMERIC.has(head[i].type) && !Number(raw[i])) return;       /* nothing to say */
        rest.push(`${head[i].label} ${v}`);
      });
      let line = '';
      for (const bit of rest) {
        const next = line ? line + ', ' + bit : bit;
        if (next.length <= cols - 1) { line = next; continue; }
        if (line) push(' ' + line + ',', bold ? 'bold' : '');
        const pieces = wrap(bit, cols - 1);
        for (const piece of pieces.slice(0, -1)) push(' ' + piece);
        line = pieces[pieces.length - 1] || '';
      }
      if (line) push(' ' + line);
    };
    push(pair(head[0].label, lead > 0 ? head[lead].label : '')[0]);
    push('-'.repeat(cols));
    body.forEach((cells, i) => row(cells, table.rows[i]));
    if (total) { push('-'.repeat(cols)); row([total[0] || tr('Total'), ...total.slice(1)], table.total, true); }
  }
  if ((doc.notes || []).length) {
    push('-'.repeat(cols));
    for (const n of doc.notes) for (const l of wrap(n, cols)) push(l);
  }
  push('='.repeat(cols));
  push(tr('Printed {time}', { time: stampNow() }), 'center');
  return out;
}

export function stampNow() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const h = d.getHours() % 12 || 12;
  return `${fmtDate(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`)}, `
    + `${h}:${p(d.getMinutes())} ${d.getHours() < 12 ? 'am' : 'pm'}`;
}

/** Those lines as printer commands, or null if it has no letters for them. */
export function rollBytes(doc, size, opts = {}) {
  const cols = COLUMNS[size] || COLUMNS['80mm'];
  const ESC = 0x1b, GS = 0x1d;
  const bytes = [ESC, 0x40, ESC, 0x74, 0x00, ...setDensity(opts.density)];
  for (const { text, how } of rollLines(doc, cols)) {
    const enc = encodeLine(text);
    if (enc === null) return null;
    const centred = how === 'big' || how === 'mid' || how === 'center';
    bytes.push(ESC, 0x61, centred ? 1 : 0);
    bytes.push(GS, 0x21, how === 'big' ? 0x11 : how === 'mid' ? 0x01 : 0x00);
    bytes.push(ESC, 0x45, how && how !== 'center' ? 1 : 0);
    bytes.push(...enc, 0x0a);
  }
  bytes.push(ESC, 0x45, 0, ESC, 0x61, 0, GS, 0x21, 0, ESC, 0x64,
             opts.feedLines === undefined ? FEED : opts.feedLines);
  if (opts.cut !== false) bytes.push(GS, 0x56, 0x42, 0x00);
  return new Uint8Array(bytes);
}

/** The same sheet drawn, for Hindi and for printers that take a picture. */
export function rollCanvas(doc, size) {
  const narrow = size === '58mm';
  const p = sheet(narrow ? 384 : 576);
  const S = narrow ? { big: 32, mid: 25, base: 20, small: 18 }
                   : { big: 38, mid: 29, base: 23, small: 20 };
  p.text(shopName(), { size: S.big, weight: '700', align: 'center' });
  p.text(doc.title, { size: S.mid, weight: '700', align: 'center' });
  for (const s of doc.sub || []) p.text(s, { size: S.small, align: 'center' });
  p.rule();
  for (const one of doc.pairs || []) {
    p.row(one.label, show(one.value, one.type), { size: S.base, weight: one.strong ? '700' : '500' });
  }
  for (const table of doc.tables || []) {
    if ((doc.pairs || []).length || table !== doc.tables[0]) p.rule();
    if (table.title) p.text(table.title, { size: S.base, weight: '700' });
    const head = table.cols;
    const lead = leadColumn(head);
    p.row(head[0].label, lead > 0 ? head[lead].label : '', { size: S.small });
    p.rule();
    const row = (raw) => {
      const cells = raw.map((v, i) => show(v, head[i].type));
      p.row(cells[0] || '\u2014', lead > 0 ? cells[lead] : '', { size: S.base, weight: '700' });
      const rest = cells.map((v, i) => (i === 0 || i === lead || v === ''
        || (NUMERIC.has(head[i].type) && !Number(raw[i])) ? '' : `${head[i].label} ${v}`)).filter(Boolean);
      if (rest.length) p.text(rest.join(', '), { size: S.small, indent: 10 });
    };
    table.rows.forEach(row);
    if (table.total) { p.rule(); row([table.total[0] || tr('Total'), ...table.total.slice(1)]); }
  }
  if ((doc.notes || []).length) { p.rule(); for (const n of doc.notes) p.text(n, { size: S.small }); }
  p.rule();
  p.text(tr('Printed {time}', { time: stampNow() }), { size: S.small, align: 'center' });
  return p.finish ? p.finish() : p.canvas;
}

/* ======================================================================
 * A4, as pages
 * ==================================================================== */

const FACE = '"Inter", "Noto Sans", "Noto Sans Devanagari", system-ui, sans-serif';

export function a4Pages(doc) {
  const probe = document.createElement('canvas').getContext('2d');
  const font = (size, weight = 400) => `${weight} ${size}px ${FACE}`;
  const measure = (text, size, weight) => {
    probe.font = font(size, weight);
    return probe.measureText(String(text)).width;
  };
  const CELL = 21, PADX = 12;
  const plan = (doc.tables || []).map((table) => {
    const body = table.rows.map((r) => r.map((v, i) => show(v, table.cols[i].type)));
    const total = table.total ? table.total.map((v, i) => show(v, table.cols[i].type)) : null;
    if (total && !total[0]) total[0] = tr('Total');
    const natural = table.cols.map((c, i) => Math.max(
      measure(c.label, CELL - 2, 700),
      ...body.slice(0, 400).map((r) => measure(r[i], CELL)),
      total ? measure(total[i], CELL, 700) : 0) + PADX * 2);
    return { table, body, total, natural, wide: natural.reduce((a, b) => a + b, 0) };
  });
  const widest = Math.max(0, ...plan.map((t) => t.wide));
  const landscape = widest > 1240 - 140;
  const W = landscape ? 1754 : 1240;
  const H = landscape ? 1240 : 1754;
  const M = 70;
  const pages = [];
  let ctx, y;

  function newPage() {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'middle';
    pages.push({ canvas, ctx });
    y = M;
  }
  const words = (text, size, weight, room) => {
    const lines = [];
    let line = '';
    for (const word of String(text).split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (!line || measure(next, size, weight) <= room) line = next;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
    return lines;
  };
  const put = (text, x, at, { size = CELL, weight = 400, colour = '#1a2420', align = 'left' } = {}) => {
    ctx.font = font(size, weight);
    ctx.fillStyle = colour;
    const w = ctx.measureText(text).width;
    ctx.fillText(text, align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, at);
  };

  newPage();
  put(shopName(), M, y + 18, { size: 36, weight: 700 });
  const where = [setting('biz.address', ''), setting('biz.gstin', '') ? 'GSTIN ' + setting('biz.gstin', '') : '']
    .filter(Boolean).join('   ');
  if (where) put(where.slice(0, 110), M, y + 54, { size: 19, colour: '#5b6b63' });
  put(doc.title, W - M, y + 18, { size: 28, weight: 700, align: 'right', colour: '#14764f' });
  put((doc.sub || []).join('  \u00B7  ').slice(0, 90), W - M, y + 54,
      { size: 19, align: 'right', colour: '#5b6b63' });
  y += 84;
  ctx.fillStyle = '#14764f'; ctx.fillRect(M, y, W - M * 2, 4);
  y += 28;

  /* The totals, four across. */
  const pairs = doc.pairs || [];
  if (pairs.length) {
    const across = landscape ? 6 : 4;
    const w = (W - M * 2 - (across - 1) * 14) / across;
    pairs.forEach((p, i) => {
      const col = i % across;
      if (col === 0 && i > 0) y += 92;
      if (col === 0 && y + 90 > H - M - 40) newPage();
      const x = M + col * (w + 14);
      ctx.fillStyle = p.strong ? '#e7f5ee' : '#f4f7f5';
      ctx.fillRect(x, y, w, 80);
      put(words(p.label, 17, 500, w - 24)[0], x + 12, y + 24, { size: 17, colour: '#5b6b63' });
      const v = (p.type === 'money' ? '\u20B9' : '') + show(p.value, p.type);
      put(v, x + 12, y + 54, { size: measure(v, 25, 700) > w - 24 ? 19 : 25, weight: 700 });
    });
    y += 92 + 12;
  }

  for (const { table, body, total, natural, wide } of plan) {
    const room = W - M * 2;
    /* What is over goes to the words, not the figures. */
    let widths = natural.slice();
    if (wide <= room) {
      const extra = (room - wide) / widths.length;
      widths = widths.map((w) => w + extra);
    } else {
      const texts = table.cols.map((c, i) => (NUMERIC.has(c.type) ? 0 : natural[i]));
      const spare = texts.reduce((a, b) => a + b, 0) || 1;
      widths = widths.map((w, i) => (texts[i]
        ? Math.max(90, w - (wide - room) * (texts[i] / spare)) : w));
      const now = widths.reduce((a, b) => a + b, 0);
      if (now > room) widths = widths.map((w) => w * (room / now));
    }
    const squeeze = Math.min(1, ...widths.map((w, i) =>
      (NUMERIC.has(table.cols[i].type) ? w / natural[i] : 1)));
    const size = Math.max(13, Math.floor(CELL * squeeze));

    const line = (cells, { weight = 400, fill = '', colour } = {}) => {
      const split = cells.map((v, i) => (NUMERIC.has(table.cols[i].type) ? [v]
        : words(v, size, weight, widths[i] - PADX * 2)));
      const high = Math.max(...split.map((l) => l.length)) * (size + 6) + 14;
      if (y + high > H - M - 36) { newPage(); header(); }
      if (fill) { ctx.fillStyle = fill; ctx.fillRect(M, y, room, high); }
      let x = M;
      split.forEach((lines, i) => {
        const right = NUMERIC.has(table.cols[i].type);
        lines.forEach((l, n) => put(l, right ? x + widths[i] - PADX : x + PADX,
          y + 7 + (size + 6) * (n + 0.5), { size, weight, colour, align: right ? 'right' : 'left' }));
        x += widths[i];
      });
      y += high;
      ctx.fillStyle = '#dfe7e3'; ctx.fillRect(M, y - 1, room, 1);
    };
    function header() {
      line(table.cols.map((c) => c.label), { weight: 700, fill: '#14764f', colour: '#ffffff' });
    }
    if (table.title) {
      if (y + 120 > H - M) newPage();
      put(table.title, M, y + 16, { size: 24, weight: 700 });
      y += 42;
    }
    header();
    body.forEach((r, i) => line(r, { fill: i % 2 ? '#f7faf8' : '' }));
    if (!body.length) line([tr('No data for this range.'), ...table.cols.slice(1).map(() => '')]);
    if (total) line(total, { weight: 700, fill: '#e7f5ee' });
    y += 26;
  }
  for (const n of doc.notes || []) {
    for (const l of words(n, 18, 400, W - M * 2)) {
      if (y + 30 > H - M - 30) newPage();
      put(l, M, y + 12, { size: 18, colour: '#5b6b63' });
      y += 28;
    }
  }
  pages.forEach((page, i) => {
    ctx = page.ctx;
    put(tr('Printed {time}', { time: stampNow() }), M, H - 42, { size: 16, colour: '#7b8a83' });
    put(tr('Page {n} of {total}', { n: i + 1, total: pages.length }), W - M, H - 42,
        { size: 16, colour: '#7b8a83', align: 'right' });
  });
  return pages.map((p) => p.canvas);
}

/* ======================================================================
 * PDF
 *
 * The pages above, one picture to a page. A PDF that sets its own type
 * needs a font inside it for every script a shop might use, which is
 * megabytes; this needs none, and the rupee sign and Hindi are always
 * right because the phone drew them.
 * ==================================================================== */

const latin = (text) => {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
};

export async function toPdf(doc) {
  const pages = a4Pages(doc);
  const parts = [];
  const at = [];
  let length = 0;
  const add = (chunk) => {
    const bytes = typeof chunk === 'string' ? latin(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (n, body) => { at[n] = length; add(`${n} 0 obj\n`); body(); add('\nendobj\n'); };

  add('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  object(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  object(2, () => add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`));
  for (let i = 0; i < pages.length; i++) {
    const canvas = pages[i];
    const wide = canvas.width > canvas.height;
    const w = wide ? 841.89 : 595.28, h = wide ? 595.28 : 841.89;
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.86));
    const jpeg = new Uint8Array(await blob.arrayBuffer());
    const n = 3 + i * 3;
    object(n, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] `
      + `/Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`));
    const draw = `q ${w} 0 0 ${h} 0 0 cm /P Do Q`;
    object(n + 1, () => add(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    object(n + 2, () => {
      add(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} `
        + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
      add(jpeg);
      add('\nendstream');
    });
  }
  const start = length;
  const count = 3 + pages.length * 3;
  add(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) add(`${String(at[n]).padStart(10, '0')} 00000 n \n`);
  add(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

/* ======================================================================
 * Excel
 * ==================================================================== */

export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const xml = (v) => String(v)
  /* Characters XML has no way to carry; one of them makes the file unreadable. */
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const columnName = (i) => {
  let name = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
};

/* 0 plain, 1 title, 2 column head, 3 money, 4 count, 5 bold, 6 bold money, 7 bold count, 8 quiet */
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##,##0.00"/></numFmts>
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="16"/><color rgb="FF14764F"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font>
<font><sz val="10"/><color rgb="FF5B6B63"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF14764F"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE7F5EE"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="3" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function toXlsx(doc) {
  const rows = [];
  const widths = [];
  const cell = (value, type, style) => ({ value, type, style });
  const add = (cells) => {
    rows.push(cells);
    cells.forEach((c, i) => {
      if (!c || c.style === 1 || c.style === 8) return;
      const size = c.value === '' || c.value === undefined || c.value === null ? 0
        : show(c.value, c.type).length + 3;
      widths[i] = Math.min(46, Math.max(widths[i] || 10, size));
    });
  };
  add([cell(shopName(), 'text', 1)]);
  add([cell(doc.title, 'text', 5)]);
  for (const s of doc.sub || []) add([cell(s, 'text', 8)]);
  add([]);
  for (const p of doc.pairs || []) {
    add([cell(p.label, 'text', p.strong ? 5 : 0),
         cell(p.value, p.type, p.strong ? (p.type === 'money' ? 6 : 7) : p.type === 'money' ? 3 : 4)]);
  }
  let headAt = 0;
  for (const table of doc.tables || []) {
    add([]);
    if (table.title) add([cell(table.title, 'text', 5)]);
    add(table.cols.map((c) => cell(c.label, 'text', 2)));
    if (!headAt) headAt = rows.length;
    for (const r of table.rows) {
      add(r.map((v, i) => cell(v, table.cols[i].type, table.cols[i].type === 'money' ? 3 : 0)));
    }
    if (table.total) {
      add(table.total.map((v, i) => cell(i === 0 && !v ? tr('Total') : v,
        i === 0 && !v ? 'text' : table.cols[i].type, table.cols[i].type === 'money' ? 6 : 7)));
    }
  }
  if ((doc.notes || []).length) add([]);
  for (const n of doc.notes || []) add([cell(n, 'text', 8)]);

  const body = rows.map((cells, r) => `<row r="${r + 1}">${cells.map((c, i) => {
    if (!c || c.value === '' || c.value === null || c.value === undefined) {
      return c && c.style ? `<c r="${columnName(i)}${r + 1}" s="${c.style}"/>` : '';
    }
    const ref = `r="${columnName(i)}${r + 1}" s="${c.style || 0}"`;
    if (NUMERIC.has(c.type) && Number.isFinite(Number(c.value))) {
      return `<c ${ref}><v>${Number(c.value)}</v></c>`;
    }
    return `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${xml(show(c.value, c.type))}</t></is></c>`;
  }).join('')}</row>`).join('');

  const name = xml(String(doc.title || 'Report').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Report');
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkg = 'http://schemas.openxmlformats.org/package/2006';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="${pkg}/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${XLSX}.main+xml"/>`
      + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', `${head}<Relationships xmlns="${pkg}/relationships">`
      + `<Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>`
      + `<sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${pkg}/relationships">`
      + `<Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/>`
      + `<Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ['xl/worksheets/sheet1.xml', `${head}<worksheet xmlns="${main}">`
      + (headAt ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headAt}" topLeftCell="A${headAt + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : '')
      + (widths.length ? `<cols>${widths.map((w, i) =>
          `<col min="${i + 1}" max="${i + 1}" width="${w || 12}" customWidth="1"/>`).join('')}</cols>` : '')
      + `<sheetData>${body}</sheetData></worksheet>`]
  ]);
}

/* A .xlsx is a zip. Stored, not squeezed: a year of sales is a few hundred
   kilobytes either way, and it needs nothing but arithmetic. */
const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files) {
  const parts = [];
  const central = [];
  let at = 0;
  const say = new TextEncoder();
  const u16 = (n) => [n & 0xff, (n >> 8) & 0xff];
  const u32 = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
  for (const [name, text] of files) {
    const data = say.encode(text);
    const file = say.encode(name);
    /* 0x0800: the name is UTF-8. 0x5a21: 1 January 2025, any date will do. */
    const meta = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x5a21),
                  ...u32(crc32(data)), ...u32(data.length), ...u32(data.length),
                  ...u16(file.length), ...u16(0)];
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4, ...meta]), file, data);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...meta, ...u16(0), ...u16(0),
                                 ...u16(0), ...u32(0), ...u32(at)]), file);
    at += 30 + file.length + data.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  return new Blob([...parts, ...central,
    new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(files.length),
                    ...u16(files.length), ...u32(size), ...u32(at), ...u16(0)])], { type: XLSX });
}

export default { fromNode, rollLines, rollBytes, rollCanvas, a4Pages, toPdf, toXlsx, show };
