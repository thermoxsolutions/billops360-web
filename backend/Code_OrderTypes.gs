/*************************************************************************
 * BillOps360 - Code_OrderTypes.gs
 * -----------------------------------------------------------------------
 * One place that knows what each way of selling actually means.
 *
 * A restaurant sells the same food four ways and every way differs:
 *   DINE_IN   - a table, guests, a waiter, a service charge, KOTs
 *   TAKEAWAY  - no table, a token the customer waits for, packaging
 *   DELIVERY  - an address, a delivery charge, a rider, often a different
 *               menu price because an aggregator or a rider eats margin
 *   COUNTER   - a quick bill with no kitchen ticket at all
 *
 * Scattering those rules across the billing, KOT and print code is how a
 * takeaway ends up paying a service charge. So they live here, once, and
 * everything else asks.
 *************************************************************************/

var ORDER_TYPES = ['DINE_IN', 'TAKEAWAY', 'DELIVERY', 'COUNTER'];

function orderTypeDefs_() {
  return {
    DINE_IN: {
      key: 'DINE_IN', name: 'Dine-in', short: 'Table',
      needs_table: true, needs_customer: false, needs_address: false,
      makes_kot: true, gives_token: false,
      service_charge: true, packaging_charge: false, delivery_charge: false
    },
    TAKEAWAY: {
      key: 'TAKEAWAY', name: 'Takeaway', short: 'Parcel',
      needs_table: false, needs_customer: false, needs_address: false,
      makes_kot: true, gives_token: true,
      service_charge: false, packaging_charge: true, delivery_charge: false
    },
    DELIVERY: {
      key: 'DELIVERY', name: 'Delivery', short: 'Delivery',
      needs_table: false, needs_customer: true, needs_address: true,
      makes_kot: true, gives_token: true,
      service_charge: false, packaging_charge: true, delivery_charge: true
    },
    COUNTER: {
      key: 'COUNTER', name: 'Counter', short: 'Counter',
      needs_table: false, needs_customer: false, needs_address: false,
      makes_kot: false, gives_token: false,
      service_charge: false, packaging_charge: false, delivery_charge: false
    }
  };
}

function orderTypeDef_(key) {
  var defs = orderTypeDefs_();
  return defs[str_(key).toUpperCase()] || defs.DINE_IN;
}

/** The order types this business actually runs, from its settings. */
function enabledOrderTypes_(settings) {
  var raw = str_(setting_(settings, 'dining.order_types'));
  var list = [];
  if (raw) {
    var parts = raw.split(',');
    for (var i = 0; i < parts.length; i++) {
      var key = str_(parts[i]).toUpperCase();
      if (ORDER_TYPES.indexOf(key) !== -1 && list.indexOf(key) === -1) list.push(key);
    }
  }
  /* A business that has configured nothing still has to be able to sell. */
  return list.length ? list : ORDER_TYPES.slice();
}

function requireOrderType_(settings, raw) {
  var key = str_(raw || 'DINE_IN').toUpperCase();
  if (ORDER_TYPES.indexOf(key) === -1) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Order type must be one of: ' + ORDER_TYPES.join(', ') + '.');
  }
  var allowed = enabledOrderTypes_(settings);
  if (allowed.indexOf(key) === -1) {
    throw appError_(CODE.VALIDATION_ERROR,
      orderTypeDef_(key).name + ' is switched off for this business. '
      + 'Turn it on under Settings, Dining.');
  }
  return key;
}

/**
 * What one menu item costs for a given order type.
 *
 * A blank or zero override means "same as the counter price". That way a
 * business that charges the same everywhere never has to fill anything in,
 * and one that marks delivery up does it item by item.
 */
function menuPriceFor_(item, orderType) {
  var base = num_(item.price);
  var key = str_(orderType).toUpperCase();
  if (key === 'TAKEAWAY') {
    var t = num_(item.price_takeaway);
    return t > 0 ? t : base;
  }
  if (key === 'DELIVERY') {
    var d = num_(item.price_delivery);
    return d > 0 ? d : base;
  }
  return base;
}

