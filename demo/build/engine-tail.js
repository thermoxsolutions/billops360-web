
/* ---------------------------------------------------------------------
 * The demo's own part.
 * ------------------------------------------------------------------- */
installShims(globalThis, { props: SHOP.props, mails: SHOP.mails });
globalThis.SpreadsheetApp = {
  create(name) { const id = 'SS' + (++SHOP.seq); SHOP.books[id] = { name, sheets: { Sheet1: [] } }; return bookOver(id); },
  openById: bookOver
};
const folder = { getId: () => 'F', createFolder: () => folder, getFoldersByName: () => ({ hasNext: () => false }) };
globalThis.DriveApp = { createFolder: () => folder, getFolderById: () => folder,
                        getFileById: () => ({ moveTo() {}, setSharing() {} }),
                        Access: { PRIVATE: 'P' }, Permission: { NONE: 'N' } };
/* One visitor pressing buttons is not an attack. */
rateLimit_ = function () {};

function ask(action, payload, token) {
  try {
    return handleRequest_({ action, payload: payload || {}, session_token: token || '', client_id: 'demo' });
  } catch (err) { return errToEnvelope_(err); }
}
function must(action, payload, token) {
  const r = ask(action, payload, token);
  if (!r.ok) throw new Error(action + ': ' + r.message);
  return r.data;
}

/** Every date in the saved shop, moved so that it was saved today. */
function shiftDays(json, days) {
  if (!days) return json;
  const pad = (n) => String(n).padStart(2, '0');
  const move = (y, m, d) => { const t = new RealDate(RealDate.UTC(+y, +m - 1, +d + days)); return [t.getUTCFullYear(), pad(t.getUTCMonth() + 1), pad(t.getUTCDate())]; };
  return json
    .replace(/\b(20\d\d)-(\d\d)-(\d\d)(?=\D)/g, (_, y, m, d) => move(y, m, d).join('-'))
    .replace(/-(20\d\d)([01]\d)([0-3]\d)(?=-)/g, (_, y, m, d) => '-' + move(y, m, d).join(''));
}
const indiaDay = () => new RealDate(RealDate.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

function openShop(json, savedOn) {
  const days = Math.round((RealDate.parse(indiaDay()) - RealDate.parse(savedOn)) / 864e5);
  const saved = JSON.parse(shiftDays(json, days));
  Object.assign(SHOP.props, saved.props);
  SHOP.books = saved.books;
  SHOP.seq = saved.seq;
}

/** What is going on in the shop at this minute: made fresh each time, so a
    table has been sitting for twelve minutes and not for nine days. */
function liveShop() {
  const signedIn = must('login', { email: DEMO.email, password: DEMO.password });
  const t = signedIn.session_token;
  const menu = must('menu_list', {}, t).menu;
  const tables = must('tables_list', {}, t).tables;
  const goods = must('products_list', {}, t).products;
  const staff = must('staff_names', {}, t).staff;
  const dish = (name, qty, notes) => ({ item_id: menu.find((m) => m.name === name).item_id, qty, notes: notes || '' });
  const good = (name, qty) => ({ product_id: goods.find((p) => p.name === name).product_id, qty });
  const price = (name) => goods.find((p) => p.name === name).selling_price;
  const who = (name) => staff.find((s) => s.full_name === name).user_id;
  const table = (name) => tables.find((x) => x.table_name === name).table_id;
  const ago = (min, job) => { clockSkew = -min * 60e3; try { return job(); } finally { clockSkew = 0; } };

  /* This morning's bills, those that fall on today. */
  const sinceMidnight = (RealDate.now() + 5.5 * 3600e3) % 864e5 / 60e3;
  const morning = [[290, [['Atta 5 kg', 1], ['Sugar 1 kg', 2]], 'upi'], [255, [['Milk 500 ml', 2], ['Bread', 1]], 'cash'],
    [210, [['Cold drink 750 ml', 3], ['Namkeen 200 g', 2]], 'upi'], [170, [['Toor dal 1 kg', 1], ['Mustard oil 1 L', 1]], 'cash'],
    [130, [['Tea 250 g', 1], ['Biscuit pack', 4]], 'upi'], [95, [['Bath soap', 3], ['Detergent 1 kg', 1]], 'cash'],
    [50, [['Notebook', 5], ['Ball pen', 5]], 'upi'], [20, [['Basmati rice 5 kg', 1]], 'card']];
  for (const [min, lines, how] of morning) {
    if (min > sinceMidnight - 2) continue;
    ago(min, () => must('bill_create', { items: lines.map(([n, q]) => good(n, q)),
      payments: { [how]: lines.reduce((s, [n, q]) => s + price(n) * q, 0) } }, t));
  }
  const seat = (min, name, waiter, guests, lines, stage) => ago(min, () => {
    must('table_set_status', { table_id: table(name), status: 'OCCUPIED', guest_count: guests, waiter_user_id: who(waiter) }, t);
    const k = must('kot_create', { table_id: table(name), order_type: 'DINE_IN', guest_count: guests, items: lines }, t).kots;
    if (stage) clockSkew += 4 * 60e3;
    for (const x of k) if (stage) must('kot_set_status', { kot_id: x.kot_id, status: stage }, t);
  });
  seat(34, 'T2', 'Ravi', 4, [dish('Paneer butter masala', 1), dish('Butter naan', 6), dish('Jeera rice', 2)], 'PREPARING');
  seat(9, 'T5', 'Meena', 2, [dish('Masala dosa', 2, 'less spicy'), dish('Sweet lassi', 2)]);
  seat(3, 'T7', 'Ravi', 3, [dish('Veg thali', 3)]);
  ago(16, () => must('kot_create', { order_type: 'DELIVERY', customer_name: 'Neha', customer_mobile: '9000000011',
    delivery_mobile: '9000000011', delivery_address: 'Flat 4, Station Road', items: [dish('Veg biryani', 2), dish('Gulab jamun', 2)] }, t));
  ago(6, () => must('kot_create', { order_type: 'TAKEAWAY', customer_name: 'Arjun', customer_mobile: '9000000012',
    items: [dish('Chicken biryani', 1)] }, t));
  for (const [min, no, kind] of [[96, 'JH01AB1234', '4W'], [41, 'JH03CD5678', '2W'], [12, 'JH01EF9012', '4W']]) {
    ago(min, () => must('parking_entry', { vehicle_no: no, category_code: kind }, t));
  }
  return must('login', { email: DEMO.email, password: DEMO.password });
}

if (typeof WorkerGlobalScope !== 'undefined') {
  let ready = null;
  onmessage = (ev) => {
    const { id, open, body } = ev.data;
    try {
      if (open) { openShop(open.json, open.saved_on); ready = liveShop(); postMessage({ id, answer: ready }); return; }
      if (!ready) throw new Error('The demo shop has not opened yet.');
      postMessage({ id, answer: ask(body.action, body.payload, body.session_token) });
    } catch (err) { postMessage({ id, error: String((err && err.message) || err) }); }
  };
}
