/*************************************************************************
 * TX360 - Code_Reports.gs
 * -----------------------------------------------------------------------
 * The reporting layer. Everything a shopkeeper, an accountant or a CA
 * actually asks for, built on the same repository reads as the rest of the
 * app so there is never a second version of the truth.
 *
 * Shared rules for every report here:
 *   - the date range comes from resolveRange_() so every screen filters
 *     the same way
 *   - money is rounded once, at the end, with round2_()
 *   - a report never writes anything
 *   - every report returns { range, rows, totals, columns } so the frontend
 *     can render and export any of them with one generic table
 *************************************************************************/

/** One shape for every report, so the UI can stay generic. */
function reportOut_(range, columns, rows, totals, extra) {
  var out = {
    range: range,
    columns: columns,
    rows: rows,
    totals: totals || {},
    row_count: rows.length,
    generated_at: nowIso_()
  };
  if (extra) {
    for (var k in extra) if (extra.hasOwnProperty(k)) out[k] = extra[k];
  }
  return out;
}

function col_(key, label, type) {
  return { key: key, label: label, type: type || 'text' };
}

/** COMPLETED bills in range, with their items, read once. */
function billsInRange_(ctx, range, source) {
  var repo = ctx.repo;
  /* The range goes to the database. Every report in this file came
     through here, so each one used to read the shop's entire billing
     history to answer a question about one week of it. */
  var bills = repo.between(TT.BILLS, 'bill_date', range.from, range.to);
  var keep = [];
  var ids = {};
  for (var i = 0; i < bills.length; i++) {
    var b = bills[i];
    var d = str_(b.bill_date);
    if (d < range.from || d > range.to) continue;
    if (str_(b.bill_status) !== 'COMPLETED') continue;
    if (source && str_(b.source) !== source) continue;
    keep.push(b);
    ids[str_(b.bill_id)] = true;
  }
  return { bills: keep, ids: ids };
}

function itemsOfBills_(ctx, ids) {
  /* Only the lines of the bills that were actually asked for. */
  var wanted = [];
  for (var key in ids) {
    if (Object.prototype.hasOwnProperty.call(ids, key)) wanted.push(key);
  }
  var all = ctx.repo.whereIn(TT.BILL_ITEMS, 'bill_id', wanted);
  var out = [];
  for (var i = 0; i < all.length; i++) {
    if (ids[str_(all[i].bill_id)]) out.push(all[i]);
  }
  return out;
}

/* =========================================================================
 *  1. SALES
 * ======================================================================= */

function dayRow_(d) {
  return { date: d, bills: 0, gross: 0, discount: 0, taxable: 0, tax: 0, returns: 0,
           net: 0, cash: 0, upi: 0, card: 0, credit: 0 };
}

/** Day by day, with bills, discount, tax and average ticket. */
function api_reportSalesByDay_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, str_(payload.source).toUpperCase());
  var byDay = {};

  for (var i = 0; i < got.bills.length; i++) {
    var b = got.bills[i];
    var d = str_(b.bill_date);
    if (!byDay[d]) {
      byDay[d] = dayRow_(d);
    }
    var r = byDay[d];
    r.bills++;
    r.gross = round2_(r.gross + num_(b.gross_amount));
    r.discount = round2_(r.discount + num_(b.item_discount_total) + num_(b.bill_discount_amount));
    r.taxable = round2_(r.taxable + num_(b.taxable_amount));
    r.tax = round2_(r.tax + num_(b.cgst_amount) + num_(b.sgst_amount) +
                    num_(b.igst_amount) + num_(b.cess_amount));
    r.net = round2_(r.net + num_(b.net_amount));
    r.cash = round2_(r.cash + num_(b.paid_cash));
    r.upi = round2_(r.upi + num_(b.paid_upi));
    r.card = round2_(r.card + num_(b.paid_card));
    r.credit = round2_(r.credit + num_(b.paid_credit));
  }

  /* What came back, off the day it came back on. */
  var wantSource = str_(payload.source).toUpperCase();
  var back = returnsIn_(ctx, range.from, range.to);
  for (var rb = 0; rb < back.length; rb++) {
    if (wantSource && (str_(back[rb].source) || 'RETAIL') !== wantSource) continue;
    var rd = str_(back[rb].return_date);
    if (!byDay[rd]) byDay[rd] = dayRow_(rd);
    var one = sumReturns_([back[rb]]);
    var day = byDay[rd];
    day.returns = round2_(day.returns + one.net);
    day.taxable = round2_(day.taxable - one.taxable);
    day.tax = round2_(day.tax - one.cgst - one.sgst - one.igst);
    day.net = round2_(day.net - one.net);
    day.cash = round2_(day.cash - one.cash);
    day.upi = round2_(day.upi - one.upi);
    day.card = round2_(day.card - one.card);
    day.credit = round2_(day.credit - one.credit);
  }

  var rows = [];
  var totals = { bills: 0, gross: 0, discount: 0, taxable: 0, tax: 0, returns: 0, net: 0,
                 cash: 0, upi: 0, card: 0, credit: 0 };
  var keys = Object.keys(byDay).sort();
  for (var k = 0; k < keys.length; k++) {
    var row = byDay[keys[k]];
    row.average = row.bills ? round2_(row.net / row.bills) : 0;
    rows.push(row);
    for (var f in totals) if (totals.hasOwnProperty(f)) totals[f] = round2_(totals[f] + row[f]);
  }
  totals.average = totals.bills ? round2_(totals.net / totals.bills) : 0;

  return ok_(reportOut_(range, [
    col_('date', 'Date', 'date'), col_('bills', 'Bills', 'int'),
    col_('gross', 'Gross', 'money'), col_('discount', 'Discount', 'money'),
    col_('taxable', 'Taxable', 'money'), col_('tax', 'Tax', 'money'),
    col_('returns', 'Returns', 'money'),
    col_('net', 'Net', 'money'), col_('average', 'Avg bill', 'money'),
    col_('cash', 'Cash', 'money'), col_('upi', 'UPI', 'money'),
    col_('card', 'Card', 'money'), col_('credit', 'Credit', 'money')
  ], rows, totals));
}

