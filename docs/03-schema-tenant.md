# PER-TENANT SHEET — column-by-column schema

**One spreadsheet per business.** Created automatically at signup, immediately moved into the
private Drive folder `SAAS_DB_FOLDER_ID`, never shared with "Anyone with the link".
The sheet ID is stored only in `Master_Tenants.tenant_sheet_id` and is resolved **server-side
from the session token** — the frontend never sends it and is never believed if it does.

Column order below is authoritative and mirrored exactly by `TENANT_SCHEMA` in `Code_Config.gs`.
Money is stored as a plain number in rupees with 2 decimals. All timestamps are IST ISO strings
written from the Apps Script server clock.

---

## 1. `Tenant_Settings` — key/value configuration & counters

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `setting_key` | TEXT | PK, dotted namespace |
| 2 | `setting_value` | ANY | |
| 3 | `value_type` | ENUM | `TEXT` \| `NUMBER` \| `BOOL` \| `JSON` |
| 4 | `updated_at` | ISO | |
| 5 | `updated_by` | TEXT | |

Seeded keys (defaults in brackets):

`biz.name`, `biz.legal_name`, `biz.gstin`, `biz.state_code`, `biz.state_name`, `biz.address`,
`biz.city`, `biz.pincode`, `biz.mobile`, `biz.email`, `biz.logo_url`, `biz.fssai_no`,
`invoice.prefix` [`INV`], `invoice.fy_reset` [`true`], `invoice.terms`,
`tax.inclusive_default` [`false`], `tax.default_gst_rate` [`5`], `tax.round_off` [`true`],
`tax.cess_enabled` [`false`],
`pos.counter_id` [`C1`], `pos.allow_negative_stock` [`false`], `pos.max_discount_pct` [`10`],
`pos.discount_needs_pin_above` [`10`], `pos.print_size` [`80MM`],
`dining.service_charge_pct` [`0`], `dining.service_charge_enabled` [`false`],
`dining.packaging_charge` [`0`], `dining.kot_prefix` [`KOT`], `dining.stations` [JSON],
`parking.gst_rate` [`18`], `parking.ticket_prefix` [`PK`], `parking.lost_ticket_fine` [`200`],
`parking.overstay_hours` [`12`],
`wa.mode` [`LINK`], `wa.owner_mobile`, `wa.daily_limit` [`200`],
`counter.invoice.<FY>`, `counter.kot.<yyyyMMdd>`, `counter.ticket.<yyyyMMdd>`,
`counter.creditnote.<FY>`, `counter.pass`, `counter.shift`

---

## 2. `Products_Inventory`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `product_id` | TEXT | PK, `PRD-` + 10 hex |
| 2 | `sku` | TEXT | Unique per tenant, human code |
| 3 | `barcode` | TEXT | EAN/UPC scanned by the USB/BT scanner |
| 4 | `name` | TEXT | |
| 5 | `category` | TEXT | |
| 6 | `brand` | TEXT | |
| 7 | `unit` | ENUM | `pcs` \| `kg` \| `gm` \| `ltr` \| `ml` \| `box` \| `pkt` \| `dozen` |
| 8 | `hsn_code` | TEXT | HSN/SAC |
| 9 | `gst_rate` | NUMBER | 0 / 5 / 12 / 18 / 28 |
| 10 | `cess_rate` | NUMBER | Default 0 |
| 11 | `mrp` | NUMBER | |
| 12 | `purchase_price` | NUMBER | Last purchase rate, drives margin reports |
| 13 | `selling_price` | NUMBER | |
| 14 | `tax_inclusive` | BOOL | `TRUE` = `selling_price` already contains GST |
| 15 | `opening_stock` | NUMBER | |
| 16 | `current_stock` | NUMBER | Maintained by `Stock_Ledger` writes |
| 17 | `low_stock_alert` | NUMBER | Threshold for the dashboard alert |
| 18 | `batch_no` | TEXT | Optional |
| 19 | `expiry_date` | DATE | Optional, `yyyy-MM-dd` |
| 20 | `supplier_id` | TEXT | FK → `Suppliers` |
| 21 | `is_active` | BOOL | |
| 22 | `created_at` | ISO | |
| 23 | `updated_at` | ISO | |
| 24 | `notes` | TEXT | |

