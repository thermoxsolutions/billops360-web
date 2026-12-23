/*******************************************************************************
 * BillOps360 — Code_Setup.gs
 * =============================================================================
 *
 *   >>> SIRF 2 LINES EDIT KARNI HAIN (neeche), PHIR EK BAAR RUN. <<<
 *
 * Apps Script ke "Run" button se function ko arguments pass nahi kiye ja sakte,
 * isliye ye file sab kuch ek hi function mein wrap karti hai:
 *
 *      1. setupMasterPlatform()   -> Master Sheet + private Drive folders
 *      2. initSuperAdmin()        -> aapka single platform admin account
 *      3. createDemoTenant()      -> testing ke liye bhara-pura demo business
 *      4. runSelfTest()           -> GST / fare / security maths verify
 *
 * Dobara run karna safe hai: jo already bana hai woh reuse hota hai.
 ******************************************************************************/

/* =============================================================================
 *  STEP 1 of 2 — apna email daaliye (yahi Super Admin login hoga)
 * ========================================================================== */
var SETUP_SUPER_ADMIN_EMAIL = 'CHANGE_ME@example.com';

/* =============================================================================
 *  STEP 2 of 2 — apna password daaliye
 *  Rule: kam se kam 8 characters, ek letter aur ek digit zaroori.
 *  Ye password kisi sheet mein save nahi hota — sirf salted SHA-256 hash
 *  Script Properties mein jaata hai.
 * ========================================================================== */
var SETUP_SUPER_ADMIN_PASSWORD = 'CHANGE_ME_Strong#123';

/* Demo business chahiye? (sample products, menu, tables, parking rates)
   Testing ke baad `false` karke dobara run kar sakte hain — purana demo
   delete nahi hoga, bas naya nahi banega. */
var SETUP_CREATE_DEMO_TENANT = true;


/* =============================================================================
 *  ↓↓↓  AB BAS ISE RUN KARIYE. Neeche kuch bhi edit karne ki zaroorat nahi.  ↓↓↓
 * ========================================================================== */

/**
 * EK HI FUNCTION — poora backend taiyaar.
 * Editor ke function dropdown se `ONE_CLICK_SETUP` chuniye aur Run dabaiye.
 */
