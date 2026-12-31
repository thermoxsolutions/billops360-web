/*************************************************************************
 * TX360 - routes.js  (AUTO-GENERATED - do not edit by hand)
 * -----------------------------------------------------------------------
 * Ye file backend ke ROUTES_() se banti hai, taaki UI bilkul wahi cheezein
 * dikhaye jo server actually allow karta hai.
 *
 * Dobara banane ke liye:  node verify/gen-routes-js.js
 *
 *   auth   : 'none' | 'session' | 'super'
 *   roles  : allowed tenant roles (field na ho to sabhi tenant roles)
 *   write  : true = soft-lock (trial khatam) par block ho jata hai
 *   module : feature flag jo tenant ke liye on hona chahiye
 *************************************************************************/

export const ROUTES = {
  "health": {
    "auth": "none"
  },
  "batch": {
    "auth": "none"
  },
  "public_plans": {
    "auth": "none"
  },
  "public_modules": {
    "auth": "none"
  },
  "modules_quote": {
    "auth": "none"
  },
  "demo_lead": {
    "auth": "none"
  },
  "demo_lead_sent": {
    "auth": "none"
  },
  "signup_start": {
    "auth": "none"
  },
  "signup_resend_otp": {
    "auth": "none"
  },
  "signup_verify_otp": {
    "auth": "none"
  },
  "login": {
    "auth": "none"
  },
  "device_join": {
    "auth": "none"
  },
  "device_request_code": {
    "auth": "none"
  },
  "shop_staff": {
    "auth": "none"
  },
  "forgot_password_start": {
    "auth": "none"
  },
  "forgot_password_verify": {
    "auth": "none"
  },
  "session_me": {
    "auth": "session"
  },
  "logout": {
    "auth": "session"
  },
  "change_password": {
    "auth": "session"
  },
  "set_manager_pin": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "staff_set_pin": {
    "auth": "session"
  },
  "device_code_create": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "device_staff": {
    "auth": "session"
  },
  "device_sign_in": {
    "auth": "session"
  },
  "device_enrol": {
    "auth": "session"
  },
  "delivery_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "DELIVERY",
      "CASHIER"
    ],
    "module": "dining"
  },
  "delivery_take": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "DELIVERY",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "delivery_done": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "DELIVERY",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "delivery_set_status": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "DELIVERY",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "delivery_cancel": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "DELIVERY",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "staff_names": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ]
  },
  "device_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "device_revoke": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "device_requests": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "device_request_deny": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "billing_status": {
    "auth": "session"
  },
  "checkout_attach_order": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true
  },
  "checkout_webhook": {
    "auth": "none"
  },
  "checkout_start": {
    "auth": "session",
    "roles": [
      "OWNER"
    ]
  },
  "checkout_confirm": {
    "auth": "session",
    "roles": [
      "OWNER"
    ]
  },
  "token_redeem": {
    "auth": "session",
    "roles": [
      "OWNER"
    ]
  },
  "addon_catalog": {
    "auth": "session",
    "roles": [
      "OWNER"
    ]
  },
  "addon_quote": {
    "auth": "session",
    "roles": [
      "OWNER"
    ]
  },
  "addon_purchase": {
    "auth": "session",
    "roles": [
      "OWNER"
    ]
  },
  "ticket_create": {
    "auth": "session"
  },
  "ticket_list": {
    "auth": "session"
  },
  "staff_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "staff_create": {
    "auth": "session",
    "roles": [
      "OWNER"
    ],
    "write": true
  },
  "staff_update": {
    "auth": "session",
    "roles": [
      "OWNER"
    ],
    "write": true
  },
  "staff_reset_password": {
    "auth": "session",
    "roles": [
      "OWNER"
    ],
    "write": true
  },
  "staff_set_status": {
    "auth": "session",
    "roles": [
      "OWNER"
    ],
    "write": true
  },
  "settings_get": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ]
  },
  "settings_update": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true
  },
  "products_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "retail"
  },
  "product_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "retail"
  },
  "barcode_lookup": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "module": "retail"
  },
  "product_set_status": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "retail"
  },
  "stock_in": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "retail"
  },
  "stock_adjust": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "retail"
  },
  "stock_ledger_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ],
    "module": "retail"
  },
  "low_stock_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "retail"
  },
  "barcode_labels": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "module": "retail"
  },
  "suppliers_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ],
    "module": "retail"
  },
  "supplier_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "retail"
  },
  "supplier_payment": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "retail"
  },
  "supplier_statement": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ],
    "module": "retail"
  },
  "photo_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "retail"
  },
  "photo_delete": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "retail"
  },
  "photo_index": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "retail"
  },
  "photo_fetch": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "retail"
  },
  "customers_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ]
  },
  "customer_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true
  },
  "khata_payment": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true
  },
  "khata_statement": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "bill_create": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true
  },
  "bill_hold": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true
  },
  "bill_resume": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ]
  },
  "bill_void": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true
  },
  "bills_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ]
  },
  "bill_get": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ]
  },
  "sales_return_create": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true
  },
  "sales_returns_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "ACCOUNTANT"
    ]
  },
  "sales_return_get": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "ACCOUNTANT"
    ]
  },
  "tables_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "dining"
  },
  "table_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "dining"
  },
  "table_set_status": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "table_part_open": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "table_merge": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "table_transfer": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "menu_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "dining"
  },
  "order_types": {
    "auth": "session",
    "module": "dining"
  },
  "menu_import_products": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "dining"
  },
  "menu_item_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "dining"
  },
  "menu_set_sold_out": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "kot_create": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "kot_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "dining"
  },
  "kds_feed": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "KITCHEN",
      "WAITER"
    ],
    "module": "dining"
  },
  "kot_print_take": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "KITCHEN",
      "WAITER",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "kot_set_status": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "KITCHEN",
      "WAITER"
    ],
    "write": true,
    "module": "dining"
  },
  "kot_cancel": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "order_get": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "dining"
  },
  "dining_settle": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true,
    "module": "dining"
  },
  "waiter_summary": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "module": "dining"
  },
  "parking_rates_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "parking"
  },
  "parking_rate_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "parking"
  },
  "parking_entry": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "PARKING_OP",
      "CASHIER"
    ],
    "write": true,
    "module": "parking"
  },
  "parking_lookup": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "PARKING_OP",
      "CASHIER"
    ],
    "module": "parking"
  },
  "parking_quote": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "PARKING_OP",
      "CASHIER"
    ],
    "module": "parking"
  },
  "parking_exit": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "PARKING_OP",
      "CASHIER"
    ],
    "write": true,
    "module": "parking"
  },
  "parking_live_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "parking"
  },
  "parking_slot_grid": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "parking"
  },
  "parking_passes_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "PARKING_OP",
      "CASHIER"
    ],
    "module": "parking"
  },
  "parking_pass_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "PARKING_OP",
      "CASHIER"
    ],
    "write": true,
    "module": "parking"
  },
  "parking_handover": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "PARKING_OP",
      "CASHIER"
    ],
    "module": "parking"
  },
  "bus_routes_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "bus"
  },
  "bus_route_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "bus"
  },
  "bus_fleet_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "bus"
  },
  "bus_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "bus"
  },
  "bus_trips_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ],
    "module": "bus"
  },
  "bus_trip_save": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "bus"
  },
  "bus_trip_seats": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CONDUCTOR",
      "CASHIER"
    ],
    "module": "bus"
  },
  "bus_trip_close": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CONDUCTOR",
      "CASHIER"
    ],
    "write": true,
    "module": "bus"
  },
  "bus_fare_quote": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CONDUCTOR",
      "CASHIER"
    ],
    "module": "bus"
  },
  "bus_ticket_issue": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CONDUCTOR",
      "CASHIER"
    ],
    "write": true,
    "module": "bus"
  },
  "bus_ticket_cancel": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true,
    "module": "bus"
  },
  "bus_tickets_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CONDUCTOR",
      "CASHIER"
    ],
    "module": "bus"
  },
  "bus_manifest": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CONDUCTOR",
      "CASHIER"
    ],
    "module": "bus"
  },
  "bus_collection": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ],
    "module": "bus"
  },
  "bus_conductor_board": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CONDUCTOR",
      "CASHIER"
    ],
    "module": "bus"
  },
  "shift_current": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ]
  },
  "shift_open": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true
  },
  "shift_expense": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true
  },
  "shift_x_report": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ]
  },
  "shift_close": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true
  },
  "z_report_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "wa_build_link": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ]
  },
  "wa_send": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER"
    ],
    "write": true,
    "module": "whatsapp_api"
  },
  "wa_logs_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "wa_retry_queue": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ],
    "write": true,
    "module": "whatsapp_api"
  },
  "dashboard_summary": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
      "KITCHEN",
      "DELIVERY",
      "PARKING_OP",
      "CONDUCTOR",
      "ACCOUNTANT"
    ]
  },
  "gst_summary": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "report_pack": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ],
    "module": "claude_reports"
  },
  "reports_catalog": {
    "auth": "session"
  },
  "report_sales_by_day": {
    "auth": "session"
  },
  "report_sales_by_hour": {
    "auth": "session"
  },
  "report_sales_by_weekday": {
    "auth": "session"
  },
  "report_item_sales": {
    "auth": "session"
  },
  "report_category_sales": {
    "auth": "session"
  },
  "report_staff_sales": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "report_stock_valuation": {
    "auth": "session"
  },
  "report_dead_stock": {
    "auth": "session"
  },
  "report_purchase": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "report_khata_ageing": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "report_customer_analysis": {
    "auth": "session"
  },
  "report_dining": {
    "auth": "session",
    "module": "dining"
  },
  "report_parking": {
    "auth": "session",
    "module": "parking"
  },
  "report_gstr1": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "report_void_discount": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "report_daybook": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "report_profit_loss": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "ask_ai_analyst": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ],
    "module": "claude_reports"
  },
  "audit_logs_list": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER"
    ]
  },
  "export_tenant_json": {
    "auth": "session",
    "roles": [
      "OWNER"
    ]
  },
  "export_csv": {
    "auth": "session",
    "roles": [
      "OWNER",
      "MANAGER",
      "ACCOUNTANT"
    ]
  },
  "backup_now": {
    "auth": "session",
    "roles": [
      "OWNER"
    ]
  },
  "admin_ping": {
    "auth": "super"
  },
  "admin_overview": {
    "auth": "super"
  },
  "admin_tenants_list": {
    "auth": "super"
  },
  "admin_tenant_get": {
    "auth": "super"
  },
  "admin_tenant_create": {
    "auth": "super"
  },
  "admin_tenant_status": {
    "auth": "super"
  },
  "admin_tenant_extend": {
    "auth": "super"
  },
  "admin_tenant_modules": {
    "auth": "super"
  },
  "admin_tenant_credits": {
    "auth": "super"
  },
  "admin_user_reset": {
    "auth": "super"
  },
  "admin_tokens_generate": {
    "auth": "super"
  },
  "admin_tokens_list": {
    "auth": "super"
  },
  "admin_token_assign": {
    "auth": "super"
  },
  "admin_token_revoke": {
    "auth": "super"
  },
  "admin_ledger_list": {
    "auth": "super"
  },
  "admin_plans_list": {
    "auth": "super"
  },
  "admin_modules_list": {
    "auth": "super"
  },
  "admin_module_save": {
    "auth": "super"
  },
  "admin_pricing_save": {
    "auth": "super"
  },
  "admin_orders_list": {
    "auth": "super"
  },
  "admin_order_approve": {
    "auth": "super"
  },
  "admin_order_reject": {
    "auth": "super"
  },
  "admin_plan_save": {
    "auth": "super"
  },
  "admin_tickets_list": {
    "auth": "super"
  },
  "admin_ticket_reply": {
    "auth": "super"
  },
  "admin_leads_list": {
    "auth": "super"
  },
  "admin_lead_update": {
    "auth": "super"
  },
  "admin_audit_logs": {
    "auth": "super"
  },
  "admin_shop_open": {
    "auth": "super"
  },
  "admin_shop_data": {
    "auth": "super"
  },
  "admin_support_view": {
    "auth": "super"
  },
  "admin_backup": {
    "auth": "super"
  }
};