## 3. `Stock_Ledger` — append-only stock movement

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `ledger_id` | TEXT | PK |
| 2 | `at` | ISO | |
| 3 | `product_id` | TEXT | FK |
| 4 | `sku` | TEXT | Denormalised |
| 5 | `type` | ENUM | `OPENING` \| `PURCHASE` \| `SALE` \| `RETURN_IN` \| `RETURN_OUT` \| `ADJUST` \| `DAMAGE` |
| 6 | `qty_in` | NUMBER | |
| 7 | `qty_out` | NUMBER | |
| 8 | `balance_after` | NUMBER | Stock snapshot after this movement |
| 9 | `rate` | NUMBER | Purchase or sale rate |
| 10 | `ref_type` | ENUM | `BILL` \| `PURCHASE` \| `RETURN` \| `MANUAL` |
| 11 | `ref_id` | TEXT | Bill id / purchase id |
| 12 | `supplier_id` | TEXT | |
| 13 | `batch_no` | TEXT | |
| 14 | `expiry_date` | DATE | |
| 15 | `reason` | TEXT | **Mandatory** for `ADJUST` and `DAMAGE` |
| 16 | `user_id` | TEXT | |

## 4. `Suppliers`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `supplier_id` | TEXT | PK |
| 2 | `name` | TEXT | |
| 3 | `mobile` | TEXT | `+91…` |
| 4 | `email` | TEXT | |
| 5 | `gstin` | TEXT | |
| 6 | `address` | TEXT | |
| 7 | `city` | TEXT | |
| 8 | `state_code` | TEXT | Drives IGST vs CGST/SGST on purchases |
| 9 | `opening_balance` | NUMBER | Payable at onboarding |
| 10 | `current_balance` | NUMBER | Positive = you owe the supplier |
| 11 | `total_purchases` | NUMBER | Lifetime |
| 12 | `is_active` | BOOL | |
| 13 | `created_at` | ISO | |
| 14 | `updated_at` | ISO | |
| 15 | `notes` | TEXT | |

## 5. `Customers_Khata`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `customer_id` | TEXT | PK |
| 2 | `name` | TEXT | |
| 3 | `mobile` | TEXT | `+91…`, the POS quick-lookup key |
| 4 | `email` | TEXT | |
| 5 | `gstin` | TEXT | B2B invoices |
| 6 | `address` | TEXT | |
| 7 | `state_code` | TEXT | Place of supply → intra vs inter state |
| 8 | `credit_limit` | NUMBER | `0` = no credit allowed |
| 9 | `balance_due` | NUMBER | Khata outstanding |
| 10 | `loyalty_points` | NUMBER | |
| 11 | `total_business` | NUMBER | Lifetime net sales |
| 12 | `last_bill_at` | ISO | |
| 13 | `is_active` | BOOL | |
| 14 | `created_at` | ISO | |
| 15 | `updated_at` | ISO | |
| 16 | `notes` | TEXT | |

## 6. `Retail_Bills` — **unified bill ledger for Retail + Dining + Parking**