/** Which hour of the day actually earns. */
function api_reportSalesByHour_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, str_(payload.source).toUpperCase());
  var hours = [];
  for (var h = 0; h < 24; h++) hours.push({ hour: h, label: pad_(String(h), 2) + ':00',
                                            bills: 0, net: 0, average: 0 });
  for (var i = 0; i < got.bills.length; i++) {
    var t = str_(got.bills[i].bill_time);
    var hh = Number(t.split(':')[0]);
    if (!isFinite(hh) || hh < 0 || hh > 23) continue;
    hours[hh].bills++;
    hours[hh].net = round2_(hours[hh].net + num_(got.bills[i].net_amount));
  }
  var totals = { bills: 0, net: 0 };
  var busiest = hours[0];
  for (var j = 0; j < 24; j++) {
    hours[j].average = hours[j].bills ? round2_(hours[j].net / hours[j].bills) : 0;
    totals.bills += hours[j].bills;
    totals.net = round2_(totals.net + hours[j].net);
    if (hours[j].net > busiest.net) busiest = hours[j];
  }
  return ok_(reportOut_(range, [
    col_('label', 'Hour'), col_('bills', 'Bills', 'int'),
    col_('net', 'Net', 'money'), col_('average', 'Avg bill', 'money')
  ], hours, totals, { busiest_hour: busiest.label }));
}

/** Monday to Sunday, so staffing can follow the money. */
function api_reportSalesByWeekday_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, str_(payload.source).toUpperCase());
  var names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var rows = [];
  for (var d = 0; d < 7; d++) rows.push({ weekday: names[d], bills: 0, net: 0, average: 0 });
  for (var i = 0; i < got.bills.length; i++) {
    var date = parseIso_(str_(got.bills[i].bill_date) + 'T00:00:00');
    if (!date) continue;
    var idx = date.getDay();
    rows[idx].bills++;
    rows[idx].net = round2_(rows[idx].net + num_(got.bills[i].net_amount));
  }
  var totals = { bills: 0, net: 0 };
  for (var j = 0; j < 7; j++) {
    rows[j].average = rows[j].bills ? round2_(rows[j].net / rows[j].bills) : 0;
    totals.bills += rows[j].bills;
    totals.net = round2_(totals.net + rows[j].net);
  }
  return ok_(reportOut_(range, [
    col_('weekday', 'Weekday'), col_('bills', 'Bills', 'int'),
    col_('net', 'Net', 'money'), col_('average', 'Avg bill', 'money')
  ], rows, totals));
}

/* =========================================================================
 *  2. ITEMS AND PROFIT
 * ======================================================================= */

/**
 * Item wise sale, quantity, and profit where a purchase price is known.
 *
 * Profit is only shown for lines whose product still has a purchase price.
 * Guessing a cost would make the margin look precise when it is not, so
 * unknown-cost lines are counted separately and reported honestly.
 */
function api_reportItemSales_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, str_(payload.source).toUpperCase());
  var items = itemsOfBills_(ctx, got.ids);
  var products = ctx.repo.readAll(TT.PRODUCTS);
  var cost = {};
  var catOf = {};
  for (var p = 0; p < products.length; p++) {
    cost[str_(products[p].product_id)] = num_(products[p].purchase_price);
    catOf[str_(products[p].product_id)] = str_(products[p].category);
  }

  var byItem = {};
  var unknownCostLines = 0;
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    var key = str_(it.product_id) || str_(it.name);
    if (!byItem[key]) {
      byItem[key] = { name: str_(it.name), sku: str_(it.sku),
                      category: catOf[str_(it.product_id)] || '',
                      qty: 0, gross: 0, discount: 0, taxable: 0, net: 0,
                      cost: 0, profit: 0, margin_pct: 0, cost_known: true };
    }
    var r = byItem[key];
    var qty = num_(it.qty);
    r.qty = round2_(r.qty + qty);
    r.gross = round2_(r.gross + qty * num_(it.rate));
    r.discount = round2_(r.discount + num_(it.discount_amount));
    r.taxable = round2_(r.taxable + num_(it.taxable_value));
    r.net = round2_(r.net + num_(it.line_total));

    var unit = cost[str_(it.product_id)];
    if (unit === undefined || unit <= 0) {
      r.cost_known = false;
      unknownCostLines++;
    } else {
      r.cost = round2_(r.cost + qty * unit);
    }
  }

  var rows = [];
  var totals = { qty: 0, gross: 0, discount: 0, taxable: 0, net: 0, cost: 0, profit: 0 };
  for (var k in byItem) {
    if (!byItem.hasOwnProperty(k)) continue;
    var row = byItem[k];
    if (row.cost_known) {
      row.profit = round2_(row.taxable - row.cost);
      row.margin_pct = row.taxable ? round2_(row.profit * 100 / row.taxable) : 0;
      totals.cost = round2_(totals.cost + row.cost);
      totals.profit = round2_(totals.profit + row.profit);
    } else {
      row.cost = '';
      row.profit = '';
      row.margin_pct = '';
    }
    totals.qty = round2_(totals.qty + row.qty);
    totals.gross = round2_(totals.gross + row.gross);
    totals.discount = round2_(totals.discount + row.discount);
    totals.taxable = round2_(totals.taxable + row.taxable);
    totals.net = round2_(totals.net + row.net);
    rows.push(row);
  }
  rows.sort(function (a, b) { return b.net - a.net; });

  return ok_(reportOut_(range, [
    col_('name', 'Item'), col_('sku', 'SKU'), col_('category', 'Category'),
    col_('qty', 'Qty', 'qty'), col_('gross', 'Gross', 'money'),
    col_('discount', 'Discount', 'money'), col_('taxable', 'Taxable', 'money'),
    col_('cost', 'Cost', 'money'), col_('profit', 'Profit', 'money'),
    col_('margin_pct', 'Margin %', 'pct'), col_('net', 'Net', 'money')
  ], rows, totals, {
    unknown_cost_lines: unknownCostLines,
    note: unknownCostLines
      ? unknownCostLines + ' line(s) have no purchase price, so their profit is left blank '
        + 'rather than guessed.'
      : ''
  }));
}

