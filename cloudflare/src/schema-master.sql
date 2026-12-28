-- Master: 13 tables, generated from the handlers' own schema
CREATE TABLE IF NOT EXISTS "Master_Tenants" (
  "tenant_id",
  "business_name",
  "business_type",
  "owner_user_id",
  "owner_name",
  "owner_email",
  "owner_mobile",
  "gstin",
  "state_code",
  "state_name",
  "address",
  "city",
  "pincode",
  "tenant_sheet_id",
  "status",
  "plan_code",
  "modules_json",
  "trial_start_at",
  "trial_end_at",
  "paid_until_at",
  "bill_credits",
  "wa_credits",
  "wa_mode",
  "created_at",
  "updated_at",
  "last_activity_at",
  "suspended_at",
  "suspend_reason",
  "terms_accepted_at",
  "signup_source",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Master_Tenants_tenant_id" ON "Master_Tenants" ("tenant_id");
CREATE INDEX IF NOT EXISTS "ix_Master_Tenants_status" ON "Master_Tenants" ("status");
CREATE INDEX IF NOT EXISTS "ix_Master_Tenants_created_at" ON "Master_Tenants" ("created_at");

CREATE TABLE IF NOT EXISTS "Master_Users" (
  "user_id",
  "tenant_id",
  "full_name",
  "email",
  "mobile",
  "role",
  "pass_hash",
  "pass_salt",
  "pin_hash",
  "pin_salt",
  "status",
  "email_verified",
  "must_reset",
  "failed_attempts",
  "locked_until",
  "last_login_at",
  "created_at",
  "updated_at",
  "created_by",
  "notes",
  "denied_screens",
  "pin_only",
  "granted_screens"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Master_Users_user_id" ON "Master_Users" ("user_id");
CREATE INDEX IF NOT EXISTS "ix_Master_Users_tenant_id" ON "Master_Users" ("tenant_id");
CREATE INDEX IF NOT EXISTS "ix_Master_Users_email" ON "Master_Users" ("email");
CREATE INDEX IF NOT EXISTS "ix_Master_Users_mobile" ON "Master_Users" ("mobile");
CREATE INDEX IF NOT EXISTS "ix_Master_Users_status" ON "Master_Users" ("status");
CREATE INDEX IF NOT EXISTS "ix_Master_Users_created_at" ON "Master_Users" ("created_at");

CREATE TABLE IF NOT EXISTS "Master_Sessions" (
  "session_id",
  "token_hash",
  "user_id",
  "tenant_id",
  "role",
  "email",
  "full_name",
  "issued_at",
  "expires_at",
  "last_seen_at",
  "revoked",
  "revoked_at",
  "client_hint",
  "scope"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Master_Sessions_session_id" ON "Master_Sessions" ("session_id");
CREATE INDEX IF NOT EXISTS "ix_Master_Sessions_token_hash" ON "Master_Sessions" ("token_hash");
CREATE INDEX IF NOT EXISTS "ix_Master_Sessions_user_id" ON "Master_Sessions" ("user_id");
CREATE INDEX IF NOT EXISTS "ix_Master_Sessions_tenant_id" ON "Master_Sessions" ("tenant_id");
CREATE INDEX IF NOT EXISTS "ix_Master_Sessions_email" ON "Master_Sessions" ("email");

CREATE TABLE IF NOT EXISTS "Email_OTPs" (
  "otp_id",
  "purpose",
  "email",
  "mobile",
  "otp_hash",
  "otp_salt",
  "payload_json",
  "attempts",
  "max_attempts",
  "expires_at",
  "consumed_at",
  "created_at",
  "client_hint"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Email_OTPs_otp_id" ON "Email_OTPs" ("otp_id");
CREATE INDEX IF NOT EXISTS "ix_Email_OTPs_email" ON "Email_OTPs" ("email");
CREATE INDEX IF NOT EXISTS "ix_Email_OTPs_mobile" ON "Email_OTPs" ("mobile");
CREATE INDEX IF NOT EXISTS "ix_Email_OTPs_created_at" ON "Email_OTPs" ("created_at");

CREATE TABLE IF NOT EXISTS "Token_Catalog" (
  "token_code",
  "batch_id",
  "token_type",
  "value_num",
  "plan_code",
  "status",
  "created_at",
  "created_by",
  "expires_at",
  "redeemed_by_tenant",
  "redeemed_by_user",
  "redeemed_at",
  "revoked_at",
  "revoked_by",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Token_Catalog_token_code" ON "Token_Catalog" ("token_code");
CREATE INDEX IF NOT EXISTS "ix_Token_Catalog_status" ON "Token_Catalog" ("status");
CREATE INDEX IF NOT EXISTS "ix_Token_Catalog_created_at" ON "Token_Catalog" ("created_at");

CREATE TABLE IF NOT EXISTS "Token_Ledger" (
  "ledger_id",
  "at",
  "token_code",
  "token_type",
  "value_num",
  "tenant_id",
  "user_id",
  "action",
  "before_json",
  "after_json",
  "reference",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Token_Ledger_ledger_id" ON "Token_Ledger" ("ledger_id");
CREATE INDEX IF NOT EXISTS "ix_Token_Ledger_tenant_id" ON "Token_Ledger" ("tenant_id");
CREATE INDEX IF NOT EXISTS "ix_Token_Ledger_user_id" ON "Token_Ledger" ("user_id");

CREATE TABLE IF NOT EXISTS "Plan_Config" (
  "plan_code",
  "plan_name",
  "price_inr",
  "duration_days",
  "bill_credits",
  "wa_credits",
  "modules_json",
  "features_json",
  "is_active",
  "sort_order",
  "updated_at"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Plan_Config_plan_code" ON "Plan_Config" ("plan_code");

CREATE TABLE IF NOT EXISTS "Module_Catalog" (
  "module_key",
  "module_name",
  "tagline",
  "price_monthly",
  "price_yearly",
  "is_addon",
  "requires_json",
  "features_json",
  "sort_order",
  "is_active",
  "updated_at"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Module_Catalog_module_key" ON "Module_Catalog" ("module_key");

CREATE TABLE IF NOT EXISTS "Module_Orders" (
  "order_id",
  "tenant_id",
  "order_type",
  "modules_json",
  "billing_cycle",
  "subtotal",
  "discount_pct",
  "discount_amount",
  "tax_amount",
  "total",
  "status",
  "created_at",
  "created_by",
  "approved_at",
  "approved_by",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Module_Orders_order_id" ON "Module_Orders" ("order_id");
CREATE INDEX IF NOT EXISTS "ix_Module_Orders_tenant_id" ON "Module_Orders" ("tenant_id");
CREATE INDEX IF NOT EXISTS "ix_Module_Orders_status" ON "Module_Orders" ("status");
CREATE INDEX IF NOT EXISTS "ix_Module_Orders_created_at" ON "Module_Orders" ("created_at");

CREATE TABLE IF NOT EXISTS "Master_Audit_Logs" (
  "log_id",
  "at",
  "actor_user_id",
  "actor_email",
  "actor_role",
  "tenant_id",
  "action",
  "entity",
  "entity_id",
  "old_value",
  "new_value",
  "reason",
  "client_hint"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Master_Audit_Logs_log_id" ON "Master_Audit_Logs" ("log_id");
CREATE INDEX IF NOT EXISTS "ix_Master_Audit_Logs_tenant_id" ON "Master_Audit_Logs" ("tenant_id");

CREATE TABLE IF NOT EXISTS "Support_Tickets" (
  "ticket_id",
  "tenant_id",
  "business_name",
  "raised_by_user_id",
  "raised_by_email",
  "category",
  "priority",
  "subject",
  "message",
  "status",
  "admin_reply",
  "replied_by",
  "replied_at",
  "created_at",
  "updated_at"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Support_Tickets_ticket_id" ON "Support_Tickets" ("ticket_id");
CREATE INDEX IF NOT EXISTS "ix_Support_Tickets_tenant_id" ON "Support_Tickets" ("tenant_id");
CREATE INDEX IF NOT EXISTS "ix_Support_Tickets_status" ON "Support_Tickets" ("status");
CREATE INDEX IF NOT EXISTS "ix_Support_Tickets_created_at" ON "Support_Tickets" ("created_at");

CREATE TABLE IF NOT EXISTS "Demo_Leads" (
  "lead_id",
  "mobile",
  "status",
  "visits",
  "looked_at",
  "screens",
  "bills_made",
  "asked",
  "bill_text",
  "wa_status",
  "wa_at",
  "note",
  "first_at",
  "last_at",
  "emailed_at",
  "updated_at",
  "updated_by"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Demo_Leads_lead_id" ON "Demo_Leads" ("lead_id");
CREATE INDEX IF NOT EXISTS "ix_Demo_Leads_mobile" ON "Demo_Leads" ("mobile");
CREATE INDEX IF NOT EXISTS "ix_Demo_Leads_status" ON "Demo_Leads" ("status");

CREATE TABLE IF NOT EXISTS "Plan_Checkouts" (
  "order_id",
  "tenant_id",
  "plan_code",
  "plan_name",
  "amount_inr",
  "duration_days",
  "provider",
  "gateway_order_id",
  "status",
  "payment_id",
  "result_json",
  "created_by",
  "created_at",
  "paid_at"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Plan_Checkouts_order_id" ON "Plan_Checkouts" ("order_id");
CREATE INDEX IF NOT EXISTS "ix_Plan_Checkouts_tenant_id" ON "Plan_Checkouts" ("tenant_id");
CREATE INDEX IF NOT EXISTS "ix_Plan_Checkouts_status" ON "Plan_Checkouts" ("status");
CREATE INDEX IF NOT EXISTS "ix_Plan_Checkouts_created_at" ON "Plan_Checkouts" ("created_at");
