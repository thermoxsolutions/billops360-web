# API contract

One endpoint, one envelope, one wrapper on the frontend. Phases 2–6 only ever call
`apiClient.request(action, payload)`.

---

## 1. Transport

**All business calls are POST** to the Apps Script `/exec` URL.

```javascript
fetch(window.APP_CONFIG.API_BASE_URL, {
  method: 'POST',
  // text/plain avoids the CORS preflight that Apps Script cannot answer.
  headers: { 'Content-Type': 'text/plain;charset=utf-8' },
  body: JSON.stringify({
    action: 'bill_create',
    session_token: '<token from login>',
    client_id: '<stable per-device uuid>',
    client_hint: navigator.userAgent.slice(0, 120),
    payload: { /* action-specific */ }
  })
});
```

The backend parses with `JSON.parse(e.postData.contents)`. The body is still JSON — only the
declared content type is relaxed.

**GET** serves exactly two things and nothing else:

| URL | Purpose |
|---|---|
| `?action=health` | uptime / configuration probe |
| `?action=claude_report_feed&key=<REPORT_FEED_KEY>&tenant_id=TNT-10001&range=30D` | read-only aggregate KPI feed |

---

## 2. Response envelope

Every response, success or failure, including an unhandled crash:

```json
{
  "ok": true,
  "code": "OK",
  "message": "Bill INV/26-27/0001 saved.",
  "data": {},
  "meta": {}
}
```

| `code` | When | What the UI should do |
|---|---|---|
| `OK` | success | proceed |
| `UNAUTHORIZED` | no / expired / revoked token | clear the token, show the login screen |
| `FORBIDDEN` | role, module or read-only scope refuses it | hide the control, show `message` |
| `TRIAL_EXPIRED` | trial or subscription over, or credits at zero | show the renewal banner + "Request Renewal" button |
| `SUSPENDED` | account suspended by the Super Admin | read-only mode + support ticket button |
| `RATE_LIMITED` | >120 calls/min, OTP cooldown, or a busy script lock | back off and retry |
| `VALIDATION_ERROR` | bad or missing input | show `message` next to the field |
| `CONFLICT` | duplicate redeem, gate-out lock, already-void bill | refresh and show `message` |
| `SERVER_ERROR` | unexpected | show `message`, offer retry |

`message` is always written for an end user, in plain English, and is safe to display as is.

---

## 3. Security rules the frontend can rely on

1. **`tenant_id`, `tenant_sheet_id` and `role` in a payload are ignored.** They are re-derived
   from the session token on every single call. Sending them changes nothing.
2. **The raw session token is never stored.** Only its SHA-256 hash sits in `Master_Sessions`.
3. **Password hashes never appear in any response**, including Super Admin views and exports.
4. **Soft-lock** blocks only actions marked "Soft-locked = yes" below. Reads, GST reports,
   exports, token redemption and support tickets keep working when the trial ends.
5. **Idempotency**: pass a client-generated UUID as `payload.idempotency_key` on
   `bill_create`, `bill_hold`, `kot_create`, `dining_settle`, `parking_entry`, `stock_in` and
   `sales_return_create`. A replay returns the original record instead of a duplicate.
6. **Manager PIN** is required for `bill_void`, `kot_cancel` and for any discount above
   `pos.discount_needs_pin_above`. Pass it as `payload.manager_pin`.

---

## 4. Actions

113 actions. "Soft-locked" means the action is blocked while the account is expired,
suspended or out of credits.

### Public (no session)

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `forgot_password_start` | none | no | — | — |
| `forgot_password_verify` | none | no | — | — |
| `health` | none | no | — | — |
| `login` | none | no | — | — |
| `public_plans` | none | no | — | — |
| `demo_lead` | none | no | — | — |
| `demo_lead_sent` | none (Worker only) | no | — | — |
| `signup_resend_otp` | none | no | — | — |
| `signup_start` | none | no | — | — |
| `signup_verify_otp` | none | no | — | — |