/** Category wise roll-up of the same numbers. */
function api_reportCategorySales_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, str_(payload.source).toUpperCase());
  var items = itemsOfBills_(ctx, got.ids);
  var products = ctx.repo.readAll(TT.PRODUCTS);
  var catOf = {};
  for (var p = 0; p < products.length; p++) {
    catOf[str_(products[p].product_id)] = str_(products[p].category) || 'Uncategorised';
  }
  var byCat = {};
  for (var i = 0; i < items.length; i++) {
    var c = catOf[str_(items[i].product_id)] || 'Uncategorised';
    if (!byCat[c]) byCat[c] = { category: c, items: 0, qty: 0, taxable: 0, net: 0 };
    byCat[c].items++;
    byCat[c].qty = round2_(byCat[c].qty + num_(items[i].qty));
    byCat[c].taxable = round2_(byCat[c].taxable + num_(items[i].taxable_value));
    byCat[c].net = round2_(byCat[c].net + num_(items[i].line_total));
  }
  var rows = [];
  var totals = { items: 0, qty: 0, taxable: 0, net: 0 };
  for (var k in byCat) {
    if (!byCat.hasOwnProperty(k)) continue;
    rows.push(byCat[k]);
    totals.items += byCat[k].items;
    totals.qty = round2_(totals.qty + byCat[k].qty);
    totals.taxable = round2_(totals.taxable + byCat[k].taxable);
    totals.net = round2_(totals.net + byCat[k].net);
  }
  rows.sort(function (a, b) { return b.net - a.net; });
  for (var r = 0; r < rows.length; r++) {
    rows[r].share_pct = totals.net ? round2_(rows[r].net * 100 / totals.net) : 0;
  }
  return ok_(reportOut_(range, [
    col_('category', 'Category'), col_('items', 'Lines', 'int'),
    col_('qty', 'Qty', 'qty'), col_('taxable', 'Taxable', 'money'),
    col_('net', 'Net', 'money'), col_('share_pct', 'Share %', 'pct')
  ], rows, totals));
}

/** Who sold how much. */
function api_reportStaffSales_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, str_(payload.source).toUpperCase());
  var byUser = {};
  for (var i = 0; i < got.bills.length; i++) {
    var b = got.bills[i];
    var key = str_(b.user_id) || 'unknown';
    if (!byUser[key]) {
      byUser[key] = { user: str_(b.user_name) || key, bills: 0, net: 0,
                      discount: 0, average: 0, voids: 0 };
    }
    byUser[key].bills++;
    byUser[key].net = round2_(byUser[key].net + num_(b.net_amount));
    byUser[key].discount = round2_(byUser[key].discount +
      num_(b.item_discount_total) + num_(b.bill_discount_amount));
  }
  /* Voids are not COMPLETED, so count them separately - over the same
     range, not over everything. */
  var all = ctx.repo.between(TT.BILLS, 'bill_date', range.from, range.to);
  for (var v = 0; v < all.length; v++) {
    var d = str_(all[v].bill_date);
    if (d < range.from || d > range.to) continue;
    if (str_(all[v].bill_status) !== 'VOID') continue;
    var uk = str_(all[v].user_id) || 'unknown';
    if (!byUser[uk]) {
      byUser[uk] = { user: str_(all[v].user_name) || uk, bills: 0, net: 0,
                     discount: 0, average: 0, voids: 0 };
    }
    byUser[uk].voids++;
  }

  var rows = [];
  var totals = { bills: 0, net: 0, discount: 0, voids: 0 };
  for (var k in byUser) {
    if (!byUser.hasOwnProperty(k)) continue;
    var row = byUser[k];
    row.average = row.bills ? round2_(row.net / row.bills) : 0;
    rows.push(row);
    totals.bills += row.bills;
    totals.net = round2_(totals.net + row.net);
    totals.discount = round2_(totals.discount + row.discount);
    totals.voids += row.voids;
  }
  rows.sort(function (a, b) { return b.net - a.net; });
  return ok_(reportOut_(range, [
    col_('user', 'Staff'), col_('bills', 'Bills', 'int'),
    col_('net', 'Net', 'money'), col_('average', 'Avg bill', 'money'),
    col_('discount', 'Discount given', 'money'), col_('voids', 'Voids', 'int')
  ], rows, totals));
}

/* =========================================================================
 *  3. STOCK AND PURCHASE
 * ======================================================================= */

/** What the shelves are worth right now, at cost and at retail. */
function api_reportStockValuation_(payload, ctx) {
  var products = ctx.repo.readAll(TT.PRODUCTS);
  var rows = [];
  var totals = { stock: 0, at_cost: 0, at_retail: 0, potential_profit: 0 };
  var noCost = 0;
  for (var i = 0; i < products.length; i++) {
    var p = products[i];
    if (!bool_(p.is_active) && !bool_(payload.include_inactive)) continue;
    var stock = num_(p.current_stock);
    var cost = num_(p.purchase_price);
    var sell = num_(p.selling_price);
    if (cost <= 0) noCost++;
    var atCost = round2_(stock * cost);
    var atRetail = round2_(stock * sell);
    rows.push({
      name: str_(p.name), sku: str_(p.sku), category: str_(p.category),
      unit: str_(p.unit), stock: stock,
      purchase_price: cost, selling_price: sell,
      at_cost: atCost, at_retail: atRetail,
      potential_profit: round2_(atRetail - atCost),
      low: (num_(p.low_stock_alert) > 0 && stock <= num_(p.low_stock_alert))
    });
    totals.stock = round2_(totals.stock + stock);
    totals.at_cost = round2_(totals.at_cost + atCost);
    totals.at_retail = round2_(totals.at_retail + atRetail);
  }
  totals.potential_profit = round2_(totals.at_retail - totals.at_cost);
  rows.sort(function (a, b) { return b.at_cost - a.at_cost; });
  var range = { from: todayStr_(ctx.now), to: todayStr_(ctx.now), preset: 'SNAPSHOT' };
  return ok_(reportOut_(range, [
    col_('name', 'Item'), col_('sku', 'SKU'), col_('category', 'Category'),
    col_('stock', 'Stock', 'qty'), col_('purchase_price', 'Cost', 'money'),
    col_('selling_price', 'Rate', 'money'), col_('at_cost', 'Value at cost', 'money'),
    col_('at_retail', 'Value at retail', 'money'),
    col_('potential_profit', 'Potential profit', 'money')
  ], rows, totals, {
    products_without_cost: noCost,
    note: noCost ? noCost + ' product(s) have no purchase price, so their cost value is zero.' : ''
  }));
}