function ONE_CLICK_SETUP() {
  var out = [];
  var warn = [];
  function say(line) { out.push(line); }

  say('');
  say('==========================================================');
  say('  ' + APP.NAME + ' v' + APP.VERSION + ' — ONE CLICK SETUP');
  say('  Shuru: ' + nowIso_() + ' IST');
  say('==========================================================');

  /* ---------- guard rails ---------- */
  var email = normalizeEmail_(SETUP_SUPER_ADMIN_EMAIL);
  var password = String(SETUP_SUPER_ADMIN_PASSWORD || '');

  if (email.indexOf('change_me') === 0 || !isEmail_(email)) {
    throw new Error(
      'RUKIYE: upar SETUP_SUPER_ADMIN_EMAIL mein apna asli email daaliye, phir dobara Run kariye.');
  }
  if (password.indexOf('CHANGE_ME') === 0) {
    throw new Error(
      'RUKIYE: upar SETUP_SUPER_ADMIN_PASSWORD mein apna asli password daaliye, phir dobara Run kariye.');
  }
  if (password.length < APP.PASSWORD_MIN_LENGTH ||
      !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error(
      'RUKIYE: password kam se kam ' + APP.PASSWORD_MIN_LENGTH +
      ' characters ka ho, aur usme ek letter + ek digit ho.');
  }

  /* ---------- 1. platform ---------- */
  say('');
  say('[1/4] Master Sheet + private Drive folders ...');
  var platform = setupMasterPlatform();
  say('      Master Sheet ID   : ' + platform.master_sheet_id);
  say('      Tenant DB folder  : ' + platform.tenant_folder_id);
  say('      Backup folder     : ' + platform.backup_folder_id);
  say('      Plans seeded      : ' + Repo_Master().count(MT.PLANS));
  say('      Nightly backup trigger installed.');

  /* ---------- 2. super admin ---------- */
  say('');
  say('[2/4] Super Admin account ...');
  initSuperAdmin(email, password);
  say('      Super Admin email : ' + email);
  say('      Password          : (hashed, sheet mein kahin save nahi)');

  /* ---------- 3. demo tenant ---------- */
  say('');
  if (SETUP_CREATE_DEMO_TENANT) {
    say('[3/4] Demo business ...');
    var demo = createDemoTenant();
    say('      Tenant ID         : ' + demo.tenant_id);
    say('      Login email       : ' + demo.login_email);
    say('      Login password    : ' + demo.login_password);
    if (demo.already_exists) say('      (pehle se maujood tha, naya nahi banaya)');
  } else {
    say('[3/4] Demo business skip kiya (SETUP_CREATE_DEMO_TENANT = false).');
  }

  /* ---------- 4. self test ---------- */
  say('');
  say('[4/4] Maths & security self-test ...');
  var test = runSelfTest();
  if (test.passed) {
    say('      SAB PASS — GST, round-off, discount, parking fare, FY series,');
    say('      formula-injection guard, entitlement maths: sab sahi.');
  } else {
    say('      !! FAIL !!');
    for (var f = 0; f < test.failures.length; f++) say('        - ' + test.failures[f]);
    warn.push('Self-test fail hua. Neeche ki list dekhiye aur aage mat badhiye.');
  }

  /* ---------- health check ---------- */
  var health = doGet({ parameter: { action: 'health' } });
  var healthOk = String(health).indexOf('"ok":true') > -1;
  if (!healthOk) warn.push('Health check expected response nahi de raha.');

  /* ---------- next steps ---------- */
  say('');
  say('==========================================================');
  say('  SETUP COMPLETE');
  say('==========================================================');
  say('');
  say('AB YE 3 CHEEZEIN KARIYE:');
  say('');
  say('  A) Deploy kariye');
  say('     Deploy -> New deployment -> gear icon -> Web app');
  say('       Description        : v1.0.0 Phase 1');
  say('       Execute as         : Me (' + Session.getEffectiveUser().getEmail() + ')');
  say('       Who has access     : Anyone');
  say('     Deploy dabaiye, phir /exec URL copy kar lijiye.');
  say('');
  say('  B) Browser mein test kariye');
  say('     <aapka /exec URL>?action=health');
  say('     {"ok":true, ... "configured":true} dikhna chahiye.');
  say('');
  say('  C) Ye URL Phase 2 ke frontend config.js mein daaliye:');
  say('     window.APP_CONFIG = { API_BASE_URL: "<aapka /exec URL>", ... }');
  say('');
  say('----------------------------------------------------------');
  say('SAMBHAL KAR RAKHIYE (dobara dekhne ke liye SHOW_SETUP_STATUS() run kariye):');
  say('');
  say('  Master Sheet : ' + platform.master_sheet_url);
  say('  Report feed key (Claude Mode 2 ke liye) :');
  say('    ' + platform.report_feed_key);
  say('');
  say('OPTIONAL — Project Settings -> Script Properties mein daal sakte hain:');
  say('  WHATSAPP_CLOUD_TOKEN + WHATSAPP_PHONE_ID  (WhatsApp Mode B ke liye)');
  say('  ANTHROPIC_API_KEY                          (live "Ask AI Analyst" ke liye)');
  say('  Inke bina bhi app poora kaam karta hai: WhatsApp free wa.me link se,');
  say('  aur Claude reports download-and-paste Report Pack se.');

  if (warn.length) {
    say('');
    say('!!!!!!!!!!!!!!!!!!!! DHYAN DIJIYE !!!!!!!!!!!!!!!!!!!!');
    for (var w = 0; w < warn.length; w++) say('  - ' + warn[w]);
  }

  say('');
  var report = out.join('\n');
  console.log(report);
  return report;
}

/**
 * Setup ke baad kabhi bhi apne IDs, keys aur status dobara dekhne ke liye.
 * Koi data change nahi karta — sirf padhta hai.
 */
