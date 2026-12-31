/*******************************************************************************
 * TX360 — Code_Config.gs
 * -----------------------------------------------------------------------------
 * Layer 0 of the backend. Nothing in this file talks to a module; every other
 * file talks THROUGH this one.
 *
 * Contains:
 *   1.  App constants, response codes, RBAC roles, GST state codes
 *   2.  MASTER_SCHEMA + TENANT_SCHEMA (authoritative column order)
 *   3.  Script Property accessors (the only place secrets are read)
 *   4.  Generic utilities: ids, IST clock, money, mobile, vehicle, sanitize, hash
 *   5.  GST / billing calculation engine
 *   6.  Repo_() repository layer  -> Repo_Master(), Repo_Tenant()
 *       Every Google Sheets read/write in the whole product goes through here.
 *       Swap this one function for a Postgres client and nothing else changes.
 *   7.  CacheService + LockService helpers
 *   8.  Uniform JSON envelope, doGet/doPost, router, rate limiter, RBAC table
 *
 * SECURITY RULES ENFORCED HERE
 *   - tenant_id / tenant_sheet_id / role coming from the client are IGNORED.
 *     They are always re-derived server-side from the session token.
 *   - Every string written to a cell passes sanitizeCell_() (formula injection).
 *   - No secret is ever hardcoded; all live in PropertiesService.
 ******************************************************************************/

/* =============================================================================
 * 1. APP CONSTANTS
 * ========================================================================== */

var APP = {
  NAME: 'TX360',
  /* Where the app is opened. Letters to a shop link here. */
  APP_URL: 'https://tx360.thermoxsolutions.in/',
  VERSION: '1.0.0',
  TZ: 'Asia/Kolkata',
  LOCALE: 'en-IN',
  CURRENCY: '\u20B9',

  TRIAL_DAYS: 7,
  /* A shop counter is signed in once and used all day, every day. At
     twelve hours it asked for a password again every single evening,
     usually mid-rush. The session also moves forward while it is being
     used, so this is the limit on a session left completely alone. */
  SESSION_HOURS: 24 * 14,
  SUPPORT_SESSION_MINUTES: 30,

  OTP_LENGTH: 6,
  OTP_TTL_MINUTES: 10,
  OTP_MAX_ATTEMPTS: 3,
  OTP_RESEND_COOLDOWN_SEC: 60,
  DAILY_SIGNUP_CAP: 60,          // keeps free Gmail quota (~100/day) safe
  DAILY_MAIL_CAP: 90,

  PASSWORD_ITERATIONS: 600,
  PASSWORD_MIN_LENGTH: 8,
  /* Five tries and a quarter of an hour locked out is a rule written for
     an attacker and paid for by a shopkeeper who has two passwords in
     mind and is trying both. The point of a lockout is to make guessing
     slow, and three minutes does that: a machine gets nowhere, a person
     gets another go before the queue grows. */
  MAX_FAILED_LOGIN: 8,
  LOCKOUT_MINUTES: 3,

  LOCK_WAIT_MS: 25000,
  MAX_BATCH_CALLS: 12,

  /* Module pricing ke default niyam. Super Admin inhe console se badal
     sakta hai; tab ye PRICING_RULES script property mein chale jaate hain. */
  PRICING_DEFAULTS: {
    currency: 'INR',
    gst_pct: 18,
    yearly_months_charged: 10,
    bundle_discounts: [
      { min_modules: 2, pct: 10 },
      { min_modules: 3, pct: 15 },
      { min_modules: 4, pct: 20 }
    ]
  },
  RATE_LIMIT_WINDOW_SEC: 60,
  RATE_LIMIT_MAX_CALLS: 120,
  /* The demo on the website takes a mobile number from anybody at all. A
     whole town can share one address on mobile data, so the hourly limit
     is not tight; the daily ones keep a prankster from filling the list
     or using up the mail that sign-up codes go out on. */
  LEADS_PER_CALLER_HOUR: 25,
  LEADS_PER_DAY: 400,
  LEAD_MAILS_PER_DAY: 40,

  CACHE_TTL: {
    SESSION: 1500,               // 25 min, always re-validated against expiry
    SETTINGS: 600,
    CATALOG: 600,                // products / menu / parking rates
    TENANT: 300,
    SHORT: 120
  },

  MAX_PAGE_SIZE: 500,
  DEFAULT_PAGE_SIZE: 100,
  AUDIT_VALUE_MAX: 1000,

  WA_MAX_RETRY: 3,
  WA_GRAPH_VERSION: 'v21.0'
};

/* Uniform response codes. The frontend only ever sees these nine. */
var CODE = {
  OK: 'OK',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  TRIAL_EXPIRED: 'TRIAL_EXPIRED',
  SUSPENDED: 'SUSPENDED',
  RATE_LIMITED: 'RATE_LIMITED',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  SERVER_ERROR: 'SERVER_ERROR',
  CONFLICT: 'CONFLICT',
  /* Asked for something that is not there, as opposed to something the
     caller may not have. Referenced before it existed, which made four
     handlers answer SERVER_ERROR for an ordinary miss. */
  NOT_FOUND: 'NOT_FOUND'
};

var ROLE = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  OWNER: 'OWNER',
  MANAGER: 'MANAGER',
  CASHIER: 'CASHIER',
  WAITER: 'WAITER',
  KITCHEN: 'KITCHEN',
  /* The person who carries the food. Their whole job is the list of
     orders with an address on them, so they get a role of their own
     rather than being a waiter who can also open the till. */
  DELIVERY: 'DELIVERY',
  PARKING_OP: 'PARKING_OP',
  /* The one standing in the bus with the machine. They issue tickets on
     a running trip and close it at the end, and that is all - a
     conductor has no business in the fleet list or the fare table. */
  CONDUCTOR: 'CONDUCTOR',
  ACCOUNTANT: 'ACCOUNTANT'
};

var TENANT_ROLES = [ROLE.OWNER, ROLE.MANAGER, ROLE.CASHIER, ROLE.WAITER,
                    ROLE.KITCHEN, ROLE.DELIVERY, ROLE.PARKING_OP, ROLE.CONDUCTOR,
                    ROLE.ACCOUNTANT];

/* Roles an OWNER is allowed to create inside their own tenant. */
var STAFF_ROLES = [ROLE.MANAGER, ROLE.CASHIER, ROLE.WAITER, ROLE.KITCHEN,
                   ROLE.DELIVERY, ROLE.PARKING_OP, ROLE.CONDUCTOR, ROLE.ACCOUNTANT];

var TENANT_STATUS = {
  TRIAL: 'TRIAL',
  ACTIVE: 'ACTIVE',
  EXPIRED: 'EXPIRED',
  SUSPENDED: 'SUSPENDED'
};

var BUSINESS_TYPES = ['RETAIL', 'RESTAURANT', 'PARKING', 'BUS', 'ALL_IN_ONE'];

var UNITS = ['pcs', 'kg', 'gm', 'ltr', 'ml', 'box', 'pkt', 'dozen'];

var PARKING_CATEGORIES = ['2W', '3W', '4W', 'SUV', 'HEAVY', 'EV'];

var KOT_STATIONS = ['KITCHEN', 'TANDOOR', 'BAR', 'BAKERY'];

/* What a seat costs depends on who is in it. Half fare for a child and
   a free allowance of luggage are not discounts a clerk grants - they
   are the fare table, and the state decides them. */
var BUS_FARE_TYPES = ['ADULT', 'CHILD', 'SENIOR', 'STUDENT', 'LUGGAGE'];

var BUS_TYPES = ['SEATER', 'SLEEPER', 'SEMI_SLEEPER', 'AC_SEATER', 'AC_SLEEPER'];

var BUS_TRIP_STATUS = ['SCHEDULED', 'RUNNING', 'CLOSED', 'CANCELLED'];

/* GST state codes — place of supply drives CGST+SGST vs IGST. */
var GST_STATES = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab',
  '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi',
  '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
  '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram',
  '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh',
  '24': 'Gujarat', '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep',
  '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh',
  '38': 'Ladakh', '97': 'Other Territory', '99': 'Other Country'
};

/* =============================================================================
 * 2. SCHEMAS — authoritative column order
 * ========================================================================== */

var MT = {
  TENANTS: 'Master_Tenants',
  USERS: 'Master_Users',
  SESSIONS: 'Master_Sessions',
  OTPS: 'Email_OTPs',
  TOKEN_CATALOG: 'Token_Catalog',
  TOKEN_LEDGER: 'Token_Ledger',
  PLANS: 'Plan_Config',
  AUDIT: 'Master_Audit_Logs',
  TICKETS: 'Support_Tickets',
  MODULES: 'Module_Catalog',
  ORDERS: 'Module_Orders',
  LEADS: 'Demo_Leads',
  CHECKOUTS: 'Plan_Checkouts'
};

var TT = {
  SETTINGS: 'Tenant_Settings',
  PRODUCTS: 'Products_Inventory',
  STOCK: 'Stock_Ledger',
  SUPPLIERS: 'Suppliers',
  PAYMENTS: 'Party_Payments',
  PHOTOS: 'Product_Photos',
  CUSTOMERS: 'Customers_Khata',
  BILLS: 'Retail_Bills',
  BILL_ITEMS: 'Bill_Items',
  RETURNS: 'Sales_Returns',
  TABLES: 'Dining_Sections_Tables',
  MENU: 'Menu_Items',
  KOT: 'KOT_Orders',
  PARK_RATES: 'Parking_Rates',
  PARK_PASSES: 'Parking_Passes',
  PARK_TICKETS: 'Parking_Tickets',
  BUS_ROUTES: 'Bus_Routes',
  BUS_STOPS: 'Bus_Route_Stops',
  BUS_FARES: 'Bus_Fares',
  BUSES: 'Buses',
  BUS_TRIPS: 'Bus_Trips',
  BUS_TICKETS: 'Bus_Tickets',
  SHIFT: 'Shift_Expenses_ZReport',
  WA_LOGS: 'WhatsApp_Logs',
  AUDIT: 'Audit_Logs'
};

var MASTER_SCHEMA = {};
MASTER_SCHEMA[MT.TENANTS] = [
  'tenant_id', 'business_name', 'business_type', 'owner_user_id', 'owner_name',
  'owner_email', 'owner_mobile', 'gstin', 'state_code', 'state_name', 'address',
  'city', 'pincode', 'tenant_sheet_id', 'status', 'plan_code', 'modules_json',
  'trial_start_at', 'trial_end_at', 'paid_until_at', 'bill_credits', 'wa_credits',
  'wa_mode', 'created_at', 'updated_at', 'last_activity_at', 'suspended_at',
  'suspend_reason', 'terms_accepted_at', 'signup_source', 'notes'
];
MASTER_SCHEMA[MT.USERS] = [
  'user_id', 'tenant_id', 'full_name', 'email', 'mobile', 'role', 'pass_hash',
  'pass_salt', 'pin_hash', 'pin_salt', 'status', 'email_verified', 'must_reset',
  'failed_attempts', 'locked_until', 'last_login_at', 'created_at', 'updated_at',
  'created_by', 'notes', 'denied_screens',
  /* Set for somebody who works here but has no email address of their
     own. They sign in by PIN on a shop phone and by nothing else; the
     address on the row is a placeholder that cannot receive mail. */
  'pin_only',
  /* Work an owner has given this person beyond what their role covers: a
     waiter who also takes money, a cashier who also runs the gate. */
  'granted_screens'
];
MASTER_SCHEMA[MT.SESSIONS] = [
  'session_id', 'token_hash', 'user_id', 'tenant_id', 'role', 'email',
  'full_name', 'issued_at', 'expires_at', 'last_seen_at', 'revoked',
  'revoked_at', 'client_hint', 'scope'
];
MASTER_SCHEMA[MT.OTPS] = [
  'otp_id', 'purpose', 'email', 'mobile', 'otp_hash', 'otp_salt', 'payload_json',
  'attempts', 'max_attempts', 'expires_at', 'consumed_at', 'created_at', 'client_hint'
];
MASTER_SCHEMA[MT.TOKEN_CATALOG] = [
  'token_code', 'batch_id', 'token_type', 'value_num', 'plan_code', 'status',
  'created_at', 'created_by', 'expires_at', 'redeemed_by_tenant',
  'redeemed_by_user', 'redeemed_at', 'revoked_at', 'revoked_by', 'notes'
];
MASTER_SCHEMA[MT.TOKEN_LEDGER] = [
  'ledger_id', 'at', 'token_code', 'token_type', 'value_num', 'tenant_id',
  'user_id', 'action', 'before_json', 'after_json', 'reference', 'notes'
];
MASTER_SCHEMA[MT.PLANS] = [
  'plan_code', 'plan_name', 'price_inr', 'duration_days', 'bill_credits',
  'wa_credits', 'modules_json', 'features_json', 'is_active', 'sort_order', 'updated_at'
];
MASTER_SCHEMA[MT.MODULES] = [
  'module_key', 'module_name', 'tagline', 'price_monthly', 'price_yearly',
  'is_addon', 'requires_json', 'features_json', 'sort_order', 'is_active', 'updated_at'
];
MASTER_SCHEMA[MT.ORDERS] = [
  'order_id', 'tenant_id', 'order_type', 'modules_json', 'billing_cycle',
  'subtotal', 'discount_pct', 'discount_amount', 'tax_amount', 'total',
  'status', 'created_at', 'created_by', 'approved_at', 'approved_by', 'notes'
];
MASTER_SCHEMA[MT.AUDIT] = [
  'log_id', 'at', 'actor_user_id', 'actor_email', 'actor_role', 'tenant_id',
  'action', 'entity', 'entity_id', 'old_value', 'new_value', 'reason', 'client_hint'
];
MASTER_SCHEMA[MT.TICKETS] = [
  'ticket_id', 'tenant_id', 'business_name', 'raised_by_user_id', 'raised_by_email',
  'category', 'priority', 'subject', 'message', 'status', 'admin_reply',
  'replied_by', 'replied_at', 'created_at', 'updated_at'
];
/* People who printed a bill in the demo on the website. They belong to no shop, so
   only the admin object ever has rows here. */