/** What is not moving, and how much money is asleep in it. */
function api_reportDeadStock_(payload, ctx) {
  var days = num_(payload.days, 60);
  var cutoff = todayStr_(addDays_(ctx.now, -days));
  var products = ctx.repo.readAll(TT.PRODUCTS);
  /* What has sold since the cutoff; older bills say nothing about
     whether stock is moving now. */
  var bills = ctx.repo.between(TT.BILLS, 'bill_date', cutoff, '');
  var recent = {};
  var recentIds = [];
  for (var b = 0; b < bills.length; b++) {
    recent[str_(bills[b].bill_id)] = true;
    recentIds.push(str_(bills[b].bill_id));
  }
  var items = ctx.repo.whereIn(TT.BILL_ITEMS, 'bill_id', recentIds);
  var soldRecently = {};
  var lastSold = {};
  for (var i = 0; i < items.length; i++) {
    var pid = str_(items[i].product_id);
    if (recent[str_(items[i].bill_id)]) soldRecently[pid] = true;
  }
  for (var j = 0; j < items.length; j++) {
    var id = str_(items[j].product_id);
    var bill = null;
    for (var x = 0; x < bills.length; x++) {
      if (str_(bills[x].bill_id) === str_(items[j].bill_id)) { bill = bills[x]; break; }
    }
    if (!bill) continue;
    var d = str_(bill.bill_date);
    if (!lastSold[id] || d > lastSold[id]) lastSold[id] = d;
  }

  var rows = [];
  var totals = { stock: 0, at_cost: 0 };
  for (var p = 0; p < products.length; p++) {
    var prod = products[p];
    var pid2 = str_(prod.product_id);
    if (soldRecently[pid2]) continue;
    var stock = num_(prod.current_stock);
    if (stock <= 0) continue;
    var atCost = round2_(stock * num_(prod.purchase_price));
    rows.push({
      name: str_(prod.name), sku: str_(prod.sku), category: str_(prod.category),
      stock: stock, at_cost: atCost,
      last_sold: lastSold[pid2] || 'Never',
      days_idle: lastSold[pid2] ? daysBetween_(parseIso_(lastSold[pid2] + 'T00:00:00'), ctx.now) : ''
    });
    totals.stock = round2_(totals.stock + stock);
    totals.at_cost = round2_(totals.at_cost + atCost);
  }
  rows.sort(function (a, b) { return b.at_cost - a.at_cost; });
  var range = { from: cutoff, to: todayStr_(ctx.now), preset: 'DEAD_STOCK' };
  return ok_(reportOut_(range, [
    col_('name', 'Item'), col_('sku', 'SKU'), col_('category', 'Category'),
    col_('stock', 'Stock', 'qty'), col_('at_cost', 'Money tied up', 'money'),
    col_('last_sold', 'Last sold', 'date'), col_('days_idle', 'Days idle', 'int')
  ], rows, totals, { idle_days: days }));
}

/** Purchases and what is still owed to each supplier. */
function api_reportPurchase_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var ledger = ctx.repo.readAll(TT.STOCK);
  var suppliers = ctx.repo.readAll(TT.SUPPLIERS);
  var nameOf = {};
  var dueOf = {};
  for (var s = 0; s < suppliers.length; s++) {
    nameOf[str_(suppliers[s].supplier_id)] = str_(suppliers[s].name);
    dueOf[str_(suppliers[s].supplier_id)] = num_(suppliers[s].current_balance);
  }
  var bySup = {};
  for (var i = 0; i < ledger.length; i++) {
    var e = ledger[i];
    if (num_(e.qty_in) <= 0) continue;
    var d = str_(e.at).substring(0, 10);
    if (d < range.from || d > range.to) continue;
    var sid = str_(e.supplier_id) || 'unknown';
    if (!bySup[sid]) {
      bySup[sid] = { supplier: nameOf[sid] || 'Not recorded', entries: 0,
                     qty: 0, value: 0, balance_due: dueOf[sid] || 0 };
    }
    bySup[sid].entries++;
    bySup[sid].qty = round2_(bySup[sid].qty + num_(e.qty_in));
    bySup[sid].value = round2_(bySup[sid].value + num_(e.qty_in) * num_(e.rate));
  }
  var rows = [];
  var totals = { entries: 0, qty: 0, value: 0, balance_due: 0 };
  for (var k in bySup) {
    if (!bySup.hasOwnProperty(k)) continue;
    rows.push(bySup[k]);
    totals.entries += bySup[k].entries;
    totals.qty = round2_(totals.qty + bySup[k].qty);
    totals.value = round2_(totals.value + bySup[k].value);
    totals.balance_due = round2_(totals.balance_due + bySup[k].balance_due);
  }
  rows.sort(function (a, b) { return b.value - a.value; });
  return ok_(reportOut_(range, [
    col_('supplier', 'Supplier'), col_('entries', 'Entries', 'int'),
    col_('qty', 'Qty in', 'qty'), col_('value', 'Purchase value', 'money'),
    col_('balance_due', 'Still owed', 'money')
  ], rows, totals));
}

/* =========================================================================
 *  4. CUSTOMERS AND CREDIT
 * ======================================================================= */

/** How old the outstanding credit is. Old money is the money you lose. */
function api_reportKhataAgeing_(payload, ctx) {
  var customers = ctx.repo.readAll(TT.CUSTOMERS);
  var bills = ctx.repo.readAll(TT.BILLS);
  var lastCredit = {};
  for (var b = 0; b < bills.length; b++) {
    if (num_(bills[b].paid_credit) <= 0) continue;
    var cid = str_(bills[b].customer_id);
    var d = str_(bills[b].bill_date);
    if (!lastCredit[cid] || d > lastCredit[cid]) lastCredit[cid] = d;
  }

  var buckets = { current: 0, d31: 0, d61: 0, d90: 0 };
  var rows = [];
  var totals = { balance_due: 0, credit_limit: 0 };
  for (var i = 0; i < customers.length; i++) {
    var c = customers[i];
    var due = num_(c.balance_due);
    if (due <= 0) continue;
    var id = str_(c.customer_id);
    var since = lastCredit[id] || str_(c.last_bill_at).substring(0, 10);
    var age = since ? daysBetween_(parseIso_(since + 'T00:00:00'), ctx.now) : 0;
    var bucket = age <= 30 ? 'current' : (age <= 60 ? 'd31' : (age <= 90 ? 'd61' : 'd90'));
    buckets[bucket] = round2_(buckets[bucket] + due);
    rows.push({
      name: str_(c.name), mobile: str_(c.mobile),
      balance_due: due, credit_limit: num_(c.credit_limit),
      over_limit: num_(c.credit_limit) > 0 && due > num_(c.credit_limit),
      last_credit: since || '', days_old: age,
      bucket: age <= 30 ? '0-30' : (age <= 60 ? '31-60' : (age <= 90 ? '61-90' : '90+'))
    });
    totals.balance_due = round2_(totals.balance_due + due);
    totals.credit_limit = round2_(totals.credit_limit + num_(c.credit_limit));
  }
  rows.sort(function (a, b) { return b.days_old - a.days_old; });
  var range = { from: todayStr_(ctx.now), to: todayStr_(ctx.now), preset: 'SNAPSHOT' };
  return ok_(reportOut_(range, [
    col_('name', 'Customer'), col_('mobile', 'Mobile'),
    col_('balance_due', 'Outstanding', 'money'), col_('bucket', 'Age'),
    col_('days_old', 'Days', 'int'), col_('last_credit', 'Last credit', 'date'),
    col_('credit_limit', 'Limit', 'money')
  ], rows, totals, { buckets: buckets,
                     over_limit_count: rows.filter(function (r) { return r.over_limit; }).length }));
}

