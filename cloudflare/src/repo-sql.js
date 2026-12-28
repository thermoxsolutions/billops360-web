/**
 * The repository, backed by SQLite instead of a Google Sheet.
 *
 * Every method here has the same name, the same arguments and the same
 * return shape as the Sheets repository the handlers were written
 * against - including the one that matters most: it is SYNCHRONOUS.
 *
 * That is the whole reason this port is safe. There are 398 repository
 * calls spread over 383 functions and not one `await` anywhere. Turning
 * them all async by hand would mean that a single missed `await` leaves
 * a Promise where a row was expected, and `if (row)` on a Promise is
 * always true - so a lookup that found nothing would read as success,
 * quietly, in billing code. SQLite inside a Durable Object answers
 * synchronously, so none of that has to change.
 *
 * Row numbers: the Sheets repository identifies a row by its sheet row
 * number and returns 0 for "not found". SQLite's own rowid does the
 * same job - it is never 0 - so `_row` carries the rowid and findRow,
 * getRow and updateRow keep working exactly as written.
 *
 * Values: a Sheet stores numbers as numbers and text as text, so the
 * columns here are declared with no type, which in SQLite means the
 * value is stored as whatever it was bound as. Dates are written as the
 * string the handlers would have read back from a Sheet anyway, because
 * normalizeCellDate_ converts every Date to a string on the way out.
 */