One table for every money document so GST reports, Z-reports and the dashboard never have to
union three sources. `source` tells them apart.

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `bill_id` | TEXT | PK, `BIL-` + 12 hex |
| 2 | `invoice_no` | TEXT | `INV/26-27/0001` — FY sequential, gapless, lock-guarded |
| 3 | `fy_code` | TEXT | `26-27` |
| 4 | `source` | ENUM | `RETAIL` \| `DINING` \| `PARKING` |
| 5 | `bill_date` | DATE | `yyyy-MM-dd` IST |
| 6 | `bill_time` | TIME | `HH:mm:ss` IST |
| 7 | `customer_id` | TEXT | |
| 8 | `customer_name` | TEXT | `Walk-in` default |
| 9 | `customer_mobile` | TEXT | |
| 10 | `customer_gstin` | TEXT | |
| 11 | `place_of_supply` | TEXT | State code |
| 12 | `is_interstate` | BOOL | Drives IGST vs CGST+SGST |
| 13 | `items_count` | NUMBER | |
| 14 | `gross_amount` | NUMBER | Sum of qty × rate before any discount |
| 15 | `item_discount_total` | NUMBER | |
| 16 | `bill_discount_type` | ENUM | `PCT` \| `FLAT` \| `NONE` |
| 17 | `bill_discount_value` | NUMBER | As entered |
| 18 | `bill_discount_amount` | NUMBER | Resolved rupees, distributed pro-rata across lines |
| 19 | `taxable_amount` | NUMBER | |
| 20 | `cgst_amount` | NUMBER | |
| 21 | `sgst_amount` | NUMBER | |
| 22 | `igst_amount` | NUMBER | |
| 23 | `cess_amount` | NUMBER | |
| 24 | `service_charge_amount` | NUMBER | Dining only |
| 25 | `packaging_charge` | NUMBER | Dining/parcel |
| 26 | `tip_amount` | NUMBER | Logged, excluded from taxable value |
| 27 | `round_off` | NUMBER | −0.49 … +0.50 |
| 28 | `net_amount` | NUMBER | Final payable |
| 29 | `paid_cash` | NUMBER | |
| 30 | `paid_upi` | NUMBER | |
| 31 | `paid_card` | NUMBER | |
| 32 | `paid_credit` | NUMBER | Goes to `Customers_Khata.balance_due` |
| 33 | `change_returned` | NUMBER | |
| 34 | `payment_status` | ENUM | `PAID` \| `PARTIAL` \| `CREDIT` |
| 35 | `bill_status` | ENUM | `COMPLETED` \| `HELD` \| `VOID` |
| 36 | `void_reason` | TEXT | Mandatory to void |
| 37 | `order_id` | TEXT | FK → `KOT_Orders.order_id` for dining |
| 38 | `table_name` | TEXT | Dining |
| 39 | `waiter_user_id` | TEXT | Dining, drives waiter sales summary |
| 40 | `ticket_id` | TEXT | FK → `Parking_Tickets.ticket_id` for parking |
| 41 | `shift_id` | TEXT | FK → `Shift_Expenses_ZReport` |
| 42 | `counter_id` | TEXT | |
| 43 | `user_id` | TEXT | Biller |
| 44 | `user_name` | TEXT | |
| 45 | `idempotency_key` | TEXT | Client UUID. Duplicate submit returns the original bill |
| 46 | `created_at` | ISO | |
| 47 | `updated_at` | ISO | |
| 48 | `notes` | TEXT | |

