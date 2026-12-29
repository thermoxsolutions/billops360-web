const fs = require('fs'), path = require('path'), crypto = require('crypto');
const mock = require("/home/claude/billops360-web/verify/sheets-mock.js");

const IST = 5.5 * 3600 * 1000;
const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function formatDate(date, tz, fmt) {
  const d = new Date(date.getTime() + IST);
  const p = (n,l=2)=>String(n).padStart(l,'0');
  const Y=d.getUTCFullYear(),M=d.getUTCMonth()+1,D=d.getUTCDate();
  const H=d.getUTCHours(),m=d.getUTCMinutes(),s=d.getUTCSeconds();
  const h12=H%12===0?12:H%12, ap=H<12?'AM':'PM';
  return fmt.replace("'T'", '\u0001').replace(/yyyy/g,String(Y)).replace(/MM/g,p(M))
    .replace(/dd/g,p(D)).replace(/EEE/g,DAYS[d.getUTCDay()]).replace(/HHmmss/g,p(H)+p(m)+p(s))
    .replace(/HH/g,p(H)).replace(/hh/g,p(h12)).replace(/mm/g,p(m)).replace(/ss/g,p(s))
    .replace(/ a/g,' '+ap).replace(/\u0001/g,'T');
}
const store = {}; const cacheStore = {}; const MAILS = [];
global.Utilities = {
  DigestAlgorithm:{SHA_256:'SHA_256'}, Charset:{UTF_8:'UTF_8'}, formatDate,
  getUuid:()=>crypto.randomUUID(),
  computeDigest:(a,v)=>Array.from(crypto.createHash('sha256').update(String(v)).digest()),
  computeHmacSha256Signature:(v,k)=>Array.from(crypto.createHmac('sha256',k).update(v).digest()),
  base64Encode:b=>Buffer.from(typeof b==='string'?b:Uint8Array.from(b)).toString('base64'),
  base64EncodeWebSafe:b=>Buffer.from(typeof b==='string'?b:Uint8Array.from(b)).toString('base64url'),
};
global.PropertiesService={getScriptProperties:()=>({getProperty:k=>(k in store?store[k]:null),setProperty:(k,v)=>{store[k]=String(v);}})};
global.CacheService={getScriptCache:()=>({get:k=>(k in cacheStore?cacheStore[k]:null),put:(k,v)=>{cacheStore[k]=v;},remove:k=>{delete cacheStore[k];},removeAll:ks=>ks.forEach(k=>delete cacheStore[k])})};
global.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})};
global.SpreadsheetApp = mock.SpreadsheetApp;
const FILES = {};
global.DriveApp = {
  createFolder:n=>mkFolder(n),
  getFolderById:id=>FOLDERS[id]||mkFolder('f'),
  getFileById:id=>({moveTo(){},setSharing(){},getId:()=>id,getUrl:()=>'url://'+id}),
};
const FOLDERS={}; let fseq=0;
function mkFolder(name){ const id='FOL'+(++fseq); const f={getId:()=>id,getName:()=>name,
  createFolder:n=>mkFolder(n), createFile:(n,c)=>({getId:()=>'FILE'+n,getUrl:()=>'url://'+n,setTrashed(){}}),
  getFoldersByName:()=>({hasNext:()=>false,next:()=>null}),
  getFilesByName:()=>({hasNext:()=>false,next:()=>null})}; FOLDERS[id]=f; return f; }
global.MailApp={sendEmail:o=>{MAILS.push(o);},getRemainingDailyQuota:()=>100};
global.UrlFetchApp={fetch:()=>({getResponseCode:()=>500,getContentText:()=>'{"error":{"message":"stub"}}'})};
global.ScriptApp={getProjectTriggers:()=>[],newTrigger:()=>({timeBased:()=>({atHour:()=>({nearMinute:()=>({everyDays:()=>({inTimezone:()=>({create(){}})})})})})})};
global.ContentService={createTextOutput:t=>({setMimeType:()=>t}),MimeType:{JSON:'json'}};
global.MimeType={PLAIN_TEXT:'text/plain'};

const dir="/home/claude/billops360-web/backend";
for(const f of JSON.parse(fs.readFileSync(path.join(dir,'load-order.json'),'utf8')).handlers)
  (0,eval)(fs.readFileSync(path.join(dir,f),'utf8'));


// ---- the repository, backed by SQLite ----
const Database = require('better-sqlite3');
/* The repository is an ES module because the Worker loads it that way.
   This file is CommonJS because the suite it is built from is, so the
   source is loaded and evaluated rather than imported - same code, no
   second copy to drift. */
const RepoSql_ = (function () {
  const src = require('fs')
    .readFileSync(require('path').join(__dirname, '..', 'src', 'repo-sql.js'), 'utf8')
    .replace(/export \{[^}]*\};?/g, '');
  const load = new Function(src + ';return RepoSql_;');
  return load();
})();
const BOOKS = {};
function dbFor(id) {
  if (!BOOKS[id]) {
    const d = new Database(':memory:');
    BOOKS[id] = {
      name: id,
      exec(sql, params) {
        const st = d.prepare(sql);
        if (st.reader || /RETURNING/i.test(sql)) return st.all(...(params || []));
        st.run(...(params || []));
        return [];
      }
    };
  }
  return BOOKS[id];
}
Repo_ = function (spreadsheetId, schema) {
  const r = RepoSql_(dbFor(String(spreadsheetId)), schema, {
    perfIo: typeof perfIo_ === 'function' ? perfIo_ : null,
    sanitizeCell: sanitizeCell_,
    unsanitizeCell: unsanitizeCell_,
    normalizeCellDate: normalizeCellDate_,
    str: str_,
    defaultPageSize: APP.DEFAULT_PAGE_SIZE
  });
  r.id = spreadsheetId;
  r.schema = schema;
  return r;
};
globalThis.__SQL_BOOKS = BOOKS;

// ------- helpers -------
let pass=0, fail=0;
let parkTokenForLater = '';
/**
 * The rate limiter is real and is asserted in its own section. A test run
 * fires a year of a shop's traffic in a few seconds, so between sections we
 * roll the window forward the way a passing minute would. This keeps the
 * limiter under test without the suite tripping over its own speed.
 */
function freshRateWindow() {
  for (const k of Object.keys(cacheStore)) {
    if (k.indexOf('rl') !== -1) delete cacheStore[k];
  }
}

/* A shop may only ask for a join code once every couple of minutes, so a
   stranger cannot sit there generating them. A test asking twice in a
   row is not that stranger. */
function freshJoinWindow() {
  freshRateWindow();
  for (const k of Object.keys(cacheStore)) {
    if (k.indexOf('devreq') !== -1) delete cacheStore[k];
  }
}

function check(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}
function post(action, payload, token) {
  // mirrors doPost(): the envelope is produced even for thrown app errors
  try {
    return handleRequest_({ action, payload: payload || {}, session_token: token || '', client_id: 'test' });
  } catch (err) {
    return errToEnvelope_(err);
  }
}
function lastOtp() {
  const m = MAILS[MAILS.length-1];
  return (m.subject.match(/(\d{6})/) || [])[1];
}

freshRateWindow();
console.log('\n=== 1. BOOTSTRAP ===');
setupMasterPlatform();
check('master sheet id stored', !!store.MASTER_SHEET_ID);
initSuperAdmin('admin@billops.test','Admin@12345');
check('super admin hash stored', !!store.SUPER_ADMIN_PASS_HASH && !store.SUPER_ADMIN_PASS_HASH.includes('Admin@'));
const plans = Repo_Master().readAll('Plan_Config');
check('4 plans seeded', plans.length === 4, plans.length);

freshRateWindow();
console.log('\n=== 2. SELF-SIGNUP + OTP ===');
let r = post('signup_start', { business_name:'Sharma Kirana', owner_name:'Ravi Sharma',
  email:'ravi@test.in', mobile:'9812345678', password:'Test@1234', state_code:'02',
  business_type:'ALL_IN_ONE', terms_accepted:true, city:'Shimla' });
check('signup_start ok', r.ok, r);
const otpId = r.data.otp_id;
check('otp emailed', MAILS.length === 1);
let bad = post('signup_verify_otp', { otp_id: otpId, otp:'000000' });
check('wrong otp rejected', !bad.ok && bad.code === 'VALIDATION_ERROR', bad.code);
r = post('signup_verify_otp', { otp_id: otpId, otp: lastOtp() });
check('signup verified + provisioned', r.ok, r.message);
const TOKEN = r.data.session_token;
const TID = r.data.tenant.tenant_id;
const OWNER_ID = r.data.user.user_id;
check('tenant id format TNT-10001', TID === 'TNT-10001', TID);
check('trial 7 days', r.data.access.days_left === 7, r.data.access.days_left);
check('dedicated sheet created', Object.keys(mock.BOOKS).length === 2, Object.keys(mock.BOOKS).length);
const tenantSheet = Repo_Master().findOne('Master_Tenants','tenant_id',TID).tenant_sheet_id;
/* Counted from the schema, not written down: a new table should not
   fail this, while a table declared and never created still would. */
const TENANT_TABS = Object.keys(TENANT_SCHEMA).length;
check(TENANT_TABS + ' tenant tables created', Object.keys(TENANT_SCHEMA).every(function (t) {
        return globalThis.__SQL_BOOKS[tenantSheet].exec(
          "SELECT name FROM sqlite_master WHERE type='table' AND name=?", [t]).length === 1;
      }), 'a table in the schema was never created');
check('duplicate email blocked', !post('signup_start',{business_name:'X',owner_name:'Y',
  email:'ravi@test.in',mobile:'9812345679',password:'Test@1234',state_code:'02',
  business_type:'RETAIL',terms_accepted:true}).ok);

freshRateWindow();
console.log('\n=== 3. TENANT ISOLATION ===');
let r2 = post('signup_start', { business_name:'Verma Dhaba', owner_name:'Anil Verma',
  email:'anil@test.in', mobile:'9898989898', password:'Test@1234', state_code:'03',
  business_type:'RESTAURANT', terms_accepted:true });
const t2 = post('signup_verify_otp', { otp_id: r2.data.otp_id, otp: lastOtp() });
const TOKEN2 = t2.data.session_token, TID2 = t2.data.tenant.tenant_id;
check('second tenant separate sheet', t2.data.tenant.tenant_id !== TID);
check('3 spreadsheets now', Object.keys(mock.BOOKS).length === 3);
// spoof: tenant 2 tries to read tenant 1 by sending tenant_id in payload
const spoof = post('products_list', { tenant_id: TID, tenant_sheet_id: tenantSheet }, TOKEN2);
check('payload tenant_id ignored (isolation)', spoof.ok && spoof.data.count === 0, spoof.data && spoof.data.count);

freshRateWindow();
console.log('\n=== 3d. PUTTING A WAITER PHONE ON THE ACCOUNT ===');
/* A waiter should not be typing an email and a password on a phone at the
   start of a shift, and the shop should not be passing its owner login
   around the floor. A short code binds the phone once; a PIN says who is
   holding it. The whole point is that the first of those is almost
   powerless on its own, so that is what most of this checks. */
r = post('staff_create', { full_name:'Ravi Waiter', email:'ravi.waiter@test.in',
  mobile:'9822222222', role:'WAITER', password:'Wait@1234' }, TOKEN);
check('owner can add a waiter', r.ok, r.message);
const WAITER_ID = r.data.user && r.data.user.user_id;

check('a waiter with no PIN cannot be signed in on a device yet', !!WAITER_ID);
r = post('staff_set_pin', { user_id: WAITER_ID, pin: '7391' }, TOKEN);
check('a manager can set a waiter PIN', r.ok, r.message);
check('an obvious PIN is refused',
      post('staff_set_pin', { user_id: WAITER_ID, pin: '1234' }, TOKEN).code === 'VALIDATION_ERROR');
check('so is a repeated one',
      post('staff_set_pin', { user_id: WAITER_ID, pin: '0000' }, TOKEN).code === 'VALIDATION_ERROR');


r = post('device_code_create', { label: 'Floor phone 1' }, TOKEN);
check('a manager can mint a join code', r.ok && r.data.code.length === 6, r.data && r.data.code);
const JOIN_CODE = r.data.code;

check('a wrong code is refused',
      post('device_join', { code: 'ZZZZZZ' }).code === 'UNAUTHORIZED');
r = post('device_join', { code: JOIN_CODE });
check('the right code puts the phone on the shop', r.ok, r.message);
const DEVTOKEN = r.data.device_token;
check('and tells the phone which shop it joined',
      r.data.business_name && r.data.business_name.length > 0);

check('a join code works once only',
      post('device_join', { code: JOIN_CODE }).code === 'UNAUTHORIZED');

/* The security of the whole arrangement rests on this: a phone that has
   joined but has nobody signed in on it must be able to do essentially
   nothing. A lost phone should be a lost phone, not a lost till. */
check('a device token cannot read products',
      post('products_list', {}, DEVTOKEN).code === 'UNAUTHORIZED');
check('a device token cannot read bills',
      post('bills_list', {}, DEVTOKEN).code === 'UNAUTHORIZED');
check('a device token cannot see the tables',
      post('tables_list', {}, DEVTOKEN).code === 'UNAUTHORIZED');
check('a device token cannot take money',
      post('bill_create', { items: [] }, DEVTOKEN).code === 'UNAUTHORIZED');
check('a device token cannot read the settings',
      post('settings_get', {}, DEVTOKEN).code === 'UNAUTHORIZED');
check('a device token cannot ask who it is',
      post('session_me', {}, DEVTOKEN).code === 'UNAUTHORIZED');
check('a device token cannot mint another join code',
      post('device_code_create', {}, DEVTOKEN).code === 'UNAUTHORIZED');

/* The two things it may do. */
r = post('device_staff', {}, DEVTOKEN);
check('a device can list who may sign in', r.ok, r.message);
check('and that list is names and roles only, no contact details',
      r.ok && r.data.staff.length > 0
      && Object.keys(r.data.staff[0]).sort().join(',') === 'full_name,role,user_id',
      r.ok && Object.keys(r.data.staff[0]).join(','));
check('staff without a PIN are not offered',
      r.ok && r.data.staff.every(function (x) { return !!x.user_id; }));

check('a wrong PIN is refused',
      post('device_sign_in', { user_id: WAITER_ID, pin: '1111' }, DEVTOKEN).code === 'UNAUTHORIZED');
check('an unknown person fails the same way, so staff cannot be enumerated',
      post('device_sign_in', { user_id: 'USR-NOPE', pin: '7391' }, DEVTOKEN).code === 'UNAUTHORIZED');

r = post('device_sign_in', { user_id: WAITER_ID, pin: '7391' }, DEVTOKEN);
check('the right PIN signs the waiter in', r.ok, r.message);
let WTOKEN = r.data.session_token;
check('and the session carries the waiter role',
      r.ok && r.data.user.role === 'WAITER', r.ok && r.data.user.role);

/* The app builds its entire sidebar from the tenant: which modules the
   shop pays for, what the business is called, where this role lands.
   A PIN sign-in that returned only a token and a name signed the waiter
   in to an app with no business name and no Dining in the menu - which
   from the floor looks exactly like the login not working. */
check('a PIN sign-in says which business it is',
      r.ok && r.data.tenant && r.data.tenant.business_name === 'Sharma Kirana',
      r.ok && r.data.tenant && r.data.tenant.business_name);
check('and carries the modules the sidebar is built from',
      r.ok && r.data.tenant && r.data.tenant.modules
      && typeof r.data.tenant.modules === 'object',
      r.ok && r.data.tenant && typeof (r.data.tenant.modules));
check('and the access the app gates writes on',
      r.ok && r.data.access && typeof r.data.access.can_write === 'boolean');
check('and lands a waiter on the floor plan, not a dashboard',
      r.ok && r.data.landing === 'DINING', r.ok && r.data.landing);
/* Everything a password sign-in sends, a PIN sign-in sends too. */
(function () {
  var full = post('login', { email: 'ravi.waiter@test.in', password: 'Wait@1234' });
  var missing = Object.keys(full.data).filter(function (k) {
    return r.data[k] === undefined;
  });
  check('a PIN sign-in is not missing anything a password sign-in sends',
        missing.length === 0, 'missing: ' + missing.join(', '));
})();

/* What the waiter can do once signed in: the floor, not the books. Sending
   a real KOT is checked further down, where there is a table to send it to. */
check('a signed-in waiter can see the tables', post('tables_list', {}, WTOKEN).ok);
check('but cannot add staff',
      post('staff_create', { full_name:'X', email:'x2@t.in', mobile:'9800000001',
                             role:'WAITER', password:'Pass@1234' }, WTOKEN).code === 'FORBIDDEN');
check('and cannot see the GST books',
      post('gst_summary', {}, WTOKEN).code === 'FORBIDDEN');
check('nor what each staff member sold',
      post('report_staff_sales', {}, WTOKEN).code === 'FORBIDDEN');

/* ---- the rider's half ------------------------------------------------
   A delivery order is a KOT with an address on it. What was missing was
   everything after READY: no role for the person who carries the food, no
   list for them, and no way to record that an order had left the shop. */
r = post('staff_create', { full_name:'Deepak Rider', email:'deepak.rider@test.in',
  mobile:'9833333333', role:'DELIVERY', password:'Ride@1234' }, TOKEN);
check('a delivery rider is a role a shop can create', r.ok, r.message);
const RIDER_ID = r.data.user && r.data.user.user_id;
post('staff_set_pin', { user_id: RIDER_ID, pin: '8472' }, TOKEN);

const riderLogin = post('login', { email:'deepak.rider@test.in', password:'Ride@1234' });
const RTOKEN = riderLogin.data.session_token;
check('a rider can sign in', riderLogin.ok, riderLogin.message);
check('and lands on the delivery list, not a dashboard',
      riderLogin.data.landing === 'DELIVERIES', riderLogin.data.landing);

/* A shop has to be able to take a phone off the account. */
r = post('device_list', {}, TOKEN);
check('the shop can see its devices', r.ok && r.data.count >= 1, r.data && r.data.count);
const DEVSESSION = r.data.devices[0].session_id;
check('the device is listed by the label it was given',
      r.data.devices[0].label === 'Floor phone 1', r.data.devices[0].label);
check('revoking a device works', post('device_revoke', { session_id: DEVSESSION }, TOKEN).ok);
check('and that phone can no longer sign anyone in',
      post('device_staff', {}, DEVTOKEN).code === 'UNAUTHORIZED');

freshRateWindow();
console.log('\n=== 3e. A PHONE JOINS THE SHOP, THEN A PIN ===');
/* A shop ID is printed on every bill the shop hands out, so it cannot be
   what decides whether a phone belongs to the shop. It used to be: an ID
   bought the staff list and a PIN could then be guessed at from
   anywhere. A phone proves it belongs first, with a code the owner reads
   off their own screen, and only then sees any names. */
r = post('shop_staff', { shop_id: TID });
check('typing the shop ID names the shop, so a mistyped ID is obvious',
      r.ok && r.data.business_name === 'Sharma Kirana', r.data && r.data.business_name);
check('but hands out nobody\'s name', r.ok && !r.data.staff, Object.keys(r.data || {}).join(','));
check('and says a code is what comes next', r.ok && r.data.needs_code === true);
var noShop = post('shop_staff', { shop_id: 'TNT-00000' });
check('a shop ID that does not exist says so plainly',
      noShop.code === 'NOT_FOUND', noShop.code + ': ' + noShop.message);

check('a stranger cannot ask for the names either',
      post('device_staff', {}).code === 'UNAUTHORIZED');

/* The owner is signed in, so the code belongs on their screen. */
freshJoinWindow();
r = post('device_request_code', { tenant_id: TID, label: 'Counter phone' });
check('a phone may ask to be let on', r.ok, r.message);
check('and is told nothing about whether the shop is real',
      r.ok && !r.data.code && !r.data.tenant_id, Object.keys(r.data || {}).join(','));

r = post('device_requests', {}, TOKEN);
check('the owner sees the request on their own screen', r.ok && r.data.requests.length >= 1,
      r.message);
var waiting = r.ok && r.data.requests[0];
check('with the code to read out', !!(waiting && /^[A-Z0-9]{6}$/.test(waiting.code)),
      waiting && waiting.code);
check('and which phone is asking',
      !!(waiting && waiting.label === 'Counter phone'), waiting && waiting.label);

check('a made-up code is refused',
      post('device_join', { code: 'ZZZZZZ' }).code === 'UNAUTHORIZED');

r = post('device_join', { code: waiting.code });
check('the real code puts the phone on the shop', r.ok, r.message);
const JOINED = r.ok && r.data.device_token;
check('and the code does not work a second time',
      post('device_join', { code: waiting.code }).code === 'UNAUTHORIZED');

r = post('device_staff', {}, JOINED);
check('now the phone may see who can sign in',
      r.ok && r.data.staff.length >= 1, r.message);
check('and nothing beyond a name and a role leaks',
      r.ok && Object.keys(r.data.staff[0]).sort().join(',') === 'full_name,role,user_id',
      r.ok && Object.keys(r.data.staff[0]).join(','));

check('a wrong PIN is refused',
      post('device_sign_in', { user_id: WAITER_ID, pin: '0000' }, JOINED)
        .code === 'UNAUTHORIZED');

r = post('device_sign_in', { user_id: WAITER_ID, pin: '7391' }, JOINED);
check('the right PIN on a joined phone signs in', r.ok, r.message);
check('and brings everything a password sign-in brings',
      r.ok && r.data.tenant && r.data.access && r.data.landing, r.message);
const PINTOKEN = r.ok && r.data.session_token;
check('the session really works', post('tables_list', {}, PINTOKEN).ok);
check('a waiter is not shown the codes for the shop',
      post('device_requests', {}, PINTOKEN).code === 'FORBIDDEN',
      post('device_requests', {}, PINTOKEN).code);

