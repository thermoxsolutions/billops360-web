import crypto from 'node:crypto';
import { installShims, sha256Bytes, hmacSha256, formatDate } from '../src/appsscript-shims.js';

const scope = {};
installShims(scope, { props: {} });
const U = scope.Utilities;

let pass = 0, fail = 0;
const check = (name, ok, extra) => {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + extra : '')); }
};

/* The hash has to be byte-for-byte what Apps Script produced, or every
   password and PIN already stored stops verifying the moment a shop is
   moved over. */
const cases = ['', 'a', 'password123', 'Demo@231341x',
               'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'x'.repeat(119),
               'नमस्ते दुनिया', '+919876500011|secret|BillOps360'];

for (const s of cases) {
  const mine = Buffer.from(sha256Bytes(Array.from(new TextEncoder().encode(s)))
    .map(b => (b < 0 ? b + 256 : b)));
  const node = crypto.createHash('sha256').update(s, 'utf8').digest();
  check('sha256 matches for ' + JSON.stringify(s.slice(0, 24)), mine.equals(node));
}

/* base64Encode is handed the signed bytes straight from computeDigest,
   exactly as hashSecret_ does it. */
for (const s of ['hello', 'Demo@231341x']) {
  const mine = U.base64Encode(U.computeDigest('SHA_256', s));
  const node = crypto.createHash('sha256').update(s, 'utf8').digest('base64');
  check('base64 of digest matches for ' + JSON.stringify(s), mine === node, mine + ' vs ' + node);
}

/* The real thing: the iterated, salted hash a stored password is. */
function hashSecret(secret, salt, rounds) {
  let acc = String(salt) + '|' + String(secret) + '|' + 'BillOps360';
  for (let i = 0; i < rounds; i++) acc = U.base64Encode(U.computeDigest('SHA_256', acc));
  return acc;
}
function hashSecretNode(secret, salt, rounds) {
  let acc = String(salt) + '|' + String(secret) + '|' + 'BillOps360';
  for (let i = 0; i < rounds; i++) {
    acc = crypto.createHash('sha256').update(acc, 'utf8').digest('base64');
  }
  return acc;
}
const salt = 'c2FsdHk=';
for (const rounds of [1, 2, 10, 120]) {
  check('salted hash matches at ' + rounds + ' rounds',
        hashSecret('Demo@231341x', salt, rounds) === hashSecretNode('Demo@231341x', salt, rounds));
}

/* HMAC, used for the report feed key. */
const h1 = Buffer.from(hmacSha256('payload', 'key').map(b => (b < 0 ? b + 256 : b)));
const h2 = crypto.createHmac('sha256', 'key').update('payload').digest();
check('hmac-sha256 matches', h1.equals(h2));

const hLong = Buffer.from(hmacSha256('p', 'k'.repeat(100)).map(b => (b < 0 ? b + 256 : b)));
const hLongNode = crypto.createHmac('sha256', 'k'.repeat(100)).update('p').digest();
check('hmac with an over-long key matches', hLong.equals(hLongNode));

/* Dates, in the only timezone this product uses. */
const d = new Date('2026-12-24T18:45:09.000Z');
check('formatDate yyyy-MM-dd', formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd') === '2026-12-25',
      formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd'));
check('formatDate HH:mm:ss', formatDate(d, 'Asia/Kolkata', 'HH:mm:ss') === '00:15:09',
      formatDate(d, 'Asia/Kolkata', 'HH:mm:ss'));
check('formatDate iso', formatDate(d, 'Asia/Kolkata', "yyyy-MM-dd'T'HH:mm:ss") === '2026-12-25T00:15:09',
      formatDate(d, 'Asia/Kolkata', "yyyy-MM-dd'T'HH:mm:ss"));

console.log('\n  HASH SHIMS: PASSED ' + pass + '  FAILED ' + fail);
process.exit(fail ? 1 : 0);
