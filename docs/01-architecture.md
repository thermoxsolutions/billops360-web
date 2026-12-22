# Architecture & migration readiness

## 1. The ₹0 stack

```
┌──────────────────────────────────────────────────────────────┐
│  GitHub Pages  (static, free, HTTPS, custom domain capable)  │
│  index.html · styles.css · app.js · retail/dining/parking.js │
│                                                              │
│  window.APP_CONFIG = { API_BASE_URL, APP_ENV, APP_NAME }     │
│  apiClient.request(action, payload)   <- the ONLY exit point │
└───────────────────────────┬──────────────────────────────────┘
                            │ POST, Content-Type: text/plain;charset=utf-8
                            │ (no CORS preflight)
┌───────────────────────────▼──────────────────────────────────┐
│  Google Apps Script Web App   (Execute as: Me / Anyone)      │
│                                                              │
│  doPost → handleRequest_ →  rate limit                       │
│                             verify session (hashed token)    │
│                             resolve tenant server-side       │
│                             trial / suspend / credit gate    │
│                             RBAC + module gate               │
│                             handler                          │
│                                                              │
│  Repo_Master()      Repo_Tenant(sheetId)      CacheService   │
│         │                   │                  LockService   │
└─────────┼───────────────────┼────────────────────────────────┘
          │                   │
┌─────────▼────────┐  ┌───────▼──────────────────────────────┐
│ MASTER_REGISTRY  │  │  SaaS_Tenant_DBs/  (private folder)  │
│ 9 platform tabs  │  │  TNT-10001.xlsx  TNT-10002.xlsx  …   │
│ no billing data  │  │  17 tabs each, never link-shared     │
└──────────────────┘  └──────────────────────────────────────┘
```

## 2. Why database-per-tenant

One spreadsheet per business is not a style choice — on this stack it is the security model.

* **Blast radius.** A bug in a query cannot return another business's bills, because the
  other business's rows are not in the file that was opened.
* **Quota.** Google Sheets caps a spreadsheet at 10 million cells. A shared bills table would
  hit that across all customers; a per-tenant file gives each business its own ceiling.
* **Speed.** `Repo_.findRow()` scans a single column of one business's data, not a global table.
* **Portability.** `exportTenantFullJson(tenantId)` is a clean cut line: one business, one
  JSON document, one SQL load. Customers can leave, and that is a feature, not a risk.
* **Backups.** Nightly JSON per tenant, restorable individually.

The master registry holds only platform data: who the tenants are, who the users are, which
sheet belongs to whom, licences, tokens, tickets and the platform audit trail. **No bill, KOT
or parking ticket ever touches it.**

## 3. The tenant lock

Three values are never believed when they arrive from a browser: `tenant_id`,
`tenant_sheet_id`, `role`. On every protected call:

```
session_token  ──sha256──▶  Master_Sessions.token_hash
                              ├─ user_id       (authoritative)
                              ├─ tenant_id     (authoritative)
                              └─ role          (re-read from Master_Users on cache miss)
                                    │
                            Master_Tenants[tenant_id]
                                    ├─ status  → TRIAL / ACTIVE / EXPIRED / SUSPENDED
                                    └─ tenant_sheet_id  → the ONLY sheet that gets opened
```

A payload that carries another tenant's id changes nothing — the integration suite asserts this.

## 4. Free-tier performance

| Technique | Where |
|---|---|
| `CacheService` with 5–10 min TTL | settings, products, menu, parking rates, tenant record, sessions |
| Invalidate on write | `invalidateTenantCache_()` after every catalogue or settings change |
| Single-column scans | `Repo_.findRow()` reads one column, not the whole tab |
| Tail reads | `Repo_.lastRows(tab, n)` for logs and ledgers |
| Throttled activity stamps | one `last_activity_at` write per tenant per 5 minutes |
| Batched writes | `appendMany()` writes all bill lines in one `setValues()` call |

## 5. Concurrency

`LockService.getScriptLock()` wraps every operation where two tabs could collide:

* tenant provisioning (`TNT-` sequence + sheet creation)
* invoice numbering (FY-sequential, gapless)
* KOT numbering and parking ticket numbering (daily sequences)
* token redemption (one-time, atomic)
* credit consumption and plan activation

Everything else runs lock-free. Side effects that do not need serialising — stock moves,
khata updates — run outside the lock so the critical section stays short.

## 6. Offline resilience (Phase 2 frontend contract)

The backend side is already in place; the frontend implements the queue against it.

1. Every write carries a client-generated `idempotency_key` (UUID).
2. On network failure the request is pushed to an IndexedDB queue and the bill prints from
   local data.
3. On reconnect the queue replays in order.
4. The backend detects the replayed key and returns the **original** record instead of
   creating a duplicate — so a double-submit can never double-bill.

## 7. Migration to a paid server

Nothing above the repository layer knows what a Google Sheet is.

```
                      TODAY                         AFTER MIGRATION
apiClient.request()   unchanged  ───────────────▶   unchanged
handleRequest_()      unchanged  ───────────────▶   unchanged
api_billCreate_()     unchanged  ───────────────▶   unchanged
Repo_Tenant()         Sheets     ───────────────▶   PostgreSQL / Supabase client
```

The move is:

1. Run `exportTenantFullJson(tenantId)` for each business (or take the nightly backup).
2. Load each JSON into the SQL schema in `06-migration-to-sql.md` (table per key, 1:1).
3. Reimplement `Repo_()` with the same method surface against the SQL client.
4. Re-point `window.APP_CONFIG.API_BASE_URL` at the new host.

Users keep their email addresses; passwords are re-issued because hashes are deliberately
excluded from exports.
