/*******************************************************************************
 * TX360 — Code_Modules.gs
 * -----------------------------------------------------------------------------
 * Business layer. Everything that lives inside a TENANT's own spreadsheet.
 *
 *   1. Settings + shared billing core (used by Retail, Dining and Parking)
 *   2. MODULE 1 — Retail: products, stock, suppliers, khata, bills, returns
 *   3. MODULE 2 — Dining: tables, menu, KOT/KDS, merge/transfer/split, settle
 *   4. MODULE 3 — Parking: rate slabs, entry, exit fare engine, passes
 *   5. Shift / Day closing: X-Report, Z-Report, petty cash, variance
 *   6. WhatsApp engine: Mode A (wa.me) and Mode B (Meta Cloud API + queue)
 *   7. Reports: dashboard, GST summary, Claude report pack + feed, Ask AI
 *   8. Exports and backups: exportTenantFullJson(), CSV, Drive JSON
 *
 * Every function here receives ctx with a server-resolved tenant: ctx.repo is
 * already bound to that tenant's own spreadsheet. No function in this file ever
 * reads tenant_id, tenant_sheet_id or role from the request payload.
 ******************************************************************************/

/* =============================================================================
 * 1. SETTINGS + SHARED BILLING CORE
 * ========================================================================== */

function castSetting_(value, type) {
  switch (str_(type).toUpperCase()) {
    case 'NUMBER': return num_(value);
    case 'BOOL': return bool_(value);
    case 'JSON': return jsonParse_(value, null);
    default: return str_(value);
  }
}

function settingsMap_(ctx) {
  var key = cacheKey_('t', ctx.tenant_id, 'settings');
  var cached = cacheGet_(key);
  if (cached) return cached;
  var rows = ctx.repo.readAll(TT.SETTINGS);
  var map = {};
  for (var i = 0; i < rows.length; i++) {
    var k = str_(rows[i].setting_key);
    if (!k) continue;
    map[k] = castSetting_(rows[i].setting_value, rows[i].value_type);
  }
  cachePut_(key, map, APP.CACHE_TTL.SETTINGS);
  return map;
}

function setting_(map, key, fallback) {
  var v = map[key];
  if (v !== undefined && v !== null && v !== '') return v;
  /* An explicit fallback still wins, so older call sites keep their meaning.
     Everything else falls through to the registry, which is the one place
     a default is written down. */
  if (fallback !== undefined) return fallback;
  return settingDefault_(key);
}

function api_settingsGet_(payload, ctx) {
  var map = settingsMap_(ctx);
  /* What the shop has chosen, over what applies until it chooses. Only
     the first half was sent, so a switch the shop had never touched was
     drawn as its default - on - and read by the rest of the app as not
     being there at all. The kitchen ticket was one: shown as printing by
     itself, and never once doing it. */
  var effective = {};
  var defs = settingsIndex_();
  for (var dk in defs) if (defs.hasOwnProperty(dk)) effective[dk] = defs[dk].def;
  for (var mk in map) {
    if (map.hasOwnProperty(mk) && map[mk] !== '' && map[mk] !== null && map[mk] !== undefined) {
      effective[mk] = map[mk];
    }
  }
  return ok_({
    settings: effective,
    schema: settingsSchemaFor_(ctx, map),
    tenant: publicTenant_(ctx.tenant),
    access: ctx.access,
    states: GST_STATES,
    units: UNITS,
    stations: KOT_STATIONS,
    parking_categories: PARKING_CATEGORIES,
    roles: STAFF_ROLES,
    fy: fyCode_(ctx.now),
    server_time: nowIso_(ctx.now)
  });
}

function api_settingsUpdate_(payload, ctx) {
  requireFields_(payload, ['settings']);
  var incoming = (typeof payload.settings === 'object')
    ? payload.settings : jsonParse_(payload.settings, {});
  if (!incoming) throw appError_(CODE.VALIDATION_ERROR, 'No settings supplied.');

  var repo = ctx.repo;
  var now = nowIso_(ctx.now);
  var changed = [];

  var clean = {};
  for (var key in incoming) {
    if (!Object.prototype.hasOwnProperty.call(incoming, key)) continue;
    var def = settingDef_(key);
    if (!def) {
      /* A key nothing reads is a bug somewhere, not a setting. Say so
         rather than storing it and leaving it to be discovered later. */
      throw appError_(CODE.VALIDATION_ERROR, 'Unknown setting: ' + key);
    }
    if (def.module && !moduleEnabled_(ctx.tenant, def.module)) {
      throw appError_(CODE.FORBIDDEN, def.label + ' belongs to a module you do not have.');
    }
    clean[key] = coerceSetting_(def, incoming[key]);
  }

  /* A required field may be set, but not emptied. */
  for (var rk in clean) {
    if (!Object.prototype.hasOwnProperty.call(clean, rk)) continue;
    var rdef = settingDef_(rk);
    if (rdef.required && str_(clean[rk]) === '') {
      throw appError_(CODE.VALIDATION_ERROR, rdef.label + ' cannot be empty.');
    }
  }

  incoming = clean;

  for (var wkey in incoming) {
    if (!Object.prototype.hasOwnProperty.call(incoming, wkey)) continue;
    var key = wkey;
    var value = incoming[key];
    var type = (typeof value === 'number') ? 'NUMBER'
             : (typeof value === 'boolean') ? 'BOOL'
             : (typeof value === 'object') ? 'JSON' : 'TEXT';
    var store = (type === 'JSON') ? jsonString_(value) : value;

    var rowNum = repo.findRow(TT.SETTINGS, 'setting_key', key);
    if (rowNum) {
      repo.updateRow(TT.SETTINGS, rowNum, {
        setting_value: store, value_type: type, updated_at: now,
        updated_by: ctx.session.user_id
      });
    } else {
      repo.append(TT.SETTINGS, {
        setting_key: key, setting_value: store, value_type: type,
        updated_at: now, updated_by: ctx.session.user_id
      });
    }
    changed.push(key);
  }

  /* Keep the master registry's denormalised copies in step. */
  var masterPatch = {};
  if (incoming['biz.name']) masterPatch.business_name = str_(incoming['biz.name']);
  if (incoming['biz.gstin'] !== undefined) masterPatch.gstin = str_(incoming['biz.gstin']).toUpperCase();
  if (incoming['biz.state_code']) {
    masterPatch.state_code = pad_(str_(incoming['biz.state_code']), 2);
    masterPatch.state_name = stateNameOf_(masterPatch.state_code);
  }
  if (incoming['biz.address'] !== undefined) masterPatch.address = str_(incoming['biz.address']);
  if (incoming['biz.city'] !== undefined) masterPatch.city = str_(incoming['biz.city']);
  if (incoming['biz.pincode'] !== undefined) masterPatch.pincode = str_(incoming['biz.pincode']);
  if (incoming['wa.mode']) masterPatch.wa_mode = oneOf_(incoming['wa.mode'], ['LINK', 'CLOUD_API'], 'wa.mode');
  if (Object.keys(masterPatch).length) {
    masterPatch.updated_at = now;
    Repo_Master().updateWhere(MT.TENANTS, 'tenant_id', ctx.tenant_id, masterPatch);
    invalidateTenantCache_(ctx.tenant_id, 'tenant');
  }

  invalidateTenantCache_(ctx.tenant_id, 'settings');
  tenantAudit_(ctx, { module: 'SETTINGS', action: 'SETTINGS_UPDATE', entity: 'SETTINGS',
                      entity_id: changed.join(','), new_value: jsonString_(incoming) });
  return ok_({ changed: changed, settings: settingsMap_(ctx) }, {}, 'Settings saved.');
}

/** Resolves the current open shift for this user/counter, or '' when none. */
function currentShiftId_(ctx) {
  var rows = ctx.repo.query(TT.SHIFT, function (r) {
    return str_(r.entry_type) === 'SHIFT_OPEN' && str_(r.status) === 'OPEN' &&
           str_(r.user_id) === ctx.session.user_id;
  });
  if (!rows.length) return '';
  rows.sort(function (a, b) { return str_(b.opened_at) < str_(a.opened_at) ? -1 : 1; });
  return str_(rows[0].shift_id);
}

/** FY-sequential, gapless invoice number. MUST be called inside withLock_. */
function nextInvoiceNo_(ctx, settings, dateObj) {
  var fy = fyCode_(dateObj || ctx.now);
  var prefix = str_(setting_(settings, 'invoice.prefix', 'INV'));
  var seq = nextCounter_(ctx.repo, 'counter.invoice.' + fy);
  return { invoice_no: prefix + '/' + fy + '/' + pad_(seq, 4), fy_code: fy, seq: seq };
}

function nextCreditNoteNo_(ctx, dateObj) {
  var fy = fyCode_(dateObj || ctx.now);
  var seq = nextCounter_(ctx.repo, 'counter.creditnote.' + fy);
  return { credit_note_no: 'CRN/' + fy + '/' + pad_(seq, 4), fy_code: fy };
}

/**
 * Returns an existing document when the same idempotency key is replayed.
 *
 * This used to read the key column of the whole tab on every single sale.
 * A shop's first week felt fine and its second year did not: the cost of
 * taking money grew with every bill ever taken, and this is on the locked
 * path, so it slowed every till in the shop at once.
 *
 * A replay is a retry - the same request arriving twice because a network
 * dropped or a cashier pressed the button again. It happens within
 * seconds, so the document it would duplicate is among the most recent
 * ones. Scanning the tail covers every real retry at a fixed cost, and
 * stops the hot path getting slower for ever.
 *
 * The window is wide enough that a till left offline through a whole
 * shift and flushed at closing time still matches.
 */
var IDEMPOTENCY_WINDOW_ROWS = 600;

function findByIdempotency_(ctx, tab, key) {
  var k = str_(key);
  if (!k) return null;
  /* Where the key can be looked up it is, rather than reading the last six
     hundred bills to make sure of every new one. */
  if (ctx.repo.looksUp) return ctx.repo.findOne(tab, 'idempotency_key', k);
  var recent = ctx.repo.lastRows(tab, IDEMPOTENCY_WINDOW_ROWS);
  for (var i = recent.length - 1; i >= 0; i--) {
    if (str_(recent[i].idempotency_key) === k) return recent[i];
  }
  return null;
}

function resolveCustomer_(ctx, input) {
  var out = { customer_id: '', name: 'Walk-in', mobile: '', gstin: '', state_code: '' };
  if (!input) return out;
  var repo = ctx.repo;
  var row = null;
  if (str_(input.customer_id)) {
    row = repo.findOne(TT.CUSTOMERS, 'customer_id', str_(input.customer_id));
  }
  if (!row && str_(input.mobile)) {
    var mob = normalizeMobile_(input.mobile);
    if (mob) row = repo.findOne(TT.CUSTOMERS, 'mobile', mob);
  }
  if (row) {
    return {
      customer_id: str_(row.customer_id), name: str_(row.name),
      mobile: str_(row.mobile), gstin: str_(row.gstin),
      state_code: str_(row.state_code), _row: row._row,
      balance_due: num_(row.balance_due), credit_limit: num_(row.credit_limit),
      total_business: num_(row.total_business)
    };
  }
  /* An unknown state must stay unknown. pad_('', 2) would make it '00',
     which reads as a real state code and then differs from the shop's
     own state - that turned every walk-in bill into an inter-state sale
     and charged IGST where CGST+SGST was due. */
  var rawState = str_(input.state_code);
  var mobile = normalizeMobile_(input.mobile);
  var name = str_(input.name);

  /* Typed at the counter and then thrown away. The name and the number went
     on to the printed bill and nowhere else, so the same person walking in
     a second time started from nothing, and the customer list only ever
     held whoever somebody had entered by hand.

     The number is what makes two visits the same person. A name on its own
     would merge every Ramesh in the town into one account, so a record is
     kept exactly when there is a number to keep it under. */
  if (mobile) {
    var fresh = {
      customer_id: newId_('CUS', 5),
      name: name || 'Customer ' + mobile.slice(-4),
      mobile: mobile,
      email: '',
      gstin: str_(input.gstin).toUpperCase(),
      address: str_(input.address),
      state_code: rawState ? pad_(rawState, 2) : '',
      credit_limit: 0, balance_due: 0, loyalty_points: 0, total_business: 0,
      last_bill_at: '', is_active: true,
      created_at: nowIso_(ctx.now), updated_at: nowIso_(ctx.now),
      notes: 'Added from the billing screen'
    };
    var made = repo.append(TT.CUSTOMERS, fresh);
    return {
      customer_id: str_(made.customer_id), name: str_(made.name),
      mobile: str_(made.mobile), gstin: str_(made.gstin),
      state_code: str_(made.state_code), _row: made._row,
      balance_due: 0, credit_limit: 0, total_business: 0
    };
  }

  return {
    customer_id: '', name: name || 'Walk-in',
    mobile: '', gstin: str_(input.gstin).toUpperCase(),
    state_code: rawState ? pad_(rawState, 2) : ''
  };
}

/* One place that writes a money movement down, so a customer receipt and a
   supplier payment cannot drift into recording different things. */
function recordPayment_(ctx, info) {
  var row = {
    payment_id: newId_('PAY', 6),
    at: nowIso_(ctx.now),
    party_type: str_(info.party_type),
    party_id: str_(info.party_id),
    party_name: str_(info.party_name),
    party_mobile: str_(info.party_mobile),
    direction: str_(info.direction),
    amount: round2_(info.amount),
    mode: str_(info.mode),
    ref_no: str_(info.ref_no),
    balance_before: round2_(info.balance_before),
    balance_after: round2_(info.balance_after),
    bill_id: str_(info.bill_id),
    received_by: str_(ctx.session && ctx.session.full_name),
    notes: str_(info.notes)
  };
  return ctx.repo.append(TT.PAYMENTS, row);
}

/**
 * THE shared bill writer. Retail checkout, dining settle and parking exit all
 * end here, so GST, Z-report, dashboard and exports see one consistent ledger.
 *
 * args = {
 *   source, items[], customer{}, bill_discount_type, bill_discount_value,
 *   service_charge_pct, packaging_charge, tip_amount, payments{cash,upi,card,credit},
 *   order_id, table_name, waiter_user_id, ticket_id, idempotency_key, notes,
 *   bill_status ('COMPLETED'|'HELD'), affect_stock (bool)
 * }
 */
function createBillCore_(ctx, args) {
  var settings = settingsMap_(ctx);
  var repo = ctx.repo;

  if (!args.items || !args.items.length) {
    throw appError_(CODE.VALIDATION_ERROR, 'A bill needs at least one item.');
  }

  var replay = findByIdempotency_(ctx, TT.BILLS, args.idempotency_key);
  if (replay) {
    return { bill: replay, items: repo.findAll(TT.BILL_ITEMS, 'bill_id', replay.bill_id),
             replayed: true };
  }

  var customer = resolveCustomer_(ctx, args.customer);

  /* Some businesses must capture who bought; others would rather not slow
     the queue down. The counter cannot override what the owner set. */
  if (str_(setting_(settings, 'pos.require_customer')) === 'REQUIRED' &&
      args.bill_status === 'COMPLETED' &&
      !customer.customer_id && !str_(customer.mobile)) {
    throw appError_(CODE.VALIDATION_ERROR,
      'This business records a customer on every bill. Add a name or a mobile number.');
  }

  /* IGST is due only when both states are known and they differ. If either
     is unknown - a walk-in, or a shop that has not filled its state in -
     the sale is intra-state, which is what a counter sale almost always
     is, and CGST+SGST apply. */
  var rawHome = str_(setting_(settings, 'biz.state_code', ctx.tenant.state_code));
  var homeState = rawHome ? pad_(rawHome, 2) : '';
  var custState = str_(customer.state_code);
  var placeOfSupply = custState || homeState;
  var interstate = !!custState && !!homeState && custState !== homeState;

  /* Charges are decided by how the order was sold, in one place, so a
     takeaway can never pick up a dine-in service charge by accident. */
  var billOrderType = str_(args.order_type || '').toUpperCase();
  if (ORDER_TYPES.indexOf(billOrderType) === -1) billOrderType = '';
  var typeCharges = billOrderType
    ? orderTypeCharges_(settings, billOrderType, {
        taxable: 0,
        packaging_charge: args.packaging_charge,
        delivery_charge: args.delivery_charge
      })
    : { service_charge: 0, packaging_charge: 0, delivery_charge: 0 };

  var packaging = billOrderType ? typeCharges.packaging_charge : args.packaging_charge;
  var delivery = billOrderType ? typeCharges.delivery_charge : round2_(num_(args.delivery_charge));

  /* Registered or not. Without a GSTIN the shop may not collect GST, so
     no tax is charged and the document stays a Bill of Supply. */
  var shopGstin = str_(setting_(settings, 'biz.gstin', ctx.tenant.gstin));

  var computed = computeBill_(args.items, {
    is_interstate: interstate,
    tax_free: !shopGstin,
    bill_discount_type: args.bill_discount_type,
    bill_discount_value: args.bill_discount_value,
    service_charge_pct: args.service_charge_pct,
    service_charge_amount: args.service_charge_amount,
    /* Delivery rides along with packaging so it is taxed and totalled
       exactly the same way, rather than bolted on after the maths. */
    packaging_charge: round2_(num_(packaging) + num_(delivery)),
    tip_amount: args.tip_amount,
    round_off_enabled: setting_(settings, 'tax.round_off', true)
  });

  /* Discount ceiling: anything above the configured limit needs a manager PIN. */
  var maxPct = num_(setting_(settings, 'pos.discount_needs_pin_above', 100));
  var discPct = computed.totals.gross_amount > 0
    ? (computed.totals.item_discount_total + computed.totals.bill_discount_amount) * 100 /
      computed.totals.gross_amount : 0;
  var pinUser = '';
  if (maxPct > 0 && discPct > maxPct) {
    pinUser = requireManagerPin_(ctx, args.manager_pin);
  }

  var status = str_(args.bill_status).toUpperCase() || 'COMPLETED';
  var pay = args.payments || {};
  var cash = round2_(pay.cash), upi = round2_(pay.upi), card = round2_(pay.card);
  var credit = round2_(pay.credit);
  var net = computed.totals.net_amount;
  var tendered = round2_(cash + upi + card + credit);
  var change = 0;

  if (status === 'COMPLETED') {
    if (tendered < net - 0.01) {
      /* Shortfall falls to khata only when a real customer backs it. */
      if (!customer.customer_id) {
        throw appError_(CODE.VALIDATION_ERROR,
          'Payment of ' + formatInr_(net) + ' is short by ' + formatInr_(net - tendered) +
          '. Add a customer to put the balance on khata.');
      }
      credit = round2_(credit + (net - tendered));
      tendered = net;
    } else if (tendered > net) {
      /* Over-tender is only meaningful in cash; change is given back from the
         drawer, so the cash actually retained is reduced by the change. */
      change = round2_(tendered - net);
      if (cash >= change) {
        cash = round2_(cash - change);
      } else {
        throw appError_(CODE.VALIDATION_ERROR,
          'Digital payments cannot exceed the bill amount. Please correct the split.');
      }
      tendered = net;
    }
    if (credit > 0) {
      if (!customer.customer_id) {
        throw appError_(CODE.VALIDATION_ERROR, 'Credit sales need a saved customer.');
      }
      var limit = num_(customer.credit_limit);
      var newDue = round2_(num_(customer.balance_due) + credit);
      if (limit > 0 && newDue > limit && bool_(setting_(settings, 'credit.block_over_limit'))) {
        throw appError_(CODE.VALIDATION_ERROR,
          'Credit limit exceeded. Limit ' + formatInr_(limit) +
          ', this bill would take the balance to ' + formatInr_(newDue) + '.');
      }
    }
    if (!consumeBillCredit_(ctx.tenant_id)) {
      throw appError_(CODE.TRIAL_EXPIRED,
        'Bill credits exhausted. Redeem a credit token to continue billing.');
    }
  }

  var paymentStatus = (credit <= 0) ? 'PAID'
                    : (round2_(cash + upi + card) > 0 ? 'PARTIAL' : 'CREDIT');

  /* --- numbering + persistence, serialised --- */
  var written = withLock_(function () {
    var numbering = (status === 'COMPLETED')
      ? nextInvoiceNo_(ctx, settings, ctx.now)
      : { invoice_no: 'HOLD-' + randomHex_(3).toUpperCase(), fy_code: fyCode_(ctx.now) };

    var bill = {
      bill_id: newId_('BIL', 6),
      invoice_no: numbering.invoice_no,
      fy_code: numbering.fy_code,
      source: str_(args.source).toUpperCase() || 'RETAIL',
      bill_date: todayStr_(ctx.now),
      bill_time: timeStr_(ctx.now),
      customer_id: customer.customer_id,
      customer_name: customer.name,
      customer_mobile: customer.mobile,
      customer_gstin: customer.gstin,
      place_of_supply: placeOfSupply,
      is_interstate: interstate,
      items_count: computed.totals.items_count,
      gross_amount: computed.totals.gross_amount,
      item_discount_total: computed.totals.item_discount_total,
      bill_discount_type: computed.totals.bill_discount_type,
      bill_discount_value: computed.totals.bill_discount_value,
      bill_discount_amount: computed.totals.bill_discount_amount,
      taxable_amount: computed.totals.taxable_amount,
      cgst_amount: computed.totals.cgst_amount,
      sgst_amount: computed.totals.sgst_amount,
      igst_amount: computed.totals.igst_amount,
      cess_amount: computed.totals.cess_amount,
      service_charge_amount: computed.totals.service_charge_amount,
      packaging_charge: round2_(num_(packaging)),
      order_type: billOrderType,
      order_token: str_(args.order_token),
      delivery_charge: round2_(num_(delivery)),
      delivery_address: str_(args.delivery_address),
      delivery_rider: str_(args.delivery_rider),
      tip_amount: computed.totals.tip_amount,
      round_off: computed.totals.round_off,
      net_amount: net,
      paid_cash: cash, paid_upi: upi, paid_card: card, paid_credit: credit,
      change_returned: change,
      payment_status: status === 'HELD' ? 'PENDING' : paymentStatus,
      bill_status: status,
      void_reason: '',
      order_id: str_(args.order_id),
      table_name: str_(args.table_name),
      waiter_user_id: str_(args.waiter_user_id),
      ticket_id: str_(args.ticket_id),
      shift_id: currentShiftId_(ctx),
      counter_id: str_(setting_(settings, 'pos.counter_id', 'C1')),
      user_id: ctx.session.user_id,
      user_name: ctx.session.full_name,
      idempotency_key: str_(args.idempotency_key),
      created_at: nowIso_(ctx.now),
      updated_at: nowIso_(ctx.now),
      notes: str_(args.notes)
    };
    repo.append(TT.BILLS, bill);

    var itemRows = computed.lines.map(function (L) {
      return {
        row_id: newId_('BIT', 6), bill_id: bill.bill_id, line_no: L.line_no,
        source: bill.source, product_id: L.product_id, sku: L.sku, name: L.name,
        hsn_code: L.hsn_code, unit: L.unit, qty: L.qty, mrp: L.mrp, rate: L.rate,
        tax_inclusive: L.tax_inclusive, gst_rate: L.gst_rate, cess_rate: L.cess_rate,
        discount_type: L.discount_type, discount_value: L.discount_value,
        discount_amount: L.discount_amount, taxable_value: L.taxable_value,
        cgst_amount: L.cgst_amount, sgst_amount: L.sgst_amount,
        igst_amount: L.igst_amount, cess_amount: L.cess_amount,
        line_total: L.line_total, variant: L.variant, addons_json: L.addons_json,
        item_note: L.item_note, station: L.station, batch_no: L.batch_no,
        expiry_date: L.expiry_date, returned_qty: 0
      };
    });
    repo.appendMany(TT.BILL_ITEMS, itemRows);
    return { bill: bill, items: itemRows };
  });

  /* --- stock + khata side effects (outside the lock) --- */
  if (status === 'COMPLETED' && args.affect_stock !== false) {
    applyStockForBill_(ctx, written.bill, written.items, 'SALE');
  }
  if (status === 'COMPLETED' && customer.customer_id) {
    updateCustomerAfterBill_(ctx, customer, net, credit);
  }

  if (pinUser) {
    tenantAudit_(ctx, {
      module: 'RETAIL', action: 'DISCOUNT_ABOVE_LIMIT', entity: 'BILL',
      entity_id: written.bill.bill_id,
      old_value: 'limit ' + maxPct + '%', new_value: round2_(discPct) + '%',
      reason: 'Approved by manager PIN (' + pinUser + ')'
    });
  }

  return { bill: written.bill, items: written.items, replayed: false,
           hsn_summary: hsnSummary_(written.items) };
}

/** Writes Stock_Ledger rows and moves Products_Inventory.current_stock. */
function applyStockForBill_(ctx, bill, items, type) {
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);
  var allowNegative = bool_(setting_(settings, 'pos.allow_negative_stock', false));
  var ledgerRows = [];

  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!str_(it.product_id)) continue;             /* dining/parking lines carry no stock */
    var pRow = repo.findRow(TT.PRODUCTS, 'product_id', it.product_id);
    if (!pRow) continue;
    var product = repo.getRow(TT.PRODUCTS, pRow);
    var qty = num_(it.qty);
    var outQty = (type === 'SALE') ? qty : 0;
    var inQty = (type === 'SALE') ? 0 : qty;
    var balance = round2_(num_(product.current_stock) - outQty + inQty);

    if (type === 'SALE' && balance < 0 && !allowNegative) {
      throw appError_(CODE.VALIDATION_ERROR,
        'Not enough stock for "' + str_(product.name) + '". Available: ' +
        num_(product.current_stock) + ' ' + str_(product.unit) + '.');
    }
    repo.updateRow(TT.PRODUCTS, pRow, { current_stock: balance, updated_at: nowIso_(ctx.now) });
    ledgerRows.push({
      ledger_id: newId_('STK', 6), at: nowIso_(ctx.now), product_id: it.product_id,
      sku: str_(it.sku), type: type, qty_in: inQty, qty_out: outQty,
      balance_after: balance, rate: num_(it.rate), ref_type: 'BILL',
      ref_id: bill.bill_id, supplier_id: '', batch_no: str_(it.batch_no),
      expiry_date: str_(it.expiry_date), reason: '', user_id: ctx.session.user_id
    });
  }
  if (ledgerRows.length) repo.appendMany(TT.STOCK, ledgerRows);
  invalidateTenantCache_(ctx.tenant_id, 'products');
  return ledgerRows.length;
}

function updateCustomerAfterBill_(ctx, customer, netAmount, creditAmount) {
  var repo = ctx.repo;
  var rowNum = customer._row || repo.findRow(TT.CUSTOMERS, 'customer_id', customer.customer_id);
  if (!rowNum) return;
  var row = repo.getRow(TT.CUSTOMERS, rowNum);
  repo.updateRow(TT.CUSTOMERS, rowNum, {
    balance_due: round2_(num_(row.balance_due) + num_(creditAmount)),
    total_business: round2_(num_(row.total_business) + num_(netAmount)),
    loyalty_points: Math.floor(num_(row.loyalty_points) + num_(netAmount) / 100),
    last_bill_at: nowIso_(ctx.now),
    updated_at: nowIso_(ctx.now)
  });
}

/* =============================================================================
 * 2. MODULE 1 — RETAIL BILLING, INVENTORY, KHATA
 * ========================================================================== */

/** The products named on a bill, by id. Not the whole price list for four of them. */
function productsOnLines_(ctx, lines) {
  var ids = (lines || []).map(function (l) { return str_(l && l.product_id); });
  var rows = ctx.repo.whereIn(TT.PRODUCTS, 'product_id', ids);
  var byId = {};
  for (var i = 0; i < rows.length; i++) byId[str_(rows[i].product_id)] = rows[i];
  return byId;
}

function productsCached_(ctx) {
  var key = cacheKey_('t', ctx.tenant_id, 'products');
  var cached = cacheGet_(key);
  if (cached) return cached;
  var rows = ctx.repo.readAll(TT.PRODUCTS);
  cachePut_(key, rows, APP.CACHE_TTL.CATALOG);
  return rows;
}

/**
 * ACTION products_list
 * Supports barcode scanner lookups (exact barcode/SKU first), free-text search
 * across name/SKU/HSN/brand, and category filtering.
 */
function api_productsList_(payload, ctx) {
  var all = productsCached_(ctx);
  var q = str_(payload.search).toLowerCase();
  var scan = str_(payload.barcode);
  var category = str_(payload.category);
  var activeOnly = payload.include_inactive ? false : true;

  if (scan) {
    for (var i = 0; i < all.length; i++) {
      if (str_(all[i].barcode) === scan || str_(all[i].sku).toLowerCase() === scan.toLowerCase()) {
        return ok_({ products: [publicProduct_(all[i])], exact: true, count: 1 });
      }
    }
    return ok_({ products: [], exact: false, count: 0 }, {},
                'No product matched that barcode.');
  }

  var out = [];
  var categories = {}, subCategories = {}, brands = {};
  for (var j = 0; j < all.length; j++) {
    var p = all[j];
    if (str_(p.category)) categories[str_(p.category)] = true;
    /* Gathered from every row, active or not, so turning an item off does
       not quietly remove its category from the list people pick from. */
    if (str_(p.sub_category)) subCategories[str_(p.sub_category)] = true;
    if (str_(p.brand)) brands[str_(p.brand)] = true;
    if (activeOnly && !bool_(p.is_active)) continue;
    if (category && str_(p.category) !== category) continue;
    if (q) {
      var hay = (str_(p.name) + ' ' + str_(p.sku) + ' ' + str_(p.barcode) + ' ' +
                 str_(p.hsn_code) + ' ' + str_(p.brand) + ' ' + str_(p.category)).toLowerCase();
      if (hay.indexOf(q) === -1) continue;
    }
    out.push(publicProduct_(p));
  }
  out.sort(function (a, b) { return str_(a.name) < str_(b.name) ? -1 : 1; });
  var limit = Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, APP.MAX_PAGE_SIZE));
  return ok_({
    products: out.slice(0, limit),
    count: out.length,
    categories: Object.keys(categories).sort(),
    sub_categories: Object.keys(subCategories).sort(),
    brands: Object.keys(brands).sort()
  });
}

function publicProduct_(p) {
  return {
    product_id: str_(p.product_id), sku: str_(p.sku), barcode: str_(p.barcode),
    name: str_(p.name), category: str_(p.category),
    sub_category: str_(p.sub_category), brand: str_(p.brand),
    unit: str_(p.unit), hsn_code: str_(p.hsn_code), gst_rate: num_(p.gst_rate),
    cess_rate: num_(p.cess_rate), mrp: num_(p.mrp),
    purchase_price: num_(p.purchase_price), selling_price: num_(p.selling_price),
    tax_inclusive: bool_(p.tax_inclusive), current_stock: num_(p.current_stock),
    low_stock_alert: num_(p.low_stock_alert), batch_no: str_(p.batch_no),
    expiry_date: str_(p.expiry_date), supplier_id: str_(p.supplier_id),
    is_active: bool_(p.is_active), notes: str_(p.notes)
  };
}

/** A date as the reports compare it, or nothing. */
function expiryDate_(value) {
  var d = str_(value).substring(0, 10);
  if (!d) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    throw appError_(CODE.VALIDATION_ERROR, 'The expiry date is not right. Choose it from the calendar.');
  }
  return d;
}

/** How far ahead this shop wants to hear about stock that expires. */
function expiryLimit_(ctx) {
  var days = num_(setting_(settingsMap_(ctx), 'stock.expiry_warn_days'), 30);
  return todayStr_(addDays_(ctx.now, Math.max(0, days)));
}

function api_barcodeLookup_(payload, ctx) {
  var code = str_(payload.code).replace(/\s+/g, '');
  if (!/^[0-9A-Za-z\-\.]{3,40}$/.test(code)) {
    throw appError_(CODE.VALIDATION_ERROR, 'That is not a barcode.');
  }
  var row = ctx.repo.findRow(TT.PRODUCTS, 'barcode', code);
  /* An American pack carries 12 digits, and some readers put a zero in
     front of them. It is the same pack. */
  if (!row && /^0\d{12}$/.test(code)) row = ctx.repo.findRow(TT.PRODUCTS, 'barcode', code.substring(1));
  if (!row && /^\d{12}$/.test(code)) row = ctx.repo.findRow(TT.PRODUCTS, 'barcode', '0' + code);
  return ok_({ code: code, product: row ? publicProduct_(ctx.repo.getRow(TT.PRODUCTS, row)) : null });
}

function api_productSave_(payload, ctx) {
  requireFields_(payload, ['name', 'selling_price']);
  var repo = ctx.repo;
  var unit = str_(payload.unit) || 'pcs';
  if (UNITS.indexOf(unit) === -1) {
    throw appError_(CODE.VALIDATION_ERROR, 'Unit must be one of: ' + UNITS.join(', '));
  }

  var existingRow = str_(payload.product_id)
    ? repo.findRow(TT.PRODUCTS, 'product_id', str_(payload.product_id)) : 0;

  var sku = str_(payload.sku);
  if (!sku) sku = 'SKU' + pad_(nextCounter_(repo, 'counter.sku'), 4);
  var skuClash = repo.findRow(TT.PRODUCTS, 'sku', sku);
  if (skuClash && skuClash !== existingRow) {
    throw appError_(CODE.VALIDATION_ERROR, 'SKU "' + sku + '" is already in use.');
  }
  var barcode = str_(payload.barcode);
  if (barcode) {
    var bcClash = repo.findRow(TT.PRODUCTS, 'barcode', barcode);
    if (bcClash && bcClash !== existingRow) {
      throw appError_(CODE.VALIDATION_ERROR, 'That barcode is already mapped to another product.');
    }
  }

  var now = nowIso_(ctx.now);
  var record = {
    sku: sku, barcode: barcode, name: str_(payload.name),
    category: str_(payload.category), sub_category: str_(payload.sub_category),
    brand: str_(payload.brand), unit: unit,
    hsn_code: str_(payload.hsn_code), gst_rate: num_(payload.gst_rate),
    cess_rate: num_(payload.cess_rate), mrp: round2_(payload.mrp),
    purchase_price: round2_(payload.purchase_price),
    selling_price: round2_(payload.selling_price),
    tax_inclusive: bool_(payload.tax_inclusive),
    low_stock_alert: num_(payload.low_stock_alert,
                          num_(setting_(settingsMap_(ctx), 'stock.low_alert_default'))),
    batch_no: str_(payload.batch_no), expiry_date: expiryDate_(payload.expiry_date),
    supplier_id: str_(payload.supplier_id),
    is_active: payload.is_active === undefined ? true : bool_(payload.is_active),
    updated_at: now, notes: str_(payload.notes)
  };
  /* What the form did not ask about is not wiped by saving it. Changing a
     price used to take the batch, the expiry and the supplier with it. */
  if (existingRow) {
    ['batch_no', 'expiry_date', 'supplier_id', 'notes'].forEach(function (k) {
      if (payload[k] === undefined) delete record[k];
    });
  }

  var saved, action;
  if (existingRow) {
    var before = repo.getRow(TT.PRODUCTS, existingRow);
    if (num_(before.selling_price) !== record.selling_price) {
      tenantAudit_(ctx, { module: 'INVENTORY', action: 'PRICE_OVERRIDE', entity: 'PRODUCT',
                          entity_id: before.product_id, old_value: num_(before.selling_price),
                          new_value: record.selling_price, reason: str_(payload.reason) });
    }
    saved = repo.updateRow(TT.PRODUCTS, existingRow, record);
    action = 'PRODUCT_UPDATE';
  } else {
    record.product_id = newId_('PRD', 5);
    record.opening_stock = num_(payload.opening_stock);
    record.current_stock = num_(payload.opening_stock);
    record.created_at = now;
    saved = repo.append(TT.PRODUCTS, record);
    action = 'PRODUCT_CREATE';
    if (num_(payload.opening_stock) > 0) {
      repo.append(TT.STOCK, {
        ledger_id: newId_('STK', 6), at: now, product_id: record.product_id,
        sku: sku, type: 'OPENING', qty_in: num_(payload.opening_stock), qty_out: 0,
        balance_after: num_(payload.opening_stock), rate: record.purchase_price,
        ref_type: 'MANUAL', ref_id: '', supplier_id: str_(payload.supplier_id),
        batch_no: record.batch_no, expiry_date: record.expiry_date,
        reason: 'Opening stock', user_id: ctx.session.user_id
      });
    }
  }

  mirrorProductToMenu_(ctx, saved);
  invalidateTenantCache_(ctx.tenant_id, 'products');
  tenantAudit_(ctx, { module: 'INVENTORY', action: action, entity: 'PRODUCT',
                      entity_id: str_(saved.product_id), new_value: record.name });
  return ok_({ product: publicProduct_(saved) }, {}, 'Product saved.');
}

