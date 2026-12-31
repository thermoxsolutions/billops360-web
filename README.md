# TX360

All-in-one billing and operations software for Indian businesses — retail POS, restaurant
KOT/KDS, smart parking, GST reports and WhatsApp, in one app.

**Website, prices and live demo:** [thermoxsolutions.in](https://www.thermoxsolutions.in/tx360), with [billing software and printer sets](https://www.thermoxsolutions.in/billing-software-with-printer).

**Live app:** https://tx360.thermoxsolutions.in/ (the server: https://api.thermoxsolutions.in/). The old address, on GitHub Pages, sends people here.

| | |
|---|---|
| Frontend | Plain ES modules + CSS. No build step, no framework, no bundler. |
| Backend | Google Apps Script web app (`/exec`), database-per-tenant Google Sheets. |
| Cost to run | ₹0 — GitHub Pages + Apps Script free tier. |
| Migration path | Repository layer isolates storage, so the same API moves to Postgres/Supabase without touching the UI. See `docs/06-migration-to-sql.md`. |

---

## Repo layout

```
index.html              app shell
manifest.webmanifest    PWA manifest
sw.js                   service worker (shell cache only — never caches API data)
404.html                Pages fallback
assets/
  css/styles.css        whole design system: light, dark, and thermal-printer CSS
  js/
    config.js           the one file you edit per deployment (API_BASE_URL)
    core.js             DOM helpers, ₹/date/mobile/vehicle formatting, modal, IndexedDB
    api.js              apiClient: envelope, retries, offline outbox, idempotency
    store.js            session, settings, RBAC gating
    routes.js           AUTO-GENERATED from the backend's ROUTES_()
    consts.js           AUTO-GENERATED (GST states, units, stations, parking types)
    icons.js            inline SVG icon set
    auth.js             login, signup + email OTP, forgot password
    app.js              shell, hash router, nav, keyboard shortcuts
    retail.js           POS and bills
    catalog.js          products, stock, suppliers, customers, khata
    dining.js           table map, KOT, KDS, split settle
    parking.js          gate, slot map, passes, handover
    reports.js          dashboard, GST summary, shift X/Z, exports, report pack
    manage.js           staff, settings, billing, support, WhatsApp
    admin.js            Super Admin console
    print.js            58mm/80mm receipts, KOT tickets, parking slips, A4 reports
    charts.js           Chart.js loader with a table fallback
backend/                the Apps Script project (.gs + manifest)
docs/                   setup, architecture, schema, API contract, migration
```

## Setup

1. **Backend** — follow `docs/00-SETUP-HINGLISH.md`. It is a single `ONE_CLICK_SETUP()` run
   in the Apps Script editor, then one deployment.
2. **Frontend** — put your `/exec` URL into `assets/js/config.js`, commit, and GitHub Pages
   serves it. Nothing to build.

## Regenerating the generated files

`routes.js` and `consts.js` are derived from the backend so the UI can never drift from what
the server actually allows:

```bash
node verify/gen-routes-js.js
```

## Design notes

- **The server is the only authority.** The UI hides what you can't do, but every rule —
  RBAC, module gating, trial soft-lock, manager PIN, tenant isolation — is enforced again
  server-side. A tampered frontend gains nothing.
- **Offline is real, not decorative.** Bills, KOTs and parking entries go into an IndexedDB
  outbox with an idempotency key when the network drops, and flush when it returns. The same
  key is what stops the server creating a duplicate.
- **API responses are never cached.** The service worker caches the app shell only. Showing a
  stale stock count or balance would be worse than showing nothing.
- **GST maths lives on the server.** The cart shows a preview; the bill's real numbers come
  back from `computeBill_`. Two sources of truth for tax is how you get a mismatched invoice.

## Licence

Private project. All rights reserved.