MASTER_SCHEMA[MT.LEADS] = [
  'lead_id', 'mobile', 'status', 'visits', 'looked_at', 'screens', 'bills_made',
  'asked', 'bill_text', 'wa_status', 'wa_at', 'note', 'first_at', 'last_at', 'emailed_at', 'updated_at', 'updated_by'
];

/* A plan being bought. It is written down rather than remembered: a UPI
   payment can take minutes, and an order that lived only in memory could
   be gone by the time the money arrived. */
MASTER_SCHEMA[MT.CHECKOUTS] = [
  'order_id', 'tenant_id', 'plan_code', 'plan_name', 'amount_inr', 'duration_days',
  'provider', 'gateway_order_id', 'status', 'payment_id', 'result_json',
  'created_by', 'created_at', 'paid_at'
];

var TENANT_SCHEMA = {};
TENANT_SCHEMA[TT.SETTINGS] = [
  'setting_key', 'setting_value', 'value_type', 'updated_at', 'updated_by'
];
TENANT_SCHEMA[TT.PRODUCTS] = [
  'product_id', 'sku', 'barcode', 'name', 'category', 'sub_category', 'brand', 'unit', 'hsn_code',
  'gst_rate', 'cess_rate', 'mrp', 'purchase_price', 'selling_price', 'tax_inclusive',
  'opening_stock', 'current_stock', 'low_stock_alert', 'batch_no', 'expiry_date',
  'supplier_id', 'is_active', 'created_at', 'updated_at', 'notes'
];
TENANT_SCHEMA[TT.STOCK] = [
  'ledger_id', 'at', 'product_id', 'sku', 'type', 'qty_in', 'qty_out',
  'balance_after', 'rate', 'ref_type', 'ref_id', 'supplier_id', 'batch_no',
  'expiry_date', 'reason', 'user_id'
];
TENANT_SCHEMA[TT.SUPPLIERS] = [
  'supplier_id', 'name', 'mobile', 'email', 'gstin', 'address', 'city',
  'state_code', 'opening_balance', 'current_balance', 'total_purchases',
  'is_active', 'created_at', 'updated_at', 'notes'
];
TENANT_SCHEMA[TT.CUSTOMERS] = [
  'customer_id', 'name', 'mobile', 'email', 'gstin', 'address', 'state_code',
  'credit_limit', 'balance_due', 'loyalty_points', 'total_business',
  'last_bill_at', 'is_active', 'created_at', 'updated_at', 'notes'
];

/* Every rupee that moves against a customer or a supplier, one row each.
   Until this existed a khata payment only moved the balance and the receipt
   it printed vanished with the screen, so neither side could answer the
   only question that ever gets asked about an account: when did I pay you,
   and how much. A supplier balance could only ever grow, because there was
   nowhere to record paying one. */
TENANT_SCHEMA[TT.PAYMENTS] = [
  'payment_id', 'at', 'party_type', 'party_id', 'party_name', 'party_mobile',
  'direction', 'amount', 'mode', 'ref_no', 'balance_before', 'balance_after',
  'bill_id', 'received_by', 'notes'
];

/* A picture of each item, kept small on purpose.
   The phone shrinks it to a thumbnail before it is ever sent, so a row
   here is tens of kilobytes rather than the two or three megabytes a
   phone camera produces. A shop with five hundred items comes to a few
   megabytes in total.
   It sits in a table of its own and is never joined to anything: the
   product list has to stay cheap to read, and nothing but the picture
   screen should ever carry this weight. */
TENANT_SCHEMA[TT.PHOTOS] = [
  'product_id', 'hash', 'mime', 'bytes', 'data', 'updated_at', 'updated_by'
];
TENANT_SCHEMA[TT.BILLS] = [
  'bill_id', 'invoice_no', 'fy_code', 'source', 'bill_date', 'bill_time',
  'customer_id', 'customer_name', 'customer_mobile', 'customer_gstin',
  'place_of_supply', 'is_interstate', 'items_count', 'gross_amount',
  'item_discount_total', 'bill_discount_type', 'bill_discount_value',
  'bill_discount_amount', 'taxable_amount', 'cgst_amount', 'sgst_amount',
  'igst_amount', 'cess_amount', 'service_charge_amount', 'packaging_charge',
  'tip_amount', 'round_off', 'net_amount', 'paid_cash', 'paid_upi', 'paid_card',
  'paid_credit', 'change_returned', 'payment_status', 'bill_status', 'void_reason',
  'order_id', 'order_type', 'order_token', 'delivery_charge',
  'delivery_address', 'delivery_rider',
  'table_name', 'waiter_user_id', 'ticket_id', 'shift_id', 'counter_id',
  'user_id', 'user_name', 'idempotency_key', 'created_at', 'updated_at', 'notes',
  'returned_amount'
];
TENANT_SCHEMA[TT.BILL_ITEMS] = [
  'row_id', 'bill_id', 'line_no', 'source', 'product_id', 'sku', 'name',
  'hsn_code', 'unit', 'qty', 'mrp', 'rate', 'tax_inclusive', 'gst_rate',
  'cess_rate', 'discount_type', 'discount_value', 'discount_amount',
  'taxable_value', 'cgst_amount', 'sgst_amount', 'igst_amount', 'cess_amount',
  'line_total', 'variant', 'addons_json', 'item_note', 'station', 'batch_no',
  'expiry_date', 'returned_qty'
];
TENANT_SCHEMA[TT.RETURNS] = [
  'return_id', 'credit_note_no', 'return_date', 'bill_id', 'invoice_no',
  'customer_id', 'customer_name', 'items_json', 'taxable_amount', 'cgst_amount',
  'sgst_amount', 'igst_amount', 'net_amount', 'refund_mode', 'restock', 'reason',
  'user_id', 'created_at', 'idempotency_key',
  /* Whose drawer the money came out of, which counter the sale had been
     on, and the paise that made the refund match the bill. */
  'user_name', 'shift_id', 'source', 'round_off', 'approved_by'
];
TENANT_SCHEMA[TT.TABLES] = [
  'table_id', 'section_name', 'table_name', 'capacity', 'status',
  'current_order_id', 'current_kot_count', 'guest_count', 'waiter_user_id',
  'occupied_since', 'merged_into', 'is_active', 'sort_order', 'notes',
  /* Set on a second party sitting at the same table: A1-B belongs to A1.
     It is a table in every other way - its own order, tickets and bill -
     and it goes away when it is paid. */
  'part_of'
];
TENANT_SCHEMA[TT.MENU] = [
  /* product_id ties a menu line back to the catalogue row it came from.
     Without it the two lists drift: an item added in Products & Stock
     never appeared on the dining menu, because nothing connected them. */
  'item_id', 'product_id', 'code', 'name', 'category', 'food_type', 'variants_json',
  'addons_json', 'combo_json', 'price', 'price_takeaway', 'price_delivery',
  'available_in', 'gst_rate', 'hsn_code', 'station',
  'prep_minutes', 'is_sold_out', 'is_active', 'description', 'sort_order',
  'created_at', 'updated_at'
];
TENANT_SCHEMA[TT.KOT] = [
  'order_id', 'kot_id', 'kot_no', 'kot_round', 'order_type', 'table_id',
  'table_name', 'section_name', 'waiter_user_id', 'waiter_name', 'station',
  'items_json', 'status', 'placed_at', 'preparing_at', 'ready_at', 'served_at',
  'cancelled_at', 'cancel_reason', 'approved_by', 'guest_count', 'customer_name',
  'customer_mobile', 'bill_id', 'order_token', 'delivery_address',
  'delivery_rider', 'delivery_mobile', 'idempotency_key', 'notes',
  /* When the kitchen's paper came out, and when the slip saying to stop
     did. Written as a ticket is handed to a printer, so two counters
     cannot both print it and a restart does not print it again. */
  'printed_at', 'cancel_printed_at',
  /* When the rider left with it and when the customer had it. */
  'out_at', 'delivered_at'
];
TENANT_SCHEMA[TT.PARK_RATES] = [
  'rate_id', 'category_code', 'category_name', 'rate_type', 'flat_rate',
  'base_hours', 'base_rate', 'extra_per_hour', 'daily_max_cap', 'grace_minutes',
  'overnight_penalty', 'night_from', 'night_to', 'lost_ticket_fine',
  'weekly_pass_rate', 'monthly_pass_rate', 'total_slots', 'slot_prefix',
  'is_active', 'updated_at'
];
TENANT_SCHEMA[TT.PARK_PASSES] = [
  'pass_id', 'pass_no', 'category_code', 'vehicle_no', 'holder_name', 'mobile',
  'pass_type', 'start_date', 'end_date', 'amount', 'payment_mode', 'status',
  'issued_by', 'created_at', 'renewed_at', 'reminder_sent_at', 'notes'
];
TENANT_SCHEMA[TT.PARK_TICKETS] = [
  'ticket_id', 'ticket_no', 'qr_payload', 'category_code', 'vehicle_no', 'mobile',
  'slot_no', 'entry_at', 'exit_at', 'duration_minutes', 'chargeable_hours',
  'pass_id', 'base_fare', 'extra_fare', 'overnight_penalty', 'lost_ticket_fine',
  'discount', 'total_fare', 'payment_mode', 'status', 'is_overstay',
  'entry_user_id', 'exit_user_id', 'shift_id', 'bill_id', 'idempotency_key', 'notes'
];
/* ----------------------------------------------------------------------
 * Buses
 *
 * A route is a line on the map with stops in order. A stop carries a
 * stage number as well as a position, because fares in India are set
 * between stages and several stops often share one - which is why the
 * fare table is keyed on stages and not on stop names.
 * -------------------------------------------------------------------- */
TENANT_SCHEMA[TT.BUS_ROUTES] = [
  'route_id', 'route_code', 'route_name', 'from_stop', 'to_stop',
  'distance_km', 'duration_minutes', 'is_active', 'created_at', 'updated_at', 'notes'
];
TENANT_SCHEMA[TT.BUS_STOPS] = [
  'stop_id', 'route_id', 'seq', 'stop_name', 'stage_no', 'km_from_start',
  'minutes_from_start', 'is_active'
];
TENANT_SCHEMA[TT.BUS_FARES] = [
  'fare_id', 'route_id', 'from_stage', 'to_stage', 'fare_type', 'amount',
  'is_active', 'updated_at'
];
TENANT_SCHEMA[TT.BUSES] = [
  'bus_id', 'bus_code', 'reg_no', 'bus_type', 'seat_rows', 'seat_layout',
  'total_seats', 'has_upper_deck', 'driver_name', 'driver_mobile',
  'conductor_name', 'conductor_mobile', 'is_active', 'created_at',
  'updated_at', 'notes'
];
TENANT_SCHEMA[TT.BUS_TRIPS] = [
  'trip_id', 'trip_no', 'route_id', 'route_name', 'bus_id', 'bus_reg_no',
  'service_date', 'depart_at', 'arrive_at', 'driver_user_id', 'driver_name',
  'conductor_user_id', 'conductor_name', 'status', 'opening_km', 'closing_km',
  'seats_total', 'seats_sold', 'passengers', 'collection_total', 'started_at',
  'closed_at', 'created_at', 'updated_at', 'notes'
];
TENANT_SCHEMA[TT.BUS_TICKETS] = [
  'ticket_id', 'ticket_no', 'trip_id', 'route_id', 'bus_id', 'service_date',
  'source', 'from_stop', 'from_stage', 'to_stop', 'to_stage',
  'passenger_name', 'mobile', 'adults', 'children', 'seniors', 'students',
  'luggage_units', 'seat_nos', 'fare_breakup_json', 'fare_total', 'luggage_fare',
  'discount', 'total_fare', 'payment_mode', 'status', 'issued_by',
  'issued_by_name', 'issued_at', 'cancelled_at', 'cancelled_by', 'refund_amount',
  'shift_id', 'bill_id', 'idempotency_key', 'notes'
];

TENANT_SCHEMA[TT.SHIFT] = [
  'entry_id', 'entry_type', 'shift_id', 'shift_date', 'counter_id', 'user_id',
  'user_name', 'opening_cash', 'cash_sales', 'upi_sales', 'card_sales',
  'credit_sales', 'total_sales', 'bills_count', 'void_count', 'discount_total',
  'expense_total', 'expected_cash', 'physical_cash', 'variance', 'expense_head',
  'expense_amount', 'expense_note', 'opened_at', 'closed_at', 'status', 'notes'
];
TENANT_SCHEMA[TT.WA_LOGS] = [
  'log_id', 'at', 'mode', 'template_code', 'to_mobile', 'payload_json', 'status',
  'provider_message_id', 'error_text', 'retry_count', 'next_retry_at',
  'credits_used', 'ref_type', 'ref_id', 'user_id'
];
TENANT_SCHEMA[TT.AUDIT] = [
  'log_id', 'at', 'user_id', 'user_name', 'role', 'module', 'action', 'entity',
  'entity_id', 'old_value', 'new_value', 'reason', 'client_hint'
];