### Session basics & billing (never soft-locked)

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `billing_status` | session | no | — | any tenant role |
| `change_password` | session | no | — | any tenant role |
| `checkout_confirm` | session | no | — | OWNER |
| `checkout_start` | session | no | — | OWNER |
| `logout` | session | no | — | any tenant role |
| `session_me` | session | no | — | any tenant role |
| `set_manager_pin` | session | no | — | OWNER, MANAGER |
| `settings_get` | session | no | — | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `ticket_create` | session | no | — | any tenant role |
| `ticket_list` | session | no | — | any tenant role |
| `token_redeem` | session | no | — | OWNER |

### Retail

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `barcode_labels` | session | no | retail | OWNER, MANAGER |
| `bill_create` | session | yes | — | OWNER, MANAGER, CASHIER |
| `bill_get` | session | no | — | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `bill_hold` | session | yes | — | OWNER, MANAGER, CASHIER |
| `bill_resume` | session | no | — | OWNER, MANAGER, CASHIER |
| `bill_void` | session | yes | — | OWNER, MANAGER |
| `bills_list` | session | no | — | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `customer_save` | session | yes | — | OWNER, MANAGER, CASHIER |
| `customers_list` | session | no | — | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `khata_payment` | session | yes | — | OWNER, MANAGER, CASHIER |
| `khata_statement` | session | no | — | OWNER, MANAGER, ACCOUNTANT |
| `low_stock_list` | session | no | retail | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `product_save` | session | yes | retail | OWNER, MANAGER |
| `product_set_status` | session | yes | retail | OWNER, MANAGER |
| `products_list` | session | no | retail | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `sales_return_create` | session | yes | — | OWNER, MANAGER |
| `sales_returns_list` | session | no | — | OWNER, MANAGER, ACCOUNTANT |
| `stock_adjust` | session | yes | retail | OWNER, MANAGER |
| `stock_in` | session | yes | retail | OWNER, MANAGER |
| `stock_ledger_list` | session | no | retail | OWNER, MANAGER, ACCOUNTANT |
| `supplier_save` | session | yes | retail | OWNER, MANAGER |
| `suppliers_list` | session | no | retail | OWNER, MANAGER, ACCOUNTANT |

### Dining

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `dining_settle` | session | yes | dining | OWNER, MANAGER, CASHIER |
| `kds_feed` | session | no | dining | OWNER, MANAGER, KITCHEN, WAITER |
| `kot_cancel` | session | yes | dining | OWNER, MANAGER, WAITER, CASHIER |
| `kot_create` | session | yes | dining | OWNER, MANAGER, WAITER, CASHIER |
| `kot_list` | session | no | dining | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `kot_set_status` | session | yes | dining | OWNER, MANAGER, KITCHEN, WAITER |
| `menu_item_save` | session | yes | dining | OWNER, MANAGER |
| `menu_list` | session | no | dining | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `menu_set_sold_out` | session | yes | dining | OWNER, MANAGER, WAITER, CASHIER |
| `order_get` | session | no | dining | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `table_merge` | session | yes | dining | OWNER, MANAGER, WAITER, CASHIER |
| `table_save` | session | yes | dining | OWNER, MANAGER |
| `table_set_status` | session | yes | dining | OWNER, MANAGER, WAITER, CASHIER |
| `table_transfer` | session | yes | dining | OWNER, MANAGER, WAITER, CASHIER |
| `tables_list` | session | no | dining | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `waiter_summary` | session | no | dining | OWNER, MANAGER |

### Parking

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `parking_entry` | session | yes | parking | OWNER, MANAGER, PARKING_OP, CASHIER |
| `parking_exit` | session | yes | parking | OWNER, MANAGER, PARKING_OP, CASHIER |
| `parking_handover` | session | no | parking | OWNER, MANAGER, PARKING_OP, CASHIER |
| `parking_live_list` | session | no | parking | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `parking_lookup` | session | no | parking | OWNER, MANAGER, PARKING_OP, CASHIER |
| `parking_pass_save` | session | yes | parking | OWNER, MANAGER, PARKING_OP, CASHIER |
| `parking_passes_list` | session | no | parking | OWNER, MANAGER, PARKING_OP, CASHIER |
| `parking_quote` | session | no | parking | OWNER, MANAGER, PARKING_OP, CASHIER |
| `parking_rate_save` | session | yes | parking | OWNER, MANAGER |
| `parking_rates_list` | session | no | parking | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `parking_slot_grid` | session | no | parking | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |

### Shift / day closing

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `shift_close` | session | yes | — | OWNER, MANAGER, CASHIER |
| `shift_current` | session | no | — | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `shift_expense` | session | yes | — | OWNER, MANAGER, CASHIER |
| `shift_open` | session | yes | — | OWNER, MANAGER, CASHIER |
| `shift_x_report` | session | no | — | OWNER, MANAGER, CASHIER |
| `z_report_list` | session | no | — | OWNER, MANAGER, ACCOUNTANT |

### WhatsApp

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `wa_build_link` | session | no | — | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `wa_logs_list` | session | no | — | OWNER, MANAGER |
| `wa_retry_queue` | session | yes | whatsapp_api | OWNER, MANAGER |
| `wa_send` | session | yes | whatsapp_api | OWNER, MANAGER, CASHIER |

### Reports, audit & exports

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `ask_ai_analyst` | session | no | claude_reports | OWNER, MANAGER, ACCOUNTANT |
| `audit_logs_list` | session | no | — | OWNER, MANAGER |
| `backup_now` | session | no | — | OWNER |
| `dashboard_summary` | session | no | — | OWNER, MANAGER, CASHIER, WAITER, KITCHEN, PARKING_OP, ACCOUNTANT |
| `export_csv` | session | no | — | OWNER, MANAGER, ACCOUNTANT |
| `export_tenant_json` | session | no | — | OWNER |
| `gst_summary` | session | no | — | OWNER, MANAGER, ACCOUNTANT |
| `report_pack` | session | no | claude_reports | OWNER, MANAGER, ACCOUNTANT |

### Staff & settings

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `settings_update` | session | yes | — | OWNER, MANAGER |
| `staff_create` | session | yes | — | OWNER |
| `staff_list` | session | no | — | OWNER, MANAGER |
| `staff_reset_password` | session | yes | — | OWNER |
| `staff_set_status` | session | yes | — | OWNER |
| `staff_update` | session | yes | — | OWNER |

### Super Admin console

| Action | Auth | Soft-locked | Module | Allowed roles |
|---|---|---|---|---|
| `admin_audit_logs` | super | no | — | SUPER_ADMIN |
| `admin_backup` | super | no | — | SUPER_ADMIN |
| `admin_ledger_list` | super | no | — | SUPER_ADMIN |
| `admin_overview` | super | no | — | SUPER_ADMIN |
| `admin_plan_save` | super | no | — | SUPER_ADMIN |
| `admin_plans_list` | super | no | — | SUPER_ADMIN |
| `admin_support_view` | super | no | — | SUPER_ADMIN |
| `admin_tenant_create` | super | no | — | SUPER_ADMIN |
| `admin_tenant_credits` | super | no | — | SUPER_ADMIN |
| `admin_tenant_extend` | super | no | — | SUPER_ADMIN |
| `admin_tenant_get` | super | no | — | SUPER_ADMIN |
| `admin_tenant_modules` | super | no | — | SUPER_ADMIN |
| `admin_tenant_status` | super | no | — | SUPER_ADMIN |
| `admin_tenants_list` | super | no | — | SUPER_ADMIN |
| `admin_ticket_reply` | super | no | — | SUPER_ADMIN |
| `admin_tickets_list` | super | no | — | SUPER_ADMIN |
| `admin_leads_list` | super | no | — | SUPER_ADMIN |
| `admin_lead_update` | super | no | — | SUPER_ADMIN |
| `admin_token_assign` | super | no | — | SUPER_ADMIN |
| `admin_token_revoke` | super | no | — | SUPER_ADMIN |
| `admin_tokens_generate` | super | no | — | SUPER_ADMIN |
| `admin_tokens_list` | super | no | — | SUPER_ADMIN |
| `admin_user_reset` | super | no | — | SUPER_ADMIN |
---

