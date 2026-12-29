/** The four ways a bill can look. */
function BILL_DESIGNS_() {
  return [['CLASSIC', 'Classic'], ['COMPACT', 'Compact'],
          ['DETAILED', 'Detailed'], ['ELEGANT', 'Elegant']];
}

/*************************************************************************
 * TX360 - Code_Settings.gs
 * -----------------------------------------------------------------------
 * The settings registry: the single place that says what a business can
 * configure for itself.
 *
 * Why a registry rather than a free-form key/value store:
 *   - an unknown key is rejected instead of silently stored, so a typo in
 *     a client cannot create a setting that nothing ever reads
 *   - every value is validated and coerced here, so the rest of the code
 *     can trust what it reads out of the settings map
 *   - defaults live in one place instead of being repeated at each call site
 *   - the frontend builds the whole Settings screen from this, so adding
 *     an option here makes it appear in the UI with no frontend change
 *
 * Adding a setting means: add it here, and read it where it matters with
 * setting_(map, key). Nothing else.
 *************************************************************************/

function SETTINGS_GROUPS_() {
  return [
    {
      key: 'business', name: 'Business', icon: 'building',
      blurb: 'Who you are. This is what prints on every bill.',
      settings: [
        { key: 'biz.name', label: 'Business name', type: 'TEXT', def: '', max: 120, required: true },
        { key: 'biz.legal_name', label: 'Legal name', type: 'TEXT', def: '', max: 120,
          help: 'Only if it differs from the trading name.' },
        { key: 'biz.gstin', label: 'GSTIN', type: 'GSTIN', def: '',
          help: 'Leave blank if you are not registered. Bills then print without tax lines.' },
        { key: 'biz.fssai_no', label: 'FSSAI number', type: 'TEXT', def: '', max: 20 },
        { key: 'biz.mobile', label: 'Mobile', type: 'MOBILE', def: '' },
        { key: 'biz.email', label: 'Email', type: 'EMAIL', def: '' },
        { key: 'biz.address', label: 'Address', type: 'TEXTAREA', def: '', max: 240 },
        { key: 'biz.city', label: 'City', type: 'TEXT', def: '', max: 60 },
        { key: 'biz.pincode', label: 'Pincode', type: 'TEXT', def: '', max: 6 },
        { key: 'biz.state_code', label: 'State', type: 'STATE', def: '', required: true,
          help: 'Decides CGST+SGST versus IGST on every bill.' },
        { key: 'biz.logo_url', label: 'Logo URL', type: 'URL', def: '',
          help: 'A square image works best on printed bills.' }
      ]
    },
    {
      key: 'invoice', name: 'Bill & invoice', icon: 'receipt',
      blurb: 'How the bill is numbered and what it shows.',
      settings: [
        { key: 'invoice.prefix', label: 'Invoice prefix', type: 'TEXT', def: 'INV', max: 10,
          help: 'Numbers run as PREFIX/FY/0001.' },
        { key: 'invoice.fy_reset', label: 'Restart numbering each financial year',
          type: 'BOOL', def: true },
        { key: 'invoice.copies', label: 'Copies printed for each bill', type: 'SELECT', def: '1',
          options: [['1', 'One copy'], ['2', 'Two copies'], ['3', 'Three copies']],
          help: 'With two, the first says ORIGINAL and the second DUPLICATE COPY.' },
        { key: 'invoice.copy_label', label: 'Heading when one copy is printed', type: 'SELECT', def: 'NONE',
          options: [['NONE', 'None'], ['ORIGINAL', 'Original for recipient'],
                    ['DUPLICATE', 'Duplicate for supplier'], ['TRIPLICATE', 'Triplicate']],
          help: 'Only the words at the top. To get a second paper, choose Two copies above.' },
        { key: 'invoice.show_biller', label: 'Print who made the bill', type: 'BOOL', def: false,
          help: 'The name of the person signed in, as Billed by, under the date.' },
        /* Which design each width of paper prints in. Chosen by looking at
           them, in Settings, Printers, Bill designs - a list of names here
           would only be a second place to get it wrong. */
        { key: 'invoice.design_58', label: 'Bill design, 2 inch paper', type: 'SELECT', def: '',
          hidden: true, options: BILL_DESIGNS_() },
        { key: 'invoice.design_80', label: 'Bill design, 3 inch paper', type: 'SELECT', def: '',
          hidden: true, options: BILL_DESIGNS_() },
        { key: 'invoice.show_hsn', label: 'Print HSN / SAC codes', type: 'BOOL', def: true,
          help: 'Against each item on the Detailed bill design and on the A4 sheet.' },
        /* Item, Qty, Rate and Amount always print, on one line. These three
           are the ones shops disagree about, so each is its own switch. */
        { key: 'invoice.show_sno', label: 'Number the lines on the bill', type: 'BOOL', def: true,
          help: 'A serial number against each item, on the Detailed bill design and on the A4 sheet.' },
        { key: 'invoice.show_mrp', label: 'Show MRP next to the rate', type: 'BOOL', def: false,
          help: 'Only useful where you sell below MRP and want the customer to see it.' },
        { key: 'invoice.show_discount_col', label: 'Give discount its own column',
          type: 'BOOL', def: false,
          help: 'On 3 inch paper and the A4 sheet. Off, or on 2 inch paper, a discount prints under the item.' },
        { key: 'invoice.show_savings', label: 'Print what the customer saved',
          type: 'BOOL', def: false, help: 'Shown only when a bill carries a discount.' },
        { key: 'invoice.price_change', label: 'Change a price while billing', type: 'SELECT',
          def: 'OFF',
          options: [['OFF', 'Not allowed'], ['MANAGER', 'Owner and manager'],
                    ['ALL', 'Everyone who bills']],
          help: 'For that one bill only. The price in Products stays as it is, and every change is written in the audit log.' },
        { key: 'invoice.upi_id', label: 'UPI ID for payment', type: 'TEXT', def: '', max: 80,
          help: 'Example: yourshop@okaxis' },
        { key: 'invoice.show_upi_qr', label: 'Print a UPI QR on the bill', type: 'BOOL', def: false,
          help: 'Needs a UPI ID above.' },
        { key: 'invoice.footer_note', label: 'Footer line', type: 'TEXT', def: '', max: 120,
          help: 'Example: Thank you, please visit again.' },
        { key: 'invoice.terms', label: 'Terms printed on the bill', type: 'TEXTAREA', def: '', max: 400 }
      ]
    },
    {
      key: 'tax', name: 'Tax', icon: 'percent',
      blurb: 'Defaults for new products. Each product can still differ.',
      settings: [
        { key: 'tax.default_gst_rate', label: 'Default GST rate', type: 'SELECT', def: 5,
          options: [[0, '0%'], [3, '3%'], [5, '5%'], [12, '12%'], [18, '18%'], [28, '28%']] },
        { key: 'tax.inclusive_default', label: 'Prices include tax by default', type: 'BOOL', def: false },
        { key: 'tax.round_off', label: 'Round the bill total to the nearest rupee',
          type: 'BOOL', def: true },
        { key: 'tax.cess_enabled', label: 'Use cess', type: 'BOOL', def: false,
          help: 'Turn on only if you sell cess goods such as tobacco or aerated drinks.' }
      ]
    },
    {
      key: 'pos', name: 'Billing counter', icon: 'cart', module: 'retail',
      blurb: 'How the billing screen behaves day to day.',
      settings: [
        { key: 'pos.counter_id', label: 'Counter ID', type: 'TEXT', def: 'C1', max: 10,
          help: 'Shows on bills when you run more than one counter.' },
        { key: 'pos.print_size', label: 'Printer width', type: 'SELECT', def: '80MM',
          options: [['58MM', '58 mm thermal'], ['80MM', '80 mm thermal'], ['A4', 'A4 sheet']] },
        /* The one choice there was before each width had its own. Still what
           a shop that has not chosen again prints in. */
        { key: 'pos.receipt_theme', label: 'Bill design', type: 'SELECT', def: 'CLASSIC',
          hidden: true, options: BILL_DESIGNS_() },
        { key: 'pos.auto_print', label: 'Print as soon as a bill is saved', type: 'BOOL', def: true },
        { key: 'pos.default_payment', label: 'Payment selected by default', type: 'SELECT', def: 'CASH',
          options: [['CASH', 'Cash'], ['UPI', 'UPI'], ['CARD', 'Card']] },
        { key: 'pos.require_customer', label: 'Customer details', type: 'SELECT', def: 'OPTIONAL',
          options: [['NEVER', 'Do not ask'], ['OPTIONAL', 'Ask, but allow skipping'],
                    ['REQUIRED', 'Required on every bill']] },
        { key: 'pos.max_discount_pct', label: 'Largest discount anyone may give', type: 'NUMBER',
          def: 100, min: 0, max: 100, unit: '%' },
        { key: 'pos.discount_needs_pin_above', label: 'Discount above this needs a manager PIN',
          type: 'NUMBER', def: 100, min: 0, max: 1000000, unit: '₹' },
        { key: 'pos.allow_negative_stock', label: 'Allow billing when stock runs out',
          type: 'BOOL', def: false,
          help: 'Off is safer. On is useful if your stock counts are not yet accurate.' },
        { key: 'pos.low_stock_warn', label: 'Warn at the counter when stock is low',
          type: 'BOOL', def: true }
      ]
    },
    {
      key: 'stock', name: 'Stock', icon: 'box',
      blurb: 'Defaults for new products and stock warnings.',
      settings: [
        { key: 'stock.low_alert_default', label: 'Low stock alert for new products',
          type: 'NUMBER', def: 5, min: 0, max: 100000 },
        { key: 'stock.track_batches', label: 'Track batch and expiry', type: 'BOOL', def: false,
          help: 'Adds batch and expiry to products and stock in, and prints them on the bill.' },
        { key: 'stock.expiry_warn_days', label: 'Warn this many days before expiry',
          type: 'NUMBER', def: 30, min: 0, max: 365, unit: 'days' }
      ]
    },
    {
      key: 'credit', name: 'Khata / credit', icon: 'people',
      blurb: 'How much credit a customer may take, and when to chase it.',
      settings: [
        { key: 'credit.default_limit', label: 'Credit limit for new customers', type: 'NUMBER',
          def: 0, min: 0, max: 10000000, unit: '₹',
          help: 'Zero means no limit is set on the customer.' },
        { key: 'credit.block_over_limit', label: 'Block a bill that crosses the limit',
          type: 'BOOL', def: true,
          help: 'Off lets the bill through and simply records the higher balance.' },
        { key: 'credit.remind_after_days', hidden: true, label: 'Treat credit as overdue after', type: 'NUMBER',
          def: 30, min: 1, max: 365, unit: 'days' }
      ]
    },
    {
      key: 'dining', name: 'Dining', icon: 'dining', module: 'dining',
      blurb: 'Tables, kitchen tickets and restaurant charges.',
      settings: [
        { key: 'dining.order_types', label: 'Ways you sell', type: 'MULTI',
          def: 'DINE_IN,TAKEAWAY,DELIVERY,COUNTER',
          options: [['DINE_IN', 'Dine-in'], ['TAKEAWAY', 'Takeaway'],
                    ['DELIVERY', 'Delivery'], ['COUNTER', 'Counter']],
          help: 'Only the ones you pick appear on the order screen.' },
        { key: 'dining.kot_prefix', label: 'KOT prefix', type: 'TEXT', def: 'KOT', max: 10 },
        { key: 'dining.token_prefix', label: 'Token prefix', type: 'TEXT', def: 'T', max: 6,
          help: 'Takeaway and delivery orders get a token such as T-0031, reset daily.' },
        { key: 'dining.delivery_charge', label: 'Delivery charge', type: 'NUMBER',
          def: 0, min: 0, max: 10000, unit: '₹' },
        { key: 'dining.auto_print_kot', label: 'Print the kitchen ticket automatically',
          type: 'BOOL', def: true,
          help: 'Off if your kitchen reads the screen instead of paper.' },
        { key: 'dining.kot_print_from', label: 'Which device prints the kitchen ticket',
          type: 'SELECT', def: 'SENDER',
          options: [['SENDER', 'The phone that takes the order'],
                    ['STATION', 'One counter device prints them all']],
          help: 'For one counter device: open Settings, Printers on it and switch on "Print every KOT here".' },
        { key: 'dining.table_required', label: 'Every order must name a table',
          type: 'BOOL', def: false, help: 'Turn off if you also do takeaway from the same screen.' },
        { key: 'dining.ask_waiter', label: 'Choose the waiter when a table is opened',
          type: 'BOOL', def: false,
          help: 'A drop-down of your staff. The name prints on the KOT and counts in the waiter report.' },
        { key: 'dining.table_parts', label: 'Allow more than one party at a table',
          type: 'BOOL', def: false,
          help: 'Two customers sharing table A1 get A1 and A1-B, each with its own order and bill.' },
        { key: 'dining.service_charge_enabled', label: 'Add a service charge', type: 'BOOL', def: false },
        { key: 'dining.service_charge_pct', label: 'Service charge', type: 'NUMBER',
          def: 0, min: 0, max: 20, unit: '%' },
        { key: 'dining.packaging_charge', label: 'Packaging charge for takeaway', type: 'NUMBER',
          def: 0, min: 0, max: 10000, unit: '₹' },
        { key: 'dining.stations', label: 'Kitchen stations', type: 'TEXT', def: '', max: 200,
          help: 'Comma separated, such as Kitchen, Tandoor, Bar. KOTs are split by station.' }
      ]
    },
    {
      key: 'parking', name: 'Parking', icon: 'parking', module: 'parking',
      blurb: 'Tickets and overstay. Rates are set on the Parking screen.',
      settings: [
        { key: 'parking.ticket_prefix', label: 'Ticket prefix', type: 'TEXT', def: 'PK', max: 10 },
        { key: 'parking.gst_rate', label: 'GST on parking', type: 'SELECT', def: 18,
          options: [[0, '0%'], [5, '5%'], [12, '12%'], [18, '18%']] },
        { key: 'parking.overstay_hours', label: 'Count as overstay after', type: 'NUMBER',
          def: 12, min: 1, max: 168, unit: 'hours' },
        { key: 'parking.print_ticket', label: 'Print a ticket on entry', type: 'BOOL', def: true }
      ]
    },
    {
      key: 'shift', name: 'Shift & day close', icon: 'clock',
      blurb: 'What the counter must record when opening and closing.',
      settings: [
        { key: 'shift.require_opening_cash', label: 'Opening cash must be entered',
          type: 'BOOL', def: true },
        { key: 'shift.require_physical_count', label: 'Physical cash must be counted at close',
          type: 'BOOL', def: true },
        { key: 'shift.variance_reason_above', label: 'A cash difference above this needs a reason',
          type: 'NUMBER', def: 100, min: 0, max: 100000, unit: '₹' }
      ]
    },
    {
      key: 'security', name: 'Security', icon: 'shield',
      blurb: 'Who can do what, and how long a sign-in lasts.',
      settings: [
        { key: 'security.session_hours', label: 'Sign-in lasts for', type: 'NUMBER',
          def: 336, min: 1, max: 720, unit: 'hours',
          help: 'Counted from the last time the app was used, not from signing in. 336 hours is two weeks.' },
        { key: 'security.void_needs_pin', label: 'Cancelling a bill needs a manager PIN',
          type: 'BOOL', def: true },
        { key: 'security.return_needs_pin', label: 'A return at the counter needs a manager PIN',
          type: 'BOOL', def: true,
          help: 'The owner and a manager are never asked.' },
        { key: 'security.staff_pin_required', hidden: true, label: 'Every staff member must set a PIN',
          type: 'BOOL', def: false }
      ]
    },
    {
      key: 'whatsapp', name: 'WhatsApp', icon: 'chat',
      blurb: 'How bills and reminders reach customers.',
      settings: [
        { key: 'wa.mode', label: 'How messages are sent', type: 'SELECT', def: 'LINK',
          options: [['LINK', 'Open WhatsApp on this device (free)'],
                    ['CLOUD_API', 'Send automatically through the Cloud API']] },
        { key: 'wa.owner_mobile', label: 'Owner mobile for alerts', type: 'MOBILE', def: '' },
        { key: 'wa.daily_limit', label: 'Most messages per day', type: 'NUMBER',
          def: 200, min: 0, max: 10000 }
      ]
    },
    {
      key: 'notify', name: 'Alerts', icon: 'bell',
      blurb: 'What the owner hears about without opening the app.',
      settings: [
        { key: 'notify.daily_summary', hidden: true, label: 'Email a daily sales summary', type: 'BOOL', def: false },
        { key: 'notify.low_stock', hidden: true, label: 'Email when stock falls below its alert level',
          type: 'BOOL', def: false },
        { key: 'notify.email', hidden: true, label: 'Send alerts to', type: 'EMAIL', def: '',
          help: 'Leave blank to use the owner sign-in email.' }
      ]
    }
  ];
}