/* =============================================================================
 * 3. SCRIPT PROPERTIES — the only source of secrets
 * ========================================================================== */

function props_() {
  return PropertiesService.getScriptProperties();
}

function prop_(key, fallback) {
  var v = props_().getProperty(key);
  return (v === null || v === undefined || v === '') ? (fallback === undefined ? '' : fallback) : v;
}

function setProp_(key, value) {
  props_().setProperty(key, String(value));
}

function requireProp_(key, hint) {
  var v = prop_(key);
  if (!v) {
    throw appError_(CODE.SERVER_ERROR,
      'Script Property "' + key + '" is not configured. ' + (hint || ''));
  }
  return v;
}

function getMasterSheetId_() {
  return requireProp_('MASTER_SHEET_ID', 'Run setupMasterPlatform() once from the Apps Script editor.');
}

function getTenantFolder_() {
  return DriveApp.getFolderById(
    requireProp_('SAAS_DB_FOLDER_ID', 'Run setupMasterPlatform() once.'));
}

function getBackupFolder_() {
  var id = prop_('SAAS_BACKUP_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  var folder = getTenantFolder_().createFolder('SaaS_Backups');
  setProp_('SAAS_BACKUP_FOLDER_ID', folder.getId());
  return folder;
}

/* =============================================================================
 * 4. UTILITIES
 * ========================================================================== */

function appError_(code, message, data) {
  var e = new Error(message || code);
  e.appCode = code || CODE.SERVER_ERROR;
  e.appData = data || {};
  return e;
}

function nowDate_() {
  return new Date();
}

/** Server-clock IST ISO timestamp. Browser clock is never trusted. */
function nowIso_(d) {
  return Utilities.formatDate(d || new Date(), APP.TZ, "yyyy-MM-dd'T'HH:mm:ss");
}

function todayStr_(d) {
  return Utilities.formatDate(d || new Date(), APP.TZ, 'yyyy-MM-dd');
}

function timeStr_(d) {
  return Utilities.formatDate(d || new Date(), APP.TZ, 'HH:mm:ss');
}

function compactStamp_(d) {
  return Utilities.formatDate(d || new Date(), APP.TZ, 'yyyyMMdd');
}

/** Parse an IST ISO string back into a Date. Returns null on junk. */
function parseIso_(v) {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var s = String(v).trim();
  if (!s) return null;
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) {
    var d0 = new Date(s);
    return isNaN(d0.getTime()) ? null : d0;
  }
  // Build the instant that IST wall-clock string refers to (IST = UTC+5:30).
  var utcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]),
                       Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
  return new Date(utcMs - (5.5 * 3600 * 1000));
}

function addDays_(date, days) {
  return new Date(date.getTime() + days * 86400000);
}

function addMinutes_(date, mins) {
  return new Date(date.getTime() + mins * 60000);
}

function diffMinutes_(a, b) {
  return Math.round((b.getTime() - a.getTime()) / 60000);
}

/* Day arithmetic on a plain YYYY-MM-DD string.
 *
 * Done in UTC on purpose: these are calendar dates, not moments, and
 * going through a local Date would let a timezone shift slide a report
 * onto the wrong day. */
function shiftDateStr_(ymd, days) {
  var p = String(ymd).split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  return new Date(d.getTime() + days * 86400000).toISOString().slice(0, 10);
}

/** Whole days from one YYYY-MM-DD to another, end exclusive. */
function daysBetweenStr_(from, to) {
  var a = String(from).split('-'), b = String(to).split('-');
  var d1 = Date.UTC(Number(a[0]), Number(a[1]) - 1, Number(a[2]));
  var d2 = Date.UTC(Number(b[0]), Number(b[1]) - 1, Number(b[2]));
  return Math.round((d2 - d1) / 86400000);
}

function daysBetween_(a, b) {
  var d1 = new Date(Utilities.formatDate(a, APP.TZ, 'yyyy/MM/dd'));
  var d2 = new Date(Utilities.formatDate(b, APP.TZ, 'yyyy/MM/dd'));
  return Math.round((d2 - d1) / 86400000);
}

/** Indian financial year code for a date: Apr-2026..Mar-2027 => "26-27". */
function fyCode_(d) {
  var y = Number(Utilities.formatDate(d || new Date(), APP.TZ, 'yyyy'));
  var m = Number(Utilities.formatDate(d || new Date(), APP.TZ, 'MM'));
  var startY = (m >= 4) ? y : (y - 1);
  return pad_(startY % 100, 2) + '-' + pad_((startY + 1) % 100, 2);
}

function pad_(n, len) {
  var s = String(n);
  while (s.length < len) s = '0' + s;
  return s;
}

function uuid_() {
  return Utilities.getUuid();
}

function randomHex_(bytes) {
  var out = '';
  var chars = '0123456789abcdef';
  for (var i = 0; i < bytes * 2; i++) {
    out += chars.charAt(Math.floor(Math.random() * 16));
  }
  return out;
}

function newId_(prefix, hexBytes) {
  return prefix + '-' + randomHex_(hexBytes || 6).toUpperCase();
}

/** Cryptographically-random, URL-safe session token. */
function randomToken_() {
  var raw = Utilities.getUuid() + '|' + Utilities.getUuid() + '|' + new Date().getTime() +
            '|' + Math.random();
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw,
                                      Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function sha256b64_(str) {
  return Utilities.base64Encode(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str),
                            Utilities.Charset.UTF_8));
}

/** Salted, iterated SHA-256. Used for passwords, PINs and OTPs. */
function hashSecret_(secret, salt, iterations) {
  var rounds = iterations || APP.PASSWORD_ITERATIONS;
  var acc = String(salt) + '|' + String(secret) + '|' + APP.NAME;
  for (var i = 0; i < rounds; i++) {
    acc = Utilities.base64Encode(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, acc,
                              Utilities.Charset.UTF_8));
  }
  return acc;
}

function newSalt_() {
  return Utilities.base64Encode(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
                            Utilities.getUuid() + Math.random(),
                            Utilities.Charset.UTF_8));
}

/** Constant-time-ish comparison to avoid trivial timing leaks. */
function safeEquals_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  if (sa.length !== sb.length) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) {
    diff |= (sa.charCodeAt(i) ^ sb.charCodeAt(i));
  }
  return diff === 0;
}

function makeCredential_(plain) {
  var salt = newSalt_();
  return { hash: hashSecret_(plain, salt), salt: salt };
}

function verifyCredential_(plain, hash, salt) {
  if (!hash || !salt) return false;
  return safeEquals_(hashSecret_(plain, salt), hash);
}

/**
 * Google Sheets formula-injection guard.
 * Any string that could be interpreted as a formula gets a leading apostrophe.
 * Numbers, booleans and dates pass through untouched so arithmetic still works.
 */
function sanitizeCell_(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (val instanceof Date) return val;
  if (typeof val === 'object') {
    try { val = JSON.stringify(val); } catch (e) { val = String(val); }
  }
  var s = String(val);
  if (s.length > 45000) s = s.substring(0, 45000);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return s;
}

/**
 * Reverses sanitizeCell_ on read.
 * Google Sheets treats a leading apostrophe as a "plain text" marker and
 * usually strips it on read, but that behaviour is not guaranteed across
 * every write path. Undoing it here makes the round trip deterministic, so a
 * value written as "+919812345678" always reads back identical and key
 * lookups (mobile, vehicle number, invoice number) never silently miss.
 */
function unsanitizeCell_(v) {
  if (typeof v !== 'string') return v;
  if (v.length > 1 && v.charAt(0) === "'" && /^['][=+\-@\t\r]/.test(v)) {
    return v.substring(1);
  }
  return v;
}

function str_(v) {
  return (v === null || v === undefined) ? '' : String(unsanitizeCell_(v)).trim();
}

function num_(v, fallback) {
  if (v === null || v === undefined || v === '') return (fallback === undefined ? 0 : fallback);
  var n = Number(String(v).replace(/[,\s\u20B9]/g, ''));
  return isNaN(n) ? (fallback === undefined ? 0 : fallback) : n;
}

function bool_(v) {
  if (v === true) return true;
  if (v === false || v === null || v === undefined || v === '') return false;
  var s = String(v).trim().toUpperCase();
  return s === 'TRUE' || s === 'YES' || s === '1' || s === 'Y';
}

function round2_(n) {
  return Math.round((num_(n) + Number.EPSILON) * 100) / 100;
}

/** INR formatting with Indian digit grouping (Lakh / Crore). */
function formatInr_(n) {
  var v = round2_(n);
  var neg = v < 0;
  v = Math.abs(v);
  var parts = v.toFixed(2).split('.');
  var intPart = parts[0];
  var last3 = intPart.length > 3 ? intPart.slice(-3) : intPart;
  var rest = intPart.length > 3 ? intPart.slice(0, -3) : '';
  if (rest) rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',';
  return (neg ? '-' : '') + APP.CURRENCY + rest + last3 + '.' + parts[1];
}

/** Normalise any Indian mobile input to +91XXXXXXXXXX. Returns '' if invalid. */
function normalizeMobile_(raw) {
  var digits = str_(raw).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 12 && digits.indexOf('91') === 0) digits = digits.substring(2);
  else if (digits.length === 13 && digits.indexOf('091') === 0) digits = digits.substring(3);
  else if (digits.length === 11 && digits.charAt(0) === '0') digits = digits.substring(1);
  if (digits.length !== 10) return '';
  if (!/^[6-9]\d{9}$/.test(digits)) return '';
  return '+91' + digits;
}

function mobileDigits_(normalized) {
  return str_(normalized).replace(/\D/g, '');
}

function isEmail_(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(str_(v));
}

function normalizeEmail_(v) {
  return str_(v).toLowerCase();
}

function isGstin_(v) {
  var s = str_(v).toUpperCase();
  if (!s) return true; // optional
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(s);
}

function stateNameOf_(code) {
  return GST_STATES[pad_(str_(code), 2)] || '';
}

/** Indian vehicle number: standard series and BH series. */
function normalizeVehicleNo_(raw) {
  return str_(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function isVehicleNo_(raw) {
  var v = normalizeVehicleNo_(raw);
  if (!v) return false;
  if (/^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/.test(v)) return true;          // 24BH1234AB
  if (/^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/.test(v)) return true;  // HP12AB1234
  if (/^[A-Z]{3}[0-9]{4}$/.test(v)) return true;                      // older/defence
  return false;
}

function prettyVehicleNo_(raw) {
  var v = normalizeVehicleNo_(raw);
  var m = v.match(/^([A-Z]{2})([0-9]{1,2})([A-Z]{0,3})([0-9]{4})$/);
  if (m) return m[1] + ' ' + m[2] + (m[3] ? ' ' + m[3] : '') + ' ' + m[4];
  return v;
}

function truncate_(v, max) {
  var s = str_(v);
  var lim = max || APP.AUDIT_VALUE_MAX;
  return s.length > lim ? s.substring(0, lim) + '…' : s;
}

function jsonParse_(v, fallback) {
  if (v === null || v === undefined || v === '') return fallback;
  if (typeof v === 'object') return v;
  try { return JSON.parse(String(v)); } catch (e) { return fallback; }
}

function jsonString_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v); } catch (e) { return ''; }
}

function requireFields_(payload, fields) {
  var missing = [];
  for (var i = 0; i < fields.length; i++) {
    var v = payload ? payload[fields[i]] : null;
    if (v === null || v === undefined || String(v).trim() === '') missing.push(fields[i]);
  }
  if (missing.length) {
    throw appError_(CODE.VALIDATION_ERROR, 'Required field(s) missing: ' + missing.join(', '),
                    { missing: missing });
  }
}

function oneOf_(value, allowed, fieldName) {
  var v = str_(value).toUpperCase();
  if (allowed.indexOf(v) === -1) {
    throw appError_(CODE.VALIDATION_ERROR,
      fieldName + ' must be one of: ' + allowed.join(', '));
  }
  return v;
}

function clientHint_(payload, ctx) {
  var ua = str_((payload && payload.client_hint) || (ctx && ctx.client) || '');
  return ua.substring(0, 120);
}

/* =============================================================================
 * 5. GST / BILLING CALCULATION ENGINE
 * ========================================================================== */

/**
 * Resolve a discount into rupees.
 * @param {number} base     amount the discount applies to
 * @param {string} type     'PCT' | 'FLAT' | 'NONE'
 * @param {number} value    percentage or rupees
 */
function resolveDiscount_(base, type, value) {
  var t = str_(type).toUpperCase();
  var v = num_(value);
  if (!v || t === 'NONE' || t === '') return 0;
  var amt = (t === 'PCT') ? (num_(base) * v / 100) : v;
  if (amt < 0) amt = 0;
  if (amt > num_(base)) amt = num_(base);
  return round2_(amt);
}

/**
 * Full bill computation. Handles tax-inclusive and tax-exclusive pricing,
 * line discounts, a bill-level discount distributed pro-rata, intra vs inter
 * state GST, cess, extra charges and round-off.
 *
 * @param {Array}  rawItems  [{product_id, sku, name, hsn_code, unit, qty, mrp,
 *                             rate, tax_inclusive, gst_rate, cess_rate,
 *                             discount_type, discount_value, variant,
 *                             addons_json, item_note, station, batch_no,
 *                             expiry_date}]
 * @param {Object} opts      {is_interstate, bill_discount_type, bill_discount_value,
 *                            service_charge_pct, packaging_charge, tip_amount,
 *                            round_off_enabled}
 * @return {Object} {lines, totals}
 */
