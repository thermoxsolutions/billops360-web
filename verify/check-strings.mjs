/**
 * Text the shopkeeper reads has to go through the translator.
 *
 * A literal in a label is not a crash and no test notices it: the
 * screen simply stays English however the app is set, and once in a
 * while a word from before the Hinglish was taken out survives. This
 * session alone turned up 'Kharcha' on the day-close screen, 'Customer
 * edit' on a dialog, 'X report print' on a button and 'Disable' on the
 * button that closes a bill.
 *
 * The test is not where the string sits but whether it could ever come
 * out in Hindi: a literal in one of these places is fine if the
 * dictionary has an entry for it, because something will put it through
 * the translator - a view title, a period chip and a table column are
 * all keys consumed later. A literal with no entry cannot translate
 * wherever it is consumed, and that is the leak.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, '..', 'assets', 'js');

/* These never reach a screen as prose. */
const DICT = (() => {
  const src = fs.readFileSync(path.join(dir, 'lang-hi.js'), 'utf8');
  const keys = new Set();
  for (const m of src.matchAll(/^\s*'((?:[^'\\]|\\.)*)'\s*:/gm)) {
    keys.add(m[1].replace(/\\'/g, "'"));
  }
  return keys;
})();

const SKIP_FILES = new Set([
  'lang-hi.js',      /* the translations themselves */
  'i18n.js',
  'routes.js',       /* generated, and its labels are checked by its own guard */
  'consts.js',       /* generated from the backend */
  'config.js',
  'icons.js',
  'print.js',        /* paper, not screen: checked by the receipt tests instead */
  'escpos-text.js',  /* bytes for a printer that has no Devanagari font */
  'receipt-canvas.js'
]);

/* A value that is a code, an enum, a CSS word or a format - not prose. */
function looksLikeCode(raw) {
  /* A template's own holes are not braces in the prose: "Resend in
     ${n}s" is a sentence, "body > * { display: none }" is not. */
  const text = String(raw).replace(/\$\{[^}]*\}/g, '\u2022');
  return /\n|\{/.test(text)                       /* a stylesheet or markup */
      || /^(\\u[0-9a-fA-F]{4}|\s)+$/.test(text)  /* a symbol: minus, rupee */
      || !/[a-z]/.test(text)                 /* CASH, UPI, A4 */
      || /^[a-z][a-zA-Z0-9]*$/.test(text)    /* oneWord, likely a key */
      || /^[\d\s.,:/₹%+-]*$/.test(text)      /* numbers and punctuation */
      || /^(#|\.|--|\/|https?:)/.test(text)  /* selectors, paths, urls */
      || text.length < 4;
}

const WATCHED = /\b(text|label|title|placeholder|hint|summary|aria-label)\s*:\s*'((?:[^'\\]|\\.)+)'/g;
/* Written straight onto a node rather than passed as a property. A
   countdown button read 'Dobara bhejein (39s)' in every language for
   want of this, because it was built as a template literal. */
const ASSIGNED = /\.(?:textContent|innerText|placeholder|title)\s*=\s*[`']((?:[^`'\\]|\\.)+)[`']/g;
const BADGE = /\bbadge\(\s*'((?:[^'\\]|\\.)+)'/g;

let problems = 0;
let checked = 0;

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
  if (SKIP_FILES.has(file)) continue;
  const raw = fs.readFileSync(path.join(dir, file), 'utf8');
  /* Comments are not screens. */
  /* Blank the comments but keep their newlines, or every line number
     reported afterwards is wrong - which is how this first pointed at
     a block comment in escpos.js. */
  const src = raw
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
  for (const [re, what] of [[WATCHED, 'label'], [BADGE, 'badge'],
                            [ASSIGNED, 'assigned text']]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src)) !== null) {
      const text = m[m.length - 1];
      checked++;
      if (looksLikeCode(text)) continue;
      /* An entry in the dictionary means it can come out in Hindi,
         whoever ends up putting it through the translator. */
      if (DICT.has(text.replace(/\\'/g, "'"))) continue;
      const line = src.slice(0, m.index).split('\n').length;
      console.log(`UNTRANSLATED  ${file}:${line}  ${what} '${text.slice(0, 54)}'`);
      problems++;
    }
  }
}

console.log('');
console.log(`strings=${checked}  problems=${problems}`);
console.log('STRING CHECK ' + (problems ? 'FAILED' : 'PASSED'));
process.exit(problems ? 1 : 0);
