-- Tenant: 25 tables, generated from the handlers' own schema
CREATE TABLE IF NOT EXISTS "Tenant_Settings" (
  "setting_key",
  "setting_value",
  "value_type",
  "updated_at",
  "updated_by"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Tenant_Settings_setting_key" ON "Tenant_Settings" ("setting_key");

CREATE TABLE IF NOT EXISTS "Products_Inventory" (
  "product_id",
  "sku",
  "barcode",
  "name",
  "category",
  "sub_category",
  "brand",
  "unit",
  "hsn_code",
  "gst_rate",
  "cess_rate",
  "mrp",
  "purchase_price",
  "selling_price",
  "tax_inclusive",
  "opening_stock",
  "current_stock",
  "low_stock_alert",
  "batch_no",
  "expiry_date",
  "supplier_id",
  "is_active",
  "created_at",
  "updated_at",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Products_Inventory_product_id" ON "Products_Inventory" ("product_id");
CREATE INDEX IF NOT EXISTS "ix_Products_Inventory_created_at" ON "Products_Inventory" ("created_at");

CREATE TABLE IF NOT EXISTS "Stock_Ledger" (
  "ledger_id",
  "at",
  "product_id",
  "sku",
  "type",
  "qty_in",
  "qty_out",
  "balance_after",
  "rate",
  "ref_type",
  "ref_id",
  "supplier_id",
  "batch_no",
  "expiry_date",
  "reason",
  "user_id"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Stock_Ledger_ledger_id" ON "Stock_Ledger" ("ledger_id");
CREATE INDEX IF NOT EXISTS "ix_Stock_Ledger_product_id" ON "Stock_Ledger" ("product_id");
CREATE INDEX IF NOT EXISTS "ix_Stock_Ledger_user_id" ON "Stock_Ledger" ("user_id");

CREATE TABLE IF NOT EXISTS "Suppliers" (
  "supplier_id",
  "name",
  "mobile",
  "email",
  "gstin",
  "address",
  "city",
  "state_code",
  "opening_balance",
  "current_balance",
  "total_purchases",
  "is_active",
  "created_at",
  "updated_at",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Suppliers_supplier_id" ON "Suppliers" ("supplier_id");
CREATE INDEX IF NOT EXISTS "ix_Suppliers_mobile" ON "Suppliers" ("mobile");
CREATE INDEX IF NOT EXISTS "ix_Suppliers_email" ON "Suppliers" ("email");
CREATE INDEX IF NOT EXISTS "ix_Suppliers_created_at" ON "Suppliers" ("created_at");

CREATE TABLE IF NOT EXISTS "Customers_Khata" (
  "customer_id",
  "name",
  "mobile",
  "email",
  "gstin",
  "address",
  "state_code",
  "credit_limit",
  "balance_due",
  "loyalty_points",
  "total_business",
  "last_bill_at",
  "is_active",
  "created_at",
  "updated_at",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Customers_Khata_customer_id" ON "Customers_Khata" ("customer_id");
CREATE INDEX IF NOT EXISTS "ix_Customers_Khata_mobile" ON "Customers_Khata" ("mobile");
CREATE INDEX IF NOT EXISTS "ix_Customers_Khata_email" ON "Customers_Khata" ("email");
CREATE INDEX IF NOT EXISTS "ix_Customers_Khata_created_at" ON "Customers_Khata" ("created_at");

CREATE TABLE IF NOT EXISTS "Party_Payments" (
  "payment_id",
  "at",
  "party_type",
  "party_id",
  "party_name",
  "party_mobile",
  "direction",
  "amount",
  "mode",
  "ref_no",
  "balance_before",
  "balance_after",
  "bill_id",
  "received_by",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Party_Payments_payment_id" ON "Party_Payments" ("payment_id");
CREATE INDEX IF NOT EXISTS "ix_Party_Payments_bill_id" ON "Party_Payments" ("bill_id");

CREATE TABLE IF NOT EXISTS "Product_Photos" (
  "product_id",
  "hash",
  "mime",
  "bytes",
  "data",
  "updated_at",
  "updated_by"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Product_Photos_product_id" ON "Product_Photos" ("product_id");

CREATE TABLE IF NOT EXISTS "Retail_Bills" (
  "bill_id",
  "invoice_no",
  "fy_code",
  "source",
  "bill_date",
  "bill_time",
  "customer_id",
  "customer_name",
  "customer_mobile",
  "customer_gstin",
  "place_of_supply",
  "is_interstate",
  "items_count",
  "gross_amount",
  "item_discount_total",
  "bill_discount_type",
  "bill_discount_value",
  "bill_discount_amount",
  "taxable_amount",
  "cgst_amount",
  "sgst_amount",
  "igst_amount",
  "cess_amount",
  "service_charge_amount",
  "packaging_charge",
  "tip_amount",
  "round_off",
  "net_amount",
  "paid_cash",
  "paid_upi",
  "paid_card",
  "paid_credit",
  "change_returned",
  "payment_status",
  "bill_status",
  "void_reason",
  "order_id",
  "order_type",
  "order_token",
  "delivery_charge",
  "delivery_address",
  "delivery_rider",
  "table_name",
  "waiter_user_id",
  "ticket_id",
  "shift_id",
  "counter_id",
  "user_id",
  "user_name",
  "idempotency_key",
  "created_at",
  "updated_at",
  "notes",
  "returned_amount"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Retail_Bills_bill_id" ON "Retail_Bills" ("bill_id");
CREATE INDEX IF NOT EXISTS "ix_Retail_Bills_invoice_no" ON "Retail_Bills" ("invoice_no");
CREATE INDEX IF NOT EXISTS "ix_Retail_Bills_bill_date" ON "Retail_Bills" ("bill_date");
CREATE INDEX IF NOT EXISTS "ix_Retail_Bills_customer_id" ON "Retail_Bills" ("customer_id");
CREATE INDEX IF NOT EXISTS "ix_Retail_Bills_order_id" ON "Retail_Bills" ("order_id");
CREATE INDEX IF NOT EXISTS "ix_Retail_Bills_ticket_id" ON "Retail_Bills" ("ticket_id");
CREATE INDEX IF NOT EXISTS "ix_Retail_Bills_user_id" ON "Retail_Bills" ("user_id");
CREATE INDEX IF NOT EXISTS "ix_Retail_Bills_idempotency_key" ON "Retail_Bills" ("idempotency_key");
CREATE INDEX IF NOT EXISTS "ix_Retail_Bills_created_at" ON "Retail_Bills" ("created_at");

CREATE TABLE IF NOT EXISTS "Bill_Items" (
  "row_id",
  "bill_id",
  "line_no",
  "source",
  "product_id",
  "sku",
  "name",
  "hsn_code",
  "unit",
  "qty",
  "mrp",
  "rate",
  "tax_inclusive",
  "gst_rate",
  "cess_rate",
  "discount_type",
  "discount_value",
  "discount_amount",
  "taxable_value",
  "cgst_amount",
  "sgst_amount",
  "igst_amount",
  "cess_amount",
  "line_total",
  "variant",
  "addons_json",
  "item_note",
  "station",
  "batch_no",
  "expiry_date",
  "returned_qty"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Bill_Items_row_id" ON "Bill_Items" ("row_id");
CREATE INDEX IF NOT EXISTS "ix_Bill_Items_bill_id" ON "Bill_Items" ("bill_id");
CREATE INDEX IF NOT EXISTS "ix_Bill_Items_product_id" ON "Bill_Items" ("product_id");

CREATE TABLE IF NOT EXISTS "Sales_Returns" (
  "return_id",
  "credit_note_no",
  "return_date",
  "bill_id",
  "invoice_no",
  "customer_id",
  "customer_name",
  "items_json",
  "taxable_amount",
  "cgst_amount",
  "sgst_amount",
  "igst_amount",
  "net_amount",
  "refund_mode",
  "restock",
  "reason",
  "user_id",
  "created_at",
  "idempotency_key",
  "user_name",
  "shift_id",
  "source",
  "round_off",
  "approved_by"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Sales_Returns_return_id" ON "Sales_Returns" ("return_id");
CREATE INDEX IF NOT EXISTS "ix_Sales_Returns_bill_id" ON "Sales_Returns" ("bill_id");
CREATE INDEX IF NOT EXISTS "ix_Sales_Returns_invoice_no" ON "Sales_Returns" ("invoice_no");
CREATE INDEX IF NOT EXISTS "ix_Sales_Returns_customer_id" ON "Sales_Returns" ("customer_id");
CREATE INDEX IF NOT EXISTS "ix_Sales_Returns_user_id" ON "Sales_Returns" ("user_id");
CREATE INDEX IF NOT EXISTS "ix_Sales_Returns_created_at" ON "Sales_Returns" ("created_at");
CREATE INDEX IF NOT EXISTS "ix_Sales_Returns_idempotency_key" ON "Sales_Returns" ("idempotency_key");

CREATE TABLE IF NOT EXISTS "Dining_Sections_Tables" (
  "table_id",
  "section_name",
  "table_name",
  "capacity",
  "status",
  "current_order_id",
  "current_kot_count",
  "guest_count",
  "waiter_user_id",
  "occupied_since",
  "merged_into",
  "is_active",
  "sort_order",
  "notes",
  "part_of"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Dining_Sections_Tables_table_id" ON "Dining_Sections_Tables" ("table_id");
CREATE INDEX IF NOT EXISTS "ix_Dining_Sections_Tables_status" ON "Dining_Sections_Tables" ("status");

CREATE TABLE IF NOT EXISTS "Menu_Items" (
  "item_id",
  "product_id",
  "code",
  "name",
  "category",
  "food_type",
  "variants_json",
  "addons_json",
  "combo_json",
  "price",
  "price_takeaway",
  "price_delivery",
  "available_in",
  "gst_rate",
  "hsn_code",
  "station",
  "prep_minutes",
  "is_sold_out",
  "is_active",
  "description",
  "sort_order",
  "created_at",
  "updated_at"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Menu_Items_item_id" ON "Menu_Items" ("item_id");
CREATE INDEX IF NOT EXISTS "ix_Menu_Items_product_id" ON "Menu_Items" ("product_id");
CREATE INDEX IF NOT EXISTS "ix_Menu_Items_created_at" ON "Menu_Items" ("created_at");

CREATE TABLE IF NOT EXISTS "KOT_Orders" (
  "order_id",
  "kot_id",
  "kot_no",
  "kot_round",
  "order_type",
  "table_id",
  "table_name",
  "section_name",
  "waiter_user_id",
  "waiter_name",
  "station",
  "items_json",
  "status",
  "placed_at",
  "preparing_at",
  "ready_at",
  "served_at",
  "cancelled_at",
  "cancel_reason",
  "approved_by",
  "guest_count",
  "customer_name",
  "customer_mobile",
  "bill_id",
  "order_token",
  "delivery_address",
  "delivery_rider",
  "delivery_mobile",
  "idempotency_key",
  "notes",
  "printed_at",
  "cancel_printed_at",
  "out_at",
  "delivered_at"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_KOT_Orders_order_id" ON "KOT_Orders" ("order_id");
CREATE INDEX IF NOT EXISTS "ix_KOT_Orders_kot_id" ON "KOT_Orders" ("kot_id");
CREATE INDEX IF NOT EXISTS "ix_KOT_Orders_table_id" ON "KOT_Orders" ("table_id");
CREATE INDEX IF NOT EXISTS "ix_KOT_Orders_status" ON "KOT_Orders" ("status");
CREATE INDEX IF NOT EXISTS "ix_KOT_Orders_bill_id" ON "KOT_Orders" ("bill_id");
CREATE INDEX IF NOT EXISTS "ix_KOT_Orders_idempotency_key" ON "KOT_Orders" ("idempotency_key");

CREATE TABLE IF NOT EXISTS "Parking_Rates" (
  "rate_id",
  "category_code",
  "category_name",
  "rate_type",
  "flat_rate",
  "base_hours",
  "base_rate",
  "extra_per_hour",
  "daily_max_cap",
  "grace_minutes",
  "overnight_penalty",
  "night_from",
  "night_to",
  "lost_ticket_fine",
  "weekly_pass_rate",
  "monthly_pass_rate",
  "total_slots",
  "slot_prefix",
  "is_active",
  "updated_at"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Parking_Rates_rate_id" ON "Parking_Rates" ("rate_id");

CREATE TABLE IF NOT EXISTS "Parking_Passes" (
  "pass_id",
  "pass_no",
  "category_code",
  "vehicle_no",
  "holder_name",
  "mobile",
  "pass_type",
  "start_date",
  "end_date",
  "amount",
  "payment_mode",
  "status",
  "issued_by",
  "created_at",
  "renewed_at",
  "reminder_sent_at",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Parking_Passes_pass_id" ON "Parking_Passes" ("pass_id");
CREATE INDEX IF NOT EXISTS "ix_Parking_Passes_mobile" ON "Parking_Passes" ("mobile");
CREATE INDEX IF NOT EXISTS "ix_Parking_Passes_status" ON "Parking_Passes" ("status");
CREATE INDEX IF NOT EXISTS "ix_Parking_Passes_created_at" ON "Parking_Passes" ("created_at");

CREATE TABLE IF NOT EXISTS "Parking_Tickets" (
  "ticket_id",
  "ticket_no",
  "qr_payload",
  "category_code",
  "vehicle_no",
  "mobile",
  "slot_no",
  "entry_at",
  "exit_at",
  "duration_minutes",
  "chargeable_hours",
  "pass_id",
  "base_fare",
  "extra_fare",
  "overnight_penalty",
  "lost_ticket_fine",
  "discount",
  "total_fare",
  "payment_mode",
  "status",
  "is_overstay",
  "entry_user_id",
  "exit_user_id",
  "shift_id",
  "bill_id",
  "idempotency_key",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Parking_Tickets_ticket_id" ON "Parking_Tickets" ("ticket_id");
CREATE INDEX IF NOT EXISTS "ix_Parking_Tickets_mobile" ON "Parking_Tickets" ("mobile");
CREATE INDEX IF NOT EXISTS "ix_Parking_Tickets_status" ON "Parking_Tickets" ("status");
CREATE INDEX IF NOT EXISTS "ix_Parking_Tickets_bill_id" ON "Parking_Tickets" ("bill_id");
CREATE INDEX IF NOT EXISTS "ix_Parking_Tickets_idempotency_key" ON "Parking_Tickets" ("idempotency_key");

CREATE TABLE IF NOT EXISTS "Bus_Routes" (
  "route_id",
  "route_code",
  "route_name",
  "from_stop",
  "to_stop",
  "distance_km",
  "duration_minutes",
  "is_active",
  "created_at",
  "updated_at",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Bus_Routes_route_id" ON "Bus_Routes" ("route_id");
CREATE INDEX IF NOT EXISTS "ix_Bus_Routes_created_at" ON "Bus_Routes" ("created_at");

CREATE TABLE IF NOT EXISTS "Bus_Route_Stops" (
  "stop_id",
  "route_id",
  "seq",
  "stop_name",
  "stage_no",
  "km_from_start",
  "minutes_from_start",
  "is_active"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Bus_Route_Stops_stop_id" ON "Bus_Route_Stops" ("stop_id");

CREATE TABLE IF NOT EXISTS "Bus_Fares" (
  "fare_id",
  "route_id",
  "from_stage",
  "to_stage",
  "fare_type",
  "amount",
  "is_active",
  "updated_at"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Bus_Fares_fare_id" ON "Bus_Fares" ("fare_id");

CREATE TABLE IF NOT EXISTS "Buses" (
  "bus_id",
  "bus_code",
  "reg_no",
  "bus_type",
  "seat_rows",
  "seat_layout",
  "total_seats",
  "has_upper_deck",
  "driver_name",
  "driver_mobile",
  "conductor_name",
  "conductor_mobile",
  "is_active",
  "created_at",
  "updated_at",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Buses_bus_id" ON "Buses" ("bus_id");
CREATE INDEX IF NOT EXISTS "ix_Buses_created_at" ON "Buses" ("created_at");

CREATE TABLE IF NOT EXISTS "Bus_Trips" (
  "trip_id",
  "trip_no",
  "route_id",
  "route_name",
  "bus_id",
  "bus_reg_no",
  "service_date",
  "depart_at",
  "arrive_at",
  "driver_user_id",
  "driver_name",
  "conductor_user_id",
  "conductor_name",
  "status",
  "opening_km",
  "closing_km",
  "seats_total",
  "seats_sold",
  "passengers",
  "collection_total",
  "started_at",
  "closed_at",
  "created_at",
  "updated_at",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Bus_Trips_trip_id" ON "Bus_Trips" ("trip_id");
CREATE INDEX IF NOT EXISTS "ix_Bus_Trips_status" ON "Bus_Trips" ("status");
CREATE INDEX IF NOT EXISTS "ix_Bus_Trips_created_at" ON "Bus_Trips" ("created_at");

CREATE TABLE IF NOT EXISTS "Bus_Tickets" (
  "ticket_id",
  "ticket_no",
  "trip_id",
  "route_id",
  "bus_id",
  "service_date",
  "source",
  "from_stop",
  "from_stage",
  "to_stop",
  "to_stage",
  "passenger_name",
  "mobile",
  "adults",
  "children",
  "seniors",
  "students",
  "luggage_units",
  "seat_nos",
  "fare_breakup_json",
  "fare_total",
  "luggage_fare",
  "discount",
  "total_fare",
  "payment_mode",
  "status",
  "issued_by",
  "issued_by_name",
  "issued_at",
  "cancelled_at",
  "cancelled_by",
  "refund_amount",
  "shift_id",
  "bill_id",
  "idempotency_key",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Bus_Tickets_ticket_id" ON "Bus_Tickets" ("ticket_id");
CREATE INDEX IF NOT EXISTS "ix_Bus_Tickets_mobile" ON "Bus_Tickets" ("mobile");
CREATE INDEX IF NOT EXISTS "ix_Bus_Tickets_status" ON "Bus_Tickets" ("status");
CREATE INDEX IF NOT EXISTS "ix_Bus_Tickets_bill_id" ON "Bus_Tickets" ("bill_id");
CREATE INDEX IF NOT EXISTS "ix_Bus_Tickets_idempotency_key" ON "Bus_Tickets" ("idempotency_key");

CREATE TABLE IF NOT EXISTS "Shift_Expenses_ZReport" (
  "entry_id",
  "entry_type",
  "shift_id",
  "shift_date",
  "counter_id",
  "user_id",
  "user_name",
  "opening_cash",
  "cash_sales",
  "upi_sales",
  "card_sales",
  "credit_sales",
  "total_sales",
  "bills_count",
  "void_count",
  "discount_total",
  "expense_total",
  "expected_cash",
  "physical_cash",
  "variance",
  "expense_head",
  "expense_amount",
  "expense_note",
  "opened_at",
  "closed_at",
  "status",
  "notes"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Shift_Expenses_ZReport_entry_id" ON "Shift_Expenses_ZReport" ("entry_id");
CREATE INDEX IF NOT EXISTS "ix_Shift_Expenses_ZReport_user_id" ON "Shift_Expenses_ZReport" ("user_id");
CREATE INDEX IF NOT EXISTS "ix_Shift_Expenses_ZReport_status" ON "Shift_Expenses_ZReport" ("status");

CREATE TABLE IF NOT EXISTS "WhatsApp_Logs" (
  "log_id",
  "at",
  "mode",
  "template_code",
  "to_mobile",
  "payload_json",
  "status",
  "provider_message_id",
  "error_text",
  "retry_count",
  "next_retry_at",
  "credits_used",
  "ref_type",
  "ref_id",
  "user_id"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_WhatsApp_Logs_log_id" ON "WhatsApp_Logs" ("log_id");
CREATE INDEX IF NOT EXISTS "ix_WhatsApp_Logs_status" ON "WhatsApp_Logs" ("status");
CREATE INDEX IF NOT EXISTS "ix_WhatsApp_Logs_user_id" ON "WhatsApp_Logs" ("user_id");

CREATE TABLE IF NOT EXISTS "Audit_Logs" (
  "log_id",
  "at",
  "user_id",
  "user_name",
  "role",
  "module",
  "action",
  "entity",
  "entity_id",
  "old_value",
  "new_value",
  "reason",
  "client_hint"
);
CREATE UNIQUE INDEX IF NOT EXISTS "ux_Audit_Logs_log_id" ON "Audit_Logs" ("log_id");
CREATE INDEX IF NOT EXISTS "ix_Audit_Logs_user_id" ON "Audit_Logs" ("user_id");
