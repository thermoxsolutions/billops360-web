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
import { Repairs } from './repairs.js';

const STEPS = ['packed', 'sent', 'place', 'out', 'fail', 'done', 'back'];
const DAY = 86400000;
const STAGES = ['new', 'msg', 'ok', 'talk', 'quote', 'won', 'lost'];
const SAYS = { call: 'Please call me', price: 'Send me the price', later: 'I will buy later', no: 'Not interested' };
const PARTS = { morning: 'in the morning', noon: 'in the afternoon', evening: 'in the evening' };

function text(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function refOf(v) { const r = text(v, 24).toUpperCase().replace(/\s/g, ''); return /^[A-Z0-9][A-Z0-9/_-]{1,23}$/.test(r) ? r : ''; }
/* a person is a ten digit number, or an email when there is no number */
function who(v) { const t = text(v, 90).toLowerCase(); return /^p:[6-9]\d{9}$/.test(t) || /^e:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : ''; }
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

/* Amazon's "Sold, ship now" mail: number, last day to send, items */
export function readMail(v) {
  const t = String(v || '').replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\r?\n\s*/g, '\n');
  const ref = (t.match(/Order ID:?\s*(\d{3}-\d{7}-\d{7})/i) || [])[1];
  if (!ref) return null;
  const date = (name, late) => {
    const m = t.match(new RegExp(name + ':?\\s*(\\d{1,2})/(\\d{1,2})/(\\d{4})', 'i'));
    return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], late ? 18 : 0, late ? 29 : 0) : null;
  };
  const items = [], cut = (n) => (n.length > 90 ? n.slice(0, 90).replace(/\s+\S*$/, '') : n);
  let qty = 0, total = 0;
  const inr = (part, name) => Number(((part.match(new RegExp(name + ':?\\s*INR\\s*([\\d,.]+)', 'i')) || [])[1] || '').replace(/,/g, '')) || 0;
  for (const part of t.split(/(?:^|\n)Item:\s*/i).slice(1)) {
    const n = Number((part.match(/Quantity:\s*(\d+)/i) || [])[1]) || 1;
    total += inr(part, 'Price') + inr(part, 'Tax'); qty += n; items.push(n + ' x ' + cut(part.split('\n')[0].trim()));
  }
  if (!items.length) return null;
  return { ref, placed: date('Order date'), shipby: date('Ship by', true), items: items.join(', '), qty, total: Math.round(total * 100) / 100, pay: /cash on delivery|\bCOD\b/i.test(t) ? 'COD' : '' };
}