function computeBill_(rawItems, opts) {
  var o = opts || {};
  var interstate = bool_(o.is_interstate);
  var lines = [];
  var grossTotal = 0;
  var itemDiscountTotal = 0;

  for (var i = 0; i < rawItems.length; i++) {
    var it = rawItems[i] || {};
    var qty = num_(it.qty);
    if (qty <= 0) {
      throw appError_(CODE.VALIDATION_ERROR,
        'Quantity must be greater than zero for "' + str_(it.name) + '".');
    }
    var rate = round2_(it.rate);
    if (rate < 0) {
      throw appError_(CODE.VALIDATION_ERROR,
        'Rate cannot be negative for "' + str_(it.name) + '".');
    }

    /* Add-ons are priced per unit and ride along with the item rate. */
    var addons = jsonParse_(it.addons_json, []) || [];
    var addonUnit = 0;
    for (var a = 0; a < addons.length; a++) addonUnit += num_(addons[a].price);
    var effectiveRate = round2_(rate + addonUnit);

    var gross = round2_(qty * effectiveRate);
    var lineDisc = resolveDiscount_(gross, it.discount_type, it.discount_value);

    grossTotal += gross;
    itemDiscountTotal += lineDisc;

    lines.push({
      line_no: i + 1,
      source: str_(it.source) || 'RETAIL',
      product_id: str_(it.product_id),
      sku: str_(it.sku),
      name: str_(it.name),
      hsn_code: str_(it.hsn_code),
      unit: str_(it.unit) || 'pcs',
      qty: qty,
      mrp: round2_(it.mrp),
      rate: effectiveRate,
      tax_inclusive: bool_(it.tax_inclusive),
      gst_rate: num_(it.gst_rate),
      cess_rate: num_(it.cess_rate),
      discount_type: str_(it.discount_type).toUpperCase() || 'NONE',
      discount_value: num_(it.discount_value),
      _gross: gross,
      _lineDiscount: lineDisc,
      _afterLineDiscount: round2_(gross - lineDisc),
      variant: str_(it.variant),
      addons_json: jsonString_(addons),
      item_note: str_(it.item_note),
      station: str_(it.station),
      batch_no: str_(it.batch_no),
      expiry_date: str_(it.expiry_date)
    });
  }

  grossTotal = round2_(grossTotal);
  itemDiscountTotal = round2_(itemDiscountTotal);

  var afterLineTotal = round2_(grossTotal - itemDiscountTotal);
  var billDiscount = resolveDiscount_(afterLineTotal, o.bill_discount_type,
                                      o.bill_discount_value);

  /* Distribute the bill-level discount pro-rata so per-line GST stays correct. */
  var distributed = 0;
  for (var j = 0; j < lines.length; j++) {
    var share = 0;
    if (billDiscount > 0 && afterLineTotal > 0) {
      share = (j === lines.length - 1)
        ? round2_(billDiscount - distributed)
        : round2_(billDiscount * lines[j]._afterLineDiscount / afterLineTotal);
      distributed = round2_(distributed + share);
    }
    lines[j]._billDiscountShare = share;
    lines[j].discount_amount = round2_(lines[j]._lineDiscount + share);
    lines[j]._net = round2_(lines[j]._afterLineDiscount - share);
  }

  var taxable = 0, cgst = 0, sgst = 0, igst = 0, cess = 0;

  for (var k = 0; k < lines.length; k++) {
    var L = lines[k];
    /* A shop with no GSTIN is not registered, and an unregistered dealer
       may not collect GST at all - its document is a Bill of Supply with
       no tax on it. The bill was printing "BILL OF SUPPLY" at the top and
       a CGST and SGST line underneath, which is the one combination that
       cannot be right. The rate is read from the item as before once the
       shop is registered. */
    var gstRate = o.tax_free ? 0 : num_(L.gst_rate);
    var cessRate = o.tax_free ? 0 : num_(L.cess_rate);
    var taxableValue, taxAmount, cessAmount;

    if (L.tax_inclusive) {
      var divisor = 100 + gstRate + cessRate;
      taxableValue = round2_(L._net * 100 / (divisor || 100));
      taxAmount = round2_(taxableValue * gstRate / 100);
      cessAmount = round2_(taxableValue * cessRate / 100);
    } else {
      taxableValue = round2_(L._net);
      taxAmount = round2_(taxableValue * gstRate / 100);
      cessAmount = round2_(taxableValue * cessRate / 100);
    }

    L.taxable_value = taxableValue;
    L.cess_amount = cessAmount;
    if (interstate) {
      L.igst_amount = taxAmount;
      L.cgst_amount = 0;
      L.sgst_amount = 0;
    } else {
      L.igst_amount = 0;
      L.cgst_amount = round2_(taxAmount / 2);
      L.sgst_amount = round2_(taxAmount - round2_(taxAmount / 2));
    }
    L.line_total = round2_(taxableValue + taxAmount + cessAmount);

    taxable = round2_(taxable + L.taxable_value);
    cgst = round2_(cgst + L.cgst_amount);
    sgst = round2_(sgst + L.sgst_amount);
    igst = round2_(igst + L.igst_amount);
    cess = round2_(cess + L.cess_amount);

    delete L._gross;
    delete L._lineDiscount;
    delete L._afterLineDiscount;
    delete L._billDiscountShare;
    delete L._net;
  }

  /* Extra charges. Service charge is computed on the taxable value of the food. */
  var servicePct = num_(o.service_charge_pct);
  var serviceCharge = servicePct > 0 ? round2_(taxable * servicePct / 100)
                                     : round2_(o.service_charge_amount);
  var packaging = round2_(o.packaging_charge);
  var tip = round2_(o.tip_amount);

  var beforeRound = round2_(taxable + cgst + sgst + igst + cess +
                            serviceCharge + packaging + tip);
  var roundOff = 0;
  var net = beforeRound;
  if (o.round_off_enabled === undefined || bool_(o.round_off_enabled)) {
    net = Math.round(beforeRound);
    roundOff = round2_(net - beforeRound);
  }

  return {
    lines: lines,
    totals: {
      items_count: lines.length,
      gross_amount: grossTotal,
      item_discount_total: itemDiscountTotal,
      bill_discount_type: str_(o.bill_discount_type).toUpperCase() || 'NONE',
      bill_discount_value: num_(o.bill_discount_value),
      bill_discount_amount: billDiscount,
      taxable_amount: taxable,
      cgst_amount: cgst,
      sgst_amount: sgst,
      igst_amount: igst,
      cess_amount: cess,
      service_charge_amount: serviceCharge,
      packaging_charge: packaging,
      tip_amount: tip,
      round_off: roundOff,
      net_amount: round2_(net),
      is_interstate: interstate
    }
  };
}

/** HSN-wise GST summary used by the A4 tax invoice and GSTR-1 style reports. */
function hsnSummary_(lines) {
  var map = {};
  for (var i = 0; i < lines.length; i++) {
    var L = lines[i];
    var key = (str_(L.hsn_code) || 'NA') + '|' + num_(L.gst_rate);
    if (!map[key]) {
      map[key] = {
        hsn_code: str_(L.hsn_code) || 'NA', gst_rate: num_(L.gst_rate),
        qty: 0, taxable_value: 0, cgst_amount: 0, sgst_amount: 0,
        igst_amount: 0, cess_amount: 0, total: 0
      };
    }
    var r = map[key];
    r.qty = round2_(r.qty + num_(L.qty));
    r.taxable_value = round2_(r.taxable_value + num_(L.taxable_value));
    r.cgst_amount = round2_(r.cgst_amount + num_(L.cgst_amount));
    r.sgst_amount = round2_(r.sgst_amount + num_(L.sgst_amount));
    r.igst_amount = round2_(r.igst_amount + num_(L.igst_amount));
    r.cess_amount = round2_(r.cess_amount + num_(L.cess_amount));
    r.total = round2_(r.taxable_value + r.cgst_amount + r.sgst_amount +
                      r.igst_amount + r.cess_amount);
  }
  return Object.keys(map).map(function (k) { return map[k]; });
}

/* =============================================================================
 * 6. REPOSITORY LAYER
 * -----------------------------------------------------------------------------
 * EVERY Google Sheets read/write in this product goes through Repo_().
 * To migrate to PostgreSQL/Supabase later, reimplement this one factory with
 * the same method surface and no caller changes anywhere else.
 *
 * Method surface (the migration contract):
 *   ensureAllTabs()                 findRow(tab, field, value)
 *   sheet(tab)                      findOne(tab, field, value)
 *   headerMap(tab)                  findAll(tab, field, value)
 *   readAll(tab)                    getRow(tab, rowNumber)
 *   query(tab, predicate, limit)    append(tab, obj)
 *   count(tab)                      appendMany(tab, objs)
 *   updateRow(tab, rowNumber, patch) updateWhere(tab, field, value, patch)
 *   deleteWhere(tab, field, value)  lastRows(tab, n)
 * ========================================================================== */

/**
 * Google Sheets ek ISO date string ("2026-12-22") ko apne aap Date value
 * bana deta hai. Wapas padhne par wo Date aata hai, string nahi - aur phir
 * har date-range filter (jo string compare karta hai) fail ho jaata hai.
 *
 * Isliye har read par Date ko wapas usi shakal mein le aate hain jisme
 * likha gaya tha. Column ke naam se shakal tay hoti hai:
 *   *_date  -> 'yyyy-MM-dd'
 *   *_time  -> 'HH:mm:ss'
 *   baaki   -> poora ISO timestamp
 */
function normalizeCellDate_(columnName, value) {
  if (!(value instanceof Date)) return value;
  if (isNaN(value.getTime())) return '';
  var name = String(columnName || '');
  if (/(^|_)date$/.test(name)) {
    return Utilities.formatDate(value, APP.TZ, 'yyyy-MM-dd');
  }
  if (/(^|_)time$/.test(name)) {
    return Utilities.formatDate(value, APP.TZ, 'HH:mm:ss');
  }
  return nowIso_(value);
}

function rowToObj_(row, order, rowNumber) {
  var o = {};
  for (var i = 0; i < order.length; i++) {
    if (order[i]) o[order[i]] = normalizeCellDate_(order[i], unsanitizeCell_(row[i]));
  }
  o._row = rowNumber;
  return o;
}

function objToRow_(obj, order) {
  var row = [];
  for (var i = 0; i < order.length; i++) {
    var key = order[i];
    row.push(key ? sanitizeCell_(obj[key]) : '');
  }
  return row;
}

function isBlankRow_(row) {
  for (var i = 0; i < row.length; i++) {
    if (row[i] !== '' && row[i] !== null && row[i] !== undefined) return false;
  }
  return true;
}

