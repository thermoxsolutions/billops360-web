/**
 * Where a customer's parcel is.
 *
 * The owner marks each step on the dispatch desk - packed, given to a
 * courier with its number, reached a town, out for delivery, delivered -
 * and the customer reads it on the website's tracking page. It lives in
 * an object of its own, away from every shop's books.
 *
 * Little is kept about the customer: a first name, the town, the PIN
 * code and the last four digits of the mobile, which is what they type
 * to open the page. No address and no full number.
 *
 * Amazon's orders are the exception: they come in from Amazon's own order
 * report, and the address and number are needed to write the label. Only
 * the desk sees them, the tracking page does not know these orders at
 * all, and both are wiped a month after delivery, as Amazon asks.
 */
const STEPS = ['packed', 'sent', 'place', 'out', 'fail', 'done', 'back'];
const DAY = 86400000;

function text(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function refOf(v) { const r = text(v, 24).toUpperCase().replace(/\s/g, ''); return /^[A-Z0-9][A-Z0-9/_-]{1,23}$/.test(r) ? r : ''; }
function link(v) { const u = String(v || '').trim(); return u.length < 400 && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : ''; }
function when(v, now) { const t = Number(v); return Number.isFinite(t) && t > now - 400 * DAY && t <= now + 60000 ? Math.floor(t) : now; }
function token() {
  const a = new Uint8Array(12); crypto.getRandomValues(a);
  return Array.from(a, (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
}
async function hash(v) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tx-desk:' + v));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export class ParcelBook {
  constructor(sql) {
    this.sql = sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS parcel (ref TEXT PRIMARY KEY, k TEXT NOT NULL, name TEXT, city TEXT, pin TEXT, last4 TEXT,
      items TEXT, placed INTEGER, courier TEXT, awb TEXT, url TEXT, changed INTEGER)`);
    sql.exec('CREATE TABLE IF NOT EXISTS step (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, place TEXT, who TEXT)');
    sql.exec('CREATE INDEX IF NOT EXISTS step_ref ON step (ref, id)');
    sql.exec(`CREATE TABLE IF NOT EXISTS amazon (ref TEXT PRIMARY KEY, name TEXT, addr TEXT, phone TEXT, state TEXT, qty INTEGER, shipby INTEGER, came INTEGER)`);
    sql.exec('CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, val TEXT)');
    sql.exec('CREATE TABLE IF NOT EXISTS miss (ref TEXT, at INTEGER)');
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  one(q, ...a) { return this.all(q, ...a)[0] || null; }
  view(p, desk) {
    const steps = this.all('SELECT id, at, kind, place, who FROM step WHERE ref = ? ORDER BY id', p.ref);
    const seen = { ref: p.ref, name: p.name, city: p.city, pin: desk ? p.pin : String(p.pin || '').slice(0, 3), items: p.items, placed: p.placed,
      courier: p.courier, awb: p.awb, url: p.url, steps: steps.map((s) => ({ at: s.at, kind: s.kind, place: s.place || '' })) };
    if (desk) {
      seen.k = p.k; seen.changed = p.changed;
      const z = this.one('SELECT name, addr, phone, state, qty, shipby FROM amazon WHERE ref = ?', p.ref);
      if (z) seen.amazon = z;
    }
    return seen;
  }
  /* a month after delivery, or four months after it came in, the address goes */
  forget(now) {
    this.sql.exec(`UPDATE amazon SET name = '', addr = '', phone = '' WHERE addr <> '' AND (came < ? OR ref IN
      (SELECT ref FROM step WHERE kind IN ('done', 'back') GROUP BY ref HAVING MAX(at) < ?))`, now - 120 * DAY, now - 30 * DAY);
  }
  async owner(key) {
    const kept = this.one("SELECT val FROM setting WHERE key = 'desk'");
    return !!kept && typeof key === 'string' && key.length >= 24 && same(kept.val, await hash(key));
  }
  async call(ask, now = Date.now()) {
    const no = (code, message) => ({ ok: false, code, message });
    const a = ask && ask.a;

    if (a === 'see' || a === 'got') {
      const ref = refOf(ask.ref);
      const wrong = no('NOT_FOUND', 'We could not find that. Check the order number and the last 4 digits of your mobile.');
      if (!ref) return wrong;
      this.sql.exec('DELETE FROM miss WHERE at < ?', now - 3600000);
      if (this.one('SELECT COUNT(*) AS n FROM miss WHERE ref = ?', ref).n >= 8) return no('WAIT', 'Too many tries. Please wait an hour, or ask us on WhatsApp.');
      const p = this.one('SELECT * FROM parcel WHERE ref = ?', ref);
      const fits = p && !this.one('SELECT ref FROM amazon WHERE ref = ?', ref) && ((typeof ask.k === 'string' && ask.k.length > 8 && same(p.k, ask.k)) ||
        (/^\d{4}$/.test(String(ask.last4 || '')) && p.last4 === String(ask.last4)));
      if (!fits) { this.sql.exec('INSERT INTO miss (ref, at) VALUES (?, ?)', ref, now); return wrong; }
      if (a === 'got') {
        const kinds = this.all('SELECT kind FROM step WHERE ref = ? ORDER BY id', ref).map((s) => s.kind);
        if (kinds.includes('sent') && !['done', 'back'].includes(kinds[kinds.length - 1])) this.add(ref, 'done', '', now, 'customer');
      }
      return { ok: true, data: this.view(p, false) };
    }

    /* the first key given becomes the key; after that only it opens the desk */
    if (a === 'claim') {
      if (this.one("SELECT val FROM setting WHERE key = 'desk'")) return (await this.owner(ask.key)) ? { ok: true, data: {} } : no('FORBIDDEN', 'The desk already has a key.');
      if (typeof ask.key !== 'string' || !/^[\w-]{32,128}$/.test(ask.key)) return no('VALIDATION_ERROR', 'That key is too short.');
      this.sql.exec("INSERT INTO setting (key, val) VALUES ('desk', ?)", await hash(ask.key));
      return { ok: true, data: {} };
    }
    if (!(await this.owner(ask.key))) return no('FORBIDDEN', 'Only the owner can open the desk.');

    if (a === 'list') {
      this.forget(now);
      const rows = this.all('SELECT * FROM parcel ORDER BY changed DESC LIMIT 200');
      return { ok: true, data: rows.map((p) => this.view(p, true)) };
    }
    if (a === 'amazon') {
      const rows = Array.isArray(ask.orders) ? ask.orders.slice(0, 300) : [];
      let added = 0, known = 0;
      for (const o of rows) {
        const ref = o && refOf(o.ref);
        if (!ref || !/^\d{3}-\d{7}-\d{7}$/.test(ref)) continue;
        if (this.one('SELECT ref FROM parcel WHERE ref = ?', ref)) { known++; continue; }
        const name = text(o.name, 80), phone = text(o.phone, 20).replace(/[^\d+]/g, ''), placed = when(o.placed, now), by = Number(o.shipby);
        this.sql.exec('INSERT INTO parcel (ref, k, name, city, pin, last4, items, placed, courier, awb, url, changed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          ref, token(), name.split(' ')[0], text(o.city, 40), text(o.pin, 8).replace(/\D/g, '').slice(0, 6), '', text(o.items, 400), placed, '', '', '', now);
        this.sql.exec('INSERT OR REPLACE INTO amazon (ref, name, addr, phone, state, qty, shipby, came) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          ref, name, text(o.addr, 300), phone, text(o.state, 40), Math.max(1, Math.min(9999, Math.floor(Number(o.qty)) || 1)), Number.isFinite(by) && by > 0 ? Math.floor(by) : null, now);
        added++;
      }
      return { ok: true, data: { added, known } };
    }
    /* the customer answered: the right number or address */
    if (a === 'fix') {
      const ref = refOf(ask.ref), z = this.one('SELECT ref FROM amazon WHERE ref = ?', ref);
      if (!z) return no('NOT_FOUND', 'That is not an Amazon order.');
      const name = text(ask.name, 80), addr = text(ask.addr, 300), city = text(ask.city, 40);
      const pin = text(ask.pin, 8).replace(/\D/g, ''), phone = text(ask.phone, 20).replace(/\D/g, '').slice(-10);
      if (!name || !addr || !city) return no('VALIDATION_ERROR', 'Write the name, the address and the town.');
      if (!/^\d{6}$/.test(pin)) return no('VALIDATION_ERROR', 'The PIN code has 6 digits.');
      if (!/^[6-9]\d{9}$/.test(phone)) return no('VALIDATION_ERROR', 'The mobile number has 10 digits.');
      this.sql.exec('UPDATE amazon SET name = ?, addr = ?, phone = ?, state = ? WHERE ref = ?', name, addr, phone, text(ask.state, 40), ref);
      this.sql.exec('UPDATE parcel SET name = ?, city = ?, pin = ?, changed = ? WHERE ref = ?', name.split(' ')[0], city, pin, now, ref);
      return { ok: true, data: this.view(this.one('SELECT * FROM parcel WHERE ref = ?', ref), true) };
    }
    if (a === 'drop') {
      const ref = refOf(ask.ref);
      if (!this.one('SELECT ref FROM amazon WHERE ref = ?', ref)) return no('NOT_FOUND', 'That is not an Amazon order.');
      for (const t of ['parcel', 'step', 'amazon']) this.sql.exec(`DELETE FROM ${t} WHERE ref = ?`, ref);
      return { ok: true, data: null };
    }
    if (a === 'save') {
      const ref = refOf(ask.ref), kind = String(ask.step || '');
      if (!ref) return no('VALIDATION_ERROR', 'The order number is not right.');
      if (!STEPS.includes(kind)) return no('VALIDATION_ERROR', 'Choose a step.');
      const old = this.one('SELECT * FROM parcel WHERE ref = ?', ref);
      const last4 = text(ask.last4, 8).replace(/\D/g, '').slice(-4), pin = text(ask.pin, 8).replace(/\D/g, '').slice(0, 6);
      if (!old && last4.length !== 4) return no('VALIDATION_ERROR', 'The customer\u2019s mobile number is needed.');
      const awb = text(ask.awb, 40), courier = text(ask.courier, 40), place = text(ask.place, 60);
      if (kind === 'sent' && (!awb || !courier)) return no('VALIDATION_ERROR', 'Choose the courier and write the tracking number.');
      if (kind === 'place' && !place) return no('VALIDATION_ERROR', 'Write the town it has reached.');
      if (!['packed', 'sent'].includes(kind) && !(old && old.awb)) return no('VALIDATION_ERROR', 'Send it first, with its courier and tracking number.');
      if (!old) {
        this.sql.exec('INSERT INTO parcel (ref, k, name, city, pin, last4, items, placed, courier, awb, url, changed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          ref, token(), text(ask.name, 40).split(' ')[0], text(ask.city, 40), pin, last4, text(ask.items, 160), when(ask.placed, now), '', '', '', now);
      }
      if (kind === 'sent') this.sql.exec('UPDATE parcel SET courier = ?, awb = ?, url = ? WHERE ref = ?', courier, awb, link(ask.url), ref);
      const last = this.one('SELECT id, kind, place FROM step WHERE ref = ? ORDER BY id DESC LIMIT 1', ref);
      if (!last || last.kind !== kind || (kind === 'place' && last.place !== place)) this.add(ref, kind, kind === 'place' ? place : '', now, 'desk');
      return { ok: true, data: this.view(this.one('SELECT * FROM parcel WHERE ref = ?', ref), true) };
    }
    if (a === 'undo') {
      const ref = refOf(ask.ref), last = this.one('SELECT id, kind FROM step WHERE ref = ? ORDER BY id DESC LIMIT 1', ref);
      if (!last) return no('NOT_FOUND', 'There is nothing to take back.');
      this.sql.exec('DELETE FROM step WHERE id = ?', last.id);
      if (!this.one('SELECT id FROM step WHERE ref = ? LIMIT 1', ref) && !this.one('SELECT ref FROM amazon WHERE ref = ?', ref)) { this.sql.exec('DELETE FROM parcel WHERE ref = ?', ref); return { ok: true, data: null }; }
      if (last.kind === 'sent' && !this.one("SELECT id FROM step WHERE ref = ? AND kind = 'sent' LIMIT 1", ref)) this.sql.exec("UPDATE parcel SET courier = '', awb = '', url = '' WHERE ref = ?", ref);
      return { ok: true, data: this.view(this.one('SELECT * FROM parcel WHERE ref = ?', ref), true) };
    }
    return no('UNKNOWN_ACTION', 'That is not something the desk can do.');
  }
  add(ref, kind, place, at, who) {
    this.sql.exec('INSERT INTO step (ref, at, kind, place, who) VALUES (?, ?, ?, ?, ?)', ref, at, kind, place, who);
    this.sql.exec('UPDATE parcel SET changed = ? WHERE ref = ?', at, ref);
  }
}