## 7. `Bill_Items`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `row_id` | TEXT | PK |
| 2 | `bill_id` | TEXT | FK |
| 3 | `line_no` | NUMBER | 1-based |
| 4 | `source` | ENUM | `RETAIL` \| `DINING` \| `PARKING` |
| 5 | `product_id` | TEXT | Product, menu item, or parking category |
| 6 | `sku` | TEXT | |
| 7 | `name` | TEXT | Snapshot — later renames never rewrite history |
| 8 | `hsn_code` | TEXT | |
| 9 | `unit` | TEXT | |
| 10 | `qty` | NUMBER | |
| 11 | `mrp` | NUMBER | |
| 12 | `rate` | NUMBER | Rate actually charged |
| 13 | `tax_inclusive` | BOOL | |
| 14 | `gst_rate` | NUMBER | |
| 15 | `cess_rate` | NUMBER | |
| 16 | `discount_type` | ENUM | `PCT` \| `FLAT` \| `NONE` |
| 17 | `discount_value` | NUMBER | |
| 18 | `discount_amount` | NUMBER | Line discount + pro-rata share of bill discount |
| 19 | `taxable_value` | NUMBER | |
| 20 | `cgst_amount` | NUMBER | |
| 21 | `sgst_amount` | NUMBER | |
| 22 | `igst_amount` | NUMBER | |
| 23 | `cess_amount` | NUMBER | |
| 24 | `line_total` | NUMBER | taxable + taxes |
| 25 | `variant` | TEXT | Dining: Half/Full/Regular/Large |
| 26 | `addons_json` | JSON | Dining: `[{"name":"Extra cheese","price":30}]` |
| 27 | `item_note` | TEXT | Jain / Less Spicy / No Onion |
| 28 | `station` | TEXT | Kitchen / Tandoor / Bar / Bakery |
| 29 | `batch_no` | TEXT | |
| 30 | `expiry_date` | DATE | |
| 31 | `returned_qty` | NUMBER | Incremented by sales returns |

## 8. `Sales_Returns` — credit notes

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `return_id` | TEXT | PK |
| 2 | `credit_note_no` | TEXT | `CRN/26-27/0001` |
| 3 | `return_date` | DATE | |
| 4 | `bill_id` | TEXT | FK |
| 5 | `invoice_no` | TEXT | |
| 6 | `customer_id` | TEXT | |
| 7 | `customer_name` | TEXT | |
| 8 | `items_json` | JSON | `[{product_id,name,qty,rate,gst_rate,taxable,cgst,sgst,igst,line_total}]` |
| 9 | `taxable_amount` | NUMBER | |
| 10 | `cgst_amount` | NUMBER | |
| 11 | `sgst_amount` | NUMBER | |
| 12 | `igst_amount` | NUMBER | |
| 13 | `net_amount` | NUMBER | |
| 14 | `refund_mode` | ENUM | `CASH` \| `UPI` \| `CARD` \| `KHATA_ADJUST` |
| 15 | `restock` | BOOL | `TRUE` → stock auto-restored via `RETURN_IN` |
| 16 | `reason` | TEXT | Mandatory |
| 17 | `user_id` | TEXT | |
| 18 | `created_at` | ISO | |
| 19 | `idempotency_key` | TEXT | |

## 9. `Dining_Sections_Tables`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `table_id` | TEXT | PK |
| 2 | `section_name` | TEXT | AC / Non-AC / Garden / Roof / Takeaway / Delivery |
| 3 | `table_name` | TEXT | `T1`, `G4` |
| 4 | `capacity` | NUMBER | |
| 5 | `status` | ENUM | `FREE` \| `OCCUPIED` \| `KOT_SENT` \| `BILL_REQUESTED` \| `CLEANING` |
| 6 | `current_order_id` | TEXT | Active dining order |
| 7 | `current_kot_count` | NUMBER | Rounds fired so far |
| 8 | `guest_count` | NUMBER | |
| 9 | `waiter_user_id` | TEXT | |
| 10 | `occupied_since` | ISO | Drives the "seated for 1h20m" badge |
| 11 | `merged_into` | TEXT | `table_id` of the master table when merged |
| 12 | `is_active` | BOOL | |
| 13 | `sort_order` | NUMBER | |
| 14 | `notes` | TEXT | |