/** Flat key -> definition, built once per execution. */
var SETTINGS_INDEX_CACHE_ = null;
function settingsIndex_() {
  if (SETTINGS_INDEX_CACHE_) return SETTINGS_INDEX_CACHE_;
  var index = {};
  var groups = SETTINGS_GROUPS_();
  for (var g = 0; g < groups.length; g++) {
    for (var s = 0; s < groups[g].settings.length; s++) {
      var def = groups[g].settings[s];
      if (index[def.key]) {
        /* Two definitions for one key means one of them is dead code and
           nobody can tell which. Fail loudly at startup instead. */
        throw new Error('Duplicate setting in the registry: ' + def.key);
      }
      def.group = groups[g].key;
      /* A setting belongs to whatever module its group belongs to, so the
         gate is written once on the group and never drifts per setting. */
      if (groups[g].module) def.module = groups[g].module;
      index[def.key] = def;
    }
  }
  SETTINGS_INDEX_CACHE_ = index;
  return index;
}

function settingDef_(key) {
  return settingsIndex_()[str_(key)] || null;
}

/** The default for a key, or undefined if the key is not a real setting. */
function settingDefault_(key) {
  var def = settingDef_(key);
  return def ? def.def : undefined;
}

/**
 * Coerce and check one value against its definition.
 * Throws VALIDATION_ERROR with a message a shopkeeper can act on.
 */