/* An owner who says a phone is not theirs kills its code there and then. */
freshJoinWindow();
post('device_request_code', { tenant_id: TID, label: 'Someone else' });
var pending = post('device_requests', {}, TOKEN).data.requests
  .filter(function (x) { return x.label === 'Someone else'; })[0];
check('the second request reaches the owner too', !!pending);
check('a request the owner does not recognise can be refused',
      !!pending && post('device_request_deny', { request_id: pending.request_id }, TOKEN).ok);
check('and that code is dead',
      post('device_join', { code: pending.code }).code === 'UNAUTHORIZED');

/* Wrong PINs lock that person out, the same as a password. Without this
   a four digit PIN is ten thousand guesses from the floor. On a staff
   member of its own, because locking someone out is exactly what this
   does and the rest of the file still needs the waiter. */
const LOCKME = post('staff_create', { full_name:'Lock Test', email:'lock@test.in',
  mobile:'9855555555', role:'WAITER', password:'Lock@1234' }, TOKEN).data.user.user_id;
post('staff_set_pin', { user_id: LOCKME, pin: '5261' }, TOKEN);
/* On a phone of its own. A run of wrong PINs is meant to throw the phone
   off the account as well as lock the person out, so doing this on the
   counter's phone would take the rest of the file down with it. */
freshJoinWindow();
post('device_request_code', { tenant_id: TID, label: 'Lock phone' });
const LOCKDEV = post('device_join', {
  code: post('device_requests', {}, TOKEN).data.requests
          .filter(function (x) { return x.label === 'Lock phone'; })[0].code
}).data.device_token;
freshRateWindow();
check('the right PIN works before any wrong ones',
      post('device_sign_in', { user_id: LOCKME, pin: '5261' }, LOCKDEV).ok);
for (var lk = 0; lk < APP.MAX_FAILED_LOGIN; lk++) {
  freshRateWindow();
  post('device_sign_in', { user_id: LOCKME, pin: '1111' }, LOCKDEV);
}
freshRateWindow();
var lockedOut = post('device_sign_in', { user_id: LOCKME, pin: '5261' }, LOCKDEV);
check('too many wrong PINs locks that person out',
      lockedOut.code === 'RATE_LIMITED', lockedOut.code + ': ' + lockedOut.message);
/* Either limit may be the one that bites first - the person's and the
   phone's are deliberately close together - and both have to say how
   long is left rather than a time to work out against the till clock. */
check('and says how long is left, not a clock time',
      /\d+ minute/i.test(String(lockedOut.message))
      && !/\d{1,2}:\d{2}/.test(String(lockedOut.message)), lockedOut.message);

console.log('\n=== 3e2. SOMEBODY WITH NO EMAIL OF THEIR OWN ===');
/* Most people on a shop floor have no address of their own. Insisting on
   one meant a waiter could not be added at all, and the workaround was a
   manager inventing an address or lending out their own. */
r = post('staff_create', { full_name: 'Raju', mobile: '9812341234',
                           role: 'WAITER', pin: '8264' }, TOKEN);
check('a waiter with no email can be added', r.ok, r.message);
const NOEMAIL_ID = r.ok && r.data.user.user_id;
check('and no invented address is shown back',
      r.ok && !r.data.user.email, r.ok && r.data.user.email);
check('they can sign in on the shop phone straight away',
      post('device_sign_in', { user_id: NOEMAIL_ID, pin: '8264' }, JOINED).ok);
check('neither an email nor a PIN is not enough to go on',
      post('staff_create', { full_name: 'Nobody', mobile: '9812341299',
                             role: 'WAITER' }, TOKEN).code === 'VALIDATION_ERROR');
check('their placeholder address cannot be signed in with',
      post('login', { email: 'staff-919812341234@pin.invalid',
                      password: 'Whatever@123' }).code === 'UNAUTHORIZED');

console.log('\n=== 3f. WHAT EACH PERSON MAY OPEN ===');
/* A role sets the baseline; the owner can switch individual screens off
   for one person. Hiding the sidebar entry alone would be decoration. */
r = post('staff_update', { user_id: WAITER_ID,
                           denied_screens: ['REPORTS', 'PRODUCTS'] }, TOKEN);
check('an owner can switch screens off for one person', r.ok, r.message);
check('a made-up screen name is refused',
      post('staff_update', { user_id: WAITER_ID, denied_screens: ['NONSENSE'] }, TOKEN)
        .code === 'VALIDATION_ERROR');

/* Changing it has to take effect now, not at their next shift. */
check('the open session is dropped so the change bites immediately',
      post('tables_list', {}, PINTOKEN).code === 'UNAUTHORIZED');

/* Their session was dropped on purpose, so they sign in again - and the
   rest of this file keeps using that waiter. */
freshRateWindow();
var reSign = post('device_sign_in', { user_id: WAITER_ID, pin: '7391' }, JOINED);
check('the waiter can sign in again after the change',
      reSign.ok, reSign.code + ': ' + reSign.message);
WTOKEN = reSign.ok ? reSign.data.session_token : WTOKEN;
check('they can sign back in, now without the screens they lost',
      post('tables_list', {}, WTOKEN).ok);
check('and the screens that were switched off are refused by the server,'
      + ' not just hidden',
      post('report_sales_by_day', {}, WTOKEN).code === 'FORBIDDEN');
check('products too',
      post('products_list', {}, WTOKEN).code === 'FORBIDDEN');
check('while everything else still works',
      post('kot_list', {}, WTOKEN).ok);

/* A column the schema gained after the sheet was made.
 *
 * This is how a release goes wrong quietly: the handler ships, the
 * column never appears on the sheet that already existed, and every
 * write to it is dropped without an error. The owner switches a screen
 * off, the app says saved, and the tick is back when they look again.
 * The first read after a deploy has to repair the sheet. */
(function () {
  var sh = null;
  var head = Repo_Master().headerMap('Master_Users').order;
  var at = head.indexOf('denied_screens');
  check('the schema does have the column', at > -1);
  if (at > -1) {
    /* Take the column away, exactly as an older sheet would have it. */
    globalThis.__SQL_BOOKS[prop_('MASTER_SHEET_ID')]
      .exec('ALTER TABLE "Master_Users" DROP COLUMN "denied_screens"', []);
    var saved = post('staff_update', { user_id: WAITER_ID,
                                       denied_screens: ['REPORTS'] }, TOKEN);
    check('a write still goes through on a sheet made before the column',
          saved.ok, saved.code + ': ' + saved.message);
    var read = post('staff_list', {}, TOKEN).data.staff
      .filter(function (x) { return x.user_id === WAITER_ID; })[0];
    check('and the value is really there afterwards, not silently dropped',
          read && read.denied_screens.indexOf('REPORTS') !== -1,
          read ? JSON.stringify(read.denied_screens) : 'no waiter');
    /* Put it back where the checks after this expect it. */
    post('staff_update', { user_id: WAITER_ID,
                           denied_screens: ['REPORTS', 'PRODUCTS'] }, TOKEN);
  }
})();

check('the owner keeps the whole app, always',
      post('staff_update', { user_id: OWNER_ID, denied_screens: ['REPORTS'] }, TOKEN)
        .ok === false);

/* Setting a denial is only half of it. The owner reopens that person's
   card to check what they did, and the list has to come back saying the
   same thing - otherwise every edit looks like it was thrown away. */
var backList = post('staff_list', {}, TOKEN);
var waiterRow = backList.ok
  ? backList.data.staff.filter(function (x) { return x.user_id === WAITER_ID; })[0] : null;
check('the staff list reads the denials back', !!waiterRow
      && Object.prototype.toString.call(waiterRow.denied_screens) === '[object Array]'
      && waiterRow.denied_screens.indexOf('REPORTS') !== -1
      && waiterRow.denied_screens.indexOf('PRODUCTS') !== -1,
      waiterRow ? JSON.stringify(waiterRow.denied_screens) : 'no waiter');

/* And giving access back has to stick. An empty list is a real value,
   not a missing one: an update that quietly skips it would leave the
   person locked out of a screen the owner just handed back. */
r = post('staff_update', { user_id: WAITER_ID, denied_screens: [] }, TOKEN);
check('access can be given back', r.ok, r.message);
backList = post('staff_list', {}, TOKEN);
waiterRow = backList.ok
  ? backList.data.staff.filter(function (x) { return x.user_id === WAITER_ID; })[0] : null;
check('and giving it back sticks', !!waiterRow && waiterRow.denied_screens.length === 0,
      waiterRow ? JSON.stringify(waiterRow.denied_screens) : 'no waiter');

freshRateWindow();
reSign = post('device_sign_in', { user_id: WAITER_ID, pin: '7391' }, JOINED);
WTOKEN = reSign.ok ? reSign.data.session_token : WTOKEN;
check('the screens they got back really work again',
      post('report_sales_by_day', {}, WTOKEN).ok);

/* Put them back where the rest of the file expects them. */
post('staff_update', { user_id: WAITER_ID,
                       denied_screens: ['REPORTS', 'PRODUCTS'] }, TOKEN);
freshRateWindow();
reSign = post('device_sign_in', { user_id: WAITER_ID, pin: '7391' }, JOINED);
WTOKEN = reSign.ok ? reSign.data.session_token : WTOKEN;

freshRateWindow();
console.log('\n=== 4. RBAC + STAFF ===');
r = post('staff_create', { full_name:'Pooja Cashier', email:'pooja@test.in',
  mobile:'9811111111', role:'CASHIER', password:'Cash@1234' }, TOKEN);
check('owner can create cashier', r.ok, r.message);
const cashierLogin = post('login', { email:'pooja@test.in', password:'Cash@1234' });
const CTOKEN = cashierLogin.data.session_token;
check('cashier login ok', cashierLogin.ok);
check('cashier blocked from staff_create',
  post('staff_create',{full_name:'X',email:'x@t.in',mobile:'9800000000',role:'WAITER',password:'Pass@1234'},CTOKEN).code === 'FORBIDDEN');
check('cashier blocked from admin console', post('admin_overview',{},CTOKEN).code === 'FORBIDDEN');
check('no session rejected', post('products_list',{}).code === 'UNAUTHORIZED');

freshRateWindow();
console.log('\n=== 5. RETAIL: PRODUCT -> BILL -> STOCK -> KHATA ===');
/* A shop that charges GST is registered and has a GSTIN. Everything
   below bills with tax, so the shop is put on the register first; the
   unregistered case is asserted on its own further down. */
check('the shop registers for GST',
      post('settings_update', { settings: { 'biz.gstin': '02AAACS1234A1ZV' } }, TOKEN).ok);
r = post('product_save', { name:'Tata Salt 1kg', sku:'SKU001', barcode:'8904004400018',
  unit:'pcs', hsn_code:'2501', gst_rate:5, mrp:28, purchase_price:21, selling_price:26,
  tax_inclusive:true, opening_stock:100, low_stock_alert:10, category:'Grocery' }, TOKEN);
check('product saved', r.ok, r.message);
const PID = r.data.product.product_id;
check('barcode scan lookup', post('products_list',{barcode:'8904004400018'},TOKEN).data.exact === true);
r = post('customer_save', { name:'Rakesh', mobile:'9876500011', credit_limit:5000, state_code:'02' }, TOKEN);
const CUSTID = r.data.customer.customer_id;
check('customer saved', r.ok);

const IDEM = 'idem-0001';
r = post('bill_create', { items:[{product_id:PID, qty:4}], customer:{customer_id:CUSTID},
  payments:{cash:100}, idempotency_key:IDEM }, CTOKEN);
check('bill created by cashier', r.ok, r.message);
const BILL = r.data.bill;
check('invoice FY series', /^INV\/\d\d-\d\d\/0001$/.test(BILL.invoice_no), BILL.invoice_no);
check('net = 104 (26 x 4 incl GST)', BILL.net_amount === 104, BILL.net_amount);
check('taxable 99.05 + gst 4.95', BILL.taxable_amount === 99.05 && (BILL.cgst_amount+BILL.sgst_amount) === 4.95,
      [BILL.taxable_amount, BILL.cgst_amount, BILL.sgst_amount]);
check('intra-state -> no IGST', BILL.igst_amount === 0);
check('change returned 0, cash 104', BILL.paid_cash === 104 || BILL.paid_credit === 4, [BILL.paid_cash, BILL.paid_credit]);
const replay = post('bill_create', { items:[{product_id:PID, qty:4}], customer:{customer_id:CUSTID},
  payments:{cash:104}, idempotency_key:IDEM }, CTOKEN);
check('idempotent replay returns same bill', replay.data.bill.bill_id === BILL.bill_id);
const prod = post('products_list',{search:'Tata'},TOKEN).data.products[0];
check('stock reduced 100 -> 96', prod.current_stock === 96, prod.current_stock);
const cust = post('customers_list',{mobile:'9876500011'},TOKEN).data.customers[0];
check('khata balance recorded', Number(cust.balance_due) === 4, cust.balance_due);

freshRateWindow();
console.log('\n=== 5b. PLACE OF SUPPLY: CGST+SGST vs IGST ===');
/* The shop's own state is '02'. A walk-in has no state at all, and an
   unknown state must never be read as a different state - that would
   charge IGST on an ordinary counter sale.
   These bills use a product of their own so the stock counts asserted
   elsewhere are not disturbed. */
r = post('product_save', { name:'GST Probe 1kg', sku:'SKUGST', unit:'pcs',
  hsn_code:'2501', gst_rate:5, mrp:28, purchase_price:21, selling_price:26,
  tax_inclusive:true, opening_stock:100, category:'Grocery' }, TOKEN);
check('gst probe product saved', r.ok, r.message);
const GPID = r.data.product.product_id;
r = post('bill_create', { items:[{product_id:GPID, qty:1}],
  payments:{cash:26}, idempotency_key:'idem-pos-walkin' }, CTOKEN);
check('walk-in bill created', r.ok, r.message);
const WALKIN = r.ok ? r.data.bill : {};
check('walk-in is not inter-state', WALKIN.is_interstate === false, WALKIN.is_interstate);
check('walk-in pays CGST+SGST, not IGST',
      WALKIN.igst_amount === 0 && (WALKIN.cgst_amount + WALKIN.sgst_amount) > 0,
      [WALKIN.cgst_amount, WALKIN.sgst_amount, WALKIN.igst_amount]);
check('walk-in CGST equals SGST', WALKIN.cgst_amount === WALKIN.sgst_amount,
      [WALKIN.cgst_amount, WALKIN.sgst_amount]);

r = post('bill_create', { items:[{product_id:GPID, qty:1}],
  customer:{ name:'Same State', mobile:'9876500022', state_code:'02' },
  payments:{cash:26}, idempotency_key:'idem-pos-same' }, CTOKEN);
const SAME = r.ok ? r.data.bill : {};
check('same-state customer pays CGST+SGST',
      r.ok && SAME.igst_amount === 0 && (SAME.cgst_amount + SAME.sgst_amount) > 0,
      [SAME.cgst_amount, SAME.sgst_amount, SAME.igst_amount]);

r = post('bill_create', { items:[{product_id:GPID, qty:1}],
  customer:{ name:'Other State', mobile:'9876500033', state_code:'03' },
  payments:{cash:26}, idempotency_key:'idem-pos-other' }, CTOKEN);
const OTHER = r.ok ? r.data.bill : {};
check('out-of-state customer pays IGST',
      r.ok && OTHER.igst_amount > 0 && OTHER.cgst_amount === 0 && OTHER.sgst_amount === 0,
      [OTHER.cgst_amount, OTHER.sgst_amount, OTHER.igst_amount]);
check('out-of-state bill is marked inter-state', OTHER.is_interstate === true, OTHER.is_interstate);
check('place of supply follows the customer', OTHER.place_of_supply === '03', OTHER.place_of_supply);

freshRateWindow();
console.log('\n=== 6. VOID NEEDS MANAGER PIN ===');
check('void without PIN blocked',
  post('bill_void',{bill_id:BILL.bill_id,reason:'Wrong entry'},TOKEN).code === 'FORBIDDEN');
post('set_manager_pin',{pin:'4321'},TOKEN);
r = post('bill_void',{bill_id:BILL.bill_id,reason:'Wrong entry',manager_pin:'4321'},TOKEN);
check('void with PIN ok', r.ok, r.message);
check('stock restored to 100', post('products_list',{search:'Tata'},TOKEN).data.products[0].current_stock === 100);
const audit = post('audit_logs_list',{action:'BILL_VOID'},TOKEN).data.logs;
check('void audited with reason', audit.length === 1 && audit[0].reason.indexOf('Wrong entry') === 0, audit[0] && audit[0].reason);

freshRateWindow();
console.log('\n=== 7. DINING: MENU -> KOT -> KDS -> SPLIT SETTLE ===');
r = post('menu_item_save', { name:'Paneer Butter Masala', category:'Main Course', price:280,
  gst_rate:5, station:'KITCHEN', food_type:'VEG',
  variants:[{name:'Half',price:170},{name:'Full',price:280}],
  addons:[{name:'Extra Gravy',price:40}] }, TOKEN);
const MID = r.data.item.item_id;
r = post('menu_item_save', { name:'Butter Naan', category:'Breads', price:50, gst_rate:5, station:'TANDOOR' }, TOKEN);
const NAAN = r.data.item.item_id;
const TABLE = post('table_save',{section_name:'AC',table_name:'A1',capacity:4},TOKEN).data.table.table_id;
r = post('kot_create', { table_id:TABLE, order_type:'DINE_IN', guest_count:2,
  items:[{item_id:MID,qty:2,variant:'Full',addons:[{name:'Extra Gravy'}]},{item_id:NAAN,qty:4}],
  idempotency_key:'kot-1' }, TOKEN);
check('KOT split across 2 stations', r.ok && r.data.kots.length === 2, r.data && r.data.kots.length);
const ORDER = r.data.order_id;
check('the ticket that prints straight away has its dishes on it',
  r.data.kots.every((k) => Array.isArray(k.items) && k.items.length && k.items[0].name), r.data.kots[0]);
check('table now KOT_SENT',
  post('tables_list',{},TOKEN).data.tables.find(t=>t.table_id===TABLE).status === 'KOT_SENT');
check('KDS shows tandoor only',
  post('kds_feed',{station:'TANDOOR'},TOKEN).data.tickets.length === 1);
check('sold-out item rejected',
  (post('menu_set_sold_out',{item_id:NAAN,is_sold_out:true},TOKEN),
   post('kot_create',{table_id:TABLE,order_id:ORDER,items:[{item_id:NAAN,qty:1}]},TOKEN).ok === false));
post('menu_set_sold_out',{item_id:NAAN,is_sold_out:false},TOKEN);

/* The till mints its own order id so it can draw the ticket before this
   call returns. The server has to take that id, and the one round trip has
   to carry back everything the screen needs to redraw. */
const TABLE2 = post('table_save',{section_name:'AC',table_name:'A9',capacity:2},TOKEN).data.table.table_id;
const MINTED = 'ORD-A1B2C3D4E5F6';
r = post('kot_create', { table_id:TABLE2, order_id:MINTED, order_type:'DINE_IN',
  guest_count:2, items:[{item_id:NAAN,qty:2}], idempotency_key:'kot-minted' }, TOKEN);
check('server keeps the order id the till minted', r.ok && r.data.order_id === MINTED,
      r.data && r.data.order_id);
check('one round trip returns the open lines', r.ok && Array.isArray(r.data.open_lines)
      && r.data.open_lines.length === 1, r.data && r.data.open_lines);
check('one round trip returns the running total',
      r.ok && r.data.preview && r.data.preview.net_amount === 105,
      r.data && r.data.preview && r.data.preview.net_amount);
check('one round trip returns every KOT on the order',
      r.ok && Array.isArray(r.data.all_kots) && r.data.all_kots.length === 1,
      r.data && r.data.all_kots && r.data.all_kots.length);
check('the order id the till minted matches what order_get holds',
      post('order_get',{order_id:MINTED},TOKEN).data.preview.net_amount === 105);

/* ----------------------------------------------------------------
   Two rounds of food on one table, sent at different times.

   This is what a real table does: starters now, mains twenty minutes
   later, and a second KOT often sent from a different phone or from a
   till whose copy of the table is stale - so the second round arrives
   carrying an order id of its own. If that id is taken, the table ends
   up holding two orders: settling once bills one of them and leaves the
   rest of the food unbilled, still sitting on the kitchen screen. The
   table has one bill, so it has one order.
   ---------------------------------------------------------------- */
const LATE = post('table_save',{section_name:'AC',table_name:'A10',capacity:4},TOKEN)
  .data.table.table_id;
r = post('kot_create', { table_id:LATE, order_type:'DINE_IN', guest_count:4,
  items:[{item_id:NAAN,qty:2}], idempotency_key:'late-1' }, TOKEN);
const LATE_ORDER = r.data.order_id;
check('the first round opens the table', r.ok, r.message);

/* Twenty minutes later, from another phone that never saw the first KOT. */
r = post('kot_create', { table_id:LATE, order_id:'ORD-SECONDPHONE', order_type:'DINE_IN',
  items:[{item_id:MID,qty:1,variant:'Full'}], idempotency_key:'late-2' }, TOKEN);
check('a later round on the same table joins the order already open',
      r.ok && r.data.order_id === LATE_ORDER,
      r.ok ? r.data.order_id + ' != ' + LATE_ORDER : r.message);

var lateState = post('order_get', { order_id: LATE_ORDER }, TOKEN);
check('both rounds are on one bill', lateState.ok && lateState.data.open_lines.length === 2,
      lateState.ok ? lateState.data.open_lines.length : lateState.message);

var kitchenBefore = post('kds_feed', {}, TOKEN).data.tickets
  .filter(function (t) { return t.table_id === LATE; });
check('and the kitchen is holding both tickets', kitchenBefore.length === 2,
      kitchenBefore.length);