/** Whether an item is sold at all for this order type. */
function menuAvailableFor_(item, orderType) {
  var raw = str_(item.available_in);
  if (!raw) return true;                       /* blank means everywhere */
  var key = str_(orderType).toUpperCase();
  var parts = raw.toUpperCase().split(',');
  for (var i = 0; i < parts.length; i++) {
    if (str_(parts[i]) === key) return true;
  }
  return false;
}

/** Normalise what the client sent into a clean CSV, or '' for everywhere. */
function normalizeAvailableIn_(raw) {
  if (raw === undefined || raw === null || raw === '') return '';
  var parts = Array.isArray(raw) ? raw : String(raw).split(',');
  var keep = [];
  for (var i = 0; i < parts.length; i++) {
    var key = str_(parts[i]).toUpperCase();
    if (ORDER_TYPES.indexOf(key) === -1) {
      throw appError_(CODE.VALIDATION_ERROR, 'Unknown order type: ' + parts[i]);
    }
    if (keep.indexOf(key) === -1) keep.push(key);
  }
  if (!keep.length || keep.length === ORDER_TYPES.length) return '';
  return keep.join(',');
}

/**
 * A token the customer can be called by: PT-0031, reset every day.
 * Dine-in has a table number, so it needs none.
 */
function nextOrderToken_(repo, settings, orderType, now) {
  if (!orderTypeDef_(orderType).gives_token) return '';
  var prefix = str_(setting_(settings, 'dining.token_prefix', 'T'));
  var day = Utilities.formatDate(now, APP.TZ, 'yyyyMMdd');
  var n = nextCounter_(repo, 'counter.token.' + day);
  return prefix + '-' + pad_(String(n), 4);
}

/**
 * The charges this order type adds, worked out from settings.
 * Returns plain numbers so the bill engine stays the only place that
 * decides how they are taxed and totalled.
 */
function orderTypeCharges_(settings, orderType, args) {
  var def = orderTypeDef_(orderType);
  var a = args || {};
  var out = { service_charge: 0, packaging_charge: 0, delivery_charge: 0 };

  if (def.service_charge && bool_(setting_(settings, 'dining.service_charge_enabled'))) {
    var pct = num_(setting_(settings, 'dining.service_charge_pct'));
    out.service_charge = round2_(num_(a.taxable) * pct / 100);
  }
  if (def.packaging_charge) {
    out.packaging_charge = (a.packaging_charge !== undefined && a.packaging_charge !== '')
      ? round2_(a.packaging_charge)
      : round2_(num_(setting_(settings, 'dining.packaging_charge')));
  }
  if (def.delivery_charge) {
    out.delivery_charge = (a.delivery_charge !== undefined && a.delivery_charge !== '')
      ? round2_(a.delivery_charge)
      : round2_(num_(setting_(settings, 'dining.delivery_charge')));
  }
  return out;
}

/** What the client needs to draw the order-type picker. */
function api_orderTypes_(payload, ctx) {
  var settings = settingsMap_(ctx);
  var allowed = enabledOrderTypes_(settings);
  var defs = orderTypeDefs_();
  var out = [];
  for (var i = 0; i < allowed.length; i++) {
    var def = defs[allowed[i]];
    out.push({
      key: def.key, name: def.name, short: def.short,
      needs_table: def.needs_table, needs_customer: def.needs_customer,
      needs_address: def.needs_address, makes_kot: def.makes_kot,
      gives_token: def.gives_token,
      service_charge: def.service_charge && bool_(setting_(settings, 'dining.service_charge_enabled'))
        ? num_(setting_(settings, 'dining.service_charge_pct')) : 0,
      packaging_charge: def.packaging_charge
        ? num_(setting_(settings, 'dining.packaging_charge')) : 0,
      delivery_charge: def.delivery_charge
        ? num_(setting_(settings, 'dining.delivery_charge')) : 0
    });
  }
  return ok_({ order_types: out, default_type: out.length ? out[0].key : 'DINE_IN' });
}
