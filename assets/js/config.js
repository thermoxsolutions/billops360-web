/*************************************************************************
 * BillOps360 - config.js
 * -----------------------------------------------------------------------
 * Yahi ek file hai jisme deployment ke hisaab se badlav karna hota hai.
 * Backend dobara deploy karein to API_BASE_URL update kar dijiye.
 *************************************************************************/

export const CONFIG = {
  /* Apps Script web app ka /exec URL */
  API_BASE_URL:
    'https://script.google.com/macros/s/AKfycbwUdol9BXioPQ-2MnyyQyUSGdr2fPfcoj2ZtI0Y5JZLp8lZ7QJeSuuACB9CUbfEIb8G/exec',

  APP_NAME: 'BillOps360',
  APP_VERSION: '1.0.0',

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
