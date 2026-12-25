/*************************************************************************
 * BillOps360 - main.js
 * -----------------------------------------------------------------------
 * Entry point. Saare modules register karke app boot karta hai.
 *************************************************************************/

import { start } from './app.js';
import { install as installRetail } from './retail.js';
import { install as installCatalog } from './catalog.js';
import { install as installDining } from './dining.js';
import { install as installParking } from './parking.js';
import { install as installBus } from './bus.js';
import { install as installReports } from './reports.js';
import { install as installManage } from './manage.js';
import { install as installAdmin } from './admin.js';

start([
  async () => installReports(),
  async () => installRetail(),
  async () => installCatalog(),
  async () => installDining(),
  async () => installParking(),
  async () => installBus(),
  async () => installManage(),
  async () => installAdmin()
]);

/* Service worker: sirf https ya localhost par, aur sirf agar browser support kare */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* SW na chale to app phir bhi chalta hai - sirf offline shell nahi milega */
    });
  });
}
