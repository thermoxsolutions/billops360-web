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
