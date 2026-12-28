/*************************************************************************
 * TX360 - config.js
 * -----------------------------------------------------------------------
 * Yahi ek file hai jisme deployment ke hisaab se badlav karna hota hai.
 * Backend dobara deploy karein to API_BASE_URL update kar dijiye.
 *************************************************************************/

export const CONFIG = {
  /* The Worker. On TX360's own address it answers at a name of ours; the
     old address and the tests go on using the one it always had. */
  API_BASE_URL: typeof location !== 'undefined' && /(^|\.)thermoxsolutions\.in$/.test(location.hostname)
    ? 'https://api.thermoxsolutions.in/'
    : 'https://billops360.thermoxsolutions.workers.dev/',

  APP_NAME: 'TX360',
  APP_VERSION: '2.87.0',

  /* The Android app, for printers that speak Bluetooth Classic and so
     cannot be reached from any browser. The address does not change
     between versions: it always resolves to the newest build. */
  APK_URL: typeof location !== 'undefined' && /(^|\.)thermoxsolutions\.in$/.test(location.hostname)
    ? 'https://tx360.thermoxsolutions.in/TX360.apk'
    : 'https://github.com/thermoxsolutions/billops360-web/releases/latest/download/TX360.apk',

  /* Indian defaults */
  CURRENCY: 'INR',
  CURRENCY_SYMBOL: '\u20B9',
  LOCALE: 'en-IN',
  TIMEZONE: 'Asia/Kolkata',
  COUNTRY_CODE: '+91',

  /* Network */
  REQUEST_TIMEOUT_MS: 45000,
  /* The server refuses a batch longer than this. */
  MAX_BATCH_CALLS: 12,
  RETRY_ATTEMPTS: 2,
  RETRY_BASE_DELAY_MS: 800,

  /* Offline queue */
  QUEUE_DB_NAME: 'billops360',
  QUEUE_DB_VERSION: 2,   /* bumped when the localdb store was added */
  QUEUE_STORE: 'outbox',
  CACHE_STORE: 'cache',
  LOCALDB_STORE: 'localdb',
  QUEUE_FLUSH_INTERVAL_MS: 15000,

  /* Polling */
  KDS_POLL_MS: 12000,
  PARKING_POLL_MS: 30000,

  /* Session */
  SESSION_KEY: 'bo360.session',
  PREFS_KEY: 'bo360.prefs',

  /* Jo actions offline queue ho sakti hain (sirf idempotency_key wali writes) */
  QUEUEABLE: [
    'bill_create',
    'bill_hold',
    'kot_create',
    'parking_entry',
    'parking_exit',
    'stock_in',
    'sales_return_create',
    'dining_settle'
  ]
};

export default CONFIG;