/**
 * Keep the dining menu in step with the catalogue.
 *
 * The two lists were unconnected: an item added in Products & Stock simply
 * never appeared on the dining screen, and a shop that sells food and
 * packets both had to enter everything twice and keep two prices in
 * agreement by hand.
 *
 * Only for shops that actually have the dining module. What the kitchen
 * owns - which station it is cooked at, how long it takes, veg or not, the
 * variants - is set on the menu and is never overwritten here; the
 * catalogue owns the name, the price, the tax and whether it is sold at
 * all.
 */
function mirrorProductToMenu_(ctx, product) {
  /* moduleEnabled_ treats anything not explicitly switched off as on,
     which is right for guarding a route and wrong here: it would have
     every retail shop quietly writing menu rows it will never look at.
     Mirroring happens only where dining is actually turned on. */
  var mods = jsonParse_(ctx.tenant && ctx.tenant.modules_json, {}) || {};
  if (mods.dining !== true && mods.dining !== 'true') return null;
  var repo = ctx.repo;
  var productId = str_(product.product_id);
  if (!productId) return null;

  var at = repo.findRow(TT.MENU, 'product_id', productId);
  var shared = {
    product_id: productId,
    name: str_(product.name),
    category: str_(product.category),
    price: num_(product.selling_price),
    gst_rate: num_(product.gst_rate),
    hsn_code: str_(product.hsn_code),
    is_active: bool_(product.is_active),
    updated_at: nowIso_(ctx.now)
  };
  if (at) {
    repo.updateRow(TT.MENU, at, shared);
  } else {
    var fresh = {
      item_id: newId_('MI', 5),
      code: str_(product.sku),
      food_type: 'VEG',
      variants_json: '[]', addons_json: '[]', combo_json: '[]',
      price_takeaway: 0, price_delivery: 0,
      available_in: '', station: 'KITCHEN', prep_minutes: 0,
      is_sold_out: false, description: '', sort_order: 0,
      created_at: nowIso_(ctx.now)
    };
    for (var k in shared) {
      if (Object.prototype.hasOwnProperty.call(shared, k)) fresh[k] = shared[k];
    }
    repo.append(TT.MENU, fresh);
  }
  invalidateTenantCache_(ctx.tenant_id, 'menu');
  return true;
}

function api_productSetStatus_(payload, ctx) {
  requireFields_(payload, ['product_id', 'is_active']);
  var repo = ctx.repo;
  var rowNum = repo.findRow(TT.PRODUCTS, 'product_id', str_(payload.product_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Product not found.');
  var active = bool_(payload.is_active);
  repo.updateRow(TT.PRODUCTS, rowNum, { is_active: active, updated_at: nowIso_(ctx.now) });
  /* Or a product switched off in the catalogue goes on being orderable at
     a table, which is how a sold-out line keeps reaching the kitchen. */
  mirrorProductToMenu_(ctx, repo.getRow(TT.PRODUCTS, rowNum));
  invalidateTenantCache_(ctx.tenant_id, 'products');
  tenantAudit_(ctx, { module: 'INVENTORY', action: active ? 'PRODUCT_ENABLE' : 'PRODUCT_DISABLE',
                      entity: 'PRODUCT', entity_id: str_(payload.product_id),
                      reason: str_(payload.reason) });
  return ok_({}, {}, active ? 'Product enabled.' : 'Product disabled.');
}

/** ACTION stock_in — purchase entry, also updates the supplier ledger. */
function api_stockIn_(payload, ctx) {
  requireFields_(payload, ['items']);
  var repo = ctx.repo;
  var items = payload.items;
  if (!items.length) throw appError_(CODE.VALIDATION_ERROR, 'Add at least one item.');

  /* Stock_Ledger has no idempotency column, so the client key is folded into
     the purchase reference and a replay is detected on that reference. */
  var idemKey = str_(payload.idempotency_key).toUpperCase().replace(/[^A-Z0-9]/g, '');
  var purchaseId = idemKey ? ('PUR-' + idemKey.substring(0, 12)) : newId_('PUR', 6);
  if (idemKey && repo.only(TT.STOCK, 'type', 'PURCHASE', 'ref_id', purchaseId, purchaseId).length) {
    return ok_({ replayed: true, purchase_id: purchaseId }, {}, 'This purchase was already recorded.');
  }
  var now = nowIso_(ctx.now);
  var ledgerRows = [];
  var total = 0;

  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    var pRow = repo.findRow(TT.PRODUCTS, 'product_id', str_(it.product_id));
    if (!pRow) {
      throw appError_(CODE.VALIDATION_ERROR, 'Product not found: ' + str_(it.product_id));
    }
    var product = repo.getRow(TT.PRODUCTS, pRow);
    var qty = num_(it.qty);
    if (qty <= 0) throw appError_(CODE.VALIDATION_ERROR, 'Quantity must be positive.');
    var rate = round2_(it.rate !== undefined ? it.rate : product.purchase_price);
    var balance = round2_(num_(product.current_stock) + qty);
    total = round2_(total + qty * rate);

    var patch = { current_stock: balance, updated_at: now };
    if (rate > 0) patch.purchase_price = rate;
    if (str_(it.batch_no)) patch.batch_no = str_(it.batch_no);
    if (str_(it.expiry_date)) patch.expiry_date = expiryDate_(it.expiry_date);
    if (num_(it.selling_price) > 0) patch.selling_price = round2_(it.selling_price);
    if (num_(it.mrp) > 0) patch.mrp = round2_(it.mrp);
    if (str_(payload.supplier_id)) patch.supplier_id = str_(payload.supplier_id);
    repo.updateRow(TT.PRODUCTS, pRow, patch);

    ledgerRows.push({
      ledger_id: newId_('STK', 6), at: now, product_id: str_(it.product_id),
      sku: str_(product.sku), type: 'PURCHASE', qty_in: qty, qty_out: 0,
      balance_after: balance, rate: rate, ref_type: 'PURCHASE', ref_id: purchaseId,
      supplier_id: str_(payload.supplier_id), batch_no: str_(it.batch_no),
      expiry_date: expiryDate_(it.expiry_date), reason: str_(payload.notes),
      user_id: ctx.session.user_id
    });
  }
  repo.appendMany(TT.STOCK, ledgerRows);

  if (str_(payload.supplier_id)) {
    var sRow = repo.findRow(TT.SUPPLIERS, 'supplier_id', str_(payload.supplier_id));
    if (sRow) {
      var sup = repo.getRow(TT.SUPPLIERS, sRow);
      var paid = round2_(payload.amount_paid);
      var supBefore = num_(sup.current_balance);
      var supAfter = round2_(supBefore + total - paid);
      repo.updateRow(TT.SUPPLIERS, sRow, {
        current_balance: supAfter,
        total_purchases: round2_(num_(sup.total_purchases) + total),
        updated_at: now
      });
      /* Paying part of the bill on the spot is a payment like any other, and
         belongs in the statement next to the purchase it settled. */
      if (paid > 0) {
        recordPayment_(ctx, {
          party_type: 'SUPPLIER', party_id: str_(sup.supplier_id), party_name: str_(sup.name),
          party_mobile: str_(sup.mobile), direction: 'OUT', amount: paid,
          mode: str_(payload.pay_mode) || 'CASH', ref_no: purchaseId,
          balance_before: round2_(supBefore + total), balance_after: supAfter,
          notes: 'Paid with the purchase'
        });
      }
    }
  }

  invalidateTenantCache_(ctx.tenant_id, 'products');
  tenantAudit_(ctx, { module: 'INVENTORY', action: 'STOCK_IN', entity: 'PURCHASE',
                      entity_id: purchaseId, new_value: formatInr_(total),
                      reason: str_(payload.notes) });
  return ok_({ purchase_id: purchaseId, lines: ledgerRows.length,
               total_value: total, total_display: formatInr_(total) },
             {}, 'Stock added for ' + ledgerRows.length + ' item(s).');
}

/** ACTION stock_adjust — reason is mandatory and always audited. */
function api_stockAdjust_(payload, ctx) {
  requireFields_(payload, ['product_id', 'new_stock', 'reason']);
  if (str_(payload.reason).length < 4) {
    throw appError_(CODE.VALIDATION_ERROR, 'Please give a clear reason for the adjustment.');
  }
  var repo = ctx.repo;
  var rowNum = repo.findRow(TT.PRODUCTS, 'product_id', str_(payload.product_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Product not found.');
  var product = repo.getRow(TT.PRODUCTS, rowNum);

  var oldStock = num_(product.current_stock);
  var newStock = num_(payload.new_stock);
  var delta = round2_(newStock - oldStock);
  if (delta === 0) return ok_({}, {}, 'Stock is already at that level.');

  var type = str_(payload.type).toUpperCase() === 'DAMAGE' ? 'DAMAGE' : 'ADJUST';
  repo.updateRow(TT.PRODUCTS, rowNum, { current_stock: newStock, updated_at: nowIso_(ctx.now) });
  repo.append(TT.STOCK, {
    ledger_id: newId_('STK', 6), at: nowIso_(ctx.now), product_id: product.product_id,
    sku: str_(product.sku), type: type, qty_in: delta > 0 ? delta : 0,
    qty_out: delta < 0 ? Math.abs(delta) : 0, balance_after: newStock,
    rate: num_(product.purchase_price), ref_type: 'MANUAL', ref_id: '',
    supplier_id: '', batch_no: str_(product.batch_no),
    expiry_date: str_(product.expiry_date), reason: str_(payload.reason),
    user_id: ctx.session.user_id
  });

  invalidateTenantCache_(ctx.tenant_id, 'products');
  tenantAudit_(ctx, { module: 'INVENTORY', action: 'STOCK_ADJUST', entity: 'PRODUCT',
                      entity_id: product.product_id, old_value: oldStock,
                      new_value: newStock, reason: str_(payload.reason) });
  return ok_({ product_id: product.product_id, old_stock: oldStock, new_stock: newStock,
               delta: delta }, {}, 'Stock adjusted and logged.');
}

function api_stockLedgerList_(payload, ctx) {
  var repo = ctx.repo;
  var productId = str_(payload.product_id);
  var from = str_(payload.from), to = str_(payload.to);
  var rows = productId
    ? repo.findAll(TT.STOCK, 'product_id', productId)
    : repo.lastRows(TT.STOCK, Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, 200)));
  var out = rows.filter(function (r) {
    var d = str_(r.at).substring(0, 10);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
  out.sort(function (a, b) { return str_(b.at) < str_(a.at) ? -1 : 1; });
  return ok_({ ledger: out, count: out.length });
}

function api_lowStockList_(payload, ctx) {
  var all = productsCached_(ctx);
  var out = [];
  for (var i = 0; i < all.length; i++) {
    var p = all[i];
    if (!bool_(p.is_active)) continue;
    var threshold = num_(p.low_stock_alert, 0);
    if (threshold > 0 && num_(p.current_stock) <= threshold) out.push(publicProduct_(p));
  }
  out.sort(function (a, b) { return a.current_stock - b.current_stock; });

  /* Expiry watch, as many days ahead as the shop asked for. */
  var soon = expiryLimit_(ctx);
  var today = todayStr_(ctx.now);
  var expiring = all.filter(function (p) {
    var e = str_(p.expiry_date);
    return e && e <= soon && bool_(p.is_active);
  }).map(function (p) {
    var o = publicProduct_(p);
    o.expired = str_(p.expiry_date) < today;
    return o;
  });

  return ok_({ low_stock: out, count: out.length, expiring: expiring });
}

/** ACTION barcode_labels — data for the printable label sheet. */
function api_barcodeLabels_(payload, ctx) {
  var ids = payload.product_ids || [];
  var all = productsCached_(ctx);
  var byId = {};
  for (var i = 0; i < all.length; i++) byId[str_(all[i].product_id)] = all[i];

  var settings = settingsMap_(ctx);
  var labels = [];
  for (var j = 0; j < ids.length; j++) {
    var p = byId[str_(ids[j].product_id || ids[j])];
    if (!p) continue;
    var copies = num_(ids[j].copies, 1);
    for (var c = 0; c < copies; c++) {
      labels.push({
        name: str_(p.name).substring(0, 28),
        sku: str_(p.sku),
        barcode: str_(p.barcode) || str_(p.sku),
        mrp: num_(p.mrp), mrp_display: formatInr_(p.mrp),
        price: num_(p.selling_price), price_display: formatInr_(p.selling_price),
        unit: str_(p.unit),
        business: str_(setting_(settings, 'biz.name', ctx.tenant.business_name))
      });
    }
  }
  return ok_({ labels: labels, count: labels.length });
}

function api_suppliersList_(payload, ctx) {
  var rows = ctx.repo.readAll(TT.SUPPLIERS);
  var q = str_(payload.search).toLowerCase();
  var out = rows.filter(function (s) {
    if (!q) return true;
    return (str_(s.name) + ' ' + str_(s.mobile) + ' ' + str_(s.gstin)).toLowerCase().indexOf(q) !== -1;
  });
  var payable = 0;
  for (var i = 0; i < rows.length; i++) payable = round2_(payable + num_(rows[i].current_balance));
  return ok_({ suppliers: out, count: out.length, total_payable: payable,
               total_payable_display: formatInr_(payable) });
}

function api_supplierSave_(payload, ctx) {
  requireFields_(payload, ['name']);
  var repo = ctx.repo;
  var now = nowIso_(ctx.now);
  var mobile = str_(payload.mobile) ? normalizeMobile_(payload.mobile) : '';
  if (str_(payload.mobile) && !mobile) {
    throw appError_(CODE.VALIDATION_ERROR, 'Please enter a valid 10-digit mobile number.');
  }
  if (!isGstin_(payload.gstin)) {
    throw appError_(CODE.VALIDATION_ERROR, 'The GSTIN format looks incorrect.');
  }
  var record = {
    name: str_(payload.name), mobile: mobile, email: normalizeEmail_(payload.email),
    gstin: str_(payload.gstin).toUpperCase(), address: str_(payload.address),
    city: str_(payload.city), state_code: pad_(str_(payload.state_code), 2),
    is_active: payload.is_active === undefined ? true : bool_(payload.is_active),
    updated_at: now, notes: str_(payload.notes)
  };
  var rowNum = str_(payload.supplier_id)
    ? repo.findRow(TT.SUPPLIERS, 'supplier_id', str_(payload.supplier_id)) : 0;
  var saved;
  if (rowNum) {
    saved = repo.updateRow(TT.SUPPLIERS, rowNum, record);
  } else {
    record.supplier_id = newId_('SUP', 5);
    record.opening_balance = round2_(payload.opening_balance);
    record.current_balance = round2_(payload.opening_balance);
    record.total_purchases = 0;
    record.created_at = now;
    saved = repo.append(TT.SUPPLIERS, record);
  }
  tenantAudit_(ctx, { module: 'INVENTORY', action: 'SUPPLIER_SAVE', entity: 'SUPPLIER',
                      entity_id: str_(saved.supplier_id), new_value: record.name });
  return ok_({ supplier: saved }, {}, 'Supplier saved.');
}

function api_customersList_(payload, ctx) {
  var repo = ctx.repo;
  var q = str_(payload.search).toLowerCase();
  var mob = normalizeMobile_(payload.mobile);

  if (mob) {
    var hit = repo.findOne(TT.CUSTOMERS, 'mobile', mob);
    return ok_({ customers: hit ? [hit] : [], exact: !!hit, count: hit ? 1 : 0 });
  }
  var rows = repo.readAll(TT.CUSTOMERS);
  var out = rows.filter(function (c) {
    if (payload.dues_only && num_(c.balance_due) <= 0) return false;
    if (!q) return true;
    return (str_(c.name) + ' ' + str_(c.mobile) + ' ' + str_(c.gstin)).toLowerCase().indexOf(q) !== -1;
  });
  out.sort(function (a, b) { return num_(b.balance_due) - num_(a.balance_due); });
  var totalDue = 0;
  for (var i = 0; i < rows.length; i++) totalDue = round2_(totalDue + num_(rows[i].balance_due));
  var limit = Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, APP.MAX_PAGE_SIZE));
  return ok_({ customers: out.slice(0, limit), count: out.length,
               total_due: totalDue, total_due_display: formatInr_(totalDue) });
}

function api_customerSave_(payload, ctx) {
  requireFields_(payload, ['name', 'mobile']);
  var repo = ctx.repo;
  var mobile = normalizeMobile_(payload.mobile);
  if (!mobile) throw appError_(CODE.VALIDATION_ERROR, 'Please enter a valid 10-digit mobile number.');
  if (!isGstin_(payload.gstin)) {
    throw appError_(CODE.VALIDATION_ERROR, 'The GSTIN format looks incorrect.');
  }
  var now = nowIso_(ctx.now);
  var existingRow = str_(payload.customer_id)
    ? repo.findRow(TT.CUSTOMERS, 'customer_id', str_(payload.customer_id)) : 0;
  var mobClash = repo.findRow(TT.CUSTOMERS, 'mobile', mobile);
  if (mobClash && mobClash !== existingRow) {
    throw appError_(CODE.VALIDATION_ERROR, 'Another customer already uses that mobile number.');
  }

  var record = {
    name: str_(payload.name), mobile: mobile, email: normalizeEmail_(payload.email),
    gstin: str_(payload.gstin).toUpperCase(), address: str_(payload.address),
    state_code: pad_(str_(payload.state_code), 2),
    credit_limit: (payload.credit_limit === undefined || payload.credit_limit === '')
      ? round2_(num_(setting_(settingsMap_(ctx), 'credit.default_limit')))
      : round2_(payload.credit_limit),
    is_active: payload.is_active === undefined ? true : bool_(payload.is_active),
    updated_at: now, notes: str_(payload.notes)
  };
  var saved;
  if (existingRow) {
    saved = repo.updateRow(TT.CUSTOMERS, existingRow, record);
  } else {
    record.customer_id = newId_('CUS', 5);
    record.balance_due = round2_(payload.opening_due);
    record.loyalty_points = 0;
    record.total_business = 0;
    record.last_bill_at = '';
    record.created_at = now;
    saved = repo.append(TT.CUSTOMERS, record);
  }
  return ok_({ customer: saved }, {}, 'Customer saved.');
}

/** ACTION khata_payment — records a credit repayment against the ledger. */
function api_khataPayment_(payload, ctx) {
  requireFields_(payload, ['customer_id', 'amount']);
  var amount = round2_(payload.amount);
  if (amount <= 0) throw appError_(CODE.VALIDATION_ERROR, 'Amount must be greater than zero.');

  var repo = ctx.repo;
  var rowNum = repo.findRow(TT.CUSTOMERS, 'customer_id', str_(payload.customer_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Customer not found.');
  var cust = repo.getRow(TT.CUSTOMERS, rowNum);
  var before = num_(cust.balance_due);
  if (amount > before + 0.01) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Amount is more than the outstanding balance of ' + formatInr_(before) + '.');
  }
  /* A shop that sells to other businesses is settled by transfer as
     often as by cash, and the screen has been offering it all along -
     the server was the only thing that did not accept it. */
  var mode = oneOf_(payload.mode || 'CASH', ['CASH', 'UPI', 'CARD', 'BANK'], 'mode');
  var after = round2_(before - amount);
  repo.updateRow(TT.CUSTOMERS, rowNum, { balance_due: after, updated_at: nowIso_(ctx.now) });

  var receipt = {
    receipt_no: 'RCPT-' + compactStamp_(ctx.now) + '-' + pad_(nextCounter_(repo, 'counter.receipt'), 4),
    customer_id: cust.customer_id, customer_name: str_(cust.name),
    customer_mobile: str_(cust.mobile), amount: amount, amount_display: formatInr_(amount),
    mode: mode, balance_before: before, balance_after: after,
    balance_after_display: formatInr_(after), at: nowIso_(ctx.now),
    received_by: ctx.session.full_name
  };
  recordPayment_(ctx, {
    party_type: 'CUSTOMER', party_id: cust.customer_id, party_name: str_(cust.name),
    party_mobile: str_(cust.mobile), direction: 'IN', amount: amount, mode: mode,
    ref_no: receipt.receipt_no, balance_before: before, balance_after: after,
    notes: str_(payload.notes)
  });

  tenantAudit_(ctx, { module: 'RETAIL', action: 'KHATA_PAYMENT', entity: 'CUSTOMER',
                      entity_id: cust.customer_id, old_value: before, new_value: after,
                      reason: mode + ' ' + receipt.receipt_no });
  return ok_({ receipt: receipt }, {},
             formatInr_(amount) + ' received. Balance is now ' + formatInr_(after) + '.');
}

function api_khataStatement_(payload, ctx) {
  requireFields_(payload, ['customer_id']);
  var repo = ctx.repo;
  var cust = repo.findOne(TT.CUSTOMERS, 'customer_id', str_(payload.customer_id));
  if (!cust) throw appError_(CODE.VALIDATION_ERROR, 'Customer not found.');
  var bills = repo.findAll(TT.BILLS, 'customer_id', cust.customer_id);
  bills.sort(function (a, b) {
    return (str_(b.bill_date) + str_(b.bill_time)) < (str_(a.bill_date) + str_(a.bill_time)) ? -1 : 1;
  });
  var rows = bills.map(function (b) {
    return {
      bill_id: b.bill_id, invoice_no: b.invoice_no, date: b.bill_date, time: b.bill_time,
      net_amount: num_(b.net_amount), paid_credit: num_(b.paid_credit),
      payment_status: b.payment_status, bill_status: b.bill_status, source: b.source
    };
  });
  /* A statement that showed only what was bought, never what was paid, could
     not be handed to the customer: the balance at the bottom looked like it
     had come from nowhere. */
  var paid = repo.findAll(TT.PAYMENTS, 'party_id', cust.customer_id).filter(function (r) {
    return str_(r.party_type) === 'CUSTOMER';
  });
  var entries = [];
  for (var b = 0; b < bills.length; b++) {
    var bill = bills[b];
    if (num_(bill.paid_credit) <= 0) continue;
    entries.push({
      at: str_(bill.bill_date) + 'T' + str_(bill.bill_time),
      kind: 'BILL', ref: str_(bill.invoice_no), amount: num_(bill.paid_credit),
      amount_display: formatInr_(num_(bill.paid_credit)), note: 'On khata'
    });
  }
  for (var q = 0; q < paid.length; q++) {
    entries.push({
      at: str_(paid[q].at), kind: 'PAYMENT', ref: str_(paid[q].ref_no),
      amount: num_(paid[q].amount), amount_display: formatInr_(num_(paid[q].amount)),
      note: str_(paid[q].mode)
    });
  }
  var back = repo.findAll(TT.RETURNS, 'customer_id', cust.customer_id);
  for (var rt = 0; rt < back.length; rt++) {
    if (str_(back[rt].refund_mode) !== 'KHATA_ADJUST') continue;
    entries.push({
      at: str_(back[rt].created_at), kind: 'RETURN', ref: str_(back[rt].credit_note_no),
      amount: num_(back[rt].net_amount), amount_display: formatInr_(num_(back[rt].net_amount)),
      note: 'Returned from ' + str_(back[rt].invoice_no)
    });
  }
  entries.sort(function (x, y) { return str_(x.at) < str_(y.at) ? -1 : 1; });
  var running = 0;
  for (var e = 0; e < entries.length; e++) {
    running = round2_(running + (entries[e].kind === 'BILL' ? entries[e].amount : -entries[e].amount));
    entries[e].balance = running;
    entries[e].balance_display = formatInr_(running);
  }

  return ok_({
    customer: cust, bills: rows, count: rows.length,
    ledger: entries, payments: paid.length,
    balance_due: num_(cust.balance_due),
    balance_due_display: formatInr_(cust.balance_due)
  });
}

/** ACTION supplier_payment — money handed to a supplier against what is owed. */
function api_supplierPayment_(payload, ctx) {
  requireFields_(payload, ['supplier_id', 'amount']);
  var amount = round2_(payload.amount);
  if (amount <= 0) throw appError_(CODE.VALIDATION_ERROR, 'Amount must be greater than zero.');

  var repo = ctx.repo;
  var rowNum = repo.findRow(TT.SUPPLIERS, 'supplier_id', str_(payload.supplier_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Supplier not found.');
  var sup = repo.getRow(TT.SUPPLIERS, rowNum);
  var before = num_(sup.current_balance);
  if (amount > before + 0.01) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Amount is more than the ' + formatInr_(before) + ' owed to this supplier.');
  }
  var mode = oneOf_(payload.mode || 'CASH', ['CASH', 'UPI', 'CARD', 'BANK'], 'mode');
  var after = round2_(before - amount);
  repo.updateRow(TT.SUPPLIERS, rowNum, { current_balance: after, updated_at: nowIso_(ctx.now) });

  var ref = 'PV-' + compactStamp_(ctx.now) + '-' + pad_(nextCounter_(repo, 'counter.supplier_pay'), 4);
  recordPayment_(ctx, {
    party_type: 'SUPPLIER', party_id: str_(sup.supplier_id), party_name: str_(sup.name),
    party_mobile: str_(sup.mobile), direction: 'OUT', amount: amount, mode: mode,
    ref_no: ref, balance_before: before, balance_after: after, notes: str_(payload.notes)
  });
  tenantAudit_(ctx, { module: 'INVENTORY', action: 'SUPPLIER_PAYMENT', entity: 'SUPPLIER',
                      entity_id: str_(sup.supplier_id), old_value: before, new_value: after,
                      reason: mode + ' ' + ref });
  return ok_({ voucher_no: ref, amount: amount, amount_display: formatInr_(amount),
               balance_after: after, balance_after_display: formatInr_(after) }, {},
             formatInr_(amount) + ' paid. ' + formatInr_(after) + ' still owed.');
}

/** ACTION supplier_statement — what came in from a supplier, and what went out to them. */
function api_supplierStatement_(payload, ctx) {
  requireFields_(payload, ['supplier_id']);
  var repo = ctx.repo;
  var sup = repo.findOne(TT.SUPPLIERS, 'supplier_id', str_(payload.supplier_id));
  if (!sup) throw appError_(CODE.VALIDATION_ERROR, 'Supplier not found.');

  /* A purchase is one ledger row per item, so they are gathered back into
     the single delivery they arrived as before being shown. */
  var stock = repo.findAll(TT.STOCK, 'supplier_id', str_(sup.supplier_id));
  var byRef = {};
  for (var i = 0; i < stock.length; i++) {
    var r = stock[i];
    if (str_(r.ref_type) !== 'PURCHASE') continue;
    var k = str_(r.ref_id);
    if (!byRef[k]) byRef[k] = { at: str_(r.at), ref: k, amount: 0, lines: 0 };
    byRef[k].amount = round2_(byRef[k].amount + num_(r.qty_in) * num_(r.rate));
    byRef[k].lines++;
  }
  var entries = [];
  for (var key in byRef) {
    if (!Object.prototype.hasOwnProperty.call(byRef, key)) continue;
    entries.push({
      at: byRef[key].at, kind: 'PURCHASE', ref: byRef[key].ref,
      amount: byRef[key].amount, amount_display: formatInr_(byRef[key].amount),
      note: byRef[key].lines + (byRef[key].lines === 1 ? ' item' : ' items')
    });
  }
  var paid = repo.findAll(TT.PAYMENTS, 'party_id', str_(sup.supplier_id)).filter(function (x) {
    return str_(x.party_type) === 'SUPPLIER';
  });
  for (var q = 0; q < paid.length; q++) {
    entries.push({
      at: str_(paid[q].at), kind: 'PAYMENT', ref: str_(paid[q].ref_no),
      amount: num_(paid[q].amount), amount_display: formatInr_(num_(paid[q].amount)),
      note: str_(paid[q].mode)
    });
  }
  entries.sort(function (x, y) { return str_(x.at) < str_(y.at) ? -1 : 1; });
  var running = num_(sup.opening_balance);
  for (var e = 0; e < entries.length; e++) {
    running = round2_(running + (entries[e].kind === 'PURCHASE' ? entries[e].amount : -entries[e].amount));
    entries[e].balance = running;
    entries[e].balance_display = formatInr_(running);
  }

  return ok_({
    supplier: sup, ledger: entries, count: entries.length,
    opening_balance: num_(sup.opening_balance),
    opening_balance_display: formatInr_(num_(sup.opening_balance)),
    balance_due: num_(sup.current_balance),
    balance_due_display: formatInr_(num_(sup.current_balance)),
    total_purchases: num_(sup.total_purchases),
    total_purchases_display: formatInr_(num_(sup.total_purchases))
  });
}

/* ---- Retail bills ---------------------------------------------------- */

/**
 * ACTION bill_create — the POS checkout.
 * Items may be sent with product_id (catalogue) or as free lines (name + rate).
 * Catalogue lines inherit HSN, GST rate and tax mode from the product so a
 * tampered payload cannot lower the tax charged.
 */
function mayChangePrice_(settings, ctx) {
  var who = str_(setting_(settings, 'invoice.price_change', 'OFF')).toUpperCase();
  if (who === 'ALL') return true;
  return who === 'MANAGER' && (ctx.role === ROLE.OWNER || ctx.role === ROLE.MANAGER);
}

function api_billCreate_(payload, ctx) {
  requireFields_(payload, ['items']);
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);
  var byId = productsOnLines_(ctx, payload.items);

  var items = [];
  var repriced = [];
  for (var j = 0; j < payload.items.length; j++) {
    var raw = payload.items[j];
    var p = byId[str_(raw.product_id)];
    /* Somebody typed over the price. The shop says who may; anybody else
       is refused here, whatever their screen let them do. */
    if (p && bool_(raw.price_changed)) {
      if (!mayChangePrice_(settings, ctx)) {
        throw appError_(CODE.FORBIDDEN,
          'Changing a price while billing is not allowed for you. It is set in Settings, Bill & invoice.');
      }
      if (round2_(raw.rate) !== num_(p.selling_price)) {
        repriced.push(str_(p.name) + ' ' + formatInr_(num_(p.selling_price)) + ' -> ' + formatInr_(round2_(raw.rate)));
      }
    }
    items.push({
      source: 'RETAIL',
      product_id: p ? str_(p.product_id) : '',
      sku: p ? str_(p.sku) : str_(raw.sku),
      name: p ? str_(p.name) : str_(raw.name),
      hsn_code: p ? str_(p.hsn_code) : str_(raw.hsn_code),
      unit: p ? str_(p.unit) : (str_(raw.unit) || 'pcs'),
      qty: num_(raw.qty),
      mrp: p ? num_(p.mrp) : num_(raw.mrp),
      rate: raw.rate !== undefined && raw.rate !== ''
        ? round2_(raw.rate) : (p ? num_(p.selling_price) : num_(raw.rate)),
      tax_inclusive: p ? bool_(p.tax_inclusive)
                       : bool_(raw.tax_inclusive !== undefined ? raw.tax_inclusive
                               : setting_(settings, 'tax.inclusive_default', false)),
      gst_rate: p ? num_(p.gst_rate)
                  : num_(raw.gst_rate, num_(setting_(settings, 'tax.default_gst_rate', 5))),
      cess_rate: p ? num_(p.cess_rate) : num_(raw.cess_rate),
      discount_type: str_(raw.discount_type),
      discount_value: num_(raw.discount_value),
      batch_no: p ? str_(p.batch_no) : str_(raw.batch_no),
      expiry_date: p ? str_(p.expiry_date) : str_(raw.expiry_date)
    });
    if (!items[items.length - 1].name) {
      throw appError_(CODE.VALIDATION_ERROR, 'Every line needs a product or a name.');
    }
  }

  /* The billing screen sells counter, takeaway and delivery too, not just
     walk-up retail, and each brings its own charges. A business that never
     set order types up sends nothing and keeps the old plain behaviour. */
  var billType = '';
  if (payload.order_type) billType = requireOrderType_(settings, payload.order_type);

  var token = str_(payload.order_token);
  if (!token && billType && orderTypeDef_(billType).gives_token) {
    token = nextOrderToken_(repo, settings, billType, ctx.now);
  }
  if (billType && orderTypeDef_(billType).needs_address && !str_(payload.delivery_address)) {
    throw appError_(CODE.VALIDATION_ERROR, 'A delivery needs an address.');
  }

  var result = createBillCore_(ctx, {
    source: 'RETAIL',
    items: items,
    customer: payload.customer,
    bill_discount_type: payload.bill_discount_type,
    bill_discount_value: payload.bill_discount_value,
    payments: payload.payments,
    manager_pin: payload.manager_pin,
    idempotency_key: payload.idempotency_key,
    notes: payload.notes,
    order_type: billType,
    order_token: token,
    delivery_address: payload.delivery_address,
    delivery_rider: payload.delivery_rider,
    delivery_charge: payload.delivery_charge,
    packaging_charge: payload.packaging_charge,
    tip_amount: payload.tip_amount,
    bill_status: 'COMPLETED',
    affect_stock: true
  });

  if (!result.replayed) {
    tenantAudit_(ctx, { module: 'RETAIL', action: 'BILL_CREATE', entity: 'BILL',
                        entity_id: result.bill.bill_id,
                        new_value: result.bill.invoice_no + ' ' + formatInr_(result.bill.net_amount) });
    if (repriced.length) {
      tenantAudit_(ctx, { module: 'RETAIL', action: 'PRICE_CHANGED', entity: 'BILL',
                          entity_id: result.bill.bill_id, old_value: result.bill.invoice_no,
                          new_value: repriced.join('; ').substring(0, 400) });
    }
  }
  return ok_({
    bill: result.bill, items: result.items, hsn_summary: result.hsn_summary,
    print: printPayload_(ctx, settings, result.bill, result.items),
    replayed: !!result.replayed
  }, {}, result.replayed ? 'This bill was already saved.'
                         : 'Bill ' + result.bill.invoice_no + ' saved.');
}

/** ACTION bill_hold — parks a cart so the counter can serve the next customer. */
function api_billHold_(payload, ctx) {
  requireFields_(payload, ['items']);
  var settings = settingsMap_(ctx);
  var byId = productsOnLines_(ctx, payload.items);

  var items = payload.items.map(function (raw) {
    var p = byId[str_(raw.product_id)];
    return {
      source: 'RETAIL', product_id: p ? str_(p.product_id) : '',
      sku: p ? str_(p.sku) : str_(raw.sku), name: p ? str_(p.name) : str_(raw.name),
      hsn_code: p ? str_(p.hsn_code) : str_(raw.hsn_code),
      unit: p ? str_(p.unit) : (str_(raw.unit) || 'pcs'), qty: num_(raw.qty),
      mrp: p ? num_(p.mrp) : num_(raw.mrp),
      rate: raw.rate !== undefined && raw.rate !== '' ? round2_(raw.rate)
                                                      : (p ? num_(p.selling_price) : 0),
      tax_inclusive: p ? bool_(p.tax_inclusive) : bool_(raw.tax_inclusive),
      gst_rate: p ? num_(p.gst_rate) : num_(raw.gst_rate),
      cess_rate: p ? num_(p.cess_rate) : num_(raw.cess_rate),
      discount_type: str_(raw.discount_type), discount_value: num_(raw.discount_value)
    };
  });

  var result = createBillCore_(ctx, {
    source: 'RETAIL', items: items, customer: payload.customer,
    bill_discount_type: payload.bill_discount_type,
    bill_discount_value: payload.bill_discount_value,
    payments: {}, idempotency_key: payload.idempotency_key,
    notes: str_(payload.notes) || 'Held cart', bill_status: 'HELD', affect_stock: false
  });
  return ok_({ bill: result.bill, items: result.items }, {},
             'Cart held as ' + result.bill.invoice_no + '.');
}

/** ACTION bill_resume — returns a held cart, or lists all held carts. */
function api_billResume_(payload, ctx) {
  var repo = ctx.repo;
  if (!str_(payload.bill_id)) {
    var held = repo.query(TT.BILLS, function (b) { return str_(b.bill_status) === 'HELD'; });
    held.sort(function (a, b) { return str_(b.created_at) < str_(a.created_at) ? -1 : 1; });
    return ok_({ held_bills: held, count: held.length });
  }
  var bill = repo.findOne(TT.BILLS, 'bill_id', str_(payload.bill_id));
  if (!bill) throw appError_(CODE.VALIDATION_ERROR, 'Held bill not found.');
  if (str_(bill.bill_status) !== 'HELD') {
    throw appError_(CODE.VALIDATION_ERROR, 'That bill is not on hold.');
  }
  var items = repo.findAll(TT.BILL_ITEMS, 'bill_id', bill.bill_id);
  /* The held placeholder is consumed; the checkout writes a fresh invoice. */
  repo.updateWhere(TT.BILLS, 'bill_id', bill.bill_id, {
    bill_status: 'VOID', void_reason: 'Resumed into a new bill', updated_at: nowIso_(ctx.now)
  });
  return ok_({ bill: bill, items: items }, {}, 'Cart restored.');
}

/** ACTION bill_void — manager PIN + mandatory reason, stock is restored. */
function api_billVoid_(payload, ctx) {
  requireFields_(payload, ['bill_id', 'reason']);
  if (str_(payload.reason).length < 4) {
    throw appError_(CODE.VALIDATION_ERROR, 'Please give a clear reason for voiding this bill.');
  }
  var repo = ctx.repo;
  var rowNum = repo.findRow(TT.BILLS, 'bill_id', str_(payload.bill_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Bill not found.');
  var bill = repo.getRow(TT.BILLS, rowNum);
  if (str_(bill.bill_status) === 'VOID') {
    throw appError_(CODE.CONFLICT, 'This bill is already void.');
  }
  /* The goods and the money that came back are already accounted for.
     Voiding on top would count both a second time. */
  if (num_(bill.returned_amount) > 0) {
    throw appError_(CODE.CONFLICT,
      'Items on this bill have been returned. Return the rest of it instead of voiding.');
  }
  /* A PIN on a void is the default, because a cancelled bill is how money
     walks out. A business that trusts its counter can turn it off. */
  var approver = bool_(setting_(settingsMap_(ctx), 'security.void_needs_pin'))
    ? requireManagerPin_(ctx, payload.manager_pin)
    : { user_id: ctx.session.user_id, full_name: ctx.session.full_name };

  var items = repo.findAll(TT.BILL_ITEMS, 'bill_id', bill.bill_id);
  if (str_(bill.bill_status) === 'COMPLETED') {
    applyStockForBill_(ctx, bill, items, 'RETURN_IN');
    if (str_(bill.customer_id)) {
      var cRow = repo.findRow(TT.CUSTOMERS, 'customer_id', bill.customer_id);
      if (cRow) {
        var c = repo.getRow(TT.CUSTOMERS, cRow);
        repo.updateRow(TT.CUSTOMERS, cRow, {
          balance_due: round2_(num_(c.balance_due) - num_(bill.paid_credit)),
          total_business: round2_(num_(c.total_business) - num_(bill.net_amount)),
          updated_at: nowIso_(ctx.now)
        });
      }
    }
  }
  repo.updateRow(TT.BILLS, rowNum, {
    bill_status: 'VOID', void_reason: str_(payload.reason), updated_at: nowIso_(ctx.now)
  });

  tenantAudit_(ctx, { module: 'RETAIL', action: 'BILL_VOID', entity: 'BILL',
                      entity_id: bill.bill_id, old_value: bill.bill_status + ' ' +
                      formatInr_(bill.net_amount), new_value: 'VOID',
                      reason: str_(payload.reason) + ' | PIN by ' + approver });
  return ok_({ bill_id: bill.bill_id, invoice_no: bill.invoice_no }, {},
             'Bill ' + bill.invoice_no + ' voided and stock restored.');
}

function api_billsList_(payload, ctx) {
  var repo = ctx.repo;
  var from = str_(payload.from) || todayStr_(ctx.now);
  var to = str_(payload.to) || todayStr_(ctx.now);
  var source = str_(payload.source).toUpperCase();
  var status = str_(payload.status).toUpperCase();
  var q = str_(payload.search).toLowerCase();

  /* The range goes to the database. This used to read every bill the
     shop had ever cut in order to show one day's, which grew heavier
     every day the shop stayed open. */
  var all = repo.between(TT.BILLS, 'bill_date', from, to);
  var out = [];
  var totals = { net: 0, cash: 0, upi: 0, card: 0, credit: 0, tax: 0, count: 0, voids: 0 };

  for (var i = 0; i < all.length; i++) {
    var b = all[i];
    var d = str_(b.bill_date);
    if (d < from || d > to) continue;
    if (source && str_(b.source) !== source) continue;
    if (status && str_(b.bill_status) !== status) continue;
    if (q) {
      var hay = (str_(b.invoice_no) + ' ' + str_(b.customer_name) + ' ' +
                 str_(b.customer_mobile) + ' ' + str_(b.table_name)).toLowerCase();
      if (hay.indexOf(q) === -1) continue;
    }
    out.push(b);
    if (str_(b.bill_status) === 'VOID') { totals.voids++; continue; }
    if (str_(b.bill_status) !== 'COMPLETED') continue;
    totals.count++;
    totals.net = round2_(totals.net + num_(b.net_amount));
    totals.cash = round2_(totals.cash + num_(b.paid_cash));
    totals.upi = round2_(totals.upi + num_(b.paid_upi));
    totals.card = round2_(totals.card + num_(b.paid_card));
    totals.credit = round2_(totals.credit + num_(b.paid_credit));
    totals.tax = round2_(totals.tax + num_(b.cgst_amount) + num_(b.sgst_amount) +
                         num_(b.igst_amount) + num_(b.cess_amount));
  }
  out.sort(function (a, b) {
    return (str_(b.bill_date) + str_(b.bill_time)) < (str_(a.bill_date) + str_(a.bill_time)) ? -1 : 1;
  });
  var limit = Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, 200));
  return ok_({
    bills: out.slice(0, limit), count: out.length, totals: totals,
    totals_display: { net: formatInr_(totals.net), cash: formatInr_(totals.cash),
                      upi: formatInr_(totals.upi), card: formatInr_(totals.card),
                      credit: formatInr_(totals.credit), tax: formatInr_(totals.tax) },
    range: { from: from, to: to }
  });
}

function api_billGet_(payload, ctx) {
  requireFields_(payload, ['bill_id']);
  var repo = ctx.repo;
  var bill = str_(payload.bill_id).indexOf('/') !== -1
    ? repo.findOne(TT.BILLS, 'invoice_no', str_(payload.bill_id))
    : repo.findOne(TT.BILLS, 'bill_id', str_(payload.bill_id));
  if (!bill) throw appError_(CODE.VALIDATION_ERROR, 'Bill not found.');
  var items = repo.findAll(TT.BILL_ITEMS, 'bill_id', bill.bill_id);
  var settings = settingsMap_(ctx);
  return ok_({
    bill: bill, items: items, hsn_summary: hsnSummary_(items),
    returns: num_(bill.returned_amount) > 0
      ? repo.findAll(TT.RETURNS, 'bill_id', bill.bill_id) : [],
    print: printPayload_(ctx, settings, bill, items)
  });
}

/**
 * Everything the 58 mm / 80 mm / A4 templates need, so the frontend never has
 * to recompute tax or re-fetch business details for a reprint.
 */
/** The line a GST invoice carries when a business prints several copies. */
function copyLabelText_(key) {
  var map = {
    ORIGINAL: 'ORIGINAL FOR RECIPIENT',
    DUPLICATE: 'DUPLICATE FOR SUPPLIER',
    TRIPLICATE: 'TRIPLICATE FOR TRANSPORTER'
  };
  return map[str_(key).toUpperCase()] || '';
}

function printPayload_(ctx, settings, bill, items) {
  return {
    business: {
      name: str_(setting_(settings, 'biz.name', ctx.tenant.business_name)),
      legal_name: str_(setting_(settings, 'biz.legal_name', '')),
      gstin: str_(setting_(settings, 'biz.gstin', '')),
      address: str_(setting_(settings, 'biz.address', '')),
      city: str_(setting_(settings, 'biz.city', '')),
      state_name: str_(setting_(settings, 'biz.state_name', '')),
      state_code: str_(setting_(settings, 'biz.state_code', '')),
      pincode: str_(setting_(settings, 'biz.pincode', '')),
      mobile: str_(setting_(settings, 'biz.mobile', '')),
      email: str_(setting_(settings, 'biz.email', '')),
      fssai_no: str_(setting_(settings, 'biz.fssai_no', '')),
      logo_url: str_(setting_(settings, 'biz.logo_url', ''))
    },
    terms: str_(setting_(settings, 'invoice.terms', '')),
    footer_note: str_(setting_(settings, 'invoice.footer_note', '')),
    upi_id: str_(setting_(settings, 'invoice.upi_id', '')),
    show_upi_qr: bool_(setting_(settings, 'invoice.show_upi_qr', false)),
    copy_label: copyLabelText_(str_(setting_(settings, 'invoice.copy_label'))),
    copies: Math.min(3, Math.max(1, Math.floor(num_(setting_(settings, 'invoice.copies'), 1)))),
    show_biller: bool_(setting_(settings, 'invoice.show_biller')),
    /* Which columns the bill prints. The shop decides; the renderer only
       obeys, so a 58 mm roll and an A4 sheet stay consistent. */
    columns: {
      sno: bool_(setting_(settings, 'invoice.show_sno')),
      mrp: bool_(setting_(settings, 'invoice.show_mrp')),
      discount: bool_(setting_(settings, 'invoice.show_discount_col')),
      hsn: bool_(setting_(settings, 'invoice.show_hsn')),
      batch: bool_(setting_(settings, 'stock.track_batches'))
    },
    savings: bool_(setting_(settings, 'invoice.show_savings'))
      ? round2_(num_(bill.item_discount_total) + num_(bill.bill_discount_amount)) : 0,
    default_size: str_(setting_(settings, 'pos.print_size', '80MM')),
    /* Which of the four designs the shop chose, for each width of paper.
       Blank where it has not chosen for that width, and then the one
       choice there used to be stands for both. */
    receipt_theme_58: str_(setting_(settings, 'invoice.design_58', '')),
    receipt_theme_80: str_(setting_(settings, 'invoice.design_80', '')),
    receipt_theme: str_(setting_(settings, 'pos.receipt_theme', 'CLASSIC')),
    amount_in_words: amountInWords_(num_(bill.net_amount)),
    hsn_summary: hsnSummary_(items),
    tax_breakup: {
      taxable: num_(bill.taxable_amount), cgst: num_(bill.cgst_amount),
      sgst: num_(bill.sgst_amount), igst: num_(bill.igst_amount),
      cess: num_(bill.cess_amount), is_interstate: bool_(bill.is_interstate)
    },
    display: {
      gross: formatInr_(bill.gross_amount), discount: formatInr_(
        num_(bill.item_discount_total) + num_(bill.bill_discount_amount)),
      taxable: formatInr_(bill.taxable_amount), net: formatInr_(bill.net_amount),
      round_off: formatInr_(bill.round_off)
    }
  };
}

/** Indian-English amount in words, used on the A4 tax invoice. */
function amountInWords_(amount) {
  var n = Math.floor(Math.abs(num_(amount)));
  var paise = Math.round((Math.abs(num_(amount)) - n) * 100);
  if (n === 0 && paise === 0) return 'Rupees Zero Only';

  var ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
              'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
              'Seventeen', 'Eighteen', 'Nineteen'];
  var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy',
              'Eighty', 'Ninety'];

  function two(v) {
    if (v < 20) return ones[v];
    return tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : '');
  }
  function three(v) {
    var h = Math.floor(v / 100), r = v % 100;
    return (h ? ones[h] + ' Hundred' + (r ? ' ' : '') : '') + (r ? two(r) : '');
  }

  var parts = [];
  var crore = Math.floor(n / 10000000); n %= 10000000;
  var lakh = Math.floor(n / 100000); n %= 100000;
  var thousand = Math.floor(n / 1000); n %= 1000;
  var hundred = n;

  if (crore) parts.push(three(crore) + ' Crore');
  if (lakh) parts.push(three(lakh) + ' Lakh');
  if (thousand) parts.push(three(thousand) + ' Thousand');
  if (hundred) parts.push(three(hundred));

  var words = 'Rupees ' + (parts.join(' ') || 'Zero');
  if (paise) words += ' and ' + two(paise) + ' Paise';
  return words + ' Only';
}

