/**
 * The module list the admin console shows has to be the whole list.
 *
 * It is not only about a missing tick box. Saving from that dialog
 * rebuilds the entire modules object from this array, so a key that is
 * missing there is written as absent - switched off for that shop on
 * the next save, whatever they had paid for. The bus module was added
 * to the backend and to the price list and was missing here, which
 * would have quietly cancelled it for anyone who had it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..');

const master = fs.readFileSync(path.join(repo, 'backend', 'Code_Master.gs'), 'utf8');

/* What the backend turns on for a new shop, and what it sells. */
const defaults = new Set();
const block = /function defaultModulesFor_[\s\S]*?\n}/.exec(master);
if (block) {
  for (const m of block[0].matchAll(/^\s*([a-z_]+):/gm)) defaults.add(m[1]);
}
const sold = new Set([...master.matchAll(/module_key:\s*'([a-z_]+)'/g)].map((m) => m[1]));

const admin = fs.readFileSync(path.join(repo, 'assets', 'js', 'admin.js'), 'utf8');
const arr = /MODULE_KEYS = \[([\s\S]*?)\]/.exec(admin);
const shown = new Set(
  arr ? [...arr[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]) : []);

const labels = /MODULE_LABEL = \{([\s\S]*?)\n\};/.exec(admin);
/* Several keys share a line in that object, so this cannot anchor to
   the start of one. */
const labelled = new Set(
  labels ? [...labels[1].matchAll(/([a-z_]+):/g)].map((m) => m[1]) : []);

let problems = 0;
const want = new Set([...defaults, ...sold]);

for (const key of want) {
  if (!shown.has(key)) {
    console.log(`MISSING    admin.js MODULE_KEYS has no '${key}' - a save would switch it off`);
    problems++;
  } else if (!labelled.has(key)) {
    console.log(`UNLABELLED '${key}' has no name in MODULE_LABEL, so its box reads empty`);
    problems++;
  }
}
for (const key of shown) {
  if (!want.has(key)) {
    console.log(`UNKNOWN    admin.js offers '${key}', which the backend does not know`);
    problems++;
  }
}

console.log('');
console.log(`backend=${want.size}  admin=${shown.size}  problems=${problems}`);
console.log('MODULE CHECK ' + (problems ? 'FAILED' : 'PASSED'));
process.exit(problems ? 1 : 0);