export const TENANT_ROLES = ["OWNER","MANAGER","CASHIER","WAITER","KITCHEN","DELIVERY","PARKING_OP","CONDUCTOR","ACCOUNTANT"];

/* The screens an owner may switch off for one member of staff, generated
   from the backend's own list so the two cannot drift. */
export const DENIABLE_SCREENS = ["DASHBOARD","REPORTS","PRODUCTS","CUSTOMERS","BILLS","RETAIL","RETURNS","DINING","KDS","DELIVERIES","PARKING","BUS","SETTINGS"];

/* What a tick against a screen opens up for somebody whose role would not
   have covered it. */
export const SCREEN_GRANTS = {
  "RETAIL": [
    "bill_create",
    "bill_hold",
    "bill_resume",
    "dining_settle",
    "customer_save"
  ],
  "RETURNS": [
    "sales_return_create",
    "sales_returns_list",
    "sales_return_get"
  ],
  "DINING": [
    "kot_create",
    "kot_cancel",
    "table_set_status",
    "table_merge",
    "table_transfer",
    "table_part_open",
    "menu_set_sold_out"
  ],
  "KDS": [
    "kds_feed",
    "kot_set_status",
    "kot_print_take"
  ],
  "DELIVERIES": [
    "delivery_list",
    "delivery_take",
    "delivery_done",
    "delivery_set_status",
    "delivery_cancel"
  ],
  "PARKING": [
    "parking_entry",
    "parking_lookup",
    "parking_quote",
    "parking_exit",
    "parking_passes_list",
    "parking_pass_save",
    "parking_handover"
  ],
  "BUS": [
    "bus_trip_seats",
    "bus_trip_close",
    "bus_fare_quote",
    "bus_ticket_issue",
    "bus_tickets_list",
    "bus_manifest",
    "bus_conductor_board"
  ]
};

export const ROLE_LABEL = {
  OWNER: 'Owner',
  MANAGER: 'Manager',
  CASHIER: 'Cashier',
  WAITER: 'Waiter',
  KITCHEN: 'Kitchen',
  DELIVERY: 'Delivery',
  PARKING_OP: 'Parking Operator',
  CONDUCTOR: 'Conductor',
  ACCOUNTANT: 'Accountant',
  SUPER_ADMIN: 'Super Admin'
};

export default ROUTES;