function SHOW_SETUP_STATUS() {
  var out = [];
  function say(l) { out.push(l); }

  var masterId = prop_('MASTER_SHEET_ID');
  say('');
  say('========== ' + APP.NAME + ' STATUS — ' + nowIso_() + ' IST ==========');
  say('');

  if (!masterId) {
    say('Setup abhi tak nahi hua. ONE_CLICK_SETUP() run kariye.');
    console.log(out.join('\n'));
    return out.join('\n');
  }

  say('Master Sheet     : https://docs.google.com/spreadsheets/d/' + masterId + '/edit');
  say('Tenant DB folder : ' + prop_('SAAS_DB_FOLDER_ID'));
  say('Backup folder    : ' + prop_('SAAS_BACKUP_FOLDER_ID'));
  say('Super Admin      : ' + prop_('SUPER_ADMIN_EMAIL'));
  say('Report feed key  : ' + prop_('REPORT_FEED_KEY'));
  say('');

  var repo = Repo_Master();
  var tenants = repo.readAll(MT.TENANTS);
  say('Businesses       : ' + tenants.length);
  for (var i = 0; i < tenants.length; i++) {
    var t = tenants[i];
    var a = evaluateTenantAccess_(t);
    say('   ' + t.tenant_id + '  ' + str_(t.business_name) +
        '  [' + str_(t.status) + ']  ' +
        (a.can_write ? (a.days_left + ' din bache') : 'BILLING BAND (' + a.reason + ')'));
  }
  say('');
  say('Users            : ' + repo.count(MT.USERS));
  say('Plans            : ' + repo.count(MT.PLANS));
  say('Tokens           : ' + repo.count(MT.TOKEN_CATALOG));
  say('Open tickets     : ' + repo.query(MT.TICKETS, function (x) {
        return str_(x.status) === 'OPEN'; }).length);
  say('');

  say('Optional keys configured:');
  say('   WHATSAPP_CLOUD_TOKEN : ' + (prop_('WHATSAPP_CLOUD_TOKEN') ? 'YES' : 'no'));
  say('   WHATSAPP_PHONE_ID    : ' + (prop_('WHATSAPP_PHONE_ID') ? 'YES' : 'no'));
  say('   ANTHROPIC_API_KEY    : ' + (prop_('ANTHROPIC_API_KEY') ? 'YES' : 'no'));
  say('');

  var triggers = ScriptApp.getProjectTriggers();
  var hasDaily = false;
  for (var j = 0; j < triggers.length; j++) {
    if (triggers[j].getHandlerFunction() === 'dailyMaintenance') hasDaily = true;
  }
  say('Nightly backup trigger : ' + (hasDaily ? 'installed' : 'MISSING — installDailyTriggers_() run kariye'));
  say('Emails bheje aaj       : ' + num_(prop_(mailQuotaKey_(), '0')) + ' / ' + APP.DAILY_MAIL_CAP);
  say('Signups aaj            : ' + num_(prop_(signupCapKey_(), '0')) + ' / ' + APP.DAILY_SIGNUP_CAP);
  say('');

  console.log(out.join('\n'));
  return out.join('\n');
}

/**
 * Super Admin ka password badalna ho to: upar SETUP_SUPER_ADMIN_PASSWORD
 * mein naya password likhiye, phir ye function run kariye.
 * Email wahi rehta hai jo SETUP_SUPER_ADMIN_EMAIL mein hai.
 */
function CHANGE_SUPER_ADMIN_PASSWORD() {
  var email = normalizeEmail_(SETUP_SUPER_ADMIN_EMAIL);
  var password = String(SETUP_SUPER_ADMIN_PASSWORD || '');
  if (!isEmail_(email)) throw new Error('SETUP_SUPER_ADMIN_EMAIL sahi nahi hai.');
  if (password.indexOf('CHANGE_ME') === 0) {
    throw new Error('Pehle SETUP_SUPER_ADMIN_PASSWORD mein naya password likhiye.');
  }
  initSuperAdmin(email, password);
  var msg = 'Super Admin password badal diya gaya: ' + email +
            '\nPurane browser sessions chalte rahenge — chahein to Master_Sessions tab' +
            '\nmein jaakar revoked = TRUE kar dijiye.';
  console.log(msg);
  return msg;
}

/**
 * Smoke test — bina frontend ke poora flow backend ke andar hi chala kar dekhta hai:
 * demo owner se login, products, ek bill, aur dashboard.
 * Demo tenant par hi chalta hai, aapke asli customers ko chhuta nahi.
 */
