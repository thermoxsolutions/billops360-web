/**
 * The handful of Apps Script globals the handlers use, on Workers.
 *
 * The backend turned out to lean on Apps Script far less than its size
 * suggests: Utilities for dates, hashes and ids, and one call each to
 * the cache, the lock and the properties store. Everything else is
 * plain JavaScript. So rather than rewrite 159 handlers, the globals
 * they expect are provided here and the handlers run untouched.
 *
 * One deliberate choice: SHA-256 is implemented in JavaScript rather
 * than with Web Crypto. Web Crypto is async, and computeDigest is
 * called synchronously inside password and PIN checking; making it
 * async would spread `await` through the auth paths, which is exactly
 * the change this port exists to avoid. It is the same algorithm, so
 * every password hashed under the Sheets version still verifies.
 */

/* --------------------------------------------------------------------
   SHA-256 and HMAC-SHA-256, synchronous
   -------------------------------------------------------------------- */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function utf8Bytes(str) {
  return Array.from(new TextEncoder().encode(String(str)));
}

function sha256Bytes(bytes) {
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);
  const len = bytes.length;
  const withPad = len + 9 + ((64 - ((len + 9) % 64)) % 64);
  const m = new Uint8Array(withPad);
  m.set(bytes);
  m[len] = 0x80;
  const bits = len * 8;
  /* Length goes in the last eight bytes, big-endian. A shop's password
     is never near 2^32 bits, so the high word is always zero. */
  m[withPad - 4] = (bits >>> 24) & 0xff;
  m[withPad - 3] = (bits >>> 16) & 0xff;
  m[withPad - 2] = (bits >>> 8) & 0xff;
  m[withPad - 1] = bits & 0xff;

  const w = new Uint32Array(64);
  for (let i = 0; i < withPad; i += 64) {
    for (let t = 0; t < 16; t++) {
      w[t] = (m[i + t * 4] << 24) | (m[i + t * 4 + 1] << 16)
           | (m[i + t * 4 + 2] << 8) | m[i + t * 4 + 3];
    }
    for (let t = 16; t < 64; t++) {
      const a = w[t - 15], b = w[t - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  const out = [];
  for (let i = 0; i < 8; i++) {
    out.push((h[i] >>> 24) & 0xff, (h[i] >>> 16) & 0xff, (h[i] >>> 8) & 0xff, h[i] & 0xff);
  }
  /* Apps Script hands back signed bytes, and the callers hex-encode
     what they are given, so the sign has to match or every stored hash
     changes and nobody can log in. */
  return out.map((b) => (b > 127 ? b - 256 : b));
}

function hmacSha256(value, key) {
  const block = 64;
  let k = utf8Bytes(key);
  if (k.length > block) k = sha256Bytes(k).map((b) => (b < 0 ? b + 256 : b));
  while (k.length < block) k.push(0);
  const inner = k.map((b) => b ^ 0x36);
  const outer = k.map((b) => b ^ 0x5c);
  const innerHash = sha256Bytes(inner.concat(utf8Bytes(value)))
    .map((b) => (b < 0 ? b + 256 : b));
  return sha256Bytes(outer.concat(innerHash));
}

/* --------------------------------------------------------------------
   Dates
   -------------------------------------------------------------------- */

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Apps Script's formatDate, for the patterns this codebase uses.
 *
 * Only Asia/Kolkata is ever asked for, and its offset has not changed
 * since 1945 and has no daylight saving, so a fixed shift is exact
 * rather than approximate.
 */
function formatDate(date, tz, fmt) {
  const offset = String(tz) === 'Asia/Kolkata' ? 5.5 * 3600 * 1000 : 0;
  const d = new Date(date.getTime() + offset);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  const Y = d.getUTCFullYear(), M = d.getUTCMonth() + 1, D = d.getUTCDate();
  const H = d.getUTCHours(), m = d.getUTCMinutes(), s = d.getUTCSeconds();
  const h12 = H % 12 === 0 ? 12 : H % 12, ap = H < 12 ? 'AM' : 'PM';
  return String(fmt)
    .replace("'T'", '\u0001')
    .replace(/yyyy/g, String(Y))
    .replace(/MM/g, p(M))
    .replace(/dd/g, p(D))
    .replace(/EEE/g, DAY_NAMES[d.getUTCDay()])
    .replace(/HHmmss/g, p(H) + p(m) + p(s))
    .replace(/HH/g, p(H))
    .replace(/hh/g, p(h12))
    .replace(/mm/g, p(m))
    .replace(/ss/g, p(s))
    .replace(/ a/g, ' ' + ap)
    .replace(/\u0001/g, 'T');
}

/* --------------------------------------------------------------------
   Installing the globals
   -------------------------------------------------------------------- */

function b64(bytes) {
  const arr = typeof bytes === 'string'
    ? new TextEncoder().encode(bytes)
    : Uint8Array.from(bytes.map((b) => (b < 0 ? b + 256 : b)));
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

/**
 * @param {object} scope   where the globals go (globalThis on a Worker)
 * @param {object} opts    { props, cache, mail, now }
 */
export function installShims(scope, opts) {
  const o = opts || {};
  const props = o.props || {};
  const cache = o.cache || new Map();
  const mails = o.mails || [];

  scope.Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    formatDate,
    getUuid: () => crypto.randomUUID(),
    computeDigest: (_alg, value) => sha256Bytes(utf8Bytes(value)),
    computeHmacSha256Signature: (value, key) => hmacSha256(value, key),
    base64Encode: b64,
    base64EncodeWebSafe: (bytes) =>
      b64(bytes).replace(/\+/g, '-').replace(/\//g, '_'),
    sleep: () => {}
  };

  scope.PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (k) => (k in props ? String(props[k]) : null),
      setProperty: (k, v) => { props[k] = String(v); },
      deleteProperty: (k) => { delete props[k]; }
    })
  };

  /**
   * The cache lives as long as the object that hands its Map in - one
   * request in a test, all day in a busy shop.
   */
  scope.CacheService = {
    getScriptCache: () => ({
      roomy: true,
      /* The time to live is kept to. The object that owns this can stay
         awake all day, and what was meant to be forgotten after a few
         minutes - a wrong PIN, a session, a price list - was not. */
      get: (k) => {
        const held = cache.get(k);
        if (held === undefined) return null;
        if (held.until <= Date.now()) { cache.delete(k); return null; }
        return held.value;
      },
      put: (k, v, seconds) => {
        cache.set(k, { value: String(v), until: Date.now() + (Number(seconds) || 600) * 1000 });
        if (cache.size > 2000) {
          const now = Date.now();
          for (const [key, held] of cache) if (held.until <= now) cache.delete(key);
        }
      },
      remove: (k) => { cache.delete(k); },
      removeAll: (ks) => (ks || []).forEach((k) => cache.delete(k))
    })
  };

  /* A Durable Object handles one request at a time, so the thing the
     lock was there to prevent cannot happen. */
  scope.LockService = {
    getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} })
  };

  scope.MailApp = {
    sendEmail: (msg) => { mails.push(msg); },
    getRemainingDailyQuota: () => 1000
  };

  /* Outbound HTTP is async everywhere except Apps Script. The two calls
     that use it (WhatsApp and the report pack) are queued and sent after
     the response goes out, so no handler has to wait or change. */
  scope.UrlFetchApp = {
    fetch: (url, params) => {
      (o.outbox || []).push({ url, params });
      return {
        getResponseCode: () => 200,
        getContentText: () => '{"queued":true}',
        getHeaders: () => ({})
      };
    }
  };

  scope.Session = {
    getEffectiveUser: () => ({ getEmail: () => String(props.SUPER_ADMIN_EMAIL || '') }),
    getScriptTimeZone: () => 'Asia/Kolkata'
  };

  /* Scheduled work is a Cloudflare cron trigger, declared in the config
     rather than created at runtime. */
  scope.ScriptApp = {
    getProjectTriggers: () => [],
    newTrigger: () => ({
      timeBased: () => ({
        atHour: () => ({ nearMinute: () => ({ everyDays: () => ({ inTimezone: () => ({ create() {} }) }) }) })
      })
    })
  };

  scope.ContentService = {
    createTextOutput: (t) => ({ setMimeType: () => t, getContent: () => t }),
    MimeType: { JSON: 'application/json', TEXT: 'text/plain' }
  };
  scope.MimeType = { PLAIN_TEXT: 'text/plain' };

  /* Drive and Sheets exist only in the setup file, which does not run
     here: a tenant is a Durable Object now, not a spreadsheet. Anything
     that reaches for them is a mistake worth hearing about. */
  const gone = (name) => new Proxy({}, {
    get() {
      throw new Error(name + ' is not available: a tenant is a database, not a spreadsheet.');
    }
  });
  scope.SpreadsheetApp = gone('SpreadsheetApp');
  scope.DriveApp = gone('DriveApp');

  return { props, cache, mails, outbox: o.outbox || [] };
}

export { sha256Bytes, hmacSha256, formatDate, utf8Bytes };
