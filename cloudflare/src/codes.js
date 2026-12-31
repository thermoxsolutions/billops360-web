/**
 * What is printed under a barcode, for every shop.
 *
 * The bars hold a number and nothing else. The name comes from two
 * places: the open databases that people all over the world fill in
 * (Open Food Facts and its sister for cosmetics), and the shops here,
 * who write the name once when they add an item. What a shop pays or
 * charges never comes here - only the maker's own number and what the
 * thing is called.
 *
 * One shop may be wrong, or joking. Its name is offered to the others as
 * something to check; HSN and GST are only passed on when two shops
 * agree.
 */
const DAY = 86400000;
const OPEN = 'https://world.openfoodfacts.org/api/v2/product/';

export function word(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u200b-\u200f\u2028\u2029<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

/* A maker's number: 8, 12, 13 or 14 digits whose last one adds up. The
   numbers a shop prints itself - loose rice, a weighing scale - start
   with 2 or 02 and mean something else next door. */
export function maker(v) {
  let c = String(v || '').replace(/\s/g, '');
  if (!/^(\d{8}|\d{12,14})$/.test(c)) return '';
  let sum = 0;
  for (let i = c.length - 2, w = 3; i >= 0; i--, w = 4 - w) sum += Number(c[i]) * w;
  if ((10 - (sum % 10)) % 10 !== Number(c[c.length - 1])) return '';
  if (c.length === 12) c = '0' + c;
  if (c.length === 14 && c[0] === '0') c = c.slice(1);
  if (c.length === 13 && /^(2|02|04|0000)/.test(c)) return '';
  if (c.length === 8 && /^[02]/.test(c)) return '';
  return c;
}

/* "PARLE-G ORIGINAL GLUCO BISCUITS" shouts from a bill; "Parle-G ..." does not */
function calm(t) {
  if (t.length < 5 || t !== t.toUpperCase() || !/[A-Z]{4}/.test(t)) return t;
  return t.toLowerCase().replace(/(^|[\s(/&-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

/* brand, name and size as one line, without saying anything twice */
export function fromOpen(p) {
  if (!p) return null;
  const brand = calm(word(String(p.brands || '').split(',')[0], 40));
  let name = calm(word(p.product_name_en || p.product_name || p.generic_name_en || '', 90));
  if (!name) return null;
  const flat = (s) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, '');
  if (brand && flat(name).indexOf(flat(brand)) < 0) name = brand + ' ' + name;
  const size = word(p.quantity, 20).replace(/(\d)\s*(g|gm|gms|kg|ml|l|ltr)\b\.?/i, (m, n, u) => n + ' ' + u.toLowerCase().replace(/^gms?$/, 'g').replace(/^ltr$/, 'l'));
  if (/\d/.test(size) && flat(name).indexOf(flat(size)) < 0) name += ' ' + size;
  return { name: word(name, 120), brand };
}

export class CodeBook {
  constructor(sql, get) {
    this.sql = sql;
    this.get = get;
    this.calls = [];
    sql.exec('CREATE TABLE IF NOT EXISTS said (code TEXT NOT NULL, shop TEXT NOT NULL, name TEXT, brand TEXT, unit TEXT, hsn TEXT, gst REAL, at INTEGER, PRIMARY KEY (code, shop))');
    sql.exec('CREATE TABLE IF NOT EXISTS open (code TEXT PRIMARY KEY, name TEXT, brand TEXT, at INTEGER)');
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }

  /* the shops' own words, the most common first */
  shops(code, but) {
    const rows = this.all('SELECT shop, name, brand, unit, hsn, gst FROM said WHERE code = ? ORDER BY at DESC LIMIT 60', code).filter((r) => r.shop !== but);
    if (!rows.length) return null;
    const top = (pick, need) => {
      const n = new Map();
      for (const r of rows) { const v = pick(r); if (v === '' || v === null || v === undefined) continue; const k = String(v).toLowerCase(); const x = n.get(k) || { v, n: 0 }; x.n++; n.set(k, x); }
      const best = [...n.values()].sort((a, b) => b.n - a.n)[0];
      return best && best.n >= need ? best : null;
    };
    const name = top((r) => r.name, 1);
    if (!name) return null;
    const val = (x) => (x ? x.v : '');
    const gst = top((r) => r.gst, 2);
    return { name: name.v, brand: val(top((r) => r.brand, 1)), unit: val(top((r) => r.unit, 1)), hsn_code: val(top((r) => r.hsn, 2)), gst_rate: gst ? gst.v : null, agree: name.n, from: 'shops' };
  }

  async find(raw, shop, now = Date.now()) {
    const code = maker(raw);
    if (!code) return { found: false, own: true };
    const said = this.shops(code, shop);
    if (said && said.agree >= 2) return { found: true, ...said };
    const open = await this.open(code, now);
    if (open && open.name) {
      return { found: true, name: open.name, brand: open.brand, unit: said ? said.unit : '', hsn_code: said ? said.hsn_code : '', gst_rate: said ? said.gst_rate : null, from: 'open' };
    }
    if (said) return { found: true, ...said };
    return { found: false, busy: !open };
  }

  /* the open database, asked once: what it knows is kept, and what it does not know is asked again after a week */
  async open(code, now) {
    const kept = this.all('SELECT name, brand, at FROM open WHERE code = ?', code)[0];
    if (kept && now - kept.at < (kept.name ? 180 : 7) * DAY) return kept;
    this.calls = this.calls.filter((t) => now - t < 60000);
    if (this.calls.length >= 60) return kept || null;
    this.calls.push(now);
    let got;
    try {
      const r = await this.get(OPEN + code + '.json?product_type=all&fields=product_name,product_name_en,generic_name_en,brands,quantity');
      if (r.status !== 200 && r.status !== 404) return kept || null;
      const body = await r.json().catch(() => null);
      if (r.status === 200 && !body) return kept || null;
      got = fromOpen(body && body.product) || { name: '', brand: '' };
    } catch (err) { return kept || null; }
    this.sql.exec('INSERT OR REPLACE INTO open (code, name, brand, at) VALUES (?, ?, ?, ?)', code, got.name, got.brand, now);
    return got;
  }

  /* a shop saved an item with a maker's number on it */
  learn(shop, p, now = Date.now()) {
    const code = maker(p && p.barcode), name = word(p && p.name, 120);
    if (!code || !shop || name.length < 3 || !/[a-z\u0900-\u0dff]{2}/i.test(name)) return false;
    const gst = p.gst_rate === '' || p.gst_rate === undefined || p.gst_rate === null ? NaN : Number(p.gst_rate);
    this.sql.exec('INSERT OR REPLACE INTO said (code, shop, name, brand, unit, hsn, gst, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      code, String(shop), name, word(p.brand, 40), word(p.unit, 12), String(p.hsn_code || '').replace(/\D/g, '').slice(0, 8), Number.isFinite(gst) && gst >= 0 && gst <= 40 ? gst : null, now);
    return true;
  }
}
