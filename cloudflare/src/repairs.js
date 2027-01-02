/**
 * Repairs that are collected from the customer and sent back.
 *
 * The customer books on the website, and gets a number and a link of their
 * own. The owner moves the repair from step to step on the desk. The price
 * is told first, and work starts only after the customer has said yes.
 *
 * The name, number and address are needed for the pickup. Only the desk
 * sees them, the customer's own page does not repeat them, and they are
 * wiped a month after the machine is back.
 */
const DAY = 86400000;
const KINDS = ['Bill printer', 'Billing machine', 'PCB or board', 'Label printer', 'Barcode scanner', 'Something else'];
const TIMES = ['Any time', 'Morning', 'Afternoon', 'Evening'];
/* what may follow what */
const NEXT = { booked: ['pick', 'in', 'off'], pick: ['pick', 'in', 'off'], in: ['price'], price: ['yes', 'no', 'price'], yes: ['fixed', 'price'], no: ['out'], fixed: ['out'], out: ['done'], done: [], off: [] };

export class Repairs {
  constructor(book, tools) {
    Object.assign(this, { book, sql: book.sql }, tools);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS repair (ref TEXT PRIMARY KEY, k TEXT NOT NULL, last4 TEXT, name TEXT, phone TEXT, addr TEXT, city TEXT, pin TEXT,
      kind TEXT, model TEXT, fault TEXT, time TEXT, at INTEGER, changed INTEGER)`);
    this.sql.exec('CREATE TABLE IF NOT EXISTS rstep (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, at INTEGER, kind TEXT, note TEXT, cost REAL, courier TEXT, awb TEXT, url TEXT, day INTEGER, who TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS rstep_ref ON rstep (ref, id)');
  }
  one(q, ...a) { return this.book.one(q, ...a); }
  all(q, ...a) { return this.book.all(q, ...a); }
  last(ref) { return this.one('SELECT * FROM rstep WHERE ref = ? ORDER BY id DESC LIMIT 1', ref); }
  add(ref, kind, now, who, x = {}) {
    this.sql.exec('INSERT INTO rstep (ref, at, kind, note, cost, courier, awb, url, day, who) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ref, now, kind, x.note || '', x.cost === undefined ? null : x.cost, x.courier || '', x.awb || '', x.url || '', x.day || null, who);
    this.sql.exec('UPDATE repair SET changed = ? WHERE ref = ?', now, ref);
  }
  view(r, desk) {
    const steps = this.all('SELECT at, kind, note, cost, courier, awb, url, day FROM rstep WHERE ref = ? ORDER BY id', r.ref);
    const seen = { ref: r.ref, hi: String(r.name || '').split(' ')[0], city: r.city, kind: r.kind, model: r.model, fault: r.fault, at: r.at, steps };
    return desk ? { ...seen, k: r.k, name: r.name, phone: r.phone, addr: r.addr, pin: r.pin, time: r.time, changed: r.changed } : seen;
  }
  forget(now) {
    this.sql.exec(`UPDATE repair SET name = '', phone = '', addr = '' WHERE addr <> '' AND ref IN
      (SELECT ref FROM rstep WHERE kind IN ('done', 'off') GROUP BY ref HAVING MAX(at) < ?)`, now - 30 * DAY);
  }
  async call(ask, now) {
    const no = (code, message) => ({ ok: false, code, message }), { text, same, token, link } = this;
    const a = ask.a, ref = text(ask.ref, 12).toUpperCase().replace(/[^R\d]/g, '');

    if (a === 'repair-book') {
      const phone = text(ask.phone, 20).replace(/\D/g, '').slice(-10), pin = text(ask.pin, 10).replace(/\D/g, '');
      const name = text(ask.name, 80), addr = text(ask.addr, 300), city = text(ask.city, 40), fault = text(ask.fault, 500), model = text(ask.model, 80);
      if (!KINDS.includes(ask.kind)) return no('VALIDATION_ERROR', 'Choose what is not working.');
      if (fault.length < 4) return no('VALIDATION_ERROR', 'Write what is wrong with it.');
      if (!name) return no('VALIDATION_ERROR', 'Write your name.');
      if (!/^[6-9]\d{9}$/.test(phone)) return no('VALIDATION_ERROR', 'The mobile number has 10 digits.');
      if (addr.length < 8) return no('VALIDATION_ERROR', 'Write the full address for the pickup.');
      if (!city) return no('VALIDATION_ERROR', 'Write your town or city.');
      if (!/^[1-9]\d{5}$/.test(pin)) return no('VALIDATION_ERROR', 'The PIN code has 6 digits.');
      this.sql.exec('DELETE FROM miss WHERE at < ?', now - 3600000);
      const busy = no('WAIT', 'We cannot take the booking here just now. Please message us on WhatsApp.');
      if (this.one("SELECT COUNT(*) AS n FROM miss WHERE ref = '+repair'").n >= 30) return busy;
      const open = this.all('SELECT * FROM repair WHERE phone = ? ORDER BY at DESC', phone).filter((r) => !['done', 'off'].includes(this.last(r.ref).kind));
      /* the button pressed twice, or the page sent again */
      const twin = open.find((r) => r.at > now - 600000 && r.kind === ask.kind && r.fault === fault);
      if (twin) return { ok: true, data: { ref: twin.ref, k: twin.k } };
      if (open.length >= 3) return no('WAIT', 'You have 3 repairs with us already. Please message us on WhatsApp for one more.');
      this.sql.exec("INSERT INTO miss (ref, at) VALUES ('+repair', ?)", now);
      const n = (Number(this.book.get('repair_n')) || 1000) + 1, mine = 'R' + n, k = token();
      this.book.set('repair_n', n);
      this.sql.exec('INSERT INTO repair (ref, k, last4, name, phone, addr, city, pin, kind, model, fault, time, at, changed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        mine, k, phone.slice(-4), name, phone, addr, city, pin, ask.kind, model, fault, TIMES.includes(ask.time) ? ask.time : TIMES[0], now, now);
      this.add(mine, 'booked', now, 'customer');
      return { ok: true, data: { ref: mine, k } };
    }

    if (a === 'repair-see' || a === 'repair-say') {
      const wrong = no('NOT_FOUND', 'We could not find that. Check the repair number and the last 4 digits of your mobile.');
      if (!ref) return wrong;
      this.sql.exec('DELETE FROM miss WHERE at < ?', now - 3600000);
      if (this.one('SELECT COUNT(*) AS n FROM miss WHERE ref = ?', ref).n >= 8) return no('WAIT', 'Too many tries. Please wait an hour, or ask us on WhatsApp.');
      const r = this.one('SELECT * FROM repair WHERE ref = ?', ref), mine = r && typeof ask.k === 'string' && ask.k.length > 8 && same(r.k, ask.k);
      if (!mine && !(r && /^\d{4}$/.test(String(ask.last4 || '')) && r.last4 === String(ask.last4))) { this.sql.exec('INSERT INTO miss (ref, at) VALUES (?, ?)', ref, now); return wrong; }
      if (a === 'repair-say') {
        const at = this.last(ref);
        if (ask.say === 'off' ? at.kind !== 'booked' : !(['yes', 'no'].includes(ask.say) && at.kind === 'price')) return { ...no('CONFLICT', 'This has changed in the meantime. Here is how it stands now.'), data: this.view(r, false) };
        /* a yes is to the price that was on the screen */
        if (ask.say === 'yes' && Number(ask.cost) !== Number(at.cost)) return { ...no('CONFLICT', 'The price has changed. Please look at it once more.'), data: this.view(r, false) };
        this.add(ref, ask.say, now, 'customer');
      }
      return { ok: true, data: this.view(this.one('SELECT * FROM repair WHERE ref = ?', ref), false) };
    }

    if (!(await this.book.owner(ask.key))) return no('FORBIDDEN', 'Only the owner can open the desk.');
    if (a === 'repairs') {
      this.forget(now);
      return { ok: true, data: this.all('SELECT * FROM repair ORDER BY changed DESC LIMIT 200').map((r) => this.view(r, true)) };
    }
    const r = this.one('SELECT * FROM repair WHERE ref = ?', ref);
    if (!r) return no('NOT_FOUND', 'That repair is not on the desk.');
    const at = this.last(ref);
    if (a === 'repair-step') {
      const kind = String(ask.step || ''), x = { note: text(ask.note, 300) };
      if (!NEXT[at.kind].includes(kind)) return no('VALIDATION_ERROR', 'That step does not come next. Reload the page and look again.');
      if (kind === 'pick') {
        const day = Number(ask.day);
        if (!(day > now - 2 * DAY && day < now + 60 * DAY)) return no('VALIDATION_ERROR', 'Choose the day of the pickup.');
        x.day = Math.floor(day); x.courier = text(ask.courier, 40); x.awb = text(ask.awb, 40);
      }
      if (kind === 'price') {
        const cost = ask.cost === '' || ask.cost === undefined || ask.cost === null ? NaN : Number(ask.cost);
        if (!(cost >= 0 && cost < 1e6)) return no('VALIDATION_ERROR', 'Write the price. Write 0 if it is free.');
        if (!x.note) return no('VALIDATION_ERROR', 'Write what is wrong with it.');
        x.cost = Math.round(cost);
      }
      if (kind === 'out') {
        x.courier = text(ask.courier, 40); x.awb = text(ask.awb, 40); x.url = link(ask.url);
        if (!x.courier || !x.awb) return no('VALIDATION_ERROR', 'Choose the courier and write the tracking number.');
      }
      this.add(ref, kind, now, 'desk', x);
      return { ok: true, data: this.view(this.one('SELECT * FROM repair WHERE ref = ?', ref), true) };
    }
    if (a === 'repair-undo') {
      if (at.kind === 'booked') return no('VALIDATION_ERROR', 'There is nothing to take back.');
      this.sql.exec('DELETE FROM rstep WHERE id = ?', at.id);
      return { ok: true, data: this.view(r, true) };
    }
    if (a === 'repair-drop') {
      for (const t of ['repair', 'rstep']) this.sql.exec(`DELETE FROM ${t} WHERE ref = ?`, ref);
      return { ok: true, data: null };
    }
    return no('UNKNOWN_ACTION', 'That is not something the desk can do.');
  }
}