/**
 * ACTION sales_return_create - goods come back, money or credit goes out.
 *
 * Works from the original bill, line by line, so what is refunded is what
 * was actually paid for that line: after its discount, after its share of
 * a discount on the whole bill, with the tax it carried.
 */
function api_salesReturnCreate_(payload, ctx) {
  requireFields_(payload, ['bill_id', 'items', 'reason']);
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);

  var replay = findByIdempotency_(ctx, TT.RETURNS, payload.idempotency_key);
  if (replay) {
    return ok_({ credit_note: replay, print: creditNotePrint_(ctx, settings, replay),
                 replayed: true }, {}, 'Already recorded.');
  }

  var billRow = repo.findRow(TT.BILLS, 'bill_id', str_(payload.bill_id));
  if (!billRow) throw appError_(CODE.VALIDATION_ERROR, 'Original bill not found.');
  var bill = repo.getRow(TT.BILLS, billRow);
  if (str_(bill.bill_status) !== 'COMPLETED') {
    throw appError_(CODE.VALIDATION_ERROR, 'Only completed bills can be returned.');
  }
  var mode = oneOf_(payload.refund_mode || 'CASH',
                    ['CASH', 'UPI', 'CARD', 'KHATA_ADJUST'], 'refund_mode');
  if (mode === 'KHATA_ADJUST' && !str_(bill.customer_id)) {
    throw appError_(CODE.VALIDATION_ERROR,
      'This bill has no saved customer, so there is no account to put it on.');
  }

  var approver = '';
  if (ctx.role !== ROLE.OWNER && ctx.role !== ROLE.MANAGER
      && bool_(setting_(settings, 'security.return_needs_pin', true))) {
    approver = requireManagerPin_(ctx, payload.manager_pin);
  }

  var billItems = repo.findAll(TT.BILL_ITEMS, 'bill_id', bill.bill_id);
  var byRow = {};
  for (var i = 0; i < billItems.length; i++) byRow[str_(billItems[i].row_id)] = billItems[i];

  /* Everything is checked before anything is written. It used to mark each
     line returned as it went, so a mistake in the third line left the
     first two marked with no credit note to show for it. */
  var lines = [], restockItems = [], marks = [];
  var taxable = 0, cgst = 0, sgst = 0, igst = 0, sum = 0;
  var seen = {};

  for (var j = 0; j < payload.items.length; j++) {
    var req = payload.items[j];
    var src = byRow[str_(req.row_id)];
    if (!src || seen[str_(req.row_id)]) {
      throw appError_(CODE.VALIDATION_ERROR, 'Line not found on the original bill.');
    }
    seen[str_(req.row_id)] = true;
    var qty = num_(req.qty);
    var already = num_(src.returned_qty);
    var available = round2_(num_(src.qty) - already);
    if (qty <= 0 || qty > available + 0.0001) {
      throw appError_(CODE.VALIDATION_ERROR,
        'Return quantity for "' + str_(src.name) + '" must be between 0 and ' + available + '.');
    }
    var ratio = qty / num_(src.qty);
    var line = {
      row_id: str_(src.row_id), product_id: str_(src.product_id), sku: str_(src.sku),
      name: str_(src.name), hsn_code: str_(src.hsn_code), unit: str_(src.unit), qty: qty,
      rate: num_(src.rate), gst_rate: num_(src.gst_rate),
      taxable_value: round2_(num_(src.taxable_value) * ratio),
      cgst_amount: round2_(num_(src.cgst_amount) * ratio),
      sgst_amount: round2_(num_(src.sgst_amount) * ratio),
      igst_amount: round2_(num_(src.igst_amount) * ratio),
      cess_amount: round2_(num_(src.cess_amount) * ratio)
    };
    line.line_total = round2_(line.taxable_value + line.cgst_amount + line.sgst_amount
                              + line.igst_amount + line.cess_amount);
    lines.push(line);
    marks.push({ row_id: line.row_id, returned_qty: round2_(already + qty) });
    restockItems.push({ product_id: line.product_id, sku: line.sku, qty: qty, rate: line.rate,
                        batch_no: str_(src.batch_no), expiry_date: str_(src.expiry_date) });

    taxable = round2_(taxable + line.taxable_value);
    cgst = round2_(cgst + line.cgst_amount);
    sgst = round2_(sgst + line.sgst_amount);
    igst = round2_(igst + line.igst_amount);
    sum = round2_(sum + line.line_total);
  }
  if (!lines.length) throw appError_(CODE.VALIDATION_ERROR, 'Choose at least one item to return.');

  /* The customer paid a rounded figure and is handed a rounded one back,
     and never more over several visits than the bill was for. */
  var before = num_(bill.returned_amount);
  var left = round2_(num_(bill.net_amount) - before);
  var net = bool_(setting_(settings, 'tax.round_off', true)) ? Math.round(sum) : sum;
  if (net > left) net = left;

  var numbering = withLock_(function () { return nextCreditNoteNo_(ctx, ctx.now); });
  var restock = payload.restock === undefined ? true : bool_(payload.restock);

  var creditNote = {
    return_id: newId_('RET', 6),
    credit_note_no: numbering.credit_note_no,
    return_date: todayStr_(ctx.now),
    bill_id: bill.bill_id, invoice_no: str_(bill.invoice_no),
    customer_id: str_(bill.customer_id), customer_name: str_(bill.customer_name),
    items_json: jsonString_(lines), taxable_amount: taxable,
    cgst_amount: cgst, sgst_amount: sgst, igst_amount: igst, net_amount: net,
    round_off: round2_(net - sum), refund_mode: mode,
    restock: restock, reason: str_(payload.reason).substring(0, 200),
    user_id: ctx.session.user_id, user_name: str_(ctx.session.full_name),
    shift_id: currentShiftId_(ctx), source: str_(bill.source) || 'RETAIL', approved_by: approver,
    created_at: nowIso_(ctx.now), idempotency_key: str_(payload.idempotency_key)
  };
  repo.append(TT.RETURNS, creditNote);
  for (var m = 0; m < marks.length; m++) {
    repo.updateWhere(TT.BILL_ITEMS, 'row_id', marks[m].row_id,
                     { returned_qty: marks[m].returned_qty });
  }
  repo.updateRow(TT.BILLS, billRow, { returned_amount: round2_(before + net),
                                      updated_at: nowIso_(ctx.now) });

  if (restock) {
    applyStockForBill_(ctx, { bill_id: creditNote.return_id }, restockItems, 'RETURN_IN');
  }
  var cRow = str_(bill.customer_id)
    ? repo.findRow(TT.CUSTOMERS, 'customer_id', bill.customer_id) : 0;
  if (cRow) {
    var c = repo.getRow(TT.CUSTOMERS, cRow);
    var patch = { total_business: round2_(num_(c.total_business) - net),
                  updated_at: nowIso_(ctx.now) };
    if (mode === 'KHATA_ADJUST') patch.balance_due = round2_(num_(c.balance_due) - net);
    repo.updateRow(TT.CUSTOMERS, cRow, patch);
  }

  tenantAudit_(ctx, { module: 'RETAIL', action: 'SALES_RETURN', entity: 'BILL',
                      entity_id: bill.bill_id, old_value: str_(bill.invoice_no),
                      new_value: creditNote.credit_note_no + ' ' + formatInr_(net),
                      reason: str_(payload.reason) + (approver ? ' | PIN by ' + approver : '') });
  return ok_({ credit_note: creditNote, lines: lines, net_display: formatInr_(net),
               print: creditNotePrint_(ctx, settings, creditNote) }, {},
             'Credit note ' + creditNote.credit_note_no + ' created.');
}

/**
 * A credit note, in the shape the bill printer already prints.
 *
 * Same paper, same shop details, same columns - with its own heading, the
 * number of the bill it is against, and no request to pay for anything.
 */
function creditNotePrint_(ctx, settings, note) {
  var items = jsonParse_(note.items_json, []) || [];
  var net = num_(note.net_amount);
  var paid = { CASH: 'paid_cash', UPI: 'paid_upi', CARD: 'paid_card',
               KHATA_ADJUST: 'paid_credit' }[str_(note.refund_mode)];
  var bill = {
    bill_id: str_(note.return_id), invoice_no: str_(note.credit_note_no),
    bill_date: str_(note.return_date), bill_time: str_(note.created_at).substring(11, 16),
    created_at: str_(note.created_at), customer_name: str_(note.customer_name),
    user_name: str_(note.user_name), gross_amount: num_(note.taxable_amount),
    item_discount_total: 0, bill_discount_amount: 0,
    taxable_amount: num_(note.taxable_amount), cgst_amount: num_(note.cgst_amount),
    sgst_amount: num_(note.sgst_amount), igst_amount: num_(note.igst_amount),
    cess_amount: 0, is_interstate: num_(note.igst_amount) > 0,
    round_off: num_(note.round_off), net_amount: net
  };
  if (paid) bill[paid] = net;
  var print = printPayload_(ctx, settings, bill, items);
  print.doc_title = 'CREDIT NOTE';
  print.against = str_(note.invoice_no);
  print.reason = str_(note.reason);
  print.show_upi_qr = false;
  print.terms = '';
  return { bill: bill, items: items, print: print };
}

/** ACTION sales_return_get - one credit note, ready to print again. */
function api_salesReturnGet_(payload, ctx) {
  requireFields_(payload, ['return_id']);
  var note = ctx.repo.findOne(TT.RETURNS, 'return_id', str_(payload.return_id));
  if (!note) throw appError_(CODE.NOT_FOUND, 'That credit note is not here.');
  return ok_({ credit_note: note, lines: jsonParse_(note.items_json, []) || [],
               print: creditNotePrint_(ctx, settingsMap_(ctx), note) });
}

/** What came back in a stretch of days, and how the money went out. */
function returnsIn_(ctx, from, to) {
  return ctx.repo.between(TT.RETURNS, 'return_date', from, to);
}

function sumReturns_(rows) {
  var t = { count: 0, net: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0,
            cash: 0, upi: 0, card: 0, credit: 0 };
  var bucket = { CASH: 'cash', UPI: 'upi', CARD: 'card', KHATA_ADJUST: 'credit' };
  for (var i = 0; i < rows.length; i++) {
    var n = num_(rows[i].net_amount);
    t.count++;
    t.net = round2_(t.net + n);
    t.taxable = round2_(t.taxable + num_(rows[i].taxable_amount));
    t.cgst = round2_(t.cgst + num_(rows[i].cgst_amount));
    t.sgst = round2_(t.sgst + num_(rows[i].sgst_amount));
    t.igst = round2_(t.igst + num_(rows[i].igst_amount));
    var b = bucket[str_(rows[i].refund_mode)] || 'cash';
    t[b] = round2_(t[b] + n);
  }
  return t;
}

function api_salesReturnsList_(payload, ctx) {
  var from = str_(payload.from) || todayStr_(addDays_(ctx.now, -30));
  var to = str_(payload.to) || todayStr_(ctx.now);
  var rows = ctx.repo.readAll(TT.RETURNS).filter(function (r) {
    var d = str_(r.return_date);
    return d >= from && d <= to;
  });
  rows.sort(function (a, b) { return str_(b.created_at) < str_(a.created_at) ? -1 : 1; });
  var total = 0;
  for (var i = 0; i < rows.length; i++) total = round2_(total + num_(rows[i].net_amount));
  return ok_({ returns: rows, count: rows.length, total: total,
               total_display: formatInr_(total), range: { from: from, to: to } });
}

/* =============================================================================
 * 3. MODULE 2 — RESTAURANT & DINING
 * ========================================================================== */

function menuCached_(ctx) {
  var key = cacheKey_('t', ctx.tenant_id, 'menu');
  var cached = cacheGet_(key);
  if (cached) return cached;
  var rows = ctx.repo.readAll(TT.MENU);
  cachePut_(key, rows, APP.CACHE_TTL.CATALOG);
  return rows;
}

function api_tablesList_(payload, ctx) {
  var rows = ctx.repo.readAll(TT.TABLES);
  var sections = {};
  var out = [];

  /* What is actually running on each table: how many kitchen tickets are
     still out, and what the table owes so far. The floor needs both at a
     glance - a waiter walking past table 7 should see "2 KOT, 840" without
     opening it - and the tile had nowhere to get them from, so it showed
     an open amount that was never sent and no ticket count at all.
     One pass over the tickets covers every table, so this costs one read
     rather than one per table. */
  var liveKots = {};      /* table_id -> tickets not yet billed or cancelled */
  var liveAmount = {};    /* table_id -> rupees on the table so far */
  /* Only the tickets nobody has billed yet. A billed ticket carries a
     bill_id, so the ones that matter are exactly the blank ones - a
     handful on a busy evening, against every ticket the kitchen has
     ever printed. */
  var kotRows = ctx.repo.blank(TT.KOT, 'bill_id');
  var looseKots = [];      /* sent to the kitchen, unbilled, and on no table */
  for (var k = 0; k < kotRows.length; k++) {
    var kot = kotRows[k];
    var tid = str_(kot.table_id);
    var st = str_(kot.status);
    if (!tid) { if (st !== 'CANCELLED') looseKots.push(kot); continue; }
    if (st === 'CANCELLED' || str_(kot.bill_id)) continue;
    liveKots[tid] = (liveKots[tid] || 0) + 1;
    var lines = jsonParse_(kot.items_json, []);
    for (var li = 0; li < lines.length; li++) {
      var line = lines[li];
      var qty = num_(line.remaining_qty === undefined ? line.qty : line.remaining_qty);
      var addon = 0;
      var addons = line.addons || [];
      for (var ai = 0; ai < addons.length; ai++) addon += num_(addons[ai].price);
      liveAmount[tid] = round2_((liveAmount[tid] || 0) + qty * round2_(num_(line.price) + addon));
    }
  }
  var names = staffNameMap_(ctx);
  var parts = {};           /* table_id -> the other parties sitting at it */
  for (var i = 0; i < rows.length; i++) {
    var t = rows[i];
    if (!bool_(t.is_active) && !payload.include_inactive) continue;
    if (!str_(t.part_of)) sections[str_(t.section_name)] = true;
    var since = parseIso_(t.occupied_since);
    var entry = {
      table_id: str_(t.table_id), section_name: str_(t.section_name),
      table_name: str_(t.table_name), capacity: num_(t.capacity),
      status: str_(t.status) || 'FREE', current_order_id: str_(t.current_order_id),
      current_kot_count: num_(t.current_kot_count), guest_count: num_(t.guest_count),
      pending_kots: liveKots[str_(t.table_id)] || 0,
      open_amount: liveAmount[str_(t.table_id)] || 0,
      waiter_user_id: str_(t.waiter_user_id), occupied_since: str_(t.occupied_since),
      occupied_minutes: since ? diffMinutes_(since, ctx.now) : 0,
      waiter_name: names[str_(t.waiter_user_id)] || '',
      merged_into: str_(t.merged_into), sort_order: num_(t.sort_order),
      part_of: str_(t.part_of), notes: str_(t.notes),
      is_active: bool_(t.is_active)
    };
    /* A second party is shown inside the table it sits at, never as a
       table of its own: the room has not grown one. */
    if (entry.part_of) {
      (parts[entry.part_of] = parts[entry.part_of] || []).push(entry);
    } else {
      out.push(entry);
    }
  }
  for (var pt = 0; pt < out.length; pt++) {
    out[pt].parts = (parts[out[pt].table_id] || []).sort(function (a, b) {
      return a.table_name < b.table_name ? -1 : 1;
    });
  }
  out.sort(function (a, b) {
    if (a.section_name !== b.section_name) return a.section_name < b.section_name ? -1 : 1;
    return a.sort_order - b.sort_order;
  });
  var counts = { FREE: 0, OCCUPIED: 0, KOT_SENT: 0, BILL_REQUESTED: 0, CLEANING: 0 };
  for (var j = 0; j < out.length; j++) {
    if (counts[out[j].status] !== undefined) counts[out[j].status]++;
  }
  /* Yesterday's forgotten takeaway is a question for the day's report, not
     something to keep on the floor plan. */
  var since24 = nowIso_(addMinutes_(ctx.now, -24 * 60));
  var loose = {}, looseOut = [];
  for (var lk = 0; lk < looseKots.length; lk++) {
    if (str_(looseKots[lk].placed_at) < since24) continue;
    var oid = str_(looseKots[lk].order_id);
    if (!loose[oid]) { loose[oid] = []; looseOut.push(oid); }
    loose[oid].push(looseKots[lk]);
  }
  return ok_({ tables: out, sections: Object.keys(sections).sort(),
               off_table: looseOut.map(function (id) {
                 var first = loose[id][0], view = deliveryView_(loose[id]);
                 return { order_id: id, order_type: str_(first.order_type),
                          order_token: str_(first.order_token), kot_no: view.kot_no,
                          customer_name: view.customer_name, customer_mobile: view.customer_mobile,
                          delivery_address: view.address, delivery_rider: view.rider,
                          amount: view.amount, placed_at: view.placed_at };
               }),
               counts: counts, count: out.length });
}

/** Who is who, by id. One small table, read once per request. */
function staffNameMap_(ctx) {
  if (ctx._staffNames) return ctx._staffNames;
  var users = Repo_Master().query(MT.USERS, function (u) {
    return str_(u.tenant_id) === ctx.tenant_id;
  });
  var map = {};
  for (var i = 0; i < users.length; i++) map[str_(users[i].user_id)] = str_(users[i].full_name);
  ctx._staffNames = map;
  return map;
}

/** The member of staff a request names, or whoever is signed in. */
function waiterFor_(ctx, userId) {
  var id = str_(userId);
  var name = id ? staffNameMap_(ctx)[id] : '';
  /* An id that is nobody here is ignored rather than written down. */
  return name ? { id: id, name: name }
              : { id: ctx.session.user_id, name: str_(ctx.session.full_name) };
}

/**
 * ACTION table_part_open - another party sits down at a table in use.
 *
 * Strangers share a table, and each wants their own bill. They get A1-B,
 * A1-C and so on: a table like any other as far as orders, tickets and
 * bills go, which is what keeps the first party's food off the second
 * party's bill. It goes away when it is paid.
 */
function api_tablePartOpen_(payload, ctx) {
  requireFields_(payload, ['table_id']);
  var repo = ctx.repo;
  if (!bool_(setting_(settingsMap_(ctx), 'dining.table_parts', false))) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Sharing a table is switched off. Turn it on in Settings, Dining.');
  }
  var replay = str_(payload.idempotency_key);
  var home = repo.findOne(TT.TABLES, 'table_id', str_(payload.table_id));
  if (!home) throw appError_(CODE.VALIDATION_ERROR, 'Table not found.');
  if (str_(home.part_of)) home = repo.findOne(TT.TABLES, 'table_id', str_(home.part_of));

  var rows = repo.findAll(TT.TABLES, 'part_of', str_(home.table_id));
  var used = {}, spare = null;
  for (var i = 0; i < rows.length; i++) {
    if (bool_(rows[i].is_active)) used[str_(rows[i].table_name)] = true;
  }
  var name = '';
  for (var c = 0; c < 25 && !name; c++) {
    var tryName = str_(home.table_name) + '-' + String.fromCharCode(66 + c);
    if (!used[tryName]) name = tryName;
  }
  if (!name) throw appError_(CODE.VALIDATION_ERROR, 'That table has too many parties on it.');
  /* The one that was here before with this name is used again, so a busy
     table does not leave a hundred spent rows behind it. */
  for (var j = 0; j < rows.length; j++) {
    if (str_(rows[j].table_name) === name) spare = rows[j];
  }
  var waiter = waiterFor_(ctx, payload.waiter_user_id);
  var record = {
    section_name: str_(home.section_name), table_name: name,
    capacity: num_(home.capacity), status: 'OCCUPIED', current_order_id: '',
    current_kot_count: 0, guest_count: num_(payload.guest_count, 1),
    waiter_user_id: waiter.id, occupied_since: nowIso_(ctx.now), merged_into: '',
    is_active: true, sort_order: num_(home.sort_order), notes: replay,
    part_of: str_(home.table_id)
  };
  if (spare) {
    repo.updateWhere(TT.TABLES, 'table_id', str_(spare.table_id), record);
    record.table_id = str_(spare.table_id);
  } else {
    record.table_id = newId_('TBL', 5);
    repo.append(TT.TABLES, record);
  }
  invalidateTenantCache_(ctx.tenant_id, 'tables');
  record.waiter_name = waiter.name;
  record.parts = [];
  return ok_({ table: record }, {}, name + ' is open.');
}

/** A second party has gone. Its table goes with it. */
function closePart_(repo, tableId) {
  repo.updateWhere(TT.TABLES, 'table_id', str_(tableId), {
    status: 'FREE', current_order_id: '', current_kot_count: 0, guest_count: 0,
    occupied_since: '', merged_into: '', waiter_user_id: '', is_active: false
  });
}

function api_tableSave_(payload, ctx) {
  requireFields_(payload, ['section_name', 'table_name']);
  var repo = ctx.repo;
  var record = {
    section_name: str_(payload.section_name), table_name: str_(payload.table_name),
    capacity: num_(payload.capacity), sort_order: num_(payload.sort_order, 99),
    is_active: payload.is_active === undefined ? true : bool_(payload.is_active),
    notes: str_(payload.notes)
  };
  var rowNum = str_(payload.table_id)
    ? repo.findRow(TT.TABLES, 'table_id', str_(payload.table_id)) : 0;
  var saved;
  if (rowNum) {
    saved = repo.updateRow(TT.TABLES, rowNum, record);
  } else {
    record.table_id = newId_('TBL', 5);
    record.status = 'FREE';
    record.current_order_id = ''; record.current_kot_count = 0;
    record.guest_count = 0; record.waiter_user_id = '';
    record.occupied_since = ''; record.merged_into = '';
    saved = repo.append(TT.TABLES, record);
  }
  invalidateTenantCache_(ctx.tenant_id, 'tables');
  tenantAudit_(ctx, { module: 'DINING', action: 'TABLE_SAVE', entity: 'TABLE',
                      entity_id: str_(saved.table_id),
                      new_value: record.section_name + '/' + record.table_name });
  return ok_({ table: saved }, {}, 'Table saved.');
}