## 5. Worked examples

### Login

```json
{ "action": "login", "payload": { "email": "ravi@shop.in", "password": "Secret@123" } }
```

Returns `data.session_token`, `data.user`, `data.tenant`, `data.access` and `data.landing`
(`DASHBOARD` | `RETAIL` | `DINING` | `PARKING` | `KDS` | `REPORTS` | `SUPER_ADMIN_CONSOLE`).

### Retail checkout

```json
{
  "action": "bill_create",
  "session_token": "…",
  "payload": {
    "idempotency_key": "4f1c…-uuid",
    "items": [
      { "product_id": "PRD-A1B2C3", "qty": 2 },
      { "product_id": "PRD-D4E5F6", "qty": 1, "discount_type": "PCT", "discount_value": 5 }
    ],
    "customer": { "mobile": "9812345678" },
    "payments": { "cash": 200, "upi": 150 },
    "bill_discount_type": "FLAT",
    "bill_discount_value": 20
  }
}
```

Catalogue lines take HSN, GST rate and tax mode **from the product record**, not from the
payload, so a tampered request cannot lower the tax charged. The response carries `bill`,
`items`, `hsn_summary` and a `print` block with everything the 58 mm / 80 mm / A4 templates
need, including `amount_in_words`.

### Dining — split a table three ways, one share at a time

```json
{ "action": "dining_settle",
  "payload": { "order_id": "ORD-…", "equal_split": { "parts": 3, "paying_parts": 1 },
               "payments": { "upi": 294 }, "idempotency_key": "…" } }
```

Split by item instead:

```json
{ "action": "dining_settle",
  "payload": { "order_id": "ORD-…",
               "items": [ { "key": "KOT-AB12CD#0", "qty": 1 } ],
               "payments": { "cash": 294 }, "idempotency_key": "…" } }
```

`key` comes from `order_get` → `data.open_lines[].key`. Either mode resolves to real item
quantities before GST is computed, so every split bill is individually tax-correct.
`data.order_closed` tells you when the table has been released.

### Parking exit

```json
{ "action": "parking_quote",  "payload": { "ticket_id": "TKT-…" } }
{ "action": "parking_exit",   "payload": { "ticket_id": "TKT-…", "payment_mode": "UPI" } }
```

`parking_lookup` accepts the scanned QR payload, the full ticket number, or just the last
digits of the plate. Fare, duration and slab are computed server-side from the server clock;
a valid monthly pass settles at ₹0 and the second exit attempt returns `CONFLICT` (gate-out lock).

### WhatsApp

```json
{ "action": "wa_build_link",
  "payload": { "template_code": "bill_receipt", "to_mobile": "9812345678",
               "vars": { "customer_name": "Ravi", "invoice_no": "INV/26-27/0001",
                         "amount": "₹1,240.00", "date": "22-12-2026" },
               "ref_type": "BILL", "ref_id": "BIL-…" } }
```

Returns a `wa.me` URL to open in one click (free, Mode A). `wa_send` posts the same template
through the Meta Cloud API (Mode B), deducts one WhatsApp credit, and queues a retry if the
provider fails. Template codes: `bill_receipt`, `parking_ticket`, `parking_exit`,
`payment_reminder`, `pass_expiry_alert`, `trial_expiry_alert`, `daily_owner_summary`.

### Claude report pack

```json
{ "action": "report_pack", "payload": { "range": "30D" } }
```

Returns `data.pack` (anonymised aggregates — no names, mobiles, GSTINs, staff names, sheet IDs
or credentials), `data.markdown` (a readable brief) and `data.claude_prompt` (a CFO prompt
ready to copy into Claude). `ask_ai_analyst` calls the Anthropic API directly when
`ANTHROPIC_API_KEY` is set, and otherwise returns `configured: false` with the same pack so
the UI can fall back to Mode 1.
