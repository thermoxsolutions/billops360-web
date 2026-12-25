// Apps Script stub harness - validates Code_*.gs logic outside Google
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const IST = 5.5 * 3600 * 1000;
function shift(d){ return new Date(d.getTime() + IST); }
const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

function formatDate(date, tz, fmt) {
  const d = shift(date);
  const p = (n,l=2)=>String(n).padStart(l,'0');
  const Y=d.getUTCFullYear(), M=d.getUTCMonth()+1, D=d.getUTCDate();
  const H=d.getUTCHours(), m=d.getUTCMinutes(), s=d.getUTCSeconds();
  const h12 = H%12===0?12:H%12, ap = H<12?'AM':'PM';
  return fmt
    .replace("'T'", '\u0001')
    .replace(/yyyy/g, String(Y))
    .replace(/MM/g, p(M))
    .replace(/dd/g, p(D))
    .replace(/EEE/g, DAYS[d.getUTCDay()])
    .replace(/HHmmss/g, p(H)+p(m)+p(s))
    .replace(/HH/g, p(H))
    .replace(/hh/g, p(h12))
    .replace(/mm/g, p(m))
    .replace(/ss/g, p(s))
    .replace(/ a/g, ' '+ap)
    .replace(/\u0001/g, 'T');
}

const store = {};
global.Utilities = {
  DigestAlgorithm: { SHA_256: 'SHA_256' },
  Charset: { UTF_8: 'UTF_8' },
  formatDate,
  getUuid: () => crypto.randomUUID(),
  computeDigest: (alg, val) => Array.from(crypto.createHash('sha256').update(String(val)).digest()),
  computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', k).update(v).digest()),
  base64Encode: b => Buffer.from(typeof b === 'string' ? b : Uint8Array.from(b)).toString('base64'),
  base64EncodeWebSafe: b => Buffer.from(typeof b === 'string' ? b : Uint8Array.from(b)).toString('base64url'),
};
global.PropertiesService = { getScriptProperties: () => ({
  getProperty: k => (k in store ? store[k] : null),
  setProperty: (k,v) => { store[k]=String(v); },
}) };
const cacheStore = {};
global.CacheService = { getScriptCache: () => ({
  get: k => (k in cacheStore ? cacheStore[k] : null),
  put: (k,v) => { cacheStore[k]=v; },
  remove: k => { delete cacheStore[k]; },
  removeAll: ks => ks.forEach(k => delete cacheStore[k]),
}) };
global.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) };
global.SpreadsheetApp = { openById: () => { throw new Error('no sheet in harness'); }, create: () => { throw new Error('no sheet'); } };
global.DriveApp = { getFolderById: () => ({}), getFileById: () => ({ moveTo(){}, setSharing(){} }), createFolder: () => ({ getId: () => 'folder' }), Access:{PRIVATE:'P'}, Permission:{NONE:'N'} };
global.MailApp = { sendEmail: () => {}, getRemainingDailyQuota: () => 100 };
global.UrlFetchApp = { fetch: () => ({ getResponseCode: () => 500, getContentText: () => '{}' }) };
global.ScriptApp = { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ atHour: () => ({ nearMinute: () => ({ everyDays: () => ({ inTimezone: () => ({ create(){} }) }) }) }) }) }) };
global.ContentService = { createTextOutput: t => ({ setMimeType: () => t }), MimeType: { JSON: 'json' } };
global.MimeType = { PLAIN_TEXT: 'text/plain' };

/* The one list, so a new backend file cannot be loaded here and missed
   there. The path was also written as an absolute one from an older
   name for this folder, which would have stopped working the moment
   anyone cloned it anywhere else. */
const dir = path.join(__dirname, '..', 'backend');
const HANDLERS = JSON.parse(fs.readFileSync(path.join(dir, 'load-order.json'), 'utf8')).handlers;
for (const f of HANDLERS) {
  const src = fs.readFileSync(path.join(dir,f),'utf8');
  (0, eval)(src);
}

// ---- 1. route integrity ----
const routes = ROUTES_();
const names = Object.keys(routes);
const missing = names.filter(a => typeof routes[a].fn !== 'function');
const authKinds = {};
names.forEach(a => { authKinds[routes[a].auth] = (authKinds[routes[a].auth]||0)+1; });
const writes = names.filter(a => routes[a].write).length;
console.log('ROUTES: ' + names.length + ' actions | auth=' + JSON.stringify(authKinds) + ' | write-guarded=' + writes);
/* A CODE.X that does not exist is undefined, and appError_ then falls back
   to SERVER_ERROR - so an ordinary "not here" answered like a crash, in
   four handlers, silently. Nothing failed; the wrong code just went out.
   Every name used anywhere has to be a name that exists. */
{
  const fs2 = require('fs');
  const used = new Set();
  for (const f of HANDLERS) {
    const src = fs2.readFileSync(path.join(dir, f), 'utf8');
    for (const m of src.matchAll(/CODE\.([A-Z_]+)/g)) used.add(m[1]);
  }
  const have = Object.keys(CODE);
  const ghosts = [...used].filter((k) => !have.includes(k));
  console.log('ERROR CODES: ' + have.length + ' defined, ' + used.size + ' used'
    + (ghosts.length ? ' | GHOSTS: ' + ghosts.join(', ') : ' | no ghosts'));
  if (ghosts.length) process.exitCode = 1;
}

console.log('MISSING HANDLERS: ' + (missing.length ? missing.join(', ') : 'none'));

// ---- 2. schema sanity ----
let schemaErr = [];
for (const [tab, cols] of Object.entries(Object.assign({}, MASTER_SCHEMA, TENANT_SCHEMA))) {
  const dupes = cols.filter((c,i) => cols.indexOf(c) !== i);
  if (dupes.length) schemaErr.push(tab + ' duplicate cols: ' + dupes.join(','));
  if (cols.some(c => !c || !/^[a-z0-9_]+$/.test(c))) schemaErr.push(tab + ' bad col name');
}
console.log('SCHEMA TABS: master=' + Object.keys(MASTER_SCHEMA).length + ' tenant=' + Object.keys(TENANT_SCHEMA).length);
console.log('SCHEMA ERRORS: ' + (schemaErr.length ? schemaErr.join(' | ') : 'none'));

// ---- 3. money self-test ----
const res = runSelfTest();
console.log('SELF-TEST PASSED: ' + res.passed);
if (!res.passed) { console.log(res.failures.join('\n')); process.exitCode = 1; }
