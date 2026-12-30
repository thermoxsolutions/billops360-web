/* A small restaurant with a shop at the front and a yard beside it: every
   part of TX360 has something in it. The people, numbers and plates are
   made up. */
function makeShop() {
  const today = new RealDate(RealDate.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const at = (daysAgo, hour, minute) => { clockSkew = RealDate.parse(today + 'T00:00:00+05:30') - daysAgo * 864e5 + (hour * 60 + minute) * 60e3 - RealDate.now(); };
  let dice = 7;
  const rnd = () => { dice = (dice * 16807) % 2147483647; return dice / 2147483647; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  at(33, 9, 0);
  const say = console.log; console.log = () => {};
  setupMasterPlatform();
  initSuperAdmin('admin@demo.tx360', 'Demo-Admin-1');
  const st = must('signup_start', { business_name: 'Sharma Food & Mart', business_type: 'ALL_IN_ONE', owner_name: 'Anil Sharma',
    email: DEMO.email, mobile: '9000000001', password: DEMO.password, state_code: '20', city: 'Ranchi', pincode: '834001',
    address: 'Main Road', terms_accepted: true, modules: ['retail', 'dining', 'parking'], billing_cycle: 'monthly' });
  const otp = SHOP.mails[SHOP.mails.length - 1].subject.match(/\d{6}/)[0];
  let t = must('signup_verify_otp', { otp_id: st.otp_id, otp }).session_token;
  /* A shop that has paid for the year, so the demo is about billing and not
     about how many days of trial are left. */
  const admin = must('login', { email: 'admin@demo.tx360', password: 'Demo-Admin-1' }).session_token;
  const days = must('admin_tokens_generate', { token_type: 'DAYS', value_num: 3650, count: 1, reason: 'Demo shop' }, admin);
  must('token_redeem', { token_code: days.codes[0] }, t);
  const book = Repo_Master();
  book.updateRow('Master_Tenants', book.findRow('Master_Tenants', 'tenant_id', st.tenant_id || 'TNT-10001'), { plan_code: 'Lifetime' });

  const goods = {};
  for (const [name, price, gst, category, stock] of [
    ['Atta 5 kg', 245, 5, 'Grocery', 40], ['Basmati rice 5 kg', 480, 5, 'Grocery', 25], ['Toor dal 1 kg', 165, 5, 'Grocery', 36],
    ['Sugar 1 kg', 48, 5, 'Grocery', 80], ['Mustard oil 1 L', 172, 5, 'Grocery', 30], ['Tea 250 g', 135, 5, 'Grocery', 9],
    ['Milk 500 ml', 30, 0, 'Dairy & bakery', 60], ['Bread', 45, 0, 'Dairy & bakery', 6], ['Butter 100 g', 62, 5, 'Dairy & bakery', 0],
    ['Biscuit pack', 20, 5, 'Snacks', 120], ['Namkeen 200 g', 55, 5, 'Snacks', 48], ['Cold drink 750 ml', 40, 18, 'Snacks', 72],
    ['Bath soap', 38, 5, 'Home', 90], ['Detergent 1 kg', 110, 18, 'Home', 34], ['Toothpaste 150 g', 98, 5, 'Home', 40],
    ['Notebook', 50, 0, 'Stationery', 150], ['Ball pen', 10, 5, 'Stationery', 300]]) {
    const r = must('product_save', { name, selling_price: price, mrp: price, purchase_price: Math.round(price * 0.82), gst_rate: gst,
      category, opening_stock: 900, low_stock_alert: 20,
      expiry_date: /Bread|Milk/.test(name) ? new RealDate(RealDate.parse(today) + 6 * 864e5).toISOString().slice(0, 10) : '', unit: 'pcs' }, t);
    goods[name] = { id: (r.product || r).product_id, price, stock };
  }
  const menu = {};
  for (const [name, price, category, food] of [
    ['Paneer butter masala', 220, 'Main course', 'VEG'], ['Dal makhani', 180, 'Main course', 'VEG'], ['Veg thali', 150, 'Main course', 'VEG'],
    ['Veg biryani', 160, 'Rice', 'VEG'], ['Chicken biryani', 220, 'Rice', 'NONVEG'], ['Jeera rice', 110, 'Rice', 'VEG'],
    ['Butter naan', 40, 'Breads', 'VEG'], ['Tandoori roti', 15, 'Breads', 'VEG'], ['Masala dosa', 90, 'South Indian', 'VEG'],
    ['Idli sambar', 60, 'South Indian', 'VEG'], ['Masala chai', 20, 'Drinks', 'VEG'], ['Sweet lassi', 60, 'Drinks', 'VEG'], ['Gulab jamun', 50, 'Sweets', 'VEG']]) {
    const r = must('menu_item_save', { name, price, gst_rate: 5, category_name: category, category, food_type: food }, t);
    menu[name] = { id: (r.item || r.menu_item || r).item_id, price };
  }
  /* The shelf at the front is not on the restaurant's menu. */
  for (const m of must('menu_list', {}, t).menu) if (!menu[m.name]) must('menu_item_save', { item_id: m.item_id, name: m.name, price: m.price,
    category_name: m.category, gst_rate: m.gst_rate, food_type: m.food_type || 'VEG', is_active: false }, t);
  for (const x of must('tables_list', {}, t).tables) ask('table_save', { table_id: x.table_id, table_name: x.table_name, section_name: x.section_name, capacity: x.capacity, is_active: false }, t);
  for (let i = 1; i <= 8; i++) must('table_save', { section_name: i < 6 ? 'Hall' : 'Terrace', table_name: 'T' + i, capacity: i % 3 ? 4 : 6 }, t);
  for (const [full_name, role, pin] of [['Ravi', 'WAITER', '2468'], ['Meena', 'WAITER', '1357'], ['Suresh', 'CASHIER', '4321'], ['Kavita', 'CASHIER', '9753'], ['Imran', 'DELIVERY', '8642']]) {
    must('staff_create', { full_name, mobile: '90000001' + pin.slice(0, 2), role, pin }, t);
  }
  must('settings_update', { settings: { 'dining.ask_waiter': true, 'dining.table_parts': true } }, t);

  const people = [['Priya', '9000000021'], ['Vikram', '9000000022'], ['Farhan', '9000000023'], ['Lakshmi', '9000000024'], ['Gopal', '9000000025']];
  /* Two wholesalers, one of them not paid in full. */
  const mills = must('supplier_save', { name: 'Gupta Traders', mobile: '9000000041' }, t);
  const dairy = must('supplier_save', { name: 'Fresh Dairy Agency', mobile: '9000000042' }, t);
  const from = [mills, dairy].map((r) => (r.supplier || r).supplier_id);
  /* The two at the counter sign in on the shop's own phone, so the bills are
     theirs and the owner can see who sold what. */
  const phone = must('device_join', { code: must('device_code_create', { device_name: 'Counter' }, t).code }).device_token;
  const tills = must('device_staff', {}, phone).staff.filter((x) => x.role === 'CASHIER');
  const pins = { Suresh: '4321', Kavita: '9753' };
  const names = Object.keys(goods), dishes = Object.keys(menu);
  for (let day = 30; day >= 1; day--) {
    at(day, 8, 0);
    t = must('login', { email: DEMO.email, password: DEMO.password }).session_token;
    must('shift_open', { opening_cash: 1000 }, t);
    const till = {};
    for (const x of tills) till[x.full_name] = must('device_sign_in', { user_id: x.user_id, pin: pins[x.full_name] }, phone).session_token;
    const weekday = new RealDate(RealDate.parse(today) - day * 864e5).getUTCDay();
    const count = 5 + Math.floor(rnd() * 4) + (weekday === 0 || weekday === 6 ? 4 : 0);
    for (let n = 0; n < count; n++) {
      at(day, pick([9, 10, 11, 12, 13, 13, 17, 18, 19, 19, 20, 21]), Math.floor(rnd() * 60));
      const items = {};
      for (let k = 1 + Math.floor(rnd() * 4); k > 0; k--) items[pick(names)] = 1 + Math.floor(rnd() * 3);
      const total = Object.keys(items).reduce((s, x) => s + goods[x].price * items[x], 0);
      const c = rnd() < 0.3 ? pick(people) : null;
      const how = c && total < 700 && rnd() < 0.14 ? 'credit' : rnd() < 0.55 ? 'upi' : rnd() < 0.8 ? 'cash' : 'card';
      must('bill_create', { items: Object.keys(items).map((x) => ({ product_id: goods[x].id, qty: items[x] })),
        customer: c ? { name: c[0], mobile: c[1] } : undefined, payments: { [how]: total } },
        how === 'credit' || rnd() < 0.18 ? t : till[rnd() < 0.62 ? 'Suresh' : 'Kavita']);
    }
    if (day % 2 === 0) {
      at(day, pick([13, 14, 20, 21]), 10);
      const plates = {}; for (let k = 0; k < 3; k++) plates[pick(dishes)] = 1 + Math.floor(rnd() * 3);
      const who = pick(people);
      const o = must('kot_create', { order_type: 'TAKEAWAY', customer_name: who[0], customer_mobile: who[1],
        items: Object.keys(plates).map((x) => ({ item_id: menu[x].id, qty: plates[x] })) }, t);
      must('dining_settle', { order_id: o.order_id, split_mode: 'FULL', payments: { cash: 5000 } }, t);
    }
    at(day, 21, 50);
    if (day % 3 === 0) must('shift_expense', { expense_head: pick(['Tea and snacks', 'Cleaning', 'Transport', 'Gas cylinder']), expense_amount: 60 + Math.floor(rnd() * 12) * 20 }, t);
    if (day === 28) must('shift_expense', { expense_head: 'Electricity', expense_amount: 1850 }, t);
    must('shift_close', { physical_cash: must('shift_current', {}, t).expected_cash }, t);
  }
  at(6, 11, 0);
  t = must('login', { email: DEMO.email, password: DEMO.password }).session_token;
  must('stock_in', { supplier_id: from[0], amount_paid: 6000, items: [['Atta 5 kg', 20], ['Basmati rice 5 kg', 10], ['Toor dal 1 kg', 20]]
    .map(([x, qty]) => ({ product_id: goods[x].id, qty, rate: Math.round(goods[x].price * 0.82) })) }, t);
  at(2, 9, 0);
  must('stock_in', { supplier_id: from[1], amount_paid: 1000, items: [['Milk 500 ml', 60], ['Butter 100 g', 20]]
    .map(([x, qty]) => ({ product_id: goods[x].id, qty, rate: Math.round(goods[x].price * 0.82) })) }, t);
  at(1, 23, 0);
  for (const x of names) must('stock_adjust', { product_id: goods[x].id, new_stock: goods[x].stock, reason: 'Counted by hand' }, t);
  clockSkew = 0;
  console.log = say;
  /* The setup sessions, mails and log are nobody's business. */
  for (const k of Object.keys(SHOP.props)) if (/ADMIN|FEED|REPORT|FOLDER/.test(k)) delete SHOP.props[k];
  for (const b of Object.keys(SHOP.books)) for (const s of Object.keys(SHOP.books[b].sheets)) {
    if (/Session|Otp|OTP|Log|Audit/.test(s)) SHOP.books[b].sheets[s].length = Math.min(1, SHOP.books[b].sheets[s].length);
  }
  const out = JSON.stringify({ props: SHOP.props, books: SHOP.books, seq: SHOP.seq });
  return JSON.stringify({ saved_on: today, json: out });
}
