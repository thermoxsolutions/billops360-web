/*************************************************************************
 * TX360 - main.js
 * -----------------------------------------------------------------------
 * Entry point. Registers every module and boots the app.
 *************************************************************************/

import { start } from './app.js';
import { t as tr } from './i18n.js';
import { install as installRetail } from './retail.js';
import { install as installReturns } from './returns.js';
import { install as installCatalog } from './catalog.js';
import { install as installDining } from './dining.js';
import { install as installParking } from './parking.js';
import { install as installBus } from './bus.js';
import { install as installReports } from './reports.js';
import { install as installManage } from './manage.js';
import { install as installAdmin } from './admin.js';
import { concerned, moveAlong } from './moving.js';

const begin = () => start([
  async () => installReports(),
  async () => installRetail(),
  async () => installReturns(),
  async () => installCatalog(),
  async () => installDining(),
  async () => installParking(),
  async () => installBus(),
  async () => installManage(),
  async () => installAdmin()
]);

/* Somebody on the old address is taken to the new one before anything is
   drawn; everybody else starts at once. */
if (concerned()) moveAlong().then((going) => { if (!going) begin(); });
else begin();

/* Service worker: only over https, and only where the browser has one. */
if (!window.TX360Demo && 'serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', async () => {
    let reg;
    try {
      reg = await navigator.serviceWorker.register('./sw.js');
    } catch (err) {
      /* Without it the app still runs; there is just no offline shell. */
      return;
    }

    /* A counter leaves this open for days at a time. Registering alone was
       not enough: the new version is fetched in the background and then
       waits, and the screen goes on running the old code until somebody
       happens to close every tab. A fix shipped in the morning did not
       reach the shop, and the usual report is that it "has not come yet".
       So the app says a new version is ready and offers to take it. */
    let offered = false;
    function offerUpdate() {
      if (offered) return;
      offered = true;
      const bar = document.createElement('div');
      bar.className = 'update-bar';
      const text = document.createElement('span');
      text.textContent = tr('A new version of TX360 is ready.');
      const go = document.createElement('button');
      go.className = 'update-bar__go';
      go.textContent = tr('Refresh');
      /* Not automatic: somebody may be halfway through a bill, and taking
         the screen out from under them would lose it. */
      go.addEventListener('click', () => { location.reload(); });
      const later = document.createElement('button');
      later.className = 'update-bar__later';
      later.textContent = tr('Later');
      later.setAttribute('aria-label', tr('Dismiss'));
      later.addEventListener('click', () => { bar.remove(); });
      bar.append(text, go, later);
      document.body.appendChild(bar);
    }

    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate();

    reg.addEventListener('updatefound', () => {
      const fresh = reg.installing;
      if (!fresh) return;
      fresh.addEventListener('statechange', () => {
        /* A controller already present means this is an update rather than
           the very first install, which needs no announcement. */
        if (fresh.state === 'installed' && navigator.serviceWorker.controller) offerUpdate();
      });
    });

    const check = () => { reg.update().catch(() => {}); };
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    window.addEventListener('online', check);
  });
}