/** Best customers, and the ones who have stopped coming. */
function api_reportCustomerAnalysis_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, '');
  var byCust = {};
  for (var i = 0; i < got.bills.length; i++) {
    var b = got.bills[i];
    var id = str_(b.customer_id) || ('walkin|' + str_(b.customer_mobile));
    if (!str_(b.customer_id) && !str_(b.customer_mobile)) id = 'walkin';
    if (!byCust[id]) {
      byCust[id] = { name: str_(b.customer_name) || 'Walk-in',
                     mobile: str_(b.customer_mobile), visits: 0, net: 0,
                     average: 0, last_visit: '' };
    }
    byCust[id].visits++;
    byCust[id].net = round2_(byCust[id].net + num_(b.net_amount));
    var d = str_(b.bill_date);
    if (d > byCust[id].last_visit) byCust[id].last_visit = d;
  }
  var rows = [];
  var totals = { visits: 0, net: 0 };
  for (var k in byCust) {
    if (!byCust.hasOwnProperty(k)) continue;
    var row = byCust[k];
    row.average = row.visits ? round2_(row.net / row.visits) : 0;
    row.days_since = row.last_visit
      ? daysBetween_(parseIso_(row.last_visit + 'T00:00:00'), ctx.now) : '';
    rows.push(row);
    totals.visits += row.visits;
    totals.net = round2_(totals.net + row.net);
  }
  rows.sort(function (a, b) { return b.net - a.net; });
  var repeat = rows.filter(function (r) { return r.visits > 1; }).length;
  return ok_(reportOut_(range, [
    col_('name', 'Customer'), col_('mobile', 'Mobile'),
    col_('visits', 'Visits', 'int'), col_('net', 'Spent', 'money'),
    col_('average', 'Avg bill', 'money'), col_('last_visit', 'Last visit', 'date'),
    col_('days_since', 'Days since', 'int')
  ], rows, totals, {
    unique_customers: rows.length,
    repeat_customers: repeat,
    repeat_rate_pct: rows.length ? round2_(repeat * 100 / rows.length) : 0
  }));
}

/* =========================================================================
 *  5. DINING AND PARKING
 * ======================================================================= */

/** Waiter performance and how fast the kitchen actually turns orders around. */
function api_reportDining_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var kots = ctx.repo.between(TT.KOT, 'placed_at', range.from, range.to + 'T23:59:59');
  var byWaiter = {};
  var prepTotal = 0;
  var prepCount = 0;
  var late = 0;

  for (var i = 0; i < kots.length; i++) {
    var k = kots[i];
    var d = str_(k.placed_at).substring(0, 10);
    if (d < range.from || d > range.to) continue;
    var w = str_(k.waiter_name) || str_(k.waiter_user_id) || 'Not recorded';
    if (!byWaiter[w]) byWaiter[w] = { waiter: w, kots: 0, cancelled: 0, guests: 0 };
    byWaiter[w].kots++;
    byWaiter[w].guests += num_(k.guest_count);
    if (str_(k.status) === 'CANCELLED') byWaiter[w].cancelled++;

    var placed = parseIso_(k.placed_at);
    var ready = parseIso_(k.ready_at);
    if (placed && ready) {
      var mins = diffMinutes_(placed, ready);
      prepTotal += mins;
      prepCount++;
      if (mins > 20) late++;
    }
  }

  var rows = [];
  var totals = { kots: 0, cancelled: 0, guests: 0 };
  for (var key in byWaiter) {
    if (!byWaiter.hasOwnProperty(key)) continue;
    rows.push(byWaiter[key]);
    totals.kots += byWaiter[key].kots;
    totals.cancelled += byWaiter[key].cancelled;
    totals.guests += byWaiter[key].guests;
  }
  rows.sort(function (a, b) { return b.kots - a.kots; });

  /* Table turnover from the bills that carry a table name. */
  var got = billsInRange_(ctx, range, 'DINING');
  var byTable = {};
  for (var b2 = 0; b2 < got.bills.length; b2++) {
    var tn = str_(got.bills[b2].table_name) || 'Takeaway';
    if (!byTable[tn]) byTable[tn] = { table: tn, covers: 0, net: 0 };
    byTable[tn].covers++;
    byTable[tn].net = round2_(byTable[tn].net + num_(got.bills[b2].net_amount));
  }
  var tables = [];
  for (var tk in byTable) if (byTable.hasOwnProperty(tk)) tables.push(byTable[tk]);
  tables.sort(function (a, b) { return b.net - a.net; });

  return ok_(reportOut_(range, [
    col_('waiter', 'Waiter'), col_('kots', 'KOTs', 'int'),
    col_('cancelled', 'Cancelled', 'int'), col_('guests', 'Guests', 'int')
  ], rows, totals, {
    avg_prep_minutes: prepCount ? round2_(prepTotal / prepCount) : 0,
    kots_timed: prepCount,
    late_kots: late,
    tables: tables
  }));
}