function api_tableSetStatus_(payload, ctx) {
  requireFields_(payload, ['table_id', 'status']);
  var status = oneOf_(payload.status,
    ['FREE', 'OCCUPIED', 'KOT_SENT', 'BILL_REQUESTED', 'CLEANING'], 'status');
  var repo = ctx.repo;
  var rowNum = repo.findRow(TT.TABLES, 'table_id', str_(payload.table_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Table not found.');
  var table = repo.getRow(TT.TABLES, rowNum);

  var patch = { status: status };
  if (status === 'OCCUPIED' && !str_(table.occupied_since)) {
    patch.occupied_since = nowIso_(ctx.now);
    patch.waiter_user_id = waiterFor_(ctx, payload.waiter_user_id).id;
    patch.guest_count = num_(payload.guest_count, num_(table.guest_count));
  } else if (status === str_(table.status) || status === 'OCCUPIED') {
    /* Somebody else has taken the table over, or two more sat down. */
    if (str_(payload.waiter_user_id)) {
      patch.waiter_user_id = waiterFor_(ctx, payload.waiter_user_id).id;
    }
    if (num_(payload.guest_count) > 0) patch.guest_count = num_(payload.guest_count);
  }
  /* Clearing a table is how its food stops being anybody's job. Only
     FREE was guarded, so a table could be marked for clearing with a
     round still unbilled - it then looked finished on the floor plan
     and the money was simply never taken. */
  if (status === 'FREE' || status === 'CLEANING') {
    var unbilled = 0, owed = 0;
    var onTable = repo.findAll(TT.KOT, 'table_id', str_(table.table_id));
    for (var u = 0; u < onTable.length; u++) {
      var tk = onTable[u];
      if (str_(tk.status) === 'CANCELLED' || str_(tk.bill_id)) continue;
      unbilled++;
      var tl = jsonParse_(tk.items_json, []) || [];
      for (var ti = 0; ti < tl.length; ti++) {
        var left = round2_(num_(tl[ti].qty) - num_(tl[ti].settled_qty)
                           - num_(tl[ti].cancelled_qty));
        if (left > 0) owed = round2_(owed + left * num_(tl[ti].price));
      }
    }
    if (unbilled) {
      throw appError_(CODE.VALIDATION_ERROR,
        'This table still has ' + formatInr_(owed) + ' of food nobody has paid for. '
        + 'Settle the bill or cancel the order first.');
    }
  }

  if (status === 'FREE') {
    if (str_(table.current_order_id)) {
      throw appError_(CODE.VALIDATION_ERROR,
        'This table still has an unsettled order. Settle or cancel it first.');
    }
    patch.occupied_since = ''; patch.current_order_id = ''; patch.current_kot_count = 0;
    patch.guest_count = 0; patch.waiter_user_id = ''; patch.merged_into = '';
    if (str_(table.part_of)) patch.is_active = false;
  }
  repo.updateRow(TT.TABLES, rowNum, patch);
  return ok_({ table_id: table.table_id, status: status }, {}, 'Table marked ' + status + '.');
}

/** ACTION table_merge — child tables feed into one master order. */
function api_tableMerge_(payload, ctx) {
  requireFields_(payload, ['master_table_id', 'child_table_ids']);
  var repo = ctx.repo;
  var masterRow = repo.findRow(TT.TABLES, 'table_id', str_(payload.master_table_id));
  if (!masterRow) throw appError_(CODE.VALIDATION_ERROR, 'Master table not found.');
  var master = repo.getRow(TT.TABLES, masterRow);

  var children = payload.child_table_ids || [];
  var merged = [];
  for (var i = 0; i < children.length; i++) {
    var cRow = repo.findRow(TT.TABLES, 'table_id', str_(children[i]));
    if (!cRow) continue;
    var child = repo.getRow(TT.TABLES, cRow);
    if (str_(child.table_id) === str_(master.table_id)) continue;
    if (str_(child.current_order_id) && str_(child.current_order_id) !== str_(master.current_order_id)) {
      throw appError_(CODE.CONFLICT,
        'Table ' + str_(child.table_name) + ' has its own running order. Transfer or settle it first.');
    }
    repo.updateRow(TT.TABLES, cRow, {
      merged_into: master.table_id, status: 'OCCUPIED',
      current_order_id: str_(master.current_order_id),
      occupied_since: str_(child.occupied_since) || nowIso_(ctx.now)
    });
    merged.push(str_(child.table_name));
  }
  repo.updateRow(TT.TABLES, masterRow, {
    status: str_(master.status) === 'FREE' ? 'OCCUPIED' : str_(master.status),
    guest_count: num_(master.guest_count) + num_(payload.extra_guests),
    occupied_since: str_(master.occupied_since) || nowIso_(ctx.now)
  });
  tenantAudit_(ctx, { module: 'DINING', action: 'TABLE_MERGE', entity: 'TABLE',
                      entity_id: master.table_id, new_value: merged.join(', '),
                      reason: str_(payload.reason) });
  return ok_({ master_table: str_(master.table_name), merged: merged }, {},
             'Merged ' + merged.length + ' table(s) into ' + str_(master.table_name) + '.');
}

/** ACTION table_transfer — move a running order to another table. */
function api_tableTransfer_(payload, ctx) {
  requireFields_(payload, ['from_table_id', 'to_table_id']);
  var repo = ctx.repo;
  var fromRow = repo.findRow(TT.TABLES, 'table_id', str_(payload.from_table_id));
  var toRow = repo.findRow(TT.TABLES, 'table_id', str_(payload.to_table_id));
  if (!fromRow || !toRow) throw appError_(CODE.VALIDATION_ERROR, 'Table not found.');
  var from = repo.getRow(TT.TABLES, fromRow);
  var to = repo.getRow(TT.TABLES, toRow);

  if (!str_(from.current_order_id)) {
    throw appError_(CODE.VALIDATION_ERROR, 'That table has no running order.');
  }
  if (str_(to.current_order_id)) {
    throw appError_(CODE.CONFLICT, 'The destination table already has a running order.');
  }

  var kots = repo.findAll(TT.KOT, 'order_id', str_(from.current_order_id));
  for (var i = 0; i < kots.length; i++) {
    repo.updateRow(TT.KOT, kots[i]._row, {
      table_id: to.table_id, table_name: str_(to.table_name),
      section_name: str_(to.section_name)
    });
  }
  repo.updateRow(TT.TABLES, toRow, {
    status: str_(from.status), current_order_id: str_(from.current_order_id),
    current_kot_count: num_(from.current_kot_count), guest_count: num_(from.guest_count),
    waiter_user_id: str_(from.waiter_user_id),
    occupied_since: str_(from.occupied_since) || nowIso_(ctx.now)
  });
  repo.updateRow(TT.TABLES, fromRow, {
    status: 'CLEANING', current_order_id: '', current_kot_count: 0,
    guest_count: 0, waiter_user_id: '', occupied_since: '', merged_into: ''
  });

  tenantAudit_(ctx, { module: 'DINING', action: 'TABLE_TRANSFER', entity: 'ORDER',
                      entity_id: str_(from.current_order_id),
                      old_value: str_(from.table_name), new_value: str_(to.table_name),
                      reason: str_(payload.reason) });
  return ok_({ order_id: str_(from.current_order_id), to_table: str_(to.table_name) }, {},
             'Order moved to ' + str_(to.table_name) + '.');
}

function api_menuList_(payload, ctx) {
  var rows = menuCached_(ctx);
  var q = str_(payload.search).toLowerCase();
  var category = str_(payload.category);
  /* The price and even the list of items depend on how it is being sold. */
  var orderType = str_(payload.order_type || '').toUpperCase();
  if (orderType && ORDER_TYPES.indexOf(orderType) === -1) orderType = '';
  var out = [], categories = {};
  for (var i = 0; i < rows.length; i++) {
    var m = rows[i];
    if (str_(m.category)) categories[str_(m.category)] = true;
    if (!bool_(m.is_active) && !payload.include_inactive) continue;
    if (orderType && !menuAvailableFor_(m, orderType)) continue;
    if (category && str_(m.category) !== category) continue;
    if (q) {
      var hay = (str_(m.name) + ' ' + str_(m.code) + ' ' + str_(m.category)).toLowerCase();
      if (hay.indexOf(q) === -1) continue;
    }
    out.push({
      item_id: str_(m.item_id), product_id: str_(m.product_id),
      code: str_(m.code), name: str_(m.name),
      category: str_(m.category), food_type: str_(m.food_type),
      variants: jsonParse_(m.variants_json, []) || [],
      addons: jsonParse_(m.addons_json, []) || [],
      combo: jsonParse_(m.combo_json, []) || [],
      price: orderType ? menuPriceFor_(m, orderType) : num_(m.price),
      base_price: num_(m.price),
      price_takeaway: num_(m.price_takeaway), price_delivery: num_(m.price_delivery),
      available_in: str_(m.available_in),
      gst_rate: num_(m.gst_rate), hsn_code: str_(m.hsn_code),
      station: str_(m.station) || 'KITCHEN', prep_minutes: num_(m.prep_minutes),
      is_sold_out: bool_(m.is_sold_out), is_active: bool_(m.is_active),
      description: str_(m.description), sort_order: num_(m.sort_order)
    });
  }
  out.sort(function (a, b) {
    if (a.category !== b.category) return a.category < b.category ? -1 : 1;
    return a.sort_order - b.sort_order;
  });
  return ok_({ menu: out, categories: Object.keys(categories).sort(),
               stations: KOT_STATIONS, count: out.length,
               order_type: orderType || '',
               /* So a client can tell "nothing matched your filter" apart from
                  "this business has not built a menu yet". */
               total_items: rows.length });
}

function api_menuItemSave_(payload, ctx) {
  requireFields_(payload, ['name', 'price']);
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);
  var record = {
    code: str_(payload.code), name: str_(payload.name),
    category: str_(payload.category) || 'General',
    food_type: oneOf_(payload.food_type || 'VEG', ['VEG', 'NONVEG', 'EGG'], 'food_type'),
    variants_json: jsonString_(payload.variants || []),
    addons_json: jsonString_(payload.addons || []),
    combo_json: jsonString_(payload.combo || []),
    price: round2_(payload.price),
    price_takeaway: round2_(num_(payload.price_takeaway)),
    price_delivery: round2_(num_(payload.price_delivery)),
    available_in: normalizeAvailableIn_(payload.available_in),
    gst_rate: num_(payload.gst_rate, num_(setting_(settings, 'tax.default_gst_rate', 5))),
    hsn_code: str_(payload.hsn_code) || '996331',
    station: oneOf_(payload.station || 'KITCHEN', KOT_STATIONS, 'station'),
    prep_minutes: num_(payload.prep_minutes, 10),
    is_sold_out: bool_(payload.is_sold_out),
    is_active: payload.is_active === undefined ? true : bool_(payload.is_active),
    description: str_(payload.description), sort_order: num_(payload.sort_order, 99),
    updated_at: nowIso_(ctx.now)
  };
  var rowNum = str_(payload.item_id)
    ? repo.findRow(TT.MENU, 'item_id', str_(payload.item_id)) : 0;
  var saved;
  if (rowNum) {
    saved = repo.updateRow(TT.MENU, rowNum, record);
  } else {
    record.item_id = newId_('MNU', 5);
    if (!record.code) record.code = 'M' + pad_(nextCounter_(repo, 'counter.menu'), 3);
    record.created_at = nowIso_(ctx.now);
    saved = repo.append(TT.MENU, record);
  }
  invalidateTenantCache_(ctx.tenant_id, 'menu');
  tenantAudit_(ctx, { module: 'DINING', action: 'MENU_SAVE', entity: 'MENU_ITEM',
                      entity_id: str_(saved.item_id), new_value: record.name });
  return ok_({ item: saved }, {}, 'Menu item saved.');
}

/**
 * Bring the product list into the menu, in one go.
 *
 * Most shops that turn dining on already have their items typed in once, as
 * products. Making them type everything a second time is how a dining screen
 * ends up empty, which is exactly what it should never be. This copies them
 * across and is safe to run again: an item already in the menu, matched on
 * code or name, is left alone rather than duplicated.
 */
function api_menuImportProducts_(payload, ctx) {
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);
  var products = repo.readAll(TT.PRODUCTS);
  var existing = repo.readAll(TT.MENU);

  var seen = {};
  for (var e = 0; e < existing.length; e++) {
    var ecode = str_(existing[e].code).toUpperCase();
    var ename = str_(existing[e].name).toLowerCase();
    if (ecode) seen['c:' + ecode] = true;
    if (ename) seen['n:' + ename] = true;
  }

  var onlyCategory = str_(payload.category);
  var added = [], skipped = 0, inactive = 0;

  for (var i = 0; i < products.length; i++) {
    var p = products[i];
    if (!bool_(p.is_active)) { inactive++; continue; }
    if (onlyCategory && str_(p.category) !== onlyCategory) continue;

    var code = str_(p.sku).toUpperCase();
    var name = str_(p.name);
    if (!name) continue;
    if ((code && seen['c:' + code]) || seen['n:' + name.toLowerCase()]) { skipped++; continue; }

    var record = {
      item_id: newId_('MNU', 5),
      code: str_(p.sku) || ('M' + pad_(nextCounter_(repo, 'counter.menu'), 3)),
      name: name,
      category: str_(p.category) || 'General',
      food_type: 'VEG',
      variants_json: '[]', addons_json: '[]', combo_json: '[]',
      price: round2_(num_(p.selling_price)),
      price_takeaway: 0, price_delivery: 0, available_in: '',
      gst_rate: num_(p.gst_rate, num_(setting_(settings, 'tax.default_gst_rate'))),
      hsn_code: str_(p.hsn_code) || '996331',
      station: 'KITCHEN',
      prep_minutes: 10,
      is_sold_out: false, is_active: true,
      description: '', sort_order: 99,
      created_at: nowIso_(ctx.now), updated_at: nowIso_(ctx.now)
    };
    repo.append(TT.MENU, record);
    added.push({ item_id: record.item_id, name: record.name, price: record.price });
    seen['n:' + name.toLowerCase()] = true;
    if (code) seen['c:' + code] = true;
  }

  invalidateTenantCache_(ctx.tenant_id, 'menu');
  tenantAudit_(ctx, { module: 'DINING', action: 'MENU_IMPORT', entity: 'MENU_ITEM',
                      entity_id: '', new_value: added.length + ' items' });

  var message = added.length
    ? ('Added ' + added.length + ' item' + (added.length === 1 ? '' : 's') + ' to the menu'
       + (skipped ? ', and left ' + skipped + ' already there alone.' : '.'))
    : (products.length
        ? 'Every product is already on the menu.'
        : 'There are no products to bring across yet. Add a few under Products & Stock.');

  return ok_({
    added: added, added_count: added.length,
    skipped: skipped, inactive_skipped: inactive,
    products_seen: products.length,
    menu_total: existing.length + added.length
  }, {}, message);
}

function api_menuSetSoldOut_(payload, ctx) {
  requireFields_(payload, ['item_id', 'is_sold_out']);
  var repo = ctx.repo;
  var rowNum = repo.findRow(TT.MENU, 'item_id', str_(payload.item_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Menu item not found.');
  var soldOut = bool_(payload.is_sold_out);
  repo.updateRow(TT.MENU, rowNum, { is_sold_out: soldOut, updated_at: nowIso_(ctx.now) });
  invalidateTenantCache_(ctx.tenant_id, 'menu');
  return ok_({ item_id: str_(payload.item_id), is_sold_out: soldOut }, {},
             soldOut ? 'Marked sold out.' : 'Back in stock.');
}

/** Expands a KOT request into priced lines using the live menu. */
function buildKotLines_(ctx, rawItems) {
  var menu = menuCached_(ctx);
  var byId = {}, byCode = {};
  for (var i = 0; i < menu.length; i++) {
    byId[str_(menu[i].item_id)] = menu[i];
    byCode[str_(menu[i].code).toUpperCase()] = menu[i];
  }
  var lines = [];
  for (var j = 0; j < rawItems.length; j++) {
    var raw = rawItems[j];
    var m = byId[str_(raw.item_id)] || byCode[str_(raw.code).toUpperCase()];
    if (!m) throw appError_(CODE.VALIDATION_ERROR, 'Menu item not found: ' +
                            (str_(raw.item_id) || str_(raw.code) || str_(raw.name)));
    if (bool_(m.is_sold_out)) {
      throw appError_(CODE.VALIDATION_ERROR, str_(m.name) + ' is marked sold out.');
    }
    if (!bool_(m.is_active)) {
      throw appError_(CODE.VALIDATION_ERROR, str_(m.name) + ' is not on the active menu.');
    }
    var qty = num_(raw.qty, 1);
    if (qty <= 0) throw appError_(CODE.VALIDATION_ERROR, 'Quantity must be positive.');

    var price = num_(m.price);
    var variantName = str_(raw.variant);
    if (variantName) {
      var variants = jsonParse_(m.variants_json, []) || [];
      var found = null;
      for (var v = 0; v < variants.length; v++) {
        if (str_(variants[v].name).toLowerCase() === variantName.toLowerCase()) found = variants[v];
      }
      if (!found) throw appError_(CODE.VALIDATION_ERROR,
        'Variant "' + variantName + '" is not available for ' + str_(m.name) + '.');
      price = num_(found.price);
      variantName = str_(found.name);
    }

    var allowedAddons = jsonParse_(m.addons_json, []) || [];
    var chosen = [];
    var requested = raw.addons || [];
    for (var a = 0; a < requested.length; a++) {
      var wanted = str_(requested[a].name || requested[a]).toLowerCase();
      for (var b = 0; b < allowedAddons.length; b++) {
        if (str_(allowedAddons[b].name).toLowerCase() === wanted) {
          chosen.push({ name: str_(allowedAddons[b].name), price: num_(allowedAddons[b].price) });
        }
      }
    }

    lines.push({
      item_id: str_(m.item_id), code: str_(m.code), name: str_(m.name),
      category: str_(m.category), food_type: str_(m.food_type),
      station: str_(m.station) || 'KITCHEN', qty: qty, variant: variantName,
      price: round2_(price), gst_rate: num_(m.gst_rate), hsn_code: str_(m.hsn_code),
      addons: chosen, note: str_(raw.note || raw.notes), prep_minutes: num_(m.prep_minutes),
      settled_qty: 0, cancelled_qty: 0
    });
  }
  return lines;
}

/**
 * ACTION kot_create
 * Fires a Kitchen Order Ticket. Lines are split by station so Tandoor, Bar and
 * Bakery each get their own printable ticket and their own KDS row, while all
 * of them stay joined to one order_id for billing.
 */
function api_kotCreate_(payload, ctx) {
  requireFields_(payload, ['items']);
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);
  var orderType = requireOrderType_(settings, payload.order_type || 'DINE_IN');
  var typeDef = orderTypeDef_(orderType);

  /* A counter sale is rung up and handed over. There is no kitchen ticket
     to print, so sending one here would be a ticket nobody collects. */
  if (!typeDef.makes_kot) {
    throw appError_(CODE.VALIDATION_ERROR,
      'A ' + typeDef.name.toLowerCase() + ' sale is billed straight away, '
      + 'so it has no kitchen ticket. Use the billing screen for it.');
  }

  var replay = findByIdempotency_(ctx, TT.KOT, payload.idempotency_key);
  if (replay) {
    var prior = orderState_(ctx, str_(replay.order_id));
    return ok_({
      order_id: str_(replay.order_id),
      kots: repo.findAll(TT.KOT, 'order_id', str_(replay.order_id)),
      open_lines: prior.open_lines, all_kots: prior.kots,
      preview: prior.preview, preview_display: prior.preview_display,
      replayed: true
    }, {}, 'This KOT was already sent.');
  }

  if (bool_(setting_(settings, 'dining.table_required')) && orderType !== 'DINE_IN') {
    throw appError_(CODE.VALIDATION_ERROR,
      'This business puts every order on a table. Pick a table, or turn that off in Settings.');
  }

  /* Delivery without somewhere to deliver to is a lost order. */
  var deliveryAddress = str_(payload.delivery_address);
  if (typeDef.needs_address && !deliveryAddress) {
    throw appError_(CODE.VALIDATION_ERROR, 'A delivery needs an address.');
  }
  if (typeDef.needs_customer && !str_(payload.customer_mobile) && !str_(payload.customer_name)) {
    throw appError_(CODE.VALIDATION_ERROR,
      'A delivery needs a name or a mobile number to reach the customer.');
  }

  var table = null, tableRow = 0;
  if (typeDef.needs_table) {
    requireFields_(payload, ['table_id']);
    tableRow = repo.findRow(TT.TABLES, 'table_id', str_(payload.table_id));
    if (!tableRow) throw appError_(CODE.VALIDATION_ERROR, 'Table not found.');
    table = repo.getRow(TT.TABLES, tableRow);
    if (str_(table.merged_into)) {
      tableRow = repo.findRow(TT.TABLES, 'table_id', str_(table.merged_into));
      table = repo.getRow(TT.TABLES, tableRow);
    }
  }

  var lines = buildKotLines_(ctx, payload.items);
  /* Whoever is serving: the one named on this ticket, else the one the
     table was opened for, else whoever is holding the phone. */
  var waiter = waiterFor_(ctx, str_(payload.waiter_user_id)
                               || (table ? str_(table.waiter_user_id) : ''));

  /* A table that is already open owns its order, and the till's minted id
     does not get to override it.
     
     The other way round, a second round of food on an occupied table could
     land on an order of its own - whenever the till's copy of the table was
     stale, or the KOT came from a second waiter's phone, or from a device
     that had been offline. The table then held two orders: settling cleared
     one and left the rest of the food unbilled and still on the kitchen
     screen. The till's id is only consulted for a table with nothing open. */
  var orderId = (table ? str_(table.current_order_id) : '') ||
                str_(payload.order_id) ||
                newId_('ORD', 6);
  var existing = repo.findAll(TT.KOT, 'order_id', orderId);

  /* The till mints the order id so it can draw the ticket without waiting
     for this call. That is safe inside one tenant, but an id already in use
     on another table would silently merge two tables' bills, so refuse it. */
  if (existing.length && table) {
    var heldBy = str_(existing[0].table_id);
    if (heldBy && heldBy !== str_(table.table_id)) {
      throw appError_(CODE.VALIDATION_ERROR,
        'That order already belongs to another table. Reopen the table it is on.');
    }
  }

  /* The table's own order won above, so the food is going to the right
     place either way. But a till that sent an id belonging to a different
     table is a till working from a wrong picture of the floor, and quietly
     accepting it would hide that until the bills came out strange. */
  var sentId = str_(payload.order_id);
  if (sentId && table && sentId !== orderId) {
    var sentKots = repo.findAll(TT.KOT, 'order_id', sentId);
    if (sentKots.length) {
      var sentTable = str_(sentKots[0].table_id);
      if (sentTable && sentTable !== str_(table.table_id)) {
        throw appError_(CODE.VALIDATION_ERROR,
          'That order already belongs to another table. Reopen the table it is on.');
      }
    }
  }
  var round = existing.length ? Math.max.apply(null, existing.map(function (k) {
    return num_(k.kot_round);
  })) + 1 : 1;

  var prefix = str_(setting_(settings, 'dining.kot_prefix', 'KOT'));
  var byStation = {};
  for (var i = 0; i < lines.length; i++) {
    var st = lines[i].station || 'KITCHEN';
    if (!byStation[st]) byStation[st] = [];
    byStation[st].push(lines[i]);
  }

  var created = withLock_(function () {
    var rows = [];
    var stamp = compactStamp_(ctx.now);
    /* One token for the whole order, not one per station, or a customer
       waiting on two counters hears two different numbers called. */
    var orderToken = str_(payload.order_token);
    if (!orderToken && typeDef.gives_token) {
      var prior = existing.length ? str_(existing[0].order_token) : '';
      orderToken = prior || nextOrderToken_(repo, settings, orderType, ctx.now);
    }
    for (var station in byStation) {
      if (!Object.prototype.hasOwnProperty.call(byStation, station)) continue;
      var seq = nextCounter_(repo, 'counter.kot.' + stamp);
      rows.push({
        order_id: orderId,
        kot_id: newId_('KOT', 6),
        kot_no: prefix + '-' + pad_(seq, 4),
        kot_round: round,
        order_type: orderType,
        table_id: table ? str_(table.table_id) : '',
        table_name: table ? str_(table.table_name)
                          : (orderToken ? typeDef.short + ' ' + orderToken : typeDef.name),
        section_name: table ? str_(table.section_name) : typeDef.name,
        waiter_user_id: waiter.id,
        waiter_name: waiter.name,
        station: station,
        items_json: jsonString_(byStation[station]),
        status: 'NEW',
        placed_at: nowIso_(ctx.now),
        preparing_at: '', ready_at: '', served_at: '', cancelled_at: '',
        cancel_reason: '', approved_by: '',
        guest_count: num_(payload.guest_count, table ? num_(table.guest_count) : 0),
        customer_name: str_(payload.customer_name),
        customer_mobile: normalizeMobile_(payload.customer_mobile),
        bill_id: '',
        order_token: orderToken,
        delivery_address: deliveryAddress,
        delivery_rider: str_(payload.delivery_rider),
        delivery_mobile: normalizeMobile_(payload.delivery_mobile),
        idempotency_key: str_(payload.idempotency_key),
        notes: str_(payload.notes)
      });
    }
    repo.appendMany(TT.KOT, rows);
    return rows;
  });

  if (tableRow) {
    repo.updateRow(TT.TABLES, tableRow, {
      status: 'KOT_SENT', current_order_id: orderId,
      current_kot_count: round,
      guest_count: num_(payload.guest_count, num_(table.guest_count)),
      waiter_user_id: waiter.id,
      occupied_since: str_(table.occupied_since) || nowIso_(ctx.now)
    });
  }

  tenantAudit_(ctx, { module: 'DINING', action: 'KOT_CREATE', entity: 'ORDER',
                      entity_id: orderId,
                      new_value: 'Round ' + round + ', ' + created.length + ' ticket(s)' });
  /* Everything the screen needs to redraw, so it does not have to ask
     again. One round trip instead of two is two to three seconds off the
     most-used action in a restaurant. */
  var state = orderState_(ctx, orderId);
  return ok_({
    /* As every other list of tickets is sent. These went out as the raw
       rows, with the dishes still folded up in one field, and the ticket
       printed the moment an order was sent had no dishes on it. */
    order_id: orderId, kot_round: round, kots: created.map(expandKot_),
    open_lines: state.open_lines,
    all_kots: state.kots,
    preview: state.preview,
    preview_display: state.preview_display,
    print: { business_name: str_(setting_(settings, 'biz.name', ctx.tenant.business_name)),
             printed_at: nowIso_(ctx.now) }
  }, {}, 'KOT sent to ' + created.length + ' station(s).');
}

function api_kotList_(payload, ctx) {
  var repo = ctx.repo;
  var orderId = str_(payload.order_id);
  var rows = orderId ? repo.findAll(TT.KOT, 'order_id', orderId)
                     : repo.lastRows(TT.KOT, Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, 200)));
  var status = str_(payload.status).toUpperCase();
  var out = rows.filter(function (k) { return !status || str_(k.status) === status; });
  out.sort(function (a, b) { return str_(b.placed_at) < str_(a.placed_at) ? -1 : 1; });
  return ok_({ kots: out.map(expandKot_), count: out.length });
}

function expandKot_(k) {
  return {
    order_id: str_(k.order_id), kot_id: str_(k.kot_id), kot_no: str_(k.kot_no),
    kot_round: num_(k.kot_round), order_type: str_(k.order_type),
    table_id: str_(k.table_id), table_name: str_(k.table_name),
    section_name: str_(k.section_name), waiter_name: str_(k.waiter_name),
    waiter_user_id: str_(k.waiter_user_id), station: str_(k.station),
    items: jsonParse_(k.items_json, []) || [], status: str_(k.status),
    placed_at: str_(k.placed_at), ready_at: str_(k.ready_at),
    served_at: str_(k.served_at), cancel_reason: str_(k.cancel_reason),
    guest_count: num_(k.guest_count), customer_name: str_(k.customer_name),
    customer_mobile: str_(k.customer_mobile), bill_id: str_(k.bill_id),
    order_token: str_(k.order_token), delivery_address: str_(k.delivery_address),
    delivery_mobile: str_(k.delivery_mobile), delivery_rider: str_(k.delivery_rider),
    printed_at: str_(k.printed_at), notes: str_(k.notes)
  };
}

/**
 * ACTION kot_print_take - the tickets this device should print now.
 *
 * For a kitchen that works from paper. Waiters send orders from their own
 * phones, and none of those phones is anywhere near the kitchen printer;
 * one device that is - usually the one at the counter - asks for whatever
 * has not been printed and prints it.
 *
 * Taking a ticket marks it, here, in the same breath. Two devices both
 * switched on for this still print each ticket once, and one that was off
 * for ten minutes prints what it missed when it comes back.
 */
function api_kotPrintTake_(payload, ctx) {
  var repo = ctx.repo;
  var since = parseIso_(payload.since) || addMinutes_(ctx.now, -30);
  var floor = addMinutes_(ctx.now, -180);
  if (since < floor) since = floor;              /* yesterday's are cold */

  var rows = repo.lastRows(TT.KOT, 200);
  var fresh = [], stopped = [];
  for (var i = 0; i < rows.length; i++) {
    var k = rows[i];
    var placed = parseIso_(k.placed_at);
    if (!placed || placed < since) continue;
    var cancelled = str_(k.status) === 'CANCELLED';
    if (!str_(k.printed_at)) {
      /* Sent and cancelled before anybody saw it: nothing to print. */
      repo.updateWhere(TT.KOT, 'kot_id', str_(k.kot_id),
        cancelled ? { printed_at: nowIso_(ctx.now), cancel_printed_at: nowIso_(ctx.now) }
                  : { printed_at: nowIso_(ctx.now) });
      if (!cancelled) fresh.push(expandKot_(k));
    } else if (cancelled && !str_(k.cancel_printed_at)) {
      repo.updateWhere(TT.KOT, 'kot_id', str_(k.kot_id),
                       { cancel_printed_at: nowIso_(ctx.now) });
      stopped.push(expandKot_(k));
    }
  }
  fresh.sort(function (a, b) { return a.placed_at < b.placed_at ? -1 : 1; });
  return ok_({ kots: fresh, cancelled: stopped, server_time: nowIso_(ctx.now) });
}

/** ACTION kds_feed — the auto-refreshing Kitchen Display Screen. */
function api_kdsFeed_(payload, ctx) {
  var repo = ctx.repo;
  var station = str_(payload.station).toUpperCase();
  var sinceMinutes = num_(payload.since_minutes, 720);
  var cutoff = addMinutes_(ctx.now, -sinceMinutes);

  var rows = repo.lastRows(TT.KOT, 400);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var k = rows[i];
    var st = str_(k.status);
    if (st === 'CANCELLED' || st === 'SERVED') continue;
    /* Out with a rider or delivered is past the kitchen's hands. */
    if (st === 'OUT' || st === 'DELIVERED') continue;
    /* A ticket that has been billed is finished with, whatever its status
       says. The kitchen screen is for food still to come, and a paid-for
       ticket left on it is one the kitchen keeps looking at and the staff
       keep asking about. */
    if (str_(k.bill_id)) continue;
    if (station && str_(k.station) !== station) continue;
    var placed = parseIso_(k.placed_at);
    if (placed && placed < cutoff) continue;
    var row = expandKot_(k);
    row.waiting_minutes = placed ? diffMinutes_(placed, ctx.now) : 0;
    row.is_late = row.waiting_minutes > 20;
    out.push(row);
  }
  out.sort(function (a, b) { return str_(a.placed_at) < str_(b.placed_at) ? -1 : 1; });
  var counts = { NEW: 0, PREPARING: 0, READY: 0 };
  for (var j = 0; j < out.length; j++) {
    if (counts[out[j].status] !== undefined) counts[out[j].status]++;
  }
  return ok_({ tickets: out, counts: counts, stations: KOT_STATIONS,
               station: station || 'ALL', server_time: nowIso_(ctx.now) });
}

