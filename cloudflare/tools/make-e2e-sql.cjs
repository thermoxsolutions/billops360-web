/**
 * The same end-to-end suite, run against SQLite instead of a Sheet.
 *
 * The test bodies are not touched - they are read from the existing
 * file verbatim. Only the repository underneath is swapped. That is the
 * point: if the same 394 assertions pass against SQLite, the port has
 * not changed behaviour, and anything that differs shows up as a failed
 * test rather than as a surprise in a shop.
 */
const fs = require('fs');
const path = require('path');
const REPO = path.resolve(__dirname, '..', '..');
const src = fs.readFileSync(path.join(REPO, 'verify', 'e2e.js'), 'utf8');

const marker = "// ------- helpers -------";
if (src.indexOf(marker) < 0) throw new Error('e2e.js changed shape; update this script.');

const inject = `
// ---- the repository, backed by SQLite ----
const Database = require('better-sqlite3');
/* The repository is an ES module because the Worker loads it that way.
   This file is CommonJS because the suite it is built from is, so the
   source is loaded and evaluated rather than imported - same code, no
   second copy to drift. */
const RepoSql_ = (function () {
  const src = require('fs')
    .readFileSync(require('path').join(__dirname, '..', 'src', 'repo-sql.js'), 'utf8')
    .replace(/export \\{[^}]*\\};?/g, '');
  const load = new Function(src + ';return RepoSql_;');
  return load();
})();
const BOOKS = {};
function dbFor(id) {
  if (!BOOKS[id]) {
    const d = new Database(':memory:');
    BOOKS[id] = {
      name: id,
      exec(sql, params) {
        const st = d.prepare(sql);
        if (st.reader || /RETURNING/i.test(sql)) return st.all(...(params || []));
        st.run(...(params || []));
        return [];
      }
    };
  }
  return BOOKS[id];
}
Repo_ = function (spreadsheetId, schema) {
  const r = RepoSql_(dbFor(String(spreadsheetId)), schema, {
    perfIo: typeof perfIo_ === 'function' ? perfIo_ : null,
    sanitizeCell: sanitizeCell_,
    unsanitizeCell: unsanitizeCell_,
    normalizeCellDate: normalizeCellDate_,
    str: str_,
    defaultPageSize: APP.DEFAULT_PAGE_SIZE
  });
  r.id = spreadsheetId;
  r.schema = schema;
  return r;
};
globalThis.__SQL_BOOKS = BOOKS;

` + marker;

let out = src.replace(marker, inject)
  .replace("require('./sheets-mock.js')",
           "require(" + JSON.stringify(path.join(REPO, 'verify', 'sheets-mock.js')) + ")")
  /* The suite resolves the backend relative to its own folder. This copy
     lives somewhere else, so the path is pinned to the same directory the
     suite would have reached. */
  .replace("require('path').join(__dirname,'..','backend')",
           JSON.stringify(path.join(REPO, 'backend')));

/* Two assertions reach for a Sheet directly rather than through the
   repository. They are kept, asking the same question of SQLite: does
   the tenant database have all its tables, and does a table that is
   missing a column the schema has gained repair itself. */
out = out.replace(
  "check(TENANT_TABS + ' tenant tabs seeded',\n" +
  "      mock.BOOKS[tenantSheet].getSheets().length === TENANT_TABS,\n" +
  "      mock.BOOKS[tenantSheet].getSheets().length);",
  "check(TENANT_TABS + ' tenant tables created', Object.keys(TENANT_SCHEMA).every(function (t) {\n" +
  "        return globalThis.__SQL_BOOKS[tenantSheet].exec(\n" +
  "          \"SELECT name FROM sqlite_master WHERE type='table' AND name=?\", [t]).length === 1;\n" +
  "      }), 'a table in the schema was never created');");

out = out.replace(
  "  var sh = Repo_Master().sheet('Master_Users');",
  "  var sh = null;");
out = out.replace(
  "  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];\n  var at = head.indexOf('denied_screens');",
  "  var head = Repo_Master().headerMap('Master_Users').order;\n  var at = head.indexOf('denied_screens');");
/* The formula-injection guard is proved by reading the stored value
   raw, under the repository rather than through it. Same assertion,
   read out of SQLite instead of a Sheet. */
out = out.replace(
  "  const sh = mock.BOOKS[tenantSheet].getSheetByName('Customers_Khata');\n" +
  "  const raw = sh.getRange(1,1,sh.getLastRow(),sh.getLastColumn()).getValues();\n" +
  "  const nameCol = raw[0].indexOf('name');\n" +
  "  return raw.slice(1).some(r => String(r[nameCol]).indexOf(\"'=HYPERLINK\") === 0);",
  "  const raw = globalThis.__SQL_BOOKS[tenantSheet]\n" +
  "    .exec('SELECT \"name\" FROM \"Customers_Khata\"', []);\n" +
  "  return raw.some(r => String(r.name).indexOf(\"'=HYPERLINK\") === 0);");

out = out.replace(
  "    sh.deleteColumns(at + 1, 1);",
  "    globalThis.__SQL_BOOKS[prop_('MASTER_SHEET_ID')]\n" +
  "      .exec('ALTER TABLE \"Master_Users\" DROP COLUMN \"denied_screens\"', []);");

fs.writeFileSync(path.join(__dirname, 'e2e-sql.cjs'), out);
console.log('written');