## 10. `Menu_Items`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `item_id` | TEXT | PK |
| 2 | `code` | TEXT | Short code for keyboard entry |
| 3 | `name` | TEXT | |
| 4 | `category` | TEXT | Starters / Main Course / Breads / Beverages … |
| 5 | `food_type` | ENUM | `VEG` \| `NONVEG` \| `EGG` |
| 6 | `variants_json` | JSON | `[{"name":"Half","price":180},{"name":"Full","price":320}]` |
| 7 | `addons_json` | JSON | `[{"name":"Extra Cheese","price":30}]` |
| 8 | `combo_json` | JSON | `[{"item_id":"MNU-…","qty":1}]` |
| 9 | `price` | NUMBER | Base price when no variant chosen |
| 10 | `gst_rate` | NUMBER | Usually 5 |
| 11 | `hsn_code` | TEXT | Usually `996331` |
| 12 | `station` | ENUM | `KITCHEN` \| `TANDOOR` \| `BAR` \| `BAKERY` |
| 13 | `prep_minutes` | NUMBER | Shown on the KDS |
| 14 | `is_sold_out` | BOOL | Live toggle from the floor |
| 15 | `is_active` | BOOL | |
| 16 | `description` | TEXT | |
| 17 | `sort_order` | NUMBER | |
| 18 | `created_at` | ISO | |
| 19 | `updated_at` | ISO | |

## 11. `KOT_Orders`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `order_id` | TEXT | PK of the dining order (survives multiple KOT rounds) |
| 2 | `kot_id` | TEXT | PK of this KOT row |
| 3 | `kot_no` | TEXT | `KOT-0042`, resets daily |
| 4 | `kot_round` | NUMBER | 1 = first fire, 2+ = add-on KOT |
| 5 | `order_type` | ENUM | `DINE_IN` \| `TAKEAWAY` \| `DELIVERY` |
| 6 | `table_id` | TEXT | |
| 7 | `table_name` | TEXT | |
| 8 | `section_name` | TEXT | |
| 9 | `waiter_user_id` | TEXT | |
| 10 | `waiter_name` | TEXT | |
| 11 | `station` | ENUM | Station this ticket was routed to |
| 12 | `items_json` | JSON | `[{item_id,name,qty,variant,price,addons,note,food_type,station}]` |
| 13 | `status` | ENUM | `NEW` \| `PREPARING` \| `READY` \| `SERVED` \| `CANCELLED` |
| 14 | `placed_at` | ISO | |
| 15 | `preparing_at` | ISO | |
| 16 | `ready_at` | ISO | |
| 17 | `served_at` | ISO | |
| 18 | `cancelled_at` | ISO | |
| 19 | `cancel_reason` | TEXT | Mandatory |
| 20 | `approved_by` | TEXT | `user_id` whose manager PIN authorised the cancel |
| 21 | `guest_count` | NUMBER | |
| 22 | `customer_name` | TEXT | Takeaway/Delivery |
| 23 | `customer_mobile` | TEXT | |
| 24 | `bill_id` | TEXT | Set at settle time |
| 25 | `idempotency_key` | TEXT | |
| 26 | `notes` | TEXT | |

## 12. `Parking_Rates`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `rate_id` | TEXT | PK |
| 2 | `category_code` | ENUM | `2W` \| `3W` \| `4W` \| `SUV` \| `HEAVY` \| `EV` |
| 3 | `category_name` | TEXT | `2-Wheeler`, `SUV/Van`, `EV Slot` … |
| 4 | `rate_type` | ENUM | `FLAT` \| `HOURLY_SLAB` |
| 5 | `flat_rate` | NUMBER | Used when `rate_type = FLAT` |
| 6 | `base_hours` | NUMBER | e.g. first 2 hours |
| 7 | `base_rate` | NUMBER | Price of those base hours |
| 8 | `extra_per_hour` | NUMBER | Each hour beyond `base_hours`, rounded up |
| 9 | `daily_max_cap` | NUMBER | Per 24 h ceiling, `0` = no cap |
| 10 | `grace_minutes` | NUMBER | Free exit window, e.g. 10 |
| 11 | `overnight_penalty` | NUMBER | Added once per night crossed |
| 12 | `night_from` | TIME | `22:00` |
| 13 | `night_to` | TIME | `06:00` |
| 14 | `lost_ticket_fine` | NUMBER | |
| 15 | `weekly_pass_rate` | NUMBER | |
| 16 | `monthly_pass_rate` | NUMBER | |
| 17 | `total_slots` | NUMBER | Drives the live occupancy grid |
| 18 | `slot_prefix` | TEXT | `A` → slots `A-01 … A-40` |
| 19 | `is_active` | BOOL | |
| 20 | `updated_at` | ISO | |