function api_kotSetStatus_(payload, ctx) {
  requireFields_(payload, ['kot_id', 'status']);
  var status = oneOf_(payload.status, ['NEW', 'PREPARING', 'READY', 'SERVED'], 'status');
  var repo = ctx.repo;
  var rowNum = repo.findRow(TT.KOT, 'kot_id', str_(payload.kot_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'KOT not found.');
  var kot = repo.getRow(TT.KOT, rowNum);
  if (str_(kot.status) === 'CANCELLED') {
    throw appError_(CODE.CONFLICT, 'This KOT was cancelled.');
  }
  var patch = { status: status };
  if (status === 'PREPARING' && !str_(kot.preparing_at)) patch.preparing_at = nowIso_(ctx.now);
  if (status === 'READY') patch.ready_at = nowIso_(ctx.now);
  if (status === 'SERVED') {
    patch.served_at = nowIso_(ctx.now);
    if (!str_(kot.ready_at)) patch.ready_at = nowIso_(ctx.now);
  }
  repo.updateRow(TT.KOT, rowNum, patch);

  if (str_(kot.table_id)) {
    var tRow = repo.findRow(TT.TABLES, 'table_id', kot.table_id);
    if (tRow) {
      var tbl = repo.getRow(TT.TABLES, tRow);
      if (str_(tbl.status) === 'KOT_SENT' && status === 'SERVED') {
        repo.updateRow(TT.TABLES, tRow, { status: 'OCCUPIED' });
      }
    }
  }
  return ok_({ kot_id: str_(kot.kot_id), status: status }, {}, 'KOT marked ' + status + '.');
}

/** ACTION kot_cancel — whole ticket or single items; PIN + reason mandatory. */
function api_kotCancel_(payload, ctx) {
  requireFields_(payload, ['kot_id', 'reason']);
  if (str_(payload.reason).length < 4) {
    throw appError_(CODE.VALIDATION_ERROR, 'Please give a clear cancellation reason.');
  }
  var approver = requireManagerPin_(ctx, payload.manager_pin);
  var repo = ctx.repo;
  var rowNum = repo.findRow(TT.KOT, 'kot_id', str_(payload.kot_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'KOT not found.');
  var kot = repo.getRow(TT.KOT, rowNum);
  if (str_(kot.status) === 'CANCELLED') {
    throw appError_(CODE.CONFLICT, 'This KOT is already cancelled.');
  }
  if (str_(kot.bill_id)) {
    throw appError_(CODE.CONFLICT, 'This KOT is already billed. Use a sales return instead.');
  }

  var items = jsonParse_(kot.items_json, []) || [];
  var cancelIndexes = payload.item_indexes || null;
  var patch = {};

  if (cancelIndexes && cancelIndexes.length) {
    for (var i = 0; i < cancelIndexes.length; i++) {
      var idx = num_(cancelIndexes[i]);
      if (items[idx]) {
        items[idx].cancelled_qty = num_(items[idx].qty);
        items[idx].cancel_reason = str_(payload.reason);
      }
    }
    var allGone = items.every(function (it) {
      return num_(it.cancelled_qty) >= num_(it.qty);
    });
    patch.items_json = jsonString_(items);
    if (allGone) {
      patch.status = 'CANCELLED';
      patch.cancelled_at = nowIso_(ctx.now);
    }
  } else {
    for (var j = 0; j < items.length; j++) items[j].cancelled_qty = num_(items[j].qty);
    patch.items_json = jsonString_(items);
    patch.status = 'CANCELLED';
    patch.cancelled_at = nowIso_(ctx.now);
  }
  patch.cancel_reason = str_(payload.reason);
  patch.approved_by = approver;
  repo.updateRow(TT.KOT, rowNum, patch);

  tenantAudit_(ctx, { module: 'DINING', action: 'KOT_CANCEL', entity: 'KOT',
                      entity_id: str_(kot.kot_id), old_value: str_(kot.status),
                      new_value: patch.status || 'PARTIAL_CANCEL',
                      reason: str_(payload.reason) + ' | PIN by ' + approver });
  return ok_({ kot_id: str_(kot.kot_id), status: patch.status || str_(kot.status),
               kot: expandKot_(repo.getRow(TT.KOT, rowNum)) }, {},
             'Cancellation recorded and audited.');
}

/** Collects every un-settled, un-cancelled line of an order. */
function orderOpenLines_(ctx, orderId) {
  var kots = ctx.repo.findAll(TT.KOT, 'order_id', orderId);
  if (!kots.length) throw appError_(CODE.VALIDATION_ERROR, 'Order not found.');
  var lines = [];
  for (var i = 0; i < kots.length; i++) {
    var k = kots[i];
    if (str_(k.status) === 'CANCELLED') continue;
    if (str_(k.bill_id)) continue;
    var items = jsonParse_(k.items_json, []) || [];
    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      var remaining = round2_(num_(it.qty) - num_(it.settled_qty) - num_(it.cancelled_qty));
      if (remaining <= 0) continue;
      lines.push({
        key: str_(k.kot_id) + '#' + j,
        kot_id: str_(k.kot_id), kot_no: str_(k.kot_no), index: j,
        item_id: str_(it.item_id), name: str_(it.name), variant: str_(it.variant),
        addons: it.addons || [], note: str_(it.note), station: str_(it.station),
        food_type: str_(it.food_type), hsn_code: str_(it.hsn_code),
        gst_rate: num_(it.gst_rate), price: num_(it.price),
        qty: num_(it.qty), settled_qty: num_(it.settled_qty),
        cancelled_qty: num_(it.cancelled_qty), remaining_qty: remaining
      });
    }
  }
  return { kots: kots, lines: lines };
}

/** ACTION order_get — running bill preview for a table. */
/**
 * The running state of one order: what is still unbilled, the kitchen
 * tickets behind it, and what it comes to.
 *
 * Sending a KOT used to mean two round trips: one to create it and one to
 * read this back. On Apps Script that is four to six seconds of a waiter
 * standing at a table. kot_create returns this directly now, so it is one.
 */
function orderState_(ctx, orderId) {
  var settings = settingsMap_(ctx);
  var open = orderOpenLines_(ctx, str_(orderId));
  var orderKind = str_(open.kots.length ? open.kots[0].order_type : '').toUpperCase() || 'DINE_IN';
  var added = orderTypeCharges_(settings, orderKind, { taxable: 0 });
  var preview = computeBill_(open.lines.map(function (L) {
    return {
      source: 'DINING', product_id: L.item_id, name: L.name, hsn_code: L.hsn_code,
      unit: 'pcs', qty: L.remaining_qty, rate: L.price, tax_inclusive: false,
      gst_rate: L.gst_rate, variant: L.variant,
      addons_json: jsonString_(L.addons), item_note: L.note, station: L.station
    };
  }), {
    is_interstate: false,
    /* The same three rules the bill itself follows. This left them out, so
       a shop with no GSTIN saw tax on the running total that was never on
       the bill, and a table was shown a packing charge it did not pay. */
    tax_free: !str_(setting_(settings, 'biz.gstin', ctx.tenant.gstin)),
    service_charge_pct: orderKind === 'DINE_IN'
        && bool_(setting_(settings, 'dining.service_charge_enabled', false))
      ? num_(setting_(settings, 'dining.service_charge_pct', 0)) : 0,
    packaging_charge: round2_(added.packaging_charge + added.delivery_charge),
    round_off_enabled: setting_(settings, 'tax.round_off', true)
  });
  return {
    order_id: str_(orderId),
    kots: open.kots.map(expandKot_),
    open_lines: open.lines,
    preview: preview.totals,
    preview_display: { net: formatInr_(preview.totals.net_amount),
                       taxable: formatInr_(preview.totals.taxable_amount) }
  };
}

/**
 * Which order a request is really about.
 *
 * A table owns its order, so when a table is named, what the table says
 * wins over whatever id the till is holding. The till's copy goes stale
 * constantly - the table was opened on another phone, a second round went
 * through a second device, the floor plan was drawn from a cached list -
 * and a stale id used to come back as "Order not found" with the guests
 * standing at the counter waiting to pay.
 */
function resolveOrderId_(payload, ctx) {
  var tableId = str_(payload.table_id);
  if (tableId) {
    var row = ctx.repo.findRow(TT.TABLES, 'table_id', tableId);
    if (!row) throw appError_(CODE.NOT_FOUND, 'Table not found.');
    var table = ctx.repo.getRow(TT.TABLES, row);
    /* A merged table is billed on the one it was merged into. */
    if (str_(table.merged_into)) {
      var intoRow = ctx.repo.findRow(TT.TABLES, 'table_id', str_(table.merged_into));
      if (intoRow) table = ctx.repo.getRow(TT.TABLES, intoRow);
    }
    var open = str_(table.current_order_id);
    if (open) return open;

    /* The table says nothing is open, but food on it was never billed.
       It happens when a table is cleared while a round is still
       unsettled: the order id goes, the kitchen tickets stay, and that
       food can no longer be billed by anybody - it is simply served and
       never charged for. The tickets still know which order they belong
       to, so the table can still be billed. */
    var stranded = ctx.repo.findAll(TT.KOT, 'table_id', str_(table.table_id));
    var orders = [];
    for (var s = 0; s < stranded.length; s++) {
      var kot = stranded[s];
      if (str_(kot.status) === 'CANCELLED' || str_(kot.bill_id)) continue;
      var oid = str_(kot.order_id);
      if (oid && orders.indexOf(oid) === -1) orders.push(oid);
    }
    if (orders.length === 1) {
      /* Put it back on the table too, so the floor plan stops showing a
         table that is finished when it is not. */
      ctx.repo.updateRow(TT.TABLES, row, { current_order_id: orders[0],
                                           status: 'KOT_SENT' });
      return orders[0];
    }
    if (orders.length > 1) {
      throw appError_(CODE.VALIDATION_ERROR,
        'This table has food from more than one order on it. Open them one at a time.');
    }

    /* Nothing open on it. If the till also named an order, let that stand
       so a genuine mistake is still reported as one. */
    if (!str_(payload.order_id)) {
      throw appError_(CODE.VALIDATION_ERROR,
        'There is nothing open on ' + (str_(table.table_name) || 'this table') + '.');
    }
  }
  var given = str_(payload.order_id);
  if (!given) {
    throw appError_(CODE.VALIDATION_ERROR, 'Which order? Send an order_id or a table_id.');
  }
  return given;
}

function api_orderGet_(payload, ctx) {
  return ok_(orderState_(ctx, resolveOrderId_(payload, ctx)));
}

/**
 * ACTION dining_settle
 * Three settlement modes, all GST-correct because every mode resolves to real
 * item quantities before tax is computed:
 *   1. Full settle          — no extra arguments
 *   2. Split by item        — items: [{key, qty}]
 *   3. Equal split          — equal_split: {parts: 4, paying_parts: 1}
 */
function api_diningSettle_(payload, ctx) {
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);
  var orderId = resolveOrderId_(payload, ctx);
  var open = orderOpenLines_(ctx, orderId);
  if (!open.lines.length) {
    throw appError_(CODE.VALIDATION_ERROR, 'Nothing left to settle on this order.');
  }

  /* Work out the quantity of each open line that this bill covers. */
  var take = {};
  if (payload.items && payload.items.length) {
    for (var i = 0; i < payload.items.length; i++) {
      take[str_(payload.items[i].key)] = num_(payload.items[i].qty);
    }
  } else if (payload.equal_split) {
    var parts = Math.max(1, num_(payload.equal_split.parts, 1));
    var paying = Math.max(1, num_(payload.equal_split.paying_parts, 1));
    var fraction = Math.min(1, paying / parts);
    for (var j = 0; j < open.lines.length; j++) {
      take[open.lines[j].key] = round2_(open.lines[j].remaining_qty * fraction);
    }
  } else {
    for (var k = 0; k < open.lines.length; k++) {
      take[open.lines[k].key] = open.lines[k].remaining_qty;
    }
  }

  var items = [], settledMap = {};
  for (var m = 0; m < open.lines.length; m++) {
    var L = open.lines[m];
    var qty = round2_(take[L.key] || 0);
    if (qty <= 0) continue;
    if (qty > L.remaining_qty + 0.0001) {
      throw appError_(CODE.VALIDATION_ERROR,
        'Cannot settle ' + qty + ' of "' + L.name + '" — only ' + L.remaining_qty + ' remain.');
    }
    items.push({
      source: 'DINING', product_id: L.item_id, sku: '', name: L.name,
      hsn_code: L.hsn_code, unit: 'pcs', qty: qty, mrp: L.price, rate: L.price,
      tax_inclusive: false, gst_rate: L.gst_rate, cess_rate: 0,
      variant: L.variant, addons_json: jsonString_(L.addons), item_note: L.note,
      station: L.station
    });
    settledMap[L.key] = qty;
  }
  if (!items.length) throw appError_(CODE.VALIDATION_ERROR, 'No quantities selected to settle.');

  var first = open.kots[0];
  var serviceEnabled = payload.service_charge_enabled !== undefined
    ? bool_(payload.service_charge_enabled)
    : bool_(setting_(settings, 'dining.service_charge_enabled', false));

  var result = createBillCore_(ctx, {
    source: 'DINING',
    items: items,
    customer: payload.customer || { name: str_(first.customer_name),
                                    mobile: str_(first.customer_mobile) },
    bill_discount_type: payload.bill_discount_type,
    bill_discount_value: payload.bill_discount_value,
    service_charge_pct: serviceEnabled
      ? num_(payload.service_charge_pct, num_(setting_(settings, 'dining.service_charge_pct', 0))) : 0,
    order_type: str_(first.order_type) || 'DINE_IN',
    order_token: str_(first.order_token),
    delivery_address: str_(first.delivery_address),
    delivery_rider: str_(first.delivery_rider),
    delivery_charge: payload.delivery_charge,
    packaging_charge: payload.packaging_charge,
    tip_amount: payload.tip_amount,
    payments: payload.payments,
    manager_pin: payload.manager_pin,
    order_id: orderId,
    table_name: str_(first.table_name),
    waiter_user_id: str_(first.waiter_user_id),
    idempotency_key: payload.idempotency_key,
    notes: payload.notes,
    bill_status: 'COMPLETED',
    affect_stock: false
  });

  if (result.replayed) {
    return ok_({ bill: result.bill, items: result.items, replayed: true }, {},
               'This settlement was already recorded.');
  }

  /* Write the settled quantities back onto each KOT and close what is done. */
  var fullyClosed = true;
  for (var n = 0; n < open.kots.length; n++) {
    var kot = open.kots[n];
    if (str_(kot.status) === 'CANCELLED' || str_(kot.bill_id)) continue;
    var kItems = jsonParse_(kot.items_json, []) || [];
    var touched = false, kotDone = true;
    for (var q = 0; q < kItems.length; q++) {
      var key = str_(kot.kot_id) + '#' + q;
      if (settledMap[key]) {
        kItems[q].settled_qty = round2_(num_(kItems[q].settled_qty) + settledMap[key]);
        touched = true;
      }
      var left = round2_(num_(kItems[q].qty) - num_(kItems[q].settled_qty) -
                         num_(kItems[q].cancelled_qty));
      if (left > 0) { kotDone = false; fullyClosed = false; }
    }
    var patch = {};
    if (touched) patch.items_json = jsonString_(kItems);
    if (kotDone) {
      patch.bill_id = result.bill.bill_id;
      if (str_(kot.status) !== 'SERVED') {
        patch.status = 'SERVED';
        patch.served_at = nowIso_(ctx.now);
      }
    }
    if (Object.keys(patch).length) repo.updateRow(TT.KOT, kot._row, patch);
  }

  if (fullyClosed && str_(first.table_id)) {
    var tRows = repo.findAllRows(TT.TABLES, 'current_order_id', orderId);
    for (var r = 0; r < tRows.length; r++) {
      var settledTable = repo.getRow(TT.TABLES, tRows[r]);
      if (str_(settledTable.part_of)) { closePart_(repo, settledTable.table_id); continue; }
      repo.updateRow(TT.TABLES, tRows[r], {
        status: 'CLEANING', current_order_id: '', current_kot_count: 0,
        guest_count: 0, occupied_since: '', merged_into: '', waiter_user_id: ''
      });
    }
  }

  tenantAudit_(ctx, { module: 'DINING', action: 'ORDER_SETTLE', entity: 'ORDER',
                      entity_id: orderId,
                      new_value: result.bill.invoice_no + ' ' + formatInr_(result.bill.net_amount) +
                                 (fullyClosed ? ' (closed)' : ' (partial)') });
  return ok_({
    bill: result.bill, items: result.items, hsn_summary: result.hsn_summary,
    order_closed: fullyClosed,
    print: printPayload_(ctx, settings, result.bill, result.items)
  }, {}, 'Bill ' + result.bill.invoice_no + ' generated.');
}

function api_waiterSummary_(payload, ctx) {
  var from = str_(payload.from) || todayStr_(ctx.now);
  var to = str_(payload.to) || todayStr_(ctx.now);
  var bills = ctx.repo.between(TT.BILLS, 'bill_date', from, to);
  var map = {};
  for (var i = 0; i < bills.length; i++) {
    var b = bills[i];
    if (str_(b.source) !== 'DINING' || str_(b.bill_status) !== 'COMPLETED') continue;
    var d = str_(b.bill_date);
    if (d < from || d > to) continue;
    var w = str_(b.waiter_user_id) || 'UNASSIGNED';
    if (!map[w]) map[w] = { waiter_user_id: w, bills: 0, covers: 0, net: 0, tips: 0 };
    map[w].bills++;
    map[w].net = round2_(map[w].net + num_(b.net_amount));
    map[w].tips = round2_(map[w].tips + num_(b.tip_amount));
  }
  var users = Repo_Master().query(MT.USERS, function (u) {
    return str_(u.tenant_id) === ctx.tenant_id;
  });
  var names = {};
  for (var j = 0; j < users.length; j++) names[str_(users[j].user_id)] = str_(users[j].full_name);

  var out = Object.keys(map).map(function (k) {
    map[k].waiter_name = names[k] || 'Unassigned';
    map[k].net_display = formatInr_(map[k].net);
    map[k].average_bill = map[k].bills ? round2_(map[k].net / map[k].bills) : 0;
    return map[k];
  });
  out.sort(function (a, b) { return b.net - a.net; });
  return ok_({ waiters: out, range: { from: from, to: to }, count: out.length });
}

/* =============================================================================
 * 4. MODULE 3 — SMART PARKING
 * ========================================================================== */

function parkingRatesCached_(ctx) {
  var key = cacheKey_('t', ctx.tenant_id, 'rates');
  var cached = cacheGet_(key);
  if (cached) return cached;
  var rows = ctx.repo.readAll(TT.PARK_RATES);
  cachePut_(key, rows, APP.CACHE_TTL.CATALOG);
  return rows;
}

function findRate_(ctx, categoryCode) {
  var rates = parkingRatesCached_(ctx);
  for (var i = 0; i < rates.length; i++) {
    if (str_(rates[i].category_code).toUpperCase() === str_(categoryCode).toUpperCase()) {
      return rates[i];
    }
  }
  throw appError_(CODE.VALIDATION_ERROR,
    'No rate slab configured for category "' + str_(categoryCode) + '".');
}

function api_parkingRatesList_(payload, ctx) {
  var rates = parkingRatesCached_(ctx);
  var tickets = ctx.repo.findAll(TT.PARK_TICKETS, 'status', 'PARKED');
  var occupied = {};
  for (var i = 0; i < tickets.length; i++) {
    var c = str_(tickets[i].category_code);
    occupied[c] = (occupied[c] || 0) + 1;
  }
  var out = rates.map(function (r) {
    var total = num_(r.total_slots);
    var used = occupied[str_(r.category_code)] || 0;
    return {
      rate_id: str_(r.rate_id), category_code: str_(r.category_code),
      category_name: str_(r.category_name), rate_type: str_(r.rate_type),
      flat_rate: num_(r.flat_rate), base_hours: num_(r.base_hours),
      base_rate: num_(r.base_rate), extra_per_hour: num_(r.extra_per_hour),
      daily_max_cap: num_(r.daily_max_cap), grace_minutes: num_(r.grace_minutes),
      overnight_penalty: num_(r.overnight_penalty), night_from: str_(r.night_from),
      night_to: str_(r.night_to), lost_ticket_fine: num_(r.lost_ticket_fine),
      weekly_pass_rate: num_(r.weekly_pass_rate), monthly_pass_rate: num_(r.monthly_pass_rate),
      total_slots: total, slot_prefix: str_(r.slot_prefix) || str_(r.category_code),
      occupied: used, available: Math.max(0, total - used), is_active: bool_(r.is_active)
    };
  });
  return ok_({ rates: out, categories: PARKING_CATEGORIES, count: out.length });
}

function api_parkingRateSave_(payload, ctx) {
  requireFields_(payload, ['category_code', 'category_name', 'rate_type']);
  var repo = ctx.repo;
  var code = oneOf_(payload.category_code, PARKING_CATEGORIES, 'category_code');
  var record = {
    category_code: code, category_name: str_(payload.category_name),
    rate_type: oneOf_(payload.rate_type, ['FLAT', 'HOURLY_SLAB'], 'rate_type'),
    flat_rate: round2_(payload.flat_rate), base_hours: num_(payload.base_hours, 1),
    base_rate: round2_(payload.base_rate), extra_per_hour: round2_(payload.extra_per_hour),
    daily_max_cap: round2_(payload.daily_max_cap), grace_minutes: num_(payload.grace_minutes),
    overnight_penalty: round2_(payload.overnight_penalty),
    night_from: str_(payload.night_from) || '22:00',
    night_to: str_(payload.night_to) || '06:00',
    lost_ticket_fine: round2_(payload.lost_ticket_fine),
    weekly_pass_rate: round2_(payload.weekly_pass_rate),
    monthly_pass_rate: round2_(payload.monthly_pass_rate),
    total_slots: num_(payload.total_slots), slot_prefix: str_(payload.slot_prefix) || code,
    is_active: payload.is_active === undefined ? true : bool_(payload.is_active),
    updated_at: nowIso_(ctx.now)
  };
  var rowNum = repo.findRow(TT.PARK_RATES, 'category_code', code);
  var saved;
  if (rowNum) {
    saved = repo.updateRow(TT.PARK_RATES, rowNum, record);
  } else {
    record.rate_id = newId_('RAT', 5);
    saved = repo.append(TT.PARK_RATES, record);
  }
  invalidateTenantCache_(ctx.tenant_id, 'rates');
  tenantAudit_(ctx, { module: 'PARKING', action: 'RATE_SAVE', entity: 'RATE',
                      entity_id: code, new_value: jsonString_(record) });
  return ok_({ rate: saved }, {}, 'Rate slab saved.');
}

/** How many night windows the stay crosses — drives the overnight penalty. */
function countNightCrossings_(entry, exit, nightFrom, nightTo) {
  var from = str_(nightFrom) || '22:00';
  var to = str_(nightTo) || '06:00';
  var crossings = 0;
  var cursor = new Date(entry.getTime());
  var guard = 0;

  while (cursor.getTime() <= exit.getTime() && guard < 120) {
    guard++;
    var day = Utilities.formatDate(cursor, APP.TZ, 'yyyy-MM-dd');
    var start = parseIso_(day + 'T' + from + ':00');
    var endDay = (from > to) ? Utilities.formatDate(addDays_(cursor, 1), APP.TZ, 'yyyy-MM-dd') : day;
    var end = parseIso_(endDay + 'T' + to + ':00');
    if (start && end && entry < end && exit > start) crossings++;
    cursor = addDays_(cursor, 1);
  }
  return crossings;
}

/**
 * Server-side fare engine. The browser never computes money.
 * Returns every component so the slip can print the breakdown.
 */
function calcParkingFare_(rate, entryAt, exitAt, opts) {
  var o = opts || {};
  var mins = Math.max(0, Math.round((exitAt.getTime() - entryAt.getTime()) / 60000));
  var out = {
    duration_minutes: mins,
    duration_text: Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm',
    chargeable_hours: 0, base_fare: 0, extra_fare: 0, overnight_penalty: 0,
    lost_ticket_fine: 0, discount: round2_(o.discount), capped: false,
    free_reason: '', total_fare: 0
  };

  if (o.pass_id) {
    out.free_reason = 'Valid pass';
    out.total_fare = 0;
    return out;
  }
  var grace = num_(rate.grace_minutes);
  if (mins <= grace) {
    out.free_reason = 'Within the ' + grace + '-minute grace period';
    out.total_fare = 0;
    return out;
  }

  var hours = Math.max(1, Math.ceil(mins / 60));
  out.chargeable_hours = hours;

  if (str_(rate.rate_type).toUpperCase() === 'FLAT') {
    out.base_fare = round2_(rate.flat_rate);
  } else {
    var baseHours = Math.max(1, num_(rate.base_hours, 1));
    out.base_fare = round2_(rate.base_rate);
    if (hours > baseHours) {
      out.extra_fare = round2_((hours - baseHours) * num_(rate.extra_per_hour));
    }
  }

  var subtotal = round2_(out.base_fare + out.extra_fare);
  var cap = num_(rate.daily_max_cap);
  if (cap > 0) {
    var days = Math.max(1, Math.ceil(hours / 24));
    var ceiling = round2_(cap * days);
    if (subtotal > ceiling) {
      subtotal = ceiling;
      out.capped = true;
      out.extra_fare = round2_(Math.max(0, subtotal - out.base_fare));
      if (subtotal < out.base_fare) { out.base_fare = subtotal; out.extra_fare = 0; }
    }
  }

  if (num_(rate.overnight_penalty) > 0) {
    var nights = countNightCrossings_(entryAt, exitAt, rate.night_from, rate.night_to);
    out.overnight_penalty = round2_(nights * num_(rate.overnight_penalty));
  }
  if (o.lost_ticket) out.lost_ticket_fine = round2_(rate.lost_ticket_fine);

  out.total_fare = Math.max(0, round2_(subtotal + out.overnight_penalty +
                                       out.lost_ticket_fine - out.discount));
  return out;
}

function activePassFor_(ctx, vehicleNo, atDate) {
  var day = todayStr_(atDate || ctx.now);
  var rows = ctx.repo.findAll(TT.PARK_PASSES, 'vehicle_no', normalizeVehicleNo_(vehicleNo));
  for (var i = 0; i < rows.length; i++) {
    var p = rows[i];
    if (str_(p.status) !== 'ACTIVE') continue;
    if (str_(p.start_date) <= day && day <= str_(p.end_date)) return p;
  }
  return null;
}

function allocateSlot_(ctx, rate) {
  var total = num_(rate.total_slots);
  if (total <= 0) return '';
  var prefix = str_(rate.slot_prefix) || str_(rate.category_code);
  var parked = ctx.repo.findAll(TT.PARK_TICKETS, 'status', 'PARKED').filter(function (t) {
    return str_(t.category_code) === str_(rate.category_code);
  });
  var used = {};
  for (var i = 0; i < parked.length; i++) used[str_(parked[i].slot_no)] = true;
  for (var n = 1; n <= total; n++) {
    var slot = prefix + '-' + pad_(n, 2);
    if (!used[slot]) return slot;
  }
  throw appError_(CODE.CONFLICT,
    'All ' + total + ' ' + str_(rate.category_name) + ' slots are occupied.');
}

/** ACTION parking_entry */
function api_parkingEntry_(payload, ctx) {
  requireFields_(payload, ['category_code', 'vehicle_no']);
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);
  var vehicle = normalizeVehicleNo_(payload.vehicle_no);
  if (!isVehicleNo_(vehicle)) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Vehicle number looks invalid. Expected a format like HP12AB1234 or 24BH1234AB.');
  }
  var rate = findRate_(ctx, payload.category_code);
  if (!bool_(rate.is_active)) {
    throw appError_(CODE.VALIDATION_ERROR, 'That vehicle category is not active.');
  }

  var replay = findByIdempotency_(ctx, TT.PARK_TICKETS, payload.idempotency_key);
  if (replay) {
    return ok_({ ticket: replay, replayed: true }, {}, 'This entry was already recorded.');
  }

  var open = repo.findAll(TT.PARK_TICKETS, 'status', 'PARKED').filter(function (t) {
    return str_(t.vehicle_no) === vehicle;
  });
  if (open.length) {
    throw appError_(CODE.CONFLICT,
      'Vehicle ' + prettyVehicleNo_(vehicle) + ' is already inside on ticket ' +
      str_(open[0].ticket_no) + '.');
  }

  var pass = activePassFor_(ctx, vehicle, ctx.now);
  var slot = allocateSlot_(ctx, rate);

  var ticket = withLock_(function () {
    var stamp = compactStamp_(ctx.now);
    var seq = nextCounter_(repo, 'counter.ticket.' + stamp);
    var prefix = str_(setting_(settings, 'parking.ticket_prefix', 'PK'));
    var ticketNo = prefix + '-' + stamp + '-' + pad_(seq, 4);
    var id = newId_('TKT', 6);
    var row = {
      ticket_id: id, ticket_no: ticketNo,
      qr_payload: jsonString_({ t: ticketNo, v: vehicle, c: str_(rate.category_code), i: id }),
      category_code: str_(rate.category_code), vehicle_no: vehicle,
      mobile: normalizeMobile_(payload.mobile), slot_no: slot,
      entry_at: nowIso_(ctx.now), exit_at: '', duration_minutes: 0,
      chargeable_hours: 0, pass_id: pass ? str_(pass.pass_id) : '',
      base_fare: 0, extra_fare: 0, overnight_penalty: 0, lost_ticket_fine: 0,
      discount: 0, total_fare: 0, payment_mode: '', status: 'PARKED',
      is_overstay: false, entry_user_id: ctx.session.user_id, exit_user_id: '',
      shift_id: currentShiftId_(ctx), bill_id: '',
      idempotency_key: str_(payload.idempotency_key), notes: str_(payload.notes)
    };
    repo.append(TT.PARK_TICKETS, row);
    return row;
  });

  tenantAudit_(ctx, { module: 'PARKING', action: 'PARKING_ENTRY', entity: 'TICKET',
                      entity_id: ticket.ticket_id,
                      new_value: ticket.ticket_no + ' ' + prettyVehicleNo_(vehicle) + ' @ ' + slot });

  return ok_({
    ticket: ticket,
    vehicle_display: prettyVehicleNo_(vehicle),
    category_name: str_(rate.category_name),
    has_pass: !!pass,
    pass: pass ? { pass_no: str_(pass.pass_no), end_date: str_(pass.end_date) } : null,
    print: {
      business_name: str_(setting_(settings, 'biz.name', ctx.tenant.business_name)),
      address: str_(setting_(settings, 'biz.address', '')),
      mobile: str_(setting_(settings, 'biz.mobile', '')),
      entry_time_display: Utilities.formatDate(ctx.now, APP.TZ, 'dd-MM-yyyy hh:mm a'),
      rate_note: rateNote_(rate),
      qr_text: ticket.qr_payload,
      default_size: str_(setting_(settings, 'pos.print_size', '58MM'))
    }
  }, {}, 'Entry recorded. Slot ' + (slot || 'open') + '.');
}

function rateNote_(rate) {
  if (str_(rate.rate_type).toUpperCase() === 'FLAT') {
    return 'Flat ' + formatInr_(rate.flat_rate) + ' per entry';
  }
  return formatInr_(rate.base_rate) + ' for first ' + num_(rate.base_hours) + ' hr, then ' +
         formatInr_(rate.extra_per_hour) + '/hr' +
         (num_(rate.daily_max_cap) > 0 ? ' (max ' + formatInr_(rate.daily_max_cap) + '/day)' : '');
}

/** ACTION parking_lookup — QR payload, full ticket no, or last 4 of the plate. */
function api_parkingLookup_(payload, ctx) {
  var repo = ctx.repo;
  var q = str_(payload.query);
  if (!q) throw appError_(CODE.VALIDATION_ERROR, 'Enter a ticket number, QR code or vehicle digits.');

  var decoded = jsonParse_(q, null);
  if (decoded && decoded.t) q = str_(decoded.t);

  var matches = [];
  var byTicketNo = repo.findOne(TT.PARK_TICKETS, 'ticket_no', q);
  if (byTicketNo) matches.push(byTicketNo);

  if (!matches.length) {
    var byId = repo.findOne(TT.PARK_TICKETS, 'ticket_id', q);
    if (byId) matches.push(byId);
  }
  if (!matches.length) {
    var needle = normalizeVehicleNo_(q);
    var parked = repo.findAll(TT.PARK_TICKETS, 'status', 'PARKED');
    for (var i = 0; i < parked.length; i++) {
      var v = normalizeVehicleNo_(parked[i].vehicle_no);
      if (v === needle || (needle.length >= 3 && v.indexOf(needle) === v.length - needle.length)) {
        matches.push(parked[i]);
      }
    }
  }
  if (!matches.length) {
    return ok_({ tickets: [], count: 0 }, {}, 'No matching vehicle found inside.');
  }

  var out = matches.map(function (t) {
    var entry = parseIso_(t.entry_at);
    var rate = null;
    try { rate = findRate_(ctx, t.category_code); } catch (e) { rate = null; }
    var quote = rate ? calcParkingFare_(rate, entry, ctx.now,
      { pass_id: str_(t.pass_id), lost_ticket: false }) : null;
    return {
      ticket: t, vehicle_display: prettyVehicleNo_(t.vehicle_no),
      category_name: rate ? str_(rate.category_name) : str_(t.category_code),
      quote: quote,
      quote_display: quote ? formatInr_(quote.total_fare) : ''
    };
  });
  return ok_({ tickets: out, count: out.length });
}

/** ACTION parking_quote — fare preview before the gate opens. */
function api_parkingQuote_(payload, ctx) {
  requireFields_(payload, ['ticket_id']);
  var repo = ctx.repo;
  var ticket = repo.findOne(TT.PARK_TICKETS, 'ticket_id', str_(payload.ticket_id));
  if (!ticket) throw appError_(CODE.VALIDATION_ERROR, 'Ticket not found.');
  if (str_(ticket.status) !== 'PARKED') {
    throw appError_(CODE.VALIDATION_ERROR, 'This ticket is already closed.');
  }
  var rate = findRate_(ctx, ticket.category_code);
  var quote = calcParkingFare_(rate, parseIso_(ticket.entry_at), ctx.now, {
    pass_id: str_(ticket.pass_id), lost_ticket: bool_(payload.lost_ticket),
    discount: num_(payload.discount)
  });
  return ok_({
    ticket: ticket, quote: quote, quote_display: formatInr_(quote.total_fare),
    vehicle_display: prettyVehicleNo_(ticket.vehicle_no),
    category_name: str_(rate.category_name), rate_note: rateNote_(rate)
  });
}

/** ACTION parking_exit — closes the ticket and writes a GST bill. */
function api_parkingExit_(payload, ctx) {
  requireFields_(payload, ['ticket_id']);
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);

  var rowNum = repo.findRow(TT.PARK_TICKETS, 'ticket_id', str_(payload.ticket_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Ticket not found.');
  var ticket = repo.getRow(TT.PARK_TICKETS, rowNum);
  if (str_(ticket.status) !== 'PARKED') {
    throw appError_(CODE.CONFLICT, 'This ticket has already been closed (gate-out lock).');
  }

  var rate = findRate_(ctx, ticket.category_code);
  var entry = parseIso_(ticket.entry_at);
  var fare = calcParkingFare_(rate, entry, ctx.now, {
    pass_id: str_(ticket.pass_id), lost_ticket: bool_(payload.lost_ticket),
    discount: num_(payload.discount)
  });

  var overstayHours = num_(setting_(settings, 'parking.overstay_hours', 12));
  var isOverstay = fare.duration_minutes > overstayHours * 60;

  var billId = '', bill = null, items = null;
  if (fare.total_fare > 0) {
    var gstRate = num_(setting_(settings, 'parking.gst_rate', 18));
    var result = createBillCore_(ctx, {
      source: 'PARKING',
      items: [{
        source: 'PARKING', product_id: str_(rate.category_code), sku: str_(ticket.ticket_no),
        name: str_(rate.category_name) + ' parking — ' + prettyVehicleNo_(ticket.vehicle_no) +
              ' (' + fare.duration_text + ')',
        hsn_code: '996743', unit: 'pcs', qty: 1, mrp: fare.total_fare,
        rate: fare.total_fare, tax_inclusive: true, gst_rate: gstRate, cess_rate: 0
      }],
      customer: { name: prettyVehicleNo_(ticket.vehicle_no), mobile: str_(ticket.mobile) },
      payments: payload.payments ||
        (str_(payload.payment_mode) === 'UPI' ? { upi: fare.total_fare }
         : str_(payload.payment_mode) === 'CARD' ? { card: fare.total_fare }
         : { cash: fare.total_fare }),
      ticket_id: ticket.ticket_id,
      idempotency_key: str_(payload.idempotency_key) || ('PKEXIT-' + ticket.ticket_id),
      notes: 'Parking exit ' + str_(ticket.ticket_no),
      bill_status: 'COMPLETED',
      affect_stock: false
    });
    bill = result.bill; items = result.items; billId = result.bill.bill_id;
  }

  var paymentMode = str_(ticket.pass_id) ? 'PASS'
    : (fare.total_fare === 0 ? 'FREE'
       : oneOf_(payload.payment_mode || 'CASH', ['CASH', 'UPI', 'CARD', 'FASTAG'], 'payment_mode'));

  repo.updateRow(TT.PARK_TICKETS, rowNum, {
    exit_at: nowIso_(ctx.now), duration_minutes: fare.duration_minutes,
    chargeable_hours: fare.chargeable_hours, base_fare: fare.base_fare,
    extra_fare: fare.extra_fare, overnight_penalty: fare.overnight_penalty,
    lost_ticket_fine: fare.lost_ticket_fine, discount: fare.discount,
    total_fare: fare.total_fare, payment_mode: paymentMode,
    status: bool_(payload.lost_ticket) ? 'LOST' : 'EXITED',
    is_overstay: isOverstay, exit_user_id: ctx.session.user_id, bill_id: billId,
    notes: str_(ticket.notes) + (str_(payload.notes) ? ' | ' + str_(payload.notes) : '')
  });

  tenantAudit_(ctx, { module: 'PARKING', action: 'PARKING_EXIT', entity: 'TICKET',
                      entity_id: ticket.ticket_id,
                      new_value: str_(ticket.ticket_no) + ' ' + formatInr_(fare.total_fare) +
                                 ' ' + paymentMode,
                      reason: fare.free_reason });

  return ok_({
    ticket_no: str_(ticket.ticket_no), vehicle_display: prettyVehicleNo_(ticket.vehicle_no),
    fare: fare, fare_display: formatInr_(fare.total_fare), payment_mode: paymentMode,
    is_overstay: isOverstay, bill: bill, items: items,
    print: bill ? printPayload_(ctx, settings, bill, items) : {
      business: { name: str_(setting_(settings, 'biz.name', ctx.tenant.business_name)) },
      free_reason: fare.free_reason
    }
  }, {}, fare.total_fare > 0
      ? 'Exit cleared. Collect ' + formatInr_(fare.total_fare) + '.'
      : 'Exit cleared — no charge (' + fare.free_reason + ').');
}

function api_parkingLiveList_(payload, ctx) {
  var repo = ctx.repo;
  var settings = settingsMap_(ctx);
  var overstayHours = num_(setting_(settings, 'parking.overstay_hours', 12));
  var parked = repo.findAll(TT.PARK_TICKETS, 'status', 'PARKED');
  var rates = {};
  var rateRows = parkingRatesCached_(ctx);
  for (var i = 0; i < rateRows.length; i++) rates[str_(rateRows[i].category_code)] = rateRows[i];

  var out = [];
  for (var j = 0; j < parked.length; j++) {
    var t = parked[j];
    var entry = parseIso_(t.entry_at);
    var mins = entry ? diffMinutes_(entry, ctx.now) : 0;
    var rate = rates[str_(t.category_code)];
    var quote = (rate && entry) ? calcParkingFare_(rate, entry, ctx.now,
      { pass_id: str_(t.pass_id) }) : null;
    out.push({
      ticket_id: str_(t.ticket_id), ticket_no: str_(t.ticket_no),
      vehicle_no: str_(t.vehicle_no), vehicle_display: prettyVehicleNo_(t.vehicle_no),
      category_code: str_(t.category_code),
      category_name: rate ? str_(rate.category_name) : str_(t.category_code),
      slot_no: str_(t.slot_no), mobile: str_(t.mobile), entry_at: str_(t.entry_at),
      minutes_parked: mins,
      duration_text: Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm',
      has_pass: !!str_(t.pass_id),
      running_fare: quote ? quote.total_fare : 0,
      running_fare_display: quote ? formatInr_(quote.total_fare) : '',
      is_overstay: mins > overstayHours * 60,
      is_long_overstay: mins > 24 * 60
    });
  }
  out.sort(function (a, b) { return b.minutes_parked - a.minutes_parked; });
  var today = todayStr_(ctx.now), todayIn = 0;
  var recent = repo.between(TT.PARK_TICKETS, 'entry_at', today, today + 'T99');
  todayIn = recent.length;
  return ok_({
    parked: out, count: out.length, today_entries: todayIn,
    overstay_count: out.filter(function (o) { return o.is_overstay; }).length,
    server_time: nowIso_(ctx.now)
  });
}

/** ACTION parking_slot_grid — the live occupancy board. */
function api_parkingSlotGrid_(payload, ctx) {
  var repo = ctx.repo;
  var rates = parkingRatesCached_(ctx);
  var parked = repo.findAll(TT.PARK_TICKETS, 'status', 'PARKED');
  var bySlot = {};
  for (var i = 0; i < parked.length; i++) bySlot[str_(parked[i].slot_no)] = parked[i];

  var grid = [];
  for (var r = 0; r < rates.length; r++) {
    var rate = rates[r];
    if (!bool_(rate.is_active)) continue;
    var total = num_(rate.total_slots);
    var prefix = str_(rate.slot_prefix) || str_(rate.category_code);
    var slots = [];
    for (var n = 1; n <= total; n++) {
      var slotNo = prefix + '-' + pad_(n, 2);
      var occ = bySlot[slotNo];
      slots.push({
        slot_no: slotNo, occupied: !!occ,
        vehicle_display: occ ? prettyVehicleNo_(occ.vehicle_no) : '',
        ticket_id: occ ? str_(occ.ticket_id) : '',
        ticket_no: occ ? str_(occ.ticket_no) : '',
        minutes: occ ? diffMinutes_(parseIso_(occ.entry_at), ctx.now) : 0
      });
    }
    grid.push({
      category_code: str_(rate.category_code), category_name: str_(rate.category_name),
      total_slots: total,
      occupied: slots.filter(function (s) { return s.occupied; }).length,
      available: slots.filter(function (s) { return !s.occupied; }).length,
      slots: slots
    });
  }
  return ok_({ grid: grid, server_time: nowIso_(ctx.now) });
}

function api_parkingPassesList_(payload, ctx) {
  var repo = ctx.repo;
  var q = normalizeVehicleNo_(payload.search);
  var today = todayStr_(ctx.now);
  var rows = repo.readAll(TT.PARK_PASSES);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var p = rows[i];
    if (q && normalizeVehicleNo_(p.vehicle_no).indexOf(q) === -1 &&
        str_(p.mobile).indexOf(str_(payload.search)) === -1) continue;
    var daysLeft = str_(p.end_date) ? daysBetween_(ctx.now, parseIso_(p.end_date + 'T23:59:59')) : 0;
    out.push({
      pass_id: str_(p.pass_id), pass_no: str_(p.pass_no),
      category_code: str_(p.category_code), vehicle_no: str_(p.vehicle_no),
      vehicle_display: prettyVehicleNo_(p.vehicle_no), holder_name: str_(p.holder_name),
      mobile: str_(p.mobile), pass_type: str_(p.pass_type),
      start_date: str_(p.start_date), end_date: str_(p.end_date),
      amount: num_(p.amount), payment_mode: str_(p.payment_mode),
      status: (str_(p.status) === 'ACTIVE' && str_(p.end_date) < today) ? 'EXPIRED' : str_(p.status),
      days_left: daysLeft, expiring_soon: daysLeft >= 0 && daysLeft <= 5
    });
  }
  out.sort(function (a, b) { return a.days_left - b.days_left; });
  return ok_({ passes: out, count: out.length,
               expiring_soon: out.filter(function (p) {
                 return p.status === 'ACTIVE' && p.expiring_soon;
               }).length });
}