function VERIFY_BACKEND_WORKS() {
  var out = [];
  function say(l) { out.push(l); }
  function run(action, payload, token) {
    try {
      return handleRequest_({ action: action, payload: payload || {},
                              session_token: token || '', client_id: 'setup-verify' });
    } catch (e) { return errToEnvelope_(e); }
  }

  say('');
  say('========== BACKEND VERIFY ==========');

  var login = run('login', { email: 'demo@billops360.test', password: 'Demo@12345' });
  if (!login.ok) {
    say('FAIL: demo login nahi hua -> ' + login.message);
    say('Pehle ONE_CLICK_SETUP() chalaiye (SETUP_CREATE_DEMO_TENANT = true ke saath).');
    console.log(out.join('\n'));
    return out.join('\n');
  }
  var token = login.data.session_token;
  say('1. Login            : OK  (' + login.data.tenant.business_name + ')');
  say('   Trial bacha hua  : ' + login.data.access.days_left + ' din');

  var products = run('products_list', {}, token);
  say('2. Products         : ' + (products.ok ? products.data.count + ' items' : 'FAIL'));

  var menu = run('menu_list', {}, token);
  say('3. Menu             : ' + (menu.ok ? menu.data.count + ' items' : 'FAIL'));

  var rates = run('parking_rates_list', {}, token);
  say('4. Parking slabs    : ' + (rates.ok ? rates.data.count + ' categories' : 'FAIL'));

  var first = (products.ok && products.data.products.length) ? products.data.products[0] : null;
  if (first) {
    var bill = run('bill_create', {
      items: [{ product_id: first.product_id, qty: 1 }],
      payments: { cash: first.selling_price },
      idempotency_key: 'setup-verify-' + uuid_()
    }, token);
    if (bill.ok) {
      say('5. Test bill        : OK  ' + bill.data.bill.invoice_no +
          '  ' + formatInr_(bill.data.bill.net_amount));
      var voided = run('bill_void', {
        bill_id: bill.data.bill.bill_id, reason: 'Setup verification test bill',
        manager_pin: ''
      }, token);
      say('   Void (PIN check) : ' + (voided.code === 'FORBIDDEN'
            ? 'OK — bina manager PIN ke void block hua'
            : 'DHYAN DIJIYE: void bina PIN ke ho gaya'));
    } else {
      say('5. Test bill        : FAIL -> ' + bill.message);
    }
  }

  var dash = run('dashboard_summary', { range: '30D' }, token);
  say('6. Dashboard        : ' + (dash.ok ? 'OK  net ' +
      formatInr_(dash.data.totals.net) : 'FAIL'));

  var pack = run('report_pack', { range: '30D' }, token);
  say('7. Claude pack      : ' + (pack.ok ? 'OK  (' +
      pack.data.markdown.length + ' chars markdown)' : 'FAIL'));

  run('logout', {}, token);
  var afterLogout = run('products_list', {}, token);
  say('8. Logout           : ' + (afterLogout.code === 'UNAUTHORIZED'
        ? 'OK — token invalid ho gaya' : 'DHYAN DIJIYE: token abhi bhi chal raha hai'));

  say('');
  say('Sab OK dikhe to backend taiyaar hai. Ab Deploy kariye.');
  say('');
  console.log(out.join('\n'));
  return out.join('\n');
}

/* =========================================================================
 *  AUDIT_SHARING()
 *  -------------------------------------------------------------------
 *  Har sheet aur folder ki Drive sharing check karta hai.
 *  Rule: koi bhi sheet "Anyone with the link" par NAHI honi chahiye.
 *  Jab chaahe run kar sakte hain - kuch badalta nahi, sirf report deta hai.
 * ========================================================================= */