/** Occupancy, revenue by vehicle type, duration mix and expiring passes. */
function api_reportParking_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var tickets = ctx.repo.readAll(TT.PARK_TICKETS);
  var byCat = {};
  var hours = [];
  for (var h = 0; h < 24; h++) hours.push({ hour: h, label: pad_(String(h), 2) + ':00', entries: 0 });
  var buckets = { under_1h: 0, h1_3: 0, h3_6: 0, h6_12: 0, over_12h: 0 };
  var totals = { tickets: 0, revenue: 0, free: 0, overstay: 0, lost: 0 };

  for (var i = 0; i < tickets.length; i++) {
    var t = tickets[i];
    var d = str_(t.entry_at).substring(0, 10);
    if (d < range.from || d > range.to) continue;

    var cat = str_(t.category_code) || 'Unknown';
    if (!byCat[cat]) {
      byCat[cat] = { category: cat, tickets: 0, revenue: 0, avg_minutes: 0,
                     _minutes: 0, free: 0 };
    }
    byCat[cat].tickets++;
    var fare = num_(t.total_fare);
    byCat[cat].revenue = round2_(byCat[cat].revenue + fare);
    byCat[cat]._minutes += num_(t.duration_minutes);
    if (fare <= 0) { byCat[cat].free++; totals.free++; }

    totals.tickets++;
    totals.revenue = round2_(totals.revenue + fare);
    if (bool_(t.is_overstay)) totals.overstay++;
    if (num_(t.lost_ticket_fine) > 0) totals.lost++;

    var entry = parseIso_(t.entry_at);
    if (entry) {
      var hh = Number(Utilities.formatDate(entry, APP.TZ, 'H'));
      if (hh >= 0 && hh < 24) hours[hh].entries++;
    }
    var mins = num_(t.duration_minutes);
    if (mins < 60) buckets.under_1h++;
    else if (mins < 180) buckets.h1_3++;
    else if (mins < 360) buckets.h3_6++;
    else if (mins < 720) buckets.h6_12++;
    else buckets.over_12h++;
  }

  var rows = [];
  for (var k in byCat) {
    if (!byCat.hasOwnProperty(k)) continue;
    var r = byCat[k];
    r.avg_minutes = r.tickets ? Math.round(r._minutes / r.tickets) : 0;
    r.avg_fare = r.tickets ? round2_(r.revenue / r.tickets) : 0;
    delete r._minutes;
    rows.push(r);
  }
  rows.sort(function (a, b) { return b.revenue - a.revenue; });

  /* Passes expiring in the next 15 days - a renewal list, not just a report. */
  var passes = ctx.repo.readAll(TT.PARK_PASSES);
  var soon = [];
  var limit = todayStr_(addDays_(ctx.now, 15));
  for (var p = 0; p < passes.length; p++) {
    var end = str_(passes[p].end_date);
    if (!end || end > limit) continue;
    if (str_(passes[p].status) !== 'ACTIVE') continue;
    soon.push({ vehicle_no: prettyVehicleNo_(passes[p].vehicle_no),
                holder: str_(passes[p].holder_name), mobile: str_(passes[p].mobile),
                end_date: end,
                days_left: daysBetween_(ctx.now, parseIso_(end + 'T23:59:59')) });
  }
  soon.sort(function (a, b) { return a.days_left - b.days_left; });

  return ok_(reportOut_(range, [
    col_('category', 'Vehicle type'), col_('tickets', 'Tickets', 'int'),
    col_('revenue', 'Revenue', 'money'), col_('avg_fare', 'Avg fare', 'money'),
    col_('avg_minutes', 'Avg minutes', 'int'), col_('free', 'Free exits', 'int')
  ], rows, totals, {
    hourly_entries: hours, duration_buckets: buckets, expiring_passes: soon
  }));
}

/* =========================================================================
 *  6. TAX, CASH AND CONTROL
 * ======================================================================= */

/** GSTR-1 shaped: B2B invoice wise, B2C summary, HSN summary. */
function api_reportGstr1_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, '');
  var items = itemsOfBills_(ctx, got.ids);
  var settings = settingsMap_(ctx);

  var b2b = [];
  var b2cTotals = { bills: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, net: 0 };
  for (var i = 0; i < got.bills.length; i++) {
    var b = got.bills[i];
    if (str_(b.customer_gstin)) {
      b2b.push({
        invoice_no: str_(b.invoice_no), bill_date: str_(b.bill_date),
        customer_name: str_(b.customer_name), gstin: str_(b.customer_gstin),
        place_of_supply: str_(b.place_of_supply),
        taxable: num_(b.taxable_amount), cgst: num_(b.cgst_amount),
        sgst: num_(b.sgst_amount), igst: num_(b.igst_amount),
        cess: num_(b.cess_amount), net: num_(b.net_amount)
      });
    } else {
      b2cTotals.bills++;
      b2cTotals.taxable = round2_(b2cTotals.taxable + num_(b.taxable_amount));
      b2cTotals.cgst = round2_(b2cTotals.cgst + num_(b.cgst_amount));
      b2cTotals.sgst = round2_(b2cTotals.sgst + num_(b.sgst_amount));
      b2cTotals.igst = round2_(b2cTotals.igst + num_(b.igst_amount));
      b2cTotals.cess = round2_(b2cTotals.cess + num_(b.cess_amount));
      b2cTotals.net = round2_(b2cTotals.net + num_(b.net_amount));
    }
  }
  b2b.sort(function (a, b) { return a.bill_date < b.bill_date ? -1 : 1; });

  var hsn = hsnSummary_(items);
  var totals = { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, net: 0 };
  for (var j = 0; j < got.bills.length; j++) {
    totals.taxable = round2_(totals.taxable + num_(got.bills[j].taxable_amount));
    totals.cgst = round2_(totals.cgst + num_(got.bills[j].cgst_amount));
    totals.sgst = round2_(totals.sgst + num_(got.bills[j].sgst_amount));
    totals.igst = round2_(totals.igst + num_(got.bills[j].igst_amount));
    totals.cess = round2_(totals.cess + num_(got.bills[j].cess_amount));
    totals.net = round2_(totals.net + num_(got.bills[j].net_amount));
  }

  return ok_(reportOut_(range, [
    col_('invoice_no', 'Invoice'), col_('bill_date', 'Date', 'date'),
    col_('customer_name', 'Customer'), col_('gstin', 'GSTIN'),
    col_('place_of_supply', 'POS'), col_('taxable', 'Taxable', 'money'),
    col_('cgst', 'CGST', 'money'), col_('sgst', 'SGST', 'money'),
    col_('igst', 'IGST', 'money'), col_('net', 'Invoice value', 'money')
  ], b2b, totals, {
    business: { name: str_(setting_(settings, 'biz.name', ctx.tenant.business_name)),
                gstin: str_(setting_(settings, 'biz.gstin', '')),
                state_code: str_(setting_(settings, 'biz.state_code', '')) },
    b2c: b2cTotals, hsn_summary: hsn, b2b_count: b2b.length
  }));
}