/** ACTION parking_pass_save — issue or renew a weekly/monthly pass. */
function api_parkingPassSave_(payload, ctx) {
  requireFields_(payload, ['category_code', 'vehicle_no', 'pass_type', 'holder_name']);
  var repo = ctx.repo;
  var vehicle = normalizeVehicleNo_(payload.vehicle_no);
  if (!isVehicleNo_(vehicle)) {
    throw appError_(CODE.VALIDATION_ERROR, 'Vehicle number looks invalid.');
  }
  var passType = oneOf_(payload.pass_type, ['WEEKLY', 'MONTHLY'], 'pass_type');
  var rate = findRate_(ctx, payload.category_code);
  var days = (passType === 'WEEKLY') ? 7 : 30;
  var defaultAmount = (passType === 'WEEKLY') ? num_(rate.weekly_pass_rate)
                                              : num_(rate.monthly_pass_rate);

  var existingRow = str_(payload.pass_id)
    ? repo.findRow(TT.PARK_PASSES, 'pass_id', str_(payload.pass_id)) : 0;

  var startDate, endDate;
  if (existingRow) {
    var old = repo.getRow(TT.PARK_PASSES, existingRow);
    var base = parseIso_(str_(old.end_date) + 'T00:00:00');
    if (!base || base < ctx.now) base = ctx.now;
    startDate = todayStr_(ctx.now);
    endDate = todayStr_(addDays_(base, days));
  } else {
    startDate = str_(payload.start_date) || todayStr_(ctx.now);
    var startObj = parseIso_(startDate + 'T00:00:00') || ctx.now;
    endDate = todayStr_(addDays_(startObj, days - 1));
  }

  var record = {
    category_code: str_(rate.category_code), vehicle_no: vehicle,
    holder_name: str_(payload.holder_name), mobile: normalizeMobile_(payload.mobile),
    pass_type: passType, start_date: startDate, end_date: endDate,
    amount: payload.amount !== undefined ? round2_(payload.amount) : defaultAmount,
    payment_mode: oneOf_(payload.payment_mode || 'CASH', ['CASH', 'UPI', 'CARD'], 'payment_mode'),
    status: 'ACTIVE', issued_by: ctx.session.user_id, reminder_sent_at: '',
    notes: str_(payload.notes)
  };

  var saved;
  if (existingRow) {
    record.renewed_at = nowIso_(ctx.now);
    saved = repo.updateRow(TT.PARK_PASSES, existingRow, record);
  } else {
    record.pass_id = newId_('PAS', 5);
    record.pass_no = 'PASS-' + pad_(nextCounter_(repo, 'counter.pass'), 4);
    record.created_at = nowIso_(ctx.now);
    record.renewed_at = '';
    saved = repo.append(TT.PARK_PASSES, record);
  }

  tenantAudit_(ctx, { module: 'PARKING', action: existingRow ? 'PASS_RENEW' : 'PASS_ISSUE',
                      entity: 'PASS', entity_id: str_(saved.pass_id),
                      new_value: prettyVehicleNo_(vehicle) + ' ' + passType + ' to ' + endDate });
  return ok_({ pass: saved, valid_till: endDate,
               amount_display: formatInr_(record.amount) }, {},
             (existingRow ? 'Pass renewed' : 'Pass issued') + ' until ' + endDate + '.');
}

/** ACTION parking_handover — operator shift summary for the gate. */
function api_parkingHandover_(payload, ctx) {
  var repo = ctx.repo;
  var from = str_(payload.from) || todayStr_(ctx.now);
  var to = str_(payload.to) || todayStr_(ctx.now);
  var userId = str_(payload.user_id) || ctx.session.user_id;

  var tickets = repo.readAll(TT.PARK_TICKETS);
  var summary = {
    entries: 0, exits: 0, collected: 0, cash: 0, upi: 0, card: 0, fastag: 0,
    pass_exits: 0, free_exits: 0, lost_tickets: 0, still_parked: 0, overstay: 0
  };
  var rows = [];
  var everyone = str_(payload.all_operators) === 'true';
  /* One line for each person who worked the gate, because a handover is
     between people: who let how many in, and who is holding how much. */
  var names = staffNameMap_(ctx);
  var byUser = {};
  var person = function (id) {
    var key = str_(id) || 'NA';
    if (!byUser[key]) {
      byUser[key] = { user_id: key, full_name: names[key] || (key === 'NA' ? 'Not recorded' : key),
                      entries: 0, exits: 0, cash: 0, upi: 0, card: 0, total: 0 };
    }
    return byUser[key];
  };

  for (var i = 0; i < tickets.length; i++) {
    var t = tickets[i];
    var entryDay = str_(t.entry_at).substring(0, 10);
    var exitDay = str_(t.exit_at).substring(0, 10);

    if (entryDay >= from && entryDay <= to
        && (everyone || str_(t.entry_user_id) === userId)) {
      summary.entries++;
      person(t.entry_user_id).entries++;
    }
    if (str_(t.status) === 'PARKED') { summary.still_parked++; if (bool_(t.is_overstay)) summary.overstay++; }
    if (!exitDay || exitDay < from || exitDay > to) continue;
    if (str_(t.exit_user_id) !== userId && !everyone) continue;

    summary.exits++;
    var fare = num_(t.total_fare);
    summary.collected = round2_(summary.collected + fare);
    var mode = str_(t.payment_mode);
    var op = person(t.exit_user_id);
    op.exits++;
    op.total = round2_(op.total + fare);
    if (mode === 'CASH') op.cash = round2_(op.cash + fare);
    else if (mode === 'UPI') op.upi = round2_(op.upi + fare);
    else if (mode === 'CARD') op.card = round2_(op.card + fare);
    if (mode === 'CASH') summary.cash = round2_(summary.cash + fare);
    else if (mode === 'UPI') summary.upi = round2_(summary.upi + fare);
    else if (mode === 'CARD') summary.card = round2_(summary.card + fare);
    else if (mode === 'FASTAG') summary.fastag = round2_(summary.fastag + fare);
    else if (mode === 'PASS') summary.pass_exits++;
    else summary.free_exits++;
    if (str_(t.status) === 'LOST') summary.lost_tickets++;

    rows.push({
      ticket_no: str_(t.ticket_no), vehicle: prettyVehicleNo_(t.vehicle_no),
      entry_at: str_(t.entry_at), exit_at: str_(t.exit_at),
      duration_minutes: num_(t.duration_minutes), total_fare: fare, payment_mode: mode
    });
  }

  return ok_({
    operator_user_id: userId, range: { from: from, to: to },
    operators: Object.keys(byUser).map(function (k) { return byUser[k]; })
      .sort(function (a, b) { return b.total - a.total; }),
    summary: summary,
    summary_display: {
      collected: formatInr_(summary.collected), cash: formatInr_(summary.cash),
      upi: formatInr_(summary.upi), card: formatInr_(summary.card),
      fastag: formatInr_(summary.fastag)
    },
    tickets: rows, count: rows.length
  });
}

/** Nightly: flips lapsed passes to EXPIRED and queues a reminder per pass. */
function expireLapsedPasses_(repoT) {
  var today = todayStr_();
  var rows = repoT.readAll(TT.PARK_PASSES);
  var expired = 0;
  for (var i = 0; i < rows.length; i++) {
    var p = rows[i];
    if (str_(p.status) !== 'ACTIVE') continue;
    if (str_(p.end_date) && str_(p.end_date) < today) {
      repoT.updateRow(TT.PARK_PASSES, p._row, { status: 'EXPIRED' });
      expired++;
    }
  }
  return expired;
}

/* =============================================================================
 * 5. SHIFT / DAY CLOSING — X-REPORT & Z-REPORT
 * ========================================================================== */

/** What ought to be in the drawer, worked out in one place. */
function drawerShould_(opening, totals) {
  return round2_(opening + totals.cash - totals.expense_total - num_(totals.refund_cash));
}

function computeShiftTotals_(ctx, shiftId, shiftDate) {
  var repo = ctx.repo;
  /* A shift's bills are dated from the day it was opened on. Reading every
     bill the shop ever cut to add up one evening got slower each day. */
  var since = shiftDate;
  if (shiftId) {
    var opened = repo.findOne(TT.SHIFT, 'shift_id', shiftId);
    since = str_(opened && opened.shift_date) || '';
  }
  var bills = repo.between(TT.BILLS, 'bill_date', since, shiftId ? '' : shiftDate);
  var totals = {
    bills_count: 0, void_count: 0, discount_total: 0, gross: 0, taxable: 0,
    tax: 0, net: 0, cash: 0, upi: 0, card: 0, credit: 0, round_off: 0,
    by_source: { RETAIL: 0, DINING: 0, PARKING: 0 },
    by_hour: {}, top_items: {}
  };

  for (var i = 0; i < bills.length; i++) {
    var b = bills[i];
    var match = shiftId ? (str_(b.shift_id) === shiftId)
                        : (str_(b.bill_date) === shiftDate);
    if (!match) continue;
    if (str_(b.bill_status) === 'HELD') continue;
    if (str_(b.bill_status) === 'VOID') { totals.void_count++; continue; }

    totals.bills_count++;
    totals.gross = round2_(totals.gross + num_(b.gross_amount));
    totals.discount_total = round2_(totals.discount_total + num_(b.item_discount_total) +
                                    num_(b.bill_discount_amount));
    totals.taxable = round2_(totals.taxable + num_(b.taxable_amount));
    totals.tax = round2_(totals.tax + num_(b.cgst_amount) + num_(b.sgst_amount) +
                         num_(b.igst_amount) + num_(b.cess_amount));
    totals.net = round2_(totals.net + num_(b.net_amount));
    totals.cash = round2_(totals.cash + num_(b.paid_cash));
    totals.upi = round2_(totals.upi + num_(b.paid_upi));
    totals.card = round2_(totals.card + num_(b.paid_card));
    totals.credit = round2_(totals.credit + num_(b.paid_credit));
    totals.round_off = round2_(totals.round_off + num_(b.round_off));

    var src = str_(b.source) || 'RETAIL';
    totals.by_source[src] = round2_((totals.by_source[src] || 0) + num_(b.net_amount));

    var hour = str_(b.bill_time).substring(0, 2);
    totals.by_hour[hour] = round2_((totals.by_hour[hour] || 0) + num_(b.net_amount));
  }

  var expenses = repo.query(TT.SHIFT, function (r) {
    var t = str_(r.entry_type);
    if (t !== 'EXPENSE' && t !== 'PAYOUT') return false;
    return shiftId ? (str_(r.shift_id) === shiftId) : (str_(r.shift_date) === shiftDate);
  });
  var expenseTotal = 0;
  var expenseRows = expenses.map(function (e) {
    expenseTotal = round2_(expenseTotal + num_(e.expense_amount));
    return { head: str_(e.expense_head), amount: num_(e.expense_amount),
             note: str_(e.expense_note), at: str_(e.opened_at), type: str_(e.entry_type) };
  });
  totals.expense_total = expenseTotal;
  totals.expenses = expenseRows;

  /* Money handed back out of this drawer. Without it a day with a cash
     refund closed short by exactly that much, every time, and the person
     on the counter had to explain it. */
  var back = sumReturns_(repo.query(TT.RETURNS, function (r) {
    return shiftId ? str_(r.shift_id) === shiftId : str_(r.return_date) === shiftDate;
  }));
  totals.refund_count = back.count;
  totals.refund_total = back.net;
  totals.refund_cash = back.cash;
  return totals;
}

function api_shiftCurrent_(payload, ctx) {
  var shiftId = currentShiftId_(ctx);
  if (!shiftId) {
    return ok_({ open: false, shift: null },
               {}, 'No shift is open. Open one to start the day.');
  }
  var shift = ctx.repo.findOne(TT.SHIFT, 'shift_id', shiftId);
  var totals = computeShiftTotals_(ctx, shiftId, todayStr_(ctx.now));
  return ok_({
    open: true, shift: shift, totals: totals,
    expected_cash: drawerShould_(num_(shift.opening_cash), totals),
    expected_cash_display: formatInr_(drawerShould_(num_(shift.opening_cash), totals))
  });
}

function api_shiftOpen_(payload, ctx) {
  var existing = currentShiftId_(ctx);
  if (existing) {
    throw appError_(CODE.CONFLICT, 'You already have an open shift (' + existing + ').');
  }
  var settings = settingsMap_(ctx);
  if (bool_(setting_(settings, 'shift.require_opening_cash')) &&
      (payload.opening_cash === undefined || payload.opening_cash === null ||
       payload.opening_cash === '')) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Count the cash in the drawer and enter it as the opening amount.');
  }
  var repo = ctx.repo;
  var shiftId = 'SH-' + compactStamp_(ctx.now) + '-' + pad_(nextCounter_(repo, 'counter.shift'), 3);
  var row = {
    entry_id: newId_('SHE', 6), entry_type: 'SHIFT_OPEN', shift_id: shiftId,
    shift_date: todayStr_(ctx.now),
    counter_id: str_(payload.counter_id) || str_(setting_(settings, 'pos.counter_id', 'C1')),
    user_id: ctx.session.user_id, user_name: ctx.session.full_name,
    opening_cash: round2_(payload.opening_cash), cash_sales: 0, upi_sales: 0,
    card_sales: 0, credit_sales: 0, total_sales: 0, bills_count: 0, void_count: 0,
    discount_total: 0, expense_total: 0, expected_cash: 0, physical_cash: 0,
    variance: 0, expense_head: '', expense_amount: 0, expense_note: '',
    opened_at: nowIso_(ctx.now), closed_at: '', status: 'OPEN',
    notes: str_(payload.notes)
  };
  repo.append(TT.SHIFT, row);
  tenantAudit_(ctx, { module: 'SHIFT', action: 'SHIFT_OPEN', entity: 'SHIFT',
                      entity_id: shiftId, new_value: formatInr_(row.opening_cash) });
  return ok_({ shift: row }, {}, 'Shift ' + shiftId + ' opened.');
}

function api_shiftExpense_(payload, ctx) {
  requireFields_(payload, ['expense_head', 'expense_amount']);
  var amount = round2_(payload.expense_amount);
  if (amount <= 0) throw appError_(CODE.VALIDATION_ERROR, 'Amount must be greater than zero.');
  var shiftId = currentShiftId_(ctx);
  if (!shiftId) throw appError_(CODE.VALIDATION_ERROR, 'Open a shift before recording expenses.');

  var settings = settingsMap_(ctx);
  var row = {
    entry_id: newId_('SHE', 6),
    entry_type: oneOf_(payload.entry_type || 'EXPENSE', ['EXPENSE', 'PAYOUT'], 'entry_type'),
    shift_id: shiftId, shift_date: todayStr_(ctx.now),
    counter_id: str_(setting_(settings, 'pos.counter_id', 'C1')),
    user_id: ctx.session.user_id, user_name: ctx.session.full_name,
    opening_cash: 0, cash_sales: 0, upi_sales: 0, card_sales: 0, credit_sales: 0,
    total_sales: 0, bills_count: 0, void_count: 0, discount_total: 0,
    expense_total: 0, expected_cash: 0, physical_cash: 0, variance: 0,
    expense_head: str_(payload.expense_head), expense_amount: amount,
    expense_note: str_(payload.expense_note), opened_at: nowIso_(ctx.now),
    closed_at: '', status: 'POSTED', notes: ''
  };
  ctx.repo.append(TT.SHIFT, row);
  tenantAudit_(ctx, { module: 'SHIFT', action: 'PETTY_CASH', entity: 'SHIFT',
                      entity_id: shiftId,
                      new_value: row.expense_head + ' ' + formatInr_(amount),
                      reason: row.expense_note });
  return ok_({ entry: row }, {}, formatInr_(amount) + ' recorded.');
}

/** ACTION shift_x_report — mid-shift read, does NOT close the shift. */
function api_shiftXReport_(payload, ctx) {
  var shiftId = str_(payload.shift_id) || currentShiftId_(ctx);
  var day = str_(payload.date) || todayStr_(ctx.now);
  var shift = shiftId ? ctx.repo.findOne(TT.SHIFT, 'shift_id', shiftId) : null;
  var totals = computeShiftTotals_(ctx, shiftId, day);
  var opening = shift ? num_(shift.opening_cash) : 0;
  var expected = drawerShould_(opening, totals);
  return ok_({
    report_type: 'X', shift_id: shiftId, shift_date: shift ? str_(shift.shift_date) : day,
    opened_at: shift ? str_(shift.opened_at) : '', opening_cash: opening,
    totals: totals, expected_cash: expected,
    display: {
      opening: formatInr_(opening), cash: formatInr_(totals.cash),
      upi: formatInr_(totals.upi), card: formatInr_(totals.card),
      credit: formatInr_(totals.credit), expenses: formatInr_(totals.expense_total),
      refunds: formatInr_(totals.refund_cash),
      expected: formatInr_(expected), net: formatInr_(totals.net)
    },
    generated_at: nowIso_(ctx.now)
  });
}

/** ACTION shift_close — the Z-Report. Locks the shift and flags any variance. */
function api_shiftClose_(payload, ctx) {
  requireFields_(payload, ['physical_cash']);
  var repo = ctx.repo;
  var shiftId = str_(payload.shift_id) || currentShiftId_(ctx);
  if (!shiftId) throw appError_(CODE.VALIDATION_ERROR, 'No open shift to close.');

  var openRow = repo.findRow(TT.SHIFT, 'shift_id', shiftId);
  var shift = repo.getRow(TT.SHIFT, openRow);
  if (str_(shift.status) === 'CLOSED') {
    throw appError_(CODE.CONFLICT, 'This shift is already closed.');
  }
  if (str_(shift.user_id) !== ctx.session.user_id &&
      ctx.session.role !== ROLE.OWNER && ctx.session.role !== ROLE.MANAGER) {
    throw appError_(CODE.FORBIDDEN, 'Only the shift owner or a manager can close this shift.');
  }

  var totals = computeShiftTotals_(ctx, shiftId, str_(shift.shift_date));
  var opening = num_(shift.opening_cash);
  var expected = drawerShould_(opening, totals);
  var physical = round2_(payload.physical_cash);
  var variance = round2_(physical - expected);

  /* A drawer that does not tie out is the one thing worth stopping for.
     Above the threshold the owner set, somebody has to say why. */
  var shiftSettings = settingsMap_(ctx);
  var reasonAbove = num_(setting_(shiftSettings, 'shift.variance_reason_above'));
  if (Math.abs(variance) > reasonAbove && !str_(payload.notes) && !str_(payload.variance_reason)) {
    throw appError_(CODE.VALIDATION_ERROR,
      'The drawer is off by ' + formatInr_(Math.abs(variance)) +
      '. Write a short reason before closing.');
  }

  var patch = {
    cash_sales: totals.cash, upi_sales: totals.upi, card_sales: totals.card,
    credit_sales: totals.credit, total_sales: totals.net,
    bills_count: totals.bills_count, void_count: totals.void_count,
    discount_total: totals.discount_total, expense_total: totals.expense_total,
    expected_cash: expected, physical_cash: physical, variance: variance,
    closed_at: nowIso_(ctx.now), status: 'CLOSED',
    notes: str_(payload.notes)
  };
  repo.updateRow(TT.SHIFT, openRow, patch);

  var closeRow = {
    entry_id: newId_('SHE', 6), entry_type: 'SHIFT_CLOSE', shift_id: shiftId,
    shift_date: str_(shift.shift_date), counter_id: str_(shift.counter_id),
    user_id: ctx.session.user_id, user_name: ctx.session.full_name,
    opening_cash: opening, cash_sales: totals.cash, upi_sales: totals.upi,
    card_sales: totals.card, credit_sales: totals.credit, total_sales: totals.net,
    bills_count: totals.bills_count, void_count: totals.void_count,
    discount_total: totals.discount_total, expense_total: totals.expense_total,
    expected_cash: expected, physical_cash: physical, variance: variance,
    expense_head: '', expense_amount: 0, expense_note: '',
    opened_at: str_(shift.opened_at), closed_at: nowIso_(ctx.now),
    status: 'CLOSED', notes: str_(payload.notes)
  };
  repo.append(TT.SHIFT, closeRow);

  if (Math.abs(variance) >= 1) {
    tenantAudit_(ctx, { module: 'SHIFT', action: 'CASH_VARIANCE', entity: 'SHIFT',
                        entity_id: shiftId, old_value: formatInr_(expected),
                        new_value: formatInr_(physical),
                        reason: str_(payload.variance_reason) || 'Variance at shift close' });
  }
  tenantAudit_(ctx, { module: 'SHIFT', action: 'SHIFT_CLOSE', entity: 'SHIFT',
                      entity_id: shiftId, new_value: formatInr_(totals.net) +
                      ' / variance ' + formatInr_(variance) });

  return ok_({
    report_type: 'Z', shift_id: shiftId, shift: closeRow, totals: totals,
    variance: variance, variance_flag: Math.abs(variance) >= 1,
    display: {
      opening: formatInr_(opening), cash: formatInr_(totals.cash),
      upi: formatInr_(totals.upi), card: formatInr_(totals.card),
      credit: formatInr_(totals.credit), expenses: formatInr_(totals.expense_total),
      refunds: formatInr_(totals.refund_cash),
      expected: formatInr_(expected), physical: formatInr_(physical),
      variance: formatInr_(variance), net: formatInr_(totals.net)
    },
    generated_at: nowIso_(ctx.now)
  }, {}, 'Shift closed. ' + (Math.abs(variance) < 1 ? 'Cash tallies.'
                             : 'Variance of ' + formatInr_(variance) + ' flagged.'));
}

function api_zReportList_(payload, ctx) {
  var from = str_(payload.from) || todayStr_(addDays_(ctx.now, -30));
  var to = str_(payload.to) || todayStr_(ctx.now);
  var rows = ctx.repo.query(TT.SHIFT, function (r) {
    if (str_(r.entry_type) !== 'SHIFT_CLOSE') return false;
    var d = str_(r.shift_date);
    return d >= from && d <= to;
  });
  rows.sort(function (a, b) { return str_(b.closed_at) < str_(a.closed_at) ? -1 : 1; });
  var agg = { total_sales: 0, cash: 0, upi: 0, card: 0, credit: 0,
              expenses: 0, variance: 0, bills: 0, voids: 0 };
  for (var i = 0; i < rows.length; i++) {
    agg.total_sales = round2_(agg.total_sales + num_(rows[i].total_sales));
    agg.cash = round2_(agg.cash + num_(rows[i].cash_sales));
    agg.upi = round2_(agg.upi + num_(rows[i].upi_sales));
    agg.card = round2_(agg.card + num_(rows[i].card_sales));
    agg.credit = round2_(agg.credit + num_(rows[i].credit_sales));
    agg.expenses = round2_(agg.expenses + num_(rows[i].expense_total));
    agg.variance = round2_(agg.variance + num_(rows[i].variance));
    agg.bills += num_(rows[i].bills_count);
    agg.voids += num_(rows[i].void_count);
  }
  return ok_({ reports: rows, count: rows.length, aggregate: agg,
               range: { from: from, to: to } });
}

/* =============================================================================
 * 6. WHATSAPP ENGINE — Mode A (wa.me) and Mode B (Meta Cloud API)
 * ========================================================================== */

var WA_TEMPLATES = {
  bill_receipt: {
    name: 'bill_receipt',
    vars: ['customer_name', 'business_name', 'invoice_no', 'amount', 'date'],
    text: function (v) {
      return 'Namaste ' + v.customer_name + ',\n\n' +
             'Thank you for shopping at ' + v.business_name + '.\n' +
             'Invoice: ' + v.invoice_no + '\n' +
             'Amount: ' + v.amount + '\n' +
             'Date: ' + v.date + '\n\n' +
             'Please keep this message as your receipt. Visit again!';
    }
  },
  parking_ticket: {
    name: 'parking_ticket',
    vars: ['vehicle_no', 'ticket_no', 'slot_no', 'entry_time', 'business_name'],
    text: function (v) {
      return v.business_name + ' — Parking Slip\n\n' +
             'Vehicle: ' + v.vehicle_no + '\n' +
             'Ticket: ' + v.ticket_no + '\n' +
             'Slot: ' + v.slot_no + '\n' +
             'Entry: ' + v.entry_time + '\n\n' +
             'Please show this message at exit. Drive safe!';
    }
  },
  parking_exit: {
    name: 'parking_exit',
    vars: ['vehicle_no', 'ticket_no', 'duration', 'amount', 'business_name'],
    text: function (v) {
      return v.business_name + ' — Parking Receipt\n\n' +
             'Vehicle: ' + v.vehicle_no + '\n' +
             'Ticket: ' + v.ticket_no + '\n' +
             'Duration: ' + v.duration + '\n' +
             'Paid: ' + v.amount + '\n\nThank you!';
    }
  },
  payment_reminder: {
    name: 'payment_reminder',
    vars: ['customer_name', 'business_name', 'amount', 'since'],
    text: function (v) {
      return 'Namaste ' + v.customer_name + ',\n\n' +
             'This is a gentle reminder from ' + v.business_name + '.\n' +
             'Your pending khata balance is ' + v.amount + ' (since ' + v.since + ').\n\n' +
             'Kindly clear it at your convenience. Thank you!';
    }
  },
  pass_expiry_alert: {
    name: 'pass_expiry_alert',
    vars: ['holder_name', 'vehicle_no', 'end_date', 'business_name'],
    text: function (v) {
      return 'Namaste ' + v.holder_name + ',\n\n' +
             'Your parking pass for ' + v.vehicle_no + ' at ' + v.business_name +
             ' expires on ' + v.end_date + '.\n\n' +
             'Please renew to keep your slot reserved.';
    }
  },
  trial_expiry_alert: {
    name: 'trial_expiry_alert',
    vars: ['owner_name', 'business_name', 'end_date'],
    text: function (v) {
      return 'Hello ' + v.owner_name + ',\n\n' +
             'Your ' + APP.NAME + ' access for ' + v.business_name +
             ' ends on ' + v.end_date + '.\n' +
             'Renew from the Billing screen to keep billing running without a pause.';
    }
  },
  daily_owner_summary: {
    name: 'daily_owner_summary',
    vars: ['business_name', 'date', 'bills', 'net', 'cash', 'upi', 'card', 'credit'],
    text: function (v) {
      return v.business_name + ' — Daily Summary (' + v.date + ')\n\n' +
             'Bills: ' + v.bills + '\n' +
             'Net Sales: ' + v.net + '\n' +
             'Cash: ' + v.cash + '\n' +
             'UPI: ' + v.upi + '\n' +
             'Card: ' + v.card + '\n' +
             'Credit: ' + v.credit + '\n\n' +
             'Generated by ' + APP.NAME + '.';
    }
  }
};

function buildWaMessage_(templateCode, vars) {
  var tpl = WA_TEMPLATES[str_(templateCode)];
  if (!tpl) {
    throw appError_(CODE.VALIDATION_ERROR, 'Unknown WhatsApp template: ' + templateCode);
  }
  var safe = {};
  for (var i = 0; i < tpl.vars.length; i++) {
    safe[tpl.vars[i]] = str_(vars[tpl.vars[i]]);
  }
  return { template: tpl, text: tpl.text(safe), vars: safe };
}

/** ACTION wa_build_link — Mode A, free and instant. */
function api_waBuildLink_(payload, ctx) {
  requireFields_(payload, ['template_code', 'to_mobile']);
  var mobile = normalizeMobile_(payload.to_mobile);
  if (!mobile) throw appError_(CODE.VALIDATION_ERROR, 'Enter a valid 10-digit Indian mobile number.');

  var settings = settingsMap_(ctx);
  var vars = payload.vars || {};
  if (!vars.business_name) vars.business_name = str_(setting_(settings, 'biz.name', ctx.tenant.business_name));

  var built = buildWaMessage_(payload.template_code, vars);
  var url = 'https://wa.me/' + mobileDigits_(mobile) + '?text=' + encodeURIComponent(built.text);

  ctx.repo.append(TT.WA_LOGS, {
    log_id: newId_('WAL', 6), at: nowIso_(ctx.now), mode: 'LINK',
    template_code: str_(payload.template_code), to_mobile: mobile,
    payload_json: jsonString_(built.vars), status: 'SENT', provider_message_id: '',
    error_text: '', retry_count: 0, next_retry_at: '', credits_used: 0,
    ref_type: str_(payload.ref_type) || 'SYSTEM', ref_id: str_(payload.ref_id),
    user_id: ctx.session.user_id
  });

  return ok_({ url: url, text: built.text, to_mobile: mobile, mode: 'LINK' }, {},
             'WhatsApp link ready.');
}

/** ACTION wa_send — Mode B, Meta Cloud API, credit-metered with a retry queue. */
function api_waSend_(payload, ctx) {
  requireFields_(payload, ['template_code', 'to_mobile']);
  var mobile = normalizeMobile_(payload.to_mobile);
  if (!mobile) throw appError_(CODE.VALIDATION_ERROR, 'Enter a valid 10-digit Indian mobile number.');

  var settings = settingsMap_(ctx);
  var vars = payload.vars || {};
  if (!vars.business_name) vars.business_name = str_(setting_(settings, 'biz.name', ctx.tenant.business_name));
  var built = buildWaMessage_(payload.template_code, vars);

  var dailyKey = cacheKey_('wa', ctx.tenant_id, compactStamp_(ctx.now));
  var sentToday = num_(cacheGet_(dailyKey));
  var dailyLimit = num_(setting_(settings, 'wa.daily_limit', 200));
  if (sentToday >= dailyLimit) {
    throw appError_(CODE.RATE_LIMITED,
      'Daily WhatsApp limit of ' + dailyLimit + ' messages reached for this business.');
  }

  var logRow = {
    log_id: newId_('WAL', 6), at: nowIso_(ctx.now), mode: 'CLOUD_API',
    template_code: str_(payload.template_code), to_mobile: mobile,
    payload_json: jsonString_(built.vars), status: 'QUEUED', provider_message_id: '',
    error_text: '', retry_count: 0, next_retry_at: '', credits_used: 0,
    ref_type: str_(payload.ref_type) || 'SYSTEM', ref_id: str_(payload.ref_id),
    user_id: ctx.session.user_id
  };
  ctx.repo.append(TT.WA_LOGS, logRow);

  if (!consumeWaCredit_(ctx.tenant_id, 1)) {
    ctx.repo.updateWhere(TT.WA_LOGS, 'log_id', logRow.log_id, {
      status: 'SKIPPED', error_text: 'No WhatsApp credits remaining'
    });
    throw appError_(CODE.TRIAL_EXPIRED,
      'No WhatsApp credits left. Redeem a credit token, or use the free wa.me link instead.');
  }

  var result = sendWhatsAppCloud_(mobile, built, str_(payload.template_code));
  var patch = {
    credits_used: 1,
    status: result.ok ? 'SENT' : 'FAILED',
    provider_message_id: str_(result.message_id),
    error_text: truncate_(result.error, 400),
    retry_count: result.ok ? 0 : 1,
    next_retry_at: result.ok ? '' : nowIso_(addMinutes_(ctx.now, 15))
  };
  ctx.repo.updateWhere(TT.WA_LOGS, 'log_id', logRow.log_id, patch);
  cachePut_(dailyKey, sentToday + 1, 90000);

  if (!result.ok) {
    return ok_({ log_id: logRow.log_id, status: 'FAILED', error: result.error,
                 queued_for_retry: true }, {},
               'Message could not be delivered yet. It is queued for retry.');
  }
  return ok_({ log_id: logRow.log_id, status: 'SENT',
               provider_message_id: result.message_id, text: built.text }, {},
             'WhatsApp message sent.');
}

/** Low-level Cloud API call. Never throws — the queue handles failures. */
function sendWhatsAppCloud_(mobile, built, templateCode) {
  var token = prop_('WHATSAPP_CLOUD_TOKEN');
  var phoneId = prop_('WHATSAPP_PHONE_ID');
  if (!token || !phoneId) {
    return { ok: false, error: 'WhatsApp Cloud API is not configured. Set WHATSAPP_CLOUD_TOKEN ' +
                               'and WHATSAPP_PHONE_ID in Script Properties.' };
  }
  var url = 'https://graph.facebook.com/' + APP.WA_GRAPH_VERSION + '/' + phoneId + '/messages';

  /* Meta requires an approved template for business-initiated messages. The
     template name must match the one approved in the WhatsApp Manager. */
  var components = [{
    type: 'body',
    parameters: built.template.vars.map(function (k) {
      return { type: 'text', text: str_(built.vars[k]) || '-' };
    })
  }];

  var body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: mobileDigits_(mobile),
    type: 'template',
    template: {
      name: str_(templateCode),
      language: { code: 'en' },
      components: components
    }
  };

  try {
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    var parsed = jsonParse_(res.getContentText(), {});
    if (code >= 200 && code < 300 && parsed.messages && parsed.messages.length) {
      return { ok: true, message_id: str_(parsed.messages[0].id) };
    }
    var err = (parsed.error && parsed.error.message) ? parsed.error.message
                                                     : ('HTTP ' + code);
    return { ok: false, error: err };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** Retries queued/failed Cloud API messages. Used by the UI and the nightly job. */
function processWaQueue_(repoT, tenant, limit) {
  var max = num_(limit, 20);
  var now = new Date();
  var rows = repoT.query(TT.WA_LOGS, function (l) {
    if (str_(l.mode) !== 'CLOUD_API') return false;
    var st = str_(l.status);
    if (st !== 'FAILED' && st !== 'QUEUED') return false;
    if (num_(l.retry_count) >= APP.WA_MAX_RETRY) return false;
    var next = parseIso_(l.next_retry_at);
    return !next || next <= now;
  }, max);

  var done = 0;
  for (var i = 0; i < rows.length; i++) {
    var l = rows[i];
    var vars = jsonParse_(l.payload_json, {}) || {};
    var built;
    try {
      built = buildWaMessage_(l.template_code, vars);
    } catch (e) {
      repoT.updateRow(TT.WA_LOGS, l._row, {
        status: 'FAILED', error_text: 'Unknown template', retry_count: APP.WA_MAX_RETRY
      });
      continue;
    }
    var result = sendWhatsAppCloud_(str_(l.to_mobile), built, str_(l.template_code));
    var retry = num_(l.retry_count) + 1;
    repoT.updateRow(TT.WA_LOGS, l._row, {
      status: result.ok ? 'SENT' : (retry >= APP.WA_MAX_RETRY ? 'FAILED' : 'QUEUED'),
      provider_message_id: str_(result.message_id),
      error_text: truncate_(result.error, 400),
      retry_count: retry,
      next_retry_at: result.ok ? '' : nowIso_(addMinutes_(now, 30 * retry))
    });
    if (result.ok) done++;
  }
  return done;
}

function api_waRetryQueue_(payload, ctx) {
  var sent = processWaQueue_(ctx.repo, ctx.tenant, num_(payload.limit, 20));
  return ok_({ delivered: sent }, {},
             sent ? sent + ' queued message(s) delivered.' : 'Nothing was ready to retry.');
}

function api_waLogsList_(payload, ctx) {
  var rows = ctx.repo.lastRows(TT.WA_LOGS, Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, 200)));
  var status = str_(payload.status).toUpperCase();
  var out = rows.filter(function (l) { return !status || str_(l.status) === status; });
  out.sort(function (a, b) { return str_(b.at) < str_(a.at) ? -1 : 1; });
  var counts = { SENT: 0, QUEUED: 0, FAILED: 0, SKIPPED: 0 };
  for (var i = 0; i < rows.length; i++) {
    var s = str_(rows[i].status);
    if (counts[s] !== undefined) counts[s]++;
  }
  return ok_({
    logs: out, count: out.length, counts: counts,
    templates: Object.keys(WA_TEMPLATES),
    wa_credits: num_(ctx.tenant.wa_credits),
    mode: str_(ctx.tenant.wa_mode) || 'LINK',
    cloud_configured: !!(prop_('WHATSAPP_CLOUD_TOKEN') && prop_('WHATSAPP_PHONE_ID'))
  });
}