## 13. `Parking_Passes`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `pass_id` | TEXT | PK |
| 2 | `pass_no` | TEXT | `PASS-0017` |
| 3 | `category_code` | TEXT | FK |
| 4 | `vehicle_no` | TEXT | Normalised uppercase, no spaces |
| 5 | `holder_name` | TEXT | |
| 6 | `mobile` | TEXT | |
| 7 | `pass_type` | ENUM | `WEEKLY` \| `MONTHLY` |
| 8 | `start_date` | DATE | |
| 9 | `end_date` | DATE | Inclusive |
| 10 | `amount` | NUMBER | |
| 11 | `payment_mode` | ENUM | `CASH` \| `UPI` \| `CARD` |
| 12 | `status` | ENUM | `ACTIVE` \| `EXPIRED` \| `CANCELLED` |
| 13 | `issued_by` | TEXT | |
| 14 | `created_at` | ISO | |
| 15 | `renewed_at` | ISO | |
| 16 | `reminder_sent_at` | ISO | Blocks duplicate expiry reminders |
| 17 | `notes` | TEXT | |

## 14. `Parking_Tickets`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `ticket_id` | TEXT | PK |
| 2 | `ticket_no` | TEXT | `PK-20261222-0031`, resets daily |
| 3 | `qr_payload` | TEXT | Encoded into the QR on the 58 mm slip |
| 4 | `category_code` | TEXT | FK |
| 5 | `vehicle_no` | TEXT | Validated `HP12AB1234` / BH-series |
| 6 | `mobile` | TEXT | Optional |
| 7 | `slot_no` | TEXT | Auto-allocated, e.g. `A-07` |
| 8 | `entry_at` | ISO | Server clock |
| 9 | `exit_at` | ISO | |
| 10 | `duration_minutes` | NUMBER | Server-computed |
| 11 | `chargeable_hours` | NUMBER | Rounded up after grace |
| 12 | `pass_id` | TEXT | Non-empty ⇒ fare 0 |
| 13 | `base_fare` | NUMBER | |
| 14 | `extra_fare` | NUMBER | |
| 15 | `overnight_penalty` | NUMBER | |
| 16 | `lost_ticket_fine` | NUMBER | |
| 17 | `discount` | NUMBER | |
| 18 | `total_fare` | NUMBER | Incl. GST per `parking.gst_rate` |
| 19 | `payment_mode` | ENUM | `CASH` \| `UPI` \| `CARD` \| `FASTAG` \| `PASS` |
| 20 | `status` | ENUM | `PARKED` \| `EXITED` \| `LOST` \| `CANCELLED` |
| 21 | `is_overstay` | BOOL | `TRUE` beyond `parking.overstay_hours` |
| 22 | `entry_user_id` | TEXT | |
| 23 | `exit_user_id` | TEXT | |
| 24 | `shift_id` | TEXT | |
| 25 | `bill_id` | TEXT | FK → `Retail_Bills` with `source = PARKING` |
| 26 | `idempotency_key` | TEXT | |
| 27 | `notes` | TEXT | |

## 15. `Shift_Expenses_ZReport`