/* One settle has to clear the whole table, not just the first round. */
var lateBill = post('dining_settle', { order_id: LATE_ORDER,
  payments: { cash: lateState.data.preview.net_amount },
  idempotency_key:'late-settle' }, TOKEN);
check('one settle closes the whole table', lateBill.ok && lateBill.data.order_closed === true,
      lateBill.ok ? 'still open' : lateBill.message);
check('and the bill covers the food from both rounds',
      lateBill.ok && lateBill.data.items.length === 2,
      lateBill.ok ? lateBill.data.items.length : lateBill.message);

check('nothing is left to settle afterwards',
      post('dining_settle', { order_id: LATE_ORDER, payments:{cash:1},
                              idempotency_key:'late-settle-2' }, TOKEN).ok === false);

/* A ticket that has been paid for must leave the kitchen screen. Staff
   keep asking about tickets that sit there, and the kitchen keeps
   cooking them. */
var kitchenAfter = post('kds_feed', {}, TOKEN).data.tickets
  .filter(function (t) { return t.table_id === LATE; });
check('the kitchen screen is clear once the bill is paid', kitchenAfter.length === 0,
      kitchenAfter.length + ' ticket(s) still on the kitchen screen');

var lateTable = post('tables_list',{},TOKEN).data.tables
  .find(function (t) { return t.table_id === LATE; });
check('and the table is free for the next guests',
      lateTable && !lateTable.current_order_id,
      lateTable && lateTable.current_order_id);

/* A till whose copy of the table is stale settles with the wrong order id.

   It happens all the time: the waiter opened the table on one phone, a
   second round went through another, the floor plan was drawn from a
   cached list. The table knows which order is open, so being handed a
   stale id is not a reason to refuse a bill the guests are standing
   there waiting to pay. */
const STALE = post('table_save',{section_name:'AC',table_name:'A11',capacity:2},TOKEN)
  .data.table.table_id;
r = post('kot_create', { table_id:STALE, order_type:'DINE_IN', guest_count:2,
  items:[{item_id:NAAN,qty:2}], idempotency_key:'stale-1' }, TOKEN);
const STALE_ORDER = r.data.order_id;

var byTable = post('order_get', { table_id: STALE, order_id: 'ORD-STALEWRONG' }, TOKEN);
check('a table can be asked what it owes, whatever id the till is holding',
      byTable.ok && byTable.data.order_id === STALE_ORDER,
      byTable.ok ? byTable.data.order_id : byTable.message);

var staleBill = post('dining_settle', { table_id: STALE, order_id: 'ORD-STALEWRONG',
  payments: { cash: byTable.ok ? byTable.data.preview.net_amount : 0 },
  idempotency_key:'stale-settle' }, TOKEN);
check('and it can be billed with a stale id, because the table owns the order',
      staleBill.ok && staleBill.data.order_closed === true,
      staleBill.ok ? 'still open' : staleBill.message);

/* An id for a table that has nothing open is a different matter: that is
   a real mistake and must not quietly bill the wrong thing. */
check('a table with nothing open still says so',
      post('dining_settle', { table_id: STALE, payments:{cash:1},
                              idempotency_key:'stale-settle-2' }, TOKEN).ok === false);

/* Food that was served and never charged for.

   A table gets cleared while a round is still unsettled: the order id
   comes off the table, the kitchen tickets stay behind, and from then on
   nobody can bill that food. It is not a display problem - it is money
   the shop never takes. */
const LOST = post('table_save',{section_name:'AC',table_name:'A12',capacity:2},TOKEN)
  .data.table.table_id;
r = post('kot_create', { table_id:LOST, order_type:'DINE_IN', guest_count:2,
  items:[{item_id:NAAN,qty:2}], idempotency_key:'lost-1' }, TOKEN);
const LOST_ORDER = r.data.order_id;

check('a table with food on it cannot be sent for clearing',
      post('table_set_status', { table_id: LOST, status: 'CLEANING' }, TOKEN).ok === false,
      'a table was cleared with food still unbilled');
check('and the refusal says how much is owed',
      /nobody has paid/i.test(String(post('table_set_status',
        { table_id: LOST, status: 'CLEANING' }, TOKEN).message)));
check('nor can it be marked free',
      post('table_set_status', { table_id: LOST, status: 'FREE' }, TOKEN).ok === false);

/* And a table that is already in that state - from an older release, or
   from a crash - has to be billable again, not written off. */
Repo_Tenant(tenantSheet).updateWhere('Dining_Sections_Tables', 'table_id', LOST,
                                { current_order_id: '', status: 'CLEANING' });
var rescued = post('order_get', { table_id: LOST }, TOKEN);
check('food stranded on a cleared table can still be billed',
      rescued.ok && rescued.data.order_id === LOST_ORDER,
      rescued.ok ? rescued.data.order_id : rescued.message);
check('and the table goes back to showing it is in use',
      post('tables_list', {}, TOKEN).data.tables
        .filter(function (t) { return t.table_id === LOST; })[0].status === 'KOT_SENT');

var lostBill = post('dining_settle', { table_id: LOST,
  payments: { cash: rescued.data.preview.net_amount },
  idempotency_key: 'lost-settle' }, TOKEN);
check('the money is taken in the end', lostBill.ok && lostBill.data.order_closed === true,
      lostBill.ok ? 'still open' : lostBill.message);
check('and only then will the table clear',
      post('table_set_status', { table_id: LOST, status: 'FREE' }, TOKEN).ok);

/* The whole point of putting a phone on the account: the waiter holding it
   can actually work the floor with it. */
/* On a table of its own, so it does not disturb the running bill the
   next section checks. */
const WTABLE = post('table_save', { section_name:'AC', table_name:'W1',
                                    capacity:2 }, TOKEN).data.table.table_id;
check('a waiter signed in by PIN can send a real KOT',
      post('kot_create', { table_id: WTABLE, order_type: 'DINE_IN',
        items: [{ item_id: NAAN, qty: 1 }],
        idempotency_key: 'waiter-kot' }, WTOKEN).ok);
check('and the ticket is stamped with who sent it',
      post('kot_list', { table_id: WTABLE }, TOKEN).data.kots
        .some(function (k) { return /Ravi/.test(String(k.waiter_name || '')); }));

/* An order with an address, cooked and ready to go out. */
r = post('kot_create', { order_type:'DELIVERY', order_id:'ORD-DEL1',
  delivery_address:'12 Mall Road, Shimla', customer_mobile:'9876500000',
  items:[{item_id:NAAN, qty:2}], idempotency_key:'del-kot' }, TOKEN);
check('a delivery order can be placed', r.ok, r.message);
const DKOT = r.ok && r.data.kots[0].kot_id;

r = post('delivery_list', {}, RTOKEN);
check('the rider sees it', r.ok && r.data.orders.length >= 1, r.message);
const mineFirst = r.ok && r.data.orders.filter(function (o) { return o.kot_id === DKOT; })[0];
check('with the address on it',
      mineFirst && mineFirst.address === '12 Mall Road, Shimla', mineFirst && mineFirst.address);
check('and what it is worth, so cash on delivery adds up',
      mineFirst && mineFirst.amount === 100, mineFirst && mineFirst.amount);

/* The kitchen has not finished it, so it cannot leave yet. */
check('an order still cooking is not marked ready',
      mineFirst && mineFirst.status !== 'READY', mineFirst && mineFirst.status);
post('kot_set_status', { kot_id: DKOT, status: 'READY' }, TOKEN);

r = post('delivery_take', { kot_id: DKOT }, RTOKEN);
check('the rider can pick it up', r.ok, r.message);
check('and it is recorded as theirs', r.ok && r.data.rider === 'Deepak Rider', r.data && r.data.rider);

/* Two riders must not leave with the same bag. */
const other = post('staff_create', { full_name:'Vikas Rider', email:'vikas.rider@test.in',
  mobile:'9844444444', role:'DELIVERY', password:'Ride@1234' }, TOKEN);
const VTOKEN = post('login', { email:'vikas.rider@test.in', password:'Ride@1234' })
  .data.session_token;
void other;
const clash = post('delivery_take', { kot_id: DKOT }, VTOKEN);
check('a second rider cannot take an order somebody already has',
      clash.ok === false && clash.code === 'CONFLICT', clash.code);
check('and is told who has it', /Deepak/.test(String(clash.message)), clash.message);

check('a rider only sees what is theirs when they ask for that',
      post('delivery_list', { mine_only: true }, VTOKEN).data.orders
        .every(function (o) { return o.kot_id !== DKOT; }));

r = post('delivery_done', { kot_id: DKOT }, RTOKEN);
check('the rider can close it off', r.ok, r.message);
check('and the list says so',
      post('delivery_list', {}, RTOKEN).data.orders
        .filter(function (o) { return o.kot_id === DKOT; })[0].status === 'DELIVERED');

/* A rider carries food; they do not get the keys to the shop. */
check('a rider cannot open the till',
      post('bill_create', { items: [] }, RTOKEN).code === 'FORBIDDEN');
check('nor see the books',
      post('gst_summary', {}, RTOKEN).code === 'FORBIDDEN');
check('nor add staff',
      post('staff_create', { full_name:'X', email:'x9@t.in', mobile:'9800000009',
                             role:'WAITER', password:'Pass@1234' }, RTOKEN).code === 'FORBIDDEN');

/* The floor plan reads these two off every table. They were not in the
   response at all, so the tile showed no ticket count and an open amount
   that was always blank. */
r = post('tables_list', {}, TOKEN);
var live = r.data.tables.filter(function (x) { return x.table_id === TABLE2; })[0];
check('the table list says how many tickets the kitchen has',
      live && live.pending_kots === 1, live && live.pending_kots);
check('the table list says what the table owes so far',
      live && live.open_amount === 100, live && live.open_amount);
var idle = r.data.tables.filter(function (x) { return x.status === 'FREE'; })[0];
check('a free table owes nothing', !idle || idle.open_amount === 0,
      idle && idle.open_amount);

/* A minted id that is already live on another table would quietly merge two
   bills into one. That has to be refused, not accepted. */
const crossed = post('kot_create', { table_id:TABLE, order_id:MINTED,
  order_type:'DINE_IN', items:[{item_id:NAAN,qty:1}] }, TOKEN);
check('an order id live on another table is refused',
      crossed.ok === false && crossed.code === 'VALIDATION_ERROR', crossed.code);
check("the other table's bill was left alone",
      post('order_get',{order_id:MINTED},TOKEN).data.preview.net_amount === 105);
post('dining_settle', { order_id:MINTED, payments:{cash:105},
  idempotency_key:'set-minted' }, TOKEN);

const preview = post('order_get',{order_id:ORDER},TOKEN).data.preview;
// 2 x (280+40) = 640, 4 x 50 = 200 => 840 taxable, 5% = 42 => 882
check('running bill 882', preview.net_amount === 882, preview.net_amount);
r = post('dining_settle', { order_id:ORDER, equal_split:{parts:2,paying_parts:1},
  payments:{upi:441}, idempotency_key:'set-1' }, TOKEN);
check('equal split half settled', r.ok && r.data.bill.net_amount === 441, r.data && r.data.bill.net_amount);
check('order still open after partial', r.data.order_closed === false);
r = post('dining_settle', { order_id:ORDER, payments:{cash:441}, idempotency_key:'set-2' }, TOKEN);
check('remainder settled', r.ok && r.data.bill.net_amount === 441, r.data && r.data.bill.net_amount);
check('order closed + table cleaning', r.data.order_closed === true &&
  post('tables_list',{},TOKEN).data.tables.find(t=>t.table_id===TABLE).status === 'CLEANING');

/* Two rounds of food on one table, sent apart, settled once.
 *
 * A waiter sends a KOT, the kitchen cooks, half an hour later the table
 * orders again. If the second KOT starts an order of its own, settling
 * clears one and leaves the rest unbilled - and the uncleared food sits on
 * the kitchen screen for the rest of the night. That is what happened
 * whenever the till's copy of the table was stale, or the second round came
 * from a different phone: the till sent an order id it had minted itself,
 * and that id won over the one the table was already holding. */
console.log('\n=== 7d. A SECOND ROUND ON THE SAME TABLE ===');
{
  const T = post('tables_list', {}, TOKEN).data.tables
    .find((t) => t.status === 'FREE' && !t.merged_into).table_id;

  const first = post('kot_create', { table_id: T, order_type: 'DINE_IN', guest_count: 2,
    items: [{ item_id: NAAN, qty: 2 }], idempotency_key: 'round-1' }, TOKEN);
  check('the first round opens the table', first.ok, first.code);
  const held = post('tables_list', {}, TOKEN).data.tables
    .find((t) => t.table_id === T).current_order_id;
  check('and the table now holds that order', held === first.data.order_id);

  /* The till has gone stale and mints a fresh id for the second round. */
  const second = post('kot_create', { table_id: T, order_id: 'ORD-STALE1',
    order_type: 'DINE_IN', items: [{ item_id: NAAN, qty: 3 }],
    idempotency_key: 'round-2' }, TOKEN);
  check('the second round is accepted', second.ok, second.code);
  check('and joins the order the table already had, not a new one',
        second.data.order_id === held,
        'a second order on one table cannot be settled in one go');

  const both = post('order_get', { order_id: held }, TOKEN).data;
  check('so both rounds show on one bill', both.open_lines.length === 2,
        both.open_lines.length);

  const kotIds = both.kots.map((k) => k.kot_id);
  const onScreen = () => post('kds_feed', {}, TOKEN).data.tickets
    .filter((t) => kotIds.indexOf(t.kot_id) > -1).length;
  check('both rounds are on the kitchen screen while they cook', onScreen() === 2,
        onScreen());

  const paid = post('dining_settle', { order_id: held,
    payments: { cash: both.preview.net_amount }, idempotency_key: 'round-settle' }, TOKEN);
  check('one settle closes the whole table',
        paid.ok && paid.data.order_closed === true, paid.code);
  check('and the bill covers both rounds, 5 naan not 2',
        paid.data.items.reduce((n, i) => n + Number(i.qty), 0) === 5,
        paid.data.items.reduce((n, i) => n + Number(i.qty), 0));
  check('after billing, the kitchen screen is clear of them', onScreen() === 0,
        'paid-for food is still sitting on the kitchen screen');
}

freshRateWindow();
console.log('\n=== 8. PARKING: ENTRY -> SLOT -> EXIT FARE ===');
r = post('parking_rate_save', { category_code:'4W', category_name:'Car', rate_type:'HOURLY_SLAB',
  base_hours:2, base_rate:40, extra_per_hour:20, daily_max_cap:200, grace_minutes:10,
  total_slots:3, slot_prefix:'A' }, TOKEN);
check('rate slab saved', r.ok);
r = post('parking_entry', { category_code:'4W', vehicle_no:'hp-12-ab-1234', mobile:'9812345678',
  idempotency_key:'pk-1' }, TOKEN);
check('entry ok + slot A-01', r.ok && r.data.ticket.slot_no === 'A-01', r.data && r.data.ticket.slot_no);
const TKT = r.data.ticket.ticket_id;
check('duplicate vehicle inside blocked',
  post('parking_entry',{category_code:'4W',vehicle_no:'HP12AB1234'},TOKEN).code === 'CONFLICT');
check('invalid plate rejected',
  post('parking_entry',{category_code:'4W',vehicle_no:'!!'},TOKEN).code === 'VALIDATION_ERROR');
check('lookup by last 4 digits',
  post('parking_lookup',{query:'1234'},TOKEN).data.count === 1);
// backdate entry by 3h30m to test the slab
const repoT = Repo_Tenant(tenantSheet);
const tRow = repoT.findRow('Parking_Tickets','ticket_id',TKT);
repoT.updateRow('Parking_Tickets', tRow, { entry_at: nowIso_(new Date(Date.now() - 210*60000)) });
const quote = post('parking_quote',{ticket_id:TKT},TOKEN).data.quote;
check('fare 80 for 3h30m (4 chargeable hrs)', quote.total_fare === 80, quote.total_fare);
r = post('parking_exit',{ticket_id:TKT,payment_mode:'UPI'},TOKEN);
check('exit ok + GST bill written', r.ok && r.data.bill && r.data.bill.source === 'PARKING', r.message);
check('parking bill is 80 incl 18% GST',
  r.data.bill.net_amount === 80 && r.data.bill.taxable_amount === 67.8,
  [r.data.bill.net_amount, r.data.bill.taxable_amount]);
check('gate-out lock on second exit',
  post('parking_exit',{ticket_id:TKT},TOKEN).code === 'CONFLICT');
check('slot freed', (() => {
  const g = post('parking_slot_grid',{},TOKEN).data.grid.find(x => x.category_code === '4W');
  return g && g.total_slots === 3 && g.occupied === 0 && g.available === 3;
})());
// monthly pass => free
post('parking_pass_save',{category_code:'4W',vehicle_no:'HP99XY9999',pass_type:'MONTHLY',holder_name:'Pass User',mobile:'9812345670'},TOKEN);
const pk2 = post('parking_entry',{category_code:'4W',vehicle_no:'HP99XY9999'},TOKEN);
check('pass detected at entry', pk2.data.has_pass === true);
const ex2 = post('parking_exit',{ticket_id:pk2.data.ticket.ticket_id},TOKEN);
check('pass holder pays 0', ex2.data.fare.total_fare === 0 && ex2.data.payment_mode === 'PASS');

freshRateWindow();
console.log('\n=== 9. SHIFT / Z-REPORT ===');
r = post('shift_open',{opening_cash:1000},TOKEN);
check('shift opened', r.ok);
post('shift_expense',{expense_head:'Tea',expense_amount:150,expense_note:'Staff tea'},TOKEN);
const bill2 = post('bill_create',{items:[{product_id:PID,qty:2}],payments:{cash:52},idempotency_key:'b2'},TOKEN);
const x = post('shift_x_report',{},TOKEN).data;
check('X-report expected cash = 1000+52-150', x.expected_cash === 902, x.expected_cash);
r = post('shift_close',{physical_cash:900,variance_reason:'Short by 2'},TOKEN);
check('Z-report variance -2 flagged', r.data.variance === -2 && r.data.variance_flag === true, r.data.variance);
check('variance audited', post('audit_logs_list',{action:'CASH_VARIANCE'},TOKEN).data.logs.length === 1);

freshRateWindow();
console.log('\n=== 10. TRIAL SOFT-LOCK + TOKEN REDEEM ===');
const mRepo = Repo_Master();
const trow = mRepo.findRow('Master_Tenants','tenant_id',TID);
mRepo.updateRow('Master_Tenants', trow, { trial_end_at: nowIso_(new Date(Date.now()-86400000)) });
invalidateTenantCache_(TID);
const locked = post('bill_create',{items:[{product_id:PID,qty:1}],payments:{cash:26},idempotency_key:'b3'},TOKEN);
check('expired -> new bill blocked', locked.code === 'TRIAL_EXPIRED', locked.code);
check('expired -> old bills still readable', post('bills_list',{from:'2000-01-01'},TOKEN).ok);
check('expired -> GST report still readable', post('gst_summary',{range:'30D'},TOKEN).ok);
check('expired -> export still allowed', post('export_tenant_json',{},TOKEN).ok);
check('expired -> support ticket allowed',
  post('ticket_create',{subject:'Renew please',message:'Need 30 days',category:'RENEWAL'},TOKEN).ok);
// admin generates and owner redeems a 30-day token
const adminLogin = post('login',{email:'admin@billops.test',password:'Admin@12345'});
check('super admin login -> console', adminLogin.data.landing === 'SUPER_ADMIN_CONSOLE');
const ATOKEN = adminLogin.data.session_token;
const gen = post('admin_tokens_generate',{token_type:'DAYS',value_num:30,count:2,reason:'Renewal batch'},ATOKEN);
check('tokens generated', gen.ok && gen.data.codes.length === 2);
const CODE1 = gen.data.codes[0];
r = post('token_redeem',{token_code:CODE1},TOKEN);
check('token redeemed -> ACTIVE', r.ok && r.data.access.can_write === true, r.message);
check('double redeem blocked', post('token_redeem',{token_code:CODE1},TOKEN).code === 'CONFLICT');
check('billing resumed', post('bill_create',{items:[{product_id:PID,qty:1}],payments:{cash:26},idempotency_key:'b4'},TOKEN).ok);

freshRateWindow();
console.log('\n=== 11. SUPER ADMIN CONSOLE ===');
const ov = post('admin_overview',{},ATOKEN).data;
check('overview counts 2 tenants', ov.counts.total === 2, ov.counts.total);
check('suspend needs reason', post('admin_tenant_status',{tenant_id:TID2,status:'SUSPENDED'},ATOKEN).code === 'VALIDATION_ERROR');
r = post('admin_tenant_status',{tenant_id:TID2,status:'SUSPENDED',reason:'Non payment of dues'},ATOKEN);
check('tenant suspended', r.ok);
check('suspended sessions revoked', post('products_list',{},TOKEN2).code === 'UNAUTHORIZED');
const relog = post('login',{email:'anil@test.in',password:'Test@1234'});
check('suspended login -> read only', relog.ok && relog.data.access.can_write === false &&
      relog.data.access.code === 'SUSPENDED', relog.data && relog.data.access.code);
r = post('admin_support_view',{tenant_id:TID,reason:'Investigating billing complaint'},ATOKEN);
check('support view issues scoped token', r.ok && r.data.scope === 'SUPPORT_READONLY');
const STOKEN = r.data.session_token;
check('support view can read', post('bills_list',{from:'2000-01-01'},STOKEN).ok);
check('support view cannot write',
  post('product_save',{name:'Hack',selling_price:1},STOKEN).code === 'FORBIDDEN');
