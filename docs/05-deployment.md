# Phase 1 deployment checklist

Everything here is free. Total time: about 15 minutes.

---

## A. Create the Apps Script project

1. Go to **https://script.google.com** → **New project**.
2. Rename it `TX360 Backend`.
3. **Project Settings** (gear icon) → tick **"Show appsscript.json manifest file in editor"**.
4. In the editor, create these four files and paste the matching repo file into each:

   | Apps Script file | Repo file |
   |---|---|
   | `appsscript.json` | `backend/appsscript.json` |
   | `Code_Setup.gs` | `backend/Code_Setup.gs` |
   | `Code_Config.gs` | `backend/Code_Config.gs` |
   | `Code_Master.gs` | `backend/Code_Master.gs` |
   | `Code_Modules.gs` | `backend/Code_Modules.gs` |

   Delete the default `Code.gs` if it is still there and empty.

   *Using clasp instead?* `clasp create --type webapp`, copy the four files into the local
   project folder, then `clasp push`.

5. Confirm the manifest shows `"runtimeVersion": "V8"` and `"timeZone": "Asia/Kolkata"`.

---

## B. Bootstrap

### Fastest route — one Run

Open `Code_Setup.gs`, edit `SETUP_SUPER_ADMIN_EMAIL` and `SETUP_SUPER_ADMIN_PASSWORD`, save,
then run **`ONE_CLICK_SETUP`** from the function dropdown. It performs all of B.1–B.4 below in
one execution and prints a consolidated report. Re-running it is safe.

A full click-by-click walkthrough, including the OAuth consent screens and a troubleshooting
table, is in **`docs/00-SETUP-HINGLISH.md`**.

> The Apps Script Run button cannot pass arguments, so `initSuperAdmin('a@b.c','pw')` cannot
> be run directly from the dropdown. `Code_Setup.gs` exists to solve exactly that.

### Manual route — the same four steps, run individually

In the editor's function dropdown, pick the function, press **Run**, and approve the OAuth
consent screen the first time (choose **Advanced → Go to TX360 Backend (unsafe)** — this
is your own script asking for access to your own Drive).

### 1. `setupMasterPlatform()`

Creates the master registry spreadsheet, the private `SaaS_Tenant_DBs` folder, the backup
folder, the four default plans, the nightly maintenance trigger, and a random
`REPORT_FEED_KEY`. Safe to re-run. The execution log prints every ID.

### 2. `initSuperAdmin('you@yourdomain.com', 'YourStrongPassword#1')`

Edit the arguments inside a temporary wrapper function, or run it from the editor's
**Execute** box. This is the **only** Super Admin account on the platform. The password is
stored as a 600-round salted SHA-256 hash in Script Properties — never in a sheet, never in
the repo.

To change it later, just run `initSuperAdmin()` again with the new password.

### 3. `createDemoTenant()`  *(optional, recommended for testing)*

Creates a fully seeded demo business:

```
Email:    demo@billops360.test
Password: Demo@12345
```

It comes with 8 products, a 10-item menu with variants and add-ons, tables across four
sections, all six parking rate slabs, two customers and a supplier.

### 4. `runSelfTest()`  *(recommended)*

Verifies the GST engine, round-off, discount distribution, amount-in-words, mobile and
vehicle validation, the formula-injection guard, financial-year logic, parking fare slabs,
night-crossing penalties and entitlement maths. The log should end with
`ALL SELF-TESTS PASSED`.

---

## C. Script Properties

`setupMasterPlatform()` and `initSuperAdmin()` write most of these for you. Open
**Project Settings → Script Properties** to check them and to add the optional ones.