export class ParcelBook {
  constructor(sql) {
    this.sql = sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS parcel (ref TEXT PRIMARY KEY, k TEXT NOT NULL, name TEXT, city TEXT, pin TEXT, last4 TEXT,
      items TEXT, placed INTEGER, courier TEXT, awb TEXT, url TEXT, changed INTEGER)`);
    sql.exec('CREATE TABLE IF NOT EXISTS step (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, place TEXT, who TEXT)');
    sql.exec('CREATE INDEX IF NOT EXISTS step_ref ON step (ref, id)');
    sql.exec(`CREATE TABLE IF NOT EXISTS amazon (ref TEXT PRIMARY KEY, name TEXT, addr TEXT, phone TEXT, state TEXT, qty INTEGER, shipby INTEGER, came INTEGER)`);
    /* an order taken off the desk by hand does not come back by mail */
    sql.exec('CREATE TABLE IF NOT EXISTS gone (ref TEXT PRIMARY KEY, at INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, val TEXT)');
    sql.exec('CREATE TABLE IF NOT EXISTS miss (ref TEXT, at INTEGER)');
    /* people to call: what was decided, when to call next, and what was said */
    sql.exec('CREATE TABLE IF NOT EXISTS crm (id TEXT PRIMARY KEY, stage TEXT, due INTEGER, changed INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS said (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, at INTEGER, note TEXT)');
    sql.exec('CREATE TABLE IF NOT EXISTS person (id TEXT PRIMARY KEY, name TEXT, want TEXT, at INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS money (ref TEXT PRIMARY KEY, at INTEGER)');
    /* the one-tap answer: each person has a link of their own; an answer about a cart waits here until the desk has checked it */
    sql.exec('CREATE TABLE IF NOT EXISTS ask (id TEXT PRIMARY KEY, k TEXT NOT NULL)');
    sql.exec('CREATE INDEX IF NOT EXISTS ask_k ON ask (k)');
    sql.exec('CREATE TABLE IF NOT EXISTS cart (n INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT, t TEXT, say TEXT, part TEXT, at INTEGER)');
    this.repairs = new Repairs(this, { text, same, token, link });
    const crm = sql.exec('SELECT * FROM pragma_table_info(?)', 'crm').toArray().map((c) => c.name);
    if (!crm.includes('why')) sql.exec("ALTER TABLE crm ADD COLUMN why TEXT DEFAULT ''");
    if (!crm.includes('worth')) sql.exec('ALTER TABLE crm ADD COLUMN worth REAL');
    if (!crm.includes('said')) sql.exec("ALTER TABLE crm ADD COLUMN said TEXT DEFAULT ''");
    /* a lead written down by hand: where it came from, which model, which city */
    const own = sql.exec('SELECT * FROM pragma_table_info(?)', 'person').toArray().map((c) => c.name);
    for (const c of ['src', 'item', 'city']) if (!own.includes(c)) sql.exec(`ALTER TABLE person ADD COLUMN ${c} TEXT DEFAULT ''`);
    const has = sql.exec('SELECT * FROM pragma_table_info(?)', 'amazon').toArray().map((c) => c.name);
    if (!has.includes('pay')) sql.exec("ALTER TABLE amazon ADD COLUMN pay TEXT DEFAULT ''");
    if (!has.includes('total')) sql.exec('ALTER TABLE amazon ADD COLUMN total REAL');
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  one(q, ...a) { return this.all(q, ...a)[0] || null; }
  view(p, desk) {
    const steps = this.all('SELECT id, at, kind, place, who FROM step WHERE ref = ? ORDER BY id', p.ref);
    const seen = { ref: p.ref, name: p.name, city: p.city, pin: desk ? p.pin : String(p.pin || '').slice(0, 3), items: p.items, placed: p.placed,
      courier: p.courier, awb: p.awb, url: p.url, steps: steps.map((s) => ({ at: s.at, kind: s.kind, place: s.place || '' })) };
    if (desk) {
      seen.k = p.k; seen.changed = p.changed;
      const z = this.one('SELECT name, addr, phone, state, qty, shipby, pay, total FROM amazon WHERE ref = ?', p.ref);
      if (z) seen.amazon = z;
      const paid = this.one('SELECT at FROM money WHERE ref = ?', p.ref);
      if (paid) seen.got = paid.at;
    }
    return seen;
  }
  /* a month after delivery, or four months after it came in, the address goes */
  forget(now) {
    this.sql.exec(`UPDATE amazon SET name = '', addr = '', phone = '' WHERE addr <> '' AND (came < ? OR ref IN
      (SELECT ref FROM step WHERE kind IN ('done', 'back') GROUP BY ref HAVING MAX(at) < ?))`, now - 120 * DAY, now - 30 * DAY);
  }
  /* where a person stands; what they answered and what it is worth stay unless something newer is said */
  mark(id, stage, due, now, more) {
    const old = this.one('SELECT worth, said FROM crm WHERE id = ?', id) || {};
    this.sql.exec('INSERT OR REPLACE INTO crm (id, stage, due, changed, why, worth, said) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id, stage, due, now, more.why || '', more.worth === undefined ? (old.worth || null) : more.worth, more.said === undefined ? (old.said || '') : more.said);
  }
  /* what an answer does to the person who gave it */
  heard(id, say, part, now) {
    const was = (this.one('SELECT stage FROM crm WHERE id = ?', id) || {}).stage;
    const stage = was === 'won' ? 'won' : say === 'no' ? 'lost' : say === 'later' ? 'talk' : was === 'quote' || was === 'talk' ? was : 'ok';
    this.mark(id, stage, stage === 'won' || stage === 'lost' ? null : say === 'later' ? now + 7 * DAY : now, now, { why: stage === 'lost' ? 'Not interested' : '', said: say });
    this.sql.exec('INSERT INTO said (id, at, note) VALUES (?, ?, ?)', id, now, 'Answered: ' + SAYS[say] + (say === 'call' && PARTS[part] ? ' ' + PARTS[part] : ''));
  }
  set(key, val) { this.sql.exec('INSERT OR REPLACE INTO setting (key, val) VALUES (?, ?)', key, String(val)); }
  get(key) { const x = this.one('SELECT val FROM setting WHERE key = ?', key); return x ? x.val : ''; }
  /* one Amazon order: new, or something more about one we have */
  take(o, now) {
    const ref = refOf(o && o.ref);
    if (!/^\d{3}-\d{7}-\d{7}$/.test(ref)) return '';
    const name = text(o.name, 80), addr = text(o.addr, 300), phone = text(o.phone, 20).replace(/[^\d+]/g, ''), by = Number(o.shipby), shipby = by > 0 ? Math.floor(by) : null;
    const pin = text(o.pin, 8).replace(/\D/g, '').slice(0, 6), city = text(o.city, 40);
    const pay = o.pay === 'COD' || o.pay === 'Paid' ? o.pay : '', total = Number(o.total) > 0 ? Math.min(1e7, Number(o.total)) : null;
    const had = this.one('SELECT addr, shipby, pay, total FROM amazon WHERE ref = ?', ref);
    if (had) {
      if (pay && !had.pay) this.sql.exec('UPDATE amazon SET pay = ? WHERE ref = ?', pay, ref);
      if (total && !had.total) this.sql.exec('UPDATE amazon SET total = ? WHERE ref = ?', total, ref);
      if (shipby && !had.shipby) this.sql.exec('UPDATE amazon SET shipby = ? WHERE ref = ?', shipby, ref);
      if (addr && !had.addr && !this.one("SELECT id FROM step WHERE ref = ? AND kind IN ('done', 'back') LIMIT 1", ref)) {
        this.sql.exec('UPDATE amazon SET name = ?, addr = ?, phone = ?, state = ? WHERE ref = ?', name, addr, phone, text(o.state, 40), ref);
        this.sql.exec('UPDATE parcel SET name = ?, city = ?, pin = ?, changed = ? WHERE ref = ?', name.split(' ')[0], city, pin, now, ref);
      }
      return 'known';
    }
    if (this.one('SELECT ref FROM parcel WHERE ref = ?', ref)) return 'known';
    this.sql.exec('INSERT INTO parcel (ref, k, name, city, pin, last4, items, placed, courier, awb, url, changed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ref, token(), name.split(' ')[0], city, pin, '', text(o.items, 400), when(o.placed || now, now), '', '', '', now);
    this.sql.exec('INSERT OR REPLACE INTO amazon (ref, name, addr, phone, state, qty, shipby, came, pay, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ref, name, addr, phone, text(o.state, 40), Math.max(1, Math.min(9999, Math.floor(Number(o.qty)) || 1)), shipby, now, pay, total);
    return 'added';
  }
  async owner(key) {
    const kept = this.one("SELECT val FROM setting WHERE key = 'desk'");
    return !!kept && typeof key === 'string' && key.length >= 24 && same(kept.val, await hash(key));
  }
  async call(ask, now = Date.now()) {
    const no = (code, message) => ({ ok: false, code, message });
    const a = ask && ask.a;
    if (/^repair/.test(String(a || ''))) return this.repairs.call(ask, now);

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

    /* ---- the one-tap answer, from the link in a message ---- */
    if (a === 'hello' || a === 'answer') {
      const lost = no('NOT_FOUND', 'This link does not work any more. Please message us on WhatsApp.');
      this.sql.exec('DELETE FROM miss WHERE at < ?', now - 3600000);
      if (this.one("SELECT COUNT(*) AS n FROM miss WHERE ref = '+answer'").n >= 300) return no('WAIT', 'Please try again in a while, or message us on WhatsApp.');
      const k = String(ask.k || ''), at = /^[a-z2-9]{12}$/.test(k) ? this.one('SELECT id FROM ask WHERE k = ?', k) : null;
      const ref = refOf(ask.c), t = String(ask.t || ''), cart = !at && ref && /^[\w-]{16,64}$/.test(t);
      if (!at && !cart) { this.sql.exec("INSERT INTO miss (ref, at) VALUES ('+answer', ?)", now); return lost; }
      if (a === 'hello') return { ok: true, data: { said: at ? (this.one('SELECT said FROM crm WHERE id = ?', at.id) || {}).said || '' : '' } };
      if (!SAYS[ask.say]) return no('VALIDATION_ERROR', 'Choose one.');
      const part = PARTS[ask.part] ? ask.part : '';
      this.sql.exec("INSERT INTO miss (ref, at) VALUES ('+answer', ?)", now);
      if (at) this.heard(at.id, ask.say, part, now);
      else {
        /* the desk compares t with the order's own token before it believes this */
        if (this.one('SELECT COUNT(*) AS n FROM cart').n >= 500) return no('WAIT', 'Please message us on WhatsApp.');
        this.sql.exec('DELETE FROM cart WHERE ref = ? AND t = ?', ref, t);
        this.sql.exec('INSERT INTO cart (ref, t, say, part, at) VALUES (?, ?, ?, ?, ?)', ref, t, ask.say, part, now);
      }
      return { ok: true, data: { said: ask.say } };
    }

    /* the first key given becomes the key; after that only it opens the desk */
    if (a === 'claim') {
      if (this.one("SELECT val FROM setting WHERE key = 'desk'")) return (await this.owner(ask.key)) ? { ok: true, data: {} } : no('FORBIDDEN', 'The desk already has a key.');
      if (typeof ask.key !== 'string' || !/^[\w-]{32,128}$/.test(ask.key)) return no('VALIDATION_ERROR', 'That key is too short.');
      this.sql.exec("INSERT INTO setting (key, val) VALUES ('desk', ?)", await hash(ask.key));
      return { ok: true, data: {} };
    }
    /* the mail reader: joined once with a code from the desk, after that it can bring orders in and nothing else */
    if (a === 'join') {
      const [want, until] = this.get('pair').split(' ');
      this.sql.exec('DELETE FROM miss WHERE at < ?', now - 3600000);
      if (this.one("SELECT COUNT(*) AS n FROM miss WHERE ref = '+join'").n >= 8) return no('WAIT', 'Too many tries. Please wait an hour.');
      if (!want || Number(until) < now || !same(want, await hash('pair:' + String(ask.code || '')))) {
        this.sql.exec("INSERT INTO miss (ref, at) VALUES ('+join', ?)", now);
        return no('FORBIDDEN', 'This code is old or already used. Take a new one from the dispatch desk.');
      }
      const key = token() + token() + token() + token();
      this.set('inbox', await hash('inbox:' + key)); this.set('pair', '');
      return { ok: true, data: { key } };
    }
    if (a === 'mail') {
      const kept = this.get('inbox');
      if (!kept || typeof ask.key !== 'string' || !same(kept, await hash('inbox:' + ask.key))) return no('FORBIDDEN', 'This mail reader is not joined to the desk.');
      this.set('inbox_at', now);
      const o = readMail(ask.text);
      if (!o || this.one('SELECT ref FROM gone WHERE ref = ?', o.ref)) return { ok: true, data: { did: '' } };
      return { ok: true, data: { did: this.take(o, now) } };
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
      for (const o of rows) { const did = this.take(o, now); if (did === 'added') added++; else if (did) known++; }
      return { ok: true, data: { added, known } };
    }
    if (a === 'inbox') return { ok: true, data: { on: !!this.get('inbox'), at: Number(this.get('inbox_at')) || null } };
    if (a === 'pair') {
      const code = token();
      this.set('pair', (await hash('pair:' + code)) + ' ' + (now + DAY));
      return { ok: true, data: { code } };
    }
    /* ---- people to call ---- */
    if (a === 'crm') {
      return { ok: true, data: { state: this.all('SELECT id, stage, due, changed, why, worth, said FROM crm'), said: this.all('SELECT id, at, note FROM said ORDER BY n DESC LIMIT 2000'), person: this.all('SELECT id, name, want, at, src, item, city FROM person'), cart: this.all('SELECT n, ref, t, say, part, at FROM cart ORDER BY n LIMIT 100') } };
    }
    if (a === 'crm-save') {
      const id = who(ask.id), stage = STAGES.includes(ask.stage) ? ask.stage : '', due = Number(ask.due), note = text(ask.note, 500);
      if (!id || !stage) return no('VALIDATION_ERROR', 'Choose what happened.');
      this.mark(id, stage, ['msg', 'ok', 'talk', 'quote'].includes(stage) && due > now - 2 * DAY && due < now + 400 * DAY ? Math.floor(due) : null, now, { why: stage === 'lost' ? text(ask.why, 60) : '', worth: Number(ask.worth) > 0 ? Math.min(1e8, Number(ask.worth)) : undefined, said: SAYS[ask.say] ? ask.say : undefined });
      if (note) this.sql.exec('INSERT INTO said (id, at, note) VALUES (?, ?, ?)', id, now, note);
      return { ok: true, data: {} };
    }
    if (a === 'links') {
      const out = {};
      for (const v of (Array.isArray(ask.ids) ? ask.ids : []).slice(0, 200)) {
        const id = who(v); if (!id) continue;
        const had = this.one('SELECT k FROM ask WHERE id = ?', id);
        out[id] = had ? had.k : token();
        if (!had) this.sql.exec('INSERT INTO ask (id, k) VALUES (?, ?)', id, out[id]);
      }
      return { ok: true, data: out };
    }
    /* an answer about a cart, checked by the desk: id when it is real, nothing when it is not */
    if (a === 'cart-done') {
      const c = this.one('SELECT * FROM cart WHERE n = ?', Number(ask.n) || 0), id = who(ask.id);
      if (c && id) this.heard(id, c.say, c.part, c.at);
      if (c) this.sql.exec('DELETE FROM cart WHERE n = ?', c.n);
      return { ok: true, data: null };
    }
    if (a === 'person') {
      const id = who('p:' + String(ask.phone || '').replace(/\D/g, '').slice(-10)), name = text(ask.name, 80);
      if (!id) return no('VALIDATION_ERROR', 'The mobile number has 10 digits.');
      const was = text(ask.was, 90), old = was ? this.one('SELECT at FROM person WHERE id = ?', was) : null;
      if (was && !old) return no('NOT_FOUND', 'That lead is not on the desk any more.');
      if (was && was !== id && (this.one('SELECT id FROM person WHERE id = ?', id) || this.one('SELECT id FROM crm WHERE id = ?', id))) return no('VALIDATION_ERROR', 'That number is already on the desk.');
      /* a corrected number takes its story along */
      if (was && was !== id) {
        for (const t of ['person', 'crm', 'said']) this.sql.exec(`UPDATE ${t} SET id = ? WHERE id = ?`, id, was);
        this.sql.exec('DELETE FROM ask WHERE id = ?', was);
      }
      this.sql.exec('INSERT OR REPLACE INTO person (id, name, want, at, src, item, city) VALUES (?, ?, ?, ?, ?, ?, ?)', id, name, text(ask.want, 300), old ? old.at : now, text(ask.src, 40), text(ask.item, 120), text(ask.city, 60));
      return { ok: true, data: { id } };
    }
    if (a === 'forget') {
      const id = who(ask.id);
      for (const t of ['person', 'crm', 'said', 'ask']) this.sql.exec(`DELETE FROM ${t} WHERE id = ?`, id);
      return { ok: true, data: null };
    }
    /* the courier or Amazon has paid us the cash */
    if (a === 'money') {
      const ref = refOf(ask.ref);
      if (!this.one('SELECT ref FROM parcel WHERE ref = ?', ref)) return no('NOT_FOUND', 'That order is not on the desk.');
      if (ask.got) this.sql.exec('INSERT OR REPLACE INTO money (ref, at) VALUES (?, ?)', ref, now); else this.sql.exec('DELETE FROM money WHERE ref = ?', ref);
      return { ok: true, data: this.view(this.one('SELECT * FROM parcel WHERE ref = ?', ref), true) };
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
      if (ask.pay === 'COD' || ask.pay === 'Paid') this.sql.exec('UPDATE amazon SET pay = ? WHERE ref = ?', ask.pay, ref);
      this.sql.exec('UPDATE parcel SET name = ?, city = ?, pin = ?, changed = ? WHERE ref = ?', name.split(' ')[0], city, pin, now, ref);
      return { ok: true, data: this.view(this.one('SELECT * FROM parcel WHERE ref = ?', ref), true) };
    }
    if (a === 'drop') {
      const ref = refOf(ask.ref);
      if (!this.one('SELECT ref FROM amazon WHERE ref = ?', ref)) return no('NOT_FOUND', 'That is not an Amazon order.');
      this.sql.exec('INSERT OR REPLACE INTO gone (ref, at) VALUES (?, ?)', ref, now);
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