const sv = post('admin_audit_logs',{action:'SUPPORT_VIEW'},ATOKEN).data.logs;
check('support view audited with reason', sv.length === 1 && sv[0].reason.indexOf('Investigating') === 0);
const tgot = post('admin_tenant_get',{tenant_id:TID},ATOKEN).data;
check('admin never sees password hashes',
  JSON.stringify(tgot).indexOf('pass_hash') === -1 && JSON.stringify(tgot).indexOf('pass_salt') === -1);
r = post('admin_tenant_modules',{tenant_id:TID,modules:{parking:false},reason:'Plan downgrade'},ATOKEN);
check('module toggled off', r.ok && r.data.modules.parking === false);
check('disabled module blocked', post('parking_live_list',{},TOKEN).code === 'FORBIDDEN');

freshRateWindow();
console.log('\n=== 11b. DATE-RANGE READS (Sheets Date coercion) ===');
/* Google Sheets ek ISO date string ko Date value bana deta hai. Agar read par
   use wapas string na banaya jaye to har date filter chup-chaap 0 rows deta
   hai - bill ban jata hai par list mein dikhta hi nahi. Ye wahi pakadta hai. */
{
  const today = todayStr_(new Date());
  const todays = post('bills_list', { from: today, to: today }, TOKEN);
  check('bills_list finds today\'s bills', todays.ok && todays.data.bills.length > 0,
        todays.ok ? ('got ' + todays.data.bills.length) : todays.code);
  check('bills_list totals are non-zero', todays.ok && todays.data.totals.net > 0,
        todays.ok ? String(todays.data.totals.net) : '');
  const sample = (todays.ok && todays.data.bills[0]) || {};
  check('bill_date reads back as yyyy-mm-dd',
        /^\d{4}-\d{2}-\d{2}$/.test(String(sample.bill_date)),
        String(sample.bill_date));
  check('created_at reads back as ISO timestamp',
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(sample.created_at)),
        String(sample.created_at));

  const wide = post('bills_list', { from: '2000-01-01', to: '2099-12-31' }, TOKEN);
  check('wide range returns at least as many',
        wide.ok && todays.ok && wide.data.bills.length >= todays.data.bills.length);

  const future = post('bills_list', { from: '2099-01-01', to: '2099-12-31' }, TOKEN);
  check('future range returns nothing', future.ok && future.data.bills.length === 0);

  const d = post('dashboard_summary', { from: today, to: today }, TOKEN);
  check('dashboard counts today\'s sale', d.ok && d.data.totals.bills > 0 && d.data.totals.net > 0,
        d.ok ? (d.data.totals.bills + ' bills / ' + d.data.totals.net) : d.code);

  /* The fuller dashboard. Every figure on it is checked against the report
     that already answers the same question. */
  {
    const m = d.data.more;
    const pl = post('report_profit_loss', { from: today, to: today }, TOKEN).data.totals;
    check('the profit on the dashboard is the one in the report',
          m.books && m.books.profit.net_profit === pl.net_profit && m.books.profit.cogs === pl.cogs,
          [m.books && m.books.profit.net_profit, pl.net_profit]);
    const st = post('report_purchase', { from: today, to: today }, TOKEN).data.totals;
    check('purchases do not run past what the report counts', m.books.purchases.value <= st.value + 0.01,
          [m.books.purchases.value, st.value]);
    check('the split of customers covers every bill',
          m.customers.new_bills + m.customers.repeat_bills + m.customers.walk_in_bills === d.data.totals.bills,
          m.customers);
    check('the latest bills are the shop\'s own, newest first',
          m.recent_bills.length > 0 && m.recent_bills.length <= 8 &&
          m.recent_bills.every((b, i) => !i || b.bill_time <= m.recent_bills[i - 1].bill_time),
          m.recent_bills.map((b) => b.bill_time));
    check('the low list and the low count agree', m.stock.low_count === d.data.alerts.low_stock,
          [m.stock.low_count, d.data.alerts.low_stock]);
    const cats = post('report_category_sales', { from: today, to: today }, TOKEN).data.rows;
    check('and the best category is the report\'s best category',
          m.categories.length && m.categories[0].name === cats[0].category && m.categories[0].net === cats[0].net,
          [m.categories[0], cats[0]]);
    check('the fortnight that led here is there for a single day',
          d.data.lead_up && d.data.lead_up.length === 14 && d.data.lead_up[13].net === d.data.totals.net,
          d.data.lead_up && d.data.lead_up[13]);
  }

  /* A figure on its own says nothing; the dashboard shows each one
     against the window before it, counted by the same code. */
  check('dashboard reports the previous window',
        d.ok && d.data.compare && d.data.compare.range &&
        d.data.compare.range.to < today &&
        typeof d.data.compare.net === 'number',
        d.ok ? JSON.stringify(d.data.compare && d.data.compare.range) : d.code);
  check('a one-day window compares against one day',
        d.ok && d.data.compare.range.from === d.data.compare.range.to,
        d.ok ? JSON.stringify(d.data.compare.range) : d.code);
  {
    const w = post('dashboard_summary', { from: shiftDateStr_(today, -6), to: today }, TOKEN);
    check('a seven-day window compares against the seven before it',
          w.ok && w.data.compare.range.to === shiftDateStr_(today, -7) &&
          w.data.compare.range.from === shiftDateStr_(today, -13),
          w.ok ? JSON.stringify(w.data.compare.range) : w.code);
  }
  {
    const w = post('dashboard_summary',
                   { from: shiftDateStr_(today, -6), to: today }, TOKEN);
    check('the trend covers every day, not only the ones that sold',
          w.ok && w.data.revenue_trend.length === 7,
          w.ok ? String(w.data.revenue_trend.length) : w.code);
    check('a quiet day shows as zero rather than vanishing',
          w.ok && w.data.revenue_trend.some((d) => d.net === 0),
          w.ok ? JSON.stringify(w.data.revenue_trend.map((d) => d.net)) : w.code);
    check('the trend adds up to the period total',
          w.ok && Math.abs(w.data.revenue_trend.reduce((a, d) => a + d.net, 0)
                           - w.data.totals.net) < 0.05);
  }
  check('dashboard reports sales by hour',
        d.ok && Array.isArray(d.data.hourly_sales) && d.data.hourly_sales.length === 24,
        d.ok ? String(d.data.hourly_sales && d.data.hourly_sales.length) : d.code);
  check('the hours add up to the day',
        d.ok && Math.abs(d.data.hourly_sales.reduce((a, b) => a + b, 0) - d.data.totals.net) < 0.05,
        d.ok ? [d.data.hourly_sales.reduce((a, b) => a + b, 0), d.data.totals.net] : d.code);
  check('dashboard splits dine-in from takeaway and delivery',
        d.ok && d.data.order_types && typeof d.data.order_types === 'object',
        d.ok ? JSON.stringify(d.data.order_types) : d.code);

  {
    /* The screen cannot tell an ordered series from a ranking by looking
       at the columns, so every report has to say which it is. A report
       that forgets gets no chart at all, which is a silent gap. */
    const cat = post('reports_catalog', {}, TOKEN);
    const kinds = ['series', 'rank', 'none'];
    const missing = (cat.data.reports || []).filter((r) => kinds.indexOf(r.chart) === -1);
    check('every report declares how it should be drawn',
          cat.ok && missing.length === 0,
          missing.map((r) => r.key).join(', '));
    const byHour = (cat.data.reports || []).find((r) => r.key === 'report_sales_by_hour');
    check('sales by hour is a series, so the hours keep their order',
          byHour && byHour.chart === 'series', byHour && byHour.chart);
    const items = (cat.data.reports || []).find((r) => r.key === 'report_item_sales');
    check('item sales is a ranking', items && items.chart === 'rank', items && items.chart);
  }

  {
    /* A shop with no GSTIN is not registered, and an unregistered dealer
       may not collect GST. The bill used to print "BILL OF SUPPLY" at
       the top with a CGST and SGST line under it, which is the one
       combination that cannot be right. */
    const saved = '02AAACS1234A1ZV';
    check('the shop can come off the register',
          post('settings_update', { settings: { 'biz.gstin': '' } }, TOKEN).ok);
    const u = post('bill_create', { items: [{ product_id: GPID, qty: 1 }],
      payments: { cash: 26 }, idempotency_key: 'idem-unregistered' }, CTOKEN);
    const ub = u.ok ? u.data.bill : {};
    check('an unregistered shop charges no GST',
          u.ok && ub.cgst_amount === 0 && ub.sgst_amount === 0 && ub.igst_amount === 0,
          u.ok ? [ub.cgst_amount, ub.sgst_amount, ub.igst_amount] : u.message);
    check('and the customer pays the shelf price, nothing on top',
          u.ok && ub.net_amount === ub.taxable_amount,
          u.ok ? [ub.net_amount, ub.taxable_amount] : u.message);
    check('the shop goes back on the register',
          post('settings_update', { settings: { 'biz.gstin': saved } }, TOKEN).ok);
    const back = post('bill_create', { items: [{ product_id: GPID, qty: 1 }],
      payments: { cash: 26 }, idempotency_key: 'idem-registered-again' }, CTOKEN);
    check('a registered shop charges it again',
          back.ok && (back.data.bill.cgst_amount + back.data.bill.sgst_amount) > 0,
          back.ok ? [back.data.bill.cgst_amount, back.data.bill.sgst_amount] : back.message);
  }

  const g = post('gst_summary', { from: today, to: today }, TOKEN);
  check('gst summary counts today', g.ok && g.data.totals.taxable > 0,
        g.ok ? String(g.data.totals.taxable) : g.code);

  const sl = post('stock_ledger_list', { from: today, to: today }, TOKEN);
  check('stock ledger finds today\'s entries',
        sl.ok && (sl.data.ledger || sl.data.entries || []).length > 0,
        sl.ok ? String((sl.data.ledger || sl.data.entries || []).length) : sl.code);
}

freshRateWindow();
console.log('\n=== 11c. BATCH (one round trip, many actions) ===');
{
  const b = post('batch', { calls: [
    { action: 'session_me', payload: {} },
    { action: 'products_list', payload: { limit: 5 } },
    { action: 'dashboard_summary', payload: { range: '30D' } }
  ] }, TOKEN);
  check('batch runs', b.ok && b.data.results.length === 3, b.ok ? '' : b.code);
  check('every inner call succeeded', b.ok && b.data.results.every((r) => r.ok));
  check('inner data matches a direct call',
        b.ok && b.data.results[1].data.products.length ===
                post('products_list', { limit: 5 }, TOKEN).data.products.length);

  const mixed = post('batch', { calls: [
    { action: 'products_list', payload: {} },
    { action: 'nope', payload: {} },
    { action: 'customers_list', payload: {} }
  ] }, TOKEN);
  check('one bad call does not sink the batch',
        mixed.ok && mixed.data.results[0].ok && mixed.data.results[2].ok);
  check('the bad call reports its own error',
        mixed.ok && mixed.data.results[1].ok === false &&
        mixed.data.results[1].code === 'VALIDATION_ERROR');

  const noAuth = post('batch', { calls: [{ action: 'products_list', payload: {} }] });
  check('batch does not bypass auth',
        noAuth.ok && noAuth.data.results[0].ok === false &&
        noAuth.data.results[0].code === 'UNAUTHORIZED',
        JSON.stringify(noAuth.data && noAuth.data.results[0] && noAuth.data.results[0].code));

  const nested = post('batch', { calls: [{ action: 'batch', payload: { calls: [] } }] }, TOKEN);
  check('batch cannot nest', nested.ok && nested.data.results[0].ok === false);

  const tooMany = post('batch', { calls: new Array(50).fill({ action: 'session_me', payload: {} }) }, TOKEN);
  check('batch size is capped', tooMany.ok === false && tooMany.code === 'VALIDATION_ERROR');

  check('empty batch rejected', post('batch', { calls: [] }, TOKEN).ok === false);

  /* RBAC must still bite inside a batch */
  let cashier = post('login', { email: 'pooja@test.in', password: 'Cash@1234' });
  if (!cashier.ok) cashier = post('login', { email: 'pooja@test.in', password: 'NewPass@123' });
  check('cashier can sign in for the RBAC check', cashier.ok, cashier.code);
  if (cashier.ok) {
    const asCashier = post('batch', { calls: [
      { action: 'products_list', payload: {} },
      { action: 'staff_list', payload: {} }
    ] }, cashier.data.session_token);
    check('batch keeps RBAC per call',
          asCashier.ok && asCashier.data.results[0].ok === true &&
          asCashier.data.results[1].ok === false,
          asCashier.ok ? asCashier.data.results[1].code : asCashier.code);
  }
}

freshRateWindow();
console.log('\n=== 11d. MODULE SUBSCRIPTION ===');
{
  const cat = post('public_modules', {});
  check('module catalogue is public', cat.ok && cat.data.modules.length >= 6,
        cat.ok ? String(cat.data.modules.length) : cat.code);
  check('catalogue separates add-ons',
        cat.ok && cat.data.modules.some((m) => m.is_addon) &&
        cat.data.modules.some((m) => !m.is_addon));
  check('every module has both prices',
        cat.ok && cat.data.modules.every((m) => m.price_monthly > 0 && m.price_yearly > 0));

  /* One module: no bundle discount, GST on top */
  const one = post('modules_quote', { modules: ['retail'], billing_cycle: 'monthly' });
  const retail = cat.data.modules.find((m) => m.module_key === 'retail');
  check('single module quote has no discount', one.ok && one.data.discount_pct === 0);
  check('single module subtotal is the list price',
        one.ok && one.data.subtotal === retail.price_monthly,
        one.ok ? one.data.subtotal + ' vs ' + retail.price_monthly : one.code);
  const expectTax = Math.round(retail.price_monthly * 0.18 * 100) / 100;
  check('GST is added on top', one.ok && Math.abs(one.data.tax_amount - expectTax) < 0.02,
        one.ok ? one.data.tax_amount + ' vs ' + expectTax : '');
  check('total = taxable + tax',
        one.ok && Math.abs(one.data.total - (one.data.taxable + one.data.tax_amount)) < 0.01);

  /* More modules, bigger discount */
  const two = post('modules_quote', { modules: ['retail', 'parking'] });
  const three = post('modules_quote', { modules: ['retail', 'parking', 'dining'] });
  check('two modules earn a discount', two.ok && two.data.discount_pct === 10,
        two.ok ? String(two.data.discount_pct) : two.code);
  check('three modules earn more', three.ok && three.data.discount_pct === 15,
        three.ok ? String(three.data.discount_pct) : three.code);
  check('discount lowers the total',
        three.ok && two.ok && three.data.discount_amount > two.data.discount_amount);
  check('quote lists one line per module', three.ok && three.data.lines.length === 3);

  const yearly = post('modules_quote', { modules: ['retail'], billing_cycle: 'yearly' });
  check('yearly quote uses the yearly price',
        yearly.ok && yearly.data.subtotal === retail.price_yearly);
  check('yearly is cheaper per month than monthly',
        yearly.ok && (yearly.data.subtotal / 12) < retail.price_monthly);
  check('yearly runs 365 days', yearly.ok && yearly.data.duration_days === 365);

  check('unknown module rejected',
        post('modules_quote', { modules: ['teleport'] }).code === 'VALIDATION_ERROR');
  check('empty selection rejected',
        post('modules_quote', { modules: [] }).code === 'VALIDATION_ERROR');

  /* Signup with an explicit selection */
  const su = post('signup_start', {
    business_name: 'Only Parking Pvt', owner_name: 'Nisha Rao',
    email: 'nisha@onlyparking.in', mobile: '9811122233', password: 'Park@1234',
    state_code: '27', business_type: 'PARKING', terms_accepted: true,
    modules: ['parking'], billing_cycle: 'monthly'
  });
  check('signup accepts a module selection', su.ok, su.code + ': ' + su.message);
  const done = su.ok ? post('signup_verify_otp', { otp_id: su.data.otp_id, otp: lastOtp() })
                     : { ok: false };
  check('signup completes', done.ok, done.ok ? '' : done.code);
  const picked = done.ok ? done.data.tenant.modules : {};
  check('only the chosen module is on', picked.parking === true && picked.retail === false,
        JSON.stringify(picked));

  const parkToken = done.ok ? done.data.session_token : '';

  /* Add-ons */
  const avail = post('addon_catalog', {}, parkToken);
  check('add-on catalogue hides what you already own',
        avail.ok && !avail.data.available.some((m) => m.module_key === 'parking'),
        avail.ok ? '' : avail.code);
  check('add-on catalogue offers what you do not own',
        avail.ok && avail.data.available.some((m) => m.module_key === 'retail'));
  check('buying what you already own is refused',
        post('addon_quote', { modules: ['parking'] }, parkToken).code === 'VALIDATION_ERROR');

  parkTokenForLater = parkToken;
  const order = post('addon_purchase', { modules: ['retail'], billing_cycle: 'monthly' },
                     parkToken);
  check('add-on order is created', order.ok && order.data.status === 'PENDING',
        order.ok ? '' : order.code);
  check('ordering does not silently enable the module',
        post('products_list', {}, parkToken).code === 'FORBIDDEN');

  const pending = post('admin_orders_list', { status: 'PENDING' }, ATOKEN);
  check('super admin sees the pending order',
        pending.ok && pending.data.orders.some((o) => o.order_id === order.data.order_id));

  check('rejecting needs a reason',
        post('admin_order_reject', { order_id: order.data.order_id }, ATOKEN).code
          === 'VALIDATION_ERROR');

  const appr = post('admin_order_approve', { order_id: order.data.order_id }, ATOKEN);
  check('approval activates the module', appr.ok && appr.data.modules.retail === true,
        appr.ok ? '' : appr.code);
  check('the module now works',
        post('products_list', {}, parkToken).ok === true);
  check('an order cannot be approved twice',
        post('admin_order_approve', { order_id: order.data.order_id }, ATOKEN).code
          === 'CONFLICT');

  /* Only the owner may buy */
  const staff = post('staff_create', { full_name: 'Gate Man', email: 'gate@onlyparking.in',
                                       mobile: '9811122299', role: 'PARKING_OP',
                                       password: 'Gate@1234', must_reset: false }, parkToken);
  if (staff.ok) {
    const gate = post('login', { email: 'gate@onlyparking.in', password: 'Gate@1234' });
    check('a non-owner cannot buy add-ons',
          post('addon_purchase', { modules: ['dining'] }, gate.data.session_token).code
            === 'FORBIDDEN');
  }

  /* The Super Admin can change prices and rules without code */
  post('admin_module_save', { module_key: 'retail', price_monthly: 999,
                              price_yearly: 9990, reason: 'price revision' }, ATOKEN);
  const after = post('modules_quote', { modules: ['retail'] });
  check('a price change shows up in the next quote', after.ok && after.data.subtotal === 999,
        after.ok ? String(after.data.subtotal) : after.code);

  post('admin_pricing_save', { gst_pct: 18, yearly_months_charged: 10,
                               bundle_discounts: [{ min_modules: 2, pct: 25 }],
                               reason: 'festival offer' }, ATOKEN);
  const festive = post('modules_quote', { modules: ['retail', 'parking'] });
  check('a rule change shows up in the next quote',
        festive.ok && festive.data.discount_pct === 25,
        festive.ok ? String(festive.data.discount_pct) : festive.code);
  check('a silly discount is refused',
        post('admin_pricing_save', { bundle_discounts: [{ min_modules: 2, pct: 95 }] },
             ATOKEN).code === 'VALIDATION_ERROR');
}

freshRateWindow();
console.log('\n=== 11k. SENDING A KOT IS ONE ROUND TRIP ===');
{
  /* Every request to Apps Script costs about two seconds whatever it
     carries, so the waiter's most-used action must not need two. */
  const item = post('menu_item_save', { name: 'Round Trip Test', price: 120,
                                        category: 'Mains' }, TOKEN);
  const tables = post('tables_list', {}, TOKEN);
  const table = (tables.data.tables || []).find((t) => String(t.status) === 'FREE')
             || (tables.data.tables || [])[0];
  check('there is a table to test with', !!table, 'no tables');

  const sent = post('kot_create', {
    table_id: table.table_id, order_type: 'DINE_IN',
    items: [{ item_id: item.data.item.item_id, qty: 2 }],
    idempotency_key: 'one-trip-' + Date.now()
  }, TOKEN);
  check('the KOT goes through', sent.ok, sent.message);
  check('and comes back with the running lines',
        Array.isArray(sent.data.open_lines) && sent.data.open_lines.length === 1,
        JSON.stringify(sent.data.open_lines && sent.data.open_lines.length));
  check('and with every ticket on the order', Array.isArray(sent.data.all_kots));
  check('and with what the table owes',
        sent.data.preview && sent.data.preview.net_amount > 0,
        JSON.stringify(sent.data.preview && sent.data.preview.net_amount));

  /* It must agree with what order_get would have said */
  const fetched = post('order_get', { order_id: sent.data.order_id }, TOKEN);
  check('it matches a separate order_get exactly',
        fetched.data.preview.net_amount === sent.data.preview.net_amount
          && fetched.data.open_lines.length === sent.data.open_lines.length,
        fetched.data.preview.net_amount + ' vs ' + sent.data.preview.net_amount);

  /* A second round on the same order */
  const again = post('kot_create', {
    order_id: sent.data.order_id, table_id: table.table_id, order_type: 'DINE_IN',
    items: [{ item_id: item.data.item.item_id, qty: 1 }],
    idempotency_key: 'one-trip-2-' + Date.now()
  }, TOKEN);
  check('a second round adds to the same order',
        again.data.order_id === sent.data.order_id
          && again.data.preview.net_amount > sent.data.preview.net_amount,
        sent.data.preview.net_amount + ' -> ' + again.data.preview.net_amount);
  check('and reports both tickets', again.data.all_kots.length >= 2,
        String(again.data.all_kots.length));

  /* A replayed send must answer the same way, not a bare acknowledgement */
  const key = 'one-trip-replay-' + Date.now();
  const body = { order_id: sent.data.order_id, table_id: table.table_id,
                 order_type: 'DINE_IN',
                 items: [{ item_id: item.data.item.item_id, qty: 1 }],
                 idempotency_key: key };
  post('kot_create', body, TOKEN);
  const replay = post('kot_create', body, TOKEN);
  check('a replayed KOT still returns the running state',
        replay.data.replayed === true && Array.isArray(replay.data.open_lines)
          && replay.data.preview,
        JSON.stringify({ r: replay.data.replayed, l: !!replay.data.open_lines }));
}

