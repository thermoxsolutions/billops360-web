/*************************************************************************
 * TX360 - sw.js (service worker)
 * -----------------------------------------------------------------------
 * Sirf app ka shell cache hota hai (HTML, CSS, JS) taaki net na hone par
 * bhi app khul jaye. API call kabhi cache nahi hoti - paise aur stock ka
 * purana data dikhana galat hoga. Offline writes IndexedDB outbox mein
 * jaati hain (api.js dekhiye), service worker mein nahi.
 *************************************************************************/

const VERSION = 'tx360-v2.89.2';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/css/styles.css',
  './assets/js/main.js',
  './assets/js/app.js',
  './assets/js/api.js',
  './assets/js/core.js',
  './assets/js/store.js',
  './assets/js/config.js',
  './assets/js/consts.js',
  './assets/js/routes.js',
  './assets/js/icons.js',
  './assets/js/i18n.js',
  './assets/js/cache.js',
  './assets/js/modules.js',
  './assets/js/lang-hi.js',
  './assets/js/auth.js',
  './assets/js/print.js',
  './assets/js/charts.js',
  './assets/js/spark.js',
  './assets/js/retail.js',
  './assets/js/catalog.js',
  './assets/js/dining.js',
  './assets/js/parking.js',
  './assets/js/bus.js',
  './assets/js/pay.js',
  './assets/js/reports.js',
  './assets/js/manage.js',
  './assets/js/admin.js',
  './assets/js/shopdata.js',
  './assets/js/localdb.js',
  './assets/js/sync.js',
  './assets/js/device.js',
  './assets/js/order-types.js',
  './assets/js/scan.js',
  './assets/js/qr.js',
  './assets/js/payqr.js',
  './assets/js/printer.js',
  './assets/js/printers.js',
  './assets/js/escpos.js',
  './assets/js/escpos-text.js',
  './assets/js/receipt-canvas.js',
  './assets/js/bill-layout.js',
  './assets/js/photos.js',
  './assets/js/joinwatch.js',
  './assets/js/kotprint.js',
  './assets/js/till.js',
  './assets/js/returns.js',
  './assets/js/papers.js',
  './assets/js/outputs.js',
  './assets/js/share-bill.js',
  './assets/js/native.js',
  './assets/js/moving.js',
  './assets/js/people.js',
  './assets/img/favicon.svg'
];

/* Each file is asked for with the browser's own cache bypassed.
 *
 * GitHub Pages serves these with a ten minute max-age, so a plain
 * addAll() could be answered out of the browser cache and store the
 * PREVIOUS build under the NEW version's name. The shop would then keep
 * running old code, and bumping the version again would not help,
 * because the stale copy had already been baked in. Reloading here is
 * what makes a deploy actually reach the counter. */
function shellRequests() {
  return SHELL.map((url) => new Request(url, { cache: 'reload' }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(shellRequests()))
      /* An older browser that does not honour the cache option would
         reject the whole addAll; fall back rather than leave the shop
         with no offline shell at all. */
      .catch(() => caches.open(VERSION).then((cache) => cache.addAll(SHELL)))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  /* Apps Script / koi bhi API call cache nahi - hamesha network */
  if (url.hostname.indexOf('script.google') > -1
      || url.hostname.indexOf('googleusercontent') > -1) {
    return;
  }

  /* Dusre origin (CDN) - network first, fail hone par cache */
  if (url.origin !== location.origin) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(request, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  /* Apne files: pehle network (taaki naya code mile), phir cache */
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(request)
        .then((hit) => hit || caches.match('./index.html')))
  );
});
