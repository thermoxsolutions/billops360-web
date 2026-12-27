# MASTER_REGISTRY_SHEET — column-by-column schema

One single private spreadsheet. Its ID lives **only** in Script Property `MASTER_SHEET_ID`.
It holds **platform data only** — never a bill, never a KOT, never a parking ticket.
Row 1 of every tab is the frozen header row. Column order below is authoritative and is
mirrored exactly by `MASTER_SCHEMA` in `Code_Config.gs`.

Conventions: `ISO` = `yyyy-MM-dd'T'HH:mm:ss` in IST (Asia/Kolkata), written by the server
clock only. `JSON` = stringified JSON object. Empty cell = not set.

---

## 1. `Master_Tenants` — one row per business

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `tenant_id` | TEXT | PK. `TNT-10001`, server-generated, never reused |
| 2 | `business_name` | TEXT | Trade name shown on invoices |
| 3 | `business_type` | ENUM | `RETAIL` \| `RESTAURANT` \| `PARKING` \| `ALL_IN_ONE` |
| 4 | `owner_user_id` | TEXT | FK → `Master_Users.user_id` |
| 5 | `owner_name` | TEXT | |
| 6 | `owner_email` | TEXT | lowercased, unique across platform |
| 7 | `owner_mobile` | TEXT | `+91XXXXXXXXXX` normalised, unique across platform |
| 8 | `gstin` | TEXT | 15-char, optional at signup |
| 9 | `state_code` | TEXT | 2-digit GST state code, e.g. `02` for Himachal Pradesh |
| 10 | `state_name` | TEXT | e.g. `Himachal Pradesh` |
| 11 | `address` | TEXT | |
| 12 | `city` | TEXT | |
| 13 | `pincode` | TEXT | 6 digits |
| 14 | `tenant_sheet_id` | TEXT | Spreadsheet ID of this tenant's private DB. **Server-resolved only** |
| 15 | `status` | ENUM | `TRIAL` \| `ACTIVE` \| `EXPIRED` \| `SUSPENDED` |
| 16 | `plan_code` | TEXT | FK → `Plan_Config.plan_code`, `FREE_TRIAL` at signup |
| 17 | `modules_json` | JSON | `{"retail":true,"dining":true,"parking":true,"whatsapp_api":false,"claude_reports":true}` |
| 18 | `trial_start_at` | ISO | Server clock at provisioning |
| 19 | `trial_end_at` | ISO | `trial_start_at + 30 days` |
| 20 | `paid_until_at` | ISO | Set by token redemption / payment adapter |
| 21 | `bill_credits` | NUMBER | Remaining billable documents; `-1` = unlimited |
| 22 | `wa_credits` | NUMBER | Remaining Cloud API messages |
| 23 | `wa_mode` | ENUM | `LINK` (free wa.me) \| `CLOUD_API` |
| 24 | `created_at` | ISO | |
| 25 | `updated_at` | ISO | |
| 26 | `last_activity_at` | ISO | Touched on every authenticated call (throttled to 5 min) |
| 27 | `suspended_at` | ISO | |
| 28 | `suspend_reason` | TEXT | Mandatory when status set to `SUSPENDED` |
| 29 | `terms_accepted_at` | ISO | Consent proof captured at signup |
| 30 | `signup_source` | TEXT | `SELF_SIGNUP` \| `ADMIN_CREATED` \| `DEMO` |
| 31 | `notes` | TEXT | Internal admin notes |

---

## 2. `Master_Users` — every human on the platform

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `user_id` | TEXT | PK, `USR-` + 12 hex |
| 2 | `tenant_id` | TEXT | FK. **Hard tenant lock** — a user can never see another tenant |
| 3 | `full_name` | TEXT | |
| 4 | `email` | TEXT | lowercased, unique |
| 5 | `mobile` | TEXT | `+91…` normalised |
| 6 | `role` | ENUM | `OWNER` \| `MANAGER` \| `CASHIER` \| `WAITER` \| `KITCHEN` \| `PARKING_OP` \| `ACCOUNTANT` |
| 7 | `pass_hash` | TEXT | Base64 of 600-round salted SHA-256. Never returned by any API |
| 8 | `pass_salt` | TEXT | 32-byte random, base64 |
| 9 | `pin_hash` | TEXT | Manager-approval PIN (KOT cancel, price override) |
| 10 | `pin_salt` | TEXT | |
| 11 | `status` | ENUM | `ACTIVE` \| `DISABLED` |
| 12 | `email_verified` | BOOL | `TRUE` after OTP |
| 13 | `must_reset` | BOOL | Forces password change at next login |
| 14 | `failed_attempts` | NUMBER | Reset to 0 on success |
| 15 | `locked_until` | ISO | Set after 5 failures → 15 min lockout |
| 16 | `last_login_at` | ISO | |
| 17 | `created_at` | ISO | |
| 18 | `updated_at` | ISO | |
| 19 | `created_by` | TEXT | `SELF_SIGNUP` or the `user_id` of the owner/admin who created it |
| 20 | `notes` | TEXT | |

---