One tab carries shift open/close rows **and** petty-cash rows; `entry_type` separates them.

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `entry_id` | TEXT | PK |
| 2 | `entry_type` | ENUM | `SHIFT_OPEN` \| `EXPENSE` \| `PAYOUT` \| `SHIFT_CLOSE` |
| 3 | `shift_id` | TEXT | Groups all rows of one shift |
| 4 | `shift_date` | DATE | |
| 5 | `counter_id` | TEXT | |
| 6 | `user_id` | TEXT | |
| 7 | `user_name` | TEXT | |
| 8 | `opening_cash` | NUMBER | `SHIFT_OPEN` |
| 9 | `cash_sales` | NUMBER | `SHIFT_CLOSE`, server-computed |
| 10 | `upi_sales` | NUMBER | |
| 11 | `card_sales` | NUMBER | |
| 12 | `credit_sales` | NUMBER | |
| 13 | `total_sales` | NUMBER | |
| 14 | `bills_count` | NUMBER | |
| 15 | `void_count` | NUMBER | Leakage signal |
| 16 | `discount_total` | NUMBER | Leakage signal |
| 17 | `expense_total` | NUMBER | Sum of `EXPENSE` + `PAYOUT` rows |
| 18 | `expected_cash` | NUMBER | `opening + cash_sales − expenses` |
| 19 | `physical_cash` | NUMBER | Counted by the cashier |
| 20 | `variance` | NUMBER | `physical − expected`; non-zero is flagged |
| 21 | `expense_head` | TEXT | `EXPENSE`/`PAYOUT` rows: Tea, Diesel, Vendor payout … |
| 22 | `expense_amount` | NUMBER | |
| 23 | `expense_note` | TEXT | |
| 24 | `opened_at` | ISO | |
| 25 | `closed_at` | ISO | |
| 26 | `status` | ENUM | `OPEN` \| `CLOSED` |
| 27 | `notes` | TEXT | |

## 16. `WhatsApp_Logs`

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `log_id` | TEXT | PK |
| 2 | `at` | ISO | |
| 3 | `mode` | ENUM | `LINK` \| `CLOUD_API` |
| 4 | `template_code` | ENUM | `bill_receipt` \| `parking_ticket` \| `payment_reminder` \| `trial_expiry_alert` \| `daily_owner_summary` \| `pass_expiry_alert` |
| 5 | `to_mobile` | TEXT | `+91…` |
| 6 | `payload_json` | JSON | Template variables actually sent |
| 7 | `status` | ENUM | `QUEUED` \| `SENT` \| `FAILED` \| `SKIPPED` |
| 8 | `provider_message_id` | TEXT | Meta `wamid…` |
| 9 | `error_text` | TEXT | |
| 10 | `retry_count` | NUMBER | Max 3, then `FAILED` permanently |
| 11 | `next_retry_at` | ISO | |
| 12 | `credits_used` | NUMBER | 1 per Cloud API send, 0 for links |
| 13 | `ref_type` | ENUM | `BILL` \| `TICKET` \| `KHATA` \| `PASS` \| `SYSTEM` |
| 14 | `ref_id` | TEXT | |
| 15 | `user_id` | TEXT | |

## 17. `Audit_Logs` (tenant-level)

| # | Column | Type | Notes |
|---|---|---|---|
| 1 | `log_id` | TEXT | PK |
| 2 | `at` | ISO | |
| 3 | `user_id` | TEXT | |
| 4 | `user_name` | TEXT | |
| 5 | `role` | ENUM | |
| 6 | `module` | ENUM | `AUTH` \| `RETAIL` \| `DINING` \| `PARKING` \| `INVENTORY` \| `SHIFT` \| `SETTINGS` \| `STAFF` \| `WHATSAPP` |
| 7 | `action` | TEXT | `BILL_VOID`, `KOT_CANCEL`, `PRICE_OVERRIDE`, `DISCOUNT_ABOVE_LIMIT`, `STOCK_ADJUST`, `ROLE_CHANGE`, `LOGIN_FAILED`, `SUPPORT_VIEW` … |
| 8 | `entity` | TEXT | |
| 9 | `entity_id` | TEXT | |
| 10 | `old_value` | TEXT | Truncated to 1000 chars |
| 11 | `new_value` | TEXT | Truncated to 1000 chars |
| 12 | `reason` | TEXT | Mandatory for voids, cancels, adjustments, overrides |
| 13 | `client_hint` | TEXT | |