function coerceSetting_(def, raw) {
  var label = def.label || def.key;
  switch (def.type) {
    case 'BOOL':
      return bool_(raw);

    case 'NUMBER': {
      if (raw === '' || raw === null || raw === undefined) return def.def;
      var n = Number(raw);
      if (!isFinite(n)) throw appError_(CODE.VALIDATION_ERROR, label + ' must be a number.');
      if (def.min !== undefined && n < def.min) {
        throw appError_(CODE.VALIDATION_ERROR, label + ' cannot be below ' + def.min + '.');
      }
      if (def.max !== undefined && n > def.max) {
        throw appError_(CODE.VALIDATION_ERROR, label + ' cannot be above ' + def.max + '.');
      }
      return round2_(n);
    }

    case 'MULTI': {
      /* Stored as a CSV so it reads plainly in the sheet. An empty pick is
         refused: a business that sells no way at all cannot take an order. */
      var allowedMulti = [];
      for (var mi = 0; mi < def.options.length; mi++) allowedMulti.push(String(def.options[mi][0]));
      var picked = Array.isArray(raw) ? raw : String(raw === undefined ? '' : raw).split(',');
      var keptMulti = [];
      for (var mj = 0; mj < picked.length; mj++) {
        var one = str_(picked[mj]).toUpperCase();
        if (!one) continue;
        if (allowedMulti.indexOf(one) === -1) {
          throw appError_(CODE.VALIDATION_ERROR,
            label + ': ' + picked[mj] + ' is not one of ' + allowedMulti.join(', ') + '.');
        }
        if (keptMulti.indexOf(one) === -1) keptMulti.push(one);
      }
      if (!keptMulti.length) {
        throw appError_(CODE.VALIDATION_ERROR, label + ': pick at least one.');
      }
      return keptMulti.join(',');
    }

    case 'SELECT': {
      var allowed = [];
      for (var i = 0; i < def.options.length; i++) allowed.push(def.options[i][0]);
      var value = raw;
      /* Options may be numbers; accept the string form of the same value. */
      for (var j = 0; j < allowed.length; j++) {
        if (String(allowed[j]) === String(raw)) { value = allowed[j]; break; }
      }
      if (allowed.indexOf(value) === -1) {
        throw appError_(CODE.VALIDATION_ERROR,
          label + ' must be one of: ' + allowed.join(', ') + '.');
      }
      return value;
    }

    case 'GSTIN': {
      var gstin = str_(raw).toUpperCase();
      if (!gstin) return '';
      if (!isGstin_(gstin)) {
        throw appError_(CODE.VALIDATION_ERROR, 'That GSTIN does not look right.');
      }
      return gstin;
    }

    case 'MOBILE': {
      var mob = str_(raw);
      if (!mob) return '';
      var norm = normalizeMobile_(mob);
      if (!norm) throw appError_(CODE.VALIDATION_ERROR, label + ' is not a valid mobile number.');
      return norm;
    }

    case 'EMAIL': {
      var mail = str_(raw).toLowerCase();
      if (!mail) return '';
      if (!isEmail_(mail)) throw appError_(CODE.VALIDATION_ERROR, label + ' is not a valid email.');
      return mail;
    }

    case 'STATE': {
      var code = str_(raw);
      if (!code) return '';
      code = pad_(code, 2);
      if (!GST_STATES[code]) throw appError_(CODE.VALIDATION_ERROR, 'Pick a valid state.');
      return code;
    }

    case 'URL': {
      var url = str_(raw);
      if (!url) return '';
      if (!/^https:\/\/[^\s]+$/i.test(url)) {
        throw appError_(CODE.VALIDATION_ERROR, label + ' must start with https://');
      }
      return url;
    }

    case 'TEXT':
    case 'TEXTAREA':
    default: {
      var text = str_(raw);
      var limit = def.max || 240;
      if (text.length > limit) {
        throw appError_(CODE.VALIDATION_ERROR,
          label + ' is too long (at most ' + limit + ' characters).');
      }
      return text;
    }
  }
}