## 3. `Master_Sessions` — issued session tokens

The raw token is returned to the browser **once** and never stored. Only its SHA-256 hash
is persisted, so a leaked master sheet cannot be used to impersonate anybody.

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `session_id` | TEXT | PK, `SES-` + 12 hex |
| 2 | `token_hash` | TEXT | SHA-256(raw token), base64. Lookup key |
| 3 | `user_id` | TEXT | FK |
| 4 | `tenant_id` | TEXT | FK, empty for `SUPER_ADMIN` |
| 5 | `role` | ENUM | Snapshot of role at issue time |
| 6 | `email` | TEXT | |
| 7 | `full_name` | TEXT | |
| 8 | `issued_at` | ISO | |
| 9 | `expires_at` | ISO | `issued_at + 12 h` |
| 10 | `last_seen_at` | ISO | |
| 11 | `revoked` | BOOL | Logout / password reset sets `TRUE` |
| 12 | `revoked_at` | ISO | |
| 13 | `client_hint` | TEXT | Short UA/device string, truncated to 120 chars |
| 14 | `scope` | TEXT | `FULL` \| `SUPPORT_READONLY` (super-admin support view) |

---

## 4. `Email_OTPs` — signup + password-reset one-time codes

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `otp_id` | TEXT | PK, `OTP-` + 12 hex |
| 2 | `purpose` | ENUM | `SIGNUP` \| `RESET` |
| 3 | `email` | TEXT | |
| 4 | `mobile` | TEXT | |
| 5 | `otp_hash` | TEXT | Salted hash of the 6-digit code. Plain OTP is never stored |
| 6 | `otp_salt` | TEXT | |
| 7 | `payload_json` | JSON | For `SIGNUP`: the whole pending business record incl. already-hashed password |
| 8 | `attempts` | NUMBER | Incremented on every wrong code |
| 9 | `max_attempts` | NUMBER | `3` |
| 10 | `expires_at` | ISO | `created_at + 10 min` |
| 11 | `consumed_at` | ISO | Set once used — blocks replay |
| 12 | `created_at` | ISO | |
| 13 | `client_hint` | TEXT | |

---

## 5. `Token_Catalog` — dummy/licence tokens generated by Super Admin

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `token_code` | TEXT | PK, e.g. `TOK-30D-7F3A`, `TOK-1000C-91BD` |
| 2 | `batch_id` | TEXT | Groups a bulk generation run |
| 3 | `token_type` | ENUM | `DAYS` \| `BILL_CREDITS` \| `WA_CREDITS` \| `PLAN` |
| 4 | `value_num` | NUMBER | 30 / 90 / 1000 … ignored for `PLAN` |
| 5 | `plan_code` | TEXT | Only for `token_type = PLAN` |
| 6 | `status` | ENUM | `ACTIVE` \| `REDEEMED` \| `REVOKED` \| `EXPIRED` |
| 7 | `created_at` | ISO | |
| 8 | `created_by` | TEXT | Super admin email |
| 9 | `expires_at` | ISO | Optional shelf-life of the token itself |
| 10 | `redeemed_by_tenant` | TEXT | Written atomically under `LockService` |
| 11 | `redeemed_by_user` | TEXT | |
| 12 | `redeemed_at` | ISO | |
| 13 | `revoked_at` | ISO | |
| 14 | `revoked_by` | TEXT | |
| 15 | `notes` | TEXT | |

---

## 6. `Token_Ledger` — immutable credit/licence audit trail

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `ledger_id` | TEXT | PK |
| 2 | `at` | ISO | |
| 3 | `token_code` | TEXT | Empty for manual admin adjustments |
| 4 | `token_type` | ENUM | As above, plus `MANUAL` |
| 5 | `value_num` | NUMBER | Signed: `+1000` credit grant, `-1` message consumed |
| 6 | `tenant_id` | TEXT | |
| 7 | `user_id` | TEXT | Who triggered it |
| 8 | `action` | ENUM | `GENERATE` \| `REDEEM` \| `REVOKE` \| `ADJUST` \| `CONSUME` \| `PAYMENT` |
| 9 | `before_json` | JSON | `{"status":…,"paid_until_at":…,"bill_credits":…,"wa_credits":…}` |
| 10 | `after_json` | JSON | Same shape, post-change |
| 11 | `reference` | TEXT | Order id / payment id / message id |
| 12 | `notes` | TEXT | |

---

## 7. `Plan_Config` — sellable plans (dummy checkout today, real gateway later)

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `plan_code` | TEXT | PK, e.g. `FREE_TRIAL`, `STARTER_M`, `PRO_Y` |
| 2 | `plan_name` | TEXT | Display name |
| 3 | `price_inr` | NUMBER | 0 for trial |
| 4 | `duration_days` | NUMBER | 30 / 90 / 365 |
| 5 | `bill_credits` | NUMBER | `-1` = unlimited |
| 6 | `wa_credits` | NUMBER | |
| 7 | `modules_json` | JSON | Modules unlocked by this plan |
| 8 | `features_json` | JSON | `["Unlimited bills","GST reports","3 counters"]` for the pricing UI |
| 9 | `is_active` | BOOL | Hidden from checkout when `FALSE` |
| 10 | `sort_order` | NUMBER | |
| 11 | `updated_at` | ISO | |