function Repo_(spreadsheetId, schema) {
  var _ss = null;
  var _headers = {};
  var api = {};

  api.id = spreadsheetId;
  api.schema = schema;

  api.ss = function () {
    if (!_ss) _ss = SpreadsheetApp.openById(spreadsheetId);
    return _ss;
  };

  api.ensureTab = function (tab) {
    var headers = schema[tab];
    if (!headers) throw appError_(CODE.SERVER_ERROR, 'Unknown tab in schema: ' + tab);
    var ss = api.ss();
    var sh = ss.getSheetByName(tab);
    if (!sh) {
      sh = ss.insertSheet(tab);
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, headers.length)
        .setFontWeight('bold').setBackground('#1F2937').setFontColor('#FFFFFF');
      if (sh.getMaxColumns() > headers.length) {
        sh.deleteColumns(headers.length + 1, sh.getMaxColumns() - headers.length);
      }
    } else {
      /* Forward-compatible: a schema that gained columns self-heals on open. */
      var lastCol = Math.max(sh.getLastColumn(), 1);
      var existing = sh.getRange(1, 1, 1, lastCol).getValues()[0]
                       .map(function (v) { return str_(v); })
                       .filter(function (v) { return v !== ''; });
      var missing = headers.filter(function (h) { return existing.indexOf(h) === -1; });
      if (missing.length) {
        if (sh.getMaxColumns() < existing.length + missing.length) {
          sh.insertColumnsAfter(Math.max(sh.getMaxColumns(), 1),
            existing.length + missing.length - sh.getMaxColumns());
        }
        sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
        sh.getRange(1, 1, 1, existing.length + missing.length)
          .setFontWeight('bold').setBackground('#1F2937').setFontColor('#FFFFFF');
      }
      delete _headers[tab];
    }
    return sh;
  };

  api.ensureAllTabs = function () {
    var created = [];
    for (var tab in schema) {
      if (Object.prototype.hasOwnProperty.call(schema, tab)) {
        api.ensureTab(tab);
        created.push(tab);
      }
    }
    /* Drop the default empty "Sheet1" left behind by SpreadsheetApp.create(). */
    var ss = api.ss();
    var def = ss.getSheetByName('Sheet1');
    if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
    return created;
  };

  api.sheet = function (tab) {
    var sh = api.ss().getSheetByName(tab);
    if (!sh) sh = api.ensureTab(tab);
    return sh;
  };

  api.headerMap = function (tab) {
    if (_headers[tab]) return _headers[tab];
    var sh = api.sheet(tab);
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var row = sh.getRange(1, 1, 1, lastCol).getValues()[0];

    /* A sheet made before the schema gained a column.
     *
     * ensureTab heals that, but it only ran at setup, so a column added
     * by a later release never appeared on sheets that already existed -
     * and every write to it was dropped without a word. That is what
     * made switching a screen off for one person look as though it had
     * saved and then come straight back: the value had nowhere to go.
     * Healing here means the first read after a deploy fixes it. */
    var present = {};
    for (var p = 0; p < row.length; p++) present[str_(row[p])] = true;
    var want = schema[tab] || [];
    var absent = false;
    for (var q = 0; q < want.length; q++) {
      if (!present[want[q]]) { absent = true; break; }
    }
    if (absent) {
      sh = api.ensureTab(tab);
      lastCol = Math.max(sh.getLastColumn(), 1);
      row = sh.getRange(1, 1, 1, lastCol).getValues()[0];
    }

    var order = [], map = {};
    for (var i = 0; i < row.length; i++) {
      var k = str_(row[i]);
      order.push(k);
      if (k) map[k] = i;
    }
    _headers[tab] = { order: order, map: map, width: order.length };
    return _headers[tab];
  };

  api.colIndex_ = function (tab, field) {
    var hm = api.headerMap(tab);
    var idx = hm.map[field];
    if (idx === undefined) {
      throw appError_(CODE.SERVER_ERROR, 'Unknown column "' + field + '" in ' + tab);
    }
    return idx;
  };

  api.count = function (tab) {
    return Math.max(0, api.sheet(tab).getLastRow() - 1);
  };

  api.readAll = function (tab) {
    var sh = api.sheet(tab);
    var last = sh.getLastRow();
    if (last < 2) return [];
    var hm = api.headerMap(tab);
    var _t0 = Date.now();
    var values = sh.getRange(2, 1, last - 1, hm.width).getValues();
    perfIo_(tab, 'read', Date.now() - _t0);
    var out = [];
    for (var i = 0; i < values.length; i++) {
      if (isBlankRow_(values[i])) continue;
      out.push(rowToObj_(values[i], hm.order, i + 2));
    }
    return out;
  };

  /** Reads the newest N rows without pulling the whole tab. */
  api.lastRows = function (tab, n) {
    var sh = api.sheet(tab);
    var last = sh.getLastRow();
    if (last < 2) return [];
    var take = Math.min(n || APP.DEFAULT_PAGE_SIZE, last - 1);
    var start = last - take + 1;
    var hm = api.headerMap(tab);
    var _t1 = Date.now();
    var values = sh.getRange(start, 1, take, hm.width).getValues();
    perfIo_(tab, 'read', Date.now() - _t1);
    var out = [];
    for (var i = 0; i < values.length; i++) {
      if (isBlankRow_(values[i])) continue;
      out.push(rowToObj_(values[i], hm.order, start + i));
    }
    return out;
  };

  api.query = function (tab, predicate, limit) {
    var all = api.readAll(tab);
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (!predicate || predicate(all[i])) {
        out.push(all[i]);
        if (limit && out.length >= limit) break;
      }
    }
    return out;
  };

  /** Scans ONE column only — the cheap lookup used on every hot path. */
  api.findRow = function (tab, field, value) {
    var sh = api.sheet(tab);
    var last = sh.getLastRow();
    if (last < 2) return 0;
    var idx = api.colIndex_(tab, field);
    var col = sh.getRange(2, idx + 1, last - 1, 1).getValues();
    var target = str_(value);
    if (target === '') return 0;
    for (var i = 0; i < col.length; i++) {
      if (str_(col[i][0]) === target) return i + 2;
    }
    return 0;
  };

  api.findAllRows = function (tab, field, value) {
    var sh = api.sheet(tab);
    var last = sh.getLastRow();
    if (last < 2) return [];
    var idx = api.colIndex_(tab, field);
    var col = sh.getRange(2, idx + 1, last - 1, 1).getValues();
    var target = str_(value);
    var rows = [];
    for (var i = 0; i < col.length; i++) {
      if (str_(col[i][0]) === target) rows.push(i + 2);
    }
    return rows;
  };

  api.getRow = function (tab, rowNumber) {
    if (!rowNumber) return null;
    var sh = api.sheet(tab);
    var hm = api.headerMap(tab);
    var row = sh.getRange(rowNumber, 1, 1, hm.width).getValues()[0];
    if (isBlankRow_(row)) return null;
    return rowToObj_(row, hm.order, rowNumber);
  };

  api.findOne = function (tab, field, value) {
    return api.getRow(tab, api.findRow(tab, field, value));
  };

  api.findAll = function (tab, field, value) {
    var rows = api.findAllRows(tab, field, value);
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var o = api.getRow(tab, rows[i]);
      if (o) out.push(o);
    }
    return out;
  };

  api.exists = function (tab, field, value) {
    return api.findRow(tab, field, value) > 0;
  };

  /** Rows whose column has nothing in it. */
  api.blank = function (tab, field) {
    var all = api.readAll(tab);
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (str_(all[i][field]) === '') out.push(all[i]);
    }
    return out;
  };

  /**
   * Rows whose column falls inside a range, usually a span of dates.
   *
   * On a Sheet there is nothing to push the range down to, so this
   * reads and filters exactly as the callers used to do inline. It
   * earns its place by giving them one way to ask, so the SQLite
   * repository can answer the same question with an indexed query
   * instead of reading a shop's whole history.
   */
  api.between = function (tab, field, from, to) {
    var lo = str_(from), hi = str_(to);
    var all = api.readAll(tab);
    if (lo === '' && hi === '') return all;
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var v = str_(all[i][field]);
      if (lo !== '' && v < lo) continue;
      if (hi !== '' && v > hi) continue;
      out.push(all[i]);
    }
    return out;
  };

  /** Rows of one kind whose column falls inside a range. */
  api.only = function (tab, key, value, field, from, to) {
    return api.between(tab, field, from, to).filter(function (row) {
      return str_(row[key]) === str_(value);
    });
  };

  /** Rows whose column matches any of a set of values. */
  api.whereIn = function (tab, field, values) {
    var want = {};
    var any = false;
    for (var i = 0; i < (values || []).length; i++) {
      var v = str_(values[i]);
      if (v === '') continue;
      want[v] = 1;
      any = true;
    }
    if (!any) return [];
    var all = api.readAll(tab);
    var out = [];
    for (var j = 0; j < all.length; j++) {
      if (want[str_(all[j][field])]) out.push(all[j]);
    }
    return out;
  };

  api.append = function (tab, obj) {
    var sh = api.sheet(tab);
    var hm = api.headerMap(tab);
    var row = objToRow_(obj, hm.order);
    var target = sh.getLastRow() + 1;
    sh.getRange(target, 1, 1, hm.width).setValues([row]);
    obj._row = target;
    return obj;
  };

  api.appendMany = function (tab, objs) {
    if (!objs || !objs.length) return 0;
    var sh = api.sheet(tab);
    var hm = api.headerMap(tab);
    var rows = [];
    for (var i = 0; i < objs.length; i++) rows.push(objToRow_(objs[i], hm.order));
    var start = sh.getLastRow() + 1;
    sh.getRange(start, 1, rows.length, hm.width).setValues(rows);
    for (var j = 0; j < objs.length; j++) objs[j]._row = start + j;
    return rows.length;
  };

  api.updateRow = function (tab, rowNumber, patch) {
    if (!rowNumber) return null;
    var sh = api.sheet(tab);
    var hm = api.headerMap(tab);
    var range = sh.getRange(rowNumber, 1, 1, hm.width);
    var current = range.getValues()[0];
    for (var key in patch) {
      if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
      if (hm.map[key] === undefined) {
        /* The sheet has no such column and neither does the schema, so
           this value has nowhere to go. Dropping it quietly is how a
           setting can look saved and come back unchanged; say so. */
        throw appError_(CODE.SERVER_ERROR,
          'There is no "' + key + '" column on ' + tab + '.');
      }
      current[hm.map[key]] = sanitizeCell_(patch[key]);
    }
    range.setValues([current]);
    return rowToObj_(current, hm.order, rowNumber);
  };

  api.updateWhere = function (tab, field, value, patch) {
    return api.updateRow(tab, api.findRow(tab, field, value), patch);
  };

  api.deleteWhere = function (tab, field, value) {
    var rows = api.findAllRows(tab, field, value);
    rows.sort(function (a, b) { return b - a; });
    var sh = api.sheet(tab);
    for (var i = 0; i < rows.length; i++) sh.deleteRow(rows[i]);
    return rows.length;
  };

  return api;
}

function Repo_Master() {
  return Repo_(getMasterSheetId_(), MASTER_SCHEMA);
}

function Repo_Tenant(tenantSheetId) {
  var id = str_(tenantSheetId);
  if (!id) {
    throw appError_(CODE.FORBIDDEN,
      'Tenant database could not be resolved for this session.');
  }
  return Repo_(id, TENANT_SCHEMA);
}

/**
 * What a shop's tenant_sheet_id says when the shop IS its own database.
 *
 * On Workers every shop is a Durable Object with its own SQLite file,
 * so there is no separate document to point at and nothing to share or
 * un-share. The column still has to say something, and it has to say
 * the same thing everywhere, or a lookup silently finds no database.
 */
var SELF_DB = 'self';

/**
 * Is a shop's data kept in a Drive document, or in this object?
 *
 * Asked of the service itself rather than of a setting, so it cannot
 * drift out of step with where the code is actually running. On
 * Workers SpreadsheetApp is a stub that throws the moment anything is
 * read off it, which is exactly what this catches.
 */
function hasDriveStorage_() {
  try { return typeof SpreadsheetApp.create === 'function'; }
  catch (e) { return false; }
}

/**
 * A new, private database for one shop.
 *
 * On Apps Script that means a Spreadsheet of its own, made here, moved
 * into the tenant folder and explicitly un-shared - a shop's data is
 * never reachable by link. On Workers the shop already is its database:
 * the object this request is running inside was created for it, so
 * there is nothing to make and nothing to share.
 *
 * Signing up went straight at SpreadsheetApp either way, so on Workers
 * it threw "a tenant is a database, not a spreadsheet" - after the
 * emailed code had been accepted and the account was half made.
 */
function newTenantDb_(tenantId, businessName) {
  if (!hasDriveStorage_()) {
    var own = Repo_Tenant(SELF_DB);
    own.ensureAllTabs();
    return { sheet_id: SELF_DB, repo: own };
  }

  var ss = SpreadsheetApp.create(
    APP.NAME + ' — ' + str_(businessName) + ' [' + str_(tenantId) + ']');
  var sheetId = ss.getId();
  var file = DriveApp.getFileById(sheetId);
  file.moveTo(getTenantFolder_());
  /* Explicitly deny link sharing - tenant data is never publicly reachable. */
  try {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) { /* domain policy may already force this */ }

  var repo = Repo_Tenant(sheetId);
  repo.ensureAllTabs();
  return { sheet_id: sheetId, repo: repo };
}

/**
 * Where a shop's data can be opened, for the master console to link to.
 *
 * Empty when nothing is kept in Drive, because then there is no
 * document to open - and the link built anyway pointed at a Google
 * Sheet that does not exist and never did, with a shop's id in it.
 *
 * The question asked is where the data lives, not what the column
 * happens to say, so a column holding anything at all still yields no
 * link when there is no Drive behind it.
 */
function tenantSheetUrl_(tenantSheetId) {
  var id = str_(tenantSheetId);
  if (!id || id === SELF_DB) return '';
  if (!hasDriveStorage_()) return '';
  return 'https://docs.google.com/spreadsheets/d/' + id + '/edit';
}

/* =============================================================================
 * 7. CACHE + LOCK HELPERS
 * ========================================================================== */

function cache_() {
  return CacheService.getScriptCache();
}

function cacheKey_() {
  return Array.prototype.slice.call(arguments).join(':');
}