function RepoSql_(db, schema, hooks) {
  var api = {};
  var perf = (hooks && hooks.perfIo) || function () {};
  var sanitize = (hooks && hooks.sanitizeCell) || function (v) { return v; };
  var unsanitize = (hooks && hooks.unsanitizeCell) || function (v) { return v; };
  var normalizeDate = (hooks && hooks.normalizeCellDate) || function (c, v) { return v; };
  var str = (hooks && hooks.str) || function (v) {
    return v === null || v === undefined ? '' : String(v);
  };
  var defaultPage = (hooks && hooks.defaultPageSize) || 200;

  /**
   * The two spellings a value can have in storage.
   *
   * sanitizeCell_ puts a leading apostrophe in front of anything
   * starting with = + - or @, so a formula cannot be smuggled into a
   * cell. A Sheet hides that apostrophe again when the value is read,
   * so a lookup for "+919800000011" matched. SQLite stores exactly what
   * it was given and hides nothing, so a search has to know about both
   * spellings - otherwise every mobile number, vehicle number and
   * negative amount silently stops being findable.
   */
  function targets(value) {
    var plain = str(value);
    /* Not str() on the way back: str_ runs unsanitizeCell_ itself, so
       putting the guard on and then reading it off again gives the
       plain value twice and the guarded spelling is never searched
       for - which is how every mobile number stopped being findable. */
    var guarded = sanitize(plain);
    if (typeof guarded !== 'string') guarded = plain;
    return guarded === plain ? [plain] : [plain, guarded];
  }

  /**
   * Every way one value can be sitting in a column.
   *
   * The columns have no type, so a barcode saved as a number is a number
   * and will not equal the same digits as text. The search used to turn the
   * column into text to get round that - and a column inside a function
   * cannot use its index, so every lookup read the whole table: fine on the
   * day a shop opens, and by its first birthday a hundred thousand rows to
   * find one bill. The value is spelled both ways instead, and the column
   * is left alone.
   */
  function spellings(value) {
    var t = targets(value).slice();
    var n = Number(t[0]);
    if (t[0] !== '' && isFinite(n) && String(n) === t[0]) t.push(n);
    return t;
  }

  /* One parameter however many values: a query here may carry a hundred of
     them and no more, and a busy day has more bills than that. */
  function matchSql(field) {
    return '"' + field + '" IN (SELECT value FROM json_each(?))';
  }

  function matchArgs(value) {
    return [JSON.stringify(spellings(value))];
  }

  var _cols = {};
  var _ready = {};

  function columns(tab) {
    if (_cols[tab]) return _cols[tab];
    var want = schema[tab];
    if (!want) throw new Error('No such table: ' + tab);
    _cols[tab] = want;
    return want;
  }

  function run(tab, kind, sql, params) {
    var t0 = Date.now();
    var rows = db.exec(sql, params || []);
    perf(tab, kind, Date.now() - t0);
    return rows;
  }

  /**
   * A value on its way into the database.
   *
   * sanitizeCell_ runs first so the formula-injection guard still
   * applies, then anything SQLite cannot hold is turned into what the
   * handlers would have read back from a Sheet.
   */
  function encode(col, value) {
    var v = sanitize(value);
    if (v instanceof Date) return normalizeDate(col, v);
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  }

  function toObj(tab, row) {
    if (!row) return null;
    var cols = columns(tab);
    var o = {};
    for (var i = 0; i < cols.length; i++) {
      var c = cols[i];
      o[c] = normalizeDate(c, unsanitize(row[c]));
    }
    o._row = row._row;
    return o;
  }

  function selectList(tab) {
    var cols = columns(tab);
    var parts = ['rowid AS _row'];
    for (var i = 0; i < cols.length; i++) parts.push('"' + cols[i] + '"');
    return parts.join(', ');
  }

  /* ------------------------------------------------------------------
     Creating and describing tables
     ------------------------------------------------------------------ */

  /* Columns a handler looks a row up by. Without these every findRow is
     a full scan, which on a shop with a year of bills behind it is the
     difference between a screen opening and a screen hanging. */
  var INDEXED = {
    tenant_id: 1, user_id: 1, session_id: 1, token_hash: 1, email: 1, mobile: 1,
    table_id: 1, order_id: 1, bill_id: 1, kot_id: 1, item_id: 1, product_id: 1,
    customer_id: 1, idempotency_key: 1, invoice_no: 1, status: 1, ticket_id: 1,
    otp_id: 1, device_id: 1, shop_id: 1, bill_date: 1, created_at: 1,
    entry_at: 1, ticket_no: 1, vehicle_no: 1, sku: 1, barcode: 1, placed_at: 1
  };

  /* The tables that gain rows with every sale, and the columns anything is
     ever looked up by in them. An index is written each time a row is, and
     counts as a row written: a bill of four items cost fifty-eight, and
     more than a third of that was indexes nothing has ever used. */
  var INDEXED_ONLY = {
    Retail_Bills: ['bill_id', 'invoice_no', 'bill_date', 'customer_id', 'idempotency_key'],
    Bill_Items: ['bill_id'],
    Stock_Ledger: ['product_id'],
    KOT_Orders: ['order_id', 'kot_id', 'table_id', 'bill_id', 'placed_at', 'idempotency_key'],
    Audit_Logs: [],
    Master_Audit_Logs: []
  };

  /* A few rows wanted out of a table that is nearly all something else:
     what was bought, among everything that was sold. Written only for the
     rows that match. */
  var PARTIAL = {
    Stock_Ledger: { key: 'type', value: 'PURCHASE', on: ['at', 'ref_id'] }
  };

  /* A value can be looked up here without reading the table. */
  api.looksUp = true;

  api.ensureTab = function (tab) {
    if (_ready[tab]) return tab;
    var cols = columns(tab);
    var quoted = cols.map(function (c) { return '"' + c + '"'; }).join(', ');
    db.exec('CREATE TABLE IF NOT EXISTS "' + tab + '" (' + quoted + ')', []);

    /* A table made before the schema gained a column. The Sheets version
       learned this the hard way: a column that never arrived swallowed
       every write to it without a word. */
    var have = {};
    var info = db.exec('PRAGMA table_info("' + tab + '")', []);
    for (var i = 0; i < info.length; i++) have[info[i].name] = true;
    for (var j = 0; j < cols.length; j++) {
      if (!have[cols[j]]) {
        db.exec('ALTER TABLE "' + tab + '" ADD COLUMN "' + cols[j] + '"', []);
      }
    }
    /* The first column of a tab is indexed because that is what rows
       are looked up by. It is NOT made unique: a Sheet never enforced
       uniqueness, and some tabs genuinely repeat it - a table that has
       taken three rounds of food has three kitchen tickets carrying the
       same order_id. Adding a constraint here would reject data the
       product has always accepted, which is a behaviour change dressed
       up as an optimisation. */
    var chosen = INDEXED_ONLY[tab];
    var had = {};
    if (chosen) {
      var list = db.exec('PRAGMA index_list("' + tab + '")', []);
      for (var h = 0; h < list.length; h++) had[list[h].name] = true;
    }
    for (var k = 0; k < cols.length; k++) {
      if (chosen && chosen.indexOf(cols[k]) < 0) {
        if (had['ix_' + tab + '_' + cols[k]]) {
          db.exec('DROP INDEX IF EXISTS "ix_' + tab + '_' + cols[k] + '"', []);
        }
        continue;
      }
      if (!chosen && k > 0 && !INDEXED[cols[k]]) continue;
      db.exec('CREATE INDEX IF NOT EXISTS "ix_' + tab + '_' + cols[k] + '" ' +
              'ON "' + tab + '" ("' + cols[k] + '")', []);
    }

    var part = PARTIAL[tab];
    for (var p = 0; part && p < part.on.length; p++) {
      db.exec('CREATE INDEX IF NOT EXISTS "ip_' + tab + '_' + part.on[p] + '" ON "' + tab +
              '" ("' + part.on[p] + '") WHERE "' + part.key + '" = \'' + part.value + '\'', []);
    }

    _ready[tab] = true;
    return tab;
  };

  api.ensureAllTabs = function () {
    var names = Object.keys(schema);
    for (var i = 0; i < names.length; i++) api.ensureTab(names[i]);
    return names.length;
  };

  /* The handlers do not touch a Sheet directly, but a few call these to
     ask what a tab looks like. */
  api.ss = function () { return { getId: function () { return db.name || 'sqlite'; } }; };
  api.sheet = function (tab) { api.ensureTab(tab); return { tab: tab }; };
  api.headerMap = function (tab) {
    var cols = columns(tab);
    var map = {};
    for (var i = 0; i < cols.length; i++) map[cols[i]] = i;
    return { map: map, order: cols.slice(), width: cols.length };
  };
  api.colIndex_ = function (tab, field) {
    var i = columns(tab).indexOf(field);
    if (i < 0) throw new Error('No column "' + field + '" on ' + tab);
    return i;
  };

  /* ------------------------------------------------------------------
     Reading
     ------------------------------------------------------------------ */

  api.count = function (tab) {
    api.ensureTab(tab);
    var r = run(tab, 'read', 'SELECT COUNT(*) AS n FROM "' + tab + '"');
    return r.length ? Number(r[0].n) : 0;
  };

  api.readAll = function (tab) {
    api.ensureTab(tab);
    var rows = run(tab, 'read', 'SELECT ' + selectList(tab) + ' FROM "' + tab + '" ORDER BY rowid');
    var out = [];
    for (var i = 0; i < rows.length; i++) out.push(toObj(tab, rows[i]));
    return out;
  };

  /** The newest N rows, without reading the whole table. */
  api.lastRows = function (tab, n) {
    api.ensureTab(tab);
    var take = Math.max(1, n || defaultPage);
    var rows = run(tab, 'read',
      'SELECT ' + selectList(tab) + ' FROM "' + tab + '" ORDER BY rowid DESC LIMIT ?', [take]);
    var out = [];
    for (var i = rows.length - 1; i >= 0; i--) out.push(toObj(tab, rows[i]));
    return out;
  };

  /**
   * A JavaScript predicate, so the rows have to come back to be tested.
   * This is what the Sheets version did too; handlers use it on the
   * small tabs.
   */
  api.query = function (tab, predicate, limit) {
    var all = api.readAll(tab);
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (!predicate(all[i])) continue;
      out.push(all[i]);
      if (limit && out.length >= limit) break;
    }
    return out;
  };

  api.findRow = function (tab, field, value) {
    api.ensureTab(tab);
    api.colIndex_(tab, field);
    if (str(value) === '') return 0;
    var r = run(tab, 'read',
      'SELECT rowid AS _row FROM "' + tab + '" WHERE ' + matchSql(field) + ' ' +
      'ORDER BY rowid LIMIT 1', matchArgs(value));
    return r.length ? Number(r[0]._row) : 0;
  };

  api.findAllRows = function (tab, field, value) {
    api.ensureTab(tab);
    api.colIndex_(tab, field);
    var r = run(tab, 'read',
      'SELECT rowid AS _row FROM "' + tab + '" WHERE ' + matchSql(field) + ' ' +
      'ORDER BY rowid', matchArgs(value));
    var out = [];
    for (var i = 0; i < r.length; i++) out.push(Number(r[i]._row));
    return out;
  };

  api.getRow = function (tab, rowNumber) {
    if (!rowNumber) return null;
    api.ensureTab(tab);
    var r = run(tab, 'read',
      'SELECT ' + selectList(tab) + ' FROM "' + tab + '" WHERE rowid = ?', [rowNumber]);
    return r.length ? toObj(tab, r[0]) : null;
  };

  api.findOne = function (tab, field, value) {
    api.ensureTab(tab);
    api.colIndex_(tab, field);
    if (str(value) === '') return null;
    var r = run(tab, 'read',
      'SELECT ' + selectList(tab) + ' FROM "' + tab + '" WHERE ' + matchSql(field) + ' ' +
      'ORDER BY rowid LIMIT 1', matchArgs(value));
    return r.length ? toObj(tab, r[0]) : null;
  };

  api.findAll = function (tab, field, value) {
    api.ensureTab(tab);
    api.colIndex_(tab, field);
    var r = run(tab, 'read',
      'SELECT ' + selectList(tab) + ' FROM "' + tab + '" WHERE ' + matchSql(field) + ' ' +
      'ORDER BY rowid', matchArgs(value));
    var out = [];
    for (var i = 0; i < r.length; i++) out.push(toObj(tab, r[i]));
    return out;
  };

  api.exists = function (tab, field, value) {
    return api.findRow(tab, field, value) > 0;
  };

  /**
   * Rows whose column has nothing in it.
   *
   * "The tickets nobody has billed yet" is a handful of rows on a busy
   * evening and every ticket the kitchen has ever printed otherwise, so
   * asking for the blank ones directly is the difference between the
   * floor plan opening and the floor plan thinking about it.
   */
  api.blank = function (tab, field) {
    api.ensureTab(tab);
    api.colIndex_(tab, field);
    var rows = run(tab, 'read',
      'SELECT ' + selectList(tab) + ' FROM "' + tab + '" ' +
      'WHERE "' + field + '" IS NULL OR "' + field + '" = \'\' ORDER BY rowid');
    var out = [];
    for (var i = 0; i < rows.length; i++) out.push(toObj(tab, rows[i]));
    return out;
  };

  /**
   * Rows whose column falls inside a range, usually a span of dates.
   *
   * Nearly every report and list in this product is "the bills for this
   * range", and until now that meant reading every bill the shop had
   * ever cut and throwing almost all of them away in JavaScript. A shop
   * a year in was reading 36,500 rows to show one day's takings, and
   * the second year would have read 73,000. Here the range goes to the
   * database, which has an index on the date.
   */
  api.between = function (tab, field, from, to) {
    api.ensureTab(tab);
    api.colIndex_(tab, field);
    var lo = str(from), hi = str(to);
    if (lo === '' && hi === '') return api.readAll(tab);
    var where = [], args = [];
    /* Dates are always stored as text, so they compare as they stand. */
    if (lo !== '') { where.push('"' + field + '" >= ?'); args.push(lo); }
    if (hi !== '') { where.push('"' + field + '" <= ?'); args.push(hi); }
    var rows = run(tab, 'read',
      'SELECT ' + selectList(tab) + ' FROM "' + tab + '" WHERE ' + where.join(' AND ') +
      ' ORDER BY rowid', args);
    var out = [];
    for (var i = 0; i < rows.length; i++) out.push(toObj(tab, rows[i]));
    return out;
  };

  /**
   * Rows whose column matches any of a set of values - the lines of the
   * bills just read, rather than every line the shop has ever printed.
   */
  api.whereIn = function (tab, field, values) {
    api.ensureTab(tab);
    api.colIndex_(tab, field);
    var list = [];
    var seen = {};
    for (var i = 0; i < (values || []).length; i++) {
      var v = str(values[i]);
      if (v === '' || seen[v]) continue;
      seen[v] = 1;
      list.push(v);
    }
    if (!list.length) return [];
    var out = [];
    /* The whole set travels as one parameter. As one parameter each, a shop
       with more than a hundred bills in the range got an error in place of
       its dashboard: that is the most a query may carry here. */
    var LOT = 5000;
    for (var s2 = 0; s2 < list.length; s2 += LOT) {
      var lot = [];
      for (var s3 = s2; s3 < Math.min(list.length, s2 + LOT); s3++) lot = lot.concat(spellings(list[s3]));
      var rows = run(tab, 'read',
        'SELECT ' + selectList(tab) + ' FROM "' + tab + '" ' +
        'WHERE ' + matchSql(field) + ' ORDER BY rowid', [JSON.stringify(lot)]);
      for (var j = 0; j < rows.length; j++) out.push(toObj(tab, rows[j]));
    }
    return out;
  };

  /**
   * Rows of one kind whose column falls inside a range - see PARTIAL.
   */
  api.only = function (tab, key, value, field, from, to) {
    api.ensureTab(tab);
    api.colIndex_(tab, key);
    api.colIndex_(tab, field);
    var part = PARTIAL[tab];
    var fixed = part && part.key === key && part.value === value;
    var args = fixed ? [] : [str(value)];
    args.push(str(from), str(to));
    var rows = run(tab, 'read',
      'SELECT ' + selectList(tab) + ' FROM "' + tab + '" WHERE "' + key + '" = ' +
      (fixed ? "'" + part.value + "'" : '?') + ' AND "' + field + '" >= ? AND "' + field + '" <= ? ' +
      'ORDER BY rowid', args);
    var out = [];
    for (var i = 0; i < rows.length; i++) out.push(toObj(tab, rows[i]));
    return out;
  };

  /* ------------------------------------------------------------------
     Writing
     ------------------------------------------------------------------ */

  api.append = function (tab, obj) {
    api.ensureTab(tab);
    var cols = columns(tab);
    var names = [], marks = [], vals = [];
    for (var i = 0; i < cols.length; i++) {
      names.push('"' + cols[i] + '"');
      marks.push('?');
      vals.push(encode(cols[i], obj[cols[i]]));
    }
    var r = run(tab, 'write',
      'INSERT INTO "' + tab + '" (' + names.join(', ') + ') VALUES (' + marks.join(', ') + ') ' +
      'RETURNING rowid AS _row', vals);
    obj._row = r.length ? Number(r[0]._row) : 0;
    return obj;
  };

  api.appendMany = function (tab, objs) {
    if (!objs || !objs.length) return [];
    for (var i = 0; i < objs.length; i++) api.append(tab, objs[i]);
    return objs;
  };

  api.updateRow = function (tab, rowNumber, patch) {
    if (!rowNumber) return null;
    api.ensureTab(tab);
    var cols = columns(tab);
    var sets = [], vals = [];
    for (var key in patch) {
      if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
      if (key === '_row') continue;
      if (cols.indexOf(key) < 0) {
        /* Nowhere to put it. The Sheets version dropped these quietly,
           which is how a saved setting could come back unchanged. */
        throw new Error('There is no "' + key + '" column on ' + tab + '.');
      }
      sets.push('"' + key + '" = ?');
      vals.push(encode(key, patch[key]));
    }
    if (!sets.length) return api.getRow(tab, rowNumber);
    vals.push(rowNumber);
    run(tab, 'write', 'UPDATE "' + tab + '" SET ' + sets.join(', ') + ' WHERE rowid = ?', vals);
    return api.getRow(tab, rowNumber);
  };

  api.updateWhere = function (tab, field, value, patch) {
    var rows = api.findAllRows(tab, field, value);
    for (var i = 0; i < rows.length; i++) api.updateRow(tab, rows[i], patch);
    return rows.length;
  };

  api.deleteWhere = function (tab, field, value) {
    api.ensureTab(tab);
    api.colIndex_(tab, field);
    if (str(value) === '') return 0;
    var rows = api.findAllRows(tab, field, value);
    if (!rows.length) return 0;
    run(tab, 'write',
      'DELETE FROM "' + tab + '" WHERE ' + matchSql(field), matchArgs(value));
    return rows.length;
  };

  return api;
}

export { RepoSql_ };