---

## 8. `Master_Audit_Logs` — platform-level audit (super admin actions)

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `log_id` | TEXT | PK |
| 2 | `at` | ISO | |
| 3 | `actor_user_id` | TEXT | |
| 4 | `actor_email` | TEXT | |
| 5 | `actor_role` | ENUM | |
| 6 | `tenant_id` | TEXT | Target tenant, if any |
| 7 | `action` | TEXT | `TENANT_SUSPEND`, `TRIAL_EXTEND`, `SUPPORT_VIEW`, `TOKEN_REVOKE`, `LOGIN_FAILED` … |
| 8 | `entity` | TEXT | `TENANT` \| `USER` \| `TOKEN` \| `TICKET` \| `SESSION` |
| 9 | `entity_id` | TEXT | |
| 10 | `old_value` | TEXT | Truncated to 1000 chars |
| 11 | `new_value` | TEXT | Truncated to 1000 chars |
| 12 | `reason` | TEXT | **Mandatory** for suspend, support view, token revoke |
| 13 | `client_hint` | TEXT | |

---

## 9. `Support_Tickets` — renewal requests & help desk

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `ticket_id` | TEXT | PK, `TKT-` + 10 hex |
| 2 | `tenant_id` | TEXT | |
| 3 | `business_name` | TEXT | Denormalised for the admin list view |
| 4 | `raised_by_user_id` | TEXT | |
| 5 | `raised_by_email` | TEXT | |
| 6 | `category` | ENUM | `RENEWAL` \| `BILLING` \| `TECHNICAL` \| `FEATURE` \| `OTHER` |
| 7 | `priority` | ENUM | `LOW` \| `NORMAL` \| `HIGH` \| `URGENT` |
| 8 | `subject` | TEXT | |
| 9 | `message` | TEXT | |
| 10 | `status` | ENUM | `OPEN` \| `IN_PROGRESS` \| `RESOLVED` \| `CLOSED` |
| 11 | `admin_reply` | TEXT | |
| 12 | `replied_by` | TEXT | |
| 13 | `replied_at` | ISO | |
| 14 | `created_at` | ISO | |
| 15 | `updated_at` | ISO | |

---

## 10. `Demo_Leads` — people who printed a bill in the demo on the website

One row per mobile number. Only the admin object ever has rows here.

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `lead_id` | TEXT | PK, `LEAD-` + 12 hex |
| 2 | `mobile` | TEXT | `+91` and 10 digits |
| 3 | `status` | ENUM | `NEW` \| `CALLED` \| `SOLD` \| `NOT_INTERESTED` |
| 4 | `visits` | INT | Times the demo was opened |
| 5 | `looked_at` | TEXT | Demo screens opened, comma separated |
| 6 | `screens` | TEXT | `Mobile`, `Computer` or both |
| 7 | `bills_made` | INT | Bills printed in the demo |
| 8 | `asked` | BOOL | Pressed "Ask on WhatsApp" |
| 9 | `bill_text` | TEXT | Their first bill, as it goes out on WhatsApp |
| 10 | `wa_status` | TEXT | Empty, `SENDING`, `SENT` or `FAILED` and why. Only used once the WhatsApp Cloud API is set up |
| 11 | `wa_at` | ISO | |
| 12 | `note` | TEXT | Super Admin's own note |
| 13 | `first_at` | ISO | |
| 14 | `last_at` | ISO | |
| 15 | `emailed_at` | ISO | Last mail to `SUPER_ADMIN_EMAIL` about this number |
| 16 | `updated_at` | ISO | |
| 17 | `updated_by` | TEXT | |

---

## Script Properties (the only place secrets exist)

| Key | Set by | Purpose |
|---|---|---|
| `MASTER_SHEET_ID` | `setupMasterPlatform()` | Master registry spreadsheet |
| `SAAS_DB_FOLDER_ID` | `setupMasterPlatform()` | Private Drive folder holding every tenant DB |
| `SAAS_BACKUP_FOLDER_ID` | `setupMasterPlatform()` | Private Drive folder for JSON backups |
| `TENANT_SEQ` | runtime | Monotonic counter behind `TNT-10001` |
| `SUPER_ADMIN_EMAIL` | `initSuperAdmin()` | The one and only platform admin |
| `SUPER_ADMIN_PASS_HASH` | `initSuperAdmin()` | 600-round salted SHA-256 |
| `SUPER_ADMIN_SALT` | `initSuperAdmin()` | |
| `WHATSAPP_CLOUD_TOKEN` | manual | Meta Cloud API permanent token |
| `WHATSAPP_PHONE_ID` | manual | Meta phone number ID |
| `ANTHROPIC_API_KEY` | manual | Optional — enables the in-app "Ask AI Analyst" |
| `REPORT_FEED_KEY` | manual | Guards the read-only `claude_report_feed` endpoint |