function AUDIT_SHARING() {
  var out = [];
  var bad = 0;

  function say(line) { out.push(line); }

  function describe(label, id) {
    if (!id) { say(label + ' : (ID set nahi hai)'); bad++; return; }
    var item = null;
    try { item = DriveApp.getFileById(id); }
    catch (e1) {
      try { item = DriveApp.getFolderById(id); }
      catch (e2) { say(label + ' : NOT FOUND (' + id + ')'); bad++; return; }
    }
    var access = String(item.getSharingAccess());
    var perm = String(item.getSharingPermission());
    var editors = item.getEditors().map(function (u) { return u.getEmail(); });
    var viewers = item.getViewers().map(function (u) { return u.getEmail(); });
    var risky = (access !== 'PRIVATE');
    if (risky) bad++;
    say(label);
    say('    access     : ' + access + (risky ? '   <<<< KHATRA' : '   (safe)'));
    say('    permission : ' + perm);
    say('    editors    : ' + (editors.length ? editors.join(', ') : 'koi nahi'));
    say('    viewers    : ' + (viewers.length ? viewers.join(', ') : 'koi nahi'));
  }

  say('');
  say('==========================================================');
  say('  SHARING AUDIT - ' + nowIso_() + ' IST');
  say('==========================================================');
  say('');

  describe('Master Sheet', prop_('MASTER_SHEET_ID'));
  describe('Tenant DB folder', prop_('SAAS_DB_FOLDER_ID'));
  describe('Backup folder', prop_('SAAS_BACKUP_FOLDER_ID'));

  var tenants = Repo_Master().readAll(MT.TENANTS);
  say('');
  say('Tenant sheets : ' + tenants.length);
  for (var i = 0; i < tenants.length; i++) {
    describe('  ' + tenants[i].tenant_id + ' - ' + tenants[i].business_name,
             tenants[i].tenant_sheet_id);
  }

  say('');
  say('==========================================================');
  say(bad === 0
    ? '  RESULT: SAB PRIVATE HAI. Koi public link nahi mila.'
    : '  RESULT: ' + bad + ' item private nahi hai - turant theek kijiye.');
  say('==========================================================');

  var text = out.join('\n');
  Logger.log(text);
  return text;
}

/******************************************************************************
 * CREATE_DEMO_TENANT - a complete, realistic restaurant to try things on.
 * ---------------------------------------------------------------------------
 * A blank account is a bad way to judge a till. With one menu item and no
 * tables everything looks fine, and the problems that actually matter -
 * a menu that takes two taps too many to reach, a floor plan that does not
 * fit, a report with nothing in it - only show up with real volume.
 *
 * So this builds a dhaba that could open tomorrow: a menu across six
 * sections, three rooms of tables, and staff with PINs so the waiter phone
 * flow can be walked without setting anything up by hand.
 *
 * Run it from the editor. The credentials go to the execution log, which
 * only this Google account can read, rather than being returned to a caller.
 * Safe to run more than once: each run makes a separate demo.
 *****************************************************************************/
function CREATE_DEMO_TENANT() {
  var stamp = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'ddHHmm');
  var email = 'demo' + stamp + '@billops360.test';
  var password = 'Demo@' + stamp + 'x';

  var made = provisionTenant_({
    business_name: 'Sharma Family Dhaba (Demo)',
    business_type: 'ALL_IN_ONE',
    owner_name: 'Rajesh Sharma',
    email: email,
    mobile: ('9' + stamp + '0000').substring(0, 10),
    password: password,
    state_code: '02',
    gstin: '',
    address: 'Near Bus Stand, Mall Road',
    city: 'Shimla',
    pincode: '171001',
    terms_accepted_at: nowIso_(new Date()),
    signup_source: 'DEMO'
  });

  var repo = made.repo;
  var tenant = made.tenant;

  seedDemoMenu_(repo);
  seedDemoTables_(repo);
  seedDemoProducts_(repo);
  var staff = seedDemoStaff_(tenant);
  seedDemoSettings_(repo);

  Logger.log('================ DEMO ACCOUNT READY ================');
  Logger.log('Business : ' + tenant.business_name + '  (' + tenant.tenant_id + ')');
  Logger.log('Sign in  : ' + email);
  Logger.log('Password : ' + password);
  Logger.log('Staff PINs:');
  for (var i = 0; i < staff.length; i++) {
    Logger.log('  ' + staff[i].name + ' (' + staff[i].role + ') PIN ' + staff[i].pin);
  }
  Logger.log('Sheet    : ' + tenant.tenant_sheet_id);
  Logger.log('====================================================');
  return email;
}