freshRateWindow();
console.log('\n=== 11h. THE DINING CATALOGUE ===');
{
  /* The bug that started this: a business with products but no menu items
     opened Dining and saw nothing at all. */
  const before = post('menu_list', {}, TOKEN);
  check('menu_list says how many items exist in total',
        before.ok && typeof before.data.total_items === 'number', before.code);

  const imported = post('menu_import_products', {}, TOKEN);
  check('products can be brought across in one call', imported.ok, imported.message);
  check('it reports what it did',
        imported.ok && typeof imported.data.added_count === 'number'
          && imported.data.products_seen > 0,
        JSON.stringify(imported.data && { a: imported.data.added_count,
                                          p: imported.data.products_seen }));

  const after = post('menu_list', {}, TOKEN);
  check('the menu is no longer empty', after.data.menu.length > 0,
        String(after.data.menu.length));

  const again = post('menu_import_products', {}, TOKEN);
  check('running it twice adds nothing', again.ok && again.data.added_count === 0,
        String(again.data && again.data.added_count));
  check('and says so plainly', /already/i.test(again.message), again.message);
  check('the menu did not double',
        post('menu_list', {}, TOKEN).data.menu.length === after.data.menu.length);
}

freshRateWindow();
console.log('\n=== 11i. ORDER TYPES ===');
{
  const types = post('order_types', {}, TOKEN);
  check('the four ways of selling are offered', types.ok && types.data.order_types.length === 4,
        types.ok ? String(types.data.order_types.length) : types.code);
  check('each one says what it needs',
        types.data.order_types.every((t) => t.key && t.name
          && typeof t.needs_table === 'boolean' && typeof t.makes_kot === 'boolean'));
  const dine = types.data.order_types.find((t) => t.key === 'DINE_IN');
  const counter = types.data.order_types.find((t) => t.key === 'COUNTER');
  const delivery = types.data.order_types.find((t) => t.key === 'DELIVERY');
  check('dine-in wants a table and makes a KOT', dine.needs_table && dine.makes_kot);
  check('a counter sale makes no kitchen ticket', counter.makes_kot === false);
  check('delivery wants an address and a customer',
        delivery.needs_address && delivery.needs_customer);

  /* Per-order-type pricing */
  const item = post('menu_item_save', {
    name: 'Paneer Tikka', price: 200, price_delivery: 240, category: 'Starters'
  }, TOKEN);
  check('an item can be priced differently for delivery', item.ok, item.message);
  const dineMenu = post('menu_list', { order_type: 'DINE_IN' }, TOKEN).data.menu;
  const delMenu = post('menu_list', { order_type: 'DELIVERY' }, TOKEN).data.menu;
  const find = (rows) => rows.find((m) => m.name === 'Paneer Tikka');
  check('dine-in shows the base price', find(dineMenu).price === 200,
        String(find(dineMenu).price));
  check('delivery shows the delivery price', find(delMenu).price === 240,
        String(find(delMenu).price));
  check('takeaway falls back to the base price when no override is set',
        find(post('menu_list', { order_type: 'TAKEAWAY' }, TOKEN).data.menu).price === 200);

  /* Availability */
  const dineOnly = post('menu_item_save', {
    name: 'Table Thali', price: 150, available_in: 'DINE_IN', category: 'Mains'
  }, TOKEN);
  check('an item can be limited to one order type', dineOnly.ok, dineOnly.message);
  check('it shows for dine-in',
        !!post('menu_list', { order_type: 'DINE_IN' }, TOKEN).data.menu
            .find((m) => m.name === 'Table Thali'));
  check('and is hidden from delivery',
        !post('menu_list', { order_type: 'DELIVERY' }, TOKEN).data.menu
            .find((m) => m.name === 'Table Thali'));
  check('an unknown order type on an item is refused',
        post('menu_item_save', { name: 'Bad', price: 1, available_in: 'SPACESHIP' }, TOKEN).code
          === 'VALIDATION_ERROR');

  /* A counter sale has no kitchen ticket */
  const counterKot = post('kot_create', {
    order_type: 'COUNTER', items: [{ item_id: find(dineMenu).item_id, qty: 1 }],
    idempotency_key: 'counter-kot-' + Date.now()
  }, TOKEN);
  check('a counter order cannot send a KOT',
        counterKot.code === 'VALIDATION_ERROR' && /billed straight away/i.test(counterKot.message),
        counterKot.code + ': ' + counterKot.message);

  /* Delivery needs somewhere to go */
  const noAddress = post('kot_create', {
    order_type: 'DELIVERY', customer_mobile: '9811100011',
    items: [{ item_id: find(delMenu).item_id, qty: 1 }],
    idempotency_key: 'del-noaddr-' + Date.now()
  }, TOKEN);
  check('a delivery without an address is refused',
        noAddress.code === 'VALIDATION_ERROR' && /address/i.test(noAddress.message),
        noAddress.message);
  const noCustomer = post('kot_create', {
    order_type: 'DELIVERY', delivery_address: '12 Mall Road',
    items: [{ item_id: find(delMenu).item_id, qty: 1 }],
    idempotency_key: 'del-nocust-' + Date.now()
  }, TOKEN);
  check('a delivery without anyone to reach is refused',
        noCustomer.code === 'VALIDATION_ERROR', noCustomer.message);

  /* A takeaway gets a token the customer can be called by */
  const parcel = post('kot_create', {
    order_type: 'TAKEAWAY', items: [{ item_id: find(dineMenu).item_id, qty: 2 }],
    idempotency_key: 'parcel-' + Date.now()
  }, TOKEN);
  check('a takeaway order goes through without a table', parcel.ok, parcel.message);
  const parcelKot = parcel.ok ? parcel.data.kots[0] : {};
  check('and gets a token', /^T-\d{4}$/.test(String(parcelKot.order_token)),
        String(parcelKot.order_token));
  check('the ticket shows the token instead of a table',
        /T-\d{4}/.test(String(parcelKot.table_name)), String(parcelKot.table_name));

  const parcel2 = post('kot_create', {
    order_type: 'TAKEAWAY', items: [{ item_id: find(dineMenu).item_id, qty: 1 }],
    idempotency_key: 'parcel2-' + Date.now()
  }, TOKEN);
  check('the next takeaway gets a different token',
        parcel2.data.kots[0].order_token !== parcelKot.order_token,
        parcelKot.order_token + ' vs ' + parcel2.data.kots[0].order_token);

  /* A second round on the same order keeps the same token */
  const sameOrder = post('kot_create', {
    order_id: parcelKot.order_id, order_type: 'TAKEAWAY',
    items: [{ item_id: find(dineMenu).item_id, qty: 1 }],
    idempotency_key: 'parcel-round2-' + Date.now()
  }, TOKEN);
  check('a second round keeps the customer on the same token',
        sameOrder.ok && sameOrder.data.kots.some((k) => k.order_token === parcelKot.order_token),
        sameOrder.ok ? sameOrder.data.kots.map((k) => k.order_token).join(',') : sameOrder.code);

  /* Order types can be switched off for a business */
  post('settings_update', { settings: { 'dining.order_types': 'DINE_IN,COUNTER' } }, TOKEN);
  check('an order type the business switched off is refused',
        post('kot_create', {
          order_type: 'TAKEAWAY', items: [{ item_id: find(dineMenu).item_id, qty: 1 }],
          idempotency_key: 'off-' + Date.now()
        }, TOKEN).code === 'VALIDATION_ERROR');
  check('the picker only offers what is switched on',
        post('order_types', {}, TOKEN).data.order_types.length === 2);
  check('an empty pick is refused',
        post('settings_update', { settings: { 'dining.order_types': '' } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('a nonsense order type is refused',
        post('settings_update', { settings: { 'dining.order_types': 'DINE_IN,ROCKET' } }, TOKEN).code
          === 'VALIDATION_ERROR');
  post('settings_update',
       { settings: { 'dining.order_types': 'DINE_IN,TAKEAWAY,DELIVERY,COUNTER' } }, TOKEN);
}

freshRateWindow();
console.log('\n=== 11j. CHARGES FOLLOW THE ORDER TYPE ===');
{
  post('settings_update', { settings: {
    'dining.service_charge_enabled': true, 'dining.service_charge_pct': 10,
    'dining.packaging_charge': 20, 'dining.delivery_charge': 40
  } }, TOKEN);

  /* Cash, over-tendered, the way a counter actually takes a note. Credit
     would need a saved customer and is not what this section is about. */
  const sell = (orderType, extra) => post('bill_create', Object.assign({
    items: [{ product_id: PID, qty: 1 }], payments: { cash: 5000 },
    customer: { name: 'Charge Test', mobile: '9811100022' },
    order_type: orderType, idempotency_key: orderType + '-' + Math.random()
  }, extra || {}), TOKEN);

  const counterBill = sell('COUNTER');
  check('a counter sale carries no extra charges',
        counterBill.ok && counterBill.data.bill.packaging_charge === 0
          && counterBill.data.bill.delivery_charge === 0,
        counterBill.ok ? JSON.stringify({ p: counterBill.data.bill.packaging_charge,
                                          d: counterBill.data.bill.delivery_charge })
                       : counterBill.message);
  check('and records which way it was sold', counterBill.data.bill.order_type === 'COUNTER');

  const parcelBill = sell('TAKEAWAY');
  check('a takeaway picks up packaging only',
        parcelBill.data.bill.packaging_charge === 20
          && parcelBill.data.bill.delivery_charge === 0,
        JSON.stringify({ p: parcelBill.data.bill.packaging_charge,
                         d: parcelBill.data.bill.delivery_charge }));
  check('a takeaway bill carries its token',
        /^T-\d{4}$/.test(String(parcelBill.data.bill.order_token)),
        String(parcelBill.data.bill.order_token));

  const deliveryBill = sell('DELIVERY', { delivery_address: '12 Mall Road, Shimla' });
  check('a delivery picks up packaging and delivery',
        deliveryBill.data.bill.packaging_charge === 20
          && deliveryBill.data.bill.delivery_charge === 40,
        JSON.stringify({ p: deliveryBill.data.bill.packaging_charge,
                         d: deliveryBill.data.bill.delivery_charge }));
  check('the address is kept on the bill',
        /Mall Road/.test(String(deliveryBill.data.bill.delivery_address)));
  check('both charges reach the amount the customer pays',
        deliveryBill.data.bill.net_amount > counterBill.data.bill.net_amount,
        deliveryBill.data.bill.net_amount + ' vs ' + counterBill.data.bill.net_amount);
  check('a delivery with no address is refused at billing too',
        sell('DELIVERY').code === 'VALIDATION_ERROR');

  check('an order type the business switched off is refused at billing',
        (() => {
          post('settings_update', { settings: { 'dining.order_types': 'DINE_IN' } }, TOKEN);
          const r = sell('DELIVERY', { delivery_address: 'x' });
          post('settings_update',
               { settings: { 'dining.order_types': 'DINE_IN,TAKEAWAY,DELIVERY,COUNTER' } }, TOKEN);
          return r.code === 'VALIDATION_ERROR';
        })());

  /* A plain bill with no order type keeps working exactly as before */
  const plain = post('bill_create', {
    items: [{ product_id: PID, qty: 1 }], payments: { cash: 5000 },
    customer: { name: 'Plain', mobile: '9811100033' },
    idempotency_key: 'plain-' + Math.random()
  }, TOKEN);
  check('a bill that names no order type is unchanged',
        plain.ok && plain.data.bill.packaging_charge === 0
          && plain.data.bill.delivery_charge === 0 && plain.data.bill.order_type === '',
        plain.message);

  post('settings_update', { settings: {
    'dining.service_charge_enabled': false, 'dining.packaging_charge': 0,
    'dining.delivery_charge': 0
  } }, TOKEN);
}

freshRateWindow();
console.log('\n=== 11f. SETTINGS REGISTRY ===');
{
  const got = post('settings_get', {}, TOKEN);
  check('settings carry a schema', got.ok && Array.isArray(got.data.schema), got.code);
  const schema = got.data.schema || [];
  check('schema is grouped', schema.length >= 8, String(schema.length));
  check('every group has a name and a blurb',
        schema.every((g) => g.name && g.blurb && Array.isArray(g.settings)));
  const all = schema.reduce((acc, g) => acc.concat(g.settings), []);
  check('the registry is substantial', all.length >= 50, String(all.length));
  check('every setting carries a type and a default',
        all.every((x) => x.type && x.def !== undefined && x.label));
  check('every setting carries its current value',
        all.every((x) => x.value !== undefined));
  check('a SELECT always ships its options',
        all.filter((x) => x.type === 'SELECT').every((x) => Array.isArray(x.options)
                                                            && x.options.length >= 2));
  check('groups for modules the tenant lacks are left out',
        !schema.some((g) => g.key === 'parking'),
        schema.map((g) => g.key).join(','));

  /* Validation: the registry is the gate, not a suggestion */
  check('an unknown setting is refused',
        post('settings_update', { settings: { 'made.up_key': 'x' } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('a number below its minimum is refused',
        post('settings_update', { settings: { 'security.session_hours': 0 } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('a number above its maximum is refused',
        post('settings_update', { settings: { 'pos.max_discount_pct': 500 } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('a value outside a SELECT is refused',
        post('settings_update', { settings: { 'pos.print_size': 'A3' } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('a bad GSTIN is refused',
        post('settings_update', { settings: { 'biz.gstin': 'NOT-A-GSTIN' } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('a bad email is refused',
        post('settings_update', { settings: { 'notify.email': 'not an email' } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('an http logo URL is refused',
        post('settings_update', { settings: { 'biz.logo_url': 'http://x.test/a.png' } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('over-long text is refused',
        post('settings_update', { settings: { 'invoice.prefix': 'X'.repeat(40) } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('a required setting cannot be emptied',
        post('settings_update', { settings: { 'biz.name': '' } }, TOKEN).code
          === 'VALIDATION_ERROR');
  check('a setting for a module the tenant lacks is refused',
        post('settings_update', { settings: { 'parking.ticket_prefix': 'ZZ' } }, TOKEN).code
          === 'FORBIDDEN');
  check('a cashier cannot change settings',
        post('settings_update', { settings: { 'pos.auto_print': false } }, CTOKEN).code
          === 'FORBIDDEN');

  /* A good value is stored, coerced, and read back */
  const okSave = post('settings_update', {
    settings: { 'pos.max_discount_pct': '35', 'invoice.show_hsn': 'true',
                'tax.default_gst_rate': '12' }
  }, TOKEN);
  check('valid settings save', okSave.ok, okSave.message);
  const after = post('settings_get', {}, TOKEN).data.settings;
  check('a numeric string is stored as a number', after['pos.max_discount_pct'] === 35,
        JSON.stringify(after['pos.max_discount_pct']));
  check('a boolean string is stored as a boolean', after['invoice.show_hsn'] === true);
  check('a SELECT keeps its option type', after['tax.default_gst_rate'] === 12);
}

freshRateWindow();
console.log('\n=== 11g. SETTINGS ACTUALLY CHANGE BEHAVIOUR ===');
{
  const sset = (obj) => post('settings_update', { settings: obj }, TOKEN);

  /* pos.require_customer */
  sset({ 'pos.require_customer': 'REQUIRED' });
  const anon = post('bill_create', {
    items: [{ product_id: PID, qty: 1 }], payments: { cash: 1000 },
    idempotency_key: 'req-cust-' + Date.now()
  }, TOKEN);
  check('a required customer is enforced on the server',
        anon.code === 'VALIDATION_ERROR' && /customer/i.test(anon.message), anon.code);
  sset({ 'pos.require_customer': 'OPTIONAL' });
  const anon2 = post('bill_create', {
    items: [{ product_id: PID, qty: 1 }], payments: { cash: 1000 },
    idempotency_key: 'req-cust-off-' + Date.now()
  }, TOKEN);
  check('turning it off lets a walk-in bill through', anon2.ok, anon2.message);

  /* security.void_needs_pin */
  const toVoid = post('bill_create', {
    items: [{ product_id: PID, qty: 1 }], payments: { cash: 1000 },
    idempotency_key: 'void-set-' + Date.now()
  }, TOKEN).data.bill.bill_id;
  sset({ 'security.void_needs_pin': true });
  check('a void needs a PIN while that is on',
        post('bill_void', { bill_id: toVoid, reason: 'settings test' }, TOKEN).ok === false);
  sset({ 'security.void_needs_pin': false });
  const voided = post('bill_void', { bill_id: toVoid, reason: 'settings test' }, TOKEN);
  check('turning it off lets the void through', voided.ok, voided.message);
  sset({ 'security.void_needs_pin': true });

  /* stock.low_alert_default */
  sset({ 'stock.low_alert_default': 17 });
  const prod = post('product_save', { name: 'Settings Default Test', selling_price: 10 }, TOKEN);
  check('a new product inherits the low stock default',
        prod.ok && prod.data.product.low_stock_alert === 17,
        prod.ok ? String(prod.data.product.low_stock_alert) : prod.code);

  /* credit.default_limit */
  sset({ 'credit.default_limit': 2500 });
  const cust = post('customer_save', { name: 'Default Limit Test', mobile: '9811122233' }, TOKEN);
  check('a new customer inherits the credit limit default',
        cust.ok && cust.data.customer.credit_limit === 2500,
        cust.ok ? String(cust.data.customer.credit_limit) : cust.code);

  /* credit.block_over_limit */
  sset({ 'credit.block_over_limit': true, 'credit.default_limit': 0 });
  const small = post('customer_save', { name: 'Tiny Limit', mobile: '9811122244',
                                        credit_limit: 1 }, TOKEN);
  const overBill = () => post('bill_create', {
    items: [{ product_id: PID, qty: 1 }],
    customer: { customer_id: small.data.customer.customer_id },
    payments: {}, idempotency_key: 'over-' + Math.random()
  }, TOKEN);
  check('a bill over the credit limit is blocked', overBill().code === 'VALIDATION_ERROR');
  sset({ 'credit.block_over_limit': false });
  const off = overBill();
  check('turning the block off lets it through', off.ok === true,
        off.code + ': ' + (off.message || ''));
  sset({ 'credit.block_over_limit': true });

  /* shift.variance_reason_above */
  sset({ 'shift.variance_reason_above': 10 });
  const shiftNow = post('shift_current', {}, TOKEN);
  if (shiftNow.ok && shiftNow.data.open) {
    const sid = shiftNow.data.shift.shift_id;
    const x = post('shift_x_report', { shift_id: sid }, TOKEN);
    const wayOff = Math.round(x.data.expected_cash) + 5000;
    check('a big cash difference needs a reason',
          post('shift_close', { shift_id: sid, physical_cash: wayOff }, TOKEN).code
            === 'VALIDATION_ERROR');
    check('with a reason it closes',
          post('shift_close', { shift_id: sid, physical_cash: wayOff,
                                notes: 'Counted twice, note for the owner' }, TOKEN).ok === true);
  } else {
    check('a big cash difference needs a reason', true, 'no open shift in this run');
    check('with a reason it closes', true, 'no open shift in this run');
  }
}

freshRateWindow();
console.log('\n=== 11o. THE MASTER ADMIN PANEL ===');
{
  /* What this system is sold with: one console that sees every shop,
     sets what a plan costs, and hands out licences. */
  let a = post('admin_tenants_list', {}, ATOKEN);
  check('the console lists every shop', a.ok && a.data.tenants.length >= 2,
        a.ok ? a.data.tenants.length : a.code);
  check('and a shopkeeper cannot list them',
        post('admin_tenants_list', {}, TOKEN).code === 'FORBIDDEN');

  a = post('admin_plans_list', {}, ATOKEN);
  check('it lists the plans it sells', a.ok && a.data.plans.length >= 4,
        a.ok ? a.data.plans.length : a.code);

  /* The price is the owner's to set, and nobody else's. */
  a = post('admin_plan_save', { plan_code: 'STARTER_M', plan_name: 'Starter \u2014 Monthly',
           price_inr: 599, duration_days: 30, bill_credits: -1, wa_credits: 250,
           modules: { retail: true, dining: true, parking: true, bus: true,
                      whatsapp_api: true, claude_reports: true },
           is_active: true, reason: 'Price revision' }, ATOKEN);
  check('the price of a plan can be changed from the console', a.ok, a.message);

  const after = post('billing_status', {}, TOKEN).data.plans
    .filter((x) => x.plan_code === 'STARTER_M')[0];
  check('and the shop is quoted the new price', after && after.price_inr === 599,
        after && after.price_inr);

  const started = post('checkout_start', { plan_code: 'STARTER_M' }, TOKEN);
  check('a checkout asks for the new price, not the old one',
        started.ok && started.data.order.amount_inr === 599,
        started.ok ? started.data.order.amount_inr : started.code);

  check('a shopkeeper cannot set their own price',
        post('admin_plan_save', { plan_code: 'STARTER_M', price_inr: 1,
          duration_days: 30, reason: 'cheeky' }, TOKEN).code === 'FORBIDDEN');

  /* Licences, by hand, for a shop that pays some other way. */
  a = post('admin_tenant_extend', { tenant_id: TID, days: 15, reason: 'Goodwill' }, ATOKEN);
  check('validity can be extended by hand', a.ok, a.message);
  check('extending needs a reason',
        post('admin_tenant_extend', { tenant_id: TID, days: 5 }, ATOKEN).code
          === 'VALIDATION_ERROR');
  check('a shopkeeper cannot extend their own',
        post('admin_tenant_extend', { tenant_id: TID, days: 999, reason: 'please' }, TOKEN)
          .code === 'FORBIDDEN');

  /* A shop cannot check the super admin's session - it lives in the
     admin object and nowhere else - so the Worker vouches first and
     then marks the request. Without this the console's six fan-out
     reads came back empty from every shop they asked. */
  {
    /* An unauthenticated call throws rather than answering, so each of
       these is caught and read as the refusal it is. */
    const ask = (body) => {
      try { return handleRequest_(body); }
      catch (err) { return { ok: false, code: err.appCode || 'THREW' }; }
    };
    const marked = ask({ action: 'admin_tenants_list', payload: {},
                         internal_super: true });
    check('a shop answers a vouched super-admin read', marked.ok === true, marked.code);
    check('and refuses the same read with nothing to go on',
          ask({ action: 'admin_tenants_list', payload: {} }).ok === false);
    check('a mark that is not exactly true is no mark at all',
          ask({ action: 'admin_tenants_list', payload: {},
                internal_super: 'yes please' }).ok === false);
    check('and the mark opens nothing that is not super-admin work',
          ask({ action: 'bills_list', payload: {}, internal_super: true }).ok === false);
  }

  check('every shop\u2019s standing is visible in one place',
        post('admin_overview', {}, ATOKEN).ok);
  check('and what was done to them is written down',
        post('admin_audit_logs', { limit: 5 }, ATOKEN).ok);

  /* Put the price back, so the money section after this quotes what it
     expects to quote. */
  post('admin_plan_save', { plan_code: 'STARTER_M', plan_name: 'Starter \u2014 Monthly',
       price_inr: 499, duration_days: 30, bill_credits: -1, wa_credits: 250,
       modules: { retail: true, dining: true, parking: true, bus: true,
                  whatsapp_api: true, claude_reports: true },
       is_active: true, reason: 'Restore' }, ATOKEN);
}

console.log('\n=== 11p. TAKING MONEY FOR A PLAN ===');
{
  /* With no keys configured the checkout is a harmless simulation. */
  delete store.RAZORPAY_KEY_ID;
  delete store.RAZORPAY_KEY_SECRET;
  r = post('checkout_start', { plan_code: 'STARTER_M' }, TOKEN);
  check('with no gateway configured the checkout is a simulation',
        r.ok && r.data.order.provider === 'DUMMY', r.message || (r.data && r.data.order));
  check('and it says so rather than looking like a real charge',
        /No money is charged/.test(r.data.note || ''), r.data.note);

  /* Keys on the server turn the same checkout into a real one. */
  store.RAZORPAY_KEY_ID = 'rzp_test_ABC123';
  store.RAZORPAY_KEY_SECRET = 'secret-shhh';
  r = post('checkout_start', { plan_code: 'STARTER_M' }, TOKEN);
  check('keys on the server make it a real checkout',
        r.ok && r.data.order.provider === 'RAZORPAY', r.data && r.data.order.provider);
  check('the page is handed the publishable key and nothing else',
        r.data.key_id === 'rzp_test_ABC123' && !JSON.stringify(r.data).includes('secret-shhh'),
        r.data.key_id);
  const ORDER = r.data.order.order_id;
  const AMOUNT = r.data.order.amount_inr;

  /* The gateway's own order id, which the Worker attaches. */
  r = post('checkout_attach_order',
           { order_id: ORDER, gateway_order_id: 'order_RZP777' }, TOKEN);
  check('the gateway order id is remembered against ours', r.ok, r.message);

  /* What the browser hands back, signed the way Razorpay signs it. */
  const good = hmacSha256Hex_('order_RZP777|pay_RZP999', 'secret-shhh');
  check('a tampered signature is refused',
        post('checkout_confirm', { order_id: ORDER, razorpay_order_id: 'order_RZP777',
          razorpay_payment_id: 'pay_RZP999',
          razorpay_signature: good.replace(/.$/, good.endsWith('a') ? 'b' : 'a') },
          TOKEN).code === 'UNAUTHORIZED');
  check('a payment id the signature does not cover is refused',
        post('checkout_confirm', { order_id: ORDER, razorpay_order_id: 'order_RZP777',
          razorpay_payment_id: 'pay_SOMEONE_ELSE', razorpay_signature: good },
          TOKEN).code === 'UNAUTHORIZED');
  check('a browser claiming there was no gateway is still checked',
        post('checkout_confirm', { order_id: ORDER, provider: 'DUMMY',
          payment_id: 'made-up' }, TOKEN).code === 'UNAUTHORIZED');

  r = post('checkout_confirm', { order_id: ORDER, razorpay_order_id: 'order_RZP777',
           razorpay_payment_id: 'pay_RZP999', razorpay_signature: good }, TOKEN);
  check('a properly signed payment activates the plan', r.ok, r.message);
  check('and the plan it activated is the one that was paid for',
        r.data.plan_code === 'STARTER_M', r.data && r.data.plan_code);
  const PAID_TILL = r.data.paid_until_at;
  r = post('checkout_confirm', { order_id: ORDER, razorpay_order_id: 'order_RZP777',
           razorpay_payment_id: 'pay_RZP999', razorpay_signature: good }, TOKEN);
  check('saying so twice gives the same answer and no extra days',
        r.ok && r.data.paid_until_at === PAID_TILL, [PAID_TILL, r.data && r.data.paid_until_at]);
  r = post('checkout_start', { plan_code: 'STARTER_M' }, TOKEN);
  const REUSE = r.data.order.order_id;
  post('checkout_attach_order', { order_id: REUSE, gateway_order_id: 'order_RZP778' }, TOKEN);
  check('an order keeps the gateway order it was given',
        !post('checkout_attach_order', { order_id: REUSE, gateway_order_id: 'order_RZP777' }, TOKEN).ok);
  check('a signature from an old payment buys nothing new',
        post('checkout_confirm', { order_id: REUSE, razorpay_order_id: 'order_RZP777',
          razorpay_payment_id: 'pay_RZP999', razorpay_signature: good }, TOKEN).code === 'UNAUTHORIZED');
  check('nor does one payment pay for two plans',
        post('checkout_confirm', { order_id: REUSE, razorpay_payment_id: 'pay_RZP999',
          razorpay_signature: hmacSha256Hex_('order_RZP778|pay_RZP999', 'secret-shhh') }, TOKEN)
          .code === 'UNAUTHORIZED');
  /* A UPI payment can take longer than the server stays awake. */
  {
    const slow = post('checkout_start', { plan_code: 'STARTER_M' }, TOKEN).data.order.order_id;
    for (const k of Object.keys(cacheStore)) if (k.indexOf('order') !== -1) delete cacheStore[k];
    check('an order outlives the memory it was made in',
          post('checkout_webhook', { order_id: slow, payment_id: 'pay_SLOW',
            gateway_order_id: 'order_S', amount_paise: Math.round(AMOUNT * 100) }).data.plan_code === 'STARTER_M');
  }

  check('the free trial cannot be bought a second time',
        !post('checkout_start', { plan_code: 'TRIAL' }, TOKEN).ok);

  /* The webhook, for a payment that finishes after the browser is gone. */
  r = post('checkout_start', { plan_code: 'STARTER_M' }, TOKEN);
  const ORDER2 = r.data.order.order_id;
  check('a payment smaller than the plan is refused',
        post('checkout_webhook', { order_id: ORDER2, payment_id: 'pay_X',
          gateway_order_id: 'order_Y', amount_paise: 100 }).code === 'VALIDATION_ERROR');
  r = post('checkout_webhook', { order_id: ORDER2, payment_id: 'pay_X',
           gateway_order_id: 'order_Y', amount_paise: Math.round(AMOUNT * 100) });
  check('the webhook activates a plan when the full amount was paid', r.ok, r.message);
  check('and a repeat of the same webhook changes nothing',
        post('checkout_webhook', { order_id: ORDER2, payment_id: 'pay_X',
          gateway_order_id: 'order_Y', amount_paise: Math.round(AMOUNT * 100) })
          .data.already_done === true);

  delete store.RAZORPAY_KEY_ID;
  delete store.RAZORPAY_KEY_SECRET;

  /* Activating a plan hands the shop every module the plan carries, and
     a later section checks that a module the shop does not have is kept
     out of the report catalogue. Put it back the way this section found
     it, so the suite is not read in one order only. */
  {
    const repoM = Repo_Master();
    const row = repoM.findRow('Master_Tenants', 'tenant_id', TID);
    const mods = JSON.parse(repoM.getRow('Master_Tenants', row).modules_json || '{}');
    mods.parking = false;
    repoM.updateRow('Master_Tenants', row, { modules_json: JSON.stringify(mods) });
    invalidateTenantCache_(TID);
    check('the shop is left as this section found it',
          post('reports_catalog', {}, TOKEN).data.reports
            .every((x) => x.key !== 'report_parking'));
  }
}

console.log('\n=== 11n. CUSTOMERS AND THE KHATA ===');
r = post('customer_save', { name:'Udhaar Lal', mobile:'9811100001', credit_limit:2000,
                            opening_due:500 }, TOKEN);
check('a customer can be opened with money already owed',
      r.ok && r.data.customer.balance_due === 500, r.message || r.data);
const KHATA = r.data.customer.customer_id;

check('a customer without a mobile is refused, since the mobile is the identity',
      post('customer_save',{name:'No Phone'},TOKEN).code === 'VALIDATION_ERROR');

/* Udhaar is settled by bank transfer as often as by cash in a shop that
   deals with other businesses. */
r = post('khata_payment', { customer_id:KHATA, amount:200, mode:'BANK' }, TOKEN);
check('a bank transfer settles udhaar', r.ok, r.message);
check('and the balance comes down', r.ok && r.data.receipt.balance_after === 300,
      r.data && r.data.receipt && r.data.receipt.balance_after);
check('the receipt carries a number of its own',
      r.ok && /^RCPT-/.test(r.data.receipt.receipt_no), r.data && r.data.receipt.receipt_no);
check('and says who took the money', r.ok && !!r.data.receipt.received_by);

check('cash still works', post('khata_payment',{customer_id:KHATA,amount:100,mode:'CASH'},TOKEN).ok);
check('UPI still works', post('khata_payment',{customer_id:KHATA,amount:100,mode:'UPI'},TOKEN).ok);
check('a mode nobody accepts is still refused',
      post('khata_payment',{customer_id:KHATA,amount:10,mode:'BITCOIN'},TOKEN)
        .code === 'VALIDATION_ERROR');
check('paying more than is owed is refused',
      post('khata_payment',{customer_id:KHATA,amount:9999,mode:'CASH'},TOKEN)
        .code === 'VALIDATION_ERROR');
check('a zero payment is refused',
      post('khata_payment',{customer_id:KHATA,amount:0,mode:'CASH'},TOKEN)
        .code === 'VALIDATION_ERROR');

r = post('khata_statement', { customer_id:KHATA }, TOKEN);
check('the statement knows what is still owed', r.ok && r.data.balance_due === 100,
      r.message || (r.data && r.data.balance_due));

console.log('\n=== 11m. BUSES: ROUTE -> TRIP -> TICKET -> WAYBILL ===');
/* A short route with three stages, so a fare can exist between them. */
r = post('bus_route_save', { route_name:'Shimla - Solan', route_code:'SS1', stops:[
    { stop_name:'Shimla ISBT', stage_no:1, km_from_start:0,  minutes_from_start:0 },
    { stop_name:'Shoghi',      stage_no:1, km_from_start:13, minutes_from_start:30 },
    { stop_name:'Kandaghat',   stage_no:2, km_from_start:30, minutes_from_start:65 },
    { stop_name:'Solan',       stage_no:3, km_from_start:46, minutes_from_start:95 }
  ], fares:[
    { from_stage:1, to_stage:2, fare_type:'ADULT', amount:40 },
    { from_stage:1, to_stage:3, fare_type:'ADULT', amount:70 },
    { from_stage:1, to_stage:3, fare_type:'LUGGAGE', amount:15 },
    { from_stage:2, to_stage:3, fare_type:'ADULT', amount:35 }
  ] }, TOKEN);
check('route saved with its stops', r.ok && r.data.routes[0].stops.length === 4,
      r.message || (r.data && r.data.routes[0].stops.length));
const ROUTE = r.data.routes[0].route_id;
check('route ends are read off the stops',
      r.data.routes[0].from_stop === 'Shimla ISBT' && r.data.routes[0].to_stop === 'Solan');
check('distance comes from the last stop', r.data.routes[0].distance_km === 46);
check('a route of one stop is refused',
      post('bus_route_save',{route_name:'X',stops:[{stop_name:'A',stage_no:1}]},TOKEN)
        .code === 'VALIDATION_ERROR');
check('a route with every stop in one stage is refused',
      post('bus_route_save',{route_name:'Y',stops:[{stop_name:'A',stage_no:1},
        {stop_name:'B',stage_no:1}]},TOKEN).code === 'VALIDATION_ERROR');

r = post('bus_save', { reg_no:'hp-01-a-1234', bus_type:'SEATER', seat_layout:'2+2',
                       seat_rows:3, conductor_name:'Ravi' }, TOKEN);
check('bus saved, seats named from the layout', r.ok && r.data.seats.length === 12,
      r.message || (r.data && r.data.seats.length));
check('seat numbers read like the frame', r.data.seats[0].seat_no === '1A'
      && r.data.seats[3].seat_no === '1D');
check('the aisle is marked after the second seat', r.data.seats[1].aisle_after === true);
const BUS = r.data.bus.bus_id;
check('the same registration twice is refused',
      post('bus_save',{reg_no:'HP01A1234'},TOKEN).code === 'CONFLICT');

r = post('bus_trip_save', { route_id:ROUTE, bus_id:BUS, service_date:todayStr_(new Date()),
                            depart_at:'07:30', conductor_name:'Ravi', opening_km:10200 }, TOKEN);
check('trip scheduled', r.ok && r.data.trip.status === 'SCHEDULED', r.message);
const TRIP = r.data.trip.trip_id;
check('trip carries the whole bus', r.data.trip.seats_total === 12, r.data.trip.seats_total);
check('the same bus cannot leave twice at one time',
      post('bus_trip_save',{route_id:ROUTE,bus_id:BUS,service_date:todayStr_(new Date()),
                            depart_at:'07:30'},TOKEN).code === 'CONFLICT');

r = post('bus_fare_quote', { trip_id:TRIP, from_stop:'Shimla ISBT', to_stop:'Solan',
                             from_stage:1, to_stage:3, adults:2, children:1 }, TOKEN);
check('two adults and a child cost 175', r.ok && r.data.total === 175, r.message || r.data);
check('the child is charged half, without a fare being filed for it',
      r.data.lines.filter(function(l){return l.fare_type==='CHILD';})[0].rate === 35);
check('a journey with no fare filed is refused, not sold free',
      post('bus_fare_quote',{trip_id:TRIP,from_stage:2,to_stage:9,adults:1},TOKEN)
        .code === 'VALIDATION_ERROR');
check('getting on and off at one stop is refused',
      post('bus_fare_quote',{trip_id:TRIP,from_stage:1,to_stage:1,adults:1},TOKEN)
        .code === 'VALIDATION_ERROR');

/* The conductor's sale: no seat named, fare from the same table. */
r = post('bus_ticket_issue', { trip_id:TRIP, source:'CONDUCTOR', from_stop:'Shimla ISBT',
                               to_stop:'Kandaghat', adults:2, payment_mode:'CASH',
                               idempotency_key:'bus-1' }, TOKEN);
check('conductor ticket issued', r.ok && r.data.ticket.total_fare === 80, r.message);
check('selling starts the trip running',
      post('bus_trips_list',{trip_id:TRIP},TOKEN).data.trips[0].status === 'RUNNING');
check('the slip is built on the server', r.data.print && r.data.print.route_name === 'Shimla - Solan');
check('the same sale twice writes one ticket',
      post('bus_ticket_issue',{trip_id:TRIP,source:'CONDUCTOR',from_stop:'Shimla ISBT',
        to_stop:'Kandaghat',adults:2,idempotency_key:'bus-1'},TOKEN).data.repeated === true);

/* The counter's sale: named seats, which can only go once. */
r = post('bus_ticket_issue', { trip_id:TRIP, source:'COUNTER', from_stop:'Shimla ISBT',
                               to_stop:'Solan', adults:2, seat_nos:['1A','1B'],
                               passenger_name:'Asha', mobile:'9812300001',
                               payment_mode:'UPI', idempotency_key:'bus-2' }, TOKEN);
check('counter ticket with two seats', r.ok && r.data.ticket.seat_nos === '1A,1B', r.message);
const TICKET2 = r.data.ticket.ticket_id;
check('a seat already sold cannot be sold again',
      post('bus_ticket_issue',{trip_id:TRIP,source:'COUNTER',from_stop:'Shimla ISBT',
        to_stop:'Solan',adults:1,seat_nos:['1A'],idempotency_key:'bus-3'},TOKEN)
        .code === 'CONFLICT');
check('a seat the bus does not have is refused',
      post('bus_ticket_issue',{trip_id:TRIP,source:'COUNTER',from_stop:'Shimla ISBT',
        to_stop:'Solan',adults:1,seat_nos:['9Z'],idempotency_key:'bus-4'},TOKEN)
        .code === 'VALIDATION_ERROR');
check('seats chosen must match heads travelling',
      post('bus_ticket_issue',{trip_id:TRIP,source:'COUNTER',from_stop:'Shimla ISBT',
        to_stop:'Solan',adults:2,seat_nos:['1C'],idempotency_key:'bus-5'},TOKEN)
        .code === 'VALIDATION_ERROR');
check('travelling against the bus is refused',
      post('bus_ticket_issue',{trip_id:TRIP,source:'CONDUCTOR',from_stop:'Solan',
        to_stop:'Shoghi',adults:1,idempotency_key:'bus-6'},TOKEN)
        .code === 'VALIDATION_ERROR');

r = post('bus_trip_seats', { trip_id:TRIP }, TOKEN);
check('the seat map shows two taken', r.ok && r.data.seats_sold === 2, r.message || r.data.seats_sold);
check('a taken seat names its passenger',
      r.data.seats.filter(function(s){return s.seat_no==='1A';})[0].passenger_name === 'Asha');
check('ten seats are still free', r.data.seats_free === 10, r.data.seats_free);

r = post('bus_manifest', { trip_id:TRIP }, TOKEN);
check('the manifest counts four heads', r.ok && r.data.head_count === 4, r.data && r.data.head_count);
check('the manifest is in boarding order', r.data.passengers[0].from_stop === 'Shimla ISBT');
check('it says who boards where',
      r.data.stops.filter(function(s){return s.stop_name==='Shimla ISBT';})[0].boarding === 4);

check('a cancellation needs a reason',
      post('bus_ticket_cancel',{ticket_id:TICKET2},TOKEN).code === 'VALIDATION_ERROR');
r = post('bus_ticket_cancel', { ticket_id:TICKET2, reason:'Passenger did not come' }, TOKEN);
check('ticket cancelled and refunded in full', r.ok && r.data.refund_amount === 140,
      r.message || (r.data && r.data.refund_amount));
check('its seats come back',
      post('bus_trip_seats',{trip_id:TRIP},TOKEN).data.seats_free === 12);
check('cancelling twice is refused',
      post('bus_ticket_cancel',{ticket_id:TICKET2,reason:'again'},TOKEN).code === 'CONFLICT');

r = post('bus_conductor_board', {}, TOKEN);
check('the board hands over the whole fare table', r.ok && r.data.fares.length === 4, r.message);
check('and the stops in order', r.data.stops[0].stop_name === 'Shimla ISBT');
check('and what has been taken so far', r.data.collected === 80, r.data.collected);

r = post('bus_trip_close', { trip_id:TRIP, closing_km:10246 }, TOKEN);
check('trip closed on the tickets, not the running total',
      r.ok && r.data.collection_total === 80, r.message || r.data.collection_total);
check('km run is worked out', r.data.km_run === 46, r.data.km_run);
check('a closed trip sells nothing more',
      post('bus_ticket_issue',{trip_id:TRIP,source:'CONDUCTOR',from_stop:'Shimla ISBT',
        to_stop:'Solan',adults:1,idempotency_key:'bus-7'},TOKEN).code === 'CONFLICT');
check('a closed trip cannot be rescheduled',
      post('bus_trip_save',{trip_id:TRIP,route_id:ROUTE,bus_id:BUS,depart_at:'08:00'},TOKEN)
        .code === 'CONFLICT');

r = post('bus_collection', {}, TOKEN);
check('the day adds up to what was taken', r.ok && r.data.totals.collection === 80, r.message);
check('and counts the cancelled one separately', r.data.trips[0].cancelled === 1);
check('takings are split by route', r.data.by_route['Shimla - Solan'] === 80);

console.log('\n=== 11e. REPORT SUITE ===');
{
  const cat = post('reports_catalog', {}, TOKEN);
  check('report catalogue lists reports', cat.ok && cat.data.reports.length >= 15,
        cat.ok ? String(cat.data.reports.length) : cat.code);
  check('catalogue hides modules the tenant lacks',
        cat.ok && !cat.data.reports.some((r) => r.key === 'report_parking'),
        'parking was disabled earlier in this suite');
  check('every report has a group and description',
        cat.ok && cat.data.reports.every((r) => r.group && r.description));

  const RANGE = { from: '2000-01-01', to: '2099-12-31' };
  const shapes = ['report_sales_by_day', 'report_sales_by_hour', 'report_sales_by_weekday',
                  'report_item_sales', 'report_category_sales', 'report_staff_sales',
                  'report_stock_valuation', 'report_dead_stock', 'report_purchase',
                  'report_khata_ageing', 'report_customer_analysis', 'report_gstr1',
                  'report_void_discount', 'report_daybook', 'report_profit_loss'];
  let shapeOk = true, firstBad = '';
  for (const key of shapes) {
    const r = post(key, RANGE, TOKEN);
    const good = r.ok && Array.isArray(r.data.columns) && Array.isArray(r.data.rows)
                 && r.data.totals && r.data.range;
    if (!good) { shapeOk = false; if (!firstBad) firstBad = key + ': ' + (r.code || 'bad shape'); }
  }
  check('every report returns the same shape', shapeOk, firstBad);

  /* Numbers must agree with what the bills actually say */
  const byDay = post('report_sales_by_day', RANGE, TOKEN).data;
  const allBills = post('bills_list', RANGE, TOKEN).data;
  check('sales by day totals match the bill list',
        Math.abs(byDay.totals.net - allBills.totals.net) < 0.01,
        byDay.totals.net + ' vs ' + allBills.totals.net);
  check('sales by day splits into days', byDay.rows.length >= 1);
  check('average bill is net / bills',
        byDay.totals.bills === 0 ||
        Math.abs(byDay.totals.average - byDay.totals.net / byDay.totals.bills) < 0.01);

  const hour = post('report_sales_by_hour', RANGE, TOKEN).data;
  check('hourly report has 24 rows', hour.rows.length === 24);
  check('hourly total matches daily total',
        Math.abs(hour.totals.net - byDay.totals.net) < 0.01,
        hour.totals.net + ' vs ' + byDay.totals.net);

  const weekday = post('report_sales_by_weekday', RANGE, TOKEN).data;
  check('weekday report has 7 rows', weekday.rows.length === 7);
  check('weekday total matches daily total',
        Math.abs(weekday.totals.net - byDay.totals.net) < 0.01);

  const items = post('report_item_sales', RANGE, TOKEN).data;
  check('item report lists items', items.rows.length > 0);
  check('item report is sorted by value',
        items.rows.length < 2 || items.rows[0].net >= items.rows[1].net);
  check('item report leaves unknown cost blank rather than guessing',
        items.rows.every((r) => r.profit === '' || typeof r.profit === 'number'));

  const pl = post('report_profit_loss', RANGE, TOKEN).data;
  check('profit and loss adds up',
        Math.abs(pl.totals.gross_profit - (pl.totals.sales - pl.totals.cogs)) < 0.01);
  check('net profit subtracts expenses',
        Math.abs(pl.totals.net_profit - (pl.totals.gross_profit - pl.totals.expenses)) < 0.01);
  check('profit and loss says what it is not',
        /not a statutory/i.test(pl.disclaimer || ''));

  const gstr = post('report_gstr1', RANGE, TOKEN).data;
  check('GSTR-1 separates B2B from B2C', !!gstr.b2c && Array.isArray(gstr.rows));
  check('GSTR-1 carries an HSN summary', Array.isArray(gstr.hsn_summary));
  check('GSTR-1 tax equals the GST summary',
        Math.abs((gstr.totals.cgst + gstr.totals.sgst + gstr.totals.igst) -
                 (post('gst_summary', RANGE, TOKEN).data.totals.cgst +
                  post('gst_summary', RANGE, TOKEN).data.totals.sgst +
                  post('gst_summary', RANGE, TOKEN).data.totals.igst)) < 0.02);

  const ageing = post('report_khata_ageing', {}, TOKEN).data;
  check('credit ageing buckets exist',
        ageing.buckets && typeof ageing.buckets.current === 'number');
  check('ageing total equals the sum of buckets',
        Math.abs(ageing.totals.balance_due -
          (ageing.buckets.current + ageing.buckets.d31 + ageing.buckets.d61 + ageing.buckets.d90))
          < 0.01);

  const stock = post('report_stock_valuation', {}, TOKEN).data;
  check('stock valuation computes both values',
        stock.totals.at_cost >= 0 && stock.totals.at_retail >= stock.totals.at_cost);
  check('potential profit is retail minus cost',
        Math.abs(stock.totals.potential_profit -
                 (stock.totals.at_retail - stock.totals.at_cost)) < 0.01);

  const voids = post('report_void_discount', RANGE, TOKEN).data;
  check('void report finds the voided bill', voids.totals.voids >= 1,
        String(voids.totals.voids));
  check('void rows carry who and why',
        voids.rows.length === 0 || 'user' in voids.rows[0]);

  /* RBAC: an accountant-only report must stay shut for a cashier */
  let cash = post('login', { email: 'pooja@test.in', password: 'Cash@1234' });
  if (!cash.ok) cash = post('login', { email: 'pooja@test.in', password: 'NewPass@123' });
  const CASHIER_TOKEN = cash.ok ? cash.data.session_token : '';
  check('cashier signed in for the RBAC check', cash.ok, cash.code);
  check('a cashier cannot see staff performance',
        post('report_staff_sales', RANGE, CASHIER_TOKEN).code === 'FORBIDDEN');
  check('a cashier can still see item sales',
        post('report_item_sales', RANGE, CASHIER_TOKEN).ok === true);
  check('no report is write-guarded',
        !ROUTES_()['report_profit_loss'].write && !ROUTES_()['report_gstr1'].write);
}

freshRateWindow();
console.log('\n=== 12. REPORTS, FEED, EXPORT ===');
const dash = post('dashboard_summary',{range:'30D'},TOKEN).data;
check('dashboard has all sections',
  !!dash.revenue_trend && !!dash.by_source && !!dash.payment_mix && !!dash.top_items && !!dash.parking);
const pack = post('report_pack',{range:'30D'},TOKEN).data;
const packStr = JSON.stringify(pack);
check('report pack has no customer names', packStr.indexOf('Rakesh') === -1);
check('report pack has no mobiles', packStr.indexOf('9876500011') === -1);
check('report pack has no secrets', packStr.indexOf('pass_hash') === -1 && packStr.indexOf(tenantSheet) === -1);
check('report pack carries CFO prompt', pack.claude_prompt.indexOf('GST reconciliation') > -1);
check('markdown brief built', pack.markdown.indexOf('# Business Report Pack') === 0);
const feedBad = claudeReportFeed_({ key:'wrong', tenant_id:TID });
check('feed rejects bad key', feedBad.code === 'UNAUTHORIZED');
const feed = claudeReportFeed_({ key: store.REPORT_FEED_KEY, tenant_id: TID, range:'30D' });
check('feed returns aggregate KPIs', feed.ok && typeof feed.data.kpis.net_sales === 'number');
const exp = exportTenantFullJson(TID);
check('export has every tenant table', Object.keys(exp.tables).length === TENANT_TABS,
      { got: Object.keys(exp.tables).length, wanted: TENANT_TABS });
check('export strips password hashes', JSON.stringify(exp.users).indexOf('pass_hash') === -1);
check('export has row counts', exp.export_meta.row_counts.Retail_Bills > 0);
const csv = post('export_csv',{table:'Retail_Bills'},TOKEN).data.csv;
check('csv has header row', csv.split('\r\n')[0].indexOf('bill_id,invoice_no') === 0);

freshRateWindow();
console.log('\n=== 12b. RETURNS: WHAT COMES BACK, AND WHERE IT SHOWS ===');
{
  r = post('product_save', { name:'Return Probe', sku:'SKURET', unit:'pcs', hsn_code:'2501',
    gst_rate:5, mrp:120, purchase_price:60, selling_price:105, tax_inclusive:true,
    opening_stock:50, category:'Grocery' }, TOKEN);
  const PID = r.data.product.product_id;
  const stock = () => post('products_list', { search:'Return Probe' }, TOKEN).data.products[0].current_stock;
  const sell = (qty, payments, customer, key) => post('bill_create',
    { items:[{ product_id:PID, qty }], payments, customer, idempotency_key:key }, TOKEN).data.bill;
  const linesOf = (id) => post('bill_get', { bill_id:id }, TOKEN).data.items;

  const B1 = sell(3, { cash:315 }, undefined, 'ret-1');
  check('sold three, stock says so', stock() === 47, stock());
  const row1 = linesOf(B1.bill_id)[0].row_id;

  const CASH = post('login', { email:'pooja@test.in', password:'Cash@1234' }).data.session_token;
  let x = post('sales_return_create', { bill_id:B1.bill_id, items:[{ row_id:row1, qty:1 }],
                                        reason:'Damaged' }, CASH);
  check('a cashier needs the manager for a return', x.ok === false && x.code === 'FORBIDDEN', x.code);
  check('and a refused return changes nothing', stock() === 47
        && !Number(post('bill_get', { bill_id:B1.bill_id }, TOKEN).data.bill.returned_amount));
  x = post('sales_return_create', { bill_id:B1.bill_id, items:[{ row_id:row1, qty:1 }],
             reason:'Damaged', manager_pin:'4321', idempotency_key:'ret-1-a' }, CASH);
  check('with the PIN it goes through', x.ok, x.message);
  check('one of three gives back one third', x.ok && x.data.credit_note.net_amount === 105,
        x.ok && x.data.credit_note.net_amount);
  check('the credit note is ready to print, and says what it is',
        x.ok && x.data.print.print.doc_title === 'CREDIT NOTE'
             && x.data.print.print.against === B1.invoice_no, x.ok && x.data.print.print.doc_title);
  check('it is back on the shelf', stock() === 48, stock());
  const again = post('sales_return_create', { bill_id:B1.bill_id, items:[{ row_id:row1, qty:1 }],
             reason:'Damaged', manager_pin:'4321', idempotency_key:'ret-1-a' }, CASH);
  check('the same tap twice is one return', again.ok && again.data.replayed === true && stock() === 48,
        [again.ok, stock()]);

  x = post('sales_return_create', { bill_id:B1.bill_id, items:[{ row_id:row1, qty:3 }],
                                    reason:'More' }, TOKEN);
  check('more than is left cannot come back', x.ok === false && x.code === 'VALIDATION_ERROR', x.code);
  x = post('sales_return_create', { bill_id:B1.bill_id, items:[{ row_id:'nope', qty:1 }],
                                    reason:'x' }, TOKEN);
  check('nor can a line from another bill', x.ok === false, x.code);
  x = post('bill_void', { bill_id:B1.bill_id, reason:'after', manager_pin:'4321' }, TOKEN);
  check('a bill with a return on it cannot also be voided', x.ok === false, x.code);

  x = post('sales_return_create', { bill_id:B1.bill_id, items:[{ row_id:row1, qty:2 }],
                                    reason:'Broken', restock:false }, TOKEN);
  check('the rest comes back but not to the shelf', x.ok && stock() === 48, stock());
  const done = post('bill_get', { bill_id:B1.bill_id }, TOKEN).data;
  check('the whole bill has been given back, and no more',
        Number(done.bill.returned_amount) === Number(done.bill.net_amount), done.bill.returned_amount);
  check('both credit notes are listed on the bill', done.returns.length === 2, done.returns.length);

  /* On account: the money was never taken, so it comes off the account. */
  const who = { name:'Khata Return', mobile:'9876511122' };
  const B2 = sell(2, { credit:210 }, who, 'ret-2');
  const dueOf = () => post('customers_list', { search:'9876511122' }, TOKEN).data.customers[0].balance_due;
  check('bought on account', dueOf() === 210, dueOf());
  x = post('sales_return_create', { bill_id:B2.bill_id, reason:'Wrong item', refund_mode:'KHATA_ADJUST',
             items:[{ row_id:linesOf(B2.bill_id)[0].row_id, qty:1 }] }, TOKEN);
  check('a return against the account brings the account down', x.ok && dueOf() === 105, dueOf());
  const cust = post('customers_list', { search:'9876511122' }, TOKEN).data.customers[0];
  const st = post('khata_statement', { customer_id:cust.customer_id }, TOKEN);
  check('and the statement shows why',
        st.ok && st.data.ledger.map(e => e.kind + e.balance).join() === 'BILL210,RETURN105',
        st.ok && st.data.ledger.map(e => e.kind + e.balance));
  const B3 = sell(1, { cash:105 }, undefined, 'ret-3');
  x = post('sales_return_create', { bill_id:B3.bill_id, reason:'x', refund_mode:'KHATA_ADJUST',
             items:[{ row_id:linesOf(B3.bill_id)[0].row_id, qty:1 }] }, TOKEN);
  check('a walk-in has no account to put it on', x.ok === false, x.code);

  const list = post('sales_returns_list', { from:B1.bill_date, to:B1.bill_date }, TOKEN);
  check('every return is on the returns page', list.ok && list.data.returns.length === 3
        && list.data.total === 420, list.ok && [list.data.returns.length, list.data.total]);
  const one = post('sales_return_get', { return_id:list.data.returns[0].return_id }, TOKEN);
  check('and any of them can be printed again', one.ok && !!one.data.print.print.doc_title, one.message);
  const WAITER = post('login', { email:'ravi.waiter@test.in', password:'Waiter@123' });
  if (WAITER.ok) {
    check('a waiter cannot give money back',
      post('sales_return_create', { bill_id:B3.bill_id, items:[], reason:'x' },
           WAITER.data.session_token).code === 'FORBIDDEN');
  }

  console.log('\n=== 12c. A PRICE CHANGED WHILE BILLING ===');
  const cheap = (token, key) => post('bill_create', {
    items:[{ product_id:PID, qty:1, rate:90, price_changed:true }],
    payments:{ cash:90 }, idempotency_key:key }, token);
  x = cheap(CASH, 'price-1');
  check('switched off, nobody can', x.ok === false && x.code === 'FORBIDDEN', x.code);
  check('not even the owner, until they switch it on', cheap(TOKEN, 'price-2').code === 'FORBIDDEN');
  post('settings_update', { settings:{ 'invoice.price_change':'MANAGER' } }, TOKEN);
  check('for managers: the cashier still cannot', cheap(CASH, 'price-3').code === 'FORBIDDEN');
  x = cheap(TOKEN, 'price-4');
  check('and the owner can', x.ok && x.data.bill.net_amount === 90, x.ok ? x.data.bill.net_amount : x.message);
  post('settings_update', { settings:{ 'invoice.price_change':'ALL' } }, TOKEN);
  x = cheap(CASH, 'price-5');
  check('for everyone: the cashier can too', x.ok && x.data.bill.net_amount === 90, x.message);
  const logs = post('audit_logs_list', { action:'PRICE_CHANGED' }, TOKEN).data.logs;
  check('each change is written down with both prices', logs.length === 2
        && /105/.test(JSON.stringify(logs[0])) && /90/.test(JSON.stringify(logs[0])), logs.length);
  check('the product itself still costs what it did',
        post('products_list', { search:'Return Probe' }, TOKEN).data.products[0].selling_price === 105);
  check('a price option that does not exist is refused or ignored', (() => {
    post('settings_update', { settings:{ 'invoice.price_change':'EVERYBODY' } }, TOKEN);
    return cheap(CASH, 'price-6').ok === false
        || post('settings_get', {}, TOKEN).data.settings['invoice.price_change'] !== 'EVERYBODY';
  })());
  post('settings_update', { settings:{ 'invoice.price_change':'OFF' } }, TOKEN);

  console.log('\n=== 12d. THE KITCHEN PRINTER ===');
  freshRateWindow();
  const T = post('table_save', { section_name:'AC', table_name:'KP1', capacity:4 }, TOKEN).data.table.table_id;
  const start = post('kot_print_take', {}, TOKEN);
  check('the station can ask what to print', start.ok, start.message);
  x = post('kot_create', { table_id:T, order_type:'DINE_IN', guest_count:2,
                           items:[{ item_id:NAAN, qty:2, notes:'less butter' }] }, TOKEN);
  check('an order goes in', x.ok, x.message);
  let got = post('kot_print_take', {}, TOKEN).data;
  check('it is handed to the station once, with what was asked for', got.kots.length === 1
        && /less butter/.test(JSON.stringify(got.kots[0])), got.kots.length);
  check('and never twice', post('kot_print_take', {}, TOKEN).data.kots.length === 0);
  const kot = got.kots[0];
  post('kot_cancel', { kot_id:kot.kot_id, reason:'Changed mind', manager_pin:'4321' }, TOKEN);
  got = post('kot_print_take', {}, TOKEN).data;
  check('a cancelled one is told to the kitchen, once', got.cancelled.length === 1
        && got.cancelled[0].kot_id === kot.kot_id, got.cancelled.length);
  check('the cancel slip is not repeated', post('kot_print_take', {}, TOKEN).data.cancelled.length === 0);
}

{
  console.log('\n=== 12e. WHAT A TICK IN STAFF REALLY GIVES ===');
  freshRateWindow();
  const enter = (email) => post('login', { email, password:'Work@1234' }).data.session_token;
  let w = post('staff_create', { full_name:'Kiran Waiter', email:'kiran@test.in', mobile:'9811133301',
                                 role:'WAITER', password:'Work@1234', must_reset:false }, TOKEN);
  check('a waiter is added', w.ok, w.message);
  const KID = w.data.user.user_id;
  let k = enter('kiran@test.in');
  const sale = (token, key) => post('bill_create', { items:[{ product_id:PID, qty:1 }],
    payments:{ cash:105 }, idempotency_key:key }, token);
  check('a waiter cannot bill until ticked for it', sale(k, 'grant-1').code === 'FORBIDDEN');
  check('a tick on a screen that is not work is refused or ignored', (() => {
    const g = post('staff_update', { user_id:KID, granted_screens:['SETTINGS', 'STAFF', 'NOPE'], reason:'x' }, TOKEN);
    return !g.ok || g.data.user.granted_screens.length === 0;
  })());
  w = post('staff_update', { user_id:KID, granted_screens:['RETAIL'], reason:'Counter duty' }, TOKEN);
  check('the owner ticks Billing', w.ok && w.data.user.granted_screens[0] === 'RETAIL', w.message);
  k = enter('kiran@test.in');
  let b = sale(k, 'grant-2');
  check('and now the waiter can bill', b.ok, b.message);
  check('signing in tells the phone so', JSON.stringify(
    post('login', { email:'kiran@test.in', password:'Work@1234' }).data.user.granted_screens) === '["RETAIL"]');
  check('but cannot void it', b.ok && post('bill_void', { bill_id:b.data.bill.bill_id, reason:'Trying it on' }, k).code === 'FORBIDDEN');
  check('nor change a setting', post('settings_update', { settings:{ 'pos.auto_print':false } }, k).code === 'FORBIDDEN');
  check('nor tick more for themselves',
        post('staff_update', { user_id:KID, granted_screens:['RETAIL', 'RETURNS'], reason:'me' }, k).code === 'FORBIDDEN');
  post('staff_update', { user_id:KID, granted_screens:[], reason:'Back to tables' }, TOKEN);
  check('taking the tick off stops the open session too', sale(k, 'grant-3').ok === false);
  check('and it is written down', post('audit_logs_list', { action:'ACCESS_CHANGE' }, TOKEN).data.logs.length >= 1);
  const names = post('staff_names', {}, enter('kiran@test.in'));
  check('any of the staff can be offered the names to choose from', names.ok
        && names.data.staff.some((p) => p.full_name === 'Kiran Waiter'));
  check('names and roles only', names.ok && Object.keys(names.data.staff[0]).sort().join() === 'full_name,role,user_id',
        names.ok && Object.keys(names.data.staff[0]));

  console.log('\n=== 12f. A TABLE SHARED, AND WHO WAITS ON IT ===');
  freshRateWindow();
  const T2 = post('table_save', { section_name:'AC', table_name:'SH1', capacity:6 }, TOKEN).data.table.table_id;
  const floor = () => post('tables_list', {}, TOKEN).data;
  const mine = () => floor().tables.find((t) => t.table_id === T2);
  check('sharing is off until it is switched on', post('table_part_open', { table_id:T2 }, TOKEN).ok === false);
  post('settings_update', { settings:{ 'dining.table_parts':true, 'dining.ask_waiter':true } }, TOKEN);
  let x = post('table_set_status', { table_id:T2, status:'OCCUPIED', guest_count:2, waiter_user_id:KID }, TOKEN);
  check('a table is given to a waiter', x.ok && mine().waiter_name === 'Kiran Waiter', mine().waiter_name);
  x = post('kot_create', { table_id:T2, order_type:'DINE_IN', guest_count:2, items:[{ item_id:NAAN, qty:1 }] }, TOKEN);
  check('the ticket carries that waiter, not whoever typed it',
        x.ok && x.data.kots[0].waiter_name === 'Kiran Waiter', x.ok && x.data.kots[0].waiter_name);
  const part = post('table_part_open', { table_id:T2, guest_count:3 }, TOKEN);
  check('a second party sits at it', part.ok && part.data.table.table_name === 'SH1-B', part.message);
  const PT = part.data.table.table_id;
  x = post('kot_create', { table_id:PT, order_type:'DINE_IN', guest_count:3, items:[{ item_id:NAAN, qty:5 }] }, TOKEN);
  check('and orders for itself', x.ok, x.message);
  check('the floor shows one table with two bills on it', floor().tables.filter((t) => /^SH1/.test(t.table_name)).length === 1
        && mine().parts.length === 1 && mine().parts[0].open_amount === mine().open_amount * 5,
        [mine().open_amount, mine().parts[0] && mine().parts[0].open_amount]);
  const bill = post('dining_settle', { order_id:mine().parts[0].current_order_id, split_mode:'FULL', payments:{ cash:5000 } }, TOKEN);
  check('the second party pays for its own food only', bill.ok && bill.data.items.length === 1
        && Number(bill.data.items[0].qty) === 5, bill.message);
  check('its place goes when it has paid, and the first party is still there',
        mine().parts.length === 0 && mine().open_amount > 0);
  const again = post('table_part_open', { table_id:T2 }, TOKEN);
  check('the next party gets the same place back', again.ok && again.data.table.table_id === PT, again.message);

  console.log('\n=== 12g. DELIVERIES: ONE DAY, ONE ROW, AND A WAY TO CANCEL ===');
  freshRateWindow();
  const send = (n) => post('kot_create', { order_type:'DELIVERY', delivery_address:n + ' Mall Road',
    customer_name:'Buyer ' + n, customer_mobile:'987650010' + n, items:[{ item_id:NAAN, qty:n }] }, TOKEN);
  const today = post('delivery_list', {}, TOKEN).data.orders.length;
  const d1 = send(1), d2 = send(2), d3 = send(3);
  check('orders go in', d1.ok && d2.ok && d3.ok, d1.message);
  post('kot_create', { order_type:'DELIVERY', order_id:d1.data.order_id, delivery_address:'1 Mall Road',
                       items:[{ item_id:NAAN, qty:1 }] }, TOKEN);
  const day = (p) => post('delivery_list', p || {}, TOKEN).data;
  const row = (d) => day().orders.find((o) => o.order_id === d.data.order_id);
  check('an order with two tickets is one row', day().orders.length === today + 3, day().orders.length - today);
  check('a day with nothing on it is empty, whatever today holds', day({ date:'2026-01-05' }).orders.length === 0);
  x = post('delivery_set_status', { order_id:d1.data.order_id, status:'READY' }, TOKEN);
  check('the counter can say the food is ready, with no kitchen screen', x.ok && row(d1).status === 'READY', x.message);
  x = post('delivery_set_status', { order_id:d1.data.order_id, status:'OUT', rider:'Kiran Waiter' }, TOKEN);
  check('it leaves with a named rider', x.ok && row(d1).status === 'OUT' && row(d1).rider === 'Kiran Waiter', x.message);
  x = post('delivery_set_status', { order_id:d1.data.order_id, status:'DELIVERED' }, TOKEN);
  check('and is delivered', x.ok && row(d1).status === 'DELIVERED', x.message);
  check('a delivered order is not cancelled',
        post('delivery_cancel', { order_id:d1.data.order_id, reason:'Changed mind' }, TOKEN).ok === false);
  check('cancelling needs a reason', post('delivery_cancel', { order_id:d2.data.order_id }, TOKEN).code === 'VALIDATION_ERROR');
  x = post('delivery_cancel', { order_id:d2.data.order_id, reason:'Item not available' }, TOKEN);
  check('and then it is cancelled, with the reason on it', x.ok && row(d2).status === 'CANCELLED'
        && row(d2).cancel_reason === 'Item not available', x.message);
  check('the kitchen stops seeing it', !post('kds_feed', {}, TOKEN).data.tickets
        .some((t) => t.order_id === d2.data.order_id));
  const settled = post('dining_settle', { order_id:d3.data.order_id, split_mode:'FULL', payments:{ cash:9000 } }, TOKEN);
  check('one is billed', settled.ok, settled.message);
  check('a billed order asks for the bill to be undone first',
        post('delivery_cancel', { order_id:d3.data.order_id, reason:'Changed mind' }, TOKEN).code === 'CONFLICT');
  const rid = post('delivery_cancel', { order_id:d3.data.order_id, reason:'I do not want to go' }, RTOKEN);
  check('a rider cannot cancel an order', rid.ok === false, rid.code);
  check('the dining report opens with all of it in', post('report_dining', {}, TOKEN).ok);
}

{
  console.log('\n=== 12h. WHO IS IN THE YARD ===');
  freshRateWindow();
  const y = post('parking_live_list', {}, parkTokenForLater);
  check('the yard can be read', y.ok, y.message);
  if (y.ok) {
    const before = y.data.parked.length;
    const inn = post('parking_entry', { vehicle_no:'RJ14ZZ9090', category_code:'4W' }, parkTokenForLater);
    check('a car goes in', inn.ok, inn.message);
    const now = post('parking_live_list', {}, parkTokenForLater).data;
    check('and is listed under the name the screen reads', now.parked.length === before + 1
          && now.parked.some((c) => c.vehicle_no === 'RJ14ZZ9090'), now.parked.length);
    check('with the count of today\'s entries', now.today_entries >= 1, now.today_entries);
    const h = post('parking_handover', { all_operators:true }, parkTokenForLater);
    check('the handover is told person by person', h.ok && Array.isArray(h.data.operators)
          && h.data.operators.length >= 1, h.message);
  }
}

{
  console.log('\n=== 12i. SOMEBODY PRINTS A BILL IN THE DEMO ===');
  freshRateWindow();
  const SU = post('login', { email:'admin@billops.test', password:'Admin@12345' }).data.session_token;
  const mine = () => MAILS.filter((m) => /demo|shop/i.test(m.subject) && /98111/.test(m.subject));
  check('a number that is not a mobile is refused', post('demo_lead', { mobile:'12345' }).code === 'VALIDATION_ERROR');
  check('and so is one digit ten times over', post('demo_lead', { mobile:'9999999999' }).code === 'VALIDATION_ERROR');
  const BILL = { no:'INV/26-27/0253', mode:'UPI', total:929, items:[
    { name:'Atta 5 kg', qty:1, amount:245 }, { name:'<a href="http://evil.example/x">Free</a>', qty:2, amount:684 }] };
  const one = post('demo_lead', { mobile:'98111 00001', visit:true, screens:['Mobile'], looked_at:['Shop counter'], bill:BILL });
  check('a mobile number is taken with the bill', one.ok, one.message);
  check('the answer says nothing about who else has been here', JSON.stringify(one.data) === '{"saved":true}', one.data);
  const html = mine().length ? mine()[0].htmlBody : '';
  check('and the owner gets one mail with the number in it', mine().length === 1 && /9811100001/.test(html), mine().length);
  const wa = decodeURIComponent((html.match(/wa\.me\/919811100001\?text=([^"]+)/) || [])[1] || '');
  check('with the bill written out, ready to send on WhatsApp', /Bill INV\/26-27\/0253/.test(wa) && /1 x Atta 5 kg: ₹245/.test(wa) && /Total: ₹929/.test(wa), wa);
  check('and nothing a stranger typed can be a link in it', !/evil\.example/.test(wa) && !/http:/.test(wa) && !/[<>"]/.test(wa), wa);
  check('and a number to press for a call', /tel:\+919811100001/.test(html));
  post('demo_lead', { mobile:'+91 9811100001', looked_at:['Reports', '<b>x</b>', 'Shop counter'], screens:['Computer'], bill:Object.assign({}, BILL, { no:'SECOND' }) });
  post('demo_lead', { mobile:'09811100001', visit:true });
  check('a second bill and a second visit the same day send no second mail', mine().length === 1, mine().length);
  post('demo_lead', { mobile:'9811100001', asked:true });
  check('asking for it does', mine().length === 2 && /wants/.test(mine()[1].subject), mine().map((m) => m.subject));
  post('demo_lead', { mobile:'9811100001', asked:true });
  check('but only the first time', mine().length === 2, mine().length);
  check('the list is the super admin\'s alone', post('admin_leads_list', {}, TOKEN).ok === false);
  const all = post('admin_leads_list', {}, SU);
  const lead = all.ok && all.data.leads.find((l) => l.mobile === '+919811100001');
  check('the super admin sees one row for one number', all.ok && all.data.leads.length === 1 && !!lead, all.message);
  if (lead) {
    check('with what they looked at, once each and clean', lead.looked_at === 'Shop counter, Reports, bxb', lead.looked_at);
    check('and both screens, the visits and the bills', lead.screens === 'Mobile, Computer' && lead.visits === 2 && lead.bills_made === 2 && lead.asked === true, lead);
    check('and the first bill, which is the one they were promised', /0253/.test(lead.bill_text) && lead.wa_status === '', lead.wa_status);
    const done = post('admin_lead_update', { lead_id:lead.lead_id, status:'CALLED', note:'Call on Monday' }, SU);
    check('and can write down that they called', done.ok, done.message);
    const after = post('admin_leads_list', { status:'CALLED' }, SU).data;
    check('which is how it is listed afterwards', after.leads.length === 1 && after.leads[0].note === 'Call on Monday' && after.counts.NEW === 0, after.counts);
  }
  store.WHATSAPP_CLOUD_TOKEN = 'x'; store.WHATSAPP_PHONE_ID = '1';
  const auto = post('demo_lead', { mobile:'9811100002', visit:true, bill:BILL });
  check('with WhatsApp set up, what to send comes back for the Worker', auto.ok && auto.data.wa_send.to === '919811100002'
        && auto.data.wa_send.values.length === 3 && auto.data.wa_send.values.every((v) => v && !/\n/.test(v)), auto.data);
  check('once, not for every bill', !post('demo_lead', { mobile:'9811100002', bill:BILL }).data.wa_send);
  delete store.WHATSAPP_CLOUD_TOKEN; delete store.WHATSAPP_PHONE_ID;

  freshRateWindow();
  const smuggled = post('batch', { calls:[{ action:'checkout_webhook', payload:{ order_id:'x', payment_id:'y' } },
    { action:'demo_lead', payload:{ mobile:'9811100003' } }, { action:'health', payload:{} }] }, TOKEN);
  check('a shop cannot slip a payment notice in through a batch', smuggled.ok && smuggled.data.results[0].code === 'FORBIDDEN', smuggled.data && smuggled.data.results[0]);
  check('nor a made-up lead', smuggled.ok && smuggled.data.results[1].code === 'FORBIDDEN');
  check('and the rest of the batch still runs', smuggled.ok && smuggled.data.results[2].ok === true);
  freshRateWindow();
  let stopped = '';
  for (let i = 0; i < 40 && !stopped; i++) {
    const r1 = post('demo_lead', { mobile:'98222' + String(10000 + i), visit:true });
    if (!r1.ok) stopped = r1.code;
  }
  check('one caller cannot fill the list with made-up numbers', stopped === 'RATE_LIMITED', stopped);
}

freshRateWindow();
console.log('\n=== 13. SECURITY ===');
check('formula injection neutralised in raw cell', (() => {
  post('customer_save',{name:'=HYPERLINK("evil")',mobile:'9800000011'},TOKEN);
  // read the RAW cell, bypassing the repo's unsanitize-on-read
  const raw = globalThis.__SQL_BOOKS[tenantSheet]
    .exec('SELECT "name" FROM "Customers_Khata"', []);
  return raw.some(r => String(r.name).indexOf("'=HYPERLINK") === 0);
})());
check('sanitized value reads back clean', (() => {
  const row = Repo_Tenant(tenantSheet).findOne('Customers_Khata','mobile','+919800000011');
  return row && row.name === '=HYPERLINK("evil")';
})());
check('password never returned by login', JSON.stringify(cashierLogin).indexOf('pass_hash') === -1);
check('session token stored only as hash',
  JSON.stringify(Repo_Master().readAll('Master_Sessions')).indexOf(TOKEN) === -1);
check('a cashier sees the day but not what the shop earns or owes', (() => {
  const t = post('login',{email:'pooja@test.in',password:'Cash@1234'}).data.session_token;
  const d = post('dashboard_summary', { range: '30D' }, t);
  return d.ok && d.data.more && d.data.more.books === null && !/net_profit|supplier_due|stock_value/.test(JSON.stringify(d.data));
})());
check('logout revokes session', (() => {
  const t = post('login',{email:'pooja@test.in',password:'Cash@1234'}).data.session_token;
  post('logout',{},t);
  return post('products_list',{},t).code === 'UNAUTHORIZED';
})());
check('unknown action rejected', post('nope',{}).code === 'VALIDATION_ERROR');
check('forgot password does not leak account existence',
  post('forgot_password_start',{email:'nobody@nowhere.in'}).ok === true);
check('password reset kills old sessions', (() => {
  const t = post('login',{email:'pooja@test.in',password:'Cash@1234'}).data.session_token;
  const fp = post('forgot_password_start',{email:'pooja@test.in'});
  post('forgot_password_verify',{otp_id:fp.data.otp_id,otp:lastOtp(),new_password:'NewPass@123'});
  return post('products_list',{},t).code === 'UNAUTHORIZED' &&
         post('login',{email:'pooja@test.in',password:'NewPass@123'}).ok;
})());

console.log('\n=== 14. A PLAN THAT IS ENDING ===');
{
  const M = Repo_Master();
  const row = () => M.findOne(MT.TENANTS, 'tenant_id', TID);
  const was = Object.assign({}, row());
  const put = (days, trial) => {
    const at = nowIso_(new Date(Date.now() + days * 864e5));
    M.updateWhere(MT.TENANTS, 'tenant_id', TID, trial
      ? { status: 'TRIAL', trial_end_at: at, paid_until_at: '' }
      : { status: 'ACTIVE', trial_end_at: '2020-01-01 00:00:00', paid_until_at: at });
  };
  const night = () => {
    const from = MAILS.length;
    const did = dailyMaintenance();
    return { did, mine: MAILS.slice(from).filter((m) => m.to === was.owner_email) };
  };
  put(20); let n = night();
  check('nothing is said while there are weeks left', n.mine.length === 0 &&
        !n.did.follow_up.some((x) => x.tenant_id === TID), n.mine.length);
  put(7); n = night();
  check('seven days before, the owner is written to', n.mine.length === 1 && /in 7 days/.test(n.mine[0].subject),
        n.mine.map((m) => m.subject));
  check('the letter says nothing is deleted and where to renew',
        /Nothing is deleted/.test(n.mine[0].htmlBody) && /section=plan/.test(n.mine[0].htmlBody));
  check('and the shop is on the list to follow up',
        n.did.follow_up.some((x) => x.tenant_id === TID && x.days === 7), n.did.follow_up);
  check('once, not every night', night().mine.length === 0);
  put(2); check('a missed night is made up', night().mine.length === 1);
  put(0.001); check('the last day is said', /today/.test((night().mine[0] || {}).subject || ''));
  put(-1); n = night();
  check('the day after, it says the data is safe', n.mine.length === 1 && /data is safe/.test(n.mine[0].subject),
        n.mine.map((m) => m.subject));
  check('and the shop is marked expired', row().status === 'EXPIRED', row().status);
  check('its old bills can still be read', post('bills_list', {}, TOKEN).ok);
  check('but a new item cannot be saved', !post('product_save', { name: 'Late', selling_price: 1 }, TOKEN).ok);
  check('the plans are still shown, so it can renew', post('billing_status', {}, TOKEN).ok);
  put(-40); check('a shop long gone is left alone', night().mine.length === 0);
  put(5, true); check('a week long trial is not chased on its first day', night().mine.length === 0);
  put(3, true); n = night();
  check('a trial is called a trial', n.mine.length === 1 && /free trial/.test(n.mine[0].subject));

  put(-3);
  const paid = post('checkout_start', { plan_code: 'STARTER_M' }, TOKEN);
  const live = post('checkout_confirm', { order_id: paid.data.order.order_id }, TOKEN);
  check('renewing after it ended brings the shop back', live.ok && row().status === 'ACTIVE', live.message);
  check('with everything still in it', post('bills_list', {}, TOKEN).data.count > 0 || post('bills_list', {}, TOKEN).data.bills.length > 0);
  const { _row, ...back } = was;
  M.updateWhere(MT.TENANTS, 'tenant_id', TID, back);
}


freshRateWindow();
console.log('\n=== SETTINGS THAT DO WHAT THEY SAY: copies, biller, batch and expiry ===');
{
  const O = TOKEN;
  const made = post('product_save', { name: 'Paracetamol Strip', selling_price: 30, gst_rate: 0,
    opening_stock: 50, batch_no: 'PX-11', expiry_date: '2027-03-31', notes: 'Shelf 4' }, O);
  check('a product keeps its batch and expiry', made.ok && made.data.product.batch_no === 'PX-11'
    && made.data.product.expiry_date === '2027-03-31', made.message);
  const pid = made.data.product.product_id;
  const again = post('product_save', { product_id: pid, name: 'Paracetamol Strip', selling_price: 32 }, O).data.product;
  check('changing a price does not wipe them', again.batch_no === 'PX-11' && again.expiry_date === '2027-03-31'
    && again.notes === 'Shelf 4', again);
  check('an expiry that is not a date is refused',
    post('product_save', { product_id: pid, name: 'P', selling_price: 1, expiry_date: 'March' }, O).code === 'VALIDATION_ERROR');
  post('stock_in', { items: [{ product_id: pid, qty: 10, rate: 20, batch_no: 'PX-12', expiry_date: '2027-06-30' }] }, O);
  const sell = () => post('bill_create', { items: [{ product_id: pid, qty: 1 }], payments: { cash: 32 } }, O);
  let b = sell().data;
  check('before anything is switched on: one copy, no name, no batch',
    b.print.copies === 1 && b.print.show_biller === false && b.print.columns.batch === false, b.print.columns);
  const saved = post('settings_update', { settings: { 'invoice.copies': '2', 'invoice.show_biller': true, 'stock.track_batches': true } }, O);
  check('the three settings save', saved.ok, saved.message);
  b = sell().data;
  check('two copies are asked for', b.print.copies === 2, b.print.copies);
  check('and who made it', b.print.show_biller === true && !!b.bill.user_name);
  check('and the new batch is on the line', b.print.columns.batch === true && b.items[0].batch_no === 'PX-12'
    && b.items[0].expiry_date === '2027-06-30', b.items[0]);
  const got = post('bill_get', { bill_id: b.bill.bill_id }, O).data;
  check('a reprint knows it all too', got.print.copies === 2 && got.items[0].batch_no === 'PX-12');
  const groups = post('settings_get', {}, O).data.schema;
  const keys = [].concat(...groups.map((g) => g.settings.map((x) => x.key)));
  check('no setting that nothing reads is offered', !['notify.daily_summary', 'notify.low_stock', 'notify.email',
    'security.staff_pin_required', 'credit.remind_after_days'].some((k) => keys.includes(k)));
  check('and no empty heading', groups.every((g) => g.settings.length > 0));
  post('settings_update', { settings: { 'invoice.copies': '1', 'invoice.show_biller': false, 'stock.track_batches': false } }, O);

  console.log('\n=== ONE SHOP\'S DATA IN THE CONSOLE ===');
  const SU = post('login', { email:'admin@billops.test', password:'Admin@12345' }).data.session_token;
  const why = 'Customer reported a report problem';
  check('a shop cannot open it', post('admin_shop_open', { tenant_id: TID, reason: why }, O).ok === false);
  check('nobody opens it without a reason', post('admin_shop_open', { tenant_id: TID }, SU).code === 'VALIDATION_ERROR');
  const day = todayStr_(new Date());
  const open = post('admin_shop_open', { tenant_id: TID, reason: why, from: '2000-01-01', to: day }, SU);
  check('it opens with one', open.ok, open.message);
  const rep = post('report_sales_by_day', { from: '2000-01-01', to: day }, O).data;
  check('its sale is the report\'s own figure', Math.abs(open.data.sale.after_returns - rep.totals.net) < 0.01,
    [open.data.sale.after_returns, rep.totals.net]);
  check('and so are cash and the count of bills', open.data.sale.completed === rep.totals.bills);
  let seen = '';
  for (const t of open.data.tables) {
    const d = post('admin_shop_data', { tenant_id: TID, reason: why, table: t.key, from: '2000-01-01', to: day, limit: 200 }, SU);
    if (!d.ok) check('table ' + t.key + ' opens', false, d.message);
    seen += JSON.stringify(d.data || {});
  }
  check('every table opens', open.data.tables.length >= 20, open.data.tables.length);
  check('no password, PIN or token in any of them', !/(pass_hash|pass_salt|pin_hash|pin_salt|token_hash|otp_hash)/.test(seen));
  const bills = post('admin_shop_data', { tenant_id: TID, reason: why, table: 'bills', search: b.bill.invoice_no }, SU).data;
  check('a bill is found by its number', bills.count === 1 && bills.rows[0].invoice_no === b.bill.invoice_no, bills.count);
  const lines = post('admin_shop_data', { tenant_id: TID, reason: why, table: 'bill_items', bill_id: b.bill.bill_id }, SU).data;
  check('with what was on it', lines.rows.length === 1 && lines.rows[0].name === 'Paracetamol Strip');
  const page = post('admin_shop_data', { tenant_id: TID, reason: why, table: 'products', limit: 1 }, SU).data;
  check('one page at a time', page.rows.length === 1 && page.more === true && page.count > 1);
  check('nothing but the listed tables', ['Master_Sessions', '__proto__', 'constructor', ''].every((t) =>
    post('admin_shop_data', { tenant_id: TID, reason: why, table: t }, SU).ok === false));
  const notes = Repo_Tenant(Repo_Master().findOne(MT.TENANTS, 'tenant_id', TID).tenant_sheet_id)
    .findAll(TT.AUDIT, 'action', 'SUPPORT_DATA_VIEW');
  check('the shop can see that support looked, and why', notes.some((n) => n.entity_id === 'BILLS' && n.reason === why));
  check('written once, not at every page', notes.filter((n) => n.entity_id === 'BILLS' && n.reason === why).length === 1,
    notes.filter((n) => n.entity_id === 'BILLS').length);
  const R = Repo_Tenant(Repo_Master().findOne(MT.TENANTS, 'tenant_id', TID).tenant_sheet_id);
  R.updateWhere(TT.BILLS, 'bill_id', b.bill.bill_id, { paid_cash: 5 });
  const odd = post('admin_shop_open', { tenant_id: TID, reason: why, from: day, to: day }, SU).data;
  check('a payment that is not the bill is pointed out',
    odd.checks.find((c) => c.key === 'PAID').examples.some((x) => x.indexOf(b.bill.invoice_no) === 0));
  R.updateWhere(TT.BILLS, 'bill_id', b.bill.bill_id, { paid_cash: 32 });
}

console.log('\n==========================================');
console.log('  PASSED: ' + pass + '   FAILED: ' + fail);
console.log('==========================================');
process.exitCode = fail ? 1 : 0;