/* =============================================================================
 * 7. REPORTS, DASHBOARD, CLAUDE REPORT PACK & FEED
 * ========================================================================== */

/** Resolves Today / 7D / 30D / FY / custom into an inclusive date range. */
function resolveRange_(payload, ctx) {
  var preset = str_(payload.range).toUpperCase();
  var to = str_(payload.to) || todayStr_(ctx.now);
  var from = str_(payload.from);

  if (!from) {
    if (preset === '7D') from = todayStr_(addDays_(ctx.now, -6));
    else if (preset === '30D') from = todayStr_(addDays_(ctx.now, -29));
    else if (preset === 'FY') {
      var y = Number(Utilities.formatDate(ctx.now, APP.TZ, 'yyyy'));
      var m = Number(Utilities.formatDate(ctx.now, APP.TZ, 'MM'));
      from = ((m >= 4) ? y : y - 1) + '-04-01';
    } else from = todayStr_(ctx.now);
  }
  return { from: from, to: to, preset: preset || 'CUSTOM' };
}

/**
 * Adds a set of bills up the way the dashboard needs them.
 *
 * Pulled out of the dashboard handler so the period being shown and the
 * period before it are counted by the same code. A comparison is only
 * worth putting on screen if both halves were worked out identically.
 */
function tallyBills_(bills, range, returns) {
  var trend = {}, bySource = { RETAIL: 0, DINING: 0, PARKING: 0 };
  var payMix = { cash: 0, upi: 0, card: 0, credit: 0 };
  var orderTypes = {};
  /* Sales by hour of the day. A restaurant lives or dies by its peak,
     and the hour is already sitting on every bill. */
  var hourly = [];
  for (var h = 0; h < 24; h++) hourly.push(0);
  var totals = { bills: 0, net: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0,
                 discount: 0, voids: 0, average: 0 };
  var billIds = {};

  for (var i = 0; i < bills.length; i++) {
    var b = bills[i];
    var d = str_(b.bill_date);
    if (d < range.from || d > range.to) continue;
    if (str_(b.bill_status) === 'HELD') continue;
    if (str_(b.bill_status) === 'VOID') { totals.voids++; continue; }

    billIds[str_(b.bill_id)] = true;
    totals.bills++;
    totals.net = round2_(totals.net + num_(b.net_amount));
    totals.taxable = round2_(totals.taxable + num_(b.taxable_amount));
    totals.cgst = round2_(totals.cgst + num_(b.cgst_amount));
    totals.sgst = round2_(totals.sgst + num_(b.sgst_amount));
    totals.igst = round2_(totals.igst + num_(b.igst_amount));
    totals.cess = round2_(totals.cess + num_(b.cess_amount));
    totals.discount = round2_(totals.discount + num_(b.item_discount_total) +
                              num_(b.bill_discount_amount));

    trend[d] = round2_((trend[d] || 0) + num_(b.net_amount));
    var src = str_(b.source) || 'RETAIL';
    bySource[src] = round2_((bySource[src] || 0) + num_(b.net_amount));

    var ot = str_(b.order_type);
    if (ot) orderTypes[ot] = round2_((orderTypes[ot] || 0) + num_(b.net_amount));

    var hh = parseInt(str_(b.bill_time).slice(0, 2), 10);
    if (hh >= 0 && hh <= 23) hourly[hh] = round2_(hourly[hh] + num_(b.net_amount));

    payMix.cash = round2_(payMix.cash + num_(b.paid_cash));
    payMix.upi = round2_(payMix.upi + num_(b.paid_upi));
    payMix.card = round2_(payMix.card + num_(b.paid_card));
    payMix.credit = round2_(payMix.credit + num_(b.paid_credit));
  }
  totals.average = totals.bills ? round2_(totals.net / totals.bills) : 0;

  /* What came back comes off: off the day it came back, off the way it
     was paid out and off the tax. `billed` keeps the figure before. */
  var back = sumReturns_(returns || []);
  totals.billed = totals.net;
  totals.returns = back.net;
  totals.returns_count = back.count;
  totals.net = round2_(totals.net - back.net);
  totals.taxable = round2_(totals.taxable - back.taxable);
  totals.cgst = round2_(totals.cgst - back.cgst);
  totals.sgst = round2_(totals.sgst - back.sgst);
  totals.igst = round2_(totals.igst - back.igst);
  payMix.cash = round2_(payMix.cash - back.cash);
  payMix.upi = round2_(payMix.upi - back.upi);
  payMix.card = round2_(payMix.card - back.card);
  payMix.credit = round2_(payMix.credit - back.credit);
  for (var q = 0; q < (returns || []).length; q++) {
    var rd = str_(returns[q].return_date);
    trend[rd] = round2_((trend[rd] || 0) - num_(returns[q].net_amount));
    var from = str_(returns[q].source) || 'RETAIL';
    bySource[from] = round2_((bySource[from] || 0) - num_(returns[q].net_amount));
  }
  totals.gst_liability = round2_(totals.cgst + totals.sgst + totals.igst + totals.cess);

  return { totals: totals, trend: trend, bySource: bySource, payMix: payMix,
           orderTypes: orderTypes, hourly: hourly, billIds: billIds };
}

/**
 * Every day in the window, including the ones that took nothing.
 *
 * Listing only the days that had a sale drew a line that skipped the
 * quiet days, which flatters a bad week and hides a closed Monday. A
 * span longer than a year is left as the days that traded, since nobody
 * reads 400 points as a shape.
 */
function trendOf_(byDay, range) {
  var span = daysBetweenStr_(range.from, range.to);
  if (span < 0 || span > 366) {
    return Object.keys(byDay).sort().map(function (d) { return { date: d, net: byDay[d] }; });
  }
  var out = [];
  for (var i = 0; i <= span; i++) {
    var day = shiftDateStr_(range.from, i);
    out.push({ date: day, net: byDay[day] || 0 });
  }
  return out;
}

/** May this person see what the shop earns, owes and holds? */
function seesBooks_(session) {
  var role = str_(session && session.role);
  if (role !== ROLE.OWNER && role !== ROLE.MANAGER && role !== ROLE.ACCOUNTANT &&
      role !== ROLE.SUPER_ADMIN) return false;
  return role === ROLE.SUPER_ADMIN || role === ROLE.OWNER ||
         !screenDenied_('report_profit_loss', sessionDeniedScreens_(session));
}

/** The first few of a list, largest first. */
function topOf_(map, field, n) {
  return Object.keys(map).map(function (k) { return map[k]; })
    .filter(function (r) { return num_(r[field]) > 0; })
    .sort(function (a, b) { return num_(b[field]) - num_(a[field]); }).slice(0, n);
}

/**
 * The rest of the picture: who bought, who sold, what is running out, what
 * is owed both ways, and what was earned.
 *
 * It works from rows the dashboard has already read wherever it can, so
 * the fuller screen costs the shop two or three small reads and not ten.
 * What a shop earns and owes is for the owner, the manager and the
 * accountant; anybody else gets the rest without it.
 */
function dashboardMore_(ctx, range, bills, billItems, billIds, products, customers, returns) {
  var repo = ctx.repo;
  var i;

  /* ---- who bought ---- */
  var buyers = {}, staff = {}, walkIns = 0, done = [], newBills = 0, repeatBills = 0;
  /* Bills by weekday and hour, Monday first. It takes a week for the days
     to be worth comparing. */
  var rush = null;
  if (daysBetweenStr_(range.from, range.to) >= 6) {
    rush = [];
    for (i = 0; i < 7; i++) { rush.push([]); for (var hr = 0; hr < 24; hr++) rush[i].push(0); }
  }
  for (i = 0; i < bills.length; i++) {
    var b = bills[i];
    if (!billIds[str_(b.bill_id)]) continue;
    done.push(b);
    if (rush) {
      var hh = parseInt(str_(b.bill_time).slice(0, 2), 10);
      var wd = new Date(str_(b.bill_date).slice(0, 10) + 'T00:00:00Z').getUTCDay();
      if (hh >= 0 && hh <= 23 && wd >= 0) rush[(wd + 6) % 7][hh]++;
    }
    var cid = str_(b.customer_id);
    if (!cid) walkIns++;
    else {
      if (!buyers[cid]) buyers[cid] = { customer_id: cid, name: str_(b.customer_name), bills: 0, net: 0 };
      buyers[cid].bills++;
      buyers[cid].net = round2_(buyers[cid].net + num_(b.net_amount));
    }
    var who = str_(b.user_name) || 'Not recorded';
    if (!staff[who]) staff[who] = { name: who, bills: 0, net: 0 };
    staff[who].bills++;
    staff[who].net = round2_(staff[who].net + num_(b.net_amount));
  }
  var fresh = 0, back = 0, debtors = [], khataDue = 0, owing = 0;
  /* What is owed, by the days since each customer's last bill. */
  var age = { week: 0, month: 0, two: 0, older: 0 }, oldest = 0;
  for (i = 0; i < customers.length; i++) {
    var c = customers[i];
    if (buyers[str_(c.customer_id)]) {
      var theirs = buyers[str_(c.customer_id)].bills;
      if (str_(c.created_at).substring(0, 10) >= range.from) { fresh++; newBills += theirs; }
      else { back++; repeatBills += theirs; }
      if (str_(c.name)) buyers[str_(c.customer_id)].name = str_(c.name);
    }
    if (num_(c.balance_due) > 0) {
      owing++;
      khataDue = round2_(khataDue + num_(c.balance_due));
      var last = str_(c.last_bill_at).substring(0, 10) || str_(c.created_at).substring(0, 10);
      var old = last ? Math.max(0, daysBetweenStr_(last, todayStr_(ctx.now))) : 0;
      var slot = old <= 7 ? 'week' : (old <= 30 ? 'month' : (old <= 60 ? 'two' : 'older'));
      age[slot] = round2_(age[slot] + num_(c.balance_due));
      if (old > oldest) oldest = old;
      debtors.push({ customer_id: str_(c.customer_id), name: str_(c.name),
                     balance: num_(c.balance_due), last_bill_at: str_(c.last_bill_at) });
    }
  }
  debtors.sort(function (a, b2) { return b2.balance - a.balance; });

  /* ---- what kind of thing sold ---- */
  var catOf = {}, cats = {};
  for (i = 0; i < products.length; i++) {
    catOf[str_(products[i].product_id)] = str_(products[i].category) || 'Uncategorised';
  }
  for (i = 0; i < billItems.length; i++) {
    if (!billIds[str_(billItems[i].bill_id)]) continue;
    var cat = catOf[str_(billItems[i].product_id)] || 'Uncategorised';
    if (!cats[cat]) cats[cat] = { name: cat, qty: 0, net: 0 };
    cats[cat].qty = round2_(cats[cat].qty + num_(billItems[i].qty));
    cats[cat].net = round2_(cats[cat].net + num_(billItems[i].line_total));
  }

  /* ---- the shelf ---- */
  var today = todayStr_(ctx.now);
  var soon = expiryLimit_(ctx);
  var low = [], out = 0, expiring = [], stockValue = 0, active = 0;
  for (i = 0; i < products.length; i++) {
    var p = products[i];
    if (!bool_(p.is_active)) continue;
    active++;
    var have = num_(p.current_stock);
    var at = num_(p.low_stock_alert);
    if (have > 0) stockValue = round2_(stockValue + have * num_(p.purchase_price));
    if (at > 0 && have <= at) {
      if (have <= 0) out++;
      low.push({ product_id: str_(p.product_id), name: str_(p.name), unit: str_(p.unit),
                 stock: have, alert_at: at });
    }
    var ends = str_(p.expiry_date).substring(0, 10);
    if (ends && have > 0 && ends <= soon) {
      expiring.push({ product_id: str_(p.product_id), name: str_(p.name), unit: str_(p.unit),
                      stock: have, expiry_date: ends, expired: ends < today });
    }
  }
  low.sort(function (a, b2) { return (a.stock / a.alert_at) - (b2.stock / b2.alert_at); });
  expiring.sort(function (a, b2) { return a.expiry_date < b2.expiry_date ? -1 : 1; });

  /* ---- the last few bills, whatever became of them ---- */
  var latest = bills.filter(function (x) { return str_(x.bill_status) !== 'HELD'; });
  latest.sort(function (a, b2) {
    var x = str_(a.bill_date) + ' ' + str_(a.bill_time), y = str_(b2.bill_date) + ' ' + str_(b2.bill_time);
    return x === y ? (str_(b2.invoice_no) < str_(a.invoice_no) ? -1 : 1) : (y < x ? -1 : 1);
  });
  latest = latest.slice(0, 8).map(function (x) {
    var ways = [['CASH', x.paid_cash], ['UPI', x.paid_upi], ['CARD', x.paid_card], ['KHATA', x.paid_credit]]
      .filter(function (w) { return num_(w[1]) > 0; }).map(function (w) { return w[0]; });
    return { bill_id: str_(x.bill_id), invoice_no: str_(x.invoice_no), bill_date: str_(x.bill_date),
             bill_time: str_(x.bill_time), customer_name: str_(x.customer_name),
             table_name: str_(x.table_name), source: str_(x.source), order_type: str_(x.order_type),
             net_amount: num_(x.net_amount), paid_by: ways, bill_status: str_(x.bill_status) };
  });

  var more = {
    customers: { new_count: fresh, repeat_count: back, new_bills: newBills,
                 repeat_bills: repeatBills, walk_in_bills: walkIns,
                 total: customers.length, top: topOf_(buyers, 'net', 5) },
    categories: topOf_(cats, 'net', 6),
    stock: { items: active, low_count: low.length, out_count: out, low: low.slice(0, 6),
             expiring_count: expiring.length, expiring: expiring.slice(0, 6) },
    recent_bills: latest,
    rush: rush,
    books: null
  };
  if (!seesBooks_(ctx.session)) return more;

  /* ---- what it earned, and what is owed either way ---- */
  var profit = profitFigures_(ctx, range, done, billItems.filter(function (x) {
    return billIds[str_(x.bill_id)];
  }), products, returns);

  var bought = 0, entries = 0;
  var ledger = repo.only(TT.STOCK, 'type', 'PURCHASE', 'at', range.from, range.to + 'T99');
  for (i = 0; i < ledger.length; i++) {
    if (num_(ledger[i].qty_in) <= 0) continue;
    entries++;
    bought = round2_(bought + num_(ledger[i].qty_in) * num_(ledger[i].rate));
  }
  var suppliers = repo.readAll(TT.SUPPLIERS);
  var supplierDue = 0, creditors = [];
  for (i = 0; i < suppliers.length; i++) {
    var due = num_(suppliers[i].current_balance);
    if (due <= 0) continue;
    supplierDue = round2_(supplierDue + due);
    creditors.push({ supplier_id: str_(suppliers[i].supplier_id), name: str_(suppliers[i].name), balance: due });
  }
  creditors.sort(function (a, b2) { return b2.balance - a.balance; });

  var shiftId = currentShiftId_(ctx);
  var drawer = null;
  if (shiftId) {
    var shift = repo.findOne(TT.SHIFT, 'shift_id', shiftId);
    drawer = { opened_at: str_(shift.opened_at), opening_cash: num_(shift.opening_cash),
               expected_cash: drawerShould_(num_(shift.opening_cash),
                                            computeShiftTotals_(ctx, shiftId, today)) };
  }

  more.books = {
    profit: profit,
    purchases: { value: bought, entries: entries },
    khata_due: khataDue, khata_customers: owing, debtors: debtors.slice(0, 5),
    khata_age: age, khata_oldest_days: oldest,
    supplier_due: supplierDue, creditors: creditors.slice(0, 5),
    stock_value: stockValue, drawer: drawer, staff: topOf_(staff, 'net', 6)
  };
  return more;
}

/**
 * Days that are over, added up once and kept for a while.
 *
 * The dashboard stands open on a counter all day. What yesterday took does
 * not change between one look and the next, and reading a fortnight of
 * bills again each time was most of what the screen cost. A bill cancelled
 * late shows in the comparison within a quarter of an hour.
 */
function pastTally_(ctx, range) {
  var over = range.to < todayStr_(ctx.now);
  var key = cacheKey_('past', ctx.tenant_id, range.from, range.to);
  var held = over ? cacheGet_(key) : null;
  if (held) return held;
  var full = tallyBills_(ctx.repo.between(TT.BILLS, 'bill_date', range.from, range.to), range,
                         returnsIn_(ctx, range.from, range.to));
  var kept = { totals: full.totals, trend: full.trend, hourly: full.hourly };
  if (over) cachePut_(key, kept, 900);
  return kept;
}

/** The fortnight up to the window on screen, whose own days are already counted. */
function leadUp_(ctx, week, range, trend) {
  var out = {};
  if (week.from < range.from) {
    var before = pastTally_(ctx, { from: week.from, to: shiftDateStr_(range.from, -1) }).trend;
    for (var d in before) if (before.hasOwnProperty(d)) out[d] = before[d];
  }
  for (var e in trend) if (trend.hasOwnProperty(e)) out[e] = trend[e];
  return out;
}

function api_dashboardSummary_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var repo = ctx.repo;
  var bills = repo.between(TT.BILLS, 'bill_date', range.from, range.to);
  /* Only the lines belonging to the bills just read, rather than every
     line the shop has ever printed. */
  var __billIds = [];
  for (var __b = 0; __b < bills.length; __b++) __billIds.push(bills[__b].bill_id);
  var billItems = repo.whereIn(TT.BILL_ITEMS, 'bill_id', __billIds);

  var returned = returnsIn_(ctx, range.from, range.to);
  var tally = tallyBills_(bills, range, returned);
  var totals = tally.totals, trend = tally.trend, bySource = tally.bySource;
  var payMix = tally.payMix, billIds = tally.billIds;

  /* The same window again, immediately before this one, so every figure
     on screen can say whether it is up or down. A number on its own
     tells a shopkeeper nothing - 1,610 rupees is a good day or a bad one
     only next to the day before it. One more indexed read. */
  var span = daysBetweenStr_(range.from, range.to) + 1;
  var prevTo = shiftDateStr_(range.from, -1);
  var prevRange = { from: shiftDateStr_(prevTo, -(span - 1)), to: prevTo };
  var prevTally = pastTally_(ctx, prevRange);

  /* Top items across all three modules. */
  var itemMap = {};
  for (var j = 0; j < billItems.length; j++) {
    var it = billItems[j];
    if (!billIds[str_(it.bill_id)]) continue;
    var key = str_(it.name);
    if (!itemMap[key]) itemMap[key] = { name: key, qty: 0, revenue: 0, source: str_(it.source) };
    itemMap[key].qty = round2_(itemMap[key].qty + num_(it.qty));
    itemMap[key].revenue = round2_(itemMap[key].revenue + num_(it.line_total));
  }
  var topItems = Object.keys(itemMap).map(function (k) { return itemMap[k]; });
  topItems.sort(function (a, b) { return b.revenue - a.revenue; });

  /* Hourly parking occupancy over the range. */
  var hourly = {};
  for (var h = 0; h < 24; h++) hourly[pad_(h, 2)] = 0;
  var inside = repo.findAll(TT.PARK_TICKETS, 'status', 'PARKED');
  var parkedNow = inside.length;
  var overstay = inside.filter(function (t) { return bool_(t.is_overstay); }).length;
  var tickets = repo.between(TT.PARK_TICKETS, 'entry_at', range.from, range.to + 'T99');
  for (var k = 0; k < tickets.length; k++) {
    var hh = str_(tickets[k].entry_at).substring(11, 13);
    if (hourly[hh] !== undefined) hourly[hh]++;
  }

  /* Dining live snapshot. */
  var tables = repo.readAll(TT.TABLES);
  var tableCounts = { FREE: 0, OCCUPIED: 0, KOT_SENT: 0, BILL_REQUESTED: 0, CLEANING: 0 };
  for (var m = 0; m < tables.length; m++) {
    var st = str_(tables[m].status) || 'FREE';
    if (tableCounts[st] !== undefined) tableCounts[st]++;
  }

  /* Alerts. */
  var products = productsCached_(ctx);
  var lowStock = 0;
  for (var n = 0; n < products.length; n++) {
    var th = num_(products[n].low_stock_alert);
    if (bool_(products[n].is_active) && th > 0 && num_(products[n].current_stock) <= th) lowStock++;
  }
  var customers = repo.readAll(TT.CUSTOMERS);
  var khataDue = 0;
  for (var o = 0; o < customers.length; o++) khataDue = round2_(khataDue + num_(customers[o].balance_due));

  /* The week that led here, whatever window is on screen: a single day
     on its own is a point, and a point has no direction. */
  var week = { from: shiftDateStr_(range.to, -13), to: range.to };
  var weekTrend = daysBetweenStr_(range.from, range.to) >= 6 ? null
    : trendOf_(leadUp_(ctx, week, range, trend), week);

  return ok_({
    range: range,
    totals: totals,
    totals_display: {
      net: formatInr_(totals.net), taxable: formatInr_(totals.taxable),
      gst: formatInr_(totals.gst_liability), discount: formatInr_(totals.discount),
      average: formatInr_(totals.average), khata_due: formatInr_(khataDue)
    },
    revenue_trend: trendOf_(trend, range),
    lead_up: weekTrend,
    by_source: bySource,
    payment_mix: payMix,
    hourly_sales: tally.hourly,
    order_types: tally.orderTypes,
    /* The window before this one, counted by the same code, so the UI can
       show a direction beside each figure rather than a bare number. */
    compare: {
      range: prevRange,
      net: prevTally.totals.net,
      bills: prevTally.totals.bills,
      taxable: prevTally.totals.taxable,
      average: prevTally.totals.average,
      gst_liability: prevTally.totals.gst_liability,
      discount: prevTally.totals.discount,
      voids: prevTally.totals.voids,
      returns: prevTally.totals.returns,
      hourly: prevTally.hourly,
      trend: trendOf_(prevTally.trend, prevRange)
    },
    top_items: topItems.slice(0, 10),
    gst: { cgst: totals.cgst, sgst: totals.sgst, igst: totals.igst,
           cess: totals.cess, total: totals.gst_liability },
    parking: { hourly_entries: hourly, parked_now: parkedNow, overstay: overstay },
    dining: { table_counts: tableCounts },
    alerts: { low_stock: lowStock, khata_due: khataDue, voids: totals.voids },
    more: dashboardMore_(ctx, range, bills, billItems, billIds, products, customers, returned),
    access: ctx.access,
    server_time: nowIso_(ctx.now)
  });
}

function api_gstSummary_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var repo = ctx.repo;
  var bills = repo.between(TT.BILLS, 'bill_date', range.from, range.to);
  var items = repo.whereIn(TT.BILL_ITEMS, 'bill_id', bills.map(function (b) { return b.bill_id; }));

  var keep = {};
  var b2b = { count: 0, taxable: 0, tax: 0 };
  var b2c = { count: 0, taxable: 0, tax: 0 };
  var totals = { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, net: 0, bills: 0 };

  for (var i = 0; i < bills.length; i++) {
    var b = bills[i];
    var d = str_(b.bill_date);
    if (d < range.from || d > range.to) continue;
    if (str_(b.bill_status) !== 'COMPLETED') continue;
    keep[str_(b.bill_id)] = true;

    var tax = round2_(num_(b.cgst_amount) + num_(b.sgst_amount) +
                      num_(b.igst_amount) + num_(b.cess_amount));
    totals.bills++;
    totals.taxable = round2_(totals.taxable + num_(b.taxable_amount));
    totals.cgst = round2_(totals.cgst + num_(b.cgst_amount));
    totals.sgst = round2_(totals.sgst + num_(b.sgst_amount));
    totals.igst = round2_(totals.igst + num_(b.igst_amount));
    totals.cess = round2_(totals.cess + num_(b.cess_amount));
    totals.net = round2_(totals.net + num_(b.net_amount));

    var bucket = str_(b.customer_gstin) ? b2b : b2c;
    bucket.count++;
    bucket.taxable = round2_(bucket.taxable + num_(b.taxable_amount));
    bucket.tax = round2_(bucket.tax + tax);
  }

  var lines = items.filter(function (it) { return keep[str_(it.bill_id)]; });
  var hsn = hsnSummary_(lines);
  hsn.sort(function (a, b) { return b.taxable_value - a.taxable_value; });

  var rateMap = {};
  for (var j = 0; j < lines.length; j++) {
    var r = num_(lines[j].gst_rate);
    if (!rateMap[r]) rateMap[r] = { gst_rate: r, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };
    rateMap[r].taxable = round2_(rateMap[r].taxable + num_(lines[j].taxable_value));
    rateMap[r].cgst = round2_(rateMap[r].cgst + num_(lines[j].cgst_amount));
    rateMap[r].sgst = round2_(rateMap[r].sgst + num_(lines[j].sgst_amount));
    rateMap[r].igst = round2_(rateMap[r].igst + num_(lines[j].igst_amount));
    rateMap[r].cess = round2_(rateMap[r].cess + num_(lines[j].cess_amount));
  }
  var byRate = Object.keys(rateMap).map(function (k) { return rateMap[k]; });
  byRate.sort(function (a, b) { return a.gst_rate - b.gst_rate; });

  var returns = repo.readAll(TT.RETURNS).filter(function (r) {
    var d = str_(r.return_date);
    return d >= range.from && d <= range.to;
  });
  var creditNotes = { count: returns.length, taxable: 0, tax: 0, net: 0 };
  for (var k = 0; k < returns.length; k++) {
    creditNotes.taxable = round2_(creditNotes.taxable + num_(returns[k].taxable_amount));
    creditNotes.tax = round2_(creditNotes.tax + num_(returns[k].cgst_amount) +
                              num_(returns[k].sgst_amount) + num_(returns[k].igst_amount));
    creditNotes.net = round2_(creditNotes.net + num_(returns[k].net_amount));
  }

  var settings = settingsMap_(ctx);
  return ok_({
    range: range,
    business: { name: str_(setting_(settings, 'biz.name', ctx.tenant.business_name)),
                gstin: str_(setting_(settings, 'biz.gstin', '')),
                state_code: str_(setting_(settings, 'biz.state_code', '')),
                state_name: str_(setting_(settings, 'biz.state_name', '')) },
    totals: totals,
    totals_display: {
      taxable: formatInr_(totals.taxable), cgst: formatInr_(totals.cgst),
      sgst: formatInr_(totals.sgst), igst: formatInr_(totals.igst),
      net: formatInr_(totals.net),
      liability: formatInr_(round2_(totals.cgst + totals.sgst + totals.igst + totals.cess))
    },
    b2b: b2b, b2c: b2c, by_rate: byRate, hsn_summary: hsn,
    credit_notes: creditNotes,
    net_liability: round2_(totals.cgst + totals.sgst + totals.igst + totals.cess -
                           creditNotes.tax),
    generated_at: nowIso_(ctx.now)
  });
}

/** Builds the anonymised aggregate block shared by the report pack and the feed. */
function buildAggregates_(ctx, range) {
  var repo = ctx.repo;
  var bills = repo.between(TT.BILLS, 'bill_date', range.from, range.to);
  var items = repo.whereIn(TT.BILL_ITEMS, 'bill_id', bills.map(function (b) { return b.bill_id; }));

  var keep = {};
  var agg = {
    bills: 0, voids: 0, held: 0, net: 0, taxable: 0, gst: 0, discount: 0,
    cash: 0, upi: 0, card: 0, credit: 0, round_off: 0,
    by_source: { RETAIL: 0, DINING: 0, PARKING: 0 },
    by_day: {}, by_hour: {}, by_weekday: {}
  };

  for (var i = 0; i < bills.length; i++) {
    var b = bills[i];
    var d = str_(b.bill_date);
    if (d < range.from || d > range.to) continue;
    if (str_(b.bill_status) === 'HELD') { agg.held++; continue; }
    if (str_(b.bill_status) === 'VOID') { agg.voids++; continue; }
    keep[str_(b.bill_id)] = true;

    agg.bills++;
    agg.net = round2_(agg.net + num_(b.net_amount));
    agg.taxable = round2_(agg.taxable + num_(b.taxable_amount));
    agg.gst = round2_(agg.gst + num_(b.cgst_amount) + num_(b.sgst_amount) +
                      num_(b.igst_amount) + num_(b.cess_amount));
    agg.discount = round2_(agg.discount + num_(b.item_discount_total) +
                           num_(b.bill_discount_amount));
    agg.cash = round2_(agg.cash + num_(b.paid_cash));
    agg.upi = round2_(agg.upi + num_(b.paid_upi));
    agg.card = round2_(agg.card + num_(b.paid_card));
    agg.credit = round2_(agg.credit + num_(b.paid_credit));
    agg.round_off = round2_(agg.round_off + num_(b.round_off));

    var src = str_(b.source) || 'RETAIL';
    agg.by_source[src] = round2_((agg.by_source[src] || 0) + num_(b.net_amount));
    agg.by_day[d] = round2_((agg.by_day[d] || 0) + num_(b.net_amount));
    var hh = str_(b.bill_time).substring(0, 2);
    agg.by_hour[hh] = round2_((agg.by_hour[hh] || 0) + num_(b.net_amount));
    var dayObj = parseIso_(d + 'T12:00:00');
    if (dayObj) {
      var wd = Utilities.formatDate(dayObj, APP.TZ, 'EEE');
      agg.by_weekday[wd] = round2_((agg.by_weekday[wd] || 0) + num_(b.net_amount));
    }
  }
  agg.average_bill = agg.bills ? round2_(agg.net / agg.bills) : 0;
  agg.void_rate_pct = agg.bills ? round2_(agg.voids * 100 / (agg.bills + agg.voids)) : 0;
  agg.discount_rate_pct = agg.net ? round2_(agg.discount * 100 / (agg.net + agg.discount)) : 0;

  /* Item performance — names only, never customers. */
  var itemMap = {};
  for (var j = 0; j < items.length; j++) {
    var it = items[j];
    if (!keep[str_(it.bill_id)]) continue;
    var key = str_(it.name) + '|' + str_(it.source);
    if (!itemMap[key]) {
      itemMap[key] = { name: str_(it.name), source: str_(it.source), qty: 0,
                       revenue: 0, gst_rate: num_(it.gst_rate) };
    }
    itemMap[key].qty = round2_(itemMap[key].qty + num_(it.qty));
    itemMap[key].revenue = round2_(itemMap[key].revenue + num_(it.line_total));
  }
  var itemList = Object.keys(itemMap).map(function (k) { return itemMap[k]; });
  itemList.sort(function (a, b) { return b.revenue - a.revenue; });

  /* Inventory health. */
  var products = repo.readAll(TT.PRODUCTS);
  var sold = {};
  for (var p = 0; p < itemList.length; p++) sold[itemList[p].name] = itemList[p].qty;
  var deadStock = [], lowStock = [], stockValue = 0;
  for (var q = 0; q < products.length; q++) {
    var pr = products[q];
    if (!bool_(pr.is_active)) continue;
    stockValue = round2_(stockValue + num_(pr.current_stock) * num_(pr.purchase_price));
    var th = num_(pr.low_stock_alert);
    if (th > 0 && num_(pr.current_stock) <= th) {
      lowStock.push({ name: str_(pr.name), stock: num_(pr.current_stock), threshold: th });
    }
    if (!sold[str_(pr.name)] && num_(pr.current_stock) > 0) {
      deadStock.push({ name: str_(pr.name), stock: num_(pr.current_stock),
                       value: round2_(num_(pr.current_stock) * num_(pr.purchase_price)) });
    }
  }
  deadStock.sort(function (a, b) { return b.value - a.value; });

  /* Parking occupancy by hour. */
  var tickets = repo.readAll(TT.PARK_TICKETS);
  var parkHour = {}, parkRevenue = 0, parkCount = 0, overstayCount = 0;
  var durations = [];
  for (var r = 0; r < tickets.length; r++) {
    var t = tickets[r];
    var day = str_(t.entry_at).substring(0, 10);
    if (day < range.from || day > range.to) continue;
    parkCount++;
    parkRevenue = round2_(parkRevenue + num_(t.total_fare));
    if (bool_(t.is_overstay)) overstayCount++;
    if (num_(t.duration_minutes) > 0) durations.push(num_(t.duration_minutes));
    var hh2 = str_(t.entry_at).substring(11, 13);
    parkHour[hh2] = (parkHour[hh2] || 0) + 1;
  }
  var avgDuration = durations.length
    ? Math.round(durations.reduce(function (a, b) { return a + b; }, 0) / durations.length) : 0;

  /* Shift variance / leakage. */
  var shifts = repo.query(TT.SHIFT, function (s) {
    return str_(s.entry_type) === 'SHIFT_CLOSE' &&
           str_(s.shift_date) >= range.from && str_(s.shift_date) <= range.to;
  });
  var variance = { shifts: shifts.length, total_variance: 0, worst: 0, expenses: 0 };
  for (var s2 = 0; s2 < shifts.length; s2++) {
    var v = num_(shifts[s2].variance);
    variance.total_variance = round2_(variance.total_variance + v);
    if (Math.abs(v) > Math.abs(variance.worst)) variance.worst = v;
    variance.expenses = round2_(variance.expenses + num_(shifts[s2].expense_total));
  }

  /* Receivables — totals only, no customer identities. */
  var customers = repo.readAll(TT.CUSTOMERS);
  var khata = { customers_with_due: 0, total_due: 0, largest_due: 0 };
  for (var c = 0; c < customers.length; c++) {
    var due = num_(customers[c].balance_due);
    if (due > 0) {
      khata.customers_with_due++;
      khata.total_due = round2_(khata.total_due + due);
      if (due > khata.largest_due) khata.largest_due = due;
    }
  }

  var dining = { kots: 0, cancelled_kots: 0, avg_prep_minutes: 0 };
  var kots = repo.readAll(TT.KOT);
  var prepTimes = [];
  for (var kk = 0; kk < kots.length; kk++) {
    var day2 = str_(kots[kk].placed_at).substring(0, 10);
    if (day2 < range.from || day2 > range.to) continue;
    dining.kots++;
    if (str_(kots[kk].status) === 'CANCELLED') dining.cancelled_kots++;
    var placed = parseIso_(kots[kk].placed_at), ready = parseIso_(kots[kk].ready_at);
    if (placed && ready) prepTimes.push(diffMinutes_(placed, ready));
  }
  if (prepTimes.length) {
    dining.avg_prep_minutes = Math.round(
      prepTimes.reduce(function (a, b) { return a + b; }, 0) / prepTimes.length);
  }

  return {
    sales: agg,
    top_items: itemList.slice(0, 20),
    slow_items: itemList.slice(-10).reverse(),
    inventory: { stock_value: stockValue, low_stock: lowStock.slice(0, 25),
                 dead_stock: deadStock.slice(0, 25), active_skus: products.length },
    parking: { tickets: parkCount, revenue: parkRevenue, by_hour: parkHour,
               avg_duration_minutes: avgDuration, overstay: overstayCount },
    dining: dining,
    shift_variance: variance,
    receivables: khata
  };
}