/**
 * The registry the frontend renders, with each group's settings and the
 * tenant's current values. Groups for modules the tenant does not have are
 * left out, so nobody configures something they cannot use.
 */
function settingsSchemaFor_(ctx, values) {
  var groups = SETTINGS_GROUPS_();
  var out = [];
  for (var g = 0; g < groups.length; g++) {
    var grp = groups[g];
    if (grp.module && !moduleEnabled_(ctx.tenant, grp.module)) continue;
    var list = [];
    for (var s = 0; s < grp.settings.length; s++) {
      var def = grp.settings[s];
      if (def.hidden) continue;
      var item = {
        key: def.key, label: def.label, type: def.type, def: def.def,
        group: grp.key,
        value: (values && values[def.key] !== undefined && values[def.key] !== '')
                 ? values[def.key] : def.def
      };
      if (def.options) item.options = def.options;
      if (def.help) item.help = def.help;
      if (def.unit) item.unit = def.unit;
      if (def.min !== undefined) item.min = def.min;
      if (def.max !== undefined) item.max = def.max;
      if (def.required) item.required = true;
      list.push(item);
    }
    /* A heading with nothing under it is a door onto an empty room. */
    if (!list.length) continue;
    out.push({ key: grp.key, name: grp.name, icon: grp.icon, blurb: grp.blurb, settings: list });
  }
  return out;
}
