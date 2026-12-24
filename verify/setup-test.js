const fs = require('fs'), path = require('path'), crypto = require('crypto');
const mock = require('./sheets-mock.js');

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
const TRIGGERS=[];
global.ScriptApp={
  getProjectTriggers:()=>TRIGGERS.slice(),
  newTrigger:(fn)=>({timeBased:()=>({atHour:()=>({nearMinute:()=>({everyDays:()=>({inTimezone:()=>({create(){TRIGGERS.push({getHandlerFunction:()=>fn});}})})})})})})
};
global.ContentService={createTextOutput:t=>({setMimeType:()=>t}),MimeType:{JSON:'json'}};
global.MimeType={PLAIN_TEXT:'text/plain'};

global.Session = { getEffectiveUser: () => ({ getEmail: () => 'owner@gmail.com' }) };
const dir='/home/claude/billing-ops-saas/backend';
for(const f of ['Code_Config.gs','Code_Master.gs','Code_Modules.gs', 'Code_Reports.gs', 'Code_Settings.gs', 'Code_OrderTypes.gs','Code_Devices.gs','Code_Setup.gs'])
  (0,eval)(fs.readFileSync(path.join(dir,f),'utf8'));

let fails = 0;
function must(label, cond){ if(cond){console.log('  PASS  '+label);} else {console.log('  FAIL  '+label); fails++;} }

console.log('\n=== GUARD RAILS (un-edited constants must stop the run) ===');
try { ONE_CLICK_SETUP(); must('un-edited email blocked', false); }
catch(e){ must('un-edited email blocked', /SETUP_SUPER_ADMIN_EMAIL/.test(e.message)); }

SETUP_SUPER_ADMIN_EMAIL = 'owner@gmail.com';
try { ONE_CLICK_SETUP(); must('un-edited password blocked', false); }
catch(e){ must('un-edited password blocked', /SETUP_SUPER_ADMIN_PASSWORD/.test(e.message)); }

SETUP_SUPER_ADMIN_PASSWORD = 'weak';
try { ONE_CLICK_SETUP(); must('weak password blocked', false); }
catch(e){ must('weak password blocked', /characters/.test(e.message)); }

console.log('\n=== ONE_CLICK_SETUP (real run) ===');
SETUP_SUPER_ADMIN_PASSWORD = 'MyStrong#123';
const report = ONE_CLICK_SETUP();
must('report mentions SETUP COMPLETE', report.indexOf('SETUP COMPLETE') > -1);
must('all 4 steps ran', ['[1/4]','[2/4]','[3/4]','[4/4]'].every(s => report.indexOf(s) > -1));
must('self-test passed inside setup', report.indexOf('SAB PASS') > -1);
must('no warnings raised', report.indexOf('DHYAN DIJIYE') === -1);
must('report shows master sheet url', report.indexOf('docs.google.com/spreadsheets') > -1);
must('report shows feed key', report.indexOf(store.REPORT_FEED_KEY) > -1);
must('demo creds printed', report.indexOf('demo@billops360.test') > -1 && report.indexOf('Demo@12345') > -1);
must('deploy instructions printed', report.indexOf('Who has access     : Anyone') > -1);
must('super admin can log in', (() => {
  try { return handleRequest_({action:'login',payload:{email:'owner@gmail.com',password:'MyStrong#123'}}).data.landing === 'SUPER_ADMIN_CONSOLE'; }
  catch(e){ return false; }
})());

console.log('\n=== IDEMPOTENCY (re-run must not duplicate) ===');
const tenantsBefore = Repo_Master().count('Master_Tenants');
const booksBefore = Object.keys(mock.BOOKS).length;
ONE_CLICK_SETUP();
must('no duplicate tenant on re-run', Repo_Master().count('Master_Tenants') === tenantsBefore);
must('no duplicate spreadsheet on re-run', Object.keys(mock.BOOKS).length === booksBefore);
must('plans still 4 (not re-seeded)', Repo_Master().count('Plan_Config') === 4);

console.log('\n=== VERIFY_BACKEND_WORKS ===');
const v = VERIFY_BACKEND_WORKS();
must('login step ok', v.indexOf('1. Login            : OK') > -1);
must('products found', /2\. Products         : \d+ items/.test(v));
must('menu found', /3\. Menu             : \d+ items/.test(v));
must('parking slabs found', /4\. Parking slabs    : \d+ categories/.test(v));
must('test bill created', v.indexOf('5. Test bill        : OK') > -1);
must('void blocked without PIN', v.indexOf('bina manager PIN ke void block hua') > -1);
must('dashboard ok', v.indexOf('6. Dashboard        : OK') > -1);
must('claude pack ok', v.indexOf('7. Claude pack      : OK') > -1);
must('logout invalidates token', v.indexOf('token invalid ho gaya') > -1);
must('no warnings in verify', v.indexOf('DHYAN DIJIYE') === -1);

console.log('\n=== SHOW_SETUP_STATUS ===');
const st = SHOW_SETUP_STATUS();
must('status lists master sheet', st.indexOf('Master Sheet') > -1);
must('status lists super admin', st.indexOf('owner@gmail.com') > -1);
must('status lists businesses', /Businesses       : \d+/.test(st));
must('status flags missing optional keys', st.indexOf('WHATSAPP_CLOUD_TOKEN : no') > -1);
must('status shows trigger installed', st.indexOf('Nightly backup trigger : installed') > -1);
must('trigger installed exactly once despite 2 setup runs', TRIGGERS.length === 1, TRIGGERS.length);

console.log('\n=== CHANGE_SUPER_ADMIN_PASSWORD ===');
SETUP_SUPER_ADMIN_PASSWORD = 'Rotated#4567';
CHANGE_SUPER_ADMIN_PASSWORD();
must('new password works', handleRequest_({action:'login',payload:{email:'owner@gmail.com',password:'Rotated#4567'}}).ok);
must('old password rejected', (() => {
  try { handleRequest_({action:'login',payload:{email:'owner@gmail.com',password:'MyStrong#123'}}); return false; }
  catch(e){ return e.appCode === 'UNAUTHORIZED'; }
})());

console.log('\n==========================================');
console.log(fails ? ('  FAILED: ' + fails) : '  ALL SETUP CHECKS PASSED');
console.log('==========================================');
process.exitCode = fails ? 1 : 0;