| Key | Set by | Required? |
|---|---|---|
| `MASTER_SHEET_ID` | `setupMasterPlatform()` | yes |
| `SAAS_DB_FOLDER_ID` | `setupMasterPlatform()` | yes |
| `SAAS_BACKUP_FOLDER_ID` | `setupMasterPlatform()` | yes |
| `TENANT_SEQ` | automatic | yes |
| `REPORT_FEED_KEY` | `setupMasterPlatform()` | yes |
| `SUPER_ADMIN_EMAIL` | `initSuperAdmin()` | yes |
| `SUPER_ADMIN_PASS_HASH` | `initSuperAdmin()` | yes |
| `SUPER_ADMIN_SALT` | `initSuperAdmin()` | yes |
| `WHATSAPP_CLOUD_TOKEN` | you, manually | only for WhatsApp Mode B |
| `WHATSAPP_PHONE_ID` | you, manually | only for WhatsApp Mode B |
| `ANTHROPIC_API_KEY` | you, manually | only for live "Ask AI Analyst" |
| `RAZORPAY_WEBHOOK_SECRET` | you, later | only when you leave dummy payments |

**Never commit any of these values to GitHub.** `.gitignore` already blocks `.clasp.json`
and friends, but the discipline is yours to keep.

---

## D. Deploy the web app

1. **Deploy → New deployment**.
2. Type: **Web app**.
3. Description: `v1.0.0 Phase 1`.
4. **Execute as: Me**  ← the script needs your Drive rights to open tenant sheets.
5. **Who has access: Anyone**  ← required so a signed-out browser can reach `login`
   and `signup_start`. The script still enforces its own auth on every call; "Anyone" only
   means the URL is reachable, not that data is public.
6. **Deploy**, then copy the `/exec` URL. It looks like
   `https://script.google.com/macros/s/AKfy…/exec`.

Test it immediately in a browser:

```
https://script.google.com/macros/s/AKfy…/exec?action=health
```

You should see `{"ok":true,"code":"OK",...,"configured":true}`.

> **Every time you change the code, use Deploy → Manage deployments → ✏️ Edit → Version:
> New version → Deploy.** A brand-new deployment gives you a brand-new URL and the frontend
> would keep calling the old one.

---

## E. GitHub Pages (frontend lands here in Phase 2)

1. Create a **private** repo and push this folder structure.
2. **Settings → Pages → Build and deployment**: Source `Deploy from a branch`,
   Branch `main`, Folder `/frontend`.
   *(GitHub Pages needs a paid plan to publish from a private repo. For a free account,
   either make the repo public — the code holds no secrets — or host the `frontend/` folder
   on Cloudflare Pages or Netlify, which are also free and accept private repos.)*
3. In Phase 2, `frontend/assets/js/config.js` is the only file that needs editing:

```javascript
window.APP_CONFIG = {
  API_BASE_URL: 'https://script.google.com/macros/s/AKfy…/exec',
  APP_ENV: 'prod',
  APP_NAME: 'TX360'
};
```

---

## F. Security checks before you take a real customer

- [ ] Open the master spreadsheet → **Share** → confirm it is **not** "Anyone with the link".
- [ ] Open the `SaaS_Tenant_DBs` folder → same check. Tenant sheets inherit from it.
- [ ] Confirm no Script Property value appears anywhere in the Git history.
- [ ] Sign in as the demo tenant and confirm you cannot see any other business's data.
- [ ] Run `printApiContract()` and review which roles can reach which actions.
- [ ] Set a manager PIN (`set_manager_pin`) — voids and KOT cancels need it.
- [ ] Confirm the nightly trigger exists: **Triggers** (clock icon) → `dailyMaintenance`,
      time-driven, daily around 01:15 IST.

---

## G. Quotas to keep in mind (free Google account)

| Limit | Value | Mitigation already built in |
|---|---|---|
| `MailApp` emails | ~100/day | `DAILY_MAIL_CAP` 90, `DAILY_SIGNUP_CAP` 60, one-minute OTP cooldown |
| Script runtime | 6 min/execution | batched reads/writes, single-column scans, tail reads |
| Triggers total runtime | 90 min/day | one nightly job, 10 WhatsApp retries per tenant per run |
| `UrlFetchApp` calls | 20,000/day | WhatsApp credits are metered per tenant |
| Cells per spreadsheet | 10,000,000 | one spreadsheet per tenant |
| Cache entry | 100 KB | `cachePut_` silently skips anything larger |

A Google Workspace account roughly multiplies the email and fetch limits by 15, and is the
first upgrade worth paying for.

---

## H. Smoke test (5 minutes, no frontend needed)

Run each from your terminal, replacing `URL` with the `/exec` link.

