# Sheets → PostgreSQL / Supabase migration plan

The export produced by `exportTenantFullJson(tenantId)` maps 1:1 onto the DDL below. Every
key in `doc.tables` is a table name; every column in the schema docs is a column here.

---

## 1. The only code that changes

```
apiClient.request()      no change
doPost / handleRequest_  no change
api_*  handlers          no change
Repo_()                  REWRITE  ← the entire migration lives here
```

`Repo_()` must keep this exact method surface:

```
ensureAllTabs()                       findRow(tab, field, value) -> row key
sheet(tab) / headerMap(tab)           findOne(tab, field, value)
readAll(tab)                          findAll(tab, field, value)
lastRows(tab, n)                      getRow(tab, key)
query(tab, predicate, limit)          exists(tab, field, value)
count(tab)                            append(tab, obj) / appendMany(tab, objs)
updateRow(tab, key, patch)            updateWhere(tab, field, value, patch)
deleteWhere(tab, field, value)
```

On SQL, `_row` becomes the primary key instead of a sheet row number, and `query()` with a
predicate becomes a `WHERE` clause. Those are the only semantic shifts.

---

## 2. Schema

```sql
CREATE SCHEMA IF NOT EXISTS billops;
SET search_path = billops;

-- ============================ platform =================================
CREATE TABLE tenants (
  tenant_id          text PRIMARY KEY,
  business_name      text NOT NULL,
  business_type      text NOT NULL CHECK (business_type IN ('RETAIL','RESTAURANT','PARKING','ALL_IN_ONE')),
  owner_user_id      uuid,
  owner_name         text, owner_email citext, owner_mobile text,
  gstin              text, state_code char(2), state_name text,
  address text, city text, pincode text,
  status             text NOT NULL DEFAULT 'TRIAL' CHECK (status IN ('TRIAL','ACTIVE','EXPIRED','SUSPENDED')),
  plan_code          text,
  modules            jsonb NOT NULL DEFAULT '{}'::jsonb,
  trial_start_at     timestamptz, trial_end_at timestamptz, paid_until_at timestamptz,
  bill_credits       integer NOT NULL DEFAULT -1,      -- -1 = unlimited
  wa_credits         integer NOT NULL DEFAULT 0,
  wa_mode            text NOT NULL DEFAULT 'LINK',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz,
  last_activity_at timestamptz, suspended_at timestamptz, suspend_reason text,
  terms_accepted_at timestamptz, signup_source text, notes text
);

CREATE TABLE users (
  user_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  full_name    text NOT NULL,
  email        citext NOT NULL UNIQUE,
  mobile       text UNIQUE,
  role         text NOT NULL CHECK (role IN ('OWNER','MANAGER','CASHIER','WAITER','KITCHEN','PARKING_OP','ACCOUNTANT')),
  pass_hash    text NOT NULL,            -- re-issue at migration: argon2id, not the Sheets hash
  pin_hash     text,
  status       text NOT NULL DEFAULT 'ACTIVE',
  email_verified boolean DEFAULT false, must_reset boolean DEFAULT false,
  failed_attempts int DEFAULT 0, locked_until timestamptz, last_login_at timestamptz,
  created_at timestamptz DEFAULT now(), updated_at timestamptz, created_by text, notes text
);
CREATE INDEX ON users (tenant_id, role);

CREATE TABLE sessions (
  session_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  user_id uuid REFERENCES users ON DELETE CASCADE,
  tenant_id text, role text, issued_at timestamptz DEFAULT now(),
  expires_at timestamptz NOT NULL, last_seen_at timestamptz,
  revoked boolean DEFAULT false, revoked_at timestamptz,
  client_hint text, scope text DEFAULT 'FULL'
);
CREATE INDEX ON sessions (expires_at) WHERE revoked = false;

CREATE TABLE plans (
  plan_code text PRIMARY KEY, plan_name text, price_inr numeric(10,2),
  duration_days int, bill_credits int, wa_credits int,
  modules jsonb, features jsonb, is_active boolean DEFAULT true,
  sort_order int, updated_at timestamptz
);

CREATE TABLE token_catalog (
  token_code text PRIMARY KEY, batch_id text, token_type text, value_num numeric,
  plan_code text REFERENCES plans, status text NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz DEFAULT now(), created_by text, expires_at timestamptz,
  redeemed_by_tenant text REFERENCES tenants, redeemed_by_user uuid,
  redeemed_at timestamptz, revoked_at timestamptz, revoked_by text, notes text
);

CREATE TABLE token_ledger (
  ledger_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at timestamptz DEFAULT now(), token_code text, token_type text, value_num numeric,
  tenant_id text REFERENCES tenants, user_id text, action text,
  before_json jsonb, after_json jsonb, reference text, notes text
);

CREATE TABLE support_tickets (
  ticket_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text REFERENCES tenants, business_name text,
  raised_by_user_id uuid, raised_by_email citext,
  category text, priority text, subject text, message text,
  status text DEFAULT 'OPEN', admin_reply text, replied_by text, replied_at timestamptz,
  created_at timestamptz DEFAULT now(), updated_at timestamptz
);

CREATE TABLE master_audit_logs (
  log_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), at timestamptz DEFAULT now(),
  actor_user_id text, actor_email citext, actor_role text, tenant_id text,
  action text, entity text, entity_id text, old_value text, new_value text,
  reason text, client_hint text
);

-- ============================ per-tenant ===============================
-- The per-tenant Google Sheets collapse into shared tables keyed by tenant_id,
-- isolated by Row Level Security instead of by file.

CREATE TABLE tenant_settings (
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  setting_key text NOT NULL, setting_value text, value_type text,
  updated_at timestamptz, updated_by text,
  PRIMARY KEY (tenant_id, setting_key)
);

CREATE TABLE products (
  product_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  sku text, barcode text, name text NOT NULL, category text, brand text, unit text,
  hsn_code text, gst_rate numeric(5,2) DEFAULT 0, cess_rate numeric(5,2) DEFAULT 0,
  mrp numeric(12,2), purchase_price numeric(12,2), selling_price numeric(12,2),
  tax_inclusive boolean DEFAULT false,
  opening_stock numeric(12,3) DEFAULT 0, current_stock numeric(12,3) DEFAULT 0,
  low_stock_alert numeric(12,3) DEFAULT 0, batch_no text, expiry_date date,
  supplier_id uuid, is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(), updated_at timestamptz, notes text,
  UNIQUE (tenant_id, sku)
);
CREATE INDEX ON products (tenant_id, barcode);
CREATE INDEX ON products USING gin (tenant_id gin_trgm_ops, name gin_trgm_ops);

CREATE TABLE stock_ledger (
  ledger_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  at timestamptz DEFAULT now(), product_id uuid REFERENCES products, sku text,
  type text CHECK (type IN ('OPENING','PURCHASE','SALE','RETURN_IN','RETURN_OUT','ADJUST','DAMAGE')),
  qty_in numeric(12,3) DEFAULT 0, qty_out numeric(12,3) DEFAULT 0,
  balance_after numeric(12,3), rate numeric(12,2),
  ref_type text, ref_id text, supplier_id uuid, batch_no text, expiry_date date,
  reason text, user_id uuid
);
CREATE INDEX ON stock_ledger (tenant_id, product_id, at DESC);

CREATE TABLE suppliers (
  supplier_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  name text NOT NULL, mobile text, email citext, gstin text,
  address text, city text, state_code char(2),
  opening_balance numeric(12,2) DEFAULT 0, current_balance numeric(12,2) DEFAULT 0,
  total_purchases numeric(14,2) DEFAULT 0, is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(), updated_at timestamptz, notes text
);

CREATE TABLE customers (
  customer_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  name text NOT NULL, mobile text, email citext, gstin text, address text,
  state_code char(2), credit_limit numeric(12,2) DEFAULT 0,
  balance_due numeric(12,2) DEFAULT 0, loyalty_points int DEFAULT 0,
  total_business numeric(14,2) DEFAULT 0, last_bill_at timestamptz,
  is_active boolean DEFAULT true, created_at timestamptz DEFAULT now(),
  updated_at timestamptz, notes text,
  UNIQUE (tenant_id, mobile)
);

CREATE TABLE bills (
  bill_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  invoice_no text NOT NULL, fy_code text NOT NULL,
  source text NOT NULL CHECK (source IN ('RETAIL','DINING','PARKING')),
  bill_date date NOT NULL, bill_time time NOT NULL,
  customer_id uuid REFERENCES customers, customer_name text, customer_mobile text,
  customer_gstin text, place_of_supply char(2), is_interstate boolean DEFAULT false,
  items_count int, gross_amount numeric(14,2), item_discount_total numeric(14,2),
  bill_discount_type text, bill_discount_value numeric(12,2),
  bill_discount_amount numeric(14,2), taxable_amount numeric(14,2),
  cgst_amount numeric(14,2), sgst_amount numeric(14,2), igst_amount numeric(14,2),
  cess_amount numeric(14,2), service_charge_amount numeric(12,2),
  packaging_charge numeric(12,2), tip_amount numeric(12,2),
  round_off numeric(6,2), net_amount numeric(14,2) NOT NULL,
  paid_cash numeric(14,2) DEFAULT 0, paid_upi numeric(14,2) DEFAULT 0,
  paid_card numeric(14,2) DEFAULT 0, paid_credit numeric(14,2) DEFAULT 0,
  change_returned numeric(12,2) DEFAULT 0,
  payment_status text, bill_status text NOT NULL DEFAULT 'COMPLETED', void_reason text,
  order_id uuid, table_name text, waiter_user_id uuid, ticket_id uuid,
  shift_id text, counter_id text, user_id uuid, user_name text,
  idempotency_key text, created_at timestamptz DEFAULT now(), updated_at timestamptz,
  notes text,
  UNIQUE (tenant_id, invoice_no),
  UNIQUE (tenant_id, idempotency_key)          -- replaces the Sheets replay check
);
CREATE INDEX ON bills (tenant_id, bill_date DESC);
CREATE INDEX ON bills (tenant_id, source, bill_status);
CREATE INDEX ON bills (tenant_id, shift_id);

CREATE TABLE bill_items (
  row_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  bill_id uuid NOT NULL REFERENCES bills ON DELETE CASCADE,
  line_no int, source text, product_id uuid, sku text, name text, hsn_code text,
  unit text, qty numeric(12,3), mrp numeric(12,2), rate numeric(12,2),
  tax_inclusive boolean, gst_rate numeric(5,2), cess_rate numeric(5,2),
  discount_type text, discount_value numeric(12,2), discount_amount numeric(12,2),
  taxable_value numeric(14,2), cgst_amount numeric(14,2), sgst_amount numeric(14,2),
  igst_amount numeric(14,2), cess_amount numeric(14,2), line_total numeric(14,2),
  variant text, addons jsonb, item_note text, station text,
  batch_no text, expiry_date date, returned_qty numeric(12,3) DEFAULT 0
);
CREATE INDEX ON bill_items (bill_id);
CREATE INDEX ON bill_items (tenant_id, hsn_code, gst_rate);

CREATE TABLE sales_returns (
  return_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  credit_note_no text, return_date date, bill_id uuid REFERENCES bills,
  invoice_no text, customer_id uuid, customer_name text, items jsonb,
  taxable_amount numeric(14,2), cgst_amount numeric(14,2), sgst_amount numeric(14,2),
  igst_amount numeric(14,2), net_amount numeric(14,2),
  refund_mode text, restock boolean DEFAULT true, reason text, user_id uuid,
  created_at timestamptz DEFAULT now(), idempotency_key text,
  UNIQUE (tenant_id, credit_note_no)
);

CREATE TABLE dining_tables (
  table_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  section_name text, table_name text, capacity int,
  status text DEFAULT 'FREE', current_order_id uuid, current_kot_count int DEFAULT 0,
  guest_count int DEFAULT 0, waiter_user_id uuid, occupied_since timestamptz,
  merged_into uuid, is_active boolean DEFAULT true, sort_order int, notes text
);

CREATE TABLE menu_items (
  item_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  code text, name text NOT NULL, category text,
  food_type text CHECK (food_type IN ('VEG','NONVEG','EGG')),
  variants jsonb, addons jsonb, combo jsonb,
  price numeric(12,2), gst_rate numeric(5,2), hsn_code text, station text,
  prep_minutes int, is_sold_out boolean DEFAULT false, is_active boolean DEFAULT true,
  description text, sort_order int,
  created_at timestamptz DEFAULT now(), updated_at timestamptz
);

CREATE TABLE kot_orders (
  kot_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  order_id uuid NOT NULL, kot_no text, kot_round int,
  order_type text, table_id uuid, table_name text, section_name text,
  waiter_user_id uuid, waiter_name text, station text, items jsonb,
  status text DEFAULT 'NEW', placed_at timestamptz DEFAULT now(),
  preparing_at timestamptz, ready_at timestamptz, served_at timestamptz,
  cancelled_at timestamptz, cancel_reason text, approved_by uuid,
  guest_count int, customer_name text, customer_mobile text,
  bill_id uuid REFERENCES bills, idempotency_key text, notes text
);
CREATE INDEX ON kot_orders (tenant_id, order_id);
CREATE INDEX ON kot_orders (tenant_id, status, station) WHERE status IN ('NEW','PREPARING','READY');

CREATE TABLE parking_rates (
  rate_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  category_code text, category_name text, rate_type text,
  flat_rate numeric(10,2), base_hours int, base_rate numeric(10,2),
  extra_per_hour numeric(10,2), daily_max_cap numeric(10,2), grace_minutes int,
  overnight_penalty numeric(10,2), night_from time, night_to time,
  lost_ticket_fine numeric(10,2), weekly_pass_rate numeric(10,2),
  monthly_pass_rate numeric(10,2), total_slots int, slot_prefix text,
  is_active boolean DEFAULT true, updated_at timestamptz,
  UNIQUE (tenant_id, category_code)
);

CREATE TABLE parking_passes (
  pass_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  pass_no text, category_code text, vehicle_no text, holder_name text, mobile text,
  pass_type text, start_date date, end_date date, amount numeric(10,2),
  payment_mode text, status text DEFAULT 'ACTIVE', issued_by uuid,
  created_at timestamptz DEFAULT now(), renewed_at timestamptz,
  reminder_sent_at timestamptz, notes text
);
CREATE INDEX ON parking_passes (tenant_id, vehicle_no, status);

CREATE TABLE parking_tickets (
  ticket_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  ticket_no text, qr_payload text, category_code text, vehicle_no text, mobile text,
  slot_no text, entry_at timestamptz NOT NULL, exit_at timestamptz,
  duration_minutes int, chargeable_hours int, pass_id uuid REFERENCES parking_passes,
  base_fare numeric(10,2) DEFAULT 0, extra_fare numeric(10,2) DEFAULT 0,
  overnight_penalty numeric(10,2) DEFAULT 0, lost_ticket_fine numeric(10,2) DEFAULT 0,
  discount numeric(10,2) DEFAULT 0, total_fare numeric(10,2) DEFAULT 0,
  payment_mode text, status text DEFAULT 'PARKED', is_overstay boolean DEFAULT false,
  entry_user_id uuid, exit_user_id uuid, shift_id text, bill_id uuid REFERENCES bills,
  idempotency_key text, notes text,
  UNIQUE (tenant_id, ticket_no)
);
-- one open ticket per vehicle, enforced by the database rather than by a scan
CREATE UNIQUE INDEX ON parking_tickets (tenant_id, vehicle_no) WHERE status = 'PARKED';
CREATE UNIQUE INDEX ON parking_tickets (tenant_id, slot_no)    WHERE status = 'PARKED';

CREATE TABLE shift_entries (
  entry_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  entry_type text CHECK (entry_type IN ('SHIFT_OPEN','EXPENSE','PAYOUT','SHIFT_CLOSE')),
  shift_id text, shift_date date, counter_id text, user_id uuid, user_name text,
  opening_cash numeric(12,2), cash_sales numeric(14,2), upi_sales numeric(14,2),
  card_sales numeric(14,2), credit_sales numeric(14,2), total_sales numeric(14,2),
  bills_count int, void_count int, discount_total numeric(14,2),
  expense_total numeric(12,2), expected_cash numeric(14,2), physical_cash numeric(14,2),
  variance numeric(12,2), expense_head text, expense_amount numeric(12,2),
  expense_note text, opened_at timestamptz, closed_at timestamptz,
  status text, notes text
);
CREATE INDEX ON shift_entries (tenant_id, shift_id);

CREATE TABLE whatsapp_logs (
  log_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  at timestamptz DEFAULT now(), mode text, template_code text, to_mobile text,
  payload jsonb, status text, provider_message_id text, error_text text,
  retry_count int DEFAULT 0, next_retry_at timestamptz, credits_used int DEFAULT 0,
  ref_type text, ref_id text, user_id uuid
);
CREATE INDEX ON whatsapp_logs (tenant_id, status, next_retry_at);

CREATE TABLE tenant_audit_logs (
  log_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  at timestamptz DEFAULT now(), user_id uuid, user_name text, role text,
  module text, action text, entity text, entity_id text,
  old_value text, new_value text, reason text, client_hint text
);
CREATE INDEX ON tenant_audit_logs (tenant_id, at DESC);

-- ======================= invoice numbering =============================
-- Replaces nextCounter_() + LockService with a database sequence per tenant+FY.
CREATE TABLE counters (
  tenant_id text NOT NULL REFERENCES tenants ON DELETE CASCADE,
  counter_key text NOT NULL,
  value bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, counter_key)
);

CREATE OR REPLACE FUNCTION next_counter(p_tenant text, p_key text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v bigint;
BEGIN
  INSERT INTO counters (tenant_id, counter_key, value) VALUES (p_tenant, p_key, 1)
  ON CONFLICT (tenant_id, counter_key)
  DO UPDATE SET value = counters.value + 1
  RETURNING value INTO v;
  RETURN v;
END $$;
```