function cacheGet_(key) {
  try {
    var raw = cache_().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function cachePut_(key, value, ttl) {
  try {
    var s = JSON.stringify(value);
    /* CacheService holds 100 KB a key. The Worker's own cache is plain
       memory and says so; held to the old limit there, a price list of
       more than a couple of hundred items was read afresh for every bill. */
    if (s.length > (cache_().roomy ? 8000000 : 95000)) return false;
    cache_().put(key, s, ttl || APP.CACHE_TTL.SHORT);
    return true;
  } catch (e) { return false; }
}

function cacheDrop_(key) {
  try { cache_().remove(key); } catch (e) { /* cache misses are never fatal */ }
}

function cacheDropAll_(keys) {
  try { cache_().removeAll(keys); } catch (e) { /* ignore */ }
}

/** Invalidate every cached catalog for one tenant. Call after any write. */
function invalidateTenantCache_(tenantId, what) {
  var buckets = what ? [what]
                     : ['settings', 'products', 'menu', 'rates', 'tables', 'tenant'];
  var keys = [];
  for (var i = 0; i < buckets.length; i++) keys.push(cacheKey_('t', tenantId, buckets[i]));
  cacheDropAll_(keys);
}

/**
 * Serialised critical section. Used for provisioning, invoice/KOT/ticket
 * numbering and token redemption so two tabs can never collide.
 */
function withLock_(fn, waitMs) {
  var lock = LockService.getScriptLock();
  var got = false;
  try {
    got = lock.tryLock(waitMs || APP.LOCK_WAIT_MS);
    if (!got) {
      throw appError_(CODE.RATE_LIMITED,
        'System is busy processing another request. Please try again in a moment.');
    }
    return fn();
  } finally {
    if (got) {
      try { lock.releaseLock(); } catch (e) { /* already released */ }
    }
  }
}

/** Gapless, lock-free-safe counter stored in Tenant_Settings. Call inside withLock_. */
function nextCounter_(repo, key) {
  var rowNum = repo.findRow(TT.SETTINGS, 'setting_key', key);
  var next;
  if (rowNum) {
    var cur = repo.getRow(TT.SETTINGS, rowNum);
    next = num_(cur.setting_value) + 1;
    repo.updateRow(TT.SETTINGS, rowNum, {
      setting_value: next, updated_at: nowIso_(), updated_by: 'system'
    });
  } else {
    next = 1;
    repo.append(TT.SETTINGS, {
      setting_key: key, setting_value: 1, value_type: 'NUMBER',
      updated_at: nowIso_(), updated_by: 'system'
    });
  }
  return next;
}

/* =============================================================================
 * 8. ENVELOPE, ROUTER, RATE LIMITER, RBAC TABLE
 * ========================================================================== */

function ok_(data, meta, message) {
  return {
    ok: true,
    code: CODE.OK,
    message: message || '',
    data: data || {},
    meta: meta || {}
  };
}

function fail_(code, message, data, meta) {
  return {
    ok: false,
    code: code || CODE.SERVER_ERROR,
    message: message || 'Something went wrong.',
    data: data || {},
    meta: meta || {}
  };
}

function errToEnvelope_(err) {
  if (err && err.appCode) {
    return fail_(err.appCode, err.message, err.appData || {});
  }
  var msg = (err && err.message) ? err.message : String(err);
  console.error('UNHANDLED: ' + msg + ' | ' + ((err && err.stack) || ''));
  return fail_(CODE.SERVER_ERROR, 'Server error: ' + msg);
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * POST entry point.
 * The frontend sends Content-Type: text/plain;charset=utf-8 so the browser
 * never fires a CORS preflight. The body is still JSON.
 */
/* Where a request's time actually goes.
 *
 * Without this the only number anybody has is what the browser sees,
 * which is the Apps Script call overhead and the work mixed together -
 * so there is no way to tell whether making the handler faster would
 * change anything at all. PERF counts the sheet reads and writes and
 * what they cost, and it rides back on the envelope. */
var PERF = { on: false, reads: 0, writes: 0, io_ms: 0, started: 0, tabs: {} };

function perfStart_() {
  PERF.on = true; PERF.reads = 0; PERF.writes = 0; PERF.io_ms = 0;
  PERF.tabs = {}; PERF.started = Date.now();
}

function perfIo_(tab, kind, ms) {
  if (!PERF.on) return;
  if (kind === 'write') PERF.writes++; else PERF.reads++;
  PERF.io_ms += ms;
  if (!PERF.tabs[tab]) PERF.tabs[tab] = { n: 0, ms: 0 };
  PERF.tabs[tab].n++;
  PERF.tabs[tab].ms += ms;
}

function perfReport_() {
  if (!PERF.on) return null;
  var total = Date.now() - PERF.started;
  return { ms: total, io_ms: PERF.io_ms, other_ms: total - PERF.io_ms,
           reads: PERF.reads, writes: PERF.writes, tabs: PERF.tabs };
}

function doPost(e) {
  var envelope;
  perfStart_();
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    } else if (e && e.parameter && e.parameter.body) {
      body = JSON.parse(e.parameter.body);
    }
    envelope = handleRequest_(body);
  } catch (err) {
    envelope = errToEnvelope_(err);
  }
  var perf = perfReport_();
  if (perf) {
    if (!envelope.meta) envelope.meta = {};
    envelope.meta.perf = perf;
  }
  return jsonOut_(envelope);
}

/**
 * GET entry point. Serves the health check and the read-only Claude report
 * feed (so it can be polled by a bridge without a session token).
 */
function doGet(e) {
  var envelope;
  try {
    var p = (e && e.parameter) ? e.parameter : {};
    var action = str_(p.action) || 'health';
    if (action === 'health') {
      envelope = ok_({
        app: APP.NAME, version: APP.VERSION, server_time: nowIso_(),
        tz: APP.TZ, configured: !!prop_('MASTER_SHEET_ID')
      });
    } else if (action === 'claude_report_feed') {
      envelope = claudeReportFeed_(p);
    } else {
      envelope = fail_(CODE.VALIDATION_ERROR,
        'GET supports only "health" and "claude_report_feed". Use POST for everything else.');
    }
  } catch (err) {
    envelope = errToEnvelope_(err);
  }
  return jsonOut_(envelope);
}

/** Per-minute sliding window, keyed by session token or client id. */
function rateLimit_(action, identity) {
  var id = str_(identity) || 'anon';
  var bucket = Math.floor(new Date().getTime() / (APP.RATE_LIMIT_WINDOW_SEC * 1000));
  var key = cacheKey_('rl', bucket, sha256b64_(id).substring(0, 16));
  var c = cache_();
  var raw = c.get(key);
  var count = raw ? Number(raw) : 0;
  if (count >= APP.RATE_LIMIT_MAX_CALLS) {
    throw appError_(CODE.RATE_LIMITED,
      'Too many requests. Please wait a few seconds and retry.');
  }
  c.put(key, String(count + 1), APP.RATE_LIMIT_WINDOW_SEC + 5);
}

/**
 * The single request pipeline:
 *   route lookup -> rate limit -> session verify -> tenant resolve ->
 *   status/trial gate -> RBAC -> handler
 */
/**
 * Several actions in one HTTP round trip.
 *
 * Apps Script charges roughly a second of overhead per request regardless of
 * how little work it does, so a screen that needs four reads waits four times
 * for nothing. Batching pays that cost once.
 *
 * Every inner call still goes through handleRequest_, so auth, RBAC, module
 * gating, the soft-lock and rate limiting all apply exactly as they would to
 * a standalone call. One inner failure does not sink the others: each result
 * carries its own envelope.
 */
function api_batch_(payload, ctx) {
  var calls = payload.calls || [];
  if (!calls.length) {
    throw appError_(CODE.VALIDATION_ERROR, 'A batch needs at least one call.');
  }
  if (calls.length > APP.MAX_BATCH_CALLS) {
    throw appError_(CODE.VALIDATION_ERROR,
      'A batch can hold at most ' + APP.MAX_BATCH_CALLS + ' calls.');
  }

  var results = [];
  for (var i = 0; i < calls.length; i++) {
    var call = calls[i] || {};
    var action = str_(call.action);

    if (action === 'batch') {
      results.push(fail_(CODE.VALIDATION_ERROR, 'A batch cannot contain a batch.'));
      continue;
    }
    if (!action) {
      results.push(fail_(CODE.VALIDATION_ERROR, 'No action supplied.'));
      continue;
    }
    /* Some actions are safe only because of what the Worker does before
       it lets them in - checks a payment gateway's signature, or says
       which address a visitor came from. Inside a batch they would have
       skipped that door: anybody signed in to a shop could have told it
       their own plan was paid for. */
    var known = ROUTES_()[action];
    if (known && known.solo) {
      results.push(fail_(CODE.FORBIDDEN, 'That cannot be part of a batch.'));
      continue;
    }

    try {
      results.push(handleRequest_({
        action: action,
        payload: call.payload || {},
        session_token: ctx.token,
        client_id: ctx.client,
        client_hint: ctx.hint
      }));
    } catch (err) {
      results.push(errToEnvelope_(err));
    }
  }

  return ok_({ results: results, count: results.length });
}

function handleRequest_(body) {
  var action = str_(body && body.action);
  if (!action) return fail_(CODE.VALIDATION_ERROR, 'No action supplied.');

  var routes = ROUTES_();
  var route = routes[action];
  if (!route) return fail_(CODE.VALIDATION_ERROR, 'Unknown action: ' + action);

  var payload = (body && body.payload) ? body.payload : {};
  var token = str_((body && body.session_token) || payload.session_token);

  rateLimit_(action, token || str_(body.client_id) || action);

  var ctx = {
    action: action,
    token: token,
    client: str_(body.client_id),
    hint: str_(body.client_hint).substring(0, 120),
    now: new Date()
  };

  /* ---- Public actions ------------------------------------------------- */
  if (route.auth === 'none') {
    return route.fn(payload, ctx);
  }

  /* ---- Authenticated ------------------------------------------------- */
  /*
   * The super admin, asking every shop the same question.
   *
   * Their session lives in the admin object and nowhere else, so no
   * shop can verify it - which is why the console's six fan-out reads
   * (the shop list, the overview, the ledger, orders, tickets, tokens)
   * came back empty from every shop it asked.
   *
   * The Worker verifies the session against the admin object first and
   * only then marks the request, and it strips this mark off anything
   * arriving from outside - a shop object is reachable no other way.
   * That is the same footing checkout_webhook stands on, and like it,
   * the guard is tested rather than trusted.
   */
  if (route.auth === 'super' && body && body.internal_super === true) {
    ctx.session = { user_id: 'SUPER', role: ROLE.SUPER_ADMIN, tenant_id: '',
                    full_name: 'Super Admin' };
    ctx.user_id = 'SUPER';
    ctx.role = ROLE.SUPER_ADMIN;
    return route.fn(payload, ctx);
  }

  var session = verifySession_(token);
  ctx.session = session;
  ctx.user_id = session.user_id;
  ctx.role = session.role;

  if (route.auth === 'super') {
    if (session.role !== ROLE.SUPER_ADMIN) {
      throw appError_(CODE.FORBIDDEN, 'Super Admin access required.');
    }
    return route.fn(payload, ctx);
  }

  /* route.auth === 'session' : tenant-scoped */
  if (session.role === ROLE.SUPER_ADMIN && !str_(session.tenant_id)) {
    throw appError_(CODE.FORBIDDEN,
      'Super Admin has no tenant context. Open a tenant through the Support View first.');
  }

  var tenant = loadTenant_(session.tenant_id);
  if (!tenant) throw appError_(CODE.FORBIDDEN, 'Tenant not found for this session.');

  ctx.tenant = tenant;
  ctx.tenant_id = tenant.tenant_id;
  ctx.repo = Repo_Tenant(tenant.tenant_sheet_id);

  var access = evaluateTenantAccess_(tenant);
  ctx.access = access;

  if (!access.can_read) {
    throw appError_(access.code, access.message, { access: access });
  }

  /* A phone that has joined the shop but has nobody signed in on it holds a
     device session. It is deliberately almost powerless: it may list the
     staff who have a PIN and attempt a sign-in, and nothing else. Routes
     opt in with device:true; every other route refuses it, including the
     ones that carry no role list and would otherwise be open to any
     signed-in session. */
  if (session.role === DEVICE_ROLE) {
    if (!route.device) {
      throw appError_(CODE.UNAUTHORIZED,
        'Sign in on this device before using the app.');
    }
    return route.fn(payload, ctx);
  }

  /* A Super Admin inside a read-only Support View bypasses the tenant role
     matrix for reads only; every write is refused a few lines below. */
  var supportView = (session.role === ROLE.SUPER_ADMIN && session.scope === 'SUPPORT_READONLY');
  if (!supportView && route.roles && route.roles.indexOf(session.role) === -1
      && !screenGrants_(action, sessionGrantedScreens_(session))) {
    throw appError_(CODE.FORBIDDEN,
      'Your role (' + session.role + ') is not allowed to perform this action.');
  }

  /* An owner can switch individual screens off for one person on top of
     their role. Enforced here rather than only in the sidebar, because a
     hidden menu item is a suggestion and this is meant to be a rule. */
  if (!supportView && screenDenied_(action, sessionDeniedScreens_(session))) {
    throw appError_(CODE.FORBIDDEN,
      'Your account does not have access to that part of the app.');
  }

  if (route.module && !moduleEnabled_(tenant, route.module)) {
    throw appError_(CODE.FORBIDDEN,
      'The ' + route.module + ' module is not enabled for this business.');
  }

  /* Soft-lock: reads and exports stay open, new documents are blocked. */
  if (route.write && !access.can_write) {
    throw appError_(access.code, access.message, { access: access });
  }

  /* A Super Admin support session is read-only, always. */
  if (session.scope === 'SUPPORT_READONLY' && route.write) {
    throw appError_(CODE.FORBIDDEN, 'Support View is read-only.');
  }

  touchTenantActivity_(tenant);
  return route.fn(payload, ctx);
}

/**
 * RBAC + routing table. One row per action:
 *   auth   : 'none' | 'session' | 'super'
 *   roles  : allowed tenant roles (omit = every tenant role)
 *   write  : true when the action creates/changes business data
 *            (these are the ones blocked by soft-lock)
 *   module : 'retail' | 'dining' | 'parking' | 'whatsapp_api' | 'claude_reports'
 */
/**
 * What each screen in the app is allowed to ask the server for.
 *
 * A role decides the baseline; an owner can then switch individual screens
 * off for one person - "Ravi takes orders, Ravi does not see the day's
 * takings". Hiding the sidebar entry alone would be decoration, so the
 * same list is enforced here: an action belonging only to a screen that
 * person has been denied is refused, whatever the UI did.
 *
 * Prefixes, because a screen's actions share one. Anything not listed is
 * not screen-specific and is governed by the role matrix alone.
 */
var SCREEN_ACTIONS = {
  DASHBOARD:  ['dashboard_summary'],
  REPORTS:    ['report_', 'reports_catalog', 'gst_summary', 'report_pack'],
  PRODUCTS:   ['product', 'stock_', 'supplier', 'purchase'],
  CUSTOMERS:  ['customer', 'khata_'],
  BILLS:      ['bills_list', 'bill_void', 'bill_get'],
  RETAIL:     ['bill_create', 'bill_hold', 'bill_resume'],
  RETURNS:    ['sales_return'],
  DINING:     ['table', 'kot_', 'order_', 'dining_'],
  KDS:        ['kds_'],
  DELIVERIES: ['delivery_'],
  PARKING:    ['parking_'],
  BUS:        ['bus_'],
  SETTINGS:   ['settings_update']
};

/**
 * What ticking a screen for somebody lets them do, when their role alone
 * would not.
 *
 * The staff screen has always shown a tick beside every part of the app,
 * and ticking one did nothing for a person whose role left it out: a
 * waiter ticked for Billing saw the till, filled a bill, and found Take
 * payment dead. A tick now means what it says.
 *
 * Only day-to-day work can be given this way. Voiding a bill, changing a
 * price in the catalogue, settings, staff and exports stay with the role.
 */
var SCREEN_GRANTS = {
  RETAIL:     ['bill_create', 'bill_hold', 'bill_resume', 'dining_settle', 'customer_save'],
  RETURNS:    ['sales_return_create', 'sales_returns_list', 'sales_return_get'],
  DINING:     ['kot_create', 'kot_cancel', 'table_set_status', 'table_merge', 'table_transfer',
               'table_part_open', 'menu_set_sold_out'],
  KDS:        ['kds_feed', 'kot_set_status', 'kot_print_take'],
  DELIVERIES: ['delivery_list', 'delivery_take', 'delivery_done', 'delivery_set_status',
               'delivery_cancel'],
  PARKING:    ['parking_entry', 'parking_lookup', 'parking_quote', 'parking_exit',
               'parking_passes_list', 'parking_pass_save', 'parking_handover'],
  BUS:        ['bus_trip_seats', 'bus_trip_close', 'bus_fare_quote', 'bus_ticket_issue',
               'bus_tickets_list', 'bus_manifest', 'bus_conductor_board']
};

function screenGrants_(action, granted) {
  for (var i = 0; i < (granted || []).length; i++) {
    var opens = SCREEN_GRANTS[str_(granted[i])];
    if (opens && opens.indexOf(action) !== -1) return true;
  }
  return false;
}

function sessionGrantedScreens_(session) {
  if (session.granted_screens !== undefined) return session.granted_screens || [];
  var user = Repo_Master().findOne(MT.USERS, 'user_id', str_(session.user_id));
  session.granted_screens = user ? (jsonParse_(user.granted_screens, []) || []) : [];
  return session.granted_screens;
}

/** The screens an owner may switch off for one member of staff. */
function deniableScreens_() {
  return Object.keys(SCREEN_ACTIONS);
}

/**
 * The screens this session's user has been switched off.
 *
 * Read from the session cache where possible: this runs on every single
 * request, and reading a user row from the master sheet each time would
 * put a sheet read in front of every call in the app.
 */
function sessionDeniedScreens_(session) {
  if (session.denied_screens !== undefined) return session.denied_screens || [];
  /* Only a session issued before this existed gets here, and only once:
     the answer is kept on the session object for the rest of the call. */
  var user = Repo_Master().findOne(MT.USERS, 'user_id', str_(session.user_id));
  session.denied_screens = user ? (jsonParse_(user.denied_screens, []) || []) : [];
  return session.denied_screens;
}

/** True when this action belongs to a screen this person has been denied. */
function screenDenied_(action, deniedList) {
  if (!deniedList || !deniedList.length) return false;
  for (var i = 0; i < deniedList.length; i++) {
    var prefixes = SCREEN_ACTIONS[str_(deniedList[i])];
    if (!prefixes) continue;
    for (var p = 0; p < prefixes.length; p++) {
      if (action.indexOf(prefixes[p]) === 0) return true;
    }
  }
  return false;
}

function ROUTES_() {
  var ALL = TENANT_ROLES;
  var MGMT = [ROLE.OWNER, ROLE.MANAGER];
  var OWNER_ONLY = [ROLE.OWNER];
  var BILLING = [ROLE.OWNER, ROLE.MANAGER, ROLE.CASHIER];
  var FLOOR = [ROLE.OWNER, ROLE.MANAGER, ROLE.WAITER, ROLE.CASHIER];
  var KITCHEN = [ROLE.OWNER, ROLE.MANAGER, ROLE.KITCHEN, ROLE.WAITER];
  var RIDERS = [ROLE.OWNER, ROLE.MANAGER, ROLE.DELIVERY, ROLE.CASHIER];
  var PARK = [ROLE.OWNER, ROLE.MANAGER, ROLE.PARKING_OP, ROLE.CASHIER];
  /* Who may sell a ticket: the crew in the bus and the clerk at the
     counter. Who may change a fare or a route is MGMT - a conductor
     being able to edit the fare table is how a fare stops being a
     fare. */
  var BUSCREW = [ROLE.OWNER, ROLE.MANAGER, ROLE.CONDUCTOR, ROLE.CASHIER];
  var BOOKS = [ROLE.OWNER, ROLE.MANAGER, ROLE.ACCOUNTANT];

  return {
    /* ---------- public ------------------------------------------------ */
    'health':                 { auth: 'none', fn: api_health_ },
    'batch':                  { auth: 'none', fn: api_batch_ },
    'public_plans':           { auth: 'none', fn: api_publicPlans_ },
    'public_modules':         { auth: 'none', fn: api_publicModules_ },
    'modules_quote':          { auth: 'none', fn: api_modulesQuote_ },
    'demo_lead':              { auth: 'none', fn: api_demoLead_, solo: true },
    'demo_lead_sent':         { auth: 'none', fn: api_demoLeadSent_, solo: true },
    'signup_start':           { auth: 'none', fn: api_signupStart_ },
    'signup_resend_otp':      { auth: 'none', fn: api_signupResendOtp_ },
    'signup_verify_otp':      { auth: 'none', fn: api_signupVerifyOtp_ },
    'login':                  { auth: 'none', fn: api_login_ },
    'device_join':            { auth: 'none', fn: api_deviceJoin_ },
    'device_request_code':    { auth: 'none', fn: api_deviceRequestCode_ },
    /* The plain way in: the shop's ID, a name, a PIN. */
    'shop_staff':             { auth: 'none', fn: api_shopStaff_ },
    /* Removed: it took a shop id, a user id and a PIN from anybody at
       all. A phone proves it belongs to the shop first now, and signs
       its user in through 'device_sign_in'. */
    'forgot_password_start':  { auth: 'none', fn: api_forgotPasswordStart_ },
    'forgot_password_verify': { auth: 'none', fn: api_forgotPasswordVerify_ },

    /* ---------- session basics (never soft-locked) --------------------- */
    'session_me':             { auth: 'session', fn: api_sessionMe_ },
    'logout':                 { auth: 'session', fn: api_logout_ },
    'change_password':        { auth: 'session', fn: api_changePassword_ },
    'set_manager_pin':        { auth: 'session', roles: MGMT, fn: api_setManagerPin_ },

    /* ---------- staff devices ----------------------------------------- *
     * device:true marks the two calls a phone may make before anyone has
     * proved who they are. Everything else refuses a device session. */
    'staff_set_pin':          { auth: 'session', fn: api_staffSetPin_ },
    'device_code_create':     { auth: 'session', roles: MGMT, fn: api_deviceCodeCreate_ },
    'device_staff':           { auth: 'session', device: true, fn: api_deviceStaff_ },
    'device_sign_in':         { auth: 'session', device: true, fn: api_deviceSignIn_ },
    'device_enrol':           { auth: 'session', fn: api_deviceEnrol_ },

    /* ---------- deliveries -------------------------------------------- */
    'delivery_list':          { auth: 'session', roles: RIDERS, module: 'dining',
                                fn: api_deliveryList_ },
    'delivery_take':          { auth: 'session', roles: RIDERS, module: 'dining',
                                write: true, fn: api_deliveryTake_ },
    'delivery_done':          { auth: 'session', roles: RIDERS, module: 'dining',
                                write: true, fn: api_deliveryDone_ },
    'delivery_set_status':    { auth: 'session', roles: RIDERS, module: 'dining',
                                write: true, fn: api_deliverySetStatus_ },
    'delivery_cancel':        { auth: 'session', roles: RIDERS, module: 'dining',
                                write: true, fn: api_deliveryCancel_ },
    /* Names only, for the boxes that ask who is serving and who is riding. */
    'staff_names':            { auth: 'session', roles: ALL, fn: api_staffNames_ },
    'device_list':            { auth: 'session', roles: MGMT, fn: api_deviceList_ },
    'device_revoke':          { auth: 'session', roles: MGMT, fn: api_deviceRevoke_ },
    'device_requests':        { auth: 'session', roles: MGMT, fn: api_deviceRequests_ },
    'device_request_deny':    { auth: 'session', roles: MGMT, fn: api_deviceRequestDeny_ },

    /* ---------- billing / renewal (must work while expired) ------------ */
    'billing_status':         { auth: 'session', fn: api_billingStatus_ },
    'checkout_attach_order':  { auth: 'session', roles: MGMT, write: true, fn: api_checkoutAttachOrder_ },
    /* Called by the Worker alone, after it has checked the gateway's
       signature. INTERNAL_ONLY below keeps it off the public endpoint;
       without that guard anyone could turn a plan on for nothing. */
    'checkout_webhook':       { auth: 'none', fn: api_checkoutWebhook_, solo: true },
    'checkout_start':         { auth: 'session', roles: OWNER_ONLY, fn: api_checkoutStart_ },
    'checkout_confirm':       { auth: 'session', roles: OWNER_ONLY, fn: api_checkoutConfirm_ },
    'token_redeem':           { auth: 'session', roles: OWNER_ONLY, fn: api_tokenRedeem_ },
    'addon_catalog':          { auth: 'session', roles: OWNER_ONLY, fn: api_addonCatalog_ },
    'addon_quote':            { auth: 'session', roles: OWNER_ONLY, fn: api_addonQuote_ },
    'addon_purchase':         { auth: 'session', roles: OWNER_ONLY, fn: api_addonPurchase_ },
    'ticket_create':          { auth: 'session', fn: api_ticketCreate_ },
    'ticket_list':            { auth: 'session', fn: api_ticketList_ },

    /* ---------- staff management --------------------------------------- */
    'staff_list':             { auth: 'session', roles: MGMT, fn: api_staffList_ },
    'staff_create':           { auth: 'session', roles: OWNER_ONLY, write: true, fn: api_staffCreate_ },
    'staff_update':           { auth: 'session', roles: OWNER_ONLY, write: true, fn: api_staffUpdate_ },
    'staff_reset_password':   { auth: 'session', roles: OWNER_ONLY, write: true, fn: api_staffResetPassword_ },
    'staff_set_status':       { auth: 'session', roles: OWNER_ONLY, write: true, fn: api_staffSetStatus_ },

    /* ---------- settings ------------------------------------------------ */
    'settings_get':           { auth: 'session', roles: ALL, fn: api_settingsGet_ },
    'settings_update':        { auth: 'session', roles: MGMT, write: true, fn: api_settingsUpdate_ },

    /* ---------- retail --------------------------------------------------- */
    'products_list':          { auth: 'session', module: 'retail', roles: ALL, fn: api_productsList_ },
    'product_save':           { auth: 'session', module: 'retail', roles: MGMT, write: true, fn: api_productSave_ },
    'barcode_lookup':         { auth: 'session', module: 'retail', roles: MGMT, fn: api_barcodeLookup_ },
    'product_set_status':     { auth: 'session', module: 'retail', roles: MGMT, write: true, fn: api_productSetStatus_ },
    'stock_in':               { auth: 'session', module: 'retail', roles: MGMT, write: true, fn: api_stockIn_ },
    'stock_adjust':           { auth: 'session', module: 'retail', roles: MGMT, write: true, fn: api_stockAdjust_ },
    'stock_ledger_list':      { auth: 'session', module: 'retail', roles: BOOKS, fn: api_stockLedgerList_ },
    'low_stock_list':         { auth: 'session', module: 'retail', roles: ALL, fn: api_lowStockList_ },
    'barcode_labels':         { auth: 'session', module: 'retail', roles: MGMT, fn: api_barcodeLabels_ },
    'suppliers_list':         { auth: 'session', module: 'retail', roles: BOOKS, fn: api_suppliersList_ },
    'supplier_save':          { auth: 'session', module: 'retail', roles: MGMT, write: true, fn: api_supplierSave_ },
    'supplier_payment':       { auth: 'session', module: 'retail', roles: MGMT, write: true, fn: api_supplierPayment_ },
    'supplier_statement':     { auth: 'session', module: 'retail', roles: BOOKS, fn: api_supplierStatement_ },
    'photo_save':             { auth: 'session', module: 'retail', roles: MGMT, write: true, fn: api_photoSave_ },
    'photo_delete':           { auth: 'session', module: 'retail', roles: MGMT, write: true, fn: api_photoDelete_ },
    'photo_index':            { auth: 'session', module: 'retail', roles: ALL, fn: api_photoIndex_ },
    'photo_fetch':            { auth: 'session', module: 'retail', roles: ALL, fn: api_photoFetch_ },
    'customers_list':         { auth: 'session', roles: ALL, fn: api_customersList_ },
    'customer_save':          { auth: 'session', roles: BILLING, write: true, fn: api_customerSave_ },
    'khata_payment':          { auth: 'session', roles: BILLING, write: true, fn: api_khataPayment_ },
    'khata_statement':        { auth: 'session', roles: BOOKS, fn: api_khataStatement_ },

    'bill_create':            { auth: 'session', roles: BILLING, write: true, fn: api_billCreate_ },
    'bill_hold':              { auth: 'session', roles: BILLING, write: true, fn: api_billHold_ },
    'bill_resume':            { auth: 'session', roles: BILLING, fn: api_billResume_ },
    'bill_void':              { auth: 'session', roles: MGMT, write: true, fn: api_billVoid_ },
    'bills_list':             { auth: 'session', roles: ALL, fn: api_billsList_ },
    'bill_get':               { auth: 'session', roles: ALL, fn: api_billGet_ },
    'sales_return_create':    { auth: 'session', roles: BILLING, write: true, fn: api_salesReturnCreate_ },
    'sales_returns_list':     { auth: 'session', roles: BILLING.concat([ROLE.ACCOUNTANT]), fn: api_salesReturnsList_ },
    'sales_return_get':       { auth: 'session', roles: BILLING.concat([ROLE.ACCOUNTANT]), fn: api_salesReturnGet_ },

    /* ---------- dining --------------------------------------------------- */
    'tables_list':            { auth: 'session', module: 'dining', roles: ALL, fn: api_tablesList_ },
    'table_save':             { auth: 'session', module: 'dining', roles: MGMT, write: true, fn: api_tableSave_ },
    'table_set_status':       { auth: 'session', module: 'dining', roles: FLOOR, write: true, fn: api_tableSetStatus_ },
    'table_part_open':        { auth: 'session', module: 'dining', roles: FLOOR, write: true, fn: api_tablePartOpen_ },
    'table_merge':            { auth: 'session', module: 'dining', roles: FLOOR, write: true, fn: api_tableMerge_ },
    'table_transfer':         { auth: 'session', module: 'dining', roles: FLOOR, write: true, fn: api_tableTransfer_ },
    'menu_list':              { auth: 'session', module: 'dining', roles: ALL, fn: api_menuList_ },
    'order_types':            { auth: 'session', module: 'dining', fn: api_orderTypes_ },
    'menu_import_products':   { auth: 'session', module: 'dining', roles: MGMT, write: true,
                                fn: api_menuImportProducts_ },
    'menu_item_save':         { auth: 'session', module: 'dining', roles: MGMT, write: true, fn: api_menuItemSave_ },
    'menu_set_sold_out':      { auth: 'session', module: 'dining', roles: FLOOR, write: true, fn: api_menuSetSoldOut_ },
    'kot_create':             { auth: 'session', module: 'dining', roles: FLOOR, write: true, fn: api_kotCreate_ },
    'kot_list':               { auth: 'session', module: 'dining', roles: ALL, fn: api_kotList_ },
    'kds_feed':               { auth: 'session', module: 'dining', roles: KITCHEN, fn: api_kdsFeed_ },
    'kot_print_take':         { auth: 'session', module: 'dining', roles: KITCHEN.concat([ROLE.CASHIER]), write: true, fn: api_kotPrintTake_ },
    'kot_set_status':         { auth: 'session', module: 'dining', roles: KITCHEN, write: true, fn: api_kotSetStatus_ },
    'kot_cancel':             { auth: 'session', module: 'dining', roles: FLOOR, write: true, fn: api_kotCancel_ },
    'order_get':              { auth: 'session', module: 'dining', roles: ALL, fn: api_orderGet_ },
    'dining_settle':          { auth: 'session', module: 'dining', roles: BILLING, write: true, fn: api_diningSettle_ },
    'waiter_summary':         { auth: 'session', module: 'dining', roles: MGMT, fn: api_waiterSummary_ },

    /* ---------- parking -------------------------------------------------- */
    'parking_rates_list':     { auth: 'session', module: 'parking', roles: ALL, fn: api_parkingRatesList_ },
    'parking_rate_save':      { auth: 'session', module: 'parking', roles: MGMT, write: true, fn: api_parkingRateSave_ },
    'parking_entry':          { auth: 'session', module: 'parking', roles: PARK, write: true, fn: api_parkingEntry_ },
    'parking_lookup':         { auth: 'session', module: 'parking', roles: PARK, fn: api_parkingLookup_ },
    'parking_quote':          { auth: 'session', module: 'parking', roles: PARK, fn: api_parkingQuote_ },
    'parking_exit':           { auth: 'session', module: 'parking', roles: PARK, write: true, fn: api_parkingExit_ },
    'parking_live_list':      { auth: 'session', module: 'parking', roles: ALL, fn: api_parkingLiveList_ },
    'parking_slot_grid':      { auth: 'session', module: 'parking', roles: ALL, fn: api_parkingSlotGrid_ },
    'parking_passes_list':    { auth: 'session', module: 'parking', roles: PARK, fn: api_parkingPassesList_ },
    'parking_pass_save':      { auth: 'session', module: 'parking', roles: PARK, write: true, fn: api_parkingPassSave_ },
    'parking_handover':       { auth: 'session', module: 'parking', roles: PARK, fn: api_parkingHandover_ },

    /* ---------- buses ----------------------------------------------------- */
    'bus_routes_list':        { auth: 'session', module: 'bus', roles: ALL, fn: api_busRoutesList_ },
    'bus_route_save':         { auth: 'session', module: 'bus', roles: MGMT, write: true, fn: api_busRouteSave_ },
    'bus_fleet_list':         { auth: 'session', module: 'bus', roles: ALL, fn: api_busFleetList_ },
    'bus_save':               { auth: 'session', module: 'bus', roles: MGMT, write: true, fn: api_busSave_ },
    'bus_trips_list':         { auth: 'session', module: 'bus', roles: ALL, fn: api_busTripsList_ },
    'bus_trip_save':          { auth: 'session', module: 'bus', roles: MGMT, write: true, fn: api_busTripSave_ },
    'bus_trip_seats':         { auth: 'session', module: 'bus', roles: BUSCREW, fn: api_busTripSeats_ },
    'bus_trip_close':         { auth: 'session', module: 'bus', roles: BUSCREW, write: true, fn: api_busTripClose_ },
    'bus_fare_quote':         { auth: 'session', module: 'bus', roles: BUSCREW, fn: api_busFareQuote_ },
    'bus_ticket_issue':       { auth: 'session', module: 'bus', roles: BUSCREW, write: true, fn: api_busTicketIssue_ },
    'bus_ticket_cancel':      { auth: 'session', module: 'bus', roles: BILLING, write: true, fn: api_busTicketCancel_ },
    'bus_tickets_list':       { auth: 'session', module: 'bus', roles: BUSCREW, fn: api_busTicketsList_ },
    'bus_manifest':           { auth: 'session', module: 'bus', roles: BUSCREW, fn: api_busManifest_ },
    'bus_collection':         { auth: 'session', module: 'bus', roles: BOOKS, fn: api_busCollection_ },
    'bus_conductor_board':    { auth: 'session', module: 'bus', roles: BUSCREW, fn: api_busConductorBoard_ },

    /* ---------- shift / day closing -------------------------------------- */
    'shift_current':          { auth: 'session', roles: ALL, fn: api_shiftCurrent_ },
    'shift_open':             { auth: 'session', roles: BILLING, write: true, fn: api_shiftOpen_ },
    'shift_expense':          { auth: 'session', roles: BILLING, write: true, fn: api_shiftExpense_ },
    'shift_x_report':         { auth: 'session', roles: BILLING, fn: api_shiftXReport_ },
    'shift_close':            { auth: 'session', roles: BILLING, write: true, fn: api_shiftClose_ },
    'z_report_list':          { auth: 'session', roles: BOOKS, fn: api_zReportList_ },

    /* ---------- whatsapp --------------------------------------------------- */
    'wa_build_link':          { auth: 'session', roles: ALL, fn: api_waBuildLink_ },
    'wa_send':                { auth: 'session', module: 'whatsapp_api', roles: BILLING, write: true, fn: api_waSend_ },
    'wa_logs_list':           { auth: 'session', roles: MGMT, fn: api_waLogsList_ },
    'wa_retry_queue':         { auth: 'session', module: 'whatsapp_api', roles: MGMT, write: true, fn: api_waRetryQueue_ },

    /* ---------- reports / dashboard / exports ------------------------------ */
    'dashboard_summary':      { auth: 'session', roles: ALL, fn: api_dashboardSummary_ },
    'gst_summary':            { auth: 'session', roles: BOOKS, fn: api_gstSummary_ },
    'report_pack':            { auth: 'session', module: 'claude_reports', roles: BOOKS, fn: api_reportPack_ },
    'reports_catalog':        { auth: 'session', fn: api_reportsCatalog_ },
    'report_sales_by_day':    { auth: 'session', fn: api_reportSalesByDay_ },
    'report_sales_by_hour':   { auth: 'session', fn: api_reportSalesByHour_ },
    'report_sales_by_weekday':{ auth: 'session', fn: api_reportSalesByWeekday_ },
    'report_item_sales':      { auth: 'session', fn: api_reportItemSales_ },
    'report_category_sales':  { auth: 'session', fn: api_reportCategorySales_ },
    'report_staff_sales':     { auth: 'session', roles: BOOKS, fn: api_reportStaffSales_ },
    'report_stock_valuation': { auth: 'session', fn: api_reportStockValuation_ },
    'report_dead_stock':      { auth: 'session', fn: api_reportDeadStock_ },
    'report_purchase':        { auth: 'session', roles: BOOKS, fn: api_reportPurchase_ },
    'report_khata_ageing':    { auth: 'session', roles: BOOKS, fn: api_reportKhataAgeing_ },
    'report_customer_analysis': { auth: 'session', fn: api_reportCustomerAnalysis_ },
    'report_dining':          { auth: 'session', module: 'dining', fn: api_reportDining_ },
    'report_parking':         { auth: 'session', module: 'parking', fn: api_reportParking_ },
    'report_gstr1':           { auth: 'session', roles: BOOKS, fn: api_reportGstr1_ },
    'report_void_discount':   { auth: 'session', roles: MGMT, fn: api_reportVoidDiscount_ },
    'report_daybook':         { auth: 'session', roles: BOOKS, fn: api_reportDaybook_ },
    'report_profit_loss':     { auth: 'session', roles: BOOKS, fn: api_reportProfitLoss_ },
    'ask_ai_analyst':         { auth: 'session', module: 'claude_reports', roles: BOOKS, fn: api_askAiAnalyst_ },
    'audit_logs_list':        { auth: 'session', roles: MGMT, fn: api_auditLogsList_ },
    'export_tenant_json':     { auth: 'session', roles: OWNER_ONLY, fn: api_exportTenantJson_ },
    'export_csv':             { auth: 'session', roles: BOOKS, fn: api_exportCsv_ },
    'backup_now':             { auth: 'session', roles: OWNER_ONLY, fn: api_backupNow_ },

    /* ---------- super admin console ---------------------------------------- */
    'admin_ping':             { auth: 'super', fn: api_adminPing_ },
    'admin_overview':         { auth: 'super', fn: api_adminOverview_ },
    'admin_tenants_list':     { auth: 'super', fn: api_adminTenantsList_ },
    'admin_tenant_get':       { auth: 'super', fn: api_adminTenantGet_ },
    'admin_tenant_create':    { auth: 'super', fn: api_adminTenantCreate_ },
    'admin_tenant_status':    { auth: 'super', fn: api_adminTenantStatus_ },
    'admin_tenant_extend':    { auth: 'super', fn: api_adminTenantExtend_ },
    'admin_tenant_modules':   { auth: 'super', fn: api_adminTenantModules_ },
    'admin_tenant_credits':   { auth: 'super', fn: api_adminTenantCredits_ },
    'admin_user_reset':       { auth: 'super', fn: api_adminUserReset_ },
    'admin_tokens_generate':  { auth: 'super', fn: api_adminTokensGenerate_ },
    'admin_tokens_list':      { auth: 'super', fn: api_adminTokensList_ },
    'admin_token_assign':     { auth: 'super', fn: api_adminTokenAssign_ },
    'admin_token_revoke':     { auth: 'super', fn: api_adminTokenRevoke_ },
    'admin_ledger_list':      { auth: 'super', fn: api_adminLedgerList_ },
    'admin_plans_list':       { auth: 'super', fn: api_adminPlansList_ },
    'admin_modules_list':     { auth: 'super', fn: api_adminModulesList_ },
    'admin_module_save':      { auth: 'super', fn: api_adminModuleSave_ },
    'admin_pricing_save':     { auth: 'super', fn: api_adminPricingSave_ },
    'admin_orders_list':      { auth: 'super', fn: api_adminOrdersList_ },
    'admin_order_approve':    { auth: 'super', fn: api_adminOrderApprove_ },
    'admin_order_reject':     { auth: 'super', fn: api_adminOrderReject_ },
    'admin_plan_save':        { auth: 'super', fn: api_adminPlanSave_ },
    'admin_tickets_list':     { auth: 'super', fn: api_adminTicketsList_ },
    'admin_ticket_reply':     { auth: 'super', fn: api_adminTicketReply_ },
    'admin_leads_list':       { auth: 'super', fn: api_adminLeadsList_ },
    'admin_lead_update':      { auth: 'super', fn: api_adminLeadUpdate_ },
    'admin_audit_logs':       { auth: 'super', fn: api_adminAuditLogs_ },
    'admin_shop_open':        { auth: 'super', fn: api_adminShopOpen_ },
    'admin_shop_data':        { auth: 'super', fn: api_adminShopData_ },
    'admin_support_view':     { auth: 'super', fn: api_adminSupportView_ },
    'admin_backup':           { auth: 'super', fn: api_adminBackup_ }
  };
}

function api_health_(payload, ctx) {
  return ok_({
    app: APP.NAME,
    version: APP.VERSION,
    server_time: nowIso_(ctx.now),
    tz: APP.TZ,
    fy: fyCode_(ctx.now),
    configured: !!prop_('MASTER_SHEET_ID')
  });
}
