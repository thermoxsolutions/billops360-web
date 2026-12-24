/**
 * The SQL schema, generated from the schemas the handlers already use.
 *
 * Writing the DDL by hand would mean two descriptions of the same tables
 * drifting apart the first time a column is added - and a column the
 * sheet never grew was exactly the bug that made switching a screen off
 * look as though it had saved and come back. So the tables are built
 * from MASTER_SCHEMA and TENANT_SCHEMA themselves, which is the same
 * source the handlers read.
 *
 * Columns are declared with no type on purpose. SQLite gives an
 * untyped column BLOB affinity, which stores a value as whatever it was
 * bound as - a number stays a number, text stays text. That is how a
 * Google Sheet behaves, so the handlers see what they have always seen.
 */
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(REPO, 'backend');
const sandbox = { MT: null, TT: null, MASTER_SCHEMA: null, TENANT_SCHEMA: null };

/* Only the declarations are needed, so the file is evaluated with the
   Apps Script globals stubbed out rather than actually run. */
const src = ['Code_Config.gs'].map((f) =>
  fs.readFileSync(path.join(BACKEND, f), 'utf8')).join('\n');

const vm = require('vm');
const ctx = vm.createContext({
  SpreadsheetApp: {}, DriveApp: {}, PropertiesService: { getScriptProperties: () => ({ getProperty: () => '' }) },
  CacheService: { getScriptCache: () => ({}) }, LockService: {}, Utilities: {},
  MailApp: {}, UrlFetchApp: {}, Session: {}, ScriptApp: {}, ContentService: {},
  console
});
vm.runInContext(src, ctx);

const MT = ctx.MT, TT = ctx.TT;
const MASTER = ctx.MASTER_SCHEMA, TENANT = ctx.TENANT_SCHEMA;

/* Columns worth an index: the ones handlers look a row up by. Guessing
   wrong here only costs a scan, but missing the obvious ones costs a
   scan on every request. */
const INDEXED = new Set([
  'tenant_id', 'user_id', 'session_id', 'token_hash', 'email', 'mobile',
  'table_id', 'order_id', 'bill_id', 'kot_id', 'item_id', 'product_id',
  'customer_id', 'idempotency_key', 'invoice_no', 'status', 'ticket_id',
  'otp_id', 'device_id', 'shop_id', 'created_at', 'bill_date'
]);

function ddl(tab, cols) {
  const quoted = cols.map((c) => `  "${c}"`).join(',\n');
  const lines = [`CREATE TABLE IF NOT EXISTS "${tab}" (\n${quoted}\n);`];
  /* The first column of every tab is its id. */
  const id = cols[0];
  lines.push(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_${tab}_${id}" ON "${tab}" ("${id}");`);
  for (const c of cols.slice(1)) {
    if (!INDEXED.has(c)) continue;
    lines.push(`CREATE INDEX IF NOT EXISTS "ix_${tab}_${c}" ON "${tab}" ("${c}");`);
  }
  return lines.join('\n');
}

function build(schema, label) {
  const out = [`-- ${label}: ${Object.keys(schema).length} tables, generated from the handlers' own schema`];
  for (const tab of Object.keys(schema)) out.push(ddl(tab, schema[tab]), '');
  return out.join('\n');
}

const outDir = path.join(__dirname, '..', 'src');
fs.writeFileSync(path.join(outDir, 'schema-master.sql'), build(MASTER, 'Master'));
fs.writeFileSync(path.join(outDir, 'schema-tenant.sql'), build(TENANT, 'Tenant'));

const counts = {
  masterTables: Object.keys(MASTER).length,
  tenantTables: Object.keys(TENANT).length,
  masterCols: Object.values(MASTER).reduce((s, c) => s + c.length, 0),
  tenantCols: Object.values(TENANT).reduce((s, c) => s + c.length, 0)
};
console.log(JSON.stringify(counts, null, 1));