---

## 3. Row Level Security (Supabase)

The database-per-tenant guarantee becomes an RLS guarantee. Apply this to every table that
carries `tenant_id`:

```sql
ALTER TABLE bills ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON bills
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));
```

The API sets `app.tenant_id` once per request, from the **session**, exactly where
`handleRequest_` resolves the tenant today. A compromised handler still cannot read another
tenant's rows.

---

## 4. Load procedure

```bash
# 1. export every business (Apps Script editor, or the nightly Drive backup)
#    exportTenantFullJson('TNT-10001')  ->  TNT-10001.json

# 2. load
psql "$DATABASE_URL" -c "CREATE EXTENSION IF NOT EXISTS citext;"
psql "$DATABASE_URL" -c "CREATE EXTENSION IF NOT EXISTS pg_trgm;"
psql "$DATABASE_URL" -f schema.sql
node load.js TNT-10001.json        # table-per-key insert, in FK order
```

Insert order: `plans → tenants → users → customers → suppliers → products →
dining_tables → menu_items → parking_rates → parking_passes → bills → bill_items →
kot_orders → parking_tickets → stock_ledger → sales_returns → shift_entries →
whatsapp_logs → tenant_audit_logs → token_catalog → token_ledger → support_tickets`.

Seed `counters` from the highest existing invoice, KOT and ticket number per tenant, so the
first number issued after the cut-over continues the series instead of restarting it:

```sql
INSERT INTO counters (tenant_id, counter_key, value)
SELECT tenant_id,
       'counter.invoice.' || fy_code,
       max(split_part(invoice_no, '/', 3)::bigint)
FROM bills WHERE bill_status <> 'VOID'
GROUP BY tenant_id, fy_code;
```

---

## 5. Cut-over

1. Put the Apps Script app in read-only mode (Super Admin → suspend new billing, or set every
   tenant to `EXPIRED` for the window). Soft-lock already keeps reads and reports alive.
2. Run the final export.
3. Load into PostgreSQL and run the counter seed above.
4. Deploy the Node backend with the rewritten `Repo_()`.
5. Change **one line** in `frontend/assets/js/config.js`:
   `API_BASE_URL: 'https://api.yourdomain.com'`.
6. Force a password reset for all users (hashes are intentionally not migrated) and reactivate.

Expected downtime: the length of step 2 plus step 3 — minutes, not hours, for a few hundred
businesses.

---

## 6. What deliberately does not migrate

| Not migrated | Why |
|---|---|
| `pass_hash` / `pass_salt` / `pin_hash` | Exports must be safe to move and store. Re-issue with argon2id on the new stack. |
| `Master_Sessions` | Sessions are short-lived; everybody signs in again. |
| `Email_OTPs` | Transient by design. |
| `tenant_sheet_id` | Meaningless once the sheets are gone. Kept in `export_meta` for traceability only. |