/** Every void and every large discount, with who did it and why. */
function api_reportVoidDiscount_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var threshold = num_(payload.discount_pct_above, 10);
  var bills = ctx.repo.between(TT.BILLS, 'bill_date', range.from, range.to);
  var rows = [];
  var totals = { voids: 0, void_value: 0, discounted: 0, discount_value: 0 };

  for (var i = 0; i < bills.length; i++) {
    var b = bills[i];
    var d = str_(b.bill_date);
    if (d < range.from || d > range.to) continue;

    var isVoid = str_(b.bill_status) === 'VOID';
    var disc = round2_(num_(b.item_discount_total) + num_(b.bill_discount_amount));
    var gross = num_(b.gross_amount);
    var pct = gross > 0 ? round2_(disc * 100 / gross) : 0;
    var bigDiscount = pct >= threshold && disc > 0;

    if (!isVoid && !bigDiscount) continue;
    rows.push({
      invoice_no: str_(b.invoice_no) || str_(b.bill_id),
      bill_date: d, bill_time: str_(b.bill_time),
      kind: isVoid ? 'Void' : 'Large discount',
      user: str_(b.user_name), customer: str_(b.customer_name) || 'Walk-in',
      gross: gross, discount: disc, discount_pct: pct,
      net: num_(b.net_amount), reason: str_(b.void_reason) || str_(b.notes)
    });
    if (isVoid) { totals.voids++; totals.void_value = round2_(totals.void_value + num_(b.net_amount)); }
    else { totals.discounted++; totals.discount_value = round2_(totals.discount_value + disc); }
  }
  rows.sort(function (a, b) {
    return (b.bill_date + b.bill_time) < (a.bill_date + a.bill_time) ? -1 : 1;
  });
  return ok_(reportOut_(range, [
    col_('bill_date', 'Date', 'date'), col_('bill_time', 'Time'),
    col_('invoice_no', 'Invoice'), col_('kind', 'Kind'),
    col_('user', 'Staff'), col_('customer', 'Customer'),
    col_('gross', 'Gross', 'money'), col_('discount', 'Discount', 'money'),
    col_('discount_pct', 'Discount %', 'pct'), col_('net', 'Net', 'money'),
    col_('reason', 'Reason')
  ], rows, totals, { threshold_pct: threshold }));
}

/** Cash in, cash out, and what the drawer should hold. */
function api_reportDaybook_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, '');
  var shift = ctx.repo.readAll(TT.SHIFT);
  var rows = [];
  var totals = { cash_in: 0, cash_out: 0, upi: 0, card: 0, credit: 0 };

  for (var i = 0; i < got.bills.length; i++) {
    var b = got.bills[i];
    if (num_(b.paid_cash) > 0) {
      rows.push({ at: str_(b.bill_date) + ' ' + str_(b.bill_time), kind: 'Sale (cash)',
                  ref: str_(b.invoice_no), detail: str_(b.customer_name) || 'Walk-in',
                  cash_in: num_(b.paid_cash), cash_out: 0 });
      totals.cash_in = round2_(totals.cash_in + num_(b.paid_cash));
    }
    totals.upi = round2_(totals.upi + num_(b.paid_upi));
    totals.card = round2_(totals.card + num_(b.paid_card));
    totals.credit = round2_(totals.credit + num_(b.paid_credit));
    /* The change is not taken off here. What is kept as the bill's cash
       is what stayed in the drawer after the change went back, so taking
       it off again made the book short on every bill paid with a note. */
  }

  var back = returnsIn_(ctx, range.from, range.to);
  for (var rb = 0; rb < back.length; rb++) {
    if (str_(back[rb].refund_mode) !== 'CASH') continue;
    var out = num_(back[rb].net_amount);
    rows.push({ at: str_(back[rb].return_date) + ' ' + str_(back[rb].created_at).substring(11, 16),
                kind: 'Refund (cash)', ref: str_(back[rb].credit_note_no),
                detail: str_(back[rb].invoice_no), cash_in: 0, cash_out: out });
    totals.cash_out = round2_(totals.cash_out + out);
  }

  for (var s = 0; s < shift.length; s++) {
    var e = shift[s];
    var d = str_(e.shift_date);
    if (d < range.from || d > range.to) continue;
    var type = str_(e.entry_type);
    if (type !== 'EXPENSE' && type !== 'PAYOUT' && type !== 'CASH_IN' && type !== 'CASH_OUT') continue;
    var amt = num_(e.expense_amount);
    var isIn = type === 'CASH_IN';
    rows.push({ at: d + ' ' + str_(e.opened_at).substring(11, 16),
                kind: type === 'EXPENSE' ? 'Expense' : (isIn ? 'Cash in' : 'Cash out'),
                ref: str_(e.expense_head), detail: str_(e.expense_note),
                cash_in: isIn ? amt : 0, cash_out: isIn ? 0 : amt });
    if (isIn) totals.cash_in = round2_(totals.cash_in + amt);
    else totals.cash_out = round2_(totals.cash_out + amt);
  }

  rows.sort(function (a, b) { return a.at < b.at ? -1 : 1; });
  totals.closing = round2_(totals.cash_in - totals.cash_out);
  return ok_(reportOut_(range, [
    col_('at', 'When'), col_('kind', 'Kind'), col_('ref', 'Reference'),
    col_('detail', 'Detail'), col_('cash_in', 'Cash in', 'money'),
    col_('cash_out', 'Cash out', 'money')
  ], rows, totals));
}

/**
 * What a set of bills earned: sales without tax, what the goods cost, what
 * was spent. Worked out once, here, so the profit on the dashboard and the
 * one in the report can never be two different figures.
 */
function profitFigures_(ctx, range, bills, items, products, returns) {
  var cost = {};
  for (var p = 0; p < products.length; p++) cost[str_(products[p].product_id)] = num_(products[p].purchase_price);

  var sales = 0, taxCollected = 0, cogs = 0, unknownCost = 0;
  for (var i = 0; i < bills.length; i++) {
    sales = round2_(sales + num_(bills[i].taxable_amount));
    taxCollected = round2_(taxCollected + num_(bills[i].cgst_amount) +
      num_(bills[i].sgst_amount) + num_(bills[i].igst_amount) +
      num_(bills[i].cess_amount));
  }
  for (var j = 0; j < items.length; j++) {
    var unit = cost[str_(items[j].product_id)];
    if (unit === undefined || unit <= 0) { unknownCost++; continue; }
    cogs = round2_(cogs + num_(items[j].qty) * unit);
  }

  /* Goods that came back: the sale is undone, and the cost with it when
     they went back on the shelf. Thrown away, the cost stays spent. */
  var back = returns;
  var returned = 0;
  for (var rb = 0; rb < back.length; rb++) {
    returned = round2_(returned + num_(back[rb].taxable_amount));
    taxCollected = round2_(taxCollected - num_(back[rb].cgst_amount) -
      num_(back[rb].sgst_amount) - num_(back[rb].igst_amount));
    if (!bool_(back[rb].restock)) continue;
    var backLines = jsonParse_(back[rb].items_json, []) || [];
    for (var bl = 0; bl < backLines.length; bl++) {
      var uc = cost[str_(backLines[bl].product_id)];
      if (uc > 0) cogs = round2_(cogs - num_(backLines[bl].qty) * uc);
    }
  }
  var soldFor = sales;
  sales = round2_(sales - returned);

  var expenses = 0;
  var shift = ctx.repo.readAll(TT.SHIFT);
  var expenseRows = {};
  for (var s = 0; s < shift.length; s++) {
    if (str_(shift[s].entry_type) !== 'EXPENSE') continue;
    var d = str_(shift[s].shift_date);
    if (d < range.from || d > range.to) continue;
    var head = str_(shift[s].expense_head) || 'Other';
    expenses = round2_(expenses + num_(shift[s].expense_amount));
    expenseRows[head] = round2_((expenseRows[head] || 0) + num_(shift[s].expense_amount));
  }

  var grossProfit = round2_(sales - cogs);
  var netProfit = round2_(grossProfit - expenses);

  var heads = [];
  for (var h in expenseRows) {
    if (expenseRows.hasOwnProperty(h)) heads.push({ head: h, amount: expenseRows[h] });
  }
  heads.sort(function (a, b) { return b.amount - a.amount; });
  return { sold_for: soldFor, returned: returned, sales: sales, tax_collected: taxCollected,
           cogs: cogs, gross_profit: grossProfit, expenses: expenses, net_profit: netProfit,
           margin_pct: sales ? round2_(grossProfit * 100 / sales) : 0,
           unknown_cost_lines: unknownCost, expense_heads: heads };
}