/**
 * ACTION report_pack — Mode 1, zero-cost.
 * Returns anonymised aggregates as JSON plus a Markdown brief and a ready-made
 * CFO prompt the owner can paste into Claude. No names, no mobiles, no GSTINs,
 * no credentials ever leave the tenant.
 */
function api_reportPack_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var agg = buildAggregates_(ctx, range);
  var settings = settingsMap_(ctx);

  var pack = {
    meta: {
      generated_at: nowIso_(ctx.now), app: APP.NAME, version: APP.VERSION,
      business_type: str_(ctx.tenant.business_type),
      state: str_(setting_(settings, 'biz.state_name', '')),
      currency: 'INR', timezone: APP.TZ, range: range,
      anonymised: true,
      excluded: ['customer names', 'mobile numbers', 'GSTINs', 'staff names',
                 'passwords', 'API keys', 'sheet ids']
    },
    data: agg
  };

  return ok_({
    pack: pack,
    markdown: reportPackMarkdown_(pack),
    claude_prompt: cfoPrompt_(pack),
    filename: 'report-pack-' + range.from + '_to_' + range.to + '.json'
  });
}

function reportPackMarkdown_(pack) {
  var s = pack.data.sales;
  var r = pack.meta.range;
  var lines = [];
  lines.push('# Business Report Pack');
  lines.push('');
  lines.push('- Period: **' + r.from + ' to ' + r.to + '** (' + r.preset + ')');
  lines.push('- Business type: ' + pack.meta.business_type + ' · ' + pack.meta.state);
  lines.push('- Generated: ' + pack.meta.generated_at + ' IST');
  lines.push('');
  lines.push('## Headline');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('|---|---|');
  lines.push('| Net sales | ' + formatInr_(s.net) + ' |');
  lines.push('| Bills | ' + s.bills + ' |');
  lines.push('| Average bill | ' + formatInr_(s.average_bill) + ' |');
  lines.push('| Taxable value | ' + formatInr_(s.taxable) + ' |');
  lines.push('| GST liability | ' + formatInr_(s.gst) + ' |');
  lines.push('| Discounts given | ' + formatInr_(s.discount) + ' (' + s.discount_rate_pct + '%) |');
  lines.push('| Voided bills | ' + s.voids + ' (' + s.void_rate_pct + '%) |');
  lines.push('');
  lines.push('## Revenue split');
  lines.push('');
  lines.push('| Module | Revenue |');
  lines.push('|---|---|');
  lines.push('| Retail | ' + formatInr_(s.by_source.RETAIL) + ' |');
  lines.push('| Dining | ' + formatInr_(s.by_source.DINING) + ' |');
  lines.push('| Parking | ' + formatInr_(s.by_source.PARKING) + ' |');
  lines.push('');
  lines.push('## Payment mix');
  lines.push('');
  lines.push('Cash ' + formatInr_(s.cash) + ' · UPI ' + formatInr_(s.upi) +
             ' · Card ' + formatInr_(s.card) + ' · Credit ' + formatInr_(s.credit));
  lines.push('');
  lines.push('## Top 10 items');
  lines.push('');
  lines.push('| Item | Module | Qty | Revenue |');
  lines.push('|---|---|---|---|');
  for (var i = 0; i < Math.min(10, pack.data.top_items.length); i++) {
    var t = pack.data.top_items[i];
    lines.push('| ' + t.name + ' | ' + t.source + ' | ' + t.qty + ' | ' + formatInr_(t.revenue) + ' |');
  }
  lines.push('');
  lines.push('## Operations');
  lines.push('');
  lines.push('- Stock value at cost: ' + formatInr_(pack.data.inventory.stock_value));
  lines.push('- Low-stock SKUs: ' + pack.data.inventory.low_stock.length);
  lines.push('- Dead-stock SKUs (no sale this period): ' + pack.data.inventory.dead_stock.length);
  lines.push('- Parking tickets: ' + pack.data.parking.tickets + ', revenue ' +
             formatInr_(pack.data.parking.revenue) + ', average stay ' +
             pack.data.parking.avg_duration_minutes + ' min');
  lines.push('- KOTs: ' + pack.data.dining.kots + ' (' + pack.data.dining.cancelled_kots +
             ' cancelled), average prep ' + pack.data.dining.avg_prep_minutes + ' min');
  lines.push('- Shift cash variance total: ' + formatInr_(pack.data.shift_variance.total_variance) +
             ' across ' + pack.data.shift_variance.shifts + ' shifts');
  lines.push('- Khata receivable: ' + formatInr_(pack.data.receivables.total_due) +
             ' from ' + pack.data.receivables.customers_with_due + ' customers');
  lines.push('');
  return lines.join('\n');
}

function cfoPrompt_(pack) {
  return [
    'You are my CFO and operations analyst for an Indian ' +
      String(pack.meta.business_type).toLowerCase().replace(/_/g, ' ') + ' business.',
    'All figures below are in INR, already aggregated and anonymised, for ' +
      pack.meta.range.from + ' to ' + pack.meta.range.to + ' (IST).',
    '',
    'Analyse the attached JSON and give me:',
    '1. An executive KPI read — net sales, average bill, module mix, and what moved.',
    '2. GST reconciliation sanity checks: does taxable value vs GST collected look consistent',
    '   with the rate mix? Flag anything that suggests a wrong HSN or rate.',
    '3. Fast movers to push and dead stock to liquidate, with rupee impact.',
    '4. Peak dining and parking hours, and the staffing change each one justifies.',
    '5. Leakage audit: void rate, discount rate, cash variance and KOT cancellations —',
    '   tell me which one is costing the most and what control to add.',
    '6. A prioritised 7-day action list, each item with the expected rupee impact.',
    '',
    'Be specific and numeric. Where the data is insufficient, say exactly what to start',
    'capturing. Do not invent figures that are not in the JSON.',
    '',
    '```json',
    JSON.stringify(pack, null, 2),
    '```'
  ].join('\n');
}

/**
 * GET action claude_report_feed — Mode 2.
 * Read-only, aggregate-only, protected by REPORT_FEED_KEY. Designed for a
 * future Claude API / MCP bridge to poll without a user session.
 */
function claudeReportFeed_(params) {
  var key = str_(params.key);
  var expected = prop_('REPORT_FEED_KEY');
  if (!expected) {
    return fail_(CODE.SERVER_ERROR,
      'Report feed is not configured. Set the REPORT_FEED_KEY Script Property.');
  }
  if (!safeEquals_(key, expected)) {
    return fail_(CODE.UNAUTHORIZED, 'Invalid feed key.');
  }

  var tenantId = str_(params.tenant_id);
  if (!tenantId) return fail_(CODE.VALIDATION_ERROR, 'tenant_id is required.');
  var tenant = loadTenant_(tenantId);
  if (!tenant) return fail_(CODE.VALIDATION_ERROR, 'Business not found.');
  if (!moduleEnabled_(tenant, 'claude_reports')) {
    return fail_(CODE.FORBIDDEN, 'Claude reports are not enabled for this business.');
  }

  var ctx = {
    now: new Date(), tenant: tenant, tenant_id: tenantId,
    repo: Repo_Tenant(tenant.tenant_sheet_id),
    session: { user_id: 'FEED', full_name: 'Report Feed', role: ROLE.ACCOUNTANT }
  };
  var range = resolveRange_({ range: str_(params.range) || '30D',
                              from: str_(params.from), to: str_(params.to) }, ctx);
  var agg = buildAggregates_(ctx, range);

  return ok_({
    meta: { tenant_id: tenantId, business_type: str_(tenant.business_type),
            range: range, generated_at: nowIso_(ctx.now), currency: 'INR',
            anonymised: true },
    kpis: {
      net_sales: agg.sales.net, bills: agg.sales.bills,
      average_bill: agg.sales.average_bill, gst_liability: agg.sales.gst,
      discount_rate_pct: agg.sales.discount_rate_pct,
      void_rate_pct: agg.sales.void_rate_pct,
      by_source: agg.sales.by_source, payment_mix: {
        cash: agg.sales.cash, upi: agg.sales.upi,
        card: agg.sales.card, credit: agg.sales.credit
      },
      by_day: agg.sales.by_day, by_hour: agg.sales.by_hour
    },
    operations: {
      stock_value: agg.inventory.stock_value,
      low_stock_count: agg.inventory.low_stock.length,
      dead_stock_count: agg.inventory.dead_stock.length,
      parking: agg.parking, dining: agg.dining,
      shift_variance: agg.shift_variance, receivables: agg.receivables
    },
    top_items: agg.top_items.slice(0, 10)
  });
}

/**
 * ACTION ask_ai_analyst — calls the Anthropic API only when a key is configured.
 * Without a key it returns a clear setup note so the UI can fall back to Mode 1.
 */
function api_askAiAnalyst_(payload, ctx) {
  var apiKey = prop_('ANTHROPIC_API_KEY');
  var range = resolveRange_(payload, ctx);

  if (!apiKey) {
    var pack = { meta: { range: range, business_type: str_(ctx.tenant.business_type),
                         generated_at: nowIso_(ctx.now), anonymised: true,
                         currency: 'INR', timezone: APP.TZ },
                 data: buildAggregates_(ctx, range) };
    return ok_({
      configured: false,
      setup_note: 'Live AI analysis is off because no ANTHROPIC_API_KEY is configured in ' +
                  'Script Properties. You can still use the free Report Pack: download the ' +
                  'JSON below and paste it into Claude with the prompt provided.',
      claude_prompt: cfoPrompt_(pack),
      pack: pack
    }, {}, 'AI analyst is not configured — using the free Report Pack instead.');
  }

  requireFields_(payload, ['question']);
  var agg = buildAggregates_(ctx, range);
  var system = 'You are a precise CFO analyst for an Indian small business. All amounts are ' +
               'INR. Use only the supplied aggregated data. Never invent figures. Answer in ' +
               'plain language with concrete numbers and clear next actions.';
  var userMsg = 'Period ' + range.from + ' to ' + range.to + '.\n\nQuestion: ' +
                str_(payload.question) + '\n\nData:\n```json\n' +
                JSON.stringify(agg) + '\n```';

  try {
    var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({
        model: str_(payload.model) || 'claude-sonnet-4-5',
        max_tokens: 1500,
        system: system,
        messages: [{ role: 'user', content: userMsg }]
      }),
      muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    var parsed = jsonParse_(res.getContentText(), {});
    if (code < 200 || code >= 300) {
      var msg = (parsed.error && parsed.error.message) ? parsed.error.message : ('HTTP ' + code);
      throw appError_(CODE.SERVER_ERROR, 'AI analyst call failed: ' + msg);
    }
    var text = '';
    var content = parsed.content || [];
    for (var i = 0; i < content.length; i++) {
      if (content[i].type === 'text') text += content[i].text;
    }
    tenantAudit_(ctx, { module: 'SETTINGS', action: 'AI_ANALYST_QUERY', entity: 'REPORT',
                        entity_id: range.from + '_' + range.to,
                        new_value: truncate_(payload.question, 200) });
    return ok_({ configured: true, answer: text, range: range,
                 usage: parsed.usage || {} }, {}, 'Analysis ready.');
  } catch (e) {
    if (e.appCode) throw e;
    throw appError_(CODE.SERVER_ERROR, 'AI analyst call failed: ' + e.message);
  }
}

function api_auditLogsList_(payload, ctx) {
  var rows = ctx.repo.lastRows(TT.AUDIT, Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, 200)));
  var action = str_(payload.action).toUpperCase();
  var module = str_(payload.module).toUpperCase();
  var out = rows.filter(function (l) {
    if (action && str_(l.action).toUpperCase().indexOf(action) === -1) return false;
    if (module && str_(l.module).toUpperCase() !== module) return false;
    return true;
  });
  out.sort(function (a, b) { return str_(b.at) < str_(a.at) ? -1 : 1; });
  return ok_({ logs: out, count: out.length });
}

/* =============================================================================
 * 8. EXPORTS & BACKUPS — the migration bridge
 * ========================================================================== */

/**
 * exportTenantFullJson(tenantId)
 * -----------------------------------------------------------------------------
 * One normalised, table-per-key document of a whole business. Every key maps
 * 1:1 onto a SQL table in docs/06-migration-to-sql.md, so moving to PostgreSQL
 * or Supabase is a load, not a rewrite.
 *
 * Callable directly from the Apps Script editor:  exportTenantFullJson('TNT-10001')
 */
function exportTenantFullJson(tenantId) {
  var repoM = Repo_Master();
  var tenant = repoM.findOne(MT.TENANTS, 'tenant_id', str_(tenantId));
  if (!tenant) throw appError_(CODE.VALIDATION_ERROR, 'Business not found: ' + tenantId);

  var repoT = Repo_Tenant(tenant.tenant_sheet_id);
  var doc = {
    export_meta: {
      app: APP.NAME, version: APP.VERSION, schema_version: 1,
      exported_at: nowIso_(), timezone: APP.TZ, currency: 'INR',
      tenant_id: tenant.tenant_id, source: 'GOOGLE_SHEETS'
    },
    tenant: {
      tenant_id: tenant.tenant_id, business_name: str_(tenant.business_name),
      business_type: str_(tenant.business_type), gstin: str_(tenant.gstin),
      state_code: str_(tenant.state_code), state_name: str_(tenant.state_name),
      address: str_(tenant.address), city: str_(tenant.city),
      pincode: str_(tenant.pincode), status: str_(tenant.status),
      plan_code: str_(tenant.plan_code),
      modules: jsonParse_(tenant.modules_json, {}) || {},
      trial_start_at: str_(tenant.trial_start_at), trial_end_at: str_(tenant.trial_end_at),
      paid_until_at: str_(tenant.paid_until_at), bill_credits: num_(tenant.bill_credits, -1),
      wa_credits: num_(tenant.wa_credits), wa_mode: str_(tenant.wa_mode),
      created_at: str_(tenant.created_at), terms_accepted_at: str_(tenant.terms_accepted_at)
    },
    /* Users are exported WITHOUT password hashes or salts. New credentials are
       issued at migration time; secrets never travel in an export file. */
    users: repoM.query(MT.USERS, function (u) {
      return str_(u.tenant_id) === tenant.tenant_id;
    }).map(function (u) {
      return {
        user_id: str_(u.user_id), full_name: str_(u.full_name), email: str_(u.email),
        mobile: str_(u.mobile), role: str_(u.role), status: str_(u.status),
        email_verified: bool_(u.email_verified), created_at: str_(u.created_at),
        last_login_at: str_(u.last_login_at)
      };
    }),
    token_ledger: repoM.query(MT.TOKEN_LEDGER, function (l) {
      return str_(l.tenant_id) === tenant.tenant_id;
    }).map(stripRowMeta_),
    support_tickets: repoM.query(MT.TICKETS, function (t) {
      return str_(t.tenant_id) === tenant.tenant_id;
    }).map(stripRowMeta_),
    tables: {}
  };

  var tabs = Object.keys(TENANT_SCHEMA);
  for (var i = 0; i < tabs.length; i++) {
    doc.tables[tabs[i]] = repoT.readAll(tabs[i]).map(stripRowMeta_);
  }

  doc.export_meta.row_counts = {};
  for (var j = 0; j < tabs.length; j++) {
    doc.export_meta.row_counts[tabs[j]] = doc.tables[tabs[j]].length;
  }
  doc.export_meta.row_counts.users = doc.users.length;
  return doc;
}

function stripRowMeta_(row) {
  var out = {};
  for (var k in row) {
    if (!Object.prototype.hasOwnProperty.call(row, k)) continue;
    if (k === '_row') continue;
    out[k] = row[k];
  }
  return out;
}

/**
 * One business, written out whole.
 *
 * Where there is Drive the file goes into the private backup folder and
 * a link comes back. Where there is none - which is every shop running
 * on Workers - there is no folder to write to and no link to hand over,
 * so the copy travels back with the answer and the browser saves it on
 * the shopkeeper's own machine. Reaching for the folder regardless is
 * how "Full JSON export" and "Back up now" both ended in "DriveApp is
 * not available: a tenant is a database, not a spreadsheet".
 *
 * Their data on their own device is the better end of the bargain in
 * any case: it is not sitting in somebody else's Drive.
 */
function writeTenantSnapshot_(tenantId, name) {
  var doc = exportTenantFullJson(tenantId);
  var json = JSON.stringify(doc, null, 2);
  if (!hasDriveStorage_()) {
    return { doc: doc, json: json, name: name, file_id: '', url: '' };
  }
  var file = getBackupFolder_().createFile(name, json, MimeType.PLAIN_TEXT);
  return { doc: doc, json: json, name: name,
           file_id: file.getId(), url: file.getUrl() };
}

/** ACTION export_tenant_json — the whole business, as one JSON file. */
function api_exportTenantJson_(payload, ctx) {
  var name = 'export-' + ctx.tenant_id + '-' + compactStamp_(ctx.now) + '-' +
             Utilities.formatDate(ctx.now, APP.TZ, 'HHmmss') + '.json';
  var snap = writeTenantSnapshot_(ctx.tenant_id, name);

  tenantAudit_(ctx, { module: 'SETTINGS', action: 'EXPORT_FULL_JSON', entity: 'TENANT',
                      entity_id: ctx.tenant_id,
                      new_value: name + ' (' + snap.json.length + ' bytes)' });

  /* The copy is left out only when there is a link to fetch it with
     instead; with no link it is the only way the data can be had. */
  var inline = (snap.url && snap.json.length > 400000) ? null : snap.doc;
  return ok_({
    filename: name,
    file_id: snap.file_id,
    download_url: snap.url,
    bytes: snap.json.length,
    row_counts: snap.doc.export_meta.row_counts,
    export: inline
  }, {}, inline ? 'Export ready.'
                : 'Export is large — download it from the Drive link.');
}

/** ACTION export_csv — one tab as RFC-4180 CSV text the browser can save. */
function api_exportCsv_(payload, ctx) {
  requireFields_(payload, ['table']);
  var tab = str_(payload.table);
  if (!TENANT_SCHEMA[tab]) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Unknown table. Allowed: ' + Object.keys(TENANT_SCHEMA).join(', '));
  }
  var rows = ctx.repo.readAll(tab);
  var headers = TENANT_SCHEMA[tab];
  var from = str_(payload.from), to = str_(payload.to);
  var dateField = (tab === TT.BILLS) ? 'bill_date'
                : (tab === TT.RETURNS) ? 'return_date'
                : (tab === TT.SHIFT) ? 'shift_date' : '';

  var out = [headers.map(csvCell_).join(',')];
  var exported = 0;
  for (var i = 0; i < rows.length; i++) {
    if (dateField && (from || to)) {
      var d = str_(rows[i][dateField]);
      if (from && d < from) continue;
      if (to && d > to) continue;
    }
    var line = [];
    for (var j = 0; j < headers.length; j++) line.push(csvCell_(rows[i][headers[j]]));
    out.push(line.join(','));
    exported++;
  }

  tenantAudit_(ctx, { module: 'SETTINGS', action: 'EXPORT_CSV', entity: 'TABLE',
                      entity_id: tab, new_value: exported + ' rows' });
  return ok_({
    table: tab, rows: exported,
    filename: tab + '-' + compactStamp_(ctx.now) + '.csv',
    csv: out.join('\r\n')
  });
}

function csvCell_(v) {
  if (v === null || v === undefined) return '';
  var s = String(v);
  if (s.charAt(0) === "'") s = s.substring(1);     /* undo the injection guard */
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

/**
 * A dated snapshot of one business.
 *
 * With Drive it goes into a folder named for today inside the private
 * backup folder, replacing an earlier run of the same day. Without
 * Drive there is nowhere to put it, so the snapshot is handed back
 * instead and whoever asked for it keeps it - which for the shopkeeper
 * pressing "Back up now" means a file on their own machine.
 */
function backupTenantSnapshot_(tenant) {
  var dayFolderName = compactStamp_();
  var name = tenant.tenant_id + '-' + dayFolderName + '.json';

  if (!hasDriveStorage_()) {
    var own = exportTenantFullJson(tenant.tenant_id);
    var ownJson = JSON.stringify(own);
    return {
      tenant_id: tenant.tenant_id, ok: true, file_id: '', file_name: name,
      bytes: ownJson.length, at: nowIso_(),
      row_counts: own.export_meta.row_counts, export: own
    };
  }

  var doc = exportTenantFullJson(tenant.tenant_id);
  var json = JSON.stringify(doc);
  var folder = getBackupFolder_();
  var it = folder.getFoldersByName(dayFolderName);
  var dayFolder = it.hasNext() ? it.next() : folder.createFolder(dayFolderName);

  var existing = dayFolder.getFilesByName(name);
  while (existing.hasNext()) existing.next().setTrashed(true);

  var file = dayFolder.createFile(name, json, MimeType.PLAIN_TEXT);
  return {
    tenant_id: tenant.tenant_id, ok: true, file_id: file.getId(), file_name: name,
    bytes: json.length, at: nowIso_(),
    row_counts: doc.export_meta.row_counts
  };
}

/** ACTION backup_now */
function api_backupNow_(payload, ctx) {
  var result = backupTenantSnapshot_(ctx.tenant);
  tenantAudit_(ctx, { module: 'SETTINGS', action: 'BACKUP_NOW', entity: 'TENANT',
                      entity_id: ctx.tenant_id, new_value: result.bytes + ' bytes' });
  return ok_(result, {}, result.file_id
    ? 'Backup written to your private Drive folder.'
    : 'Backup ready — saving it to your device now.');
}

/* =============================================================================
 * 9. EDITOR UTILITIES — safe to run by hand from the Apps Script console
 * ========================================================================== */

/** Re-applies the schema to every tenant sheet after a schema change. */
function migrateAllTenantSchemas() {
  var repoM = Repo_Master();
  var tenants = repoM.readAll(MT.TENANTS);
  var report = [];
  for (var i = 0; i < tenants.length; i++) {
    try {
      var repoT = Repo_Tenant(tenants[i].tenant_sheet_id);
      repoT.ensureAllTabs();
      invalidateTenantCache_(tenants[i].tenant_id);
      report.push({ tenant_id: tenants[i].tenant_id, ok: true });
    } catch (e) {
      report.push({ tenant_id: tenants[i].tenant_id, ok: false, error: e.message });
    }
  }
  console.log(JSON.stringify(report, null, 2));
  return report;
}

/** Prints the full action list with its RBAC rules — handy while building the UI. */
function printApiContract() {
  var routes = ROUTES_();
  var out = Object.keys(routes).sort().map(function (action) {
    var r = routes[action];
    return {
      action: action, auth: r.auth, write: !!r.write,
      module: r.module || '-', roles: r.roles ? r.roles.join('|') : 'ANY_TENANT_ROLE'
    };
  });
  console.log(JSON.stringify(out, null, 2));
  return out;
}

/** One-shot self-test of the maths that money depends on. Run after any edit. */
function runSelfTest() {
  var failures = [];
  function expect(name, actual, expected) {
    var a = (typeof actual === 'number') ? round2_(actual) : actual;
    var e = (typeof expected === 'number') ? round2_(expected) : expected;
    if (String(a) !== String(e)) failures.push(name + ': got ' + a + ', expected ' + e);
  }

  /* Tax-exclusive, intra-state */
  var r1 = computeBill_([
    { name: 'A', qty: 2, rate: 100, gst_rate: 18, tax_inclusive: false }
  ], { is_interstate: false, round_off_enabled: true });
  expect('exclusive taxable', r1.totals.taxable_amount, 200);
  expect('exclusive cgst', r1.totals.cgst_amount, 18);
  expect('exclusive sgst', r1.totals.sgst_amount, 18);
  expect('exclusive net', r1.totals.net_amount, 236);

  /* Tax-inclusive, inter-state */
  var r2 = computeBill_([
    { name: 'B', qty: 1, rate: 118, gst_rate: 18, tax_inclusive: true }
  ], { is_interstate: true, round_off_enabled: true });
  expect('inclusive taxable', r2.totals.taxable_amount, 100);
  expect('inclusive igst', r2.totals.igst_amount, 18);
  expect('inclusive cgst zero', r2.totals.cgst_amount, 0);
  expect('inclusive net', r2.totals.net_amount, 118);

  /* Bill-level discount distributed pro-rata */
  var r3 = computeBill_([
    { name: 'C', qty: 1, rate: 100, gst_rate: 5, tax_inclusive: false },
    { name: 'D', qty: 1, rate: 300, gst_rate: 5, tax_inclusive: false }
  ], { is_interstate: false, bill_discount_type: 'PCT', bill_discount_value: 10,
       round_off_enabled: false });
  expect('discount amount', r3.totals.bill_discount_amount, 40);
  expect('discount taxable', r3.totals.taxable_amount, 360);
  expect('discount line1 taxable', r3.lines[0].taxable_value, 90);
  expect('discount line2 taxable', r3.lines[1].taxable_value, 270);

  /* Round-off */
  var r4 = computeBill_([
    { name: 'E', qty: 3, rate: 33.33, gst_rate: 12, tax_inclusive: false }
  ], { is_interstate: false, round_off_enabled: true });
  expect('round off net is integer', r4.totals.net_amount % 1, 0);

  /* Amount in words */
  expect('words 1', amountInWords_(1234.50), 'Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only');
  expect('words 2', amountInWords_(10000000), 'Rupees One Crore Only');

  /* Mobile normalisation */
  expect('mobile plain', normalizeMobile_('9812345678'), '+919812345678');
  expect('mobile 91', normalizeMobile_('919812345678'), '+919812345678');
  expect('mobile spaced', normalizeMobile_('+91 98123 45678'), '+919812345678');
  expect('mobile bad', normalizeMobile_('12345'), '');

  /* Vehicle numbers */
  expect('vehicle ok', isVehicleNo_('HP12AB1234'), true);
  expect('vehicle bh', isVehicleNo_('24BH1234AB'), true);
  expect('vehicle bad', isVehicleNo_('XX'), false);

  /* Formula-injection guard */
  expect('sanitize formula', sanitizeCell_('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  expect('sanitize number', sanitizeCell_(-50), -50);

  /* Financial year */
  expect('fy april', fyCode_(parseIso_('2026-04-01T10:00:00')), '26-27');
  expect('fy march', fyCode_(parseIso_('2026-03-31T10:00:00')), '25-26');

  /* Parking fare: 2 base hours at 40, then 20/hr, capped at 200/day */
  var rate = { rate_type: 'HOURLY_SLAB', base_hours: 2, base_rate: 40,
               extra_per_hour: 20, daily_max_cap: 200, grace_minutes: 10,
               overnight_penalty: 0, lost_ticket_fine: 200 };
  var f1 = calcParkingFare_(rate, parseIso_('2026-04-01T10:00:00'),
                            parseIso_('2026-04-01T10:08:00'), {});
  expect('parking grace', f1.total_fare, 0);
  var f2 = calcParkingFare_(rate, parseIso_('2026-04-01T10:00:00'),
                            parseIso_('2026-04-01T13:30:00'), {});
  expect('parking 3.5h', f2.total_fare, 80);     /* 4 chargeable hrs: 40 + 2*20 */
  var f3 = calcParkingFare_(rate, parseIso_('2026-04-01T10:00:00'),
                            parseIso_('2026-04-02T06:00:00'), {});
  expect('parking capped', f3.capped, true);
  expect('parking cap value', f3.total_fare, 200);
  var f4 = calcParkingFare_(rate, parseIso_('2026-04-01T10:00:00'),
                            parseIso_('2026-04-01T13:30:00'), { pass_id: 'PAS-1' });
  expect('parking pass free', f4.total_fare, 0);

  /* Night crossings */
  expect('nights single', countNightCrossings_(parseIso_('2026-04-01T20:00:00'),
         parseIso_('2026-04-02T08:00:00'), '22:00', '06:00'), 1);
  expect('nights none', countNightCrossings_(parseIso_('2026-04-01T10:00:00'),
         parseIso_('2026-04-01T18:00:00'), '22:00', '06:00'), 0);

  /* Entitlement maths */
  var ent = applyEntitlement_({ status: 'EXPIRED', trial_end_at: nowIso_(addDays_(new Date(), -5)),
                                paid_until_at: '', bill_credits: -1, wa_credits: 10 },
                              { days: 30, bill_credits: -1, wa_credits: 250 });
  expect('entitlement status', ent.patch.status, 'ACTIVE');
  expect('entitlement wa', ent.patch.wa_credits, 260);

  /* INR formatting */
  expect('inr lakh', formatInr_(1234567.5), '\u20B912,34,567.50');
  expect('inr small', formatInr_(999), '\u20B9999.00');

  var result = { passed: failures.length === 0, failures: failures,
                 checks: 30 - failures.length };
  console.log(failures.length ? ('FAILED:\n' + failures.join('\n')) : 'ALL SELF-TESTS PASSED');
  return result;
}

/* =========================================================================
 * Item pictures
 * -------------------------------------------------------------------------
 * A picture of the item is the fastest way for somebody who cannot read
 * the list quickly to find the right row, and on a crowded counter it is
 * faster than any amount of searching.
 *
 * The weight is the whole problem. A phone camera makes two or three
 * megabytes, which is far too much to hold for every item of every shop,
 * and far too much to send down to a phone on a shop's connection. So the
 * phone shrinks it to a thumbnail before it is ever sent, and the server
 * refuses anything that arrives larger: a picture that would be expensive
 * never reaches storage in the first place.
 *
 * Devices ask for the index - the product ids and a hash each - which is a
 * few bytes a row, and then fetch only the pictures whose hash they do not
 * already hold. Opening the catalogue on a phone that is up to date costs
 * one small request and no pictures at all.
 * ===================================================================== */

/**
 * A short fingerprint of the picture, used only to tell one version from
 * another. Nothing secret depends on it, so a cheap rolling hash is the
 * right tool: hashSecret_ is deliberately slow and would turn a sync of
 * five hundred pictures into a stall.
 */
function photoHash_(text) {
  var h1 = 0x811c9dc5, h2 = 0x01000193;
  for (var i = 0; i < text.length; i++) {
    var c = text.charCodeAt(i);
    h1 = (h1 ^ c) >>> 0;
    h1 = (h1 * 16777619) >>> 0;
    h2 = (h2 + c * (i + 1)) >>> 0;
  }
  return ('00000000' + h1.toString(16)).slice(-8)
       + ('00000000' + h2.toString(16)).slice(-8)
       + '-' + text.length;
}

/** The most a stored thumbnail may weigh, before base64 expands it. */
var PHOTO_MAX_BYTES = 60 * 1024;

/** How many pictures one fetch may carry, so a reply stays a sane size. */
var PHOTO_FETCH_MAX = 24;

/** ACTION photo_save - keep a thumbnail against a product. */
function api_photoSave_(payload, ctx) {
  requireFields_(payload, ['product_id', 'data']);
  var repo = ctx.repo;
  var productId = str_(payload.product_id);
  if (!repo.findRow(TT.PRODUCTS, 'product_id', productId)) {
    throw appError_(CODE.VALIDATION_ERROR, 'Product not found.');
  }

  var data = str_(payload.data);
  /* Accept a data URL or the bare base64, because both are easy to send
     by accident and neither is wrong. */
  var comma = data.indexOf(',');
  if (data.slice(0, 5) === 'data:' && comma > -1) data = data.slice(comma + 1);
  data = data.replace(/\s/g, '');
  if (!data) throw appError_(CODE.VALIDATION_ERROR, 'The picture is empty.');
  if (!/^[A-Za-z0-9+/=]+$/.test(data)) {
    throw appError_(CODE.VALIDATION_ERROR, 'The picture is not in a format the server can read.');
  }

  /* base64 carries three bytes in every four characters. */
  var bytes = Math.floor(data.length * 3 / 4);
  if (bytes > PHOTO_MAX_BYTES) {
    throw appError_(CODE.VALIDATION_ERROR,
      'That picture is ' + Math.round(bytes / 1024) + ' KB. The limit is '
      + Math.round(PHOTO_MAX_BYTES / 1024) + ' KB - the app shrinks pictures before sending, '
      + 'so this one looks like it was sent whole.');
  }

  /* oneOf_ upper-cases, which is right for CASH and UPI and wrong for a
     MIME type, so this checks the list itself. */
  var mime = str_(payload.mime || 'image/jpeg').toLowerCase();
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mime) === -1) {
    throw appError_(CODE.VALIDATION_ERROR,
      'The picture must be a JPEG, PNG or WebP.');
  }
  var row = {
    product_id: productId,
    hash: photoHash_(data),
    mime: mime,
    bytes: bytes,
    data: data,
    updated_at: nowIso_(ctx.now),
    updated_by: str_(ctx.session && ctx.session.full_name)
  };
  var at = repo.findRow(TT.PHOTOS, 'product_id', productId);
  if (at) repo.updateRow(TT.PHOTOS, at, row);
  else repo.append(TT.PHOTOS, row);

  invalidateTenantCache_(ctx.tenant_id, 'products');
  tenantAudit_(ctx, { module: 'INVENTORY', action: 'PHOTO_SAVE', entity: 'PRODUCT',
                      entity_id: productId, new_value: Math.round(bytes / 1024) + ' KB' });
  return ok_({ product_id: productId, hash: row.hash, bytes: bytes }, {}, 'Picture saved.');
}

/** ACTION photo_delete - take the picture off a product. */
function api_photoDelete_(payload, ctx) {
  requireFields_(payload, ['product_id']);
  var repo = ctx.repo;
  var productId = str_(payload.product_id);
  if (!repo.findRow(TT.PHOTOS, 'product_id', productId)) {
    return ok_({ product_id: productId }, {}, 'There was no picture to remove.');
  }
  repo.deleteWhere(TT.PHOTOS, 'product_id', productId);
  invalidateTenantCache_(ctx.tenant_id, 'products');
  tenantAudit_(ctx, { module: 'INVENTORY', action: 'PHOTO_DELETE', entity: 'PRODUCT',
                      entity_id: productId });
  return ok_({ product_id: productId }, {}, 'Picture removed.');
}

/**
 * ACTION photo_index - which products have a picture, and which version.
 * Ids and hashes only. This is what a device asks on every sync, so it
 * has to stay small enough that asking costs nothing.
 */
function api_photoIndex_(payload, ctx) {
  var rows = ctx.repo.readAll(TT.PHOTOS);
  var out = [];
  var total = 0;
  for (var i = 0; i < rows.length; i++) {
    out.push({ product_id: str_(rows[i].product_id), hash: str_(rows[i].hash),
               bytes: num_(rows[i].bytes) });
    total += num_(rows[i].bytes);
  }
  return ok_({ photos: out, count: out.length, total_bytes: total });
}

/**
 * ACTION photo_fetch - the pictures a device says it does not have.
 * Capped per call so one reply cannot grow to something a phone on a
 * shop's connection will struggle to receive.
 */
function api_photoFetch_(payload, ctx) {
  var ids = payload && payload.product_ids;
  if (!Array.isArray(ids) || !ids.length) {
    throw appError_(CODE.VALIDATION_ERROR, 'Ask for at least one product.');
  }
  if (ids.length > PHOTO_FETCH_MAX) ids = ids.slice(0, PHOTO_FETCH_MAX);

  var repo = ctx.repo;
  var out = [];
  for (var i = 0; i < ids.length; i++) {
    var row = repo.findOne(TT.PHOTOS, 'product_id', str_(ids[i]));
    if (!row) continue;
    out.push({ product_id: str_(row.product_id), hash: str_(row.hash),
               mime: str_(row.mime) || 'image/jpeg', bytes: num_(row.bytes),
               data: str_(row.data) });
  }
  return ok_({ photos: out, count: out.length, more: ids.length >= PHOTO_FETCH_MAX });
}