function seedDemoMenu_(repo) {
  /* Prices and GST rates a Himachal dhaba would actually charge. Long names
     on purpose: a menu of "Item 1" hides every layout problem there is. */
  var menu = [
    ['STARTER', 'Paneer Tikka (8 pc)', 'VEG', 280, 5, 'KITCHEN'],
    ['STARTER', 'Hara Bhara Kabab', 'VEG', 220, 5, 'KITCHEN'],
    ['STARTER', 'Chilli Paneer Dry', 'VEG', 260, 5, 'KITCHEN'],
    ['STARTER', 'Chicken Tikka (8 pc)', 'NONVEG', 340, 5, 'KITCHEN'],
    ['STARTER', 'Tandoori Chicken (Half)', 'NONVEG', 380, 5, 'KITCHEN'],
    ['STARTER', 'Fish Amritsari', 'NONVEG', 420, 5, 'KITCHEN'],

    ['MAIN', 'Paneer Butter Masala', 'VEG', 280, 5, 'KITCHEN'],
    ['MAIN', 'Shahi Paneer', 'VEG', 290, 5, 'KITCHEN'],
    ['MAIN', 'Dal Makhani', 'VEG', 220, 5, 'KITCHEN'],
    ['MAIN', 'Kadhai Vegetable', 'VEG', 240, 5, 'KITCHEN'],
    ['MAIN', 'Palak Paneer', 'VEG', 270, 5, 'KITCHEN'],
    ['MAIN', 'Butter Chicken', 'NONVEG', 360, 5, 'KITCHEN'],
    ['MAIN', 'Kadhai Chicken', 'NONVEG', 340, 5, 'KITCHEN'],
    ['MAIN', 'Mutton Rogan Josh', 'NONVEG', 460, 5, 'KITCHEN'],
    ['MAIN', 'Egg Curry (2 eggs)', 'NONVEG', 180, 5, 'KITCHEN'],

    ['BREAD', 'Tandoori Roti', 'VEG', 20, 5, 'KITCHEN'],
    ['BREAD', 'Butter Naan', 'VEG', 45, 5, 'KITCHEN'],
    ['BREAD', 'Garlic Naan', 'VEG', 60, 5, 'KITCHEN'],
    ['BREAD', 'Laccha Paratha', 'VEG', 50, 5, 'KITCHEN'],
    ['BREAD', 'Missi Roti', 'VEG', 35, 5, 'KITCHEN'],

    ['RICE', 'Jeera Rice', 'VEG', 160, 5, 'KITCHEN'],
    ['RICE', 'Veg Biryani', 'VEG', 240, 5, 'KITCHEN'],
    ['RICE', 'Chicken Biryani', 'NONVEG', 320, 5, 'KITCHEN'],
    ['RICE', 'Steamed Rice', 'VEG', 120, 5, 'KITCHEN'],

    ['DRINKS', 'Masala Chai', 'VEG', 30, 5, 'BAR'],
    ['DRINKS', 'Sweet Lassi (Glass)', 'VEG', 80, 5, 'BAR'],
    ['DRINKS', 'Fresh Lime Soda', 'VEG', 70, 5, 'BAR'],
    ['DRINKS', 'Cold Drink (300 ml)', 'VEG', 40, 12, 'BAR'],
    ['DRINKS', 'Mineral Water (1 ltr)', 'VEG', 20, 0, 'BAR'],

    ['DESSERT', 'Gulab Jamun (2 pc)', 'VEG', 90, 5, 'KITCHEN'],
    ['DESSERT', 'Gajar Halwa', 'VEG', 120, 5, 'KITCHEN'],
    ['DESSERT', 'Ice Cream (Vanilla)', 'VEG', 80, 18, 'BAR']
  ];

  var rows = [];
  for (var i = 0; i < menu.length; i++) {
    var m = menu[i];
    rows.push({
      item_id: newId_('MEN', 6),
      code: 'M' + pad_(String(i + 1), 3),
      name: m[1], category: m[0], food_type: m[2],
      variants_json: '[]', addons_json: '[]', combo_json: '[]',
      price: m[3],
      /* Delivery costs the kitchen a packing box and an aggregator cut, so
         a real dhaba charges more for it. */
      price_takeaway: 0,
      price_delivery: round2_(m[3] * 1.1),
      available_in: '', gst_rate: m[4], hsn_code: '996331',
      station: m[5], prep_minutes: m[0] === 'DRINKS' ? 3 : 15,
      is_sold_out: false, is_active: true, description: '',
      sort_order: i + 1,
      created_at: nowIso_(new Date()), updated_at: nowIso_(new Date())
    });
  }
  repo.appendMany(TT.MENU, rows);
}

function seedDemoTables_(repo) {
  var plan = [['AC Hall', 'A', 8, 4], ['Garden', 'G', 6, 6], ['Family Room', 'F', 4, 8]];
  var rows = [];
  var order = 1;
  for (var p = 0; p < plan.length; p++) {
    for (var n = 1; n <= plan[p][2]; n++) {
      rows.push({
        table_id: newId_('TBL', 6), section_name: plan[p][0],
        table_name: plan[p][1] + n, capacity: plan[p][3],
        status: 'FREE', current_order_id: '', current_kot_count: 0,
        guest_count: 0, waiter_user_id: '', occupied_since: '',
        merged_into: '', sort_order: order++, is_active: true, notes: ''
      });
    }
  }
  repo.appendMany(TT.TABLES, rows);
}