/**
 * A plain profit and loss: sales, cost of goods actually sold, expenses.
 *
 * This is a management view, not a statutory one. It says so, because a
 * number that looks like an audited P&L but is not is worse than no number.
 */
function api_reportProfitLoss_(payload, ctx) {
  var range = resolveRange_(payload, ctx);
  var got = billsInRange_(ctx, range, '');
  var f = profitFigures_(ctx, range, got.bills, itemsOfBills_(ctx, got.ids),
                         ctx.repo.readAll(TT.PRODUCTS), returnsIn_(ctx, range.from, range.to));
  var rows = [
    { line: 'Sales (excluding tax)', amount: f.sold_for },
    { line: 'Returns', amount: -f.returned },
    { line: 'Cost of goods sold', amount: -f.cogs },
    { line: 'Gross profit', amount: f.gross_profit },
    { line: 'Expenses', amount: -f.expenses },
    { line: 'Net profit', amount: f.net_profit }
  ];

  return ok_(reportOut_(range, [
    col_('line', 'Line'), col_('amount', 'Amount', 'money')
  ], rows, { sales: f.sales, cogs: f.cogs, gross_profit: f.gross_profit,
             expenses: f.expenses, net_profit: f.net_profit,
             tax_collected: f.tax_collected, margin_pct: f.margin_pct }, {
    expense_heads: f.expense_heads,
    unknown_cost_lines: f.unknown_cost_lines,
    disclaimer: 'A management view, not a statutory profit and loss. '
      + 'Cost of goods sold uses each product\'s current purchase price, and '
      + (f.unknown_cost_lines ? f.unknown_cost_lines + ' sold line(s) have no purchase price recorded at all.'
                     : 'every sold line had a purchase price.')
  }));
}

/* =========================================================================
 *  CATALOGUE
 * ======================================================================= */

/**
 * What reports exist, so the UI builds itself and nothing drifts.
 *
 * `chart` says what shape the rows are, because the columns cannot say
 * it. Sales by hour carries its hours as text labels, so the screen had
 * no way to tell them from a list of item names and sorted them biggest
 * first - which destroys the one thing the report is for, the shape of
 * the day. The report knows; it says so here.
 *   series - the row order is the story, draw it in that order
 *   rank   - the order is arbitrary, the biggest few are what matter
 *   none   - a list to read, not a picture
 */
function api_reportsCatalog_(payload, ctx) {
  var defs = [
    { key: 'report_sales_by_day', name: 'Sales by day', group: 'Sales',
      chart: 'series',
      description: 'Day by day bills, discount, tax, net and payment split.' },
    { key: 'report_sales_by_hour', name: 'Sales by hour', group: 'Sales',
      chart: 'series',
      description: 'Which hours actually earn, so staffing can follow.' },
    { key: 'report_sales_by_weekday', name: 'Sales by weekday', group: 'Sales',
      chart: 'series',
      description: 'Monday to Sunday pattern across the range.' },
    { key: 'report_item_sales', name: 'Item sales & profit', group: 'Sales',
      chart: 'rank',
      description: 'Quantity, sale, cost and margin for every item.' },
    { key: 'report_category_sales', name: 'Category sales', group: 'Sales',
      chart: 'rank',
      description: 'Which categories carry the business.' },
    { key: 'report_staff_sales', name: 'Staff performance', group: 'Sales',
      chart: 'rank',
      description: 'Bills, value, discount given and voids per person.' },

    { key: 'report_stock_valuation', name: 'Stock valuation', group: 'Stock',
      chart: 'rank',
      description: 'What the shelves are worth at cost and at retail.' },
    { key: 'report_dead_stock', name: 'Dead stock', group: 'Stock',
      chart: 'rank',
      description: 'What has not sold, and how much money is asleep in it.' },
    { key: 'report_purchase', name: 'Purchases & supplier dues', group: 'Stock',
      chart: 'rank',
      description: 'Purchase value per supplier and what is still owed.' },

    { key: 'report_khata_ageing', name: 'Credit ageing', group: 'Customers',
      chart: 'series',
      description: 'Outstanding credit by age: 0-30, 31-60, 61-90, 90+.' },
    { key: 'report_customer_analysis', name: 'Customer analysis', group: 'Customers',
      chart: 'rank',
      description: 'Top customers, repeat rate and who has stopped coming.' },

    { key: 'report_dining', name: 'Dining performance', group: 'Operations',
      module: 'dining',
      chart: 'none',
      description: 'Waiter load, kitchen prep time and table turnover.' },
    { key: 'report_parking', name: 'Parking performance', group: 'Operations',
      module: 'parking',
      chart: 'none',
      description: 'Occupancy by hour, revenue by vehicle type, expiring passes.' },

    { key: 'report_gstr1', name: 'GSTR-1 style summary', group: 'Tax & control',
      chart: 'none',
      description: 'B2B invoice wise, B2C summary and HSN summary.' },
    { key: 'report_void_discount', name: 'Voids & large discounts', group: 'Tax & control',
      chart: 'none',
      description: 'Every void and every discount above a threshold, with who and why.' },
    { key: 'report_daybook', name: 'Day book', group: 'Tax & control',
      chart: 'none',
      description: 'Cash in, cash out and expenses in one running list.' },
    { key: 'report_profit_loss', name: 'Profit & loss', group: 'Tax & control',
      chart: 'none',
      description: 'Sales, cost of goods sold and expenses. A management view.' }
  ];
  var out = [];
  for (var i = 0; i < defs.length; i++) {
    if (defs[i].module && !moduleEnabled_(ctx.tenant, defs[i].module)) continue;
    out.push(defs[i]);
  }
  return ok_({ reports: out, count: out.length });
}