```bash
# 1. health
curl -sL "URL?action=health"

# 2. plans
curl -sL -X POST "URL" -H 'Content-Type: text/plain;charset=utf-8' \
  -d '{"action":"public_plans","payload":{}}'

# 3. demo login  -> copy data.session_token
curl -sL -X POST "URL" -H 'Content-Type: text/plain;charset=utf-8' \
  -d '{"action":"login","payload":{"email":"demo@billops360.test","password":"Demo@12345"}}'

# 4. products with that token
curl -sL -X POST "URL" -H 'Content-Type: text/plain;charset=utf-8' \
  -d '{"action":"products_list","session_token":"PASTE","payload":{}}'

# 5. tenant isolation: the payload tenant_id must be ignored
curl -sL -X POST "URL" -H 'Content-Type: text/plain;charset=utf-8' \
  -d '{"action":"products_list","session_token":"PASTE","payload":{"tenant_id":"TNT-99999"}}'
```

`curl -L` matters: Apps Script answers with a 302 to `googleusercontent.com` before serving
the JSON.

## The demo bill, sent from your own WhatsApp

When somebody prints a bill in the website demo, their number and the bill go to `SUPER_ADMIN_EMAIL` with a button that opens WhatsApp with the bill already written. To have it go out by itself, the number has to be on the WhatsApp Cloud API:

1. In Meta Business Manager, add the number to WhatsApp and create a permanent token.
2. In WhatsApp Manager, make a template named `demo_bill`, language English, with this body:

   > Here is your bill {{1}} from the TX360 demo: {{2}}. Total {{3}}. Want TX360 in your shop? Reply to this message.

3. Once Meta approves it, add `WHATSAPP_CLOUD_TOKEN` and `WHATSAPP_PHONE_ID` as secrets on the Worker.

`WHATSAPP_DEMO_TEMPLATE` and `WHATSAPP_DEMO_LANGUAGE` change the template's name and language if they are different. Whether each message went out is shown in Super Admin, Demo leads.

## Addresses (since 28 Dec 2026)

| Address | What answers | Where it is set |
|---|---|---|
| `tx360.thermoxsolutions.in` | the screens: Worker `tx360`, from `site/` | Cloudflare, Worker, Domains |
| `api.thermoxsolutions.in` | the server: Worker `billops360` | Cloudflare, Worker, Domains |
| `www.thermoxsolutions.in` | the Odoo website (CNAME, **DNS only**, never proxied) | Cloudflare DNS |
| `thermoxsolutions.in` | 301 to `www` | Cloudflare, Rules, Redirect Rules |
| `send`, `rsend`, `resend._domainkey`, `_dmarc` | TX360's email through Resend (**DNS only**) | Cloudflare DNS |

The domain is registered at Hostinger and its nameservers are
`elisa.ns.cloudflare.com` and `houston.ns.cloudflare.com`. To go back, put
`lunar.dns-parking.com` and `solar.dns-parking.com` in at Hostinger; its old
records were not deleted.

The old address on GitHub Pages stays up. `assets/js/moving.js` sends a
device there on to the new one once its waiting bills are sent, taking the
sign-in and the printers along. `site/moved.json` switches that: `open: false`
stops it.

## The morning round

`cloudflare/wrangler.toml` has a cron trigger, `0 4 * * *`, which is 09:30 in
India. `scheduled()` in `cloudflare/src/worker.js` visits every shop once and runs
`dailyMaintenance` inside it:

- a plan that has run out is marked expired;
- its owner is emailed 7, 3 and 1 days before, on the last day, and 1, 7 and 15
  days after. Each letter is sent once; what was sent is in the shop's audit log
  as `RENEWAL_REMINDER`;
- on a morning when some shop reaches one of those days, `SUPER_ADMIN_EMAIL` gets
  the list. The console shows the same list under Overview, *Renewals to follow
  up*, with a WhatsApp button.

Nothing is ever deleted when a plan ends. Bills, reports and exports stay
readable; only new entries stop until the shop renews. A plan renewed early adds
its days to the ones that are left.

A purchase is written to `Plan_Checkouts` when it starts, so a payment that takes
minutes to arrive still turns the plan on.