function seedDemoProducts_(repo) {
  /* A dhaba counter sells a few packaged things too, so the retail side of
     the demo is not empty either. */
  var items = [
    ['Bisleri Water 1L', 'DRINKS', 20, 18, 100],
    ['Lays Classic 52g', 'SNACKS', 20, 12, 60],
    ['Dairy Milk 25g', 'SNACKS', 20, 18, 80],
    ['Amul Butter 100g', 'GROCERY', 62, 12, 24],
    ['Parle-G 100g', 'SNACKS', 10, 18, 120]
  ];
  var rows = [];
  for (var i = 0; i < items.length; i++) {
    rows.push({
      product_id: newId_('PRD', 6), sku: 'SKU' + pad_(String(i + 1), 3),
      barcode: '', name: items[i][0], category: items[i][1], brand: '',
      unit: 'pcs', hsn_code: '', gst_rate: items[i][3], cess_rate: 0,
      mrp: items[i][2], purchase_price: round2_(items[i][2] * 0.78),
      selling_price: items[i][2], tax_inclusive: true,
      opening_stock: items[i][4], current_stock: items[i][4],
      low_stock_alert: 10, batch_no: '', expiry_date: '', supplier_id: '',
      is_active: true,
      created_at: nowIso_(new Date()), updated_at: nowIso_(new Date()), notes: ''
    });
  }
  repo.appendMany(TT.PRODUCTS, rows);
}

function seedDemoStaff_(tenant) {
  /* Staff with PINs already set, so the waiter phone flow can be walked
     without a manager having to set one up by hand first. */
  var people = [
    ['Suresh Verma', 'suresh', 'MANAGER', '4821'],
    ['Pooja Thakur', 'pooja', 'CASHIER', '5937'],
    ['Ravi Kumar', 'ravi', 'WAITER', '7316'],
    ['Anil Negi', 'anil', 'WAITER', '2684'],
    ['Mohan Lal', 'mohan', 'KITCHEN', '9142']
  ];
  var repo = Repo_Master();
  var out = [];
  var stamp = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'ddHHmm');

  for (var i = 0; i < people.length; i++) {
    var cred = makeCredential_('Staff@1234');
    var pin = makeCredential_(people[i][3]);
    repo.append(MT.USERS, {
      user_id: newId_('USR', 6), tenant_id: tenant.tenant_id,
      full_name: people[i][0],
      email: people[i][1] + stamp + '@billops360.test',
      mobile: '', role: people[i][2],
      pass_hash: cred.hash, pass_salt: cred.salt,
      pin_hash: pin.hash, pin_salt: pin.salt,
      status: 'ACTIVE', email_verified: true, must_reset: false,
      failed_attempts: 0, locked_until: '', last_login_at: '',
      created_at: nowIso_(new Date()), updated_at: nowIso_(new Date()),
      created_by: 'DEMO', notes: ''
    });
    out.push({ name: people[i][0], role: people[i][2], pin: people[i][3] });
  }
  return out;
}

function seedDemoSettings_(repo) {
  var patch = [
    ['dining.service_charge_enabled', true, 'BOOL'],
    ['dining.service_charge_pct', 5, 'NUMBER'],
    ['dining.packaging_charge', 20, 'NUMBER'],
    ['invoice.show_sno', true, 'BOOL'],
    ['invoice.footer_note', 'Thank you, please visit again.', 'TEXT'],
    ['biz.fssai_no', '12345678901234', 'TEXT']
  ];
  for (var i = 0; i < patch.length; i++) {
    var row = repo.findOne(TT.SETTINGS, 'setting_key', patch[i][0]);
    if (row) {
      repo.updateWhere(TT.SETTINGS, 'setting_key', patch[i][0],
                       { setting_value: String(patch[i][1]),
                         updated_at: nowIso_(new Date()) });
    } else {
      repo.append(TT.SETTINGS, {
        setting_key: patch[i][0], setting_value: String(patch[i][1]),
        value_type: patch[i][2],
        updated_at: nowIso_(new Date()), updated_by: 'DEMO'
      });
    }
  }
}
